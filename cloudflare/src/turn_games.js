// PlayWeb ターン制・カード系 DO権威エンジン (v245 / マルチ第2波)
// 山札・手札・壁牌はこの状態の中だけにあり、project() が
// プレイヤー別 allowlist 投影を作る（自分の手札だけ実物、他家と
// 観戦者は枚数のみ）。クライアントは入力を送るだけで、合法手検証・
// 配牌・CPU補充・切断代打は全部ここ（GameSessionDO内）で決まる。
// 参照方式: boardgame.io の master + playerView（秘匿投影）と同型。

export const TURN_CAPACITY = { shogi: 2, hanahuda: 2, majan: 4, uno: 4, daihugou: 4 };
export const isTurnGame = (g) => Object.prototype.hasOwnProperty.call(TURN_CAPACITY, g);

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clone = (o) => JSON.parse(JSON.stringify(o));
let uidSeq = 1;
const uid = () => uidSeq++;

function baseState(game, humans, names, round) {
  const cap = TURN_CAPACITY[game];
  const players = [];
  for (let i = 0; i < cap; i++) {
    const human = humans.includes(i);
    players.push({ name: human ? (names[i] || 'プレイヤー') : 'CPU' + (i + 1), cpu: !human, score: 0 });
  }
  return { game, players, turn: 0, phase: 'play', winner: null, resultText: '', log: [], round: round || 1, moveNo: 0 };
}
function say(st, text) { st.log.push(text); if (st.log.length > 40) st.log = st.log.slice(-40); }
function finish(st, winner, text) { st.phase = 'finished'; st.winner = winner; st.resultText = text; say(st, text); }

export function createTurnGame(game, humans, names, round) {
  const st = baseState(game, humans, names, round);
  if (game === 'shogi') initShogi(st);
  else if (game === 'uno') initUno(st);
  else if (game === 'daihugou') initDaihugou(st);
  else if (game === 'hanahuda') initHanahuda(st);
  else if (game === 'majan') initMajan(st);
  return st;
}

// 投影: 秘匿情報はここで原理的に落とす。viewer=-1 は観戦者。
export function projectTurn(st, viewer) {
  const out = clone(st);
  delete out.deck; delete out.wall; delete out.deadWall; delete out.posHist;
  if (st.game === 'hanahuda') out.deckCount = st.deck.length;
  if (Array.isArray(st.hands) && st.game !== 'shogi') {
    // 将棋の持ち駒は公開情報。それ以外の手札は本人のみ
    out.hands = st.hands.map((h, i) => i === viewer ? h : null);
    out.handCounts = st.hands.map(h => h.length);
  }
  if (st.game === 'majan') {
    out.wallCount = st.wall.length;
    if (out.pending) { // 鳴き選択肢は本人だけ
      const p = out.pending;
      p.myOptions = (viewer >= 0 && p.options[viewer]) || [];
      p.waiting = Object.keys(p.options).map(Number).filter(s => !(s in p.decisions));
      delete p.options; delete p.decisions; delete p.cpuDecisions;
    }
    delete out.uraInd; delete out.furitenTiles;
    // 結果の表示には翻・符・役・点数だけを使う。終局時にも手牌を漏らさない。
    if (out.result && viewer !== out.result.winner) delete out.result.hand;
    out.myFuriten = viewer >= 0 ? !!st.furiten[viewer] : false;
    if (viewer !== st.turn) out.drawn = null; // ツモ牌は本人だけ
  }
  if (st.game === 'uno' && out.pendingChallenge) {
    // +4が正当だったかはチャレンジ解決まで伏せる
    delete out.pendingChallenge.hadColor;
  }
  out.you = viewer;
  return out;
}

// action 適用。戻り値 {ok,error}
export function actTurn(st, seat, action) {
  if (!st || st.phase !== 'play') return { ok: false, error: '対局中ではありません' };
  if (st.players[seat]?.cpu && !(st.game === 'majan' && action?.kind === 'next')) {
    return { ok: false, error: 'この局はCPUが代打中です' };
  }
  if (action && action.kind === 'resign') {
    if (st.game === 'shogi' || st.game === 'hanahuda') {
      finish(st, 1 - seat, st.players[seat].name + ' の投了。' + st.players[1 - seat].name + ' の勝ち');
    } else {
      // 4人戦の途中退出はCPU代打に切り替えて対局を続ける
      st.players[seat].cpu = true; st.players[seat].name += '（CPU代打）';
      say(st, st.players[seat].name + ' に交代しました');
      if (st.game === 'majan' && st.pending && st.pending.options[seat] && !(seat in st.pending.decisions))
        st.pending.decisions[seat] = cpuCallDecision(st, seat);
    }
    return { ok: true };
  }
  const fn = { shogi: actShogi, uno: actUno, daihugou: actDaihugou, hanahuda: actHanahuda, majan: actMajan }[st.game];
  const r = fn(st, seat, action || {});
  if (r.ok) st.moveNo++;
  return r;
}

// CPUの手番/判断を1手進める。進めたら true。
export function cpuStepTurn(st) {
  if (!st || st.phase !== 'play') return false;
  if (st.game === 'majan' && st.pending) {
    // 人間の鳴き判断待ちなら進めない（CPU分は決定済み）
    const waitingHuman = Object.keys(st.pending.options).some(s => !st.players[s].cpu && !(s in st.pending.decisions));
    if (waitingHuman) return false;
    resolveMajanPending(st); return true;
  }
  const seat = st.turn;
  if (!st.players[seat] || !st.players[seat].cpu) {
    // UNOのチャレンジ判断・花札こいこい判断は turn 以外が持つ場合がある
    if (st.game === 'uno' && st.pendingChallenge && st.players[st.pendingChallenge.target].cpu) { cpuUnoChallenge(st); return true; }
    if (st.game === 'hanahuda' && st.koiDecision != null && st.players[st.koiDecision].cpu) { cpuHanahudaKoi(st); return true; }
    return false;
  }
  const fn = { shogi: cpuShogi, uno: cpuUno, daihugou: cpuDaihugou, hanahuda: cpuHanahuda, majan: cpuMajan }[st.game];
  fn(st, seat);
  st.moveNo++;
  return true;
}
export function cpuPendingTurn(st) {
  if (!st || st.phase !== 'play') return false;
  if (st.game === 'majan' && st.pending)
    return !Object.keys(st.pending.options).some(s => !st.players[s].cpu && !(s in st.pending.decisions));
  if (st.players[st.turn] && st.players[st.turn].cpu) return true;
  if (st.game === 'uno' && st.pendingChallenge && st.players[st.pendingChallenge.target].cpu) return true;
  if (st.game === 'hanahuda' && st.koiDecision != null && st.players[st.koiDecision].cpu) return true;
  return false;
}
// 切断期限切れ: 2人戦は不戦敗、4人戦はCPU代打
export function takeoverTurn(st, seat) {
  if (!st || st.phase !== 'play') return;
  if (st.game === 'shogi' || st.game === 'hanahuda') {
    finish(st, 1 - seat, st.players[seat].name + ' が戻らなかったため ' + st.players[1 - seat].name + ' の勝ち');
  } else if (!st.players[seat].cpu) {
    st.players[seat].cpu = true;
    say(st, st.players[seat].name + ' は切断のためCPU代打になりました');
    if (st.game === 'majan' && st.pending && st.pending.options[seat] && !(seat in st.pending.decisions))
      st.pending.decisions[seat] = cpuCallDecision(st, seat);
  }
}

/* ================= 将棋 ================= */
const SG_BACK = ['KY', 'KE', 'GI', 'KI', 'OU', 'KI', 'GI', 'KE', 'KY'];
const SG_NAME = { FU: '歩', KY: '香', KE: '桂', GI: '銀', KI: '金', KA: '角', HI: '飛', OU: '玉' };
function initShogi(st) {
  const b = Array.from({ length: 9 }, () => new Array(9).fill(null));
  for (let c = 0; c < 9; c++) {
    b[0][c] = { t: SG_BACK[c], o: 1, p: false };
    b[2][c] = { t: 'FU', o: 1, p: false };
    b[6][c] = { t: 'FU', o: 0, p: false };
    b[8][c] = { t: SG_BACK[c], o: 0, p: false };
  }
  b[1][1] = { t: 'HI', o: 1, p: false }; b[1][7] = { t: 'KA', o: 1, p: false };
  b[7][1] = { t: 'KA', o: 0, p: false }; b[7][7] = { t: 'HI', o: 0, p: false };
  st.board = b; st.hands = [[], []]; st.turn = (st.round - 1) % 2; // 再戦で先後交代
  st.lastMove = null; st.posHist = [shogiKey(st)];
  say(st, '対局開始。' + st.players[st.turn].name + '（先手）の番です');
}
function shogiKey(st) {
  let s = st.turn + '|';
  for (const row of st.board) for (const p of row) s += p ? p.o + p.t + (p.p ? '+' : '') : '..';
  s += '|' + st.hands.map(h => h.slice().sort().join(',')).join('/');
  return s;
}
// 駒の移動先（盤上・味方駒は除く）。owner 0=先手(上向き -1)
function sgMoves(board, r, c) {
  const p = board[r][c]; if (!p) return [];
  const f = p.o === 0 ? -1 : 1;
  const gold = [[f, -1], [f, 0], [f, 1], [0, -1], [0, 1], [-f, 0]];
  let steps = [], slides = [];
  const t = p.t;
  if (p.p && (t === 'FU' || t === 'KY' || t === 'KE' || t === 'GI')) steps = gold;
  else if (t === 'FU') steps = [[f, 0]];
  else if (t === 'KY') slides = [[f, 0]];
  else if (t === 'KE') steps = [[2 * f, -1], [2 * f, 1]];
  else if (t === 'GI') steps = [[f, -1], [f, 0], [f, 1], [-f, -1], [-f, 1]];
  else if (t === 'KI') steps = gold;
  else if (t === 'OU') steps = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  else if (t === 'KA') { slides = [[-1,-1],[-1,1],[1,-1],[1,1]]; if (p.p) steps = [[-1,0],[1,0],[0,-1],[0,1]]; }
  else if (t === 'HI') { slides = [[-1,0],[1,0],[0,-1],[0,1]]; if (p.p) steps = [[-1,-1],[-1,1],[1,-1],[1,1]]; }
  const out = [];
  for (const [dr, dc] of steps) {
    const rr = r + dr, cc = c + dc;
    if (rr < 0 || rr > 8 || cc < 0 || cc > 8) continue;
    const q = board[rr][cc];
    if (!q || q.o !== p.o) out.push([rr, cc]);
  }
  for (const [dr, dc] of slides) {
    let rr = r + dr, cc = c + dc;
    while (rr >= 0 && rr <= 8 && cc >= 0 && cc <= 8) {
      const q = board[rr][cc];
      if (!q) out.push([rr, cc]);
      else { if (q.o !== p.o) out.push([rr, cc]); break; }
      rr += dr; cc += dc;
    }
  }
  return out;
}
function sgInCheck(board, owner) {
  let kr = -1, kc = -1;
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const p = board[r][c]; if (p && p.t === 'OU' && p.o === owner) { kr = r; kc = c; }
  }
  if (kr < 0) return false;
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const p = board[r][c];
    if (p && p.o !== owner && sgMoves(board, r, c).some(([rr, cc]) => rr === kr && cc === kc)) return true;
  }
  return false;
}
function sgLegalMoves(st, owner) {
  const out = [];
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const p = st.board[r][c]; if (!p || p.o !== owner) continue;
    for (const [rr, cc] of sgMoves(st.board, r, c)) {
      const promoOpts = sgPromoOptions(p, r, rr);
      for (const promote of promoOpts) {
        if (sgAfterMoveInCheck(st, r, c, rr, cc, promote)) continue;
        out.push({ from: [r, c], to: [rr, cc], promote });
      }
    }
  }
  // 打ち駒
  const kinds = [...new Set(st.hands[owner])];
  for (const t of kinds) {
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
      if (st.board[r][c]) continue;
      if (!sgDropOk(st, owner, t, r, c)) continue;
      out.push({ drop: t, to: [r, c] });
    }
  }
  return out;
}
function sgPromoOptions(p, fromR, toR) {
  if (p.p || p.t === 'OU' || p.t === 'KI') return [false];
  const zone = p.o === 0 ? (r) => r <= 2 : (r) => r >= 6;
  if (!zone(fromR) && !zone(toR)) return [false];
  const dead = (p.t === 'FU' || p.t === 'KY') ? (p.o === 0 ? toR === 0 : toR === 8)
    : p.t === 'KE' ? (p.o === 0 ? toR <= 1 : toR >= 7) : false;
  return dead ? [true] : [false, true];
}
function sgAfterMoveInCheck(st, r, c, rr, cc, promote) {
  const board = st.board.map(row => row.slice());
  const p = { ...board[r][c] }; if (promote) p.p = true;
  board[rr][cc] = p; board[r][c] = null;
  return sgInCheck(board, p.o);
}
function sgDropOk(st, owner, t, r, c) {
  if ((t === 'FU' || t === 'KY') && (owner === 0 ? r === 0 : r === 8)) return false;
  if (t === 'KE' && (owner === 0 ? r <= 1 : r >= 7)) return false;
  if (t === 'FU') { // 二歩
    for (let rr = 0; rr < 9; rr++) { const p = st.board[rr][c]; if (p && p.o === owner && p.t === 'FU' && !p.p) return false; }
  }
  // 自玉が王手のままになる打ちは不可
  const board = st.board.map(row => row.slice());
  board[r][c] = { t, o: owner, p: false };
  if (sgInCheck(board, owner)) return false;
  // 打ち歩詰め（近似: 歩打ちで相手に合法手が無ければ不可）
  if (t === 'FU' && sgInCheck(board, 1 - owner)) {
    const sim = { board, hands: st.hands, turn: 1 - owner };
    if (sgLegalMoves(sim, 1 - owner).length === 0) return false;
  }
  return true;
}
function actShogi(st, seat, a) {
  if (st.turn !== seat) return { ok: false, error: '相手の番です' };
  const legal = sgLegalMoves(st, seat);
  let mv = null;
  if (a.kind === 'move' && Array.isArray(a.from) && Array.isArray(a.to))
    mv = legal.find(m => m.from && m.from[0] === a.from[0] && m.from[1] === a.from[1] && m.to[0] === a.to[0] && m.to[1] === a.to[1] && !!m.promote === !!a.promote)
      || legal.find(m => m.from && m.from[0] === a.from[0] && m.from[1] === a.from[1] && m.to[0] === a.to[0] && m.to[1] === a.to[1]);
  else if (a.kind === 'drop' && Array.isArray(a.to))
    mv = legal.find(m => m.drop === a.piece && m.to[0] === a.to[0] && m.to[1] === a.to[1]);
  if (!mv) return { ok: false, error: 'その手は指せません' };
  applyShogiMove(st, seat, mv);
  return { ok: true };
}
function applyShogiMove(st, seat, mv) {
  const [tr, tc] = mv.to;
  let label;
  if (mv.drop) {
    st.board[tr][tc] = { t: mv.drop, o: seat, p: false };
    st.hands[seat].splice(st.hands[seat].indexOf(mv.drop), 1);
    label = SG_NAME[mv.drop] + '打';
  } else {
    const [fr, fc] = mv.from;
    const p = st.board[fr][fc];
    const cap = st.board[tr][tc];
    if (cap) st.hands[seat].push(cap.t);
    st.board[tr][tc] = { t: p.t, o: seat, p: p.p || !!mv.promote };
    st.board[fr][fc] = null;
    label = SG_NAME[p.t] + (mv.promote ? '成' : '') + (cap ? '（' + SG_NAME[cap.t] + 'を取る）' : '');
  }
  st.lastMove = { from: mv.from || null, to: mv.to, drop: mv.drop || null };
  say(st, st.players[seat].name + ': ' + (9 - tc) + '一二三四五六七八九'[tr] + label);
  st.turn = 1 - seat;
  // 詰み・千日手
  if (sgLegalMoves(st, st.turn).length === 0) {
    finish(st, seat, '詰み。' + st.players[seat].name + ' の勝ち');
    return;
  }
  const key = shogiKey(st);
  st.posHist.push(key);
  if (st.posHist.filter(k => k === key).length >= 4) finish(st, -1, '千日手により引き分け');
  else if (sgInCheck(st.board, st.turn)) say(st, '王手！');
}
function cpuShogi(st, seat) {
  const legal = sgLegalMoves(st, seat);
  if (!legal.length) { finish(st, 1 - seat, st.players[1 - seat].name + ' の勝ち'); return; }
  const val = { FU: 1, KY: 3, KE: 3, GI: 5, KI: 6, KA: 8, HI: 10, OU: 0 };
  let best = null, bestScore = -1e9;
  for (const m of legal) {
    let s = Math.random() * 2;
    const cap = st.board[m.to[0]][m.to[1]];
    if (cap) s += val[cap.t] * 10;
    if (m.promote) s += 4;
    if (s > bestScore) { bestScore = s; best = m; }
  }
  applyShogiMove(st, seat, best);
}

/* ================= UNO ================= */
function unoDeck() {
  const deck = [];
  for (const c of ['r', 'y', 'g', 'b']) {
    deck.push({ id: uid(), c, v: '0' });
    for (let n = 1; n <= 9; n++) for (let k = 0; k < 2; k++) deck.push({ id: uid(), c, v: String(n) });
    for (const v of ['skip', 'rev', '+2']) for (let k = 0; k < 2; k++) deck.push({ id: uid(), c, v });
  }
  for (let k = 0; k < 4; k++) deck.push({ id: uid(), c: 'w', v: 'wild' });
  for (let k = 0; k < 4; k++) deck.push({ id: uid(), c: 'w', v: '+4' });
  return shuffle(deck);
}
function initUno(st) {
  st.deck = unoDeck(); st.discard = []; st.hands = [[], [], [], []];
  for (let n = 0; n < 7; n++) for (let p = 0; p < 4; p++) st.hands[p].push(st.deck.pop());
  let top = st.deck.pop();
  while (top.c === 'w') { st.deck.unshift(top); top = st.deck.pop(); }
  st.discard.push(top);
  st.color = top.c; st.dir = 1; st.turn = (st.round - 1) % 4;
  st.drewThisTurn = false; st.pendingChallenge = null; st.unoDeclared = [false, false, false, false];
  say(st, 'UNO開始。場札は ' + unoLabel(top) + '。' + st.players[st.turn].name + ' の番です');
}
const UNO_COLOR_NAME = { r: '赤', y: '黄', g: '緑', b: '青', w: 'ワイルド' };
function unoLabel(card) {
  const v = { skip: 'スキップ', rev: 'リバース', wild: 'ワイルド', '+2': 'ドロー2', '+4': 'ドロー4' }[card.v] || card.v;
  return UNO_COLOR_NAME[card.c] + v;
}
function unoTop(st) { return st.discard[st.discard.length - 1]; }
function unoPlayable(st, card) {
  const top = unoTop(st);
  return card.c === 'w' || card.c === st.color || card.v === top.v;
}
function unoDrawCards(st, seat, n) {
  for (let i = 0; i < n; i++) {
    if (!st.deck.length) {
      const top = st.discard.pop();
      st.deck = shuffle(st.discard); st.discard = [top];
      if (!st.deck.length) break;
    }
    st.hands[seat].push(st.deck.pop());
  }
}
function unoNext(st, from, steps) { return ((from + st.dir * steps) % 4 + 4) % 4; }
function actUno(st, seat, a) {
  if (a.kind === 'challenge' || a.kind === 'accept4') {
    const pc = st.pendingChallenge;
    if (!pc || pc.target !== seat) return { ok: false, error: 'チャレンジできる場面ではありません' };
    resolveUnoChallenge(st, a.kind === 'challenge');
    return { ok: true };
  }
  if (a.kind === 'callout') { // UNO宣言忘れ指摘
    const t = a.target | 0;
    if (t < 0 || t > 3 || st.hands[t].length !== 1 || st.unoDeclared[t] || t === seat)
      return { ok: false, error: '指摘できる相手がいません' };
    unoDrawCards(st, t, 2);
    say(st, st.players[seat].name + ' がUNO宣言忘れを指摘。' + st.players[t].name + ' は2枚引いた');
    return { ok: true };
  }
  if (st.pendingChallenge) return { ok: false, error: 'ドロー4の判断待ちです' };
  if (st.turn !== seat) return { ok: false, error: '相手の番です' };
  if (a.kind === 'draw') {
    if (st.drewThisTurn) return { ok: false, error: 'もう引いています' };
    unoDrawCards(st, seat, 1); st.drewThisTurn = true;
    say(st, st.players[seat].name + ' が1枚引いた');
    return { ok: true };
  }
  if (a.kind === 'pass') {
    if (!st.drewThisTurn) return { ok: false, error: '先に山札から引いてください' };
    st.drewThisTurn = false; st.turn = unoNext(st, seat, 1);
    return { ok: true };
  }
  if (a.kind === 'play') {
    const idx = st.hands[seat].findIndex(c => c.id === a.id);
    if (idx < 0) return { ok: false, error: 'そのカードを持っていません' };
    const card = st.hands[seat][idx];
    if (!unoPlayable(st, card)) return { ok: false, error: '場札と色か数字・記号が合っていません' };
    if (st.drewThisTurn && card.id !== st.hands[seat][st.hands[seat].length - 1].id)
      return { ok: false, error: '引いたカードだけ出せます' };
    if (card.c === 'w' && !['r', 'y', 'g', 'b'].includes(a.color))
      return { ok: false, error: '色を選んでください' };
    playUnoCard(st, seat, idx, a.color, !!a.uno);
    return { ok: true };
  }
  return { ok: false, error: '不明な操作です' };
}
function playUnoCard(st, seat, idx, color, declaredUno) {
  const hadColor = st.hands[seat].some((c, i) => i !== idx && c.c === st.color);
  const [card] = st.hands[seat].splice(idx, 1);
  st.discard.push(card);
  st.color = card.c === 'w' ? color : card.c;
  st.drewThisTurn = false;
  st.unoDeclared[seat] = st.hands[seat].length === 1 ? declaredUno : false;
  say(st, st.players[seat].name + ': ' + unoLabel(card) + (card.c === 'w' ? '（' + UNO_COLOR_NAME[color] + '）' : '')
    + (st.hands[seat].length === 1 && declaredUno ? ' UNO!' : ''));
  if (st.hands[seat].length === 0) {
    const pts = st.hands.reduce((s, h) => s + h.reduce((x, c) =>
      x + (c.c === 'w' ? 50 : ['skip', 'rev', '+2'].includes(c.v) ? 20 : Number(c.v)), 0), 0);
    st.players[seat].score += pts;
    finish(st, seat, st.players[seat].name + ' の上がり！ ' + pts + '点獲得');
    return;
  }
  if (card.v === 'skip') { st.turn = unoNext(st, seat, 2); say(st, st.players[unoNext(st, seat, 1)].name + ' はスキップ'); }
  else if (card.v === 'rev') { st.dir *= -1; st.turn = unoNext(st, seat, 1); say(st, '進行方向が逆になった'); }
  else if (card.v === '+2') {
    const t = unoNext(st, seat, 1);
    unoDrawCards(st, t, 2); say(st, st.players[t].name + ' は2枚引いてスキップ');
    st.turn = unoNext(st, seat, 2);
  } else if (card.v === '+4') {
    const t = unoNext(st, seat, 1);
    st.pendingChallenge = { from: seat, target: t, hadColor };
    st.turn = t; // 判断が終わるまで target の番として止める
    say(st, st.players[t].name + ' はチャレンジするか4枚引くか選んでください');
  } else st.turn = unoNext(st, seat, 1);
}
function resolveUnoChallenge(st, challenge) {
  const pc = st.pendingChallenge; st.pendingChallenge = null;
  if (challenge && pc.hadColor) {
    unoDrawCards(st, pc.from, 4);
    say(st, 'チャレンジ成功！ ' + st.players[pc.from].name + ' が代わりに4枚引いた');
    st.turn = pc.target;
  } else if (challenge) {
    unoDrawCards(st, pc.target, 6);
    say(st, 'チャレンジ失敗。' + st.players[pc.target].name + ' は6枚引いてスキップ');
    st.turn = unoNext(st, pc.target, 1);
  } else {
    unoDrawCards(st, pc.target, 4);
    say(st, st.players[pc.target].name + ' は4枚引いてスキップ');
    st.turn = unoNext(st, pc.target, 1);
  }
  st.drewThisTurn = false;
}
function cpuUnoChallenge(st) { resolveUnoChallenge(st, Math.random() < 0.35); }
function cpuUno(st, seat) {
  const hand = st.hands[seat];
  const playable = hand.map((c, i) => [c, i]).filter(([c]) => unoPlayable(st, c));
  if (!playable.length) {
    unoDrawCards(st, seat, 1);
    const drawn = hand[hand.length - 1];
    if (unoPlayable(st, drawn)) {
      const color = drawn.c === 'w' ? cpuUnoColor(hand) : undefined;
      playUnoCard(st, seat, hand.length - 1, color, hand.length === 2);
    } else { say(st, st.players[seat].name + ' が引いてパス'); st.turn = unoNext(st, seat, 1); }
    return;
  }
  // 記号・ワイルドを温存しつつ数字から出す
  playable.sort((a, b) => unoCpuRank(a[0]) - unoCpuRank(b[0]));
  const [card, idx] = playable[0];
  playUnoCard(st, seat, idx, card.c === 'w' ? cpuUnoColor(hand) : undefined, hand.length === 2);
}
function unoCpuRank(c) { return c.c === 'w' ? (c.v === '+4' ? 90 : 80) : ['skip', 'rev', '+2'].includes(c.v) ? 50 : Number(c.v); }
function cpuUnoColor(hand) {
  const counts = { r: 0, y: 0, g: 0, b: 0 };
  for (const c of hand) if (counts[c.c] != null) counts[c.c]++;
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
}

/* ================= 大富豪 ================= */
function dfDeck() {
  const deck = [];
  for (const s of ['S', 'H', 'D', 'C']) for (let r = 3; r <= 15; r++) deck.push({ id: uid(), s, r });
  deck.push({ id: uid(), s: 'J', r: 16 });
  return shuffle(deck);
}
const DF_RANK = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: 'JOKER' };
const dfLabel = (c) => c.s === 'J' ? 'ジョーカー' : ({ S: '♠', H: '♥', D: '♦', C: '♣' }[c.s]) + (DF_RANK[c.r] || c.r);
function initDaihugou(st) {
  const deck = dfDeck();
  st.hands = [[], [], [], []];
  deck.forEach((c, i) => st.hands[i % 4].push(c));
  for (const h of st.hands) h.sort((a, b) => a.r - b.r || a.s.localeCompare(b.s));
  st.field = null; // {cards, rank, count, by, suits}
  st.revolution = false; st.elevenBack = false; st.suitLock = null;
  st.passed = [false, false, false, false]; st.finishedOrder = [];
  st.turn = st.hands.findIndex(h => h.some(c => c.s === 'D' && c.r === 3));
  if (st.turn < 0) st.turn = 0;
  say(st, '大富豪開始。♦3持ちの ' + st.players[st.turn].name + ' から');
}
function dfStrength(st, rank) {
  const rev = st.revolution !== st.elevenBack;
  return rank === 16 ? 99 : rev ? 18 - rank : rank;
}
function dfEvaluate(st, cards) {
  if (!cards.length) return null;
  const jokers = cards.filter(c => c.s === 'J').length;
  const reals = cards.filter(c => c.s !== 'J');
  if (!reals.length) return { rank: 16, count: cards.length, suits: [] };
  if (!reals.every(c => c.r === reals[0].r)) return null;
  return { rank: reals[0].r, count: cards.length, suits: reals.map(c => c.s).sort() };
}
function dfCanPlay(st, cards) {
  const ev = dfEvaluate(st, cards);
  if (!ev) return null;
  const f = st.field;
  if (!f) return ev;
  // スペ3返し
  if (f.rank === 16 && f.count === 1 && cards.length === 1 && cards[0].s === 'S' && cards[0].r === 3) return ev;
  if (ev.count !== f.count) return null;
  if (dfStrength(st, ev.rank) <= dfStrength(st, f.rank)) return null;
  if (st.suitLock && ev.suits.length) {
    // スート縛り: 場と同じスート構成（ジョーカー分は自由）
    const need = st.suitLock.slice();
    for (const s of ev.suits) { const i = need.indexOf(s); if (i < 0) return null; need.splice(i, 1); }
  }
  return ev;
}
function actDaihugou(st, seat, a) {
  if (st.turn !== seat) return { ok: false, error: '相手の番です' };
  if (st.finishedOrder.includes(seat)) return { ok: false, error: 'すでに上がっています' };
  if (a.kind === 'pass') {
    if (!st.field) return { ok: false, error: '場が空の時はパスできません' };
    st.passed[seat] = true;
    say(st, st.players[seat].name + ' はパス');
    dfAdvance(st, seat);
    return { ok: true };
  }
  if (a.kind === 'play') {
    const ids = Array.isArray(a.ids) ? a.ids : [];
    const cards = ids.map(id => st.hands[seat].find(c => c.id === id)).filter(Boolean);
    if (cards.length !== ids.length || !cards.length) return { ok: false, error: 'カードを選んでください' };
    const ev = dfCanPlay(st, cards);
    if (!ev) return { ok: false, error: 'その組み合わせは場に出せません（枚数・強さ・スート縛りを確認）' };
    playDaihugouCards(st, seat, cards, ev);
    return { ok: true };
  }
  return { ok: false, error: '不明な操作です' };
}
function playDaihugouCards(st, seat, cards, ev) {
  const prev = st.field;
  st.hands[seat] = st.hands[seat].filter(c => !cards.includes(c));
  st.field = { cards, rank: ev.rank, count: ev.count, by: seat, suits: ev.suits };
  say(st, st.players[seat].name + ': ' + cards.map(dfLabel).join(' '));
  // スート縛り成立判定
  if (prev && prev.suits.length && ev.suits.length &&
      JSON.stringify(prev.suits) === JSON.stringify(ev.suits) && !st.suitLock) {
    st.suitLock = ev.suits.slice(); say(st, 'スート縛り！');
  }
  if (ev.count >= 4 && ev.rank !== 16) { st.revolution = !st.revolution; say(st, st.revolution ? '革命！' : '反革命！'); }
  if (ev.rank === 11) { st.elevenBack = true; say(st, '11バック！場が流れるまで強さ逆転'); }
  const wentOut = st.hands[seat].length === 0;
  if (wentOut) {
    st.finishedOrder.push(seat);
    say(st, st.players[seat].name + ' が' + st.finishedOrder.length + '位で上がり！');
    if (st.finishedOrder.length >= 3) {
      const last = [0, 1, 2, 3].find(p => !st.finishedOrder.includes(p));
      st.finishedOrder.push(last);
      const titles = ['大富豪', '富豪', '貧民', '大貧民'];
      st.finishedOrder.forEach((p, i) => { st.players[p].score += [3, 2, 1, 0][i]; });
      finish(st, st.finishedOrder[0],
        st.finishedOrder.map((p, i) => titles[i] + ' ' + st.players[p].name).join(' / '));
      return;
    }
  }
  if (ev.rank === 8) { // 8切り
    say(st, '8切り！場が流れた');
    dfClearField(st);
    st.turn = wentOut ? dfNextActive(st, seat) : seat;
    return;
  }
  dfAdvance(st, seat);
}
function dfClearField(st) {
  st.field = null; st.suitLock = null; st.elevenBack = false;
  st.passed = [false, false, false, false];
}
function dfNextActive(st, from) {
  let n = from;
  do { n = (n + 1) % 4; } while (st.finishedOrder.includes(n));
  return n;
}
function dfAdvance(st, from) {
  // 場の主以外全員パス/上がりなら場が流れる
  const active = [0, 1, 2, 3].filter(p => !st.finishedOrder.includes(p));
  if (st.field && active.every(p => p === st.field.by || st.passed[p])) {
    const leader = st.finishedOrder.includes(st.field.by) ? dfNextActive(st, st.field.by) : st.field.by;
    dfClearField(st);
    st.turn = leader;
    say(st, '場が流れた。' + st.players[leader].name + ' の番');
    return;
  }
  let n = from;
  do { n = (n + 1) % 4; } while (st.finishedOrder.includes(n) || st.passed[n]);
  st.turn = n;
}
function cpuDaihugou(st, seat) {
  const hand = st.hands[seat];
  const options = [];
  const byRank = {};
  for (const c of hand) if (c.s !== 'J') (byRank[c.r] = byRank[c.r] || []).push(c);
  const joker = hand.find(c => c.s === 'J');
  for (const r of Object.keys(byRank)) {
    const group = byRank[r];
    for (let n = 1; n <= group.length; n++) options.push(group.slice(0, n));
    if (joker) for (let n = 1; n <= group.length; n++) options.push([...group.slice(0, n), joker]);
  }
  if (joker) options.push([joker]);
  const valid = options.filter(cards => dfCanPlay(st, cards));
  if (!valid.length) {
    st.passed[seat] = true; say(st, st.players[seat].name + ' はパス'); dfAdvance(st, seat); return;
  }
  // 弱い札から・枚数の多い組み合わせを優先。2やジョーカーは温存気味に
  valid.sort((a, b) => {
    const ea = dfEvaluate(st, a), eb = dfEvaluate(st, b);
    const keepA = (ea.rank >= 15 ? 50 : 0) + a.filter(c => c.s === 'J').length * 40;
    const keepB = (eb.rank >= 15 ? 50 : 0) + b.filter(c => c.s === 'J').length * 40;
    return (dfStrength(st, ea.rank) + keepA - a.length * 3) - (dfStrength(st, eb.rank) + keepB - b.length * 3);
  });
  const cards = valid[0];
  // 場に強い札が出ていて手札が多い時は温存パスも混ぜる
  if (st.field && hand.length > 6 && dfEvaluate(st, cards).rank >= 14 && Math.random() < 0.5) {
    st.passed[seat] = true; say(st, st.players[seat].name + ' はパス'); dfAdvance(st, seat); return;
  }
  playDaihugouCards(st, seat, cards, dfEvaluate(st, cards));
}

/* ================= 花札こいこい ================= */
const HN_MONTHS = ['松', '梅', '桜', '藤', '菖蒲', '牡丹', '萩', '芒', '菊', '紅葉', '柳', '桐'];
// [種別, 札名] 種別: bright/animal/ribbonR/ribbonB/plain
const HN_CARDS = [
  [['bright', '鶴'], ['ribbonR', '赤短'], ['plain', 'カス'], ['plain', 'カス']],
  [['animal', '鶯'], ['ribbonR', '赤短'], ['plain', 'カス'], ['plain', 'カス']],
  [['bright', '幕'], ['ribbonR', '赤短'], ['plain', 'カス'], ['plain', 'カス']],
  [['animal', '不如帰'], ['ribbonR', '短冊'], ['plain', 'カス'], ['plain', 'カス']],
  [['animal', '八橋'], ['ribbonR', '短冊'], ['plain', 'カス'], ['plain', 'カス']],
  [['animal', '蝶'], ['ribbonB', '青短'], ['plain', 'カス'], ['plain', 'カス']],
  [['animal', '猪'], ['ribbonR', '短冊'], ['plain', 'カス'], ['plain', 'カス']],
  [['bright', '月'], ['animal', '雁'], ['plain', 'カス'], ['plain', 'カス']],
  [['animal', '盃'], ['ribbonB', '青短'], ['plain', 'カス'], ['plain', 'カス']],
  [['animal', '鹿'], ['ribbonB', '青短'], ['plain', 'カス'], ['plain', 'カス']],
  [['bright', '小野道風'], ['animal', '燕'], ['ribbonR', '短冊'], ['plain', 'カス']],
  [['bright', '鳳凰'], ['plain', 'カス'], ['plain', 'カス'], ['plain', 'カス']],
];
const HN_VALUE = { bright: 20, animal: 10, ribbonR: 5, ribbonB: 5, plain: 1 };
function hnDeck() {
  const deck = [];
  HN_CARDS.forEach((cards, mi) => cards.forEach(([k, name]) =>
    deck.push({ id: uid(), m: mi + 1, k, name: HN_MONTHS[mi] + '・' + name })));
  return shuffle(deck);
}
function initHanahuda(st) {
  st.totalRounds = 6; st.roundNo = 1;
  st.players[0].score = 0; st.players[1].score = 0;
  st.dealer = (st.round - 1) % 2;
  hnDeal(st);
}
function hnDeal(st) {
  st.deck = hnDeck(); st.hands = [[], []]; st.captured = [[], []];
  st.field = [];
  for (let n = 0; n < 8; n++) { st.hands[0].push(st.deck.pop()); st.hands[1].push(st.deck.pop()); }
  for (let n = 0; n < 8; n++) st.field.push(st.deck.pop());
  // 場に同月4枚・手札同月4枚は配り直し（簡易）
  const bad = (cards) => { const c = {}; for (const x of cards) { c[x.m] = (c[x.m] || 0) + 1; if (c[x.m] === 4) return true; } return false; };
  if (bad(st.field) || bad(st.hands[0]) || bad(st.hands[1])) { hnDeal(st); return; }
  st.turn = st.dealer; st.koiCount = [0, 0]; st.koiDecision = null;
  st.pendingDraw = null; st.lastYaku = [[], []];
  say(st, '第' + st.roundNo + '局開始。' + st.players[st.turn].name + '（親）の番');
}
function hnYaku(captured) {
  const brights = captured.filter(c => c.k === 'bright');
  const animals = captured.filter(c => c.k === 'animal');
  const ribbons = captured.filter(c => c.k.startsWith('ribbon'));
  const plains = captured.filter(c => c.k === 'plain');
  const has = (m, k) => captured.some(c => c.m === m && c.k === k);
  const yaku = [];
  if (brights.length === 5) yaku.push(['五光', 10]);
  else if (brights.length === 4) yaku.push(has(11, 'bright') ? ['雨四光', 7] : ['四光', 8]);
  else if (brights.length === 3 && !has(11, 'bright')) yaku.push(['三光', 5]);
  if (has(6, 'animal') && has(7, 'animal') && has(10, 'animal')) yaku.push(['猪鹿蝶', 5]);
  if (has(3, 'bright') && has(9, 'animal')) yaku.push(['花見で一杯', 5]);
  if (has(8, 'bright') && has(9, 'animal')) yaku.push(['月見で一杯', 5]);
  const akatan = [1, 2, 3].filter(m => has(m, 'ribbonR')).length;
  if (akatan === 3) yaku.push(['赤短', 5 + Math.max(0, ribbons.length - 3)]);
  const aotan = [6, 9, 10].filter(m => has(m, 'ribbonB')).length;
  if (aotan === 3) yaku.push(['青短', 5 + Math.max(0, ribbons.length - 3)]);
  if (animals.length >= 5) yaku.push(['タネ', 1 + animals.length - 5]);
  if (ribbons.length >= 5 && akatan < 3 && aotan < 3) yaku.push(['タン', 1 + ribbons.length - 5]);
  if (plains.length >= 10) yaku.push(['カス', 1 + plains.length - 10]);
  return yaku;
}
const hnYakuScore = (captured) => hnYaku(captured).reduce((s, [, v]) => s + v, 0);
function actHanahuda(st, seat, a) {
  if (a.kind === 'koi' || a.kind === 'shobu') {
    if (st.koiDecision !== seat) return { ok: false, error: 'こいこい判断の場面ではありません' };
    hnKoiDecision(st, seat, a.kind === 'koi');
    return { ok: true };
  }
  if (st.koiDecision != null) return { ok: false, error: 'こいこい判断待ちです' };
  if (st.turn !== seat) return { ok: false, error: '相手の番です' };
  if (a.kind === 'play') {
    if (st.pendingDraw) return { ok: false, error: '山札の札を先に処理してください' };
    const idx = st.hands[seat].findIndex(c => c.id === a.id);
    if (idx < 0) return { ok: false, error: 'その札を持っていません' };
    const card = st.hands[seat][idx];
    const matches = st.field.filter(c => c.m === card.m);
    if (matches.length === 2 && !a.fieldId) return { ok: false, error: '取る札を選んでください' };
    st.hands[seat].splice(idx, 1);
    hnCapture(st, seat, card, a.fieldId);
    hnDrawPhase(st, seat);
    return { ok: true };
  }
  if (a.kind === 'drawPlay') {
    if (!st.pendingDraw) return { ok: false, error: '山札の札がありません' };
    const card = st.pendingDraw;
    const matches = st.field.filter(c => c.m === card.m);
    if (matches.length === 2 && !a.fieldId) return { ok: false, error: '取る札を選んでください' };
    st.pendingDraw = null;
    hnCapture(st, seat, card, a.fieldId);
    hnEndTurn(st, seat);
    return { ok: true };
  }
  return { ok: false, error: '不明な操作です' };
}
function hnCapture(st, seat, card, fieldId) {
  const matches = st.field.filter(c => c.m === card.m);
  if (!matches.length) { st.field.push(card); say(st, st.players[seat].name + ': ' + card.name + ' を場へ'); return; }
  let taken;
  if (matches.length >= 3) taken = matches;
  else if (matches.length === 2) taken = [matches.find(c => c.id === fieldId) || matches[0]];
  else taken = matches;
  st.field = st.field.filter(c => !taken.includes(c));
  st.captured[seat].push(card, ...taken);
  say(st, st.players[seat].name + ': ' + card.name + ' で ' + taken.map(c => c.name).join('・') + ' を取った');
}
function hnDrawPhase(st, seat) {
  if (!st.deck.length) { hnEndTurn(st, seat); return; }
  const card = st.deck.pop();
  const matches = st.field.filter(c => c.m === card.m);
  if (matches.length === 2 && !st.players[seat].cpu) {
    st.pendingDraw = card;
    say(st, '山札は ' + card.name + '。取る札を選んでください');
    return;
  }
  if (matches.length === 2) { // CPUは価値の高い方
    const best = matches.slice().sort((x, y) => HN_VALUE[y.k] - HN_VALUE[x.k])[0];
    hnCapture(st, seat, card, best.id);
  } else hnCapture(st, seat, card, null);
  hnEndTurn(st, seat);
}
function hnEndTurn(st, seat) {
  const yaku = hnYaku(st.captured[seat]);
  const score = yaku.reduce((s, [, v]) => s + v, 0);
  const prev = st.lastYaku[seat].reduce((s, [, v]) => s + v, 0);
  const handEmpty = st.hands[0].length === 0 && st.hands[1].length === 0;
  if (score > prev && score > 0) {
    st.lastYaku[seat] = yaku;
    say(st, st.players[seat].name + ' 役成立: ' + yaku.map(([n, v]) => n + v + '文').join('・'));
    if (handEmpty) { hnSettle(st, seat, score); return; }
    st.koiDecision = seat;
    return;
  }
  if (handEmpty) { hnRoundDraw(st); return; }
  st.turn = 1 - seat;
}
function hnKoiDecision(st, seat, koi) {
  st.koiDecision = null;
  if (koi) {
    st.koiCount[seat]++;
    say(st, st.players[seat].name + '「こいこい！」');
    st.turn = 1 - seat;
  } else {
    const score = hnYakuScore(st.captured[seat]);
    hnSettle(st, seat, score);
  }
}
function hnSettle(st, seat, baseScore) {
  let pts = baseScore;
  if (baseScore >= 7) pts *= 2;
  if (st.koiCount[1 - seat] > 0) pts *= 2;
  st.players[seat].score += pts;
  say(st, st.players[seat].name + ' が ' + pts + '文獲得（累計 ' + st.players[0].score + ' - ' + st.players[1].score + '）');
  hnNextRound(st, seat);
}
function hnRoundDraw(st) {
  say(st, '第' + st.roundNo + '局は引き分け');
  hnNextRound(st, st.dealer);
}
function hnNextRound(st, nextDealer) {
  if (st.roundNo >= st.totalRounds) {
    const [a, b] = [st.players[0].score, st.players[1].score];
    finish(st, a === b ? -1 : a > b ? 0 : 1,
      '対局終了 ' + a + '文 - ' + b + '文。' + (a === b ? '引き分け' : st.players[a > b ? 0 : 1].name + ' の勝ち'));
    return;
  }
  st.roundNo++; st.dealer = nextDealer;
  hnDeal(st);
}
function cpuHanahudaKoi(st) {
  const seat = st.koiDecision;
  const score = hnYakuScore(st.captured[seat]);
  hnKoiDecision(st, seat, score < 7 && st.hands[seat].length > 1 && Math.random() < 0.75);
}
function cpuHanahuda(st, seat) {
  if (st.koiDecision === seat) { cpuHanahudaKoi(st); return; }
  if (st.pendingDraw) { // 通常は起きないが念のため
    const card = st.pendingDraw; st.pendingDraw = null;
    hnCapture(st, seat, card, null); hnEndTurn(st, seat); return;
  }
  let best = null, bestScore = -1e9;
  for (const card of st.hands[seat]) {
    const matches = st.field.filter(c => c.m === card.m);
    let s = Math.random() * 2;
    if (matches.length) s += Math.max(...matches.map(c => HN_VALUE[c.k])) + HN_VALUE[card.k];
    else s -= HN_VALUE[card.k]; // 取れない時は安い札を捨てる
    if (s > bestScore) { bestScore = s; best = card; }
  }
  const matches = st.field.filter(c => c.m === best.m);
  const fieldId = matches.length === 2
    ? matches.slice().sort((x, y) => HN_VALUE[y.k] - HN_VALUE[x.k])[0].id : null;
  actHanahuda(st, seat, { kind: 'play', id: best.id, fieldId });
}

/* ================= 麻雀（東風戦・喰いタンあり・赤なし） ================= */
const MJ_SUIT = ['萬', '筒', '索'];
const MJ_HONOR = ['東', '南', '西', '北', '白', '發', '中'];
const mjType = (id) => id >> 2;
function mjName(t) {
  if (t >= 27) return MJ_HONOR[t - 27];
  return '一二三四五六七八九'[t % 9] + MJ_SUIT[(t / 9) | 0];
}
const mjIsTerminalHonor = (t) => t >= 27 || t % 9 === 0 || t % 9 === 8;
const mjIsHonor = (t) => t >= 27;
function mjDoraFromIndicator(ind) {
  if (ind < 27) return ((ind / 9) | 0) * 9 + (ind % 9 + 1) % 9;
  if (ind < 31) return 27 + (ind - 27 + 1) % 4;
  return 31 + (ind - 31 + 1) % 3;
}
function initMajan(st) {
  st.players.forEach(p => { p.score = 25000; });
  st.dealer = (st.round - 1) % 4; st.handNo = 1; st.honba = 0; st.sticks = 0;
  mjDeal(st);
}
function mjDeal(st) {
  const wall = shuffle(Array.from({ length: 136 }, (_, i) => i));
  st.hands = [[], [], [], []]; st.melds = [[], [], [], []]; st.discards = [[], [], [], []];
  for (let n = 0; n < 13; n++) for (let p = 0; p < 4; p++) st.hands[p].push(wall.pop());
  st.wall = wall;
  st.doraInd = [st.wall[4]]; st.uraInd = [st.wall[5]]; // 王牌相当（山の末尾側）
  st.riichi = [false, false, false, false]; st.ippatsu = [false, false, false, false];
  st.furiten = [false, false, false, false]; st.tempFuriten = [false, false, false, false];
  st.pending = null; st.sub = 'discard'; st.result = null; st.kanCount = 0;
  st.lastDiscard = null;
  for (const h of st.hands) h.sort((a, b) => a - b);
  st.turn = st.dealer;
  mjDraw(st, st.dealer);
  say(st, '東' + st.handNo + '局' + (st.honba ? st.honba + '本場' : '') + '開始。親は ' + st.players[st.dealer].name);
}
function mjDraw(st, seat) {
  if (!st.wall.length) return null;
  const tile = st.wall.pop();
  st.hands[seat].push(tile);
  st.drawn = tile; st.turn = seat; st.sub = 'discard';
  st.tempFuriten[seat] = false;
  return tile;
}
function mjCounts(types) { const c = new Array(34).fill(0); for (const t of types) c[t]++; return c; }
// 和了形分解（面子+雀頭）。meldCount は副露面子数
function mjDecompose(counts, meldCount) {
  const need = 4 - meldCount;
  const results = [];
  for (let pair = 0; pair < 34; pair++) {
    if (counts[pair] < 2) continue;
    const c = counts.slice(); c[pair] -= 2;
    const sets = [];
    (function rec(left) {
      if (results.length > 24) return;
      if (left === 0) { if (c.every(v => v === 0)) results.push({ pair, sets: sets.slice() }); return; }
      let t = 0; while (t < 34 && c[t] === 0) t++;
      if (t >= 34) return;
      if (c[t] >= 3) { c[t] -= 3; sets.push({ type: 'tri', t }); rec(left - 1); sets.pop(); c[t] += 3; }
      if (t < 27 && t % 9 <= 6 && c[t + 1] > 0 && c[t + 2] > 0) {
        c[t]--; c[t + 1]--; c[t + 2]--; sets.push({ type: 'seq', t }); rec(left - 1); sets.pop();
        c[t]++; c[t + 1]++; c[t + 2]++;
      }
    })(need);
  }
  return results;
}
function mjIsChiitoi(counts) { return counts.filter(v => v === 2).length === 7; }
function mjIsKokushi(counts) {
  const terms = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
  return terms.every(t => counts[t] >= 1) && terms.some(t => counts[t] === 2);
}
function mjWinShape(types, meldCount) {
  const counts = mjCounts(types);
  if (meldCount === 0 && (mjIsChiitoi(counts) || mjIsKokushi(counts))) return true;
  return mjDecompose(counts, meldCount).length > 0;
}
function mjWaits(types, meldCount) {
  const waits = [];
  for (let t = 0; t < 34; t++) if (mjWinShape([...types, t], meldCount)) waits.push(t);
  return waits;
}
// シャンテン数（標準形・七対子・国士の最小）
function mjShanten(types, meldCount) {
  const counts = mjCounts(types);
  let best = 8;
  if (meldCount === 0) {
    const pairs = counts.filter(v => v >= 2).length;
    const kinds = counts.filter(v => v > 0).length;
    best = Math.min(best, 6 - pairs + Math.max(0, 7 - kinds));
    const terms = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
    const have = terms.filter(t => counts[t] > 0).length;
    const pair = terms.some(t => counts[t] >= 2) ? 1 : 0;
    best = Math.min(best, 13 - have - pair);
  }
  const c = counts.slice();
  (function rec(t, sets, taatsu, pair) {
    while (t < 34 && c[t] === 0) t++;
    if (t >= 34) {
      const s = 8 - sets * 2 - taatsu - pair;
      if (s < best) best = s;
      return;
    }
    if (c[t] >= 3) { c[t] -= 3; rec(t, sets + 1, taatsu, pair); c[t] += 3; }
    if (t < 27 && t % 9 <= 6 && c[t + 1] > 0 && c[t + 2] > 0) {
      c[t]--; c[t + 1]--; c[t + 2]--; rec(t, sets + 1, taatsu, pair); c[t]++; c[t + 1]++; c[t + 2]++;
    }
    if (!pair && c[t] >= 2) { c[t] -= 2; rec(t, sets, taatsu, 1); c[t] += 2; }
    if (sets + taatsu < 4) {
      if (c[t] >= 2) { c[t] -= 2; rec(t, sets, taatsu + 1, pair); c[t] += 2; }
      if (t < 27 && t % 9 <= 7 && c[t + 1] > 0) { c[t]--; c[t + 1]--; rec(t, sets, taatsu + 1, pair); c[t]++; c[t + 1]++; }
      if (t < 27 && t % 9 <= 6 && c[t + 2] > 0) { c[t]--; c[t + 2]--; rec(t, sets, taatsu + 1, pair); c[t]++; c[t + 2]++; }
    }
    const keep = c[t]; c[t] = 0; rec(t + 1, sets, taatsu, pair); c[t] = keep;
  })(0, meldCount, 0, 0);
  return best;
}
// 役判定。types=手牌(和了牌含む), melds=副露, ctx={tsumo,seat,dealer,riichi,ippatsu,winType}
function mjEvaluate(st, seat, types, tsumo, winType) {
  const melds = st.melds[seat];
  const menzen = melds.every(m => m.type === 'ankan');
  const counts = mjCounts(types);
  const allTypes = [...types, ...melds.flatMap(m => m.tiles.map(mjType))];
  const allCounts = mjCounts(allTypes);
  const seatWind = 27 + ((seat - st.dealer + 4) % 4);
  const yaku = [];
  let yakuman = 0;
  if (mjIsKokushi(counts) && menzen) yakuman = 13;
  if (allTypes.every(t => mjIsHonor(t))) yakuman = 13;
  if (allTypes.every(t => t < 27 && (t % 9 === 0 || t % 9 === 8))) yakuman = 13;
  const dragonTri = [31, 32, 33].filter(t => allCounts[t] >= 3).length;
  if (dragonTri === 3) yakuman = 13;
  if (allTypes.every(t => [19, 20, 21, 23, 25, 32].includes(t))) yakuman = 13; // 緑一色
  const decomps = mjDecompose(counts, melds.length);
  const chiitoi = menzen && mjIsChiitoi(counts);
  if (!decomps.length && !chiitoi && !yakuman) return null;
  // 四暗刻（ツモ、または単騎ロン近似）
  for (const d of decomps) {
    const concealedTri = d.sets.filter(s => s.type === 'tri').length;
    if (menzen && concealedTri === 4 && (tsumo || d.pair === winType)) yakuman = 13;
  }
  if (yakuman) return { han: 13, fu: 30, yaku: [['役満', 13]] };
  if (st.riichi[seat]) yaku.push(['立直', 1]);
  if (st.riichi[seat] && st.ippatsu[seat]) yaku.push(['一発', 1]);
  if (tsumo && menzen) yaku.push(['門前清自摸和', 1]);
  if (chiitoi) yaku.push(['七対子', 2]);
  if (allTypes.every(t => !mjIsTerminalHonor(t))) yaku.push(['断么九', 1]);
  // 役牌
  for (const t of [31, 32, 33, seatWind, 27]) {
    const inMeld = melds.some(m => m.type !== 'chi' && mjType(m.tiles[0]) === t);
    const inHand = decomps.some(d => d.sets.some(s => s.type === 'tri' && s.t === t));
    if (inMeld || inHand) yaku.push(['役牌・' + mjName(t), 1]);
  }
  const suits = new Set(allTypes.filter(t => t < 27).map(t => (t / 9) | 0));
  const hasHonor = allTypes.some(t => t >= 27);
  if (suits.size === 1 && hasHonor) yaku.push(['混一色', menzen ? 3 : 2]);
  if (suits.size === 1 && !hasHonor) yaku.push(['清一色', menzen ? 6 : 5]);
  if (allTypes.every(t => mjIsTerminalHonor(t))) yaku.push(['混老頭', 2]);
  if (dragonTri === 2 && [31, 32, 33].some(t => allCounts[t] === 2)) yaku.push(['小三元', 2]);
  // 面子系（最良の分解で判定）
  let bestExtra = [];
  for (const d of decomps) {
    const extra = [];
    const allSets = [...d.sets, ...melds.map(m => m.type === 'chi'
      ? { type: 'seq', t: Math.min(...m.tiles.map(mjType)) }
      : { type: 'tri', t: mjType(m.tiles[0]) })];
    const seqs = allSets.filter(s => s.type === 'seq');
    const tris = allSets.filter(s => s.type === 'tri');
    if (menzen && seqs.length === 4 && d.pair < 27 && d.pair !== seatWind) {
      const waits = mjWaits(types.filter((_, i) => i !== types.lastIndexOf(winType)), melds.length);
      if (waits.length >= 2) extra.push(['平和', 1]);
    }
    if (tris.length === 4) extra.push(['対々和', 2]);
    if (menzen) {
      const seqKeys = seqs.map(s => s.t);
      const dup = seqKeys.filter((v, i) => seqKeys.indexOf(v) !== i).length;
      if (dup >= 2) extra.push(['二盃口', 3]);
      else if (dup === 1) extra.push(['一盃口', 1]);
    }
    for (let n = 0; n < 7; n++)
      if ([0, 1, 2].every(s => seqs.some(x => x.t === s * 9 + n))) { extra.push(['三色同順', menzen ? 2 : 1]); break; }
    for (let s = 0; s < 3; s++)
      if ([0, 3, 6].every(n => seqs.some(x => x.t === s * 9 + n))) { extra.push(['一気通貫', menzen ? 2 : 1]); break; }
    const allTermHonorSets = allSets.every(s => s.type === 'tri'
      ? mjIsTerminalHonor(s.t) : (s.t % 9 === 0 || s.t % 9 === 6));
    if (allTermHonorSets && mjIsTerminalHonor(d.pair)) {
      const junchan = allTypes.every(t => t < 27);
      extra.push([junchan ? '純全帯么九' : '混全帯么九', junchan ? (menzen ? 3 : 2) : (menzen ? 2 : 1)]);
    }
    const han = extra.reduce((s, [, v]) => s + v, 0);
    if (han > bestExtra.reduce((s, [, v]) => s + v, 0)) bestExtra = extra;
  }
  yaku.push(...bestExtra);
  const yakuHan = yaku.reduce((s, [, v]) => s + v, 0);
  if (yakuHan === 0) return null; // ドラだけでは和了できない
  // ドラ
  let dora = 0;
  const doraTypes = st.doraInd.map(mjDoraFromIndicator);
  if (st.riichi[seat]) doraTypes.push(...st.uraInd.map(mjDoraFromIndicator));
  for (const t of allTypes) dora += doraTypes.filter(d => d === t).length;
  if (dora) yaku.push(['ドラ' + dora, dora]);
  const han = yakuHan + dora;
  let fu = 30;
  if (chiitoi) fu = 25;
  else if (yaku.some(([n]) => n === '平和')) fu = tsumo ? 20 : 30;
  else {
    fu = 20 + (menzen && !tsumo ? 10 : 0) + (tsumo ? 2 : 0);
    for (const m of melds) if (m.type !== 'chi') fu += m.type.includes('kan') ? 16 : 4;
    fu = Math.max(30, Math.ceil(fu / 10) * 10);
  }
  return { han, fu, yaku };
}
function mjPoints(han, fu, dealer, tsumo) {
  let base;
  if (han >= 13) base = 8000;
  else if (han >= 11) base = 6000;
  else if (han >= 8) base = 4000;
  else if (han >= 6) base = 3000;
  else if (han >= 5) base = 2000;
  else base = Math.min(2000, fu * Math.pow(2, han + 2));
  const r100 = (v) => Math.ceil(v / 100) * 100;
  if (tsumo) return dealer
    ? { all: r100(base * 2), total: r100(base * 2) * 3 }
    : { dealer: r100(base * 2), other: r100(base), total: r100(base * 2) + r100(base) * 2 };
  const total = r100(base * (dealer ? 6 : 4));
  return { total };
}
function mjCallOptions(st, seat, tileId, from) {
  const t = mjType(tileId);
  const handTypes = st.hands[seat].map(mjType);
  const opts = [];
  // ロン
  if (!st.furiten[seat] && !st.tempFuriten[seat]) {
    const ev = mjWinShape([...handTypes, t], st.melds[seat].length)
      ? mjEvaluate(st, seat, [...handTypes, t], false, t) : null;
    if (ev) opts.push({ type: 'ron' });
  }
  if (st.riichi[seat]) return opts;
  const same = st.hands[seat].filter(id => mjType(id) === t);
  if (same.length >= 3) opts.push({ type: 'kan', tiles: same.slice(0, 3) });
  if (same.length >= 2) opts.push({ type: 'pon', tiles: same.slice(0, 2) });
  if (seat === (from + 1) % 4 && t < 27) {
    const n = t % 9, base = ((t / 9) | 0) * 9;
    const find = (tt) => st.hands[seat].find(id => mjType(id) === tt);
    const patterns = [[n - 2, n - 1], [n - 1, n + 1], [n + 1, n + 2]];
    for (const [a, b] of patterns) {
      if (a < 0 || b > 8) continue;
      const ia = find(base + a), ib = find(base + b);
      if (ia != null && ib != null) opts.push({ type: 'chi', tiles: [ia, ib] });
    }
  }
  return opts;
}
function cpuCallDecision(st, seat) {
  const opts = st.pending.options[seat] || [];
  if (opts.some(o => o.type === 'ron')) return { type: 'ron' };
  const tileType = mjType(st.pending.tile);
  const pon = opts.find(o => o.type === 'pon');
  if (pon && ([31, 32, 33, 27, 27 + ((seat - st.dealer + 4) % 4)].includes(tileType) || Math.random() < 0.3)) return pon;
  const kan = opts.find(o => o.type === 'kan');
  if (kan && Math.random() < 0.4) return kan;
  const chi = opts.find(o => o.type === 'chi');
  if (chi && Math.random() < 0.25) return chi;
  return { type: 'pass' };
}
function actMajan(st, seat, a) {
  if (a.kind === 'next') {
    if (st.sub !== 'handEnd') return { ok: false, error: '次の局へ進めません' };
    mjNextHand(st);
    return { ok: true };
  }
  if (a.kind === 'claim') {
    if (!st.pending || !st.pending.options[seat]) return { ok: false, error: '鳴き判断の場面ではありません' };
    if (seat in st.pending.decisions) return { ok: false, error: '判断済みです' };
    const opts = st.pending.options[seat];
    let dec = { type: 'pass' };
    if (a.claim !== 'pass') {
      dec = opts.find(o => o.type === a.claim &&
        (a.claim !== 'chi' || JSON.stringify(o.tiles.slice().sort()) === JSON.stringify((a.tiles || []).slice().sort())));
      if (!dec) return { ok: false, error: 'その鳴きはできません' };
    }
    st.pending.decisions[seat] = dec;
    if (dec.type === 'pass' && opts.some(o => o.type === 'ron')) {
      st.tempFuriten[seat] = true;
      if (st.riichi[seat]) st.furiten[seat] = true;
    }
    // 全員判断済みなら即解決（CPU判断は作成時に済んでいる）
    if (Object.keys(st.pending.options).every(s => s in st.pending.decisions)) resolveMajanPending(st);
    return { ok: true };
  }
  if (st.pending) return { ok: false, error: '鳴き判断待ちです' };
  if (st.sub !== 'discard' || st.turn !== seat) return { ok: false, error: '相手の番です' };
  if (a.kind === 'tsumo') {
    const types = st.hands[seat].map(mjType);
    const ev = mjWinShape(types, st.melds[seat].length)
      ? mjEvaluate(st, seat, types, true, mjType(st.drawn)) : null;
    if (!ev) return { ok: false, error: 'ツモ和了できません（役を確認）' };
    mjWin(st, seat, -1, true, ev);
    return { ok: true };
  }
  if (a.kind === 'kan') {
    if (st.riichi[seat]) return { ok: false, error: 'リーチ中はカンできません' };
    const t = a.tileType | 0;
    const inHand = st.hands[seat].filter(id => mjType(id) === t);
    const ponMeld = st.melds[seat].find(m => m.type === 'pon' && mjType(m.tiles[0]) === t);
    if (inHand.length === 4) {
      st.hands[seat] = st.hands[seat].filter(id => mjType(id) !== t);
      st.melds[seat].push({ type: 'ankan', tiles: inHand, from: seat });
      say(st, st.players[seat].name + ' 暗槓 ' + mjName(t));
    } else if (ponMeld && inHand.length === 1) {
      st.hands[seat] = st.hands[seat].filter(id => id !== inHand[0]);
      ponMeld.type = 'kakan'; ponMeld.tiles.push(inHand[0]);
      say(st, st.players[seat].name + ' 加槓 ' + mjName(t));
    } else return { ok: false, error: 'カンできません' };
    st.kanCount++;
    if (st.doraInd.length < 5) { st.doraInd.push(st.wall[4 + st.kanCount * 2]); st.uraInd.push(st.wall[5 + st.kanCount * 2]); }
    st.ippatsu = [false, false, false, false];
    mjDraw(st, seat); // 嶺上ツモ
    return { ok: true };
  }
  if (a.kind === 'discard') {
    const idx = st.hands[seat].indexOf(a.id);
    if (idx < 0) return { ok: false, error: 'その牌を持っていません' };
    if (st.riichi[seat] && a.id !== st.drawn) return { ok: false, error: 'リーチ中はツモ切りです' };
    if (a.riichi) {
      if (st.riichi[seat] || st.melds[seat].some(m => m.type !== 'ankan'))
        return { ok: false, error: 'リーチできません（門前が必要です）' };
      if (st.players[seat].score < 1000) return { ok: false, error: '点数が足りません' };
      const rest = st.hands[seat].filter((_, i) => i !== idx).map(mjType);
      if (mjShanten(rest, st.melds[seat].length) !== 0)
        return { ok: false, error: 'その牌ではテンパイしません' };
      st.riichi[seat] = true; st.ippatsu[seat] = true;
      st.players[seat].score -= 1000; st.sticks++;
      say(st, st.players[seat].name + ' リーチ！');
    }
    mjDiscard(st, seat, a.id);
    return { ok: true };
  }
  return { ok: false, error: '不明な操作です' };
}
function mjDiscard(st, seat, tileId) {
  st.hands[seat] = st.hands[seat].filter(id => id !== tileId);
  st.hands[seat].sort((a, b) => a - b);
  st.discards[seat].push(tileId);
  st.lastDiscard = { tile: tileId, by: seat };
  st.drawn = null;
  say(st, st.players[seat].name + ' 打 ' + mjName(mjType(tileId)));
  // フリテン更新
  const waits = mjWaits(st.hands[seat].map(mjType), st.melds[seat].length);
  st.furiten[seat] = waits.some(w => st.discards[seat].some(id => mjType(id) === w)) ||
    (st.riichi[seat] && st.furiten[seat]);
  // 鳴き候補
  const options = {};
  for (let p = 0; p < 4; p++) {
    if (p === seat) continue;
    const opts = mjCallOptions(st, p, tileId, seat);
    if (opts.length) options[p] = opts;
  }
  if (!Object.keys(options).length) { mjAfterDiscard(st, seat); return; }
  st.pending = { tile: tileId, from: seat, options, decisions: {} };
  st.sub = 'pending';
  for (const p of Object.keys(options)) if (st.players[p].cpu) st.pending.decisions[p] = cpuCallDecision(st, Number(p));
  if (Object.keys(options).every(p => p in st.pending.decisions)) {
    // CPUだけなら cpuStep 側で解決して演出の間を作る
  }
}
function mjAfterDiscard(st, seat) {
  st.ippatsu[seat] = false;
  if (!st.wall.length) { mjExhaustive(st); return; }
  mjDraw(st, (seat + 1) % 4);
}
function resolveMajanPending(st) {
  const pending = st.pending; st.pending = null;
  const { tile, from, decisions } = pending;
  // ロン優先（頭ハネ: 打牌者から近い順）
  for (let d = 1; d <= 3; d++) {
    const p = (from + d) % 4;
    if (decisions[p] && decisions[p].type === 'ron') {
      const types = [...st.hands[p].map(mjType), mjType(tile)];
      const ev = mjEvaluate(st, p, types, false, mjType(tile));
      st.hands[p].push(tile);
      mjWin(st, p, from, false, ev);
      return;
    }
  }
  const caller = Object.keys(decisions).map(Number)
    .find(p => ['pon', 'kan'].includes(decisions[p].type)) ??
    Object.keys(decisions).map(Number).find(p => decisions[p].type === 'chi');
  if (caller == null) { mjAfterDiscard(st, from); return; }
  const dec = decisions[caller];
  st.discards[from].pop();
  st.hands[caller] = st.hands[caller].filter(id => !dec.tiles.includes(id));
  st.melds[caller].push({ type: dec.type, tiles: [...dec.tiles, tile], from });
  st.ippatsu = [false, false, false, false];
  say(st, st.players[caller].name + ' ' + ({ pon: 'ポン', chi: 'チー', kan: 'カン' }[dec.type]) + ' ' + mjName(mjType(tile)));
  if (dec.type === 'kan') {
    st.kanCount++;
    if (st.doraInd.length < 5) { st.doraInd.push(st.wall[4 + st.kanCount * 2]); st.uraInd.push(st.wall[5 + st.kanCount * 2]); }
    mjDraw(st, caller);
  } else {
    st.turn = caller; st.sub = 'discard'; st.drawn = null;
  }
}
function mjWin(st, winner, loser, tsumo, ev) {
  const dealer = winner === st.dealer;
  const pts = mjPoints(ev.han, ev.fu, dealer, tsumo);
  const honbaPts = st.honba * 300;
  let gained = pts.total + honbaPts + st.sticks * 1000;
  if (tsumo) {
    for (let p = 0; p < 4; p++) {
      if (p === winner) continue;
      const pay = (dealer ? pts.all : p === st.dealer ? pts.dealer : pts.other) + st.honba * 100;
      st.players[p].score -= pay;
    }
  } else {
    st.players[loser].score -= pts.total + honbaPts;
  }
  st.players[winner].score += gained;
  st.sticks = 0;
  st.sub = 'handEnd';
  st.result = {
    kind: 'win', winner, loser, tsumo, han: ev.han, fu: ev.fu,
    yaku: ev.yaku, points: pts.total + honbaPts,
    hand: st.hands[winner].slice().sort((a, b) => a - b),
    dealerWin: dealer,
  };
  say(st, st.players[winner].name + ' ' + (tsumo ? 'ツモ' : 'ロン') + '！ ' +
    ev.yaku.map(([n, v]) => n + v).join('・') + ' ' + ev.han + '翻 ' + (pts.total + honbaPts) + '点');
}
function mjExhaustive(st) {
  const tenpai = [0, 1, 2, 3].map(p =>
    mjShanten(st.hands[p].map(mjType), st.melds[p].length) === 0);
  const n = tenpai.filter(Boolean).length;
  if (n > 0 && n < 4) {
    for (let p = 0; p < 4; p++) st.players[p].score += tenpai[p] ? 3000 / n : -3000 / (4 - n);
  }
  st.sub = 'handEnd';
  st.result = { kind: 'draw', tenpai, dealerWin: tenpai[st.dealer] };
  say(st, '流局。テンパイ: ' + tenpai.map((t, p) => t ? st.players[p].name : null).filter(Boolean).join('・') || '流局');
}
function mjNextHand(st) {
  const dealerRenchan = st.result && st.result.dealerWin;
  if (dealerRenchan) st.honba++;
  else { st.honba = st.result && st.result.kind === 'draw' ? st.honba + 1 : 0; st.dealer = (st.dealer + 1) % 4; st.handNo++; }
  const bankrupt = st.players.some(p => p.score < 0);
  if (st.handNo > 4 || bankrupt) {
    const order = [0, 1, 2, 3].sort((a, b) => st.players[b].score - st.players[a].score);
    finish(st, order[0], '対局終了。' + order.map((p, i) => (i + 1) + '位 ' + st.players[p].name + ' ' + st.players[p].score + '点').join(' / '));
    return;
  }
  mjDeal(st);
}
function cpuMajan(st, seat) {
  if (st.sub === 'handEnd') { mjNextHand(st); return; }
  const types = st.hands[seat].map(mjType);
  // ツモ和了
  if (st.drawn != null && mjWinShape(types, st.melds[seat].length)) {
    const ev = mjEvaluate(st, seat, types, true, mjType(st.drawn));
    if (ev) { mjWin(st, seat, -1, true, ev); return; }
  }
  // 暗槓（リーチ中はしない）
  if (!st.riichi[seat]) {
    const counts = mjCounts(types);
    const kanType = counts.findIndex(v => v === 4);
    if (kanType >= 0 && Math.random() < 0.6) {
      actMajan(st, seat, { kind: 'kan', tileType: kanType });
      return;
    }
  }
  if (st.riichi[seat]) { mjDiscard(st, seat, st.drawn); return; }
  // 打牌選択: シャンテン最小・受け入れ最大・孤立牌優先
  let best = null, bestKey = null;
  const seen = new Set();
  for (const id of st.hands[seat]) {
    const t = mjType(id);
    if (seen.has(t)) continue; seen.add(t);
    const rest = st.hands[seat].filter(x => x !== id).map(mjType);
    const shanten = mjShanten(rest, st.melds[seat].length);
    let ukeire = 0;
    if (shanten <= 2) {
      for (let tt = 0; tt < 34; tt++)
        if (mjShanten([...rest, tt], st.melds[seat].length) < shanten) ukeire += 4 - mjCounts(rest)[tt];
    }
    const counts = mjCounts(types);
    const isolation = counts[t] === 1 && mjIsTerminalHonor(t) ? 2 : counts[t] === 1 ? 1 : 0;
    const key = [shanten, -ukeire, -isolation, Math.random()];
    if (!bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1]) ||
        (key[0] === bestKey[0] && key[1] === bestKey[1] && key[2] < bestKey[2])) {
      bestKey = key; best = id;
    }
  }
  const rest = st.hands[seat].filter(x => x !== best).map(mjType);
  const canRiichi = st.melds[seat].every(m => m.type === 'ankan') &&
    st.players[seat].score >= 1000 && st.wall.length > 4 &&
    mjShanten(rest, st.melds[seat].length) === 0;
  actMajan(st, seat, { kind: 'discard', id: best, riichi: canRiichi && Math.random() < 0.85 });
}
