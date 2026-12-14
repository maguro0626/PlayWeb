// PrayCraft worker: chunk generation + lighting + meshing off the main thread.
import { genChunk, BLOCKS, TILE_ID, WORLD_H, idx, isOpaque } from './praycraft_core.js';

const ATLAS_COLS = 16, ATLAS_ROWS = 8;

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'gen') {
    const data = genChunk(m.seed, m.mode, m.cx, m.cz);
    if (m.diffs) for (const [i, id] of m.diffs) data[i] = id;
    self.postMessage({ type: 'gen', id: m.id, cx: m.cx, cz: m.cz, data: data.buffer }, [data.buffer]);
  } else if (m.type === 'mesh') {
    const chunks = m.chunks.map(b => b ? new Uint8Array(b) : null);
    const out = buildMesh(chunks);
    const transfer = [];
    for (const part of [out.opaque, out.trans]) if (part) transfer.push(part.pos.buffer, part.uv.buffer, part.light.buffer, part.shade.buffer, part.index.buffer);
    self.postMessage({ type: 'mesh', id: m.id, cx: m.cx, cz: m.cz, opaque: out.opaque, trans: out.trans }, transfer);
  }
};

// chunks: 3x3 grid, index (dx+1)+(dz+1)*3, center = 4. Local coords: center chunk 0..15.
function makeGetter(chunks) {
  return (x, y, z) => {
    if (y < 0) return 12; // bedrock below
    if (y >= WORLD_H) return 0;
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    if (cx < -1 || cx > 1 || cz < -1 || cz > 1) return 0;
    const c = chunks[(cx + 1) + (cz + 1) * 3];
    if (!c) return 0;
    return c[idx(x - cx * 16, y, z - cz * 16)];
  };
}

// Light volume covers center chunk plus a 1-block border: 18 x 128 x 18.
const LW = 18;
const lidx = (x, y, z) => (x + 1) + (z + 1) * LW + y * LW * LW;
function computeLight(get) {
  const sky = new Uint8Array(LW * WORLD_H * LW);
  const blk = new Uint8Array(LW * WORLD_H * LW);
  // BFS may enqueue a cell several times as its level improves;
  // size generously and guard writes (overflow silently corrupts light).
  const queue = new Int32Array(LW * WORLD_H * LW * 4);
  // sky: column scan seeds
  let qh = 0, qt = 0;
  for (let z = -1; z <= 16; z++) for (let x = -1; x <= 16; x++) {
    let level = 15;
    for (let y = WORLD_H - 1; y >= 0; y--) {
      const id = get(x, y, z);
      if (isOpaque(id)) { level = 0; }
      else if (id !== 0 && BLOCKS[id].liquid) level = Math.max(0, level - 2);
      else if (id !== 0 && (id === 8 || id === 31)) level = Math.max(0, level - 1);
      if (level > 0 && !isOpaque(id)) {
        sky[lidx(x, y, z)] = level;
        if (level > 1) queue[qt++] = lidx(x, y, z);
      }
      if (level === 0 && y < 100) {
        // still need to scan below for emissive seeds; handled separately
      }
    }
  }
  bfs(get, sky, queue, qh, qt);
  // block light seeds
  qt = 0;
  for (let z = -1; z <= 16; z++) for (let x = -1; x <= 16; x++) for (let y = 0; y < WORLD_H; y++) {
    const id = get(x, y, z);
    if (id && BLOCKS[id].light > 0) {
      blk[lidx(x, y, z)] = BLOCKS[id].light;
      queue[qt++] = lidx(x, y, z);
    }
  }
  bfs(get, blk, queue, 0, qt);
  return { sky, blk };
}
const DIRS = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
function bfs(get, light, queue, qh, qt) {
  while (qh < qt) {
    const i = queue[qh++];
    const y = Math.floor(i / (LW * LW));
    const rem = i - y * LW * LW;
    const z = Math.floor(rem / LW) - 1;
    const x = (rem % LW) - 1;
    const level = light[i];
    if (level <= 1) continue;
    for (const [dx, dy, dz] of DIRS) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (nx < -1 || nx > 16 || nz < -1 || nz > 16 || ny < 0 || ny >= WORLD_H) continue;
      const nid = get(nx, ny, nz);
      if (isOpaque(nid)) continue;
      let cost = 1;
      if (nid === 8 || nid === 31) cost = 2;
      else if (nid && BLOCKS[nid].liquid) cost = 2;
      const nl = level - cost;
      const ni = lidx(nx, ny, nz);
      if (nl > light[ni]) { light[ni] = nl; if (qt < queue.length) queue[qt++] = ni; }
    }
  }
}

// Face tables: dir, shade, 4 corners [x,y,z, u,v, aoSide1, aoSide2, aoCorner offsets]
const FACES = [
  { d: [1,0,0],  shade: 0.62, tile: 1, c: [[1,0,1,0,0],[1,1,1,0,1],[1,1,0,1,1],[1,0,0,1,0]] },
  { d: [-1,0,0], shade: 0.62, tile: 1, c: [[0,0,0,0,0],[0,1,0,0,1],[0,1,1,1,1],[0,0,1,1,0]] },
  { d: [0,1,0],  shade: 1.0,  tile: 0, c: [[0,1,1,0,0],[1,1,1,1,0],[1,1,0,1,1],[0,1,0,0,1]] },
  { d: [0,-1,0], shade: 0.5,  tile: 2, c: [[0,0,0,0,0],[1,0,0,1,0],[1,0,1,1,1],[0,0,1,0,1]] },
  { d: [0,0,1],  shade: 0.8,  tile: 1, c: [[0,0,1,0,0],[0,1,1,0,1],[1,1,1,1,1],[1,0,1,1,0]] },
  { d: [0,0,-1], shade: 0.8,  tile: 1, c: [[1,0,0,0,0],[1,1,0,0,1],[0,1,0,1,1],[0,0,0,1,0]] },
];
function tileUV(tileName, u, v) {
  const t = TILE_ID[tileName] || 0;
  const col = t % ATLAS_COLS, row = Math.floor(t / ATLAS_COLS);
  const inset = 0.02;
  return [
    (col + inset + u * (1 - inset * 2)) / ATLAS_COLS,
    1 - (row + 1 - inset - v * (1 - inset * 2)) / ATLAS_ROWS,
  ];
}

function buildMesh(chunks) {
  const get = makeGetter(chunks);
  const { sky, blk } = computeLight(get);
  const parts = {
    opaque: { pos: [], uv: [], light: [], shade: [], index: [] },
    trans: { pos: [], uv: [], light: [], shade: [], index: [] },
  };
  const lightAt = (x, y, z) => {
    if (x < -1 || x > 16 || z < -1 || z > 16 || y < 0 || y >= WORLD_H) return [y >= WORLD_H ? 15 : 0, 0];
    const i = lidx(x, y, z);
    return [sky[i], blk[i]];
  };
  function quad(part, verts, tileName, skyL, blkL, shade, aos) {
    const base = part.pos.length / 3;
    for (let i = 0; i < 4; i++) {
      const v = verts[i];
      part.pos.push(v[0], v[1], v[2]);
      const [u, vv] = tileUV(tileName, v[3], v[4]);
      part.uv.push(u, vv);
      part.light.push(skyL / 15, blkL / 15);
      part.shade.push(shade * (aos ? aos[i] : 1));
    }
    // flip quad diagonal for AO anisotropy
    if (aos && aos[0] + aos[2] < aos[1] + aos[3]) part.index.push(base, base + 1, base + 3, base + 1, base + 2, base + 3);
    else part.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  function box(part, x, y, z, x0, y0, z0, x1, y1, z1, def, skyL, blkL) {
    const quads = [
      { s: .62, t: def.tiles[1], v: [[x1,y0,z1,0,0],[x1,y1,z1,0,1],[x1,y1,z0,1,1],[x1,y0,z0,1,0]] },
      { s: .62, t: def.tiles[1], v: [[x0,y0,z0,0,0],[x0,y1,z0,0,1],[x0,y1,z1,1,1],[x0,y0,z1,1,0]] },
      { s: 1, t: def.tiles[0], v: [[x0,y1,z1,0,0],[x1,y1,z1,1,0],[x1,y1,z0,1,1],[x0,y1,z0,0,1]] },
      { s: .5, t: def.tiles[2], v: [[x0,y0,z0,0,0],[x1,y0,z0,1,0],[x1,y0,z1,1,1],[x0,y0,z1,0,1]] },
      { s: .8, t: def.tiles[1], v: [[x0,y0,z1,0,0],[x0,y1,z1,0,1],[x1,y1,z1,1,1],[x1,y0,z1,1,0]] },
      { s: .8, t: def.tiles[1], v: [[x1,y0,z0,0,0],[x1,y1,z0,0,1],[x0,y1,z0,1,1],[x0,y0,z0,1,0]] },
    ];
    for (const q of quads) quad(part, q.v.map(v => [x + v[0], y + v[1], z + v[2], v[3], v[4]]), q.t, skyL, blkL, q.s, null);
  }

  for (let y = 0; y < WORLD_H; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const id = get(x, y, z);
    if (!id) continue;
    const def = BLOCKS[id];
    // special shapes sit in opaque cells whose own light is 0;
    // borrow the light from the cell above instead.
    const [ownSky, ownBlk] = lightAt(x, y, z);
    const [aboveSky, aboveBlk] = lightAt(x, y + 1, z);
    const cSky = Math.max(ownSky, aboveSky), cBlk = Math.max(ownBlk, aboveBlk);
    if (def.shape === 'torch') {
      box(parts.opaque, x, y, z, .42, 0, .42, .58, .62, .58, def, Math.max(cSky, 12), Math.max(cBlk, 12));
      continue;
    }
    if (def.shape === 'cross') {
      const s = Math.max(cSky, 6), b = cBlk;
      quad(parts.opaque, [[x+.12,y,z+.12,0,0],[x+.12,y+.9,z+.12,0,1],[x+.88,y+.9,z+.88,1,1],[x+.88,y,z+.88,1,0]], def.tiles[1], s, b, 1, null);
      quad(parts.opaque, [[x+.88,y,z+.12,0,0],[x+.88,y+.9,z+.12,0,1],[x+.12,y+.9,z+.88,1,1],[x+.12,y,z+.88,1,0]], def.tiles[1], s, b, 1, null);
      continue;
    }
    if (def.shape === 'bed') { box(parts.opaque, x, y, z, 0, 0, 0, 1, .55, 1, def, cSky, cBlk); continue; }
    if (def.shape === 'door') { box(parts.opaque, x, y, z, 0, 0, .38, 1, 1, .62, def, Math.max(cSky, 5), cBlk); continue; }
    if (def.shape === 'dooropen') { box(parts.opaque, x, y, z, .38, 0, 0, .62, 1, 1, def, Math.max(cSky, 5), cBlk); continue; }
    if (def.shape === 'cactus') { box(parts.opaque, x, y, z, .06, 0, .06, .94, 1, .94, def, cSky, cBlk); continue; }

    const isTrans = def.liquid || id === 10 || id === 26;
    const part = isTrans ? parts.trans : parts.opaque;
    for (const f of FACES) {
      const nx = x + f.d[0], ny = y + f.d[1], nz = z + f.d[2];
      const nid = get(nx, ny, nz);
      if (isOpaque(nid)) continue;
      if (nid === id && (def.liquid || id === 8 || id === 31 || id === 10 || id === 26)) continue;
      if (def.liquid && nid && BLOCKS[nid].liquid) continue;
      if (!def.liquid && nid && BLOCKS[nid].liquid && f.d[1] === 1) { /* top face under liquid still drawn */ }
      const [sL, bL] = lightAt(nx, ny, nz);
      const topShrink = def.liquid && get(x, y + 1, z) !== id ? 0.875 : 1;
      const verts = f.c.map(c => [x + c[0], y + c[1] * (c[1] ? topShrink : 1), z + c[2], c[3], c[4]]);
      // vertex AO from the two edge neighbours + corner in the face plane
      let aos = null;
      if (!def.liquid) {
        aos = f.c.map(c => {
          const axis = f.d[0] !== 0 ? 0 : f.d[1] !== 0 ? 1 : 2;
          const others = [0, 1, 2].filter(a => a !== axis);
          const base = [nx, ny, nz];
          const off = [0, 0, 0];
          off[others[0]] = c[others[0]] ? 1 : -1;
          const s1 = isOpaque(get(base[0] + off[0], base[1] + off[1], base[2] + off[2])) ? 1 : 0;
          off[others[0]] = 0; off[others[1]] = c[others[1]] ? 1 : -1;
          const s2 = isOpaque(get(base[0] + off[0], base[1] + off[1], base[2] + off[2])) ? 1 : 0;
          off[others[0]] = c[others[0]] ? 1 : -1;
          const cor = isOpaque(get(base[0] + off[0], base[1] + off[1], base[2] + off[2])) ? 1 : 0;
          const ao = (s1 && s2) ? 0 : 3 - (s1 + s2 + cor);
          return [0.55, 0.72, 0.87, 1][ao];
        });
      }
      quad(part, verts, def.tiles[f.tile], Math.max(sL, def.light), Math.max(bL, def.light), f.shade, aos);
    }
  }
  const finish = (p) => p.index.length ? {
    pos: new Float32Array(p.pos), uv: new Float32Array(p.uv),
    light: new Float32Array(p.light), shade: new Float32Array(p.shade),
    index: new Uint32Array(p.index),
  } : null;
  return { opaque: finish(parts.opaque), trans: finish(parts.trans) };
}
