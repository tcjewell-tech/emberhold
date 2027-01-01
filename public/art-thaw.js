// The Thaw's pixel art, drawn in code like the rest: Loom, Vesper and Kestrel, the Thaw aspects of the first five heroes, three
// AI specialists and two bosses, eight Relic icons and the four Trio crests, the Arc Beacon, the Hearth Lamp and the Scrap Press,
// and the new statuses, zones, shrines and bursts. art.js hands over its colours and primitives once (bindThawArt) and
// spreads createThawArt's painters into its own, as it does with art-extra.js, so all of them share one palette and one cache.
import { TEAMS, clamp } from './sim.js';
import * as sim from './sim.js'; // for tables that may not hold the Thaw's rows yet

let INK, STEEL, SKIN, GOLD, ALARM, GOOD, ICE, HOT, VIOLET, WHITE, EMERALD, MAGENTA, PX, lit, mix, hash, sprite, newCanvas, pen, scatterX, scatterY, wrap;
/** art.js hands over its colours and drawing primitives as it loads. Nothing here may run before this. */
export function bindThawArt(kit) {
  ({ INK, STEEL, SKIN, GOLD, ALARM, GOOD, ICE, HOT, VIOLET, WHITE, EMERALD, MAGENTA, PX, lit, mix, hash, sprite, newCanvas, pen, scatterX, scatterY, wrap } = kit);
}

const TAU = Math.PI * 2;
// The Thaw's own colours. None is a HUD token: those come from art.js.
const TEAL = '#2f7d86', DEEP = '#1d4a5c', FOAM = '#e6fbff', AQUA = '#4fc3d9', BRASS = '#c99a3f', COPPER = '#b07a48', BRONZE = '#9c6b3c', IRON = '#4b536e';
const BARK = '#6b4428', MOSS = '#5f8f4a', LEAF = '#7dbb55', PETAL = '#fff1f4', BLUSH = '#ffb9cd', BONE = '#e3d9b0', PALE = '#fff4b8', AMBER = '#ffb03a', LAVA = '#ff6a2a';
const ASH = '#6b6470', SOOT = '#2f2a3a', OBSID = '#231c33', SLAG = '#5a4a4c', CRIMSON = '#b3263a', STONE = '#8c8f9e', LINEN = '#efe6d0', LILAC = '#ecd0ff';

const rows = (s, y, col, spans) => spans.forEach(([x, w], j) => s.R(x, y + j, w, 1, col)); // one [x, width] for each row down from y
/** A line of w by w dots from (x0, y0) to (x1, y1), on any pen. */
const line = (s, x0, y0, x1, y1, col, w = 1) => {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) s.R(x0 + ((x1 - x0) * i) / n - (w - 1) / 2, y0 + ((y1 - y0) * i) / n - (w - 1) / 2, w, w, col);
};
/** A pear blossom centred on (x, y): five art pixels across, or three when small. */
const flower = (s, x, y, big = false) => {
  if (big) { s.R(x - 2, y - 1, 5, 3, BLUSH); s.R(x - 1, y - 2, 3, 5, BLUSH); s.R(x - 1, y - 2, 2, 2, PETAL); s.R(x - 2, y, 2, 1, PETAL); s.R(x + 1, y - 1, 1, 1, PETAL); s.R(x, y + 1, 1, 1, PETAL); }
  else { s.R(x - 1, y, 3, 1, PETAL); s.R(x, y - 1, 1, 3, PETAL); s.R(x + 1, y, 1, 1, BLUSH); s.R(x, y + 1, 1, 1, BLUSH); }
  s.R(x, y, 1, 1, GOLD);
};
/** Every other pixel of a w by h box: the 16-bit way to shade between two colours. */
const dither = (s, x, y, w, h, col) => { for (let j = 0; j < h; j++) for (let i = j % 2; i < w; i += 2) s.R(x + i, y + j, 1, 1, col); };

// ------------------------------------------------------------------------------------------------ the Relics' icons

/** The eight Relics of the Thaw, each 16 x 16 with a pixel free all round for the outline. */
export const THAW_RELIC_ICONS = {
  pyre_brand(s) { // a branding iron, its ring white hot and flame licking off it
    for (let i = 0; i < 7; i++) { s.R(2 + i, 13 - i, 2, 2, IRON); s.R(2 + i, 13 - i, 1, 1, lit(STEEL, 0.3)); }
    s.R(1, 13, 3, 2, BARK); s.R(2, 12, 2, 1, lit(BARK, 0.35));
    s.E(10, 6.5, 4.4, 4.4, LAVA); s.E(10, 6.5, 3.2, 3.2, GOLD); s.E(10, 6.5, 1.8, 1.8, '#5a2a22'); s.R(9, 6, 2, 1, HOT); s.R(7, 4, 2, 1, PALE); s.R(6, 5, 1, 2, PALE);
    rows(s, 1, LAVA, [[11, 1], [10, 2], [10, 3]]); s.R(11, 2, 1, 2, GOLD); s.R(13, 2, 1, 2, HOT); s.R(7, 1, 1, 2, HOT); s.R(14, 5, 1, 1, GOLD);
  },
  graft_sap(s) { // two cuttings bound into one with linen, a leaf at the head, amber sap running from the join
    for (let i = 0; i < 12; i++) { s.R(3 + Math.round(i * 0.55), 14 - i, 3, 1, BARK); s.R(3 + Math.round(i * 0.55), 14 - i, 1, 1, lit(BARK, 0.35)); }
    rows(s, 7, LINEN, [[5, 5], [5, 5], [5, 5], [4, 5]]); s.R(5, 8, 5, 1, lit(LINEN, -0.35)); s.R(4, 10, 5, 1, lit(LINEN, -0.35));
    rows(s, 1, LEAF, [[11, 3], [10, 4], [10, 4], [10, 3]]); line(s, 10, 4, 13, 1, lit(LEAF, 0.5)); rows(s, 3, MOSS, [[4, 3], [4, 4], [5, 3]]); s.R(5, 4, 1, 1, lit(MOSS, 0.5));
    s.R(11, 8, 1, 2, AMBER); s.R(10, 10, 3, 3, AMBER); s.R(11, 13, 1, 1, lit(AMBER, -0.3)); s.R(10, 10, 1, 2, PALE); s.R(12, 12, 1, 1, lit(AMBER, -0.3));
  },
  tidestone(s) { // a sea-worn stone with a breaking wave cut into it
    s.ball(7.5, 8, 6.2, 5.6, TEAL); dither(s, 9, 10, 4, 3, DEEP);
    rows(s, 5, AQUA, [[6, 4], [5, 6], [4, 3], [4, 2], [4, 3], [5, 7]]); s.R(9, 7, 2, 1, AQUA); s.R(8, 8, 2, 1, AQUA);
    s.R(6, 5, 4, 1, FOAM); s.R(5, 6, 1, 1, FOAM); s.R(10, 6, 1, 2, FOAM); s.R(4, 7, 1, 2, FOAM); s.R(6, 11, 5, 1, lit(AQUA, 0.5));
    s.R(4, 4, 2, 1, WHITE); s.R(13, 3, 1, 2, ICE); s.R(2, 13, 2, 1, ICE); s.R(12, 14, 2, 1, ICE);
  },
  barge_anchor(s) { // an iron anchor on a brass ring
    s.E(7.5, 3, 2.4, 2.4, BRASS); s.R(7, 2, 2, 2, INK); s.R(6, 1, 2, 1, PALE);
    s.R(7, 5, 2, 9, STEEL); s.R(7, 5, 1, 9, lit(STEEL, 0.5)); s.R(4, 6, 8, 2, BRASS); s.R(4, 6, 8, 1, lit(BRASS, 0.45));
    rows(s, 9, STEEL, [[1, 3], [1, 3], [2, 3], [3, 4], [4, 8], [6, 4]]); rows(s, 9, lit(STEEL, -0.35), [[12, 3], [12, 3], [11, 3], [9, 4]]);
    s.R(1, 9, 1, 2, WHITE); s.R(2, 8, 1, 1, STEEL); s.R(13, 8, 1, 1, lit(STEEL, -0.2)); s.R(4, 13, 3, 1, lit(STEEL, 0.35));
  },
  shatter_lens(s) { // a gunner's glass, starred by a hit, two splinters flying off it
    for (let i = 0; i < 4; i++) { s.R(2 + i, 13 - i, 2, 2, BARK); s.R(2 + i, 13 - i, 1, 1, lit(BARK, 0.4)); }
    s.E(8.5, 6.5, 5, 5, BRASS); s.E(8, 6, 4.8, 4.8, lit(BRASS, 0.4)); s.E(8.5, 6.5, 4, 4, '#5fa8cf'); s.E(7.8, 5.8, 3, 3, ICE);
    line(s, 9, 6, 6, 3, INK); line(s, 9, 6, 12, 5, INK); line(s, 9, 6, 8, 10, INK); line(s, 9, 6, 5, 7, WHITE); line(s, 9, 6, 11, 9, WHITE); s.R(9, 6, 1, 1, ALARM); s.R(6, 4, 1, 2, WHITE);
    s.R(13, 10, 2, 1, ICE); s.R(13, 11, 1, 2, WHITE); s.R(10, 13, 2, 1, ICE); s.R(10, 12, 1, 1, WHITE);
  },
  echo_chime(s) { // a bronze bell, and its note going out on both sides
    s.R(7, 1, 2, 2, BRASS); rows(s, 3, BRASS, [[6, 4], [5, 6], [5, 6], [5, 6], [5, 6], [4, 8], [4, 8], [3, 10]]); s.R(3, 11, 10, 1, lit(BRASS, -0.4));
    rows(s, 3, lit(BRASS, 0.55), [[6, 1], [5, 1], [5, 1], [5, 2], [5, 2], [4, 2], [4, 2], [3, 3]]); s.R(10, 4, 1, 5, lit(BRASS, -0.35)); s.R(11, 8, 1, 2, lit(BRASS, -0.35)); s.R(5, 7, 6, 1, lit(BRASS, -0.25));
    s.R(7, 12, 2, 2, GOLD); s.R(7, 12, 1, 1, PALE);
    for (const [x, d] of [[2, 1], [13, -1]]) { s.R(x, 4, 1, 3, ICE); s.R(x + d, 3, 1, 1, ICE); s.R(x + d, 7, 1, 1, ICE); } s.R(1, 2, 1, 1, VIOLET); s.R(14, 2, 1, 1, VIOLET); s.R(1, 9, 1, 1, VIOLET); s.R(14, 9, 1, 1, VIOLET);
  },
  slag_capacitor(s) { // a glass cell of molten slag between two iron caps, a spark across its poles
    s.R(4, 3, 8, 2, IRON); s.R(4, 3, 8, 1, lit(STEEL, 0.3)); s.R(3, 12, 10, 2, IRON); s.R(3, 12, 10, 1, lit(STEEL, 0.3)); s.R(5, 1, 2, 2, COPPER); s.R(9, 1, 2, 2, COPPER); s.R(5, 1, 1, 2, lit(COPPER, 0.5));
    s.R(7, 1, 2, 1, ICE); s.R(4, 5, 8, 7, '#3a2230'); s.R(4, 8, 8, 4, LAVA); dither(s, 4, 7, 8, 2, LAVA); s.R(5, 9, 5, 2, HOT); s.R(6, 10, 3, 1, GOLD); s.R(9, 8, 2, 1, SLAG); s.R(5, 11, 2, 1, SLAG);
    s.R(5, 5, 1, 6, '#ffd9b0'); s.R(10, 6, 1, 1, HOT); s.R(7, 6, 1, 1, GOLD); s.R(2, 7, 1, 2, ICE); s.R(13, 6, 1, 2, ICE);
  },
  hearth_compass(s) { // a brass compass whose needle is a flame that points home
    s.E(7.5, 8, 6.4, 6.2, lit(BRASS, -0.3)); s.E(7, 7.5, 6, 5.8, BRASS); s.E(7.5, 8, 4.8, 4.6, LINEN); dither(s, 8, 9, 4, 3, lit(LINEN, -0.2)); s.R(6, 1, 4, 1, BRASS); s.R(7, 1, 1, 1, PALE);
    s.R(7, 4, 2, 1, INK); s.R(7, 12, 2, 1, INK); s.R(3, 8, 1, 1, INK); s.R(12, 8, 1, 1, INK);
    rows(s, 5, LAVA, [[9, 2], [8, 3], [7, 3]]); s.R(9, 5, 1, 2, GOLD); s.R(7, 8, 2, 1, INK); rows(s, 9, IRON, [[6, 2], [5, 2], [5, 1]]); s.R(3, 4, 2, 1, PALE); s.R(2, 5, 1, 2, PALE);
  },
};

/** The emblem inside each Trio Resonance's crest. */
const CRESTS = {
  pyre(s) { rows(s, 3, LAVA, [[8, 1], [7, 2], [7, 3], [6, 4], [5, 6], [5, 6], [5, 6], [6, 4]]); rows(s, 6, HOT, [[7, 2], [6, 4], [6, 4], [6, 4]]); s.R(7, 8, 2, 2, GOLD); s.R(7, 9, 1, 1, WHITE); },
  bastion(s) { s.R(5, 4, 2, 2, '#dfe6f0'); s.R(9, 4, 2, 2, '#dfe6f0'); s.R(7, 5, 2, 1, STEEL); s.R(5, 6, 6, 5, STEEL); s.R(5, 6, 1, 5, '#dfe6f0'); s.R(10, 6, 1, 5, lit(STEEL, -0.35)); s.R(7, 8, 2, 3, INK); s.R(6, 7, 4, 1, lit(STEEL, -0.3)); },
  hunter(s) { s.R(7, 3, 2, 8, ALARM); s.R(4, 6, 8, 2, ALARM); s.E(7.5, 6.5, 2.4, 2.4, ALARM); s.R(6, 6, 4, 2, INK); s.R(7, 5, 2, 4, INK); s.R(7, 6, 2, 2, WHITE); },
  tide(s) { rows(s, 4, AQUA, [[7, 3], [6, 5], [5, 3], [4, 3], [4, 4], [4, 8], [5, 6]]); s.R(9, 6, 2, 1, AQUA); s.R(7, 4, 3, 1, FOAM); s.R(6, 5, 1, 1, FOAM); s.R(5, 6, 1, 1, FOAM); s.R(10, 5, 1, 2, FOAM); s.R(6, 9, 4, 1, ICE); },
};
/** A Trio Resonance's crest, 16 x 16, outlined and cached as a relic's icon is: a gold shield round the archetype's emblem. An unknown archetype gets the bare shield. */
export function trioCrestIcon(archetype) {
  const known = Object.hasOwn(CRESTS, archetype);
  return sprite('crest' + (known ? archetype : '*'), 16, 16, (s) => {
    rows(s, 1, GOLD, [[3, 10], [2, 12], [2, 12], [2, 12], [2, 12], [2, 12], [2, 12], [2, 12], [3, 10], [3, 10], [4, 8], [5, 6], [6, 4], [7, 2]]);
    rows(s, 2, '#3a2c4a', [[4, 8], [3, 10], [3, 10], [3, 10], [3, 10], [3, 10], [3, 10], [4, 8], [4, 8], [5, 6], [6, 4], [7, 2]]);
    s.R(3, 1, 10, 1, PALE); s.R(2, 2, 1, 6, PALE); s.R(13, 3, 1, 6, lit(GOLD, -0.35)); rows(s, 9, lit(GOLD, -0.35), [[12, 1], [12, 1], [11, 1], [10, 1], [9, 1]]);
    s.R(2, 1, 1, 1, GOLD); s.R(13, 1, 1, 1, GOLD); s.R(7, 13, 2, 1, PALE); // the studs at its shoulders and its foot
    if (known) CRESTS[archetype](s);
  });
}

// ------------------------------------------------------------------------------------------------ heroes

/** The Thaw's heroes, painted over the body heroSprite gives every hero. cx: the sprite's middle. T: the team's colour. */
export const THAW_HERO_ART = {
  loom(s, cx, T) { // Hydro-Support: a sea-teal rain coat, a brass dive-collar, a tank on her back with a lit gauge, a pressure lance at her side
    const dark = lit(TEAL, -0.35);
    s.R(cx - 11, 7, 4, 13, BRASS); s.R(cx - 10, 6, 2, 1, lit(BRASS, 0.4)); s.R(cx - 11, 7, 1, 13, lit(BRASS, 0.45)); s.R(cx - 8, 8, 1, 12, lit(BRASS, -0.4)); // the tank
    s.R(cx - 10, 9, 2, 8, DEEP); s.R(cx - 10, 12, 2, 5, ICE); s.R(cx - 10, 12, 1, 5, WHITE); s.R(cx - 11, 18, 4, 1, lit(BRASS, -0.4));
    s.R(cx - 5, 13, 10, 10, TEAL); s.R(cx - 5, 13, 2, 10, lit(TEAL, 0.3)); s.R(cx + 3, 14, 2, 9, dark); dither(s, cx + 1, 16, 2, 7, dark); // the coat, open over the team's colour
    s.R(cx - 1, 14, 2, 9, T); s.R(cx - 1, 14, 1, 9, lit(T, 0.4)); s.R(cx - 5, 22, 10, 1, lit(TEAL, 0.5)); s.R(cx - 3, 16, 1, 1, GOLD); s.R(cx - 3, 19, 1, 1, GOLD); s.R(cx + 2, 16, 1, 1, GOLD); s.R(cx + 2, 19, 1, 1, GOLD);
    line(s, cx - 7, 19, cx - 4, 21, SOOT); line(s, cx + 5, 20, cx + 8, 18, SOOT); // the hose
    s.R(cx + 8, 7, 3, 15, IRON); s.R(cx + 8, 7, 1, 15, lit(STEEL, 0.35)); s.R(cx + 7, 5, 5, 2, BRASS); s.R(cx + 7, 5, 5, 1, lit(BRASS, 0.5)); s.R(cx + 8, 3, 3, 2, BRASS); s.R(cx + 9, 2, 1, 2, ICE); s.R(cx + 8, 12, 3, 2, AQUA); s.R(cx + 8, 12, 1, 1, WHITE);
    s.ball(cx, 7, 6, 6, TEAL); s.E(cx, 8.4, 4, 3.6, dark); s.E(cx, 9, 3.6, 3, SKIN); s.R(cx - 3, 6, 6, 1, '#274a5a'); s.R(cx - 3, 7, 2, 1, '#274a5a'); // the hood, and a dark fringe under it
    s.R(cx - 2, 8, 1, 2, INK); s.R(cx + 1, 8, 1, 2, INK); s.R(cx - 3, 1, 3, 1, lit(TEAL, 0.6)); s.R(cx - 5, 3, 1, 3, lit(TEAL, 0.5));
    s.R(cx - 6, 12, 12, 2, BRASS); s.R(cx - 6, 12, 12, 1, lit(BRASS, 0.5)); for (let k = -5; k < 6; k += 3) s.R(cx + k, 13, 1, 1, lit(BRASS, -0.5)); // the dive-collar and its bolts
  },
  vesper(s, cx, T) { // Bio-Alchemist: a gardener's apron under a leaf-green cloak, spore vials on the belt, pear blossom on the hood, a twin repeater
    const cloak = '#4a6b52', dark = lit(cloak, -0.4);
    s.R(cx - 8, 13, 4, 10, cloak); s.R(cx - 8, 13, 1, 10, lit(cloak, 0.4)); s.R(cx + 4, 13, 4, 10, dark); for (let k = 0; k < 4; k++) { s.R(cx - 8 + k, 23, 1, k % 2 ? 1 : 2, cloak); s.R(cx + 4 + k, 23, 1, k % 2 ? 2 : 1, dark); } // the cloak, its hem cut like leaves
    s.R(cx - 4, 13, 8, 10, LINEN); s.R(cx + 2, 14, 2, 9, lit(LINEN, -0.25)); s.R(cx - 3, 13, 1, 3, T); s.R(cx + 2, 13, 1, 3, T); s.R(cx - 4, 21, 8, 1, T); s.R(cx - 1, 14, 1, 2, LEAF); s.R(cx, 13, 1, 1, LEAF);
    s.R(cx - 5, 17, 10, 1, BARK); [[-4, EMERALD], [-1, GOLD], [2, MAGENTA]].forEach(([dx, c]) => { s.R(cx + dx, 17, 2, 1, STEEL); s.R(cx + dx, 18, 2, 3, c); s.R(cx + dx, 18, 1, 1, WHITE); }); // three vials
    s.R(cx + 7, 13, 5, 6, IRON); s.R(cx + 7, 13, 5, 1, lit(STEEL, 0.4)); s.R(cx + 8, 8, 1, 5, STEEL); s.R(cx + 10, 8, 1, 5, STEEL); s.R(cx + 8, 7, 1, 1, EMERALD); s.R(cx + 10, 7, 1, 1, EMERALD); s.R(cx + 8, 15, 3, 2, EMERALD); s.R(cx + 8, 15, 1, 1, WHITE); // the repeater, spores in its drum
    s.ball(cx, 8, 6.2, 6.2, cloak); s.E(cx, 9.4, 4.2, 3.6, dark); s.E(cx, 9.8, 3.4, 2.8, '#c99b78'); s.R(cx - 2, 9, 1, 2, INK); s.R(cx + 1, 9, 1, 2, INK); s.R(cx - 3, 7, 2, 1, '#e8e0ee'); s.R(cx + 1, 7, 2, 1, '#e8e0ee'); // pale hair at the brow
    s.R(cx - 6, 5, 1, 4, lit(cloak, 0.45)); s.R(cx - 6, 4, 2, 1, LEAF); s.R(cx + 4, 3, 3, 1, LEAF); s.R(cx + 5, 4, 1, 1, MOSS);
    flower(s, cx - 3, 3); flower(s, cx + 1, 2, true);
  },
  kestrel(s, cx, T) { // Aerial Skirmisher: a leather flight cap and amber goggles, a cropped riveted jacket, a scarf blown behind, a grapnel spool at the hip
    const hide = '#7a4e34', dark = lit(hide, -0.4);
    s.R(cx - 5, 13, 10, 6, hide); s.R(cx - 5, 13, 2, 6, lit(hide, 0.3)); s.R(cx + 3, 14, 2, 5, dark); s.R(cx - 5, 18, 10, 1, dark); s.R(cx - 1, 13, 2, 6, LINEN); s.R(cx, 13, 1, 6, lit(LINEN, -0.3)); // the jacket, cut short
    for (const dx of [-3, 2]) for (const y of [14, 16]) s.R(cx + dx, y, 1, 1, GOLD);
    s.R(cx - 5, 19, 10, 3, IRON); s.R(cx - 5, 19, 10, 1, BRASS); s.R(cx - 1, 19, 2, 1, PALE);
    s.E(cx - 7, 19.5, 3, 3, BRASS); s.E(cx - 7.4, 19.1, 2, 2, lit(BRASS, 0.4)); s.R(cx - 8, 19, 2, 2, INK); s.R(cx - 8, 23, 1, 2, STEEL); s.R(cx - 9, 24, 3, 1, STEEL); s.R(cx - 9, 23, 1, 1, WHITE); s.R(cx - 7, 23, 1, 1, WHITE); // the spool and its hook
    s.ball(cx, 7.4, 6, 6, hide); s.E(cx, 9.6, 3.8, 3, SKIN); s.R(cx - 6, 7, 2, 5, dark); s.R(cx + 4, 7, 2, 5, dark); s.R(cx - 6, 7, 1, 4, lit(hide, 0.25)); s.R(cx - 1, 1, 2, 5, lit(hide, 0.25)); // the cap, its flaps and its seam
    for (const gx of [cx - 5, cx]) { s.R(gx, 5, 5, 4, BRASS); s.R(gx, 5, 5, 1, lit(BRASS, 0.5)); s.R(gx + 1, 6, 3, 2, '#c4641e'); s.R(gx + 1, 6, 2, 1, AMBER); s.R(gx + 1, 6, 1, 1, WHITE); }
    s.R(cx - 2, 10, 1, 1, INK); s.R(cx + 1, 10, 1, 1, INK);
    s.R(cx - 5, 12, 10, 2, T); s.R(cx - 5, 12, 10, 1, lit(T, 0.4)); rows(s, 11, T, [[cx + 5, 3], [cx + 5, 6], [cx + 7, 5], [cx + 9, 3]]); rows(s, 11, lit(T, 0.45), [[cx + 6, 2], [cx + 8, 2], [cx + 10, 2]]); s.R(cx + 10, 15, 2, 1, lit(T, -0.35)); // the scarf
  },
};
/** How wide each of the Thaw's heroes is, as heroSprite reads it for the others. */
export const THAW_HERO_WIDE = { loom: 6.5, vesper: 6.5, kestrel: 5.5 };

/**
 * The gear of a Thaw aspect, painted over a hero's sprite as aspectTrim's is. aspect 1 is a Thaw hero's second aspect, aspect 2
 * a Classic Five hero's third. Returns whether it knew the pair: a caller falls back to aspectTrim when it did not.
 */
export function thawAspectTrim(s, kind, team, wide, cx = 13, aspect = 1) {
  const T = TEAMS[team]?.color ?? GOLD;
  const mirror = (x, y, w, h, col) => { s.R(cx - (x - cx) - w, y, w, h, col); s.R(x, y, w, h, col); }; // (x, y) on the right, its twin on the left
  switch (`${kind}${aspect}`) {
    case 'loom1': // Riptide: a coral fin on the hood, surge lines lit down the coat, a second nozzle on the lance
      rows(s, 0, '#ff7f6a', [[cx, 1], [cx - 1, 3], [cx - 1, 4], [cx - 2, 5]]); s.R(cx, 0, 1, 2, '#ffd0c4'); s.R(cx - 2, 4, 5, 1, '#b8483f');
      for (const side of [-4, 3]) for (let k = 0; k < 4; k++) s.R(cx + side + (k % 2), 14 + k * 2, 1, 2, k % 2 ? AQUA : ICE);
      s.R(cx + 6, 4, 1, 3, '#ff7f6a'); s.R(cx + 12, 4, 1, 3, '#ff7f6a'); s.R(cx + 9, 0, 1, 2, WHITE); mirror(cx + wide - 1, 14, 2, 1, '#ff7f6a');
      return true;
    case 'vesper1': // Blightwarden: a plague doctor's beak, thorns through the blossom, vials gone violet
      rows(s, 9, BONE, [[cx - 2, 4], [cx - 2, 4], [cx - 1, 3], [cx - 1, 2], [cx - 1, 2], [cx, 1]]); s.R(cx - 2, 9, 1, 2, WHITE); s.R(cx + 1, 10, 1, 1, lit(BONE, -0.35)); s.R(cx - 4, 8, 3, 2, INK); s.R(cx + 1, 8, 3, 2, INK); s.R(cx - 3, 8, 1, 1, '#b9f27c'); s.R(cx + 2, 8, 1, 1, '#b9f27c');
      mirror(cx + 5, 1, 1, 3, '#7a4a8a'); mirror(cx + 6, 0, 1, 2, VIOLET); s.R(cx - 4, 18, 2, 3, VIOLET); s.R(cx + 2, 18, 2, 3, VIOLET); s.R(cx - 4, 18, 1, 1, WHITE); s.R(cx + 2, 18, 1, 1, WHITE);
      for (let k = 0; k < 4; k++) mirror(cx + 4 + k, 22 + (k % 2), 1, 2, k % 2 ? VIOLET : '#7a4a8a');
      return true;
    case 'kestrel1': // Spotter: a brass spyglass over the right eye, a signal mast with a pennant, a chart case across the chest
      s.R(cx + 1, 4, 4, 5, BRASS); s.R(cx + 1, 4, 4, 1, PALE); s.R(cx + 5, 5, 3, 3, lit(BRASS, -0.25)); s.R(cx + 5, 5, 3, 1, lit(BRASS, 0.3)); s.R(cx + 8, 4, 1, 5, BRASS); s.R(cx + 9, 5, 1, 3, ALARM); s.R(cx + 9, 5, 1, 1, WHITE);
      s.R(cx - 6, 0, 1, 7, STEEL); s.R(cx - 10, 0, 4, 3, ALARM); s.R(cx - 10, 1, 1, 1, lit(ALARM, -0.4)); s.R(cx - 9, 0, 3, 1, '#ff9a8f');
      line(s, cx - 4, 13, cx + 3, 18, LINEN, 2); s.R(cx - 4, 13, 1, 1, GOLD); s.R(cx + 3, 18, 2, 2, GOLD);
      return true;
    case 'anvil2': // Gatekeeper: a flanged barrier crest across the helm, a tow-shield on each shoulder
      rows(s, 0, BRONZE, [[cx - 5, 10], [cx - 6, 12], [cx - 4, 8]]); s.R(cx - 5, 0, 10, 1, lit(BRONZE, 0.55)); for (let k = -5; k < 5; k += 2) s.R(cx + k, 1, 1, 2, lit(BRONZE, -0.45)); s.R(cx - 1, 0, 2, 4, T); s.R(cx - 1, 0, 1, 3, lit(T, 0.5));
      mirror(cx + 6, 9, 6, 11, IRON); mirror(cx + 6, 9, 6, 1, GOLD); mirror(cx + 7, 20, 4, 1, GOLD); s.R(cx - 12, 10, 1, 9, lit(STEEL, 0.5)); mirror(cx + 11, 19, 1, 1, GOLD); // the shields
      mirror(cx + 8, 11, 2, 7, T); s.R(cx - 10, 11, 1, 7, lit(T, 0.5)); mirror(cx + 7, 14, 4, 1, GOLD); mirror(cx + 8, 14, 1, 1, PALE); s.R(cx + 11, 10, 1, 9, lit(IRON, -0.45));
      return true;
    case 'dart2': // Harpoonist: a rack of bronze harpoons over the shoulder, one deep crimson lens
      for (const [dx, top] of [[-10, 4], [-8, 2]]) { s.R(cx + dx, top + 3, 1, 17 - top, BARK); s.R(cx + dx, top, 1, 4, BRONZE); s.R(cx + dx - 1, top + 2, 3, 1, BRONZE); s.R(cx + dx, top, 1, 1, PALE); }
      line(s, cx - 7, 5, cx - 5, 16, BARK); s.R(cx - 7, 3, 1, 3, BRONZE); s.R(cx - 11, 12, 6, 2, BRONZE); s.R(cx - 11, 12, 6, 1, lit(BRONZE, 0.5)); s.R(cx - 11, 17, 6, 1, BRONZE);
      s.R(cx - 5, 7, 10, 4, SOOT); s.R(cx - 5, 7, 10, 1, BRONZE); s.R(cx - 4, 8, 8, 2, CRIMSON); s.R(cx - 3, 8, 3, 1, ALARM); s.R(cx - 3, 8, 1, 1, WHITE); s.R(cx + 5, 8, 2, 2, BRONZE); s.R(cx + 5, 8, 1, 1, PALE);
      return true;
    case 'patch2': // Botanist: a garland of pear blossom, a satchel of seed with a sprout out of it
      for (let k = -6; k < 6; k += 2) s.R(cx + k, 3 + Math.abs(k + 1) / 3, 2, 2, k % 4 ? LEAF : MOSS); flower(s, cx - 5, 4); flower(s, cx - 1, 2, true); flower(s, cx + 3, 4); s.R(cx + 5, 6, 2, 1, LEAF);
      line(s, cx - 5, 13, cx + 4, 17, BARK, 2); s.R(cx + 3, 16, 7, 6, COPPER); s.R(cx + 3, 16, 7, 2, lit(COPPER, 0.35)); s.R(cx + 3, 21, 7, 1, lit(COPPER, -0.4)); s.R(cx + 6, 18, 1, 1, GOLD); s.R(cx + 7, 12, 1, 4, LEAF); s.R(cx + 5, 12, 2, 1, LEAF); s.R(cx + 8, 11, 2, 1, EMERALD); s.R(cx + 4, 19, 1, 1, PALE); s.R(cx + 8, 19, 1, 1, PALE);
      return true;
    case 'cog2': // Bargewright: a sky-barge captain's cap, a brass pauldron with rivets
      s.E(cx, 3.6, 7, 3.4, '#27365c'); s.E(cx - 1, 3, 5, 2, '#3b4f80'); s.R(cx - 6, 5, 12, 1, GOLD); s.R(cx - 6, 6, 12, 1, SOOT); s.R(cx - 5, 7, 10, 1, INK); s.R(cx - 4, 6, 5, 1, lit(SOOT, 0.3)); s.R(cx - 1, 2, 3, 3, GOLD); s.R(cx, 2, 1, 2, WHITE); s.R(cx - 2, 3, 1, 1, PALE); s.R(cx + 2, 3, 1, 1, PALE); // the cap and its winged badge
      s.ball(cx + 7, 13, 4.4, 3.6, BRASS); s.R(cx + 3, 15, 8, 1, lit(BRASS, -0.45)); for (const dx of [4, 7, 10]) s.R(cx + dx, 14, 1, 1, PALE); s.R(cx + 5, 11, 2, 1, WHITE); s.R(cx + 4, 16, 1, 2, GOLD); s.R(cx + 7, 16, 1, 3, GOLD); s.R(cx + 9, 16, 1, 2, GOLD);
      return true;
    case 'forge2': // Ringmaster: two horns glowing like stock from the fire, a mantle of chain rings
      for (const side of [-1, 1]) { const at = (d, y, h, col) => s.R(side < 0 ? cx - d - 2 : cx + d, y, 2, h, col); at(5, 4, 3, IRON); at(6, 2, 3, '#a8402a'); at(7, 1, 2, LAVA); at(7, 0, 1, GOLD); s.R(cx + side * 8 - (side > 0 ? 0 : 1), 0, 1, 1, PALE); }
      for (let k = -9; k < 9; k += 3) { const y = 12 + (Math.abs(k + 1) < 5 ? 1 : 0); s.R(cx + k, y, 3, 3, STEEL); s.R(cx + k + 1, y + 1, 1, 1, INK); s.R(cx + k, y, 2, 1, lit(STEEL, 0.5)); } // the rings
      s.R(cx - 2, 15, 4, 4, GOLD); s.R(cx - 1, 16, 2, 2, LAVA); s.R(cx - 2, 15, 3, 1, PALE); s.R(cx - 3, 8, 6, 1, GOLD); s.R(cx - 1, 8, 2, 1, WHITE);
      return true;
    default: return false;
  }
}

// ------------------------------------------------------------------------------------------------ AI enemies and bosses

/** One of the Chorus's three masks, 11 x 13 at (x, y), each cut after one of the old heroes: Anvil's visor, Dart's hood, Patch's bun. */
function mask(s, x, y, who, face, glowing) {
  rows(s, y + 1, lit(face, -0.45), [[x + 1, 10], [x, 12], [x, 12], [x, 12], [x, 12], [x, 12], [x + 1, 10], [x + 1, 10], [x + 2, 8], [x + 3, 6], [x + 4, 4]]);
  rows(s, y, face, [[x + 2, 7], [x + 1, 9], [x, 11], [x, 11], [x, 11], [x, 11], [x, 11], [x + 1, 9], [x + 1, 9], [x + 2, 7], [x + 3, 5], [x + 4, 3]]);
  s.R(x + 2, y, 5, 1, WHITE); s.R(x, y + 2, 1, 4, lit(face, 0.6)); dither(s, x + 7, y + 6, 3, 4, lit(face, -0.25));
  if (who === 'anvil') { s.R(x + 1, y + 3, 9, 3, INK); s.R(x + 5, y, 1, 11, lit(face, -0.5)); s.R(x + 4, y - 2, 3, 3, BRASS); s.R(x + 4, y - 2, 1, 2, PALE); }
  else { s.R(x + 1, y + 4, 4, 2, INK); s.R(x + 6, y + 4, 4, 2, INK); s.R(x + 2, y + 6, 1, 3, INK); s.R(x + 8, y + 6, 1, 2, INK); } // hollow eyes, run down the cheeks
  if (who === 'dart') { s.R(x, y + 2, 11, 1, CRIMSON); s.R(x + 4, y + 9, 3, 1, INK); s.R(x + 9, y - 1, 2, 3, CRIMSON); }
  if (who === 'patch') { s.E(x + 5.5, y - 1, 2.6, 2, '#4f7a58'); s.R(x + 4, y - 2, 2, 1, EMERALD); s.R(x + 4, y + 9, 3, 2, INK); }
  if (who === 'anvil') { s.R(x + 3, y + 8, 5, 1, INK); s.R(x + 3, y + 7, 1, 1, INK); s.R(x + 7, y + 7, 1, 1, INK); }
  s.R(x + 2, y + 4, 2, 2, glowing); s.R(x + 7, y + 4, 2, 2, glowing);
}

/** The Thaw's AI enemies, in EXTRA_ENEMY_ART's shape: w, h the sprite, eye the left eye's [x, top] (and width, for a boss), the right being its mirror image. */
export const THAW_ENEMY_ART = {
  warden_husk: { w: 32, h: 30, eye: [12, 8], draw(s, f, stunned) { // a broad husk in slag plate behind a curved tower shield
    const P = stunned ? '#7fa8ff' : SLAG, D = lit(P, -0.4), M = stunned ? '#5d7fd0' : BRONZE, seam = stunned ? '#bfe9ff' : LAVA;
    s.R(9, 25 - f, 5, 4, D); s.R(18, 24 + f, 5, 4, D);
    s.ball(16, 14, 13, 9, P); s.ball(5.5, 11, 4.5, 4.5, lit(P, 0.1)); s.ball(26, 11, 4.5, 4.5, lit(P, -0.15)); // the bulk, and slabs on its shoulders
    s.R(3, 8, 4, 1, lit(P, 0.5)); s.R(24, 8, 4, 1, lit(P, 0.3)); s.R(4, 12, 1, 2, seam); s.R(5, 13, 2, 1, seam); s.R(26, 12, 2, 1, seam); s.R(27, 13, 1, 2, seam);
    s.ball(16, 7, 6, 5.6, lit(P, 0.08)); s.R(11, 7, 10, 4, INK); s.R(11, 6, 10, 1, lit(P, 0.4)); s.R(15, 1, 2, 5, D); s.R(15, 1, 1, 4, lit(P, 0.5)); s.R(12, 8, 2, 2, GOLD); s.R(18, 8, 2, 2, GOLD);
    const sy = 12 - f; // the shield, lifted as it steps
    rows(s, sy, lit(M, -0.5), [[7, 18], [6, 20], [6, 20], [5, 22], [5, 22], [5, 22], [5, 22], [5, 22], [5, 22], [5, 22], [6, 20], [6, 20], [7, 18], [8, 16], [10, 12], [12, 8]]);
    rows(s, sy + 1, M, [[7, 18], [7, 18], [6, 20], [6, 20], [6, 20], [6, 20], [6, 20], [6, 20], [6, 20], [7, 18], [7, 18], [8, 16], [9, 14], [11, 10]]);
    rows(s, sy + 2, lit(M, 0.4), [[8, 3], [7, 3], [7, 3], [7, 3], [7, 3], [7, 3], [7, 2], [7, 2], [8, 2]]); dither(s, 20, sy + 3, 5, 9, lit(M, -0.35)); s.R(24, sy + 3, 2, 7, lit(M, -0.35));
    s.R(7, sy, 18, 1, lit(M, 0.6)); s.R(15, sy + 1, 2, 14, IRON); s.R(15, sy + 1, 1, 14, lit(STEEL, 0.3)); s.R(6, sy + 7, 20, 2, IRON); s.R(6, sy + 7, 20, 1, lit(STEEL, 0.2)); // iron straps over the bronze
    s.E(16, sy + 8, 3.4, 3.4, IRON); s.E(16, sy + 8, 2.2, 2.2, seam); s.R(15, sy + 7, 1, 1, PALE); for (const [x, y] of [[8, 3], [22, 3], [8, 11], [22, 11]]) s.R(x, sy + y, 2, 1, PALE);
    line(s, 19, sy + 2, 22, sy + 5, INK); s.R(21, sy + 6, 1, 1, INK); // a gash across it
  } },
  obelisk_bearer: { w: 26, h: 38, eye: [9, 20], draw(s, f, stunned) { // an ash acolyte with a little obelisk hoisted over its head
    const R = stunned ? '#7fa8ff' : ASH, D = lit(R, -0.45), rune = stunned ? '#bfe9ff' : VIOLET, O = stunned ? '#5d7fd0' : OBSID, bob = f;
    for (let y = 22; y < 34; y++) { const half = 5 + ((y - 22) >> 2); s.R(13 - half, y, half * 2, 1, R); s.R(13 - half, y, 2, 1, lit(R, 0.25)); s.R(13 + half - 3, y, 3, 1, D); }
    for (let i = 0; i < 6; i++) s.R(5 + i * 3, 34, 2, 1 + ((i + f) % 2) * 2, i % 2 ? R : D); // the hem, in rags
    dither(s, 13, 24, 4, 9, D); s.R(12, 25, 2, 9, D); s.R(8, 28, 10, 1, BARK); s.R(12, 28, 2, 2, rune); s.R(12, 28, 1, 1, WHITE);
    s.ball(13, 20, 6, 5.4, lit(R, 0.05)); s.E(13, 21, 4, 3.2, INK); s.R(9, 20, 2, 2, GOLD); s.R(15, 20, 2, 2, GOLD); s.R(9, 16, 4, 1, lit(R, 0.5));
    for (const side of [-1, 1]) { const x = side < 0 ? 4 : 19; s.R(x, 13 + bob, 3, 12, side < 0 ? lit(R, 0.12) : D); s.R(x, 11 + bob, 3, 2, BONE); } // its arms, up
    [1, 1, 2, 2, 3, 3, 4, 4, 4, 5, 5, 5].forEach((half, j) => { s.R(13 - half, 1 + j + bob, half * 2, 1, O); s.R(13 - half, 1 + j + bob, Math.max(1, half - 1), 1, lit(O, 0.3)); s.R(13 - half, 1 + j + bob, 1, 1, rune); });
    s.R(6, 13 + bob, 14, 2, lit(O, 0.15)); s.R(6, 13 + bob, 14, 1, lit(O, 0.5));
    s.R(12, 5 + bob, 2, 1, rune); s.R(13, 6 + bob, 1, 2, rune); s.R(11, 8 + bob, 4, 1, rune); s.R(11, 10 + bob, 1, 2, rune); s.R(14, 10 + bob, 1, 2, rune); s.R(12, 8 + bob, 1, 1, WHITE); s.R(12, 2 + bob, 1, 2, WHITE); // the runes cut in it
    if (f) { s.R(5, 5, 1, 1, rune); s.R(21, 8, 1, 1, rune); } else { s.R(20, 3, 1, 1, rune); s.R(6, 9, 1, 1, rune); }
  } },
  tetherer: { w: 34, h: 32, eye: [13, 8], draw(s, f, stunned) { // a gaunt stalker of the marsh, trailing barbed tendrils of ash
    const B = stunned ? '#7fa8ff' : '#4d5a52', D = lit(B, -0.45), ten = stunned ? '#5d7fd0' : '#3a3444', barb = stunned ? '#bfe9ff' : '#c9b8d8', eye = stunned ? WHITE : EMERALD;
    for (const side of [-1, 1]) for (let k = 0; k < 2; k++) { // the tendrils, coiling out behind it
      let px = 17 + side * 4, py = 13 + k * 5;
      for (let d = 0; d < 13; d++) { px += side * (d < 9 ? 1 : 0.4); py += Math.sin(d * 0.7 + f * 1.6 + k * 2) * 1.2 + (k ? 0.6 : -0.1); s.R(px - 1, py, 2, 2, d % 2 ? ten : lit(ten, 0.2)); if (d % 4 === 2) s.R(px, py - 1, 1, 1, barb); }
      s.R(px + (side > 0 ? 0 : -1), py, 1, 1, barb);
    }
    for (const side of [-1, 1]) { const lift = (side > 0) === (f > 0) ? 1 : 0; line(s, 17 + side * 2, 21, 17 + side * 5, 25 - lift, D, 2); line(s, 17 + side * 5, 25 - lift, 17 + side * 4, 30 - lift, B, 2); s.R(17 + side * 4 - 2, 30 - lift, 4, 1, D); } // thin legs
    rows(s, 12, B, [[13, 8], [12, 10], [12, 10], [13, 8], [13, 8], [14, 6], [14, 6], [14, 6], [14, 6], [14, 7]]); s.R(12, 13, 1, 2, lit(B, 0.5)); for (let k = 0; k < 4; k++) { s.R(14, 14 + k * 2, 6, 1, D); s.R(14, 13 + k * 2, 2, 1, lit(B, 0.4)); } // ribs
    line(s, 12, 13, 8, 19, B, 2); line(s, 8, 19, 9 - f, 25, lit(B, 0.15), 2); line(s, 21, 13, 25, 19, D, 2); line(s, 25, 19, 24 + f, 25, D, 2); for (const x of [8 - f, 10 - f, 23 + f, 25 + f]) s.R(x, 26, 1, 2, BONE); // long arms, clawed
    s.ball(17, 8, 5, 6, lit(B, 0.1)); s.R(12, 7, 10, 1, D); s.R(13, 8, 3, 2, INK); s.R(18, 8, 3, 2, INK); s.R(13, 8, 2, 2, eye); s.R(19, 8, 2, 2, eye); s.R(13, 8, 1, 1, WHITE); s.R(20, 8, 1, 1, WHITE);
    s.R(15, 11, 4, 2, INK); s.R(15, 11, 1, 1, BONE); s.R(18, 11, 1, 1, BONE); s.R(16, 1, 1, 3, MOSS); s.R(13, 2, 1, 3, MOSS); s.R(20, 1, 1, 4, MOSS); s.R(14, 4, 7, 1, MOSS); // weed hanging off its scalp
  } },
  chorus: { boss: true, w: 52, h: 48, eye: [22, 13, 2], draw(s, f, stunned) { // the Chorus: three masks of the old heroes adrift over one robe of ash, and hands that reach out of it
    const R = stunned ? '#5d7fd0' : '#3b3445', L = lit(R, 0.22), D = lit(R, -0.5), face = stunned ? '#bfe9ff' : '#d9d2c4', hand = stunned ? '#9fd0ff' : '#a99fa6', sway = f ? 1 : -1;
    for (let y = 18; y < 42; y++) { // the robe, spread wide and blown one way then the other
      const half = 9 + Math.round((y - 18) * 0.5 + Math.sin(y * 0.9) * 0.8), drift = Math.round((sway * (y - 18)) / 16);
      s.R(26 - half + drift, y, half * 2, 1, R); s.R(26 - half + drift, y, 2, 1, L); s.R(26 + half - 4 + drift, y, 4, 1, D);
      for (const fold of [-0.55, -0.15, 0.3, 0.62]) s.R(26 + fold * half + drift, y, 1, 1, D);
      if (y % 2) s.R(26 + half - 6 + drift, y, 1, 1, D);
    }
    for (let i = 0; i < 13; i++) s.R(6 + i * 3 + sway, 42, 2 + (i % 2), 1 + ((i * 2 + f) % 3) * 2, i % 3 ? R : D); // its tatters
    for (const [x, y, side] of [[10, 30, -1], [40, 29, 1], [13, 37, -1], [37, 38, 1], [23, 35, 1]]) { const yy = y + (side > 0 ? f : 1 - f); s.R(x, yy, 3, 3, hand); s.R(x, yy, 3, 1, lit(hand, 0.4)); for (let k = 0; k < 3; k++) s.R(x + k * 1.5, yy + 3, 1, 2 - (k % 2), hand); s.R(x - side, yy + 1, 1, 1, hand); } // the hands
    s.E(26, 27, 5, 5, INK); s.E(26, 27, 3.6, 3.6, stunned ? '#7fa8ff' : '#7a3a5c'); s.E(26, 27, 2 + f * 0.6, 2 + f * 0.6, LAVA); s.R(25, 26, 2, 2, PALE); // one coal between them all
    s.ball(26, 17, 13, 5, lit(R, 0.08)); s.R(15, 14, 22, 1, L);
    for (const [x, y] of [[17, 18], [34, 18], [21, 20], [30, 20]]) s.R(x, y, 2, 1, BRASS);
    mask(s, 6 - f, 8 + f, 'dart', lit(face, -0.12), stunned ? WHITE : ALARM); mask(s, 35 + f, 9 - f, 'patch', lit(face, -0.18), stunned ? WHITE : EMERALD); // two hang back, one either side
    line(s, 13, 21, 18, 23, D); line(s, 39, 21, 34, 23, D);
    mask(s, 20, 9, 'anvil', face, GOLD); s.R(20, 13, 2, 1, INK); s.R(28, 13, 2, 2, GOLD);
    for (let k = 0; k < 7; k++) s.R(4 + scatterX(k + f * 7) * 44, 2 + scatterY(k + f * 7) * 9, 1, 1, k % 3 ? ASH : LAVA); // ash rising off it
  } },
  hollow_star: { boss: true, w: 48, h: 48, eye: [19, 22, 3], draw(s, f, stunned) { // the Hollow Star: a dead sun in two cracked iron halos, a rift of amber and violet where its heart was
    const O = stunned ? '#5d7fd0' : OBSID, iron = stunned ? '#7fa8ff' : IRON, fire = stunned ? '#bfe9ff' : AMBER, arc = stunned ? '#9fd0ff' : VIOLET;
    for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU + f * 0.2, len = k % 2 ? 20 : 23, ca = Math.cos(a), sa = Math.sin(a); for (let d = 14; d < len; d++) s.R(23.5 + ca * d, 23.5 + sa * d, d < 18 ? 2 : 1, d < 18 ? 2 : 1, d > len - 3 ? PALE : d < 17 ? LAVA : fire); } // its corona
    for (const [r, gap, off] of [[20, 0.8, 0.4], [16.5, 0.55, 2.6]]) for (let k = 0; k < 150; k++) { // the halos, each broken in two places
      const a = (k / 150) * TAU, u = wrap(a - off, Math.PI); if (u < gap * 0.5) continue;
      const x = 23.5 + Math.cos(a) * r, y = 23.5 + Math.sin(a) * r; s.R(x - 1, y - 1, 3, 3, lit(iron, -0.4)); s.R(x - 1, y - 1, 2, 2, Math.sin(a + 0.8) < 0 ? lit(iron, 0.35) : iron); if (k % 19 === 0) s.R(x, y, 1, 1, fire);
    }
    s.ball(23.5, 23.5, 13.5, 13.5, O); s.E(20, 18, 6, 4, lit(O, 0.14)); dither(s, 25, 28, 8, 5, lit(O, -0.5));
    for (let k = 0; k < 10; k++) { const a = scatterX(k + 4) * TAU, d = 6 + scatterY(k + 4) * 6; s.R(23.5 + Math.cos(a) * d, 23.5 + Math.sin(a) * d, 1, 1, k % 3 ? arc : WHITE); } // stars caught in it
    for (const [x0, y0, x1, y1] of [[24, 16, 19, 11], [25, 32, 30, 36], [16, 24, 11, 27], [31, 22, 36, 18]]) { line(s, x0, y0, x1, y1, arc, 2); line(s, x0, y0, (x0 + x1) / 2, (y0 + y1) / 2, fire); } // cracks running out from the rift
    rows(s, 13, arc, [[24, 1], [23, 3], [22, 4], [21, 5], [20, 7], [19, 9], [18, 11], [17, 13], [16, 15], [15, 17], [15, 17], [16, 15], [17, 13], [18, 11], [19, 9], [20, 7], [21, 5], [21, 4], [22, 3], [23, 1]]);
    rows(s, 16, LAVA, [[23, 2], [22, 4], [21, 6], [20, 8], [19, 10], [18, 12], [17, 14], [17, 14], [18, 12], [19, 10], [20, 8], [21, 6], [22, 4], [23, 2]]);
    rows(s, 18, fire, [[23, 2], [22, 4], [21, 6], [20, 8], [19, 10], [19, 10], [20, 8], [21, 6], [22, 4], [23, 2]]); s.E(23.5, 23, 2 + f, 3 + f, PALE); s.R(23, 22, 2, 3, WHITE);
    s.R(18, 21, 5, 4, INK); s.R(25, 21, 5, 4, INK); s.R(19, 22, 3, 2, GOLD); s.R(26, 22, 3, 2, GOLD); // and it looks back
  } },
};

// ------------------------------------------------------------------------------------------------ the painters

/** The adjacency synergies' [dim, bright] colours, as art-extra.js keeps them for the older four. */
export const THAW_CONDUIT_COL = { storm_grid: ['#7ee8ff', '#c47dff'], forward_bastion: ['#ffb03a', '#fff4b8'], foundry_loop: ['#ff6a2a', '#ffd84d'], catapult_battery: ['#ff9a4d', '#7ee8ff'] };

/** Painters for one canvas, made by createArt with its own helpers. Positions are art pixels on that canvas. */
export function createThawArt(kit) {
  const { g, S, ring, meter, shadow, glow, pip, star } = kit;
  const alpha = (a, paint) => { g.globalAlpha = clamp(a, 0, 1); paint(); g.globalAlpha = 1; };
  const put = (c, x, y) => g.drawImage(c, Math.round(x), Math.round(y));
  /** An ellipse's outline of dots, rx by ry, every gap-th one, turning with a0. */
  const oval = (x, y, rx, ry, col, gap = 1, a0 = 0, size = 1) => { const n = Math.max(8, Math.round(TAU * Math.max(rx, ry))); for (let k = 0; k < n; k += gap) { const a = a0 + (k / n) * TAU; S.R(x + Math.cos(a) * rx - size / 2, y + Math.sin(a) * ry - size / 2, size, size, col); } };
  /** A dot of colour in a dark rim, so it reads on snow and on ash alike. */
  const dot = (x, y, col, size = 1) => { S.R(x - 1, y - 1, size + 2, size + 2, INK); S.R(x, y, size, size, col); };
  /** Lightning from (x0, y0) to (x1, y1), struck afresh for each seed: a jagged line of col with a white heart. */
  const bolt = (x0, y0, x1, y1, seed, col = ICE, wild = 5) => {
    const len = Math.max(1, Math.hypot(x1 - x0, y1 - y0)), n = Math.max(2, Math.round(len / 4)), nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
    let px = x0, py = y0;
    for (let i = 1; i <= n; i++) { const off = i === n ? 0 : (hash(i * 7, seed) - 0.5) * wild, qx = x0 + ((x1 - x0) * i) / n + nx * off, qy = y0 + ((y1 - y0) * i) / n + ny * off; line(S, px, py, qx, qy, col, 2); line(S, px, py, qx, qy, WHITE); px = qx; py = qy; }
  };
  /** A small flame, w wide and h tall, its foot at (x, y), flickering with f. */
  const flame = (x, y, w, h, f) => { for (let j = 0; j < h; j++) { const u = j / h, ww = Math.max(1, Math.round(w * (1 - u ** 1.4))), sway = Math.round(Math.sin(f + u * 4) * u * 1.5); S.R(x - ww / 2 + sway, y - j, ww, 1, u < 0.3 ? LAVA : u < 0.7 ? HOT : GOLD); } S.R(x, y - Math.round(h * 0.4), 1, 1, PALE); };
  /** A pear petal, tumbling with f. */
  const petal = (x, y, f) => { if (f % 2) S.R(x, y, 2, 1, PETAL); else S.R(x, y, 1, 2, BLUSH); };
  /** A crooked root from (x, y) out along a for len, feeling its way, thick at the start. On any pen. */
  const root = (s, x, y, a, len, seed, col = BARK) => {
    for (let d = 0, px = x, py = y; d < len; d++) { const b = a + Math.sin(d * 0.11 + seed * 1.7) * 0.7, w = d < len * 0.35 ? 2 : 1; px += Math.cos(b); py += Math.sin(b) * 0.85; s.R(px, py + 1, w, 1, lit(col, -0.5)); s.R(px, py, w, 1, d % 7 < 2 ? lit(col, 0.35) : col); }
  };
  /** Something falling on (x, y): how high it still is and the streak behind it, slanting in from the upper right. frac: 0 far off, 1 landed. */
  const falling = (x, y, frac, size, core, tail) => {
    const up = (1 - frac) * 90, px = x + up * 0.35, py = y - up;
    for (let d = 26; d > 0; d -= 1) alpha((1 - d / 26) * 0.9, () => S.R(px + d * 0.35 - (d < 10 ? 1 : 0), py - d, d < 10 ? 3 : 1, 1, d < 8 ? PALE : d < 16 ? tail : ALARM));
    S.E(px, py, size + 1, size + 1, INK); S.ball(px, py, size, size, core); S.R(px - 1, py + size - 2, 2, 1, tail);
  };
  const buildTime = (type) => sim.STRUCTS[type]?.buildTime ?? 2;

  /**
   * What the Thaw's three structures share: the body, painted once for each team, tier and state (grey while it is being built), the
   * team's shape, and the bar or the cracks. live paints what moves over the body, and only once the structure works.
   * The body's 28 x 36 sprite has the 20 x 20 tile at (4, 15).
   */
  function structure(type, st, x, y, body, live) {
    const on = !(st.wait > 0), tier = st.tier | 0, T = TEAMS[st.team].color, tone = (col) => (on ? col : mix(col, '#7c859d', 0.8));
    shadow(x + 10, y + 17, 12);
    put(sprite(`${type}${st.team}|${tier}|${on}`, 28, 36, (s) => body(s, tone, T, tier)), x - 4, y - 15);
    if (on) live(tier);
    pip(st.team, x + 10, y + 16);
    if (!on) return meter(x + 2, y + 21, 16, 1 - st.wait / buildTime(type), WHITE, 2);
    if (st.hp < st.max) {
      const frac = st.hp / st.max;
      if (frac < 0.7) { S.R(x + 5, y + 11, 1, 4, INK); S.R(x + 6, y + 14, 1, 3, INK); S.R(x + 4, y + 13, 1, 1, INK); }
      if (frac < 0.4) { S.R(x + 14, y + 10, 1, 5, INK); S.R(x + 15, y + 14, 2, 1, INK); S.R(x + 12, y + 4, 1, 4, INK); S.R(x + 11, y + 7, 1, 2, INK); }
      meter(x + 2, y + 21, 16, frac, T, 2);
    }
  }

  /** The little Ash Obelisk an Obelisk Bearer plants, 14 x 24. */
  const obeliskSprite = () => sprite('ashObelisk', 14, 24, (s) => {
    s.E(6.5, 20, 6, 2.6, lit(OBSID, -0.3)); s.E(6.5, 19, 5.6, 2.2, ASH); s.R(3, 18, 3, 1, lit(ASH, 0.4));
    [1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 5, 5].forEach((half, j) => { s.R(7 - half, 1 + j, half * 2, 1, OBSID); s.R(7 - half, 1 + j, Math.max(1, half - 1), 1, lit(OBSID, 0.3)); s.R(6 + half, 1 + j, 1, 1, lit(OBSID, -0.5)); });
    s.R(6, 2, 1, 4, LILAC); s.R(6, 7, 2, 1, VIOLET); s.R(7, 8, 1, 2, VIOLET); s.R(5, 11, 4, 1, VIOLET); s.R(5, 13, 1, 3, VIOLET); s.R(8, 13, 1, 3, VIOLET); s.R(6, 14, 2, 1, LILAC);
  });

  /** A Rootling, 18 x 19: a bulb on two root feet, leaves for ears. f: 0 squashed, 1 stretched. */
  const rootlingSprite = (team, f) => sprite(`rootling${team}${f}`, 18, 19, (s) => {
    const T = TEAMS[team]?.color ?? EMERALD, bulb = '#b98a5a', y = f ? 0 : 1;
    s.R(5, 16 - f, 3, 2, BARK); s.R(10, 15 + f, 3, 2, BARK);
    for (const side of [-1, 1]) { const at = (dx, yy, w, h, c) => s.R(side < 0 ? 9 - dx - w : 9 + dx, yy + y, w, h, c); at(2, 3 - f, 3, 3, LEAF); at(4, 1 - f + (f ? 1 : 0), 3, 3, LEAF); at(6, 2, 2, 3, MOSS); at(3, 3, 2, 1, lit(LEAF, 0.5)); } // the ears
    s.ball(8.5, 11 + y, 5.6 + (f ? 0 : 0.6), 5 + f * 0.6, bulb); s.R(4, 13 + y, 10, 1, lit(bulb, -0.3)); s.R(4, 14 + y, 9, 1, T); s.R(8, 4 + y, 2, 3, MOSS); s.R(8, 3 + y, 1, 2, EMERALD);
    s.R(5, 9 + y, 3, 3, INK); s.R(10, 9 + y, 3, 3, INK); s.R(5, 9 + y, 1, 1, WHITE); s.R(10, 9 + y, 1, 1, WHITE); s.R(6, 10 + y, 1, 1, EMERALD); s.R(11, 10 + y, 1, 1, EMERALD); s.R(8, 12 + y, 2, 1, INK); s.R(4, 12 + y, 1, 1, BLUSH); s.R(13, 12 + y, 1, 1, BLUSH);
  });

  /** The Pear Sapling, 48 x 52: pale stone split by the roots of a bent little tree in winter blossom, a lantern on its lowest branch. */
  const saplingSprite = () => sprite('pearSapling', 48, 52, (s) => {
    const rock = '#a9adb8', D = lit(BARK, -0.4), L = lit(BARK, 0.35);
    s.E(23.5, 45, 20, 6, lit(rock, -0.45)); s.E(23.5, 43, 20, 6, rock); s.E(18, 41, 11, 3, lit(rock, 0.35)); dither(s, 29, 43, 11, 4, lit(rock, -0.25));
    for (const [x0, y0, x1, y1] of [[24, 42, 8, 46], [24, 42, 14, 40], [25, 43, 39, 47], [25, 42, 36, 40], [24, 43, 22, 49]]) { line(s, x0, y0 + 1, x1, y1 + 1, INK, 2); line(s, x0, y0, x1, y1, BARK, 2); line(s, x0, y0 - 1, (x0 + x1) / 2, (y0 + y1) / 2 - 1, L); } // the roots, and the splits they made
    for (let y = 18; y < 43; y++) { const bend = Math.round(Math.sin((y - 18) / 7) * 2.5), w = y > 37 ? 8 : y > 30 ? 6 : 4; s.R(24 + bend - w / 2, y, w, 1, BARK); s.R(24 + bend - w / 2, y, 1, 1, L); s.R(24 + bend + w / 2 - 2, y, 2, 1, D); if (y % 5 === 2) s.R(24 + bend - 1, y, 2, 1, D); }
    s.E(25, 33, 1.6, 2, D); line(s, 25, 24, 12, 16, BARK, 2); line(s, 25, 21, 37, 13, BARK, 2); line(s, 25, 19, 22, 8, BARK, 2); line(s, 14, 17, 7, 19, BARK); line(s, 33, 15, 40, 18, BARK); line(s, 25, 24, 13, 16, L); line(s, 24, 18, 22, 9, L);
    for (const [x, y, rx, ry] of [[12, 14, 8, 5], [35, 11, 9, 5.5], [22, 7, 10, 5.5], [7, 19, 4, 3], [41, 18, 4.5, 3]]) { s.E(x + 1, y + 1.4, rx, ry, '#c9849c'); s.E(x, y, rx, ry, BLUSH); s.E(x - 1.5, y - 1.2, rx - 2, ry - 1.6, PETAL); for (let k = 0; k < rx * 1.6; k++) { const px = x + (scatterX(k + x) - 0.5) * rx * 1.6, py = y + (scatterY(k + x) - 0.5) * ry * 1.5; s.R(px, py, 1, 1, k % 4 === 0 ? GOLD : k % 4 === 1 ? '#e79ab2' : k % 4 === 2 ? LEAF : WHITE); } } // blossom in clouds
    flower(s, 18, 8, true); flower(s, 31, 13, true); flower(s, 11, 13, true); flower(s, 38, 9); flower(s, 26, 4);
    s.R(40, 21, 1, 4, IRON); s.R(38, 25, 5, 1, IRON); s.R(38, 26, 5, 5, AMBER); s.R(39, 27, 2, 3, PALE); s.R(38, 26, 1, 5, IRON); s.R(42, 26, 1, 5, IRON); s.R(38, 31, 5, 1, IRON); // the lantern
  });

  /** The Provident Beacon, 34 x 52: a brass pylon off a sky-barge, stepped and riveted, anchor runes on its face. */
  const pylonSprite = () => sprite('bargeBeacon', 34, 52, (s) => {
    s.E(16.5, 46, 15, 5, lit(IRON, -0.4)); s.E(16.5, 44, 15, 5, IRON); s.E(13, 42.4, 9, 2.4, lit(IRON, 0.3)); for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + 0.2; s.R(16.5 + Math.cos(a) * 12.5, 44 + Math.sin(a) * 3.6, 2, 1, GOLD); }
    for (let y = 16; y < 44; y++) { const half = 4 + Math.floor((y - 16) / 6); s.R(17 - half, y, half * 2, 1, BRASS); s.R(17 - half, y, 2, 1, lit(BRASS, 0.5)); s.R(17 + half - 3, y, 3, 1, lit(BRASS, -0.35)); if (y % 2) s.R(17 + half - 4, y, 1, 1, lit(BRASS, -0.35)); }
    for (const y of [22, 30, 38]) { const half = 5 + Math.floor((y - 16) / 6); s.R(17 - half, y, half * 2, 2, IRON); s.R(17 - half, y, half * 2, 1, lit(STEEL, 0.25)); s.R(17 - half + 1, y, 1, 1, PALE); s.R(17 + half - 2, y, 1, 1, PALE); }
    s.R(16, 32, 2, 5, INK); s.R(14, 33, 6, 1, INK); s.R(13, 35, 1, 2, INK); s.R(20, 35, 1, 2, INK); s.R(14, 36, 6, 1, INK); s.R(16, 24, 2, 4, INK); s.R(15, 25, 4, 1, INK); // the anchors cut in it, lit from behind while the beacon turns
    s.R(10, 13, 14, 3, IRON); s.R(10, 13, 14, 1, lit(STEEL, 0.4)); s.R(12, 6, 10, 7, '#5a3a1e'); s.R(12, 6, 1, 7, BRASS); s.R(21, 6, 1, 7, lit(BRASS, -0.3)); s.R(16, 6, 1, 7, BRASS); s.R(11, 4, 12, 2, BRASS); s.R(11, 4, 12, 1, lit(BRASS, 0.5)); s.R(14, 2, 6, 2, BRASS); s.R(16, 1, 2, 1, PALE); // the lamp room and its cap
    s.R(5, 20, 7, 4, COPPER); s.R(3, 18, 3, 8, COPPER); s.R(3, 18, 1, 8, lit(COPPER, 0.5)); s.R(5, 20, 7, 1, lit(COPPER, 0.4)); s.R(4, 20, 1, 4, INK); // its horn
  });

  return {
    /** An Arc Beacon: a copper coil on a stone foot, lightning going round the ball at its head. Tier 2 crowns the coil in gold, Tier 3 adds two horns with an arc held between them. */
    arc_beacon(st, x, y, t = 0) {
      structure('arc_beacon', st, x, y, (s, c, T, tier) => {
        s.E(13.5, 31, 11, 4, c(lit(STONE, -0.45))); s.E(13.5, 29, 11, 4.6, c(STONE)); s.E(10, 27.6, 6, 2, c(lit(STONE, 0.4))); dither(s, 16, 29, 7, 3, c(lit(STONE, -0.3)));
        s.R(6, 25, 16, 4, c(IRON)); s.R(6, 25, 16, 1, c(lit(STEEL, 0.3))); s.R(6, 27, 16, 2, c(T)); s.R(6, 27, 16, 1, c(lit(T, 0.4)));
        s.R(11, 9, 6, 16, c(BRONZE)); // the coil: turn on turn of wire, each lit at its left end
        for (let y0 = 10; y0 < 25; y0 += 2) { const w = y0 > 18 ? 10 : 8; s.R(14 - w / 2, y0, w, 1, c(COPPER)); s.R(14 - w / 2, y0, 3, 1, c(lit(COPPER, 0.55))); s.R(14 + w / 2 - 2, y0, 2, 1, c(lit(COPPER, -0.4))); s.R(14 - w / 2 + 1, y0 + 1, w - 2, 1, c(lit(COPPER, -0.6))); }
        s.R(8, 8, 12, 2, c(tier >= 2 ? GOLD : COPPER)); s.R(8, 8, 12, 1, c(lit(tier >= 2 ? GOLD : COPPER, 0.6))); if (tier >= 2) { s.R(8, 17, 12, 1, c(GOLD)); s.R(8, 24, 12, 1, c(GOLD)); }
        s.ball(13.5, 5, 4, 3.6, c(ICE)); s.R(11, 3, 2, 1, c(WHITE)); s.R(11, 4, 1, 1, c(WHITE));
        if (tier >= 3) for (const side of [-1, 1]) { const at = (d, y0, h, col) => s.R(side < 0 ? 12 - d : 14 + d, y0, 2, h, col); at(6, 8, 3, c(IRON)); at(8, 4, 6, c(IRON)); at(8, 3, 1, c(ALARM)); at(8, 2, 1, c(GOLD)); }
      }, (tier) => {
        const cx = x + 10, cy = y - 10, f = Math.floor(t / 70);
        for (let k = 0; k < (tier >= 2 ? 3 : 2); k++) { const a = t / 420 + (k * TAU) / (tier >= 2 ? 3 : 2), r = 9 + hash(k, f) * 4; bolt(cx + Math.cos(a) * 4, cy + Math.sin(a) * 3, cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7, f + k * 13, tier >= 3 && k === 1 ? VIOLET : ICE, 4); }
        if (f % 5 < 2) bolt(cx - 4 + (f % 3) * 4, cy + 4, cx - 5 + (f % 2) * 10, y + 11, f, ICE, 6); // one runs down the coil to earth
        if (tier >= 3) bolt(cx - 8, cy - 2, cx + 8, cy - 2, f + 5, LILAC, 6);
        glow(cx, cy, tier >= 3 ? 20 : 15, ICE, 0.4 + (f % 2) * 0.12);
      });
    },

    /** A Hearth Lamp: a lantern hung from an iron post, warm light pooled under it. Tier 2 hangs a second lantern, Tier 3 rings it in a halo of warmth. */
    lamp(st, x, y, t = 0) {
      const tier = st.tier | 0, flick = 0.85 + 0.15 * Math.sin(t / 130) * Math.sin(t / 47);
      if (!(st.wait > 0)) { // the pool of light on the ground, in three steps, its rim in dots
        for (let k = 0; k < 3; k++) alpha(0.1 * flick, () => S.E(x + 10, y + 17, 26 - k * 7 + tier * 2, 13 - k * 3.5 + tier, k ? AMBER : HOT));
        alpha(0.5 * flick, () => oval(x + 10, y + 17, 26 + tier * 2, 13 + tier, AMBER, 4, t / 2400));
      }
      structure('lamp', st, x, y, (s, c, T, tr) => {
        const housing = (hx, hy) => { s.R(hx + 3, hy - 2, 1, 2, c(IRON)); s.R(hx + 1, hy, 5, 1, c(IRON)); s.R(hx, hy + 1, 7, 1, c(lit(STEEL, 0.2))); s.R(hx, hy + 2, 7, 8, c(IRON)); s.R(hx + 1, hy + 2, 5, 7, c('#8a4a20')); s.R(hx + 1, hy + 2, 1, 7, c(PALE)); s.R(hx, hy + 9, 7, 1, c(lit(IRON, 0.3))); s.R(hx + 1, hy + 10, 5, 1, c(lit(IRON, -0.3))); };
        s.E(13.5, 31, 8, 3.4, c(lit(STONE, -0.45))); s.E(13.5, 29.4, 8, 3.4, c(STONE)); s.E(11, 28.4, 4.4, 1.6, c(lit(STONE, 0.4)));
        s.R(9, 26, 10, 3, c(IRON)); s.R(9, 26, 10, 1, c(lit(STEEL, 0.35))); s.R(9, 28, 10, 1, c(T));
        s.R(12, 4, 3, 22, c(IRON)); s.R(12, 4, 1, 22, c(lit(STEEL, 0.35))); s.R(14, 5, 1, 21, c(lit(IRON, -0.4))); for (const y0 of [12, 20]) { s.R(11, y0, 5, 1, c(tr >= 2 ? GOLD : lit(STEEL, 0.3))); s.R(11, y0 + 1, 5, 1, c(lit(IRON, -0.3))); }
        s.R(11, 2, 5, 2, c(tr >= 3 ? ALARM : BRASS)); s.R(12, 1, 2, 1, c(PALE)); s.R(11, 2, 2, 1, c(PALE));
        s.R(15, 5, 7, 1, c(IRON)); s.R(15, 6, 2, 1, c(IRON)); s.R(21, 5, 1, 2, c(IRON)); housing(18, 8); if (tr >= 2) { s.R(5, 5, 7, 1, c(IRON)); s.R(10, 6, 2, 1, c(IRON)); housing(2, 8); }
        s.R(13, 14, 1, 5, c(T)); s.R(13, 14, 1, 1, c(lit(T, 0.5)));
      }, (tr) => {
        for (const lx of tr >= 2 ? [x + 17, x + 1] : [x + 17]) { flame(lx + 1, y + 1, 4, 5 + (Math.floor(t / 90 + lx) % 2), t / 110 + lx); glow(lx + 1, y - 2, 17, AMBER, 0.5 * flick); }
        if (tr >= 3) { // the warmth it gives: a halo turning over it, motes rising in it
          oval(x + 10, y + 17, 20, 9, GOLD, 5, -t / 900, 2);
          for (let k = 0; k < 6; k++) { const u = (t / 1800 + scatterY(k)) % 1; alpha(1 - u, () => S.R(x - 6 + scatterX(k) * 32, y + 18 - u * 28, 1, 1, k % 2 ? PALE : HOT)); }
        }
      });
    },

    /** A Scrap Press: slag goes in at the hopper and two rams crush it by turns, throwing sparks of gold. Tier 2 bands the frame in gold, Tier 3 stokes a furnace under the bed. */
    press(st, x, y, t = 0) {
      structure('press', st, x, y, (s, c, T, tier) => {
        s.R(3, 25, 22, 8, c(lit(IRON, -0.35))); s.R(3, 25, 22, 1, c(lit(STEEL, 0.2))); s.R(3, 28, 22, 2, c(T)); s.R(3, 28, 22, 1, c(lit(T, 0.4))); s.R(3, 32, 22, 1, c(lit(IRON, -0.6))); // the bed
        s.R(5, 12, 18, 13, c(SOOT)); dither(s, 6, 19, 16, 5, c(lit(SOOT, 0.12)));
        for (const px of [3, 12, 22]) { s.R(px, 8, 3, 17, c(IRON)); s.R(px, 8, 1, 17, c(lit(STEEL, 0.3))); s.R(px + 2, 8, 1, 17, c(lit(IRON, -0.45))); s.R(px, 11, 3, 1, c(tier >= 2 ? GOLD : STEEL)); s.R(px, 20, 3, 1, c(tier >= 2 ? GOLD : STEEL)); } // three posts
        s.R(2, 6, 24, 4, c(IRON)); s.R(2, 6, 24, 1, c(lit(STEEL, 0.5))); s.R(2, 9, 24, 1, c(lit(IRON, -0.5))); for (const px of [4, 9, 18, 23]) s.R(px, 7, 1, 1, c(PALE));
        rows(s, 1, c(BRONZE), [[5, 18], [6, 16], [7, 14], [8, 12], [9, 10]]); s.R(5, 1, 18, 1, c(lit(BRONZE, 0.55))); s.R(7, 1, 14, 1, c(INK)); for (const [px, w] of [[8, 3], [13, 2], [17, 3]]) { s.R(px, 1, w, 1, c(SLAG)); s.R(px, 1, 1, 1, c(LAVA)); } rows(s, 2, c(lit(BRONZE, -0.4)), [[19, 3], [18, 3], [17, 3], [16, 3]]); // the hopper
        if (tier >= 3) { s.R(8, 30, 12, 2, c('#5a2a22')); for (let k = 8; k < 20; k += 3) s.R(k, 30, 2, 2, c(HOT)); }
      }, (tier) => {
        for (const [k, px] of [[0, x + 2], [1, x + 11]]) { // the rams: up slowly, down hard, one after the other
          const u = (t / (tier >= 2 ? 850 : 1100) + k / 2) % 1, down = u < 0.6 ? 1 - u / 0.6 : u < 0.72 ? (u - 0.6) / 0.12 : 1, ry = y - 4 + Math.round(down * 6);
          S.R(px + 2, y - 5, 2, ry - y + 6, '#c3ccdb'); S.R(px + 3, y - 5, 1, ry - y + 6, STEEL); // the rod, then the head
          S.R(px, ry, 6, 5, INK); S.R(px, ry + 1, 6, 3, STEEL); S.R(px, ry + 1, 6, 1, lit(STEEL, 0.5)); S.R(px, ry + 3, 6, 1, tier >= 2 ? GOLD : lit(STEEL, -0.35));
          const squash = down > 0.85; S.R(px + 1, y + (squash ? 8 : 6), 4, squash ? 2 : 4, SLAG); S.R(px + 1, y + (squash ? 8 : 6), 2, 1, LAVA); S.R(px + 3, y + 9, 2, 1, squash ? GOLD : HOT);
          if (u > 0.7 && u < 0.95) for (let j = 0; j < 7; j++) { const v = (u - 0.7) / 0.25, a = -Math.PI * (0.1 + 0.8 * scatterX(j + k * 5)), d = 3 + v * 11; alpha(1 - v * 0.7, () => S.R(px + 3 + Math.cos(a) * d, y + 8 + Math.sin(a) * d * 0.7 + v * v * 5, j % 3 ? 1 : 2, 1, j % 2 ? GOLD : PALE)); } // sparks
        }
        if (tier >= 3) { glow(x + 10, y + 16, 15, HOT, 0.4 + 0.1 * Math.sin(t / 120)); const a = t / 500; dot(x + 10 + Math.cos(a) * 14, y + 2 + Math.sin(a) * 5, GOLD, 2); S.R(x + 10 + Math.cos(a) * 14, y + 2 + Math.sin(a) * 5, 1, 1, WHITE); } // and a Repair Spark waiting to go
      });
    },

    /** One piece of a blueprint's thumbnail, for blueprintPreview: (x, y) its cell, e its width, c the grid's pitch, q and m a quarter and a half of that, T the team's colour. Returns whether it knew the type. */
    thawBlueprintTile(type, x, y, e, c, q, m, T) {
      const mid = x + Math.floor(e / 2);
      switch (type) {
        case 'arc_beacon': S.R(x, y + e - q, e, q, STONE); S.R(mid - Math.floor(q / 2), y + q, q, Math.max(1, e - q * 2), COPPER); S.R(mid - q, y, q * 2, q, ICE); S.R(mid, y, 1, 1, WHITE); if (c > 5) { S.R(x, y + q, 1, 1, ICE); S.R(x + e - 1, y + q + 1, 1, 1, ICE); S.R(x, y + e - 1, e, 1, T); } return true;
        case 'lamp': S.R(x, y + m, e, Math.max(1, e - m), lit(AMBER, -0.55)); S.R(mid, y + q, 1, Math.max(1, e - q), IRON); S.R(mid - q, y, q * 2, Math.max(1, m), AMBER); S.R(mid - Math.floor(q / 2), y + Math.floor(q / 2), q, q, PALE); S.R(mid - q, y + e - 1, q * 2, 1, T); return true;
        case 'press': S.R(x, y, e, e, IRON); S.R(x, y, e, q, BRONZE); S.R(x + q, y + q, Math.max(1, m - q), Math.max(1, m - q), '#c3ccdb'); S.R(x + m, y + m, Math.max(1, q), Math.max(1, m - q), '#c3ccdb'); S.R(x + q, y + e - q - 1, Math.max(1, e - q * 2), 1, GOLD); S.R(x, y + e - 1, e, 1, T); return true;
        default: return false;
      }
    },

    /** A Trio Resonance's crest centred on (x, y): the icon in a soft gold light, a glint crossing its rim. */
    trioCrest(x, y, archetype, t = 0) {
      const u = Math.floor(t / 90) % 24;
      glow(x, y, 13, GOLD, 0.3 + 0.1 * Math.sin(t / 300));
      put(trioCrestIcon(archetype), x - 8, y - 8);
      for (let k = 0; k < 2; k++) { const a = t / 700 + k * Math.PI; S.R(x + Math.cos(a) * 9, y + Math.sin(a) * 9, 1, 1, k ? GOLD : PALE); }
      if (u < 6) star(x - 5 + u * 2, y - 6 + Math.floor(u / 3));
    },

    /** The Thaw's statuses on a hero or an AI enemy: soaked, marked, pollen (1 to 3 stacks), tethered. x, y: its feet. top: the height of its middle above y. size: 2 for a boss. */
    thawStatus(u, x, y, t = 0, top = 12, size = 1) {
      if (u.tethered > 0 || u.tethered === true) { // a band of dark ash drawn tight round the feet, its barbs turning
        for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU + t / 900, px = x + Math.cos(a) * 10 * size, py = y - 1 + Math.sin(a) * 4 * size; if (pass) S.R(px - 1, py - 1, 2, 2, k % 2 ? '#4a4156' : '#6f6480'); else S.R(px - 2, py - 2, 4, 4, INK); if (pass && k % 4 === 0) S.R(px, py - 3, 1, 2, '#c9b8d8'); }
        oval(x, y - 4 * size, 8 * size, 3 * size, '#4a4156', 2, -t / 700, 2);
      }
      if (u.soaked > 0) { // ripples underfoot, drops running off it
        for (let k = 0; k < 2; k++) { const v = (t / 1000 + k / 2) % 1; alpha(1 - v, () => oval(x, y, (4 + v * 9) * size, (2 + v * 3.6) * size, k ? AQUA : ICE, 2)); }
        for (let k = 0; k < 5; k++) { const v = (t / 650 + scatterY(k)) % 1, px = x + (scatterX(k) - 0.5) * 18 * size, py = y - top - 8 * size + v * (top + 6 * size); S.R(px - 1, py - 1, 3, 4, INK); S.R(px, py - 1, 1, 1, FOAM); S.R(px, py, 1, 2, k % 2 ? AQUA : '#5ab0ff'); }
      }
      if (u.pollen > 0) for (let k = 0; k < Math.min(3, Math.ceil(u.pollen)); k++) { // one mote going round it for each stack
        const a = t / 480 + (k * TAU) / 3, px = Math.round(x + Math.cos(a) * 12 * size), py = Math.round(y - top + Math.sin(a) * 6 * size), col = k % 2 ? GOLD : EMERALD;
        S.R(px - 2, py - 1, 5, 3, INK); S.R(px - 1, py - 2, 3, 5, INK); S.R(px - 1, py, 3, 1, col); S.R(px, py - 1, 1, 3, col); S.R(px, py, 1, 1, WHITE); S.R(px - Math.round(Math.cos(a + 1.2) * 4), py - Math.round(Math.sin(a + 1.2) * 2), 1, 1, col);
      }
      if (u.marked > 0) { // a gold diamond closing in and out round it, ticks at its corners: open in the middle, so the face shows
        const r = Math.round((14 + Math.sin(t / 160)) * size), cy = Math.round(y - top); x = Math.round(x);
        for (let pass = 0; pass < 2; pass++) for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let d = 0; d < r; d++) { if (d > r * 0.35 && d < r * 0.65) continue; S.R(x + i * d, cy + j * (r - d) + (pass ? 0 : 1), 1, 1, pass ? GOLD : INK); }
        for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { line(S, x + i * (r - 1), cy + j * (r - 1), x + i * (r + 1), cy + j * (r + 1), INK, 3); line(S, x + i * (r - 1), cy + j * (r - 1), x + i * r, cy + j * r, ALARM); S.R(x + i * (r + 1), cy + j * (r + 1), 1, 1, WHITE); }
      }
    },

    /**
     * What the Thaw's enemies and bosses show over their sprites. mid: the height of the middle; H, R the sprite's height and half
     * width on the canvas; scale 2 for a boss. e.stance: the Chorus's 'anvil', 'dart' or 'patch'. e.rings: the Hollow Star's
     * three Shroud rings from the inside out, over 0 while whole, and e.spin the middle of the first one's arc (the clock turns them without it). e.beam: its thermal beam ({ aim, age, start }, as the Void
     * Weaver's: age under 0 while it winds up). e.aim: the way a Warden Husk's shield faces. e.tetherTarget: where a Tetherer's
     * tendril holds, { x, y } in world units.
     */
    thawEnemyOver(e, x, y, t, mid, H, R, scale) {
      const f = Math.floor(t / 80);
      if (e.type === 'warden_husk' && Number.isFinite(e.aim)) { // an arc of bronze on the side it guards, a glint running along it
        const half = (sim.ENEMIES.warden_husk?.frontArc ?? Math.PI * 0.6) / 2, u = (((t / 900) % 1) * 2 - 1) * half;
        for (let pass = 0; pass < 2; pass++) for (let v = -half; v <= half; v += 0.07) { const a = e.aim + v, r = R + 5 - Math.abs(v) * 2, px = x + Math.cos(a) * r, py = mid + Math.sin(a) * r * 0.85; if (pass) S.R(px - 1, py - 1, 2, 2, Math.abs(v - u) < 0.16 ? WHITE : Math.abs(v) < 0.5 ? lit(BRONZE, 0.35) : BRONZE); else S.R(px - 2, py - 2, 4, 4, INK); }
      }
      if (e.type === 'tetherer' && Number.isFinite(e.tetherTarget?.x) && Number.isFinite(e.tetherTarget?.y)) { // the tendril: a rope of ash that writhes, barbed, violet light running up it
        const tx = x + (e.tetherTarget.x - e.x) * PX, ty = y + (e.tetherTarget.y - e.y) * PX - 8, len = Math.max(1, Math.hypot(tx - x, ty - mid)), nx = -(ty - mid) / len, ny = (tx - x) / len, n = Math.max(2, Math.round(len / 1.5));
        const at = (i) => { const u = i / n, w = Math.sin(u * 9 + t / 90) * Math.sin(u * Math.PI) * 4; return [x + (tx - x) * u + nx * w, mid + (ty - mid) * u + ny * w]; };
        for (let i = 0; i <= n; i++) { const [px, py] = at(i); S.R(px - 2, py - 2, 4, 4, INK); }
        for (let i = 0; i <= n; i++) { const [px, py] = at(i); S.R(px - 1, py - 1, 2, 2, (i - f) % 9 === 0 ? VIOLET : i % 2 ? '#4a4156' : '#6f6480'); if (i % 7 === 3) S.R(px + nx * 3, py + ny * 3, 1, 1, '#c9b8d8'); }
        oval(tx, ty, 6, 6, '#c9b8d8', 3, t / 200); dot(tx, ty, VIOLET);
      }
      if (e.type === 'chorus') { // the stance it is in, worn as an aura
        if (e.stance === 'anvil') { // a guard of gold: six plates going slowly round it
          alpha(0.12, () => S.E(x, mid, R + 4, H / 2 + 4, GOLD));
          for (let k = 0; k < 6; k++) { const a = t / 1400 + (k * TAU) / 6; for (let v = -0.32; v <= 0.32; v += 0.04) { const px = x + Math.cos(a + v) * (R + 6), py = mid + Math.sin(a + v) * (H / 2 + 5); S.R(px - 2, py - 2, 5, 5, INK); } for (let v = -0.32; v <= 0.32; v += 0.04) { const px = x + Math.cos(a + v) * (R + 6), py = mid + Math.sin(a + v) * (H / 2 + 5); S.R(px - 1, py - 1, 3, 3, (f + k) % 12 < 2 ? WHITE : GOLD); S.R(px - 1, py - 1, 1, 1, PALE); } }
        } else if (e.stance === 'dart') { // speed: crimson and cyan streaks chasing each other round it
          for (let k = 0; k < 8; k++) for (let d = 0; d < 9; d++) { const a = t / 190 + (k * TAU) / 8 - d * 0.045; alpha(1 - d / 9, () => S.R(x + Math.cos(a) * (R + 3 + (k % 2) * 5) - 1, mid + Math.sin(a) * (H / 2 + 2 + (k % 2) * 4) - 1, d < 3 ? 3 : 2, 2, d === 0 ? WHITE : k % 2 ? ICE : ALARM)); }
        } else if (e.stance === 'patch') { // mending: a ring of emerald, wisps of ash-light on it
          alpha(0.8, () => oval(x, mid, R + 4, H / 2 + 3, EMERALD, 3, -t / 800, 2));
          for (let k = 0; k < 6; k++) { const a = t / 700 + (k * TAU) / 6, px = x + Math.cos(a) * (R + 4), py = mid + Math.sin(a) * (H / 2 + 3); for (let d = 1; d < 6; d++) alpha(1 - d / 6, () => S.R(px, py - d * 1.6 + Math.sin(d + f) * 0.8, 1, 2, EMERALD)); S.E(px, py, 3.4, 3.4, INK); S.E(px, py, 2.4, 2.4, EMERALD); S.R(px - 1, py - 1, 1, 1, WHITE); }
        }
      }
      if (e.type === 'hollow_star') {
        if (e.beam) { // a fan of warning while it winds up, then a lane of white heat
          const D = sim.ENEMIES.hollow_star?.beam ?? {}, range = (D.range ?? 380) * PX, half = ((D.width ?? 38) * PX) / 2;
          if (e.beam.age < 0) {
            const frac = clamp(1 + e.beam.age / (D.windup ?? 1.1), 0, 1), start = e.beam.start ?? e.beam.aim ?? 0, sweep = D.sweep ?? Math.PI * 0.6;
            for (let k = 0; k <= 8; k++) for (let d = R; d < range; d += k % 8 ? 9 : 3) alpha(k % 8 ? 0.2 + frac * 0.4 : 0.6 + (f % 2) * 0.4, () => S.R(x + Math.cos(start + (sweep * k) / 8) * d - 1, mid + Math.sin(start + (sweep * k) / 8) * d - 1, 2, 2, k % 8 ? HOT : AMBER));
          } else {
            const ca = Math.cos(e.beam.aim ?? 0), sa = Math.sin(e.beam.aim ?? 0);
            for (const [w, col, a] of [[half + 2, ALARM, 0.45], [half, LAVA, 0.8], [half * 0.65, AMBER, 1], [half * 0.3, WHITE, 1]]) alpha(a, () => { for (let d = 12; d < range; d += 2) { const jit = w + (hash(d, f) - 0.5) * 2, n = Math.max(1, Math.ceil(jit)); for (let v = -n; v <= n; v += 2) S.R(x + ca * d - sa * v - 1, mid + sa * d + ca * v - 1, 2, 2, col); } });
            for (let k = 0; k < 8; k++) { const d = (scatterX(k + f) * 0.9 + 0.1) * range, v = (scatterY(k + f) - 0.5) * half * 4; S.R(x + ca * d - sa * v, mid + sa * d + ca * v, 1, 1, k % 2 ? GOLD : PALE); }
            glow(x + ca * range, mid + sa * range, 16, HOT, 0.6);
          }
        }
        const D = sim.ENEMIES.hollow_star?.rings ?? {}, width = D.arcWidth ?? Math.PI * 0.4, spin = e.spin ?? (t / 1000) * (D.spinSpeed ?? 0.9);
        for (let k = 0; k < 3; k++) { // the Shroud rings, each over the arc it blocks and a third of a turn from the last
          const r = R + 6 + k * 7, a0 = spin + (k * TAU) / 3 - width / 2, whole = (e.rings?.[k] ?? 0) > 0, n = Math.round(r * width);
          if (!whole) { for (let q = 0; q < 5; q++) { const a = a0 + (q / 4) * width; S.R(x + Math.cos(a) * r, mid + Math.sin(a) * r, 1, 1, ASH); } continue; } // broken: a few cinders left in its track
          for (let pass = 0; pass < 2; pass++) for (let q = 0; q <= n; q++) { const a = a0 + (q / n) * width, px = x + Math.cos(a) * r, py = mid + Math.sin(a) * r; if (!pass) S.R(px - 3, py - 3, 6, 6, INK); else { S.R(px - 2, py - 2, 4, 4, q % 9 === 4 ? VIOLET : '#3a3150'); S.R(px - 2, py - 2, 2, 2, q % 9 === 4 ? LILAC : '#6a5c8a'); } }
          for (const a of [a0, a0 + width]) dot(x + Math.cos(a) * r - 1, mid + Math.sin(a) * r - 1, AMBER, 2);
        }
      }
      this.thawStatus(e, x, y, t, H / 2, scale);
    },

    /** One of the Thaw's areas from the snapshot (s.zones) at (x, y): z.r its radius in world units, z.aim its bearing, z.ttl the time left (of z.windup, for what falls), z.hp and z.max its health. Returns whether it knew the kind. */
    thawZone(z, x, y, t = 0) {
      const T = TEAMS[z.team]?.color ?? GOLD, f = Math.floor(t / 90), R = (d) => (z.r ?? d) * PX, { HEROES: H, ENEMIES: E, ECLIPSES: X } = sim;
      switch (z.kind) {
        case 'breakwater': { // a crescent of water running along its bearing: deep behind, foam along the front
          const r = R(110), aim = z.aim ?? 0, half = (z.cone ?? H.loom?.q.arc ?? 1.6) / 2; // as wide and as far as the Surge hits
          for (let v = -half; v <= half; v += 1.2 / r) {
            const a = aim + v, ca = Math.cos(a), sa = Math.sin(a), thick = Math.round((1 - (v / half) ** 2) * r * 0.32) + 2, lip = r - 2 + Math.sin(v * 9 + t / 110) * 1.5;
            for (let d = 0; d < thick; d += 2) alpha(d > thick * 0.6 ? 0.5 : 0.9, () => S.R(x + ca * (lip - d) - 1, y + sa * (lip - d) - 1, 2, 2, d < 2 ? FOAM : d < thick * 0.3 ? ICE : d < thick * 0.6 ? AQUA : TEAL));
          }
          for (let k = 0; k < 18; k++) { const v = (scatterX(k) - 0.5) * 2 * half, u = (t / 420 + scatterY(k)) % 1; alpha(1 - u, () => S.R(x + Math.cos(aim + v) * (r - 7 + u * 7), y + Math.sin(aim + v) * (r - 7 + u * 7) - Math.sin(u * Math.PI) * 4, k % 3 ? 1 : 2, 1, k % 2 ? WHITE : ICE)); } // spray off the lip
          return true;
        }
        case 'maelstrom': { // a whirlpool: dark water drawn in along four arms of foam to a black eye
          const r = R(H.loom?.r.r ?? 190);
          alpha(0.45, () => S.E(x, y, r, r, DEEP)); alpha(0.45, () => S.E(x, y, r * 0.72, r * 0.72, '#153a4c')); alpha(0.6, () => S.E(x, y, r * 0.42, r * 0.42, '#0d2636'));
          alpha(0.9, () => ring(x, y, r, T, { gap: 4, a0: -t / 600 }));
          for (let arm = 0; arm < 4; arm++) for (let d = 5; d < r; d += 1.2) { const a = (arm * TAU) / 4 + Math.log(d / 4) * 2.1 + t / 420, w = d > r * 0.5 ? 3 : 2, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d; alpha(0.35 + 0.65 * (1 - d / r), () => { S.R(px - 1, py - 1, w, w, arm % 2 ? AQUA : TEAL); if (hash(Math.round(d), arm) < 0.4) S.R(px, py, 1, 1, FOAM); }); }
          for (let k = 0; k < 16; k++) { const u = 1 - ((t / 1500 + scatterY(k)) % 1), a = scatterX(k) * TAU + (1 - u) * 5, d = 4 + u * (r - 4); S.R(x + Math.cos(a) * d, y + Math.sin(a) * d, k % 3 ? 1 : 2, 1, k % 2 ? WHITE : ICE); } // flecks going down it
          S.E(x, y, 5, 5, '#06121c'); oval(x, y, 5, 5, ICE, 3, t / 120);
          return true;
        }
        case 'rootling': { // it hops: squashed on the ground, stretched in the air
          const max = z.max ?? H.vesper?.q.hp ?? 70, u = (t / 420 + (z.id | 0) * 0.37) % 1, up = Math.round(Math.sin(u * Math.PI) * 6), c = rootlingSprite(z.team, up > 2 ? 1 : 0);
          shadow(x, y, 7 - up / 3); put(c, x - 9, y - 17 - up);
          if (up < 1) { S.R(x - 9, y, 2, 1, LEAF); S.R(x + 7, y, 2, 1, LEAF); }
          if (z.hp < max) meter(x - 6, y - 25, 12, z.hp / max, T, 2);
          return true;
        }
        case 'canopy': case 'living_grove': { // a rootfield in bloom; a Living Grove is the larger, ringed in gold and rising with light
          const grove = z.kind === 'living_grove', r = R(z.r ?? (grove ? 240 : H.vesper?.r.r ?? 200)), n = Math.round(r / 2.2);
          alpha(0.16, () => S.E(x, y, r, r, grove ? '#a9c94a' : LEAF)); alpha(0.14, () => S.E(x, y, r * 0.65, r * 0.65, grove ? GOLD : EMERALD));
          const q = Math.round(r); put(sprite(`roots${grove ? 1 : 0}|${q}`, q * 2, q * 2, (s) => { for (let k = 0; k < 9; k++) root(s, q, q, (k / 9) * TAU + 0.3, q * (0.75 + 0.2 * scatterX(k)), k, grove ? '#8a6a34' : BARK); }), x - q, y - q); // too many dots to paint afresh each frame
          for (let k = 0; k < n; k++) { const a = scatterX(k) * TAU, d = Math.sqrt(scatterY(k)) * r * 0.92, px = Math.round(x + Math.cos(a) * d), py = Math.round(y + Math.sin(a) * d); if (k % 4 === 0) flower(S, px, py, k % 8 === 0); else { S.R(px, py, 3, 1, k % 3 ? LEAF : MOSS); S.R(px + 1, py - 1, 1, 1, lit(LEAF, 0.5)); } }
          ring(x, y, r, grove ? GOLD : MOSS, { thick: 2 }); alpha(0.9, () => ring(x, y, r - 3, grove ? EMERALD : T, { gap: 4, a0: t / 1400 }));
          for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU + t / 5000; flower(S, Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), k % 2 === 0); }
          for (let k = 0; k < 14; k++) { const u = (t / 2600 + scatterY(k + 5)) % 1, px = x + (scatterX(k + 5) - 0.5) * r * 1.7 + Math.sin(u * 7 + k) * 4; if (grove && k % 2) alpha(Math.sin(u * Math.PI), () => S.R(px, y + r * 0.4 - u * 40, 1, 2, k % 4 === 1 ? GOLD : EMERALD)); else alpha(Math.sin(u * Math.PI), () => petal(px, y - r * 0.6 + u * r * 1.2, k + f)); }
          return true;
        }
        case 'salvo': { // a barge shell called down: a gunner's reticle closing on the spot, the shell coming in on its streak
          const D = H.kestrel?.r ?? { r: 95, windup: 0.9 }, r = R(D.r), frac = 1 - clamp((z.ttl ?? 0) / (z.windup ?? D.windup), 0, 1), blink = Math.floor(t / (frac > 0.66 ? 60 : 120)) % 2, in2 = r * (1.5 - frac * 0.5);
          alpha(0.1 + frac * 0.2, () => S.E(x, y, r * frac, r * frac, HOT));
          alpha(blink ? 1 : 0.65, () => ring(x, y, r, AMBER, { gap: 3, thick: 2, a0: t / 500 }));
          for (let k = 0; k < 4; k++) { const a = (k * TAU) / 4 + (1 - frac) * 1.2, ca = Math.cos(a), sa = Math.sin(a); for (let d = in2 - 9; d < in2; d++) S.R(x + ca * d - 1, y + sa * d - 1, 2, 2, d > in2 - 3 ? WHITE : T); for (let d = 4; d < r * 0.5; d += 2) S.R(x + ca * d, y + sa * d, 1, 1, PALE); }
          dot(x - 1, y - 1, blink ? WHITE : ALARM, 2);
          if (frac > 0.35) falling(x, y, (frac - 0.35) / 0.65, 3, STEEL, HOT);
          return true;
        }
        case 'obelisk': { // haste going out from it in rings along the ground, runes lifting off it
          const D = E.obelisk_bearer?.obelisk ?? { r: 160, hp: 90 }, r = R(D.r), max = z.max ?? D.hp;
          alpha(0.07, () => S.E(x, y, r, r, VIOLET)); alpha(0.7, () => ring(x, y, r, VIOLET, { gap: 5, a0: t / 900 }));
          for (let k = 0; k < 3; k++) { const u = (t / 1500 + k / 3) % 1; alpha((1 - u) * 0.8, () => oval(x, y, 6 + u * (r - 6), 6 + u * (r - 6), k % 2 ? LILAC : VIOLET, 2, 0, u < 0.4 ? 2 : 1)); }
          shadow(x, y, 9); put(obeliskSprite(), x - 7, y - 21); glow(x, y - 10, 16, VIOLET, 0.4 + 0.15 * Math.sin(t / 200));
          for (let k = 0; k < 4; k++) { const u = (t / 1100 + k / 4) % 1; alpha(1 - u, () => { S.R(x - 9 + k * 6, y - 8 - u * 18, 1, 3, LILAC); S.R(x - 10 + k * 6, y - 7 - u * 18, 3, 1, VIOLET); }); }
          if (z.hp < max) meter(x - 8, y - 28, 16, z.hp / max, '#e58cff', 2);
          return true;
        }
        case 'shroud_meteor': { // slag out of the Shroud: the ground cracks red and gold where it will land
          const D = X.shroud_fall ?? { r: 95, windup: 1.4 }, r = R(D.r), frac = 1 - clamp((z.ttl ?? 0) / (z.windup ?? D.windup), 0, 1), blink = Math.floor(t / (frac > 0.66 ? 55 : 120)) % 2;
          alpha(0.12 + frac * 0.22, () => S.E(x, y, r * (0.3 + 0.7 * frac), r * (0.3 + 0.7 * frac), ALARM));
          for (let k = 0; k < 7; k++) { let a = (k / 7) * TAU + hash(k, z.id | 0), px = x, py = y; for (let d = 0; d < r * (0.25 + 0.7 * frac); d += 2) { a += (hash(k * 31 + d, 5) - 0.5) * 0.7; px += Math.cos(a) * 2; py += Math.sin(a) * 2; S.R(px - 1, py, 3, 2, INK); S.R(px, py, 1, 1, d < r * 0.4 * frac ? GOLD : LAVA); } }
          alpha(blink ? 1 : 0.6, () => { ring(x, y, r, ALARM, { gap: 3, thick: 3, a0: t / 350 }); ring(x, y, r - 4, GOLD, { gap: 5, a0: -t / 350 }); });
          if (frac > 0.3) falling(x, y, (frac - 0.3) / 0.7, 5, SLAG, LAVA);
          return true;
        }
        case 'blossom': { // Patch's healing bloom: a soft ring of petals opening and closing, crosses of green rising
          const r = R(80), open = 0.9 + 0.1 * Math.sin(t / 350);
          alpha(0.14, () => S.E(x, y, r, r, BLUSH)); alpha(0.14, () => S.E(x, y, r * 0.6, r * 0.6, GOOD));
          for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU + t / 3200, px = x + Math.cos(a) * r * 0.62 * open, py = y + Math.sin(a) * r * 0.62 * open; alpha(0.45, () => S.E(px, py, r * 0.2, r * 0.2, k % 2 ? PETAL : BLUSH)); }
          alpha(0.85, () => ring(x, y, r, BLUSH, { gap: 2, a0: t / 1800 })); alpha(0.8, () => ring(x, y, r - 3, T, { gap: 5, a0: -t / 1800 }));
          flower(S, Math.round(x), Math.round(y), true);
          for (let k = 0; k < 5; k++) { const u = (t / 1300 + k / 5) % 1, px = x + (scatterX(k + 2) - 0.5) * r * 1.3, py = y + (scatterY(k + 2) - 0.5) * r - u * 14; alpha(1 - u, () => { S.R(px - 1, py, 3, 1, GOOD); S.R(px, py - 1, 1, 3, GOOD); }); }
          for (let k = 0; k < 6; k++) { const a = t / 900 + k * 1.05; petal(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8, k + f); }
          return true;
        }
        default: return false;
      }
    },

    /** The Thaw's shrines, standing on (x, y): the Pear Sapling and the Provident Beacon. Returns whether it knew the kind. */
    thawShrine(shrine, x, y, t = 0) {
      switch (shrine.kind ?? shrine.type) {
        case 'root_shrine':
          shadow(x, y + 5, 21); put(saplingSprite(), x - 24, y - 43);
          glow(x + 17, y - 15, 20, AMBER, 0.5 + 0.08 * Math.sin(t / 110)); S.R(x + 16, y - 15 - (Math.floor(t / 120) % 2), 1, 2, WHITE);
          for (let k = 0; k < 8; k++) { const u = (t / 3400 + scatterY(k)) % 1; alpha(Math.min(1, (1 - u) * 2), () => petal(x - 18 + scatterX(k) * 34 + Math.sin(u * 8 + k) * 4, y - 36 + u * 42, k + Math.floor(t / 160))); } // petals coming down
          return true;
        case 'barge_beacon': {
          const a = t / 900, lx = x, ly = y - 35;
          shadow(x, y + 5, 16);
          const sweep = () => { for (const turn of [0, Math.PI]) { const ca = Math.cos(a + turn), sa = Math.sin(a + turn) * 0.45; for (let d = 6; d < 62; d += 2) { const w = 1 + Math.round(d * 0.16); alpha(0.42 * (1 - d / 62), () => S.R(lx + ca * d - 1, ly + sa * d - w, 2, w * 2, d < 26 ? PALE : AMBER)); } } }; // the light, both ways round
          sweep(); put(pylonSprite(), x - 17, y - 44);
          const facing = Math.sin(a), lamp = Math.abs(facing) > 0.7 ? WHITE : PALE;
          S.R(x - 4, ly - 2, 3, 6, AMBER); S.R(x, ly - 2, 4, 6, AMBER); S.R(x - 3 + Math.round((Math.cos(a) + 1) * 2.5), ly - 1, 2, 4, lamp); glow(lx, ly, 20, AMBER, 0.45 + 0.25 * Math.abs(facing));
          const rune = Math.floor(t / 260) % 3 ? GOLD : PALE; // the runes, lit from inside
          S.R(x - 1, y - 11, 2, 4, rune); S.R(x - 3, y - 10, 6, 1, rune); S.R(x - 3, y - 8, 6, 1, rune); S.R(x - 1, y - 19, 2, 3, rune);
          for (let k = 0; k < 3; k++) { const u = (t / 1500 + k / 3) % 1; alpha((1 - u) * 0.7, () => oval(x, y + 2, 16 + u * 12, 5 + u * 5, GOLD, 3)); }
          return true;
        }
        default: return false;
      }
    },

    /**
     * The Thaw's bursts, over art.js's own ring: p how far it has run (0 to 1), rad its radius now, r its full radius, col its
     * colour. What strikes along a line (harpoon, tether, a breakwater) reads f.aim. Returns whether it knew the kind.
     */
    thawFx(f, x, y, rad, r, p, col) {
      const id = f.id | 0, aim = f.aim ?? 0, ca = Math.cos(aim), sa = Math.sin(aim), step = Math.floor(p * 7);
      const each = (n, paint, a0 = id) => { for (let k = 0; k < n; k++) { const a = a0 + (k / n) * TAU; paint(k, Math.cos(a), Math.sin(a), a); } };
      g.globalAlpha = 1 - p;
      switch (f.kind) {
        case 'breakwater': { // the wave let go: three crescents of foam running out along the bearing, as wide as it hits
          const half = (f.cone ?? sim.HEROES.loom?.q.arc ?? 1.6) / 2;
          for (let c = 0; c < 3; c++) { const far = Math.max(3, rad - c * 5); for (let v = -half; v <= half; v += 1 / far) S.R(x + Math.cos(aim + v) * far - 1, y + Math.sin(aim + v) * far - 1, c ? 2 : 3, c ? 2 : 3, [FOAM, ICE, AQUA][c]); }
          for (let k = 0; k < 14; k++) { const v = (scatterX(k + id) - 0.5) * 2 * half, d = rad * (0.5 + 0.5 * scatterY(k + id)); S.R(x + Math.cos(aim + v) * d, y + Math.sin(aim + v) * d - Math.sin(p * Math.PI) * 8, 2, 1, k % 2 ? WHITE : ICE); }
          break;
        }
        case 'maelstrom': each(5, (k, _c, _s, a) => { for (let d = 3; d < rad; d += 1.5) { const b = a + d / 14 + p * 5; S.R(x + Math.cos(b) * d - 1, y + Math.sin(b) * d - 1, 2, 2, d > rad * 0.8 ? FOAM : k % 2 ? AQUA : TEAL); } }); S.E(x, y, 3 + p * 3, 3 + p * 3, DEEP); break;
        case 'rootling': // a pod splitting: husks and leaves thrown up, a sprout standing in the middle
          each(9, (k, c, s) => { const d = rad * (0.3 + 0.7 * scatterY(k + id)), up = Math.sin(p * Math.PI) * 9; S.R(x + c * d - 1, y + s * d * 0.7 - up - 1, 4, 3, INK); S.R(x + c * d, y + s * d * 0.7 - up, 2, 1, k % 3 ? LEAF : BARK); });
          S.R(x, y - 8 * p - 2, 1, 2 + Math.round(8 * p), MOSS); S.R(x - 3, y - 8 * p - 3, 3, 2, LEAF); S.R(x + 1, y - 8 * p - 4, 3, 2, EMERALD);
          break;
        case 'canopy': each(8, (k, _c, _s, a) => root(S, x, y, a, rad, k)); each(10, (k, c, s) => flower(S, Math.round(x + c * rad), Math.round(y + s * rad), k % 2 === 0), p); for (let k = 0; k < 10; k++) petal(x + (scatterX(k + id) - 0.5) * rad * 1.8, y + (scatterY(k + id) - 0.5) * rad - p * 16, k + step); break;
        case 'harpoon': { // a barbed iron head on a rope, run out along the bearing
          for (let d = 0; d < rad - 4; d++) { const w = Math.sin(d * 0.5 + p * 12) * 1.5 * (1 - p); S.R(x + ca * d - sa * w - 1, y + sa * d + ca * w - 1, 3, 3, INK); }
          for (let d = 0; d < rad - 4; d++) { const w = Math.sin(d * 0.5 + p * 12) * 1.5 * (1 - p); S.R(x + ca * d - sa * w, y + sa * d + ca * w, 1, 1, d % 4 < 2 ? LINEN : BRASS); }
          for (let pass = 0; pass < 2; pass++) for (let d = 0; d < 8; d++) for (const v of d > 4 ? [0] : [-(4 - d) * 0.8, 0, (4 - d) * 0.8]) { const px = x + ca * (rad - 5 + d) - sa * v, py = y + sa * (rad - 5 + d) + ca * v; if (pass) S.R(px - 0.5, py - 0.5, 2, 2, d > 5 ? WHITE : STEEL); else S.R(px - 1.5, py - 1.5, 4, 4, INK); }
          if (p > 0.6) star(x + ca * rad, y + sa * rad);
          break;
        }
        case 'salvo': { // the shell home: a flash, a ball of fire, plate and rivets thrown out
          const fr = Math.max(2, rad * 0.6 * (1 - p * 0.5));
          S.E(x, y, fr + 2, fr * 0.85 + 2, ALARM); S.E(x, y, fr, fr * 0.8, p < 0.35 ? PALE : HOT); S.E(x, y - 1, fr * 0.55, fr * 0.45, p < 0.35 ? WHITE : GOLD);
          each(12, (k, c, s) => { const d = rad * (0.5 + 0.7 * p) * (k % 2 ? 1 : 0.75); S.R(x + c * d - 1, y + s * d - Math.sin(p * Math.PI) * 6 - 1, 4, 4, INK); S.R(x + c * d, y + s * d - Math.sin(p * Math.PI) * 6, 2, 2, k % 3 ? BRASS : STEEL); });
          each(6, (k, c, s) => S.E(x + c * rad * 0.8, y + s * rad * 0.6 - p * 12, 2 + p * 3, 2 + p * 2, ASH), id + 0.5);
          break;
        }
        case 'arc_chain': // forks from the middle to the rim, struck afresh as they fade, a spark at the end of each; one long one along a bearing
          g.globalAlpha = 1 - p * 0.7;
          if (f.aim != null) { bolt(x, y, x + ca * r, y + sa * r, id + step, ICE, 9); star(x + ca * r, y + sa * r); }
          else each(4, (k, c, s) => { const d = rad * (0.7 + 0.3 * hash(k, id)); bolt(x, y, x + c * d, y + s * d, id + step * 9 + k, k % 2 ? VIOLET : ICE, 8); S.R(x + c * d - 1, y + s * d - 1, 3, 3, WHITE); });
          S.R(x - 2, y - 2, 4, 4, WHITE);
          break;
        case 'repair_spark': each(8, (k, c, s) => { const d = rad * (0.35 + 0.65 * p); S.R(x + c * d - 1, y + s * d - 1, 3, 3, INK); S.R(x + c * d, y + s * d, 1, 1, k % 2 ? GOLD : PALE); }, p * 4); for (let k = 0; k < 3; k++) { const px = x + (k - 1) * 7, py = y - p * 14 - (k % 2) * 4; S.R(px - 2, py - 1, 5, 3, INK); S.R(px - 1, py - 2, 3, 5, INK); S.R(px - 1, py, 3, 1, GOOD); S.R(px, py - 1, 1, 3, GOOD); } break;
        case 'foghorn': // the horn: broad rings of brass going out one behind another, broken into bars like a held note
          for (let k = 0; k < 4; k++) { const d = rad * (1 - k * 0.22), n = Math.max(12, Math.round(d * 1.6)); if (d < 3) continue; for (let q = 0; q < n; q++) if (q % 8 < 5) { const a = (q / n) * TAU + k * 0.3; S.R(x + Math.cos(a) * d - 1, y + Math.sin(a) * d - 1, 3, 3, k % 2 ? GOLD : BRASS); if (q % 8 === 2) S.R(x + Math.cos(a) * d - 1, y + Math.sin(a) * d - 1, 1, 1, PALE); } }
          S.E(x, y, 4, 4, BRASS); S.R(x - 1, y - 1, 2, 2, WHITE);
          break;
        case 'tether': // a tendril lashing out, or tearing loose: it coils tighter as it goes, scattering barbs
          for (let d = 0; d < rad; d++) { const w = Math.sin(d * 0.35 + p * 10) * (2 + d * 0.08); S.R(x + ca * d - sa * w - 1, y + sa * d + ca * w - 1, 3, 3, d % 3 ? '#3a3444' : '#6f6480'); if (d % 6 === 3) S.R(x + ca * d - sa * (w + 3), y + sa * d + ca * (w + 3), 1, 1, '#c9b8d8'); }
          each(6, (k, c, s) => S.R(x + ca * rad + c * p * 9, y + sa * rad + s * p * 9, 2, 2, k % 2 ? VIOLET : '#c9b8d8'));
          break;
        case 'obelisk': each(6, (k, c, s) => { const d = rad * 0.7; line(S, x + c * d * 0.3, y + s * d * 0.3, x + c * d, y + s * d, VIOLET); S.R(x + c * d - 1, y + s * d - 6 * p - 2, 3, 5, INK); S.R(x + c * d, y + s * d - 6 * p - 1, 1, 3, LILAC); }); for (let j = 0; j < 22 * (1 - p); j++) S.R(x - 2, y - j, 4, 1, j % 4 ? VIOLET : LILAC); break; // it is driven in: runes jump out of the ground
        case 'stance_shift': // the Chorus changes face: gold, crimson and emerald go round and one another
          [GOLD, ALARM, EMERALD].forEach((c, k) => { const a = p * 5 + (k * TAU) / 3, px = Math.round(x + Math.cos(a) * rad * 0.6), py = Math.round(y + Math.sin(a) * rad * 0.6); ring(x, y, rad * 0.85, c, { turn: 0.25, a0: a, thick: 3 }); rows(S, py - 4, INK, [[px - 3, 7], [px - 4, 9], [px - 4, 9], [px - 4, 9], [px - 4, 9], [px - 3, 7], [px - 2, 5], [px - 1, 3]]); rows(S, py - 3, c, [[px - 3, 7], [px - 3, 7], [px - 3, 7], [px - 3, 7], [px - 2, 5], [px - 1, 3]]); S.R(px - 2, py - 1, 2, 1, INK); S.R(px + 1, py - 1, 2, 1, INK); });
          break;
        case 'ring_break': // a Shroud ring gone: its plates fly out turning, light through the gap
          each(10, (k, c, s) => { const d = rad * (0.6 + 0.5 * p), u = k + p * 8, px = x + c * d, py = y + s * d; line(S, px - Math.cos(u) * 4, py - Math.sin(u) * 4, px + Math.cos(u) * 4, py + Math.sin(u) * 4, INK, 4); line(S, px - Math.cos(u) * 3, py - Math.sin(u) * 3, px + Math.cos(u) * 3, py + Math.sin(u) * 3, k % 3 ? '#6a5c8a' : VIOLET, 2); });
          each(8, (k, c, s) => { for (let d = rad * 0.2; d < rad * 0.7; d += 2) S.R(x + c * d, y + s * d, 1, 1, k % 2 ? AMBER : PALE); }, id + 0.3);
          break;
        case 'shroud_meteor': // it lands: white heat, a crown of slag, cracks left in the ground
          each(7, (k, c, s) => line(S, x, y, x + c * rad, y + s * rad * 0.8, k % 2 ? INK : LAVA, 2)); { const fr = Math.max(2, rad * 0.55 * (1 - p * 0.6)); S.E(x, y, fr + 2, fr * 0.8 + 2, LAVA); S.E(x, y, fr, fr * 0.8, p < 0.3 ? WHITE : AMBER); }
          each(11, (k, c, s) => { const d = rad * (0.4 + 0.8 * p), up = Math.sin(p * Math.PI) * 16 * scatterY(k); S.R(x + c * d - 2, y + s * d * 0.8 - up - 2, 5, 5, INK); S.R(x + c * d - 1, y + s * d * 0.8 - up - 1, 3, 3, k % 3 ? SLAG : GOLD); S.R(x + c * d - 1, y + s * d * 0.8 - up - 1, 1, 1, HOT); }, id + 0.4);
          break;
        case 'tide_surge': // the Ringwater comes in: rollers one behind another, white along the top
          for (let k = 0; k < 3; k++) { const d = Math.max(3, rad - k * 7); for (let q = 0, n = Math.round(d * 3); q < n; q++) { const a = (q / n) * TAU, w = Math.sin(a * 9 + p * 8 + k) * 2; S.R(x + Math.cos(a) * (d + w) - 1, y + Math.sin(a) * (d + w) - 1, 2, 2, w > 1 ? FOAM : k ? TEAL : AQUA); } }
          for (let k = 0; k < 12; k++) S.R(x + (scatterX(k + id) - 0.5) * rad * 2, y + (scatterY(k + id) - 0.5) * rad * 1.6 - p * 8, 1, 2, k % 2 ? ICE : WHITE);
          break;
        case 'crystal_pulse': // a facet of light, six-sided, going out through the vein, splinters at its corners
          for (const [d, c] of [[rad, ICE], [rad * 0.7, AMBER], [rad * 0.42, WHITE]]) each(6, (k, c0, s0, a) => line(S, x + c0 * d, y + s0 * d, x + Math.cos(a + TAU / 6) * d, y + Math.sin(a + TAU / 6) * d, c, d === rad ? 2 : 1), p * 0.6);
          each(6, (k, c, s) => { const px = Math.round(x + c * rad), py = Math.round(y + s * rad); S.R(px - 2, py - 4, 5, 9, INK); S.R(px - 1, py - 3, 3, 7, k % 2 ? ICE : AMBER); S.R(px - 1, py - 3, 1, 5, WHITE); }, p * 0.6);
          break;
        case 'grove_bloom': // the pear flowers all at once: petals spiralling out, a ring of gold, blossom left on it
          ring(x, y, rad * 0.8, GOLD, { gap: 2 }); each(8, (k, _c, _s, a) => root(S, x, y, a, rad * 0.7, k, '#8a6a34'));
          each(12, (k, c, s) => flower(S, Math.round(x + c * rad * 0.8), Math.round(y + s * rad * 0.8), k % 2 === 0), p * 1.5);
          for (let k = 0; k < 22; k++) { const d = rad * (0.2 + 0.95 * scatterY(k + id)), a = scatterX(k + id) * TAU + p * 3; petal(x + Math.cos(a) * d, y + Math.sin(a) * d - p * 10, k + step); }
          break;
        default: g.globalAlpha = 1; return false;
      }
      g.globalAlpha = 1;
      return true;
    },

    /** A Thaw synergy's [dim, bright] colours, or null for one it does not know. */
    thawConduitColor(kind) { return Object.hasOwn(THAW_CONDUIT_COL, kind) ? THAW_CONDUIT_COL[kind] : null; },
  };
}
