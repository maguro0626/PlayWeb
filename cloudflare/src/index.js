// PlayWeb 仮想ゲームセンター - Worker エントリポイント
//
// 役割:
// - /health への疎通確認応答
// - WebSocket アップグレード要求をフロア番号 (?floor=1 等) で
//   対応する FloorDO (Durable Object) へ振り分ける
//
// 定員について:
// - 1フロアの定員は 30 人 (FloorDO 側で判定)。
// - 満員判定は接続数を持つ FloorDO でしかできないため、満員時は
//   FloorDO が { t: 'full', suggestFloor: floor + 1 } を返して切断する。
//   クライアント (arcade_net.js) は suggestFloor を見て次のフロアへ
//   再接続すること。この Worker は floor パラメータをそのまま DO へ渡す。
//
// CORS:
// - 本番は PlayWeb 本体と同一オリジン (同一サイト) からの利用を前提とし、
//   ワイルドカードでの許可はしない。クロスオリジンの通常リクエストには
//   Access-Control-Allow-Origin を付けない (ブラウザがブロックする)。
//   同一オリジンのプリフライトだけ最小限応答する。

import { FloorDO } from "./floor_do.js";
import { PrayCraftDO } from "./praycraft_do.js";
import { GameSessionDO } from "./game_session_do.js";

export { FloorDO, PrayCraftDO, GameSessionDO };

function parseFloor(url) {
  const raw = url.searchParams.get("floor");
  const n = Number.parseInt(raw ?? "1", 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  // 異常なフロア番号で DO が無限に増えるのを防ぐ上限
  return Math.min(n, 9999);
}

function isSameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true; // Origin なし (同一オリジン GET / curl 等) は許可
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

export default {
  /**
   * @param {Request} request
   * @param {{ FLOOR: DurableObjectNamespace }} env
   */
  async fetch(request, env) {
    const url = new URL(request.url);

    // 疎通確認
    if (url.pathname === "/health") {
      return Response.json({
        ok: true,
        service: "playweb-arcade",
        version: 6,
        praycraft: true,
        session: true,
        turnGames: true,
        realtimeGames: true,
        rhythmGames: true,
        time: new Date().toISOString(),
      });
    }

    // CORS プリフライト: 同一オリジンのみ最小限応答
    if (request.method === "OPTIONS") {
      if (!isSameOrigin(request)) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": request.headers.get("Origin") ?? "",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Upgrade, Connection",
          Vary: "Origin",
        },
      });
    }

    if (url.pathname !== "/ws" && url.pathname !== "/" && url.pathname !== "/ws/praycraft" && url.pathname !== "/ws/session") {
      return new Response("Not Found", { status: 404 });
    }

    // WebSocket アップグレード以外は受け付けない
    const upgrade = request.headers.get("Upgrade");
    if (!upgrade || upgrade.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", {
        status: 426,
        headers: { Upgrade: "websocket" },
      });
    }

    // PrayCraft: ワールドは survival / creative の2インスタンス固定
    if (url.pathname === "/ws/praycraft") {
      if (!env.PRAYCRAFT) {
        return new Response("PRAYCRAFT binding is not configured", { status: 500 });
      }
      const world = url.searchParams.get("world") === "creative" ? "creative" : "survival";
      const id = env.PRAYCRAFT.idFromName(`praycraft-${world}`);
      return env.PRAYCRAFT.get(id).fetch(request);
    }

    // GameSessionDO: 1対戦=1インスタンス (?id=<sessionUUID>)
    if (url.pathname === "/ws/session") {
      if (!env.SESSION) {
        return new Response("SESSION binding is not configured", { status: 500 });
      }
      const sid = (url.searchParams.get("id") || "").slice(0, 128);
      if (!sid) return new Response("session id required", { status: 400 });
      const id = env.SESSION.idFromName(`session-${sid}`);
      return env.SESSION.get(id).fetch(request);
    }

    if (!env.FLOOR) {
      return new Response("FLOOR binding is not configured", { status: 500 });
    }

    // フロア番号ごとに 1 つの Durable Object インスタンスへ振り分ける
    const floor = parseFloor(url);
    const id = env.FLOOR.idFromName(`floor-${floor}`);
    const stub = env.FLOOR.get(id);

    // DO 側でフロア番号を参照できるようヘッダで引き渡す
    const forward = new Request(request);
    forward.headers.set("X-Floor-Number", String(floor));
    return stub.fetch(forward);
  },
};
