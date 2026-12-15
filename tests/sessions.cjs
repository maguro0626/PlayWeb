// Node 22+. Run Wrangler on 8787 with default settings, and on 8788 with
// --var PW_LOCAL_PLAY:1. This exercises the actual DO protocol on loopback.
// It does not certify game UI, Firebase credentials, or end-to-end play.
const assert = require('node:assert/strict');
const { setTimeout: sleep } = require('node:timers/promises');
const games = 'reversi shogi uno daihugou majan hanahuda tetris suica blockblast minesweeper breakout jump snake mofusen knockback survivors rpg caring bandstudio taiko starrhythm'.split(' ');
const peers = new Set();
async function connect(path, port = 8788) {
  const ws = new WebSocket('ws://127.0.0.1:' + port + path);
  peers.add(ws);
  const messages = [];
  ws.onmessage = e => messages.push(JSON.parse(e.data));
  await new Promise((resolve,reject) => {
    ws.onopen = resolve;
    ws.onerror = e => reject(e.error || Error('Cannot connect to ' + port));
  });
  return {
    messages, send: data => ws.send(JSON.stringify(data)),
    async wait(t, test = () => true) {
      const deadline = Date.now() + 4500;
      do {
        const i = messages.findIndex(m => m.t === t && test(m));
        if (i !== -1) return messages.splice(i,1)[0];
        await sleep(6);
      } while (Date.now() < deadline);
      throw Error(path + ' missing ' + t + ' got ' + messages.map(m=>m.t+' '+(m.reason||'')).join(','));
    },
    close: () => ws.close(1000)
  };
}
async function check(game) {
  const id = crypto.randomUUID();
  const floor = async name => {
    const c = await connect('/ws?floor=5');
    c.send({ t:'join', name, id:id + name, x:1400,y:1300 });
    await c.wait('snapshot');
    return c;
  };
  const a = await floor('A'), b = await floor('B');
  a.send({ t:'sit',machineId:game,recruiting:true });
  await b.wait('seat',m=>m.machineId===game && m.status==='recruiting');
  b.send({ t:'match_req',to:id+'A',machineId:game });
  const {session} = await a.wait('match_go');
  assert.equal((await b.wait('match_go')).session,session);
  const join = async (role, name) => {
    const c = await connect('/ws/session?id='+session);
    c.send({ t:'hello',game,role,machineId:game,clientId:id+name,name,lastSeq:1 });
    c.welcome = await c.wait('welcome');
    return c;
  };
  let h = await join('host','A');
  let g = await join('guest','B');
  const s = await join('spectator','C');
  assert.equal(s.welcome.specOff,false);
  h.send({t:'ready'});g.send({t:'ready'});
  if (h.welcome.capacity===4) h.send({t:'action',data:{kind:'start'}});
  const start = await h.wait('start');
  assert.equal((await g.wait('start')).seed,start.seed);
  const view = (await s.wait('start')).snapshot;
  const hidden = ['majan','uno','hanahuda','daihugou'].includes(game);
  if (hidden) {
    assert.ok(view.hands.every(hand=>hand===null));
    assert.ok(start.snapshot.hands[0] && !start.snapshot.hands[1]);
    assert.ok(!view.deck && !view.wall && !view.deadWall);
  }
  const board = hidden || ['reversi','shogi'].includes(game);
  if (!board) {
    h.send({t:'snapshot',data:{score:123}});
    for (const c of [g,s]) assert.equal((await c.wait('snapshot')).data.score,123);
  } else if (game==='reversi' || game==='shogi') {
    h.send({t:'action', data:game==='shogi'?{kind:'move',from:[6,4],to:[5,4]}:{i:19}});
    const played = await g.wait('state');
    assert.deepEqual((await s.wait('state')).snapshot.board,played.snapshot.board);
  }
  if (game==='snake') {
    // 観戦用の部分情報からワールドを作り直さない。5秒を過ぎても元のホストを保持。
    h.close();
    await sleep(5600);
    assert.ok(!g.messages.some(m=>m.t==='host_migrated'));
    h=await join('host','A');
    assert.equal(h.welcome.seat,0);
    assert.equal(h.welcome.hostSeat,0);
    assert.equal(h.welcome.phase,'playing');
    assert.equal(h.welcome.snapBySeat[0].score,123);
    console.log('PASS snake retained host after 5.6 s');
  }
  h.send({t:'spec_allow',on:false});
  await s.wait('spec_off',m=>!m.on);
  s.messages.length=0;
  h.send({t:'event',kind:'progress',data:{score:456}});
  await g.wait('event');
  g.close();await sleep(60);
  g=await join('guest','B');
  assert.equal(g.welcome.seat,1);
  assert.equal(g.welcome.phase,'playing');
  if (!board) assert.equal(g.welcome.snapBySeat[0].score,123);
  const q = await join('guest','D');
  assert.equal(q.welcome.snapshot,null);
  assert.deepEqual(q.welcome.log,[]);
  await q.wait('queued');
  h.send({t:'spec_allow',on:true});
  await s.wait('spec_off',m=>m.on);
  await s.wait(board?'state':'snapshot');
  assert.ok(!s.messages.some(m=>m.t==='event'));
  h.send({t:'finish',data:{winner:0}});
  for (const c of [g,h,s]) await c.wait('finished');
  h.send({t:'rematch'});g.send({t:'rematch'});
  await q.wait('promoted');
  for (const c of [g,h,s,q]) assert.equal((await c.wait('start')).round,2);
  a.send({t:'stand',machineId:game});
  await b.wait('seat',m=>m.machineId===game && m.status==='empty');
  console.log('PASS',game,hidden?'hands masked':board?'move':'snapshot', 'OFF, reconnect, queue, round 2');
}
(async()=>{
  try {
    const anon=await connect('/ws/session?id='+crypto.randomUUID(),8787);
    anon.send({t:'hello',game:'reversi',role:'host',clientId:'guest'});
    assert.match((await anon.wait('error')).reason,/ログイン/);
    console.log('PASS login required on default configuration');
    for (const game of process.argv.length>2?process.argv.slice(2):games) {
      console.log('CHECK',game);
      try { await check(game); }
      finally { for(const ws of peers) ws.close(); peers.clear(); }
    }
  } finally { for(const ws of peers) ws.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
