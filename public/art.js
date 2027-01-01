// Emberhold's pixel art, drawn in code: no image files. Everything here works in art pixels
// (one art pixel is two world units; the page scales the small canvas up with hard edges).
// Sprites are painted once on their own little canvas, outlined, and cached.
import { TEAMS, WORLD, CELL, ARENA, STRUCTS, CORE_DEF, inArena, clamp } from './sim.js';
import * as sim from './sim.js'; // for a table that may not be there yet (SHRINE_DEF): a missing name read this way is undefined, not an error
import { bindArt, clearExtra, terrain, aspectTrim, createExtraArt, EXTRA_RELIC_ICONS, EXTRA_HERO_ART, EXTRA_HERO_WIDE, EXTRA_ENEMY_ART } from './art-extra.js';
import { bindThawArt, createThawArt, thawAspectTrim, THAW_HERO_ART, THAW_HERO_WIDE, THAW_ENEMY_ART, THAW_RELIC_ICONS } from './art-thaw.js';
import { bindMarchArt, createMarchArt } from './art-march.js';
import { bindThawBiomes, clearThawBiomes, createThawBiomeArt } from './art-thaw-biomes.js';
import { createCampaignArt } from './campaign-art.js';

export { trioCrestIcon } from './art-thaw.js';

export const PX = 0.5; // art pixels per world unit
export const TILE = CELL * PX;
const INK = '#1b1e30', STEEL = '#8794ab', SKIN = '#eec39a', PURPLE = '#8a63e6';
// The status colours are the HUD's own tokens in index.html, so a thing means the same on the map as in the panels:
// GOLD is --gold (Scrap, enemy eyes, upgrades), ALARM is --bad (Fury, a hero going down, danger), GOOD is --good (Mend).
export const GOLD = '#ffd84d', ALARM = '#ff5d5d';
const GOOD = '#5fe07f', ICE = '#7ee8ff', HOT = '#ff9a4d', VIOLET = '#c47dff', WHITE = '#ffffff', EMERALD = '#7dffa8', MAGENTA = '#ff7ad9';
const PRISM = [GOLD, ICE, EMERALD, VIOLET]; // Unity's colours, in the order they go round

/** Each match wears one of these, chosen from its seed. */
export const MOODS = [
  { name: 'Frostfall', g: '#b4c6d8', hi: '#d6e3ee', lo: '#96abc4', det: '#7d93af', water: '#2c4a6e', panel: '#1e2740', panel2: '#2a3554', edge: '#5b6b93', night: '12,18,52', warm: '#e9d2b0' },
  { name: 'Thaw', g: '#98a58d', hi: '#dfe7e6', lo: '#7f8c78', det: '#5f6c5d', water: '#2f4f4a', panel: '#27241f', panel2: '#373129', edge: '#84735a', night: '14,20,40', warm: '#c9b98f' },
  { name: 'Dusk', g: '#c2b2cf', hi: '#eedadb', lo: '#9f90ba', det: '#8172a2', water: '#3b2f5c', panel: '#281f3e', panel2: '#382b54', edge: '#8068a8', night: '26,14,54', warm: '#eccdb5' },
];

// High contrast: team colours that people who cannot tell red from green can still tell apart, and a shape for each team
// (PIPS, in team order) drawn on whatever is that team's, so that colour is never the only sign.
const PLAIN = TEAMS.map((T) => T.color), CONTRAST = ['#ffb347', '#56b4e9', '#e66199'];
export const PIPS = ['▲', '■', '●'];
let marked = false;
/** Turn high contrast on or off. The colours are TEAMS' own in sim.js, which no rule reads: everything drawn after this wears the new ones. */
export function setPalette(contrast) {
  marked = contrast === true;
  TEAMS.forEach((T, k) => (T.color = (marked ? CONTRAST : PLAIN)[k]));
  cache.clear(); // sprites are painted once in their team's colour
  clearExtra();
  clearThawBiomes();
}

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const litCache = new Map();
const lit = (c, t) => {
  const k = `${c}|${t}`;
  let v = litCache.get(k);
  if (v === undefined) litCache.set(k, (v = t > 0 ? mix(c, '#fff4e0', t) : mix(c, '#141a33', -t))); // lighter leans warm, darker leans blue
  return v;
};
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >> 13)) * 1274126177 | 0; return ((h ^ (h >> 16)) >>> 0) / 4294967296; };
const newCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const SPIKE_BLADES = [[4, 9], [10, 8], [15, 10], [7, 14], [13, 15], [3, 15]];
const CORNERS = [[0, 0], [1, 0], [0, 1], [1, 1]];
const POINTER_OFFSETS = [[0, 0], [-3, 2.5], [-3, -2.5], [-6, 5], [-6, -5], [-9, 7.5], [-9, -7.5]];
const DIAGONALS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const wrap = (v, m) => ((v % m) + m) % m;
// Where the k-th of a scatter of things goes, as two fractions: evenly over a square, never bunched and never in rows.
// (Two hashes of the same k are not independent enough for that: they put flecks along diagonals.)
const scatterX = (k) => (0.5 + k * 0.7548776662466927) % 1, scatterY = (k) => (0.5 + k * 0.5698402909980532) % 1;
const POWER_COL = { rush: '#5ad1ff', fury: ALARM, mend: GOOD, surge: VIOLET, goldrush: GOLD, unity: '#ffe9a8' }; // Fury is --bad and Mend is --good, as in the HUD
// A burst's colour when it is not its team's. Heal stays a lighter tint of --good; down is --bad; scrap is --gold.
const FX_COL = { heal: '#7dffa8', down: ALARM, blast: HOT, scrap: GOLD, ult: WHITE, arc: ICE, relic: GOLD, streak: GOLD, brood: '#b9f27c', blink: VIOLET, sprint: ICE, scrapdrop: GOLD, goldrush: GOLD, unity: GOLD,
  // the expansion's: fire is hot, the void violet, ice ice, the earth brown, whoever's they are
  flame: HOT, nova: HOT, mortar: HOT, eruption: HOT, ventTelegraph: HOT, shatter: ICE, snare: '#5f8f4a', reflect: '#7dbb55', leech: '#d9423f', hex: VIOLET, beam: VIOLET, split: VIOLET, burrow: '#8a5a34', jump: ICE, convoy: GOLD, lore: GOLD, craneTelegraph: ALARM, craneDrop: '#c3ccdb',
  cradle_lock: '#c3ccdb', cradle_break: HOT, // the Cradle March's
  // the Thaw's: water is cyan, what grows green, the barges' brass gold, the Shroud violet
  breakwater: ICE, maelstrom: '#4fc3d9', tide_surge: '#4fc3d9', rootling: '#7dbb55', canopy: EMERALD, grove_bloom: '#ffb9cd', harpoon: '#c3ccdb', salvo: HOT, arc_chain: ICE, repair_spark: GOLD, foghorn: '#c99a3f',
  tether: '#6f6480', obelisk: VIOLET, stance_shift: GOLD, ring_break: VIOLET, shroud_meteor: '#ff6a2a', crystal_pulse: '#ffb454' };
// popText's letters, 3 x 5: one digit a row, top to bottom, its bits the three pixels (4 left, 2 middle, 1 right).
const FONT = {
  0: '75557', 1: '26227', 2: '71747', 3: '71717', 4: '55711', 5: '74717', 6: '74757', 7: '71111', 8: '75757', 9: '75717',
  A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227', J: '11152', K: '55655', L: '44447', M: '57755',
  N: '57775', O: '25552', P: '65644', Q: '25573', R: '65655', S: '34216', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255', Y: '55222', Z: '71247',
  '+': '02720', '-': '00700', '!': '22202', '×': '05250', '%': '51245', '.': '00002',
};

/** Whole-pixel drawing on any context. */
const pen = (c) => ({
  R: (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); },
  E(cx, cy, rx, ry, col) {
    c.fillStyle = col;
    for (let y = Math.ceil(cy - ry); y <= cy + ry; y++) {
      const half = rx * Math.sqrt(Math.max(0, 1 - ((y - cy) / ry) ** 2)), x0 = Math.round(cx - half), x1 = Math.round(cx + half);
      if (x1 > x0) c.fillRect(x0, y, x1 - x0, 1);
    }
  },
  /** A rounded shape lit from the top left. */
  ball(cx, cy, rx, ry, col) { this.E(cx + 0.6, cy + 0.6, rx, ry, lit(col, -0.3)); this.E(cx - 0.4, cy - 0.4, rx - 0.8, ry - 0.8, col); this.E(cx - rx * 0.35, cy - ry * 0.4, rx * 0.3, ry * 0.25, lit(col, 0.35)); },
});

const cache = new Map();
function sprite(key, w, h, draw) {
  if (cache.has(key)) return cache.get(key);
  const c = newCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
  draw(pen(x));
  const d = x.getImageData(0, 0, w, h).data, solid = (i, j) => i >= 0 && j >= 0 && i < w && j < h && d[(j * w + i) * 4 + 3] > 128;
  x.fillStyle = INK;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!solid(i, j) && (solid(i - 1, j) || solid(i + 1, j) || solid(i, j - 1) || solid(i, j + 1))) x.fillRect(i, j, 1, 1);
  cache.set(key, c);
  return c;
}

/** A sprite in solid white, for the frame its owner is hit. Kept by the sprite, so it goes when the sprite does. */
const whites = new WeakMap();
function white(c) {
  let w = whites.get(c);
  if (!w) {
    w = newCanvas(c.width, c.height);
    const x = w.getContext('2d');
    x.drawImage(c, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = WHITE; x.fillRect(0, 0, c.width, c.height);
    whites.set(c, w);
  }
  return w;
}
const kit = { INK, STEEL, SKIN, GOLD, ALARM, GOOD, ICE, HOT, VIOLET, WHITE, EMERALD, MAGENTA, PX, lit, mix, hash, sprite, newCanvas, pen, scatterX, scatterY, wrap };
bindArt(kit);
bindThawArt(kit);
bindThawBiomes(kit);
bindMarchArt(kit);

const HERO_ART = { ...EXTRA_HERO_ART, ...THAW_HERO_ART }, HERO_WIDE = { ...EXTRA_HERO_WIDE, ...THAW_HERO_WIDE }, ENEMY_ART = { ...EXTRA_ENEMY_ART, ...THAW_ENEMY_ART };

/** A hero, 26 x 31. f: 0 standing, 1 or 2 mid-stride. aspect 1 or 2: an alternate aspect, which wears gear of its own (thawAspectTrim or aspectTrim). */
export function heroSprite(kind, team, f = 0, aspect = 0) {
  const T = TEAMS[team].color;
  return sprite(`${kind}${team}${f}a${aspect || 0}`, 26, 31, (s) => {
    const cx = 13, wide = kind === 'anvil' ? 8 : kind === 'dart' ? 5.5 : kind === 'forge' ? 7 : HERO_WIDE[kind] ?? 6.5;
    const cloth = kind === 'patch' ? '#e9edf2' : T, trousers = '#3d4660';
    [0, 1].forEach((k) => { const up = f === k + 1 ? 1 : 0; s.R(cx - 5 + k * 6, 22, 4, 6 - up, lit(trousers, k ? -0.25 : 0)); s.R(cx - 5 + k * 6, 27 - up, 4, 3, '#272c40'); });
    s.R(cx - wide - 2, 14, 3, 7, lit(cloth, 0.05)); s.R(cx + wide - 1, 14, 3, 7, lit(cloth, -0.35));
    s.R(cx - wide - 2, 20, 3, 2, SKIN); s.R(cx + wide - 1, 20, 3, 2, lit(SKIN, -0.2));
    s.ball(cx, 17, wide, 6.5, cloth);
    s.R(cx - wide + 1, 21, wide * 2 - 1, 2, lit(trousers, -0.1));
    if (kind === 'anvil') {
      s.ball(cx - 8, 12, 4, 3.5, STEEL); s.ball(cx + 8, 12, 4, 3.5, STEEL);
      s.R(cx - 3, 13, 6, 6, lit(T, -0.25)); s.R(cx - 2, 14, 4, 1, lit(T, 0.4));
      s.ball(cx, 7, 6.5, 6.5, STEEL); s.R(cx - 5, 7, 10, 3, INK); s.R(cx - 4, 8, 4, 1, lit(T, 0.5)); s.R(cx - 1, 1, 2, 4, T);
    } else if (kind === 'dart') {
      s.ball(cx, 7.5, 6, 6.5, T); s.E(cx, 9, 3.6, 3.2, lit(SKIN, -0.1)); s.E(cx - 0.3, 8.6, 3, 2.6, SKIN);
      s.R(cx - 2, 9, 1, 2, INK); s.R(cx + 1, 9, 1, 2, INK);
      s.R(cx - 4, 12, 9, 2, '#f1e7d2'); s.R(cx + 4, 13, 5, 2, '#f1e7d2'); s.R(cx + 7, 15, 3, 2, lit('#f1e7d2', -0.25));
      s.R(cx - 4, 15, 2, 6, lit(T, -0.3));
    } else if (kind === 'patch') {
      s.R(cx - 1, 14, 3, 7, '#d9423f'); s.R(cx - 3, 16, 7, 3, '#d9423f'); s.R(cx - 1, 14, 1, 7, '#f06a5f');
      s.R(cx - 6, 13, 12, 1, T); s.R(cx - 6, 21, 12, 1, T); s.R(cx + 4, 15, 3, 5, '#8a5a34'); s.R(cx + 4, 15, 3, 1, lit('#8a5a34', 0.3));
      s.ball(cx, 7.5, 5.5, 5.5, SKIN); s.E(cx, 5, 5.6, 3.6, '#6b4428'); s.E(cx - 1, 4.4, 4, 2.2, '#8a5a34'); s.ball(cx + 4.5, 3, 2.4, 2.4, '#6b4428');
      s.R(cx - 2, 8, 1, 2, INK); s.R(cx + 1, 8, 1, 2, INK);
    } else if (kind === 'forge') { // a smith: leather apron, a hammer over the shoulder, a dark mask with a glowing slit
      s.R(cx - 4, 13, 8, 9, '#8a5a34'); s.R(cx - 4, 13, 8, 1, '#b07a48'); s.R(cx - 1, 16, 2, 2, '#f3d06a');
      s.R(cx + 6, 9, 2, 10, '#6b4428'); s.R(cx + 4, 6, 6, 4, STEEL); s.R(cx + 4, 6, 6, 1, lit(STEEL, 0.45));
      s.ball(cx, 7.5, 6, 6, '#4b536e'); s.R(cx - 4, 7, 8, 3, INK); s.R(cx - 3, 8, 6, 1, '#ffb35a');
    } else if (Object.hasOwn(HERO_ART, kind)) HERO_ART[kind](s, cx, T);
    else {
      s.R(cx - 3, 13, 6, 8, lit(T, -0.3)); s.R(cx - 2, 15, 4, 2, '#f3d06a'); s.R(cx - 8, 12, 3, 9, '#8a5a34'); s.R(cx - 8, 12, 3, 1, '#b07a48');
      s.ball(cx, 8, 5.5, 5.5, SKIN); s.E(cx, 4.6, 6.4, 3.6, lit('#e8e2d0', -0.25)); s.E(cx - 0.6, 4, 5.4, 2.8, '#e8e2d0'); s.R(cx - 7, 6, 14, 1, lit('#e8e2d0', -0.35));
      s.R(cx - 4, 8, 3, 2, INK); s.R(cx + 1, 8, 3, 2, INK); s.R(cx - 3, 8, 1, 1, '#9fe6ff'); s.R(cx + 2, 8, 1, 1, '#9fe6ff'); s.R(cx - 1, 9, 2, 1, STEEL);
    }
    if (aspect && !thawAspectTrim(s, kind, team, wide, cx, aspect) && aspect === 1) aspectTrim(s, kind, team, wide, cx);
  });
}

/**
 * The bosses drawn double size beside the Colossus. w, h: the sprite. eye: [the left eye's x, its top, its width] on
 * the sprite, the right eye being its mirror image; art.eyes reads the same numbers, so the two cannot drift apart.
 */
const BOSS = { matriarch: { w: 44, h: 38, eye: [17, 30, 3] }, sovereign: { w: 36, h: 44, eye: [14, 10, 2] } };
for (const [type, d] of Object.entries(ENEMY_ART)) if (d.boss) BOSS[type] = d; // the Leviathan, the Void Weaver, the Chorus and the Hollow Star
/** How many times its sprite's size a big enemy is drawn: twice, or one and a half for a Twin Moon's lesser boss (e.mini). */
const bigScale = (e) => (e.mini ? 1.5 : 2);
const isBig = (type) => type === 'colossus' || Object.hasOwn(BOSS, type);

function enemySprite(type, f, stunned) {
  if (Object.hasOwn(ENEMY_ART, type)) { const d = ENEMY_ART[type]; return sprite(type + f + stunned, d.w, d.h, (s) => d.draw(s, f, stunned)); }
  if (type === 'matriarch') return sprite('ma' + f + stunned, BOSS.matriarch.w, BOSS.matriarch.h, (s) => { // the Hive Matriarch: a brood-queen seen from above, head towards us
    const P = stunned ? '#7fa8ff' : '#5a3c6e', D = stunned ? '#5d7fd0' : '#3e264f', leg = stunned ? '#4a66b0' : '#4c5230', bone = '#e3d9b0', sac = '#b9f27c';
    // Three jointed legs a side, each [hip, knee, foot] as it is on the left: the back pair reach back, the front pair
    // forward, and a leg lifts as the one opposite it comes down.
    const line = (x0, y0, x1, y1, col, side) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= n; i++) { const px = Math.round(x0 + ((x1 - x0) * i) / n); s.R(side < 0 ? px : 42 - px, Math.round(y0 + ((y1 - y0) * i) / n), 2, 2, col); } };
    for (const side of [-1, 1]) [[11, 15, 5, 11, 2, 16], [12, 20, 4, 18, 1, 24], [14, 25, 7, 26, 4, 32]].forEach(([hx, hy, kx, ky, fx, fy], k) => {
      const up = (k + f + (side > 0)) % 2;
      line(kx, ky - up, fx, fy - up * 2, leg, side); line(hx, hy, kx, ky - up, lit(leg, 0.3), side); s.R(side < 0 ? fx : 42 - fx, fy - up * 2 + 1, 2, 1, lit(leg, -0.45));
    });
    s.ball(22, 11, 14, 10, D); // the abdomen, in three plates
    for (const [x, y, w] of [[10, 6, 24], [9, 11, 26], [10, 16, 24]]) { s.R(x, y, w, 1, lit(D, -0.45)); s.R(x, y + 1, w, 1, lit(D, 0.2)); }
    [[15, 9], [28, 9], [22, 4], [18, 14], [26, 14]].forEach(([x, y], k) => { // brood sacs, swelling by turns
      const r = 2 + ((k + f) % 2) * 0.7;
      s.E(x, y, r + 1.2, r + 1.2, lit(D, -0.55)); s.E(x, y, r, r, sac); s.R(x - 1, y - 1, 2, 1, '#e3ffb0'); if ((k + f) % 2) s.R(x - 1, y - 2, 1, 1, WHITE);
    });
    s.ball(22, 22, 9, 6, P); s.R(16, 20, 12, 1, lit(P, 0.3)); s.R(17, 23, 10, 1, lit(P, -0.4)); // thorax
    s.ball(22, 30, 7, 5, lit(P, 0.12)); // head
    s.R(17, 30, 3, 2, GOLD); s.R(24, 30, 3, 2, GOLD); s.R(20, 28, 1, 1, GOLD); s.R(23, 28, 1, 1, GOLD);
    s.R(13, 31, 3, 3, bone); s.R(14, 34, 3, 2, bone); s.R(16, 36, 3, 1, bone); s.R(13, 31, 1, 3, WHITE); // heavy mandibles, curving in to meet
    s.R(28, 31, 3, 3, lit(bone, -0.25)); s.R(27, 34, 3, 2, lit(bone, -0.25)); s.R(25, 36, 3, 1, lit(bone, -0.25));
  });
  if (type === 'sovereign') return sprite('so' + f + stunned, BOSS.sovereign.w, BOSS.sovereign.h, (s) => { // the Ash Sovereign: an armoured wraith that floats, so its last two rows are empty
    const C = stunned ? '#5d7fd0' : '#2f2740', V = stunned ? '#7fa8ff' : '#5c3b6e', iron = '#4b536e', horn = '#d8cfc0', core = '#ff7a3d', sway = f ? 1 : -1;
    for (let y = 14; y < 36; y++) { const half = 8 + ((y - 14) >> 2), drift = Math.round((sway * (y - 14)) / 22); s.R(18 - half + drift, y, half * 2, 1, C); } // the cloak, blown one way then the other
    for (let i = 0; i < 7; i++) s.R(4 + i * 4 + sway, 36, 3, 2 + ((i * 2 + f) % 3) * 2, i % 2 ? C : lit(C, 0.12)); // and its tatters
    for (let y = 24; y < 36; y++) { const half = 3 + ((y - 24) >> 2), drift = Math.round((sway * (y - 14)) / 22); s.R(18 - half + drift, y, half * 2, 1, V); s.R(18 - half + drift, y, 1, 1, lit(V, 0.3)); }
    s.R(11 + sway, 28, 1, 8, lit(C, -0.4)); s.R(24 + sway, 28, 1, 8, lit(C, -0.4));
    s.R(3, 19 + f, 4, 8, C); s.R(3, 27 + f, 4, 3, iron); s.R(3, 30 + f, 1, 2, '#c3ccdb'); s.R(6, 30 + f, 1, 2, '#c3ccdb'); // gauntlets that hang and bob
    s.R(29, 20 - f, 4, 8, lit(C, -0.25)); s.R(29, 28 - f, 4, 3, lit(iron, -0.25)); s.R(29, 31 - f, 1, 2, STEEL); s.R(32, 31 - f, 1, 2, STEEL);
    s.ball(18, 20, 8, 6, lit(iron, -0.15)); // the breastplate, and the ember that beats in it
    s.E(18, 21, 4.5, 4.5, INK); s.E(18, 21, 3.4 + f * 0.6, 3.4 + f * 0.6, core); s.E(18, 21, 2, 2, GOLD); s.R(17, 20, 2, 2, '#fff4b8'); s.R(17, 20, 1, 1, WHITE);
    s.ball(9, 16, 5, 4, iron); s.ball(27, 16, 5, 4, lit(iron, -0.2)); s.R(6, 10, 2, 4, lit(iron, 0.3)); s.R(28, 10, 2, 4, iron); // pauldrons, each with a spike
    s.ball(18, 10, 6, 6, iron); s.R(13, 9, 10, 4, INK); s.R(14, 10, 2, 2, GOLD); s.R(20, 10, 2, 2, GOLD); s.R(15, 14, 6, 2, lit(iron, -0.35)); // the helm: gold eyes in a dark visor
    s.R(12, 4, 12, 2, STEEL); s.R(12, 4, 12, 1, lit(STEEL, 0.45)); s.R(12, 2, 2, 2, STEEL); s.R(17, 1, 2, 3, STEEL); s.R(22, 2, 2, 2, STEEL); s.R(17, 4, 2, 1, core); // the iron crown
    s.R(12, 6, 12, 1, lit(GOLD, -0.25));
    s.R(9, 6, 3, 2, horn); s.R(7, 4, 3, 2, horn); s.R(6, 2, 2, 2, horn); s.R(6, 1, 1, 1, WHITE); // and its horns
    s.R(24, 6, 3, 2, lit(horn, -0.3)); s.R(26, 4, 3, 2, lit(horn, -0.3)); s.R(28, 2, 2, 2, lit(horn, -0.3)); s.R(29, 1, 1, 1, horn);
  });
  const P = stunned ? '#7fa8ff' : type === 'colossus' ? '#c2476f' : PURPLE, D = stunned ? '#5d7fd0' : type === 'colossus' ? '#8a2f55' : '#5b40b5', eye = GOLD;
  if (type === 'skitter') return sprite('sk' + f + stunned, 22, 15, (s) => {
    for (const side of [-1, 1]) for (let k = 0; k < 3; k++) { const y = 5 + k * 3 + ((k + f) % 2), x = 11 + side * 6; s.R(x - (side < 0 ? 3 : 0), y, 4, 1, lit(P, -0.5)); s.R(x + side * 4 - (side < 0 ? 0 : 1), y + 1, 1, 2, lit(P, -0.5)); }
    s.ball(11, 7, 6, 4.5, P); s.ball(11, 11, 3.5, 2.6, lit(P, -0.15)); s.R(8, 11, 2, 2, eye); s.R(12, 11, 2, 2, eye);
  });
  if (type === 'spitter') return sprite('sp' + f + stunned, 22, 28, (s) => {
    s.R(5, 23, 3, 4, lit(P, -0.5)); s.R(14, 23, 3, 4, lit(P, -0.5));
    s.ball(11, 16 - f, 7.5, 8, lit(P, 0.1)); s.E(11, 18 - f, 4, 4.5, '#b9f27c'); s.E(10.4, 17.2 - f, 2.6, 3, '#e3ffb0');
    s.ball(11, 7 - f, 5, 5, P); s.E(11, 9 - f, 2.6, 2, INK); s.R(10, 9 - f, 2, 1, '#b9f27c'); s.R(7, 5 - f, 2, 2, eye); s.R(13, 5 - f, 2, 2, eye);
  });
  return sprite(type + f + stunned, 38, 34, (s) => { // breaker; a colossus is this, redder and drawn double size
    for (const side of [-1, 1]) for (let k = 0; k < 3; k++) s.R(19 + side * 14 - 2, 12 + k * 6 + ((k + f) % 2), 5, 3, lit(D, -0.45));
    s.ball(19, 15, 14, 12, D);
    for (let k = 0; k < 3; k++) { s.R(8 + k, 10 + k * 5, 22 - k * 2, 1, lit(D, -0.4)); s.R(8 + k, 11 + k * 5, 22 - k * 2, 1, lit(D, 0.2)); }
    s.R(18, 4, 1, 22, lit(D, -0.4));
    s.ball(19, 26, 7, 5, P); s.R(15, 26, 3, 2, eye); s.R(21, 26, 3, 2, eye);
    s.R(11, 27, 3, 5, '#c3ccdb'); s.R(25, 27, 3, 5, STEEL); s.R(12, 31, 2, 2, '#c3ccdb'); s.R(25, 31, 2, 2, STEEL);
  });
}

/** What an elite wears over its head, 11 x 7: Plated's gold crown, Frenzied's flames (two frames), Frost's ice. */
function crownSprite(kind, f = 0) {
  return sprite('crown' + kind + f, 11, 7, (s) => {
    if (kind === 'plated') {
      s.R(1, 3, 9, 3, GOLD); s.R(1, 1, 1, 2, GOLD); s.R(5, 1, 1, 2, GOLD); s.R(9, 1, 1, 2, GOLD); s.R(2, 2, 1, 1, GOLD); s.R(4, 2, 3, 1, GOLD); s.R(8, 2, 1, 1, GOLD);
      s.R(1, 3, 9, 1, lit(GOLD, 0.5)); s.R(1, 5, 9, 1, lit(GOLD, -0.3)); s.R(5, 4, 1, 1, ALARM); s.R(2, 4, 1, 1, WHITE);
    } else if (kind === 'frenzied') {
      s.R(1, 5, 9, 1, ALARM); s.R(1, 3 - f, 2, 2 + f, ALARM); s.R(4, 1 + f, 3, 4 - f, ALARM); s.R(8, 2 + f, 2, 3 - f, ALARM); s.R(3, 4, 1, 1, ALARM); s.R(7, 4, 1, 1, ALARM);
      s.R(5, 3, 1, 3, HOT); s.R(1, 4, 1, 2, HOT); s.R(9, 4, 1, 2, HOT); s.R(5, 5, 1, 1, '#fff4b8');
    } else {
      s.R(1, 5, 9, 1, lit(ICE, -0.3)); s.R(1, 3, 2, 2, ICE); s.R(1, 2, 1, 1, ICE); s.R(4, 2, 3, 3, ICE); s.R(5, 1, 1, 1, WHITE); s.R(8, 3, 2, 2, ICE); s.R(9, 2, 1, 1, ICE);
      s.R(4, 2, 1, 3, '#e8fbff'); s.R(1, 3, 1, 2, '#e8fbff'); s.R(8, 3, 1, 2, '#e8fbff');
    }
  });
}

/** A lightning bolt, 4 x 6, with its top left at (x, y). `s` is any pen. */
const bolt = (s, x, y, col) => { s.R(x + 2, y, 2, 1, col); s.R(x + 1, y + 1, 2, 1, col); s.R(x, y + 2, 4, 1, col); s.R(x + 2, y + 3, 2, 1, col); s.R(x + 1, y + 4, 2, 1, col); s.R(x, y + 5, 1, 1, col); };

const RELIC_ICONS = {
  hollowpoint(s) { // a brass round with a cavity in its nose
    s.R(5, 8, 6, 5, '#d9a441'); s.R(5, 8, 2, 5, lit('#d9a441', 0.4)); s.R(4, 13, 8, 1, '#b07a2a'); s.R(5, 7, 6, 1, '#b07a2a');
    s.R(5, 4, 6, 3, STEEL); s.R(6, 2, 4, 2, STEEL); s.R(6, 3, 1, 4, lit(STEEL, 0.45)); s.R(7, 2, 2, 2, INK);
  },
  rapidbolt(s) { // three chevrons, each brighter than the last
    ['#3a9fd8', '#5ad1ff', WHITE].forEach((col, k) => [0, 1, 2, 1, 0].forEach((dx, j) => s.R(2 + k * 4 + dx, 3 + j * 2, 2, 2, col)));
  },
  pierce(s) { // an arrow through a plate
    s.R(7, 3, 2, 11, STEEL); s.R(7, 3, 1, 11, lit(STEEL, 0.4));
    for (let i = 0; i < 9; i++) s.R(2 + i, 12 - i, 2, 1, '#dfe6f0');
    s.R(10, 2, 4, 1, GOLD); s.R(13, 2, 1, 4, GOLD); s.R(11, 3, 2, 2, GOLD);
  },
  vampiric(s) { // a drop of blood, and the health it gives back
    s.R(7, 2, 2, 2, '#d9423f'); s.R(6, 4, 4, 2, '#d9423f'); s.ball(8, 9, 4, 4, '#d9423f'); s.R(11, 10, 1, 3, GOOD); s.R(10, 11, 3, 1, GOOD);
  },
  overcharge(s) { // a full cell with a bolt across it
    s.R(6, 1, 4, 2, STEEL); s.R(4, 3, 8, 11, '#3d4660'); s.R(5, 4, 6, 9, GOOD); s.R(5, 4, 1, 9, lit(GOOD, 0.45)); bolt(s, 6, 5, GOLD);
  },
  thorns(s) { // a ball of spikes
    s.R(7, 1, 2, 3, '#dfe6f0'); s.R(7, 12, 2, 3, '#dfe6f0'); s.R(1, 7, 3, 2, '#dfe6f0'); s.R(12, 7, 3, 2, '#dfe6f0');
    for (const [i, j] of DIAGONALS) s.R(7 + i * 4, 7 + j * 4, 2, 2, '#dfe6f0');
    s.ball(8, 8, 4, 4, '#6fae4a');
  },
  swiftstep(s) { // a boot with a wing at its heel
    s.R(6, 4, 4, 7, '#8a5a34'); s.R(6, 10, 8, 3, '#8a5a34'); s.R(6, 4, 1, 7, '#b07a48'); s.R(6, 13, 8, 1, '#272c40'); s.R(6, 4, 4, 1, '#f1e7d2');
    s.R(1, 5, 5, 1, WHITE); s.R(2, 6, 4, 1, WHITE); s.R(3, 7, 3, 1, '#c3ccdb'); s.R(4, 8, 2, 1, '#c3ccdb');
  },
  salvager(s) { // a wrench, and the gold nut it took off
    for (let i = 0; i < 6; i++) s.R(5 + i, 9 - i, 2, 2, STEEL);
    s.R(9, 1, 2, 5, STEEL); s.R(9, 5, 5, 2, STEEL); s.R(9, 1, 1, 5, lit(STEEL, 0.45)); s.R(11, 5, 3, 1, lit(STEEL, 0.45));
    s.R(2, 10, 5, 4, GOLD); s.R(2, 10, 5, 1, lit(GOLD, 0.5)); s.R(4, 11, 1, 2, INK);
  },
  fortifier(s) { // a tower shield with a gold cross
    s.R(3, 2, 10, 8, STEEL); s.R(4, 10, 8, 2, STEEL); s.R(5, 12, 6, 1, STEEL); s.R(7, 13, 2, 1, STEEL); s.R(3, 2, 10, 1, lit(STEEL, 0.45)); s.R(3, 2, 1, 8, lit(STEEL, 0.3));
    s.R(7, 4, 2, 7, GOLD); s.R(5, 6, 6, 2, GOLD);
  },
  executioner(s) { // an axe with a wet edge
    s.R(7, 2, 2, 12, '#8a5a34'); s.R(7, 2, 1, 12, '#b07a48'); s.R(4, 4, 3, 3, STEEL);
    s.R(9, 2, 3, 1, '#dfe6f0'); s.R(9, 3, 5, 5, '#dfe6f0'); s.R(9, 8, 3, 1, '#dfe6f0'); s.R(13, 3, 1, 5, WHITE); s.R(12, 7, 2, 1, ALARM); s.R(13, 8, 1, 2, ALARM);
  },
  capacitor(s) { // two plates and the spark between them
    s.R(7, 1, 2, 3, STEEL); s.R(7, 12, 2, 3, STEEL); s.R(3, 4, 10, 2, '#5ad1ff'); s.R(3, 10, 10, 2, '#5ad1ff'); s.R(3, 4, 10, 1, lit('#5ad1ff', 0.45));
    s.R(7, 7, 2, 2, GOLD); s.R(5, 7, 1, 1, WHITE); s.R(10, 8, 1, 1, WHITE);
  },
  arc_coil(s) { // a coil of copper under a ball that throws sparks
    s.R(4, 12, 8, 2, STEEL); s.R(6, 6, 4, 6, '#b07a48'); s.R(6, 7, 4, 1, '#6b4428'); s.R(6, 9, 4, 1, '#6b4428'); s.R(6, 11, 4, 1, '#6b4428');
    s.ball(8, 3.5, 3, 2.5, ICE); s.R(2, 3, 2, 1, ICE); s.R(1, 5, 1, 1, WHITE); s.R(12, 2, 2, 1, ICE); s.R(14, 4, 1, 1, WHITE);
  },
};
Object.assign(RELIC_ICONS, EXTRA_RELIC_ICONS, THAW_RELIC_ICONS);
/** A relic's icon, 16 x 16, outlined and cached like every sprite. An id with no picture of its own gets a gold star. */
export function relicIcon(id) {
  const draw = Object.hasOwn(RELIC_ICONS, id) ? RELIC_ICONS[id] : null;
  return sprite('relic' + (draw ? id : '*'), 16, 16, draw ?? ((s) => {
    s.R(7, 1, 2, 2, GOLD); s.R(6, 3, 4, 2, GOLD); s.R(1, 5, 14, 2, GOLD); s.R(3, 7, 10, 2, GOLD); s.R(4, 9, 8, 2, GOLD); s.R(3, 11, 4, 2, GOLD); s.R(9, 11, 4, 2, GOLD); s.R(2, 13, 2, 1, GOLD); s.R(12, 13, 2, 1, GOLD);
    s.R(7, 3, 1, 4, lit(GOLD, 0.6)); s.R(3, 5, 4, 1, lit(GOLD, 0.6)); s.R(9, 10, 3, 1, lit(GOLD, -0.3));
  }));
}

// The trophies' icons: each painted inside a 16 x 16 square with a pixel left free all round for the outline.
const rows = (s, y, col, spans) => spans.forEach(([x, w], j) => s.R(x, y + j, w, 1, col)); // one [x, width] for each row down from y
const TROPHY_ICONS = {
  sword(s) {
    for (let k = 0; k < 8; k++) { s.R(6 + k, 8 - k, 2, 2, '#dfe6f0'); s.R(6 + k, 8 - k, 1, 1, WHITE); }
    for (let k = 0; k < 4; k++) s.R(4 + k, 7 + k, 2, 2, GOLD);
    s.R(3, 11, 2, 2, '#8a5a34'); s.R(2, 12, 2, 2, GOLD);
  },
  wall(s) {
    const B = '#b0603c', M = lit(B, -0.5);
    s.R(2, 4, 12, 9, B); s.R(2, 4, 12, 1, lit(B, 0.35)); s.R(2, 6, 12, 1, M); s.R(2, 9, 12, 1, M);
    for (const [x, y] of [[6, 4], [10, 4], [4, 7], [8, 7], [12, 7], [6, 10], [10, 10]]) s.R(x, y, 1, 2, M);
  },
  crown(s) {
    s.R(3, 8, 10, 5, GOLD); s.R(3, 5, 2, 3, GOLD); s.R(7, 4, 2, 4, GOLD); s.R(11, 5, 2, 3, GOLD);
    s.R(3, 12, 10, 1, lit(GOLD, -0.35)); s.R(3, 5, 1, 7, lit(GOLD, 0.5)); s.R(7, 10, 2, 1, '#ff5a4f'); s.R(4, 10, 1, 1, '#5ad1ff'); s.R(11, 10, 1, 1, '#5ad1ff');
  },
  coin(s) { s.ball(7.5, 7.5, 6, 6, GOLD); s.R(7, 5, 2, 6, lit(GOLD, -0.4)); s.R(6, 5, 1, 6, lit(GOLD, 0.5)); },
  gem(s) {
    const C = '#5ad1ff';
    rows(s, 3, C, [[6, 4], [4, 8], [3, 10], [3, 10], [4, 8], [5, 6], [6, 4], [7, 2]]);
    s.R(5, 4, 3, 1, lit(C, 0.6)); s.R(4, 5, 2, 1, lit(C, 0.6)); rows(s, 6, lit(C, -0.3), [[9, 4], [9, 3], [9, 2], [8, 2]]);
  },
  target(s) { s.E(7.5, 7.5, 6, 6, WHITE); s.E(7.5, 7.5, 4.2, 4.2, '#ff5a4f'); s.E(7.5, 7.5, 2.4, 2.4, WHITE); s.R(7, 7, 2, 2, '#ff5a4f'); },
  skull(s) {
    const W = '#e8e2d0';
    s.E(7.5, 6.5, 5.5, 4.5, W); s.R(5, 10, 6, 3, W); s.R(4, 6, 3, 3, INK); s.R(9, 6, 3, 3, INK); s.R(7, 9, 2, 1, INK); s.R(6, 12, 1, 1, INK); s.R(9, 12, 1, 1, INK);
  },
  shield(s) {
    const C = '#56b4e9';
    rows(s, 2, C, [[3, 10], [3, 10], [3, 10], [3, 10], [3, 10], [3, 10], [4, 8], [4, 8], [5, 6], [5, 6], [6, 4], [7, 2]]);
    s.R(3, 2, 10, 1, lit(C, 0.5)); s.R(7, 3, 2, 10, WHITE); s.R(4, 6, 8, 2, WHITE);
  },
  heart(s) {
    const C = '#ff5d6c';
    rows(s, 3, C, [[3, 3], [2, 5], [2, 12], [2, 12], [2, 12], [3, 10], [4, 8], [5, 6], [6, 4], [7, 2]]); rows(s, 3, C, [[10, 3], [9, 5]]);
    s.R(4, 5, 2, 1, '#ffc2c8'); s.R(3, 6, 1, 1, '#ffc2c8');
  },
  fort(s) {
    for (const x of [2, 10]) { s.R(x, 4, 4, 10, STEEL); s.R(x, 2, 1, 2, STEEL); s.R(x + 3, 2, 1, 2, STEEL); s.R(x, 4, 1, 10, lit(STEEL, 0.4)); s.R(x + 1, 7, 2, 2, INK); }
    s.R(6, 7, 4, 7, lit(STEEL, -0.25)); s.R(6, 7, 4, 1, GOLD); s.R(7, 10, 2, 4, INK);
  },
  core(s) { s.E(7.5, 12, 5.5, 2, STEEL); s.R(6, 8, 4, 4, lit(STEEL, 0.25)); s.ball(7.5, 5.5, 4, 4, GOLD); },
  moon(s) { // a disc with a smaller one bitten out of its right side
    for (let y = 2; y <= 13; y++) {
      const a = Math.sqrt(36 - (y - 7.5) ** 2), b = Math.abs(y - 6) < 5 ? Math.sqrt(25 - (y - 6) ** 2) : 0;
      const x0 = Math.round(7.5 - a), x1 = Math.round(b ? 10.5 - b : 7.5 + a);
      if (x1 > x0) s.R(x0, y, x1 - x0, 1, y < 6 ? '#fff6cf' : '#f0dc8c');
    }
  },
  flag(s) { s.R(3, 2, 2, 12, '#8a5a34'); s.R(5, 2, 8, 2, '#ff5a4f'); s.R(5, 4, 6, 2, '#ff5a4f'); s.R(5, 6, 8, 2, lit('#ff5a4f', -0.25)); s.R(5, 2, 8, 1, '#ff9a8f'); },
  fire(s) {
    rows(s, 2, '#ff7a2f', [[7, 2], [7, 3], [6, 4], [5, 6], [4, 8], [4, 8], [3, 10], [3, 10], [3, 10], [3, 10], [4, 8], [5, 6]]);
    rows(s, 7, GOLD, [[7, 2], [6, 4], [6, 4], [5, 6], [5, 6], [6, 4]]); s.R(7, 10, 2, 3, '#fffaf0');
  },
  star(s) {
    rows(s, 2, GOLD, [[7, 2], [7, 2], [6, 4], [2, 12], [3, 10], [4, 8], [5, 6], [4, 8], [4, 3], [3, 3], [3, 2]]); rows(s, 10, GOLD, [[9, 3], [10, 3], [11, 2]]);
    s.R(7, 3, 1, 4, lit(GOLD, 0.6)); s.R(4, 5, 4, 1, lit(GOLD, 0.6));
  },
  trophy(s) {
    s.R(4, 2, 8, 6, GOLD); s.R(5, 8, 6, 1, GOLD); s.R(6, 9, 4, 1, GOLD); s.R(7, 10, 2, 2, lit(GOLD, -0.3)); s.R(5, 12, 6, 2, GOLD);
    for (const x of [2, 12]) { s.R(x, 3, 2, 1, GOLD); s.R(x, 6, 2, 1, GOLD); } // the handles: the outline fills their middles
    s.R(2, 4, 1, 2, GOLD); s.R(13, 4, 1, 2, GOLD); s.R(5, 3, 1, 4, lit(GOLD, 0.6)); s.R(5, 12, 6, 1, lit(GOLD, 0.4));
  },
  lock(s) {
    s.R(5, 2, 6, 2, '#c3ccdb'); s.R(5, 4, 2, 3, '#c3ccdb'); s.R(9, 4, 2, 3, STEEL);
    s.R(3, 7, 10, 7, STEEL); s.R(3, 7, 10, 1, lit(STEEL, 0.45)); s.R(3, 13, 10, 1, lit(STEEL, -0.35)); s.R(7, 9, 2, 3, INK);
  },
  relic(s) { // an amulet on its chain: a gold setting round a violet stone with a rune cut in it
    for (const [x, y] of [[4, 1], [4, 2], [5, 3], [6, 4]]) { s.R(x, y, 1, 1, GOLD); s.R(15 - x, y, 1, 1, lit(GOLD, -0.3)); }
    rows(s, 5, GOLD, [[6, 4], [5, 6], [4, 8], [4, 8], [4, 8], [5, 6], [6, 4], [7, 2]]);
    rows(s, 6, lit(GOLD, 0.6), [[5, 2], [4, 1], [4, 1]]); rows(s, 10, lit(GOLD, -0.35), [[9, 2], [8, 2], [8, 1]]);
    rows(s, 7, VIOLET, [[6, 4], [6, 4], [6, 4], [7, 2]]); s.R(6, 7, 2, 1, '#ecd0ff');
    s.R(7, 7, 1, 3, WHITE); s.R(8, 8, 1, 1, WHITE); s.R(2, 8, 1, 1, '#fff4b8'); s.R(13, 8, 1, 1, '#fff4b8');
  },
  boss(s) { // a dark horned helm: bone horns, a gold crest and trim, red eyes
    const H = '#4b536e', B = '#e8e2d0';
    s.R(2, 5, 2, 3, B); s.R(1, 2, 2, 3, B); s.R(2, 1, 1, 1, B); s.R(12, 5, 2, 3, lit(B, -0.3)); s.R(13, 2, 2, 3, lit(B, -0.3)); s.R(13, 1, 1, 1, lit(B, -0.3));
    rows(s, 3, H, [[6, 4], [5, 6], [4, 8], [4, 8], [4, 8], [4, 8], [4, 8], [4, 8], [5, 6], [5, 6]]);
    s.R(4, 5, 1, 6, lit(H, 0.35)); s.R(11, 6, 1, 5, lit(H, -0.35));
    s.R(7, 2, 2, 5, GOLD); s.R(7, 2, 1, 5, lit(GOLD, 0.6)); s.R(4, 10, 8, 1, GOLD); s.R(5, 13, 6, 1, lit(GOLD, -0.3));
    s.R(5, 8, 2, 1, ALARM); s.R(9, 8, 2, 1, ALARM); s.R(6, 11, 1, 2, INK); s.R(9, 11, 1, 2, INK);
  },
  shrine(s) { // a stone chalice with a small flame standing in it
    rows(s, 1, '#ff7a2f', [[8, 1], [7, 2], [6, 3], [6, 4], [6, 4]]); s.R(7, 3, 2, 3, GOLD); s.R(7, 5, 1, 1, '#fffaf0');
    rows(s, 6, STEEL, [[3, 10], [3, 10], [4, 8], [5, 6]]); s.R(3, 6, 10, 1, lit(STEEL, 0.45)); s.R(11, 7, 2, 1, lit(STEEL, -0.3)); s.R(9, 8, 3, 1, lit(STEEL, -0.3));
    s.R(7, 10, 2, 2, lit(STEEL, -0.25)); s.R(4, 12, 8, 2, STEEL); s.R(4, 12, 8, 1, lit(STEEL, 0.4)); s.R(7, 7, 2, 1, ALARM);
  },
  map(s) { // a map folded in three, a dashed route on it to a red cross
    const P = '#e9dcb4';
    s.R(2, 3, 4, 10, P); s.R(6, 2, 4, 10, lit(P, -0.15)); s.R(10, 3, 4, 10, P); s.R(6, 2, 1, 10, lit(P, -0.35)); s.R(10, 3, 1, 10, lit(P, -0.35));
    for (const [x, y] of [[3, 11], [4, 9], [6, 8], [8, 7], [9, 5]]) s.R(x, y, 1, 1, '#8a5a34');
    s.R(11, 4, 1, 1, ALARM); s.R(13, 4, 1, 1, ALARM); s.R(12, 5, 1, 1, ALARM); s.R(11, 6, 1, 1, ALARM); s.R(13, 6, 1, 1, ALARM); s.R(3, 4, 2, 2, '#5ab0ff');
  },
  convoy(s) { // an armoured wagon on two wheels, a gold chest on top
    s.R(2, 6, 12, 5, '#4b536e'); s.R(2, 6, 12, 1, lit('#4b536e', 0.4)); s.R(4, 7, 3, 3, '#6b7390'); s.R(9, 7, 3, 3, '#6b7390');
    s.R(5, 3, 6, 3, '#b07a48'); s.R(5, 4, 6, 1, GOLD); s.R(7, 4, 2, 2, GOLD);
    for (const x of [4, 11]) { s.E(x, 12, 2, 2, '#272c40'); s.R(x, 12, 1, 1, '#b07a48'); }
  },
  blueprint(s) { // a sheet of blueprint, a grid on it and a tower drawn in white
    s.R(2, 2, 12, 12, '#2d5fa8'); s.R(2, 2, 12, 1, lit('#2d5fa8', 0.35)); for (let k = 4; k < 14; k += 3) { s.R(2, k, 12, 1, lit('#2d5fa8', 0.15)); s.R(k, 2, 1, 12, lit('#2d5fa8', 0.15)); }
    s.R(6, 5, 4, 1, WHITE); s.R(6, 5, 1, 7, WHITE); s.R(9, 5, 1, 7, WHITE); s.R(5, 11, 6, 1, WHITE); s.R(7, 7, 2, 2, '#bfe9ff'); s.R(12, 12, 2, 2, '#ecf3ff');
  },
  replay(s) { // a reel of film turning, an arrow round it
    s.E(7.5, 7.5, 5.5, 5.5, '#4b536e'); s.E(7.5, 7.5, 4, 4, '#8794ab'); s.E(7.5, 7.5, 1.2, 1.2, INK);
    for (const [x, y] of [[7, 4], [10, 7], [7, 10], [4, 7]]) s.R(x, y, 2, 2, INK);
    s.R(11, 1, 3, 1, GOLD); s.R(13, 1, 1, 3, GOLD); s.R(12, 2, 1, 1, GOLD); s.R(2, 12, 3, 1, GOLD); s.R(2, 10, 1, 3, GOLD);
  },
  medal(s) { // a gold medal on a ribbon of red and blue
    s.R(4, 1, 3, 6, '#ff5a4f'); s.R(9, 1, 3, 6, '#5ab0ff'); s.R(6, 5, 4, 2, lit(GOLD, -0.3));
    s.ball(7.5, 10, 4, 4, GOLD); s.R(7, 8, 2, 4, lit(GOLD, -0.35)); s.R(6, 8, 1, 3, '#fff4b8');
  },
  prism(s) { // a prism of glass, a beam going in white and out in colours
    rows(s, 3, '#bfe9ff', [[7, 2], [7, 2], [6, 4], [6, 4], [5, 6], [5, 6], [4, 8], [4, 8], [3, 10]]); s.R(7, 4, 1, 6, WHITE); s.R(3, 11, 10, 1, lit('#bfe9ff', -0.3));
    s.R(0, 7, 5, 1, WHITE); s.R(11, 6, 4, 1, ALARM); s.R(11, 7, 4, 1, GOLD); s.R(11, 8, 4, 1, EMERALD); s.R(11, 9, 4, 1, '#5ab0ff'); s.R(11, 10, 4, 1, VIOLET);
  },
  flame(s) { // one tall flame, blue at its root
    rows(s, 1, ALARM, [[8, 1], [7, 2], [7, 3], [6, 4], [6, 4], [5, 6], [5, 6], [4, 7], [4, 8], [4, 8], [4, 8], [5, 6], [6, 4]]);
    rows(s, 6, HOT, [[7, 2], [7, 2], [6, 4], [6, 4], [6, 4], [6, 4], [7, 2]]); s.R(7, 9, 2, 3, '#fff4b8'); s.R(6, 13, 4, 1, '#5ab0ff');
  },
  bramble(s) { // a thorned vine curling up, two leaves on it
    for (const [x, y] of [[3, 13], [4, 12], [5, 11], [6, 10], [6, 9], [7, 8], [8, 7], [9, 6], [9, 5], [10, 4], [11, 3]]) s.R(x, y, 2, 1, '#6b4428');
    for (const [x, y] of [[4, 11], [7, 9], [10, 5], [9, 7]]) s.R(x, y, 1, 1, '#dfe6f0');
    s.R(9, 9, 3, 2, '#7dbb55'); s.R(10, 8, 3, 1, '#5f8f4a'); s.R(3, 7, 3, 2, '#7dbb55'); s.R(2, 6, 3, 1, '#5f8f4a'); s.R(12, 2, 2, 2, '#e66199');
  },
  scroll(s) { // a sheet of parchment between two rolls, lines of ink on it and a crimson seal hanging in gold
    const P = '#e9dcb4', C = '#b08a58', D = lit(C, -0.4);
    s.R(3, 3, 10, 9, P); s.R(3, 3, 1, 9, lit(P, 0.35)); s.R(12, 4, 1, 8, lit(P, -0.2)); // the sheet, its left edge lit and its right in shade
    for (const y of [1, 11]) { s.R(2, y, 12, 3, C); s.R(2, y, 12, 1, lit(C, 0.35)); s.R(2, y + 2, 12, 1, D); s.R(1, y, 1, 3, D); s.R(14, y, 1, 3, D); } // the rolls, darker at their ends
    s.R(5, 5, 6, 1, INK); s.R(5, 7, 4, 1, INK); s.R(9, 7, 2, 1, '#8a5a34'); s.R(5, 9, 5, 1, '#8a5a34'); // the writing
    s.R(10, 12, 1, 2, GOLD); s.R(9, 13, 3, 2, '#c0303a'); s.R(9, 13, 1, 1, '#ff6a6a'); s.R(10, 14, 1, 1, GOLD); // the seal on its cord
  },
  book(s) { // a tome bound in leather, gold at its corners and clasp, its pages' edge showing, an ember's sigil burning on its cover
    const L = '#6b3b2e';
    s.R(3, 2, 10, 12, L); s.R(3, 2, 2, 12, lit(L, -0.35)); s.R(4, 2, 1, 12, lit(L, 0.25)); // the cover, its spine shaded down the left
    s.R(13, 3, 1, 10, '#e9dcb4'); s.R(13, 4, 1, 1, lit('#e9dcb4', -0.3)); s.R(13, 8, 1, 1, lit('#e9dcb4', -0.3)); s.R(13, 11, 1, 1, lit('#e9dcb4', -0.3)); // the pages' edge
    for (const [x, y] of [[5, 2], [11, 2], [5, 13], [11, 13]]) s.R(x, y, 2, 1, GOLD); s.R(12, 3, 1, 1, GOLD); s.R(12, 12, 1, 1, GOLD); // the corners
    s.R(13, 7, 2, 2, GOLD); s.R(14, 7, 1, 1, lit(GOLD, 0.6)); // the clasp
    rows(s, 5, '#ff7a2f', [[8, 1], [7, 3], [6, 5], [6, 5], [7, 3]]); rows(s, 6, GOLD, [[8, 1], [7, 3], [7, 3]]); s.R(8, 7, 1, 1, WHITE); // the sigil
    s.R(6, 11, 5, 1, lit(GOLD, -0.3));
  },
};
export const ACHIEVEMENT_ICONS = Object.keys(TROPHY_ICONS);
/** A trophy's icon, 16 x 16 and outlined, painted once. An id nobody has drawn gets the trophy cup. */
export function achievementIcon(id) {
  const known = Object.hasOwn(TROPHY_ICONS, id) ? id : 'trophy';
  return sprite('ach-' + known, 16, 16, TROPHY_ICONS[known]);
}

const wreckSprite = () => sprite('wreck', 48, 26, (s) => {
  const R = '#7a4a36', H = '#5c6478';
  s.ball(22, 16, 19, 8, H); s.ball(30, 12, 11, 7, R); s.R(8, 14, 12, 2, lit(H, -0.4)); s.R(26, 9, 9, 1, lit(R, 0.3)); s.R(34, 13, 2, 6, lit(R, -0.4));
  s.R(12, 6, 3, 9, H); s.R(12, 6, 1, 9, lit(H, 0.3)); s.R(15, 8, 8, 2, lit(H, -0.2)); s.R(20, 13, 4, 3, '#f2c66d'); s.R(20, 13, 4, 1, '#fff0b8');
  for (let i = 6; i < 40; i += 2) if (hash(i, 7) < 0.6) s.R(i, 8 + Math.abs(22 - i) / 4 - (i > 22 && i < 38 ? 3 : 0), 2, 2, '#f4f8fb');
});

/** A Scrap drop, 24 x 22: a strapped salvage crate rimmed in gold, a lit lens on its face, on two skids under a beacon post. */
const dropSprite = () => sprite('scrapdrop', 24, 22, (s) => {
  const B = '#5c6478', D = '#8a5a3c', PALE = '#fff4b8';
  s.R(3, 6, 18, 12, D); s.R(3, 7, 18, 2, lit(D, 0.3)); s.R(3, 14, 18, 2, lit(D, -0.35)); // the crate
  s.R(6, 7, 2, 9, B); s.R(16, 7, 2, 9, B); s.R(6, 7, 1, 9, lit(B, 0.3)); s.R(16, 7, 1, 9, lit(B, 0.3)); // its two straps
  s.R(2, 5, 20, 2, GOLD); s.R(2, 5, 20, 1, PALE); s.R(2, 16, 20, 2, GOLD); s.R(2, 17, 20, 1, lit(GOLD, -0.3)); // a gold rim above and below
  s.R(10, 9, 4, 4, GOLD); s.R(10, 9, 4, 1, PALE); s.R(11, 10, 2, 2, WHITE); // the lens
  s.R(4, 18, 4, 2, B); s.R(16, 18, 4, 2, B); s.R(11, 2, 2, 3, B); s.R(10, 1, 4, 1, GOLD); // skids, and the beacon post
});

/**
 * The ground for the whole map in one mood: soft drifts from smooth noise, trodden warm ground round each Ember with a
 * hearth of flagstones inside a ring of carved bricks, a mosaic dais where the Core stands, surf along the shore, then
 * sparse tufts and stones. Built once per mood, about 3 million pixels. Nothing here is in a team's colour: the ground
 * is kept when high contrast changes those.
 */
const grounds = [];
const HEARTH = 26, BRICKS = 31, DAIS = 30; // art pixels: the flagstones' edge, the brick ring's, the dais's
const RUNES = [[[0, -1], [0, 0], [0, 1], [1, -1]], [[-1, -1], [0, 0], [1, 1], [1, -1]], [[0, -1], [-1, 0], [1, 0], [0, 1]]];
export function ground(mood, mapState) {
  if (mapState) return terrain(ground(mood), mood, mapState); // a map's terrain, painted over the mood's ground and kept
  if (grounds[mood]) return grounds[mood];
  const M = MOODS[mood], w = WORLD.w * PX, h = WORLD.h * PX, c = newCanvas(w, h), x = c.getContext('2d'), img = x.createImageData(w, h), d = img.data;
  const stone = mix(M.warm, M.det, 0.3), mortar = mix(M.warm, M.det, 0.75), foam = mix(M.water, M.hi, 0.55);
  const tones = [M.lo, mix(M.g, M.lo, 0.5), M.g, mix(M.g, M.hi, 0.5), M.hi, mix(M.warm, M.g, 0.5), M.warm, M.water, lit(M.water, 0.2), lit(M.lo, -0.35), M.hi,
    stone, mix(M.warm, M.hi, 0.45), mortar, foam, mix(M.g, M.det, 0.22), mix(M.g, M.hi, 0.35), mix(M.g, M.det, 0.5)].map(rgb); // 11 stone, 12 lit stone, 13 mortar, 14 foam, 15 to 17 the dais
  const ease = (t) => t * t * (3 - 2 * t);
  const grid = (n, ox) => {
    const cols = Math.ceil(w / n) + 2, rows = Math.ceil((h * 1.5) / n) + 2, v = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) v[j * cols + i] = hash(i + ox, j);
    const gx = new Int32Array(w), fx = new Float64Array(w);
    for (let i = 0; i < w; i++) { gx[i] = Math.floor(i / n); fx[i] = ease(i / n - gx[i]); }
    return { n, cols, v, gx, fx };
  };
  const big = grid(46, 0), small = grid(17, 99);
  const bv = big.v, bgx = big.gx, bfx = big.fx, sv = small.v, sgx = small.gx, sfx = small.fx;
  const invPx = 1 / PX, rIn2 = (ARENA.r - 11) ** 2, rOut2 = (ARENA.r + 13) ** 2, TAU = Math.PI * 2;
  const bases = TEAMS.map((T) => ({ x: Math.round(T.x * PX), y: Math.round(T.y * PX) }));
  const midX = Math.round(ARENA.x * PX), midY = Math.round(ARENA.y * PX);
  for (let j = 0; j < h; j++) {
    const py = j * 1.5;
    const bgy = Math.floor(py / 46), bfy = ease(py / 46 - bgy), br0 = bgy * big.cols, br1 = br0 + big.cols;
    const sgy = Math.floor(py / 17), sfy = ease(py / 17 - sgy), sr0 = sgy * small.cols, sr1 = sr0 + small.cols;
    const ay = j * invPx - ARENA.y, ay2 = ay * ay;
    const rowBases = bases.filter((b) => Math.abs((j - b.y) * 1.25) <= 60);
    let k = j * w * 4;
    for (let i = 0; i < w; i++, k += 4) {
      const bi = br0 + bgx[i], bi1 = br1 + bgx[i], bfxI = bfx[i];
      const ba = bv[bi], bb = bv[bi + 1], bc = bv[bi1], bd = bv[bi1 + 1];
      const si = sr0 + sgx[i], si1 = sr1 + sgx[i], sfxI = sfx[i];
      const sa = sv[si], sb = sv[si + 1], sc = sv[si1], sd = sv[si1 + 1];
      const n = (ba + (bb - ba) * bfxI + (bc - ba) * bfy + (ba - bb - bc + bd) * bfxI * bfy) * 0.65
        + (sa + (sb - sa) * sfxI + (sc - sa) * sfy + (sa - sb - sc + sd) * sfxI * sfy) * 0.35;
      let t = n > 0.7 ? 4 : n > 0.62 ? 3 : n < 0.29 ? 0 : n < 0.36 ? 1 : 2;
      // At the arena's edge: wet pebbles thinning inland, a dark shore, a line of surf, shallows, a broken line of
      // foam, then open water with ripples.
      const ax = i * invPx - ARENA.x, ad2 = ax * ax + ay2;
      if (ad2 > rIn2) {
        if (ad2 >= rOut2) t = n > 0.66 && hash(i >> 2, j) < 0.5 ? 8 : 7;
        else {
          const out = Math.hypot(ax, ay) - ARENA.r;
          if (out < -6) { if (hash(i, j) < (out + 11) / 8) t = 9; }
          else t = out < 0 ? 9 : out < 4 ? 10 : out < 9 ? 8 : hash(i >> 2, j >> 1) < 0.4 ? 14 : 7;
        }
      }
      // The Core's dais: rings of tiles in two tones, each ring cut into more tiles than the one inside it.
      const mx = i - midX, my = j - midY;
      if (mx < DAIS && mx > -DAIS && my < DAIS && my > -DAIS) {
        const dist = Math.hypot(mx, my);
        if (dist < DAIS) {
          const band = Math.floor(dist / 6), turn = (Math.atan2(my, mx) / TAU + 0.5) * Math.max(1, band * 6) + band * 0.5;
          t = dist >= DAIS - 2 || (band && dist - band * 6 < 1) ? 17 : (band + Math.floor(turn)) & 1 ? 15 : 16;
        }
      }
      for (let b = 0; b < rowBases.length; b++) {
        const dx = i - rowBases[b].x;
        if (dx > 60 || dx < -60) continue;
        const ly = j - rowBases[b].y, dy = ly * 1.25;
        const dist = Math.hypot(dx, dy);
        if (dist < HEARTH) { // the hearth: flagstones laid like bricks, each lit along its top edge
          const row = Math.floor(ly / 5), across = dx + (row & 1) * 4, inRow = wrap(ly, 5);
          t = inRow === 0 || wrap(across, 8) === 0 ? 13 : inRow === 1 || hash(Math.floor(across / 8) + 50, row + 50) < 0.3 ? 12 : 11;
        } else if (dist < BRICKS) { // and round it a ring of bricks, the runes cut into them drawn below
          const turn = (Math.atan2(dy, dx) / TAU + 0.5) * 20;
          t = dist < HEARTH + 1 || dist >= BRICKS - 1 || turn - Math.floor(turn) < 0.1 ? 13 : dist < HEARTH + 2.5 ? 12 : 11;
        } else if (dist < 46) t = dist < 34 || hash(i, j) < 0.7 ? 6 : 5;
        else if (dist < 58 && hash(i, j) < (58 - dist) / 14) t = 5;
      }
      const col = tones[t];
      d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  const s = pen(x), detDark = lit(M.det, -0.2), detLight = lit(M.det, 0.4);
  const paved = (i, j) => Math.hypot(i - midX, j - midY) < DAIS + 3 || bases.some((b) => Math.hypot(i - b.x, (j - b.y) * 1.25) < BRICKS + 3);
  bases.forEach((b, n) => { // a rune on every other brick: cut dark, with one fleck of gold left in it
    for (let k = 0; k < 20; k += 2) {
      const a = ((k + 0.55) / 20 - 0.5) * TAU, rx = b.x + Math.cos(a) * (HEARTH + 2.5), ry = b.y + (Math.sin(a) * (HEARTH + 2.5)) / 1.25;
      RUNES[Math.floor(hash(k, n + 40) * RUNES.length)].forEach(([u, v], q) => s.R(rx + u, ry + v, 1, 1, q ? lit(stone, -0.45) : mix(M.warm, GOLD, 0.6)));
    }
  });
  for (let k = 0; k < 24; k++) { // studs where the Core's ring will lie
    const a = (k / 24) * TAU, sx = midX + Math.cos(a) * CORE_DEF.radius * PX, sy = midY + Math.sin(a) * CORE_DEF.radius * PX;
    s.R(sx - 1, sy - 1, 2, 2, mix(M.g, M.det, 0.5)); s.R(sx - 1, sy - 1, 1, 1, M.hi);
  }
  for (let k = 0; k < 260; k++) { // wave crests on the open water
    const a = scatterX(k) * TAU, far = (ARENA.r + 18 + scatterY(k) * 70) * PX, wx = midX + Math.cos(a) * far, wy = midY + Math.sin(a) * far;
    s.R(wx, wy, 4, 1, foam); s.R(wx + 1, wy - 1, 2, 1, lit(M.water, 0.35));
  }
  for (let j = 0; j < h; j += 5) for (let i = 0; i < w; i += 5) {
    const r = hash(i + 7, j + 3);
    if (!inArena(i * invPx, j * invPx, 12) || (r < 0.05 && paved(i, j))) continue;
    if (r < 0.02) { s.R(i, j, 3, 1, M.det); s.R(i + 1, j - 1, 1, 1, M.det); }
    else if (r < 0.03) { s.E(i, j, 2.5, 1.8, detDark); s.R(i - 1, j - 1, 2, 1, detLight); }
    else if (r < 0.05) s.R(i, j, 2, 1, M.hi);
  }
  return (grounds[mood] = c);
}

/** Painters for one target canvas. Positions are art pixels on that canvas. */
export function createArt(g) {
  const S = pen(g);
  const put = (c, cx, footY, scale = 1) => g.drawImage(c, Math.round(cx - (c.width * scale) / 2), Math.round(footY - c.height * scale), c.width * scale, c.height * scale);
  const shadow = (x, y, rx) => { g.globalAlpha = 0.22; S.E(x, y, rx, rx * 0.4, '#141a33'); g.globalAlpha = 1; };
  function meter(x, y, w, frac, col, h = 3) {
    frac = clamp(frac, 0, 1);
    S.R(x - 1, y - 1, w + 2, h + 2, INK); S.R(x, y, w, h, '#343b55');
    const f = Math.round(w * frac); S.R(x, y, f, h, col); S.R(x, y, f, 1, lit(col, 0.45)); if (h > 2) S.R(x, y + h - 1, f, 1, lit(col, -0.3));
  }
  /** A circle of dots: every `gap`-th art pixel of the arc from a0, `turn` of the way round. */
  function ring(x, y, r, col, { gap = 1, turn = 1, a0 = 0, thick = 1 } = {}) {
    const n = Math.max(8, Math.round(Math.PI * 2 * r));
    for (let k = 0; k < n * turn; k += gap) { const a = a0 + (k / n) * Math.PI * 2; S.R(x + Math.cos(a) * r - thick / 2, y + Math.sin(a) * r - thick / 2, thick, thick, col); }
  }
  function gun(kind, x, y, aim) {
    const len = kind === 'prism' ? 17 : kind === 'dart' ? 15 : kind === 'anvil' ? 10 : 9, thick = kind === 'anvil' ? 4 : 3, hy = y - 11;
    const ca = Math.cos(aim), sa = Math.sin(aim);
    for (let k = 5; k < len; k++) S.R(x + ca * k - thick / 2, hy + sa * k - thick / 2, thick, thick, INK);
    for (let k = 5; k < len - 1; k++) S.R(x + ca * k - 0.5, hy + sa * k - 1, thick - 2, 1, k > len - 4 ? '#c3ccdb' : STEEL);
  }
  /** A team's shape, 5 art pixels across and centred on (x, y): Amber's triangle, Azure's square, Jade's disc. Drawn only in high contrast. */
  function pip(team, x, y) {
    if (!marked) return;
    S.R(x - 3, y - 3, 7, 7, INK);
    if (team === 0) [1, 3, 5].forEach((w, j) => S.R(x - (w - 1) / 2, y - 2 + j * 2 - (j ? 1 : 0), w, j ? 2 : 1, '#ffffff'));
    else if (team === 1) S.R(x - 2, y - 2, 5, 5, '#ffffff');
    else { S.R(x - 1, y - 2, 3, 5, '#ffffff'); S.R(x - 2, y - 1, 5, 3, '#ffffff'); }
  }
  /** The white of a hit: four sparks thrown out from the corners of a box rx by ry about (cx, cy). */
  function struck(cx, cy, rx, ry) {
    for (const [i, j] of DIAGONALS) { S.R(cx + i * rx - 1, cy + j * ry - 1, 2, 2, WHITE); S.R(cx + i * (rx + 2), cy + j * (ry + 2), 1, 1, WHITE); }
  }
  /** A splinter of ice, 3 x 5, centred on (x, y). */
  function shard(x, y) {
    S.R(x - 1, y - 3, 3, 7, INK); S.R(x - 2, y - 2, 5, 5, INK);
    S.R(x, y - 2, 1, 5, ICE); S.R(x - 1, y - 1, 3, 3, ICE); S.R(x, y - 1, 1, 2, WHITE);
  }
  /** A glint: a white cross five art pixels across, centred on (x, y). */
  function star(x, y) { S.R(x - 2, y, 5, 1, WHITE); S.R(x, y - 2, 1, 5, WHITE); }
  /** Brackets in one colour on the four corners of a structure's tile, outlined: gold for Tier 2, red for Tier 3. */
  function brackets(x, y, col) {
    for (const [i, j] of CORNERS) {
      const cx = x + i * (TILE - 1), cy = y + j * (TILE - 1), dx = i ? -1 : 1, dy = j ? -1 : 1;
      S.R(cx - 1, cy - 1, 3, 3, INK); S.R(cx + dx * 2 - 1, cy - 1, 3, 3, INK); S.R(cx - 1, cy + dy * 2 - 1, 3, 3, INK);
      S.R(cx, cy, 1, 1, col); S.R(cx + dx, cy, 1, 1, col); S.R(cx + dx * 2, cy, 1, 1, col); S.R(cx, cy + dy, 1, 1, col); S.R(cx, cy + dy * 2, 1, 1, col);
    }
  }
  /** A soft additive glow, for fire. */
  function glow(x, y, r, col, a) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = a; g.globalCompositeOperation = 'lighter'; g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  }
  const helpers = { g, S, ring, meter, shadow, glow, pip, star, put, heroSprite };
  const thaw = createThawArt(helpers), thawBiomes = createThawBiomeArt(helpers), extra = createExtraArt({ ...helpers, blueprintTile: thaw.thawBlueprintTile });
  return {
    ...extra, // the expansion's painters: mortar, relay, jumppad, hazard, zone, conduit, convoy, merchant, grove, lore, pingWheel, pingBeacon, heatmap,
    // ambient (a biome's air over the view), blueprintPreview (a blueprint card's thumbnail) and analyticsChart (the end screen's trend)
    ...thaw, // the Thaw's: arc_beacon, lamp, press, trioCrest and the thaw* painters that the ones below fall back on
    ...thawBiomes, // tideOverlay, conveyorOverlay, crystalOverlay, weatherThaw and ambientThaw
    ...createMarchArt(helpers), // marchTrack, marchAnchor, marchRing and marchCradle
    ...createCampaignArt(g), // the campaign's: cradle, beacon, portrait, warTable and cutsceneBackdrop
    /** An area from the snapshot (s.zones). One nobody knows gets a plain dotted ring in its team's colour. */
    zone(z, x, y, t = 0) {
      if (extra.zone(z, x, y, t) || thaw.thawZone(z, x, y, t)) return;
      g.globalAlpha = 0.6; ring(x, y, 12, TEAMS[z.team]?.color ?? GOLD, { gap: 3, a0: t / 600 }); g.globalAlpha = 1;
    },
    /** An adjacency synergy's link, from (x1, y1) to (x2, y2). */
    conduit(x1, y1, x2, y2, kind, t = 0) { extra.conduit(x1, y1, x2, y2, kind, t, thaw.thawConduitColor(kind)); },
    /** A biome's air over the whole view, W by H. Returns whether it knew the map. */
    ambient(mapId, W, H, t) { return extra.ambient(mapId, W, H, t) || thawBiomes.ambientThaw(mapId, W, H, t); },
    S, meter, ring, pip, glow,
    /**
     * x, y: where the hero's feet are. h is the hero from the snapshot. flash: it was hit this frame. sprint: it is
     * sprinting (h.sprint says so too). dir: the way it runs, for the streaks it leaves; the way it aims, if not given.
     * coreBuff: it carries the Core Blessing. unity, goldrush: it carries those power-ups. tempo, haste: so do
     * h.tempo and h.haste, for a caller that knows sooner.
     */
    hero(h, x, y, aim, { walking, mine, t = 0, aegis, flash, sprint, coreBuff, dir = aim, unity, goldrush, tempo, haste } = {}) {
      const T = TEAMS[h.team].color;
      shadow(x, y, 9);
      if (aegis) ring(x, y - 10, 23, '#bfe9ff', { gap: 2, a0: t / 250, thick: 2 });
      if (h.fortify > 0) ring(x, y - 10, 19, '#ffe9a8', { gap: 2, a0: t / 300, thick: 2 });
      if (h.overdrive > 0) ring(x, y - 10, 17, '#ff7ad9', { gap: 3, a0: -t / 120, thick: 2 });
      if (h.rush > 0) ring(x, y - 10, 15, '#5ad1ff', { gap: 4, a0: t / 90, thick: 2 });
      if (h.fury > 0) ring(x, y - 10, 21, ALARM, { gap: 5, a0: -t / 200, thick: 2 }); // --bad, as the HUD shows Fury
      if (h.chill > 0) { // chilled: a ring of frost at the feet, and flakes going slowly round
        ring(x, y - 1, 11, ICE, { gap: 3, a0: -t / 700 });
        for (let k = 0; k < 4; k++) { const a = t / 600 + k * 1.57, px = x + Math.cos(a) * 12, py = y - 12 + Math.sin(a) * 9; S.R(px - 1, py, 3, 1, ICE); S.R(px, py - 1, 1, 3, ICE); S.R(px, py, 1, 1, WHITE); }
      }
      if (h.sprint > 0 || sprint) { // sprinting: a flat ring of cyan and gold thrown out round the feet, and four streaks left behind
        for (let k = 0; k < 12; k++) {
          const a = t / 70 + k * 0.5236, px = x + Math.cos(a) * 12 - 1, py = y + Math.sin(a) * 5 - 1;
          S.R(px, py + 1, 2, 2, INK); S.R(px, py, 2, 2, k % 2 ? GOLD : ICE);
        }
        const bx = -Math.cos(dir), by = -Math.sin(dir);
        for (let k = 0; k < 4; k++) { // each white where it starts and cyan behind, over a line of ink so that it shows on snow
          const off = (k - 1.5) * 5, from = 9 + ((t / 30 + k * 5) % 8), len = k % 2 ? 6 : 9, lx = x + bx * from - by * off, ly = y - 11 + by * from + bx * off;
          for (let d = 0; d < len; d++) { S.R(lx + bx * d, ly + by * d + 1, 1, 1, INK); S.R(lx + bx * d, ly + by * d, 1, 1, d < 3 ? WHITE : ICE); }
        }
      }
      if (coreBuff) { g.globalAlpha = 0.9; ring(x, y - 25, 10, GOLD, { gap: 6, a0: t / 500 }); g.globalAlpha = 1; } // the Core Blessing: motes of gold going round the head
      if (unity) { // Unity: a wide halo of gold turning slowly, and four sparkles in the prism's colours going the other way
        ring(x, y - 12, 26, GOLD, { gap: 3, a0: t / 450, thick: 2 });
        for (let k = 0; k < 4; k++) { const a = -t / 300 + k * 1.5708, px = x + Math.cos(a) * 26, py = y - 12 + Math.sin(a) * 26; S.R(px - 2, py - 1, 5, 3, INK); S.R(px - 1, py - 2, 3, 5, INK); S.R(px - 1, py, 3, 1, PRISM[k]); S.R(px, py - 1, 1, 3, PRISM[k]); S.R(px, py, 1, 1, WHITE); }
      }
      if (goldrush) for (let k = 0; k < 3; k++) { // Gold Rush: motes of gold that rise past it and start again, one glinting white
        const rise = (t / 45 + k * 11) % 32, px = x + (k - 1) * 9 + Math.round(Math.sin(t / 300 + k * 2)), py = y - 4 - rise;
        S.R(px - 1, py - 1, 4, 4, INK); S.R(px, py, 2, 2, GOLD); S.R(px, py, 1, 1, rise < 16 ? WHITE : '#fff4b8');
      }
      if (h.tempo > 0 || tempo) for (const side of [-1, 1]) { // Tempo: a pair of strike slashes either side of it, magenta with white heads, that flicker
        const on = (Math.floor(t / 90) + (side > 0 ? 1 : 0)) % 2, bx = x + side * (11 + on), by = y - 18;
        for (let d = 0; d < 5; d++) { S.R(bx + side * d - 1, by + d * 2 - 1, 3, 3, INK); }
        for (let d = 0; d < 5; d++) S.R(bx + side * d, by + d * 2, 1, 2, d < 2 ? WHITE : MAGENTA);
      }
      if (h.haste > 0 || haste) for (let k = 0; k < 3; k++) { // Haste: green speed lines at the feet, streaming back on both sides
        const run = (t / 40 + k * 3) % 6, len = k === 1 ? 6 : 4;
        for (const side of [-1, 1]) { const lx = x + side * (9 + run) - (side < 0 ? len : 0), ly = y - 4 + k * 2; S.R(lx - 1, ly - 1, len + 2, 3, INK); S.R(lx, ly, len, 1, EMERALD); S.R(side < 0 ? lx + len - 1 : lx, ly, 1, 1, WHITE); }
      }
      const up = Math.sin(aim) < 0;
      if (up) gun(h.kind, x, y, aim);
      // The sprite goes down in two pieces, so that a hero standing still can breathe: every 0.9 s the body sinks one
      // art pixel onto legs that stay where they are. Heroes are out of step with each other by their slot.
      const c = heroSprite(h.kind, h.team, walking ? 1 + (Math.floor(t / 180) % 2) : 0, h.aspect), sx = Math.round(x - c.width / 2), sy = Math.round(y + 1 - c.height);
      const breath = walking ? 0 : Math.floor((t + (h.i | 0) * 333) / 900) % 2;
      const body = (img) => { g.drawImage(img, 0, 23, 26, 8, sx, sy + 23, 26, 8); g.drawImage(img, 0, 0, 26, 23, sx, sy + breath, 26, 23); };
      body(c);
      if (flash) { g.globalAlpha = 0.85; body(white(c)); g.globalAlpha = 1; struck(x, y - 14, 12, 14); }
      if (!up) gun(h.kind, x, y, aim);
      extra.heroStatus(h, x, y, t);
      thaw.thawStatus(h, x, y, t, 13);
      if (h.stun > 0) for (let k = 0; k < 3; k++) { const a = t / 200 + k * 2.1; S.R(x + Math.cos(a) * 9 - 1, y - 30 + Math.sin(a) * 3, 2, 2, '#9fd0ff'); }
      meter(x - 9, y - 36, 18, h.hp / h.max, T);
      pip(h.team, x - 15, y - 35);
      if (coreBuff) { // and a gold diamond at the end of the health bar, which glints
        const bx = x + 14, by = y - 35;
        S.R(bx - 2, by - 1, 5, 3, INK); S.R(bx - 1, by - 2, 3, 5, INK); S.R(bx - 1, by, 3, 1, GOLD); S.R(bx, by - 1, 1, 3, GOLD); S.R(bx, by, 1, 1, '#fff4b8');
        if (Math.floor(t / 130) % 10 < 2) star(bx, by);
      }
      if (h.shieldMax) { const w = Math.round(18 * h.shield / h.shieldMax); S.R(x - 10, y - 40, 20, 3, INK); S.R(x - 9, y - 39, w, 1, '#bfe9ff'); }
      if (mine) { S.R(x - 2, y - (h.shieldMax ? 47 : 44), 5, 3, INK); S.R(x - 1, y - (h.shieldMax ? 46 : 43), 3, 1, '#ffffff'); S.R(x, y - (h.shieldMax ? 45 : 42), 1, 2, '#ffffff'); }
    },
    /** shieldMax: what an Ash Storm's shield is at full tonight (it grows with the night), to measure e.shield against. */
    /**
     * shieldMax: what an Ash Storm's shield is at full tonight (it grows with the night), to measure e.shield against.
     * opts.flash: it was hit this frame. An elite (e.elite) wears its affix: Plated a gold crown and plates that glint,
     * Frenzied a crown of flame inside a beating red ring, Frost a crown of ice and shards that hang about it.
     */
    enemy(e, x, y, t, shieldMax = e.shield, opts) {
      const f = Math.floor(t / 150 + e.id) % 2, big = isBig(e.type), c = enemySprite(e.type, f, e.stun > 0), scale = big ? bigScale(e) : 1;
      const H = c.height * scale, R = (c.width * scale) / 2, mid = y + 2 - H / 2, beat = Math.floor(t / 160) % 2, id = e.id | 0;
      shadow(x, y, (c.width * scale) / 2.4);
      if (e.frost > 0) { g.globalAlpha = 0.85; ring(x, y, R * 0.7, ICE, { gap: 3, a0: -t / 700 }); g.globalAlpha = 1; } // slowed by a Frost Pylon: frost on the ground under it
      if (e.elite === 'frenzied') { g.globalAlpha = beat ? 1 : 0.6; ring(x, mid, R + 2 + beat, ALARM, { gap: 4, a0: t / 260, thick: scale + 1 }); g.globalAlpha = 1; }
      if (e.mirage) g.globalAlpha = 0.5; // a Void Weaver's mirage is a ghost of it
      put(c, x, y + 2, scale);
      g.globalAlpha = 1;
      if (opts?.flash) { g.globalAlpha = 0.85; put(white(c), x, y + 2, scale); g.globalAlpha = 1; struck(x, mid, R + 1, H / 2 + 1); }
      if (e.elite === 'plated') {
        for (const side of [-1, 1]) { // a gold plate on each shoulder, lit along its top
          const px = Math.round(x + side * R * 0.62 - 1.5 * scale), py = Math.round(mid - H * 0.22 - scale);
          S.R(px - 1, py - 1, 3 * scale + 2, 2 * scale + 2, INK); S.R(px, py, 3 * scale, 2 * scale, GOLD); S.R(px, py, 3 * scale, scale, '#fff4b8');
        }
        for (let k = 0; k < 3; k++) if ((Math.floor(t / 110) + k * 3) % 9 < 2) { // and now and then a glint on its edge
          const a = hash(k, id) * Math.PI * 2, gx = x + Math.cos(a) * R * 0.8, gy = mid + Math.sin(a) * H * 0.4;
          S.R(gx - 1, gy, 3, 1, WHITE); S.R(gx, gy - 1, 1, 3, WHITE);
        }
      } else if (e.elite === 'frost') {
        for (let k = 0; k < 4; k++) { const a = -2.5 + k * 1.63; shard(x + Math.cos(a) * (R + 1), mid + Math.sin(a) * (H / 2 - 1) + Math.round(Math.sin(t / 400 + k))); }
      }
      if (e.frost > 0) for (let k = 0; k < 3; k++) { // and flakes going slowly round its edge
        const a = t / 600 + k * 2.09 + id, px = x + Math.cos(a) * R * 0.9, py = mid + Math.sin(a) * H * 0.35;
        S.R(px - 1, py, 3, 1, ICE); S.R(px, py - 1, 1, 3, ICE); S.R(px, py, 1, 1, WHITE);
      }
      // Brittle (it takes more damage): jagged splinters of ice stand out of it all round, white at the tip, long and
      // short by turns, and one of them glints. Outlined, because the ground of a Frostfall match is nearly as pale.
      if (e.brittle > 0 && !(e.deepBrittle > 0)) for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 6; k++) {
        const a = k * 1.047 + 0.45 + (id % 3) * 0.3, ca = Math.cos(a), sa = Math.sin(a), len = k % 2 ? 5 : 7; // a boss's are twice the size, as it is
        const bx = x + ca * R * 0.78, by = mid + sa * H * 0.42;
        for (let d = 0; d < len; d++) {
          const jag = d % 3 === 1 ? 1 : 0, size = (d < len - 2 ? 2 : 1) * scale, px = bx + (ca * d - sa * jag) * scale, py = by + (sa * d + ca * jag) * scale;
          if (pass) S.R(px, py, size, size, d >= len - 2 ? WHITE : d ? '#e8fbff' : ICE); else S.R(px - 1, py - 1, size + 2, size + 2, INK);
        }
        if (pass && (Math.floor(t / 110) + k * 2) % 12 < 2) { const tx = bx + ca * len * scale, ty = by + sa * len * scale; S.R(tx - 1, ty, 3, 1, WHITE); S.R(tx, ty - 1, 1, 3, WHITE); }
      }
      // Deep Brittle (a Tier 3 Frost Pylon's), in place of those: eight longer splinters, white along the spine and ice
      // between, each with a barb, inside a halo of ice that beats; two of them glint at a time. Outlined, as those are.
      if (e.deepBrittle > 0) {
        g.globalAlpha = beat ? 0.9 : 0.55; ring(x, mid, R + 3 + beat, ICE, { gap: 3, a0: -t / 400, thick: scale }); g.globalAlpha = 1;
        for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 8; k++) {
          const a = k * 0.785 + 0.2 + (id % 3) * 0.3, ca = Math.cos(a), sa = Math.sin(a), len = k % 2 ? 7 : 10;
          const bx = x + ca * R * 0.78, by = mid + sa * H * 0.42;
          for (let d = 0; d < len; d++) {
            const size = (d < len - 3 ? 2 : 1) * scale, px = bx + ca * d * scale, py = by + sa * d * scale;
            if (pass) S.R(px, py, size, size, d >= len - 3 || d % 2 ? WHITE : ICE); else S.R(px - 1, py - 1, size + 2, size + 2, INK);
          }
          const qx = bx + (ca * len * 0.45 - sa * 2) * scale, qy = by + (sa * len * 0.45 + ca * 2) * scale; // the barb
          if (pass) S.R(qx, qy, scale, scale, ICE); else S.R(qx - 1, qy - 1, scale + 2, scale + 2, INK);
          if (pass && (Math.floor(t / 90) + k * 2) % 8 < 2) star(bx + ca * len * scale, by + sa * len * scale);
        }
      }
      // Shred (its armour broken): three claw slashes across its body, orange with red ends, outlined, drawn over frost and
      // Brittle so that it reads with them; a boss's are twice the size, as it is.
      if (e.shred > 0) for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 3; k++) {
        const len = 6, bx = x - R * 0.35 + (k - 1) * 3 * scale, by = mid - 3 * scale;
        for (let d = 0; d < len; d++) {
          const px = bx + d * scale, py = by + d * scale + (k === 1 ? -scale : 0);
          if (pass) S.R(px, py, scale, scale, d === 0 || d === len - 1 ? ALARM : HOT); else S.R(px - 1, py - 1, scale + 2, scale + 2, INK);
        }
      }
      if (Object.hasOwn(THAW_ENEMY_ART, e.type)) { extra.enemyStatus(e, x, y, t, H, scale); thaw.thawEnemyOver(e, x, y, t, mid, H, R, scale); } // not enemyOver: it would draw a Void Weaver's beam over a Hollow Star's
      else { extra.enemyOver(e, x, y, t, mid, H, R, scale); thaw.thawStatus(e, x, y, t, H / 2, scale); }
      if (e.elite === 'plated' || e.elite === 'frenzied' || e.elite === 'frost') put(crownSprite(e.elite, e.elite === 'frenzied' ? Math.floor(t / 120) % 2 : 0), x, y - H - (big ? 8 : 6), scale);
      if (e.hp < e.max) meter(x - 9 * scale, y - H - 3, 18 * scale, e.hp / e.max, '#e58cff', big ? 3 : 2);
      if (e.shield) meter(x - 9 * scale, y - H - (big ? 7 : 6), 18 * scale, e.shield / shieldMax, '#bfe9ff', 2); // an Ash Storm's shield, over the health it guards
    },
    /** Eyes that show through the dark: --gold, as the sprite's own are. */
    eyes(e, x, y) {
      if (Object.hasOwn(BOSS, e.type)) { // a boss's are where its sprite has them: the sprite stands on y + 2, twice its size
        const { w, h, eye: [ex, ey, ew] } = BOSS[e.type], z = bigScale(e);
        for (const px of [ex, w - ex - ew]) S.R(x + (px - w / 2) * z, y + 2 - (h - ey) * z, ew * z, 2 * z, GOLD);
        return;
      }
      if (Object.hasOwn(ENEMY_ART, e.type)) { // the new ones' are where their sprites have them, as a boss's are
        const { w, h, eye: [ex, ey] } = ENEMY_ART[e.type], off = w / 2 - ex, up = h - 2 - ey;
        S.R(x - off, y - up, 2, 2, GOLD); S.R(x + off - 2, y - up, 2, 2, GOLD);
        return;
      }
      const big = e.type === 'colossus' ? 2 : 1, w = (e.type === 'skitter' ? 3 : 4) * big, up = (e.type === 'skitter' ? 3 : e.type === 'spitter' ? 22 : 6) * big;
      S.R(x - w, y - up, 2 * big, 2 * big, GOLD); S.R(x + w - 2 * big, y - up, 2 * big, 2 * big, GOLD);
    },
    wall(st, x, y) {
      const T = TEAMS[st.team].color, hurt = st.hp / st.max;
      S.R(x - 1, y - 1, 22, 22, INK);
      S.R(x, y, 20, 14, STEEL); S.R(x, y, 20, 2, lit(STEEL, 0.45)); S.R(x, y, 2, 14, lit(STEEL, 0.25)); S.R(x + 18, y + 2, 2, 12, lit(STEEL, -0.25));
      S.R(x + 3, y + 5, 14, 5, T); S.R(x + 3, y + 5, 14, 1, lit(T, 0.45)); S.R(x + 3, y + 9, 14, 1, lit(T, -0.35));
      S.R(x + 3, y + 3, 1, 1, INK); S.R(x + 16, y + 3, 1, 1, INK); S.R(x + 3, y + 11, 1, 1, INK); S.R(x + 16, y + 11, 1, 1, INK);
      S.R(x, y + 14, 20, 6, lit(STEEL, -0.5)); S.R(x, y + 14, 20, 1, lit(STEEL, -0.3)); S.R(x + 6, y + 15, 1, 5, lit(STEEL, -0.65)); S.R(x + 13, y + 15, 1, 5, lit(STEEL, -0.65));
      for (let i = 0; i < 20; i += 2) if (hash(st.cx * 20 + i, st.cy) < 0.55) S.R(x + i, y - 1, 2, hash(st.cx * 20 + i, st.cy + 1) < 0.4 ? 3 : 2, '#f4f8fb');
      if (hurt < 0.75) { S.R(x + 8, y + 1, 1, 5, INK); S.R(x + 9, y + 5, 1, 5, INK); S.R(x + 7, y + 4, 1, 1, INK); }
      if (hurt < 0.45) { S.R(x + 10, y + 9, 1, 8, INK); S.R(x + 11, y + 12, 2, 1, INK); S.R(x + 14, y + 2, 1, 4, INK); S.R(x + 4, y + 10, 1, 6, INK); }
      pip(st.team, x + 10, y + 7);
    },
    spikes(st, x, y) {
      const T = TEAMS[st.team].color, left = Math.min(SPIKE_BLADES.length, Math.ceil(6 * st.hp / st.max));
      S.R(x + 1, y + 2, 18, 17, INK); S.R(x + 2, y + 3, 16, 15, '#3a4158'); S.R(x + 2, y + 3, 16, 1, '#4b536e'); S.R(x + 2, y + 16, 16, 2, T);
      for (let k = 0; k < left; k++) { // blades wear away as it is used up
        const [i, j] = SPIKE_BLADES[k];
        S.R(x + i - 1, y + j - 1, 3, 2, INK); S.R(x + i, y + j - 4, 1, 4, INK); S.R(x + i - 1, y + j - 3, 1, 3, '#dfe6f0'); S.R(x + i, y + j - 1, 1, 1, STEEL);
      }
      pip(st.team, x + 16, y + 5);
    },
    /** The mark of an upgraded structure: gold brackets on the four corners of its tile. */
    tier2(x, y) { brackets(x, y, GOLD); },
    /** The mark of a Tier 3 structure: the same brackets in red, and a white glint that goes once round the four corners every 1.8 s. */
    tier3(x, y, t = 0) {
      brackets(x, y, ALARM);
      const step = Math.floor(t / 150) % 12;
      if (step < 4) { const [i, j] = CORNERS[[0, 1, 3, 2][step]], cx = x + i * (TILE - 1), cy = y + j * (TILE - 1); S.R(cx - 1, cy, 3, 1, WHITE); S.R(cx, cy - 1, 1, 3, WHITE); }
    },
    /**
     * The mark of a tempered structure (st.temper > 0), on any type, over Tier 2 or Tier 3 or none: a cyan rim along the
     * four sides of its tile between the corners the tier brackets use, a gold stud in the middle of each side, and a
     * white glint that runs once round the rim every 2.4 s.
     */
    tempered(x, y, t = 0) {
      const a = 5, b = TILE - 6, n = b - a; // the rim stops short of the corners
      S.R(x + a, y, n, 1, ICE); S.R(x + a, y + TILE - 1, n, 1, ICE); S.R(x, y + a, 1, n, ICE); S.R(x + TILE - 1, y + a, 1, n, ICE);
      const m = Math.floor(TILE / 2);
      for (const [cx, cy] of [[x + m, y], [x + m, y + TILE - 1], [x, y + m], [x + TILE - 1, y + m]]) { S.R(cx - 1, cy - 1, 3, 3, INK); S.R(cx, cy, 1, 1, GOLD); }
      const u = Math.floor(t / 40) % (n * 4), side = Math.floor(u / n), d = u % n; // the glint: along the top, down the right, back along the bottom, up the left
      const [gx, gy] = [[x + a + d, y], [x + TILE - 1, y + a + d], [x + b - d, y + TILE - 1], [x, y + b - d]][side];
      S.R(gx - 1, gy, 3, 1, WHITE); S.R(gx, gy - 1, 1, 3, WHITE);
    },
    /** A Sentry (st.ttl > 0) is the same gun on a light tripod. */
    turret(st, x, y) {
      const T = TEAMS[st.team].color, cx = x + 10, cy = y + 8, sentry = st.ttl > 0, ca = Math.cos(st.aim), sa = Math.sin(st.aim) * 0.8;
      shadow(cx, cy + 9, 11);
      if (sentry) { S.R(cx - 8, cy + 7, 2, 4, INK); S.R(cx + 6, cy + 7, 2, 4, INK); S.R(cx - 1, cy + 8, 2, 4, INK); S.R(cx - 7, cy + 5, 14, 2, lit(STEEL, -0.3)); }
      else { S.E(cx, cy + 6, 10, 6, INK); S.E(cx, cy + 5, 9, 5, lit(STEEL, -0.35)); S.E(cx, cy + 4, 9, 4.5, STEEL); S.E(cx - 2, cy + 3, 5, 2, lit(STEEL, 0.3)); }
      for (let k = 4; k < 15; k++) S.R(cx + ca * k - 2, cy - 2 + sa * k - 2, 4, 4, INK);
      for (let k = 4; k < 14; k++) S.R(cx + ca * k - 1, cy - 2 + sa * k - 1, 2, 1, '#c3ccdb');
      S.E(cx, cy - 1, 7, 7, INK); S.ball(cx, cy - 1, 6, 6, T);
      pip(st.team, cx, cy - 1);
      if (st.hp < st.max) meter(x + 2, y + 21, 16, st.hp / st.max, T, 2);
    },
    /** A working Shield Generator's field: a faint disc on the ground with a slowly turning dotted rim. */
    field(st, x, y, t) {
      const T = TEAMS[st.team].color, r = STRUCTS.shield.radius * PX;
      g.globalAlpha = 0.1; S.E(x + 10, y + 13, r, r, T);
      g.globalAlpha = 0.9; ring(x + 10, y + 13, r, T, { gap: 3, a0: t / 900 }); g.globalAlpha = 1;
    },
    /** A pedestal with a glowing core. Grey, with a progress bar, while it is still being built. */
    shield(st, x, y) {
      const T = TEAMS[st.team].color, D = STRUCTS.shield, w = D.size * PX, cx = x + 10, cy = y + 10, on = !(st.wait > 0);
      shadow(cx, cy + 7, w / 2 + 2);
      S.E(cx, cy + 4, w / 2 + 1, 5, INK); S.E(cx, cy + 3, w / 2, 4, lit(STEEL, -0.35)); S.E(cx, cy + 2, w / 2, 3.5, STEEL);
      S.R(cx - 2, cy - 5, 4, 7, INK); S.R(cx - 1, cy - 5, 2, 7, lit(STEEL, 0.2));
      S.E(cx, cy - 8, 6, 6, INK); S.ball(cx, cy - 8, 5, 5, on ? T : '#6b7390');
      pip(st.team, cx, cy + 3);
      if (!on) return meter(x + 2, y + 21, 16, 1 - st.wait / D.buildTime, '#ffffff', 2);
      this.glow(cx, cy - 8, 14, T, 0.45);
      if (st.hp < st.max) meter(x + 2, y + 21, 16, st.hp / st.max, T, 2);
    },
    /** A working Frost Pylon's field: a faint disc of ice on the ground, its dotted rim turning the other way from a Shield Generator's. Upgraded, it makes what it slows Brittle: ticks of gold and white stand inside the rim. At Tier 3 they are diamonds of ice and white, more of them and brighter, turning the other way. */
    frostField(st, x, y, t) {
      const r = (STRUCTS.frost?.radius ?? 150) * PX, cx = x + 10, cy = y + 13;
      g.globalAlpha = 0.08; S.E(cx, cy, r, r, ICE);
      g.globalAlpha = 0.85; ring(cx, cy, r, '#bfe9ff', { gap: 4, a0: -t / 1100 });
      if (st.tier === 2) for (let k = 0; k < 12; k++) {
        const a = t / 1600 + (k * Math.PI) / 6, px = cx + Math.cos(a) * (r - 5), py = cy + Math.sin(a) * (r - 5), col = k % 2 ? GOLD : WHITE;
        S.R(px - 1, py, 3, 1, col); S.R(px, py - 1, 1, 3, col);
      } else if (st.tier === 3) {
        g.globalAlpha = 1;
        for (let k = 0; k < 16; k++) {
          const a = -t / 1000 + (k * Math.PI) / 8, px = cx + Math.cos(a) * (r - 6), py = cy + Math.sin(a) * (r - 6), col = k % 2 ? ICE : WHITE;
          S.R(px - 2, py, 5, 1, col); S.R(px - 1, py - 1, 3, 3, col); S.R(px, py - 2, 1, 5, col); S.R(px, py, 1, 1, k % 2 ? WHITE : ICE);
        }
      }
      g.globalAlpha = 1;
    },
    /** A carved pedestal under an obelisk of ice, cut in facets. Grey, with a progress bar, while it is still being built. */
    frost(st, x, y) {
      const T = TEAMS[st.team].color, cx = x + 10, cy = y + 10, on = !(st.wait > 0);
      const A = on ? ICE : '#6b7390', B = on ? '#bfe9ff' : '#8a93ad', W = on ? WHITE : '#b4bccf';
      shadow(cx, cy + 7, 12);
      S.E(cx, cy + 4, 11, 5, INK); S.E(cx, cy + 3, 10, 4, lit(STEEL, -0.35)); S.E(cx, cy + 2, 10, 3.5, STEEL); // the foot
      S.R(cx - 6, cy - 3, 12, 6, INK); S.R(cx - 5, cy - 2, 10, 4, STEEL); S.R(cx - 5, cy - 2, 10, 1, lit(STEEL, 0.45)); S.R(cx + 3, cy - 1, 2, 3, lit(STEEL, -0.3)); // the plinth
      S.R(cx - 5, cy, 10, 2, T); S.R(cx - 5, cy, 10, 1, lit(T, 0.4)); S.R(cx - 3, cy - 1, 1, 1, INK); S.R(cx + 2, cy - 1, 1, 1, INK); // its band, in the team's colour
      [1, 1, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2].forEach((half, j) => { // the obelisk, row by row down from its tip: a lit face, a middle one and a dark one
        const py = cy - 17 + j;
        S.R(cx - half - 1, py - (j ? 0 : 1), half * 2 + 2, j ? 1 : 2, INK);
        S.R(cx - half, py, half * 2, 1, A); S.R(cx - half, py, Math.max(1, half - 1), 1, B); if (half > 1) S.R(cx + 1, py, half - 1, 1, lit(A, -0.35));
      });
      S.R(cx - 1, cy - 14, 1, 8, W); S.R(cx - 2, cy - 12, 1, 2, W); S.R(cx + 1, cy - 9, 1, 1, W);
      S.R(cx - 8, cy - 7, 3, 5, INK); S.R(cx - 7, cy - 6, 1, 4, B); S.R(cx + 5, cy - 6, 3, 4, INK); S.R(cx + 6, cy - 5, 1, 3, lit(A, -0.2)); // a splinter on either side
      pip(st.team, cx, cy + 3);
      if (!on) return meter(x + 2, y + 21, 16, 1 - st.wait / (STRUCTS.frost?.buildTime ?? STRUCTS.shield.buildTime), '#ffffff', 2);
      this.glow(cx, cy - 10, 14, ICE, 0.4);
      if (st.hp < st.max) meter(x + 2, y + 21, 16, st.hp / st.max, T, 2);
    },
    /** A shrine's ground: a faint disc inside a dashed rim that turns, and over the rim an arc of how far the offering has got (frac of the way round, from the top). */
    shrineRing(x, y, frac, col, t) {
      const r = (sim.SHRINE_DEF?.radius ?? 75) * PX, n = Math.max(8, Math.round(Math.PI * 2 * r)), turn = Math.floor(t / 90);
      g.globalAlpha = 0.08; S.E(x, y, r, r, col);
      g.globalAlpha = 0.6;
      for (let k = 0; k < n; k++) if ((k + turn) % 8 < 4) { const a = (k / n) * Math.PI * 2; S.R(x + Math.cos(a) * r, y + Math.sin(a) * r, 1, 1, col); }
      g.globalAlpha = 1; ring(x, y, r, col, { turn: clamp(frac, 0, 1), a0: -Math.PI / 2, thick: 2 });
    },
    /**
     * A shrine, standing on (x, y). A Blood Altar (sh.kind 'blood_altar') is an obsidian pedestal, a crimson chalice and
     * the flame of blood that beats in it; anything else is drawn as the Relic Forge, a runed stone anvil with a golden
     * hammer hanging over it. col: the colour of whoever is making an offering, for the band and the forge's glow.
     */
    shrine(sh, x, y, col = GOLD, t = 0) {
      if ((sh.kind ?? sh.type) === 'merchant_anvil') return extra.merchant(x, y, col, t);
      if (thaw.thawShrine(sh, x, y, t)) return;
      shadow(x, y + 6, 12);
      if ((sh.kind ?? sh.type) === 'blood_altar') {
        const O = '#2b2436', f = Math.floor(t / 110), tall = 8 + (f % 3);
        S.E(x, y + 3, 11, 5, INK); S.E(x, y + 2, 10, 4, lit(O, -0.3)); S.E(x, y + 1, 10, 3.5, '#463a58'); S.E(x - 3, y, 5, 1.5, '#5d4f73');
        S.R(x - 5, y - 6, 10, 8, INK); S.R(x - 4, y - 6, 8, 7, O); S.R(x - 4, y - 6, 2, 7, '#463a58'); S.R(x - 4, y - 2, 8, 1, col); // the pedestal
        S.R(x - 1, y - 5, 2, 1, ALARM); S.R(x, y - 4, 1, 2, ALARM); S.R(x - 2, y - 4, 1, 1, ALARM); S.R(x + 2, y - 4, 1, 1, ALARM); // a rune in blood
        S.R(x - 7, y - 12, 14, 4, INK); S.R(x - 5, y - 9, 10, 2, INK); S.R(x - 3, y - 8, 6, 2, INK); // the chalice
        S.R(x - 6, y - 11, 12, 2, '#c2476f'); S.R(x - 6, y - 11, 12, 1, '#e8718f'); S.R(x - 4, y - 9, 8, 1, '#8a2f55'); S.R(x - 2, y - 8, 4, 1, '#8a2f55'); S.R(x - 5, y - 11, 10, 1, ALARM);
        const tongue = (w, h, c, ph) => { for (let j = 0; j < h; j++) { const u = j / h, ww = Math.max(1, Math.round(w * (1 - u ** 1.5))), swing = Math.round(Math.sin(f * 0.9 + ph + u * 4) * u * 2); S.R(x - ww / 2 + swing, y - 12 - j, ww, 1, c); } };
        tongue(8, tall + 2, '#a8323f', 0); tongue(6, tall, ALARM, 0.6); tongue(4, tall - 3, HOT, 1.3); tongue(2, tall - 5, WHITE, 0.4);
        this.glow(x, y - 15, 16, ALARM, 0.35 + (f % 2) * 0.12);
        return;
      }
      const rock = '#7b8296', bob = Math.round(Math.sin(t / 300) * 2), hy = y - 22 + bob;
      S.E(x, y + 3, 11, 5, INK); S.E(x, y + 2, 10, 4, lit(rock, -0.35)); S.E(x, y + 1, 10, 3.5, rock);
      S.R(x - 7, y - 2, 14, 4, INK); S.R(x - 6, y - 2, 12, 3, lit(rock, -0.15)); S.R(x - 6, y - 2, 12, 1, col); // the anvil's foot, its waist and its face
      S.R(x - 5, y - 7, 10, 6, INK); S.R(x - 4, y - 7, 8, 5, rock); S.R(x - 4, y - 7, 2, 5, lit(rock, 0.3));
      S.R(x - 11, y - 11, 21, 5, INK); S.R(x - 10, y - 10, 19, 3, lit(rock, 0.15)); S.R(x - 10, y - 10, 19, 1, lit(rock, 0.55)); S.R(x - 10, y - 8, 4, 1, INK); S.R(x + 5, y - 8, 4, 1, lit(rock, -0.3));
      RUNES[0].forEach(([u, v]) => S.R(x - 2 + u, y - 5 + v, 1, 1, GOLD)); RUNES[2].forEach(([u, v]) => S.R(x + 2 + u, y - 5 + v, 1, 1, GOLD));
      S.R(x - 6, hy - 1, 12, 6, INK); S.R(x - 2, hy + 4, 4, 8, INK); // the hammer that hangs over it
      S.R(x - 5, hy, 10, 4, GOLD); S.R(x - 5, hy, 10, 1, '#fff4b8'); S.R(x - 5, hy + 3, 10, 1, lit(GOLD, -0.3)); S.R(x - 5, hy, 1, 4, '#fff4b8');
      S.R(x - 1, hy + 4, 2, 7, lit(GOLD, -0.35)); S.R(x - 1, hy + 4, 1, 7, GOLD);
      for (let k = 0; k < 3; k++) { const a = t / 420 + k * 2.09, px = x + Math.cos(a) * 11, py = hy + 4 + Math.sin(a) * 5; S.R(px - 1, py, 3, 1, '#fff4b8'); S.R(px, py - 1, 1, 3, '#fff4b8'); }
      this.glow(x, hy + 3, 18, col, 0.45);
    },
    /** The Core's ground: a faint disc and a dotted rim, and over the rim an arc of how far the holder has got (frac of the way round, from the top). */
    coreRing(x, y, frac, col, t) {
      const r = CORE_DEF.radius * PX;
      g.globalAlpha = 0.08; S.E(x, y, r, r, col);
      g.globalAlpha = 0.5; ring(x, y, r, col, { gap: 4, a0: t / 1500 });
      g.globalAlpha = 1; ring(x, y, r, col, { turn: frac, a0: -Math.PI / 2, thick: 2 });
    },
    /** The Core itself: a stone pedestal under a floating gem that glows in the holder's colour. */
    core(x, y, col, t) {
      const up = 15 - Math.round(Math.sin(t / 300) * 2);
      shadow(x, y + 6, 12);
      S.E(x, y + 3, 11, 5, INK); S.E(x, y + 2, 10, 4, lit(STEEL, -0.35)); S.E(x, y + 1, 10, 3.5, STEEL);
      S.R(x - 3, y - 6, 6, 8, INK); S.R(x - 2, y - 6, 4, 8, lit(STEEL, 0.2));
      S.E(x, y - up, 6, 7, INK); S.ball(x, y - up, 5, 6, col);
      this.glow(x, y - up, 22, col, 0.5);
    },
    /** A stone bowl with a flame in the team's colour; the flame shrinks as the Ember is hurt. */
    ember(k, x, y, frac, alive, t) {
      const T = TEAMS[k].color, f = Math.floor(t / 100);
      shadow(x, y + 9, 24);
      S.E(x, y + 5, 21, 10, INK); S.E(x, y + 5, 20, 9, '#4b4f66'); S.E(x, y + 3, 20, 8, '#8a8fa8'); S.E(x - 4, y + 1, 10, 2.5, '#b4b9cc'); S.E(x, y + 3, 15, 5, '#2b1a1c');
      for (let a = 0; a < 6; a++) S.R(x - 18 + a * 7, y + 9 - Math.abs(a - 2.5) * 1.2, 3, 2, T);
      pip(k, x - 27, y + 20);
      if (!alive) { for (let c = 0; c < 6; c++) S.R(x - 9 + c * 3.4, y + 2 + hash(c, 3) * 3, 2, 1, '#55505a'); return; }
      for (let c = 0; c < 9; c++) S.R(x - 11 + c * 2.6 + hash(c, f) * 2, y + 2 + hash(c, 3) * 3, 2, 1, hash(c, f + 9) < 0.5 ? T : lit(T, 0.5));
      const size = 0.45 + 0.55 * frac;
      const tongue = (w, h, col, ph) => { for (let j = 0; j < h; j++) { const u = j / h, ww = Math.max(1, w * (1 - u ** 1.5)), sway = Math.sin(f * 0.9 + ph + u * 4) * u * 3; S.R(x - ww / 2 + sway, y + 4 - j, Math.round(ww), 1, col); } };
      tongue(24 * size, (38 + (f % 3)) * size, lit(T, -0.4), 0); tongue(18 * size, (30 + ((f + 1) % 3)) * size, T, 1.3); tongue(11 * size, (21 + (f % 2)) * size, lit(T, 0.5), 2.1); tongue(4, 11 * size, '#fffaf0', 0.4);
      for (let c = 0; c < 4; c++) { const u = ((f + c * 5) % 16) / 16; S.R(x - 9 + hash(c, 2) * 18 + Math.sin(u * 6 + c) * 3, y - 26 * size - u * 26, 1, 1, u < 0.5 ? lit(T, 0.5) : T); }
      meter(x - 20, y + 19, 40, frac, T, 3);
    },
    /** A wreck to scavenge. drop: a Scrap drop instead, a gold-rimmed crate in a glow, on a turning ring of gold, under a beam, with a glint that crosses its rim. */
    wreck(x, y, drop = false, t = 0) {
      if (!drop) { shadow(x, y + 3, 22); put(wreckSprite(), x, y + 8); return; }
      const beat = Math.floor(t / 220) % 2, top = y - 14; // the sprite's top row
      shadow(x, y + 3, 13);
      this.glow(x, y - 3, 22, GOLD, 0.35 + 0.15 * beat);
      g.globalAlpha = 0.9; ring(x, y + 2, 15, GOLD, { gap: 4, a0: t / 600 });
      for (let k = 0; k < 4; k++) { const u = ((t / 60 + k * 7) % 28) / 28; g.globalAlpha = 0.7 * (1 - u); S.R(x - 1, top - 2 - u * 28, 2, 3, k % 2 ? WHITE : GOLD); } // the beam: dashes that rise and go
      g.globalAlpha = 1;
      put(dropSprite(), x, y + 8);
      if (beat) S.R(x - 1, top + 1, 2, 1, WHITE); // the beacon blinks
      const u = (t % 1300) / 585; // the glint: left to right along the top rim in 0.6 s, then 0.7 s without
      if (u < 1) star(x - 9 + u * 18, top + 5);
    },
    /** A dropped power-up: a bobbing gem in its colour, blinking as it is about to fade. */
    pickup(p, x, y, t) {
      if (p.ttl < 4 && Math.floor(t / 150) % 2) return;
      const col = POWER_COL[p.kind] ?? '#e8ecf5', bob = Math.round(Math.sin(t / 250 + p.id) * 2), gy = y - 9 + bob; // a kind this file has not heard of is still a gem, pale
      shadow(x, y, 6);
      this.glow(x, gy, 16, col, 0.5);
      S.E(x, gy, 7, 7, INK); S.ball(x, gy, 6, 6, col);
      const W = WHITE;
      if (p.kind === 'mend') { S.R(x - 1, gy - 3, 2, 6, W); S.R(x - 3, gy - 1, 6, 2, W); }
      else if (p.kind === 'rush') { S.R(x - 3, gy - 2, 1, 1, W); S.R(x - 2, gy - 1, 1, 1, W); S.R(x - 3, gy, 1, 1, W); S.R(x, gy - 2, 1, 1, W); S.R(x + 1, gy - 1, 1, 1, W); S.R(x, gy, 1, 1, W); }
      else if (p.kind === 'fury') { S.R(x - 1, gy - 3, 2, 2, W); S.R(x - 2, gy - 1, 4, 2, W); S.R(x - 1, gy + 1, 2, 2, W); }
      else if (p.kind === 'goldrush') { // a coin: an outlined pale disc with a shine dot and a gold bar down it
        S.E(x, gy, 4, 4, INK); S.E(x, gy, 3, 3, '#fff4b8'); S.R(x, gy - 2, 1, 5, lit(GOLD, -0.35)); S.R(x - 2, gy - 2, 1, 1, W);
      } else if (p.kind === 'unity') { // a white four-point star tipped in the prism's colours, inside a ring of sparkles that turns
        for (let k = 0; k < 6; k++) { const a = t / 350 + k * 1.0472, px = x + Math.cos(a) * 10, py = gy + Math.sin(a) * 10; S.R(px - 1, py - 1, 3, 3, INK); S.R(px, py, 1, 1, PRISM[k % 3]); }
        S.R(x, gy - 4, 1, 9, W); S.R(x - 4, gy, 9, 1, W); S.R(x - 1, gy - 1, 3, 3, W);
        S.R(x, gy - 4, 1, 1, GOLD); S.R(x + 4, gy, 1, 1, ICE); S.R(x, gy + 4, 1, 1, EMERALD); S.R(x - 4, gy, 1, 1, GOLD);
      }
      else if (p.kind === 'surge') { S.R(x - 5, gy + 2, 2, 1, GOLD); S.R(x + 3, gy - 4, 2, 1, GOLD); bolt(S, x - 2, gy - 3, GOLD); } // violet, with a gold bolt and two gold facets
      else S.R(x - 1, gy - 1, 2, 2, W);
    },
    /**
     * A Spitter's glob (team under 0) is a round of acid that drips behind it. A hero's or a Turret's shot is a white-hot
     * head on a tail that steps down in width and brightness. One that pierces (sh.pierce) is a longer lance: a white
     * spine, and gold barbs swept back from the head.
     */
    shot(sh, x, y) {
      const len = Math.hypot(sh.vx, sh.vy) || 1, ux = sh.vx / len, uy = sh.vy / len;
      if (sh.team < 0) {
        const col = '#b9f27c';
        for (let k = 1; k <= 3; k++) { const side = k % 2 ? 1.5 : -1.5, size = k < 3 ? 2 : 1; g.globalAlpha = 1 - k * 0.25; S.R(x - ux * k * 3 - uy * side - 1, y - uy * k * 3 + ux * side - 1, size, size, k < 2 ? col : '#7fc24a'); }
        g.globalAlpha = 0.35; S.E(x, y, 4.5, 4.5, col); g.globalAlpha = 1;
        S.E(x, y, 3, 3, '#5a8f2e'); S.E(x, y, 2.2, 2.2, col); S.R(x - 1, y - 2, 1, 1, '#f1ffd6');
        return;
      }
      const col = TEAMS[sh.team].color, pierce = sh.pierce > 0, n = pierce ? 13 : 8;
      for (let k = n; k >= 1; k--) { // from the far end in, so the bright near steps lie over the dim far ones
        const u = k / n, size = u < 0.3 ? 3 : u < 0.65 ? 2 : 1;
        g.globalAlpha = u < 0.3 ? 1 : u < 0.65 ? 0.7 : 0.4;
        S.R(x - ux * k * 1.5 - size / 2, y - uy * k * 1.5 - size / 2, size, size, u < 0.3 ? lit(col, 0.35) : u < 0.65 ? col : lit(col, -0.3));
      }
      g.globalAlpha = 0.35; S.E(x, y, pierce ? 4.5 : 3.5, pierce ? 4.5 : 3.5, col); g.globalAlpha = 1;
      if (pierce) {
        for (let k = 1; k <= 5; k++) S.R(x - ux * k * 1.5 - 0.5, y - uy * k * 1.5 - 0.5, 1, 1, WHITE);
        for (let k = 1; k <= 2; k++) { const back = 1 + k * 1.5, out = 1 + k; S.R(x - ux * back - uy * out - 0.5, y - uy * back + ux * out - 0.5, 1, 1, GOLD); S.R(x - ux * back + uy * out - 0.5, y - uy * back - ux * out - 0.5, 1, 1, GOLD); }
      }
      S.R(x - 1, y - 1, 2, 2, WHITE); S.R(x + ux * 2 - 0.5, y + uy * 2 - 0.5, 1, 1, pierce ? GOLD : WHITE);
    },
    /** A burst that grows and fades: f is the effect from the snapshot, r its radius in art pixels. */
    fx(f, x, y, r) {
      const FX_DUR = { ventTelegraph: 2, hex: 1.2, burrow: 1.1, beam: 1.1, eruption: 0.5, flame: 0.18, craneTelegraph: 1.5, craneDrop: 0.4 };
      const p = clamp(1 - f.ttl / (FX_DUR[f.kind] ?? 0.45), 0, 1), kind = f.kind, id = f.id | 0;
      const col = FX_COL[kind] ?? TEAMS[f.team]?.color ?? (kind === 'shrine' ? GOLD : '#e58cff'); // an AI enemy's (team -1) is theirs; a shrine nobody's team took pays in gold
      const rad = r * (kind === 'dash' ? 1 : 0.3 + 0.7 * p) * (kind === 'fall' ? 1.6 : 1);
      g.globalAlpha = 1 - p;
      if (f.aim == null) ring(x, y, rad, col, { thick: kind === 'fall' ? 4 : 2, gap: p > 0.6 ? 2 : 1 }); // one with a bearing strikes along it, not all round
      else if (kind === 'ring') { // a Gatekeeper's Shockwave: only the slice of the ring it hits, closed by its two sides
        const from = f.aim - f.cone / 2;
        ring(x, y, rad, col, { thick: 2, gap: p > 0.6 ? 2 : 1, turn: f.cone / (Math.PI * 2), a0: from });
        for (const a of [from, from + f.cone]) for (let d = 8; d < rad; d += 3) S.R(x + Math.cos(a) * d - 1, y + Math.sin(a) * d - 1, 2, 2, col);
      }
      if (kind === 'heal' || kind === 'pop' || kind === 'blast' || kind === 'brood') { g.globalAlpha = (1 - p) * 0.25; S.E(x, y, rad, rad, col); }
      if (kind === 'scrap' || kind === 'heal') for (let k = 0; k < 5; k++) { g.globalAlpha = 1 - p; S.R(x - 8 + hash(k, f.id) * 16, y - p * 16 - hash(k, 5) * 8, 2, 2, col); }
      if (kind === 'arc') { // forks of lightning from the middle out to the ring, struck afresh six times as it fades
        const seed = id + Math.floor(p * 6);
        g.globalAlpha = 1 - p * 0.7;
        for (let b = 0; b < 5; b++) {
          const a = ((b + hash(b, seed)) / 5) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
          for (let d = 2; d < rad; d += 2) { const off = (hash(b * 31 + d, seed) - 0.5) * 6, size = d < rad * 0.4 ? 2 : 1; S.R(x + ca * d - sa * off, y + sa * d + ca * off, size, size, d < 6 ? WHITE : d % 6 < 2 ? GOLD : col); }
        }
      } else if (kind === 'relic') { // runes: small crosses of gold that rise out of the ring
        g.globalAlpha = 1 - p;
        for (let k = 0; k < 7; k++) { const px = x + (scatterX(k + id) - 0.5) * rad * 1.6, py = y + rad * 0.3 - p * 18 - scatterY(k + id) * rad * 0.8; S.R(px - 1, py, 3, 1, col); S.R(px, py - 1, 1, 3, col); S.R(px, py, 1, 1, WHITE); }
      } else if (kind === 'streak') { // a starburst: a white ring inside the gold one, and eight rays that leave it, long and short by turns
        g.globalAlpha = 1 - p;
        ring(x, y, rad * 0.6, WHITE, { gap: 2 });
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4 + id, ca = Math.cos(a), sa = Math.sin(a), end = rad * (k % 2 ? 1.25 : 1.45);
          for (let d = rad * 0.75; d < end; d += 1.5) { const size = d > rad ? 1 : 2; S.R(x + ca * d - size / 2, y + sa * d - size / 2, size, size, d > end - 3 ? WHITE : col); }
        }
      } else if (kind === 'shrine') { // an offering taken: a white ring inside the coloured one, and runes that rise out of it
        g.globalAlpha = 1 - p;
        ring(x, y, rad * 0.65, WHITE, { gap: 3 });
        for (let k = 0; k < 6; k++) {
          const px = x + (scatterX(k + id) - 0.5) * rad * 1.7, py = y + rad * 0.3 - p * 20 - scatterY(k + id) * rad * 0.9;
          RUNES[(k + id) % RUNES.length].forEach(([u, v], q) => S.R(px + u, py + v, 1, 1, q ? col : WHITE));
        }
      } else if (kind === 'brood') { // a brood sac bursting: drops of acid thrown out, swelling and then going
        for (let k = 0; k < 9; k++) {
          const a = scatterX(k + id) * Math.PI * 2, far = rad * (0.25 + 0.8 * scatterY(k + id)), size = p < 0.5 ? 3 : 2, px = x + Math.cos(a) * far, py = y + Math.sin(a) * far - p * 4;
          g.globalAlpha = 1 - p * 0.8;
          S.R(px - 1, py - 1, size, size, '#5a8f2e'); S.R(px - 1, py - 1, size - 1, size - 1, col); S.R(px - 1, py - 1, 1, 1, '#e3ffb0');
        }
      } else if (kind === 'blink') { // a step through nothing: a hard white ring, and four streaks that stretch away in a cross, orange at their ends
        g.globalAlpha = 1 - p;
        ring(x, y, rad * 0.45, WHITE, { thick: 2 });
        for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const end = rad * (0.9 + 0.7 * p);
          for (let d = rad * 0.3; d < end; d += 1) { const size = d < end * 0.6 ? 2 : 1; S.R(x + i * d - size / 2, y + j * d - size / 2, size, size, d > end - 4 ? '#ffb347' : d < rad * 0.5 ? WHITE : col); }
        }
        if (p < 0.4) S.R(x - 2, y - 2, 4, 4, WHITE);
      } else if (kind === 'sprint') { // off the mark: a hard white ring inside the cyan one, and six streaks thrown out low along the ground, white at the head
        g.globalAlpha = 1 - p;
        ring(x, y, rad * 0.55, WHITE, { gap: 2 });
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3 + id, ca = Math.cos(a), sa = Math.sin(a) * 0.5, from = rad * (0.7 + 0.5 * p);
          for (let d = 0; d < 7; d++) S.R(x + ca * (from + d) - 1, y + sa * (from + d), d > 4 ? 2 : 1, 1, d > 4 ? WHITE : col);
        }
      } else if (kind === 'goldrush') { // coins thrown up out of the gold ring, each with a white glint, and a white ring inside
        g.globalAlpha = 1 - p;
        ring(x, y, rad * 0.55, WHITE, { gap: 3 });
        for (let k = 0; k < 7; k++) {
          const px = x + (scatterX(k + id) - 0.5) * rad * 1.6, py = y - p * 22 - scatterY(k + id) * rad * 0.7;
          S.R(px - 1, py - 1, 4, 4, INK); S.R(px, py, 2, 2, GOLD); S.R(px, py, 1, 1, WHITE);
        }
      } else if (kind === 'unity') { // the ring broken into four arcs, one of each of the prism's colours, turning, and sparks of all four thrown out
        g.globalAlpha = 1 - p;
        PRISM.forEach((c, k) => ring(x, y, rad * 0.8, c, { turn: 0.2, a0: k * 1.5708 + p * 3, thick: 2 }));
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4 + id, far = rad * (0.6 + 0.7 * p), px = x + Math.cos(a) * far, py = y + Math.sin(a) * far;
          S.R(px - 1, py - 1, 2, 2, PRISM[k % 4]); if (k % 2) S.R(px - 1, py - 1, 1, 1, WHITE);
        }
      } else if (kind === 'scrapdrop') { // a Scrap drop landing: a flash that goes at once, a white ring inside the gold one, and chips of gold thrown up
        if (p < 0.35) { g.globalAlpha = 0.8 * (1 - p / 0.35); S.E(x, y, rad * 0.5, rad * 0.3, '#fff4b8'); S.R(x - 1, y - 7, 2, 14, WHITE); S.R(x - 7, y - 1, 14, 2, WHITE); }
        g.globalAlpha = 1 - p;
        ring(x, y, rad * 0.6, WHITE, { gap: 2 });
        for (let k = 0; k < 6; k++) { const px = x + (scatterX(k + id) - 0.5) * rad * 1.5, py = y - p * 14 - scatterY(k + id) * 8; S.R(px, py, 2, 2, col); S.R(px, py, 1, 1, WHITE); }
      } else extra.fxMore(f, x, y, rad, r, p, col) || thaw.thawFx(f, x, y, rad, r, p, col);
      g.globalAlpha = 1;
    },
    /**
     * A warning on the ground before a slam lands, r across its radius: a faint fill that grows out to the rim as frac
     * goes from 0 to 1, inside a dashed rim that turns, and beats twice as fast over the last third.
     */
    telegraph(x, y, r, frac, col = ALARM, t = 0) {
      frac = clamp(frac, 0, 1);
      if (frac > 0) { g.globalAlpha = 0.1 + 0.12 * frac; S.E(x, y, r * frac, r * frac, col); g.globalAlpha = 0.55; ring(x, y, r * frac, col, { gap: 2 }); }
      g.globalAlpha = Math.floor(t / (frac > 0.66 ? 60 : 120)) % 2 ? 1 : 0.6;
      const n = Math.max(8, Math.round(Math.PI * 2 * r)), turn = Math.floor(t / 60);
      for (let k = 0; k < n; k++) if ((k + turn) % 8 < 5) { const a = (k / n) * Math.PI * 2; S.R(x + Math.cos(a) * r - 1, y + Math.sin(a) * r - 1, 2, 2, col); }
      g.globalAlpha = 1;
    },
    /**
     * An Eclipse's weather over the whole view, W by H art pixels, drawn last. Every fleck's place is worked out from
     * its number and the time, so nothing is kept between frames and nothing is allocated. Any other night: nothing.
     */
    weather(eclipse, W, H, t) {
      if (eclipse === 'blood_moon') { // bands of red mist, and spores drifting up through them
        g.globalAlpha = 0.07;
        for (let k = 0; k < 4; k++) S.R(wrap(scatterX(k) * W + t * 0.01 * (1 + k * 0.3), W + 120) - 120, scatterY(k) * H, 120, 2 + (k % 2), ALARM);
        for (let k = 0; k < 28; k++) {
          const a = scatterX(k), b = scatterY(k), size = k % 4 ? 1 : 2;
          g.globalAlpha = k % 2 ? 0.55 : 0.35;
          S.R(wrap(a * W + t * 0.006 * (0.4 + b) + Math.sin(t / 1700 + k) * 5, W), wrap(b * H - t * 0.004 * (0.5 + a), H), size, size, k % 3 ? ALARM : '#c2476f');
        }
      } else if (eclipse === 'iron_tide') { // rain like filings, slanting down to the left
        for (let k = 0; k < 42; k++) {
          const speed = 0.16 + 0.1 * hash(k, 33), px = wrap(scatterX(k) * W - t * speed * 0.4, W), py = wrap(scatterY(k) * H + t * speed, H);
          g.globalAlpha = k % 3 ? 0.4 : 0.65;
          S.R(px, py, 1, 2, k % 3 ? STEEL : '#dfe6f0'); S.R(px - 1, py + 2, 1, 2, STEEL); if (k % 2) S.R(px - 2, py + 4, 1, 2, '#5d6880');
        }
      } else if (eclipse === 'ash_storm') { // ash blown flat across the view, an ember among every seven flecks
        for (let k = 0; k < 46; k++) {
          const a = scatterX(k), b = scatterY(k), ember = k % 7 === 0;
          g.globalAlpha = ember ? 0.9 : k % 2 ? 0.5 : 0.3;
          S.R(wrap(a * W - t * (0.05 + 0.07 * b), W), wrap(b * H + t * 0.012 + Math.sin(t / 420 + k) * 3, H), k % 5 ? 1 : 2, 1, ember ? HOT : k % 3 ? '#9aa0ad' : '#6b7080');
        }
      } else if (eclipse === 'volatile') { // sparks that rise, waver and gutter
        for (let k = 0; k < 26; k++) {
          if ((Math.floor(t / 90) + k) % 6 === 0) continue;
          const a = scatterX(k), b = scatterY(k), size = k % 4 ? 1 : 2, px = wrap(a * W + Math.sin(t / 260 + k * 1.7) * 3, W), py = wrap(b * H - t * (0.02 + 0.03 * a), H);
          g.globalAlpha = k % 2 ? 0.85 : 0.55;
          S.R(px, py, size, size, k % 3 ? HOT : GOLD); if (k % 5 === 0) S.R(px, py + 2, 1, 1, ALARM);
        }
      } else extra.weatherMore(eclipse, W, H, t) || thawBiomes.weatherThaw(eclipse, W, H, t);
      g.globalAlpha = 1;
    },
    /** The flash at a gun's mouth, (x, y), for the frame or two after it fires: a white heart with four points, and a cone thrown along aim. */
    muzzle(x, y, aim, col = '#fff4b8', t = 0) {
      const ca = Math.cos(aim), sa = Math.sin(aim), hx = Math.round(x + ca * 2), hy = Math.round(y + sa * 2), alt = Math.floor(t / 40) % 2, spread = alt ? 0.9 : 0.6;
      g.globalAlpha = 0.4; S.E(hx, hy, 5, 5, col); g.globalAlpha = 1;
      S.R(x + ca * 5 - 1, y + sa * 5 - 1, 2, 2, col); S.R(x + ca * 8 - 0.5, y + sa * 8 - 0.5, 1, 1, col);
      S.R(x + Math.cos(aim + spread) * 5 - 0.5, y + Math.sin(aim + spread) * 5 - 0.5, 1, 1, col); S.R(x + Math.cos(aim - spread) * 5 - 0.5, y + Math.sin(aim - spread) * 5 - 0.5, 1, 1, col);
      S.R(hx - 1, hy - 1, 3, 3, WHITE);
      if (alt) for (const [i, j] of DIAGONALS) S.R(hx + i * 2, hy + j * 2, 1, 1, WHITE); // the points turn between one frame and the next
      else { S.R(hx - 3, hy, 1, 1, WHITE); S.R(hx + 3, hy, 1, 1, WHITE); S.R(hx, hy - 3, 1, 1, WHITE); S.R(hx, hy + 3, 1, 1, WHITE); }
    },
    /**
     * A crosshair centred on (x, y): four corner brackets, which open by up to three art pixels as cdFrac goes to 1
     * (the gun still cooling), round a dot. hitFlash: a shot landed, so an X of white ticks with gold ends stands outside them.
     */
    reticle(x, y, col = WHITE, cdFrac = 0, hitFlash = false) {
      x = Math.round(x); y = Math.round(y);
      const d = 4 + Math.round(clamp(cdFrac, 0, 1) * 3);
      for (let pass = 0; pass < 2; pass++) { // all the outlines, then all the colour over them
        const dot = (px, py, c) => (pass ? S.R(px, py, 1, 1, c) : S.R(px - 1, py - 1, 3, 3, INK));
        dot(x, y, col);
        for (const [i, j] of DIAGONALS) {
          const cx = x + i * d, cy = y + j * d;
          dot(cx, cy, col); dot(cx - i, cy, col); dot(cx, cy - j, col);
          if (hitFlash) for (let q = 2; q <= 4; q++) dot(x + i * (d + q), y + j * (d + q), q === 4 ? GOLD : WHITE);
        }
      }
    },
    /**
     * Words in the game's own 3 x 5 letters (FONT: 0-9, A-Z, + - ! × % . and space; small letters are read as capitals,
     * anything else as a space), outlined, centred on x with y at their top. big: twice the size. No canvas text is used,
     * so it is as crisp as the sprites.
     */
    popText(x, y, text, col = WHITE, big = false) {
      const str = String(text).toUpperCase(), k = big ? 2 : 1, x0 = Math.round(x - ((str.length * 4 - 1) * k) / 2), y0 = Math.round(y);
      for (let pass = 0; pass < 2; pass++) for (let n = 0; n < str.length; n++) {
        const rows = FONT[str[n]];
        if (rows) for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (rows[j] & (4 >> i)) {
          const px = x0 + (n * 4 + i) * k, py = y0 + j * k;
          if (pass) S.R(px, py, k, k, col); else S.R(px - 1, py - 1, k + 2, k + 2, INK);
        }
      }
    },
    /** An arrowhead whose tip is at (x, y), pointing along angle a at something off screen; it breathes, it does not flash. */
    pointer(x, y, a, col, t) {
      const c = Math.cos(a), s = Math.sin(a);
      g.globalAlpha = 0.7 + 0.3 * Math.sin(t / 130);
      for (const [u, v] of POINTER_OFFSETS) S.R(x + u * c - v * s - 2, y + u * s + v * c - 2, 5, 5, INK);
      for (const [u, v] of POINTER_OFFSETS) S.R(x + u * c - v * s - 1, y + u * s + v * c - 1, 3, 3, col);
      g.globalAlpha = 1;
    },
    /** One spark of a burst: a square that shrinks and fades as its time (p.t of p.life) runs out. */
    spark(p, x, y) {
      const k = p.t / p.life, size = p.size - (k < 0.4 ? 1 : 0);
      g.globalAlpha = Math.min(1, k * 2.5);
      S.R(x - 1, y - 1, size, size, p.col);
      g.globalAlpha = 1;
    },
  };
}
