/* 端末内の実プレイ数。台のランキング・報酬・アカウントの同期とは別に、
   1ゲーム1行だけを保存する。観戦や待機、リロードだけでは増やさない。 */
(function () {
  'use strict';
  const params = new URLSearchParams(location.search);
  const watching = params.get('pw_role') === 'spectator' || params.get('pw_spectate') === '1' || params.get('spectate') === '1';
  // 対人戦は pw_session.js が開始確定時に記録。NPCは各ゲームの実プレイを使う。
  const remote = params.has('pw_room') && !params.get('pw_npc');
  const seen = new Map();
  let dbReady;
  function database() {
    if (!dbReady) {
      dbReady = new Promise((resolve, reject) => {
        const open = indexedDB.open('playweb-plays', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('games', {keyPath:'id'});
        open.onsuccess = () => {
          open.result.onversionchange = () => { open.result.close(); dbReady = null; };
          resolve(open.result);
        };
        open.onerror = () => reject(open.error);
      }).catch(error => { dbReady = null; throw error; });
    }
    return dbReady;
  }

  // 同時に開いたタブの加算を失わないよう、読み出しと更新を同じトランザクションで行う。
  async function record(id) {
    const last = Date.now();
    try {
      const db = await database();
      const tx = db.transaction('games','readwrite');
      const store = tx.objectStore('games');
      const get = store.get(id);
      get.onsuccess = () => store.put({id, plays:(get.result?.plays || 0) + 1, last});
      tx.onabort = () => console.warn('プレイ回数を保存できませんでした。');
    } catch (_) {
      // 保存を許可しないブラウザでもゲームを止めない。
      console.warn('プレイ記録を利用できません。');
    }
  }
  function start(id) {
    if (!watching && !remote) record(id);
  }
  // 開始ボタンがないゲームでは、同じ対局の2手目や「待った」を数えない。
  function once(id, run = true) {
    if (seen.get(id) === run) return;
    seen.set(id, run);
    start(id);
  }
  function match(id, round) {
    // 観戦から正式に参加した場合も、サーバーの参加確定を優先する。
    if (remote && seen.get(id) !== round) {
      seen.set(id, round);
      record(id);
    }
  }
  async function read(id) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const store = db.transaction('games').objectStore('games');
      const get = id ? store.get(id) : store.getAll();
      get.onsuccess = () => resolve(get.result);
      get.onerror = () => reject(get.error);
    });
  }
  window.PWPlays = {start, once, match, read};
})();
