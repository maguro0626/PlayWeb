# PlayWeb 仮想ゲームセンター — Cloudflare 側ソース（フェーズ1）

PlayWeb を大型仮想ゲームセンター化する構想のバックエンド側ソースです。
ログイン・セーブは現行の Firebase を残し、フロアのプレゼンス／観戦／対戦中継だけを
Cloudflare Workers + Durable Objects に載せるハイブリッド構成のうち、
Cloudflare 側だけを実装しています。**このリポジトリは実装のみで、デプロイは未実施です。**

## 現在の状態（重要）

- **Cloudflare アカウントは未登録です。** アカウント登録はユーザー本人の作業であり、
  本人の登録が終わるまでデプロイはできません（現時点でデプロイ未実施）。
- コードは未設定・素の状態でも構文が正しいことを `node --check` で確認済みです。
- Workers Free プラン前提です。Free プランは無料枠を超過しても**自動課金されず**、
  その日の処理が停止して UTC 0時（日本時間 9時）にリセットされる仕様です。

## 構成

| ファイル | 役割 |
|---|---|
| `wrangler.toml` | Worker 名 `playweb-arcade`、Durable Objects バインディング `FLOOR`（クラス `FloorDO`、SQLite storage backend 前提の migration `v1`） |
| `package.json` | `"type": "module"`（ES Modules）と構文チェック用スクリプト |
| `src/index.js` | Worker エントリ。`/health` 応答、WebSocket アップグレードを `?floor=N` で FloorDO へ振り分け、CORS は同一オリジン前提の最小限 |
| `src/floor_do.js` | Durable Object クラス `FloorDO`。フロア内の全ロジック（下記） |

### FloorDO が担当すること

- 参加/退出管理：プレイヤーID・名前・アバター番号パーツ・状態アイコン
- 位置中継：受信は随時、配信は**視界内フィルタ**（座標距離 `VIEW_RADIUS = 900` 以内）＋
  **最大5回/秒/人**のスロットル間引き
- WebSocket Hibernation API（`ctx.acceptWebSocket`）で無料枠の duration 消費を抑制。
  プレイヤー情報は WebSocket の attachment に保持し、休止復帰後も復元可能
- 席状態：台IDごとに `{ seats, status: empty | playing | recruiting }` を保持し、
  `join / sit / stand / spectate` で更新・配信。観戦は1台10人まで、席は1台最大4席
- スタンプ中継：連打クールダウン **1.5秒/人**
- 台戦績の SQLite 保存（`ctx.storage.sql`）：後述の2テーブル
- 定員 **30人/フロア**：満員時は `{ t: 'full', suggestFloor: floor + 1 }` を返して切断し、
  次フロア番号を案内する（同じマップの2号フロア方式）

### SQLite テーブル

```sql
CREATE TABLE machine_stats (
  machine_id  TEXT PRIMARY KEY,
  holder_name TEXT NOT NULL DEFAULT '',  -- 通算ハイスコア保持者（台のヌシ）
  high_score  INTEGER NOT NULL DEFAULT 0,
  plays       INTEGER NOT NULL DEFAULT 0 -- 総プレイ回数
);
CREATE TABLE daily_ranking (
  machine_id TEXT NOT NULL,
  day        TEXT NOT NULL,  -- JST の YYYY-MM-DD
  name       TEXT NOT NULL,
  score      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (machine_id, day, name)  -- 同一プレイヤーは自己ベストのみ
);
```

## プロトコル仕様

接続先：`wss://<Worker のホスト>/ws?floor=1`（フロア番号は1始まり）。
すべてのメッセージは JSON で、`t` フィールドが種別です。

### クライアント → サーバ

| `t` | 追加フィールド | 説明 |
|---|---|---|
| `join` | `id`, `name`, `avatar`（番号パーツのオブジェクト）, `icon`, `x`, `y` | フロア参加。満員時は `full` が返り切断される |
| `move` | `x`, `y`, `icon`（任意） | 位置更新。配信は視界内＋最大5回/秒に間引かれる |
| `sit` | `machineId`, `recruiting`（任意・真で対戦相手募集中） | 台に座る |
| `stand` | なし | 席を立つ（観戦も終了する） |
| `spectate` | `machineId`, `on`（`false` で観戦終了） | 台を観戦する |
| `stamp` | `stamp`（スタンプID） | スタンプ送信。1.5秒/人のクールダウン中は破棄される |
| `record_score` | `machineId`, `score`, `name`（任意） | スコア記録。戦績を更新し `stats` を配信する |
| `get_stats` | `machineId` | 台戦績の取得。`stats` が返る |
| `ping` | `ts`（任意） | 疎通確認。`pong` が返る |

### サーバ → クライアント

| `t` | 追加フィールド | 説明 |
|---|---|---|
| `snapshot` | `floor`, `capacity`, `you`, `players[]`, `machines{}` | `join` 直後に本人へ。現在の全プレイヤーと全台の席状態 |
| `pos` | `id`, `name`, `avatar`, `icon`, `x`, `y`, `machineId`, `spectating` / 退出時は `gone: true` | 位置・参加・退出の通知（視界内のみ配信） |
| `seat` | `machineId`, `seats[]`, `status`, `spectators[]` | 台の席状態の更新 |
| `stamp` | `id`, `name`, `stamp`, `ts` | スタンプ中継 |
| `stats` | `machineId`, `holderName`, `highScore`, `plays`, `day`, `daily[{name, score}]` | 台戦績（通算保持者・今日のランキング上位10件） |
| `full` | `floor`, `suggestFloor` | 満員。`suggestFloor` のフロアへ再接続すること |
| `pong` | `ts` | `ping` への応答 |

### 隠し情報のマスク方針（観戦）

観戦者には「プレイヤー本人に見えている情報」だけを中継します。麻雀の他家の手牌など
本人にも見えていない情報は、ゲーム状態オブジェクトの `hidden` フィールド配下に
入れる規約とし、サーバ側の `stripHidden()` で再帰的に除去してから中継します
（クライアント側のマスクには頼りません）。フェーズ1ではゲーム状態そのものの中継は
未実装で、`spectate` 処理内のコメントにこの設計を明記しています。

## デプロイ手順（アカウント登録後）

> **前提：Cloudflare アカウント登録はユーザー本人の作業です。**
> 現時点でアカウント未登録のため、以下の手順は未実施です。

1. ユーザー本人が https://dash.cloudflare.com/ でアカウントを登録する。
2. このディレクトリで Wrangler を用意する（例：`npx wrangler@latest --version`）。
3. ログインする：`npx wrangler login`
4. 疎通確認を兼ねてデプロイする：`npx wrangler deploy`
   - 初回デプロイで `wrangler.toml` の migration `v1` が適用され、
     `FloorDO` が SQLite storage backend で作成されます。
5. 発行された URL（例：`https://playweb-arcade.<サブドメイン>.workers.dev`）を確認し、
   `https://…/health` が `{ "ok": true, ... }` を返すことを確認する。
6. 下記のとおりクライアント側に Worker URL を設定する。

ローカル開発は `npx wrangler dev` で行えます（Durable Objects もローカルで動作します）。

## クライアント側（arcade_net.js）の設定方法

クライアント側の接続モジュール `arcade_net.js`（PlayWeb 本体側・フェーズ1の別作業）で、
デプロイ後に発行された Worker のホストを `WORKER_URL` に設定してください。

```js
// arcade_net.js の先頭付近
// デプロイ前は空文字にしておくと、クライアントは接続を試みずソロプレイにフォールバックする想定
export const WORKER_URL = "wss://playweb-arcade.<サブドメイン>.workers.dev";

// 接続時はフロア番号をクエリで付ける:
//   new WebSocket(`${WORKER_URL}/ws?floor=${floor}`)
// full を受けたら suggestFloor で再接続する。
```

- `WORKER_URL` は `https://` ではなく `wss://` で書くこと（`/health` 確認だけは `https://`）。
- カスタムドメインを使う場合は、そのホスト名に置き換えること。

## 構文チェック

```sh
node --check src/index.js
node --check src/floor_do.js
# または
npm run check
```
