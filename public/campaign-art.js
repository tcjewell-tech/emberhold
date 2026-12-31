// The campaign's pixel art, drawn in code like the rest of Emberhold: a portrait for every speaker of the story, the
// Emberhold Island War Table (the mission map), the chain cradle and the objective beacons of a mission, and the scene
// plates behind a chapter card.
//
// Nothing here touches the DOM. Every painter takes a 2D context and uses only fillStyle, fillRect and globalAlpha,
// so Node can run all of it against a stand-in canvas, and a portrait is worked out as plain data (portraitPixels)
// before a single rectangle is filled. art.js spreads createCampaignArt's painters into its own kit, as it does
// art-extra.js's: cradle(c, t), beacon(b, t), portrait(speakerId, x, y, size, opts) and warTable(w, h, state, now).
import { SPEAKERS, ISLAND_REGIONS } from './campaign-lore.js';
import { CAMPAIGN_ACTS, CAMPAIGN_MISSIONS, TRAVELER_TALES, getMission } from './campaign.js';

const OUTLINE = '#0a0c18'; // --line: the one outline colour
const WHITE = '#ffffff', GOLD = '#ffd84d', ALARM = '#ff5d5d', GOOD = '#5fe07f', ICE = '#7ee8ff', HOT = '#ff9a4d', DIM = '#c6d0e4';
const AMBER = '#ffb347', AZURE = '#5ab0ff', JADE = '#5fe07f', ARCANE = '#c89bff', BRONZE = '#d08a4e', SILVER = '#cfd8e6';
const STEEL = '#8794ab', LEATHER = '#6b4428', WOOD = '#8a5a34', BONE = '#e3d9b0', SOOT = '#3a3040', VOID = '#15101f', CREAM = '#e9d2b0';
const PX = 0.5; // art pixels per world unit, as art.js has it
const CRADLE_REACH = 130, BEACON_R = 95; // world units, as campaign.js has them
const TAU = Math.PI * 2;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const litCache = new Map();
/** Lighter leans warm and darker leans blue, as art.js's `lit` does. */
const lit = (c, t) => {
  const k = `${c}|${t}`;
  let v = litCache.get(k);
  if (v === undefined) litCache.set(k, (v = t > 0 ? mix(c, '#fff4e0', t) : mix(c, '#141a33', -t)));
  return v;
};
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >> 13)) * 1274126177 | 0; return ((h ^ (h >> 16)) >>> 0) / 4294967296; };
// `hash` only ever gives 0 to 0.5. Book I is drawn with it so and stays; this is the whole of 0 to 1, for what came after.
const spread = (x, y) => hash(x, y) * 2;
/** A table lookup that a wire string such as "constructor" cannot reach past. */
const own = (table, key) => (typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined);
const num = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);

// The game's 3 x 5 letters, as art.js's popText has them: one digit a row, its bits the three pixels.
const FONT = {
  0: '75557', 1: '26227', 2: '71747', 3: '71717', 4: '55711', 5: '74717', 6: '74757', 7: '71111', 8: '75757', 9: '75717',
  A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227', J: '11152', K: '55655', L: '44447', M: '57755',
  N: '57775', O: '25552', P: '65644', Q: '25573', R: '65655', S: '34216', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255', Y: '55222', Z: '71247',
  '+': '02720', '-': '00700', '!': '22202', '.': '00002', "'": '22000',
};

/**
 * Whole-pixel drawing on a context, in blocks of `u` device pixels: every position is snapped to a multiple of u and
 * nothing is drawn smaller than u, so a big canvas gets big square pixels and not thin lines.
 */
function pen(c, u = 1) {
  const q = (v) => Math.round(v / u) * u, size = (v) => Math.max(u, q(v));
  const P = {
    u,
    R(x, y, w, h, col) { c.fillStyle = col; c.fillRect(q(x), q(y), size(w), size(h)); },
    E(cx, cy, rx, ry, col) {
      if (!(rx > 0) || !(ry > 0)) return;
      c.fillStyle = col;
      for (let y = q(cy - ry); y < cy + ry; y += u) {
        const k = (y + u / 2 - cy) / ry, half = rx * Math.sqrt(Math.max(0, 1 - k * k)), x0 = q(cx - half), x1 = q(cx + half);
        if (x1 > x0) c.fillRect(x0, y, x1 - x0, u);
      }
    },
    /** Paint at an alpha, then put it back to 1. */
    A(a, paint) { c.globalAlpha = clamp(a, 0, 1); paint(); c.globalAlpha = 1; },
    /** A circle of dots: every gap-th block of the arc from a0, `turn` of the way round. */
    ring(x, y, r, col, { gap = 1, turn = 1, a0 = 0, thick = u } = {}) {
      const n = Math.max(8, Math.round((TAU * r) / u));
      for (let k = 0; k < n * turn; k += gap) { const a = a0 + (k / n) * TAU; P.R(x + Math.cos(a) * r - thick / 2, y + Math.sin(a) * r - thick / 2, thick, thick, col); }
    },
    line(x0, y0, x1, y1, col, wd = u, every = 1) {
      const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / u));
      for (let i = 0; i <= n; i += every) P.R(x0 + ((x1 - x0) * i) / n - wd / 2, y0 + ((y1 - y0) * i) / n - wd / 2, wd, wd, col);
    },
    textWidth: (str, k = 1) => (String(str).length * 4 - 1) * k * u,
    /** Words in the 3 x 5 letters, outlined, centred on x with y at their top. Small letters are read as capitals. */
    text(x, y, str, col = WHITE, k = 1) {
      const s = String(str).toUpperCase(), d = k * u, x0 = q(x - P.textWidth(s, k) / 2), y0 = q(y);
      for (let pass = 0; pass < 2; pass++) for (let n = 0; n < s.length; n++) {
        const rows = FONT[s[n]];
        if (rows) for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (rows[j] & (4 >> i)) {
          const px = x0 + (n * 4 + i) * d, py = y0 + j * d;
          c.fillStyle = pass ? col : OUTLINE;
          if (pass) c.fillRect(px, py, d, d); else c.fillRect(px - u, py - u, d + 2 * u, d + 2 * u);
        }
      }
    },
  };
  return P;
}

/** A bar: outlined, a dark track, the fill lit along its top. */
function meter(P, x, y, w, frac, col, h = 3) {
  const f = Math.round(w * clamp(num(frac), 0, 1));
  P.R(x - 1, y - 1, w + 2, h + 2, OUTLINE); P.R(x, y, w, h, '#343b55');
  if (f > 0) { P.R(x, y, f, h, col); P.R(x, y, f, 1, lit(col, 0.45)); }
}

/** A flame hgt tall with its foot at (x, y), in the pen's own blocks; it sways with t. */
function flame(P, x, y, hgt, col, t = 0, seed = 0) {
  const u = P.u, n = Math.max(3, Math.round(hgt / u));
  for (let j = 0; j < n; j++) {
    const k = j / n, wd = Math.max(1, Math.round((1 - k ** 1.3) * n * 0.55)), sway = Math.round(Math.sin(t / 130 + seed + k * 4) * k * 1.6);
    P.R(x + (sway - wd / 2) * u, y - (j + 1) * u, wd * u, u, k < 0.3 ? lit(col, -0.25) : k < 0.72 ? col : lit(col, 0.45));
  }
  P.R(x - u / 2, y - Math.max(1, Math.round(n * 0.35)) * u, u, u, WHITE);
}

/** A diamond r from its middle to each point. */
function diamond(P, x, y, r, col) {
  for (let j = -r; j <= r; j += P.u) { const half = r - Math.abs(j); P.R(x - half, y + j, 2 * half + P.u, P.u, col); }
}

// ================================================================================================== the portraits
//
// A portrait is 32 x 32 cells. Its figure is painted into a grid (so that it can be outlined and lit as a whole), laid
// over a plate in the speaker's faction, and framed in the speaker's own colour. The six tones are six lightings.

const N = 32;
const SKIN = { fair: '#eec39a', pale: '#f4d8c0', tan: '#d9a273', brown: '#a8703f', deep: '#7a4a2a', worn: '#c98f62' };
const SPECTRUM = [ALARM, '#ff7a4d', HOT, GOLD, '#d8f06a', '#7dffa8', '#5fe0c0', ICE, AZURE, '#7a8cff', '#a47dff', ARCANE];

/**
 * The six expression tones. sky: the plate's top and bottom. rim: the colour of the second light, and side where it
 * comes from (-1 the left, 1 the right, 0 from below). tint: [colour, amount] over the whole figure.
 * brow: 0 level, 1 drawn down, 2 steep, -1 raised. eye and mouth: what face() draws.
 */
export const PORTRAIT_TONES = {
  calm: { sky: ['#2a3a5e', '#141b30'], rim: null, side: -1, tint: null, brow: 0, eye: 'open', mouth: 'flat' },
  urgent: { sky: ['#7a2d2a', '#26121f'], rim: HOT, side: 1, tint: [ALARM, 0.07], brow: -1, eye: 'wide', mouth: 'open' },
  stern: { sky: ['#2c3444', '#10131d'], rim: '#9fb4d8', side: -1, tint: ['#141a33', 0.14], brow: 1, eye: 'narrow', mouth: 'frown' },
  warm: { sky: ['#75532a', '#2b1e1c'], rim: GOLD, side: -1, tint: [AMBER, 0.09], brow: 0, eye: 'open', mouth: 'smile' },
  eerie: { sky: ['#2f1c4a', '#0c0a1a'], rim: ARCANE, side: 0, tint: ['#5a3a8a', 0.18], brow: 0, eye: 'glow', mouth: 'flat' },
  fierce: { sky: ['#84331a', '#280e12'], rim: '#ff6a2a', side: 0, tint: ['#ff6a2a', 0.08], brow: 2, eye: 'narrow', mouth: 'bared' },
};
export const PORTRAIT_TONE_IDS = Object.keys(PORTRAIT_TONES);
// The tone words of the lore file (a line's `tone`, a speaker's manner), each read as one of the six.
const TONE_WORDS = {
  calm: 'measured cool precise patient slow quiet wary level easy',
  urgent: 'blunt loud fast quick sharp',
  stern: 'grave grim hard flat spare fair tired dry formal',
  warm: 'gentle cheerful hearty curious frank wry sly grinning soft kind peaceful',
  eerie: 'doubled thin wordless many grinding once',
  fierce: 'reckless hot',
};
const TONE_OF = {};
for (const [tone, words] of Object.entries(TONE_WORDS)) for (const word of words.split(' ')) TONE_OF[word] = tone;

/** One of PORTRAIT_TONE_IDS for a tone word (`comms.tone`, a lore line's), else for the speaker's own manner, else calm. */
export function portraitTone(speakerId, tone) {
  const read = (text) => {
    if (typeof text !== 'string') return undefined;
    for (const word of text.toLowerCase().split(/[^a-z]+/)) { const hit = own(PORTRAIT_TONES, word) ? word : own(TONE_OF, word); if (hit) return hit; }
    return undefined;
  };
  return read(tone) ?? read(own(SPEAKERS, speakerId)?.tone) ?? 'calm';
}

/** A 32 x 32 figure. px holds each cell's colour (null where empty); a cell in `glow` gives its own light and takes none. */
function grid() {
  const px = new Array(N * N).fill(null), glow = new Array(N * N).fill(false);
  const set = (x, y, w, h, col, emit = false, only = false) => {
    for (let j = Math.max(0, y); j < Math.min(N, y + h); j++) for (let i = Math.max(0, x); i < Math.min(N, x + w); i++) {
      const k = j * N + i;
      if (only && px[k] === null) continue;
      px[k] = col; glow[k] = emit && col !== null;
    }
  };
  return {
    px, glow,
    R: (x, y, w, h, col) => set(x, y, w, h, col),
    P: (x, y, col) => set(x, y, 1, 1, col),
    /** A rectangle and its mirror image across the middle. */
    M: (x, y, w, h, col) => { set(x, y, w, h, col); set(N - x - w, y, w, h, col); },
    /** Cells that give light: eyes, flames, molten cracks. */
    L: (x, y, w, h, col) => set(x, y, w, h, col, true),
    LM: (x, y, w, h, col) => { set(x, y, w, h, col, true); set(N - x - w, y, w, h, col, true); },
    /** Clear cells. */
    C: (x, y, w = 1, h = 1) => set(x, y, w, h, null),
    /** Paint only where something is drawn already: shade, soot, a mask on a face. */
    over: (x, y, w, h, col) => set(x, y, w, h, col, false, true),
    overM: (x, y, w, h, col) => { set(x, y, w, h, col, false, true); set(N - x - w, y, w, h, col, false, true); },
    /** An ellipse; y0 and y1 keep only those rows of it (a cap is the top rows of a head a little larger). */
    E(cx, cy, rx, ry, col, y0 = 0, y1 = N - 1) {
      for (let y = Math.max(y0, Math.ceil(cy - ry)); y <= Math.min(y1, Math.floor(cy + ry)); y++) {
        const k = (y - cy) / ry, half = rx * Math.sqrt(Math.max(0, 1 - k * k)), xa = Math.ceil(cx - half), xb = Math.floor(cx + half);
        if (xb >= xa) set(xa, y, xb - xa + 1, 1, col);
      }
    },
  };
}

// ---- the pieces of a person

/** Shoulders, a chest in the chin's shade and a V collar. sw: half the width of the shoulders. */
function bust(g, garb, trim = garb, sw = 12) {
  g.E(15.5, 31.5, sw, 7.5, garb);
  g.E(15.5, 33, sw - 4, 7, lit(garb, -0.2));
  g.M(12, 24, 2, 1, trim); g.M(13, 25, 2, 1, trim); g.M(14, 26, 2, 1, trim);
}

/** A neck and a head: rows 7 to 21, eyes on row 14. hw: half its width. */
function head(g, skin, { hw = 6, square = false, age = false } = {}) {
  const s2 = lit(skin, -0.22), s3 = lit(skin, -0.42), edge = Math.floor(15.5 + hw);
  g.R(13, 20, 6, 4, s2); g.R(13, 23, 6, 1, s3);
  g.E(15.5, 14, hw, 7.5, skin);
  if (square) { g.R(N - edge - 1, 15, 2 * edge - N + 2, 5, skin); g.R(12, 20, 8, 2, skin); }
  g.M(N - edge - 2, 14, 1, 2, s2);              // ears
  g.over(edge - 1, 11, 2, 8, s2);               // the far cheek, away from the light
  g.over(12, 21, 8, 1, s2);                     // under the jaw
  if (age) { g.overM(11, 16, 2, 1, s2); g.over(13, 9, 6, 1, s2); }
}

/** Hair or a hat that sits on the skull, down to row `bottom`. */
const cap = (g, col, hw = 6, bottom = 10) => g.E(15.5, 14, hw + 0.7, 8.4, col, 0, bottom);

function mouth(g, f, skin, y = 19, lip = lit(skin, -0.5)) {
  const m = f.talk ? 'open' : PORTRAIT_TONES[f.tone].mouth;
  if (m === 'open') { g.R(14, y, 4, 2, '#3a1a1e'); g.R(14, y, 4, 1, '#f4f1e6'); return; }
  if (m === 'bared') { g.R(13, y, 6, 2, '#3a1a1e'); g.R(13, y, 6, 1, '#f4f1e6'); return; }
  g.R(14, y, 4, 1, lip);
  if (m === 'smile') g.M(13, y - 1, 1, 1, lip);
  if (m === 'frown') g.M(13, y + 1, 1, 1, lip);
}

/**
 * Eyes, brows, a nose and a mouth, by the tone. o.big: eyes two rows tall (the young). o.narrow: eyes that are never
 * more than a slit (the wary). o.eyes false: none (goggles do it). o.glow: the colour eyes burn in the eerie tone.
 */
function face(g, f, { skin, iris = '#2a2f45', brow = '#3a2a22', big = false, narrow = false, eyes = true, glow = ARCANE }) {
  const T = PORTRAIT_TONES[f.tone], s2 = lit(skin, -0.22), W = '#f4f1e6', ey = 14;
  const eye = f.blink ? 'shut' : narrow && T.eye !== 'glow' ? 'narrow' : big && T.eye === 'open' ? 'wide' : T.eye;
  if (eyes) for (const side of [0, 1]) {
    const X = (x) => (side ? N - 1 - x : x);
    if (eye === 'shut') { g.P(X(12), ey, lit(skin, -0.5)); g.P(X(13), ey, lit(skin, -0.5)); }
    else if (eye === 'narrow') { g.P(X(12), ey - 1, s2); g.P(X(13), ey - 1, s2); g.P(X(12), ey, iris); g.P(X(13), ey, iris); }
    else if (eye === 'glow') { g.L(X(12), ey, 1, 1, glow); g.L(X(13), ey, 1, 1, WHITE); }
    else { if (eye === 'wide') { g.P(X(12), ey - 1, W); g.P(X(13), ey - 1, W); } g.P(X(12), ey, W); g.P(X(13), ey, iris); }
    const by = ey - 2 - (eye === 'wide' || T.brow < 0 ? 1 : 0);
    g.P(X(11), by - (T.brow === 2 ? 1 : 0), brow); g.P(X(12), by, brow); g.P(X(13), by + (T.brow >= 1 ? 1 : 0), brow);
  }
  g.P(16, ey + 2, s2); g.P(16, ey + 3, s2); g.P(15, ey + 3, lit(skin, -0.12));
  mouth(g, f, skin);
}

// ---- the Five who appear under more than one fire

/** Orrin Brask: a gate-helm, a nose guard and a slag-glass plate on each shoulder. */
function drawAnvil(g, f, { trim = CREAM, plate = '#5c6f8f', plume = null, beard = false, badge = null } = {}) {
  const skin = SKIN.deep, dark = lit(STEEL, -0.35);
  bust(g, '#3a4258', trim, 13);
  g.M(3, 23, 9, 7, plate); g.M(3, 23, 9, 1, trim); g.M(4, 25, 6, 1, lit(plate, 0.4)); g.M(4, 27, 3, 1, lit(plate, 0.4));
  head(g, skin, { hw: 6.5, square: true });
  face(g, f, { skin, iris: '#3a2a1a', brow: '#1b1410' });
  if (beard) { g.over(11, 18, 10, 4, '#2a1a12'); mouth(g, f, skin); }
  g.E(15.5, 14, 7.6, 8.6, STEEL, 0, 11);                                   // the dome
  g.R(8, 11, 16, 1, dark);                                                 // its brow rim
  g.M(8, 12, 3, 9, STEEL); g.M(10, 19, 2, 3, dark);                        // cheek guards
  g.R(15, 11, 2, 6, STEEL); g.R(15, 11, 1, 6, lit(STEEL, 0.3));            // the nose guard
  g.R(15, 4, 2, 7, lit(STEEL, 0.3)); g.R(14, 5, 4, 1, trim);               // the crest
  g.M(9, 14, 1, 1, GOLD); g.M(9, 18, 1, 1, GOLD);                          // rivets
  if (plume) { g.R(15, 2, 2, 3, plume); g.R(17, 3, 3, 2, plume); g.R(19, 5, 2, 3, lit(plume, -0.25)); }
  badge?.(g);
}

/** Sael Venn: cropped hair with a swept fringe, diver's goggles pushed up, a runner's scarf and the pulse rifle slung. */
function drawDart(g, f, { scarf = CREAM, streak = AZURE, lens = '#2f5d6e', scar = false, grin = false, badge = null } = {}) {
  const skin = SKIN.tan, hair = '#23263a', lip = lit(skin, -0.5);
  g.R(25, 13, 2, 17, STEEL); g.R(25, 13, 1, 17, lit(STEEL, 0.3)); g.L(25, 12, 2, 1, streak);
  bust(g, '#2a3554', scarf, 11);
  head(g, skin, { hw: 5.6 });
  cap(g, hair, 5.6, 10); g.R(17, 10, 5, 2, hair); g.R(20, 12, 2, 3, hair); g.P(21, 15, hair);
  g.R(18, 7, 1, 5, streak);
  g.R(9, 8, 14, 1, SOOT); g.M(10, 6, 4, 3, lens); g.M(11, 7, 2, 1, ICE);
  face(g, f, { skin, iris: '#2a4a5a', brow: hair });
  g.E(15.5, 24, 8, 3.4, scarf); g.R(9, 24, 14, 1, lit(scarf, -0.2)); g.R(21, 26, 3, 4, lit(scarf, -0.25));
  if (scar) { g.over(11, 15, 1, 1, lit(skin, -0.45)); g.over(12, 16, 1, 1, lit(skin, -0.45)); g.over(13, 17, 1, 1, lit(skin, -0.45)); }
  if (grin && !f.talk) { g.R(13, 19, 6, 1, '#f4f1e6'); g.M(12, 18, 1, 1, lip); }
  badge?.(g);
}

const flameBadge = (x, y) => (g) => { g.R(x + 2, y, 1, 2, AMBER); g.R(x + 1, y + 2, 3, 1, AMBER); g.R(x, y + 3, 5, 1, AMBER); };
const blockBadge = (x, y) => (g) => { g.R(x, y, 5, 4, AZURE); g.R(x, y + 2, 5, 1, lit(AZURE, -0.4)); g.R(x + 2, y, 1, 2, lit(AZURE, -0.4)); };

// ---- every speaker. faction picks the plate behind them; the frame is the speaker's own colour.

const PORTRAITS = {
  // ---------------------------------------------------------------- the present vigil, 262 D.
  wren: { faction: 'jade', draw(g, f) { // the Spark: a cowlick, freckles, a seed sprig behind the ear and the lamp she counts by
    const skin = SKIN.fair, hair = '#7a4a2a', hood = '#3f7a4a';
    g.E(15.5, 13, 9, 9.5, lit(hood, -0.25));
    bust(g, hood, '#b9f27c', 11);
    head(g, skin);
    cap(g, hair, 6, 11); g.R(10, 11, 2, 2, hair); g.R(19, 11, 3, 1, hair); g.P(21, 12, hair);
    g.R(17, 5, 2, 2, hair); g.P(19, 4, hair); g.R(12, 7, 5, 1, lit(hair, 0.3));
    face(g, f, { skin, iris: '#3f6a3a', brow: hair, big: true });
    g.overM(11, 16, 1, 1, lit(skin, -0.2)); g.overM(13, 17, 1, 1, lit(skin, -0.2));
    g.R(22, 9, 1, 4, '#5f8f4a'); g.P(23, 9, '#b9f27c'); g.P(21, 8, '#b9f27c'); g.P(23, 11, '#b9f27c');
    g.R(5, 21, 2, 2, STEEL); g.R(4, 23, 4, 5, '#3a3210'); g.L(5, 24, 2, 3, GOLD);
  } },
  tamsin: { faction: 'jade', draw(g, f) { // the Hearthkeeper: grey hair pinned in a bun, a lined face, a high collar and a seed clasp
    const skin = SKIN.worn, hair = '#b9bccb', robe = '#2f5d3a', bronze = '#b07a48';
    bust(g, robe, bronze, 11);
    head(g, skin, { age: true });
    cap(g, hair, 6, 10); g.M(9, 10, 2, 4, hair);
    g.E(15.5, 4, 3, 2.4, hair); g.R(14, 3, 4, 1, lit(hair, 0.3)); g.R(18, 4, 4, 1, bronze);
    face(g, f, { skin, iris: '#3a4a3a', brow: '#8a94ab' });
    g.M(10, 21, 3, 4, robe); g.M(10, 21, 1, 4, bronze);
    g.E(15.5, 27, 1.6, 1.6, '#b9f27c');
  } },
  corin: { faction: 'azure', draw(g, f) { // the old Azure Keeper: bald, a white beard, heavy lids and a breakwater-block clasp
    const skin = '#e0b090', white = '#e3e6ee';
    bust(g, '#2f4f8a', AZURE, 12);
    head(g, skin, { square: true, age: true });
    g.M(9, 11, 2, 6, SILVER); g.R(13, 8, 3, 1, lit(skin, 0.3));
    face(g, f, { skin, iris: '#4a6a8a', brow: white });
    g.M(12, 13, 2, 1, lit(skin, -0.22)); g.M(12, 15, 2, 1, lit(skin, -0.3));
    g.E(15.5, 20, 5.6, 4.6, white, 18, 24); g.R(12, 17, 3, 1, white); g.R(17, 17, 3, 1, white);
    g.R(14, 19, 4, f.talk ? 2 : 1, '#5c6f8f');
    g.R(14, 26, 4, 3, AZURE); g.R(15, 27, 2, 1, '#bfe9ff');
    if (!f.rest) return;
    // The last night: his lids down, the end of a smile in the beard, a blanket round his neck and the tin cup, still steaming.
    const blanket = '#8a5a4a', tin = '#aeb6c6';
    g.M(12, 13, 2, 1, skin); g.M(12, 14, 2, 1, lit(skin, -0.5)); g.M(11, 15, 1, 1, lit(skin, -0.32)); g.M(12, 15, 2, 1, lit(skin, -0.14));
    g.R(14, 19, 4, 1, '#5c6f8f'); g.M(13, 18, 1, 1, '#5c6f8f');
    g.M(4, 24, 8, 7, blanket); g.M(4, 24, 8, 1, lit(blanket, 0.35)); g.M(6, 23, 5, 1, blanket); for (const y of [26, 29]) g.M(4, y, 8, 1, '#c9a040'); g.M(11, 25, 1, 6, lit(blanket, -0.35));
    g.R(20, 22, 6, 6, tin); g.R(20, 22, 6, 1, '#5a3a24'); g.R(20, 23, 1, 5, lit(tin, 0.45)); g.R(25, 23, 1, 5, lit(tin, -0.3)); g.P(23, 25, lit(tin, -0.35)); g.R(26, 23, 2, 1, tin); g.R(27, 24, 1, 2, tin); g.R(26, 26, 2, 1, tin);
    g.R(19, 26, 5, 3, skin); g.R(19, 26, 5, 1, lit(skin, 0.25)); g.R(19, 28, 5, 1, lit(skin, -0.25));
    g.L(22, 20, 1, 1, '#e8eef8'); g.L(23, 18, 1, 1, '#e8eef8'); g.L(22, 16, 1, 1, '#c6d0e4');
  } },
  dessa: { faction: 'amber', draw(g, f) { // the Hearthwright: a knotted headscarf, goggles pushed up, soot on her cheek and a flame on her apron
    const skin = SKIN.tan, hair = '#c2552a', scarf = '#e0823f';
    bust(g, WOOD, AMBER, 12);
    head(g, skin, { hw: 6.4 });
    cap(g, scarf, 6.4, 10); g.R(22, 9, 2, 3, scarf); g.P(24, 11, scarf); g.P(23, 12, lit(scarf, -0.25));
    g.M(9, 11, 1, 5, hair); g.R(11, 11, 3, 1, hair);
    g.R(9, 8, 14, 1, SOOT); g.M(10, 6, 5, 3, STEEL); g.M(11, 7, 3, 1, '#bfe9ff');
    face(g, f, { skin, iris: '#5a3a22', brow: hair });
    g.over(19, 16, 2, 2, '#8a7a72'); g.over(11, 17, 1, 1, '#8a7a72');
    g.R(15, 25, 2, 1, AMBER); g.R(14, 26, 4, 1, AMBER); g.R(13, 27, 6, 1, AMBER);
  } },

  // ---------------------------------------------------------------- the Five
  anvil: { faction: 'compact', draw: (g, f) => drawAnvil(g, f) },
  dart: { faction: 'compact', draw: (g, f) => drawDart(g, f) },
  patch: { faction: 'compact', draw(g, f) { // the Medic: a thin face, round spectacles, a white cap with a green cross and the graft-injector
    const skin = SKIN.pale, fr = SOOT, hair = WOOD;
    g.R(24, 15, 1, 14, STEEL); g.L(24, 14, 1, 1, GOOD); g.R(23, 17, 3, 1, STEEL);
    bust(g, SILVER, GOOD, 10);
    head(g, skin, { hw: 5.4 });
    cap(g, '#e3e6ee', 5.4, 10); g.R(10, 10, 12, 1, '#b9bccb');
    g.R(15, 6, 2, 4, GOOD); g.R(14, 7, 4, 2, GOOD);
    g.M(10, 11, 1, 4, hair);
    face(g, f, { skin, iris: '#3a5a4a', brow: hair });
    g.M(11, 13, 4, 1, fr); g.M(11, 15, 4, 1, fr); g.M(11, 14, 1, 1, fr); g.M(14, 14, 1, 1, fr); g.R(15, 14, 2, 1, fr);
  } },
  cog: { faction: 'compact', draw(g, f) { // the Engineer: a blaze of orange hair, gold-lensed goggles, a grin and a wrench over her shoulder
    const skin = SKIN.fair, hair = '#e0823f', lip = lit(skin, -0.5);
    g.R(4, 17, 2, 12, STEEL); g.R(3, 14, 4, 3, STEEL); g.C(4, 14, 2, 1);
    bust(g, '#5c6f8f', GOLD, 11);
    head(g, skin);
    g.E(15.5, 9, 9.4, 5.6, hair, 0, 10); g.M(7, 10, 3, 7, hair);
    for (const [x, y] of [[7, 5], [11, 2], [16, 2], [20, 3], [24, 6]]) g.R(x, y, 2, 3, hair);
    g.R(12, 5, 4, 1, lit(hair, 0.35));
    face(g, f, { skin, brow: hair, eyes: false });
    g.R(8, 13, 16, 2, SOOT); g.M(10, 12, 5, 4, '#b07a48'); g.LM(11, 13, 3, 2, GOLD); g.LM(11, 13, 1, 1, WHITE);
    if (f.blink) g.M(11, 13, 3, 2, '#8a6a2a');
    if (!f.talk) { g.R(13, 19, 6, 1, '#f4f1e6'); g.M(12, 18, 1, 1, lip); }
    g.overM(11, 17, 1, 1, lit(skin, -0.2));
    g.R(14, 26, 4, 3, GOLD); g.R(15, 25, 2, 5, GOLD); g.R(15, 27, 2, 1, '#3a3210');
  } },
  forge: { faction: 'compact', draw(g, f) { // the smith, the eldest: a white braid, a sweat-band, a leather apron and a hammer still hot
    const skin = SKIN.deep, white = '#e3e6ee';
    g.R(24, 22, 2, 8, WOOD); g.R(22, 18, 6, 4, STEEL); g.R(22, 18, 6, 1, lit(STEEL, 0.35)); g.L(22, 19, 1, 3, HOT);
    bust(g, LEATHER, ARCANE, 12);
    head(g, skin, { hw: 6.4, square: true, age: true });
    cap(g, white, 6.4, 9); g.R(9, 9, 14, 2, WOOD); g.R(9, 9, 14, 1, lit(WOOD, 0.25));
    [[7, 12], [6, 15], [7, 18], [6, 21], [7, 24]].forEach(([x, y], k) => g.R(x, y, 3, 3, k % 2 ? SILVER : white));
    g.R(7, 27, 3, 1, ARCANE);
    face(g, f, { skin, iris: '#2a1a12', brow: white });
  } },

  // ---------------------------------------------------------------- the captains of the Crossing, 187 D.
  idris: { faction: 'amber', draw(g, f) { // the Forgemaster: a forge cap with a brass band, a black beard and the Amber captain's sash
    const skin = SKIN.brown, black = '#23263a';
    bust(g, SOOT, AMBER, 13);
    for (let k = 0; k < 7; k++) g.over(6 + k * 2, 24 + k, 4, 2, k % 2 ? AMBER : lit(AMBER, -0.2));
    head(g, skin, { hw: 6.5, square: true });
    cap(g, WOOD, 6.5, 10); g.R(8, 10, 16, 1, GOLD); g.R(8, 11, 16, 1, lit(WOOD, -0.3));
    face(g, f, { skin, iris: '#2a1a12', brow: black });
    g.M(9, 13, 2, 6, black); g.E(15.5, 20, 6.8, 5, black, 18, 25); g.R(12, 17, 3, 1, black); g.R(17, 17, 3, 1, black);
    g.R(14, 19, 4, f.talk ? 2 : 1, '#8a3a2a');
  } },
  thessa: { faction: 'azure', draw(g, f) { // the Warden-Admiral: a peaked cap with a block badge and gold braid, epaulettes, a scar
    const skin = SKIN.pale, navy = '#23355e', hair = LEATHER;
    bust(g, navy, AZURE, 12);
    g.M(3, 24, 8, 2, GOLD); g.M(3, 26, 8, 1, '#b07a48'); for (const x of [4, 6, 8]) g.M(x, 27, 1, 2, GOLD);
    head(g, skin, { hw: 5.8 });
    g.M(9, 11, 2, 5, hair);
    g.E(15.5, 7.5, 8.5, 4.2, navy); g.R(7, 9, 18, 1, GOLD); g.R(8, 11, 16, 1, '#16233a');
    g.R(14, 5, 4, 3, AZURE); g.R(15, 6, 2, 1, '#bfe9ff');
    face(g, f, { skin, iris: '#3a5a7a', brow: hair });
    for (const k of [0, 1, 2]) g.over(18 + k, 16 + k, 1, 1, lit(skin, -0.42));
    g.M(10, 20, 3, 5, navy); g.M(10, 20, 1, 5, AZURE);
  } },
  onwe: { faction: 'jade', draw(g, f) { // the Seedkeeper: a wide woven hat, long beaded locs and a seed on a cord
    const skin = SKIN.deep, locs = '#3a2a22', straw = '#d9b24a';
    bust(g, '#3f7a4a', '#b9f27c', 12);
    head(g, skin);
    g.M(7, 11, 3, 15, locs); g.M(8, 13, 1, 12, lit(locs, 0.2)); g.M(8, 16, 1, 1, '#b9f27c'); g.M(8, 21, 1, 1, GOLD);
    g.E(15.5, 9.5, 13, 2.2, straw); g.over(6, 11, 20, 1, lit(straw, -0.3));
    g.E(15.5, 6.5, 6, 3.6, '#c9a040', 0, 8); g.R(10, 8, 12, 1, JADE);
    face(g, f, { skin, iris: '#2a1a12', brow: locs });
    g.R(13, 25, 6, 1, '#b07a48'); g.E(15.5, 27, 1.6, 1.6, '#b9f27c');
  } },

  // ---------------------------------------------------------------- the same heroes under another fire
  azure_dart: { faction: 'azure', draw: (g, f) => drawDart(g, f, { scarf: AZURE, streak: WHITE, lens: '#23355e', badge: blockBadge(4, 24) }) },
  amber_dart: { faction: 'amber', draw: (g, f) => drawDart(g, f, { scarf: AMBER, streak: '#ff6a2a', lens: '#8a3a22', scar: true, grin: true, badge: flameBadge(4, 24) }) },
  azure_anvil: { faction: 'azure', draw: (g, f) => drawAnvil(g, f, { trim: AZURE, plate: '#3f6a9a', plume: AZURE, badge: blockBadge(5, 26) }) },
  amber_anvil: { faction: 'amber', draw: (g, f) => drawAnvil(g, f, { trim: AMBER, plate: '#a8703f', beard: true, badge: flameBadge(5, 26) }) },

  // ---------------------------------------------------------------- the Tide
  sovereign: { faction: 'tide', draw(g, f) { // the Third Tyrant: a crown of shards over a face that is not there, and too many eyes in it
    const ash = '#5a546a';
    g.E(15.5, 33, 14, 11, '#2a2438');
    g.E(15.5, 14.5, 7.4, 9.4, ash);
    g.M(8, 4, 2, 6, ash); g.M(11, 2, 2, 6, ash); g.R(15, 2, 2, 5, ash);
    g.LM(8, 4, 2, 1, ARCANE); g.LM(11, 2, 2, 1, ARCANE); g.L(15, 2, 2, 1, WHITE);
    g.E(15.5, 15, 5.2, 6.8, VOID);
    [[13, 11], [18, 11], [15, 13], [11, 15], [20, 15], [16, 16], [13, 18], [18, 18]].forEach(([x, y], k) => { if (!(f.blink && k % 2)) g.L(x, y, 1, 1, k % 3 ? '#ecd0ff' : WHITE); });
    g.L(f.talk ? 13 : 14, 20, f.talk ? 6 : 4, 1, f.talk ? '#ecd0ff' : ARCANE);
    for (const [x, y] of [[5, 9], [26, 12], [4, 19], [27, 20], [6, 25]]) g.P(x, y, STEEL);
  } },
  colossus: { faction: 'tide', draw(g, f) { // the First Tyrant: a slab of slag with a brow ridge, two sunk eyes and the furnace showing through its cracks
    const slag = '#4a4250', plate = '#6b6470';
    g.M(2, 21, 7, 9, '#3a3240');
    g.E(15.5, 21, 13.4, 14, slag, 8, 31);
    g.R(7, 5, 18, 5, '#544c5e'); g.R(7, 5, 18, 1, '#8a8296'); g.R(12, 6, 3, 2, plate); g.R(20, 7, 3, 1, plate);
    g.R(5, 10, 22, 4, '#5c5466'); g.R(5, 10, 22, 1, plate);
    g.M(9, 14, 4, 3, VOID); if (!f.blink) g.LM(10, 15, 2, 1, GOLD);
    g.L(8, 18, 1, 5, '#ff6a2a'); g.L(9, 22, 3, 1, '#ff6a2a'); g.L(22, 17, 1, 6, '#ff6a2a'); g.L(19, 23, 3, 1, '#ff6a2a'); g.L(15, 25, 1, 5, HOT); g.L(16, 26, 1, 3, GOLD);
    g.R(11, 21, 10, 2, VOID); if (f.talk || f.tone === 'fierce' || f.tone === 'urgent') g.L(12, 21, 8, 1, HOT);
  } },
  matriarch: { faction: 'tide', draw(g, f) { // the Second Tyrant: a chitin head, a cluster of eyes, bone mandibles and egg-sacs glowing behind her
    const chitin = '#3f4a2a', sac = '#b9f27c';
    g.E(15.5, 33, 13.5, 8, '#2f3a22');
    g.L(6, 27, 3, 2, sac); g.L(23, 27, 3, 2, sac);
    g.M(10, 5, 1, 3, chitin); g.M(9, 3, 1, 3, chitin); g.M(8, 2, 1, 2, chitin);
    g.E(15.5, 15, 8, 9.4, chitin);
    g.R(10, 7, 12, 1, lit(chitin, 0.3)); g.R(9, 9, 14, 1, lit(chitin, -0.25));
    if (f.blink) g.M(9, 11, 4, 4, '#5f6a3a'); else { g.LM(9, 11, 4, 4, sac); g.LM(10, 12, 1, 1, WHITE); }
    g.LM(13, 9, 1, 1, GOLD); g.LM(13, 16, 2, 2, GOLD); g.L(15, 13, 2, 1, sac);
    g.R(14, 21, 4, f.talk ? 4 : 2, VOID);
    g.M(11, 21, 2, 6, BONE); g.M(13, 25, 2, 2, BONE); g.M(11, 21, 1, 6, lit(BONE, -0.3));
  } },

  // ---------------------------------------------------------------- the Travelers' Tales
  traveler: { faction: 'travelers', draw(g, f) { // the Oar-Hand: a knit cap with a rolled brim, stubble, an earring, one brow up and an oar
    const skin = SKIN.worn, yellow = '#d9b24a', brow = '#5a4030';
    g.R(24, 7, 2, 23, WOOD); g.R(23, 2, 4, 6, '#c9a040'); g.R(23, 2, 1, 6, lit('#c9a040', 0.3));
    bust(g, '#8a7f3a', yellow, 12);
    head(g, skin, { hw: 6.2, square: true });
    cap(g, '#2f5d6e', 6.2, 9); g.R(9, 9, 14, 2, yellow); g.R(9, 10, 14, 1, lit(yellow, -0.25)); g.R(15, 3, 2, 3, yellow);
    face(g, f, { skin, iris: '#3a2a1a', brow });
    g.over(11, 18, 10, 3, lit(skin, -0.14)); mouth(g, f, skin);
    if (!f.talk) g.P(18, 18, lit(skin, -0.5));
    g.R(18, 11, 3, 2, skin); g.R(18, 11, 3, 1, brow);
    g.L(9, 16, 1, 1, GOLD);
  } },
  boatman: { faction: 'travelers', draw(g, f) { // the Greenstep skiff's boatman: a hood pulled low, grey stubble, narrow eyes and a storm lantern held up
    const skin = '#b98560', hood = '#3f4a3a';
    g.R(5, 9, 1, 2, STEEL); g.R(4, 11, 3, 2, STEEL); g.R(3, 13, 5, 8, '#3a3210'); g.L(4, 14, 3, 6, GOLD); g.L(5, 15, 1, 3, WHITE);
    g.E(15.5, 13, 9.5, 10.5, hood);
    bust(g, hood, '#c9a040', 12);
    head(g, skin, { hw: 5.8, square: true });
    g.E(15.5, 14, 6.6, 8.4, lit(hood, -0.3), 0, 10); g.M(9, 10, 1, 10, lit(hood, -0.3));
    face(g, f, { skin, iris: '#2a2a22', brow: '#4a4038', narrow: true });
    g.over(11, 17, 10, 4, lit(skin, -0.18)); mouth(g, f, skin);
    g.R(15, 24, 2, 5, '#c9a040');
  } },
  cinder: { faction: 'travelers', draw(g, f) { // the Pyromancer: hair that is a fire, a soot mask with an ember seam, and sparks
    const skin = SKIN.tan, red = '#d9423f';
    g.E(15.5, 8, 8.6, 6.4, red);
    for (const [x, y] of [[7, 3], [11, 2], [19, 2], [23, 4]]) g.R(x, y, 2, 4, red);
    bust(g, SOOT, '#ff6a2a', 11);
    head(g, skin, { hw: 5.8 });
    g.E(15.5, 14, 6.6, 8.6, HOT, 0, 10);
    g.L(14, 6, 4, 3, GOLD); g.L(15, 4, 2, 2, GOLD); g.L(15, 7, 2, 1, WHITE);
    face(g, f, { skin, iris: '#7a2a12', brow: '#7a2a12', glow: HOT });
    g.over(10, 16, 12, 6, SOOT); g.over(11, 18, 10, 1, '#ff6a2a');
    [[5, 9], [27, 12], [4, 16], [26, 6]].forEach(([x, y], k) => g.L(x, y, 1, 1, k % 2 ? GOLD : HOT));
    g.L(15, 25, 2, 2, GOLD);
  } },
  prism: { faction: 'travelers', draw(g, f) { // the Marksman: long pale hair, a hood, and a visor of prism glass where eyes would be
    const skin = SKIN.pale, hair = SILVER;
    g.R(25, 4, 2, 26, STEEL); g.R(25, 4, 1, 26, lit(STEEL, 0.3)); g.L(25, 3, 2, 1, ICE);
    g.E(15.5, 12.5, 9.4, 10, '#4a4468');
    bust(g, '#2a2440', ARCANE, 11);
    head(g, skin, { hw: 5.6 });
    cap(g, hair, 5.6, 10); g.M(9, 10, 2, 14, hair); g.M(10, 11, 1, 12, lit(hair, -0.2)); g.R(12, 7, 4, 1, WHITE);
    face(g, f, { skin, brow: hair, eyes: false });
    g.R(9, 13, 14, 3, '#23263a');
    if (f.blink) g.R(10, 14, 12, 1, '#3a3f55'); else SPECTRUM.forEach((c, k) => g.L(10 + k, 14, 1, 1, c));
  } },
  bramble: { faction: 'travelers', draw(g, f) { // the Controller: a moss hood, a crown of thorns and a bark mask over half the face, one green eye in it
    const skin = SKIN.brown, moss = '#3f5a32', bark = LEATHER;
    g.E(15.5, 12.5, 9.6, 10, moss);
    bust(g, moss, '#7dbb55', 12);
    g.M(5, 25, 6, 1, '#5f8f4a'); g.M(6, 24, 1, 1, BONE); g.M(9, 26, 1, 1, BONE);
    head(g, skin);
    g.E(15.5, 14, 6.8, 8.4, lit(moss, -0.25), 0, 9);
    g.R(9, 9, 14, 2, bark);
    for (const [x, y] of [[9, 6], [13, 5], [18, 5], [22, 6]]) { g.R(x, y, 1, 3, WOOD); g.P(x, y, BONE); }
    face(g, f, { skin, iris: '#3a2a12', brow: '#2a1a10' });
    g.over(10, 11, 6, 11, bark); g.over(11, 12, 1, 8, lit(bark, 0.2)); g.over(14, 13, 1, 7, lit(bark, -0.25));
    g.L(12, 14, 2, 1, f.blink ? '#5f8f4a' : '#b9f27c');
    for (const [x, y] of [[6, 13], [26, 17], [25, 9]]) g.P(x, y, '#7dbb55');
  } },
  leviathan: { faction: 'tide', draw(g, f) { // the rumoured Tyrant: a riveted iron prow, one porthole eye, a turret stub each side and a grille for a mouth
    const hull = '#3f5560', dark = '#22323a', glass = '#15202a';
    g.R(21, 2, 4, 7, dark); g.R(21, 2, 4, 1, '#b07a48'); g.P(26, 4, STEEL); g.P(27, 6, STEEL);
    g.M(2, 11, 6, 4, '#5c6f78'); g.M(2, 12, 4, 2, dark);
    g.E(15.5, 17.5, 12.6, 11.6, hull);
    g.R(4, 17, 24, 1, dark); g.R(7, 22, 18, 1, dark);
    for (let x = 5; x < 28; x += 3) g.P(x, 18, '#c9a040');
    for (let x = 8; x < 25; x += 3) g.P(x, 23, '#c9a040');
    g.E(15.5, 11.5, 4.6, 4.6, '#b07a48'); g.E(15.5, 11.5, 3.5, 3.5, glass);
    if (!f.blink) { g.L(14, 10, 4, 4, '#7fe3d8'); g.R(15, 10, 2, 4, glass); g.L(14, 10, 1, 1, WHITE); }
    g.R(9, 24, 14, 4, glass); for (let x = 11; x < 22; x += 3) g.R(x, 24, 1, 4, hull);
    if (f.talk || f.tone === 'fierce') g.L(9, 27, 14, 1, HOT);
    g.R(3, 29, 26, 1, '#7fe3d8');
  } },
  void_weaver: { faction: 'tide', draw(g, f) { // the other rumoured Tyrant: two thin faces, one behind the other, a slit eye in each, and threads
    const back = '#3a2460', front = '#5a3a8a', tall = f.blink ? 1 : 4;
    g.E(15.5, 33, 10, 8, '#2a1840');
    g.E(12.5, 15, 4.2, 10.4, back); g.R(12, 2, 1, 4, back);
    g.E(18.5, 16, 4.2, 10.4, front); g.R(18, 2, 2, 5, front);
    g.L(11, 13, 1, tall, '#ecd0ff'); g.L(18, 13, 2, tall + 1, '#ecd0ff'); g.L(18, 14, 1, 1, WHITE);
    g.L(17, 22, 3, 1, ARCANE); if (f.talk) g.L(11, 21, 2, 1, ARCANE);
    for (let k = 0; k < 6; k++) { g.L(3 + k, 8 + k * 3, 1, 1, ARCANE); g.L(28 - k, 6 + k * 4, 1, 1, ARCANE); }
  } },

  // ---------------------------------------------------------------- the Long Thaw, 263 D.
  joss: { faction: 'travelers', draw(g, f) { // the boatman with his hood down: a flat cap, grey stubble, a green neckerchief, a rower's line and the green boat's horn
    const skin = '#b98560', coat = '#4a5a48', tweed = '#75644c', scarf = '#4f9a62', grey = '#9a9288';
    bust(g, coat, '#7d8f72', 12);
    for (let k = 0; k < 8; k++) { g.over(5 + k, 25 + k, 3, 1, k % 2 ? BONE : '#b8a878'); } // the line over his shoulder
    head(g, skin, { hw: 6, square: true, age: true });
    g.M(9, 11, 2, 6, grey);
    g.E(15.5, 7.5, 8.4, 4, tweed); g.R(8, 9, 15, 2, tweed); g.R(10, 5, 7, 1, lit(tweed, 0.25)); g.R(15, 3, 2, 1, lit(tweed, 0.25));
    g.R(6, 10, 14, 2, lit(tweed, -0.35)); g.R(5, 11, 4, 1, lit(tweed, -0.35));               // the peak, pulled down on one side
    face(g, f, { skin, iris: '#2a2a22', brow: '#6a6058', narrow: true });
    g.over(11, 17, 10, 4, lit(skin, -0.16)); for (const [x, y] of [[11, 18], [13, 20], [18, 20], [20, 18], [12, 17], [19, 17]]) g.over(x, y, 1, 1, grey); mouth(g, f, skin);
    g.R(11, 22, 10, 3, scarf); g.R(11, 24, 10, 1, lit(scarf, -0.3)); g.R(12, 25, 3, 3, scarf); g.R(12, 25, 1, 3, lit(scarf, 0.3));
    g.R(21, 26, 6, 3, BONE); g.R(20, 27, 2, 2, lit(BONE, -0.3)); g.R(26, 22, 3, 6, BONE); g.R(25, 20, 5, 3, BONE); g.R(26, 20, 3, 1, '#6a5a3a'); g.R(22, 26, 1, 3, GOOD); g.R(26, 24, 3, 1, GOOD);
  } },
  ilka: { faction: 'azure', draw(g, f) { // the steerswoman: square and grey, hair cut with a boat knife, an oilskin with the collar up, and the blue boat's horn
    const skin = '#c79a78', hair = '#a3a9b8', oil = '#2b4260', wool = '#8fa9c4';
    g.R(4, 9, 2, 21, WOOD); g.R(4, 9, 1, 21, lit(WOOD, 0.25)); g.R(2, 7, 6, 2, STEEL);        // the tiller, close to hand
    bust(g, oil, '#4a6a94', 13);
    g.R(12, 23, 8, 6, wool); for (let k = 0; k < 4; k++) g.R(12 + k * 2, 23 + (k % 2), 1, 5, lit(wool, -0.25)); // a ganzey under it
    head(g, skin, { hw: 6.6, square: true, age: true });
    cap(g, hair, 6.6, 10); g.M(8, 9, 2, 9, hair); g.R(10, 10, 12, 1, hair); g.R(17, 11, 4, 1, hair); g.P(12, 11, hair); g.R(11, 7, 5, 1, lit(hair, 0.4)); g.M(8, 17, 2, 1, lit(hair, -0.3));
    face(g, f, { skin, iris: '#3f6f9a', brow: '#767d90' });
    g.over(11, 17, 1, 1, lit(skin, -0.25)); g.over(20, 17, 1, 1, lit(skin, -0.35));
    g.M(7, 20, 4, 6, oil); g.M(7, 20, 1, 6, '#4a6a94'); g.M(10, 20, 1, 5, lit(oil, -0.35));
    for (let k = 0; k < 6; k++) g.over(20 - k, 24 + k, 2, 1, LEATHER);
    g.R(20, 27, 7, 3, '#cbb98c'); g.R(26, 24, 3, 5, '#cbb98c'); g.R(22, 27, 1, 3, AZURE); g.R(26, 26, 3, 1, AZURE);
  } },
  bess: { faction: 'amber', draw(g, f) { // the bosun: a broad red face, a knotted kerchief, two thick braids, hoops in her ears, and never a shut mouth
    const skin = '#dc9a72', hair = '#a8502a', red = '#c8453a', knit = '#e8dcc0';
    bust(g, '#7a5a3a', AMBER, 14);
    for (let y = 24; y < 31; y += 2) g.over(12, y, 8, 1, red);
    head(g, skin, { hw: 7.2, square: true });
    g.R(9, 19, 14, 2, skin); g.R(11, 21, 10, 1, lit(skin, -0.12)); g.R(11, 22, 10, 2, lit(skin, -0.36));
    cap(g, red, 7.2, 9); g.R(8, 9, 15, 1, lit(red, -0.3)); g.R(23, 8, 2, 2, red); g.R(25, 9, 2, 2, lit(red, 0.15)); g.R(24, 10, 1, 3, lit(red, -0.25)); for (const [x, y] of [[11, 7], [15, 6], [19, 7], [13, 8], [18, 8]]) g.over(x, y, 1, 1, '#ffd9a0');
    g.R(9, 10, 5, 1, hair); g.R(17, 10, 5, 1, hair);
    for (let k = 0; k < 4; k++) g.M(6 - (k % 2), 16 + k * 3, 3, 3, k % 2 ? lit(hair, 0.18) : hair); g.M(6, 28, 2, 2, AMBER); g.M(8, 11, 1, 6, hair);
    face(g, f, { skin, iris: '#4a3a1a', brow: hair });
    g.overM(10, 16, 2, 2, '#e08060'); g.P(13, 17, lit(skin, -0.2));
    if (PORTRAIT_TONES[f.tone].mouth === 'frown' && !f.talk) g.R(13, 19, 6, 1, lit(skin, -0.5));
    else { g.R(13, 19, 6, f.talk ? 3 : 2, '#3a1a1e'); g.R(13, 19, 6, 1, '#f4f1e6'); g.M(12, 18, 1, 1, lit(skin, -0.5)); g.R(14, f.talk ? 21 : 20, 4, 1, '#c8605a'); }
    g.LM(8, 17, 1, 2, GOLD);
  } },
  provident: { faction: 'compact', draw(g, f) { // no face: a wheelhouse pane with the lamp left on, a grille, a slip coming out of the printer, and the rail
    const iron = '#4b536e', dark = lit(iron, -0.4), brass = '#c99a3f', glass = '#16263a', ink = '#6a5f4a', on = !f.blink;
    g.R(5, 5, 22, 22, iron); g.R(7, 3, 18, 2, iron); g.R(4, 2, 24, 1, dark); g.R(5, 5, 22, 1, lit(iron, 0.35)); g.R(5, 20, 22, 1, dark); g.R(24, 6, 3, 14, lit(iron, -0.2));
    for (const [x, y] of [[6, 6], [25, 6], [6, 18], [25, 18], [6, 25], [25, 25]]) g.P(x, y, '#aab4cc');
    g.R(8, 6, 16, 13, brass); g.R(8, 6, 16, 1, lit(brass, 0.4)); g.R(9, 7, 14, 11, glass);
    if (on) { g.L(10, 8, 12, 9, '#4a3a2a'); g.L(12, 8, 8, 8, '#8a6428'); g.L(13, 9, 6, 6, '#c9902f'); g.L(14, 9, 4, 5, GOLD); g.L(15, 10, 2, 3, WHITE); }
    g.R(14, 7, 4, 1, STEEL); g.R(13, 8, 1, 1, STEEL); g.R(18, 8, 1, 1, STEEL); if (!on) { g.L(15, 11, 2, 2, HOT); }
    for (const [x, y] of [[12, 15], [13, 14], [15, 13], [16, 13], [18, 14], [19, 15], [11, 17], [20, 17]]) g.R(x, y, 1, 1, '#2a1c14'); g.R(15, 13, 2, 5, '#2a1c14'); g.R(12, 16, 8, 1, '#2a1c14'); // the wheel, and nobody at it
    g.R(9, 7, 1, 11, lit(glass, 0.3)); g.R(10, 7, 2, 1, '#7f9ac0'); g.R(9, 8, 1, 3, '#7f9ac0');
    g.R(6, 21, 9, 5, dark); for (let x = 7; x < 14; x += 2) { if (f.talk) g.L(x, 22, 1, 3, GOLD); else g.R(x, 22, 1, 3, '#10131f'); } // the grille it speaks through
    g.R(16, 21, 10, 2, '#10131f'); g.R(17, 22, 8, f.talk ? 8 : 7, '#f4ecd2'); g.R(17, 22, 8, 1, '#c9c0a4'); g.R(18, 24, 5, 1, ink); g.R(18, 26, 6, 1, ink); g.R(18, 28, 3, 1, ink);
    g.R(2, 27, 15, 1, brass); g.R(25, 27, 5, 1, brass); g.M(4, 27, 1, 4, brass); g.R(11, 27, 1, 4, brass); g.R(2, 30, 28, 1, lit(brass, -0.4));
  } },
  chorus: { faction: 'tide', draw(g, f) { // eighty-six in one body: faces coming up through the ash, each a little wrong, none of them angry, and hands held open
    const ash = '#4b4356', pale = '#d9d2c4', soft = '#ffe2b0', E = '#1c1626';
    g.E(15.5, 33, 14.5, 17, ash); g.E(15.5, 14, 10, 11, ash); g.M(4, 19, 3, 6, ash); g.E(15.5, 34, 8, 14, lit(ash, -0.22));
    // One face: its colour by how near the front it is, and what is wrong with it.
    const one = (x, y, w, h, col, { eyes = [1, w - 2], ey = 2, mouthAt = null, lids = false } = {}) => {
      g.R(x + 1, y, w - 2, h, col); g.R(x, y + 1, w, h - 2, col); g.R(x + 1, y, w - 2, 1, lit(col, 0.3)); g.R(x + w - 1, y + 1, 1, h - 2, lit(col, -0.25)); g.R(x + 1, y + h, w - 2, 1, lit(ash, -0.4));
      for (const e of eyes) if (lids || f.blink) g.P(x + e, y + ey, lit(col, -0.55)); else g.L(x + e, y + ey, 1, 1, soft);
      if (!lids && !f.blink) for (const e of eyes) g.P(x + e, y + ey - 1, E);
      if (mouthAt) g.R(x + mouthAt[0], y + mouthAt[1], mouthAt[2], f.talk ? 2 : 1, E);
    };
    const far = mix(pale, ash, 0.62), mid = mix(pale, ash, 0.36);
    one(8, 4, 5, 6, far, { eyes: [1, 3], mouthAt: [2, 4, 1] }); one(19, 3, 5, 6, far, { eyes: [1, 3], lids: true, mouthAt: [1, 4, 2] }); one(14, 2, 4, 5, far, { eyes: [1], ey: 2 });
    one(3, 12, 5, 6, far, { eyes: [1, 3], ey: 3 }); one(24, 12, 5, 6, far, { eyes: [0, 3], lids: true, mouthAt: [2, 4, 1] });
    one(5, 20, 6, 7, mid, { eyes: [1, 4], lids: true, mouthAt: [2, 5, 2] }); one(21, 19, 6, 7, mid, { eyes: [1, 4], ey: 3, mouthAt: [2, 5, 2] });
    // The one that has come to the front: a worried, ordinary face, like someone sure he has left a door open.
    g.E(15.5, 15, 5.4, 7, pale); g.R(19, 11, 2, 8, lit(pale, -0.18)); g.R(12, 9, 6, 1, lit(pale, 0.3));
    g.R(12, 12, 2, 1, '#8a8078'); g.R(17, 11, 3, 1, '#8a8078');
    if (f.blink) { g.R(12, 14, 2, 1, E); g.R(18, 14, 2, 1, E); } else { g.R(11, 13, 3, 2, '#6a6070'); g.R(18, 13, 3, 2, '#6a6070'); g.L(12, 14, 1, 1, soft); g.L(19, 14, 1, 1, soft); }
    g.P(15, 16, lit(pale, -0.22)); g.P(15, 17, lit(pale, -0.22)); g.R(14, 19, 4, f.talk ? 2 : 1, E); g.M(13, 18, 1, 1, lit(pale, -0.35));
    // Two hands, palms up.
    for (const x of [8, 19]) { g.R(x, 28, 5, 2, mix(pale, ash, 0.2)); g.R(x, 27, 1, 1, mix(pale, ash, 0.2)); g.R(x + 2, 27, 1, 1, mix(pale, ash, 0.2)); g.R(x + 4, 27, 1, 1, mix(pale, ash, 0.2)); }
    g.L(15, 27, 2, 2, HOT); g.L(15, 27, 1, 1, GOLD);
    for (const [x, y] of [[4, 9], [27, 9], [23, 2], [6, 6]]) g.P(x, y, '#8a8296');            // ash going up off it, and not falling
  } },
  hollow_star: { faction: 'tide', draw(g, f) { // the ring the Sovereign wore, with nobody under it: three pieces of the Shroud turning round a hole, and the red line
    const at = (r, a) => [Math.round(15.5 + Math.cos(a) * r), Math.round(16 + Math.sin(a) * r)], hot = f.talk || f.tone === 'fierce';
    for (let k = 0; k < 14; k++) for (let d = 12; d < (k % 2 ? 14 : 16); d++) { const [x, y] = at(d, (k / 14) * TAU + 0.2); g.L(x, y, 1, 1, d > 13 ? GOLD : d > 12 ? AMBER : '#ff6a2a'); }
    for (let y = 4; y < 29; y++) for (let x = 3; x < 29; x++) if (Math.hypot(x - 15.5, y - 16) <= 12) g.L(x, y, 1, 1, '#0b0914');
    // The three rings, one inside the next: each broken in one place, lit from the top left, its outer edge crusted.
    for (const [r, gap, off] of [[11, 0.36, 0.7], [8, 0.46, 3.1], [5, 0.6, 5.2]]) for (let a = 0; a < TAU; a += 0.04) {
      if (Math.abs(((a - off + 3 * Math.PI) % TAU) - Math.PI) < gap) continue;
      const up = Math.sin(a + 0.8) < -0.2, [x, y] = at(r, a), [u, v] = at(r + 1, a);
      g.L(u, v, 1, 1, up ? '#5f6886' : '#2c3146'); g.L(x, y, 1, 1, up ? '#aab4cc' : '#5b5478');
    }
    if (!f.blink) { g.L(2, 16, 28, 1, '#d9423f'); g.L(9, 16, 13, 1, ALARM); g.L(13, 16, 5, 1, '#ffd0c4'); }
    g.L(15, 13, 1, 2, ARCANE); g.L(16, 18, 1, 2, ARCANE); if (hot) { g.L(14, 14, 3, 1, '#ecd0ff'); g.L(15, 18, 3, 1, '#ecd0ff'); }
  } },
  kestrel: { faction: 'travelers', draw(g, f) { // the captain who never landed: a leather flight cap, amber goggles, a riveted jacket and a scarf the wind has hold of
    const hide = '#7a4e34', dark = lit(hide, -0.4), skin = SKIN.fair, brass = '#c99a3f', scarf = '#3f9ad0';
    g.R(22, 21, 5, 3, scarf); g.R(25, 19, 4, 3, scarf); g.R(27, 17, 3, 3, scarf); g.R(23, 21, 4, 1, lit(scarf, 0.4)); g.R(27, 17, 2, 1, lit(scarf, 0.4)); g.R(24, 24, 4, 1, lit(scarf, -0.3)); // blown out behind
    bust(g, hide, brass, 11); g.R(14, 24, 4, 7, '#efe6d0'); g.R(16, 24, 2, 7, lit('#efe6d0', -0.22)); for (const y of [26, 28, 30]) { g.P(11, y, GOLD); g.P(20, y, GOLD); }
    head(g, skin, { hw: 5.4 });
    cap(g, hide, 5.8, 10); g.M(8, 10, 3, 10, dark); g.M(8, 10, 1, 9, hide); g.M(9, 19, 2, 2, dark); g.R(15, 5, 2, 5, lit(hide, 0.28)); g.R(11, 7, 3, 1, lit(hide, 0.28));
    g.M(9, 21, 1, 2, brass);
    face(g, f, { skin, iris: '#3a2a1a', brow: '#5a3a24' });
    g.R(9, 8, 14, 1, SOOT); g.M(10, 7, 5, 4, brass); g.M(10, 7, 5, 1, lit(brass, 0.45)); g.LM(11, 8, 3, 2, '#c4641e'); g.LM(11, 8, 2, 1, AMBER); g.LM(11, 8, 1, 1, WHITE); // pushed up, to look at you
    if (!f.talk && f.tone !== 'stern') g.P(18, 18, lit(skin, -0.5));
    g.E(15.5, 23, 7, 2.2, scarf); g.R(10, 22, 11, 1, lit(scarf, 0.35)); g.R(10, 24, 12, 1, lit(scarf, -0.3));
  } },
  loom: { faction: 'travelers', draw(g, f) { // the lock-keeper: a sea-teal hood, a dark fringe, a bolted dive-collar, and the tank on her back with its gauge lit
    const teal = '#2f7d86', dark = lit(teal, -0.4), skin = SKIN.tan, fringe = '#274a5a', brass = '#c99a3f';
    g.R(3, 13, 6, 17, brass); g.R(4, 11, 4, 2, brass); g.R(3, 13, 1, 17, lit(brass, 0.45)); g.R(4, 15, 4, 10, '#1d4a5c'); g.L(5, 18, 2, 7, ICE); g.L(5, 18, 1, 7, WHITE); // the tank
    g.R(25, 6, 3, 24, '#4b536e'); g.R(25, 6, 1, 24, STEEL); g.R(24, 4, 5, 3, brass); g.R(24, 4, 5, 1, lit(brass, 0.45)); g.R(25, 13, 3, 2, '#4fc3d9'); g.L(26, 2, 1, 2, ICE);        // the pressure lance
    g.E(15.5, 13, 9, 10.4, teal); g.R(11, 3, 6, 1, lit(teal, 0.4));
    bust(g, teal, lit(teal, 0.4), 11);
    head(g, skin, { hw: 5.8 });
    g.E(15.5, 14, 6.8, 8.4, dark, 0, 9); g.M(9, 9, 1, 12, dark); g.R(10, 9, 12, 2, fringe); g.R(10, 11, 4, 1, fringe); g.R(17, 11, 3, 1, fringe); g.P(11, 12, fringe); g.M(10, 11, 1, 4, fringe);
    face(g, f, { skin, iris: '#1d4a5c', brow: fringe, glow: '#4fc3d9' });
    g.M(12, 13, 2, 1, lit(skin, -0.2));                                                        // heavy lids: she has been up for some time
    g.R(7, 23, 18, 4, brass); g.R(8, 22, 16, 1, lit(brass, 0.45)); g.R(7, 26, 18, 1, lit(brass, -0.4)); for (let x = 9; x < 24; x += 4) g.R(x, 24, 1, 1, lit(brass, -0.6)); // the dive-collar and its bolts
    g.M(12, 28, 1, 1, GOLD); g.M(12, 30, 1, 1, GOLD);
  } },
  vesper: { faction: 'travelers', draw(g, f) { // the seed-vaults' alchemist: a leaf-green hood with pear blossom on it, pale hair, a linen apron and three vials
    const cloak = '#4a6b52', dark = lit(cloak, -0.4), skin = '#c99b78', hair = '#e8e0ee', leaf = '#7dbb55';
    g.E(15.5, 13, 9.4, 10.6, cloak); g.R(10, 4, 5, 1, lit(cloak, 0.4));
    bust(g, cloak, leaf, 12); g.R(11, 25, 10, 6, '#efe6d0'); g.R(18, 25, 3, 6, lit('#efe6d0', -0.22)); g.M(11, 23, 1, 2, '#efe6d0');
    head(g, skin, { hw: 5.4 });
    g.E(15.5, 14, 6.8, 8.6, dark, 0, 9); g.M(9, 9, 1, 13, dark); g.R(10, 9, 12, 1, hair); g.R(10, 10, 5, 2, hair); g.R(18, 10, 4, 1, hair); g.M(10, 11, 1, 9, hair); g.R(11, 12, 2, 1, hair); g.P(11, 13, hair);
    face(g, f, { skin, iris: '#5f8f4a', brow: '#b9aec4', big: true, glow: '#7dffa8' });
    const bloom = (x, y, mid) => { g.R(x, y - 1, 1, 3, '#fff1f4'); g.R(x - 1, y, 3, 1, '#fff1f4'); g.P(x, y, mid ? '#ffb9cd' : GOLD); };
    g.R(6, 7, 3, 1, leaf); g.R(22, 5, 3, 1, leaf); g.R(20, 3, 1, 1, leaf); bloom(9, 6); bloom(12, 3, true); bloom(20, 5); g.R(24, 7, 2, 1, '#5f8f4a');
    [[11, '#3fc98a'], [15, GOLD], [19, '#ff6ad0']].forEach(([x, c]) => { g.R(x, 26, 2, 1, STEEL); g.L(x, 27, 2, 3, c); g.L(x, 27, 1, 1, WHITE); });
    for (const [x, y] of [[4, 18], [27, 15], [5, 11], [26, 21]]) g.L(x, y, 1, 1, leaf);       // spores
  } },

  // ---------------------------------------------------------------- the Record
  narrator: { faction: 'none', draw(g) { // no face: the open ledger, a lamp behind it, a quill and a ribbon
    const ink = '#8a7f6a';
    g.R(10, 8, 3, 5, '#3a3210'); g.R(10, 7, 3, 1, STEEL); g.L(11, 9, 1, 3, GOLD); g.L(11, 5, 1, 2, HOT);
    g.R(4, 25, 24, 2, LEATHER);
    g.R(5, 13, 10, 12, BONE); g.R(17, 13, 10, 12, '#f0e8c8'); g.R(15, 12, 2, 14, WOOD);
    for (let k = 0; k < 4; k++) { g.R(7, 15 + k * 2, 6 - (k % 2), 1, ink); g.R(19, 17 + k * 2, 6 - ((k + 1) % 2) * 2, 1, ink); }
    g.L(18, 14, 2, 2, GOLD);
    for (let k = 0; k < 9; k++) g.R(27 - Math.round(k * 0.7), 4 + Math.round(k * 1.4), k < 5 ? 2 : 1, 2, '#f4f1e6');
    g.P(21, 17, '#23263a');
    g.R(22, 24, 2, 5, GOLD);
  } },
};

/** Whoever has no portrait: a plain bust, no features. */
const FALLBACK = { faction: 'none', draw(g) {
  g.E(15.5, 31.5, 12, 7.5, '#3a4258'); g.R(13, 20, 6, 5, '#343b52'); g.E(15.5, 14, 6, 7.5, '#4a5470'); g.R(12, 9, 3, 1, '#5c6788');
} };

/** Every speaker with a portrait of its own: each key of SPEAKERS, the faction variants of Dart and Anvil among them. */
export const PORTRAIT_IDS = Object.keys(PORTRAITS);

// The plate behind a figure, by faction: a colour and a faint pattern. `mark` is the emblem in the corner tab.
const FACTIONS = {
  amber: { col: AMBER, mark: ['..#..', '..#..', '.###.', '.###.', '#####'] },       // ▲, a flame
  azure: { col: AZURE, mark: ['##.##', '##.##', '.....', '#.###', '#.###'] },       // ■, breakwater blocks
  jade: { col: JADE, mark: ['.###.', '#####', '#####', '#####', '.###.'] },         // ●, a seed
  compact: { col: CREAM, mark: ['..a..', '..a..', '.....', 'b...c', 'b...c'] },     // one crew, three fires
  tide: { col: '#8a5ad0', mark: ['#.#.#', '#.#.#', '#####', '#####', '.....'] },    // a crown of ash
  travelers: { col: '#d9b24a', mark: ['.....', '.#...', '#.#.#', '...#.', '#####'] }, // a wave
  none: { col: GOLD, mark: ['#####', '.....', '####.', '.....', '###..'] },         // lines of the Record
};
const TOKEN = { '--gold': GOLD, '--good': GOOD, '--accent': AZURE, '--ember': AMBER, '--arcane': ARCANE, '--bad': ALARM };

function plate(out, T, faction) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const level = clamp(Math.round((y / (N - 1)) * 5 + ((x + y) % 2 ? 0.3 : -0.3)), 0, 5) / 5; // six bands, their edges dithered
    out[y * N + x] = mix(mix(T.sky[0], T.sky[1], level), FACTIONS[faction].col, 0.1);
  }
  const faint = mix(mix(T.sky[0], T.sky[1], 0.5), FACTIONS[faction].col, 0.34), dot = (x, y, col = faint) => { if (x > 1 && y > 1 && x < N - 2 && y < N - 2) out[y * N + x] = col; };
  if (faction === 'amber') for (let k = 0; k < 14; k++) { const x = 3 + Math.floor(hash(k, 7) * 26), y = 3 + Math.floor(hash(k, 13) * 25); dot(x, y); if (k % 3 === 0) dot(x, y - 1); }
  else if (faction === 'azure') for (let y = 8; y < N; y += 6) for (let x = 2; x < N - 2; x++) { dot(x, y); if ((x + (y % 12 ? 6 : 0)) % 12 === 0) for (let j = 1; j < 6; j++) dot(x, y + j); }
  else if (faction === 'jade') for (const r of [9, 14, 19]) for (let a = Math.PI; a < TAU; a += 0.04) dot(Math.round(15.5 + Math.cos(a) * r * 1.5), Math.round(33 + Math.sin(a) * r));
  else if (faction === 'compact') [[9, AMBER], [15, AZURE], [22, JADE]].forEach(([x, c], k) => { const col = mix(faint, c, 0.6), y = k === 1 ? 4 : 6; dot(x, y, col); dot(x + 1, y, col); dot(x, y + 1, col); dot(x + 1, y + 1, col); for (let j = 3; j < 9; j += 2) dot(x, y + j); });
  else if (faction === 'tide') { for (let k = 0; k < 16; k++) dot(3 + Math.floor(hash(k, 3) * 26), 3 + Math.floor(hash(k, 17) * 25)); for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (x * x + y * y <= 10) dot(24 + x, 7 + y, mix(faint, ALARM, 0.25)); }
  else if (faction === 'travelers') for (const y of [20, 24, 28]) for (let x = 2; x < N - 2; x++) dot(x, y + Math.round(Math.sin(x * 0.8 + y)));
  else for (let y = 6; y < N; y += 4) for (let x = 4; x < N - 4; x++) dot(x, y);
}

function frame(out, edge, faction) {
  const hi = lit(edge, 0.35), lo = lit(edge, -0.35);
  for (let k = 0; k < N; k++) { for (const i of [k, (N - 1) * N + k, k * N, k * N + N - 1]) out[i] = OUTLINE; }
  for (let k = 1; k < N - 1; k++) { out[N + k] = hi; out[k * N + 1] = hi; out[(N - 2) * N + k] = lo; out[k * N + N - 2] = lo; }
  out[N + 1] = WHITE; out[(N - 2) * N + N - 2] = OUTLINE;
  // The faction's emblem, in a dark tab at the top left corner.
  for (let y = 2; y < 9; y++) for (let x = 2; x < 9; x++) out[y * N + x] = OUTLINE;
  FACTIONS[faction].mark.forEach((row, j) => { for (let i = 0; i < 5; i++) { const c = row[i]; if (c !== '.') out[(3 + j) * N + 3 + i] = c === 'a' ? AMBER : c === 'b' ? AZURE : c === 'c' ? JADE : FACTIONS[faction].col; } });
}

const pictures = new Map();
/** The portrait a speaker id is drawn with: its own, else the one SPEAKERS names for it, else null (the plain one). */
function portraitKey(speakerId) {
  if (own(PORTRAITS, speakerId)) return speakerId;
  const named = own(SPEAKERS, speakerId)?.portrait;
  return own(PORTRAITS, named) ? named : null;
}

/**
 * A portrait as data: 1024 colours, row by row, 32 to a row. opts.tone: one of PORTRAIT_TONE_IDS or a tone word of the
 * lore (default: the speaker's own manner). opts.blink and opts.talking: eyes shut, mouth open. An unknown speaker gets
 * the plain bust. The same arguments give the same array, which is kept: do not change it.
 */
export function portraitPixels(speakerId, opts) {
  const key = portraitKey(speakerId), tone = portraitTone(speakerId, opts?.tone), blink = opts?.blink === true, talk = opts?.talking === true;
  const rest = opts?.tone === 'peaceful'; // the one tone word with a picture of its own: Corin's, on his last night
  const name = `${key ?? ''}|${typeof speakerId === 'string' && key === speakerId ? '' : 'as'}|${tone}|${blink ? 1 : 0}${talk ? 1 : 0}${rest ? 1 : 0}`;
  const kept = pictures.get(name);
  if (kept) return kept;
  const spec = key ? PORTRAITS[key] : FALLBACK, T = PORTRAIT_TONES[tone], g = grid(), out = new Array(N * N);
  spec.draw(g, { tone, blink, talk, rest });
  plate(out, T, spec.faction);
  const solid = (x, y) => x >= 0 && y >= 0 && x < N && y < N && g.px[y * N + x] !== null;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, c = g.px[i];
    if (c === null) { if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) out[i] = OUTLINE; continue; }
    if (g.glow[i]) { out[i] = c; continue; }
    const openL = !solid(x - 1, y), openR = !solid(x + 1, y), openU = !solid(x, y - 1), openD = !solid(x, y + 1);
    let col = openU || openL ? lit(c, 0.16) : openR || openD ? lit(c, -0.22) : c; // the key light, from the top left
    if (T.rim) { // the tone's second light: along the edge it strikes, and fading across the figure from that side
      if (T.side === 0) col = mix(col, T.rim, 0.34 * clamp((y - 11) / 18, 0, 1));
      else col = mix(col, T.rim, (T.side > 0 ? openR : openL) ? 0.55 : 0.16 * (T.side > 0 ? x : N - 1 - x) / (N - 1));
    }
    out[i] = T.tint ? mix(col, T.tint[0], T.tint[1]) : col;
  }
  const speaker = typeof speakerId === 'string' ? own(SPEAKERS, speakerId) ?? own(SPEAKERS, key) : undefined;
  frame(out, own(TOKEN, speaker?.colorToken) ?? (key ? FACTIONS[spec.faction].col : STEEL), spec.faction);
  pictures.set(name, out);
  return out;
}

/**
 * Draw a speaker's portrait with its top left corner at (x, y), `size` across. Pass the speaker id (a key of SPEAKERS:
 * 'azure_dart' is not 'dart'); a portrait key works too. opts.tone: as portraitPixels. opts.t: a clock in ms, which makes
 * it blink. opts.talking: its mouth moves. An unknown id draws the plain bust. Returns the square it filled.
 */
export function drawPortrait(ctx, speakerId, x = 0, y = 0, size = 64, opts) {
  if (!ctx) return null;
  const t = num(opts?.t), wide = num(size, 64) > 0 ? num(size, 64) : 64, key = portraitKey(speakerId) ?? '';
  const blink = t > 0 && (t + key.length * 977) % 4300 < 140, talking = opts?.talking === true && Math.floor(t / 150) % 2 === 0;
  const cells = portraitPixels(speakerId, { tone: opts?.tone, blink, talking });
  const cell = wide >= N ? Math.floor(wide / N) : wide / N, left = Math.round(num(x) + (wide - cell * N) / 2), top = Math.round(num(y) + (wide - cell * N) / 2);
  for (let j = 0; j < N; j++) {
    const y0 = top + Math.round(j * cell), hgt = top + Math.round((j + 1) * cell) - y0;
    if (hgt <= 0) continue; // smaller than 32 across: some rows and columns have no pixel of their own
    for (let i = 0; i < N;) { // one rectangle for each run of a colour
      const c = cells[j * N + i];
      let run = 1;
      while (i + run < N && cells[j * N + i + run] === c) run++;
      const x0 = left + Math.round(i * cell), wide0 = left + Math.round((i + run) * cell) - x0;
      if (wide0 > 0) { ctx.fillStyle = c; ctx.fillRect(x0, y0, wide0, hgt); }
      i += run;
    }
  }
  return { x: left, y: top, size: Math.round(cell * N) };
}

// ================================================================================================== the War Table
//
// The island as a table map: a round shelf of slag in the Greywater, the three holds, the Hearthwell, the Slagfields'
// paths, the Ringwater's surf and the Travelers' dock on the south edge, with a pin for each mission.
//
// state (every field optional):
//   missions  [{ id, medal: 'none'|'bronze'|'silver'|'gold', locked, done, active, place, tale }]. Without the list, every
//             mission and tale, open and undone. place and tale come from the mission's record when not given.
//   selected  a mission id: its pin beats as an active one does
//   hover     what hitTestWarTable last gave: { kind, id }. It glows
//   era       '187D' draws the island of the Crossing: one fire, at Brazier Rise
//   dock      { locked: true } while the Traveler's Pack is not owned: the boats are away
//   book      2 draws the chart of the Long Thaw: the same island further off, the barge over the well, and the way east.
//             A chart shows its own book's missions, and the tales on both

const PLACE_REGION = { rise: 'brazier_rise', point: 'breakwater_point', greenstep: 'greenstep', well: 'hearthwell' };
const THAW_REGION = { ...PLACE_REGION, marches: 'sunk_marches', barge: 'provident', rift: 'hearthvein' };
// Book II's chart: where each place is, in sides of its square.
const THAW_NODES = {
  hearthwell: [0.36, 0.58], brazier_rise: [0.36, 0.335], breakwater_point: [0.595, 0.715], greenstep: [0.125, 0.715], slagfields: [0.36, 0.705], ringwater: [0.09, 0.85],
  travelers_dock: [0.36, 0.9], provident: [0.36, 0.475], hearthvein: [0.19, 0.47], sunk_marches: [0.84, 0.5],
};
const THAW_NAMES = { provident: 'The Provident', hearthvein: 'The Hearthvein', sunk_marches: 'The Sunk Marches' };
// The middle of the first row of a place's pins, and which way its next rows go. They stand clear of the barge and of each other.
const THAW_PINS = {
  hearthwell: [0.36, 0.665, 1], brazier_rise: [0.62, 0.3, -1], breakwater_point: [0.66, 0.65, -1], greenstep: [0.17, 0.645, -1],
  travelers_dock: [0.36, 0.805, -1], provident: [0.505, 0.475, 1], hearthvein: [0.115, 0.47, 1], sunk_marches: [0.84, 0.64, 1],
};
const isThaw = (state) => state?.book === 2;
const bookOf = (id) => CAMPAIGN_ACTS.find((a) => a.missions.includes(id))?.book;
const REGION_FLAME = { sunk_marches: '#8fd0c8', provident: GOLD, hearthvein: '#ffc861', brazier_rise: AMBER, breakwater_point: AZURE, greenstep: JADE, hearthwell: GOLD, travelers_dock: '#d9b24a' };
const MEDAL_COL = { bronze: BRONZE, silver: SILVER, gold: GOLD }, MEDAL_STARS = { bronze: 1, silver: 2, gold: 3 };
const TERRACES = ['#2f5d3a', '#3f7a4a', '#5f9a55', '#7dbb55'];

function tableMissions(state) {
  const given = Array.isArray(state?.missions) ? state.missions : [...CAMPAIGN_MISSIONS, ...TRAVELER_TALES].map((m) => ({ id: m.id }));
  const seen = new Set(), list = [];
  for (const m of given) {
    if (!m || typeof m.id !== 'string' || seen.has(m.id)) continue;
    seen.add(m.id);
    const rec = getMission(m.id), book = rec && rec.era !== 'tales' ? bookOf(m.id) : undefined;
    if (book !== undefined && book !== (isThaw(state) ? 2 : 1)) continue;
    const medal = own(MEDAL_STARS, m.medal) ? m.medal : 'none';
    list.push({ id: m.id, place: typeof m.place === 'string' ? m.place : rec?.place ?? 'well', tale: typeof m.tale === 'boolean' ? m.tale : rec?.era === 'tales',
      medal, locked: m.locked === true, done: m.done === true || medal !== 'none', active: m.active === true || state?.selected === m.id });
  }
  return list;
}

/**
 * Where everything on the table is, for a canvas w by h: the one sum drawIslandWarTable draws by and hitTestWarTable
 * tests by. S is the side of the square the map fills, u the size of one drawn pixel, R the island's radius.
 */
export function warTableLayout(w, h, state) {
  const W = num(w) > 0 ? w : 320, H = num(h) > 0 ? h : 240, S = Math.min(W, H), ox = (W - S) / 2, oy = (H - S) / 2;
  const at = (nx, ny) => ({ x: Math.round(ox + nx * S), y: Math.round(oy + ny * S) });
  const thaw = isThaw(state), centre = thaw ? at(...THAW_NODES.hearthwell) : at(0.5, 0.5), regions = {};
  if (thaw) for (const [id, [nx, ny]] of Object.entries(THAW_NODES)) regions[id] = { id, name: ISLAND_REGIONS[id]?.name ?? THAW_NAMES[id], ...at(nx, ny), r: Math.round(S * 0.05) };
  else for (const r of Object.values(ISLAND_REGIONS)) if (!own(THAW_NAMES, r.id)) regions[r.id] = { id: r.id, name: r.name, ...at(r.nx, r.ny), r: Math.round(S * 0.06) };
  const pier = regions.travelers_dock, dock = { id: 'travelers_dock', x: pier.x - Math.round(S * 0.04), y: Math.round(oy + S * (thaw ? 0.865 : 0.895)), w: Math.round(S * 0.08), h: Math.round(S * 0.085) };
  const groups = new Map();
  for (const m of tableMissions(state)) {
    const key = m.tale ? 'travelers_dock' : own(thaw ? THAW_REGION : PLACE_REGION, m.place) ?? 'hearthwell';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  // A place's pins stand in rows of five, on the side of it that faces the middle of the island.
  const gap = S * 0.054, pins = [];
  for (const [key, list] of groups) {
    const node = regions[key];
    let dx = centre.x - node.x, dy = centre.y - node.y;
    const far = Math.hypot(dx, dy);
    if (key === 'travelers_dock') { dx = 0; dy = -1; } else if (far < 1) { dx = 0; dy = 1; } else { dx /= far; dy /= far; }
    list.forEach((m, k) => {
      const row = Math.floor(k / 5), across = k % 5 - (Math.min(5, list.length - row * 5) - 1) / 2, out = S * 0.095 + row * gap;
      if (thaw) { const [nx, ny, way] = THAW_PINS[key], p = at(nx, ny); pins.push({ ...m, region: key, x: Math.round(p.x + across * gap), y: Math.round(p.y + way * row * gap) }); return; }
      pins.push({ ...m, region: key, x: Math.round(node.x + dx * out - dy * across * gap), y: Math.round(node.y + dy * out + dx * across * gap) });
    });
  }
  return { w: W, h: H, S, u: Math.max(1, Math.round(S / 240)), centre, R: Math.round(S * (thaw ? 0.29 : 0.4)), regions, dock, pins, pinR: Math.max(3, Math.round(S * 0.017)) };
}

/**
 * What is under the point (x, y) of a table drawn w by h with this state: a mission pin first, then the dock, then a
 * place, then the open ground (the Slagfields) or the surf (the Ringwater). null on the open sea.
 * Returns { kind: 'mission' | 'region' | 'dock', id }.
 */
export function hitTestWarTable(x, y, w, h, state) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const L = warTableLayout(w, h, state);
  let best = null, reach = (L.pinR + 2 * L.u) ** 2 + 1;
  for (const p of L.pins) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < reach) { best = p; reach = d; } }
  if (best) return { kind: 'mission', id: best.id };
  const k = L.dock;
  if (x >= k.x && x < k.x + k.w && y >= k.y && y < k.y + k.h) return { kind: 'dock', id: 'travelers_dock' };
  let place = null, near = Infinity;
  for (const r of Object.values(L.regions)) { const d = Math.hypot(r.x - x, r.y - y); if (d <= r.r && d < near) { place = r; near = d; } }
  if (place) return place.id === 'travelers_dock' ? { kind: 'dock', id: 'travelers_dock' } : { kind: 'region', id: place.id };
  const d = Math.hypot(x - L.centre.x, y - L.centre.y);
  if (d <= L.R) return { kind: 'region', id: 'slagfields' };
  return d <= L.R + L.S * 0.085 ? { kind: 'region', id: 'ringwater' } : null;
}

function drawPin(P, p, r, t, glow) {
  const u = P.u, col = REGION_FLAME[p.region] ?? GOLD;
  if (p.active && !p.locked) { // the mission to play: rings going out from it, and a mark that bobs over it
    for (let k = 0; k < 2; k++) { const ph = (t / 1400 + k / 2) % 1; P.A(1 - ph, () => P.ring(p.x, p.y, r + 2 * u + ph * r * 2.4, col, { gap: 2 })); }
    const bob = Math.round(Math.sin(t / 220) * 1.5) * u, top = p.y - r - 7 * u + bob;
    P.R(p.x - 3 * u, top - u, 7 * u, 5 * u, OUTLINE); P.R(p.x - 2 * u, top, 5 * u, u, WHITE); P.R(p.x - u, top + u, 3 * u, u, WHITE); P.R(p.x, top + 2 * u, u, u, WHITE);
  }
  if (glow) P.A(0.45, () => P.E(p.x + u / 2, p.y + u / 2, r + 4 * u, r + 4 * u, WHITE));
  const body = p.locked ? '#4a5066' : p.done ? col : lit(col, -0.5);
  if (p.tale) { P.E(p.x + u / 2, p.y + u / 2, r + 2 * u, r + 2 * u, OUTLINE); P.E(p.x + u / 2, p.y + u / 2, r + u, r + u, body); }
  else { diamond(P, p.x, p.y, r + 2 * u, OUTLINE); diamond(P, p.x, p.y, r + u, body); }
  if (p.locked) { P.R(p.x - u, p.y - 2 * u, 3 * u, u, '#8a94ab'); P.R(p.x - u, p.y - u, u, u, '#8a94ab'); P.R(p.x + u, p.y - u, u, u, '#8a94ab'); P.R(p.x - 2 * u, p.y, 5 * u, 3 * u, OUTLINE); P.R(p.x - u, p.y + u, 3 * u, u, '#8a94ab'); }
  else { P.R(p.x - u, p.y - r + u, 2 * u, u, lit(body, 0.5)); P.R(p.x, p.y, u, u, p.done ? WHITE : col); }
  // The medal: one, two or three studs in its metal on a dark bar under the pin, no wider than the pin itself.
  const stars = MEDAL_STARS[p.medal] ?? 0, mc = MEDAL_COL[p.medal], sx = p.x - Math.floor((stars * 3 - 1) / 2) * u, sy = p.y + r + 3 * u;
  if (stars) P.R(sx - u, sy - u, (stars * 3 + 1) * u, 4 * u, OUTLINE);
  for (let k = 0; k < stars; k++) { P.R(sx + k * 3 * u, sy, 2 * u, 2 * u, mc); P.R(sx + k * 3 * u, sy, u, u, WHITE); }
}

/** A small boat, s blocks long, bobbing; sail: a colour for a sail, or none. */
function boat(P, x, y, s, col, t, seed, sail) {
  const u = P.u, by = y + Math.round(Math.sin(t / 700 + seed)) * u;
  P.R(x - s * u, by, 2 * s * u, u, OUTLINE); P.R(x - (s - 1) * u, by + u, (2 * s - 2) * u, u, OUTLINE);
  P.R(x - (s - 1) * u, by, (2 * s - 2) * u, u, col);
  if (sail) { P.R(x, by - 4 * u, u, 4 * u, OUTLINE); for (let j = 0; j < 3; j++) P.R(x + u, by - (4 - j) * u, (j + 1) * u, u, sail); }
}

/** The Travelers' dock on the south edge: a jetty, a lantern and the skiffs. Returns whether the mouse is on it. */
function tableDock(P, L, state, t) {
  const { u } = P, k = L.dock, shut = state?.dock?.locked === true, lamp = state?.hover?.kind === 'dock', beat = 0.5 + 0.5 * Math.sin(t / 600);
  const jx = k.x + Math.round(k.w * 0.3), jw = Math.round(k.w * 0.4);
  P.R(jx - u, k.y - u, jw + 2 * u, k.h * 0.8 + 2 * u, OUTLINE); P.R(jx, k.y, jw, k.h * 0.8, WOOD);
  for (let y = k.y + 2 * u; y < k.y + k.h * 0.8; y += 3 * u) P.R(jx, y, jw, u, lit(WOOD, -0.3));
  P.R(jx - 2 * u, k.y + k.h * 0.75, 2 * u, 3 * u, OUTLINE); P.R(jx + jw, k.y + k.h * 0.75, 2 * u, 3 * u, OUTLINE);
  P.R(jx + jw, k.y - 5 * u, 2 * u, 6 * u, OUTLINE); P.R(jx + jw - u, k.y - 8 * u, 4 * u, 4 * u, OUTLINE); P.R(jx + jw, k.y - 7 * u, 2 * u, 2 * u, shut ? '#343b55' : GOLD);
  if (!shut) {
    P.A(0.2 + 0.1 * beat, () => P.E(jx + jw + u, k.y - 6 * u, 7 * u, 7 * u, GOLD));
    boat(P, k.x + 2 * u, k.y + k.h * 0.45, 3, '#c9a040', t, 7); boat(P, k.x + k.w - 2 * u, k.y + k.h * 0.6, 3, '#c9a040', t, 9); boat(P, k.x + k.w / 2, k.y + k.h * 0.92, 3, '#d9b24a', t, 11);
  }
  if (lamp) P.ring(k.x + k.w / 2, k.y + k.h / 2, k.w * 0.75, GOLD, { gap: 2, a0: t / 800, thick: 2 * u });
  return lamp;
}

/** What lies on top of either chart: the pins, the hovered one last so that it is over the rest, then north and the table's brass edge. */
function tableTop(P, L, state, t) {
  const { u } = P, hover = state?.hover;
  const over = hover?.kind === 'mission' ? hover.id : null;
  for (const p of L.pins) if (p.id !== over) drawPin(P, p, L.pinR, t, false);
  for (const p of L.pins) if (p.id === over) drawPin(P, p, L.pinR, t, true);

  // North, and the table's brass edge.
  const nx = L.w - 10 * u, ny = 8 * u;
  P.text(nx, ny + 6 * u, 'N', DIM);
  for (const [half, row] of [[0, -3], [1, -2], [2, -1]]) P.R(nx - (half + 1.5) * u, ny + (row - 1) * u, (2 * half + 3) * u, 3 * u, OUTLINE);
  P.R(nx - 1.5 * u, ny - u, 3 * u, 6 * u, OUTLINE);
  for (const [half, row] of [[0, -3], [1, -2], [2, -1]]) P.R(nx - (half + 0.5) * u, ny + row * u, (2 * half + 1) * u, u, GOLD);
  P.R(nx - u / 2, ny, u, 4 * u, GOLD);
  for (const [x, y, ww, hh] of [[0, 0, L.w, 2 * u], [0, L.h - 2 * u, L.w, 2 * u], [0, 0, 2 * u, L.h], [L.w - 2 * u, 0, 2 * u, L.h]]) P.R(x, y, ww, hh, '#6e5a3a');
  for (const [x, y, ww, hh] of [[0, 0, L.w, u], [0, 0, u, L.h]]) P.R(x, y, ww, hh, '#c9a040');
  for (const [x, y] of [[0, 0], [L.w - 3 * u, 0], [0, L.h - 3 * u], [L.w - 3 * u, L.h - 3 * u]]) { P.R(x, y, 3 * u, 3 * u, OUTLINE); P.R(x + u, y + u, u, u, GOLD); }
}

/**
 * Paint the Emberhold Island War Table over the whole of a canvas w by h. state: see the note above. now: a clock in
 * ms, for the surf, the flames and the active pin. Returns the layout it drew by (warTableLayout).
 */
export function drawIslandWarTable(ctx, w, h, state, now = 0) {
  if (!ctx) return null;
  if (isThaw(state)) return drawThawTable(ctx, w, h, state, num(now));
  const L = warTableLayout(w, h, state), { S, u, centre: C, R, regions: node } = L, P = pen(ctx, u), t = num(now);
  const hover = state?.hover, hot = (kind, id) => !!hover && hover.kind === kind && hover.id === id, old = state?.era === '187D';

  // The Greywater, and its swell.
  P.R(0, 0, L.w, L.h, '#0e1830');
  for (let k = 0; k < 150; k++) P.R(hash(k, 3) * L.w + Math.sin(t / 1700 + k) * 3 * u, hash(k, 11) * L.h, (2 + (k % 3)) * u, u, k % 4 ? '#182847' : '#22385c');

  // The Ringwater: shallows round the shelf, and surf that comes in.
  const surf = hot('region', 'ringwater');
  P.E(C.x, C.y, R + S * 0.085, R + S * 0.085, surf ? '#245a86' : '#1a3558');
  P.E(C.x, C.y, R + S * 0.045, R + S * 0.045, surf ? '#3278a6' : '#25608a');
  for (let k = 0; k < 3; k++) {
    const ph = (t / 2600 + k / 3) % 1;
    P.A(0.2 + 0.7 * ph, () => P.ring(C.x, C.y, R + (1 - ph) * S * 0.05 + u, k ? '#9fd8ec' : '#e8fbff', { gap: 2 + k, a0: k * 0.7 + t / 9000 }));
  }

  // The island: a round shelf of grey slag, lit from the top left.
  P.E(C.x + u, C.y + 2 * u, R, R, '#1c1a26');
  P.E(C.x, C.y, R, R, '#3a3644');
  P.E(C.x, C.y, R - 2 * u, R - 2 * u, '#5a5666');
  P.E(C.x - R * 0.04, C.y - R * 0.05, R * 0.9, R * 0.9, '#666274');
  for (let k = 0; k < 220; k++) {
    const a = hash(k, 5) * TAU, d = Math.sqrt(hash(k, 9)) * (R - 5 * u);
    P.R(C.x + Math.cos(a) * d, C.y + Math.sin(a) * d, (1 + (k % 2)) * u, u, k % 3 ? '#4e4a5a' : '#7a7688');
  }
  P.ring(C.x, C.y, R - u, '#8a8698', { a0: Math.PI * 0.9, turn: 0.45 });

  // The Slagfields: the walks between the holds and the well, and what the Provident has dropped on them.
  const well = node.hearthwell, holds = [node.brazier_rise, node.breakwater_point, node.greenstep], open = hot('region', 'slagfields');
  holds.forEach((hd, k) => { const to = holds[(k + 1) % 3]; P.line(hd.x, hd.y, to.x, to.y, open ? '#8a8698' : '#4e4a5a', u, 4); });
  for (const hd of holds) P.line(hd.x, hd.y, well.x, well.y, open ? GOLD : '#8a8698', u, 3);
  P.line(well.x, well.y, L.dock.x + L.dock.w / 2, L.dock.y, '#6e5a3a', u, 3);
  for (let k = 0; k < 5; k++) {
    const x = node.slagfields.x + (hash(k, 21) - 0.5) * S * 0.16, y = node.slagfields.y + (hash(k, 23) - 0.5) * S * 0.1;
    P.R(x - u, y - u, 4 * u, 4 * u, OUTLINE); P.R(x, y, 2 * u, 2 * u, k % 2 ? '#b07a48' : GOLD);
  }

  // The Hearthwell: a crater, and something in it that still gives light.
  const wr = S * 0.055, beat = 0.5 + 0.5 * Math.sin(t / 600);
  P.E(well.x, well.y, wr + 2 * u, wr * 0.8 + 2 * u, '#2c2836');
  P.E(well.x, well.y, wr, wr * 0.8, '#1a1622');
  P.E(well.x, well.y + u, wr * 0.7, wr * 0.55, VOID);
  P.A(0.35 + 0.3 * beat, () => P.E(well.x, well.y + u, wr * 0.6, wr * 0.45, HOT));
  P.E(well.x, well.y + u, wr * (0.24 + 0.08 * beat), wr * (0.19 + 0.06 * beat), GOLD);
  P.R(well.x - u, well.y, 2 * u, u, WHITE);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + 0.3; P.R(well.x + Math.cos(a) * (wr + u) - u, well.y + Math.sin(a) * (wr * 0.8 + u) - u, 2 * u, 2 * u, k % 2 ? '#7a7688' : '#4e4a5a'); }
  if (old) { P.R(well.x - 4 * u, well.y - wr - 5 * u, 8 * u, 2 * u, OUTLINE); P.R(well.x - 2 * u, well.y - wr - 3 * u, 4 * u, 3 * u, OUTLINE); P.R(well.x - 3 * u, well.y - wr - 5 * u, 6 * u, u, STEEL); } // Maren's anvil

  // Brazier Rise, north: the first hearthstone, and Amber's fire on it.
  const rise = node.brazier_rise;
  P.E(rise.x, rise.y + 2 * u, S * 0.075, S * 0.04, '#4a4452');
  P.E(rise.x, rise.y, S * 0.07, S * 0.038, '#8a7a6a');
  P.E(rise.x - u, rise.y - u, S * 0.05, S * 0.026, '#a08a72');
  P.R(rise.x - 4 * u, rise.y - 5 * u, 8 * u, 5 * u, OUTLINE); P.R(rise.x - 3 * u, rise.y - 4 * u, 6 * u, 3 * u, '#5a4a52'); P.R(rise.x - 3 * u, rise.y - 4 * u, 6 * u, u, '#c9a040');
  P.A(0.18, () => P.E(rise.x, rise.y - S * 0.04, S * 0.06, S * 0.06, AMBER));
  flame(P, rise.x, rise.y - 4 * u, S * (old ? 0.085 : 0.06), AMBER, t, 1);

  // Breakwater Point, south-east: a sea-wall that faces inland, and a blue lamp.
  const point = node.breakwater_point, inland = Math.atan2(C.y - point.y, C.x - point.x);
  P.E(point.x, point.y + 2 * u, S * 0.07, S * 0.04, '#4a4452');
  P.E(point.x, point.y, S * 0.065, S * 0.036, old ? '#5a5666' : '#6a7488');
  if (!old) {
    for (let k = -3; k <= 3; k++) {
      const a = inland + k * 0.3, bx = point.x + Math.cos(a) * S * 0.058, by = point.y + Math.sin(a) * S * 0.034;
      P.R(bx - 2 * u, by - 3 * u, 5 * u, 5 * u, OUTLINE); P.R(bx - u, by - 2 * u, 3 * u, 3 * u, '#5a7aa8'); P.R(bx - u, by - 2 * u, 3 * u, u, '#8fb4e0');
    }
    P.R(point.x - 2 * u, point.y - 8 * u, 4 * u, 9 * u, OUTLINE); P.R(point.x - u, point.y - 7 * u, 2 * u, 7 * u, '#3f5a8a');
    P.A(0.18, () => P.E(point.x, point.y - S * 0.05, S * 0.05, S * 0.05, AZURE));
    flame(P, point.x, point.y - 7 * u, S * 0.05, AZURE, t, 3);
  }

  // The Greenstep, south-west: terraces, the only soil on the island, and a green fire.
  const green = node.greenstep;
  P.E(green.x, green.y + 2 * u, S * 0.075, S * 0.042, '#4a4452');
  if (old) P.E(green.x, green.y, S * 0.065, S * 0.036, '#5a5666');
  else {
    TERRACES.forEach((col, k) => { P.E(green.x, green.y - k * 2 * u, S * (0.07 - k * 0.015), S * (0.04 - k * 0.008), col); });
    for (let k = 0; k < 6; k++) P.R(green.x + (hash(k, 31) - 0.5) * S * 0.09, green.y + (hash(k, 37) - 0.4) * S * 0.04, u, 2 * u, '#b9f27c');
    P.A(0.18, () => P.E(green.x, green.y - S * 0.045, S * 0.05, S * 0.05, JADE));
    flame(P, green.x, green.y - 6 * u, S * 0.05, JADE, t, 5);
  }
  for (const r of [rise, point, green, well]) if (hot('region', r.id)) P.ring(r.x, r.y, r.r + 2 * u, GOLD, { gap: 2, a0: t / 800, thick: 2 * u });

  // The Ringwater's three ships, standing off to the west till the vigil is done.
  const ring = node.ringwater;
  [AMBER, AZURE, JADE].forEach((col, k) => boat(P, ring.x + (k % 2) * 5 * u, ring.y + (k - 1) * S * 0.045, 4, '#8a94ab', t, k, col));

  const k = L.dock, lamp = tableDock(P, L, state, t);

  // The names of the places.
  if (S >= 150) {
    const label = (id, x, y) => {
      const name = ISLAND_REGIONS[id].name, half = P.textWidth(name) / 2, on = id === 'travelers_dock' ? lamp : hot('region', id);
      P.text(clamp(x, half + 3 * u, L.w - half - 3 * u), clamp(y, 3 * u, L.h - 8 * u), name, on ? GOLD : id === 'slagfields' || id === 'ringwater' ? '#8a94ab' : DIM);
    };
    label('brazier_rise', rise.x, rise.y - S * 0.12);
    label('breakwater_point', point.x, point.y + S * 0.062);
    label('greenstep', green.x, green.y + S * 0.062);
    label('hearthwell', well.x, well.y - S * 0.1);
    label('slagfields', node.slagfields.x, node.slagfields.y - 3 * u);
    label('ringwater', ring.x, ring.y + S * 0.085);
    label('travelers_dock', k.x + k.w + P.textWidth(ISLAND_REGIONS.travelers_dock.name) / 2 + 4 * u, k.y + k.h * 0.3);
  }

  tableTop(P, L, state, t);
  return L;
}

// What of Book II is behind the player, for the chart: how many of its missions, and whether each act is.
function thawProgress(state) {
  const done = new Set((Array.isArray(state?.missions) ? state.missions : []).filter((m) => m && (m.done === true || own(MEDAL_STARS, m.medal))).map((m) => m.id));
  const ids = CAMPAIGN_ACTS.filter((a) => a.book === 2).flatMap((a) => a.missions), act = (id) => CAMPAIGN_ACTS.find((a) => a.id === id)?.missions.every((m) => done.has(m)) === true;
  return { frac: ids.filter((id) => done.has(id)).length / Math.max(1, ids.length), pear: done.has(ids[0]), act5: act('act5_thaw'), act6: act('act6_skyward') };
}

/** The sky over Book II's chart, down to row `to`: the Shroud shut, then a hole of blue after Act V, then a river of it once the band has burnt. */
function chartSky(P, L, to, open, t) {
  const { u } = P, W = L.w, bands = open === 2 ? ['#4f4a58', '#6b5a5a', '#a8765a', '#e0a468'] : ['#15131f', '#211c2b', '#352a38', '#4d3742'];
  bands.forEach((col, k) => P.R(0, (to * k) / 4, W, to / 4 + u, col));
  for (let k = 0; k < 90; k++) P.R(spread(k, 81) * W, spread(k, 83) * to, (3 + (k % 5) * 2) * u, u, bands[(k + 1) % 4]);
  // The gap: its edge burns amber, as paper does, and behind that is the blue.
  const gap = (half, mid, wide) => {
    for (let x = 0; x < W; x += u) {
      const d = Math.abs(x - mid) / wide, e = d >= 1 ? 0 : Math.sqrt(1 - d * d) * half + (spread(Math.floor(x / u / 3), 85) - 0.5) * 3 * u;
      if (e < u) continue;
      const y = to * 0.46 + Math.sin(x / (W * 0.13)) * to * 0.07;
      P.R(x, y - e - 2 * u, u, 2 * e + 4 * u, '#8a3f22'); P.R(x, y - e - u, u, 2 * e + 2 * u, (Math.floor(x / u) + Math.floor(t / 180)) % 5 ? AMBER : '#ffe9a8');
      P.R(x, y - e, u, 2 * e, '#3f8fe0'); if (e > 2 * u) P.R(x, y - e * 0.2, u, e * 1.2, '#6cb4f4'); if (e > 4 * u) P.R(x, y + e * 0.45, u, e * 0.55, '#a5d8fb');
    }
  };
  if (open === 1) gap(to * 0.13, W * 0.4, to * 0.3);
  if (open === 2) {
    gap(to * 0.3, W * 0.5, W * 0.56);
    const sx = W * 0.82, sy = to * 0.72; // the sun, over the edge of the water
    P.A(0.3, () => P.E(sx, sy, 11 * u, 9 * u, '#ffe9a8')); P.E(sx, sy, 5 * u, 5 * u, '#fff4c8'); P.R(sx - 2 * u, sy - 3 * u, 3 * u, 2 * u, WHITE);
  }
  if (open < 2) ['#8a2f22', STEEL, '#6b6470', AMBER].forEach((col, k) => P.A(open ? 0.35 : 0.6, () => { for (let x = (k % 2) * u; x < W; x += 2 * u) P.R(x, to * 0.24 + k * u + (((x - W * 0.45) / W) ** 2) * to * 1.4, u, u, col); }));
}

/** Rootlight: a lit line that wanders from one place to another under the slag, and a bead of light that runs along it. */
function root(P, from, to, reach, t, seed) {
  const { u } = P, n = Math.max(2, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / (5 * u))), bend = (k) => (spread(k, seed) - 0.5) * 7 * u * Math.sin((k / n) * Math.PI);
  const at = (k) => ({ x: from.x + ((to.x - from.x) * k) / n + bend(k), y: from.y + ((to.y - from.y) * k) / n + bend(k + 50) }), last = Math.max(1, Math.floor(n * reach));
  const bead = Math.floor(t / 90 + seed * 7) % (last + 6);
  for (let k = 0; k < last; k++) {
    const a = at(k), b = at(k + 1);
    P.A(0.28, () => P.line(a.x, a.y, b.x, b.y, AMBER, 3 * u));
    P.line(a.x, a.y, b.x, b.y, k === bead ? '#fff4c8' : '#ffc861', u);
    if (k % 3 === 1) { const s = k % 2 ? 1 : -1; P.line(b.x, b.y, b.x + s * (3 + spread(k, seed + 1) * 5) * u, b.y + (3 + spread(k, seed + 2) * 4) * u, '#c98a3a', u); }
  }
}

/**
 * The War Table of Book II: the same island in the thaw, seen from further off, with the Provident moored over the well,
 * Rootlight going out under the slag from the pear on the Rise, and the way east to the Sunk Marches. It keeps up with the
 * story: the snow goes, the roots reach further, lamps come back at the dark holds, and the sky along the top opens.
 */
function drawThawTable(ctx, w, h, state, t) {
  const L = warTableLayout(w, h, state), { S, u, centre: C, R, regions: node } = L, P = pen(ctx, u), hover = state?.hover, hot = (id) => hover?.kind === 'region' && hover.id === id;
  const far = thawProgress(state), open = far.act6 ? 2 : far.act5 ? 1 : 0, beat = 0.5 + 0.5 * Math.sin(t / 600), hz = Math.round((L.h - S) / 2 + S * 0.15);

  // The Greywater, lighter as the sky opens over it.
  const [deep, swell, crest] = [['#101a30', '#1a2947', '#263c5e'], ['#132340', '#1e3358', '#2f4f7a'], ['#1c4270', '#28588c', '#5fa0d0']][open];
  P.R(0, 0, L.w, L.h, deep);
  for (let k = 0; k < 170; k++) P.R(spread(k, 3) * L.w + Math.sin(t / 1700 + k) * 3 * u, hz + spread(k, 11) * (L.h - hz), (2 + (k % 3)) * u, u, k % 4 ? swell : crest);
  chartSky(P, L, hz, open, t);
  P.R(0, hz, L.w, u, open === 2 ? '#ffe9a8' : '#6b6470');

  // The Ringwater round the shelf.
  const surf = hot('ringwater');
  P.E(C.x, C.y, R + S * 0.06, R + S * 0.06, surf ? '#245a86' : lit(swell, 0.08)); P.E(C.x, C.y, R + S * 0.03, R + S * 0.03, surf ? '#3278a6' : '#25608a');
  for (let k = 0; k < 2; k++) { const ph = (t / 2600 + k / 2) % 1; P.A(0.2 + 0.6 * ph, () => P.ring(C.x, C.y, R + (1 - ph) * S * 0.035 + u, k ? '#9fd8ec' : '#e8fbff', { gap: 2 + k, a0: k * 0.7 + t / 9000 })); }

  // The island: wet slag, snow lying where the roots have not come yet, and green where they have.
  P.E(C.x + u, C.y + 2 * u, R, R, '#1c1a26'); P.E(C.x, C.y, R, R, '#3a3644'); P.E(C.x, C.y, R - 2 * u, R - 2 * u, '#57525f'); P.E(C.x - R * 0.04, C.y - R * 0.05, R * 0.9, R * 0.9, '#645e6a');
  for (let k = 0; k < 260; k++) {
    const a = spread(k, 5) * TAU, d = Math.sqrt(spread(k, 9)) * (R - 6 * u), x = C.x + Math.cos(a) * d, y = C.y + Math.sin(a) * d, near = Math.hypot(x - node.brazier_rise.x, y - node.brazier_rise.y) / (2 * R);
    const thawed = near < 0.2 + far.frac * 0.85;
    P.R(x, y, (thawed ? 1 + (k % 2) + (open === 2 ? k % 3 : 0) : 3 + (k % 3)) * u, u, thawed ? (k % 3 && (open < 2 || k % 2) ? '#4e4a5a' : far.frac > 0.2 ? (k % 4 ? '#5f9a55' : '#7dbb55') : '#7a7688') : k % 2 ? '#c3ccdb' : '#e8eef6');
  }
  P.ring(C.x, C.y, R - u, '#8a8698', { a0: Math.PI * 0.9, turn: 0.45 });

  const { hearthwell: well, brazier_rise: rise, breakwater_point: point, greenstep: green, hearthvein: rift, provident: barge, sunk_marches: town } = node;
  if (hot('slagfields')) P.ring(C.x, C.y, R - 5 * u, GOLD, { gap: 4, a0: t / 3000 });
  const reach = clamp(0.35 + far.frac * 0.8, 0, 1);
  [[well, 1], [rift, 2], [green, 3], [point, 4], [{ x: C.x + R * 0.86, y: C.y - R * 0.1 }, 6]].forEach(([to, seed]) => root(P, rise, to, reach, t, seed));

  // The Hearthvein: the slag open on black glass, and gold down in it.
  for (let k = -5; k <= 5; k++) { const yy = rift.y + k * 2 * u, x = rift.x + Math.round(Math.sin(k * 1.7) * 2) * u, ww = (6 - Math.abs(k)) * u; P.R(x - ww / 2 - u, yy, ww + 2 * u, 2 * u, OUTLINE); P.R(x - ww / 2, yy, ww, 2 * u, '#1c1626'); if (Math.abs(k) < 5) P.R(x - u / 2, yy, u, 2 * u, k % 2 ? '#ffc861' : '#c9762e'); }
  P.A(0.16 + 0.12 * beat, () => P.E(rift.x, rift.y, 8 * u, 12 * u, '#ffc861'));
  for (const [dx, dy] of [[-5, 3], [5, -4], [4, 6]]) { P.R(rift.x + dx * u - u, rift.y + dy * u - 3 * u, 3 * u, 5 * u, OUTLINE); P.R(rift.x + dx * u, rift.y + dy * u - 2 * u, u, 3 * u, '#ffc861'); }

  // The Hearthwell, and three Anchor Pylons round it with copper caps.
  const wr = S * 0.05;
  P.E(well.x, well.y, wr + 2 * u, wr * 0.8 + 2 * u, '#2c2836'); P.E(well.x, well.y, wr, wr * 0.8, '#1a1622'); P.A(0.3 + 0.2 * beat, () => P.E(well.x, well.y + u, wr * 0.6, wr * 0.45, HOT)); P.E(well.x, well.y + u, wr * 0.25, wr * 0.2, GOLD);
  const pylons = [[-1.75, 0.35], [1.75, 0.35], [0, 1.35]].map(([dx, dy]) => ({ x: well.x + dx * wr, y: well.y + dy * wr }));

  // The Provident over the well: her shadow, three lines down, and a hull that is mostly ribs.
  const half = S * 0.105, by = barge.y + Math.round(Math.sin(t / 1300)) * u;
  P.A(0.35, () => P.E(barge.x, well.y - wr * 0.2, half, S * 0.022, '#0b0912'));
  pylons.forEach((p, k) => P.line(barge.x + (k === 2 ? 0 : k ? 0.7 : -0.7) * half, by + 4 * u, p.x, p.y - 4 * u, '#c3ccdb', u));
  for (const p of pylons) { P.R(p.x - 2 * u, p.y - 5 * u, 4 * u, 7 * u, OUTLINE); P.R(p.x - u, p.y - 3 * u, 2 * u, 4 * u, STEEL); P.R(p.x - u, p.y - 4 * u, 2 * u, 2 * u, '#d07a48'); }
  const deck = Math.max(3, Math.round(S * 0.018 / u)) * u;
  P.R(barge.x - half - u, by - deck - u, 2 * half + 2 * u, 2 * deck + 2 * u, OUTLINE); P.R(barge.x - half - 4 * u, by - deck + u, 4 * u, deck, OUTLINE); P.R(barge.x + half, by - deck + u, 4 * u, deck, OUTLINE);
  P.R(barge.x - half, by - deck, 2 * half, deck, '#8794ab'); P.R(barge.x - half, by - deck, 2 * half, u, '#c3ccdb'); P.R(barge.x - half, by, 2 * half, deck, '#4a5670');
  for (let x = barge.x - half + 2 * u; x < barge.x + half - 2 * u; x += 4 * u) if (spread(Math.round((x - barge.x) / u), 87) > 0.4) P.R(x, by, 2 * u, deck, '#171c30'); // sky, through her ribs
  for (const [f, wd] of [[-0.2, 3], [0.3, 4]]) { P.R(barge.x + half * f, by - deck - u, wd * 2 * u, deck + u, OUTLINE); P.R(barge.x + half * f + u, by - u, u, u, '#8794ab'); } // plates gone from her deck
  P.R(barge.x - half * 0.75, by - deck - 6 * u, 6 * u, 6 * u, OUTLINE); P.R(barge.x - half * 0.75 + u, by - deck - 5 * u, 4 * u, 5 * u, '#5c6f8f'); P.R(barge.x - half * 0.75 + 2 * u, by - deck - 4 * u, 2 * u, 2 * u, GOLD); // the wheelhouse, and its lamp
  P.line(barge.x + half * 0.45, by - deck - u, barge.x + half * 0.95, by - deck - 6 * u, OUTLINE, 3 * u); P.line(barge.x + half * 0.45, by - deck - u, barge.x + half * 0.95, by - deck - 6 * u, '#c9a040', u); // her crane, folded

  // Brazier Rise: the whole fire, and the pear beside it. A shoot, then in flower, then a tree.
  P.E(rise.x, rise.y + 2 * u, S * 0.07, S * 0.036, '#4a4452'); P.E(rise.x, rise.y, S * 0.065, S * 0.034, '#8a7a6a'); P.E(rise.x - u, rise.y - u, S * 0.046, S * 0.023, far.pear ? '#6f9a5a' : '#a08a72');
  const fx = rise.x - 5 * u, px = rise.x + 6 * u;
  P.R(fx - 4 * u, rise.y - 5 * u, 8 * u, 5 * u, OUTLINE); P.R(fx - 3 * u, rise.y - 4 * u, 6 * u, 3 * u, '#5a4a52'); P.R(fx - 3 * u, rise.y - 4 * u, 6 * u, u, '#c9a040');
  P.A(0.18, () => P.E(fx, rise.y - S * 0.035, S * 0.05, S * 0.05, AMBER)); flame(P, fx, rise.y - 4 * u, S * 0.055, AMBER, t, 1);
  const tall = far.act5 ? 11 : far.pear ? 8 : 5;
  P.R(px - u, rise.y - tall * u - u, 3 * u, (tall + 2) * u, OUTLINE); P.R(px, rise.y - tall * u, u, tall * u, far.act5 ? '#8a5a34' : '#6fae4a');
  const leaves = far.act5 ? [[-3, 2], [3, 3], [-2, 5], [2, 0], [0, -1], [-4, 4], [4, 5], [0, 2]] : [[-2, 1], [2, 2]];
  for (const [dx, dy] of leaves) P.R(px + dx * u - u, rise.y + (dy - tall) * u - u, 4 * u, 4 * u, OUTLINE);
  for (const [dx, dy] of leaves) { P.R(px + dx * u, rise.y + (dy - tall) * u, 2 * u, 2 * u, '#7dbb55'); if (far.pear) P.R(px + dx * u, rise.y + (dy - tall) * u, u, u, WHITE); }

  // The two holds that gave their fire up: dark seats, then a lamp in each, then flames cut from the whole one.
  const hold = (n, col, wall) => {
    P.E(n.x, n.y + 2 * u, S * 0.06, S * 0.034, '#4a4452'); P.E(n.x, n.y, S * 0.056, S * 0.031, wall);
    if (n === green) TERRACES.forEach((c, k) => P.E(n.x, n.y - k * 2 * u, S * (0.06 - k * 0.013), S * (0.034 - k * 0.007), far.act5 ? c : mix(c, '#4a4452', 0.45)));
    P.R(n.x - 3 * u, n.y - 11 * u, 6 * u, 8 * u, OUTLINE); P.R(n.x - 2 * u, n.y - 5 * u, 4 * u, u, STEEL); P.R(n.x - 2 * u, n.y - 10 * u, 4 * u, 5 * u, open ? AMBER : '#23263a');
    if (open) P.A(0.2 + 0.08 * beat, () => P.E(n.x, n.y - 7 * u, S * 0.045, S * 0.045, open === 2 ? col : AMBER));
    if (open === 2) flame(P, n.x, n.y - 9 * u, S * 0.042, col, t, n.x);
  };
  hold(point, AZURE, '#6a7488'); hold(green, JADE, '#5a5666');
  [AMBER, AZURE, JADE].forEach((col, k) => boat(P, node.ringwater.x + (k % 2) * 5 * u, node.ringwater.y + (k - 1) * S * 0.04, 4, '#8a94ab', t, k, col));

  // The way east: the air road from the barge, the reef with its coils, and a town up to its second floors in the sea.
  const from = { x: barge.x + half + 6 * u, y: by }, step = Math.floor(t / 240) % 4, n = Math.round((town.x - S * 0.1 - from.x) / (4 * u));
  for (let k = 0; k < n; k++) { const f = k / n; P.R(from.x + (town.x - S * 0.1 - from.x) * f, from.y + (town.y - S * 0.03 - from.y) * f - Math.sin(f * Math.PI) * S * 0.035, 2 * u, u, (k + 4 - step) % 4 ? '#8a94ab' : GOLD); }
  P.E(town.x, town.y + 2 * u, S * 0.115, S * 0.075, lit(swell, 0.12)); P.E(town.x, town.y + 2 * u, S * 0.095, S * 0.058, '#2f6a78');
  for (let x = -7; x <= 7; x++) if (x % 2) P.R(town.x + x * S * 0.0135 - u, town.y - S * 0.022, 2 * u, S * 0.035, '#171c30'); // the viaduct, on its long legs
  P.R(town.x - S * 0.105, town.y - S * 0.032, S * 0.21, 4 * u, OUTLINE); P.R(town.x - S * 0.105 + u, town.y - S * 0.032 + u, S * 0.21 - 2 * u, 2 * u, '#8a94ab'); P.R(town.x - S * 0.105 + u, town.y - S * 0.032 + u, S * 0.21 - 2 * u, u, '#c3ccdb');
  for (const [dx, dy, ww, col] of [[-0.07, 0.022, 7, '#8a5a4a'], [-0.035, 0.036, 8, '#6b7a8a'], [0.005, 0.018, 7, '#a0705a'], [0.045, 0.034, 8, '#7a6a5a'], [0.08, 0.018, 6, '#6b7a8a']]) {
    const x = town.x + dx * S, y = town.y + dy * S; // a wall with a dark pane, a roof over it, and the water across its foot
    P.R(x - (ww / 2 + 1) * u, y - 7 * u, (ww + 2) * u, 9 * u, OUTLINE); P.R(x - (ww / 2) * u, y - 3 * u, ww * u, 4 * u, '#4a5670'); P.R(x - (ww / 2) * u, y - 6 * u, ww * u, 3 * u, col); P.R(x - (ww / 2) * u, y - 6 * u, ww * u, u, lit(col, 0.35)); P.R(x - u, y - 2 * u, 2 * u, 2 * u, '#171c30');
    P.R(x - (ww / 2 + 2) * u, y + 2 * u, (ww + 4) * u, u, '#9fd8ec');
  }
  const lx = town.x + S * 0.012, ly = town.y - S * 0.04, lamp = 0.6 + 0.4 * Math.sin(t / 900); // the lamp tower
  P.R(lx - 3 * u, ly - 12 * u, 6 * u, 14 * u, OUTLINE); P.R(lx - 2 * u, ly - 7 * u, 4 * u, 8 * u, '#b9b2a4'); P.R(lx - 2 * u, ly - 7 * u, u, 8 * u, '#e3d9c8'); P.R(lx - 2 * u, ly - 11 * u, 4 * u, 3 * u, far.frac > 0.4 ? GOLD : '#5a7a8a');
  if (far.frac > 0.4) P.A(0.22 * lamp, () => P.E(lx, ly - 10 * u, 9 * u, 8 * u, GOLD));
  for (let k = 0; k < 4; k++) { const x = town.x - S * 0.06 + k * S * 0.045, y = town.y - S * 0.082 + (k % 2) * 3 * u; P.R(x - 3 * u, y - u, 6 * u, 4 * u, OUTLINE); P.R(x - 2 * u, y, 4 * u, u, '#d07a48'); P.R(x - 2 * u, y + u, 4 * u, u, '#8a4a2c'); } // ballast coils on the reef

  for (const r of [rise, point, green, well, barge, rift, town]) if (hot(r.id)) P.ring(r.x, r.y, r.r + 2 * u, GOLD, { gap: 2, a0: t / 800, thick: 2 * u });
  const dock = tableDock(P, L, state, t);
  if (S >= 150) {
    const label = (id, x, y, side = 0) => {
      const name = node[id].name, len = P.textWidth(name) / 2, on = id === 'travelers_dock' ? dock : hot(id);
      P.text(clamp(x + side * len, len + 3 * u, L.w - len - 3 * u), clamp(y, 3 * u, L.h - 8 * u), name, on ? GOLD : id === 'slagfields' || id === 'ringwater' ? '#8a94ab' : DIM);
    };
    label('brazier_rise', rise.x, rise.y - S * 0.115); label('breakwater_point', point.x, point.y + S * 0.045); label('greenstep', green.x, green.y + S * 0.045);
    label('hearthwell', well.x, well.y + S * 0.066); label('provident', barge.x, by - S * 0.082); label('hearthvein', rift.x, rift.y + S * 0.052);
    label('sunk_marches', town.x, town.y + S * 0.063); label('slagfields', node.slagfields.x, node.slagfields.y); label('ringwater', node.ringwater.x, node.ringwater.y + S * 0.065);
    label('travelers_dock', L.dock.x + L.dock.w + 4 * u, L.dock.y + L.dock.h * 0.5, 1);
  }
  tableTop(P, L, state, t);
  return L;
}

// ================================================================================================== in a mission

/** The cradle on the last night: a capstan the Provident is made fast to. It turns while hands are on its bars, and the line goes up out of sight. */
function drawWinch(P, x, y, manned, t) {
  const pull = manned ? Math.round(Math.sin(t / 160)) : 0, a0 = manned ? t / 700 : 0.4;
  for (let k = 0; k < 24; k++) { const lx = x + 3 + k * 0.5 + (k > 2 ? pull : 0), ly = y - 28 - k * 4; P.A(1 - k / 26, () => { P.R(lx - 1, ly, 4, 4, OUTLINE); P.R(lx, ly, 2, 4, k % 2 ? '#e8d8b8' : '#a88a60'); }); } // her line
  P.R(x - 15, y - 4, 30, 7, OUTLINE); P.R(x - 14, y - 3, 28, 5, '#4a5268'); P.R(x - 14, y - 3, 28, 1, '#a3adc2'); for (const bx of [-12, 10]) P.R(x + bx, y - 1, 2, 2, GOLD); // a plate, bolted to the slag
  const bars = [0, 1, 2].map((k) => { const a = a0 + (k * TAU) / 3; return [Math.cos(a) * 20, Math.sin(a) * 6]; }), bar = ([bx, by]) => { P.line(x, y - 21, x + bx, y - 21 + by, OUTLINE, 4); P.line(x, y - 21, x + bx, y - 21 + by, '#b07a48', 2); P.line(x, y - 22, x + bx, y - 22 + by, '#e0b080'); };
  bars.filter((b) => b[1] < 0).forEach(bar);
  P.R(x - 9, y - 20, 18, 17, OUTLINE); P.R(x - 8, y - 19, 16, 15, '#5c6f8f'); P.R(x - 8, y - 19, 3, 15, '#93a8c8'); P.R(x + 5, y - 19, 3, 15, '#3a4258');
  for (let k = 0; k < 4; k++) { P.R(x - 9, y - 17 + k * 3, 18, 2, OUTLINE); P.R(x - 8, y - 17 + k * 3, 16, 2, k % 2 ? '#c9b088' : '#e8d8b8'); P.R(x + 5, y - 17 + k * 3, 3, 2, '#9a8058'); } // the turns of the line on the drum
  P.R(x - 10, y - 24, 20, 6, OUTLINE); P.R(x - 9, y - 23, 18, 4, '#b8623a'); P.R(x - 9, y - 23, 18, 1, '#ffc49a');
  bars.filter((b) => b[1] >= 0).forEach(bar);
  P.R(x - 3, y - 29, 6, 6, OUTLINE); P.R(x - 2, y - 28, 4, 4, AMBER); P.R(x - 1, y - 27, 2, 2, WHITE); // and somebody has stood a lamp on it
}

/**
 * The chain cradle: the whole Ember, burning, slung in an iron basket on two wheels, a chain to each of four bearers.
 * c is the snapshot's `campaign.cradle` with x and y as art pixels on the canvas (its foot), as every painter takes
 * them: { x, y, hp, max, progress, carriers }. Round it go the ring a hero carries from (gold and turning while it is
 * carried), its health and a pip for each of five bearers. moored: true (a cradle whose speed is 0, on the last night) draws it standing
 * still as a mooring winch, with the barge's line going up from it.
 */
export function drawCradle(ctx, c, t = 0) {
  if (!ctx || !c) return;
  const P = pen(ctx), x = Math.round(num(c.x)), y = Math.round(num(c.y)), frac = c.max > 0 ? clamp(num(c.hp) / c.max, 0, 1) : 1;
  const carried = num(c.carriers) > 0, beat = 0.5 + 0.5 * Math.sin(t / 240);
  P.A(carried ? 0.9 : 0.4, () => P.ring(x, y - 4, CRADLE_REACH * PX, carried ? GOLD : STEEL, { gap: carried ? 3 : 5, a0: carried ? t / 900 : 0, thick: carried ? 2 : 1 }));
  P.A(0.1 + 0.05 * beat, () => P.E(x, y - 14, 26, 20, AMBER));
  P.A(0.16, () => P.E(x, y - 14, 15, 12, GOLD));
  P.A(0.3, () => P.E(x, y + 1, 16, 4, '#141a33'));
  if (c.moored === true) drawWinch(P, x, y, carried, t);
  else {
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let k = 1; k <= 5; k++) { // a chain out to each corner, sagging, and swinging while it rolls
      const cx = x + sx * (9 + k * 3), cy = y - 8 + sy * k * 2 + Math.round(k * (5 - k) * 0.5) + (carried ? Math.round(Math.sin(t / 300 + k + sx)) : 0);
      P.R(cx - 1, cy - 1, 3, 3, OUTLINE); P.R(cx, cy, 1, 1, k % 2 ? '#c3ccdb' : STEEL);
    }
    const turn = num(c.progress) * 90;
    for (const sx of [-1, 1]) { // the wheels turn with the way it has come
      const wx = x + sx * 10, wy = y - 3;
      P.E(wx + 0.5, wy + 0.5, 5, 5, OUTLINE); P.E(wx + 0.5, wy + 0.5, 4, 4, WOOD);
      for (let k = 0; k < 4; k++) { const a = turn + (k * Math.PI) / 2; P.R(wx + Math.cos(a) * 2.5, wy + Math.sin(a) * 2.5, 1, 1, BONE); }
      P.R(wx, wy, 1, 1, STEEL);
    }
    P.R(x - 13, y - 11, 26, 7, OUTLINE); P.R(x - 12, y - 10, 24, 5, '#5c6f8f'); P.R(x - 12, y - 10, 24, 1, '#bfe9ff'); P.R(x - 12, y - 6, 24, 1, '#3a4258');
    for (const bx of [-10, -4, 3, 9]) { P.R(x + bx - 1, y - 18, 3, 8, OUTLINE); P.R(x + bx, y - 17, 1, 7, STEEL); }
    P.E(x, y - 15, 8, 6, OUTLINE); P.E(x, y - 15, 7, 5, HOT); P.E(x - 1, y - 16, 5, 3.5, GOLD); P.E(x - 2, y - 17, 2, 1.5, WHITE);
    flame(P, x - 5, y - 18, 8, HOT, t, 2); flame(P, x + 5, y - 18, 8, HOT, t, 4); flame(P, x, y - 19, 14 + beat * 3, AMBER, t);
  }
  if (frac < 0.35 && Math.floor(t / 160) % 2) P.A(0.45, () => P.E(x, y - 12, 15, 11, ALARM)); // failing: it flashes red
  meter(P, x - 14, y - 44, 28, frac, frac > 0.6 ? GOOD : frac > 0.3 ? GOLD : ALARM);
  for (let k = 0; k < 5; k++) { P.R(x - 10 + k * 4, y - 39, 3, 3, OUTLINE); P.R(x - 9 + k * 4, y - 38, 1, 1, k < num(c.carriers) ? GOLD : '#343b55'); }
}

// Book II's marks, by beacon kind: each is painted waiting, being worked at (prog 0 to 1) and done. (x, y) is its foot.
const THAW_MARKS = {
  /** An Anchor Pylon: iron, with a copper cap. Done, the barge's line is on it and taut. */
  pylon(P, x, y, done, prog, t) {
    if (done) { for (let k = 0; k < 9; k++) P.R(x + 1 + k, y - 32 - k * 3, 1, 3, k % 2 ? '#c3ccdb' : STEEL); }
    else if (prog > 0) for (let k = 0; k < 6; k++) P.R(x + 3 + k + Math.sin(t / 200 + k) * 1.5, y - 28 + k * 4, 1, 3, STEEL); // the line, still slack
    P.R(x - 8, y - 3, 16, 5, OUTLINE); P.R(x - 7, y - 2, 14, 3, '#4a5268'); P.R(x - 7, y - 2, 14, 1, '#8794ab');
    P.R(x - 4, y - 25, 8, 23, OUTLINE); P.R(x - 3, y - 24, 6, 21, '#5c6788'); P.R(x - 3, y - 24, 2, 21, '#93a0b8'); P.R(x + 2, y - 24, 1, 21, '#3a4258');
    const turn = Math.round((done ? 1 : prog) * 4); for (let k = 0; k < 4; k++) { P.R(x - 4, y - 8 - k * 4, 8, 1, k < turn ? '#ffc49a' : '#3a4258'); if (k < turn) P.R(x - 5, y - 8 - k * 4, 10, 2, '#d07a48'); }
    P.R(x - 6, y - 31, 12, 7, OUTLINE); P.R(x - 5, y - 30, 10, 5, '#b8623a'); P.R(x - 5, y - 30, 10, 1, '#ffc49a'); P.R(x - 5, y - 30, 2, 4, '#e0905c'); P.R(x - 1, y - 28, 2, 2, done ? WHITE : '#5a2a1c');
  },
  /** A ballast coil: copper wound on a drum. Done, it hums. */
  coil(P, x, y, done, prog, t) {
    const lit4 = Math.round((done ? 1 : prog) * 4), hop = done ? Math.round(Math.sin(t / 300)) - 2 : 0; if (done) P.A(0.35, () => P.E(x, y, 9, 2.5, ICE));
    P.R(x - 10, y - 3 + hop, 20, 4, OUTLINE); P.R(x - 9, y - 2 + hop, 18, 2, '#5c6788'); P.R(x - 7, y - 20 + hop, 14, 3, OUTLINE); P.R(x - 6, y - 19 + hop, 12, 2, '#8794ab');
    for (let k = 0; k < 4; k++) { const yy = y - 6 - k * 4 + hop, on = k < lit4; P.R(x - 9, yy - 1, 18, 5, OUTLINE); P.R(x - 8, yy, 16, 3, on ? '#e08a4c' : '#8a4a2c'); P.R(x - 8, yy, 16, 1, on ? '#ffd9b0' : '#b86a40'); P.R(x + 5, yy, 3, 3, on ? '#a85c36' : '#5f3220'); }
    if (done) for (let k = 0; k < 5; k++) P.R(x - 11 + ((k * 7 + Math.floor(t / 90)) % 23), y - 23 + (k % 3) * 2 + hop, 2, 1, k % 2 ? ICE : WHITE);
  },
  /** One of ninety-one grey doors, with a card in a brass frame. Done, it stands open and there is a light in it. */
  locker(P, x, y, done, prog) {
    P.R(x - 8, y - 29, 16, 31, OUTLINE); P.R(x - 7, y - 28, 14, 29, '#23293c');
    if (done) { P.R(x - 6, y - 27, 12, 27, '#4a3826'); P.R(x - 6, y - 27, 12, 1, '#2a1c14'); P.R(x - 6, y - 15, 12, 1, '#8a6038'); P.R(x - 3, y - 20, 5, 5, GOLD); P.R(x - 2, y - 21, 3, 1, '#fff1b0'); P.R(x - 4, y - 6, 8, 5, '#8a6a4a'); P.R(x - 4, y - 6, 8, 1, '#d8b080'); }
    const ajar = done ? 0 : Math.round(prog * 3), dx = done ? x + 7 : x - 6 + ajar, w = done ? 6 : 12 - ajar;
    P.R(dx - 1, y - 28, w + 2, 30, OUTLINE); P.R(dx, y - 27, w, 28, '#8a94ab'); P.R(dx, y - 27, 1, 28, '#c3ccdb'); P.R(dx + w - 1, y - 27, 1, 28, '#66708a');
    if (!done) { for (const k of [0, 2, 4]) P.R(dx + 2, y - 9 + k, w - 4, 1, '#59637c'); P.R(dx + w - 3, y - 15, 1, 4, OUTLINE); }
    P.R(dx + 1, y - 23, w - 2, 5, '#b08a40'); P.R(dx + 2, y - 22, w - 4, 3, '#f0e6c8'); P.R(dx + 2, y - 21, Math.max(1, w - 6), 1, '#6b5a40');
  },
  /** A boat's signal horn on a post. Done, it sounds: one note, and it stays level. */
  horn(P, x, y, done, prog, t) {
    P.R(x - 2, y - 17, 4, 18, OUTLINE); P.R(x - 1, y - 16, 2, 16, WOOD); P.R(x - 6, y - 2, 12, 4, OUTLINE); P.R(x - 5, y - 1, 10, 2, '#6b4428');
    const m = done || prog > 0 ? '#e0a83c' : '#8a7040', hi = done || prog > 0 ? '#fff1b0' : '#c0a060'; // brass: a mouthpiece, a pipe, and a bell that opens to the right
    P.R(x - 12, y - 23, 4, 5, OUTLINE); P.R(x - 11, y - 22, 3, 3, '#5c6788'); P.R(x - 9, y - 23, 13, 6, OUTLINE); P.R(x - 9, y - 22, 13, 4, m); P.R(x - 9, y - 22, 13, 1, hi);
    for (let k = 0; k < 6; k++) { P.R(x + 3 + k, y - 23 - k, 1, 6 + 2 * k, OUTLINE); P.R(x + 3 + k, y - 22 - k, 1, 4 + 2 * k, m); P.R(x + 3 + k, y - 22 - k, 1, 1, hi); } P.R(x + 9, y - 28, 2, 16, OUTLINE); P.R(x + 9, y - 27, 1, 14, hi); P.R(x - 3, y - 18, 6, 2, '#5c6788');
    if (done) for (let k = 0; k < 3; k++) P.A(0.9 - k * 0.25, () => P.R(x + 13 + ((Math.floor(t / 70) + k * 6) % 18), y - 21 + (k - 1) * 4, 5, 1, GOLD));
  },
  /** A descent crate, on the end of its rope, with the brake on its side. You pull it when you can see the ground. */
  crate(P, x, y, done, prog, t) {
    if (!done) { P.R(x - 1, y - 34, 2, 14, OUTLINE); for (let k = 0; k < 13; k += 2) P.R(x - 1, y - 33 + k, 1, 1, '#c9a878'); wireV(P, x, y); }
    P.R(x - 11, y - 18, 22, 20, OUTLINE); P.R(x - 10, y - 17, 20, 18, '#8a6038'); P.R(x - 10, y - 17, 20, 2, '#d09a62'); P.R(x - 10, y - 17, 1, 18, '#c08a54'); P.R(x - 10, y - 11, 20, 1, '#5f3d26'); P.R(x - 10, y - 5, 20, 1, '#5f3d26');
    P.R(x - 7, y - 17, 3, 18, '#5c6788'); P.R(x - 7, y - 17, 1, 18, '#a3adc2'); P.R(x + 3, y - 17, 3, 18, '#5c6788'); P.R(x + 3, y - 17, 1, 18, '#a3adc2');
    const down = done ? 6 : Math.round(prog * 5); P.R(x + 9, y - 12, 4, 6, OUTLINE); P.R(x + 10, y - 11, 2, 4, STEEL); P.R(x + 11, y - 18 + down, 3, 8, OUTLINE); P.R(x + 12, y - 17 + down, 1, 6, '#c3ccdb'); P.R(x + 11, y - 19 + down, 3, 3, done ? GOOD : ALARM);
    if (done) { P.R(x - 12, y - 21, 24, 4, OUTLINE); P.R(x - 11, y - 20, 22, 2, '#d09a62'); for (let k = 0; k < 4; k++) P.R(x - 9 + k * 6, y - 23 - ((Math.floor(t / 120) + k * 3) % 6), 1, 2, GOLD); }
  },
  /** A root of the pear, coming up through the slag. Done, it has leaves on it, and one flower. */
  root(P, x, y, done, prog, t) {
    P.E(x, y, 11, 3.5, OUTLINE); P.E(x, y, 10, 2.5, '#4e4a5a'); for (const [dx, dy, w] of [[-9, -3, 5], [5, -4, 5], [-3, 1, 4]]) { P.R(x + dx - 1, y + dy - 1, w + 2, 4, OUTLINE); P.R(x + dx, y + dy, w, 2, '#7a7688'); P.R(x + dx, y + dy, w, 1, '#a09cae'); }
    const n = 8 + Math.round((done ? 1 : prog) * 12), at = (k) => x + Math.round(Math.sin(k * 0.42) * 4 + (done ? Math.sin(t / 700 + k * 0.2) * k * 0.05 : 0)), glowing = done || prog > 0;
    if (glowing) P.A(0.22, () => { for (let k = 0; k < n; k += 2) P.E(at(k) + 1, y - k, 4, 3, '#ffc861'); });
    for (let k = 0; k < n; k++) P.R(at(k) - 1, y - k - 1, k < n * 0.5 ? 5 : 4, 2, OUTLINE); for (let k = 0; k < n; k++) { P.R(at(k), y - k, k < n * 0.5 ? 3 : 2, 1, glowing ? '#e09a3c' : '#8a5a34'); P.R(at(k), y - k, 1, 1, glowing ? ((k + Math.floor(t / 110)) % 7 ? '#ffd98a' : WHITE) : '#b88050'); }
    for (const [k, s] of [[5, 1], [9, -1], [13, 1], [17, -1]]) if (k < n - 1) { const lx = at(k) + (s > 0 ? 2 : -4); P.R(lx - 1, y - k - 3, 6, 4, OUTLINE); P.R(lx, y - k - 2, 4, 2, done ? '#7dbb55' : '#5f8a45'); P.R(lx + (s > 0 ? 1 : 0), y - k - 2, 3, 1, '#b9e07c'); }
    if (done) { const fx = at(n), fy = y - n - 3; P.R(fx - 3, fy - 2, 8, 6, OUTLINE); P.R(fx - 1, fy - 3, 4, 8, OUTLINE); P.R(fx - 2, fy - 1, 6, 4, WHITE); P.R(fx, fy - 2, 2, 6, WHITE); P.R(fx, fy, 2, 2, GOLD); }
  },
};
/** The two short ropes from a crate's corners to the one it hangs by. */
function wireV(P, x, y) { for (const s of [-1, 1]) { P.line(x, y - 24, x + s * 9, y - 18, OUTLINE, 3); P.line(x, y - 24, x + s * 9, y - 18, '#c9a878'); } }

/**
 * An objective beacon. b is one of the snapshot's `campaign.beacons` with x and y as art pixels on the canvas (its
 * foot): { x, y, label, kind, done, prog, r }. Unlit, its ring pulses and a mark bobs over it; while a hero lights it
 * (prog 0 to 1) the ring fills; lit, it burns. kind 'lamp' is a lamp on a post, 'bell' a bell in a frame, any that
 * THAW_MARKS has is Book II's, and any other a brazier.
 */
export function drawBeacon(ctx, b, t = 0) {
  if (!ctx || !b) return;
  const P = pen(ctx), x = Math.round(num(b.x)), y = Math.round(num(b.y)), r = (num(b.r) > 0 ? b.r : BEACON_R) * PX;
  const done = b.done === true, prog = done ? 1 : clamp(num(b.prog), 0, 1);
  if (done) { P.A(0.55, () => P.ring(x, y, r, GOLD, { gap: 3 })); P.A(0.14, () => P.E(x, y - 12, 18, 14, GOLD)); }
  else {
    const ph = (t / 1300) % 1;
    P.A(0.8, () => P.ring(x, y, r, ICE, { gap: 4, a0: t / 1500 }));
    P.A(1 - ph, () => P.ring(x, y, r * ph, ICE, { gap: 3 }));
    if (prog > 0) { P.ring(x, y, r, GOLD, { turn: prog, a0: -Math.PI / 2, thick: 3 }); P.ring(x, y, r - 3, WHITE, { turn: prog, a0: -Math.PI / 2, gap: 2 }); }
  }
  P.A(0.3, () => P.E(x, y + 1, 7, 2.5, '#141a33'));
  const light = done ? GOLD : '#343b55', mark = own(THAW_MARKS, b.kind);
  if (mark) mark(P, x, y, done, prog, t);
  else if (b.kind === 'lamp') {
    P.R(x - 2, y - 14, 4, 15, OUTLINE); P.R(x - 1, y - 13, 2, 13, STEEL);
    P.R(x - 5, y - 25, 10, 12, OUTLINE); P.R(x - 4, y - 22, 8, 8, light); P.R(x - 4, y - 24, 8, 2, '#c3ccdb'); P.R(x - 4, y - 14, 8, 1, '#5c6f8f');
    if (done) flame(P, x, y - 15, 6, AMBER, t);
  } else if (b.kind === 'bell') {
    const swing = done ? Math.round(Math.sin(t / 180) * 2) : 0;
    P.R(x - 9, y - 22, 3, 23, OUTLINE); P.R(x + 6, y - 22, 3, 23, OUTLINE); P.R(x - 9, y - 24, 18, 4, OUTLINE);
    P.R(x - 8, y - 21, 1, 21, WOOD); P.R(x + 7, y - 21, 1, 21, WOOD); P.R(x - 8, y - 23, 16, 2, WOOD);
    P.E(x + swing, y - 14, 5.5, 6, OUTLINE); P.E(x + swing, y - 14, 4.5, 5, done ? BRONZE : '#5a5666'); P.R(x + swing - 2, y - 17, 2, 2, done ? GOLD : '#7a7688'); P.R(x + swing * 2, y - 8, 2, 2, OUTLINE);
    if (done) for (const s of [-1, 1]) P.A(0.6, () => P.ring(x, y - 14, 10 + ((t / 90) % 6), GOLD, { a0: s > 0 ? -0.5 : Math.PI - 0.5, turn: 0.16 }));
  } else {
    P.R(x - 2, y - 7, 4, 8, OUTLINE); P.R(x - 1, y - 6, 2, 6, STEEL);
    P.R(x - 7, y - 12, 14, 6, OUTLINE); P.R(x - 6, y - 11, 12, 4, '#5c6f8f'); P.R(x - 6, y - 11, 12, 1, '#bfe9ff'); P.R(x - 4, y - 12, 8, 1, light);
    if (done) flame(P, x, y - 12, 10, AMBER, t);
  }
  if (!done) { // the mark over one still to light
    const top = y - (mark ? 42 : 34) + Math.round(Math.sin(t / 220) * 1.5);
    P.R(x - 3, top - 1, 7, 5, OUTLINE); P.R(x - 2, top, 5, 1, ICE); P.R(x - 1, top + 1, 3, 1, ICE); P.R(x, top + 2, 1, 1, ICE);
    if (prog > 0) meter(P, x - 10, y + 5, 20, prog, GOLD, 2);
  }
  if (typeof b.label === 'string' && b.label) P.text(x, y + (prog > 0 && !done ? 11 : 6), b.label.slice(0, 24), done ? GOLD : WHITE);
}

const TYRANTS = ['colossus', 'matriarch', 'sovereign', 'leviathan', 'void_weaver', 'chorus', 'hollow_star'];
const BEACON_WORDS = { bell: 'BELL', lamp: 'LAMP', pylon: 'PYLON', coil: 'COIL', locker: 'LOCKER', horn: 'HORN', crate: 'CRATE', root: 'ROOT' };
/** Whether the cradle of this phase stands still. The snapshot does not carry its speed, so it is read from the mission; 'keep' is the one from the phase before. */
function isMoored(c) {
  const phases = getMission(c.missionId)?.phases ?? [];
  for (let k = num(c.phaseIndex, -1); k >= 0; k--) { const d = phases[k]?.cradle; if (d !== 'keep') return d?.speed === 0; }
  return false;
}

/**
 * Everything a campaign mission adds to the drawn world, over the match: the beacons, the chain cradle, an arrow at the
 * edge of the view towards whichever of them is out of sight, and a Tyrant's name card while it stands unhurt.
 *
 * art: createArt's kit (cradle, beacon, portrait, pointer, popText and S are used; a kit without one skips that part).
 * s: the snapshot. cam: the view, either { ox, oy, w, h } (the art pixel at its top left corner, and its size) or
 * { x, y, w, h } (the world point at its middle), and panels, if given, lists { left, right, top, bottom } in art pixels of what
 * the page shows over the view: the name card goes under each one it would meet. Returns what it drew: [{ kind: 'beacon'|'cradle'|'pointer'|'boss', id }].
 */
export function drawCampaignWorldOverlay(art, s, cam, now = 0) {
  const c = s?.campaign, drew = [];
  if (!c || typeof c !== 'object' || !art) return drew;
  const w = num(cam?.w, 480), h = num(cam?.h, 270), t = num(now);
  const ox = Number.isFinite(cam?.ox) ? cam.ox : Math.round(num(cam?.x) * PX) - Math.floor(w / 2), oy = Number.isFinite(cam?.oy) ? cam.oy : Math.round(num(cam?.y) * PX) - Math.floor(h / 2);
  const X = (wx) => Math.round(wx * PX - ox), Y = (wy) => Math.round(wy * PX - oy), targets = [];
  for (const b of Array.isArray(c.beacons) ? c.beacons : []) {
    if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
    art.beacon?.({ ...b, x: X(b.x), y: Y(b.y) }, t);
    drew.push({ kind: 'beacon', id: b.id });
    if (!b.done) targets.push({ id: b.id, x: X(b.x), y: Y(b.y), col: ICE, label: own(BEACON_WORDS, b.kind) ?? 'BEACON' });
  }
  const k = c.cradle;
  if (k && Number.isFinite(k.x) && Number.isFinite(k.y)) {
    const moored = isMoored(c);
    art.cradle?.({ ...k, x: X(k.x), y: Y(k.y), moored }, t);
    drew.push({ kind: 'cradle', id: 'cradle' });
    targets.unshift({ id: 'cradle', x: X(k.x), y: Y(k.y), col: GOLD, label: moored ? 'MOORING' : 'CRADLE' });
  }
  // What is out of sight gets an arrow at the edge of the view: the cradle always, and the nearest beacon still dark.
  const off = (p) => p.x < 0 || p.y < 0 || p.x >= w || p.y >= h, mid = { x: w / 2, y: h / 2 }, far = (p) => Math.hypot(p.x - mid.x, p.y - mid.y);
  const dark = targets.filter((p) => p.id !== 'cradle' && off(p)).sort((a, b) => far(a) - far(b))[0];
  for (const p of [targets[0]?.id === 'cradle' && off(targets[0]) ? targets[0] : null, dark]) {
    if (!p) continue;
    const a = Math.atan2(p.y - mid.y, p.x - mid.x), reach = Math.min((w / 2 - 14) / Math.max(1e-6, Math.abs(Math.cos(a))), (h / 2 - 14) / Math.max(1e-6, Math.abs(Math.sin(a))));
    const px = Math.round(mid.x + Math.cos(a) * reach), py = Math.round(mid.y + Math.sin(a) * reach);
    art.pointer?.(px, py, a, p.col, t);
    art.popText?.(px - Math.cos(a) * 22, py - Math.sin(a) * 16 - 2, p.label, p.col);
    drew.push({ kind: 'pointer', id: p.id });
  }
  // A Tyrant that has taken no hurt yet is still arriving: its name across the head of the view, but not under a scene, which has a title of its own.
  const boss = (Array.isArray(s.enemies) ? s.enemies : []).find((e) => e && TYRANTS.includes(e.type) && !e.mirage && !e.mini && e.max > 0 && e.hp >= e.max);
  if (boss && !c.cutscene) {
    const who = SPEAKERS[boss.type], g = art.S, left = w / 2 - 104, right = w / 2 + 14 + who.name.length * 4; // the portrait to the end of the name (a letter is 8 wide), and 4 to spare
    let top = Math.round(h * 0.18);
    for (const p of (cam?.panels?.() ?? []).sort((a, b) => a.top - b.top)) {
      if (p.left < right && p.right > left && p.top < top + 29 && p.bottom > top - 3) top = Math.ceil(p.bottom) + 7; // the card is 32 high, from top - 3
    }
    if (g?.R) { for (let j = 0; j < 26; j += 2) g.R(0, top + j, w, 1, OUTLINE); g.R(0, top - 1, w, 1, ALARM); g.R(0, top + 26, w, 1, ALARM); }
    art.portrait?.(boss.type, Math.round(w / 2) - 100, top - 3, 32, { tone: boss.type === 'chorus' ? 'eerie' : 'fierce', t }); // eighty-six people who only want to be let in: it does not snarl
    art.popText?.(w / 2 + 10, top + 4, who.name, GOLD, true);
    art.popText?.(w / 2 + 10, top + 18, who.title, DIM);
    drew.push({ kind: 'boss', id: boss.type });
  }
  return drew;
}

// ================================================================================================== scene plates
//
// The picture behind a chapter card, or in place of a film that is not there: scenes in big square pixels, each
// moving a little with t.

/** A canvas of W by H scene pixels, each `u` device pixels across. */
function stage(ctx, w, h) {
  const u = Math.max(1, Math.floor(Math.min(w, h) / 96)), W = Math.ceil(w / u), H = Math.ceil(h / u);
  const V = {
    u, W, H, s: Math.min(H / 135, W / 170), // s: the size of a person, by the narrower side
    R(x, y, ww, hh, col) { ctx.fillStyle = col; ctx.fillRect(Math.round(x) * u, Math.round(y) * u, Math.max(1, Math.round(ww)) * u, Math.max(1, Math.round(hh)) * u); },
    E(cx, cy, rx, ry, col) {
      for (let y = Math.ceil(cy - ry); y <= Math.floor(cy + ry); y++) {
        const k = (y - cy) / ry, half = rx * Math.sqrt(Math.max(0, 1 - k * k));
        if (half >= 0.5) V.R(Math.round(cx - half), y, Math.round(half * 2), 1, col);
      }
    },
    A(a, paint) { ctx.globalAlpha = clamp(a, 0, 1); paint(); ctx.globalAlpha = 1; },
  };
  return V;
}

/** Bands of sky from the top down to row `to`, each band's last row dithered into the next. */
function sky(V, cols, to) {
  const band = to / cols.length;
  cols.forEach((col, k) => {
    V.R(0, Math.round(k * band), V.W, Math.ceil(band) + 1, col);
    if (k) for (let x = k % 2; x < V.W; x += 2) V.R(x, Math.round(k * band) - 1, 1, 1, col);
  });
}

/** The Shroud: the ring in the sky, an arc of four bands (red dust, iron, ash, ember-dust). */
function shroud(V, cy, fade = 1) {
  ['#8a2f22', STEEL, '#6b6470', AMBER].forEach((col, k) => V.A((k === 3 ? 0.8 : 0.5) * fade, () => {
    for (let x = (k % 2); x < V.W; x += k === 3 ? 3 : 2) V.R(x, cy + k + (((x - V.W * 0.45) / V.W) ** 2) * V.H * 0.5, 1, 1, col);
  }));
}

function stars(V, to, t, n = 40) {
  for (let k = 0; k < n; k++) V.A(0.4 + 0.6 * Math.abs(Math.sin(t / 900 + k)), () => V.R(hash(k, 41) * V.W, hash(k, 43) * to, 1, 1, k % 5 ? DIM : WHITE));
}

/** A ragged ridge across the plate: its top near row `base`, `amp` rows of rise and fall. */
function ridge(V, base, amp, col, seed) {
  for (let x = 0; x < V.W; x++) {
    const top = Math.round(base - amp * (0.5 + 0.5 * Math.sin(x * 0.11 + seed)) - amp * 0.4 * hash(Math.floor(x / 3), seed));
    V.R(x, top, 1, V.H - top, col);
  }
}

/** A flame in scene pixels, its foot at (x, y). */
function fire(V, x, y, hgt, col, t, seed = 0) {
  for (let j = 0; j < hgt; j++) {
    const k = j / hgt, wd = Math.max(1, Math.round((1 - k ** 1.3) * hgt * 0.55)), sway = Math.round(Math.sin(t / 130 + seed + k * 4) * k * 1.6);
    V.R(x + sway - Math.floor(wd / 2), y - j - 1, wd, 1, k < 0.3 ? lit(col, -0.25) : k < 0.72 ? col : lit(col, 0.45));
  }
  V.R(x, y - Math.max(1, Math.round(hgt * 0.35)), 1, 1, WHITE);
}

// ---- Book II's plates, and what they share

/** A line in scene pixels. */
function wire(V, x0, y0, x1, y1, col, wd = 1, every = 1) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i += every) V.R(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, wd, wd, col);
}

/** A wash of colour from row y0 to row y1 through `cols`, in `n` steps, each step's edge dithered into the next. */
function wash(V, cols, y0, y1, n = 14) {
  const at = (k) => { const f = (k / Math.max(1, n - 1)) * (cols.length - 1), i = Math.min(cols.length - 2, Math.floor(f)); return mix(cols[i], cols[i + 1], f - i); };
  for (let k = 0; k < n; k++) {
    const top = Math.round(y0 + ((y1 - y0) * k) / n), end = Math.round(y0 + ((y1 - y0) * (k + 1)) / n), col = at(k);
    V.R(0, top, V.W, end - top + 1, col);
    if (k) for (let x = 0; x < V.W; x += 2) { V.R(x + (k % 2), top - 1, 1, 1, col); if (x % 4 === 0 && end - top > 5) V.R(x + 1 - (k % 2), top - 2, 1, 1, col); }
  }
}

/** Light round something, soft at its edge: `a` is how strong it is in the middle. */
function glow(V, x, y, rx, ry, col, a = 0.4, n = 6) {
  for (let k = 0; k < n; k++) V.A(a / n + a * 0.05 * k, () => V.E(x, y, rx * (1 - k / n) ** 0.8, ry * (1 - k / n) ** 0.8, col));
}

/** A person h rows tall, feet at (x, y), dark against the light, with the light's colour down one side (side 1 right, -1 left). up: the face is lifted. */
function person(V, x, y, h, rim, { side = 1, body = VOID, coat = false, reach = 0 } = {}) {
  const w = Math.max(2, Math.round(h * 0.26)), hd = Math.max(1, Math.round(h * 0.17)), X = Math.round(x - w / 2), top = Math.round(y - h), sh = top + hd + (h > 12 ? 1 : 0), hip = Math.round(y - h * 0.36), leg = Math.max(1, Math.floor(w * 0.4));
  V.R(X, sh, w, hip - sh, body); if (coat) V.R(X - 1, hip - h * 0.08, w + 2, h * 0.24, body);
  V.R(X, hip, leg, y - hip, body); V.R(X + w - leg, hip, leg, y - hip, body);
  const hx = Math.round(X + (w - hd) / 2 + side * 0.3); V.R(hx, top, hd, hd, body); if (h > 12) V.R(hx + (hd >> 1), top + hd, 1, 1, body);
  if (h > 16) { V.R(X - 1, sh + 1, 1, h * 0.3, body); V.R(X + w, sh + 1, 1, h * 0.3, body); }
  const edge = side > 0 ? X + w - (h > 16 ? 0 : 1) : X - (h > 16 ? 1 : 0); V.R(edge, sh + 1, 1, h * 0.3, rim); V.R(side > 0 ? X + w - 1 : X, hip, 1, (y - hip) * 0.8, mix(body, rim, 0.55)); V.R(side > 0 ? hx + hd - 1 : hx, top, 1, Math.max(1, hd - 1), rim);
  if (reach) { const ay = sh + Math.round(h * 0.12), ax = reach > 0 ? X + w : X + reach; V.R(ax, ay, Math.abs(reach), Math.max(1, Math.round(h * 0.07)), body); V.R(ax, ay, Math.abs(reach), 1, rim); }
}

/** The pear tree: trunk, limbs, leaves and white flowers, `h` rows tall. sway moves its crown. */
function pearTree(V, x, y, h, t, { leaf = ['#2f5d3a', '#5f9a55', '#a6d86a'], bark = '#4a3226' } = {}) {
  wire(V, x, y, x, y - h * 0.55, bark, Math.max(1, h * 0.07)); wire(V, x, y - h * 0.4, x - h * 0.24, y - h * 0.68, bark); wire(V, x, y - h * 0.46, x + h * 0.26, y - h * 0.72, bark);
  const blobs = [[-0.27, 0.68, 0.17], [0.27, 0.7, 0.18], [-0.05, 0.62, 0.17], [-0.12, 0.86, 0.17], [0.13, 0.88, 0.16]], sway = Math.sin(t / 1100) * 0.6;
  leaf.forEach((col, k) => { for (const [dx, dy, r] of blobs) V.E(x + dx * h + sway + k * 0.6, y - dy * h - k * h * 0.035, r * h * (1 - k * 0.27), r * h * (0.85 - k * 0.25), col); });
  for (let k = 0; k < h * 1.6; k++) { const [dx, dy, r] = blobs[k % 5], a = spread(k, 141) * TAU, d = Math.sqrt(spread(k, 143)) * r * h; V.R(x + dx * h + Math.cos(a) * d + sway, y - dy * h + Math.sin(a) * d * 0.8, 1, 1, k % 4 ? WHITE : '#ffd6dc'); }
}

/** The Provident from the side, len long, her deck at row y: a barge that is mostly ribs. Returns where her lines leave her. */
function barge(V, x, y, len, { hull = '#3a3f55', edge = '#8794ab', dark = '#171c30', lamp = GOLD, gap = null } = {}) {
  const d = Math.max(3, Math.round(len * 0.13)), x0 = Math.round(x - len / 2), ribs = Math.max(4, Math.round(len / 7));
  for (let k = 0; k <= ribs; k++) { // each rib curves in to the keel
    const rx = x0 + (len * k) / ribs, cut = spread(k, 151) < 0.2 ? 0.55 : 1;
    V.R(rx, y, 1, d * cut, hull); if (len > 60) V.R(rx + 1, y, 1, d * cut, dark);
  }
  V.R(x0 + len * 0.05, y + d - 1, len * 0.86, 1, hull);
  for (let k = 0; k < ribs; k++) if (spread(k, 153) > 0.42) { const px = x0 + (len * k) / ribs, wd = len / ribs, ph = d * (0.45 + spread(k, 155) * 0.5); V.R(px, y, wd, ph, hull); V.R(px, y + ph - 1, wd, 1, dark); if (len > 60) V.R(px + 1, y + 2, wd * 0.5, 1, mix(hull, edge, 0.35)); }
  V.R(x0, y - 1, len * 0.58, 2, hull); V.R(x0 + len * 0.66, y - 1, len * 0.34, 2, hull); V.R(x0, y - 1, len * 0.58, 1, edge); V.R(x0 + len * 0.66, y - 1, len * 0.34, 1, edge);
  if (gap) V.R(x0 + len * 0.585, y + 1, len * 0.07, d * 0.5, gap);
  const wh = Math.max(3, len * 0.09); V.R(x0 + len * 0.08, y - wh, wh * 1.3, wh, hull); V.R(x0 + len * 0.08 - 1, y - wh - 1, wh * 1.3 + 2, 1, edge); V.R(x0 + len * 0.08 + wh * 0.4, y - wh * 0.65, Math.max(1, wh * 0.4), Math.max(1, wh * 0.35), lamp);
  wire(V, x0 + len * 0.72, y - 2, x0 + len * 0.93, y - len * 0.1, '#8a6a30', len > 60 ? 2 : 1); wire(V, x0 + len * 0.93, y - len * 0.1, x0 + len * 0.98, y - 2, edge);
  return { left: x0 + len * 0.14, mid: x, right: x0 + len * 0.86, keel: y + d };
}

/** The Tide, standing: something low and blind, with no face. */
function ashling(V, x, y, h, col, glint) {
  V.R(x - h * 0.3, y - h * 0.75, h * 0.6, h * 0.75, col); V.R(x - h * 0.18, y - h, h * 0.36, h * 0.3, col); V.R(x - h * 0.5, y - h * 0.5, h * 0.2, h * 0.45, col); if (glint) V.R(x, y - h, 1, 1, glint);
}

/** Little lights that hang in the air and go up. */
function motes(V, n, x0, x1, y0, y1, t, cols, seed) {
  for (let k = 0; k < n; k++) { const ph = (t / (5200 + (k % 5) * 900) + spread(k, seed)) % 1; V.A(Math.sin(ph * Math.PI) * 0.9, () => V.R(x0 + spread(k, seed + 2) * (x1 - x0) + Math.sin(t / 800 + k) * 2, y1 - ph * (y1 - y0), 1, 1, cols[k % cols.length])); }
}

const SCENES = {
  /** 187 D.: three ships and the sky-barge Provident come up on the crater, under the Shroud. */
  crossing(V, t) {
    const hz = Math.round(V.H * 0.62);
    sky(V, ['#0d1226', '#16203f', '#24305a', '#3a3f6e', '#6a4a6e'], hz);
    stars(V, hz * 0.7, t); shroud(V, Math.round(V.H * 0.14));
    V.A(0.45, () => V.E(V.W * 0.72, hz, V.W * 0.14, V.H * 0.07, HOT));                       // the crater's light on the horizon
    V.E(V.W * 0.72, hz + 2, V.W * 0.1, V.H * 0.04, VOID); V.R(V.W * 0.72, hz - V.H * 0.045, 1, 1, GOLD);
    V.R(0, hz, V.W, V.H - hz, '#101a33');
    for (let y = hz + 2; y < V.H; y += 3) V.R(0, y, V.W, 1, '#16264a');
    for (let k = 0; k < 46; k++) { const y = hz + 1 + Math.floor(hash(k, 51) * (V.H - hz - 1)); V.R((hash(k, 53) * V.W + t / (90 + (k % 3) * 40)) % V.W, y, 2 + (k % 2), 1, k % 3 ? '#2a4a7a' : '#9fd8ec'); }
    const bx = Math.round(V.W * 0.3), by = Math.round(V.H * 0.2 + Math.sin(t / 1500) * 1.5);  // the Provident
    V.E(bx, by, 11, 3.5, '#3a3f55'); V.E(bx - 1, by - 1, 9, 2.4, '#5c6788'); V.R(bx - 6, by + 4, 12, 3, '#23263a'); V.R(bx - 5, by + 4, 10, 1, WOOD);
    V.R(bx - 5, by + 3, 1, 1, STEEL); V.R(bx + 4, by + 3, 1, 1, STEEL); V.R(bx, by + 7, 1, 1, GOLD); V.A(0.3, () => V.E(bx, by + 8, 3, 3, GOLD));
    [[0.14, AMBER], [0.36, AZURE], [0.52, JADE]].forEach(([fx, lampCol], k) => {              // one ship of each people
      const x = Math.round(V.W * fx), y = hz + 4 + k * 2 + Math.round(Math.sin(t / 800 + k * 2));
      V.R(x - 6, y - 2, 12, 2, VOID); V.R(x - 5, y, 10, 1, VOID); V.R(x, y - 11, 1, 9, VOID);
      for (let j = 0; j < 7; j++) V.R(x + 1, y - 10 + j, 1 + Math.floor(j * 0.8), 1, '#2a2f45');
      V.R(x - 6, y - 4, 1, 2, lampCol);
      for (let j = 1; j < 6; j += 2) V.A(0.5 - j * 0.07, () => V.R(x - 6, y + j, 1, 1, lampCol));
    });
  },
  /** 262 D.: the seven terraces of the Greenstep, lamps lit on the way up to a green fire. */
  greenstep(V, t) {
    sky(V, ['#2a3a3e', '#3f5550', '#5f7a6a', '#8fa88a', '#c9d2a8'], V.H * 0.55);
    shroud(V, Math.round(V.H * 0.08), 0.6);
    V.R(0, Math.round(V.H * 0.47), V.W, V.H, '#2f4f4a'); V.R(0, Math.round(V.H * 0.47), V.W, 1, '#6f9a90'); // the Ringwater, behind the steps
    const step = V.H * 0.075;
    for (let k = 0; k < 7; k++) {
      const y = Math.round(V.H - (k + 1) * step), x0 = Math.round(k * V.W * 0.085), col = mix('#2f5d3a', '#7dbb55', k / 6);
      V.R(x0, y, V.W - x0, Math.ceil(step) + 1, col); V.R(x0, y, V.W - x0, 1, lit(col, 0.35));
      V.R(x0, y + 2, V.W - x0, 2, '#5a5666'); V.R(x0, y + 3, V.W - x0, 1, '#3a3644');
      for (let n = 0; n < 9; n++) { const sx = x0 + 3 + Math.floor(hash(n, 60 + k) * (V.W - x0 - 6)); V.R(sx, y - 2, 1, 2, '#b9f27c'); V.R(sx + 1, y - 3, 1, 1, '#7dffa8'); }
    }
    [[1, 0.3], [3, 0.5], [5, 0.68]].forEach(([k, fx], n) => { // the terrace lamps
      const x = Math.round(V.W * fx), y = Math.round(V.H - (k + 1) * step), on = 0.6 + 0.4 * Math.sin(t / 200 + n);
      V.R(x, y - 7, 1, 7, VOID); V.R(x - 1, y - 10, 3, 3, VOID); V.R(x, y - 9, 1, 1, GOLD); V.A(0.22 * on, () => V.E(x, y - 9, 5, 5, GOLD));
    });
    const hx = Math.round(V.W * 0.86), hy = Math.round(V.H - 7 * step);                        // the hold, and Jade's third of the fire
    V.R(hx - 5, hy - 4, 10, 4, '#3a3644'); V.R(hx - 5, hy - 4, 10, 1, '#b07a48');
    V.A(0.25, () => V.E(hx, hy - 10, 9, 9, JADE)); fire(V, hx, hy - 4, 11, JADE, t);
    const wx = Math.round(V.W * 0.16), wy = Math.round(V.H - step);                            // Wren, with the lamp
    V.R(wx, wy - 6, 2, 6, VOID); V.R(wx, wy - 8, 2, 2, VOID); V.R(wx + 3, wy - 5, 1, 1, GOLD); V.A(0.3, () => V.E(wx + 3, wy - 5, 3, 3, GOLD));
  },
  /** Night 5, 187 D.: the anvil in the Hearthwell, and the fire leaving it three ways. */
  hearthwell(V, t) {
    const beat = 0.5 + 0.5 * Math.sin(t / 500), cx = Math.round(V.W / 2), ay = Math.round(V.H * 0.68);
    sky(V, ['#0d0a1c', '#1a1430', '#2a1e44', '#3a2a50'], V.H * 0.42);
    stars(V, V.H * 0.3, t, 26); shroud(V, Math.round(V.H * 0.1));
    V.R(0, Math.round(V.H * 0.42), V.W, V.H, '#2c2836');
    V.E(cx, V.H * 0.8, V.W * 0.48, V.H * 0.3, '#1a1622'); V.E(cx, V.H * 0.86, V.W * 0.32, V.H * 0.2, VOID);
    V.A(0.3 + 0.2 * beat, () => V.E(cx, V.H * 0.82, V.W * 0.24, V.H * 0.13, HOT));
    for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; V.R(cx + Math.cos(a) * V.W * 0.47, V.H * 0.8 + Math.sin(a) * V.H * 0.29, 2, 1, k % 2 ? '#4e4a5a' : '#7a7688'); }
    V.R(cx - 9, ay - 6, 18, 3, SOOT); V.R(cx - 9, ay - 6, 18, 1, STEEL); V.R(cx - 14, ay - 5, 5, 2, SOOT); V.R(cx - 4, ay - 3, 8, 4, '#2a2230'); V.R(cx - 8, ay + 1, 16, 3, SOOT);
    const hx = cx + 12, hy = ay - 22 + Math.round(beat * 3);                                   // Maren's hammer, coming down
    for (let k = 0; k < 9; k++) V.R(hx + k, hy + 9 - k, 1, 1, WOOD);
    V.R(hx + 6, hy - 3, 7, 4, STEEL); V.R(hx + 6, hy - 3, 7, 1, '#c3ccdb');
    V.E(cx, ay - 9, 4, 3, GOLD); V.R(cx - 1, ay - 10, 2, 1, WHITE); V.A(0.3, () => V.E(cx, ay - 9, 9, 7, AMBER));
    [[AMBER, -Math.PI / 2], [AZURE, 0.5], [JADE, Math.PI - 0.5]].forEach(([col, a], k) => {    // three thirds
      const ph = (t / 2400 + k * 0.33) % 1, far = ph * V.W * 0.34, x = cx + Math.cos(a) * far, y = ay - 9 + Math.sin(a) * far * 0.8;
      for (let n = 1; n < 6; n++) V.A(0.6 - n * 0.1, () => V.R(x - Math.cos(a) * n * 2, y - Math.sin(a) * n * 1.6, 1, 1, col));
      V.A(0.35, () => V.E(x, y, 3, 3, col)); V.R(x - 1, y - 1, 2, 2, col); V.R(x, y - 1, 1, 1, WHITE);
    });
  },
  /** Day 16, 262 D.: ninety-four pairs of hands carry a whole fire to the Citadel. */
  citadel(V, t) {
    const hz = Math.round(V.H * 0.62), cx = Math.round(V.W / 2), top = hz - Math.round(V.H * 0.17);
    sky(V, ['#1a1838', '#3a2a55', '#7a3f5a', '#c9643f', AMBER, '#ffe9a8'], hz);
    shroud(V, Math.round(V.H * 0.07));
    const x0 = Math.round(V.W * 0.2), x1 = Math.round(V.W * 0.8);
    V.R(x0, top, x1 - x0, hz - top + 1, VOID);
    for (let x = x0; x < x1; x += 4) V.R(x, top - 2, 2, 2, VOID);                              // crenellations
    for (const tx of [x0 - 2, x1 - 6]) { V.R(tx, top - 9, 8, hz - top + 10, VOID); V.R(tx + 1, top - 12, 6, 3, VOID); V.R(tx + 3, top - 14, 2, 2, VOID); }
    V.E(cx, hz - 1, 5, 8, '#3a2230'); V.R(cx - 5, hz - 1, 10, 3, '#3a2230');                   // the gate
    V.A(0.3, () => V.E(cx, top - 12, 16, 14, AMBER)); V.A(0.3, () => V.E(cx, top - 10, 9, 9, GOLD));
    fire(V, cx, top - 2, 17, AMBER, t); fire(V, cx - 3, top - 2, 9, HOT, t, 2); fire(V, cx + 3, top - 2, 9, HOT, t, 4);
    V.R(0, hz, V.W, V.H - hz, '#2a2230');
    for (let y = hz; y < V.H; y++) { const k = (y - hz) / (V.H - hz); V.R(cx - 5 - k * V.W * 0.3, y, 10 + k * V.W * 0.24, 1, mix('#4a3a44', '#5a4a52', k)); } // the road
    for (let n = 0; n < 26; n++) {                                                             // the procession
      const k = n / 25, x = Math.round(cx - 2 - (1 - k) * V.W * 0.36 + (n % 3)), y = Math.round(V.H - 2 - k * (V.H - hz - 6)) - (Math.floor(t / 260 + n) % 2);
      const tall = k > 0.6 ? 3 : 4;
      V.R(x, y - tall, 2, tall, VOID); V.R(x, y - tall - 1, 1, 1, VOID);
      if (n % 2 === 0) V.R(x + 2, y - tall + 1, 1, 1, [AMBER, AZURE, JADE][(n / 2) % 3]);
    }
  },
  /** Night 3: the moon comes up red behind the Shroud's dust, and the Tide stands on the ridge. */
  blood_moon(V, t) {
    const hz = Math.round(V.H * 0.72), mx = V.W * 0.62, my = V.H * 0.3, mr = V.H * 0.17;
    sky(V, ['#12060c', '#2a0a12', '#4a0f16', '#6e1a1a', '#8a2f22'], hz);
    V.A(0.25, () => V.E(mx, my, mr * 1.5, mr * 1.5, ALARM));
    V.E(mx, my, mr, mr, '#d9423f'); V.E(mx - mr * 0.12, my - mr * 0.12, mr * 0.82, mr * 0.82, ALARM);
    for (const [dx, dy, r] of [[-0.3, -0.2, 0.16], [0.25, 0.3, 0.2], [0.35, -0.35, 0.1], [-0.2, 0.4, 0.09]]) V.E(mx + dx * mr, my + dy * mr, r * mr, r * mr, '#c2383a');
    for (let y = -2; y <= 2; y++) for (let x = (y & 1); x < V.W; x += 2) V.A(0.55, () => V.R(x, my + y * 2 + ((x - mx) / V.W) * 6, 1, 1, '#8a1626')); // the red band, across its face
    ridge(V, hz, V.H * 0.12, '#2a0a12', 2); ridge(V, hz + V.H * 0.08, V.H * 0.1, '#0d0508', 7);
    for (let k = 0; k < 8; k++) {                                                              // the Tide, facing the fire
      const x = Math.round(V.W * (0.08 + k * 0.115)), y = Math.round(hz + V.H * 0.035 - Math.sin(k * 2.1) * 2) - (Math.floor(t / 300 + k) % 2);
      V.E(x, y, 3.5, 2.2, VOID); V.R(x - 4, y + 1, 1, 3, VOID); V.R(x + 4, y + 1, 1, 3, VOID); V.R(x - 2, y + 2, 1, 2, VOID); V.R(x + 2, y + 2, 1, 2, VOID);
      V.R(x - 2, y, 1, 1, GOLD); V.R(x + 1, y, 1, 1, GOLD);
    }
    for (let k = 0; k < 44; k++) { const y = V.H - ((t / (40 + (k % 5) * 12) + hash(k, 71) * V.H) % V.H); V.A(0.5, () => V.R(hash(k, 73) * V.W + Math.sin(t / 900 + k) * 2, y, 1, 1, k % 4 ? '#6b6470' : STEEL)); } // ash, rising
    const ex = Math.round(V.W * 0.1), ey = V.H - 3;                                            // one hold's fire, small
    V.A(0.3, () => V.E(ex, ey - 4, 6, 5, JADE)); fire(V, ex, ey, 6, JADE, t);
  },
  // ---- Book II
  /** Night 28: the pear whip in flower in the hearthstone, no longer than an arm, and the light going out from under it. */
  pear_bloom(V, t) {
    const gy = Math.round(V.H * 0.6), px = Math.round(V.W * 0.46), py = Math.round(V.H * 0.74), beat = 0.5 + 0.5 * Math.sin(t / 900);
    wash(V, ['#0b0d1c', '#141a33', '#23244a', '#3a2f55'], 0, gy, 9); shroud(V, Math.round(V.H * 0.1), 0.8);
    ridge(V, gy, V.H * 0.05, '#1a1a30', 4);
    for (let k = 0; k < 15; k++) { // the Tide, stopped sixty paces out, and coming apart
      const x = V.W * (0.02 + k * 0.07), y = gy + 1 + (k % 3), h = V.H * (0.07 + spread(k, 161) * 0.045);
      ashling(V, x, y, h, k % 2 ? '#4a4658' : '#3a3648', '#8a6a5a'); for (let n = 0; n < 5; n++) V.R(x + (spread(n, 163 + k) - 0.5) * 7, y - h * spread(n, 165 + k) - 1, 1, 1, '#6b6470');
    }
    wash(V, ['#c3ccdb', '#8a96b4', '#55607f'], gy + 2, V.H, 7);
    for (let k = 0; k < 60; k++) V.R(spread(k, 167) * V.W, gy + 4 + spread(k, 169) * (V.H - gy), 3 + (k % 5), 1, k % 3 ? '#a9b4cc' : '#e8eef6');
    V.E(px, py + 3, V.W * 0.33, V.H * 0.17, '#2c3a4a'); V.E(px, py + 3, V.W * 0.3, V.H * 0.15, '#3a4a52'); // where the snow has gone to water
    for (let k = 0; k < 24; k++) V.R(px + (spread(k, 171) - 0.5) * V.W * 0.54, py + 3 + (spread(k, 173) - 0.5) * V.H * 0.24, 4, 1, k % 2 ? '#5f8a94' : '#ffc861');
    const go = clamp(t / 4000, 0.25, 1); // the Rootlight, branching along the ground
    const limb = (x, y, a, len, wd, depth, seed) => { // it keeps to the ground: it wanders, but always comes back to its own way
      let cx = x, cy = y; const n = Math.max(2, Math.round(len / 4));
      for (let k = 0; k < n * go; k++) {
        const g = a + (spread(k, seed) - 0.5) * 1.5, nx = cx + Math.cos(g) * 4, ny = cy + Math.sin(g) * 1.5;
        V.A(0.22, () => wire(V, cx, cy - 1, nx, ny - 1, '#ffb347', wd + 2)); wire(V, cx, cy, nx, ny, (k + Math.floor(t / 160) + seed) % 9 ? '#ffc861' : '#fff4c8', wd);
        cx = nx; cy = ny; if (depth && k % 4 === 2) limb(cx, cy, a + (k % 8 === 2 ? 0.75 : -0.75), len * 0.34, 1, 0, seed + k + 3);
      }
    };
    V.E(px, py + 1, V.W * 0.15, V.H * 0.075, '#5a5262'); V.E(px, py - 1, V.W * 0.145, V.H * 0.068, '#b9ac98'); V.E(px - 2, py - 2, V.W * 0.12, V.H * 0.05, '#d8ccb4'); // the pale hearthstone, cracked
    for (const [a, l] of [[0.2, 26], [1.1, 14], [2.6, 25], [3.5, 18], [-0.6, 16]]) wire(V, px, py - 2, px + Math.cos(a) * l, py - 2 + Math.sin(a) * l * 0.42, '#4a3a42');
    for (let k = 0; k < 11; k++) { const a = (k / 11) * TAU + 0.15, l = V.W * (0.12 + 0.13 * Math.abs(Math.cos(a))); wire(V, px + Math.cos(a) * V.W * 0.05, py + Math.sin(a) * V.H * 0.022, px + Math.cos(a) * V.W * 0.13, py + Math.sin(a) * V.H * 0.06, '#e0963a'); limb(px + Math.cos(a) * V.W * 0.13, py + Math.sin(a) * V.H * 0.062, a, l, k % 3 ? 1 : 2, 1, 175 + k * 7); }
    glow(V, px, py - V.H * 0.12, V.W * 0.15, V.H * 0.28, '#ffc861', 0.3 + 0.08 * beat, 7);
    const tall = V.H * 0.3, sway = Math.sin(t / 1200), at = (f) => [px + Math.sin(f * 2.2) * 5 + sway * f * 1.4, py - 2 - f * tall]; // the whip
    for (let j = 0; j <= 40; j++) { const [x, y] = at(j / 40); V.R(x, y, j < 18 ? 2 : 1, 2, j % 5 ? '#6e7a3a' : '#9aae52'); }
    for (const [f, s] of [[0.3, 1], [0.42, -1], [0.55, 1], [0.68, -1], [0.8, 1]]) { const [x, y] = at(f); V.R(s > 0 ? x + 1 : x - 4, y, 4, 1, '#5f9a55'); V.R(s > 0 ? x + 2 : x - 4, y - 1, 3, 1, '#a6d86a'); }
    for (const [f, dx] of [[0.36, -5], [0.5, 6], [0.72, -6], [0.86, 5], [1, 0]]) { // five flowers
      const [x, y] = at(f), fx = Math.round(x + dx), fy = Math.round(y - 2); if (dx) wire(V, x, y, fx, fy, '#6e7a3a');
      V.R(fx - 1, fy - 3, 3, 7, '#dfe6f2'); V.R(fx - 3, fy - 1, 7, 3, '#dfe6f2'); V.R(fx - 1, fy - 2, 3, 5, WHITE); V.R(fx - 2, fy - 1, 5, 3, WHITE); V.R(fx, fy, 1, 1, GOLD); V.R(fx + 1, fy + 1, 1, 1, '#ff9aa8');
    }
    const hx = Math.round(V.W * 0.76), hy = Math.round(V.H * 0.8); // the whole fire beside it
    glow(V, hx, hy - V.H * 0.12, V.W * 0.12, V.H * 0.24, AMBER, 0.4); V.R(hx - 12, hy - 6, 24, 7, '#1a1622'); V.R(hx - 11, hy - 6, 22, 2, '#7a5a3a'); V.R(hx - 9, hy + 1, 3, 3, '#1a1622'); V.R(hx + 6, hy + 1, 3, 3, '#1a1622');
    fire(V, hx, hy - 5, V.H * 0.25, AMBER, t); fire(V, hx - 6, hy - 5, V.H * 0.12, HOT, t, 2); fire(V, hx + 6, hy - 5, V.H * 0.13, HOT, t, 4);
    person(V, V.W * 0.2, V.H * 0.9, V.s * 135 * 0.2, '#ffc861', { body: '#141225', coat: true }); person(V, V.W * 0.265, V.H * 0.91, V.s * 135 * 0.24, '#ffc861', { body: '#141225' }); // Wren, and Corin beside her
    motes(V, 34, V.W * 0.2, V.W * 0.8, V.H * 0.2, V.H * 0.85, t, ['#ffc861', '#fff4c8', '#ffb347'], 191);
  },
  /** Day 29: the Provident comes down through an ash squall to three pylons, and they walk her in by hand. */
  barge_descent(V, t) {
    const gy = Math.round(V.H * 0.76), by = Math.round(V.H * 0.26 + Math.sin(t / 1700) * 1.5), pull = Math.floor(t / 420) % 2;
    wash(V, ['#2a211f', '#463630', '#6e5544', '#9a7a5c', '#b8987a'], 0, gy, 12);
    for (let k = 0; k < 30; k++) V.A(0.28, () => V.E((spread(k, 201) * V.W * 1.3 + t / 60) % (V.W * 1.3) - V.W * 0.15, spread(k, 203) * gy, 14 + spread(k, 205) * 26, 3 + (k % 4), k % 2 ? '#3a2d2a' : '#8a6c54'));
    const b = barge(V, V.W * 0.5, by, V.W * 0.74, { hull: '#2b2a38', edge: '#a89a94', dark: '#17141f' });
    for (let k = 0; k < 9; k++) { const x = V.W * (0.17 + k * 0.077); wire(V, x, b.keel, x + (k % 2 ? 1 : -1), b.keel + 2 + spread(k, 207) * V.H * 0.06, '#2b2a38'); } // plate and cable hanging out of her
    ridge(V, gy + 2, V.H * 0.03, '#4a3a38', 5); V.R(0, gy, V.W, V.H - gy, '#54443f');
    for (let k = 0; k < 80; k++) V.R(spread(k, 209) * V.W, gy + 1 + spread(k, 211) * (V.H - gy), 2 + (k % 4), 1, k % 3 ? '#463733' : '#7a645a');
    const wx = V.W * 0.5, wy = V.H * 0.86; V.E(wx, wy, V.W * 0.16, V.H * 0.065, '#2c2430'); V.E(wx, wy + 1, V.W * 0.135, V.H * 0.05, VOID); V.A(0.5, () => V.E(wx, wy + 2, V.W * 0.09, V.H * 0.032, HOT)); V.E(wx, wy + 2, V.W * 0.045, V.H * 0.016, GOLD); // the Hearthwell
    [[0.15, 0.88, b.left], [0.85, 0.88, b.right], [0.63, 0.79, b.mid + V.W * 0.05]].forEach(([fx, fy, from], k) => {
      const x = Math.round(V.W * fx), y = Math.round(V.H * fy), h = V.H * (k === 2 ? 0.15 : 0.22);
      const sag = 3; for (let j = 0; j <= 60; j++) { const f = j / 60; V.R(from + (x - from) * f + Math.sin(f * Math.PI) * sag, b.keel + (y - h - b.keel) * f, 1, Math.ceil((y - h - b.keel) / 60) + 1, j % 3 ? '#cbbfb6' : '#7a6e6a'); }
      V.R(x - 4, y - h + 3, 9, h - 3, '#15131f'); V.R(x - 3, y - h + 4, 7, h - 5, '#4a5268'); V.R(x - 3, y - h + 4, 2, h - 5, '#7a88a2'); V.R(x - 6, y - 3, 13, 4, '#15131f'); V.R(x - 5, y - 3, 11, 1, '#5c6788');
      V.R(x - 4, y - h - 1, 9, 5, '#15131f'); V.R(x - 3, y - h, 7, 3, '#d07a48'); V.R(x - 3, y - h, 7, 1, '#ffc49a'); // a copper cap
      if (k < 2) { // the crew walks the capstan round, an oar to each two hands
        V.R(x - 7, y - h * 0.42, 15, 2, WOOD); wire(V, x - 17, y - h * 0.38 + pull, x + 18, y - h * 0.44 - pull, '#a06c40');
        for (const [dx, dy] of [[-17, 1], [-11, 3], [12, 2], [18, 0]]) person(V, x + dx, y + dy + (pull && dx % 2 ? 1 : 0), V.s * 135 * 0.12, '#d8b090', { body: '#1c1822', side: dx < 0 ? 1 : -1, reach: dx < 0 ? 2 : -2 });
      }
    });
    for (let k = 0; k < 150; k++) { const sp = 9 + (k % 4) * 4, x = (spread(k, 213) * V.W + t / sp) % V.W, y = (spread(k, 215) * V.H + t / (sp * 2.4)) % V.H; V.A(0.35 + (k % 3) * 0.15, () => V.R(x, y, 3 + (k % 4), 1, k % 3 ? '#c8ae94' : '#3a2d2a')); }
  },
  /** Day 30: a room with half its ceiling gone, ninety-one grey doors, a card on each, and a chair with no seat. */
  lockers(V, t) {
    const back0 = V.W * 0.13, back1 = V.W * 0.87, top = Math.round(V.H * 0.17), fl = Math.round(V.H * 0.73);
    V.R(0, 0, V.W, V.H, '#1a1d2c');
    for (let y = 0; y < fl; y++) { const f = Math.min(1, y / top); V.R(0, y, V.W, 1, mix('#141724', '#262b3e', f)); }
    // The ceiling, and the grey day through the half that has gone.
    for (let y = 0; y < top; y++) { const f = y / top, x0 = V.W * (0.5 - 0.04 * f) + Math.sin(y * 1.3) * 3; V.R(x0, y, V.W - x0 - (1 - f) * 2, 1, mix('#8a94ab', '#b8c2d4', f)); }
    for (let k = 0; k < 6; k++) wire(V, V.W * (0.5 + k * 0.1), 0, V.W * (0.5 + k * 0.066), top, '#20253a', 2);
    for (let k = 0; k < 16; k++) V.R(V.W * 0.47 + Math.sin(k * 2.3) * 4, (k * top) / 16, 3 + (k % 4), 2, '#20253a');
    V.R(back0, top, back1 - back0, fl - top, '#343b52'); V.R(back0, top, back1 - back0, 2, '#4d5670');
    // Ninety-one doors in three rows: thirty, thirty and thirty-one.
    const cw = (back1 - back0) / 31, rh = (fl - top - 6) / 3, open = 47;
    for (let k = 0; k < 91; k++) {
      const row = k < 30 ? 0 : k < 60 ? 1 : 2, i = row === 2 ? k - 60 : k - row * 30, n = row === 2 ? 31 : 30, dw = (back1 - back0) / n, x = Math.floor(back0 + i * dw), x2 = Math.floor(back0 + (i + 1) * dw), y = Math.round(top + 4 + row * rh), hh = Math.round(rh) - 2, w = x2 - x - 1, face = mix('#66708a', '#8a94ab', clamp((x / V.W - 0.15) * 0.9 + spread(k, 221) * 0.25, 0, 1));
      if (k === open) { V.R(x - 1, y - 1, w + 2, hh + 1, '#0d0f1a'); continue; }
      V.R(x, y, w, hh, face); V.R(x, y, w, 1, lit(face, 0.3)); V.R(x2 - 2, y, 1, hh, lit(face, -0.3)); V.R(x, y + hh * 0.72, Math.max(1, w - 1), 1, lit(face, -0.2));
      V.R(x + 1, y + hh * 0.24, Math.max(2, w - 2), 3, '#b08a40'); V.R(x + 1, y + hh * 0.24 + 1, Math.max(1, w - 3), 1, '#f0e6c8');
    }
    // The left wall runs away from us, all doors as well; the right one has a lamp on it.
    for (let x = 0; x < back0; x++) { const f = x / back0, y0 = top * f, y1 = V.H - (V.H - fl) * f; V.R(x, y0, 1, y1 - y0, Math.floor(f * f * 0 + f * 7) % 2 ? '#2a3046' : '#30374e'); }
    for (let x = Math.ceil(back1); x < V.W; x++) { const f = (V.W - x) / (V.W - back1); V.R(x, top * f, 1, V.H - (V.H - fl) * f - top * f, '#3d4660'); if (x % 5 === 0) V.R(x, top * f, 1, V.H - (V.H - fl) * f - top * f, '#343b52'); }
    // The floor, and the snow that has come in under the hole.
    for (let y = fl; y < V.H; y++) { const f = (y - fl) / (V.H - fl), x0 = back0 * (1 - f); V.R(x0, y, V.W - 2 * x0, 1, mix('#2c3246', '#1c2030', f)); }
    for (let k = -4; k <= 4; k++) wire(V, V.W / 2 + k * V.W * 0.09, fl, V.W / 2 + k * V.W * 0.14, V.H, '#20253a');
    V.E(V.W * 0.72, V.H * 0.88, V.W * 0.2, V.H * 0.085, '#8a96b4'); V.E(V.W * 0.71, V.H * 0.87, V.W * 0.185, V.H * 0.07, '#c3ccdb'); V.E(V.W * 0.69, V.H * 0.86, V.W * 0.13, V.H * 0.045, '#eef3fa');
    for (let k = 0; k < 26; k++) V.R(V.W * (0.5 + spread(k, 223) * 0.46), V.H * (0.77 + spread(k, 225) * 0.2), 2 + (k % 3), 1, '#c3ccdb');
    V.A(0.1, () => { for (let y = top; y < V.H * 0.92; y++) { const f = (y - top) / (V.H * 0.92 - top); V.R(V.W * (0.5 - 0.02 * f), y, V.W * (0.36 + f * 0.06), 1, '#dbe6f5'); } }); // the day, coming down through it
    // The one that is open, its door out on the hinge, and what was in it: a chair, and nobody has made the seat.
    const oi = open - 30, dw = (back1 - back0) / 30, ox = Math.floor(back0 + oi * dw), oy = Math.round(top + 4 + rh); V.R(ox + dw, oy - 1, Math.max(3, dw * 0.6), rh, '#a3adc2'); V.R(ox + dw + 1, oy + rh * 0.24, 2, 3, '#b08a40'); V.R(ox + dw, oy - 1, 1, rh, '#5a6480');
    const cx = Math.round(V.W * 0.42), cy = Math.round(V.H * 0.93), s = V.s, wood = '#a06c40', dk = '#5f3d26', hi = '#d09a62';
    V.A(0.35, () => V.E(cx + 8 * s, cy, 26 * s, 4 * s, '#0d0f1a'));
    const post = (x, y, ww, hh) => { V.R(x - 1, y - 1, ww + 2, hh + 2, '#17131c'); V.R(x, y, ww, hh, wood); V.R(x, y, 1, hh, hi); };
    post(cx - 12 * s, cy - 46 * s, 3 * s, 34 * s); post(cx + 8 * s, cy - 46 * s, 3 * s, 34 * s); for (const y of [44, 37, 30]) { V.R(cx - 10 * s, cy - y * s - 1, 19 * s, 3 * s + 2, '#17131c'); V.R(cx - 9 * s, cy - y * s, 17 * s, 3 * s, wood); V.R(cx - 9 * s, cy - y * s, 17 * s, 1, hi); }
    post(cx - 12 * s, cy - 22 * s, 3 * s, 19 * s); post(cx + 8 * s, cy - 22 * s, 3 * s, 19 * s); // the seat is a frame with the floor showing through it
    wire(V, cx - 12 * s, cy - 23 * s, cx - 17 * s, cy - 17 * s, dk, 3); wire(V, cx + 10 * s, cy - 23 * s, cx + 13 * s, cy - 17 * s, dk, 3); V.R(cx - 12 * s, cy - 24 * s, 23 * s, 2, dk); post(cx - 18 * s, cy - 17 * s, 33 * s, 3 * s); post(cx - 18 * s, cy - 15 * s, 3 * s, 17 * s); post(cx + 12 * s, cy - 15 * s, 3 * s, 17 * s); V.R(cx - 15 * s, cy - 7 * s, 27 * s, 1, dk);
    glow(V, V.W * 0.24 + 7, V.H * 0.8, V.H * 0.16, V.H * 0.16, GOLD, 0.35 + 0.04 * Math.sin(t / 300)); person(V, V.W * 0.24, V.H * 0.96, V.s * 135 * 0.34, '#c3ccdb', { body: '#141626', coat: true }); V.R(V.W * 0.24 + 6, V.H * 0.8, 2, 3, GOLD); // Wren, with her lamp, reading them
    for (let k = 0; k < 40; k++) { const y = (spread(k, 227) * V.H + t / (55 + (k % 4) * 14)) % (V.H * 0.9); V.R(V.W * (0.48 + spread(k, 229) * 0.42) + Math.sin(t / 700 + k) * 3, y, 1, 1, k % 3 ? '#dbe6f5' : WHITE); }
  },
  /** Night 32: three amber lamps lit at the one time, seen from the hill, and the Tide outside them. */
  three_lamps(V, t) {
    const hz = Math.round(V.H * 0.36);
    wash(V, ['#090b18', '#11152b', '#1f2144', '#33284e'], 0, hz, 8); stars(V, hz * 0.5, t, 18); shroud(V, Math.round(V.H * 0.06), 0.8);
    V.R(0, hz, V.W, 6, '#16264a'); for (let k = 0; k < 40; k++) V.R((spread(k, 231) * V.W + t / 200) % V.W, hz + 1 + (k % 4), 3, 1, '#2a4a7a');
    wash(V, ['#2a2c46', '#343650', '#3a3a50', '#2c2b3f'], hz + 5, V.H, 9);
    for (let k = 0; k < 130; k++) V.R(spread(k, 233) * V.W, hz + 7 + spread(k, 235) * (V.H - hz), 2 + (k % 5), 1, k % 3 ? '#4a4e6a' : '#8a94b0');
    for (let k = 0; k < 46; k++) { const x = V.W * (0.01 + spread(k, 237) * 0.98), y = hz + V.H * (0.07 + spread(k, 239) * 0.2); ashling(V, x, y, V.H * (0.035 + spread(k, 241) * 0.02 + (y - hz) / V.H * 0.07), k % 2 ? '#191829' : '#232136', k % 3 ? null : '#6a4a4a'); }
    for (let k = 0; k < 9; k++) V.R(V.W * (0.02 + k * 0.03), hz + 3 + (k % 2), 1, 4, '#8a8698'); // ash rows in the water, their faces out to sea
    const lampAt = (fx, fy, s, n) => {
      const x = Math.round(V.W * fx), y = Math.round(V.H * fy), on = 0.9 + 0.1 * Math.sin(t / 420 + n);
      V.E(x, y, 46 * s, 15 * s, '#4a4438'); V.E(x, y, 42 * s, 13 * s, '#6a5638'); V.E(x, y, 33 * s, 10 * s, '#8a6c3c'); V.E(x, y, 20 * s, 6 * s, '#b48a48'); // the ground goes soft in a ring
      for (let k = 0; k < 26 * s; k++) { const a = spread(k, 243 + n) * TAU, d = 0.35 + spread(k, 245 + n) * 0.6; V.R(x + Math.cos(a) * 42 * s * d, y + Math.sin(a) * 13 * s * d, 2, 1, k % 3 ? '#7dbb55' : '#ffe9a8'); }
      for (let a = 0; a < 60; a++) if ((a + Math.floor(t / 200)) % 3) V.R(x + Math.cos((a / 60) * TAU) * 46 * s, y + Math.sin((a / 60) * TAU) * 15 * s, 1, 1, '#ffc861');
      glow(V, x, y - 18 * s, 34 * s, 28 * s, AMBER, 0.42 * on, 7);
      V.R(x - 1.5 * s, y - 14 * s, 3 * s, 14 * s, '#15131f'); V.R(x - 0.5 * s, y - 13 * s, 1, 12 * s, STEEL); V.R(x - 3 * s, y - 1, 6 * s, 2, '#15131f');
      V.R(x - 5 * s, y - 25 * s, 10 * s, 12 * s, '#15131f'); V.R(x - 4 * s, y - 23 * s, 8 * s, 8 * s, AMBER); V.R(x - 2.5 * s, y - 22 * s, 5 * s, 6 * s, '#ffe9a8'); V.R(x - 1 * s, y - 20 * s, 2 * s, 3 * s, WHITE); V.R(x - 6 * s, y - 27 * s, 12 * s, 2 * s, '#5c6788'); V.R(x - 1 * s, y - 29 * s, 2 * s, 2 * s, '#5c6788');
      for (const dx of [-9, 8]) person(V, x + dx * s, y + 3 * s, 12 * s, '#ffc861', { body: '#141225', side: dx < 0 ? 1 : -1 });
    };
    const s = V.s; lampAt(0.2, 0.62, 0.8 * s, 1); lampAt(0.82, 0.6, 0.8 * s, 2); lampAt(0.52, 0.76, 1.15 * s, 3);
    for (let x = 0; x < V.W; x++) { const y = V.H * (0.9 + 0.07 * ((x / V.W - 0.3) ** 2) * 6) - spread(Math.floor(x / 4), 247) * 2; V.R(x, y, 1, V.H - y + 1, '#0f0e1a'); } // the hill we are on
    [[0.24, 0.23, false], [0.3, 0.27, true], [0.36, 0.25, false], [0.09, 0.22, true]].forEach(([fx, h, coat], k) => person(V, V.W * fx, V.H * 0.99, V.s * 135 * h, '#ffb347', { body: '#0d0b16', coat, side: k === 3 ? 1 : 1 }));
    motes(V, 20, 0, V.W, V.H * 0.4, V.H * 0.8, t, ['#ffc861', '#ffe9a8'], 249);
  },
  /** Day 39: Candle Quay at low water. Weed up to the second floors, a lamp tower, a barge, and a candle high in an empty house. */
  sunk_marches(V, t) {
    const hz = Math.round(V.H * 0.55), s = V.s;
    wash(V, ['#20233c', '#38365a', '#6a4a66', '#a8655e', '#d9906a'], 0, hz, 13);
    const mx = V.W * 0.9, my = V.H * 0.17; glow(V, mx, my, 27 * s, 25 * s, ALARM, 0.35); V.E(mx, my, 14 * s, 14 * s, '#d9423f'); V.E(mx - 2, my - 2, 11 * s, 11 * s, '#ff6a5a'); V.E(mx + 3, my + 3, 3 * s, 2 * s, '#c2383a'); // the red moon, coming
    V.R(0, hz, V.W, V.H - hz, '#1f4a5a'); for (let k = 0; k < 90; k++) V.R((spread(k, 251) * V.W + Math.sin(t / 900 + k) * 3), hz + 1 + spread(k, 253) * (V.H - hz), 3 + (k % 6), 1, k % 4 ? '#2f6a78' : k % 8 ? '#7ab8b8' : '#e08a70');
    for (let k = 0; k < 4; k++) { const x = V.W * [0.52, 0.59, 0.305, 0.75][k], y = hz + 3 + (k % 2) * 4; V.E(x, y + 2, 12 * s, 3 * s, '#1a2a38'); for (let n = 0; n < 3; n++) { V.R(x - 5 * s + n, y - (n + 1) * 3 * s, (10 - n * 2) * s, 2 * s, '#a85c36'); V.R(x - 5 * s + n, y - (n + 1) * 3 * s, (10 - n * 2) * s, 1, '#f0a070'); } } // coils on the reef
    barge(V, V.W * 0.66, V.H * 0.14 + Math.sin(t / 1600), V.W * 0.27, { hull: '#262840', edge: '#c08a80', dark: '#171830' });
    // The viaduct, across the town on its long legs.
    const vy = Math.round(V.H * 0.33); for (let k = 0; k < 9; k++) { const x = V.W * (-0.02 + k * 0.105); V.R(x, vy + 4, 5 * s, V.H * 0.45, '#1c2036'); V.R(x, vy + 4, 1, V.H * 0.45, '#5a5a78'); for (let a = 0; a < 8; a++) { V.R(x + 5 * s, vy + 4, (8 - a) * s * 0.8, 1, '#1c2036'); V.R(x + 5 * s, vy + 4 + a, Math.max(1, (7 - a) * s * 0.8), 1, '#1c2036'); V.R(x - (7 - a) * s * 0.8, vy + 4 + a, Math.max(1, (7 - a) * s * 0.8), 1, '#1c2036'); } }
    V.R(0, vy, V.W * 0.9, 5, '#2a2f48'); V.R(0, vy, V.W * 0.9, 1, '#b07a78'); for (let x = 0; x < V.W * 0.88; x += 5) V.R(x, vy - 2, 1, 2, '#2a2f48'); V.R(V.W * 0.89, vy + 2, 4, 2, '#2a2f48');
    // Houses: roof, a dry storey, then weed from the second floor down.
    const house = (x, base, w, h, wall, roof, n) => {
      V.R(x - 1, base - h - 1, w + 2, h + 2, '#141626'); V.R(x, base - h, w, h, wall); V.R(x, base - h, 2, h, lit(wall, 0.2)); V.R(x + w - 2, base - h, 2, h, lit(wall, -0.3));
      for (let j = 0; j < w * 0.32; j++) { const in2 = j * 1.45; V.R(x - 2 + in2, base - h - j - 1, w + 4 - 2 * in2, 1, j % 3 ? roof : lit(roof, -0.25)); } V.R(x - 2, base - h, w + 4, 1, lit(roof, 0.35));
      const wet = base - h * 0.56; for (let i = 0; i < w; i++) { const d = spread(i, 255 + n) * 7 * s; V.R(x + i, wet + d, 1, base - wet - d, i % 3 ? '#2a5048' : '#38685a'); if (i % 4 === 0) V.R(x + i, wet + d, 1, 4, '#6a9a62'); }
      const ww = Math.max(3, w * 0.16); for (let fl = 0; fl < 3; fl++) for (const f of [0.16, 0.62]) { const wx = x + w * f, wy = base - h * (0.88 - fl * 0.3); V.R(wx - 1, wy - 1, ww + 2, h * 0.16 + 2, lit(wall, -0.45)); V.R(wx, wy, ww, h * 0.16, '#121526'); V.R(wx, wy + h * 0.08, ww, 1, '#3a4058'); }
    };
    house(V.W * 0.02, V.H * 0.86, V.W * 0.13, V.H * 0.4, '#7a6a72', '#8a4a44', 1); house(V.W * 0.17, V.H * 0.82, V.W * 0.105, V.H * 0.33, '#6a7088', '#5a4a6a', 2); house(V.W * 0.62, V.H * 0.84, V.W * 0.11, V.H * 0.32, '#866e6a', '#6a3f4a', 3); house(V.W * 0.76, V.H * 0.9, V.W * 0.16, V.H * 0.43, '#66708a', '#8a4a44', 4);
    const cx = V.W * 0.78 + V.W * 0.16 * 0.62 - V.W * 0.02, cy = V.H * 0.9 - V.H * 0.43 * 0.88; // a candle, on the top floor, and nobody has lived there for two hundred years
    V.R(cx, cy, V.W * 0.0256, V.H * 0.069, '#8a5a2a'); V.R(cx + 1, cy + 1, V.W * 0.0256 - 2, V.H * 0.069 - 1, '#ffb347'); V.R(cx + 2, cy + 3 + (Math.floor(t / 180) % 2), 1, 3, WHITE); V.R(cx + 2, cy + 6, 1, 3, CREAM); glow(V, cx + 2, cy + 4, 15 * s, 13 * s, AMBER, 0.35 + 0.05 * Math.sin(t / 170));
    // The lamp tower with its round glass room.
    const lx = Math.round(V.W * 0.44), ly = Math.round(V.H * 0.88), lh = V.H * 0.58; for (let j = 0; j < lh; j++) { const w = (6 + (1 - j / lh) * 6) * s, y = ly - j; V.R(lx - w - 1, y, 2 * w + 2, 1, '#141626'); V.R(lx - w, y, 2 * w, 1, j < lh * 0.5 + spread(Math.floor(j / 2), 257) * 5 ? '#3f6a60' : '#a89a94'); V.R(lx - w, y, w * 0.6, 1, j < lh * 0.5 ? '#5a8a70' : '#d8c8b8'); V.R(lx + w * 0.4, y, w * 0.6, 1, j < lh * 0.5 ? '#2a4a48' : '#746a74'); }
    for (const f of [0.25, 0.5, 0.75]) { V.R(lx - 1, ly - lh * f, 3, 5 * s, '#121526'); } const ty = ly - lh; V.R(lx - 11 * s, ty - 1, 22 * s, 3, '#141626'); V.R(lx - 10 * s, ty - 1, 20 * s, 1, '#d8a890'); V.E(lx, ty - 9 * s, 9 * s, 9 * s, '#141626'); V.E(lx, ty - 9 * s, 8 * s, 8 * s, '#5a8a9a'); V.E(lx - 2 * s, ty - 11 * s, 4 * s, 4 * s, '#a8d8dc'); for (const dx of [-4, 0, 4]) V.R(lx + dx * s, ty - 16 * s, 1, 15 * s, '#2a3a4a'); V.R(lx - 4 * s, ty - 19 * s, 8 * s, 2, '#141626'); V.R(lx, ty - 24 * s, 1, 6 * s, '#141626'); V.R(lx - 1, ty - 9 * s, 3, 4 * s, '#c9d8d8');
    // The quay: wet cobbles, bollards, and three people a long way from home.
    for (let y = Math.round(V.H * 0.84); y < V.H; y++) { const f = (y - V.H * 0.84) / (V.H * 0.16); V.R(0, y, V.W * (0.62 + f * 0.38), 1, mix('#3a4456', '#232a3c', f)); }
    for (let k = 0; k < 150; k++) { const y = V.H * (0.85 + spread(k, 259) * 0.15), x = spread(k, 261) * V.W * 0.8; V.R(x, y, 3 + (k % 2), 1, k % 5 ? (k % 2 ? '#4d586c' : '#2a3244') : '#c07a68'); }
    for (const fx of [0.26, 0.52, 0.66]) { V.R(V.W * fx - 2, V.H * 0.88, 5, 6 * s, '#11131f'); V.R(V.W * fx - 3, V.H * 0.88, 7, 2, '#3a4058'); }
    glow(V, V.W * 0.357, V.H * 0.875, 12 * s, 11 * s, GOLD, 0.4); [[0.3, 0.19], [0.34, 0.16], [0.375, 0.2]].forEach(([fx, h], k) => person(V, V.W * fx, V.H * 0.95, V.s * 135 * h, '#e0907a', { body: '#10101e', coat: k === 1 })); V.R(V.W * 0.355, V.H * 0.87, 2, 2, GOLD);
  },
  /** Night 44, sunset: a long iron yard that nobody has told to stop, eight people, and a fire the size of a pear. */
  barge_deck(V, t) {
    const hz = Math.round(V.H * 0.44), s = V.s, vx = V.W * 0.5, run = Math.floor(t / 90);
    V.R(0, 0, V.W, V.H, '#2a2036'); // under the wavy seams
    wash(V, ['#2a2036', '#4a2c48', '#84404c', '#c9643f', '#ffa055', '#ffd98a'], V.H * 0.1, hz, 13);
    for (let k = 0; k < 16; k++) { const y = V.H * (0.2 + spread(k, 263) * 0.2), w = (12 + spread(k, 265) * 34) * s; V.R(spread(k, 267) * V.W - w / 2 + t / 3000, y, w, 1 + (k % 2), k % 3 ? '#5a3048' : '#ffc07a'); }
    const sx = V.W * 0.34; glow(V, sx, hz - 2, V.W * 0.16, V.H * 0.13, '#ffd98a', 0.4); V.E(sx, hz - 1, 9 * s, 8 * s, '#ffe9b0'); // the sun, a coin behind a cloth
    for (let x = 0; x < V.W; x++) { const y = V.H * (0.11 + 0.035 * Math.sin(x * 0.035 + 1) + 0.016 * Math.sin(x * 0.13)); V.R(x, 0, 1, y, '#17121c'); V.R(x, y, 1, 2, '#3a2230'); V.R(x, y + 2, 1, 1, x % 3 ? '#6a2e34' : '#a8482e'); } // the under side of the Shroud
    wash(V, ['#c9784a', '#5a4058', '#33304c', '#232840'], hz, V.H * 0.8, 6); V.R(0, V.H * 0.8, V.W, V.H * 0.2, '#232840'); for (let k = 0; k < 40; k++) V.R(spread(k, 268) * V.W, hz + 1 + spread(k, 269) * V.H * 0.3, 3 + (k % 5), 1, k % 3 ? '#3f3a58' : '#e0906a');
    for (const [fx, fy] of [[0.07, 0.62], [0.93, 0.6], [0.13, 0.53]]) { const x = V.W * fx, y = V.H * fy; glow(V, x, y, 9 * s, 5 * s, AMBER, 0.5, 4); V.R(x, y, 2, 2, '#ffe9a8'); } // three lamps, a long way down
    const dy = hz + V.H * 0.12; // the deck, running away from us
    for (let y = Math.round(dy); y < V.H; y++) { const f = (y - dy) / (V.H - dy), w = V.W * (0.27 + f * 0.36); V.R(vx - w, y, 2 * w, 1, mix('#4d5872', '#6a7690', f)); V.R(vx - w, y, 2, 1, '#c3ccdb'); V.R(vx + w - 2, y, 2, 1, '#2a3046'); }
    for (let k = 0; k < 8; k++) { const f = (k / 8) ** 1.7, y = dy + f * (V.H - dy), w = V.W * (0.27 + f * 0.36); V.R(vx - w + 2, y, 2 * w - 4, 1, '#38415a'); V.R(vx - w + 2, y + 1, 2 * w - 4, 1, '#8592ac'); }
    for (const k of [-0.42, -0.14, 0.14, 0.42]) wire(V, vx + k * V.W * 0.54, dy, vx + k * V.W * 1.26, V.H, '#38415a');
    for (const side of [-1, 1]) for (let y = Math.round(dy); y < V.H; y++) { // a belt down each side, still running
      const f = (y - dy) / (V.H - dy), a = vx + side * V.W * (0.16 + f * 0.25), w = V.W * (0.028 + f * 0.05); V.R(a - w, y, 2 * w, 1, '#1a1e2e'); V.R(a - w, y, 1, 1, GOLD); V.R(a + w - 1, y, 1, 1, GOLD); if ((Math.floor(Math.sqrt(f) * 40) + run * (side > 0 ? 1 : 39)) % 5 === 0) V.R(a - w + 2, y, 2 * w - 4, 1, '#ff9a4d');
    }
    for (const [side, h] of [[-1, 0.62], [1, 0.56]]) { // two cranes
      const x = vx + side * V.W * 0.3, y = dy + V.H * 0.1; V.R(x - 4 * s, y - V.H * h, 8 * s, V.H * h, '#0e101c'); V.R(x - 3 * s, y - V.H * h, 6 * s, V.H * h, '#7a5e2c'); V.R(x - 3 * s, y - V.H * h, 2, V.H * h, '#c9a040'); for (let j = 0; j < V.H * h; j += 5) V.R(x - 3 * s, y - j, 6 * s, 1, '#3a2e1c');
      const jy = y - V.H * h, ex = x - side * V.W * 0.2; wire(V, x, jy, ex, jy + 5 * s, '#0e101c', 4); wire(V, x, jy + 1, ex, jy + 6 * s, '#c9a040', 1); V.R(x - 7 * s, jy - 3 * s, 14 * s, 5 * s, '#0e101c'); V.R(x - 6 * s, jy - 2 * s, 12 * s, 2, '#5c6f8f'); wire(V, ex, jy + 7 * s, ex, jy + V.H * 0.14, '#8794ab'); V.R(ex - 2, jy + V.H * 0.14, 4, 3, '#c9a040');
    }
    for (const [fx, fy, w] of [[-0.2, 0.86, 13], [0.235, 0.83, 11], [-0.15, 0.74, 8]]) { const x = vx + fx * V.W, y = V.H * fy, q = w * s; V.R(x - 1, y - q - 1, q * 1.3 + 2, q + 2, '#0e101c'); V.R(x, y - q, q * 1.3, q, '#8a6038'); V.R(x, y - q, q * 1.3, 2, '#c08a54'); V.R(x, y - q * 0.55, q * 1.3, 1, '#4a3020'); V.R(x + q * 0.5, y - q, 2, q, '#4a3020'); } // crates
    // The Sun-Cradle: a basket of chain, and in it a flame the size of a pear.
    const cx = Math.round(vx), cy = Math.round(V.H * 0.8), r = 15 * s; for (let a = 0; a < 90; a++) { const g = (a / 90) * TAU; if (a % 6 < 4) V.R(cx + Math.cos(g) * V.W * 0.13, cy + 2 + Math.sin(g) * V.H * 0.08, 2, 1, GOLD); } // the painted ring round it
    glow(V, cx, cy - 12 * s, V.W * 0.17, V.H * 0.26, AMBER, 0.36 + 0.04 * Math.sin(t / 300), 7); V.A(0.4, () => V.E(cx, cy + 3, r * 1.3, 4 * s, '#0e101c'));
    for (const d of [-1, 1]) { wire(V, cx + d * r, cy - 16 * s, cx + d * 4, cy - 44 * s, '#0e101c', 3); wire(V, cx + d * r, cy - 16 * s, cx + d * 4, cy - 44 * s, '#c3ccdb', 1, 2); } V.R(cx - 5, cy - 46 * s, 11, 3, '#0e101c'); V.R(cx - 4, cy - 46 * s, 9, 1, '#c3ccdb');
    fire(V, cx, cy - 6 * s, 15 * s, AMBER, t); V.R(cx - 1, cy - 12 * s, 3, 4 * s, '#fff4c8');
    for (let j = 0; j <= 18 * s; j += 1) { const f = j / (18 * s), w = r * Math.sqrt(1 - (f * 0.82) ** 2), y = cy - 17 * s + j; for (let k = 0; k <= 6; k++) if ((j + k * 2) % 3) V.R(cx - w + (2 * w * k) / 6, y, 1, 1, k === 0 || k === 6 ? '#e8eef6' : '#8794ab'); if (j % Math.round(6 * s) === 0) V.R(cx - w, y, 2 * w + 1, 1, '#a3adc2'); }
    V.R(cx - 5 * s, cy + 1, 10 * s, 2, '#5c6788');
    [[-0.115, 0.92, 0.2, 1], [-0.17, 0.95, 0.21, 1], [0.12, 0.91, 0.17, -1], [0.17, 0.96, 0.22, -1], [-0.09, 0.735, 0.13, 1], [0.1, 0.735, 0.14, -1], [0.145, 0.75, 0.13, -1]].forEach(([fx, fy, h, side], k) => person(V, vx + fx * V.W, V.H * fy, V.s * 135 * h, '#ffc861', { body: k % 2 ? '#1a1428' : '#10101e', side, coat: k % 3 === 0 }));
    const ox = vx - V.W * 0.055, oy = V.H * 0.81; V.R(ox - 3 * s, oy - 9 * s, 7 * s, 8 * s, '#3a2838'); V.R(ox - 1 * s, oy - 14 * s, 4 * s, 5 * s, '#cfd8e6'); V.R(ox + 3 * s, oy - 9 * s, 1, 8 * s, '#ffc861'); V.R(ox + 2 * s, oy - 5 * s, 5 * s, 2, '#3a2838'); // and an old man with a blanket on, who said he was coming
  },
  /** Night 45: the stair under the hearthstone, all black glass and gold roots, and somebody at the bottom with their back to it. */
  hearthvein(V, t) {
    const s = V.s, hum = 0.5 + 0.5 * Math.sin(t / 1400); V.R(0, 0, V.W, V.H, '#0b0a14');
    for (let k = 0; k < 26; k++) { // the glass, in folds, as it ran and set
      const x0 = (k / 26) * V.W, w = V.W / 26 + 2, c = 0.5 - Math.abs(k / 25 - 0.52); for (let y = 0; y < V.H; y += 2) { const sway = Math.sin(y * 0.045 + k * 0.7) * 5 * s; V.R(x0 + sway, y, w, 2, k % 2 ? mix('#0d0b18', '#1d1930', c * 1.6) : mix('#120f20', '#2a2340', c * 1.6)); }
      for (let y = 0; y < V.H; y += 2) { const sway = Math.sin(y * 0.045 + k * 0.7) * 5 * s, g = (y + k * 13) % 38; if (g < 20) V.R(x0 + sway + 1, y, 1, 2, k % 3 ? '#4a4068' : '#8a6a5a'); }
    }
    glow(V, V.W * 0.27, V.H * 0.5, V.W * 0.36, V.H * 0.55, '#d9862e', 0.42 + 0.08 * hum, 9);
    const dx = Math.round(V.W * 0.735); for (let k = 0; k < 6; k++) V.A(0.24, () => V.E(dx, V.H * 0.56, V.W * (0.2 - k * 0.024), V.H * (0.36 - k * 0.04), '#05040c')); // a place the roots have not got to, as wide as a barn
    const fy = Math.round(V.H * 0.8); for (let y = fy; y < V.H; y++) { const f = (y - fy) / (V.H - fy); V.R(0, y, V.W, 1, mix('#1a1626', '#0c0a14', f)); } for (let k = 0; k < 40; k++) V.R(spread(k, 281) * V.W, fy + 1 + spread(k, 283) * (V.H - fy), 6 + (k % 9), 1, k % 3 ? '#2c2540' : '#8a5a34');
    V.A(0.5, () => V.E(dx, fy + 7 * s, V.W * 0.17, 6 * s, '#04040a'));
    // Gold roots of a pear, along the roof and down.
    const branch = (x, y, a, len, wd, seed) => { let cx = x, cy = y, g = a; for (let k = 0; k < len; k++) { g += (spread(k, seed) - 0.5) * 0.5; const nx = cx + Math.cos(g) * 5, ny = cy + Math.sin(g) * 4; V.A(0.2, () => wire(V, cx - 1, cy - 1, nx - 1, ny - 1, '#ffb347', wd + 3)); wire(V, cx, cy, nx, ny, (k + Math.floor(t / 170) + seed) % 11 ? '#d99a3a' : '#fff1b0', wd); V.R(cx, cy, 1, 1, '#ffe09a'); cx = nx; cy = ny; if (wd > 1 && k % 3 === 2) branch(cx, cy, g + (k % 2 ? 1 : -0.7), len * 0.32, 1, seed + k); } };
    branch(0, V.H * 0.06, 0.12, 25 * V.W / 240, 3, 285); branch(V.W, V.H * 0.02, Math.PI - 0.12, 15 * V.W / 240, 2, 288); branch(V.W * 0.32, 0, 1.2, 7 * s, 2, 291); branch(V.W * 0.5, 0, 1.4, 8 * s, 2, 294);
    for (let k = 0; k < 34; k++) { const x = V.W * (0.02 + spread(k, 295) * 0.6), l = V.H * (0.1 + spread(k, 296) * 0.26); for (let y = 0; y < l; y += 1) V.R(x + Math.sin(y * 0.09 + k + t / 1600) * 1.6, y, 1, 1, y % 4 ? '#a8702e' : '#ffc861'); V.R(x + Math.sin(l * 0.09 + k + t / 1600) * 1.6, l, 1, 2, '#fff1b0'); } // and down, as fine as hair, a light in every one
    const crystal = (x, y, h, lean) => { for (let j = 0; j < h; j++) { const f = j / h, w = Math.max(1, h * 0.26 * (f > 0.75 ? (1 - f) * 4 : 1)), cx = x + lean * j; V.R(cx - w / 2 - 1, y - j, w + 2, 1, '#2a1410'); V.R(cx - w / 2, y - j, w, 1, '#c9762e'); V.R(cx - w / 2, y - j, w * 0.4, 1, '#ffc861'); if (f > 0.3 && f < 0.7) V.R(cx + w * 0.1, y - j, 1, 1, '#fff1b0'); } };
    for (const [fx, h, l] of [[0.05, 34, 0.2], [0.09, 20, 0.45], [0.02, 22, -0.1], [0.97, 30, -0.25], [0.935, 17, -0.5], [0.565, 15, 0.3]]) { glow(V, V.W * fx, fy - 6 * s, 15 * s, 20 * s, AMBER, 0.2, 5); crystal(V.W * fx, fy + 5 * s, h * s, l); }
    // The stair, down from the left, and the six of them on it. Bess has the lamp, because nobody could stop her.
    const steps = 7, sw = V.W * 0.063, st = V.H * 0.055; for (let k = 0; k < steps; k++) { const x = k * sw, y = V.H * 0.52 + k * st; V.R(x, y, sw + 1, V.H - y, mix('#241d38', '#15111f', k / steps)); V.R(x, y, sw + 1, 1, '#ffc861'); V.R(x, y + 1, sw + 1, 1, '#8a5a34'); V.R(x + sw - 1, y + 1, 1, st, '#4a4068'); for (let n = 0; n < 4; n++) V.R(x + spread(n, 401 + k) * sw, y + 4 + spread(n, 403 + k) * V.H * 0.2, 1, 5, '#3a3058'); }
    const step = (k) => [(k + 0.5) * sw, V.H * 0.52 + k * st]; const [lx, ly] = step(5); glow(V, lx + 9 * s, ly - 13 * s, 26 * s, 24 * s, '#ffe0a0', 0.5);
    [[5, 0.19, true, 7], [4, 0.24, false, 0], [3, 0.235, false, 0], [2, 0.27, true, 0], [1, 0.24, false, 0], [0, 0.23, false, 0]].forEach(([k, h, coat, reach]) => { const [x, y] = step(k); person(V, x, y, V.s * 135 * h, '#ffc861', { body: ['#3a2434', '#1c2036', '#15121e', '#231c2a', '#1c3256', '#161a30'][5 - k], coat, reach: reach && Math.round(reach * s) }); });
    V.R(lx + 9 * s, ly - 17 * s, 5 * s, 7 * s, '#1a1018'); V.R(lx + 10 * s, ly - 16 * s, 3 * s, 5 * s, '#fff1b0');
    // It is tall, and the coat is so thin that you can see the wall through it. A ring of dark turns round its head. It is looking up at the roots.
    const H = V.H * 0.36, by = fy + 5 * s, ty = by - H; V.A(0.62, () => { for (let j = 0; j < H * 0.78; j++) { const w = (4.5 + j / H * 5 + Math.sin(j * 0.5 + t / 900) * 0.5) * s; V.R(dx - w, ty + H * 0.2 + j, 2 * w, 1, '#4a4660'); V.R(dx - w, ty + H * 0.2 + j, 1, 1, '#a08a90'); V.R(dx, ty + H * 0.26 + j * 0.9, 1, 1, '#2a2840'); } });
    V.R(dx - 3 * s, ty + 4 * s, 6 * s, 6 * s, '#5a546a'); V.R(dx - 3 * s, ty + 4 * s, 1, 5 * s, '#c0a49a'); V.R(dx - 3 * s, ty + 3 * s, 6 * s, 3 * s, '#3a3448'); for (let n = 0; n < 7; n++) V.R(dx + (spread(n, 407) - 0.5) * 18 * s, by - spread(n, 409) * 8 * s + Math.sin(t / 700 + n), 1, 1, '#8a8698');
    for (let k = 0; k < 40; k++) { const a = (k / 40) * TAU, x = dx + Math.cos(a) * 12 * s, y = ty + 6 * s + Math.sin(a) * 4 * s, g = (k + Math.floor(t / 130)) % 40; if (g % 13 > 2) { V.R(x - 1, y - 1, 3, 3, '#020206'); if (g % 13 === 6) V.R(x, y, 1, 1, '#ff6a4a'); else if (Math.sin(a) < 0 || k % 2) V.R(x, y - 1, 1, 1, '#6a5a80'); } }
    motes(V, 30, V.W * 0.02, V.W * 0.56, V.H * 0.1, V.H * 0.85, t, ['#ffc861', '#ffe9a8', '#c9762e'], 299);
  },
  /** Night 44: out of the top. White cloud below, the stars in the gap, the Shroud going up on both sides, and a banked red line in the east. */
  unburnt_band(V, t) {
    const s = V.s, hz = Math.round(V.H * 0.52), dk = Math.round(V.H * 0.76), east = Math.round(V.W * 0.62);
    V.R(0, 0, V.W, V.H, '#6a6f9c'); // under the wavy seams
    wash(V, ['#04050c', '#080b1a', '#0f1430', '#1b2148', '#33284e', '#5a2c3e'], 0, hz, 15);
    for (let k = 0; k < 150; k++) { const y = spread(k, 301) ** 1.4 * hz * 0.92, x = V.W * (0.16 + spread(k, 303) * 0.72); V.A(0.35 + 0.65 * Math.abs(Math.sin(t / 1100 + k * 1.7)), () => V.R(x, y, 1, 1, k % 6 ? (k % 3 ? '#a9b8e0' : WHITE) : '#ffd9b0')); if (k % 17 === 0) { V.R(x - 1, y, 3, 1, '#cfdcff'); V.R(x, y - 1, 1, 3, '#cfdcff'); V.R(x, y, 1, 1, WHITE); } }
    for (let k = 0; k < 120; k++) { const f = spread(k, 305); V.A(0.4, () => V.R(V.W * (0.3 + f * 0.42) + (spread(k, 307) - 0.5) * 26 * s, hz * (0.04 + f * 0.7) + (spread(k, 309) - 0.5) * 16 * s, 2, 1, k % 3 ? '#3a4478' : '#6a78b0')); } // the thick of them, across the gap
    for (let y = 0; y < hz; y++) for (const side of [-1, 1]) { // on either side the Shroud goes up, higher than you can put your head back, and it goes slowly round
      const f = y / hz, w = V.W * (side < 0 ? 0.235 - 0.15 * f : 0.2 - 0.17 * f) + Math.sin(y * 0.11 + side + t / 5000) * 4 * s + Math.sin(y * 0.37 + side * 2) * 1.6 * s, x = side < 0 ? 0 : V.W - w; if (w < 1) continue;
      V.R(x, y, w, 1, mix('#0b0810', '#2a141c', f)); const p = (spread(y, 311) * w + side * t / 900) % w; V.R(x + (p + w) % w, y, Math.min(7, w * 0.3), 1, y % 3 ? '#1a1220' : '#38202a'); V.R(side < 0 ? w - 1 : x, y, 2, 1, mix('#3a2a48', '#8a3a34', f));
    }
    // The band. He had thought that it would look angrier. It is only banked.
    glow(V, east + V.W * 0.12, hz - 2, V.W * 0.4, V.H * 0.12, '#b0342a', 0.55, 8); const br = 0.5 + 0.5 * Math.sin(t / 2200);
    for (let x = Math.round(V.W * 0.3); x < V.W; x++) { const f = clamp((x - V.W * 0.3) / (V.W * 0.3), 0, 1), y = hz - 6 * s + Math.sin(x * 0.03) * 1.5, h = 1 + f * 2.4 * s; V.R(x, y, 1, h, mix('#5a1c20', '#c9402a', f)); if (f > 0.5) V.R(x, y + 1, 1, 1, (x + Math.floor(t / 400)) % 7 ? mix('#e0582e', '#ff9a4d', br) : '#ffd08a'); }
    for (let k = 0; k < 5; k++) for (let x = 0; x < V.W; x += 2) { const y = hz - 2 + k * V.H * 0.05 + Math.sin(x * 0.05 + k * 2 + t / 4000) * 2.4 + Math.sin(x * 0.17 + k) * 1.4; V.R(x, y, 2, V.H * 0.1, [x > V.W * 0.45 ? '#a87a8c' : '#6a6f9c', '#8a96c4', '#aebbe0', '#cdd8f0', '#e8eefa'][k]); if (k === 0 && x > V.W * 0.4) V.R(x, y, 2, 1, '#e08a70'); } // cloud, white as new snow, to the edge of the world
    V.R(0, dk, V.W, V.H - dk, '#262b3e'); for (let y = dk; y < V.H; y += Math.max(4, Math.round(6 * s))) V.R(0, y, V.W, 1, '#3a425a'); V.R(0, dk, V.W, 1, '#c3ccdb'); V.R(0, dk + 1, V.W, 1, '#5c6788'); for (let k = 0; k < 9; k++) wire(V, V.W * (0.5 + (k - 4) * 0.1), dk, V.W * (0.5 + (k - 4) * 0.17), V.H, '#1c2032');
    for (let x = 6; x < V.W; x += Math.round(24 * s)) { V.R(x, dk - 8 * s, 2, 8 * s, '#1c2032'); V.R(x, dk - 8 * s, 1, 8 * s, '#8794ab'); } V.R(0, dk - 8 * s, V.W, 1, '#5c6788');
    // The basket, and the flame in it.
    const bx = Math.round(V.W * 0.52), by = Math.round(V.H * 0.9), r = 17 * s; glow(V, bx, by - 13 * s, V.W * 0.2, V.H * 0.28, AMBER, 0.42 + 0.04 * Math.sin(t / 320), 8);
    for (const d of [-1, 1]) { wire(V, bx + d * r, by - 18 * s, bx + d * 3, by - 64 * s, '#120c16', 3); wire(V, bx + d * r, by - 18 * s, bx + d * 3, by - 64 * s, '#d9a080', 1, 2); } wire(V, bx, by - 64 * s, bx, 0, '#0a0a14', 2); wire(V, bx, by - 64 * s, bx, 0, '#5c6788', 1, 2);
    fire(V, bx, by - 5 * s, 18 * s, AMBER, t); V.R(bx - 1, by - 13 * s, 3, 5 * s, '#fff4c8'); for (let j = 0; j <= 20 * s; j++) { const f = j / (20 * s), w = r * Math.sqrt(1 - (f * 0.82) ** 2), y = by - 19 * s + j; for (let k = 0; k <= 6; k++) if ((j + k * 2) % 3) V.R(bx - w + (2 * w * k) / 6, y, 1, 1, k ? '#a87a68' : '#ffd0a0'); if (j % Math.round(6 * s) === 0) V.R(bx - w, y, 2 * w + 1, 1, '#c99a80'); }
    // Corin, on a crate, with his blanket round him and his tea.
    const cx = Math.round(V.W * 0.33), cy = Math.round(V.H * 0.95), D = '#0d0810', q = (x, y, w, h, col) => V.R(cx + x * s, cy + y * s, w * s, h * s, col);
    V.A(0.4, () => V.E(cx + 4 * s, cy, 24 * s, 3 * s, '#0a060c'));
    q(-13, -19, 20, 19, D); q(-12, -18, 18, 17, '#7a5434'); q(-12, -18, 18, 2, '#c08a54'); q(-12, -10, 18, 1, '#4a3020'); q(-4, -18, 2, 17, '#4a3020');
    q(-10, -40, 15, 23, '#1c1826'); q(-10, -40, 2, 20, '#5a2a2c'); q(3, -39, 2, 16, '#ffb347'); q(-9, -20, 22, 8, '#1c1826'); q(-6, -20, 19, 1, '#ffb347'); q(8, -14, 6, 14, '#1c1826'); q(13, -14, 1, 12, '#ffb347'); q(8, -2, 9, 3, D); q(-10, -30, 13, 12, '#4a2f3c'); q(-10, -30, 13, 1, '#8a5058'); // coat, knees, boots, blanket
    q(-6, -53, 11, 13, D); q(-5, -52, 9, 11, '#c98f62'); q(2, -51, 2, 9, '#ffd09a'); q(-7, -54, 9, 6, '#cfd8e6'); q(-7, -50, 4, 8, '#aab2c4'); q(-2, -44, 7, 6, '#cfd8e6'); q(3, -44, 2, 5, '#ffe9c8'); q(1, -48, 2, 1, D); // white hair, white beard
    q(4, -31, 10, 4, '#1c1826'); q(4, -31, 10, 1, '#ffb347'); q(13, -35, 6, 6, D); q(14, -34, 4, 4, '#cfd8e6'); q(14, -34, 1, 4, WHITE); q(14, -34, 4, 1, '#4a2a1c'); // and his cup
    for (let k = 0; k < 3; k++) { const ph = (t / 2400 + k / 3) % 1; V.A(0.55 * (1 - ph), () => V.R(cx + (15.5 + Math.sin(ph * 6 + k) * 1.6) * s, cy - (36 + ph * 14) * s, 1, 2, '#ffe0c8')); }
    // Wren, beside him, and her arm out: there.
    const wx = Math.round(V.W * 0.685), wy = Math.round(V.H * 0.95), wh = V.s * 36; person(V, wx, wy, wh, '#ffb347', { body: '#1a1830', side: -1, coat: true }); wire(V, wx + 4 * s, wy - wh * 0.74, wx + 14 * s, wy - wh * 0.9, '#1a1830', Math.max(2, Math.round(2 * s))); wire(V, wx + 4 * s, wy - wh * 0.76, wx + 14 * s, wy - wh * 0.92, '#e0785a'); V.R(wx + 14 * s, wy - wh * 0.93, 2, 2, '#e0a878');
    for (const [fx, h, sd] of [[0.83, 0.23, -1], [0.88, 0.25, -1], [0.13, 0.24, 1]]) person(V, V.W * fx, V.H * 0.9, V.s * 135 * h, sd < 0 ? '#c9604a' : '#ffc861', { body: '#141426', side: sd });
    motes(V, 16, V.W * 0.38, V.W * 0.66, V.H * 0.35, V.H * 0.85, t, ['#ffb347', '#ffe0a0'], 321);
  },
  /** Dawn 49. Nobody living had seen the colour. The Shroud burns back both ways from the gap, and it is blue all the way up. */
  blue_sky(V, t) {
    const s = V.s, hz = Math.round(V.H * 0.64), go = clamp(num(t) / 5200, 0.12, 1), wide = go * go * (3 - 2 * go), sx = Math.round(V.W * 0.73), sy = hz - Math.round((2 + 13 * wide) * s);
    V.R(0, 0, V.W, V.H, '#1f6aa8'); // under the wavy seams
    wash(V, ['#1550c0', '#1f6bd8', '#3388ec', '#58a6f6', '#8cc8fb', '#c4e6fb', '#fff0c8'], 0, hz, 17);
    // The sun. It is not a coin. You can't look at it.
    glow(V, sx, sy, 78 * s, 58 * s, '#fff4c8', 0.5, 14); glow(V, sx, sy, 24 * s, 21 * s, WHITE, 0.6, 5);
    for (let k = 0; k < 14; k++) { const a = Math.PI + (k / 13) * Math.PI, len = (26 + (k % 3) * 14 + Math.sin(t / 900 + k) * 3) * s; for (let d = 13 * s; d < len; d += 2) V.A(0.5 * (1 - d / len), () => V.R(sx + Math.cos(a) * d * 1.25, sy + Math.sin(a) * d, 2, 1, '#fffbe6')); }
    V.E(sx, sy, 9.5 * s, 9.5 * s, '#fffbe6'); V.E(sx, sy, 8.5 * s, 8.5 * s, WHITE);
    // A thread or two of cloud, lit from under: there has not been one with a colour since 1 D.
    for (const [fx, fy, w] of [[0.52, 0.47, 34], [0.58, 0.5, 22], [0.34, 0.54, 26], [0.88, 0.44, 24], [0.45, 0.36, 18]]) { const x = V.W * fx + t / 2600, y = V.H * fy; V.E(x, y, w * s, 1.6 * s, '#eaf6ff'); V.R(x - w * 0.6 * s, y + 1.5 * s, w * 1.1 * s, 1, '#ffd9a0'); V.E(x + w * 0.2 * s, y - 1.5 * s, w * 0.45 * s, 1.5 * s, WHITE); }
    // The Shroud on both sides of the gap: a black ceiling, dull red below, its edge alight. It draws back as it burns.
    const edge = (y, side) => { const f = clamp(y / hz, 0, 1), shut = side < 0 ? 0.55 : 0.6, last = side < 0 ? 0.27 - 0.33 * f ** 1.25 : 0.86 + 0.24 * f ** 1.3; return V.W * (shut + (last - shut) * wide) + Math.sin(y * 0.16 + side + t / 2600) * 3.2 * s + Math.sin(y * 0.47 + side * 3) * 1.8 * s + (spread(Math.floor(y / 2), 331 + side) - 0.5) * 4 * s; };
    for (let y = 0; y < hz; y++) {
      const f = y / hz, l = Math.round(edge(y, -1)), r = Math.round(edge(y, 1)), dark = mix('#120d18', '#3a1a20', f ** 1.5), warm = mix('#2a1620', '#6e2a24', f);
      if (l > 0) { V.R(0, y, l, 1, dark); for (let k = 0; k < 3; k++) { const x = spread(y, 335 + k) * l * 0.9; V.R(x, y, Math.max(1, Math.min(5 + spread(y, 339 + k) * 16, l - 9 - x)), 1, k ? warm : '#0a0810'); } }
      if (r < V.W) { V.R(r, y, V.W - r, 1, dark); for (let k = 0; k < 2; k++) V.R(r + 6 + spread(y, 343 + k) * (V.W - r), y, 4 + spread(y, 345 + k) * 10, 1, k ? warm : '#0a0810'); }
      for (const [x, d] of [[l, -1], [r, 1]]) if (x > -8 && x < V.W + 8) { const fl = 1 + Math.round(1.2 + 1.2 * Math.sin(y * 0.8 + t / 110 + d)); V.R(d < 0 ? x - 9 : x + 5, y, 5, 1, '#5a1f1c'); V.R(d < 0 ? x - 5 : x + 2, y, 4, 1, '#c9482a'); V.R(d < 0 ? x - 3 : x, y, 4, 1, AMBER); V.R(d < 0 ? x : x - fl, y, fl, 1, '#fff1b0'); }
    }
    // It comes away in flakes as large as fields, and they burn as they fall, and nothing of them gets to the ground.
    for (let k = 0; k < 17; k++) {
      const ph = (t / (7600 + (k % 5) * 1300) + spread(k, 351)) % 1, side = k % 2 ? 1 : -1, y = V.H * (0.03 + ph * 0.52), x = edge(y * 0.8, side) - side * (6 + spread(k, 353) * 30 + ph * 14) * s, w = (6 + spread(k, 355) * 20) * s * (1 - ph) ** 0.7, h = w * 0.5, sl = Math.sin(t / 1100 + k * 2) * 0.9;
      if (w < 3) { V.R(x, y, 1, 1, GOLD); continue; }
      for (let j = 0; j < h; j++) { // a torn piece with corners, alight along the side the fire has come from
        const f = j / h, a0 = x + (Math.abs(f - 0.35 - spread(k, 357) * 0.3) - 0.5) * w * 0.8 + (j - h / 2) * sl + spread(j, 358 + k) * 2, ww = Math.max(2, w * (0.95 - Math.abs(f - spread(k, 359)) * 0.75));
        V.R(a0, y + j, ww, 1, f < 0.5 ? '#17101a' : '#3a161c'); const lit3 = side > 0 ? a0 : a0 + ww - 2; V.R(lit3, y + j, 2, 1, AMBER); V.R(side > 0 ? a0 - 1 : a0 + ww, y + j, 1, 1, '#fff1b0'); if (j >= h - 1) { V.R(a0, y + j, ww, 1, '#ff7a3a'); V.R(a0 + 1, y + j + 1, Math.max(1, ww - 2), 1, '#ffd98a'); }
      }
      for (let n = 1; n < 4; n++) V.A(0.6 - n * 0.15, () => V.R(x + Math.sin(k + n) * w * 0.4, y - n * 3, 1, 1, n % 2 ? AMBER : '#ff7a3a'));
    }
    const vx = V.W * 0.47, vy = V.H * (0.2 - 0.02 * wide) + Math.sin(t / 1800); // a black speck, very high up: the Provident, with one chair on her
    V.R(vx - 6 * s, vy, 12 * s, 1, '#10204a'); V.R(vx - 5 * s, vy + 1, 3 * s, 1, '#10204a'); V.R(vx, vy + 1, 4 * s, 1, '#10204a'); V.R(vx - 4 * s, vy - 2 * s, 2 * s, 2 * s, '#10204a'); V.R(vx + 2 * s, vy + 2, 1, 1, '#10204a');
    // The Greywater, which is not grey.
    wash(V, ['#ffe9b0', '#6cc0dc', '#2f8cc4', '#1f6aa8'], hz, V.H * 0.76, 7);
    for (let k = 0; k < 70; k++) V.R((spread(k, 361) * V.W + Math.sin(t / 700 + k) * 3), hz + 1 + spread(k, 363) * V.H * 0.12, 3 + (k % 5), 1, k % 3 ? '#8cd4ec' : '#dff6ff'); for (let j = 0; j < V.H * 0.12; j++) { const w = (3 + j * 0.55 + Math.sin(j * 1.7 + t / 260) * 3) * s * wide; V.R(sx - w, hz + j, 2 * w, 1, j % 2 ? '#fff4c8' : WHITE); }
    // The Slagfields. The light has an edge, and what it touches has a colour.
    const ex = V.W * (0.98 - 0.86 * wide), ground = (x) => V.H * (0.755 + 0.018 * Math.sin(x * 0.045) + 0.01 * Math.sin(x * 0.13 + 2));
    for (let x = 0; x < V.W; x++) { const g = Math.round(ground(x)), on = x > ex; V.R(x, g, 1, V.H - g, on ? mix('#9a7a50', '#6f8a48', 0.5 + 0.5 * Math.sin(x * 0.07)) : '#3a3648'); V.R(x, g, 1, 2, on ? '#ffe09a' : '#55506a'); V.R(x, g + 2, 1, 3 * s, on ? (Math.floor(x / 3) % 3 ? '#7dbb55' : '#a6d86a') : '#484358'); }
    for (let k = 0; k < 260; k++) { const x = spread(k, 365) * V.W, f = spread(k, 367), y = ground(x) + 5 * s + f * V.H * 0.2, slope = ex + f * 26 * s, on = x > slope; V.R(x, y, 2 + (k % 5), 1, on ? ['#c98a5a', '#7dbb55', '#b0604a', '#e0b070', '#5f9a55', '#6a7ab8'][k % 6] : k % 2 ? '#48435a' : '#2f2c3c'); }
    for (let j = 0; j < V.H * 0.24; j++) { const x = ex + j * 1.1, y = ground(ex) + j; if (y < V.H) { V.A(0.35, () => V.R(x, y, 4, 1, '#fff1b0')); } }
    // The Tide has turned round with its blind faces up. The light goes over, and there is a glint where each one was.
    for (let k = 0; k < 34; k++) { const x = V.W * (0.02 + spread(k, 371) * 0.96), y = ground(x) + (2 + spread(k, 373) * 13) * s, h = (6 + spread(k, 375) * 4) * s; if (x < ex + 6) ashling(V, x, y, h, '#25222f', '#6a6480'); else { const ph = (t / 2600 + spread(k, 377)) % 1; V.A(1 - ph, () => { const gy = y - h * 0.6 - ph * 12 * s; V.R(x - 2, gy, 5, 1, '#fff8dc'); V.R(x, gy - 2, 1, 5, '#fff8dc'); V.R(x, gy, 1, 1, WHITE); }); } }
    // The Rise: everyone who is alive, in a wide ring round the stone, their hands behind them like children in a shop.
    const top = (x) => V.H * (0.87 + 0.07 * ((x / V.W - 0.4) / 0.6) ** 2); for (let x = 0; x < V.W; x++) { const y = Math.round(top(x) + spread(Math.floor(x / 3), 381)); V.R(x, y, 1, V.H - y + 1, '#33532f'); V.R(x, y, 1, 1, '#ffe9a0'); V.R(x, y + 1, 1, 2, x % 3 ? '#6aa24a' : '#a6d86a'); if (x % 4 === 0) V.R(x, y + 4 + spread(x, 383) * V.H * 0.08, 2, 1, x % 8 ? '#4f7a3a' : '#25402a'); }
    const px = Math.round(V.W * 0.2); pearTree(V, px, top(px) + 2, 46 * s, t);
    const fx = Math.round(V.W * 0.36); V.R(fx - 8 * s, top(fx) - 5 * s, 16 * s, 6 * s, '#1c1624'); V.R(fx - 7 * s, top(fx) - 5 * s, 14 * s, 1, '#ffd98a'); fire(V, fx, top(fx) - 4 * s, 13 * s, AMBER, t); fire(V, fx - 3 * s, top(fx) - 4 * s, 7 * s, HOT, t, 2);
    [[0.045, 19], [0.1, 23], [0.285, 16], [0.45, 24], [0.495, 20], [0.54, 25], [0.61, 17], [0.655, 22], [0.71, 24], [0.79, 20], [0.835, 23], [0.9, 18], [0.955, 24]].forEach(([x, h], k) => {
      const X = Math.round(V.W * x), Y = Math.round(top(X) + 3 + (k % 3)), H = Math.round(h * s), w = Math.max(3, Math.round(H * 0.25)), x0 = X - Math.floor(w / 2), body = ['#4a3350', '#2f3a5c', '#33503f', '#5c3a34'][k % 4], ink = '#17121e'; // from behind, heads back
      const sh = Y - Math.round(H * 0.77), hip = Y - Math.round(H * 0.36), coat = k % 3 === 0 ? Math.round(H * 0.16) : 1, hd = Math.max(2, Math.round(H * 0.17));
      V.R(x0 - 1, sh, w + 2, hip - sh + coat, ink); V.R(x0, sh, w, hip - sh + coat - 1, body); V.R(x0, hip, w * 0.4, Y - hip, ink); V.R(x0 + w * 0.6, hip, w * 0.42, Y - hip, ink); // coat and two legs
      wire(V, x0, sh + 2, X - 1, hip - 2, ink); wire(V, x0 + w - 1, sh + 2, X, hip - 2, ink); V.R(X - 1, hip - 2, 2, 1, '#e0a878'); // arms back, one hand in the other
      V.R(x0 + w, sh, 1, H * 0.5, '#ffe9a8'); V.R(x0 + w - 1, hip + 1, 1, H * 0.28, '#b88a5a');
      V.R(X - hd / 2, Y - H - 1, hd, hd + 2, ink); V.R(X - hd / 2 - 1, Y - H, 1, hd, ink); V.R(X - hd / 2, Y - H, hd, hd, ['#6b4428', '#cfd8e6', '#3a2622', '#a8562e', '#d0a860'][k % 5]); V.R(X + hd / 2 - 1, Y - H, 1, hd, '#ffe0b0');
    });
    if (wide < 1) { V.A(0.35 * (1 - wide), () => V.R(0, 0, V.W, V.H, '#2a0c12')); V.A(0.5 * (1 - wide), () => V.R(0, hz, V.W, V.H - hz, '#1a1020')); } // it comes up out of the red
    motes(V, 26, 0, V.W, V.H * 0.3, V.H * 0.9, t, ['#fff8dc', GOLD, AMBER], 391);
  },
  /** Any other scene: the island at dusk, three small fires on it. */
  dusk(V, t) {
    const hz = Math.round(V.H * 0.66);
    sky(V, ['#141a33', '#2a2a55', '#5a3a6e', '#8a5a7a'], hz);
    stars(V, hz * 0.6, t, 30); shroud(V, Math.round(V.H * 0.12));
    V.R(0, hz, V.W, V.H - hz, '#101a33');
    for (let y = hz + 2; y < V.H; y += 3) V.R(0, y, V.W, 1, '#16264a');
    V.E(V.W / 2, hz + 1, V.W * 0.36, V.H * 0.07, VOID);
    [[0.5, AMBER], [0.66, AZURE], [0.34, JADE]].forEach(([fx, col], k) => { const x = Math.round(V.W * fx), y = hz - Math.round(V.H * (k ? 0.03 : 0.06)); V.A(0.3, () => V.E(x, y - 3, 5, 5, col)); fire(V, x, y, 6, col, t, k * 2); });
  },
};
/** A film or a night that has no plate of its own borrows one. */
const SCENE_ALIASES = { sundering: 'hearthwell', nightfall: 'blood_moon', 'last-ember': 'blood_moon' };
export const CUTSCENE_SCENES = Object.keys(SCENES);
/** Book II's plates: a cutscene whose id is one of these is shown with its picture, not over the match. */
export const THAW_SCENES = ['pear_bloom', 'barge_descent', 'lockers', 'three_lamps', 'sunk_marches', 'barge_deck', 'hearthvein', 'unburnt_band', 'blue_sky'];

/**
 * Paint a scene plate over w by h of a context, from its top left corner. sceneId: one of CUTSCENE_SCENES ('crossing',
 * 'greenstep', 'hearthwell', 'citadel', 'blood_moon', and Book II's THAW_SCENES; a film's id works where it has a plate);
 * any other gives 'dusk'. t: a clock in ms; in 'blue_sky' it counts from the start of the scene, as the sky opens with it. Returns the id of the scene it drew.
 */
export function drawCutsceneBackdrop(ctx, sceneId, w, h, t = 0) {
  if (!ctx) return null;
  const id = own(SCENES, sceneId) ? sceneId : own(SCENE_ALIASES, sceneId) ?? 'dusk';
  SCENES[id](stage(ctx, num(w) > 0 ? w : 320, num(h) > 0 ? h : 180), num(t));
  return id;
}

// ================================================================================================== the kit

/** The campaign's painters for one canvas, in the shape createArt spreads into its kit. Positions are art pixels. */
export function createCampaignArt(ctx) {
  return {
    /** The chain cradle. c: `campaign.cradle` with x, y as art pixels on the canvas. See drawCradle. */
    cradle: (c, t) => drawCradle(ctx, c, t),
    /** An objective beacon. b: one of `campaign.beacons` with x, y as art pixels on the canvas. See drawBeacon. */
    beacon: (b, t) => drawBeacon(ctx, b, t),
    /** A speaker's portrait, `size` across, its top left corner at (x, y). See drawPortrait. */
    portrait: (speakerId, x, y, size, opts) => drawPortrait(ctx, speakerId, x, y, size, opts),
    /** The Island War Table over w by h of the canvas. See drawIslandWarTable; hitTestWarTable reads the same layout. */
    warTable: (w, h, state, now) => drawIslandWarTable(ctx, w, h, state, now),
    /** A scene plate over w by h of the canvas. See drawCutsceneBackdrop. */
    cutsceneBackdrop: (sceneId, w, h, t) => drawCutsceneBackdrop(ctx, sceneId, w, h, t),
  };
}

/** Add the campaign's painters to a kit made elsewhere, drawing on ctx. Returns the kit. */
export function attachCampaignArt(kit, ctx) {
  return Object.assign(kit, createCampaignArt(ctx));
}
