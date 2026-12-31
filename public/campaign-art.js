// The campaign's pixel art, drawn in code like the rest of Emberhold: a portrait for every speaker of the story, the
// Emberhold Island War Table (the mission map), the chain cradle and the objective beacons of a mission, and the scene
// plates behind a chapter card.
//
// Nothing here touches the DOM. Every painter takes a 2D context and uses only fillStyle, fillRect and globalAlpha,
// so Node can run all of it against a stand-in canvas, and a portrait is worked out as plain data (portraitPixels)
// before a single rectangle is filled. art.js spreads createCampaignArt's painters into its own kit, as it does
// art-extra.js's: cradle(c, t), beacon(b, t), portrait(speakerId, x, y, size, opts) and warTable(w, h, state, now).
import { SPEAKERS, ISLAND_REGIONS } from './campaign-lore.js';
import { CAMPAIGN_MISSIONS, TRAVELER_TALES, getMission } from './campaign.js';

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
  provident: { faction: 'compact', draw(g, f) { // no face: a wheelhouse window with the lamp left on, a grille, a slip coming out of the printer, and the rail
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

const PLACE_REGION = { rise: 'brazier_rise', point: 'breakwater_point', greenstep: 'greenstep', well: 'hearthwell' };
const REGION_FLAME = { brazier_rise: AMBER, breakwater_point: AZURE, greenstep: JADE, hearthwell: GOLD, travelers_dock: '#d9b24a' };
const MEDAL_COL = { bronze: BRONZE, silver: SILVER, gold: GOLD }, MEDAL_STARS = { bronze: 1, silver: 2, gold: 3 };
const TERRACES = ['#2f5d3a', '#3f7a4a', '#5f9a55', '#7dbb55'];

function tableMissions(state) {
  const given = Array.isArray(state?.missions) ? state.missions : [...CAMPAIGN_MISSIONS, ...TRAVELER_TALES].map((m) => ({ id: m.id }));
  const seen = new Set(), list = [];
  for (const m of given) {
    if (!m || typeof m.id !== 'string' || seen.has(m.id)) continue;
    seen.add(m.id);
    const rec = getMission(m.id), medal = own(MEDAL_STARS, m.medal) ? m.medal : 'none';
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
  const centre = at(0.5, 0.5), regions = {};
  for (const r of Object.values(ISLAND_REGIONS)) regions[r.id] = { id: r.id, name: r.name, ...at(r.nx, r.ny), r: Math.round(S * 0.06) };
  const pier = regions.travelers_dock, dock = { id: 'travelers_dock', x: pier.x - Math.round(S * 0.04), y: Math.round(oy + S * 0.895), w: Math.round(S * 0.08), h: Math.round(S * 0.085) };
  const groups = new Map();
  for (const m of tableMissions(state)) {
    const key = m.tale ? 'travelers_dock' : own(PLACE_REGION, m.place) ?? 'hearthwell';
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
      pins.push({ ...m, region: key, x: Math.round(node.x + dx * out - dy * across * gap), y: Math.round(node.y + dy * out + dx * across * gap) });
    });
  }
  return { w: W, h: H, S, u: Math.max(1, Math.round(S / 240)), centre, R: Math.round(S * 0.4), regions, dock, pins, pinR: Math.max(3, Math.round(S * 0.017)) };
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

/**
 * Paint the Emberhold Island War Table over the whole of a canvas w by h. state: see the note above. now: a clock in
 * ms, for the surf, the flames and the active pin. Returns the layout it drew by (warTableLayout).
 */
export function drawIslandWarTable(ctx, w, h, state, now = 0) {
  if (!ctx) return null;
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

  // The Travelers' dock on the south edge: a jetty, a lantern and the skiffs.
  const k = L.dock, shut = state?.dock?.locked === true, lamp = hot('dock', 'travelers_dock');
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

  // The mission pins, the hovered one last so that it is on top.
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
  return L;
}

// ================================================================================================== in a mission

/**
 * The chain cradle: the whole Ember, burning, slung in an iron basket on two wheels, a chain to each of four bearers.
 * c is the snapshot's `campaign.cradle` with x and y as art pixels on the canvas (its foot), as every painter takes
 * them: { x, y, hp, max, progress, carriers }. Round it go the ring a hero carries from (gold and turning while it is
 * carried), its health and a pip for each of five bearers.
 */
export function drawCradle(ctx, c, t = 0) {
  if (!ctx || !c) return;
  const P = pen(ctx), x = Math.round(num(c.x)), y = Math.round(num(c.y)), frac = c.max > 0 ? clamp(num(c.hp) / c.max, 0, 1) : 1;
  const carried = num(c.carriers) > 0, beat = 0.5 + 0.5 * Math.sin(t / 240);
  P.A(carried ? 0.9 : 0.4, () => P.ring(x, y - 4, CRADLE_REACH * PX, carried ? GOLD : STEEL, { gap: carried ? 3 : 5, a0: carried ? t / 900 : 0, thick: carried ? 2 : 1 }));
  P.A(0.1 + 0.05 * beat, () => P.E(x, y - 14, 26, 20, AMBER));
  P.A(0.16, () => P.E(x, y - 14, 15, 12, GOLD));
  P.A(0.3, () => P.E(x, y + 1, 16, 4, '#141a33'));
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
  if (frac < 0.35 && Math.floor(t / 160) % 2) P.A(0.45, () => P.E(x, y - 12, 15, 11, ALARM)); // failing: it flashes red
  meter(P, x - 14, y - 44, 28, frac, frac > 0.6 ? GOOD : frac > 0.3 ? GOLD : ALARM);
  for (let k = 0; k < 5; k++) { P.R(x - 10 + k * 4, y - 39, 3, 3, OUTLINE); P.R(x - 9 + k * 4, y - 38, 1, 1, k < num(c.carriers) ? GOLD : '#343b55'); }
}

/**
 * An objective beacon. b is one of the snapshot's `campaign.beacons` with x and y as art pixels on the canvas (its
 * foot): { x, y, label, kind, done, prog, r }. Unlit, its ring pulses and a mark bobs over it; while a hero lights it
 * (prog 0 to 1) the ring fills; lit, it burns. kind 'lamp' is a lamp on a post, 'bell' a bell in a frame, any other a
 * brazier.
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
  const light = done ? GOLD : '#343b55';
  if (b.kind === 'lamp') {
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
    const top = y - 34 + Math.round(Math.sin(t / 220) * 1.5);
    P.R(x - 3, top - 1, 7, 5, OUTLINE); P.R(x - 2, top, 5, 1, ICE); P.R(x - 1, top + 1, 3, 1, ICE); P.R(x, top + 2, 1, 1, ICE);
    if (prog > 0) meter(P, x - 10, y + 5, 20, prog, GOLD, 2);
  }
  if (typeof b.label === 'string' && b.label) P.text(x, y + (prog > 0 && !done ? 11 : 6), b.label.slice(0, 24), done ? GOLD : WHITE);
}

const TYRANTS = ['colossus', 'matriarch', 'sovereign', 'leviathan', 'void_weaver'];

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
    if (!b.done) targets.push({ id: b.id, x: X(b.x), y: Y(b.y), col: ICE, label: b.kind === 'bell' ? 'BELL' : b.kind === 'lamp' ? 'LAMP' : 'BEACON' });
  }
  const k = c.cradle;
  if (k && Number.isFinite(k.x) && Number.isFinite(k.y)) {
    art.cradle?.({ ...k, x: X(k.x), y: Y(k.y) }, t);
    drew.push({ kind: 'cradle', id: 'cradle' });
    targets.unshift({ id: 'cradle', x: X(k.x), y: Y(k.y), col: GOLD, label: 'CRADLE' });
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
    art.portrait?.(boss.type, Math.round(w / 2) - 100, top - 3, 32, { tone: 'fierce', t });
    art.popText?.(w / 2 + 10, top + 4, who.name, GOLD, true);
    art.popText?.(w / 2 + 10, top + 18, who.title, DIM);
    drew.push({ kind: 'boss', id: boss.type });
  }
  return drew;
}

// ================================================================================================== scene plates
//
// The picture behind a chapter card, or in place of a film that is not there: five scenes in big square pixels, each
// moving a little with t.

/** A canvas of W by H scene pixels, each `u` device pixels across. */
function stage(ctx, w, h) {
  const u = Math.max(1, Math.floor(Math.min(w, h) / 96)), W = Math.ceil(w / u), H = Math.ceil(h / u);
  const V = {
    u, W, H,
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

/**
 * Paint a scene plate over w by h of a context, from its top left corner. sceneId: one of CUTSCENE_SCENES ('crossing',
 * 'greenstep', 'hearthwell', 'citadel', 'blood_moon'; a film's id works where it has a plate); any other gives 'dusk'.
 * t: a clock in ms. Returns the id of the scene it drew.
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
