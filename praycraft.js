// PrayCraft main client. Original voxel sandbox for PlayWeb:
// deterministic 864x864 world (seed + diff save on Cloudflare DO),
// host-authoritative mobs/drops, procedural textures & synth sound.
import * as THREE from 'three';
import {
  WORLD_W, WORLD_H, SEA, GEN_VERSION, BLOCKS, BLK, ITEMS, RECIPES, SMELT, FUEL,
  TILES, TILE_ID, genChunk, findSpawn, isOpaque, isSolid, hash2,
} from './praycraft_core.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const WORLD_MODE = (params.get('world') || (params.get('pw_machine') || '').replace('praycraft-', '') || 'survival') === 'creative' ? 'creative' : 'survival';
const LOCAL_MODE = params.get('local') === '1';
const WANT_SPECTATE = params.get('spectate') === '1';
const CREATIVE = WORLD_MODE === 'creative';
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
$('loadSub').textContent = (CREATIVE ? 'クリエイティブ' : 'サバイバル') + 'ワールド' + (LOCAL_MODE ? '（ローカル）' : '');

// ---------------- settings ----------------
const settings = Object.assign(
  { dist: IS_TOUCH ? 6 : 8, sens: 1, vol: 0.7 },
  JSON.parse(localStorage.getItem('praycraft_settings') || '{}'));
function saveSettings() { try { localStorage.setItem('praycraft_settings', JSON.stringify(settings)); } catch {} }

// ---------------- procedural texture atlas (original art) ----------------
const ATLAS_COLS = 16, ATLAS_ROWS = 8, TILE_PX = 32;
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f), g = Math.min(255, ((n >> 8) & 255) * f), b = Math.min(255, (n & 255) * f);
  return `rgb(${r|0},${g|0},${b|0})`;
}
function buildAtlas() {
  const cv = document.createElement('canvas');
  cv.width = ATLAS_COLS * TILE_PX; cv.height = ATLAS_ROWS * TILE_PX;
  const ctx = cv.getContext('2d');
  const draw = (name, fn) => {
    const t = TILE_ID[name]; if (t === undefined) return;
    const ox = (t % ATLAS_COLS) * TILE_PX, oy = Math.floor(t / ATLAS_COLS) * TILE_PX;
    ctx.save(); ctx.translate(ox, oy); ctx.beginPath(); ctx.rect(0, 0, TILE_PX, TILE_PX); ctx.clip();
    fn(ctx, rng(1000 + t * 77));
    ctx.restore();
  };
  const px = (c, x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x * 2, y * 2, w * 2, h * 2); };
  const noiseFill = (base, varAmt, seedExtra = 0) => (c, r) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      px(c, x, y, 1, 1, shade(base, 1 - varAmt / 2 + r() * varAmt));
  };
  const speck = (c, r, col, n, size = 1) => {
    for (let i = 0; i < n; i++) px(c, Math.floor(r() * 16), Math.floor(r() * 16), size, size, col);
  };
  draw('grass_top', (c, r) => { noiseFill('#5fae3f', .35)(c, r); speck(c, r, '#7cc653', 40); speck(c, r, '#4a8f30', 30); });
  draw('dirt', (c, r) => { noiseFill('#8a5f3c', .4)(c, r); speck(c, r, '#6e4a2c', 26, 2); speck(c, r, '#a87c52', 18); });
  draw('grass_side', (c, r) => {
    noiseFill('#8a5f3c', .4)(c, r);
    for (let x = 0; x < 16; x++) { const d = 3 + Math.floor(r() * 3); for (let y = 0; y < d; y++) px(c, x, y, 1, 1, shade('#5fae3f', .85 + r() * .3)); }
  });
  draw('stone', (c, r) => { noiseFill('#7d7d7d', .22)(c, r); speck(c, r, '#666', 20, 2); speck(c, r, '#949494', 14); });
  draw('cobble', (c, r) => {
    noiseFill('#5c5c5c', .2)(c, r);
    for (let i = 0; i < 9; i++) {
      const x = Math.floor(r() * 12), y = Math.floor(r() * 12), w = 3 + Math.floor(r() * 3), h = 3 + Math.floor(r() * 2);
      px(c, x, y, w, h, shade('#8a8a8a', .8 + r() * .4)); px(c, x, y, w, 1, 'rgba(255,255,255,.25)');
    }
  });
  draw('sand', (c, r) => { noiseFill('#e3d9a3', .16)(c, r); speck(c, r, '#cbbd7f', 24); });
  draw('gravel', (c, r) => { noiseFill('#8d857e', .45)(c, r); speck(c, r, '#6b6259', 22, 2); speck(c, r, '#a89e93', 16); });
  const logSide = (base, dark) => (c, r) => {
    noiseFill(base, .25)(c, r);
    for (let x = 0; x < 16; x += 3 + Math.floor(r() * 3)) for (let y = 0; y < 16; y++) px(c, x, y, 1, 1, dark);
  };
  const logTop = (base, ring) => (c, r) => {
    noiseFill(base, .15)(c, r);
    for (let i = 0; i < 4; i++) { const m = 1 + i * 2; c.strokeStyle = ring; c.lineWidth = 2; c.strokeRect(m * 2, m * 2, (16 - m * 2) * 2, (16 - m * 2) * 2); }
  };
  draw('log_side', logSide('#6b4f2a', '#4f3a1e')); draw('log_top', logTop('#b08d55', '#7d6238'));
  draw('pale_log_side', logSide('#ddd6c4', '#3a3a3a')); draw('pale_log_top', logTop('#e6dfca', '#a99f83'));
  const leaves = base => (c, r) => {
    noiseFill(base, .5)(c, r); speck(c, r, shade(base, .55), 60, 2); speck(c, r, shade(base, 1.35), 40);
  };
  draw('leaves', leaves('#3e7d26')); draw('pale_leaves', leaves('#6fae4a'));
  draw('planks', (c, r) => {
    noiseFill('#b08d55', .2)(c, r);
    for (let y = 3; y < 16; y += 4) for (let x = 0; x < 16; x++) px(c, x, y, 1, 1, '#7d6238');
    for (let i = 0; i < 4; i++) px(c, Math.floor(r() * 16), i * 4, 1, 3, '#7d6238');
  });
  draw('glass', (c, r) => {
    c.clearRect(0, 0, 32, 32);
    c.fillStyle = 'rgba(210,240,245,.28)'; c.fillRect(0, 0, 32, 32);
    c.strokeStyle = 'rgba(235,250,252,.95)'; c.lineWidth = 3; c.strokeRect(1, 1, 30, 30);
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(6, 24); c.lineTo(16, 8); c.moveTo(14, 26); c.lineTo(24, 10); c.stroke();
  });
  draw('stonebrick', (c, r) => {
    noiseFill('#7a7a7a', .18)(c, r);
    c.fillStyle = '#565656';
    for (let y = 3; y < 16; y += 4) c.fillRect(0, y * 2, 32, 2);
    for (let row = 0; row < 4; row++) for (let x = (row % 2) * 4 + 3; x < 16; x += 8) c.fillRect(x * 2, row * 8, 2, 8);
  });
  draw('bedrock', (c, r) => { noiseFill('#4a4a4a', .7)(c, r); speck(c, r, '#222', 30, 3); speck(c, r, '#777', 18, 2); });
  draw('water', (c, r) => {
    noiseFill('#2e5fd8', .25)(c, r);
    for (let i = 0; i < 7; i++) { const y = Math.floor(r() * 16); for (let x = 0; x < 7; x++) px(c, (Math.floor(r() * 10) + x) % 16, y, 1, 1, 'rgba(160,210,255,.55)'); }
  });
  draw('lava', (c, r) => { noiseFill('#e85d04', .4)(c, r); speck(c, r, '#ffb703', 40, 2); speck(c, r, '#9d0208', 22, 2); });
  const ore = col => (c, r) => {
    noiseFill('#7d7d7d', .22)(c, r);
    for (let i = 0; i < 6; i++) { const x = 1 + Math.floor(r() * 13), y = 1 + Math.floor(r() * 13); px(c, x, y, 2, 2, col); px(c, x, y, 1, 1, shade(col, 1.5)); }
  };
  draw('coal_ore', ore('#262626')); draw('iron_ore', ore('#d8a583'));
  draw('gold_ore', ore('#f7d038')); draw('gem_ore', ore('#3fe8d8'));
  draw('workbench_top', (c, r) => {
    noiseFill('#b08d55', .18)(c, r);
    c.strokeStyle = '#5c4525'; c.lineWidth = 2;
    c.strokeRect(4, 4, 24, 24); c.beginPath(); c.moveTo(16, 4); c.lineTo(16, 28); c.moveTo(4, 16); c.lineTo(28, 16); c.stroke();
  });
  draw('workbench_side', (c, r) => {
    noiseFill('#9a7a48', .2)(c, r);
    px(c, 2, 2, 5, 5, '#c9c9c9'); px(c, 10, 2, 4, 6, '#8a8a8a'); px(c, 3, 10, 10, 2, '#6e5636');
  });
  draw('furnace_side', (c, r) => { noiseFill('#6e6e6e', .25)(c, r); speck(c, r, '#555', 16, 2); });
  draw('furnace_front', (c, r) => {
    noiseFill('#6e6e6e', .25)(c, r);
    px(c, 4, 5, 8, 6, '#1c1c1c'); px(c, 5, 8, 6, 2, '#e85d04'); px(c, 6, 7, 4, 1, '#ffb703');
    px(c, 5, 13, 6, 1, '#3a3a3a');
  });
  draw('chest_top', (c, r) => { noiseFill('#a67c3f', .18)(c, r); c.strokeStyle = '#5c4525'; c.lineWidth = 3; c.strokeRect(2, 2, 28, 28); });
  draw('chest_side', (c, r) => {
    noiseFill('#a67c3f', .18)(c, r);
    c.fillStyle = '#5c4525'; c.fillRect(0, 9, 32, 3);
    px(c, 7, 4, 2, 4, '#d9d9d9'); px(c, 7, 5, 2, 1, '#888');
  });
  draw('bed_top', (c, r) => {
    noiseFill('#c22f2f', .2)(c, r);
    px(c, 0, 0, 16, 5, '#f2f2f2'); px(c, 1, 1, 14, 3, '#ffffff');
    for (let x = 0; x < 16; x++) px(c, x, 5, 1, 1, '#8f1f1f');
  });
  draw('bed_side', (c, r) => { noiseFill('#8a6238', .2)(c, r); px(c, 0, 0, 16, 6, '#c22f2f'); px(c, 0, 6, 16, 1, '#f2f2f2'); });
  draw('torch', (c, r) => {
    c.clearRect(0, 0, 32, 32);
    px(c, 7, 7, 2, 9, '#7d5a30'); px(c, 6, 3, 4, 5, '#ffb703'); px(c, 7, 4, 2, 3, '#fff3b0');
  });
  draw('door', (c, r) => {
    noiseFill('#9a7a48', .2)(c, r);
    c.strokeStyle = '#5c4525'; c.lineWidth = 3; c.strokeRect(3, 1, 26, 30);
    px(c, 4, 3, 3, 4, '#bfe6f2'); px(c, 9, 3, 3, 4, '#bfe6f2');
    px(c, 12, 9, 2, 2, '#e8c832');
  });
  draw('snow', (c, r) => { noiseFill('#f4f8fa', .08)(c, r); speck(c, r, '#dde8ee', 18); });
  draw('ice', (c, r) => { noiseFill('#a8d4ec', .18)(c, r); speck(c, r, '#e2f2fb', 26); speck(c, r, '#7fb6d9', 14, 2); });
  draw('clay', (c, r) => { noiseFill('#9aa3b5', .16)(c, r); speck(c, r, '#7e8798', 16); });
  draw('sandstone', (c, r) => {
    noiseFill('#e0d29e', .14)(c, r);
    for (let y = 0; y < 16; y += 5) for (let x = 0; x < 16; x++) px(c, x, y, 1, 1, '#c4b27c');
    px(c, 3, 8, 10, 1, '#b3a06a'); px(c, 7, 9, 2, 3, '#b3a06a');
  });
  draw('sandstone_top', (c, r) => { noiseFill('#e6d9a8', .12)(c, r); c.strokeStyle = '#c4b27c'; c.lineWidth = 2; c.strokeRect(3, 3, 26, 26); });
  draw('bookshelf', (c, r) => {
    noiseFill('#9a7a48', .15)(c, r);
    const cols = ['#c22f2f', '#2f6dc2', '#3f9e4d', '#e8c832', '#8a4fc2', '#e07b2a'];
    for (const y0 of [1, 9]) for (let x = 1; x < 15; x += 2) px(c, x, y0, 2, 6, cols[Math.floor(r() * cols.length)]);
    px(c, 0, 7, 16, 2, '#7d6238'); px(c, 0, 15, 16, 1, '#7d6238');
  });
  draw('cactus_side', (c, r) => {
    noiseFill('#2e7d32', .25)(c, r);
    for (let x = 1; x < 16; x += 4) for (let y = 0; y < 16; y++) px(c, x, y, 1, 1, '#1e5622');
    speck(c, r, '#cfe8c8', 22);
  });
  draw('cactus_top', (c, r) => { noiseFill('#35913c', .25)(c, r); speck(c, r, '#cfe8c8', 14); });
  draw('flower', (c, r) => {
    c.clearRect(0, 0, 32, 32);
    px(c, 7, 8, 2, 8, '#2e7d32'); px(c, 5, 11, 3, 2, '#3f9e4d');
    for (const [x, y] of [[5,2],[9,2],[5,6],[9,6],[7,1],[7,7]]) px(c, x, y, 3, 3, '#e84a7a');
    px(c, 7, 4, 2, 2, '#ffd93b');
  });
  draw('tallgrass', (c, r) => {
    c.clearRect(0, 0, 32, 32);
    for (let i = 0; i < 9; i++) {
      const x = 1 + Math.floor(r() * 14), h = 6 + Math.floor(r() * 9);
      for (let y = 0; y < h; y++) px(c, x + (y > h - 3 ? (r() < .5 ? 1 : -1) : 0), 15 - y, 1, 1, shade('#57a832', .8 + r() * .5));
    }
  });
  draw('wool', (c, r) => { noiseFill('#ececec', .12)(c, r); speck(c, r, '#cfcfcf', 30, 2); });
  draw('brick', (c, r) => {
    noiseFill('#b8b0a4', .1)(c, r);
    for (let row = 0; row < 4; row++) for (let colI = 0; colI < 2; colI++) {
      const x = colI * 8 + (row % 2 ? -4 : 0);
      px(c, x + 0, row * 4, 7, 3, shade('#9e3d2e', .85 + r() * .3));
      if (x < 0) px(c, x + 16, row * 4, 7, 3, '#9e3d2e');
    }
  });
  draw('obsidian', (c, r) => { noiseFill('#1d1430', .5)(c, r); speck(c, r, '#3d2a63', 24, 2); speck(c, r, '#0d0819', 20, 2); });
  draw('pumpkin_side', (c, r) => {
    noiseFill('#e07b1a', .22)(c, r);
    for (let x = 2; x < 16; x += 4) for (let y = 0; y < 16; y++) px(c, x, y, 1, 1, '#b85e10');
  });
  draw('pumpkin_top', (c, r) => { noiseFill('#d97316', .2)(c, r); px(c, 7, 7, 2, 2, '#5c7a2e'); });
  draw('melon', (c, r) => {
    noiseFill('#5da244', .25)(c, r);
    for (let x = 1; x < 16; x += 4) for (let y = 0; y < 16; y++) px(c, x, y, 2, 1, '#2e6b22');
  });
  // items
  const itemBase = c => c.clearRect(0, 0, 32, 32);
  draw('stick', c => { itemBase(c); for (let i = 0; i < 11; i++) px(c, 3 + i, 12 - i, 2, 2, '#8a6238'); });
  const lump = col => (c, r) => { itemBase(c); for (let y = 4; y < 13; y++) for (let x = 3; x < 14; x++) if (r() < .92) px(c, x, y, 1, 1, shade(col, .75 + r() * .5)); };
  draw('coal', lump('#2b2b2b')); draw('raw_iron', lump('#c9a189')); draw('raw_gold', lump('#e8c832'));
  const ingot = col => c => {
    itemBase(c); px(c, 2, 9, 12, 4, col); px(c, 3, 7, 10, 2, shade(col, 1.2)); px(c, 2, 12, 12, 1, shade(col, .65));
  };
  draw('iron_ingot', ingot('#d8d8d8')); draw('gold_ingot', ingot('#f7d038'));
  draw('gem', c => {
    itemBase(c);
    px(c, 5, 3, 6, 2, '#7ff2e4'); px(c, 4, 5, 8, 3, '#3fe8d8'); px(c, 6, 8, 4, 4, '#22b8a8'); px(c, 7, 12, 2, 2, '#178a7d');
    px(c, 5, 4, 2, 2, '#eafffb');
  });
  const food = (body, top) => c => {
    itemBase(c);
    for (let y = 5; y < 14; y++) for (let x = 3; x < 13; x++) {
      const dx = x - 7.5, dy = y - 9.5;
      if (dx * dx / 20 + dy * dy / 18 < 1) px(c, x, y, 1, 1, body);
    }
    if (top) { px(c, 7, 2, 2, 3, '#6e4a2c'); px(c, 9, 2, 3, 2, '#3f9e4d'); }
  };
  draw('apple', food('#d92b2b', true));
  const meat = (raw) => c => {
    itemBase(c);
    for (let y = 4; y < 12; y++) for (let x = 2; x < 12; x++) {
      const dx = x - 6.5, dy = y - 7.5;
      if (dx * dx / 22 + dy * dy / 14 < 1) px(c, x, y, 1, 1, raw ? '#e88a9a' : '#a85a34');
    }
    px(c, 11, 10, 3, 2, '#f2ead8'); px(c, 13, 9, 2, 2, '#f2ead8'); px(c, 13, 12, 2, 2, '#f2ead8');
  };
  draw('pork_raw', meat(true)); draw('pork_cooked', meat(false));
  draw('beef_raw', meat(true)); draw('beef_cooked', meat(false));
  draw('chicken_raw', food('#e8b8a8')); draw('chicken_cooked', food('#c47a3a'));
  draw('bread', c => {
    itemBase(c);
    for (let y = 6; y < 12; y++) for (let x = 2; x < 14; x++) px(c, x, y, 1, 1, '#c98d45');
    px(c, 3, 5, 10, 2, '#e0aa5e');
    for (const x of [4, 7, 10]) px(c, x, 6, 2, 1, '#f2d49a');
  });
  draw('egg', c => { itemBase(c); for (let y = 3; y < 14; y++) { const w = y < 6 ? 2 : 4; px(c, 8 - w, y, w * 2, 1, '#f2ead8'); } });
  draw('feather', c => {
    itemBase(c);
    for (let i = 0; i < 11; i++) { px(c, 4 + i, 12 - i, 3, 2, '#f4f4f4'); }
    for (let i = 0; i < 11; i++) px(c, 5 + i, 13 - i, 1, 1, '#c9c9c9');
  });
  draw('bone', c => {
    itemBase(c);
    for (let i = 0; i < 9; i++) px(c, 4 + i, 11 - i, 2, 2, '#ece5d3');
    px(c, 2, 11, 3, 3, '#ece5d3'); px(c, 11, 2, 3, 3, '#ece5d3');
  });
  draw('string', c => {
    itemBase(c); c.strokeStyle = '#e8e8e8'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(6, 26); c.bezierCurveTo(2, 14, 26, 20, 24, 8); c.bezierCurveTo(22, 2, 10, 4, 12, 12); c.stroke();
  });
  draw('gunpowder', lump('#5a5a5a'));
  draw('arrow', c => {
    itemBase(c);
    for (let i = 0; i < 11; i++) px(c, 3 + i, 12 - i, 2, 1, '#b08d55');
    px(c, 12, 1, 3, 3, '#d8d8d8'); px(c, 2, 11, 3, 2, '#f4f4f4'); px(c, 3, 13, 2, 2, '#f4f4f4');
  });
  draw('bow', c => {
    itemBase(c); c.strokeStyle = '#8a6238'; c.lineWidth = 3;
    c.beginPath(); c.arc(6, 16, 13, -1.15, 1.15); c.stroke();
    c.strokeStyle = '#eee'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(11, 4); c.lineTo(11, 28); c.stroke();
  });
  const toolCols = { wood: '#b08d55', stone: '#8a8a8a', iron: '#e2e2e2', gold: '#f7d038', gem: '#3fe8d8' };
  for (const [tier, col] of Object.entries(toolCols)) {
    const handle = c => { for (let i = 0; i < 9; i++) px(c, 3 + i, 13 - i, 2, 2, '#8a6238'); };
    draw('pick_' + tier, c => {
      itemBase(c); handle(c);
      px(c, 4, 2, 9, 2, col); px(c, 3, 3, 2, 3, col); px(c, 12, 3, 2, 3, col); px(c, 8, 4, 2, 2, col);
    });
    draw('axe_' + tier, c => {
      itemBase(c); handle(c);
      px(c, 8, 1, 5, 6, col); px(c, 12, 2, 2, 4, shade(col, 1.15));
    });
    draw('shovel_' + tier, c => {
      itemBase(c); handle(c);
      px(c, 9, 1, 5, 6, col); px(c, 10, 0, 3, 2, col);
    });
    draw('sword_' + tier, c => {
      itemBase(c);
      for (let i = 0; i < 9; i++) px(c, 6 + i, 9 - i, 2, 2, col);
      px(c, 13, 0, 2, 2, shade(col, 1.2));
      px(c, 3, 10, 4, 2, '#5c4525'); px(c, 2, 12, 3, 3, '#8a6238');
    });
  }
  const armorCols = { wool: '#ececec', iron: '#d8d8d8', gold: '#f7d038', gem: '#3fe8d8' };
  for (const [mat, col] of Object.entries(armorCols)) {
    draw('helm_' + mat, c => { itemBase(c); px(c, 3, 5, 10, 5, col); px(c, 4, 3, 8, 2, col); px(c, 3, 10, 3, 3, shade(col, .8)); px(c, 10, 10, 3, 3, shade(col, .8)); });
    draw('chest_' + mat, c => { itemBase(c); px(c, 4, 3, 8, 10, col); px(c, 1, 3, 3, 6, shade(col, .85)); px(c, 12, 3, 3, 6, shade(col, .85)); px(c, 7, 5, 2, 6, shade(col, 1.15)); });
    draw('legs_' + mat, c => { itemBase(c); px(c, 4, 2, 8, 3, col); px(c, 4, 5, 3, 9, shade(col, .9)); px(c, 9, 5, 3, 9, shade(col, .9)); });
    draw('boots_' + mat, c => { itemBase(c); px(c, 2, 6, 4, 6, col); px(c, 10, 6, 4, 6, col); px(c, 1, 11, 6, 3, shade(col, .8)); px(c, 9, 11, 6, 3, shade(col, .8)); });
  }
  draw('crack', (c, r) => {
    c.clearRect(0, 0, 32, 32); c.strokeStyle = 'rgba(0,0,0,.8)'; c.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      c.beginPath(); let x = 16, y = 16; c.moveTo(x, y);
      const a = r() * Math.PI * 2;
      for (let s = 0; s < 3; s++) { x += Math.cos(a + (r() - .5)) * 7; y += Math.sin(a + (r() - .5)) * 7; c.lineTo(x, y); }
      c.stroke();
    }
  });
  return cv;
}
const atlasCanvas = buildAtlas();
const atlasURL = atlasCanvas.toDataURL();
function iconStyle(tileName) {
  const t = TILE_ID[tileName] || 0;
  const col = t % ATLAS_COLS, row = Math.floor(t / ATLAS_COLS);
  return `background-image:url(${atlasURL});background-size:${ATLAS_COLS * 100}% ${ATLAS_ROWS * 100}%;background-position:${col / (ATLAS_COLS - 1) * 100}% ${row / (ATLAS_ROWS - 1) * 100}%`;
}

// ---------------- synth sound (original, WebAudio) ----------------
const Sound = {
  ctx: null, master: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = settings.vol;
      this.master.connect(this.ctx.destination);
    } catch {}
  },
  setVol(v) { if (this.master) this.master.gain.value = v; },
  noise(dur, filterFreq, type = 'lowpass', gain = 0.5, pan = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * dur, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    let out = g;
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p); out = p;
    }
    src.connect(f); f.connect(g); out.connect(this.master);
    src.start();
  },
  tone(freq, dur, type = 'sine', gain = 0.25, slideTo = null, pan = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    let out = g;
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p); out = p;
    }
    o.connect(g); out.connect(this.master);
    o.start(); o.stop(t + dur + 0.02);
  },
  dig(mat) {
    const f = { grass: 700, dirt: 500, sand: 1400, stone: 900, wood: 600, glass: 2400, cloth: 400, snow: 900, water: 800 }[mat] || 700;
    this.noise(0.09, f, 'bandpass', 0.32);
  },
  breakBlock(mat) { this.dig(mat); this.noise(0.22, mat === 'glass' ? 3200 : 500, mat === 'glass' ? 'highpass' : 'lowpass', 0.5); },
  place(mat) { this.noise(0.07, 600, 'lowpass', 0.4); this.tone(140, 0.07, 'triangle', 0.18, 90); },
  step(mat) { this.noise(0.06, { grass: 650, sand: 1300, stone: 800, wood: 500 }[mat] || 600, 'bandpass', 0.12); },
  splash() { this.noise(0.35, 900, 'lowpass', 0.4); },
  hurt() { this.tone(220, 0.16, 'square', 0.16, 130); },
  eat() { for (let i = 0; i < 3; i++) setTimeout(() => this.noise(0.08, 500, 'bandpass', 0.35), i * 160); },
  pickup() { this.tone(520, 0.1, 'sine', 0.2, 880); },
  swing() { this.noise(0.08, 1800, 'bandpass', 0.1); },
  hit() { this.noise(0.1, 700, 'lowpass', 0.4); this.tone(160, 0.1, 'triangle', 0.2, 90); },
  explosion() { this.noise(0.9, 220, 'lowpass', 0.95); this.tone(70, 0.8, 'sine', 0.7, 34); },
  bow() { this.noise(0.12, 1600, 'bandpass', 0.25); this.tone(300, 0.12, 'triangle', 0.12, 140); },
  mob(kind, pan = 0, vol = 1) {
    const g = 0.16 * vol;
    if (kind === 'pig') this.tone(320 + Math.random() * 80, 0.14, 'square', g * .6, 200, pan);
    else if (kind === 'cow') this.tone(150, 0.4, 'sawtooth', g * .7, 110, pan);
    else if (kind === 'sheep') this.tone(420, 0.3, 'sawtooth', g * .5, 360, pan);
    else if (kind === 'chicken') this.tone(900 + Math.random() * 300, 0.08, 'square', g * .5, 700, pan);
    else if (kind === 'zombie') this.tone(95, 0.5, 'sawtooth', g, 70, pan);
    else if (kind === 'skeleton') this.noise(0.15, 2600, 'highpass', g, pan);
    else if (kind === 'spider') this.noise(0.2, 3000, 'bandpass', g * .8, pan);
    else if (kind === 'creeper') this.noise(0.5, 5000, 'highpass', g, pan);
  },
  ambient(isNight) {
    if (isNight) { // crickets
      for (let i = 0; i < 4; i++) setTimeout(() => this.tone(4300, 0.06, 'sine', 0.03), i * 130);
    } else { // bird chirp
      const base = 2200 + Math.random() * 900;
      this.tone(base, 0.12, 'sine', 0.045, base * 1.3);
      setTimeout(() => this.tone(base * 1.1, 0.1, 'sine', 0.04, base * 0.9), 170);
    }
  },
  pad() { // quiet synth pad chord, original progression
    if (!this.ctx) return;
    const chords = [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]];
    const chord = chords[Math.floor(Math.random() * chords.length)];
    for (const f of chord) {
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.035, t + 2.5);
      g.gain.linearRampToValueAtTime(0, t + 9);
      o.connect(g); g.connect(this.master);
      o.start(); o.stop(t + 9.2);
    }
  },
};

// ---------------- game state ----------------
const G = {
  seed: CREATIVE ? 20261214 : 20261215,
  role: 'pending', // player | spectator
  uid: null, hostUid: null, isHost: false,
  time: 1000, started: false, dead: false, sleeping: false,
  peers: new Map(), // uid -> {name, avatar, role, pos, target, model, sleeping}
  chunks: new Map(), // "cx,cz" -> {data, meshO, meshT, meshed, dirty}
  diffs: new Map(), // "cx,cz" -> Map(idx->id) received from server
  diffsKnown: new Set(),
  entities: new Map(), // host-simulated: id -> entity (mob/drop/arrow)
  entityModels: new Map(),
  nextEntityId: 1,
  blockEntities: new Map(), // "x,y,z" -> data (chest/furnace cache)
  stats: { fps: 0, drawCalls: 0, tris: 0 },
};
const player = {
  pos: new THREE.Vector3(WORLD_W / 2, 80, WORLD_W / 2),
  vel: new THREE.Vector3(),
  yaw: 0, pitch: 0, onGround: false, fly: CREATIVE, inWater: false, headInWater: false,
  hp: 20, hunger: 20, xp: 0, air: 10, fallStart: null, invulnUntil: 0,
  inv: new Array(36).fill(null), armor: new Array(4).fill(null),
  hotbarSel: 0, respawn: null, swingAt: 0, stepAcc: 0, hungerAcc: 0, regenAcc: 0,
};
const heldItem = () => player.inv[player.hotbarSel];
function toast(msg, ms = 2600) {
  const el = $('toast'); el.textContent = msg; el.style.display = 'block';
  clearTimeout(toast._t); toast._t = setTimeout(() => el.style.display = 'none', ms);
}

// ---------------- three setup ----------------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, IS_TOUCH ? 1.6 : 2));
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=.91;
renderer.setSize(innerWidth, innerHeight);
$('game').appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 40, 110);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 600);

const atlasTex = new THREE.CanvasTexture(atlasCanvas);
atlasTex.magFilter = THREE.NearestFilter;
atlasTex.minFilter = THREE.NearestMipmapLinearFilter;
atlasTex.generateMipmaps = true;
atlasTex.colorSpace = THREE.SRGBColorSpace;
// A seamless, octave-filtered field. Red stores the cumulus layer, green its
// sun-facing slope, blue fine surface grain. One small texture serves all biomes.
function weatherMap() {
  const N = 256, r = rng(548216), values = new Float32Array(N*N);
  for (let size=4, weight=.48; size<=128; size*=2,weight*=.55) {
    const grid = Float32Array.from({length:size*size},()=>r());
    const cell = (x,y)=>grid[(y%size)*size+x%size];
    const smooth = x=>x*x*(3-2*x);
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const a=i*size/N,b=j*size/N,x=Math.floor(a),y=Math.floor(b);
      const u=smooth(a-x),v=smooth(b-y);
      values[j*N+i]+=weight*((1-v)*(cell(x,y)*(1-u)+cell(x+1,y)*u)+v*(cell(x,y+1)*(1-u)+cell(x+1,y+1)*u));
    }
  }
  const data = new Uint8Array(N*N*4);
  for(let i=0;i<values.length;i++){
    data[i*4]=Math.min(255,values[i]*242);
    data[i*4+1]=Math.min(255,Math.max(0,128+850*(values[i]-values[(i+3*N)%values.length])));
    data[i*4+2]=r()*256;data[i*4+3]=255;
  }
  const map=new THREE.DataTexture(data,N,N);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true; map.needsUpdate=true;
  return map;
}
const chunkUniforms = {
  map: { value: atlasTex },
  turf: { value: atlasTex },
  microNormal: { value: atlasTex },
  cloudsHDR: { value: atlasTex },
  scannedSurface: { value: 0 },
  directSky: { value: 0 },
  weather: { value: weatherMap() },
  dayFactor: { value: 1 },
  skySun: { value: new THREE.Vector3(0,1,0) },
  skyWet: { value: 0 },
  submerged: { value: false },
  skyTime: { value: 0 },
  twilight: { value: 0 },
  fogColor: { value: new THREE.Color(0x87ceeb) },
  fogNear: { value: 40 }, fogFar: { value: 110 },
  camPos: { value: new THREE.Vector3() },
};
// Reuse the local CC0 surface pair and sky from the plaza. Keep the procedural
// materials available during startup and when an old offline cache lacks a map.
const groundLoader = new THREE.TextureLoader();
Promise.all(['lib/grassland.jpg','lib/grassland-normal.jpg'].map(path=>groundLoader.loadAsync(path))).then(([turf,normal])=>{
  turf.colorSpace=THREE.SRGBColorSpace;
  for(const tex of [turf,normal]){
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    tex.needsUpdate=true;
  }
  chunkUniforms.turf.value=turf;
  chunkUniforms.microNormal.value=normal;
  chunkUniforms.scannedSurface.value=1;
}).catch(()=>{});
import('./lib/three185/examples/jsm/loaders/HDRLoader.js')
  .then(({HDRLoader})=>new HDRLoader().loadAsync('lib/daylight.hdr'))
  .then(env=>{
    env.wrapS=THREE.RepeatWrapping;
    env.needsUpdate=true;
    chunkUniforms.cloudsHDR.value=env;
    chunkUniforms.directSky.value=1;
  }).catch(()=>{});

// The sky is a directional environment. The sun, atmospheric scattering and
// distant reflections all use the same radiance function in linear light.
const lightGLSL = `
  uniform vec3 skySun, fogColor;
  uniform sampler2D weather, cloudsHDR, turf;
  uniform float directSky,scannedSurface;
  uniform float skyWet, skyTime, twilight, dayFactor;
  vec3 air(vec3 d) {
    float y=smoothstep(-.1,.71,d.y);
    float disk=clamp(dot(d,skySun),0.,1.);
    vec3 zenith=fogColor*vec3(.068,.30,.81);
    vec3 haze=mix(fogColor,vec3(.96,.77,.47),.27*smoothstep(-.26,.24,skySun.y));
    vec3 sky=mix(haze,zenith,y);
    sky=mix(sky,vec3(1.,.234,.056),twilight*pow(disk,3.)*.7);
    sky+=vec3(1.,.55,.15)*(pow(disk,9.)*.25+pow(disk,90.)*.6+pow(disk,390.)*1.4)*dayFactor;
    return mix(sky,fogColor,skyWet*.66);
  }
  vec3 cloudLight(vec3 d,vec3 ambient){
    // Look up the same dome in both the sky and the water. Only the clouds
    // come from the scan. Sun, moon, time, haze and weather remain dynamic.
    float phase=smoothstep(-.22,.32,skySun.y);
    float blend=directSky*phase*(1.-.72*skyWet)*smoothstep(.004,.16,d.y);
    vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5+skyTime*.00037,
                 asin(clamp(d.y,-1.,1.))*.31830989+.5);
    vec3 l=texture2D(cloudsHDR,uv).rgb;
    float rim=pow(max(0.,dot(d,skySun)),7.);
    float dense=smoothstep(.19,.87,l.r);
    vec3 tint=mix(vec3(.78,.93,1.04),vec3(1.37,1.11,.77),dense);
    vec3 colour=l*tint*.88+vec3(.11,.082,.047)*pow(1.-max(0.,d.y),3.);
    float clear=smoothstep(.08,.56,d.y)*(1.-smoothstep(.24,.89,l.r));
    colour=mix(colour,vec3(.056,.215,.487)+.095*l,clear*.83);
    colour=mix(colour,colour*vec3(1.43,.83,.66),twilight*.47);
    return mix(ambient,colour+rim*vec3(.48,.24,.078),blend*.88);
  }
`;
const chunkVert = `
  attribute vec2 light; attribute float shade;
  varying vec2 vUv; varying vec2 vLight; varying float vShade; varying float vDist;
  uniform vec3 camPos; varying vec3 viewRay;
  void main(){
    vUv = uv; vLight = light; vShade = shade;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    viewRay = wp.xyz - camPos; vDist = length(viewRay);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const chunkFrag = `
  ${lightGLSL}
  varying vec3 viewRay;
  uniform sampler2D map, microNormal; uniform float fogNear,fogFar;
  uniform bool submerged;
  varying vec2 vUv; varying vec2 vLight; varying float vShade; varying float vDist;
  void main(){
    vec4 tex = texture2D(map,vUv);
    vec3 pos=viewRay+cameraPosition;
    vec3 ray=normalize(viewRay);
    vec3 n=normalize(cross(dFdx(viewRay),dFdy(viewRay)));
    vec2 tileUv=vec2(vUv.x,1.-vUv.y)*vec2(${ATLAS_COLS}.,${ATLAS_ROWS}.);
    float tile=floor(tileUv.x)+float(${ATLAS_COLS})*floor(tileUv.y);
    bool water=tile==float(${TILE_ID.water});
    bool grass=tile==float(${TILE_ID.grass_top});
    bool foliage=tile==float(${TILE_ID.leaves})||tile==float(${TILE_ID.pale_leaves});
    bool turfSide=tile==float(${TILE_ID.grass_side});
    bool dirt=tile==float(${TILE_ID.dirt});
    bool sand=tile==float(${TILE_ID.sand});
    bool rock=tile==float(${TILE_ID.stone})||tile==float(${TILE_ID.gravel});
    vec2 surface=abs(n.y)>.8?pos.xz:vec2(pos.x+pos.z,pos.y);
    vec3 field=texture2D(weather,surface*.056).rgb;
    vec3 cloudCover=texture2D(weather,pos.xz*.012).rgb;
    if(tile==float(${TILE_ID.tallgrass})){
      // The two crossed grass faces are retained for mining and selection.
      // Resolve individual curved blades independently of the tiny GUI icon.
      vec2 uv=fract(tileUv);
      float f=1.-uv.y;
      float lean=2.*uv.x-1.;
      float wind=.26*f*sin(skyTime*1.74+dot(pos.xz,vec2(.84,.24)));
      float strand=uv.x*14.-f*f*lean*3.7+wind+f*.39*sin(19.*uv.x+pos.z);
      float id=floor(strand);
      float size=.38+.52*fract(id*.618+floor(pos.x)*.21+floor(pos.z)*.43);
      float tip=f/size;
      if(abs(fract(strand)-.5)>.31*(1.-tip*tip)||tip>1.)discard;
      tex=vec4(mix(vec3(.026,.049,.012),vec3(.345,.446,.078),tip)*(.64+.72*size),1.);
    }else if(tex.a<.4)discard;
    float sky=vLight.x*dayFactor;
    float lvl=max(sky,vLight.y);
    float bright=.16+.84*pow(lvl,1.25);
    vec3 relief=n;
    vec2 scaleUV=surface*.145+vec2(field.r,field.g)*.035;
    vec3 detail=texture2D(turf,scaleUV).rgb;
    float sediment=clamp(dot(detail,vec3(4.5,6.,2.)),.28,2.78);
    if(scannedSurface>.5&&(grass||turfSide||dirt||rock||sand)){
      vec2 slope=texture2D(microNormal,scaleUV).xy*2.-1.;
      vec3 tangent=abs(n.y)>.8?vec3(1.,0.,0.):vec3(abs(n.z),0.,abs(n.x));
      vec3 bitangent=abs(n.y)>.8?vec3(0.,0.,1.):vec3(0.,1.,0.);
      relief=normalize(n+(tangent*slope.x+bitangent*slope.y)*(sand?.34:rock?1.:.72));
    }
    if(grass) {
      vec3 sod=mix(vec3(.036,.082,.015),vec3(.45,.385,.073),
        smoothstep(.29,.8,field.r*.58+cloudCover.r*.42));
      vec3 grassColour=mix(sod,tex.rgb*.81,.16);
      vec3 pasture=detail*vec3(1.47,1.91,.92)*(vec3(.46)+grassColour*3.35);
      tex.rgb=mix(grassColour,pasture,scannedSurface*.83)*(.73+.51*field.b);
      float patches=field.r*.54+cloudCover.r*.46;
      tex.rgb*=mix(vec3(.68,.7,.82),vec3(1.09,1.02,.89),smoothstep(.28,.62,patches));
      // Small petals taper into distance. Keep the transition free of
      // repeated red dots painted onto the surface of every other block.
      float drift=sin(pos.x*.64+pos.z*.24)+cos(pos.x*.31-pos.z*.4);
      float hay=smoothstep(.1,1.3,drift+.65*(field.b-.5));
      tex.rgb*=mix(vec3(.74,.86,.79),vec3(1.16,1.04,.87),hay);
      float flowers=smoothstep(.58,1.35,drift)*smoothstep(7.,11.,vDist)*(1.-smoothstep(27.,48.,vDist));
      vec3 bloom=mix(vec3(.74,.028,.02),vec3(.97,.85,.69),smoothstep(.35,.66,field.g));
      tex.rgb=mix(tex.rgb,bloom,flowers*smoothstep(.58,.76,field.b)*.41);
    }else if(foliage){
      vec3 leaves=texture2D(weather,surface*.49+skyTime*.0004).rgb;
      float tuft=smoothstep(.27,.7,leaves.r*.48+leaves.g*.22+leaves.b*.30);
      tex.rgb=mix(tex.rgb,vec3(.053,.108,.024),.68)*vec3(1.42,1.15,.96)*
        (.35+field.r*1.45)*(.39+1.58*tuft);
    }else if(turfSide||dirt){
      float grassLip=turfSide?(1.-smoothstep(.04,.24,fract(tileUv.y)-.128*field.g)):0.;
      vec3 soil=mix(tex.rgb,vec3(.197,.097,.042),.88)*(.48+.67*field.r+.29*field.g);
      soil=mix(soil,vec3(.112,.186,.026),grassLip);
      tex.rgb=mix(tex.rgb,soil*(.15+.85*sediment),scannedSurface*.96);
    }else if(tile==float(${TILE_ID.tallgrass})){
      tex.rgb*=vec3(.93,1.02,.82)*(.69+field.r*.86)*(.72+field.g);
    }else if(sand) {
      vec3 sandTint=vec3(.653,.5,.285)*(.84+field.r*.29+field.b*.12);
      tex.rgb=mix(tex.rgb,sandTint*(.765+.235*sediment),scannedSurface*.94);
    }else if(rock){
      tex.rgb=mix(tex.rgb,vec3(.195,.17,.15)*(.25+.72*sediment),scannedSurface*.85);
    }else if(tile==float(${TILE_ID.log_side})||tile==float(${TILE_ID.pale_log_side})){
      vec3 trunk=texture2D(weather,surface*vec2(1.45,.127)).rgb;
      vec3 bark=tile==float(${TILE_ID.log_side})?vec3(.138,.079,.04):vec3(.68,.62,.49);
      tex.rgb=mix(tex.rgb,bark,.75)*(.47+trunk.g*.73+trunk.b*.38);
    }
    vec3 col=tex.rgb*bright*vShade;
    col=mix(col,col*vec3(1.,.82,.6),vLight.y*(1.-sky)*.55);
    float incidence=max(0.,dot(relief,skySun));
    float lit=sky*smoothstep(-.18,.19,skySun.y);
    vec3 sunColor=mix(vec3(1.24,1.03,.76),vec3(1.55,.62,.23),twilight);
    float cover=smoothstep(.16,.51,cloudCover.r);
    vec3 ambient=vec3(.61,.74,.92);
    col*=mix(vec3(.82,.91,1.06),ambient+1.16*incidence*sunColor*cover,lit*(1.-skyWet*.57));
    if(!submerged&&n.y>.8&&(water || skyWet>.01)){
      vec2 p=pos.xz;
      vec2 ripples=texture2D(weather,p*.053+skyTime*vec2(.001,-.003)).rg-.5;
      vec2 wave=texture2D(weather,p.yx*vec2(.081,.16)+skyTime*vec2(.005,.012)).gr-.5;
      vec2 facets=ripples+wave*.73;
      vec3 spec=reflect(ray,normalize(relief+vec3(facets.y,0.,facets.x)*(water?.34:.1)));
      float glint=pow(max(0.,dot(spec,skySun)),112.);
      float grazing=pow(1.-clamp(-ray.y,0.,1.),4.);
      float coat=water?.27+.56*grazing:skyWet*(.03+.18*grazing);
      if(water){
        vec3 pool=mix(vec3(.009,.075,.098),vec3(.012,.24,.224),field.r);
        col=mix(col,pool*bright,.92);
        tex.a=.75+.22*grazing;
      }
      col=mix(col,cloudLight(spec,air(spec)),coat*sky);
      col+=glint*lit*sunColor*(water?2.:skyWet*.32);
    }
    float f=smoothstep(fogNear,fogFar,vDist);
    if(f>0.){
      vec3 ground=vec3(.112,.158,.045)*(.12+smoothstep(-.16,.36,skySun.y));
      vec3 haze=submerged?fogColor:mix(air(ray),ground,.98*(1.-smoothstep(-.035,.016,ray.y)));
      col=mix(col,haze,f);
    }
    gl_FragColor=vec4(col,tex.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const matOpaque = new THREE.ShaderMaterial({
  uniforms: chunkUniforms, vertexShader: chunkVert, fragmentShader: chunkFrag, side: THREE.DoubleSide,
});
const matTrans = new THREE.ShaderMaterial({
  uniforms: chunkUniforms, vertexShader: chunkVert, fragmentShader: chunkFrag,
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(480,32,16),
  new THREE.ShaderMaterial({
    side:THREE.BackSide, depthWrite:false, uniforms:chunkUniforms,
    vertexShader:`varying vec3 direction;
      void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      ${lightGLSL}
      varying vec3 direction;
      void main(){
        vec3 d=normalize(direction);
        float sun=clamp(dot(d,skySun),0.,1.);
        float moon=clamp(dot(d,-skySun),0.,1.);
        vec3 c=air(d);
        vec2 p=d.xz/(.27+max(d.y,0.))*.29;
        vec3 clouds=texture2D(weather,p+skyTime*vec2(.0013,.0009)).rgb;
        vec3 wind=texture2D(weather,p*2.6+vec2(.4,.67)+skyTime*vec2(.002,.0017)).rgb;
        float fill=clouds.r*.74+wind.r*.26+.15*skyWet;
        float alpha=smoothstep(.48,.66,fill)*smoothstep(.025,.24,d.y);
        float rim=pow(sun,10.);
        vec3 dusk=vec3(1.33,.83,.36);
        vec3 body=mix(vec3(.32,.41,.53),vec3(1.23,1.22,1.2),clouds.g);
        body=mix(body,dusk+rim*.35,.5*rim+.36*twilight);
        body*=smoothstep(-.35,.21,skySun.y)*(.94-.68*skyWet)+.03;
        c=cloudLight(d,mix(c,body,alpha*.93));
        c+=vec3(1.,.91,.69)*smoothstep(.99946,.99969,sun)*10.*(1.-alpha)*(1.-skyWet);
        c+=vec3(.63,.84,1.)*(smoothstep(.99956,.9998,moon)+.17*pow(moon,200.))*(1.-alpha)*(1.-skyWet);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
// Draw the dome behind the depth already written by the editable world.
skyDome.renderOrder=10;
scene.add(skyDome);
const starGeo = new THREE.BufferGeometry();
{
  const pts = [];
  for (let i = 0; i < 700; i++) {
    const a = Math.random() * Math.PI * 2, e = Math.asin(Math.random() * 2 - 1);
    pts.push(Math.cos(a) * Math.cos(e) * 380, Math.sin(e) * 380, Math.sin(a) * Math.cos(e) * 380);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
}
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
  color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false,
}));
scene.add(stars);
// Two overlapping radial terrain strips and a tree line form the distant
// landscape. Distinct elevations and normals allow light to travel across the
// ridges. All of this scenery is beyond the editable chunk radius.
function makeHorizon() {
  const rand=rng(50819), tau=Math.PI*2, count=520;
  const pos=[], pigment=[], index=[], needles=[], spray=[];
  const point=(a,r,h,c,u=-1,v=-1)=>{
    pos.push(Math.sin(a)*r,h,-Math.cos(a)*r);
    pigment.push(...c);needles.push(u,v);
    return pos.length/3-1;
  };
  // Unequally spaced summits. Periodic interpolation closes the seam at
  // north without giving every ridge the same wavelength and height.
  const slopes=[[],[]];
  for(const points of slopes){
    for(let a=0;a<tau-.18;a+=.056+rand()*.24)points.push([a,rand()]);
    points.push([tau,points[0][1]]);
  }
  const ridge=(a,layer)=>{
    const points=slopes[layer],i=points.findIndex(pt=>pt[0]>a);
    const [x0,y0]=points[i-1],[x1,y1]=points[i];
    const u=(a-x0)/(x1-x0);
    const t=.53*u+.47*u*u*(3-2*u);
    const profile=y0+(y1-y0)*t;
    const flank=.49-.35*Math.cos(8*a+.17+layer*.24)-.16*Math.cos(12*a-.23);
    const grade=flank*.62+profile*.38+.026*Math.abs(Math.sin(a*42+layer*3));
    return layer===0 ? .07+.42*grade : .03+.26*grade;
  };
  const shade=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
  const stone=[.19,.149,.121], snow=[.92,.93,1.], pine=[.028,.069,.049], moss=[.18,.211,.066];
  for(let layer=0;layer<2;layer++){
    const off=pos.length/3, radius=layer===0?304:222;
    for(let row=0;row<=10;row++)for(let i=0;i<count;i++){
      const f=row/10, a=tau*i/count;
      const height=ridge(a,layer), t=Math.max(0,Math.min(1,f+(rand()-.5)*.12));
      const r=radius*(.70+.30*f+Math.sin(9*a+layer)*.036+rand()*.025);
      const spurs=.009*Math.sin(a*45+1.8*f)+.006*Math.cos(a*97+3*f)+.003*Math.sin(145*a+f*4);
      const h=r*((height+spurs)*t-.17*(1.-t)*(1.-t)+(rand()-.5)*.017);
      const c=shade(layer===0?stone:shade(moss,pine,.26+rand()*.7),snow,
        THREE.MathUtils.smoothstep(h/r+rand()*.058,.306,.398));
      point(a,r,h,c);
      if(row>0) {
        const x=off+row*count+i,y=off+row*count+(i+1)%count;
        index.push(x-count,y-count,x,x,y-count,y);
      }
    }
  }
  // A low, irregular turf skirt bridges the last editable chunks and the
  // treeline. Keep the lower edge near the grass colour, even on clear days.
  for(let i=0;i<count;i++){
    const a=tau*i/count, prev=pos.length/3-2;
    const lip=.015*Math.sin(a*9)+.01*Math.sin(a*21)+.006*rand()-.035;
    point(a,153,-21,[.19,.23,.052]);
    point(a,154,154*lip,shade(pine,moss,.52+rand()*.45));
    const other=i===0?prev+2*count:prev;
    index.push(other,other+1,prev+2,prev+2,other+1,prev+3);
  }
  // Model each tree as a tapered, corrugated shell with drooping branch
  // tiers. On its sides the alpha channel cuts separate sprays of needles.
  const mask=document.createElement('canvas');
  mask.width=256;mask.height=256;
  const ctx=mask.getContext('2d'), leafRand=rng(13115);
  ctx.fillStyle='white';ctx.fillRect(119,2,18,252);
  for(let j=0;j<32;j++){
    const y=235-j*7.2,side=j%2?1:-1,l=(47+leafRand()*69)*side;
    for(let k=0;k<22;k++){
      const t=k/22,x=128+l*t,b=y-16*t+39*t*t;
      ctx.strokeStyle='hsl(0 0% '+(45+leafRand()*54)+'%)';ctx.lineWidth=2+leafRand()*3;
      ctx.beginPath();ctx.moveTo(x,b);ctx.lineTo(x+side*leafRand()*15,b-5-leafRand()*17);ctx.stroke();
    }
  }
  const canopy=new THREE.CanvasTexture(mask);
  for(let k=0;k<1570;k++){
    const a=tau*(k+rand())/1570,r=161+rand()*55;
    const h=r*ridge(a,1)*(-.12+(r-161)*.014);
    const broad=rand()<.28,amber=rand()<.18;
    const size=(broad?6:7)+rand()*9;
    const c=shade(pine,broad&&amber?[.399,.165,.036]:moss,
      broad?.39+rand()*.49:rand()*.29);
    for(let j=0;j<5;j++){
      const phase=j*tau/5+k;
      const spread=size*(broad?.375:.254)*(.71+rand()*.55);
      const x=spread*Math.sin(phase),z=spread*Math.cos(phase);
      const start=pos.length/3;
      for(let f=0;f<=2;f++){
        const t=f*.5,wide=broad?[.51,1,.48][f]:1-t*.87;
        const elevation=h+size*(.04+.89*t+.094*rand());
        const side=c.map(v=>v*(.48+t*.67+.13*Math.cos(phase)));
        point(a,r,elevation+size*.039,side,.50,.01+.98*t);
        point(a+wide*x/r,r+wide*z,elevation-size*.076,side,j%2?.01:.99,.01+.98*t);
      }
      index.push(start,start+1,start+2,start+2,start+1,start+3,start+2,start+3,start+4,start+4,start+3,start+5);
    }
  }
  // Haze in sheltered pockets has a low, broad Gaussian profile. Store
  // position, principal radii, density and phase once, in horizon coordinates.
  function mist(a,r,y,w,h,opacity){
    spray.push([Math.sin(a)*r,y,-Math.cos(a)*r,w,h,opacity,rand()]);
  }
  for(let i=0;i<67;i++){
    const a=tau*rand();
    mist(a,184+rand()*29,5+rand()*14,16+rand()*35,1.9+rand()*6,.07+rand()*.18);
  }
  // A broken cliff lip with two channels descends into the valley. Water,
  // bank and terrain share the mesh; only water vertices carry a flow mask.
  for(const center of [.16,-.66,1.68,2.96,-1.96]){
    const r=167, h=r*(.105+.042*Math.sin(center*3));
    // Continuous ledges descend behind the stream and into the fog.
    // Independent columns at y=0 previously left a visible gap below the water.
    const steps=44;
    for(let i=0;i<=steps;i++){
      const x=i/steps*2-1, a=center+x*.208;
      const top=h*(.95-.78*Math.abs(x)+.09*Math.sin(15*x)+.09*rand());
      const drift=5*Math.sin(10*x)+2*Math.sin(24*x);
      for(let k=0;k<=6;k++){
        const t=k/6;
        const d=r+3+drift*Math.min(1,Math.abs(x)*12)-14*(1-t)*(1-t)+rand()*1.4;
        const c=shade(stone,pine,.32+.45*rand());
        const edge=k===6||k<2||Math.abs(x)>.54;
        const v=point(a,d,-14+(top+14)*t,edge?shade(c,moss,.31):c);
        if(k&&i)index.push(v-8,v-1,v,v-8,v,v-7);
      }
    }
    for(let j=0;j<29;j++){
      const t=rand();
      mist(center-.015*t*t+.022*(rand()-.5),149+13*(1-t),
        h*(.88-.95*t*t),.37+1.47*t,1.6+2.08*t,.2+.28*rand());
    }
    for(let j=0;j<17;j++){
      mist(center-.018+.07*(rand()-.5),145+rand()*3,-1+rand()*3,
        1+6*rand(),1.1+2.6*rand(),.17+.39*rand());
    }
    for(const [offset,width,length] of [[-.008,.019,.97],[.007,.006,.9],[-.019,.003,.76]]){
      for(let k=0;k<4;k++){
        const a=center+offset+width*(k/4-.5),radius=r-1.8-rand();
        const start=pos.length/3;
        const waterMask=[.11+rand()*.52,.64,2.];
        for(let j=0;j<=9;j++){
          const t=j/9,depth=radius-13*t-2*t*t;
          const y=h*length-(h*length+9)*t*t;
          const bend=a-.017*t*t+.0019*t*Math.sin(13*t+k)+.014*(k/4-.5)*t*t;
          const m=point(bend,depth,y,waterMask);
          point(bend+width*(.25+.36*t*t),depth,y,waterMask);
          if(m!==start)index.push(m-2,m-1,m,m,m-1,m+1);
        }
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('albedo',new THREE.Float32BufferAttribute(pigment,3));
  geo.setAttribute('needleUV',new THREE.Float32BufferAttribute(needles,2));
  geo.setIndex(index);geo.computeVertexNormals();
  const terrain=new THREE.Mesh(geo,new THREE.ShaderMaterial({
    side:THREE.DoubleSide,uniforms:{...chunkUniforms,canopy:{value:canopy}},
    vertexShader:`
      attribute vec3 albedo;
      attribute vec2 needleUV;
      varying vec2 vNeedle;
      varying vec3 n,stone,p;
      void main(){
        n=normal;stone=albedo;p=position;vNeedle=needleUV;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      ${lightGLSL}
      varying vec3 n,stone,p;
      varying vec2 vNeedle;
      uniform sampler2D canopy;
      void main(){
        vec3 d=normalize(p);
        vec4 branch=texture2D(canopy,vNeedle);
        bool tree=vNeedle.x>=0.;
        if(tree && branch.a<.47)discard;
        vec2 uv=vec2(p.x+p.z,p.y)*vec2(.042,.019);
        vec3 grit=texture2D(weather,uv).rgb;
        vec3 normal=normalize(n+vec3(0.,grit.g-.5,0.));
        float slope=max(0.,dot(normal,skySun));
        float light=smoothstep(-.16,.36,skySun.y);
        vec3 fault=texture2D(weather,uv.yx*vec2(1.96,.49)+grit.g*.035).rgb;
        float seam=smoothstep(.02,.16,abs(fault.r-.53));
        vec3 surface=stone*(.47+grit.r*.55+grit.b*.39)*(.77+seam*.36);
        vec2 strata=vec2(p.x-p.z,p.y)*.059;
        vec3 granite=texture2D(turf,strata).rgb;
        float relief=clamp(dot(granite,vec3(4.,6.,2.)),.52,1.79);
        surface*=mix(1.,relief,scannedSurface*.62);
        surface*=vec3(.35,.43,.53)+(.08+.99*slope)*vec3(1.75,1.14,.67);
        if(tree){
          float back=pow(max(0.,dot(d,skySun)),3.);
          float needles=.64*branch.r+.36*texture2D(weather,p.xy*.13).g;
          surface=stone*(.63+.38*grit.g)*(.4+needles*1.14);
          surface+=stone*vec3(.95,.76,.49)*back*vNeedle.y*needles;
        }
        if(stone.b>1.5){
          vec2 flow=vec2((p.x+p.z)*.32,p.y*.049+skyTime*.43);
          float stream=texture2D(weather,flow).g;
          float froth=texture2D(weather,flow*vec2(1.91,1.3)-skyTime*.13).r;
          surface=vec3(.73,.89,.93)*stone.r*(.42+stream*.76+froth*.73);
        }
        surface*=.08+light;
        vec3 sky=air(d);
        float altitude=smoothstep(.02,.24,d.y);
        float haze=.039+(.33-.13*altitude)*smoothstep(158.,307.,length(p.xz));
        vec3 mountainAir=vec3(.215,.34,.534)*light;
        sky=mix(sky,mountainAir,.39*altitude*(1.-skyWet));
        haze=mix(haze,.85,skyWet*.78);
        float edge=.011*sin(10.*d.x+28.*d.z)+.014*(grit.r-.45);
        float veil=1.-smoothstep(-.049,.006,d.y+edge);
        sky=mix(sky,vec3(.112,.158,.045)*(.12+light),veil*.98);
        gl_FragColor=vec4(mix(surface,sky,mix(haze,1.,veil)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  // Integrate smooth splashes and atmospheric veils in a single draw. Eye
  // space ellipses keep their apparent volume at oblique viewing angles.
  const plume=new THREE.InstancedBufferGeometry();
  plume.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
  plume.setIndex([0,1,2,2,1,3]);
  plume.setAttribute('origin',new THREE.InstancedBufferAttribute(new Float32Array(spray.flatMap(s=>s.slice(0,3))),3));
  plume.setAttribute('shape',new THREE.InstancedBufferAttribute(new Float32Array(spray.flatMap(s=>s.slice(3))),4));
  plume.instanceCount=spray.length;
  const vapour=new THREE.Mesh(plume,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:chunkUniforms,
    vertexShader:`
      uniform float skyTime;
      attribute vec3 origin;
      attribute vec4 shape;
      varying vec2 q;
      varying float alpha;
      void main(){
        q=position.xy;
        float phase=shape.w*6.283+skyTime*(shape.x>10.?.045:.67);
        vec4 p=modelViewMatrix*vec4(origin,1.);
        p.xy+=1.27*shape.xy*(q+.22*vec2(sin(phase),cos(phase)));
        alpha=shape.z*(.82+.18*sin(phase*2.));
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform vec3 skySun;
      uniform float skyWet;
      varying vec2 q;
      varying float alpha;
      void main(){
        float sunlight=smoothstep(-.21,.32,skySun.y);
        vec3 c=vec3(.024,.043,.079)+vec3(.91,.907,.87)*sunlight*(1.-.48*skyWet);
        float weight=max(0.,exp(-4.5*dot(q,q))-.012);
        gl_FragColor=vec4(c,alpha*weight);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  vapour.frustumCulled=false;terrain.add(vapour);
  terrain.scale.setScalar(1.27);
  terrain.renderOrder=8;scene.add(terrain);
  return terrain;
}
const horizon=makeHorizon();
// Local ground cover is cosmetic. Anchor only on exposed grass in existing
// chunks; edits still use the voxel grid, without planting extra saved blocks.
function meadow() {
  const range=32, span=range*2+1, random=rng(37831), vertices=[], tint=[];
  const vertex=(x,y,z,r,g,b)=>{vertices.push(x,y,z);tint.push(r,g,b);};
  const blade=(x,z,h,dx,dz,w,c)=>{
    vertex(x-w*dz,0,z+w*dx,.022,.052,.015);
    vertex(x+w*dz,0,z-w*dx,.04,.087,.027);
    vertex(x+dx*h*.54,h,z+dz*h*.54,...c);
  };
  for(let j=0;j<7;j++){
    const x=(random()-.5)*.88,z=(random()-.5)*.88;
    for(let i=0;i<5;i++){
      const a=i*2.4+j;
      blade(x,z,.084+random()*.21,Math.cos(a),Math.sin(a),.009+random()*.015,
        i===2?[.44,.31,.061]:[.149+random()*.12,.332,.05]);
    }
  }
  // Flared, five-petal heads and stems. Petal colours vary with the field.
  for(let j=0;j<4;j++){
    const x=(random()-.5)*.82,z=(random()-.5)*.82,h=.185+j*.049;
    blade(x,z,h,0,1,.01,[.18,.39,.04]);
    for(let i=0;i<5;i++){
      const a=i*2*Math.PI/5;
      vertex(x,h,z+h*.54,1.5,.41,.025);
      for(const b of [a-.52,a+.52])vertex(x+.088*Math.cos(b),h+.026+random()*.025,
        z+h*.54+.088*Math.sin(b),2.,.75,.58);
    }
  }
  const geo=new THREE.InstancedBufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('tint',new THREE.Float32BufferAttribute(tint,3));
  const roots=new THREE.InstancedBufferAttribute(new Float32Array(span*span*4),4);
  roots.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('root',roots); geo.instanceCount=0;
  const blades=new THREE.Mesh(geo,new THREE.ShaderMaterial({
    side:THREE.DoubleSide,uniforms:chunkUniforms,
    vertexShader:`
      uniform vec3 skySun;
      uniform float skyTime,skyWet,dayFactor;
      attribute vec4 root;
      attribute vec3 tint;
      varying vec3 colour;
      void main(){
        vec3 v=position;
        vec2 p=root.xz;
        float d=distance(root.xyz,cameraPosition);
        // Stable sparse roots continue past the dense near patch. The
        // two kinds fade separately so walking never switches a whole ring.
        float farClump=step(.815,root.w);
        float s=mix(1.-smoothstep(8.,14.,d),1.-smoothstep(21.,30.,d),farClump);
        s*=1.+.78*farClump*smoothstep(8.,19.,d);
        float a=root.w*6.283;
        float drifts=sin(p.x*.64+p.y*.24)+cos(p.x*.31-p.y*.4);
        vec3 c=tint;
        if(tint.r>1.){
          float species=sin(p.y*.39+p.x*.29)+root.w*.32;
          if(tint.r>1.9)c=species<-.35?vec3(1.,.035,.015):
            species<.47?vec3(1.,.27,.4):vec3(1.3,1.16,.91);
          s*=smoothstep(.21,.87,drifts+root.w*.62);
        }
        v.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*v.xz;
        v.y*=.91+root.w*.53;
        v.x+=v.y*.18*sin(skyTime*1.74+dot(p,vec2(.84,.24)));
        vec3 at=root.xyz+v*s;
        colour=c*dayFactor*(.65+smoothstep(-.03,.61,skySun.y)*.61)*
          (.78+.62*root.w)*(1.-.35*skyWet);
        gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
      }`,
    fragmentShader:`
      varying vec3 colour;
      void main(){
        gl_FragColor=vec4(colour,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  blades.frustumCulled=false;scene.add(blades);
  let px,pz,py,dirty=true;
  return {
    changed(cx,cz){
      if(Math.abs(cx*16+8-px)<=range+8&&Math.abs(cz*16+8-pz)<=range+8) dirty=true;
    },
    refresh(cam){
      if(!dirty&&Math.abs(px-cam.x)<1.4&&Math.abs(pz-cam.z)<1.4&&Math.abs(py-cam.y)<1.4)return;
      px=Math.floor(cam.x);py=Math.floor(cam.y);pz=Math.floor(cam.z);
      dirty=false;let used=0;
      // Scan down from the canopy; ignore grass under a roof or under water.
      for(let z=pz-range;z<=pz+range;z++)for(let x=px-range;x<=px+range;x++){
        const dist2=(x-px)**2+(z-pz)**2;
        if(dist2>range*range)continue;
        const seed=hash2(1149,x,z);
        if(dist2>16*16&&seed<.815)continue;
        const chunk=G.chunks.get(chunkKey(x>>4,z>>4));
        if(!chunk?.meshO||!chunk.data)continue;
        const offset=(x&15)+16*(z&15);
        let y=WORLD_H;
        while(y>0&&!chunk.data[offset+(y-1)*256])y--;
        if(y===0||Math.abs(y-py)>range||chunk.data[offset+(y-1)*256]!==BLK.GRASS)continue;
        roots.setXYZW(used++,x+.5,y,z+.5,seed);
      }
      geo.instanceCount=used;blades.visible=used>0;roots.needsUpdate=true;
    }
  };
}
const pasture=meadow();

// selection highlight + crack overlay
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
  new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.7 }));
highlight.visible = false;
scene.add(highlight);
const crackMesh = new THREE.Mesh(new THREE.BoxGeometry(1.01, 1.01, 1.01),
  new THREE.MeshBasicMaterial({ map: atlasTex, transparent: true, opacity: 0, depthWrite: false }));
crackMesh.visible = false;
scene.add(crackMesh);

// ---------------- chunk store ----------------
const chunkKey = (cx, cz) => cx + ',' + cz;
function blockAt(x, y, z) {
  x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
  if (y < 0) return BLK.BEDROCK;
  if (y >= WORLD_H || x < 0 || z < 0 || x >= WORLD_W || z >= WORLD_W) return 0;
  const c = G.chunks.get(chunkKey(Math.floor(x / 16), Math.floor(z / 16)));
  if (!c || !c.data) return 0;
  return c.data[(x % 16) + (z % 16) * 16 + y * 256];
}
function setBlockLocal(x, y, z, id) {
  const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
  const c = G.chunks.get(chunkKey(cx, cz));
  const i = (x - cx * 16) + (z - cz * 16) * 16 + y * 256;
  if (c && c.data) c.data[i] = id;
  let d = G.diffs.get(chunkKey(cx, cz));
  if (!d) { d = new Map(); G.diffs.set(chunkKey(cx, cz), d); }
  d.set(i, id);
  queueMesh(cx, cz);
  if (x - cx * 16 === 0) queueMesh(cx - 1, cz);
  if (x - cx * 16 === 15) queueMesh(cx + 1, cz);
  if (z - cz * 16 === 0) queueMesh(cx, cz - 1);
  if (z - cz * 16 === 15) queueMesh(cx, cz + 1);
}

// worker pool (gen + mesh)
const workers = [];
const workerJobs = new Map();
let nextJobId = 1;
for (let i = 0; i < 2; i++) {
  const w = new Worker(new URL('./praycraft_worker.js', import.meta.url), { type: 'module' });
  w.onmessage = e => {
    const job = workerJobs.get(e.data.id);
    if (job) { workerJobs.delete(e.data.id); job(e.data); }
  };
  w.onerror = () => { /* fall back to main-thread gen below */ };
  workers.push({ w, busy: 0 });
}
function workerCall(msg, transfer = []) {
  return new Promise(resolve => {
    const slot = workers.reduce((a, b) => a.busy <= b.busy ? a : b);
    const id = nextJobId++;
    msg.id = id;
    slot.busy++;
    workerJobs.set(id, data => { slot.busy--; resolve(data); });
    try { slot.w.postMessage(msg, transfer); }
    catch { slot.busy--; workerJobs.delete(id); resolve(null); }
  });
}
const genQueue = [];
const meshQueue = new Set();
let genInFlight = 0, meshInFlight = 0;
function queueMesh(cx, cz) {
  if (cx < 0 || cz < 0 || cx >= 54 || cz >= 54) return;
  const c = G.chunks.get(chunkKey(cx, cz));
  if (c && c.data) { c.dirty = true; meshQueue.add(chunkKey(cx, cz)); }
}
async function genChunkAt(cx, cz) {
  const key = chunkKey(cx, cz);
  let c = G.chunks.get(key);
  if (c && (c.data || c.generating)) return;
  if (!c) { c = { data: null, meshO: null, meshT: null, meshed: false, dirty: false }; G.chunks.set(key, c); }
  c.generating = true;
  const diff = G.diffs.get(key);
  const res = await workerCall({ type: 'gen', seed: G.seed, mode: WORLD_MODE, cx, cz,
    diffs: diff ? [...diff.entries()] : null });
  c.generating = false;
  if (res && res.data) c.data = new Uint8Array(res.data);
  else { // worker unavailable: generate on main thread
    c.data = genChunk(G.seed, WORLD_MODE, cx, cz);
    if (diff) for (const [i, id] of diff) c.data[i] = id;
  }
  queueMesh(cx, cz);
  queueMesh(cx - 1, cz); queueMesh(cx + 1, cz); queueMesh(cx, cz - 1); queueMesh(cx, cz + 1);
}
function neighborsReady(cx, cz) {
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const nx = cx + dx, nz = cz + dz;
    if (nx < 0 || nz < 0 || nx >= 54 || nz >= 54) continue;
    const c = G.chunks.get(chunkKey(nx, nz));
    if (!c || !c.data) return false;
  }
  return true;
}
async function meshChunkAt(cx, cz) {
  const key = chunkKey(cx, cz);
  const c = G.chunks.get(key);
  if (!c || !c.data || c.meshing) return;
  if (!neighborsReady(cx, cz)) return; // retried by pump
  c.meshing = true; c.dirty = false;
  const chunks = [], transfer = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const n = G.chunks.get(chunkKey(cx + dx, cz + dz));
    if (n && n.data) { const copy = n.data.slice(); chunks.push(copy.buffer); transfer.push(copy.buffer); }
    else chunks.push(null);
  }
  const res = await workerCall({ type: 'mesh', cx, cz, chunks }, transfer);
  c.meshing = false;
  if (!res) { c.dirty = true; return; }
  const build = (part, mat) => {
    if (!part) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(part.pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(part.uv, 2));
    geo.setAttribute('light', new THREE.BufferAttribute(part.light, 2));
    geo.setAttribute('shade', new THREE.BufferAttribute(part.shade, 1));
    geo.setIndex(new THREE.BufferAttribute(part.index, 1));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx * 16, 0, cz * 16);
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.frustumCulled = true;
    geo.computeBoundingSphere();
    return mesh;
  };
  const newO = build(res.opaque, matOpaque);
  const newT = build(res.trans, matTrans);
  for (const [old, neu, slot] of [[c.meshO, newO, 'meshO'], [c.meshT, newT, 'meshT']]) {
    if (old) { scene.remove(old); old.geometry.dispose(); }
    c[slot] = neu;
    if (neu) scene.add(neu);
  }
  c.meshed = true;
  pasture.changed(cx,cz);
  if (c.dirty) meshQueue.add(key);
}
function pumpChunks() {
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  const R = settings.dist;
  // request diffs + generation for missing chunks, nearest first
  const missing = [];
  for (let dz = -R - 1; dz <= R + 1; dz++) for (let dx = -R - 1; dx <= R + 1; dx++) {
    const cx = pcx + dx, cz = pcz + dz;
    if (cx < 0 || cz < 0 || cx >= 54 || cz >= 54) continue;
    const c = G.chunks.get(chunkKey(cx, cz));
    if (!c || !c.data) missing.push([dx * dx + dz * dz, cx, cz]);
  }
  missing.sort((a, b) => a[0] - b[0]);
  const wantDiffs = [];
  for (const [, cx, cz] of missing.slice(0, 64)) {
    if (!G.diffsKnown.has(chunkKey(cx, cz))) wantDiffs.push([cx, cz]);
  }
  if (wantDiffs.length) requestDiffs(wantDiffs);
  for (const [, cx, cz] of missing) {
    if (genInFlight >= 4) break;
    if (!G.diffsKnown.has(chunkKey(cx, cz))) continue;
    const c = G.chunks.get(chunkKey(cx, cz));
    if (c && c.generating) continue;
    genInFlight++;
    genChunkAt(cx, cz).finally(() => genInFlight--);
  }
  // mesh dirty chunks nearest first
  if (meshQueue.size && meshInFlight < 3) {
    const list = [...meshQueue].map(k => k.split(',').map(Number))
      .sort((a, b) => ((a[0] - pcx) ** 2 + (a[1] - pcz) ** 2) - ((b[0] - pcx) ** 2 + (b[1] - pcz) ** 2));
    for (const [cx, cz] of list) {
      if (meshInFlight >= 3) break;
      if (!neighborsReady(cx, cz)) continue;
      meshQueue.delete(chunkKey(cx, cz));
      meshInFlight++;
      meshChunkAt(cx, cz).finally(() => meshInFlight--);
    }
  }
  // unload far chunks
  for (const [key, c] of G.chunks) {
    const [cx, cz] = key.split(',').map(Number);
    if (Math.abs(cx - pcx) > R + 3 || Math.abs(cz - pcz) > R + 3) {
      for (const slot of ['meshO', 'meshT']) {
        if (c[slot]) { scene.remove(c[slot]); c[slot].geometry.dispose(); }
      }
      G.chunks.delete(key);
      meshQueue.delete(key);
    }
  }
}
function chunksReadyAround(radius) {
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  let total = 0, ready = 0;
  for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
    const cx = pcx + dx, cz = pcz + dz;
    if (cx < 0 || cz < 0 || cx >= 54 || cz >= 54) continue;
    total++;
    const c = G.chunks.get(chunkKey(cx, cz));
    if (c && c.meshed) ready++;
  }
  return { ready, total };
}

// ---------------- networking / local mode ----------------
let ws = null, wsReady = false, reconnectTimer = null, authFailed = false;
const WORKER_URL = 'wss://playweb-arcade.hapushilu.workers.dev/ws/praycraft';
function localKey(suffix) { return `praycraft_local_${WORLD_MODE}_${suffix}`; }
function loadLocal() {
  try {
    const diffs = JSON.parse(localStorage.getItem(localKey('diffs')) || '{}');
    for (const [key, entries] of Object.entries(diffs)) G.diffs.set(key, new Map(entries));
    const save = JSON.parse(localStorage.getItem(localKey('save')) || 'null');
    const time = Number(localStorage.getItem(localKey('time')) || 1000);
    return { save, time };
  } catch { return { save: null, time: 1000 }; }
}
let localSaveTimer = null;
function persistLocal() {
  if (!LOCAL_MODE) return;
  clearTimeout(localSaveTimer);
  localSaveTimer = setTimeout(() => {
    try {
      const diffs = {};
      for (const [key, map] of G.diffs) if (map.size) diffs[key] = [...map.entries()];
      localStorage.setItem(localKey('diffs'), JSON.stringify(diffs));
      localStorage.setItem(localKey('save'), JSON.stringify(playerSaveData()));
      localStorage.setItem(localKey('time'), String(Math.floor(G.time)));
    } catch {}
  }, 400);
}
function requestDiffs(list) {
  if (LOCAL_MODE) {
    for (const [cx, cz] of list) G.diffsKnown.add(chunkKey(cx, cz));
    return;
  }
  if (!wsReady) return;
  for (const [cx, cz] of list) G.diffsKnown.add(chunkKey(cx, cz)); // optimistic; server replies all
  send({ t: 'want_chunks', chunks: list });
}
function send(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}
function sendEvent(ev) {
  if (LOCAL_MODE) { handleEvent(Object.assign({ from: G.uid }, ev), true); return; }
  send({ t: 'event', ev });
}
async function connect() {
  if (LOCAL_MODE) {
    const { save, time } = loadLocal();
    G.role = 'player'; G.uid = 'local'; G.hostUid = 'local'; G.isHost = true;
    G.time = time;
    applySave(save);
    return true;
  }
  let token = null, name = 'ゲスト', avatar = {};
  try { avatar = JSON.parse(localStorage.getItem('pw_arcade_avatar') || '{}'); } catch {}
  // wait briefly for account.js gate to settle
  for (let i = 0; i < 40; i++) {
    if (window.PWAccount && PWAccount.gateState() !== 'pending') break;
    await new Promise(r => setTimeout(r, 150));
  }
  if (window.PWAccount && PWAccount.user()) {
    name = PWAccount.user().username || name;
    try { token = await PWAccount.getIdToken(); } catch {}
  }
  return new Promise(resolve => {
    let settled = false;
    const done = ok => { if (!settled) { settled = true; resolve(ok); } };
    try { ws = new WebSocket(`${WORKER_URL}?world=${WORLD_MODE}`); }
    catch { return done(false); }
    const timeout = setTimeout(() => done(false), 9000);
    ws.onopen = () => send({ t: 'auth', token, name, avatar, spectate: WANT_SPECTATE });
    ws.onmessage = e => {
      let msg; try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.t === 'welcome') {
        clearTimeout(timeout);
        wsReady = true;
        onWelcome(msg);
        done(true);
      } else if (msg.t === 'full') {
        toast(msg.spectator ? '観戦も満員です' : `満員です（${msg.max}人まで）。観戦で入ります`, 4000);
      } else handleNetMessage(msg);
    };
    ws.onclose = () => {
      wsReady = false;
      if (G.started && !LOCAL_MODE) {
        toast('接続が切れました。再接続中…', 3000);
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => { connect(); }, 2500);
      }
      done(false);
    };
    ws.onerror = () => { clearTimeout(timeout); done(false); };
  });
}
function onWelcome(msg) {
  G.seed = msg.seed; G.role = msg.role; G.uid = msg.uid;
  G.time = msg.time; G.hostUid = msg.host;
  G.isHost = msg.host === msg.uid && msg.role === 'player';
  for (const peer of msg.peers || []) upsertPeer(peer);
  if (msg.entitySnapshot && !G.isHost) applyEntitySnapshot(msg.entitySnapshot);
  if (msg.role === 'spectator') {
    toast(WANT_SPECTATE ? '観戦モードで入りました' : 'ログインすると遊べます（観戦中）', 4200);
    $('specBar').style.display = 'flex';
    player.fly = true;
  }
  if (!G.started) applySave(msg.save);
  else if (msg.save && G.role === 'player') { /* reconnect: keep local state */ }
  updateStatus();
}
function upsertPeer(peer) {
  if (!peer || peer.uid === G.uid) return;
  let p = G.peers.get(peer.uid);
  if (!p) { p = { model: null, pos: null, target: null }; G.peers.set(peer.uid, p); }
  Object.assign(p, peer);
  if (peer.pos) p.target = peer.pos;
}
function handleNetMessage(msg) {
  switch (msg.t) {
    case 'peer_join':
      upsertPeer(msg.peer);
      G.hostUid = msg.host; G.isHost = G.hostUid === G.uid && G.role === 'player';
      if (msg.peer.role === 'player') toast(`${msg.peer.name} が入りました`);
      updateStatus(); break;
    case 'peer_leave': {
      const p = G.peers.get(msg.uid);
      if(p?.model){
        scene.remove(p.model.group);
        const mats=new Set();
        p.model.group.traverse(o=>{
          if(o.isMesh)o.geometry.dispose();
          if(o.material)mats.add(o.material);
        });
        for(const m of mats){
          if(m.map&&m.map!==atlasTex)m.map.dispose();
          m.dispose();
        }
      }
      G.peers.delete(msg.uid);
      const wasHost = G.hostUid !== msg.host;
      G.hostUid = msg.host;
      G.isHost = G.hostUid === G.uid && G.role === 'player';
      if (G.isHost && wasHost && msg.entitySnapshot) adoptEntities(msg.entitySnapshot);
      updateStatus(); break;
    }
    case 'chunk_diffs':
      for (const [cx, cz, entries] of msg.chunks) {
        const key = chunkKey(cx, cz);
        G.diffsKnown.add(key);
        if (entries.length) {
          let d = G.diffs.get(key);
          if (!d) { d = new Map(); G.diffs.set(key, d); }
          for (const [i, id] of entries) d.set(i, id);
          const c = G.chunks.get(key);
          if (c && c.data) { // apply late diffs to live chunk
            for (const [i, id] of entries) c.data[i] = id;
            queueMesh(cx, cz);
          }
        }
      }
      break;
    case 'edit':
      for (const e of msg.edits) {
        if (e.by === G.uid && !msg.restored) continue; // already applied optimistically
        setBlockLocal(e.x, e.y, e.z, e.id);
        if (e.id === 0) G.blockEntities.delete(`${e.x},${e.y},${e.z}`);
      }
      if (msg.restored) toast('建築を戻しました');
      break;
    case 'pos': {
      const p = G.peers.get(msg.uid);
      if (p) { p.target = msg.pos; if (!p.pos) p.pos = msg.pos; }
      break;
    }
    case 'entity_snapshot':
      if (!G.isHost) applyEntitySnapshot(msg.entities);
      break;
    case 'event': handleEvent(msg.ev, false); break;
    case 'block_entity': {
      const key = `${msg.x},${msg.y},${msg.z}`;
      if (msg.locked) { toast('他の人が開いています'); closePanel(); }
      else if (msg.data !== undefined) {
        G.blockEntities.set(key, msg.data);
        if (panelState.open && panelState.posKey === key) renderPanel();
      }
      break;
    }
    case 'time':
      G.time = msg.time;
      if (msg.slept) { toast('朝になりました ☀️'); G.sleeping = false; }
      break;
    case 'sleep': {
      const p = G.peers.get(msg.uid);
      if (p) p.sleeping = msg.sleeping;
      break;
    }
    case 'stamp': showStamp(msg.name, msg.text); break;
    case 'restore_done': toast(`${msg.count}手戻しました`); break;
    case 'error': console.warn('[PrayCraft]', msg.message); break;
  }
}
function playerSaveData() {
  return {
    pos: [player.pos.x, player.pos.y, player.pos.z], yaw: player.yaw, pitch: player.pitch,
    hp: player.hp, hunger: player.hunger, xp: player.xp, inv: player.inv, armor: player.armor,
    respawn: player.respawn, fly: player.fly,
  };
}
function applySave(save) {
  const spawn = findSpawn(G.seed, WORLD_MODE);
  if (save && Array.isArray(save.pos)) {
    player.pos.set(save.pos[0], save.pos[1], save.pos[2]);
    player.yaw = save.yaw || 0; player.pitch = save.pitch || 0;
    player.hp = CREATIVE ? 20 : (save.hp ?? 20);
    player.hunger = save.hunger ?? 20;
    player.xp = Number.isSafeInteger(save.xp) && save.xp > 0 ? save.xp : 0;
    if (Array.isArray(save.inv)) player.inv = save.inv.slice(0, 36).concat(new Array(36).fill(null)).slice(0, 36);
    if (Array.isArray(save.armor)) player.armor = save.armor.slice(0, 4);
    player.respawn = save.respawn || null;
    if (CREATIVE) player.fly = save.fly !== false;
  } else {
    player.pos.set(spawn.x, spawn.y, spawn.z);
    player.respawn = [spawn.x, spawn.y, spawn.z];
    if (!CREATIVE && !player.inv.some(Boolean)) {
      // starter kit so the first minutes flow (sakurai: reward early)
      player.inv[0] = { id: BLK.TORCH, n: 8 };
      player.inv[1] = { id: 147, n: 3 };
    }
  }
  if (CREATIVE && !player.inv.some(Boolean)) {
    [1, 3, 9, 10, 23, 35, 11, 36, 29].forEach((id, i) => player.inv[i] = { id, n: 64 });
  }
  renderHotbar(); renderVitals();
}
let saveTimer = 0;
function savePlayer() {
  if (G.role !== 'player') return;
  if (LOCAL_MODE) { persistLocal(); return; }
  send({ t: 'player_save', data: playerSaveData() });
}
addEventListener('beforeunload', () => savePlayer());
document.addEventListener('visibilitychange', () => { if (document.hidden) savePlayer(); });

// ---------------- inventory helpers ----------------
function addItem(id, n = 1, dur = null) {
  const def = ITEMS[id];
  if (!def) return false;
  if (CREATIVE && def.stack > 1) { /* still stack normally */ }
  let left = n;
  if (def.stack > 1) {
    for (let i = 0; i < 36 && left > 0; i++) {
      const s = player.inv[i];
      if (s && s.id === id && s.n < def.stack) {
        const add = Math.min(left, def.stack - s.n);
        s.n += add; left -= add;
      }
    }
  }
  for (let i = 0; i < 36 && left > 0; i++) {
    if (!player.inv[i]) {
      const add = Math.min(left, def.stack);
      player.inv[i] = { id, n: add };
      if (dur !== null && def.dur) player.inv[i].dur = dur;
      else if (def.dur) player.inv[i].dur = def.dur;
      left -= add;
    }
  }
  renderHotbar();
  if (panelState.open) renderPanel();
  return left === 0;
}
function consumeHeld(n = 1) {
  if (CREATIVE) return;
  const s = heldItem();
  if (!s) return;
  s.n -= n;
  if (s.n <= 0) player.inv[player.hotbarSel] = null;
  renderHotbar();
}
function damageHeldTool() {
  if (CREATIVE) return;
  const s = heldItem();
  if (!s || !ITEMS[s.id] || !ITEMS[s.id].dur) return;
  s.dur = (s.dur ?? ITEMS[s.id].dur) - 1;
  if (s.dur <= 0) {
    player.inv[player.hotbarSel] = null;
    Sound.noise(0.2, 1200, 'highpass', 0.4);
    toast('道具が壊れた！');
  }
  renderHotbar();
}
function armorPoints() {
  return player.armor.reduce((sum, s) => sum + (s && ITEMS[s.id] && ITEMS[s.id].armor ? ITEMS[s.id].armor.points : 0), 0);
}

// ---------------- physics (AABB, axis separated) ----------------
const P_HALF = 0.3, P_HEIGHT = 1.8, EYE = 1.62;
function collides(pos) {
  const x0 = Math.floor(pos.x - P_HALF), x1 = Math.floor(pos.x + P_HALF);
  const y0 = Math.floor(pos.y), y1 = Math.floor(pos.y + P_HEIGHT - 0.001);
  const z0 = Math.floor(pos.z - P_HALF), z1 = Math.floor(pos.z + P_HALF);
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    if (isSolid(blockAt(x, y, z))) return true;
  }
  return false;
}
function moveAxis(axis, amount) {
  if (amount === 0) return false;
  player.pos[axis] += amount;
  if (!collides(player.pos)) return false;
  // step back to the boundary
  const dir = Math.sign(amount);
  if (axis === 'y') {
    player.pos.y = dir < 0 ? Math.floor(player.pos.y) + 1 : Math.floor(player.pos.y + P_HEIGHT) - P_HEIGHT - 0.001;
    if (collides(player.pos)) player.pos.y -= amount;
  } else {
    const edge = dir > 0
      ? Math.floor(player.pos[axis] + P_HALF) - P_HALF - 0.001
      : Math.floor(player.pos[axis] - P_HALF) + 1 + P_HALF + 0.001;
    player.pos[axis] = edge;
    if (collides(player.pos)) player.pos[axis] -= amount;
  }
  return true;
}
const keys = {};
const input = { moveX: 0, moveZ: 0, jump: false, sneak: false, sprint: false, mine: false, place: false };
function updatePlayer(dt) {
  if (G.dead) return;
  const spectator = G.role === 'spectator';
  const speedBase = player.fly ? 11 : input.sprint ? 5.8 : input.sneak ? 1.8 : 4.4;
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  let mx = input.moveX, mz = input.moveZ;
  const len = Math.hypot(mx, mz);
  if (G.role === 'player' && (len || input.jump || input.mine || input.place)) {
    window.PWPlays?.once('praycraft-' + WORLD_MODE);
  }
  if (len > 1) { mx /= len; mz /= len; }
  // forward is -Z rotated by yaw
  const wishX = (-sin * -mz + cos * mx) * speedBase;
  const wishZ = (-cos * -mz - sin * mx) * speedBase;
  const feetBlock = blockAt(player.pos.x, player.pos.y + 0.3, player.pos.z);
  const eyeBlock = blockAt(player.pos.x, player.pos.y + EYE, player.pos.z);
  player.inWater = feetBlock === BLK.WATER;
  player.headInWater = eyeBlock === BLK.WATER;
  const inLava = feetBlock === BLK.LAVA || eyeBlock === BLK.LAVA;

  if (player.fly || spectator) {
    const accel = 10;
    player.vel.x += (wishX - player.vel.x) * Math.min(1, accel * dt);
    player.vel.z += (wishZ - player.vel.z) * Math.min(1, accel * dt);
    let vy = 0;
    if (input.jump) vy += speedBase * 0.9;
    if (input.sneak) vy -= speedBase * 0.9;
    if (spectator && followTarget) vy = 0;
    player.vel.y += (vy - player.vel.y) * Math.min(1, accel * dt);
  } else if (player.inWater) {
    player.vel.x += (wishX * 0.55 - player.vel.x) * Math.min(1, 6 * dt);
    player.vel.z += (wishZ * 0.55 - player.vel.z) * Math.min(1, 6 * dt);
    player.vel.y -= 8 * dt;
    if (input.jump) player.vel.y += 26 * dt;
    player.vel.y = Math.max(-3.2, Math.min(3.4, player.vel.y));
    player.fallStart = null;
  } else {
    const accel = player.onGround ? 14 : 3.2;
    player.vel.x += (wishX - player.vel.x) * Math.min(1, accel * dt);
    player.vel.z += (wishZ - player.vel.z) * Math.min(1, accel * dt);
    player.vel.y -= 28 * dt;
    player.vel.y = Math.max(-52, player.vel.y);
    if (input.jump && player.onGround) {
      player.vel.y = 8.6;
      player.onGround = false;
      addHungerExhaustion(0.05);
    }
  }
  const prevVy = player.vel.y;
  const wasGround = player.onGround;
  if (moveAxis('x', player.vel.x * dt)) {
    // auto-step up 1 block when walking (helps touch play a lot)
    if (player.onGround && !player.fly) {
      const saved = player.pos.clone();
      player.pos.y += 1.01;
      if (!collides(player.pos)) {
        player.pos.x += player.vel.x * dt;
        if (collides(player.pos)) player.pos.copy(saved);
        else { /* stepped */ }
      } else player.pos.copy(saved);
    } else player.vel.x = 0;
  }
  if (moveAxis('z', player.vel.z * dt)) {
    if (player.onGround && !player.fly) {
      const saved = player.pos.clone();
      player.pos.y += 1.01;
      if (!collides(player.pos)) {
        player.pos.z += player.vel.z * dt;
        if (collides(player.pos)) player.pos.copy(saved);
      } else player.pos.copy(saved);
    } else player.vel.z = 0;
  }
  player.onGround = false;
  if (moveAxis('y', player.vel.y * dt)) {
    if (prevVy < 0) {
      player.onGround = true;
      if (player.fallStart !== null && !CREATIVE && G.role === 'player') {
        const fall = player.fallStart - player.pos.y;
        if (fall > 3.6 && !player.inWater) hurtPlayer(Math.floor(fall - 3), '落下');
      }
      player.fallStart = null;
    }
    player.vel.y = 0;
  }
  if (!player.onGround && player.vel.y < -2 && player.fallStart === null) {
    player.fallStart = player.pos.y;
  }
  if (player.onGround) player.fallStart = null;
  // world bounds
  player.pos.x = Math.max(1.4, Math.min(WORLD_W - 1.4, player.pos.x));
  player.pos.z = Math.max(1.4, Math.min(WORLD_W - 1.4, player.pos.z));
  player.pos.y = Math.max(1, Math.min(WORLD_H + 30, player.pos.y));
  // footsteps + hunger
  if (player.onGround && (Math.abs(player.vel.x) > 0.6 || Math.abs(player.vel.z) > 0.6)) {
    player.stepAcc += Math.hypot(player.vel.x, player.vel.z) * dt;
    addHungerExhaustion(dt * (input.sprint ? 0.035 : 0.008));
    if (player.stepAcc > 2.1) {
      player.stepAcc = 0;
      const below = BLOCKS[blockAt(player.pos.x, player.pos.y - 0.5, player.pos.z)];
      Sound.step(below ? below.mat : 'grass');
    }
  }
  if (!CREATIVE && G.role === 'player' && !G.dead) {
    if (inLava) hurtPlayer(4, '溶岩', true);
    if (blockAt(player.pos.x, player.pos.y, player.pos.z) === BLK.CACTUS) hurtPlayer(1, 'サボテン');
    if (player.headInWater) {
      player.air -= dt;
      if (player.air < 0) { hurtPlayer(1, '溺水', true); player.air = 1.2; }
    } else player.air = Math.min(10, player.air + dt * 4);
    // hunger / regen
    if (player.hunger >= 18 && player.hp < 20) {
      player.regenAcc += dt;
      if (player.regenAcc > 3.5) { player.regenAcc = 0; player.hp = Math.min(20, player.hp + 1); addHungerExhaustion(1.2); renderVitals(); }
    } else if (player.hunger <= 0) {
      player.regenAcc += dt;
      if (player.regenAcc > 4) { player.regenAcc = 0; if (player.hp > 1) hurtPlayer(1, '空腹', true); }
    }
  }
}
function addHungerExhaustion(amount) {
  if (CREATIVE || G.role !== 'player') return;
  player.hungerAcc += amount;
  if (player.hungerAcc >= 4) {
    player.hungerAcc = 0;
    if (player.hunger > 0) { player.hunger--; renderVitals(); }
  }
}
function hurtPlayer(dmg, cause, ignoreInvuln = false) {
  if (CREATIVE || G.role !== 'player' || G.dead || dmg <= 0) return;
  const now = performance.now();
  if (!ignoreInvuln && now < player.invulnUntil) return;
  player.invulnUntil = now + 450;
  const reduced = Math.max(1, Math.round(dmg * (1 - Math.min(0.8, armorPoints() * 0.04))));
  player.hp -= ignoreInvuln ? dmg : reduced;
  Sound.hurt();
  flashDamage();
  renderVitals();
  if (player.hp <= 0) die(cause);
}
function flashDamage() {
  const el = $('game');
  el.style.filter = 'sepia(1) hue-rotate(-45deg) saturate(3)';
  setTimeout(() => el.style.filter = '', 140);
}
function die(cause) {
  G.dead = true;
  Sound.tone(300, 0.7, 'sawtooth', 0.2, 60);
  // drop everything where we died
  for (let i = 0; i < 36; i++) {
    const s = player.inv[i];
    if (s) spawnDropRequest(s.id, s.n, player.pos.x, player.pos.y + 0.6, player.pos.z, s.dur);
    player.inv[i] = null;
  }
  for (let i = 0; i < 4; i++) {
    const s = player.armor[i];
    if (s) spawnDropRequest(s.id, 1, player.pos.x, player.pos.y + 0.6, player.pos.z, s.dur);
    player.armor[i] = null;
  }
  $('deathMsg').textContent = cause ? `${cause}で死んでしまった…` : '';
  $('death').style.display = 'flex';
  document.exitPointerLock && document.exitPointerLock();
  renderHotbar(); renderVitals();
  savePlayer();
}
function respawn() {
  const r = player.respawn || (() => { const s = findSpawn(G.seed, WORLD_MODE); return [s.x, s.y, s.z]; })();
  player.pos.set(r[0], r[1], r[2]);
  player.vel.set(0, 0, 0);
  player.hp = 20; player.hunger = 20; player.air = 10;
  G.dead = false;
  $('death').style.display = 'none';
  renderVitals();
  savePlayer();
}

// ---------------- raycast (grid DDA) ----------------
function raycast(maxDist) {
  const dir = new THREE.Vector3(
    -Math.sin(player.yaw) * Math.cos(player.pitch),
    Math.sin(player.pitch),
    -Math.cos(player.yaw) * Math.cos(player.pitch));
  const origin = player.pos.clone(); origin.y += EYE;
  let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
  const stepX = dir.x > 0 ? 1 : -1, stepY = dir.y > 0 ? 1 : -1, stepZ = dir.z > 0 ? 1 : -1;
  const tdx = Math.abs(1 / (dir.x || 1e-9)), tdy = Math.abs(1 / (dir.y || 1e-9)), tdz = Math.abs(1 / (dir.z || 1e-9));
  let tmx = ((dir.x > 0 ? x + 1 - origin.x : origin.x - x)) * tdx;
  let tmy = ((dir.y > 0 ? y + 1 - origin.y : origin.y - y)) * tdy;
  let tmz = ((dir.z > 0 ? z + 1 - origin.z : origin.z - z)) * tdz;
  let face = [0, 0, 0], t = 0;
  for (let i = 0; i < 128; i++) {
    const id = blockAt(x, y, z);
    if (id && !BLOCKS[id].liquid && i > 0) return { x, y, z, id, face, dist: t };
    if (tmx < tmy && tmx < tmz) { x += stepX; t = tmx; tmx += tdx; face = [-stepX, 0, 0]; }
    else if (tmy < tmz) { y += stepY; t = tmy; tmy += tdy; face = [0, -stepY, 0]; }
    else { z += stepZ; t = tmz; tmz += tdz; face = [0, 0, -stepZ]; }
    if (t > maxDist) return null;
  }
  return null;
}
const reach = () => CREATIVE ? 7 : 5;

// ---------------- edit / interact ----------------
function editBlock(x, y, z, id) {
  const old = blockAt(x, y, z);
  setBlockLocal(x, y, z, id);
  if (id === 0) G.blockEntities.delete(`${x},${y},${z}`);
  if (!LOCAL_MODE) send({ t: 'edit', edits: [{ x, y, z, id, old }] });
  else persistLocal();
  return old;
}
let mineState = { key: null, progress: 0, lastSound: 0 };
const mineCue=document.getElementById('mineCue');
function showMineCue(label,progress=0,warn=false){
  if(!label){mineCue.hidden=true;return}
  if(mineCue.textContent!==label)mineCue.textContent=label;
  mineCue.hidden=false;
  mineCue.classList.toggle('warn',warn);
  mineCue.style.setProperty('--progress',Math.min(1,progress));
}
function updateMining(dt) {
  const target = (G.role === 'player' && !G.dead && !panelState.open && !menuOpen) ? raycast(reach()) : null;
  if (target) {
    highlight.visible = true;
    highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
  } else highlight.visible = false;
  if (!input.mine || !target) {
    if(!mineCue.hidden)showMineCue('');
    mineState = { key: null, progress: 0, lastSound: 0 };
    crackMesh.visible = false;
    return;
  }
  // attack mobs first if one is closer than the block
  if (tryAttackMob(target.dist)) { showMineCue(''); mineState.progress = 0; crackMesh.visible = false; return; }
  const def = BLOCKS[target.id];
  if (!def || def.hard === Infinity) {
    showMineCue(def?def.name+'は掘れません':'',0,true);
    mineState.key=null; mineState.progress=0; crackMesh.visible=false;
    return;
  }
  const key = `${target.x},${target.y},${target.z}`;
  if (mineState.key !== key) mineState = { key, progress: 0, lastSound: 0 };
  const held = heldItem();
  const tool = held && ITEMS[held.id] && ITEMS[held.id].tool;
  let speed = 1;
  if (tool && def.tool === tool.kind) speed = tool.speed;
  if(!CREATIVE && def.tool==='pick' && tool?.kind==='pick')speed *= 1+miningBonus()/100;
  const canDrop = !def.tier || (tool && tool.kind === def.tool && tool.tier >= def.tier);
  const mineTime = CREATIVE ? 0.02 : def.hard / speed * (canDrop ? 1 : 2.2);
  mineState.progress += dt / Math.max(0.05, mineTime);
  if(!CREATIVE){
    const hint=canDrop?'':def.tool==='pick'?' ・ 採取には強いツルハシが必要':' ・ 道具が必要';
    showMineCue(def.name+hint,mineState.progress,!canDrop);
  }
  player.swingAt = performance.now();
  if (performance.now() - mineState.lastSound > 240) {
    mineState.lastSound = performance.now();
    Sound.dig(def.mat);
  }
  crackMesh.visible = mineState.progress > 0.03;
  crackMesh.position.copy(highlight.position);
  crackMesh.material.opacity = Math.min(0.85, mineState.progress);
  if (mineState.progress >= 1) {
    mineState = { key: null, progress: 0, lastSound: 0 };
    crackMesh.visible = false;
    showMineCue('');
    breakBlock(target, canDrop);
  }
}
function breakBlock(target, canDrop) {
  const def = BLOCKS[target.id];
  Sound.breakBlock(def.mat);
  spawnParticles(target.x + 0.5, target.y + 0.5, target.z + 0.5, def.tiles[1], 18);
  editBlock(target.x, target.y, target.z, 0);
  if (!CREATIVE && canDrop && def.drop !== 0) {
    gainXp(oreXp[target.id]);
    const dropId = def.drop === -1 ? target.id : def.drop;
    if (ITEMS[dropId]) spawnDropRequest(dropId, 1, target.x + 0.5, target.y + 0.5, target.z + 0.5);
  }
  // leaves sometimes drop apples / saplings-as-sticks
  if (!CREATIVE && (target.id === BLK.LEAVES || target.id === BLK.PALE_LEAVES)) {
    if (Math.random() < 0.06) spawnDropRequest(140, 1, target.x + .5, target.y + .5, target.z + .5);
    else if (Math.random() < 0.1) spawnDropRequest(100, 1, target.x + .5, target.y + .5, target.z + .5);
  }
  damageHeldTool();
  addHungerExhaustion(0.01);
}
let placeCooldown = 0, eatState = { t: 0 }, bowState = { t: 0, charging: false };
function updatePlace(dt) {
  placeCooldown -= dt;
  if (!input.place || G.role !== 'player' || G.dead || panelState.open || menuOpen) {
    eatState.t = 0; bowState.charging = false; bowState.t = 0;
    return;
  }
  const held = heldItem();
  const heldDef = held && ITEMS[held.id];
  // eating
  if (heldDef && heldDef.food && !CREATIVE) {
    if (player.hunger >= 20) return;
    eatState.t += dt;
    player.swingAt = performance.now();
    if (eatState.t > 1.4) {
      eatState.t = 0;
      player.hunger = Math.min(20, player.hunger + heldDef.food.hunger);
      player.hp = Math.min(20, player.hp + (heldDef.food.heal || 0));
      Sound.eat(); consumeHeld(1); renderVitals();
    }
    return;
  }
  // bow
  if (held && held.id === 154) {
    bowState.charging = true;
    bowState.t += dt;
    return;
  }
  if (placeCooldown > 0) return;
  const target = raycast(reach());
  if (!target) return;
  // interactables first
  if (interactBlock(target)) { placeCooldown = 0.32; return; }
  if (!held || !heldDef || !heldDef.block) return;
  const x = target.x + target.face[0], y = target.y + target.face[1], z = target.z + target.face[2];
  if (x < 1 || z < 1 || x >= WORLD_W - 1 || z >= WORLD_W - 1 || y < 1 || y >= WORLD_H) return;
  const existing = blockAt(x, y, z);
  if (existing !== 0 && !BLOCKS[existing].liquid && existing !== BLK.TALLGRASS && existing !== BLK.FLOWER) return;
  // don't place inside the player / mobs
  if (BLOCKS[heldDef.block].solid) {
    const overlap = (px, py, pz, half, height) =>
      x + 1 > px - half && x < px + half && z + 1 > pz - half && z < pz + half &&
      y + 1 > py && y < py + height;
    if (overlap(player.pos.x, player.pos.y, player.pos.z, P_HALF, P_HEIGHT)) return;
    for (const e of G.entities.values()) {
      if (e.kind !== 'drop' && overlap(e.x, e.y, e.z, 0.4, 1)) return;
    }
  }
  // torch needs support below or beside
  if (heldDef.block === BLK.TORCH && !isSolid(blockAt(x, y - 1, z))) {
    toast('松明は地面の上に置いてね');
    placeCooldown = 0.4;
    return;
  }
  editBlock(x, y, z, heldDef.block);
  Sound.place(BLOCKS[heldDef.block].mat);
  player.swingAt = performance.now();
  consumeHeld(1);
  placeCooldown = 0.22;
}
function releaseBow() {
  if (!bowState.charging) return;
  bowState.charging = false;
  const charge = Math.min(1, bowState.t / 1.1);
  bowState.t = 0;
  if (charge < 0.12) return;
  const hasArrow = CREATIVE || player.inv.some(s => s && s.id === 153);
  if (!hasArrow) { toast('矢がない！'); return; }
  if (!CREATIVE) {
    const i = player.inv.findIndex(s => s && s.id === 153);
    player.inv[i].n--;
    if (player.inv[i].n <= 0) player.inv[i] = null;
    renderHotbar();
  }
  const dir = new THREE.Vector3(
    -Math.sin(player.yaw) * Math.cos(player.pitch),
    Math.sin(player.pitch),
    -Math.cos(player.yaw) * Math.cos(player.pitch));
  const speed = 14 + charge * 26;
  Sound.bow();
  damageHeldTool();
  sendEvent({
    kind: 'arrow_shoot',
    x: player.pos.x, y: player.pos.y + EYE, z: player.pos.z,
    vx: dir.x * speed, vy: dir.y * speed, vz: dir.z * speed,
    dmg: 3 + Math.round(charge * 6), owner: G.uid,
  });
  if (G.isHost || LOCAL_MODE) handleEvent({
    kind: 'arrow_shoot', from: G.uid,
    x: player.pos.x, y: player.pos.y + EYE, z: player.pos.z,
    vx: dir.x * speed, vy: dir.y * speed, vz: dir.z * speed,
    dmg: 3 + Math.round(charge * 6), owner: G.uid,
  }, true);
}
function interactBlock(target) {
  const id = target.id;
  const key = `${target.x},${target.y},${target.z}`;
  if (id === BLK.DOOR || id === BLK.DOOR_OPEN) {
    editBlock(target.x, target.y, target.z, id === BLK.DOOR ? BLK.DOOR_OPEN : BLK.DOOR);
    Sound.noise(0.12, 700, 'bandpass', 0.3);
    return true;
  }
  if (id === BLK.WORKBENCH) { openPanel('craft3'); return true; }
  if (id === BLK.CHEST || id === BLK.FURNACE) {
    const kind = id === BLK.CHEST ? 'chest' : 'furnace';
    openPanel(kind, target);
    if (LOCAL_MODE) {
      try {
        const saved = JSON.parse(localStorage.getItem(localKey('be_' + key)) || 'null');
        if (saved) G.blockEntities.set(key, saved);
      } catch {}
      renderPanel();
    } else {
      send({ t: 'block_entity', action: 'get', x: target.x, y: target.y, z: target.z });
    }
    return true;
  }
  if (id === BLK.BED) {
    player.respawn = [target.x + 0.5, target.y + 1.2, target.z + 0.5];
    const isNight = G.time > 12500 && G.time < 23500;
    if (isNight && !CREATIVE) {
      G.sleeping = true;
      toast('おやすみ… 全員寝ると朝になるよ');
      if (LOCAL_MODE) { G.time = 1000; G.sleeping = false; toast('朝になりました ☀️'); }
      else send({ t: 'sleep', sleeping: true });
    } else {
      toast('リスポーン地点を設定したよ 🛏️');
    }
    savePlayer();
    return true;
  }
  return false;
}
function setBlockEntity(pos, kind, data) {
  const key = `${pos.x},${pos.y},${pos.z}`;
  G.blockEntities.set(key, data);
  if (LOCAL_MODE) {
    try { localStorage.setItem(localKey('be_' + key), JSON.stringify(data)); } catch {}
  } else {
    send({ t: 'block_entity', action: 'set', x: pos.x, y: pos.y, z: pos.z, kind, data });
  }
}

// ---------------- particles ----------------
const particlePool = [];
const particleGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
function spawnParticles(x, y, z, tileName, n, color = null) {
  const t = TILE_ID[tileName] || 0;
  const uv = new THREE.BufferAttribute(new Float32Array(24 * 2), 2);
  const col = t % ATLAS_COLS, row = Math.floor(t / ATLAS_COLS);
  for (let i = 0; i < 24; i++) {
    uv.setXY(i, (col + 0.5) / ATLAS_COLS, 1 - (row + 0.5) / ATLAS_ROWS);
  }
  for (let i = 0; i < n; i++) {
    const mat = new THREE.MeshBasicMaterial({ map: atlasTex, color: color || 0xffffff });
    const geo = particleGeo.clone();
    geo.setAttribute('uv', uv);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x + (Math.random() - .5) * .7, y + (Math.random() - .5) * .7, z + (Math.random() - .5) * .7);
    scene.add(m);
    particlePool.push({
      m, life: 0.55 + Math.random() * 0.3,
      vx: (Math.random() - .5) * 3.4, vy: Math.random() * 3.6, vz: (Math.random() - .5) * 3.4,
    });
  }
}
function updateParticles(dt) {
  for (let i = particlePool.length - 1; i >= 0; i--) {
    const p = particlePool[i];
    p.life -= dt;
    p.vy -= 16 * dt;
    p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
    p.m.rotation.x += dt * 6; p.m.rotation.y += dt * 5;
    if (p.life <= 0) {
      scene.remove(p.m); p.m.geometry.dispose(); p.m.material.dispose();
      particlePool.splice(i, 1);
    }
  }
}

// ---------------- models (block humans & mobs, original art) ----------------
scene.add(new THREE.AmbientLight(0xffffff, 0.75));
const sunsetLight=new THREE.Color(0xff8745);
const sunLight = new THREE.DirectionalLight(0xffffff, 0.9);
scene.add(sunLight);
function faceTexture(draw) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 32;
  draw(cv.getContext('2d'));
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}
const lam = color => new THREE.MeshLambertMaterial({ color });
const HAIR_COLORS = [0x2b2118, 0x5a3a1e, 0xc9a24a, 0xe8e0d0, 0xd94f70, 0x4a7ad9, 0x3fae6a, 0x8a4fc2, 0xe07b2a, 0x222222];
const SKIN_COLORS = [0xf2c79b, 0xe8b088, 0xc98a5e, 0x9a6544, 0xf7d7b5];
const OUTFIT_COLORS = [0x3a7bd5, 0xd94f4f, 0x3fae6a, 0xf2c94c, 0x8a4fc2, 0x2b2b3a, 0xf2f2f2, 0xe07b2a, 0x4ac2c9, 0xd94f9e];
// Model the layers on each moving body part as a single vertex-coloured
// geometry. Pitch must affect the fringe and the face together.
function buildAvatarModel(avatar = {}) {
  const pick=(palette,i)=>palette[Math.abs(i|0)%palette.length];
  const hair=pick(HAIR_COLORS,avatar.hair);
  const skin=pick(SKIN_COLORS,avatar.body);
  const outfit=pick(OUTFIT_COLORS,avatar.outfit ?? avatar.style);
  const pants=pick(OUTFIT_COLORS,(avatar.extra|0)+5);
  const dark=0x302621, welt=0x885531, brass=0xffbd5c, linen=0xdcb790;
  const shade=(c,t)=>new THREE.Color(c).multiplyScalar(t).getHex();
  const g=new THREE.Group();
  const cloth=new THREE.MeshLambertMaterial({vertexColors:true});
  const cube=new THREE.BoxGeometry();
  function piece(x,y,z,build) {
    const pos=[],normal=[],tint=[],index=[];
    const {position:p,normal:n}=cube.attributes;
    build((colour,w,h,d,cx,cy,cz)=>{
      const base=pos.length/3;
      const c=new THREE.Color(colour);
      for(let i=0;i<p.count;i++){
        pos.push(cx+p.getX(i)*w,cy+p.getY(i)*h,cz+p.getZ(i)*d);
        normal.push(n.getX(i),n.getY(i),n.getZ(i));
        tint.push(c.r,c.g,c.b);
      }
      for(const i of cube.index.array)index.push(base+i);
    });
    const geo=new THREE.BufferGeometry();
    geo.setIndex(index);
    for(const [name,values] of [['position',pos],['normal',normal],['color',tint]]){
      geo.setAttribute(name,new THREE.Float32BufferAttribute(values,3));
    }
    const part=new THREE.Mesh(geo,cloth);
    part.position.set(x,y,z);g.add(part);return part;
  }
  // Three's box front is +Z. Hair and the expedition pack sit on -Z.
  const head=piece(0,1.53,0,b=>{
    b(skin,.5,.49,.49,0,0,0);
    b(hair,.57,.16,.58,0,.23,0);
    b(shade(hair,.7),.56,.39,.125,0,.016,-.216);
    for(let i=-2;i<=2;i++){
      const h=[.11,.055,.088,.04,.16][i+2];
      b(shade(hair,1.24-h*2),.112,h,.075,i*.109,.17-h*.5,.243);
    }
    for(const side of [-1,1]){
      b(hair,.058,.2,.32,side*.247,.1,.014);
      b(skin,.072,.098,.093,side*.25,-.054,.02);
      b(0xfff4d7,.103,.072,.017,side*.099,-.024,.246);
      b(0x2e2120,.067,.083,.023,side*.09,-.018,.25);
      b(0xfffbec,.022,.023,.011,side*.09-.014,.005,.263);
      b(hair,.108,.022,.027,side*.099,.059,.247);
      b(shade(skin,.76),.083,.032,.017,side*.16,-.098,.242);
    }
    b(0x9b5436,.095,.023,.012,0,-.146,.244);
  });
  piece(0,.93,0,b=>{
    b(outfit,.55,.71,.3,0,0,0);
    b(shade(outfit,.72),.59,.1,.335,0,.315,0);
    b(linen,.034,.6,.021,0,0,.151);
    b(dark,.58,.098,.334,0,-.267,0);
    b(brass,.12,.08,.033,0,-.267,.17);
    b(welt,.069,.043,.034,0,-.267,.175);
    for(const side of [-1,1]){
      b(dark,.061,.48,.34,side*.191,.115,0);
      b(welt,.042,.475,.348,side*.191,.115,0);
      b(brass,.064,.057,.034,side*.191,.044,.175);
    }
    if(!avatar.cape&&!avatar.wing){
      b(welt,.45,.55,.212,0,.048,-.214);
      b(linen,.43,.38,.186,0,.057,-.24);
      b(shade(linen,.78),.424,.149,.206,0,.202,-.26);
      b(welt,.323,.133,.092,0,-.137,-.313);
      for(const side of [-1,1]){
        b(dark,.051,.393,.037,side*.14,.081,-.353);
        b(brass,.059,.067,.026,side*.14,.058,-.374);
        b(shade(linen,.81),.098,.233,.13,side*.24,-.085,-.235);
      }
    }
  });
  function sleeve(side){
    return piece(side*.376,1.244,0,b=>{
      b(outfit,.191,.51,.248,0,-.195,0);
      b(shade(outfit,.68),.201,.09,.25,0,-.424,0);
      b(linen,.203,.034,.254,0,-.385,0);
      b(skin,.151,.153,.171,0,-.54,.019);
    });
  }
  function boot(side){
    return piece(side*.14,.59,0,b=>{
      b(pants,.231,.46,.25,0,-.21,0);
      b(welt,.242,.2,.27,0,-.45,0);
      b(shade(welt,.66),.25,.121,.331,0,-.5,.03);
      b(dark,.253,.047,.337,0,-.563,.03);
      b(linen,.161,.037,.031,0,-.415,.143);
    });
  }
  const armL=sleeve(-1),armR=sleeve(1),legL=boot(-1),legR=boot(1);
  const held=box(.195,.195,.195,new THREE.MeshLambertMaterial({map:atlasTex,alphaTest:.4}),0,-.579,.168);
  held.visible=false;armR.add(held);
  cube.dispose();
  if(avatar.wing){
    for(const side of [-1,1]){
      const wing=piece(side*.346,1.035,-.215,b=>{
        for(let i=0;i<4;i++){
          b(i%2?0xfaf7ec:0xb8cadc,.117,.65-i*.088,.139,side*i*.098,.126+i*.078,-i*.014);
          b(brass,.11,.036,.145,side*i*.098,-.074+i*.12,-i*.014);
        }
      });
      wing.rotation.z=-side*.32;
    }
  }
  if(avatar.cape)piece(0,.85,-.188,b=>{
    b(0xb03040,.529,.915,.058,0,0,0);
    b(brass,.531,.049,.06,0,-.39,0);
  });
  if(avatar.acc)head.add(box(.34,.14,.34,lam(0xf2c94c),0,.355,0));
  return {group:g,head,armL,armR,legL,legR,held,walkPhase:0};
}
function nameSprite(name) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 56;
  const c = cv.getContext('2d');
  c.font = 'bold 30px sans-serif'; c.textAlign = 'center';
  c.fillStyle = 'rgba(0,0,0,.45)';
  const w = Math.min(250, c.measureText(name).width + 24);
  c.fillRect(128 - w / 2, 6, w, 42);
  c.fillStyle = '#fff'; c.fillText(name, 128, 38);
  const tex = new THREE.CanvasTexture(cv);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(1.7, 0.37, 1);
  sp.position.y = 2.15;
  return sp;
}

const MOB_DEFS = {
  pig:     { name: 'ぶた', hp: 10, speed: 1.6, hostile: false, w: 0.9, h: 0.9, drops: [[141, 1, 3]], sound: 'pig' },
  cow:     { name: 'うし', hp: 10, speed: 1.5, hostile: false, w: 0.9, h: 1.3, drops: [[143, 1, 3]], sound: 'cow' },
  sheep:   { name: 'ひつじ', hp: 8, speed: 1.6, hostile: false, w: 0.9, h: 1.2, drops: [[35, 1, 2]], sound: 'sheep' },
  chicken: { name: 'にわとり', hp: 4, speed: 1.8, hostile: false, w: 0.5, h: 0.7, drops: [[145, 1, 1], [149, 0, 2]], sound: 'chicken' },
  zombie:  { name: '夜歩き', hp: 20, speed: 2.3, hostile: true, dmg: 3, w: 0.6, h: 1.9, drops: [[141, 0, 1]], sound: 'zombie', burn: true },
  skeleton:{ name: '骨弓手', hp: 16, speed: 2.4, hostile: true, dmg: 2, ranged: true, w: 0.6, h: 1.9, drops: [[150, 0, 2], [153, 0, 2]], sound: 'skeleton', burn: true },
  creeper: { name: '爆裂丸', hp: 20, speed: 2.5, hostile: true, dmg: 0, explodes: true, w: 0.6, h: 1.6, drops: [[152, 0, 2]], sound: 'creeper' },
  spider:  { name: '糸蜘蛛', hp: 16, speed: 3.4, hostile: true, dmg: 2, w: 1.2, h: 0.9, drops: [[151, 0, 2]], sound: 'spider' },
};
function buildMobModel(kind) {
  const g = new THREE.Group();
  const legs = [];
  const addLeg = (x, z, len, mat, w = 0.18) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, len, z);
    pivot.add(box(w, len, w, mat, 0, -len / 2, 0));
    g.add(pivot); legs.push(pivot);
    return pivot;
  };
  if (kind === 'pig' || kind === 'cow' || kind === 'sheep') {
    const bodyCol = kind === 'pig' ? 0xf0a8b8 : kind === 'cow' ? 0x7a5a44 : 0xececec;
    const headCol = kind === 'pig' ? 0xf2b8c6 : kind === 'cow' ? 0x8a6a50 : 0xd8c8b8;
    g.add(box(0.72, 0.62, 1.05, lam(bodyCol), 0, 0.72, 0.05));
    if (kind === 'cow') { g.add(box(0.74, 0.3, 0.4, lam(0xf2f2f2), 0, 0.85, -0.15)); }
    if (kind === 'sheep') g.add(box(0.8, 0.7, 1.1, lam(0xf6f6f6), 0, 0.76, 0.05));
    const head = box(0.52, 0.5, 0.46, lam(headCol), 0, 0.92, -0.68);
    g.add(head);
    if (kind === 'pig') g.add(box(0.26, 0.18, 0.08, lam(0xe87a96), 0, 0.86, -0.94));
    if (kind === 'cow') {
      g.add(box(0.34, 0.2, 0.08, lam(0xe8b8c8), 0, 0.8, -0.94));
      g.add(box(0.1, 0.18, 0.1, lam(0xe8e0c8), -0.34, 1.22, -0.68));
      g.add(box(0.1, 0.18, 0.1, lam(0xe8e0c8), 0.34, 1.22, -0.68));
    }
    const eyeM = lam(0x1a1a1a);
    g.add(box(0.07, 0.09, 0.03, eyeM, -0.16, 1.0, -0.92));
    g.add(box(0.07, 0.09, 0.03, eyeM, 0.16, 1.0, -0.92));
    const legMat = lam(kind === 'sheep' ? 0xcbb9a4 : bodyCol);
    addLeg(-0.24, -0.36, 0.45, legMat); addLeg(0.24, -0.36, 0.45, legMat);
    addLeg(-0.24, 0.42, 0.45, legMat); addLeg(0.24, 0.42, 0.45, legMat);
  } else if (kind === 'chicken') {
    g.add(box(0.44, 0.5, 0.6, lam(0xf6f6f6), 0, 0.48, 0.05));
    g.add(box(0.34, 0.36, 0.34, lam(0xffffff), 0, 0.88, -0.3));
    g.add(box(0.16, 0.1, 0.16, lam(0xf2a832), 0, 0.82, -0.54));
    g.add(box(0.14, 0.16, 0.06, lam(0xd92b2b), 0, 1.12, -0.3));
    g.add(box(0.4, 0.36, 0.08, lam(0xe8e8e8), 0, 0.62, 0.4));
    addLeg(-0.13, 0, 0.26, lam(0xf2a832), 0.07); addLeg(0.13, 0, 0.26, lam(0xf2a832), 0.07);
  } else if (kind === 'zombie' || kind === 'skeleton') {
    const skin = kind === 'zombie' ? 0x5a8a5e : 0xd8d8d0;
    const cloth = kind === 'zombie' ? 0x2e5a6b : 0xb8b8b0;
    const faceTex = faceTexture(c => {
      c.fillStyle = '#' + skin.toString(16).padStart(6, '0'); c.fillRect(0, 0, 32, 32);
      c.fillStyle = kind === 'zombie' ? '#10240f' : '#161616';
      c.fillRect(6, 12, 6, 6); c.fillRect(20, 12, 6, 6);
      c.fillRect(11, 23, 10, 3);
      if (kind === 'skeleton') { c.fillStyle = '#f0f0e8'; for (let i = 0; i < 4; i++) c.fillRect(12 + i * 3, 23, 1, 3); }
    });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.52),
      [lam(skin), lam(skin), lam(skin), lam(skin), new THREE.MeshLambertMaterial({ map: faceTex }), lam(skin)]);
    head.position.y = 1.62;
    g.add(head);
    g.add(box(0.54, 0.72, 0.28, lam(cloth), 0, 1.0, 0));
    const armMat = lam(skin);
    const mkArm = side => {
      const pivot = new THREE.Group();
      pivot.position.set(0.36 * side, 1.32, 0);
      pivot.add(box(0.17, 0.66, 0.19, armMat, 0, -0.3, 0));
      pivot.rotation.x = kind === 'zombie' ? -1.45 : -0.5;
      g.add(pivot); legs.push(pivot);
    };
    mkArm(-1); mkArm(1);
    addLeg(-0.15, 0, 0.66, lam(kind === 'zombie' ? 0x3a4a7a : skin), 0.21);
    addLeg(0.15, 0, 0.66, lam(kind === 'zombie' ? 0x3a4a7a : skin), 0.21);
    if (kind === 'skeleton') g.add(box(0.06, 0.7, 0.06, lam(0x8a6238), 0.42, 1.05, -0.3));
  } else if (kind === 'creeper') {
    const faceTex = faceTexture(c => {
      c.fillStyle = '#4a9e3f'; c.fillRect(0, 0, 32, 32);
      for (let i = 0; i < 60; i++) { c.fillStyle = i % 2 ? '#3a8030' : '#5cb84e'; c.fillRect(Math.random() * 30, Math.random() * 30, 3, 3); }
      c.fillStyle = '#101408';
      c.fillRect(5, 9, 7, 8); c.fillRect(20, 9, 7, 8);
      c.fillRect(12, 17, 8, 6); c.fillRect(9, 21, 5, 7); c.fillRect(18, 21, 5, 7);
    });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56),
      [lam(0x4a9e3f), lam(0x4a9e3f), lam(0x4a9e3f), lam(0x4a9e3f),
       new THREE.MeshLambertMaterial({ map: faceTex }), lam(0x4a9e3f)]);
    head.position.y = 1.42;
    g.add(head);
    g.add(box(0.42, 0.85, 0.3, lam(0x46963c), 0, 0.72, 0));
    const legMat = lam(0x3a8030);
    addLeg(-0.16, -0.14, 0.34, legMat, 0.2); addLeg(0.16, -0.14, 0.34, legMat, 0.2);
    addLeg(-0.16, 0.16, 0.34, legMat, 0.2); addLeg(0.16, 0.16, 0.34, legMat, 0.2);
  } else if (kind === 'spider') {
    g.add(box(0.95, 0.55, 1.15, lam(0x3a3230), 0, 0.55, 0.1));
    g.add(box(0.62, 0.5, 0.55, lam(0x453b38), 0, 0.58, -0.62));
    const eyeM = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
    g.add(box(0.1, 0.1, 0.04, eyeM, -0.17, 0.66, -0.91));
    g.add(box(0.1, 0.1, 0.04, eyeM, 0.17, 0.66, -0.91));
    g.add(box(0.07, 0.07, 0.04, eyeM, -0.34, 0.58, -0.9));
    g.add(box(0.07, 0.07, 0.04, eyeM, 0.34, 0.58, -0.9));
    for (let i = 0; i < 4; i++) for (const side of [-1, 1]) {
      const leg = box(0.85, 0.09, 0.09, lam(0x2e2826), side * 0.75, 0.62, -0.45 + i * 0.34);
      leg.rotation.z = side * -0.55;
      leg.rotation.y = (i - 1.5) * 0.35 * side;
      g.add(leg); legs.push(leg);
    }
  }
  return { group: g, legs, walkPhase: Math.random() * 6 };
}
// Reset from the canonical cube UVs on each item change, never from a
// previously cropped cell. The shared atlas stays live when a peer leaves.
const itemUV=new THREE.BoxGeometry().getAttribute('uv');
function setItemUV(geo,itemId) {
  const def=ITEMS[itemId];
  const t = TILE_ID[def ? def.tile : 'stone'] || 0;
  const col = t % ATLAS_COLS, row = Math.floor(t / ATLAS_COLS);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i,(col+.02+itemUV.getX(i)*.96)/ATLAS_COLS,1-(row+.98-itemUV.getY(i)*.96)/ATLAS_ROWS);
  }
  uv.needsUpdate=true;
}
function buildDropModel(itemId) {
  const geo = new THREE.BoxGeometry(0.34, 0.34, 0.34);
  setItemUV(geo,itemId);
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: atlasTex, transparent: true, alphaTest: 0.4 }));
  const g = new THREE.Group();
  g.add(m);
  return { group: g, inner: m, legs: [], walkPhase: 0 };
}
function buildArrowModel() {
  const g = new THREE.Group();
  const shaft = box(0.05, 0.05, 0.55, lam(0xb08d55));
  const tip = box(0.09, 0.09, 0.12, lam(0xd8d8d8), 0, 0, -0.32);
  g.add(shaft, tip);
  return { group: g, legs: [], walkPhase: 0 };
}

// ---------------- entities (host authoritative) ----------------
function allPlayerPositions() {
  const list = [];
  if (G.role === 'player' && !G.dead) list.push({ uid: G.uid, x: player.pos.x, y: player.pos.y, z: player.pos.z, hp: player.hp });
  for (const p of G.peers.values()) {
    if (p.role === 'player' && p.target) list.push({ uid: p.uid, x: p.target.x, y: p.target.y, z: p.target.z, hp: p.target.hp ?? 20 });
  }
  return list;
}
function groundY(x, z, fromY = WORLD_H - 1) {
  for (let y = Math.min(fromY, WORLD_H - 1); y >= 0; y--) {
    if (isSolid(blockAt(x, y, z))) return y + 1;
  }
  return null;
}
function spawnEntity(kind, x, y, z, extra = {}) {
  const def = MOB_DEFS[kind];
  const e = Object.assign({
    id: G.nextEntityId++, kind, x, y, z, vx: 0, vy: 0, vz: 0,
    yaw: Math.random() * Math.PI * 2, hp: def ? def.hp : 1,
    state: 'wander', targetUid: null, thinkAt: 0, attackAt: 0, fuseAt: 0,
    bornAt: performance.now(), onGround: false, flashAt: 0,
  }, extra);
  G.entities.set(e.id, e);
  return e;
}
function spawnDropRequest(itemId, n, x, y, z, dur = null) {
  const ev = { kind: 'spawn_drop', itemId, n, x, y, z, dur };
  if (G.isHost || LOCAL_MODE) hostSpawnDrop(ev);
  else sendEvent(ev);
}
function hostSpawnDrop(ev) {
  spawnEntity('drop', ev.x, ev.y, ev.z, {
    itemId: ev.itemId, n: ev.n, dur: ev.dur,
    vx: (Math.random() - .5) * 2.4, vy: 3.2, vz: (Math.random() - .5) * 2.4,
    pickupAt: performance.now() + 600,
  });
}
function handleEvent(ev, local) {
  if (!ev) return;
  switch (ev.kind) {
    case 'spawn_drop':
      if (G.isHost || LOCAL_MODE) hostSpawnDrop(ev);
      break;
    case 'mob_hit':
      if (G.isHost || LOCAL_MODE) hostMobHit(ev);
      break;
    case 'arrow_shoot':
      if ((G.isHost || LOCAL_MODE) && !local) {
        spawnEntity('arrow', ev.x, ev.y, ev.z, { vx: ev.vx, vy: ev.vy, vz: ev.vz, dmg: ev.dmg, owner: ev.owner });
      } else if (local && (G.isHost || LOCAL_MODE)) {
        spawnEntity('arrow', ev.x, ev.y, ev.z, { vx: ev.vx, vy: ev.vy, vz: ev.vz, dmg: ev.dmg, owner: ev.owner });
      }
      break;
    case 'pickup_grant':
      if (ev.to === G.uid || local) {
        if (addItem(ev.itemId, ev.n, ev.dur)) Sound.pickup();
        else spawnDropRequest(ev.itemId, ev.n, player.pos.x, player.pos.y + 0.5, player.pos.z, ev.dur);
      }
      break;
    case 'player_hit':
      if (ev.to === G.uid) {
        hurtPlayer(ev.dmg, ev.cause || 'モブ');
        if (ev.kx !== undefined) { player.vel.x += ev.kx; player.vel.z += ev.kz; player.vel.y = Math.max(player.vel.y, 4.5); }
      }
      break;
    case 'explosion':
      Sound.explosion();
      spawnParticles(ev.x, ev.y, ev.z, 'stone', 42, 0xffa040);
      spawnParticles(ev.x, ev.y, ev.z, 'lava', 24);
      break;
    case 'mob_sound': {
      const d = Math.hypot(ev.x - player.pos.x, ev.z - player.pos.z);
      if (d < 26) {
        const pan = Math.sin(Math.atan2(ev.x - player.pos.x, ev.z - player.pos.z) + player.yaw);
        Sound.mob(ev.mob, pan, Math.max(0.15, 1 - d / 26));
      }
      break;
    }
  }
}
function hostMobHit(ev) {
  const e = G.entities.get(ev.id);
  if (!e || e.kind === 'drop' || e.kind === 'arrow') return;
  e.hp -= ev.dmg;
  e.flashAt = performance.now();
  const dx = e.x - ev.fromX, dz = e.z - ev.fromZ;
  const len = Math.hypot(dx, dz) || 1;
  e.vx += dx / len * 6; e.vz += dz / len * 6; e.vy = Math.max(e.vy, 4.2);
  if (MOB_DEFS[e.kind] && !MOB_DEFS[e.kind].hostile) { e.state = 'flee'; e.thinkAt = performance.now() + 2600; }
  else e.targetUid = ev.from;
  if (e.hp <= 0) killMob(e);
}
function killMob(e) {
  const def = MOB_DEFS[e.kind];
  G.entities.delete(e.id);
  removeEntityModel(e.id);
  if (def) {
    for (const [itemId, min, max] of def.drops) {
      const n = min + Math.floor(Math.random() * (max - min + 1));
      if (n > 0) hostSpawnDrop({ itemId, n, x: e.x, y: e.y + 0.6, z: e.z });
    }
    sendEvent({ kind: 'mob_sound', mob: e.kind, x: e.x, z: e.z });
  }
}
function tryAttackMob(blockDist) {
  if (performance.now() - (tryAttackMob.last || 0) < 380) return false;
  const dir = new THREE.Vector3(
    -Math.sin(player.yaw) * Math.cos(player.pitch), Math.sin(player.pitch),
    -Math.cos(player.yaw) * Math.cos(player.pitch));
  const origin = player.pos.clone(); origin.y += EYE;
  let best = null, bestDist = Math.min(reach(), blockDist || reach());
  for (const e of G.entities.values()) {
    if (e.kind === 'drop' || e.kind === 'arrow') continue;
    const to = new THREE.Vector3(e.x - origin.x, e.y + 0.7 - origin.y, e.z - origin.z);
    const dist = to.length();
    if (dist > bestDist + 0.6) continue;
    if (to.normalize().dot(dir) > 0.86) { best = e; bestDist = dist; }
  }
  if (!best) return false;
  tryAttackMob.last = performance.now();
  player.swingAt = performance.now();
  const held = heldItem();
  const tool = held && ITEMS[held.id] && ITEMS[held.id].tool;
  const dmg = tool ? tool.dmg : 1;
  Sound.hit();
  damageHeldTool();
  addHungerExhaustion(0.05);
  const ev = { kind: 'mob_hit', id: best.id, dmg, fromX: player.pos.x, fromZ: player.pos.z };
  if (G.isHost || LOCAL_MODE) hostMobHit(Object.assign({ from: G.uid }, ev));
  else sendEvent(ev);
  return true;
}
function entityCollideMove(e, dt, half, height) {
  const test = (x, y, z) => {
    const x0 = Math.floor(x - half), x1 = Math.floor(x + half);
    const y0 = Math.floor(y), y1 = Math.floor(y + height - 0.001);
    const z0 = Math.floor(z - half), z1 = Math.floor(z + half);
    for (let yy = y0; yy <= y1; yy++) for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) {
      if (isSolid(blockAt(xx, yy, zz))) return true;
    }
    return false;
  };
  e.x += e.vx * dt;
  if (test(e.x, e.y, e.z)) {
    if (e.onGround && !test(e.x, e.y + 1.01, e.z)) e.y += 1.01;
    else { e.x -= e.vx * dt; e.vx = 0; e.blocked = true; }
  }
  e.z += e.vz * dt;
  if (test(e.x, e.y, e.z)) {
    if (e.onGround && !test(e.x, e.y + 1.01, e.z)) e.y += 1.01;
    else { e.z -= e.vz * dt; e.vz = 0; e.blocked = true; }
  }
  e.y += e.vy * dt;
  e.onGround = false;
  if (test(e.x, e.y, e.z)) {
    if (e.vy < 0) { e.y = Math.floor(e.y) + 1; e.onGround = true; }
    else e.y -= e.vy * dt;
    e.vy = 0;
  }
}
let spawnTimer = 0;
function hostSimulate(dt) {
  if (!(G.isHost || LOCAL_MODE) || CREATIVE) {
    // creative: still simulate drops/arrows locally for the host
    if (!(G.isHost || LOCAL_MODE)) return;
  }
  const now = performance.now();
  const players = allPlayerPositions();
  // spawning
  spawnTimer -= dt;
  if (spawnTimer <= 0 && players.length && !CREATIVE) {
    spawnTimer = 2.2;
    const isNight = G.time > 13000 && G.time < 23000;
    const mobs = [...G.entities.values()].filter(e => MOB_DEFS[e.kind]);
    const hostiles = mobs.filter(e => MOB_DEFS[e.kind].hostile).length;
    const animals = mobs.length - hostiles;
    const p = players[Math.floor(Math.random() * players.length)];
    const angle = Math.random() * Math.PI * 2;
    const dist = 22 + Math.random() * 18;
    const x = Math.floor(p.x + Math.cos(angle) * dist);
    const z = Math.floor(p.z + Math.sin(angle) * dist);
    if (x > 4 && z > 4 && x < WORLD_W - 4 && z < WORLD_W - 4) {
      const gy = groundY(x + 0.5, z + 0.5);
      if (gy !== null && gy > SEA) {
        const surface = blockAt(x, gy - 1, z);
        if (isNight && hostiles < players.length * 9) {
          const kinds = ['zombie', 'zombie', 'skeleton', 'spider', 'creeper'];
          spawnEntity(kinds[Math.floor(Math.random() * kinds.length)], x + .5, gy, z + .5);
        } else if (!isNight && animals < 22 && (surface === BLK.GRASS || surface === BLK.SNOW)) {
          const kinds = ['pig', 'cow', 'sheep', 'chicken', 'pig', 'sheep'];
          spawnEntity(kinds[Math.floor(Math.random() * kinds.length)], x + .5, gy, z + .5);
        }
      }
    }
  }
  for (const e of [...G.entities.values()]) {
    const def = MOB_DEFS[e.kind];
    // despawn far / old drops
    const nearest = players.reduce((m, p) => Math.min(m, Math.hypot(p.x - e.x, p.z - e.z)), 1e9);
    if (def && nearest > 72) { G.entities.delete(e.id); removeEntityModel(e.id); continue; }
    if (e.kind === 'drop' && now - e.bornAt > 300000) { G.entities.delete(e.id); removeEntityModel(e.id); continue; }
    if (e.kind === 'arrow' && now - e.bornAt > 12000) { G.entities.delete(e.id); removeEntityModel(e.id); continue; }

    if (e.kind === 'drop') {
      e.vy -= 20 * dt;
      const inWater = blockAt(e.x, e.y + 0.2, e.z) === BLK.WATER;
      if (inWater) e.vy = Math.min(e.vy + 30 * dt, 1.2);
      entityCollideMove(e, dt, 0.16, 0.34);
      if (e.onGround) { e.vx *= 0.8; e.vz *= 0.8; }
      // pickup
      if (now > (e.pickupAt || 0)) {
        for (const p of players) {
          if (Math.hypot(p.x - e.x, p.z - e.z) < 1.5 && Math.abs(p.y - e.y) < 1.8) {
            G.entities.delete(e.id); removeEntityModel(e.id);
            if (p.uid === G.uid) {
              if (addItem(e.itemId, e.n, e.dur)) Sound.pickup();
              else hostSpawnDrop({ itemId: e.itemId, n: e.n, x: e.x, y: e.y + 0.4, z: e.z, dur: e.dur });
            } else {
              sendEvent({ kind: 'pickup_grant', to: p.uid, itemId: e.itemId, n: e.n, dur: e.dur });
            }
            break;
          }
        }
      }
      continue;
    }
    if (e.kind === 'arrow') {
      e.vy -= 16 * dt;
      e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
      e.yaw = Math.atan2(-e.vx, -e.vz);
      e.pitch = Math.atan2(e.vy, Math.hypot(e.vx, e.vz));
      if (isSolid(blockAt(e.x, e.y, e.z))) {
        G.entities.delete(e.id); removeEntityModel(e.id);
        hostSpawnDrop({ itemId: 153, n: 1, x: e.x, y: e.y, z: e.z });
        continue;
      }
      let hit = false;
      for (const m of G.entities.values()) {
        if (!MOB_DEFS[m.kind]) continue;
        if (Math.hypot(m.x - e.x, m.z - e.z) < 0.65 && e.y > m.y && e.y < m.y + MOB_DEFS[m.kind].h) {
          hostMobHit({ id: m.id, dmg: e.dmg || 4, from: e.owner, fromX: e.x - e.vx * 0.1, fromZ: e.z - e.vz * 0.1 });
          hit = true; break;
        }
      }
      if (!hit) for (const p of players) {
        if (p.uid === e.owner) continue;
        if (Math.hypot(p.x - e.x, p.z - e.z) < 0.55 && e.y > p.y && e.y < p.y + 1.8) {
          if (p.uid === G.uid) hurtPlayer(e.dmg || 4, '矢');
          else sendEvent({ kind: 'player_hit', to: p.uid, dmg: e.dmg || 4, cause: '矢' });
          hit = true; break;
        }
      }
      if (hit) { G.entities.delete(e.id); removeEntityModel(e.id); }
      continue;
    }
    if (!def) continue;
    // mob AI
    const isDay = G.time < 12500 || G.time > 23500;
    if (def.burn && isDay && blockAt(e.x, e.y + def.h + 0.5, e.z) === 0 &&
        groundY(e.x, e.z) !== null && e.y >= groundY(e.x, e.z) - 0.5) {
      e.hp -= dt * 2.2;
      if (Math.random() < dt * 6) spawnParticles(e.x, e.y + 1, e.z, 'lava', 2);
      if (e.hp <= 0) { killMob(e); continue; }
    }
    let target = null, targetDist = 1e9;
    for (const p of players) {
      const d = Math.hypot(p.x - e.x, p.z - e.z);
      if (d < targetDist) { targetDist = d; target = p; }
    }
    let moveYaw = null, moveSpeed = 0;
    if (def.hostile && target && targetDist < 26 && Math.abs(target.y - e.y) < 12) {
      e.targetUid = target.uid;
      const wantDist = def.ranged ? 11 : def.explodes ? 1.6 : 1.15;
      if (targetDist > wantDist || (def.ranged && targetDist < 6)) {
        moveYaw = Math.atan2(-(target.x - e.x), -(target.z - e.z)) + (def.ranged && targetDist < 6 ? Math.PI : 0);
        moveSpeed = def.speed;
      }
      e.yaw = Math.atan2(-(target.x - e.x), -(target.z - e.z));
      // attacks
      if (def.explodes) {
        if (targetDist < 2.6) {
          if (!e.fuseAt) { e.fuseAt = now; Sound.mob('creeper', 0, 0.7); }
          else if (now - e.fuseAt > 1300) { explode(e); continue; }
        } else e.fuseAt = 0;
      } else if (def.ranged) {
        if (targetDist < 17 && now > e.attackAt) {
          e.attackAt = now + 2100;
          const dx = target.x - e.x, dy = (target.y + 1.2) - (e.y + 1.5), dz = target.z - e.z;
          const len = Math.hypot(dx, dy, dz) || 1;
          const sp = 19;
          spawnEntity('arrow', e.x, e.y + 1.5, e.z, {
            vx: dx / len * sp, vy: dy / len * sp + len * 0.14, vz: dz / len * sp,
            dmg: 3, owner: 'mob',
          });
        }
      } else if (targetDist < 1.5 && Math.abs(target.y - e.y) < 2 && now > e.attackAt) {
        e.attackAt = now + 950;
        const kx = (target.x - e.x) / (targetDist || 1) * 5;
        const kz = (target.z - e.z) / (targetDist || 1) * 5;
        if (target.uid === G.uid) {
          hurtPlayer(def.dmg, def.name);
          player.vel.x += kx; player.vel.z += kz; player.vel.y = Math.max(player.vel.y, 4.5);
        } else {
          sendEvent({ kind: 'player_hit', to: target.uid, dmg: def.dmg, cause: def.name, kx, kz });
        }
      }
    } else if (e.state === 'flee' && now < e.thinkAt) {
      moveYaw = e.yaw; moveSpeed = def.speed * 1.7;
    } else {
      if (now > e.thinkAt) {
        e.thinkAt = now + 1800 + Math.random() * 3200;
        e.wanderYaw = Math.random() * Math.PI * 2;
        e.wandering = Math.random() < 0.72;
        if (Math.random() < 0.16) sendEvent({ kind: 'mob_sound', mob: e.kind, x: e.x, z: e.z });
        if (e.kind === 'chicken' && Math.random() < 0.1) {
          hostSpawnDrop({ itemId: 148, n: 1, x: e.x, y: e.y + 0.4, z: e.z });
        }
      }
      if (e.wandering) { moveYaw = e.wanderYaw; moveSpeed = def.speed * 0.55; e.yaw = e.wanderYaw; }
    }
    const inWater = blockAt(e.x, e.y + 0.3, e.z) === BLK.WATER;
    if (moveYaw !== null) {
      const tx = -Math.sin(moveYaw) * moveSpeed;
      const tz = -Math.cos(moveYaw) * moveSpeed;
      e.vx += (tx - e.vx) * Math.min(1, 8 * dt);
      e.vz += (tz - e.vz) * Math.min(1, 8 * dt);
      if (e.blocked && e.onGround) e.vy = 8.2;
      if (inWater) e.vy = Math.min(e.vy + 30 * dt, 2.4);
    } else {
      e.vx *= Math.max(0, 1 - 8 * dt);
      e.vz *= Math.max(0, 1 - 8 * dt);
    }
    e.blocked = false;
    e.vy -= 26 * dt;
    e.vy = Math.max(-40, e.vy);
    entityCollideMove(e, dt, def.w / 2, def.h);
    if (blockAt(e.x, e.y + 0.2, e.z) === BLK.LAVA) {
      e.hp -= dt * 6;
      if (e.hp <= 0) { killMob(e); continue; }
    }
  }
  // broadcast snapshot 8Hz
  if (!LOCAL_MODE && now - (hostSimulate.lastSnap || 0) > 125) {
    hostSimulate.lastSnap = now;
    send({
      t: 'entity_snapshot',
      entities: [...G.entities.values()].map(e => ({
        id: e.id, kind: e.kind, x: +e.x.toFixed(2), y: +e.y.toFixed(2), z: +e.z.toFixed(2),
        yaw: +e.yaw.toFixed(2), pitch: e.pitch || 0, hp: e.hp, itemId: e.itemId, n: e.n,
        fuse: e.fuseAt ? 1 : 0, flash: now - (e.flashAt || 0) < 160 ? 1 : 0,
      })),
    });
  }
}
function explode(e) {
  const cx = Math.floor(e.x), cy = Math.floor(e.y + 0.6), cz = Math.floor(e.z);
  G.entities.delete(e.id);
  removeEntityModel(e.id);
  Sound.explosion();
  spawnParticles(e.x, e.y + 0.8, e.z, 'stone', 46, 0xffa040);
  sendEvent({ kind: 'explosion', x: e.x, y: e.y + 0.8, z: e.z });
  const R = 3.4;
  const edits = [];
  for (let y = cy - 3; y <= cy + 3; y++) for (let z = cz - 3; z <= cz + 3; z++) for (let x = cx - 3; x <= cx + 3; x++) {
    const d = Math.hypot(x - e.x, y - (e.y + 0.6), z - e.z);
    if (d > R || y < 1) continue;
    const id = blockAt(x, y, z);
    if (!id || id === BLK.BEDROCK || id === BLK.OBSIDIAN || BLOCKS[id].liquid) continue;
    edits.push({ x, y, z, id: 0, old: id });
    setBlockLocal(x, y, z, 0);
    if (Math.random() < 0.28 && BLOCKS[id].drop !== 0) {
      const dropId = BLOCKS[id].drop === -1 ? id : BLOCKS[id].drop;
      if (ITEMS[dropId]) hostSpawnDrop({ itemId: dropId, n: 1, x: x + .5, y: y + .5, z: z + .5 });
    }
  }
  if (edits.length && !LOCAL_MODE) send({ t: 'edit', edits });
  if (LOCAL_MODE) persistLocal();
  for (const p of allPlayerPositions()) {
    const d = Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z);
    if (d < 7) {
      const dmg = Math.max(1, Math.round(18 * (1 - d / 7)));
      if (p.uid === G.uid) {
        hurtPlayer(dmg, '爆発');
        const len = Math.max(1, d);
        player.vel.x += (p.x - e.x) / len * 11;
        player.vel.z += (p.z - e.z) / len * 11;
        player.vel.y = Math.max(player.vel.y, 8);
      } else sendEvent({ kind: 'player_hit', to: p.uid, dmg, cause: '爆発' });
    }
  }
  for (const m of [...G.entities.values()]) {
    if (MOB_DEFS[m.kind] && Math.hypot(m.x - e.x, m.y - e.y, m.z - e.z) < 6) {
      hostMobHit({ id: m.id, dmg: 16, from: 'explosion', fromX: e.x, fromZ: e.z });
    }
  }
}
function applyEntitySnapshot(list) {
  const seen = new Set();
  for (const s of list || []) {
    seen.add(s.id);
    let e = G.entities.get(s.id);
    if (!e) {
      e = { id: s.id, kind: s.kind, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch,
        hp: s.hp, itemId: s.itemId, n: s.n, tx: s.x, ty: s.y, tz: s.z, tyaw: s.yaw };
      G.entities.set(s.id, e);
      if (s.id >= G.nextEntityId) G.nextEntityId = s.id + 1;
    } else {
      e.tx = s.x; e.ty = s.y; e.tz = s.z; e.tyaw = s.yaw;
      e.pitch = s.pitch; e.hp = s.hp; e.fuse = s.fuse; e.flash = s.flash;
    }
  }
  for (const id of [...G.entities.keys()]) {
    if (!seen.has(id)) { G.entities.delete(id); removeEntityModel(id); }
  }
}
function adoptEntities(snapshot) {
  // became host: take over the last snapshot as simulation state
  G.entities.clear();
  for (const s of snapshot || []) {
    const def = MOB_DEFS[s.kind];
    G.entities.set(s.id, {
      id: s.id, kind: s.kind, x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0,
      yaw: s.yaw, pitch: s.pitch || 0, hp: s.hp ?? (def ? def.hp : 1),
      itemId: s.itemId, n: s.n, state: 'wander', thinkAt: 0, attackAt: 0, fuseAt: 0,
      bornAt: performance.now(), onGround: false, pickupAt: 0,
    });
    if (s.id >= G.nextEntityId) G.nextEntityId = s.id + 1;
  }
  toast('ホストを引き継いだよ');
}
function removeEntityModel(id) {
  const m = G.entityModels.get(id);
  if (m) { scene.remove(m.group); G.entityModels.delete(id); }
}
function updateEntityModels(dt) {
  for (const e of G.entities.values()) {
    let m = G.entityModels.get(e.id);
    if (!m) {
      m = e.kind === 'drop' ? buildDropModel(e.itemId)
        : e.kind === 'arrow' ? buildArrowModel()
        : buildMobModel(e.kind);
      G.entityModels.set(e.id, m);
      scene.add(m.group);
    }
    if (!G.isHost && !LOCAL_MODE && e.tx !== undefined) {
      const k = Math.min(1, dt * 10);
      e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; e.z += (e.tz - e.z) * k;
      let dy = e.tyaw - e.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      e.yaw += dy * k;
    }
    const bob = e.kind === 'drop' ? Math.sin(performance.now() / 380 + e.id) * 0.07 + 0.12 : 0;
    m.group.position.set(e.x, e.y + bob, e.z);
    m.group.rotation.y = e.yaw + Math.PI;
    if (e.kind === 'arrow') m.group.rotation.x = -(e.pitch || 0);
    if (e.kind === 'drop' && m.inner) m.inner.rotation.y += dt * 2.4;
    const speed = Math.hypot(e.vx || 0, e.vz || 0);
    const moving = G.isHost || LOCAL_MODE ? speed > 0.3 : true;
    if (m.legs && m.legs.length && e.kind !== 'spider') {
      m.walkPhase += dt * (moving ? 7 : 1.2);
      m.legs.forEach((leg, i) => {
        if (e.kind === 'zombie' || e.kind === 'skeleton') {
          if (i < 2) return; // arms stay raised
        }
        leg.rotation.x = Math.sin(m.walkPhase + (i % 2) * Math.PI) * (moving ? 0.62 : 0.05);
      });
    }
    const flash = (e.flashAt && performance.now() - e.flashAt < 160) || e.flash;
    const fusePulse = e.kind === 'creeper' && (e.fuseAt || e.fuse);
    m.group.scale.setScalar(fusePulse ? 1 + Math.sin(performance.now() / 55) * 0.09 : 1);
    m.group.traverse(o => {
      if (o.isMesh && o.material && o.material.emissive) {
        o.material.emissive.setHex(flash ? 0xaa2222 : fusePulse ? 0x555555 : 0x000000);
      }
    });
  }
  for (const id of [...G.entityModels.keys()]) {
    if (!G.entities.has(id)) removeEntityModel(id);
  }
}

// ---------------- HUD ----------------
function slotHTML(stack, cls = '') {
  if (!stack) return `<div class="slot ${cls}"></div>`;
  const def = ITEMS[stack.id];
  const dur = def && def.dur && stack.dur !== undefined && stack.dur < def.dur
    ? `<div class="dur"><i style="width:${Math.max(4, stack.dur / def.dur * 100)}%;background:${stack.dur / def.dur < 0.25 ? '#e84a4a' : '#5fd35f'}"></i></div>` : '';
  return `<div class="slot ${cls}"><div class="icon" style="${iconStyle(def ? def.tile : 'stone')}"></div>` +
    (stack.n > 1 ? `<div class="cnt">${stack.n}</div>` : '') + dur + `</div>`;
}
function renderHotbar() {
  const bar = $('hotbar');
  bar.innerHTML = '';
  for (let i = 0; i < 9; i++) {
    const wrap = document.createElement('div');
    wrap.innerHTML = slotHTML(player.inv[i], i === player.hotbarSel ? 'sel' : '');
    const el = wrap.firstChild;
    el.title = player.inv[i] ? ITEMS[player.inv[i].id].name : '';
    el.addEventListener('pointerdown', e => {
      e.stopPropagation();
      player.hotbarSel = i;
      renderHotbar();
    });
    bar.appendChild(el);
  }
  const held = heldItem();
  $('heldName').textContent = held ? ITEMS[held.id].name : '';
}
// 累積XPだけを保存。次のレベルまで12,20,28,…。死亡や再入場でも失わない。
function levelOf(xp) { return Math.max(1, Math.floor(Math.sqrt(xp/4+1))); }
function miningBonus() { return Math.min(25,(levelOf(player.xp)-1)*2); }
const oreXp = { [BLK.COAL_ORE]:2, [BLK.IRON_ORE]:4, [BLK.GOLD_ORE]:7, [BLK.GEM_ORE]:12 };
function renderXp() {
  const meter=$('xpMeter');
  meter.hidden=CREATIVE || G.role!=='player';
  if(meter.hidden)return;
  const level=levelOf(player.xp), current=player.xp-4*(level*level-1), need=8*level+4;
  $('xpLevel').textContent='Lv.'+level;
  $('xpValue').textContent=current+'/'+need+' XP';
  $('xpFill').style.width=(100*current/need)+'%';
  $('xpTrack').setAttribute('aria-valuenow',current);
  $('xpTrack').setAttribute('aria-valuemax',need);
}
function gainXp(points) {
  if (!points || CREATIVE || G.role!=='player' || G.dead) return;
  const old=levelOf(player.xp);
  player.xp+=points;
  renderXp();
  const pop=$('xpGain');
  pop.textContent='+'+points+' XP';
  if(pop.animate) {
    for(const a of pop.getAnimations())a.cancel();
    pop.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,offset:.18,transform:'translateY(-5px)'},{opacity:1,offset:.72},{opacity:0,transform:'translateY(-25px)'}],
      {duration:1050,easing:'ease-out'});
  }
  if(levelOf(player.xp)>old){
    toast('◆ Lv.'+levelOf(player.xp)+'　採掘速度 +'+miningBonus()+'%',2600);
    [523.25,659.25,783.99,1046.50].forEach((hz,i)=>setTimeout(()=>Sound.tone(hz,.27,'sine',.16),i*75));
  }
}
function renderVitals() {
  renderXp();
  if (CREATIVE || G.role === 'spectator') { $('hearts').textContent = ''; $('hunger').textContent = ''; return; }
  let hearts = '', hunger = '';
  for (let i = 0; i < 10; i++) {
    const v = player.hp - i * 2;
    hearts += `<span class="${v <= 0 ? 'dim' : ''}">${v === 1 ? '💔' : '❤️'}</span>`;
    const h = player.hunger - i * 2;
    hunger += `<span class="${h <= 0 ? 'dim' : ''}">🍗</span>`;
  }
  $('hearts').innerHTML = hearts;
  $('hunger').innerHTML = hunger;
}
function updateStatus() {
  const players = [...G.peers.values()].filter(p => p.role === 'player');
  const names = [];
  if (G.role === 'player') names.push('あなた' + (G.isHost ? '★' : ''));
  for (const p of players) names.push(p.name + (p.uid === G.hostUid ? '★' : ''));
  const modeName = CREATIVE ? 'クリエイティブ' : 'サバイバル';
  $('statusBox').innerHTML =
    `⛏️ PrayCraft ${modeName}${LOCAL_MODE ? '（ローカル）' : ''}<br>` +
    `<span id="clockLine"></span><br>👥 ${names.join('・') || '観戦中'}`;
}
function showStamp(name, text) {
  const feed = $('stampFeed');
  const div = document.createElement('div');
  div.textContent = `${name}: ${text}`;
  feed.appendChild(div);
  while (feed.children.length > 5) feed.firstChild.remove();
  setTimeout(() => div.remove(), 5200);
}

// ---------------- panels (inventory / craft / chest / furnace) ----------------
const panelState = { open: false, kind: null, pos: null, posKey: null, cursor: null,
  craft: new Array(9).fill(null), craftSize: 2 };
let menuOpen = false;
function openPanel(kind, pos = null) {
  panelState.open = true;
  panelState.kind = kind;
  panelState.pos = pos;
  panelState.posKey = pos ? `${pos.x},${pos.y},${pos.z}` : null;
  panelState.craft = new Array(9).fill(null);
  panelState.craftSize = kind === 'craft3' ? 3 : 2;
  $('panelWrap').style.display = 'flex';
  document.exitPointerLock && document.exitPointerLock();
  renderPanel();
}
function closePanel() {
  if (!panelState.open) return;
  // return craft grid + cursor items to inventory
  for (let i = 0; i < 9; i++) {
    const s = panelState.craft[i];
    if (s) { addItem(s.id, s.n, s.dur); panelState.craft[i] = null; }
  }
  if (panelState.cursor) {
    addItem(panelState.cursor.id, panelState.cursor.n, panelState.cursor.dur);
    panelState.cursor = null;
  }
  if (panelState.pos && (panelState.kind === 'chest' || panelState.kind === 'furnace') && !LOCAL_MODE) {
    send({ t: 'block_entity', action: 'unlock', x: panelState.pos.x, y: panelState.pos.y, z: panelState.pos.z });
  }
  panelState.open = false;
  $('panelWrap').style.display = 'none';
  $('cursorItem').style.display = 'none';
  savePlayer();
}
function craftResult() {
  const counts = {};
  let total = 0;
  for (const s of panelState.craft) if (s) { counts[s.id] = (counts[s.id] || 0) + s.n; total += s.n; }
  if (!total) return null;
  for (const r of RECIPES) {
    if (r.table && panelState.craftSize < 3) continue;
    const keys = Object.keys(r.in);
    if (keys.length !== Object.keys(counts).length) continue;
    let ok = true, times = Infinity;
    for (const k of keys) {
      if (!counts[k] || counts[k] < r.in[k]) { ok = false; break; }
      times = Math.min(times, Math.floor(counts[k] / r.in[k]));
    }
    if (ok && times >= 1) return { recipe: r, times };
  }
  return null;
}
function takeCraftResult(all) {
  const res = craftResult();
  if (!res) return;
  const times = all ? res.times : 1;
  for (const [id, n] of Object.entries(res.recipe.in)) {
    let left = n * times;
    for (let i = 0; i < 9 && left > 0; i++) {
      const s = panelState.craft[i];
      if (s && s.id === Number(id)) {
        const take = Math.min(left, s.n);
        s.n -= take; left -= take;
        if (s.n <= 0) panelState.craft[i] = null;
      }
    }
  }
  const out = { id: res.recipe.out, n: res.recipe.n * times };
  if (ITEMS[out.id].dur) out.dur = ITEMS[out.id].dur;
  if (panelState.cursor && panelState.cursor.id === out.id && !ITEMS[out.id].dur) {
    panelState.cursor.n += out.n;
  } else if (!panelState.cursor) panelState.cursor = out;
  else addItem(out.id, out.n, out.dur);
  gainXp(times);
  Sound.pickup();
  renderPanel(); renderHotbar();
}
function slotClick(container, index, button) {
  const cur = panelState.cursor;
  const slot = container[index];
  if (button === 2) { // right click: place one / take half
    if (cur && (!slot || (slot.id === cur.id && slot.n < (ITEMS[cur.id].stack || 64)))) {
      if (!slot) container[index] = { id: cur.id, n: 1, dur: cur.dur };
      else slot.n++;
      cur.n--;
      if (cur.n <= 0) panelState.cursor = null;
    } else if (!cur && slot) {
      const half = Math.ceil(slot.n / 2);
      panelState.cursor = { id: slot.id, n: half, dur: slot.dur };
      slot.n -= half;
      if (slot.n <= 0) container[index] = null;
    }
  } else {
    if (cur && slot && cur.id === slot.id && !ITEMS[cur.id].dur) {
      const max = ITEMS[cur.id].stack || 64;
      const add = Math.min(max - slot.n, cur.n);
      slot.n += add; cur.n -= add;
      if (cur.n <= 0) panelState.cursor = null;
    } else {
      container[index] = cur;
      panelState.cursor = slot;
    }
  }
  renderPanel(); renderHotbar();
}
function bindSlot(el, container, index, onChange) {
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    slotClick(container, index, e.button);
    if (onChange) onChange();
  });
  el.addEventListener('contextmenu', e => e.preventDefault());
}
function gridHTML(container, start, count, cols) {
  let html = `<div class="inv-grid" style="grid-template-columns:repeat(${cols},var(--slot,52px))">`;
  for (let i = 0; i < count; i++) html += slotHTML(container[start + i]);
  return html + '</div>';
}
function renderPanel() {
  if (!panelState.open) return;
  const panel = $('panel');
  const kind = panelState.kind;
  const titles = { inv: 'インベントリ', craft3: '作業台', chest: 'チェスト', furnace: 'かまど' };
  let html = `<h2>${titles[kind] || 'インベントリ'}<button class="closeX" id="panelClose">✕</button></h2>`;
  const size = panelState.craftSize;
  if (kind === 'chest') {
    const data = G.blockEntities.get(panelState.posKey) || { slots: new Array(27).fill(null) };
    if (!Array.isArray(data.slots)) data.slots = new Array(27).fill(null);
    while (data.slots.length < 27) data.slots.push(null);
    G.blockEntities.set(panelState.posKey, data);
    html += gridHTML(data.slots, 0, 27, 9);
  } else if (kind === 'furnace') {
    const data = furnaceData();
    const pct = data.cookTotal ? Math.round(data.cookProgress / data.cookTotal * 100) : 0;
    html += `<div class="panel-cols" style="align-items:center">
      <div><div class="label">焼くもの</div><div id="furnIn"></div>
      <div class="label">燃料 🔥 ${data.burnLeft > 0 ? Math.ceil(data.burnLeft) + '秒' : ''}</div><div id="furnFuel"></div></div>
      <div class="arrow">➜ ${pct}%</div>
      <div><div class="label">できあがり</div><div id="furnOut"></div></div></div>`;
  } else {
    html += `<div class="panel-cols">
      <div><div class="label">防具</div><div class="armor-col" id="armorCol"></div></div>
      <div><div class="label">${size === 3 ? 'クラフト 3×3' : 'クラフト 2×2'}</div>
        <div class="craft-grid ${size === 2 ? 'g2' : ''}" id="craftGrid"></div></div>
      <div class="arrow">➜</div>
      <div><div class="label">完成品（クリックで取る）</div><div id="craftOut"></div></div>
    </div>`;
    if (CREATIVE) {
      html += `<div class="label">アイテムパレット（クリックで取得）</div><div id="palette"></div>`;
    } else {
      html += `<div id="recipeHint">レシピ例: 原木→木材×4 / 木材×4→作業台 / 木材×2→棒×4 / 石炭+棒→松明×4<br>
      作業台で: 丸石×8→かまど / 木材×8→チェスト / 羊毛×3+木材×3→ベッド / 木材×6→ドア<br>
      道具: 素材（木材/丸石/鉄/金/宝石）+棒×2（ツルハシ・斧は素材×3、剣×2、シャベル×1）</div>`;
    }
  }
  html += `<div class="label">持ち物</div>` + gridHTML(player.inv, 9, 27, 9);
  html += `<div style="height:6px"></div>` + gridHTML(player.inv, 0, 9, 9);
  panel.innerHTML = html;
  $('panelClose').onclick = closePanel;
  // bind inventory slots (last two grids)
  const grids = panel.querySelectorAll('.inv-grid');
  const invGridMain = grids[grids.length - 2];
  const invGridHot = grids[grids.length - 1];
  [...invGridMain.children].forEach((el, i) => bindSlot(el, player.inv, 9 + i));
  [...invGridHot.children].forEach((el, i) => bindSlot(el, player.inv, i));
  if (kind === 'chest') {
    const data = G.blockEntities.get(panelState.posKey);
    [...grids[0].children].forEach((el, i) => bindSlot(el, data.slots, i, () =>
      setBlockEntity(panelState.pos, 'chest', data)));
  } else if (kind === 'furnace') {
    const data = furnaceData();
    const wrap = id => { const d = document.createElement('div'); $(id).appendChild(d); return d; };
    const mk = (id, key) => {
      const holder = $(id);
      holder.innerHTML = slotHTML(data[key]);
      bindSlot(holder.firstChild, data, key, () => setBlockEntity(panelState.pos, 'furnace', furnaceSaveData(data)));
    };
    mk('furnIn', 'input'); mk('furnFuel', 'fuel'); mk('furnOut', 'output');
  } else {
    const armorCol = $('armorCol');
    for (let i = 0; i < 4; i++) {
      const holder = document.createElement('div');
      holder.innerHTML = slotHTML(player.armor[i]);
      const el = holder.firstChild;
      el.title = ['ヘルメット', 'チェストプレート', 'レギンス', 'ブーツ'][i];
      el.addEventListener('pointerdown', e => {
        e.preventDefault();
        const cur = panelState.cursor;
        if (cur && ITEMS[cur.id] && ITEMS[cur.id].armor && ITEMS[cur.id].armor.slot === i) {
          const old = player.armor[i];
          player.armor[i] = cur;
          panelState.cursor = old;
          renderPanel();
        } else if (!cur && player.armor[i]) {
          panelState.cursor = player.armor[i];
          player.armor[i] = null;
          renderPanel();
        }
      });
      armorCol.appendChild(el);
    }
    const cg = $('craftGrid');
    for (let i = 0; i < size * size; i++) {
      const holder = document.createElement('div');
      holder.innerHTML = slotHTML(panelState.craft[i]);
      const el = holder.firstChild;
      bindSlot(el, panelState.craft, i);
      cg.appendChild(el);
    }
    const res = craftResult();
    const outHolder = $('craftOut');
    outHolder.innerHTML = slotHTML(res ? { id: res.recipe.out, n: res.recipe.n } : null);
    outHolder.firstChild.addEventListener('pointerdown', e => {
      e.preventDefault();
      takeCraftResult(e.shiftKey);
    });
    if (CREATIVE) {
      const pal = $('palette');
      for (const id of Object.keys(ITEMS).map(Number).sort((a, b) => a - b)) {
        const holder = document.createElement('div');
        holder.innerHTML = slotHTML({ id, n: ITEMS[id].stack > 1 ? 64 : 1 });
        const el = holder.firstChild;
        el.title = ITEMS[id].name;
        el.addEventListener('pointerdown', e => {
          e.preventDefault();
          panelState.cursor = { id, n: ITEMS[id].stack > 1 ? 64 : 1, dur: ITEMS[id].dur };
          renderPanel();
        });
        pal.appendChild(el);
      }
    }
  }
  updateCursorItem();
}
function updateCursorItem() {
  const el = $('cursorItem');
  const cur = panelState.cursor;
  if (!cur) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.querySelector('.icon').style.cssText = iconStyle(ITEMS[cur.id].tile);
  el.querySelector('.cnt').textContent = cur.n > 1 ? cur.n : '';
}
addEventListener('pointermove', e => {
  const el = $('cursorItem');
  el.style.left = (e.clientX - 22) + 'px';
  el.style.top = (e.clientY - 22) + 'px';
});
// furnace state with catch-up by timestamp
function furnaceData() {
  const key = panelState.posKey;
  let data = G.blockEntities.get(key);
  if (!data) data = { input: null, fuel: null, output: null, burnLeft: 0, cookProgress: 0, cookTotal: 8, savedAt: Date.now() };
  const elapsed = Math.min(3600, (Date.now() - (data.savedAt || Date.now())) / 1000);
  if (elapsed > 0.2) {
    tickFurnace(data, elapsed);
    data.savedAt = Date.now();
    G.blockEntities.set(key, data);
    setBlockEntity(panelState.pos, 'furnace', furnaceSaveData(data));
  }
  return data;
}
function furnaceSaveData(data) {
  return { input: data.input, fuel: data.fuel, output: data.output,
    burnLeft: data.burnLeft, cookProgress: data.cookProgress, cookTotal: 8, savedAt: Date.now() };
}
function tickFurnace(data, dt) {
  let remaining = dt;
  while (remaining > 0) {
    const canCook = data.input && SMELT[data.input.id] &&
      (!data.output || (data.output.id === SMELT[data.input.id] && data.output.n < 64));
    if (!canCook) { data.cookProgress = 0; break; }
    if (data.burnLeft <= 0) {
      if (data.fuel && FUEL[data.fuel.id]) {
        data.burnLeft = FUEL[data.fuel.id];
        data.fuel.n--;
        if (data.fuel.n <= 0) data.fuel = null;
      } else break;
    }
    const step = Math.min(remaining, data.burnLeft, 8 - data.cookProgress);
    data.burnLeft -= step;
    data.cookProgress += step;
    remaining -= step;
    if (data.cookProgress >= 8) {
      data.cookProgress = 0;
      const outId = SMELT[data.input.id];
      data.input.n--;
      if (data.input.n <= 0) data.input = null;
      if (data.output) data.output.n++;
      else data.output = { id: outId, n: 1 };
      Sound.pickup();
    }
    if (step <= 0) break;
  }
}
setInterval(() => {
  if (panelState.open && panelState.kind === 'furnace') {
    const data = furnaceData();
    renderPanel();
  }
}, 1000);

// ---------------- input ----------------
let pointerLocked = false;
let followTarget = null;
renderer.domElement.addEventListener('click', () => {
  Sound.init();
  if (!IS_TOUCH && G.started && !panelState.open && !menuOpen && !G.dead) {
    renderer.domElement.requestPointerLock && renderer.domElement.requestPointerLock();
  }
});
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === renderer.domElement;
  if (!pointerLocked) { input.mine = false; input.place = false; }
});
document.addEventListener('mousemove', e => {
  if (!pointerLocked) return;
  player.yaw -= e.movementX * 0.0022 * settings.sens;
  player.pitch -= e.movementY * 0.0022 * settings.sens;
  player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch));
});
renderer.domElement.addEventListener('mousedown', e => {
  Sound.init();
  if (!pointerLocked || panelState.open || menuOpen) return;
  if (e.button === 0) input.mine = true;
  if (e.button === 2) input.place = true;
});
addEventListener('mouseup', e => {
  if (e.button === 0) input.mine = false;
  if (e.button === 2) { if (input.place) releaseBow(); input.place = false; }
});
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => {
  if (!G.started || panelState.open) return;
  player.hotbarSel = (player.hotbarSel + (e.deltaY > 0 ? 1 : 8)) % 9;
  renderHotbar();
}, { passive: true });
let lastW = 0, lastSpace = 0;
window.PWInput?.onReset(() => { for (const k in keys) keys[k] = false; input.moveX=input.moveZ=0; input.jump=input.sneak=input.sprint=input.mine=input.place=false; touchButtons.jump=touchButtons.sneak=touchStick.active=false; touchStick.id=null; $('stickKnob').style.transform='translate(-50%,-50%)'; });
addEventListener('keydown', e => {
  if (window.PWInput?.blocked(e)) return;
  keys[e.code] = true;
  if (!G.started) return;
  if (e.code.startsWith('Digit')) {
    const n = Number(e.code.slice(5));
    if (n >= 1 && n <= 9) { player.hotbarSel = n - 1; renderHotbar(); }
  }
  if (e.code === 'KeyE' && G.role === 'player') {
    panelState.open ? closePanel() : openPanel('inv');
  }
  if (e.code === 'Escape') {
    if (panelState.open) closePanel();
    else toggleMenu();
  }
  if (e.code === 'KeyF' && CREATIVE && G.role === 'player') {
    player.fly = !player.fly;
    toast(player.fly ? '飛行ON 🕊️' : '飛行OFF');
  }
  if (e.code === 'KeyQ' && G.role === 'player' && !panelState.open) {
    const s = heldItem();
    if (s) {
      spawnDropRequest(s.id, 1, player.pos.x - Math.sin(player.yaw), player.pos.y + 1.2, player.pos.z - Math.cos(player.yaw), s.dur);
      consumeHeld(1);
    }
  }
  if (e.code === 'KeyW') {
    const now = performance.now();
    if (now - lastW < 280) input.sprint = true;
    lastW = now;
  }
  if (e.code === 'Space') {
    const now = performance.now();
    if (CREATIVE && now - lastSpace < 280 && G.role === 'player') player.fly = !player.fly;
    lastSpace = now;
    e.preventDefault();
  }
});
addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'KeyW') input.sprint = false;
});
function pollKeys() {
  if (panelState.open || menuOpen || G.dead) {
    input.moveX = 0; input.moveZ = 0;
    if (!IS_TOUCH) { input.jump = false; input.sneak = false; }
    return;
  }
  let x = 0, z = 0;
  if (keys.KeyW || keys.ArrowUp) z -= 1;
  if (keys.KeyS || keys.ArrowDown) z += 1;
  if (keys.KeyA || keys.ArrowLeft) x -= 1;
  if (keys.KeyD || keys.ArrowRight) x += 1;
  if (x || z) { input.moveX = x; input.moveZ = z; }
  else if (!touchStick.active) { input.moveX = 0; input.moveZ = 0; }
  if (!IS_TOUCH || keys.Space) input.jump = !!keys.Space || touchButtons.jump;
  input.sneak = !!(keys.ShiftLeft || keys.ShiftRight) || touchButtons.sneak;
  if (keys.ControlLeft) input.sprint = true;
}
// touch controls
const touchStick = { active: false, id: null, cx: 0, cy: 0 };
const touchButtons = { jump: false, sneak: false };
function setupTouch() {
  if (!IS_TOUCH) return;
  $('touchUI').style.display = 'block';
  const base = $('stickBase'), knob = $('stickKnob');
  const setKnob = (dx, dy) => {
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  };
  base.addEventListener('pointerdown', e => {
    Sound.init();
    touchStick.active = true; touchStick.id = e.pointerId;
    const r = base.getBoundingClientRect();
    touchStick.cx = r.left + r.width / 2; touchStick.cy = r.top + r.height / 2;
    base.setPointerCapture(e.pointerId);
  });
  base.addEventListener('pointermove', e => {
    if (!touchStick.active || e.pointerId !== touchStick.id) return;
    let dx = e.clientX - touchStick.cx, dy = e.clientY - touchStick.cy;
    const len = Math.hypot(dx, dy), max = 44;
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    setKnob(dx, dy);
    input.moveX = dx / max;
    input.moveZ = dy / max;
    input.sprint = len > max * 1.25;
  });
  const endStick = e => {
    if (e.pointerId !== touchStick.id) return;
    touchStick.active = false;
    setKnob(0, 0);
    input.moveX = 0; input.moveZ = 0; input.sprint = false;
  };
  base.addEventListener('pointerup', endStick);
  base.addEventListener('pointercancel', endStick);
  // look drag on right half of the canvas
  let lookId = null, lx = 0, ly = 0, lookMoved = 0, lookStart = 0;
  renderer.domElement.addEventListener('pointerdown', e => {
    Sound.init();
    if (e.clientX < innerWidth * 0.32) return;
    lookId = e.pointerId; lx = e.clientX; ly = e.clientY;
    lookMoved = 0; lookStart = performance.now();
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (e.pointerId !== lookId) return;
    const dx = e.clientX - lx, dy = e.clientY - ly;
    lx = e.clientX; ly = e.clientY;
    lookMoved += Math.abs(dx) + Math.abs(dy);
    player.yaw -= dx * 0.0042 * settings.sens;
    player.pitch -= dy * 0.0042 * settings.sens;
    player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch));
  });
  const endLook = e => {
    if (e.pointerId !== lookId) return;
    lookId = null;
  };
  renderer.domElement.addEventListener('pointerup', endLook);
  renderer.domElement.addEventListener('pointercancel', endLook);
  const bindBtn = (id, on, off) => {
    const el = $(id);
    el.addEventListener('pointerdown', e => { e.preventDefault(); Sound.init(); el.classList.add('on'); on(); });
    const end = e => { el.classList.remove('on'); off && off(); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', end);
  };
  bindBtn('btnJump', () => {
    const now = performance.now();
    if (CREATIVE && now - lastSpace < 300) { player.fly = !player.fly; toast(player.fly ? '飛行ON 🕊️' : '飛行OFF'); }
    lastSpace = now;
    touchButtons.jump = true; input.jump = true;
  }, () => { touchButtons.jump = false; input.jump = false; });
  bindBtn('btnSneak', () => { touchButtons.sneak = true; }, () => { touchButtons.sneak = false; });
  bindBtn('btnMine', () => {
    if (input.mine) return;
    input.mine = true;
    // A complete touch can fall between two frames. Creative has no mining
    // cost, so resolve its first block on press. Held mining uses normal dt.
    if (CREATIVE && G.started) updateMining(.05);
  }, () => { input.mine = false; });
  // A brief tap may end before the next frame on a busy device. The normal
  // placement cooldown prevents a second edit, and held actions keep their dt.
  bindBtn('btnPlace', () => { input.place = true; if(G.started)updatePlace(0); }, () => { releaseBow(); input.place = false; });
}

// ---------------- peers rendering ----------------
function updatePeers(dt) {
  for (const p of G.peers.values()) {
    if (p.role !== 'player' || !p.target) continue;
    if (!p.model) {
      p.model = buildAvatarModel(p.avatar || {});
      p.model.group.add(nameSprite(p.name || ''));
      scene.add(p.model.group);
    }
    if (!p.pos) p.pos = Object.assign({}, p.target);
    const k = Math.min(1, dt * 9);
    const prevX = p.pos.x, prevZ = p.pos.z;
    p.pos.x += (p.target.x - p.pos.x) * k;
    p.pos.y += (p.target.y - p.pos.y) * k;
    p.pos.z += (p.target.z - p.pos.z) * k;
    let dy = p.target.yaw - (p.pos.yaw || 0);
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    p.pos.yaw = (p.pos.yaw || 0) + dy * k;
    const speed = Math.hypot(p.pos.x - prevX, p.pos.z - prevZ) / Math.max(dt, 0.001);
    const m = p.model;
    m.group.position.set(p.pos.x, p.pos.y, p.pos.z);
    m.group.rotation.y = p.pos.yaw + Math.PI;
    m.walkPhase += dt * (speed > 0.4 ? 8 : 1);
    const swing = speed > 0.4 ? Math.sin(m.walkPhase) * 0.65 : 0;
    m.legL.rotation.x = swing; m.legR.rotation.x = -swing;
    m.armL.rotation.x = -swing;
    m.armR.rotation.x = p.target.swing ? -2.2 + Math.sin(performance.now() / 60) * 0.7 : swing;
    m.head.rotation.x = -(p.target.pitch || 0) * 0.7;
    const held = p.target.held;
    m.held.visible = !!held;
    if (held && ITEMS[held]) {
      if(m.lastHeld!==held){
        setItemUV(m.held.geometry,held);
        m.lastHeld=held;
      }
    }
    m.group.visible = Math.hypot(p.pos.x - player.pos.x, p.pos.z - player.pos.z) < settings.dist * 16 + 32;
  }
}

// ---------------- day cycle / sky ----------------
const SKY_DAY = new THREE.Color(0x87ceeb);
const SKY_NIGHT = new THREE.Color(0x0b1026);
const SKY_SUNSET = new THREE.Color(0xf2a65a);
const rain = (() => {
  const count = IS_TOUCH ? 330 : 650;
  const geo = new THREE.BufferGeometry();
  const coords = new THREE.BufferAttribute(new Float32Array(count * 6), 3);
  geo.setAttribute('position', coords.setUsage(THREE.DynamicDrawUsage));
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
    color: 0xc0edff, transparent: true, depthWrite: false, opacity: 0
  }));
  lines.visible = false;
  lines.frustumCulled = false;
  scene.add(lines);
  const stormSky = new THREE.Color(0x567393);
  const roof = new Map();
  let expires = 0;
  function surface(x,z) {
    x = Math.floor(x); z = Math.floor(z);
    if (x < 0 || z < 0 || x >= WORLD_W || z >= WORLD_W) return WORLD_H;
    const index = z * WORLD_W + x;
    if (roof.has(index)) return roof.get(index);
    const chunk = G.chunks.get(chunkKey(x >> 4, z >> 4));
    if (!chunk || !chunk.data) return WORLD_H;
    const offset = (x & 15) + (z & 15) * 16;
    let y = WORLD_H;
    while (y > 0 && !chunk.data[offset + (y - 1) * 256]) y--;
    roof.set(index, y);
    return y;
  }
  return (ticks, sky, light) => {
    const phase = (ticks + Math.floor(hash2(G.seed, 91, 37) * 12000)) % 12000;
    const amount = THREE.MathUtils.smoothstep(phase, 250, 650) *
      (1 - THREE.MathUtils.smoothstep(phase, 2650, 3150));
    lines.visible = amount > .01 && !player.headInWater;
    if (!lines.visible) return 0;
    sky.lerp(stormSky, amount * .65 * light);
    const now = performance.now();
    if (now > expires) { expires = now + 180; roof.clear(); }
    const {x,y,z} = camera.position;
    const side = 18, range = 14;
    let n = 0;
    for (let i = 0; i < count * amount; i++) {
      const px = x - side/2 + THREE.MathUtils.euclideanModulo(hash2(G.seed,i,11)*side - x,side);
      const pz = z - side/2 + THREE.MathUtils.euclideanModulo(hash2(G.seed,i,12)*side - z,side);
      const py = y - 6 + THREE.MathUtils.euclideanModulo(hash2(G.seed,i,13)*range - y - now*.015,range);
      const floor = surface(px,pz);
      if (py <= floor || (px-x)**2 + (pz-z)**2 < .9) continue;
      coords.setXYZ(n++,px,py,pz);
      coords.setXYZ(n++,px,Math.max(floor,py-.30),pz);
    }
    coords.needsUpdate = true;
    geo.setDrawRange(0,n);
    lines.material.opacity = .27 + light * .23;
    return amount;
  };
})();

function updateSky() {
  const t = G.time; // 0-24000, 6000=noon, 18000=midnight
  // dayFactor: 1 at noon, ~0.22 at midnight (sky light floor)
  const sunH = Math.sin((t - 6000) / 24000 * Math.PI * 2 + Math.PI / 2);
  const dayF = THREE.MathUtils.clamp(0.22 + (sunH * 0.5 + 0.5) * 0.95, 0.22, 1);
  chunkUniforms.dayFactor.value = CREATIVE ? Math.max(dayF, 0.55) : dayF;
  const sunsetAmt = Math.max(0, 1 - Math.abs(sunH) * 2.15);
  const sky = SKY_NIGHT.clone().lerp(SKY_DAY, THREE.MathUtils.clamp(sunH * 0.5 + 0.62, 0, 1));
  sky.lerp(SKY_SUNSET, sunsetAmt * 0.45);
  const wet = rain(t, sky, dayF);
  G.stats.rain = wet;
  chunkUniforms.dayFactor.value *= 1 - wet * .16;
  if (player.headInWater) sky.set(0x14407a);
  scene.background.copy(sky);
  scene.fog.color.copy(sky);
  chunkUniforms.fogColor.value.copy(sky);
  const fogFar = (settings.dist * 16 - 6) * (1 - wet * .28);
  scene.fog.near = fogFar * 0.45;
  scene.fog.far = fogFar;
  chunkUniforms.fogNear.value = fogFar * 0.45;
  chunkUniforms.fogFar.value = fogFar;
  const cam = camera.position;
  const sunAngle = (t / 24000) * Math.PI * 2;
  skyDome.position.copy(cam);
  pasture.refresh(cam);
  chunkUniforms.submerged.value=player.headInWater;
  skyDome.visible=horizon.visible=stars.visible=!player.headInWater;
  horizon.position.set(cam.x*.981+WORLD_W*.0095,cam.y*.76+(CREATIVE?1.2:SEA*.24),cam.z*.981+WORLD_W*.0095);
  const along=Math.cos(sunAngle);
  chunkUniforms.skySun.value.set(.142*along,Math.sin(sunAngle),-.99*along).normalize();
  chunkUniforms.skyWet.value=wet;
  chunkUniforms.skyTime.value=t*.055;
  chunkUniforms.twilight.value=sunsetAmt;
  sunLight.position.copy(chunkUniforms.skySun.value);
  sunLight.color.set(0xfff3dd).lerp(sunsetLight,sunsetAmt);
  stars.position.copy(cam);
  stars.material.opacity = THREE.MathUtils.clamp(.9-dayF,0,.9)*(1-wet);
  sunLight.intensity = (0.25 + dayF * 0.75) * (1 - wet * .50);
  const clock = $('clockLine');
  if (clock) {
    const hours = Math.floor(((t + 6000) % 24000) / 1000);
    const mins = Math.floor((((t + 6000) % 24000) % 1000) / 1000 * 60);
    const icon = wet > .15 ? '🌧️' : t < 12000 ? '☀️' : t < 13500 ? '🌇' : t < 22500 ? '🌙' : '🌅';
    clock.textContent = `${icon} ${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}　📍${Math.floor(player.pos.x)}, ${Math.floor(player.pos.y)}, ${Math.floor(player.pos.z)}`;
  }
}

// ---------------- menu / stamps ----------------
function toggleMenu(force) {
  menuOpen = force !== undefined ? force : !menuOpen;
  $('menu').style.display = menuOpen ? 'flex' : 'none';
  if (menuOpen) {
    document.exitPointerLock && document.exitPointerLock();
    $('menuInfo').textContent = `${CREATIVE ? 'クリエイティブ' : 'サバイバル'} / ${G.role === 'spectator' ? '観戦中' : 'プレイ中'}${LOCAL_MODE ? '（ローカル）' : ''}`;
    if (!CREATIVE && G.role==='player') $('menuInfo').textContent += ' ／ 鉱石の採掘・クラフトで経験値を獲得。ツルハシの採掘速度 +'+miningBonus()+'%';
    $('btnRestore').style.display = CREATIVE && !LOCAL_MODE && G.role === 'player' ? '' : 'none';
    $('selDist').value = String(settings.dist);
    $('rngSens').value = Math.round(settings.sens * 100);
    $('rngVol').value = Math.round(settings.vol * 100);
  }
}
const STAMPS = ['よろしく！', 'いいね！👍', 'すごい！', '手伝って🙏', '夜だ、家に帰ろう', 'ダイヤ見つけた！💎', 'おやすみ🌙', 'もう1回！'];
function setupUI() {
  $('btnMenu').onclick = () => { Sound.init(); toggleMenu(true); };
  $('btnInv').onclick = () => { Sound.init(); if (G.role === 'player') openPanel('inv'); };
  $('btnResume').onclick = () => toggleMenu(false);
  $('btnHelp').onclick = () => {
    const el = $('helpText');
    el.style.display = el.style.display === 'none' ? 'block' : 'none';
  };
  $('btnExit').onclick = () => { savePlayer(); location.href = 'arcade.html'; };
  $('btnRespawn').onclick = respawn;
  $('btnDeathExit').onclick = () => { location.href = 'arcade.html'; };
  $('btnRestore').onclick = () => { send({ t: 'restore_history', count: 50 }); toggleMenu(false); };
  $('selDist').onchange = e => { settings.dist = Number(e.target.value); saveSettings(); };
  $('rngSens').oninput = e => { settings.sens = Number(e.target.value) / 100; saveSettings(); };
  $('rngVol').oninput = e => { settings.vol = Number(e.target.value) / 100; Sound.setVol(settings.vol); saveSettings(); };
  $('btnFollow').onclick = () => {
    const players = [...G.peers.values()].filter(p => p.role === 'player');
    if (!players.length) { toast('追えるプレイヤーがいません'); return; }
    const idx = followTarget ? players.findIndex(p => p.uid === followTarget) : -1;
    const next = players[(idx + 1) % players.length];
    followTarget = next.uid;
    $('btnFollow').textContent = `${next.name} を追跡中（タップで切替）`;
  };
  $('btnSpecBack').onclick = () => { location.href = 'arcade.html'; };
  const stampMenu = $('stampMenu');
  for (const s of STAMPS) {
    const b = document.createElement('button');
    b.className = 'mc-btn';
    b.style.padding = '8px 14px';
    b.textContent = s;
    b.onclick = () => {
      stampMenu.style.display = 'none';
      if (LOCAL_MODE) showStamp('あなた', s);
      else send({ t: 'stamp', text: s });
    };
    stampMenu.appendChild(b);
  }
  $('btnStamp').onclick = () => {
    stampMenu.style.display = stampMenu.style.display === 'flex' ? 'none' : 'flex';
  };
  $('panelWrap').addEventListener('pointerdown', e => {
    if (e.target === $('panelWrap')) closePanel();
  });
}

// ---------------- main loop ----------------
let lastFrame = performance.now();
let posTimer = 0, pumpTimer = 0, ambientTimer = 6, padTimer = 14;
let fpsCount = 0, fpsAt = performance.now(), slowWindows=0;
let motionTime = 0;
document.addEventListener('visibilitychange', () => { lastFrame = performance.now(); motionTime = 0; fpsCount=0; fpsAt=lastFrame; slowWindows=0; });
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  const elapsed = Math.max(0, Math.min(1, (now - lastFrame) / 1000));
  const dt = Math.min(.05, elapsed);
  lastFrame = now;
  fpsCount++;
  if (now - fpsAt > 1000) {
    G.stats.fps = Math.round(1000*fpsCount/(now-fpsAt));
    // There are no bloom or shadow passes here. Retain the terrain and
    // gameplay distance, lower only raster resolution on a sustained miss.
    if(G.started&&!document.hidden&&G.stats.fps<29)slowWindows++;
    else slowWindows=0;
    if(slowWindows>=3&&renderer.getPixelRatio()>1){
      renderer.setPixelRatio(Math.max(1,renderer.getPixelRatio()*.8));
      slowWindows=0;
    }
    G.stats.dpr=renderer.getPixelRatio();
    fpsCount = 0; fpsAt = now;
    G.stats.drawCalls = renderer.info.render.calls;
    G.stats.tris = renderer.info.render.triangles;
  }
  if (!G.started) return; // The opaque loading screen covers the world.
  // world clock: 20 ticks/sec while playing (server is the source on join)
  G.time = (G.time + elapsed * 20) % 24000;
  pollKeys();
  if (followTarget && G.role === 'spectator') {
    const p = G.peers.get(followTarget);
    if (p && p.pos) {
      player.pos.set(p.pos.x - Math.sin(p.pos.yaw) * 6, p.pos.y + 3.2, p.pos.z - Math.cos(p.pos.yaw) * 6);
      player.yaw = p.pos.yaw; player.pitch = -0.32;
    }
  } else {
    // fixed-step physics substeps for stability
    motionTime += elapsed;
    while (motionTime >= 1 / 60) {
      updatePlayer(1 / 60);
      motionTime -= 1 / 60;
    }
  }
  updateMining(dt);
  updatePlace(dt);
  hostSimulate(dt);
  updateEntityModels(dt);
  updatePeers(dt);
  updateParticles(dt);
  pumpTimer -= elapsed; // Stream chunks on wall time, even below 20 fps.
  if (pumpTimer <= 0) { pumpTimer = 0.35; pumpChunks(); }
  // camera
  const bob = player.onGround && Math.hypot(player.vel.x, player.vel.z) > 1 ? Math.sin(now / 130) * 0.045 : 0;
  camera.position.set(player.pos.x, player.pos.y + EYE + bob, player.pos.z);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
  chunkUniforms.camPos.value.copy(camera.position);
  updateSky();
  // network position 8Hz
  posTimer -= dt;
  if (posTimer <= 0 && !LOCAL_MODE && G.role === 'player') {
    posTimer = 0.125;
    send({
      t: 'pos', x: +player.pos.x.toFixed(2), y: +player.pos.y.toFixed(2), z: +player.pos.z.toFixed(2),
      yaw: +player.yaw.toFixed(3), pitch: +player.pitch.toFixed(3),
      held: heldItem() ? heldItem().id : 0,
      swing: now - player.swingAt < 220 ? 1 : 0,
      sneak: input.sneak ? 1 : 0, fly: player.fly ? 1 : 0, hp: player.hp,
    });
  }
  saveTimer -= dt;
  if (saveTimer <= 0) { saveTimer = 30; savePlayer(); }
  ambientTimer -= dt;
  if (ambientTimer <= 0) {
    ambientTimer = 7 + Math.random() * 9;
    Sound.ambient(G.time > 13000 && G.time < 23000);
  }
  padTimer -= dt;
  if (padTimer <= 0) { padTimer = 26 + Math.random() * 30; Sound.pad(); }
  renderer.render(scene, camera);
}

// ---------------- orientation / resize ----------------
function checkOrientation() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', checkOrientation);
addEventListener('orientationchange', () => setTimeout(checkOrientation, 120));

// ---------------- boot ----------------
async function boot() {
  checkOrientation();
  setupUI();
  setupTouch();
  frame();
  const ok = await connect();
  if (!ok) {
    $('loadMsg').textContent = 'サーバーに接続できませんでした。';
    $('loadBtns').style.display = 'flex';
    $('btnLocal').onclick = () => {
      location.href = `praycraft.html?world=${WORLD_MODE}&local=1`;
    };
    $('btnBackLoad').onclick = () => { location.href = 'arcade.html'; };
    return;
  }
  if (G.role === 'spectator' && !G.started) {
    const spawn = findSpawn(G.seed, WORLD_MODE);
    player.pos.set(spawn.x, spawn.y + 14, spawn.z + 18);
    player.yaw = Math.PI;
    player.pitch = -0.3;
  }
  updateStatus();
  renderHotbar(); renderVitals();
  // load chunks around spawn before starting
  const waitStart = Date.now();
  await new Promise(resolve => {
    const check = () => {
      pumpChunks();
      const { ready, total } = chunksReadyAround(2);
      const pct = total ? Math.round(ready / total * 100) : 100;
      $('loadBar').style.width = pct + '%';
      $('loadMsg').textContent = `ワールドを生成中… ${pct}%`;
      if (ready >= total || Date.now() - waitStart > 16000) resolve();
      else setTimeout(check, 160);
    };
    check();
  });
  // settle onto ground if spawn point is mid-air over unloaded terrain
  if (G.role === 'player') {
    const gy = groundY(player.pos.x, player.pos.z, Math.floor(player.pos.y) + 20);
    if (gy !== null && player.pos.y < gy) player.pos.y = gy + 0.01;
  }
  $('loading').style.display = 'none';
  $('hud').style.display = 'block';
  G.started = true;
  if (!IS_TOUCH && G.role === 'player') toast('画面をクリックするとマウスで視点を動かせるよ', 3600);
  if (CREATIVE) toast('クリエイティブ: Fキー/ジャンプ2回で飛行、🎒で全アイテム', 4200);
  window.PrayCraft = { G, player, settings, blockAt, editBlock, addItem, raycast, respawn, scene, camera };
}
boot();
