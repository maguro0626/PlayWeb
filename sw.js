const CACHE_NAME = 'game-platform-cache-v251';
/* 実行時キャッシュ（バージョンをまたいで保持する）。
   ゲーム本体や画像は「初めて開いた時」にここへ入り、更新のたびに
   消えることがない。更新で消えるのは下のコアキャッシュだけ。 */
const RUNTIME_CACHE = 'game-platform-runtime-v1';

// フロアを通信なしで描画できるようにコアを事前キャッシュする。
// ⚠️ cache.addAll は原子的：リストのファイルが1つでも存在しないと
// インストール全体が失敗する。実在するファイルだけを書くこと。
// 各ゲームのHTML・乙女ゲームの画像/音声は事前キャッシュしない
// （開いた時に実行時キャッシュへ入る方式に v78 で変更。以前は
// 画像だけで数十MBあり、更新のたびに全再ダウンロードが走っていた）。
const urlsToCache = [
  'index.html',
  'arcade.html',
  'lib/arcade-night.webp',
  'arcade_data.js',
  'arcade_net.js',
  'arcade_live.js',
  'pw_session.js',
  'pw_turn.js',
  'pw_realtime.js',
  'pw_rhythm.js',
  'arcade_sound.js?v=251',
  'arcade_gacha.js',
  'arcade_slot.js',
  'arcade_fun.js',
  'pw_currency.js',
  'arcade_specview.js',
  'arcade_3d.js?v=251',
  'updates.js?v=251',
  'arcade_art.js',
  'arcade_avatar.js',
  'arcade_hall.js',
  'lib/arcade-a.webp',
  'lib/arcade-b.webp',
  'pw_render.js',
  'pw_stage.js',
  'lib/three185/three.core.min.js',
  'lib/three185/three.module.min.js',
  'lib/three185/examples/jsm/geometries/RoundedBoxGeometry.js',
  'lib/three185/examples/jsm/utils/BufferGeometryUtils.js',
  'arcade_npcplay.js',
  'lib/pixi_loader.js',
  'lib/pixi.min.js.b64.1',
  'lib/pixi.min.js.b64.2',
  'lib/three_loader.js',
  'lib/tex_data.js',
  'lib/three.min.js.b64.1',
  'lib/three.min.js.b64.2',
  'lib/three.min.js.b64.3',
  'friends.js',
  'account.js',
  'praycraft.html',
  'praycraft.js',
  'praycraft_core.js',
  'praycraft_worker.js',
  'match.js',
  'manifest.json',
  'icon-192.png',
];
const CORE_SET = new Set(urlsToCache.map(u => new URL(u, self.location.href).pathname));
/* 任意キャッシュ: 失敗してもインストールを止めない（本体未配置でも安全） */
const optionalToCache = [
  'lib/three185/examples/jsm/environments/RoomEnvironment.js'];

// インストール時にコアだけを事前キャッシュする
self.addEventListener('install', event => {
  // 新バージョンは待たずに即有効化する（ポータルの更新ボタンと連動）
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(urlsToCache.map(u => new Request(u, {cache:'reload'})))
      .then(() => Promise.allSettled(optionalToCache.map(u => cache.add(new Request(u, {cache:'reload'}))))))
  );
});

// ポータルの更新ボタンからの即時有効化リクエスト
self.addEventListener('message', event => {
  if (event.data?.type === 'GET_VERSION') event.ports[0]?.postMessage(CACHE_NAME.split('-').pop());
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function isAssetRequest(url) {
  return /\.(png|jpe?g|gif|webp|svg|mp3|wav|ogg|ico)$/i.test(url.pathname);
}

/* push上限対策でHTMLから切り出したゲーム本体JS（v247）。
   事前キャッシュには入れないが、HTMLと同様に
   HTTPキャッシュ再検証＋更新時の実行時キャッシュ破棄の対象にする。
   これをしないと、新しいHTML＋古い本体JSの組み合わせで動く恐れがある。 */
const GAME_BODY_JS = /\/(survivors_main[12]|taiko_(data|3d|main)|starrhythm_(data|main)|rpg_(main|3d|view))\.js$/i;

// 通信の処理
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 外部（CDN・Firebase等）は素通し

  // 更新確認を実行時キャッシュに残さない。オフライン時にも古い結果を使わない。
  if (url.pathname === self.location.pathname) return;

  // コア：バージョンと同期したキャッシュ優先（なければネット→コアキャッシュへ）
  if (CORE_SET.has(url.pathname)) {
    // 現在の版への直リンクもオフラインで開く。未来の版のURLはネットへ通す。
    const currentPage = url.pathname.endsWith('/arcade.html') &&
      CACHE_NAME.endsWith('-v' + url.searchParams.get('v'));
    event.respondWith(
      caches.open(CACHE_NAME).then(cache =>
        cache.match(req, {ignoreSearch:currentPage}).then(hit => hit || fetch(req).then(res => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        }))
      )
    );
    return;
  }

  // 画像・音声：キャッシュ優先（初回だけネットから取得して実行時キャッシュへ）
  if (isAssetRequest(url)) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(cache =>
        cache.match(req).then(hit => hit || fetch(req).then(res => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        }))
      )
    );
    return;
  }

  // それ以外（各ゲームのHTMLなど）：ネット優先で常に最新を取りに行き、
  // 取得できたら実行時キャッシュに控えを残す。オフライン時は控えを返す。
  // HTMLは HTTP キャッシュを再検証させて取りに行く（GitHub Pages の
  // max-age=600 のせいで「ネット優先」でも古い控えが返ることがあったため）。
  const isHtml = req.mode === 'navigate' || /\.html$/i.test(url.pathname)
    || GAME_BODY_JS.test(url.pathname);
  event.respondWith(
    fetch(req, isHtml ? { cache: 'no-cache' } : undefined).then(res => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(RUNTIME_CACHE).then(cache => cache.put(req, copy));
      }
      return res;
    }).catch(() =>
      caches.open(RUNTIME_CACHE).then(cache => cache.match(req)).then(hit => {
        if (hit) return hit;
        throw new Error('offline and not cached');
      })
    )
  );
});

// 古いキャッシュのお掃除（実行時キャッシュは残す）
// ＋ 新バージョンが有効化されたら、実行時キャッシュ内のゲームHTMLと
// 切り出し済みゲーム本体JS（GAME_BODY_JS）だけを破棄する。これで
// 「ホームの更新ボタンで更新が見つかった」あとは、次にゲームを開いた時に
// 必ず新しいゲームが落ちてくるようになる。
// 画像・音声パート等の資産は消さない（再ダウンロードさせないため）。
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.filter(name => name.startsWith('game-platform-cache-') && name !== CACHE_NAME)
          .map(name => caches.delete(name))
      );
    }).then(() =>
      caches.open(RUNTIME_CACHE).then(cache =>
        cache.keys().then(reqs => Promise.all(
          reqs.filter(r => { const p = new URL(r.url).pathname;
            return /\.html$/i.test(p) || GAME_BODY_JS.test(p); })
            .map(r => cache.delete(r))
        ))
      )
    ).then(() => self.clients.claim())
  );
});
