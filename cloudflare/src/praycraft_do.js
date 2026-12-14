// PlayWeb PrayCraft - Durable Object (one instance per world:
// praycraft-survival / praycraft-creative).
//
// Role: persistence + relay + world clock + host election + auth.
// Mob / dropped-item / arrow simulation runs on the host client
// (DO ticking would burn the Workers Free request/duration budget);
// this DO only relays the host's 8Hz entity snapshots.
//
// Storage (SQLite): seed + block diffs (terrain is regenerated
// deterministically on each client), player saves keyed by Firebase
// uid, block entities (chest/furnace), edit history (creative undo).
// WebSocket Hibernation API: nobody online = DO fully asleep.

const MAX_PLAYERS = 4;
const MAX_SPECTATORS = 10;
const WORLD_W = 864;
const WORLD_H = 128;
const GEN_VERSION = 1;
const DAY_TICKS = 24000; // 20 minutes at 20 ticks/sec
const FIREBASE_PROJECT = "playweb-cfbc5";
const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

// ---------- Firebase ID token verification (RS256 via JWKS) ----------
let jwksCache = { keys: null, at: 0 };
async function getJwks() {
  if (jwksCache.keys && Date.now() - jwksCache.at < 3600 * 1000) return jwksCache.keys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error("jwks fetch failed");
  const data = await res.json();
  jwksCache = { keys: data.keys || [], at: Date.now() };
  return jwksCache.keys;
}
function b64urlToBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function verifyIdToken(token) {
  const parts = String(token).split(".");
  if (parts.length !== 3) return null;
  let header, payload;
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  } catch { return null; }
  if (header.alg !== "RS256") return null;
  const now = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < now - 60) return null;
  if (payload.aud !== FIREBASE_PROJECT) return null;
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT}`) return null;
  if (!payload.sub || typeof payload.sub !== "string") return null;
  const keys = await getJwks();
  const jwk = keys.find(k => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5", key, b64urlToBytes(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1]));
  return ok ? payload.sub : null;
}

function sanitizeAvatar(a) {
  if (!a || typeof a !== "object") return {};
  const out = {};
  let n = 0;
  for (const k of Object.keys(a)) {
    if (n++ >= 16) break;
    const v = a[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k.slice(0, 16)] = Math.max(0, Math.min(999, Math.floor(v)));
  }
  return out;
}
const clampNum = (v, lo, hi, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
};

export class PrayCraftDO {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;
    this.diffCache = new Map(); // "cx,cz" -> Map(idx -> blockId)
    this.lastEntitySnapshot = null;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS chunk_diff (
      cx INTEGER, cz INTEGER, blob BLOB, updated_at INTEGER, PRIMARY KEY (cx, cz))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS players (
      uid TEXT PRIMARY KEY, name TEXT, data TEXT, updated_at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS block_entities (
      x INTEGER, y INTEGER, z INTEGER, kind TEXT, data TEXT, PRIMARY KEY (x, y, z))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS edit_log (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, x INTEGER, y INTEGER, z INTEGER,
      old_id INTEGER, new_id INTEGER, at INTEGER)`);
  }

  metaGet(key) {
    const rows = this.sql.exec("SELECT value FROM meta WHERE key = ?", key).toArray();
    return rows.length ? rows[0].value : null;
  }
  metaSet(key, value) {
    this.sql.exec("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      key, String(value));
  }
  worldMeta(world) {
    let seed = this.metaGet("seed");
    if (seed === null) {
      // fixed memorable seeds per world; genVersion pinned alongside
      seed = world === "creative" ? "20261214" : "20261215";
      this.metaSet("seed", seed);
      this.metaSet("genVersion", GEN_VERSION);
      this.metaSet("worldTime", 1000);
      this.metaSet("timeSavedAt", Date.now());
      this.metaSet("timeActive", 0);
      this.metaSet("createdAt", Date.now());
    }
    return { seed: Number(seed), genVersion: Number(this.metaGet("genVersion") || GEN_VERSION) };
  }
  currentTime() {
    let t = Number(this.metaGet("worldTime") || 1000);
    const active = this.metaGet("timeActive") === "1";
    const savedAt = Number(this.metaGet("timeSavedAt") || Date.now());
    if (active) t += (Date.now() - savedAt) / 50; // 20 ticks/sec
    return ((Math.floor(t) % DAY_TICKS) + DAY_TICKS) % DAY_TICKS;
  }
  saveTime(active) {
    this.metaSet("worldTime", this.currentTime());
    this.metaSet("timeSavedAt", Date.now());
    this.metaSet("timeActive", active ? 1 : 0);
  }

  peers() {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a) out.push({ ws, a });
    }
    return out;
  }
  players() { return this.peers().filter(p => p.a.role === "player"); }
  hostUid() {
    const ps = this.players().sort((x, y) => x.a.joinedAt - y.a.joinedAt);
    return ps.length ? ps[0].a.uid : null;
  }
  send(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch {} }
  broadcast(obj, exceptWs) {
    const s = JSON.stringify(obj);
    for (const { ws } of this.peers()) {
      if (ws === exceptWs) continue;
      try { ws.send(s); } catch {}
    }
  }
  publicPeer(a) {
    return { uid: a.uid, name: a.name, avatar: a.avatar, role: a.role,
      pos: a.pos || null, sleeping: !!a.sleeping };
  }

  async fetch(request) {
    const url = new URL(request.url);
    const world = url.searchParams.get("world") === "creative" ? "creative" : "survival";
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ role: "pending", world, joinedAt: Date.now() });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    let msg;
    try { msg = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw)); }
    catch { return; }
    if (!msg || typeof msg.t !== "string") return;
    const att = ws.deserializeAttachment() || {};
    try {
      if (msg.t === "auth") return await this.onAuth(ws, att, msg);
      if (att.role === "pending") return;
      switch (msg.t) {
        case "want_chunks": return this.onWantChunks(ws, msg);
        case "edit": return this.onEdit(ws, att, msg);
        case "pos": return this.onPos(ws, att, msg);
        case "entity_snapshot": return this.onEntitySnapshot(ws, att, msg);
        case "event": return this.onEvent(ws, att, msg);
        case "block_entity": return this.onBlockEntity(ws, att, msg);
        case "player_save": return this.onPlayerSave(ws, att, msg);
        case "sleep": return this.onSleep(ws, att, msg);
        case "stamp": return this.onStamp(ws, att, msg);
        case "restore_history": return this.onRestoreHistory(ws, att, msg);
        case "ping": return this.send(ws, { t: "pong", time: this.currentTime() });
      }
    } catch (e) {
      this.send(ws, { t: "error", message: String(e && e.message || e).slice(0, 200) });
    }
  }

  async onAuth(ws, att, msg) {
    const world = att.world === "creative" ? "creative" : "survival";
    let uid = null;
    if (msg.token && !msg.spectate) {
      try { uid = await verifyIdToken(msg.token); } catch { uid = null; }
    }
    const name = String(msg.name || "ゲスト").slice(0, 24) || "ゲスト";
    const avatar = sanitizeAvatar(msg.avatar);
    const existing = this.peers().filter(p => p.ws !== ws);
    let role = "spectator";
    if (uid) {
      // same uid rejoining replaces the old connection
      for (const p of existing) {
        if (p.a.uid === uid && p.a.role === "player") {
          try { p.ws.close(4001, "replaced"); } catch {}
        }
      }
      const playerCount = existing.filter(p => p.a.role === "player" && p.a.uid !== uid).length;
      if (playerCount >= MAX_PLAYERS) {
        this.send(ws, { t: "full", max: MAX_PLAYERS });
        // stay connected as spectator so the client can offer spectating
        role = "spectator";
      } else role = "player";
    }
    if (role === "spectator") {
      const specCount = existing.filter(p => p.a.role === "spectator").length;
      if (specCount >= MAX_SPECTATORS) {
        this.send(ws, { t: "full", max: MAX_SPECTATORS, spectator: true });
        try { ws.close(4002, "spectator full"); } catch {}
        return;
      }
      uid = uid || ("guest-" + Math.random().toString(36).slice(2, 10));
    }
    const wasEmpty = this.players().length === 0;
    const next = { role, world, uid, name, avatar, joinedAt: Date.now(), pos: null, sleeping: false };
    ws.serializeAttachment(next);
    const meta = this.worldMeta(world);
    let save = null;
    if (role === "player") {
      const rows = this.sql.exec("SELECT data FROM players WHERE uid = ?", uid).toArray();
      if (rows.length) { try { save = JSON.parse(rows[0].data); } catch {} }
      if (wasEmpty) this.saveTime(true);
    }
    this.send(ws, {
      t: "welcome", world, seed: meta.seed, genVersion: meta.genVersion,
      role, uid, time: this.currentTime(), host: this.hostUid(),
      save, peers: this.peers().filter(p => p.ws !== ws && p.a.role !== "pending")
        .map(p => this.publicPeer(p.a)),
      entitySnapshot: this.lastEntitySnapshot,
    });
    this.broadcast({ t: "peer_join", peer: this.publicPeer(next), host: this.hostUid() }, ws);
  }

  chunkDiff(cx, cz) {
    const key = cx + "," + cz;
    let map = this.diffCache.get(key);
    if (map) return map;
    map = new Map();
    const rows = this.sql.exec("SELECT blob FROM chunk_diff WHERE cx = ? AND cz = ?", cx, cz).toArray();
    if (rows.length && rows[0].blob) {
      const buf = new Uint8Array(rows[0].blob);
      const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      for (let i = 0; i + 4 <= buf.byteLength; i += 4) {
        const v = view.getUint32(i, true);
        map.set(v & 0x7fff, (v >>> 15) & 0xff);
      }
    }
    if (this.diffCache.size > 1024) this.diffCache.clear();
    this.diffCache.set(key, map);
    return map;
  }
  persistChunk(cx, cz) {
    const map = this.chunkDiff(cx, cz);
    const buf = new Uint8Array(map.size * 4);
    const view = new DataView(buf.buffer);
    let i = 0;
    for (const [idx, id] of map) { view.setUint32(i, (idx & 0x7fff) | ((id & 0xff) << 15), true); i += 4; }
    this.sql.exec(`INSERT INTO chunk_diff (cx, cz, blob, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(cx, cz) DO UPDATE SET blob = excluded.blob, updated_at = excluded.updated_at`,
      cx, cz, buf, Date.now());
  }

  onWantChunks(ws, msg) {
    const list = Array.isArray(msg.chunks) ? msg.chunks.slice(0, 256) : [];
    const out = [];
    for (const c of list) {
      const cx = Math.floor(Number(c[0])), cz = Math.floor(Number(c[1]));
      if (!(cx >= 0 && cx < 54 && cz >= 0 && cz < 54)) continue;
      const map = this.chunkDiff(cx, cz);
      out.push([cx, cz, [...map.entries()]]);
    }
    this.send(ws, { t: "chunk_diffs", chunks: out });
  }

  applyEdit(uid, x, y, z, oldId, newId, logIt) {
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    const idx = (x - cx * 16) + (z - cz * 16) * 16 + y * 256;
    this.chunkDiff(cx, cz).set(idx, newId);
    this.persistChunk(cx, cz);
    if (logIt) {
      this.sql.exec("INSERT INTO edit_log (uid, x, y, z, old_id, new_id, at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        uid, x, y, z, oldId | 0, newId, Date.now());
      // prune occasionally
      if (Math.random() < 0.02) {
        this.sql.exec(`DELETE FROM edit_log WHERE seq <=
          (SELECT MAX(seq) FROM edit_log) - 20000`);
      }
    }
  }

  onEdit(ws, att, msg) {
    if (att.role !== "player") return;
    const now = Date.now();
    att.editWindow = (att.editWindow || []).filter(t => now - t < 1000);
    if (att.editWindow.length >= 40) return;
    att.editWindow.push(now);
    ws.serializeAttachment(att);
    const edits = Array.isArray(msg.edits) ? msg.edits.slice(0, 64) : [msg];
    const accepted = [];
    for (const e of edits) {
      const x = Math.floor(Number(e.x)), y = Math.floor(Number(e.y)), z = Math.floor(Number(e.z));
      const newId = Math.floor(Number(e.id));
      if (!(x >= 1 && x < WORLD_W - 1 && z >= 1 && z < WORLD_W - 1 && y >= 1 && y < WORLD_H)) continue;
      if (!(newId >= 0 && newId <= 40)) continue;
      if (newId === 12 || newId === 13 || newId === 14) continue; // no bedrock/water/lava placement
      this.applyEdit(att.uid, x, y, z, e.old, newId, true);
      accepted.push({ x, y, z, id: newId, by: att.uid });
      // breaking a chest/furnace clears its block entity
      if (newId === 0) {
        this.sql.exec("DELETE FROM block_entities WHERE x = ? AND y = ? AND z = ?", x, y, z);
      }
    }
    if (accepted.length) this.broadcast({ t: "edit", edits: accepted });
  }

  onPos(ws, att, msg) {
    if (att.role !== "player") return;
    att.pos = {
      x: clampNum(msg.x, 0, WORLD_W, 0), y: clampNum(msg.y, 0, WORLD_H + 40, 64),
      z: clampNum(msg.z, 0, WORLD_W, 0),
      yaw: clampNum(msg.yaw, -Math.PI * 2, Math.PI * 2, 0),
      pitch: clampNum(msg.pitch, -1.6, 1.6, 0),
      held: Math.floor(clampNum(msg.held, 0, 999, 0)),
      swing: msg.swing ? 1 : 0, sneak: msg.sneak ? 1 : 0, fly: msg.fly ? 1 : 0,
      hp: clampNum(msg.hp, 0, 20, 20),
    };
    ws.serializeAttachment(att);
    this.broadcast({ t: "pos", uid: att.uid, pos: att.pos }, ws);
  }

  onEntitySnapshot(ws, att, msg) {
    if (att.role !== "player" || this.hostUid() !== att.uid) return;
    const snap = Array.isArray(msg.entities) ? msg.entities.slice(0, 160) : [];
    this.lastEntitySnapshot = snap;
    this.broadcast({ t: "entity_snapshot", entities: snap }, ws);
  }

  // Relayed gameplay events (host-authoritative mob/drop logic):
  // spawn_drop, mob_hit, pickup_grant, player_hit, arrow_shoot, explosion, sound
  onEvent(ws, att, msg) {
    if (att.role !== "player") return;
    const ev = msg.ev;
    if (!ev || typeof ev.kind !== "string") return;
    const allowed = ["spawn_drop","mob_hit","pickup_grant","player_hit","arrow_shoot",
      "explosion","mob_sound","drop_remove","heal"];
    if (!allowed.includes(ev.kind)) return;
    ev.from = att.uid;
    const out = { t: "event", ev };
    if (ev.to) {
      const target = this.peers().find(p => p.a.uid === ev.to);
      if (target) this.send(target.ws, out);
    } else {
      this.broadcast(out, ws);
    }
  }

  onBlockEntity(ws, att, msg) {
    if (att.role !== "player") return;
    const x = Math.floor(Number(msg.x)), y = Math.floor(Number(msg.y)), z = Math.floor(Number(msg.z));
    if (!(x >= 0 && x < WORLD_W && z >= 0 && z < WORLD_W && y >= 0 && y < WORLD_H)) return;
    if (msg.action === "get") {
      const rows = this.sql.exec(
        "SELECT kind, data FROM block_entities WHERE x = ? AND y = ? AND z = ?", x, y, z).toArray();
      let data = null;
      if (rows.length) { try { data = JSON.parse(rows[0].data); } catch {} }
      // chest lock: one opener at a time (30s lease, refreshed by set)
      if (data && data.lockUid && data.lockUid !== att.uid &&
          Date.now() - (data.lockAt || 0) < 30000) {
        return this.send(ws, { t: "block_entity", x, y, z, locked: true });
      }
      if (data) { data.lockUid = att.uid; data.lockAt = Date.now(); }
      return this.send(ws, { t: "block_entity", x, y, z, data });
    }
    if (msg.action === "set") {
      const data = msg.data && typeof msg.data === "object" ? msg.data : {};
      data.lockUid = att.uid; data.lockAt = Date.now();
      const json = JSON.stringify(data).slice(0, 16384);
      this.sql.exec(`INSERT INTO block_entities (x, y, z, kind, data) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(x, y, z) DO UPDATE SET kind = excluded.kind, data = excluded.data`,
        x, y, z, String(msg.kind || "chest").slice(0, 16), json);
      this.broadcast({ t: "block_entity", x, y, z, data }, ws);
    }
    if (msg.action === "unlock") {
      const rows = this.sql.exec(
        "SELECT data FROM block_entities WHERE x = ? AND y = ? AND z = ?", x, y, z).toArray();
      if (rows.length) {
        try {
          const data = JSON.parse(rows[0].data);
          if (data.lockUid === att.uid) {
            delete data.lockUid; delete data.lockAt;
            this.sql.exec("UPDATE block_entities SET data = ? WHERE x = ? AND y = ? AND z = ?",
              JSON.stringify(data), x, y, z);
          }
        } catch {}
      }
    }
  }

  onPlayerSave(ws, att, msg) {
    if (att.role !== "player") return;
    const data = msg.data && typeof msg.data === "object" ? msg.data : null;
    if (!data) return;
    const json = JSON.stringify(data).slice(0, 32768);
    this.sql.exec(`INSERT INTO players (uid, name, data, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(uid) DO UPDATE SET name = excluded.name, data = excluded.data,
      updated_at = excluded.updated_at`, att.uid, att.name, json, Date.now());
  }

  onSleep(ws, att, msg) {
    if (att.role !== "player") return;
    att.sleeping = !!msg.sleeping;
    ws.serializeAttachment(att);
    this.broadcast({ t: "sleep", uid: att.uid, sleeping: att.sleeping });
    const ps = this.players();
    const t = this.currentTime();
    const isNight = t > 12500 && t < 23500;
    if (isNight && ps.length && ps.every(p => p.a.sleeping)) {
      this.metaSet("worldTime", 1000);
      this.metaSet("timeSavedAt", Date.now());
      this.metaSet("timeActive", 1);
      for (const p of ps) { p.a.sleeping = false; p.ws.serializeAttachment(p.a); }
      this.broadcast({ t: "time", time: 1000, slept: true });
    }
  }

  onStamp(ws, att, msg) {
    const now = Date.now();
    if (now - (att.lastStamp || 0) < 1200) return;
    att.lastStamp = now;
    ws.serializeAttachment(att);
    const text = String(msg.text || "").slice(0, 24);
    if (text) this.broadcast({ t: "stamp", uid: att.uid, name: att.name, text });
  }

  onRestoreHistory(ws, att, msg) {
    if (att.role !== "player" || att.world !== "creative") return;
    const count = Math.max(1, Math.min(500, Math.floor(Number(msg.count) || 50)));
    const rows = this.sql.exec(
      "SELECT seq, x, y, z, old_id FROM edit_log ORDER BY seq DESC LIMIT ?", count).toArray();
    const edits = [];
    for (const r of rows) {
      this.applyEdit(att.uid, r.x, r.y, r.z, 0, r.old_id, false);
      edits.push({ x: r.x, y: r.y, z: r.z, id: r.old_id, by: att.uid });
      this.sql.exec("DELETE FROM edit_log WHERE seq = ?", r.seq);
    }
    if (edits.length) this.broadcast({ t: "edit", edits, restored: true });
    this.send(ws, { t: "restore_done", count: edits.length });
  }

  async webSocketClose(ws) {
    const att = ws.deserializeAttachment() || {};
    if (att.role === "player" || att.role === "spectator") {
      // small delay so attachment list settles before host recompute
      const remaining = this.players().filter(p => p.ws !== ws);
      if (att.role === "player" && remaining.length === 0) this.saveTime(false);
      this.broadcast({
        t: "peer_leave", uid: att.uid, host: remaining.length
          ? remaining.sort((a, b) => a.a.joinedAt - b.a.joinedAt)[0].a.uid : null,
        entitySnapshot: this.lastEntitySnapshot,
      }, ws);
    }
  }
  async webSocketError(ws) { return this.webSocketClose(ws); }
}
