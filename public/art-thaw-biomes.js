// The Thaw's three biomes, drawn in code like the rest: the ground of the Sunk Marches, the Provident Deck and the
// Hearthvein Rift, what moves on each (the tide, the belts, the crystals' warmth), two Eclipses' weather and each
// biome's air. art.js binds its colours and primitives here once (bindThawBiomes) and spreads createThawBiomeArt's
// painters into its own. Map features are in world units, as maps.js makes them; everything painted is in art pixels.
import { WORLD, ARENA, clamp, inArena } from './sim.js';

let INK, STEEL, GOLD, ALARM, HOT, WHITE, PX, lit, hash, scatterX, scatterY, wrap;
/** art.js hands over its colours and drawing primitives as it loads. Nothing here may run before this. */
export function bindThawBiomes(kit) {
  ({ INK, STEEL, GOLD, ALARM, HOT, WHITE, PX, lit, hash, scatterX, scatterY, wrap } = kit);
}

const TAU = Math.PI * 2;
const rand = (x, y) => (hash(x, y) * 2) % 1; // art.js's hash stops at a half; this one runs the whole way from 0 to 1
const MUD = '#83775f', WRACK = '#4d6a3a', KELP = '#7f9a45', TIDE = '#2f6470', SHALLOW = '#5fa3a3', FOAM = '#eef8f4', ROCK = '#6f7580', DRIFT = '#b9a98a', MOSS = '#6d8c4b';
const BRASS = '#c4934a', IRON = '#39415a', CAUTION = '#e8b93c', WOOD = '#8f6539', PALE = '#fff4b8';
const AMBER = '#ffb454', ROSE = '#e8808a', PLUM = '#7a3558', ROOT = '#7d5a41', BUD = '#ffb3cb', LAVA = '#ff6a2a', SLAG = '#8a2f3a';

export const THAW_MAP_IDS = ['marches', 'barge', 'hearthvein'];
/** What each biome strews over the whole ground between its features. paintThawTerrain lays these itself. */
export const THAW_BIOME_SPECKS = { marches: ['#dcd3ae', KELP, '#5d6656'], barge: ['#c3ccdb', '#5a647c', BRASS], hearthvein: [AMBER, '#8b7896', ROSE] };

let veins = new WeakMap(); // a root fissure: its branches, which the ground and the sparks both follow
/** Empty every cache this file keeps of its own. */
export function clearThawBiomes() { veins = new WeakMap(); }

// ------------------------------------------------------------------------------------------------ shapes at any angle

/** An oriented rectangle in art pixels: u runs along its length (half L), v across it (half V). One with no angle of its own lies along its lane, as a Ruin's bridge does. */
function frame(p) {
  const a = p.angle ?? Math.atan2(p.y - ARENA.y, p.x - ARENA.x);
  return { cx: p.x * PX, cy: p.y * PX, ca: Math.cos(a), sa: Math.sin(a), L: (p.length * PX) / 2, V: (p.width * PX) / 2 };
}
const row = [0, 0]; // where span leaves its answer, so that a frame of animation allocates nothing for it
/** The whole pixels of row y whose centres lie in f's part from (u0, v0) to (u1, v1): from row[0] up to, not including, row[1]. */
function span(f, y, u0, u1, v0, v1) {
  const dy = y + 0.5 - f.cy;
  let lo = -Infinity, hi = Infinity;
  const cut = (slope, at, from, to) => { // from <= slope * dx + at < to
    if (Math.abs(slope) < 1e-6) { if (at < from || at >= to) hi = -Infinity; return; }
    const a = (from - at) / slope, b = (to - at) / slope;
    lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
  };
  cut(f.ca, dy * f.sa, u0, u1); cut(-f.sa, dy * f.ca, v0, v1);
  row[0] = Math.ceil(f.cx + lo - 0.5); row[1] = Math.ceil(f.cx + hi - 0.5);
  return row[1] > row[0];
}
/** Fill that part of f, dropped by `down` pixels. Neighbouring parts meet with no gap and no overlap at any angle. */
function slab(s, f, u0, u1, v0, v1, col, down = 0) {
  const us = f.sa > 0 ? [u0, u1] : [u1, u0], vs = f.ca > 0 ? [v0, v1] : [v1, v0];
  const top = Math.floor(f.cy + us[0] * f.sa + vs[0] * f.ca), foot = Math.ceil(f.cy + us[1] * f.sa + vs[1] * f.ca);
  for (let y = top; y <= foot; y++) if (span(f, y, u0, u1, v0, v1)) s.R(row[0], y + down, row[1] - row[0], 1, col);
}
const atX = (f, u, v) => f.cx + u * f.ca - v * f.sa, atY = (f, u, v) => f.cy + u * f.sa + v * f.ca;
const within = (f, x, y, pad = 0) => Math.abs((x - f.cx) * f.ca + (y - f.cy) * f.sa) < f.L + pad && Math.abs((y - f.cy) * f.ca - (x - f.cx) * f.sa) < f.V + pad;

/** A tidal flat's ragged edge: how far row j of it reaches past a true circle, side -1 or 1. Its mud and its water share it. */
const ragged = (p, j, side) => Math.sin(j / 9 + p.x + side) * 1.8 + Math.sin(j / 4 + p.y * 2 - side) * 1.1;

/** A standing crystal, its foot at (x, y): a lit face, a dark face and a ridge between them. tones: light, middle, dark, rim. */
function shard(s, x, y, w, h, lean, tones) {
  for (let j = 0; j < h; j++) {
    const u = j / h, half = Math.max(0.5, (w / 2) * (u < 0.62 ? 0.8 + u * 0.32 : (1 - u) / 0.38)), mid = Math.round(x + lean * u);
    const left = Math.round(half), right = Math.max(1, Math.round(half * 0.8));
    s.R(mid - left - 1, y - j, left + right + 2, 1, tones[3]);
    s.R(mid - left, y - j, left, 1, u > 0.75 ? tones[1] : tones[0]); s.R(mid, y - j, right, 1, tones[2]); s.R(mid, y - j, 1, 1, tones[1]);
  }
  s.R(x + lean, y - h, 1, 1, WHITE); s.R(x + lean * 0.5 - w * 0.2, y - h * 0.55, 1, Math.max(1, Math.round(h * 0.2)), WHITE);
}
const CRYSTAL = ['#f7a878', '#ffe2b4', '#c2546c', PLUM], GLASS = ['#b9a6cf', '#8f7bab', '#54456f', '#2a2038'];

/** Five petals round a gold heart. */
function bloom(s, x, y, col = BUD) { s.R(x - 1, y - 1, 3, 3, col); s.R(x, y - 2, 1, 1, lit(col, 0.5)); s.R(x - 2, y, 1, 1, col); s.R(x + 2, y, 1, 1, lit(col, -0.25)); s.R(x, y, 1, 1, GOLD); }

// ------------------------------------------------------------------------------------------------ the whole ground

const bytes = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const tones = (...list) => list.map(bytes);

/**
 * Repaint the mood's ground pixel by pixel, leaving each hearth and the Core's dais as they are and fading into them.
 * shade(i, j, out, lum) gives a pixel's colour, or nothing to leave it. out: how far it lies outside the arena, less
 * than 0 within. lum: how bright the ground was there, 0 to 1, so the mood's drifts and hollows show through.
 */
function regrade(x, map, shade) {
  const w = WORLD.w * PX, h = WORLD.h * PX, img = x.getImageData(0, 0, w, h), d = img.data, mx = ARENA.x * PX, my = ARENA.y * PX, R = ARENA.r * PX;
  const keep = (map.safeZones ?? []).map((z) => ({ x: Math.round(z.x * PX), y: Math.round(z.y * PX), flat: z.kind === 'core' ? 1 : 1.25, r: z.kind === 'core' ? 31 : 33, fade: z.kind === 'core' ? 5 : 20 }));
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k += 4) {
    let left = false;
    for (const z of keep) {
      const dx = i - z.x, dy = (j - z.y) * z.flat;
      if (dx > 60 || dx < -60 || dy > 60 || dy < -60) continue;
      const far = Math.sqrt(dx * dx + dy * dy) - z.r;
      if (far < 0 || rand(i, j) > 0.15 + far / z.fade) left = true;
    }
    if (left) continue;
    const col = shade(i, j, Math.sqrt((i - mx) ** 2 + (j - my) ** 2) - R, (d[k] + d[k + 1] + d[k + 2]) / 765);
    if (col) { d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; }
  }
  x.putImageData(img, 0, 0);
}

function specks(s, map) {
  const list = THAW_BIOME_SPECKS[map.id], safe = map.safeZones ?? [];
  for (let k = 0; k < 900; k++) {
    const wx = scatterX(k + 31) * WORLD.w, wy = scatterY(k + 31) * WORLD.h;
    if (inArena(wx, wy, 40) && !safe.some((z) => Math.hypot(wx - z.x, wy - z.y) < z.r)) s.R(wx * PX, wy * PX, k % 5 ? 1 : 2, 1, list[k % list.length]);
  }
}

/** The Marches: silt in bands the tides left, wetter and darker towards the sea, which stays as it was. */
function siltGround(x, map) {
  const silt = tones('#7f806a', '#949077', '#a69f82', '#b8ae8c', '#cdc29c'), wet = tones('#666c60', '#787a69');
  regrade(x, map, (i, j, out, lum) => {
    if (out > -7) return null;
    if (out > -46 && rand(i >> 1, j) < (out + 46) / 40) return wet[rand(i >> 2, j) < 0.3 ? 1 : 0];
    const t = clamp((lum - 0.46) * 11, 0, 4), k = Math.round(t);
    return silt[Math.max(0, Math.min(4, k) - (Math.sin(i / 37 + j / 53) + Math.sin(i / 19 - j / 31) > 0.5 && Math.sin(j * 0.75 + Math.sin(i / 17) * 2 + Math.sin(i / 41 + j / 40) * 4) > 0.8 ? 1 : 0))];
  });
}

/** What grows and gathers on the silt: tussocks of marsh grass, and thin wet places that hold the sky. */
function paintMarsh(x, s, map) {
  const wide = [...(map.tidalFlats ?? []), ...(map.viaducts ?? []), ...(map.safeZones ?? [])];
  for (let k = 0; k < 230; k++) {
    const wx = scatterX(k + 200) * WORLD.w, wy = scatterY(k + 200) * WORLD.h, cx = Math.round(wx * PX), cy = Math.round(wy * PX);
    if (!inArena(wx, wy, 50) || wide.some((p) => Math.hypot(wx - p.x, wy - p.y) < p.r + 24)) continue;
    if (k % 4 === 0) { const w = 9 + (k % 5) * 3; s.E(cx, cy, w, 3.5, '#7f806a'); s.E(cx + 1, cy + 0.5, w - 2, 2.4, '#93a39a'); s.R(cx - w / 2, cy - 1, 6, 1, '#c5d2c6'); s.R(cx + 2, cy + 1, 4, 1, '#b0c0b4'); continue; }
    s.E(cx, cy + 1, 6, 2, '#7a7c66');
    for (let b = -3; b <= 3; b++) { const tall = 3 + Math.floor(rand(k, b + 9) * 4) - Math.floor(Math.abs(b) / 2), col = (b + k) % 3 ? '#6f7a48' : '#8f9656'; s.R(cx + b, cy - tall + 2, 1, tall, col); s.R(cx + b + Math.sign(b), cy - tall + 1, 1, 1, k % 3 ? '#b9b576' : col); }
  }
}

/** The Deck: iron plates, riveted, inside a brass-trimmed gunwale; past it the hull's side, and then cloud a long way down. */
function deckGround(x, map) {
  const plate = tones('#77839b', '#808ca3', '#8995ab', '#929eb3'), seam = bytes('#4c566f'), edge = bytes('#aab5c6'), under = bytes('#667189'), mesh = tones('#454e67', '#6d788f'), rivet = bytes('#c5cedb');
  const brass = tones('#8a6233', BRASS, '#efcf8b'), wale = tones('#5a6580', '#a5b0c2'), hull = tones('#2b3148', '#363e58', '#454e6a'), port = bytes('#ffc566');
  const sky = tones('#33426b', '#41527e', '#566995', '#7486ae', '#97a7c8', '#c3cfe3');
  const soft = (v) => v * v * (3 - 2 * v);
  const puff = (i, j, n) => {
    const gx = Math.floor(i / n), gy = Math.floor(j / n), fx = soft(i / n - gx), fy = soft(j / n - gy), a = rand(gx + n, gy), b = rand(gx + n + 1, gy), c = rand(gx + n, gy + 1), e = rand(gx + n + 1, gy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + e) * fx * fy;
  };
  const cloud = (i, j) => puff(i, j * 1.7, 64) * 0.6 + puff(i, j * 1.7, 21) * 0.28 + puff(i, j * 1.7, 8) * 0.12;
  const mx = ARENA.x * PX, my = ARENA.y * PX, W = WORLD.w * PX, sofar = new Float32Array(W * WORLD.h * PX); // the cloud worked out so far, for the pixels below and right of it
  regrade(x, map, (i, j, out, lum) => {
    if (out > -11) {
      const side = (j - my) / (ARENA.r * PX), deep = 4 + Math.max(0, side) * 20; // more of the hull shows to the south
      const turn = wrap((Math.atan2(j - my, i - mx) / TAU) * 360, 1), slot = wrap((Math.atan2(j - my, i - mx) / TAU) * 120, 1);
      if (out < -8) return brass[out < -10 ? 0 : out < -9 ? 2 : 1];
      if (out < 0) return turn < 0.1 ? wale[0] : out < -6 ? wale[1] : out > -2 ? wale[0] : slot < 0.16 && out > -5 && out < -3 ? rivet : plate[2];
      if (out < deep) return deep > 14 && out > 6 && out < 10 && slot > 0.42 && slot < 0.6 ? port : hull[turn < 0.12 ? 0 : out < 2 ? 2 : out > deep - 2 ? 0 : 1];
      const n = (sofar[j * W + i] = cloud(i, j)), before = i > 2 && j > 3 ? sofar[(j - 4) * W + i - 3] : 0, face = before ? n - before : 0, dark = out < deep + 16 ? 1 : 0; // lit from the top left, and dim in the hull's shadow
      return sky[clamp(Math.floor((n - 0.34) * 11 + (rand(i, j) - 0.5) * 0.5) + (n > 0.45 ? (face > 0.012 ? 1 : face < -0.02 ? -1 : 0) : 0) - dark, 0, 5)];
    }
    const across = Math.floor(j / 32), bx = i + (across & 1) * 24, px = wrap(bx, 48), py = wrap(j, 32), id = rand(Math.floor(bx / 48) + 9, across + 5);
    if (px === 0 || py === 0) return seam;
    if (px === 1 || py === 1) return edge;
    if (px === 47 || py === 31) return under;
    if (((py === 4 || py === 27) && px % 8 === 4) || ((px === 4 || px === 44) && py % 8 === 4)) return rivet;
    if (((py === 5 || py === 28) && px % 8 === 4) || ((px === 4 || px === 44) && py % 8 === 5)) return seam;
    if (id < 0.08 && px > 9 && px < 39 && py > 8 && py < 24) return mesh[px === 10 || py === 9 || (px % 4 < 2) !== (py % 4 < 2) ? 1 : 0]; // a grating
    const t = Math.floor(id * 2.99) + (lum > 0.84 ? 1 : 0); // the mood's drifts are where boots have worn it bright
    if (id > 0.8 && px > 7 && px < 41 && py > 7 && py < 25 && (px + py * 2) % 8 === 0 && py % 2) return edge; // tread plate
    return rand(i >> 3, j) < 0.02 ? under : plate[t];
  });
}

/** The Rift: slabs of obsidian, each lit along its top left, some of the cracks between them alight; a glowing lip, and the dark beyond. */
function riftGround(x, map) {
  const N = 30, cols = Math.ceil((WORLD.w * PX) / N) + 3, rows = Math.ceil((WORLD.h * PX) / N) + 3, ptX = new Float32Array(cols * rows), ptY = new Float32Array(cols * rows);
  for (let b = 0; b < rows; b++) for (let a = 0; a < cols; a++) { ptX[b * cols + a] = (a - 1 + rand(a, b + 70)) * N; ptY[b * cols + a] = (b - 1 + rand(a + 70, b)) * N; }
  const side = ptX.map((px, k) => (Math.sin(px / 83 + Math.sin(ptY[k] / 61) * 1.7) + Math.sin(ptY[k] / 97 - px / 140) > 0.55 ? 1 : 0)); // the glow runs only between two of these broad patches, so it makes long seams
  const glass = tones('#41374f', '#4a3f5a', '#534764', '#5d5070', '#6b5d7f'), crack = bytes('#2c2438'), gleam = bytes('#a394b8'), hot = bytes(AMBER), warm = bytes('#85505a');
  const lip = tones(PALE, AMBER, LAVA, SLAG), abyss = tones('#241b33', '#2e2340', '#3a2b4e');
  regrade(x, map, (i, j, out, lum) => { // gap: twice the distance to the crack
    const gx = Math.floor(i / N) + 1, gy = Math.floor(j / N) + 1;
    let f1 = 1e9, f2 = 1e9, id1 = 0, id2 = 0;
    for (let b = gy - 1; b <= gy + 1; b++) for (let a = gx - 1; a <= gx + 1; a++) {
      const id = b * cols + a, dx = i - ptX[id], dy = j - ptY[id], far = dx * dx + dy * dy;
      if (far < f1) { f2 = f1; id2 = id1; f1 = far; id1 = id; } else if (far < f2) { f2 = far; id2 = id; }
    }
    const gap = (f2 - f1) / (Math.sqrt((ptX[id1] - ptX[id2]) ** 2 + (ptY[id1] - ptY[id2]) ** 2) || 1), lightUp = gap < 4 && side[id1] !== side[id2] && rand(Math.min(id1, id2), Math.max(id1, id2)) < 0.8;
    if (out > -4) {
      if (out < 0) return crack;
      if (out < 13) return lip[Math.min(3, Math.floor(out / 3 + rand(i, j)))];
      return out < 30 && rand(i, j) < (30 - out) / 40 ? lip[3] : gap < 1.5 && lightUp ? lip[3] : abyss[Math.floor(rand(id1, 3) * 2.99)];
    }
    if (gap < 1.5) return lightUp ? hot : crack;
    if (lightUp && gap < 4) return warm;
    const lean = i - ptX[id1] + (j - ptY[id1]) * 1.4, t = 1 + Math.floor(rand(id1, 8) * 2) + (lean < -11 ? 1 : lean > 13 ? -1 : 0) + (lum > 0.82 ? 1 : 0);
    if (gap < 3.4 && lean < -9) return gleam;
    return glass[clamp(t, 0, 4)];
  });
}

// ------------------------------------------------------------------------------------------------ the Sunk Marches

/** A flat, lying a step below the silt: mud in ripples, a creek winding through, a wet sheen, and wrack along its edge. */
function paintFlat(x, s, p) {
  const cx = Math.round(p.x * PX), cy = Math.round(p.y * PX), R = p.r * PX, dark = lit(MUD, -0.3), crest = lit(MUD, 0.24), sheen = '#a9bcb2';
  for (let j = Math.ceil(-R); j <= R; j++) {
    const half = Math.sqrt(Math.max(0, R * R - j * j)), x0 = Math.round(-half - ragged(p, j, -1)), x1 = Math.round(half + ragged(p, j, 1));
    if (x1 <= x0) continue;
    s.R(cx + x0, cy + j, x1 - x0, 1, MUD);
    for (let i = x0; i < x1; i += 2) {
      const wave = Math.sin(j * 1.05 + Math.sin(i / 11 + p.x) * 2.2 + Math.sin(i / 27 + j / 19) * 2);
      if (wave > 0.62) s.R(cx + i, cy + j, 2, 1, Math.hypot(i + R * 0.2, j + R * 0.15) < R * 0.55 && rand(i >> 2, j) < 0.6 ? sheen : crest);
      else if (wave < -0.72) s.R(cx + i, cy + j, 2, 1, dark);
    }
    s.R(cx + x0, cy + j, j < 0 ? 4 : 2, 1, '#51503f'); s.R(cx + x1 - 2, cy + j, 2, 1, j > 0 ? '#c9bf9c' : dark); // the step down, in shadow to the north west and lit to the south east
  }
  for (let k = -1; k <= 1; k++) { // the creek and two feeders
    let a = rand(Math.round(p.x), k + 3) * TAU, px = cx, py = cy;
    for (let d = 0; d < R * (k ? 0.7 : 0.85); d++) {
      a += (rand(d, Math.round(p.y) + k) - 0.5) * 0.55; px += Math.cos(a); py += Math.sin(a) * 0.8;
      if (Math.hypot(px - cx, py - cy) > R - 5) break;
      const w = d < R * 0.4 ? 3 : 2; s.R(px - 1, py - 1, w, 1, dark); s.R(px - 1, py, w, 2, '#4f6f70'); if (d % 5 < 2) s.R(px, py, 1, 1, '#b8d4cc');
    }
  }
  for (let k = 0; k < R * 0.9; k++) { // wrack thrown up round the edge: dark straps, a lighter one over, a bubble of air
    const a = scatterX(k + p.x) * TAU, far = R - 1 - scatterY(k) * 5, wx = cx + Math.cos(a) * far, wy = cy + Math.sin(a) * far;
    s.R(wx - 1, wy, 3 + (k % 3), 1, WRACK); s.R(wx, wy - 1, 2, 1, k % 2 ? KELP : WRACK); if (k % 4 === 0) s.R(wx + 2, wy - 1, 1, 1, '#c5cf7a');
  }
  for (let k = 0; k < R * 0.4; k++) { const a = scatterX(k + 40) * TAU, far = Math.sqrt(scatterY(k + 40)) * (R - 8), wx = cx + Math.cos(a) * far, wy = cy + Math.sin(a) * far; s.R(wx, wy, 1, 1, k % 3 ? '#e6dcc0' : ROSE); s.R(wx, wy + 1, 1, 1, dark); } // shells and worm casts
}

/** A viaduct: a causeway of worn setts between parapets, standing on arches, with a lamp in a niche every so often. It stays above the tide. */
function paintViaduct(x, s, p) {
  const f = frame(p), { L, V } = f, stone = '#9a9b98', high = 8, south = f.ca >= 0 ? 1 : -1;
  x.globalAlpha = 0.26; slab(s, f, -L, L, -V, V, '#141a33', high + 5); x.globalAlpha = 1;
  for (let d = high; d > 0; d--) slab(s, f, -L, L, -V, V, lit(stone, d > high - 2 ? -0.62 : -0.42), d);
  if (Math.abs(f.ca) > 0.3) for (let u = -L + 9; u < L - 6; u += 17) { // arches in the side that faces us
    const ax = Math.round(atX(f, u, V * south)), ay = Math.round(atY(f, u, V * south));
    s.R(ax - 3, ay + 2, 7, 1, lit(stone, -0.1)); s.R(ax - 2, ay + 3, 5, 5, '#232a3c'); s.R(ax, ay + 2, 1, 1, lit(stone, 0.3));
  }
  else for (const v of [-V / 2, V / 2]) { const ax = Math.round(atX(f, L * Math.sign(f.sa), v)), ay = Math.round(atY(f, L * Math.sign(f.sa), v)); s.R(ax - 5, ay + 2, 11, 1, lit(stone, -0.1)); s.R(ax - 4, ay + 3, 9, 6, '#232a3c'); } // or two in the end, when it runs up the view
  slab(s, f, -L, L, -V, V, lit(stone, -0.38));
  for (let n = 0, u = -L; u < L; n++, u += 8) for (let v = -V + 4 - (n & 1) * 3, m = 0; v < V - 4; v += 6, m++) { // setts, laid like bricks
    const r = rand(n + Math.round(p.x), m), a = Math.max(-V + 4, v), b = Math.min(V - 4, v + 5), e = Math.min(L, u + 7), col = r < 0.1 ? '#838b74' : lit(stone, r < 0.45 ? 0.08 : r < 0.75 ? 0.2 : -0.08);
    if (b - a < 1) continue;
    slab(s, f, u, e, a, b, lit(col, 0.28)); slab(s, f, u + 1, e, a + 1, b, col);
  }
  for (const side of [-1, 1]) { // parapets: a dark foot inside, a bevelled coping, its joints, moss
    const at = (a, b) => (side < 0 ? [-V + a, -V + b] : [V - b, V - a]);
    slab(s, f, -L, L, ...at(4, 6), lit(stone, -0.55)); slab(s, f, -L, L, ...at(0, 4), lit(stone, side === south ? 0.05 : 0.3)); slab(s, f, -L, L, ...at(1, 3), lit(stone, side === south ? 0.35 : 0.55));
    for (let u = -L + 10; u < L; u += 12) slab(s, f, u, u + 1.2, ...at(0, 4), lit(stone, -0.45));
    for (let k = 0; k < L / 5; k++) { const u = (scatterX(k + p.y + side) * 2 - 1) * L, mx = atX(f, u, side * (V - 2)), my = atY(f, u, side * (V - 2)); s.R(mx - 1, my, 3, 2, MOSS); s.R(mx, my - 1, 1, 1, KELP); }
  }
  for (const end of [-1, 1]) for (let k = 0; k < 3; k++) { const u = end * (L - 2 - k * 3); slab(s, f, u - 1, u + 1, -V + 5, V - 5, lit(stone, k % 2 ? -0.25 : 0.42)); } // worn steps at each end
  const lamps = Math.max(1, Math.round((L * 2) / 60));
  for (let k = 0; k < lamps; k++) for (const side of [-1, 1]) {
    const u = -L + ((k + 0.5) * 2 * L) / lamps, lx = Math.round(atX(f, u, side * (V - 2))), ly = Math.round(atY(f, u, side * (V - 2))) + (side === south || Math.abs(f.ca) < 0.3 ? 0 : 5); // clear of the water behind it
    x.globalAlpha = 0.13; s.E(lx, ly, 13, 10, AMBER); s.E(lx, ly, 8, 6, GOLD); x.globalAlpha = 1;
    s.R(lx - 3, ly - 7, 7, 10, INK); s.R(lx - 2, ly - 6, 5, 8, lit(stone, 0.1)); s.R(lx - 2, ly - 6, 5, 1, lit(stone, 0.5)); s.R(lx - 1, ly - 4, 3, 5, '#4a2f22'); s.R(lx - 1, ly - 3, 3, 3, HOT); s.R(lx, ly - 3, 1, 3, PALE);
  }
}

// ------------------------------------------------------------------------------------------------ the Provident Deck

/** Lane lines stencilled from the Core to each hearth, worn by boots, and the inspection hatches between them. */
function paintMarkings(x, s, map) {
  const safe = map.safeZones ?? [], paint = '#e4e8ee';
  x.globalAlpha = 0.5;
  for (const z of safe) {
    if (z.kind === 'core') continue;
    const dist = Math.hypot(z.x - ARENA.x, z.y - ARENA.y) * PX, f = { cx: ARENA.x * PX, cy: ARENA.y * PX, ca: ((z.x - ARENA.x) * PX) / dist, sa: ((z.y - ARENA.y) * PX) / dist };
    for (let u = 100; u < dist - 126; u += 26) {
      for (const side of [-1, 1]) slab(s, f, u, u + 16, side * 30 - 1.5, side * 30 + 1.5, paint);
      if (Math.round(u / 26) % 4 === 0) for (let q = 0; q < 9; q++) for (const side of [-1, 1]) s.R(atX(f, u + 8 - q, side * q) - 1, atY(f, u + 8 - q, side * q) - 1, 3, 2, CAUTION); // an arrow out from the Core
    }
  }
  x.globalAlpha = 1;
  const busy = [...(map.conveyors ?? []), ...(map.cranePads ?? []), ...(map.props ?? [])];
  for (let k = 0; k < 46; k++) {
    const wx = scatterX(k + 3) * WORLD.w, wy = scatterY(k + 3) * WORLD.h;
    if (inArena(wx, wy, 90) && !safe.some((z) => Math.hypot(wx - z.x, wy - z.y) < z.r + 30) && !busy.some((o) => Math.hypot(wx - o.x, wy - o.y) < (o.r ?? 0) + 40)) paintHatch(s, wx * PX, wy * PX);
  }
}

function paintHatch(s, hx, hy) {
  s.E(hx + 1, hy + 1, 10, 9, '#4c566f'); s.E(hx, hy, 10, 9, lit(BRASS, -0.45)); s.E(hx - 0.5, hy - 0.5, 9, 8, lit(BRASS, 0.35)); s.E(hx, hy, 8, 7, BRASS); s.E(hx, hy, 6, 5, lit(BRASS, -0.35)); s.E(hx + 0.5, hy + 0.5, 5, 4, lit(BRASS, -0.12));
  for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; s.R(hx + Math.cos(a) * 7, hy + Math.sin(a) * 6, 1, 1, PALE); }
  s.R(hx - 3, hy, 7, 1, INK); s.R(hx, hy - 3, 1, 7, INK); s.R(hx - 1, hy - 1, 3, 3, lit(BRASS, 0.5)); s.R(hx, hy, 1, 1, INK); s.R(hx - 5, hy - 5, 3, 1, WHITE);
}

/** A belt's bed: a steel kerb round a sunken track of rollers, hazard stripes at both ends. conveyorOverlay runs the tread over it. */
function paintConveyor(x, s, p) {
  const f = frame(p), { L, V } = f;
  slab(s, f, -L - 3, L + 3, -V - 3, V + 3, '#4c566f', 2); slab(s, f, -L - 3, L + 3, -V - 3, V + 3, lit(STEEL, -0.35)); slab(s, f, -L - 2, L + 2, -V - 2, V + 2, lit(STEEL, 0.4)); slab(s, f, -L - 1, L + 1, -V - 1, V + 1, INK);
  slab(s, f, -L, L, -V, V, '#262c40');
  for (let u = -L; u < L; u += 6) { const e = Math.min(L, u + 4); slab(s, f, u, e, -V + 3, V - 3, '#4a546e'); slab(s, f, u + 1, Math.min(L, u + 2.2), -V + 3, V - 3, '#8f9bb1'); }
  for (const side of [-1, 1]) for (let u = -L + 4; u < L; u += 12) { const bx = atX(f, u, side * (V - 1.5)), by = atY(f, u, side * (V - 1.5)); s.R(bx - 1, by - 1, 2, 2, STEEL); s.R(bx - 1, by - 1, 1, 1, WHITE); }
  for (const end of [-1, 1]) for (let v = -V, k = 0; v < V; v += 5, k++) slab(s, f, end < 0 ? -L : L - 5, end < 0 ? -L + 5 : L, v, Math.min(V, v + 5), k % 2 ? INK : CAUTION);
}

/** A crane's pad: a ring of caution stripes round a sunken plate, and the bullseye a crate comes down on. */
function paintCranePad(x, s, p) {
  const cx = Math.round(p.x * PX), cy = Math.round(p.y * PX), R = p.r * PX;
  s.E(cx + 1, cy + 2, R + 2, R + 2, '#4c566f'); s.E(cx, cy, R + 2, R + 2, INK); s.E(cx - 0.5, cy - 0.5, R + 1, R + 1, lit(STEEL, 0.4));
  for (let j = Math.ceil(-R); j <= R; j++) for (let i = Math.ceil(-R); i <= R; i++) {
    const far = Math.hypot(i, j);
    if (far > R) continue;
    if (far > R - 8) { const on = wrap(i + j, 14) < 7; s.R(cx + i, cy + j, 1, 1, far > R - 1 || far < R - 7 ? INK : on ? (rand(i >> 1, j) < 0.06 ? BRASS : far > R - 3 && i + j < 0 ? lit(CAUTION, 0.4) : CAUTION) : '#2b3044'); }
    else s.R(cx + i, cy + j, 1, 1, far > R - 10 ? (i + j < 0 ? '#3c4560' : '#97a3b8') : wrap(i, 6) === 0 && wrap(j, 6) === 3 ? '#8995ab' : '#646f88');
  }
  const band = (r, w, col) => { for (let k = 0, n = Math.round(TAU * r * 1.5); k < n; k++) s.R(cx + Math.cos((k / n) * TAU) * r - w / 2, cy + Math.sin((k / n) * TAU) * r - w / 2, w, w, col); };
  band(R * 0.52, 3, INK); band(R * 0.52, 2, WHITE); s.E(cx, cy, R * 0.26 + 1, R * 0.26 + 1, INK); s.E(cx, cy, R * 0.26, R * 0.26, ALARM); s.E(cx - 0.5, cy - 0.5, R * 0.13, R * 0.13, WHITE);
  for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU; for (let d = R * 0.36; d < R * 0.68; d++) s.R(cx + Math.cos(a) * d - 1, cy + Math.sin(a) * d - 1, 2, 2, WHITE); const bx = cx + Math.cos(a + 0.785) * (R - 14), by = cy + Math.sin(a + 0.785) * (R - 14); s.R(bx - 1, by - 1, 3, 3, INK); s.R(bx - 1, by - 1, 2, 2, STEEL); s.R(bx - 1, by - 1, 1, 1, WHITE); }
}

// ------------------------------------------------------------------------------------------------ the Hearthvein Rift

/** A crystal vein: glass split open round a cluster of rose and amber spires, their warmth lying on the ground about them. */
function paintCrystal(x, s, p) {
  const cx = Math.round(p.x * PX), cy = Math.round(p.y * PX), R = p.r * PX;
  for (const [far, a] of [[1.5, 0.08], [1.15, 0.1], [0.8, 0.13]]) { x.globalAlpha = a; s.E(cx, cy, R * far, R * far * 0.85, AMBER); }
  x.globalAlpha = 1;
  for (let k = 0; k < 9; k++) { // cracks running out from the foot of it
    let a = (k / 9) * TAU + rand(k, Math.round(p.x)) * 0.5, px = cx, py = cy;
    for (let d = 0; d < R * 1.05; d++) { a += (rand(k * 31 + d, Math.round(p.y)) - 0.5) * 0.4; px += Math.cos(a); py += Math.sin(a) * 0.85; s.R(px, py, d < R * 0.6 ? 2 : 1, 1, d < R * 0.7 ? AMBER : SLAG); }
  }
  s.E(cx + 2, cy + 3, R * 0.72, R * 0.42, '#241b33'); s.E(cx, cy + 1, R * 0.62, R * 0.36, PLUM); s.E(cx, cy, R * 0.52, R * 0.28, '#b8566a');
  const n = 7;
  for (let k = 0; k < n; k++) { // the farthest first; the tallest in the middle
    const u = k / (n - 1), off = (((k * 3) % n) / (n - 1) - 0.5) * R * 0.95, near = 1 - Math.min(1, Math.abs(off) / (R * 0.5));
    shard(s, Math.round(cx + off), Math.round(cy - R * 0.2 + u * R * 0.48), Math.max(4, Math.round(R * (0.3 + near * 0.14))), Math.max(6, Math.round(R * (0.38 + near * 0.72) * (1 - u * 0.35))), off * 0.35, k % 3 === 1 ? ['#f0b04e', '#ffe9a8', '#b8683a', '#6b3a34'] : CRYSTAL);
  }
  for (let k = 0; k < 10; k++) { const a = scatterX(k + p.y) * TAU, far = R * (0.7 + 0.3 * scatterY(k)), bx = cx + Math.cos(a) * far, by = cy + Math.sin(a) * far * 0.8; s.R(bx, by, 2, 2, '#cf6679'); s.R(bx, by, 1, 1, '#ffe9c8'); } // splinters
}

/** A fissure's branches, each a list of [x, y] from its middle out: worked out once and kept by the fissure itself. */
function branches(p) {
  let list = veins.get(p);
  if (list) return list;
  const cx = p.x * PX, cy = p.y * PX, R = p.r * PX;
  list = [];
  for (let k = 0; k < 6; k++) {
    let a = (k / 6) * TAU + rand(k, Math.round(p.x)) * 0.7, px = cx, py = cy;
    const path = [];
    for (let d = 0; d < R * (k % 2 ? 0.78 : 0.96); d++) { a += (rand(k * 17 + d, Math.round(p.y)) - 0.5) * 0.5; px += Math.cos(a); py += Math.sin(a); if (Math.hypot(px - cx, py - cy) > R - 2) break; path.push([px, py]); }
    list.push(path);
  }
  veins.set(p, list);
  return list;
}

/** A living fissure: pale gold light in split stone, pear roots grown through it, buds opening where they surface. */
function paintFissure(x, s, p) {
  const cx = Math.round(p.x * PX), cy = Math.round(p.y * PX), R = p.r * PX, paths = branches(p), bark = lit(ROOT, 0.3);
  for (const [far, a] of [[1, 0.09], [0.7, 0.1], [0.4, 0.12]]) { x.globalAlpha = a; s.E(cx, cy, R * far, R * far, '#ffe3a0'); }
  x.globalAlpha = 1;
  for (let k = 0, n = Math.round(R / 1.6); k < n; k++) { const a = (k / n) * TAU, bx = cx + Math.cos(a) * R, by = cy + Math.sin(a) * R; s.R(bx - 1, by, 3, 2, '#2c2438'); s.R(bx - 1, by - 1, 2 + (k % 2), 2, k % 3 ? '#a39279' : '#d9c79a'); } // stones mark how far it mends
  const trace = (ox, oy, w, col) => { for (const path of paths) path.forEach(([px, py], d) => { const ww = d > path.length * 0.7 ? Math.max(1, w - 2) : w; s.R(px - ww / 2 + ox, py - ww / 2 + oy, ww, ww, col); }); };
  trace(1, 1, 6, '#2c2438'); trace(0, 0, 5, '#b7a274'); trace(0, 0, 3, GOLD); trace(0, 0, 1, WHITE);
  s.E(cx, cy, 6, 5, '#b7a274'); s.E(cx, cy, 4, 3.4, GOLD); s.E(cx, cy, 2, 1.8, WHITE);
  for (let k = 0; k < 5; k++) { // roots, winding across the light
    const from = (k / 5) * TAU + p.y, sweep = 0.9 + rand(k, 5) * 0.9, r0 = R * (0.32 + 0.5 * rand(k, Math.round(p.x)));
    for (let d = 0, n = Math.round(r0 * sweep * 1.4); d < n; d++) { const u = d / n, a = from + u * sweep, r = r0 + Math.sin(u * 7 + k) * 3 + u * R * 0.12, rx = cx + Math.cos(a) * r, ry = cy + Math.sin(a) * r; if (r > R - 3) break; const w = u < 0.6 ? 3 : 2; s.R(rx - 1, ry, w, 3, '#33222b'); s.R(rx - 1, ry - 1, w, 2, ROOT); s.R(rx - 1, ry - 1, w - 1, 1, bark); if (d % 13 === 6) { s.R(rx + 1, ry - 3, 2, 1, KELP); s.R(rx, ry - 2, 1, 1, MOSS); } }
  }
  for (let k = 0; k < 9; k++) { const path = paths[k % 6], at = path[Math.floor(path.length * (0.45 + 0.5 * scatterX(k)))]; if (at) bloom(s, Math.round(at[0]) + (k % 3) - 1, Math.round(at[1]) - 2, k % 3 ? BUD : '#fff0f4'); }
}

// ------------------------------------------------------------------------------------------------ the props

/** The small things each biome is strewn with. kind and variant come from the map. */
function paintProp(x, s, p) {
  const cx = Math.round(p.x * PX), cy = Math.round(p.y * PX), v = p.variant | 0;
  if (p.kind !== 'tidalPool' && p.kind !== 'rivetPlate') { x.globalAlpha = 0.26; s.E(cx + 2, cy + 2, 8, 3, '#141a33'); x.globalAlpha = 1; }
  switch (p.kind) {
    case 'barnacleRock':
      s.E(cx, cy - 2, 8 + (v % 2), 6, INK); s.ball(cx, cy - 3, 7 + (v % 2), 5, ROCK); s.R(cx - 6, cy + 1, 12, 1, WRACK); s.R(cx - 4, cy, 3, 1, KELP); s.R(cx + 2, cy, 4, 1, WRACK);
      for (let k = 0; k < 7; k++) { const bx = cx - 5 + Math.floor(scatterX(k + v) * 9), by = cy - 6 + Math.floor(scatterY(k + v) * 6); s.R(bx, by, 2, 2, '#e9e2cc'); s.R(bx + 1, by + 1, 1, 1, '#6b6455'); }
      break;
    case 'driftwood':
      s.R(cx - 10, cy - 3, 20, 5, INK); s.R(cx - 9, cy - 2, 18, 3, DRIFT); s.R(cx - 9, cy - 2, 18, 1, lit(DRIFT, 0.5)); s.R(cx - 5, cy, 9, 1, lit(DRIFT, -0.35)); s.R(cx + 1, cy - 1, 4, 1, lit(DRIFT, -0.3));
      for (let k = 0; k < 5; k++) s.R(cx + 1 + k, cy - 4 - k, 4, 4, INK);
      for (let k = 0; k < 5; k++) { s.R(cx + 2 + k, cy - 3 - k, 2, 2, DRIFT); s.R(cx + 2 + k, cy - 3 - k, 1, 1, lit(DRIFT, 0.5)); }
      s.R(cx - 10, cy - 2, 2, 3, lit(DRIFT, -0.2)); s.R(cx - 10, cy - 1, 1, 1, INK); if (v % 2) { s.R(cx - 5, cy - 3, 4, 1, KELP); s.R(cx - 4, cy - 2, 1, 4, WRACK); }
      break;
    case 'tidalPool':
      s.E(cx, cy, 11 + (v % 3), 7, '#5b574a'); s.E(cx + 0.5, cy + 0.5, 10 + (v % 3), 6, '#cbbf9d'); s.E(cx, cy, 9 + (v % 3), 5, TIDE); s.E(cx, cy + 1, 7 + (v % 3), 3, SHALLOW); s.R(cx - 5, cy - 3, 5, 1, FOAM); s.R(cx - 6, cy - 2, 2, 1, FOAM);
      s.R(cx + 2, cy, 3, 1, ROSE); s.R(cx + 3, cy - 1, 1, 3, ROSE); if (v % 2) s.R(cx - 3, cy + 1, 2, 1, KELP);
      break;
    case 'rivetPlate':
      s.R(cx - 9, cy - 6, 19, 13, '#4c566f'); s.R(cx - 9, cy - 7, 18, 13, lit(STEEL, 0.4)); s.R(cx - 8, cy - 6, 17, 12, lit(STEEL, v % 2 ? 0.05 : -0.12));
      for (const [i, j] of [[-7, -5], [6, -5], [-7, 3], [6, 3], [0, -5], [0, 3]]) { s.R(cx + i, cy + j, 2, 2, INK); s.R(cx + i, cy + j, 1, 1, WHITE); }
      for (let k = 0; k < 5; k++) s.R(cx - 4 + k * 2, cy - (k % 2), 1, 2, v > 1 ? CAUTION : lit(STEEL, -0.45));
      break;
    case 'cargoCrate': {
      const tint = v % 2 ? '#7a5e46' : WOOD;
      s.R(cx - 8, cy - 14, 17, 17, INK); s.R(cx - 7, cy - 13, 15, 6, lit(tint, 0.3)); s.R(cx - 7, cy - 13, 15, 1, lit(tint, 0.6)); s.R(cx - 7, cy - 7, 15, 9, tint);
      for (let k = 0; k < 3; k++) s.R(cx - 7, cy - 5 + k * 3, 15, 1, lit(tint, -0.35));
      s.R(cx - 5, cy - 13, 2, 15, lit(STEEL, -0.15)); s.R(cx + 4, cy - 13, 2, 15, lit(STEEL, -0.15)); s.R(cx - 5, cy - 13, 1, 15, lit(STEEL, 0.4)); s.R(cx + 4, cy - 13, 1, 15, lit(STEEL, 0.4));
      s.R(cx - 1, cy - 5, 4, 4, '#e4d9b8'); s.R(cx, cy - 4, 2, 2, v > 1 ? ALARM : IRON);
      break;
    }
    case 'mooringBollard':
      s.E(cx, cy, 8, 4, INK); s.E(cx, cy - 1, 7, 3, lit(IRON, 0.2)); s.R(cx - 4, cy - 10, 9, 10, INK); s.R(cx - 3, cy - 10, 7, 10, IRON); s.R(cx - 2, cy - 10, 1, 9, lit(IRON, 0.6)); s.E(cx + 0.5, cy - 11, 6, 3, INK); s.E(cx + 0.5, cy - 11.5, 5, 2.4, lit(IRON, 0.35)); s.R(cx - 2, cy - 13, 3, 1, WHITE);
      for (let k = 0; k < 3; k++) { s.R(cx - 4, cy - 7 + k * 2, 9, 2, k % 2 ? '#c9b07a' : '#a98d58'); s.R(cx - 2 + k, cy - 7 + k * 2, 1, 1, '#efe0b4'); } s.R(cx + 4, cy - 2, 5 + v, 2, '#a98d58');
      break;
    case 'glassSpire': shard(s, cx - 5, cy, 5, 10 + v, -2, GLASS); shard(s, cx + 5, cy + 1, 4, 8, 3, GLASS); shard(s, cx, cy + 1, 7, 18 + v * 2, 1, GLASS); s.R(cx - 2, cy, 5, 1, AMBER); break;
    case 'pearRoot':
      for (const [dir, tall] of [[-1, 6], [1, 5 + v]]) for (let k = 0; k < 11; k++) { const h = Math.round(Math.sin((k / 11) * Math.PI) * tall); s.R(cx + dir * k - 1, cy - h - 1, 3, 4, '#33222b'); s.R(cx + dir * k, cy - h, 2, 2, ROOT); s.R(cx + dir * k, cy - h, 1, 1, lit(ROOT, 0.4)); }
      s.R(cx - 1, cy - 9, 3, 10, '#33222b'); s.R(cx, cy - 8, 1, 8, ROOT); s.R(cx + 1, cy - 10, 3, 1, KELP); s.R(cx - 3, cy - 8, 2, 1, MOSS); bloom(s, cx, cy - 11); if (v % 2) bloom(s, cx - 7, cy - 6, '#fff0f4');
      break;
    case 'veinShard': x.globalAlpha = 0.16; s.E(cx, cy - 2, 12, 8, AMBER); x.globalAlpha = 1; shard(s, cx - 4, cy, 4, 8 + v, -3, CRYSTAL); shard(s, cx + 4, cy, 4, 7, 3, CRYSTAL); shard(s, cx, cy + 1, 5, 12 + v, 0, CRYSTAL); break;
    default: s.ball(cx, cy - 1, 4, 3, ROCK);
  }
}

/**
 * Paint a Thaw map over the mood's ground already on x: its ground, then its features, then its props. s: a pen on x.
 * Returns whether it knew the map; another is left as it was.
 */
export function paintThawTerrain(x, s, map) {
  const each = (key, paint) => { for (const p of map[key] ?? []) paint(x, s, p); };
  switch (map?.id) {
    case 'marches': siltGround(x, map); specks(s, map); paintMarsh(x, s, map); each('tidalFlats', paintFlat); each('viaducts', paintViaduct); break;
    case 'barge': deckGround(x, map); specks(s, map); paintMarkings(x, s, map); each('conveyors', paintConveyor); each('cranePads', paintCranePad); break;
    case 'hearthvein': riftGround(x, map); specks(s, map); each('rootFissures', paintFissure); break;
    default: return false;
  }
  for (const p of [...(map.props ?? [])].sort((a, b) => a.y - b.y)) paintProp(x, s, p);
  if (map.id === 'hearthvein') for (const p of [...(map.crystals ?? [])].sort((a, b) => a.y - b.y)) paintCrystal(x, s, p); // they stand up, so they go over what is behind them
  return true;
}

// ------------------------------------------------------------------------------------------------ what moves

/**
 * Painters for one canvas, made by createArt with its own helpers. The three overlays paint where the map's features
 * lie on the whole ground, so the caller moves the canvas by the camera first (translate(-ox, -oy)), as the ground is
 * drawn; they skip what that puts out of view. Weather and air cover the view and want no such move. t is in ms.
 */
export function createThawBiomeArt(kit) {
  const { g, S, ring, glow } = kit;
  /** Whether a thing r art pixels round the world point p is on the canvas as it is now moved. A context that cannot say shows everything. */
  function seen(p, r) {
    const m = g.getTransform?.(), w = g.canvas?.width, h = g.canvas?.height;
    if (!Number.isFinite(m?.e) || !(w > 0)) return true;
    const x = p.x * PX * m.a + m.e, y = p.y * PX * m.d + m.f, far = r * m.a;
    return x > -far && x < w + far && y > -far && y < h + far;
  }
  /** Row y from a to b in col, but for where a deck stands. */
  function wet(y, a, b, decks, col, k = 0) {
    for (; k < decks.length; k++) {
      const f = decks[k];
      if (!span(f, y, -f.L, f.L, -f.V, f.V) || row[0] >= b || row[1] <= a) continue;
      const from = row[0], to = row[1];
      if (a < from) wet(y, a, from, decks, col, k + 1);
      a = to;
    }
    if (b > a) S.R(a, y, b - a, 1, col);
  }
  const dry = (x, y, decks) => decks.some((f) => within(f, x, y));

  return {
    /** The Marches' tide, tideLevel 0 (out) to 1 (in): it fills each flat from the middle, foams along its edge and laps at the viaducts, which stay dry. */
    tideOverlay(map, tideLevel, t = 0) {
      if (map?.id !== 'marches' || !(tideLevel > 0)) return;
      const level = Math.min(1, tideLevel), pools = (map.tidalFlats ?? []).filter((p) => seen(p, p.r * PX + 6)), decks = (map.viaducts ?? []).map(frame);
      const reach = (p) => p.r * PX * (0.4 + 0.6 * level) + Math.sin(t / 900 + p.x) * 1.2;
      for (const p of pools) {
        const cx = Math.round(p.x * PX), cy = Math.round(p.y * PX), R = reach(p), near = decks.filter((f) => Math.hypot(f.cx - cx, f.cy - cy) < R + Math.hypot(f.L, f.V) + 4);
        for (const [part, col, a] of [[1, SHALLOW, 0.3 + 0.18 * level], [0.86, TIDE, 0.28 + 0.2 * level], [0.6, '#234c62', 0.18 + 0.22 * level]]) { // three depths, one over another
          const r = R * part;
          g.globalAlpha = a;
          for (let j = Math.ceil(-r); j <= r; j++) {
            const half = Math.sqrt(Math.max(0, r * r - j * j)), sway = Math.sin(t / 700 + j / 7) * (1.4 - part);
            wet(cy + j, Math.round(cx - half - ragged(p, j, -1) + sway), Math.round(cx + half + ragged(p, j, 1) + sway), near, col);
          }
        }
        for (let j = Math.ceil(-R) + 4; j < R - 3; j += 4) { // crests rolling across, broken and shimmering
          const half = Math.sqrt(R * R - j * j) - 5, bob = Math.round(Math.sin(t / 520 + j) * 1.2);
          for (let i = -half; i < half; i += 5) {
            const swell = Math.sin(i / 10 + j * 0.9 - t / 640) + Math.sin(i / 23 - j / 6 + t / 1100) * 0.6;
            if (swell < 0.8 || dry(cx + i, cy + j + bob, near)) continue;
            g.globalAlpha = swell > 1.3 ? 0.75 : 0.35; S.R(cx + i, cy + j + bob, swell > 1.2 ? 5 : 3, 1, swell > 1.3 ? FOAM : '#a6d8d2');
          }
        }
        for (let k = 0, n = Math.round(TAU * R); k < n; k++) { // whitecaps round the rim, and the line the last wave left inside them
          const a = (k / n) * TAU, j = Math.sin(a) * R, side = Math.cos(a) < 0 ? -1 : 1, lap = Math.sin(t / 430 + k / 6) + Math.sin(t / 710 - k / 13), x = cx + Math.cos(a) * R + side * ragged(p, Math.round(j), side), y = cy + j;
          if (dry(x, y, near)) continue;
          if (lap > -0.9) { g.globalAlpha = lap > 0.6 ? 0.95 : 0.6; S.R(x - 1, y, lap > 0.9 ? 3 : 2, lap > 1.3 ? 2 : 1, WHITE); }
          if (lap < 0.2 && k % 3 && R > 12) { const u = 1 - (5 + lap) / R; g.globalAlpha = 0.4; S.R(cx + (x - cx) * u, cy + j * u, 2, 1, FOAM); }
        }
      }
      for (const f of decks.filter((_, k) => seen(map.viaducts[k], Math.hypot(decks[k].L, decks[k].V) + 4))) for (const side of [-1, 1]) for (let u = -f.L; u < f.L; u += 1.5) { // surf along a viaduct's walls, wherever the water has reached them
        const lap = Math.sin(t / 380 + u / 5 + side) + Math.sin(t / 830 - u / 11), off = side * (f.V + 1.5 + lap), x = atX(f, u, off), y = atY(f, u, off);
        if (lap < -1 || !pools.some((p) => Math.hypot(x - p.x * PX, y - p.y * PX) < reach(p) - 1)) continue;
        g.globalAlpha = lap > 0.4 ? 0.9 : 0.5; S.R(x - 1, y - 1, lap > 1 ? 3 : 2, lap > 1 ? 2 : 1, WHITE);
      }
      g.globalAlpha = 1;
    },

    /** The Deck's belts running: tread bars at each belt's own speed (world units a second) along its angle, and lit chevrons that say which way. */
    conveyorOverlay(map, t = 0) {
      if (map?.id !== 'barge') return;
      for (const p of map.conveyors ?? []) {
        const f = frame(p), { L, V } = f, speed = p.speed ?? 0, dir = speed < 0 ? -1 : 1, run = (t / 1000) * speed * PX;
        if (!seen(p, Math.hypot(L, V) + 4)) continue;
        const bar = (from, to, col) => { const a = Math.max(-L + 5, from), b = Math.min(L - 5, to); if (b > a) slab(S, f, a, b, -V + 3, V - 3, col); };
        bar(-L, L, '#2d344a');
        for (let u = -L - 8 + wrap(run, 8); u < L; u += 8) { bar(u, u + 6, '#5d6881'); bar(u + (dir > 0 ? 4.6 : 0), u + (dir > 0 ? 6 : 1.4), '#a3afc3'); bar(u + (dir > 0 ? 0 : 4.6), u + (dir > 0 ? 1.4 : 6), '#434c64'); }
        const wing = Math.max(3, Math.round(V * 0.5));
        for (let u = -L - 28 + wrap(run, 28), k = 0; u < L; u += 28, k++) for (let pass = 0; pass < 3; pass++) for (let q = -wing; q <= wing; q++) { // a soft halo, the chevron, its bright edge
          const at = u - dir * Math.abs(q);
          if (Math.abs(at) > L - 8) continue;
          const x = atX(f, at, q), y = atY(f, at, q), size = [6, 3, 1][pass];
          g.globalAlpha = pass ? 1 : 0.07 + 0.03 * Math.sin(t / 260 - u / 20);
          S.R(x - size / 2, y - size / 2, size, size, [AMBER, HOT, PALE][pass]);
        }
        g.globalAlpha = 1;
      }
    },

    /** The Rift's warmth: rings breathing out from each crystal vein as far as it reaches a structure, a glint on its spires, and sparks running out along the roots. */
    crystalOverlay(map, t = 0) {
      if (map?.id !== 'hearthvein') return;
      for (const p of map.rootFissures ?? []) {
        if (!seen(p, p.r * PX + 8)) continue;
        branches(p).forEach((path, k) => {
          for (let n = 0; n < 2; n++) {
            const u = wrap(t / (3400 + k * 260) + n / 2 + k * 0.29, 1);
            for (let q = 0; q < 5; q++) { // a spark and its tail
              const at = path[Math.floor(u * path.length) - q * 2];
              if (!at) continue;
              g.globalAlpha = (1 - q / 5) * Math.min(1, (1 - u) * 4);
              if (!q) S.R(at[0] - 1.5, at[1] - 1.5, 3, 3, AMBER);
              S.R(at[0] - 0.5, at[1] - 0.5, 1, 1, q ? GOLD : WHITE);
            }
          }
          const end = path[path.length - 1], rise = wrap(t / 2600 + k * 0.37, 1);
          if (end) { g.globalAlpha = (1 - rise) * 0.8; S.R(end[0] + Math.sin(t / 420 + k) * 2, end[1] - rise * 16, 1, 1, k % 2 ? PALE : BUD); }
        });
      }
      for (const p of map.crystals ?? []) {
        const x = Math.round(p.x * PX), y = Math.round(p.y * PX), R = p.r * PX, far = Math.max(R * 1.5, 120 * PX), beat = 0.5 + 0.5 * Math.sin(t / 1100 + p.x);
        if (!seen(p, far + 2)) continue;
        glow(x, y, R * 1.7, HOT, 0.1 + 0.1 * beat);
        for (let k = 0; k < 3; k++) {
          const u = wrap(t / 4200 + k / 3 + p.y / 700, 1), r = R * 0.5 + (far - R * 0.5) * u;
          g.globalAlpha = Math.sin(u * Math.PI) * 0.42; ring(x, y, r, k % 2 ? ROSE : AMBER, { gap: 2, a0: t / 6000 });
          g.globalAlpha *= 0.5; ring(x, y, r - 3, PALE, { gap: 5, a0: -t / 5000 }); // its overtone, just inside
        }
        const wink = Math.floor(t / 900 + p.x), on = wrap(t / 900 + p.x, 1);
        if (on < 0.35) { const gx = x + (scatterX(wink) - 0.5) * R * 0.7, gy = y - R * (0.2 + 0.6 * scatterY(wink)), arm = on < 0.12 || on > 0.24 ? 1 : 2; g.globalAlpha = 0.9; S.R(gx - arm, gy, arm * 2 + 1, 1, WHITE); S.R(gx, gy - arm, 1, arm * 2 + 1, WHITE); }
      }
      g.globalAlpha = 1;
    },

    /** The two Thaw Eclipses' weather over the whole view, W by H, worked out from each fleck's number and the time. Returns whether it knew the Eclipse. */
    weatherThaw(eclipse, W, H, t) {
      if (eclipse === 'shroud_fall') {
        for (let y = 0; y < H * 0.4; y += 4) { g.globalAlpha = 0.15 * (1 - y / (H * 0.4)); S.R(0, y, W, 4, y < H * 0.14 ? '#c23a48' : '#e8743a'); } // the haze it falls out of
        for (let k = 0; k < 26; k++) { // cinders shaken loose
          const a = scatterX(k), b = scatterY(k);
          g.globalAlpha = 0.35 + 0.4 * b; S.R(wrap(a * W - t * 0.02 * (1 + b), W), wrap(b * H + t * (0.03 + 0.03 * a), H), 1, k % 5 ? 1 : 2, k % 3 ? HOT : ALARM);
        }
        for (let k = 0; k < 8; k++) { // slag, streaking down to the left; each fall takes a new line
          const big = k % 3 === 0, u = t / (big ? 2300 : 1500) + k * 0.377, fall = Math.floor(u), y = -30 + (u - fall) * (H + 110), x = rand(k, fall) * W * 1.45 - y * 0.62, tail = big ? 30 : 18, size = big ? 5 : 3;
          for (let q = tail; q > 0; q--) {
            const v = q / tail, w = Math.max(1, Math.round((size - 1) * (1 - v)));
            g.globalAlpha = Math.min(0.9, (1 - v) * 1.2); S.R(x + q * 1.24 - w / 2, y - q * 2 - w / 2, w, 3, v < 0.2 ? PALE : v < 0.4 ? AMBER : v < 0.75 ? LAVA : SLAG);
            if (q % 5 === 0) { g.globalAlpha = 0.7 * (1 - v); S.R(x + q * 1.24 + Math.sin(q * 5 + k) * 5, y - q * 2 + Math.cos(q * 3 + t / 90) * 3, 1, 1, HOT); }
          }
          g.globalAlpha = 0.22; S.E(x, y, size + 3, size + 3, LAVA);
          g.globalAlpha = 1; S.E(x, y, size / 2 + 1, size / 2 + 1, '#5a1f24'); S.E(x, y, size / 2 + 0.4, size / 2 + 0.4, HOT); S.R(x - 1, y - 1, big ? 2 : 1, big ? 2 : 1, WHITE);
        }
      } else if (eclipse === 'tide_surge') {
        const surge = 0.5 + 0.5 * Math.sin(t / 1300);
        for (let edge = 0; edge < 4; edge++) { // the sea breaking over each side of the view, the foot of it deepest
          const flat = edge < 2, long = flat ? W : H, deep = edge === 0 ? 5 : edge === 1 ? 11 : 6;
          const put = (a, d, thick, w, col) => (flat ? S.R(a, edge ? H - d - thick : d, w, thick, col) : S.R(edge === 3 ? W - d - thick : d, a, thick, w, col));
          for (let a = 0; a < long; a += 3) {
            const crash = Math.sin(a / 19 + t / 520 + edge) + Math.sin(a / 7 - t / 330 + edge * 2) * 0.5, d = Math.max(1, Math.round(deep * (0.7 + 0.5 * surge) + crash * 3));
            g.globalAlpha = 0.34; put(a, 0, d, 3, TIDE); g.globalAlpha = 0.3; put(a, Math.floor(d / 2), Math.ceil(d / 2), 3, SHALLOW);
            g.globalAlpha = 0.85; put(a, d, crash > 0.8 ? 2 : 1, 3, WHITE);
            if (crash > 0.2) { g.globalAlpha = 0.45; put(a + 1, d - 4, 1, 2, FOAM); }
            if (crash > 1 && rand(a, Math.floor(t / 110)) < 0.4) { g.globalAlpha = 0.7; put(a, d + 3 + Math.floor(rand(a, 5) * 6), 1, 1, FOAM); }
          }
        }
        for (let k = 0; k < 54; k++) { // spray driven across on the wind
          const a = scatterX(k), b = scatterY(k), fast = 1 + 0.6 * a, x = wrap(a * W + t * 0.2 * fast, W + 12) - 6, y = wrap(b * H + t * 0.085 * fast, H + 8) - 4, len = k % 4 ? 2 : 4;
          for (let q = 0; q < len; q++) { g.globalAlpha = (k % 3 ? 0.4 : 0.7) * (1 - q / (len + 1)); S.R(x - q * 2, y - q, 2, 1, q ? '#bfe6e4' : WHITE); }
        }
      } else return false;
      g.globalAlpha = 1;
      return true;
    },

    /** Each Thaw biome's air over the whole view, W by H, like art-extra's ambient: it keeps nothing. Returns whether it knew the map. */
    ambientThaw(mapId, W, H, t) {
      switch (mapId) {
        case 'marches':
          for (let r = 0; r < 5; r++) for (let x = 0; x < W; x += 4) { // mist in low ribbons, thinning to nothing and back along each
            const thick = Math.sin(x / 71 - t / 5200 + r * 2.1) + Math.sin(x / 31 + t / 7100 + r) * 0.4;
            if (thick <= 0) continue;
            const y = H * (0.34 + r * 0.14) + Math.sin(x / 47 + t / 3600 + r * 1.7) * 7, h = 2 + Math.round(thick * 5);
            g.globalAlpha = 0.045 + 0.045 * thick; S.R(x, y - h / 2, 4, h, '#dce9e4'); S.R(x, y, 4, 2, WHITE);
          }
          for (let k = 0; k < 26; k++) { // salt on the wind, catching the light
            const a = scatterX(k + 7), b = scatterY(k + 7), wink = Math.sin(t / 260 + k * 2.1), x = wrap(a * W + t * 0.012 * (1 + b), W), y = wrap(b * H + Math.sin(t / 1400 + k) * 5, H);
            if (wink < -0.2) continue;
            g.globalAlpha = 0.35 + 0.5 * Math.max(0, wink); S.R(x, y, 1, 1, WHITE); if (wink > 0.85) { S.R(x - 1, y, 3, 1, FOAM); S.R(x, y - 1, 1, 3, FOAM); }
          }
          break;
        case 'barge':
          for (let k = 0; k < 8; k++) { // rags of cloud streaming past, long and thin
            const long = 46 + (k % 4) * 22, x = wrap(scatterX(k + 5) * W + t * 0.022 * (1 + (k % 3) * 0.5), W + long * 2) - long, y = scatterY(k + 5) * H + Math.sin(t / 2700 + k) * 4;
            for (let q = 0; q < 6; q++) { const w = Math.round(long * [0.35, 0.7, 1, 0.9, 0.6, 0.3][q]); g.globalAlpha = 0.05 + (q === 2 || q === 1 ? 0.03 : 0); S.R(x + (long - w) * (0.3 + 0.4 * rand(k, q)), y + q * 2, w, 2, q < 3 ? WHITE : '#c3cfe3'); }
          }
          for (let k = 0; k < 4; k++) { // now and then a valve lets go: puffs that rise, swell and thin
            const u = t / 6200 + k * 0.27, puff = Math.floor(u), age = (u - puff) * 2.2;
            if (age > 1) continue;
            const x = (0.08 + 0.84 * rand(k, puff + 9)) * W, y = (0.35 + 0.6 * rand(k + 5, puff)) * H;
            for (let q = 0; q < 8; q++) { const v = clamp(age * 1.6 - q * 0.08, 0, 1); if (v <= 0) continue; const r = 1.5 + v * 6; g.globalAlpha = 0.2 * (1 - v); S.E(x + Math.sin(q * 2 + v * 3) * 3 + v * 8, y - v * 38, r, r * 0.8, q % 3 ? '#f2ede2' : '#e9c98c'); }
          }
          break;
        case 'hearthvein':
          for (let k = 0; k < 20; k++) { // embers off the hearth below, rising gently and cooling
            const a = scatterX(k + 30), b = scatterY(k + 30), y = wrap(b * H - t * (0.008 + 0.012 * a), H), u = y / H;
            g.globalAlpha = (0.3 + 0.5 * u) * (0.75 + 0.25 * Math.sin(t / 240 + k)); S.R(wrap(a * W + Math.sin(t / 900 + k) * 5, W), y, 1, k % 6 ? 1 : 2, u > 0.65 ? PALE : u > 0.3 ? AMBER : HOT);
          }
          for (let k = 0; k < 24; k++) { // pear blossom, turning as it falls: flat, edge on, flat again
            const a = scatterX(k + 80), b = scatterY(k + 80), x = wrap(a * W + t * 0.008 * (1 + b) + Math.sin(t / 1100 + k * 1.9) * 9, W), y = wrap(b * H + t * (0.009 + 0.009 * a), H), turn = Math.floor(t / 230 + k) % 4, col = k % 3 ? BUD : '#fff0f4';
            g.globalAlpha = k % 4 ? 0.7 : 0.9;
            if (turn === 1) S.R(x, y, 1, 2, col); else if (turn === 3) S.R(x, y, 2, 1, col); else { S.R(x, y, 2, 2, col); S.R(x + (turn ? 2 : -1), y + 1, 1, 1, lit(col, -0.12)); }
            if (k % 4 === 0) S.R(x, y, 1, 1, WHITE);
          }
          break;
        default: return false;
      }
      g.globalAlpha = 1;
      return true;
    },
  };
}
