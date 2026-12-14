// PrayCraft core: deterministic world generation, block/item registries,
// recipes. Shared by the main thread and the mesh worker.
// genVersion is FIXED at 1: changing generation after worlds exist would
// move terrain under saved buildings (diff-save premise). Any future gen
// change must keep this version's function or materialize chunks first.
export const WORLD_W = 864;          // 54x54 chunks (PS3/Vita Classic size)
export const WORLD_H = 128;
export const SEA = 48;
export const GEN_VERSION = 1;
export const CHUNK = 16;
export const idx = (x, y, z) => x + z * 16 + y * 256;

// ---------- deterministic integer hash / value noise ----------
export function hash2(seed, x, z) {
  let h = (seed | 0) ^ Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function hash3(seed, x, y, z) {
  let h = (seed | 0) ^ Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 2246822519) ^ Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const smooth = t => t * t * (3 - 2 * t);
function vnoise2(seed, x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const a = hash2(seed, xi, zi), b = hash2(seed, xi + 1, zi);
  const c = hash2(seed, xi, zi + 1), d = hash2(seed, xi + 1, zi + 1);
  const u = smooth(xf), v = smooth(zf);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
export function fbm2(seed, x, z, oct) {
  let s = 0, amp = 1, tot = 0, fx = x, fz = z;
  for (let i = 0; i < oct; i++) {
    s += vnoise2(seed + i * 1013, fx, fz) * amp;
    tot += amp; amp *= 0.5; fx *= 2.03; fz *= 2.01;
  }
  return s / tot;
}
function vnoise3(seed, x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = smooth(xf), v = smooth(yf), w = smooth(zf);
  const L = (a, b, t) => a + (b - a) * t;
  return L(
    L(L(hash3(seed, xi, yi, zi), hash3(seed, xi + 1, yi, zi), u),
      L(hash3(seed, xi, yi + 1, zi), hash3(seed, xi + 1, yi + 1, zi), u), v),
    L(L(hash3(seed, xi, yi, zi + 1), hash3(seed, xi + 1, yi, zi + 1), u),
      L(hash3(seed, xi, yi + 1, zi + 1), hash3(seed, xi + 1, yi + 1, zi + 1), u), v), w) * 2 - 1;
}

// ---------- tiles (procedural atlas, drawn in praycraft.js) ----------
export const TILES = [
  'grass_top','grass_side','dirt','stone','cobble','sand','gravel','log_side','log_top',
  'leaves','planks','glass','stonebrick','bedrock','water','lava','coal_ore','iron_ore',
  'gold_ore','gem_ore','workbench_top','workbench_side','furnace_front','furnace_side',
  'chest_top','chest_side','bed_top','bed_side','torch','door','snow','ice','clay',
  'sandstone','sandstone_top','bookshelf','pale_log_side','pale_log_top','pale_leaves',
  'cactus_side','cactus_top','flower','tallgrass','wool','brick','obsidian','pumpkin_side',
  'pumpkin_top','melon','stick','coal','iron_ingot','gold_ingot','gem','raw_iron','raw_gold',
  'apple','pork_raw','pork_cooked','beef_raw','beef_cooked','chicken_raw','chicken_cooked',
  'bread','egg','feather','bone','string','gunpowder','arrow','bow',
  'pick_wood','pick_stone','pick_iron','pick_gold','pick_gem',
  'axe_wood','axe_stone','axe_iron','axe_gold','axe_gem',
  'shovel_wood','shovel_stone','shovel_iron','shovel_gold','shovel_gem',
  'sword_wood','sword_stone','sword_iron','sword_gold','sword_gem',
  'helm_wool','chest_wool','legs_wool','boots_wool',
  'helm_iron','chest_iron','legs_iron','boots_iron',
  'helm_gold','chest_gold','legs_gold','boots_gold',
  'helm_gem','chest_gem','legs_gem','boots_gem',
  'sand_top','dirt_top','stone_top','crack','heart','hunger',
];
export const TILE_ID = {};
TILES.forEach((t, i) => TILE_ID[t] = i);

// ---------- blocks ----------
// hard: seconds to mine by hand (tool multiplies). tool: pick/axe/shovel/sword
// tier: minimum tool tier to get a drop (0=hand ok). drop: item id (0=none, -1=self)
function B(name, top, side, bottom, o = {}) {
  return Object.assign({ name, tiles: [top, side, bottom || side], solid: true, opaque: true,
    hard: 1, tool: null, tier: 0, drop: -1, light: 0, liquid: 0, shape: 'cube', mat: 'stone' }, o);
}
export const BLOCKS = [null,
  B('草ブロック','grass_top','grass_side','dirt',{hard:.6,tool:'shovel',drop:2,mat:'grass'}),
  B('土','dirt','dirt','dirt',{hard:.5,tool:'shovel',mat:'dirt'}),
  B('石','stone','stone','stone',{hard:1.8,tool:'pick',drop:4}),
  B('丸石','cobble','cobble','cobble',{hard:2,tool:'pick'}),
  B('砂','sand','sand','sand',{hard:.5,tool:'shovel',mat:'sand'}),
  B('砂利','gravel','gravel','gravel',{hard:.6,tool:'shovel',mat:'sand'}),
  B('原木','log_top','log_side','log_top',{hard:2,tool:'axe',mat:'wood'}),
  B('葉っぱ','leaves','leaves','leaves',{hard:.2,opaque:false,drop:0,mat:'grass'}),
  B('木材','planks','planks','planks',{hard:2,tool:'axe',mat:'wood'}),
  B('ガラス','glass','glass','glass',{hard:.3,opaque:false,drop:0,mat:'glass'}),
  B('石レンガ','stonebrick','stonebrick','stonebrick',{hard:2,tool:'pick'}),
  B('岩盤','bedrock','bedrock','bedrock',{hard:Infinity,drop:0}),
  B('水','water','water','water',{solid:false,opaque:false,hard:Infinity,drop:0,liquid:1,mat:'water'}),
  B('溶岩','lava','lava','lava',{solid:false,opaque:false,hard:Infinity,drop:0,liquid:2,light:15,mat:'water'}),
  B('石炭鉱石','coal_ore','coal_ore','coal_ore',{hard:3,tool:'pick',tier:1,drop:101}),
  B('鉄鉱石','iron_ore','iron_ore','iron_ore',{hard:3.5,tool:'pick',tier:2,drop:105}),
  B('金鉱石','gold_ore','gold_ore','gold_ore',{hard:4,tool:'pick',tier:3,drop:106}),
  B('宝石鉱石','gem_ore','gem_ore','gem_ore',{hard:5,tool:'pick',tier:3,drop:104}),
  B('作業台','workbench_top','workbench_side','planks',{hard:2,tool:'axe',mat:'wood'}),
  B('かまど','furnace_side','furnace_front','furnace_side',{hard:3,tool:'pick'}),
  B('チェスト','chest_top','chest_side','planks',{hard:2,tool:'axe',mat:'wood'}),
  B('ベッド','bed_top','bed_side','planks',{hard:.4,shape:'bed',mat:'cloth'}),
  B('松明','torch','torch','torch',{hard:.05,solid:false,opaque:false,light:14,shape:'torch',mat:'wood'}),
  B('ドア','door','door','door',{hard:1.5,tool:'axe',opaque:false,shape:'door',mat:'wood'}),
  B('雪ブロック','snow','snow','snow',{hard:.4,tool:'shovel',mat:'snow'}),
  B('氷','ice','ice','ice',{hard:.6,opaque:false,drop:0,mat:'glass'}),
  B('粘土','clay','clay','clay',{hard:.6,tool:'shovel',mat:'dirt'}),
  B('砂岩','sandstone_top','sandstone','sandstone_top',{hard:1.2,tool:'pick'}),
  B('本棚','planks','bookshelf','planks',{hard:1.5,tool:'axe',mat:'wood'}),
  B('白樺の原木','pale_log_top','pale_log_side','pale_log_top',{hard:2,tool:'axe',mat:'wood'}),
  B('白樺の葉','pale_leaves','pale_leaves','pale_leaves',{hard:.2,opaque:false,drop:0,mat:'grass'}),
  B('サボテン','cactus_top','cactus_side','cactus_top',{hard:.4,shape:'cactus',mat:'grass'}),
  B('花','flower','flower','flower',{hard:.05,solid:false,opaque:false,shape:'cross',mat:'grass'}),
  B('草','tallgrass','tallgrass','tallgrass',{hard:.05,solid:false,opaque:false,shape:'cross',drop:0,mat:'grass'}),
  B('羊毛','wool','wool','wool',{hard:.6,mat:'cloth'}),
  B('レンガ','brick','brick','brick',{hard:2.2,tool:'pick'}),
  B('黒曜石','obsidian','obsidian','obsidian',{hard:12,tool:'pick',tier:4}),
  B('かぼちゃ','pumpkin_top','pumpkin_side','pumpkin_top',{hard:1,tool:'axe',mat:'wood'}),
  B('すいか','melon','melon','melon',{hard:1,tool:'axe',mat:'wood'}),
  B('開いたドア','door','door','door',{hard:1.5,tool:'axe',opaque:false,solid:false,shape:'dooropen',drop:24,mat:'wood'}),
];
export const BLK = { GRASS:1,DIRT:2,STONE:3,COBBLE:4,SAND:5,GRAVEL:6,LOG:7,LEAVES:8,PLANKS:9,
  GLASS:10,STONEBRICK:11,BEDROCK:12,WATER:13,LAVA:14,COAL_ORE:15,IRON_ORE:16,GOLD_ORE:17,
  GEM_ORE:18,WORKBENCH:19,FURNACE:20,CHEST:21,BED:22,TORCH:23,DOOR:24,SNOW:25,ICE:26,
  CLAY:27,SANDSTONE:28,BOOKSHELF:29,PALE_LOG:30,PALE_LEAVES:31,CACTUS:32,FLOWER:33,
  TALLGRASS:34,WOOL:35,BRICK:36,OBSIDIAN:37,PUMPKIN:38,MELON:39,DOOR_OPEN:40 };
export const isOpaque = id => id !== 0 && BLOCKS[id] && BLOCKS[id].opaque;
export const isSolid = id => id !== 0 && BLOCKS[id] && BLOCKS[id].solid;

// ---------- items ----------
// Block items share the block id. 100+ are plain items/tools/food/armor.
export const ITEMS = {};
BLOCKS.forEach((b, id) => { if (b) ITEMS[id] = { name: b.name, tile: b.tiles[1], block: id, stack: 64 }; });
delete ITEMS[BLK.WATER]; delete ITEMS[BLK.LAVA]; delete ITEMS[BLK.BEDROCK]; delete ITEMS[BLK.DOOR_OPEN];
function I(id, name, tile, o = {}) { ITEMS[id] = Object.assign({ name, tile, stack: 64 }, o); }
I(100,'棒','stick'); I(101,'石炭','coal'); I(102,'鉄インゴット','iron_ingot');
I(103,'金インゴット','gold_ingot'); I(104,'宝石','gem'); I(105,'鉄の原石','raw_iron');
I(106,'金の原石','raw_gold'); I(140,'りんご','apple',{food:{hunger:4,heal:0}});
I(141,'生の豚肉','pork_raw',{food:{hunger:3,heal:0}}); I(142,'焼き豚','pork_cooked',{food:{hunger:8,heal:2}});
I(143,'生の牛肉','beef_raw',{food:{hunger:3,heal:0}}); I(144,'ステーキ','beef_cooked',{food:{hunger:8,heal:2}});
I(145,'生の鶏肉','chicken_raw',{food:{hunger:2,heal:0}}); I(146,'焼き鳥','chicken_cooked',{food:{hunger:6,heal:1}});
I(147,'パン','bread',{food:{hunger:5,heal:1}}); I(148,'卵','egg');
I(149,'羽','feather'); I(150,'骨','bone'); I(151,'糸','string'); I(152,'火薬','gunpowder');
I(153,'矢','arrow'); I(154,'弓','bow',{stack:1,dur:192});
const TIER_NAMES = ['木','石','鉄','金','宝石'];
const TIER_DUR = [60, 132, 251, 33, 1562];
const TIER_SPEED = [2, 4, 6, 12, 8];
const TIER_DMG = [0, 1, 2, 0, 3];
['pick','axe','shovel','sword'].forEach((kind, ki) => {
  const kindName = { pick:'ツルハシ', axe:'斧', shovel:'シャベル', sword:'剣' }[kind];
  for (let t = 0; t < 5; t++) {
    const id = 110 + ki * 5 + t;
    I(id, TIER_NAMES[t] + 'の' + kindName, kind + '_' + ['wood','stone','iron','gold','gem'][t],
      { stack: 1, dur: TIER_DUR[t], tool: { kind, tier: t + 1, speed: TIER_SPEED[t],
        dmg: (kind === 'sword' ? 4 : kind === 'axe' ? 3 : 2) + TIER_DMG[t] } });
  }
});
const ARMOR_SETS = [['wool','羊毛',1],['iron','鉄',3],['gold','金',2],['gem','宝石',4]];
const ARMOR_PARTS = [['helm','ヘルメット',0],['chest','チェストプレート',1],['legs','レギンス',2],['boots','ブーツ',3]];
ARMOR_SETS.forEach(([mat, matName, pts], si) => {
  ARMOR_PARTS.forEach(([part, partName, slot], pi) => {
    I(160 + si * 4 + pi, matName + 'の' + partName, part + '_' + mat,
      { stack: 1, dur: 80 + si * 120, armor: { slot, points: pts + (slot === 1 ? 2 : slot === 2 ? 1 : 0) } });
  });
});

// ---------- recipes (shapeless matching, grid UI) ----------
// table:true needs a workbench (3x3). in: {itemId: count}
export const RECIPES = [
  { out: 9, n: 4, in: { 7: 1 } }, { out: 9, n: 4, in: { 30: 1 } },
  { out: 100, n: 4, in: { 9: 2 } },
  { out: 19, n: 1, in: { 9: 4 } },
  { out: 23, n: 4, in: { 101: 1, 100: 1 } },
  { out: 20, n: 1, in: { 4: 8 }, table: true },
  { out: 21, n: 1, in: { 9: 8 }, table: true },
  { out: 22, n: 1, in: { 35: 3, 9: 3 }, table: true },
  { out: 24, n: 1, in: { 9: 6 }, table: true },
  { out: 29, n: 1, in: { 9: 6 }, table: true },
  { out: 10, n: 4, in: { 5: 4 }, table: true },
  { out: 11, n: 4, in: { 3: 4 }, table: true },
  { out: 36, n: 1, in: { 27: 4 }, table: true },
  { out: 28, n: 1, in: { 5: 4 } },
  { out: 147, n: 1, in: { 33: 3 }, table: true },
  { out: 154, n: 1, in: { 100: 3, 151: 3 }, table: true },
  { out: 153, n: 4, in: { 100: 1, 149: 1, 6: 1 }, table: true },
  { out: 35, n: 1, in: { 151: 4 } },
];
const TOOL_MATS = [9, 4, 102, 103, 104]; // wood/stone/iron/gold/gem material
['pick','axe','shovel','sword'].forEach((kind, ki) => {
  const matCount = kind === 'sword' ? 2 : kind === 'shovel' ? 1 : 3;
  const stickCount = kind === 'shovel' ? 2 : 2;
  for (let t = 0; t < 5; t++) {
    const inp = {}; inp[TOOL_MATS[t]] = matCount; inp[100] = stickCount;
    RECIPES.push({ out: 110 + ki * 5 + t, n: 1, in: inp, table: true });
  }
});
const ARMOR_MATS = [35, 102, 103, 104];
const ARMOR_COUNT = [5, 8, 7, 4];
ARMOR_SETS.forEach((s, si) => {
  ARMOR_PARTS.forEach((p, pi) => {
    const inp = {}; inp[ARMOR_MATS[si]] = ARMOR_COUNT[pi];
    RECIPES.push({ out: 160 + si * 4 + pi, n: 1, in: inp, table: true });
  });
});
export const SMELT = { 105: 102, 106: 103, 141: 142, 143: 144, 145: 146, 5: 10, 4: 3, 27: 36, 7: 101, 30: 101 };
export const FUEL = { 101: 80, 7: 15, 30: 15, 9: 15, 100: 5, 19: 15, 21: 15, 29: 15 }; // seconds of burn

// ---------- terrain fields ----------
export function climate(seed, x, z) {
  return {
    temp: fbm2(seed ^ 0x51ab, x / 210, z / 210, 3),
    humid: fbm2(seed ^ 0x9e37, x / 190, z / 190, 3),
  };
}
export function biomeAt(seed, x, z, h) {
  if (h <= SEA - 2) return 'ocean';
  if (h <= SEA + 1) return 'beach';
  const c = climate(seed, x, z);
  if (h > 88) return 'mountain';
  if (c.temp > 0.24 && c.humid < 0.08) return 'desert';
  if (c.temp < -0.27) return 'snow';
  if (c.humid > 0.18) return 'forest';
  return 'plains';
}
export function heightAt(seed, x, z) {
  const cont = fbm2(seed ^ 0x1234, x / 240, z / 240, 4);       // ocean <-> land
  const hills = fbm2(seed ^ 0x5678, x / 58, z / 58, 4);
  const mount = Math.max(0, fbm2(seed ^ 0x2b3c, x / 150, z / 150, 3) - 0.18);
  let h = 54 + cont * 24 + hills * 7 + mount * mount * 190;
  // world edge: water moat like the legacy console editions
  const edge = Math.min(x, z, WORLD_W - 1 - x, WORLD_W - 1 - z);
  if (edge < 56) {
    const t = Math.max(0, edge / 56);
    h = h * (t * t) + 30 * (1 - t * t);
  }
  return Math.max(6, Math.min(112, Math.round(h)));
}
function caveFields(seed, ox, oz) {
  // 4-block lattice samples of the three cave fields, trilinearly
  // interpolated per cell (same trick as the original game's density).
  const GX = 5, GY = 33, GZ = 5; // x/z: -? chunk local 0..16 step4, y 0..128 step4
  const fields = [];
  for (const [salt, sx, sy] of [[0xc001, 26, 18], [0xc002, 26, 18], [0xc003, 44, 30]]) {
    const g = new Float32Array(GX * GY * GZ);
    for (let gy = 0; gy < GY; gy++) for (let gz = 0; gz < GZ; gz++) for (let gx = 0; gx < GX; gx++) {
      g[gx + gz * GX + gy * GX * GZ] = vnoise3(seed ^ salt, (ox + gx * 4) / sx, (gy * 4) / sy, (oz + gz * 4) / sx);
    }
    fields.push(g);
  }
  const sample = (g, x, y, z) => {
    const fx = x / 4, fy = y / 4, fz = z / 4;
    const x0 = Math.min(3, Math.floor(fx)), y0 = Math.min(31, Math.floor(fy)), z0 = Math.min(3, Math.floor(fz));
    const tx = fx - x0, ty = fy - y0, tz = fz - z0;
    const at = (dx, dy, dz) => g[(x0 + dx) + (z0 + dz) * GX + (y0 + dy) * GX * GZ];
    const L = (a, b, t) => a + (b - a) * t;
    return L(L(L(at(0,0,0), at(1,0,0), tx), L(at(0,1,0), at(1,1,0), tx), ty),
             L(L(at(0,0,1), at(1,0,1), tx), L(at(0,1,1), at(1,1,1), tx), ty), tz);
  };
  return (x, y, z) => {
    const a = sample(fields[0], x, y, z), b = sample(fields[1], x, y, z);
    if (Math.abs(a) < 0.085 && Math.abs(b) < 0.085) return true;
    return y < 44 && sample(fields[2], x, y, z) > 0.60;
  };
}

// ---------- chunk generation (genVersion 1, frozen) ----------
export function genChunk(seed, mode, cx, cz) {
  const data = new Uint8Array(16 * WORLD_H * 16);
  const ox = cx * 16, oz = cz * 16;
  if (mode === 'creative') {
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      data[idx(x, 0, z)] = BLK.BEDROCK;
      for (let y = 1; y <= 3; y++) data[idx(x, y, z)] = BLK.DIRT;
      data[idx(x, 4, z)] = BLK.GRASS;
    }
    return data;
  }
  const heights = new Int16Array(16 * 16);
  const caveAt = caveFields(seed, ox, oz);
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const wx = ox + x, wz = oz + z;
    const h = heightAt(seed, wx, wz);
    heights[x + z * 16] = h;
    const biome = biomeAt(seed, wx, wz, h);
    for (let y = 0; y <= Math.max(h, SEA); y++) {
      let id = 0;
      if (y === 0 || (y === 1 && hash3(seed, wx, y, wz) < 0.5)) id = BLK.BEDROCK;
      else if (y > h) id = y <= SEA ? (h < SEA - 6 && y === SEA && biome === 'snow' ? BLK.ICE : BLK.WATER) : 0;
      else if (y === h) {
        id = biome === 'desert' || biome === 'beach' ? BLK.SAND
          : biome === 'snow' ? BLK.SNOW
          : biome === 'ocean' ? (hash2(seed ^ 77, wx, wz) < 0.3 ? BLK.GRAVEL : BLK.SAND)
          : biome === 'mountain' && h > 96 ? BLK.SNOW
          : h <= SEA + 1 ? BLK.SAND : BLK.GRASS;
      } else if (y > h - 4) {
        id = biome === 'desert' ? (y > h - 3 ? BLK.SAND : BLK.SANDSTONE)
          : biome === 'beach' || biome === 'ocean' ? BLK.SAND
          : hash3(seed ^ 55, wx, y, wz) < 0.12 ? BLK.GRAVEL : BLK.DIRT;
        if (h < SEA - 3 && hash3(seed ^ 56, wx, y, wz) < 0.25) id = BLK.CLAY;
      } else id = BLK.STONE;
      // caves carve stone/dirt (not under shallow sea floor surface)
      if (id !== 0 && id !== BLK.BEDROCK && y > 3 && y < h - 3 && caveAt(x, y, z)) {
        id = y <= 9 ? BLK.LAVA : 0;
      }
      if (id) data[idx(x, y, z)] = id;
    }
  }
  // ores: hash-placed veins replacing stone
  const veins = [
    [BLK.COAL_ORE, 14, 12, 72, 6], [BLK.IRON_ORE, 10, 8, 54, 5],
    [BLK.GOLD_ORE, 4, 6, 30, 4], [BLK.GEM_ORE, 3, 5, 18, 3],
  ];
  for (const [ore, count, yMin, yMax, size] of veins) {
    for (let v = 0; v < count; v++) {
      const r = (n) => hash3(seed ^ (ore * 7919), cx * 131 + v, n, cz * 137 - v);
      let x = Math.floor(r(1) * 16), z = Math.floor(r(2) * 16);
      let y = yMin + Math.floor(r(3) * (yMax - yMin));
      const n = 2 + Math.floor(r(4) * size);
      for (let s = 0; s < n; s++) {
        if (x >= 0 && x < 16 && z >= 0 && z < 16 && y > 1 && y < WORLD_H &&
            data[idx(x, y, z)] === BLK.STONE) data[idx(x, y, z)] = ore;
        const d = Math.floor(r(10 + s) * 6);
        if (d === 0) x++; else if (d === 1) x--; else if (d === 2) z++;
        else if (d === 3) z--; else if (d === 4) y++; else y--;
      }
    }
  }
  // decoration: evaluate a 2-block apron so trees cross chunk borders
  for (let wz = oz - 2; wz < oz + 18; wz++) for (let wx = ox - 2; wx < ox + 18; wx++) {
    if (wx < 2 || wz < 2 || wx >= WORLD_W - 2 || wz >= WORLD_W - 2) continue;
    const h = heightAt(seed, wx, wz);
    if (h <= SEA + 1) continue;
    const biome = biomeAt(seed, wx, wz, h);
    const roll = hash2(seed ^ 0x7ee5, wx, wz);
    const put = (x, y, z, id, force) => {
      const lx = x - ox, lz = z - oz;
      if (lx < 0 || lx > 15 || lz < 0 || lz > 15 || y < 0 || y >= WORLD_H) return;
      const i = idx(lx, y, lz);
      if (force || data[i] === 0) data[i] = id;
    };
    const treeP = biome === 'forest' ? 0.022 : biome === 'plains' ? 0.006 : biome === 'snow' ? 0.01 : 0;
    if (roll < treeP) {
      const pale = biome === 'snow' || hash2(seed ^ 0x7ee6, wx, wz) < 0.3;
      const trunkH = 4 + Math.floor(hash2(seed ^ 0x7ee7, wx, wz) * 3);
      for (let dy = -2; dy <= 1; dy++) {
        const r = dy <= -1 ? 2 : 1;
        for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
          if (dx === 0 && dz === 0 && dy < 1) continue;
          if (Math.abs(dx) === r && Math.abs(dz) === r &&
              hash3(seed ^ 0x7ee8, wx + dx, h + trunkH + dy, wz + dz) < 0.6) continue;
          put(wx + dx, h + trunkH + dy, wz + dz, pale ? BLK.PALE_LEAVES : BLK.LEAVES, false);
        }
      }
      for (let dy = 1; dy <= trunkH; dy++) put(wx, h + dy, wz, pale ? BLK.PALE_LOG : BLK.LOG, true);
    } else if (biome === 'desert' && roll < 0.008) {
      const n = 2 + Math.floor(hash2(seed ^ 0xca, wx, wz) * 2);
      for (let dy = 1; dy <= n; dy++) put(wx, h + dy, wz, BLK.CACTUS, false);
    } else if (wx >= ox && wx < ox + 16 && wz >= oz && wz < oz + 16) {
      if ((biome === 'plains' || biome === 'forest') && roll > 0.90)
        put(wx, h + 1, wz, roll > 0.985 ? BLK.FLOWER : BLK.TALLGRASS, false);
      else if (biome === 'plains' && roll > 0.9985) put(wx, h + 1, wz, BLK.PUMPKIN, false);
      else if (biome === 'forest' && roll > 0.9985) put(wx, h + 1, wz, BLK.MELON, false);
    }
  }
  return data;
}

export function findSpawn(seed, mode) {
  if (mode === 'creative') return { x: WORLD_W / 2 + 0.5, y: 6, z: WORLD_W / 2 + 0.5 };
  let best = null, bestScore = 1e9;
  for (let r = 0; r < 400; r += 8) {
    for (let a = 0; a < 16; a++) {
      const x = Math.round(WORLD_W / 2 + Math.cos(a / 16 * Math.PI * 2) * r);
      const z = Math.round(WORLD_W / 2 + Math.sin(a / 16 * Math.PI * 2) * r);
      const h = heightAt(seed, x, z);
      const biome = biomeAt(seed, x, z, h);
      if (h > SEA + 1 && h < 78 && (biome === 'plains' || biome === 'forest')) {
        const score = r + Math.abs(h - 58);
        if (score < bestScore) { bestScore = score; best = { x: x + 0.5, y: h + 2, z: z + 0.5 }; }
      }
    }
    if (best && r > 64) break;
  }
  return best || { x: WORLD_W / 2 + 0.5, y: 80, z: WORLD_W / 2 + 0.5 };
}
