// The expansion's pixel art, drawn in code like the rest: the four biomes' ground, terrain hazards and ability zones, the
// three new heroes and the alternate aspects, the Flame Mortar, the Scrap Relay and the Jump Pad, the new AI enemies and
// bosses, the Armored Convoy, the Merchant's Anvil, twelve Relic icons, three Eclipses' weather, the new bursts, pings,
// the death heatmap, each biome's ambient air, blueprint thumbnails and the end screen's trend chart. art.js binds its colours and primitives here once (bindArt) and spreads createExtraArt's
// painters into its own, so both files share one palette and one sprite cache, and setPalette empties both.
import { WORLD, ARENA, STRUCTS, ENEMIES, ECLIPSES, TEAMS, CONVOY_DEF, clamp, inArena } from './sim.js';
import * as sim from './sim.js'; // tables that may not be there yet (HEROES' new rows, PINGS): read this way a missing one is undefined
import { generateMap } from './maps.js';
import { PING_WHEEL, BUILD_WHEEL } from './pings.js';
import { paintThawTerrain } from './art-thaw-biomes.js';

let INK, STEEL, SKIN, GOLD, ALARM, GOOD, ICE, HOT, VIOLET, WHITE, EMERALD, MAGENTA, PX, lit, mix, hash, sprite, newCanvas, pen, scatterX, scatterY, wrap;
/** art.js hands over its colours and drawing primitives as it loads. Nothing here may run before this. */
export function bindArt(kit) {
  ({ INK, STEEL, SKIN, GOLD, ALARM, GOOD, ICE, HOT, VIOLET, WHITE, EMERALD, MAGENTA, PX, lit, mix, hash, sprite, newCanvas, pen, scatterX, scatterY, wrap } = kit);
}

const TAU = Math.PI * 2;
// The expansion's own colours. None is a HUD token: those come from art.js.
const LAVA = '#ff6a2a', BASALT = '#3a3040', ASH = '#6b6470', MOSS = '#5f8f4a', LEAF = '#7dbb55', BARK = '#6b4428', COPPER = '#b07a48';
const BONE = '#e3d9b0', VOID = '#2a1840', VOIDL = '#5a3a8a', PALE = '#fff4b8', BLOOD = '#d9423f', SEA = '#2f5d6e', FROSTED = '#cdeef8', AZURE = '#56b4e9', STONE = '#8c8f9e';
const rows = (s, y, col, spans) => spans.forEach(([x, w], j) => s.R(x, y + j, w, 1, col)); // one [x, width] for each row down from y
/** A line of w by w dots from (x0, y0) to (x1, y1), on any pen. */
const line = (s, x0, y0, x1, y1, col, w = 1) => {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) s.R(x0 + ((x1 - x0) * i) / n - (w - 1) / 2, y0 + ((y1 - y0) * i) / n - (w - 1) / 2, w, w, col);
};

// ------------------------------------------------------------------------------------------------ the Relics' icons

/** The twelve Relics added with the expansion, each 16 x 16 with a pixel free all round for the outline. */
export const EXTRA_RELIC_ICONS = {
  cryo_core(s) { // a six-pointed crystal of ice in a steel ring
    s.E(7.5, 7.5, 6.5, 6.5, STEEL); s.E(7.5, 7.5, 5.2, 5.2, '#2c4a6e'); s.E(6.5, 6.5, 6, 6, lit(STEEL, 0.35)); s.E(7.5, 7.5, 5.2, 5.2, '#2c4a6e');
    s.R(7, 3, 2, 10, ICE); s.R(3, 7, 10, 2, ICE);
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { s.R(7 + i * 2, 7 + j * 2, 2, 2, ICE); s.R(7 + i * 3, 7 + j * 3, 2, 2, lit(ICE, -0.2)); }
    s.R(6, 6, 4, 4, '#bfe9ff'); s.R(7, 7, 2, 2, WHITE); s.R(7, 3, 1, 3, WHITE);
  },
  ember_heart(s) { // a heart of glowing coal, a flame standing on it
    rows(s, 5, LAVA, [[2, 4], [1, 6], [1, 14], [1, 14], [2, 12], [3, 10], [4, 8], [5, 6], [6, 4], [7, 2]]); rows(s, 5, LAVA, [[10, 4], [9, 6]]);
    rows(s, 7, HOT, [[3, 4], [3, 10], [4, 8], [5, 6], [6, 4]]); s.R(4, 7, 2, 1, PALE); s.R(7, 10, 2, 2, GOLD); s.R(7, 10, 1, 1, WHITE);
    rows(s, 1, '#ff7a2f', [[7, 1], [7, 2], [6, 3], [6, 4]]); s.R(7, 3, 1, 2, GOLD); s.R(2, 13, 1, 1, '#8a2f55'); s.R(13, 9, 1, 2, lit(LAVA, -0.4));
  },
  ricochet(s) { // a round glancing off a plate: its path in dashes, a spark where it struck
    s.R(1, 12, 14, 2, STEEL); s.R(1, 12, 14, 1, lit(STEEL, 0.45)); s.R(1, 13, 14, 1, lit(STEEL, -0.35));
    for (let i = 0; i < 4; i++) { s.R(2 + i, 2 + i * 2, 1, 2, i % 2 ? '#c3ccdb' : '#dfe6f0'); s.R(9 + i, 9 - i * 2, 1, 2, i % 2 ? '#dfe6f0' : '#c3ccdb'); }
    s.R(6, 10, 3, 2, GOLD); s.R(7, 9, 1, 1, WHITE); s.R(5, 9, 1, 1, PALE); s.R(9, 9, 1, 1, PALE);
    s.R(12, 1, 3, 3, '#d9a441'); s.R(12, 1, 1, 3, lit('#d9a441', 0.45)); s.R(14, 2, 1, 1, STEEL);
  },
  aegis_weave(s) { // a hexagonal shield woven from strands of blue and gold
    rows(s, 2, AZURE, [[5, 6], [4, 8], [3, 10], [2, 12], [2, 12], [2, 12], [2, 12], [3, 10], [4, 8], [5, 6], [6, 4]]);
    for (let k = 0; k < 5; k++) { s.R(3 + k * 2, 4 + (k % 2), 1, 7, GOLD); s.R(3, 4 + k * 2, 10, 1, k % 2 ? lit(AZURE, 0.4) : lit(AZURE, -0.3)); }
    s.R(5, 2, 6, 1, '#bfe9ff'); s.R(7, 6, 2, 2, WHITE);
  },
  bounty_hunter(s) { // a gold coin under a crosshair
    s.ball(7.5, 8.5, 5, 5, GOLD); s.R(7, 6, 2, 5, lit(GOLD, -0.4)); s.R(6, 6, 1, 5, PALE);
    s.R(7, 1, 2, 4, ALARM); s.R(7, 12, 2, 3, ALARM); s.R(1, 8, 4, 2, ALARM); s.R(11, 8, 4, 2, ALARM);
    s.R(2, 2, 2, 1, WHITE); s.R(2, 2, 1, 2, WHITE); s.R(12, 2, 2, 1, WHITE); s.R(13, 2, 1, 2, WHITE);
  },
  adrenaline(s) { // a syringe of red, its needle down to the left, a drop at the tip
    for (let i = 0; i < 6; i++) { s.R(5 + i, 9 - i, 3, 3, '#dfe6f0'); s.R(6 + i, 9 - i, 1, 1, ALARM); }
    for (let i = 0; i < 4; i++) s.R(6 + i, 9 - i, 2, 2, ALARM);
    s.R(10, 2, 4, 1, STEEL); s.R(12, 1, 1, 4, STEEL); s.R(13, 0, 1, 2, lit(STEEL, 0.4)); // the plunger
    for (let i = 0; i < 3; i++) s.R(2 + i, 12 - i, 1, 1, '#c3ccdb'); s.R(1, 13, 1, 2, BLOOD); s.R(1, 14, 1, 1, '#ff9a8f');
    s.R(6, 7, 1, 1, WHITE);
  },
  siege_breaker(s) { // a war hammer splitting a block of stone
    s.R(1, 9, 9, 6, STONE); s.R(1, 9, 9, 1, lit(STONE, 0.4)); s.R(1, 12, 9, 1, lit(STONE, -0.4)); s.R(5, 9, 1, 3, INK); s.R(4, 12, 1, 3, INK); s.R(6, 11, 1, 2, INK);
    for (let i = 0; i < 7; i++) s.R(6 + i, 9 - i, 2, 2, BARK);
    s.R(9, 1, 6, 4, STEEL); s.R(9, 1, 6, 1, lit(STEEL, 0.5)); s.R(9, 4, 6, 1, lit(STEEL, -0.4)); s.R(14, 1, 1, 4, WHITE);
    s.R(3, 8, 1, 1, GOLD); s.R(8, 7, 1, 1, GOLD); s.R(2, 7, 1, 1, PALE);
  },
  phase_cloak(s) { // a hooded cloak whose hem fades into scattered pixels
    rows(s, 1, VIOLET, [[6, 4], [5, 6], [4, 8], [4, 8], [3, 10], [3, 10], [3, 10], [2, 12]]);
    s.E(7.5, 5, 2.6, 2.6, INK); s.R(6, 4, 1, 1, ICE); s.R(9, 4, 1, 1, ICE);
    s.R(4, 3, 1, 6, '#ecd0ff'); s.R(9, 8, 3, 1, lit(VIOLET, -0.35));
    for (let j = 9; j < 15; j++) for (let i = 2; i < 14; i++) if (hash(i, j) < 0.75 - (j - 9) * 0.12) s.R(i, j, 1, 1, (i + j) % 3 ? VIOLET : '#ecd0ff');
  },
  tesla_pylon(s) { // a thin copper tower under a ball, two arcs thrown off it
    s.R(4, 13, 8, 2, STEEL); s.R(6, 7, 4, 6, COPPER); s.R(7, 5, 2, 2, COPPER); for (let y = 8; y < 13; y += 2) s.R(6, y, 4, 1, lit(COPPER, -0.45));
    s.ball(8, 3, 2.6, 2.2, ICE);
    line(s, 5, 3, 2, 5, ICE); line(s, 2, 5, 3, 8, WHITE); line(s, 11, 2, 14, 4, ICE); line(s, 14, 4, 12, 7, WHITE);
  },
  scrap_magnet(s) { // a red horseshoe magnet pulling a gold nut
    rows(s, 2, BLOOD, [[2, 4], [2, 4], [2, 4], [2, 4], [2, 4], [3, 10], [4, 8], [5, 6]]); rows(s, 2, BLOOD, [[10, 4], [10, 4], [10, 4], [10, 4], [10, 4]]);
    s.R(2, 2, 4, 2, '#dfe6f0'); s.R(10, 2, 4, 2, '#dfe6f0'); s.R(3, 4, 1, 4, '#ff9a8f');
    s.R(6, 12, 4, 3, GOLD); s.R(6, 12, 4, 1, PALE); s.R(7, 13, 2, 1, INK); s.R(7, 1, 1, 2, GOLD); s.R(8, 3, 1, 2, lit(GOLD, -0.2));
  },
  berserker(s) { // two crossed axes, their edges wet red
    for (let i = 0; i < 11; i++) { s.R(2 + i, 3 + i, 2, 2, BARK); s.R(12 - i, 3 + i, 2, 2, lit(BARK, 0.2)); }
    rows(s, 1, '#dfe6f0', [[1, 4], [0, 5], [0, 5], [1, 3]]); rows(s, 1, '#dfe6f0', [[11, 4], [11, 5], [11, 5], [12, 3]]);
    s.R(0, 2, 1, 2, ALARM); s.R(15, 2, 1, 2, ALARM); s.R(1, 1, 1, 1, WHITE); s.R(14, 1, 1, 1, WHITE); s.R(7, 7, 2, 2, ALARM);
  },
  chrono_shard(s) { // an hourglass in gold, its sand running, a crack across the glass
    s.R(3, 1, 10, 2, GOLD); s.R(3, 13, 10, 2, GOLD); s.R(3, 1, 10, 1, PALE); s.R(3, 14, 10, 1, lit(GOLD, -0.35));
    rows(s, 3, '#bfe9ff', [[4, 8], [5, 6], [6, 4], [7, 2], [7, 2], [6, 4], [5, 6], [4, 8], [4, 8], [4, 8]]);
    rows(s, 4, ICE, [[5, 6], [6, 4]]); s.R(7, 7, 2, 4, ICE); rows(s, 10, ICE, [[6, 4], [5, 6], [4, 8]]);
    s.R(10, 4, 1, 1, WHITE); s.R(9, 5, 1, 1, WHITE); s.R(10, 6, 1, 1, WHITE); s.R(3, 3, 1, 10, lit(GOLD, -0.2)); s.R(12, 3, 1, 10, lit(GOLD, -0.2));
  },
};

// ------------------------------------------------------------------------------------------------ heroes

/** The new heroes' faces and gear, painted over the body heroSprite gives every hero. cx: the sprite's middle. */
export const EXTRA_HERO_ART = {
  cinder(s, cx, T) { // the Pyromancer: a deep hood with flames licking from it, ember eyes in the dark, fire held in the right hand
    const robe = '#5a2a22', hood = lit(T, -0.35);
    s.R(cx - 4, 13, 8, 9, robe); s.R(cx - 4, 13, 8, 1, lit(robe, 0.3)); s.R(cx - 1, 14, 2, 7, HOT); s.R(cx - 1, 14, 1, 7, GOLD);
    s.E(cx + 8, 17.5, 2.6, 3, LAVA); s.E(cx + 8, 18, 1.6, 2, GOLD); s.R(cx + 8, 14, 1, 2, LAVA); s.R(cx + 7, 18, 1, 1, PALE);
    s.ball(cx, 8, 6.5, 6.5, hood); s.E(cx, 9.5, 3.8, 3.2, INK); s.R(cx - 2, 9, 1, 1, HOT); s.R(cx + 1, 9, 1, 1, HOT); s.R(cx - 2, 9, 1, 1, GOLD);
    s.R(cx - 1, 0, 2, 2, LAVA); s.R(cx, 1, 1, 1, GOLD); s.R(cx - 5, 3, 2, 2, LAVA); s.R(cx - 5, 4, 1, 1, GOLD); s.R(cx + 3, 2, 2, 2, LAVA); s.R(cx + 4, 2, 1, 1, GOLD);
    s.R(cx - 6, 12, 12, 1, lit(T, 0.3)); s.R(cx - 4, 11, 1, 2, lit(T, 0.45));
  },
  prism(s, cx, T) { // the Marksman: a padded vest, a strap across, a helmet with a visor cut from a prism
    const vest = '#3d4660', helm = '#c3ccdb';
    s.R(cx - 4, 13, 8, 8, vest); s.R(cx - 4, 13, 8, 1, lit(vest, 0.35)); s.R(cx - 3, 15, 6, 1, T); s.R(cx - 3, 18, 6, 1, T);
    for (let i = 0; i < 7; i++) s.R(cx - 5 + i, 13 + i, 2, 1, i % 3 ? COPPER : lit(COPPER, 0.35));
    s.ball(cx, 7.5, 5.8, 6, helm); s.R(cx - 5, 4, 10, 1, lit(helm, 0.5));
    s.R(cx - 4, 7, 8, 3, INK); s.R(cx - 3, 8, 2, 1, ICE); s.R(cx - 1, 8, 2, 1, VIOLET); s.R(cx + 1, 8, 2, 1, GOLD); s.R(cx - 1, 9, 2, 1, WHITE);
    s.R(cx + 5, 2, 1, 6, STEEL); s.R(cx + 5, 1, 2, 1, ICE); s.R(cx + 6, 1, 1, 1, WHITE);
  },
  bramble(s, cx, T) { // the Controller: a cloak of leaves, a hood with antlers of twig, a staff with a thorned bulb
    const face = '#c9a27a';
    s.R(cx - 9, 6, 2, 16, BARK); s.R(cx - 9, 6, 1, 16, lit(BARK, 0.3)); s.E(cx - 8, 5, 2.6, 2.6, LEAF); s.R(cx - 9, 4, 1, 1, lit(LEAF, 0.5));
    s.R(cx - 11, 4, 1, 1, '#dfe6f0'); s.R(cx - 6, 3, 1, 1, '#dfe6f0'); s.R(cx - 8, 2, 1, 1, '#dfe6f0');
    s.R(cx - 4, 13, 8, 8, MOSS); for (let k = 0; k < 6; k++) s.R(cx - 4 + (k % 3) * 3, 14 + Math.floor(k / 3) * 3 + (k % 2), 2, 1, LEAF);
    s.R(cx - 1, 13, 2, 8, T); s.R(cx - 1, 13, 1, 8, lit(T, 0.4));
    s.ball(cx, 8, 5.5, 5.5, face); s.E(cx, 5, 6, 3.4, MOSS); s.E(cx - 1, 4.4, 4.4, 2.2, LEAF);
    s.R(cx - 5, 0, 1, 4, BARK); s.R(cx - 6, 1, 1, 1, BARK); s.R(cx + 4, 0, 1, 4, BARK); s.R(cx + 5, 1, 1, 1, BARK);
    s.R(cx - 2, 8, 1, 2, '#2c6b3a'); s.R(cx + 1, 8, 1, 2, '#2c6b3a'); s.R(cx - 2, 8, 1, 1, EMERALD); s.R(cx + 1, 8, 1, 1, EMERALD);
  },
};
/** How wide each new hero's body is, as heroSprite reads it for the old five. */
export const EXTRA_HERO_WIDE = { cinder: 6, prism: 5.5, bramble: 6.5 };
/**
 * The mark of a hero's alternate aspect (h.aspect 1), painted over its sprite: a piece of gear of its own for each hero.
 * team: its team, whose colour some trims wear. wide: the body's half width, as heroSprite has it. cx: the sprite's middle.
 * A hero with no trim of its own gets the old gold sash.
 */
export function aspectTrim(s, kind, team, wide, cx = 13) {
  const T = TEAMS[team]?.color ?? GOLD, DGOLD = lit(GOLD, -0.3);
  const mirror = (x, y, w, h, col) => { s.R(cx - (x - cx) - w, y, w, h, col); s.R(x, y, w, h, col); }; // (x, y) on the right, its twin on the left
  switch (kind) {
    case 'anvil': // a crested helm with a plume of horsehair swept back, and pauldrons rimmed in gold with a rivet each
      s.R(cx - 1, 0, 3, 2, GOLD); s.R(cx - 1, 0, 1, 1, PALE);
      rows(s, 0, lit(T, 0.25), [[cx + 2, 3], [cx + 3, 3], [cx + 5, 2], [cx + 6, 2], [cx + 7, 1]]);
      rows(s, 1, lit(T, -0.25), [[cx + 3, 1], [cx + 4, 1], [cx + 6, 1], [cx + 7, 1]]);
      mirror(cx + 5, 9, 7, 1, GOLD); mirror(cx + 4, 10, 1, 3, DGOLD); mirror(cx + 11, 10, 1, 3, DGOLD); mirror(cx + 8, 11, 1, 1, PALE);
      break;
    case 'dart': // a visor of two bands across the eyes, and a scarf in the team's colour streaming behind
      s.R(cx - 5, 8, 10, 1, AZURE); s.R(cx - 5, 10, 10, 1, AZURE); s.R(cx - 4, 9, 8, 1, INK); s.R(cx - 3, 8, 2, 1, WHITE); s.R(cx + 2, 10, 1, 1, WHITE);
      rows(s, 12, T, [[cx - 7, 4], [cx - 9, 4], [cx - 10, 3], [cx - 11, 2], [cx - 11, 1]]);
      rows(s, 12, lit(T, 0.4), [[cx - 7, 1], [cx - 9, 1], [cx - 10, 1]]); s.R(cx - 12, 16, 1, 1, lit(T, -0.3));
      break;
    case 'patch': // a halo with a gold glint either end, small white wings behind the arms, and a satchel of brass
      s.R(cx - 4, 0, 8, 1, PALE); s.R(cx - 2, 0, 3, 1, WHITE); mirror(cx + 4, 1, 1, 1, GOLD);
      mirror(cx + wide + 2, 12, 2, 1, WHITE); mirror(cx + wide + 2, 13, 3, 1, WHITE); mirror(cx + wide + 2, 14, 3, 1, FROSTED); mirror(cx + wide + 2, 15, 2, 1, FROSTED);
      line(s, cx - 4, 13, cx + 3, 15, DGOLD);
      s.R(cx + 3, 15, 4, 5, COPPER); s.R(cx + 3, 15, 4, 2, lit(COPPER, 0.35)); s.R(cx + 4, 17, 2, 1, GOLD); s.R(cx + 4, 17, 1, 1, PALE);
      break;
    case 'cog': // goggles rimmed in brass on the helmet's brow, and a wrench slung in the gold-trimmed pack
      for (const gx of [cx - 5, cx]) { s.R(gx, 7, 5, 4, COPPER); s.R(gx + 1, 8, 3, 2, INK); s.R(gx + 1, 8, 1, 1, GOLD); s.R(gx + 2, 8, 1, 1, '#9fe6ff'); }
      mirror(cx + 5, 8, 2, 1, lit(COPPER, -0.3));
      s.R(cx - 8, 12, 3, 1, GOLD); s.R(cx - 8, 20, 3, 1, GOLD); s.R(cx - 7, 16, 1, 1, PALE);
      s.R(cx - 10, 9, 1, 7, STEEL); s.R(cx - 11, 7, 3, 2, STEEL); s.R(cx - 10, 7, 1, 1, INK); s.R(cx - 11, 7, 1, 1, lit(STEEL, 0.45));
      break;
    case 'forge': // a crown of copper with a furnace's glow in its grate and flame for points, and a buckler with a gold rim on the left arm
      s.R(cx - 4, 1, 8, 2, COPPER); s.R(cx - 3, 2, 1, 1, HOT); s.R(cx, 2, 1, 1, GOLD); s.R(cx + 2, 2, 1, 1, HOT);
      s.R(cx - 4, 0, 1, 1, LAVA); s.R(cx - 1, 0, 2, 1, GOLD); s.R(cx + 3, 0, 1, 1, LAVA);
      s.E(cx - wide - 1, 17, 4, 4.5, DGOLD); s.E(cx - wide - 1, 17, 3, 3.5, STEEL); s.R(cx - wide - 2, 14, 2, 1, GOLD); s.R(cx - wide - 1, 16, 1, 2, PALE);
      break;
    case 'cinder': // horns of black bone curling from the hood, tipped with embers, and a mantle whose edge glows like a coal
      for (const side of [-1, 1]) { const hx = cx + side * 5; s.R(hx, 4, 1, 2, BASALT); s.R(hx + side, 2, 1, 2, BASALT); s.R(hx + side * 2, 1, 1, 1, LAVA); s.R(hx + side * 2, 0, 1, 1, GOLD); }
      s.R(cx - wide, 12, wide * 2, 1, LAVA); for (let k = 0; k < wide * 2; k += 2) s.R(cx - wide + k, 12, 1, 1, GOLD);
      s.R(cx - 4, 21, 8, 1, HOT); s.R(cx - 3, 21, 1, 1, PALE); s.R(cx + 2, 21, 1, 1, PALE);
      break;
    case 'prism': // a crown of three crystals on the helmet, and the scope run out past the right eye with a red lens
      s.R(cx - 1, 0, 2, 3, ICE); s.R(cx - 1, 0, 1, 1, WHITE); s.R(cx - 4, 1, 2, 2, VIOLET); s.R(cx - 4, 1, 1, 1, '#ecd0ff'); s.R(cx + 2, 1, 2, 2, AZURE);
      s.R(cx + 3, 8, 4, 2, STEEL); s.R(cx + 3, 8, 4, 1, lit(STEEL, 0.45)); s.R(cx + 7, 7, 2, 4, INK); s.R(cx + 7, 8, 1, 2, ALARM); s.R(cx + 7, 8, 1, 1, WHITE);
      break;
    case 'bramble': // a wreath of thorned twigs round the hood with a second pair of horns, and leaves along the shoulders
      s.R(cx - 6, 5, 12, 1, BARK); for (let k = 0; k < 12; k += 3) s.R(cx - 6 + k, 5, 2, 1, LEAF); for (const tx of [cx - 4, cx, cx + 3]) s.R(tx, 4, 1, 1, '#dfe6f0');
      mirror(cx + 6, 0, 1, 3, BARK); mirror(cx + 7, 0, 1, 1, EMERALD);
      mirror(cx + wide - 1, 12, 3, 1, LEAF); mirror(cx + wide - 1, 13, 2, 1, lit(LEAF, 0.4)); mirror(cx + wide + 1, 13, 1, 1, MOSS);
      break;
    default:
      for (let k = 0; k < 7; k++) s.R(cx - 4 + k, 14 + k, 1, 1, GOLD);
      s.R(cx - 4, 14, 1, 1, PALE); s.R(cx - 1, 16, 2, 2, VIOLET); s.R(cx - 1, 16, 1, 1, '#ecd0ff');
  }
}

// ------------------------------------------------------------------------------------------------ AI enemies and bosses

/**
 * The new AI enemies' sprites. w, h: the sprite. eye: the left eye's [x, top] on it (with its width for a boss), the right
 * being its mirror image; art.eyes reads the same numbers. A boss (boss: true) is drawn double size, as the old ones are.
 */
export const EXTRA_ENEMY_ART = {
  sapper: { w: 22, h: 20, eye: [8, 16], draw(s, f, stunned) { // a squat beetle with a powder bomb on its back, the fuse lit
    const P = stunned ? '#7fa8ff' : '#8a6a3a', D = stunned ? '#5d7fd0' : '#5c4422';
    for (const side of [-1, 1]) for (let k = 0; k < 3; k++) { const y = 11 + k * 2 + ((k + f) % 2), x = 11 + side * 7; s.R(side < 0 ? x - 3 : x, y, 4, 1, lit(D, -0.3)); s.R(side < 0 ? x - 3 : x + 3, y + 1, 1, 1, lit(D, -0.5)); }
    s.ball(11, 14, 7, 4.5, P); s.R(5, 14, 12, 1, lit(P, -0.4)); s.R(10, 11, 2, 6, lit(P, -0.25));
    s.ball(11, 8, 5.5, 5.5, '#2b2436'); s.R(7, 5, 2, 2, '#5d4f73'); s.R(7, 5, 1, 1, '#8a7aa0'); s.R(6, 9, 10, 1, ALARM);
    s.R(10, 2, 3, 2, STEEL); s.R(11, 0, 1, 2, '#8a5a34'); s.R(10 + f, 0, 1, 1, f ? GOLD : HOT);
    s.R(8, 16, 2, 2, GOLD); s.R(12, 16, 2, 2, GOLD); s.R(8, 18, 2, 1, lit(D, -0.4)); s.R(12, 18, 2, 1, lit(D, -0.4));
  } },
  hexer: { w: 22, h: 28, eye: [8, 8], draw(s, f, stunned) { // a floating caster in a ragged robe, a violet orb on its staff
    const R = stunned ? '#7fa8ff' : '#3e2a5c', orb = stunned ? '#bfe9ff' : VIOLET;
    for (let y = 11; y < 25; y++) { const half = 4 + ((y - 11) / 3) | 0; s.R(10 - half, y, half * 2 + 2, 1, y % 4 ? R : lit(R, 0.15)); }
    for (let i = 0; i < 5; i++) s.R(4 + i * 3, 25, 2, 1 + ((i + f) % 2) * 2, lit(R, -0.25));
    s.R(9, 14, 4, 6, lit(R, -0.4)); s.R(10, 15, 2, 1, orb); s.R(10, 17, 1, 2, orb); s.R(11, 18, 1, 1, orb);
    s.ball(11, 8, 5.5, 5.5, lit(R, -0.1)); s.E(11, 9, 3.4, 2.8, INK); s.R(8, 8, 2, 2, GOLD); s.R(12, 8, 2, 2, GOLD);
    s.R(18, 6, 1, 18, BARK); s.R(18, 6, 1, 18, lit(BARK, -0.2)); s.E(18.5, 4, 2.4, 2.4, orb); s.R(18, 3, 1, 1, WHITE);
    if (f) { s.R(16, 1, 1, 1, orb); s.R(21, 5, 1, 1, orb); } else { s.R(21, 2, 1, 1, orb); s.R(15, 5, 1, 1, orb); }
  } },
  burrower: { w: 26, h: 20, eye: [9, 12], draw(s, f, stunned) { // a plated mole with a drill for a snout
    const B = stunned ? '#7fa8ff' : '#7a5a44', Bd = lit(B, -0.35);
    for (const side of [-1, 1]) { const x = side < 0 ? 2 + f : 21 - f; s.R(x, 13, 3, 3, lit(B, 0.15)); s.R(x, 16, 1, 2, BONE); s.R(x + 2, 16, 1, 2, BONE); }
    s.ball(13, 9, 9, 7, B); s.R(6, 6, 14, 1, Bd); s.R(5, 9, 16, 1, Bd); s.R(7, 12, 12, 1, Bd); s.R(7, 4, 12, 1, lit(B, 0.35));
    rows(s, 14, STEEL, [[10, 6], [10, 6], [11, 4], [11, 4], [12, 2], [12, 2]]);
    for (let j = 0; j < 6; j++) s.R(10 + ((j + f) % 3) * 2, 14 + j, 1, 1, lit(STEEL, 0.5));
    s.R(9, 12, 2, 2, GOLD); s.R(15, 12, 2, 2, GOLD);
    if (f) { s.R(3, 18, 2, 1, BARK); s.R(22, 1, 1, 1, BARK); } else { s.R(21, 18, 2, 1, BARK); s.R(3, 2, 1, 1, BARK); }
  } },
  leech: { w: 20, h: 16, eye: [6, 11], draw(s, f, stunned) { // a fat segmented slug with a sac of blood and a round mouth
    const L = stunned ? '#7fa8ff' : '#4a6b3e', Ld = lit(L, -0.35);
    s.E(10, 3, 3.5 - f * 0.5, 2.4, Ld); s.ball(10 + f * 0.5, 6, 6, 3.5, L); s.ball(10, 9.5, 7, 3.5, lit(L, 0.08));
    s.R(4, 7, 12, 1, Ld); s.R(4, 10, 13, 1, Ld);
    s.E(10, 6.5, 2.4 + f * 0.6, 1.8, BLOOD); s.R(9, 6, 1, 1, '#ff9a8f');
    s.ball(10, 12.5, 4.8, 2.6, lit(L, 0.15)); s.E(10, 14, 2.2, 1.2, INK); s.R(9, 14, 2, 1, BLOOD);
    s.R(6, 11, 2, 2, GOLD); s.R(12, 11, 2, 2, GOLD);
  } },
  leviathan: { boss: true, w: 44, h: 38, eye: [18, 30, 3], draw(s, f, stunned) { // the Tide Leviathan: a shelled sea beast with claws, head towards us
    const S1 = stunned ? '#5d7fd0' : SEA, S2 = stunned ? '#7fa8ff' : '#3f8a8f', coral = stunned ? '#9fd0ff' : '#e0705a';
    for (const [x, y, side] of [[6, 12, -1], [38, 12, 1], [8, 26, -1], [36, 26, 1]]) s.ball(x, y + (side < 0 ? f : 1 - f), 5, 3, lit(S1, -0.3));
    s.ball(22, 16, 17, 13, S1);
    for (const [x, y] of [[22, 8], [14, 12], [30, 12], [22, 15], [14, 20], [30, 20], [22, 23]]) { s.E(x, y + 0.6, 4, 3.2, lit(S1, -0.45)); s.E(x, y, 3.4, 2.6, lit(S1, 0.15)); s.R(x - 1, y - 2, 2, 1, lit(S1, 0.45)); }
    for (let y = 4; y < 26; y += 4) { s.R(21, y, 2, 2, BONE); s.R(21, y, 1, 1, WHITE); }
    for (const [x, y] of [[9, 9], [34, 8], [11, 24], [33, 23], [26, 5]]) s.R(x, y, 1, 1, WHITE);
    s.ball(22, 31, 8, 5.5, S2); s.R(16, 34, 12, 2, lit(S2, -0.4)); for (let k = 0; k < 6; k++) s.R(17 + k * 2, 34, 1, 1 + (k % 2), BONE);
    s.R(18, 30, 3, 2, GOLD); s.R(23, 30, 3, 2, GOLD); s.R(18, 29, 3, 1, lit(S2, -0.3)); s.R(23, 29, 3, 1, lit(S2, -0.3));
    for (const side of [-1, 1]) { const x = 22 + side * 14; s.ball(x, 33 - f, 4, 3, coral); s.R(x - 1, 34 - f, 3, 1, INK); s.R(x - 2, 31 - f, 1, 1, lit(coral, 0.5)); }
  } },
  void_weaver: { boss: true, w: 40, h: 40, eye: [16, 24, 2], draw(s, f, stunned) { // the Void Weaver: a spider of the dark between stars, floating on its threads
    const V = stunned ? '#5d7fd0' : VOID, Vl = stunned ? '#7fa8ff' : VOIDL, thread = stunned ? '#bfe9ff' : VIOLET;
    for (const side of [-1, 1]) for (let k = 0; k < 4; k++) {
      const hip = [20 + side * 6, 15 + k * 3], knee = [20 + side * 14, 5 + k * 7 - ((k + f) % 2) * 2], foot = [20 + side * 18, 11 + k * 7 - ((k + f) % 2)];
      line(s, hip[0], hip[1], knee[0], knee[1], lit(thread, -0.3)); line(s, knee[0], knee[1], foot[0], foot[1], thread); s.R(foot[0], foot[1], 1, 1, WHITE);
    }
    s.ball(20, 13, 10, 8, V);
    for (let k = 0; k < 9; k++) s.R(12 + scatterX(k + 3) * 16, 7 + scatterY(k + 3) * 12, 1, 1, k % 3 ? thread : WHITE);
    s.E(20, 13, 3.6, 3.6, INK); s.E(20, 13, 2.6, 2.6, VIOLET); s.R(19, 12, 1, 1, WHITE);
    s.ball(20, 25, 8, 6, Vl); s.R(14, 23, 12, 1, lit(Vl, 0.3));
    s.R(16, 24, 2, 2, GOLD); s.R(22, 24, 2, 2, GOLD); s.R(19, 26, 2, 1, GOLD);
    s.R(17, 29, 1, 3, BONE); s.R(22, 29, 1, 3, BONE); s.R(17, 31, 1, 1, WHITE);
    for (let y = 32; y < 38; y++) s.R(20 + Math.round(Math.sin(y / 2 + f) * 1.5), y, 1, 1, thread);
  } },
};

// ------------------------------------------------------------------------------------------------ the biomes' ground

const terrains = new Map(); // `${mood}:${map}:${seed}`: the ground with its terrain on, at most four kept
/** Empty every cache this file keeps of its own (the sprites are in art.js's, which setPalette empties). */
export function clearExtra() { terrains.clear(); }

/** The ice of a Glacier: a slick sheet with a frosted rim, cracks through it and a sheen of light across it. */
function paintIce(x, s, p) {
  const cx = p.x * PX, cy = p.y * PX, R = p.r * PX;
  for (let j = Math.ceil(-R); j <= R; j++) {
    const half = Math.sqrt(Math.max(0, R * R - j * j)) * (0.93 + 0.07 * hash(Math.round(cy + j), 11));
    if (half < 1) continue;
    s.R(cx - half, cy + j, half * 2, 1, '#9fd8ec');
    const inner = half - 3;
    if (inner > 0) for (let i = -inner; i < inner; i += 6) s.R(cx + i, cy + j, Math.min(6, inner - i), 1, hash(Math.floor((cx + i) / 6), Math.floor((cy + j) / 5)) < 0.5 ? FROSTED : '#bfe6f3');
  }
  x.globalAlpha = 0.8;
  for (let k = 0; k < 3; k++) { // the sheen: diagonal strokes of white
    const off = (k - 1) * R * 0.45;
    for (let d = -R * 0.5; d < R * 0.5; d++) { const px = cx + off + d * 0.7, py = cy - off * 0.3 + d * 0.7 - R * 0.2; if (Math.hypot(px - cx, py - cy) < R - 4) s.R(px, py, k === 1 ? 2 : 1, 1, WHITE); }
  }
  x.globalAlpha = 1;
  for (let k = 0; k < 5; k++) { // cracks, wandering out from inside the sheet
    let px = cx + (scatterX(k + p.x) - 0.5) * R, py = cy + (scatterY(k + p.y) - 0.5) * R, a = hash(k, Math.round(p.x)) * TAU;
    for (let d = 0; d < R * 0.6; d++) {
      a += (hash(k * 97 + d, Math.round(p.y)) - 0.5) * 0.6; px += Math.cos(a); py += Math.sin(a);
      if (Math.hypot(px - cx, py - cy) > R - 3) break;
      s.R(px, py, 1, 1, '#7fb8d0'); if (d % 7 === 3) s.R(px + 1, py, 1, 1, WHITE);
    }
  }
  for (let k = 0; k < R * 1.5; k++) { const a = scatterX(k) * TAU, far = R + 1 + scatterY(k) * 5; s.R(cx + Math.cos(a) * far, cy + Math.sin(a) * far, 1, 1, k % 3 ? WHITE : '#e8fbff'); } // snow blown up against its edge
}

/** A Ruin's pillar, from above and a little to the south: a carved drum of stone, bevelled, cracked and mossy, casting a shadow. */
function paintPillar(x, s, p) {
  const cx = p.x * PX, cy = p.y * PX, R = p.r * PX, side = 7;
  x.globalAlpha = 0.28; s.E(cx + R * 0.3, cy + side + R * 0.25, R * 1.05, R * 0.95, '#141a33'); x.globalAlpha = 1;
  for (let d = side; d > 0; d--) s.E(cx, cy + d, R, R, lit(STONE, -0.35 - d * 0.02)); // the drum's side
  for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI, px = cx + Math.cos(a) * (R - 0.5); s.R(px, cy + Math.sin(a) * R + 1, 1, side - 1, lit(STONE, -0.6)); }
  s.E(cx, cy, R, R, lit(STONE, -0.2)); s.E(cx - 1, cy - 1, R - 1.5, R - 1.5, lit(STONE, 0.25)); s.E(cx, cy, R - 3, R - 3, STONE); // the bevelled top
  s.E(cx, cy, R * 0.6, R * 0.6, lit(STONE, -0.3)); s.E(cx - 0.5, cy - 0.5, R * 0.6 - 1, R * 0.6 - 1, lit(STONE, 0.1)); // and its carved boss
  for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + 0.2, ca = Math.cos(a), sa = Math.sin(a); for (let d = R * 0.6; d < R - 3; d++) s.R(cx + ca * d, cy + sa * d, 1, 1, lit(STONE, -0.45)); }
  for (let k = 0; k < 6; k++) { // moss, thickest on the north side
    const a = -Math.PI / 2 + (scatterX(k + p.x) - 0.5) * 2.4, far = R * (0.55 + 0.4 * scatterY(k + p.y)), mx = cx + Math.cos(a) * far, my = cy + Math.sin(a) * far;
    s.E(mx, my, 2.5 + (k % 2), 1.8, MOSS); s.R(mx - 1, my - 1, 2, 1, LEAF);
  }
  let px = cx + R * 0.2, py = cy - R * 0.1; // one crack from the boss to the rim
  for (let d = 0; d < R * 0.7; d++) { px += 0.8 + (hash(d, Math.round(p.x)) - 0.5); py += 0.5 + (hash(Math.round(p.y), d) - 0.5); s.R(px, py, 1, 1, INK); }
  for (let k = 0; k < 7; k++) { const a = scatterX(k + 9) * TAU, far = R + 3 + scatterY(k + 9) * 6; s.R(cx + Math.cos(a) * far, cy + side + Math.sin(a) * far * 0.8, 2, 2, lit(STONE, -0.1)); s.R(cx + Math.cos(a) * far, cy + side + Math.sin(a) * far * 0.8, 1, 1, lit(STONE, 0.3)); } // rubble at its foot
}

/** A Ruin's bridge: dark water in a short gully across the lane, and over it a deck of planks between stone rails. */
function paintBridge(x, s, p) {
  const cx = p.x * PX, cy = p.y * PX, L = p.length * PX, Wd = p.width * PX, a = Math.atan2(p.y - ARENA.y, p.x - ARENA.x), ca = Math.cos(a), sa = Math.sin(a);
  const gully = L * 0.55, span = Wd * 1.9, ext = Math.ceil(Math.hypot(L, span) / 2) + 2;
  for (let j = -ext; j <= ext; j++) for (let i = -ext; i <= ext; i++) {
    const u = i * ca + j * sa, v = -i * sa + j * ca, au = Math.abs(u), av = Math.abs(v); // u along the lane, v across it
    if (au < gully / 2 && av < span / 2 && !(av < Wd / 2 + 1 && au < L / 2)) {
      const edge = gully / 2 - au, fade = span / 2 - av;
      if (fade < 6 && hash(i + 500, j) > fade / 6) continue;
      s.R(cx + i, cy + j, 1, 1, edge < 2 ? '#4b4f66' : edge < 3 ? '#7b8296' : hash(Math.floor(v / 4), Math.floor(u / 2)) < 0.12 ? '#5a83a8' : '#2c4a6e');
    } else if (au < L / 2 && av < Wd / 2) {
      const rail = Wd / 2 - av < 3, plank = Math.floor((u + L / 2) / 3);
      s.R(cx + i, cy + j, 1, 1, rail ? (Wd / 2 - av < 1 ? '#4b4f66' : wrap(Math.round(u), 10) < 2 ? lit(STONE, 0.3) : STONE)
        : wrap(Math.round(u + L / 2), 3) === 0 ? lit(COPPER, -0.55) : hash(plank, 3) < 0.5 ? lit(COPPER, -0.15) : lit(COPPER, -0.3));
    }
  }
}

/** A Caldera's vent, cold between eruptions: a disc of cracked basalt, fissures of magma glowing out from a dark mouth. */
function paintVent(x, s, p) {
  const cx = p.x * PX, cy = p.y * PX, R = p.r * PX;
  x.globalAlpha = 0.35; s.E(cx, cy, R + 6, R + 6, '#2b1a1c'); x.globalAlpha = 1;
  s.E(cx, cy, R, R, BASALT);
  for (let j = Math.ceil(-R); j <= R; j += 4) for (let i = Math.ceil(-R); i <= R; i += 5) { // the basalt's columns, each a tile lit along its top
    const ox = i + ((j / 4) & 1) * 2.5;
    if (ox * ox + j * j < (R - 2) ** 2) { s.R(cx + ox, cy + j, 4, 1, lit(BASALT, 0.25)); s.R(cx + ox, cy + j + 1, 4, 2, hash(i, j) < 0.3 ? lit(BASALT, 0.1) : BASALT); }
  }
  for (let k = 0; k < 7; k++) { // fissures, orange with a yellow heart, from the mouth out
    let a = (k / 7) * TAU + hash(k, Math.round(p.x)) * 0.6, px = cx, py = cy;
    for (let d = 0; d < R - 2; d++) { a += (hash(k * 13 + d, Math.round(p.y)) - 0.5) * 0.5; px += Math.cos(a); py += Math.sin(a); s.R(px, py, 1, 1, d < R * 0.45 ? HOT : LAVA); if (d < R * 0.3) s.R(px, py, 1, 1, GOLD); }
  }
  s.E(cx, cy, R * 0.32, R * 0.28, INK); s.E(cx, cy + 1, R * 0.22, R * 0.16, '#5a1a10'); s.R(cx - 1, cy, 2, 1, LAVA);
  for (let k = 0; k < 10; k++) { const a = scatterX(k + 20) * TAU, far = R * (0.5 + 0.6 * scatterY(k + 20)); s.R(cx + Math.cos(a) * far, cy + Math.sin(a) * far, 1, 1, k % 2 ? LAVA : '#8a2f22'); }
}

/** A Spire's brush: tall grass so thick it hides whoever stands in it, tufts on tufts over a dark mat. */
function paintBrush(x, s, p) {
  const cx = p.x * PX, cy = p.y * PX, R = p.r * PX, dark = '#3f6b36', blade = ['#4f8a3e', MOSS, LEAF, '#9fd06a'];
  for (let j = Math.ceil(-R); j <= R; j++) for (let i = Math.ceil(-R); i <= R; i += 2) {
    const d = Math.hypot(i, j * 1.1);
    if (d < R - 3 || (d < R + 2 && hash(i + Math.round(cx), j) < (R + 2 - d) / 5)) s.R(cx + i, cy + j, 2, 1, hash(i, j + 3) < 0.5 ? dark : lit(dark, -0.15));
  }
  const n = Math.round((R * R) / 9);
  for (let k = 0; k < n; k++) { // tufts, drawn top to bottom so the nearer stand over the farther
    const a = scatterX(k + p.x) * TAU, far = Math.sqrt(scatterY(k + p.x)) * (R - 3), tx = cx + Math.cos(a) * far, ty = cy + Math.sin(a) * far, tall = 3 + Math.floor(hash(k, 7) * 4);
    for (let b = -1; b <= 1; b++) { const col = blade[(k + b + 4) % 4]; line(s, tx + b, ty, tx + b * 2, ty - tall + Math.abs(b), col); }
    s.R(tx, ty - tall, 1, 1, '#c8e89a');
  }
}

/** A Spire's healing grove: a soft lawn ringed with stones, scattered with flowers round a rune of mending. */
function paintGrove(x, s, p) {
  const cx = p.x * PX, cy = p.y * PX, R = p.r * PX, lawn = '#79b862';
  s.E(cx, cy, R, R, lit(lawn, -0.25)); s.E(cx, cy, R - 2, R - 2, lawn);
  for (let k = 0; k < R * 2; k++) { const a = scatterX(k + 5) * TAU, far = Math.sqrt(scatterY(k + 5)) * (R - 4), fx = cx + Math.cos(a) * far, fy = cy + Math.sin(a) * far; s.R(fx, fy, 1, 1, ['#ffd3e8', WHITE, GOLD, '#c9a8ff'][k % 4]); if (k % 4 === 0) s.R(fx, fy + 1, 1, 1, lit(lawn, -0.35)); }
  for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU, sx = cx + Math.cos(a) * (R - 1), sy = cy + Math.sin(a) * (R - 1); s.E(sx, sy + 1, 2.6, 2, lit(STONE, -0.4)); s.E(sx, sy, 2.2, 1.6, STONE); s.R(sx - 1, sy - 1, 1, 1, lit(STONE, 0.4)); }
  for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.785; line(s, cx + Math.cos(a) * 4, cy + Math.sin(a) * 4, cx + Math.cos(a) * R * 0.45, cy + Math.sin(a) * R * 0.45, lit(lawn, 0.35)); }
  s.R(cx - 1, cy - 4, 3, 9, GOOD); s.R(cx - 4, cy - 1, 9, 3, GOOD); s.R(cx, cy - 3, 1, 7, lit(GOOD, 0.5));
}

/** The small things a biome is strewn with, each about 16 art pixels across. kind and variant come from the map. */
function paintProp(x, s, p) {
  const cx = Math.round(p.x * PX), cy = Math.round(p.y * PX), v = p.variant | 0;
  x.globalAlpha = 0.22; s.E(cx + 1, cy + 2, 6, 2.5, '#141a33'); x.globalAlpha = 1;
  switch (p.kind) {
    case 'iceShard': for (let k = 0; k < 2 + (v % 2); k++) { const ox = (k - 1) * 3, tall = 6 + ((k + v) % 3) * 2; for (let j = 0; j < tall; j++) { const w = Math.max(1, 2 - Math.floor(j / 3)); s.R(cx + ox, cy - j, w, 1, j > tall - 3 ? WHITE : ICE); } s.R(cx + ox + 1, cy - tall + 2, 1, tall - 3, lit(ICE, -0.3)); } break;
    case 'snowdrift': s.E(cx, cy, 6 + v, 2.6, '#dfe9f2'); s.E(cx - 1, cy - 1, 4 + v, 1.6, WHITE); s.R(cx + 3, cy + 1, 2, 1, '#b4c6d8'); break;
    case 'frostRock': s.ball(cx, cy - 1, 4 + (v % 2), 3, '#7d93af'); s.E(cx - 1, cy - 3, 3, 1.2, WHITE); break;
    case 'stoneSlab': s.R(cx - 5, cy - 3, 10, 5, lit(STONE, -0.3)); s.R(cx - 5, cy - 4, 10, 4, STONE); s.R(cx - 5, cy - 4, 10, 1, lit(STONE, 0.35)); if (v % 2) s.R(cx - 1, cy - 4, 1, 4, INK); s.R(cx + 2, cy - 2, 2, 1, MOSS); break;
    case 'pottery': s.ball(cx, cy - 2, 3, 3.5, COPPER); s.R(cx - 1, cy - 6, 3, 1, lit(COPPER, -0.3)); s.R(cx - 2, cy - 2, 4, 1, lit(COPPER, -0.4)); if (v > 1) { s.R(cx + 4, cy, 2, 1, COPPER); s.R(cx - 5, cy + 1, 1, 1, COPPER); } break;
    case 'reeds': for (let k = 0; k < 5; k++) { const ox = k * 2 - 4, tall = 5 + ((k + v) % 3) * 2; s.R(cx + ox, cy - tall, 1, tall, k % 2 ? MOSS : LEAF); if (k % 2 === 0) s.R(cx + ox, cy - tall - 1, 1, 2, BARK); } break;
    case 'basalt': for (let k = 0; k < 3; k++) { const ox = (k - 1) * 3, tall = 3 + ((k + v) % 3) * 2; s.R(cx + ox - 1, cy - tall, 3, tall, BASALT); s.R(cx + ox - 1, cy - tall, 3, 1, lit(BASALT, 0.35)); } break;
    case 'embers': for (let k = 0; k < 5; k++) s.R(cx + (scatterX(k + v) - 0.5) * 10, cy + (scatterY(k + v) - 0.5) * 5, 1, 1, k % 2 ? LAVA : GOLD); s.E(cx, cy, 3, 1.2, '#5a1a10'); break;
    case 'cinderRock': s.ball(cx, cy - 1, 4 + (v % 2), 3, ASH); s.R(cx - 1, cy - 1, 2, 1, LAVA); s.R(cx + 2, cy - 2, 1, 1, HOT); break;
    case 'fern': for (const side of [-1, 1]) for (let k = 0; k < 4; k++) s.R(cx + side * (k + 1), cy - 1 - k * 2 + (k > 2 ? 1 : 0), 2, 1, k % 2 ? LEAF : MOSS); s.R(cx, cy - 8, 1, 8, MOSS); break;
    case 'mushroom': s.R(cx - 1, cy - 3, 2, 3, BONE); s.E(cx, cy - 4, 3.5, 2, v % 2 ? BLOOD : '#c47dff'); s.R(cx - 2, cy - 5, 1, 1, WHITE); s.R(cx + 1, cy - 4, 1, 1, WHITE); if (v > 1) { s.R(cx + 4, cy - 1, 1, 1, BONE); s.R(cx + 3, cy - 2, 3, 1, BLOOD); } break;
    case 'fallenLog': s.R(cx - 7, cy - 3, 14, 4, BARK); s.R(cx - 7, cy - 3, 14, 1, lit(BARK, 0.3)); s.E(cx - 7, cy - 1, 1.5, 2, COPPER); s.R(cx - 2, cy - 4, 3, 1, MOSS); break;
    default: s.ball(cx, cy - 1, 3, 2.5, STONE);
  }
}

// What each biome adds to the whole ground between its features: sparse specks of its own kind.
const BIOME_SPECKS = { glacier: ['#e8fbff', '#9fd8ec'], ruin: ['#7b8296', MOSS], caldera: [ASH, '#8a2f22'], spire: ['#4f8a3e', LEAF] };

/**
 * The ground for one mood with a map's terrain painted over it: base is ground(mood). mapState is a map as maps.js
 * generates it, or anything with its id and seed ({ id, seed } or the snapshot's { map, mapSeed }), from which the same
 * map is generated here. Painted once and kept, like the ground itself.
 */
export function terrain(base, mood, mapState) {
  const map = Array.isArray(mapState.pillars) ? mapState : generateMap(mapState.id ?? mapState.map, mapState.seed ?? mapState.mapSeed ?? 1);
  const key = `${mood}:${map.id}:${map.seed}`;
  if (terrains.has(key)) return terrains.get(key);
  const c = newCanvas(base.width, base.height), x = c.getContext('2d'), s = pen(x);
  x.drawImage(base, 0, 0);
  if (!paintThawTerrain(x, s, map)) paintBiome(x, s, map); // a Thaw map paints its own ground, features and props
  if (terrains.size >= 4) terrains.delete(terrains.keys().next().value);
  terrains.set(key, c);
  return c;
}

/** The four older biomes over the mood's ground: specks, then features, then what stands on them. */
function paintBiome(x, s, map) {
  const safe = map.safeZones ?? [], specks = BIOME_SPECKS[map.id] ?? [];
  for (let k = 0; k < 900 && specks.length; k++) {
    const wx = scatterX(k + 31) * WORLD.w, wy = scatterY(k + 31) * WORLD.h;
    if (!inArena(wx, wy, 30) || safe.some((z) => Math.hypot(wx - z.x, wy - z.y) < z.r)) continue;
    s.R(wx * PX, wy * PX, k % 5 ? 1 : 2, 1, specks[k % specks.length]);
  }
  for (const p of map.ice ?? []) paintIce(x, s, p);
  for (const p of map.vents ?? []) paintVent(x, s, p);
  for (const p of map.groves ?? []) paintGrove(x, s, p);
  for (const p of map.bridges ?? []) paintBridge(x, s, p);
  for (const p of map.brush ?? []) paintBrush(x, s, p);
  for (const p of [...(map.props ?? [])].sort((a, b) => a.y - b.y)) paintProp(x, s, p);
  for (const p of [...(map.pillars ?? [])].sort((a, b) => a.y - b.y)) paintPillar(x, s, p);
}

// ------------------------------------------------------------------------------------------------ the Convoy

/** The Armored Convoy's wagon, 44 x 30: an iron-plated cart with a gold chest lashed on top. f: the wheels' turn. */
const convoySprite = (f) => sprite('convoy' + f, 44, 30, (s) => {
  const iron = '#4b536e', plate = '#6b7390';
  for (const wx of [8, 34]) { s.E(wx, 24, 5, 5, '#272c40'); s.E(wx, 24, 3.6, 3.6, COPPER); s.E(wx, 24, 1.2, 1.2, INK); for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI + f * 0.39; s.R(wx + Math.cos(a) * 3, 24 + Math.sin(a) * 3, 1, 1, lit(COPPER, -0.5)); } }
  s.R(3, 10, 38, 13, iron); s.R(3, 10, 38, 2, lit(iron, 0.35)); s.R(3, 20, 38, 3, lit(iron, -0.4));
  for (let k = 0; k < 4; k++) { s.R(5 + k * 9, 12, 8, 7, plate); s.R(5 + k * 9, 12, 8, 1, lit(plate, 0.4)); s.R(6 + k * 9, 13, 1, 1, '#c3ccdb'); s.R(11 + k * 9, 13, 1, 1, '#c3ccdb'); s.R(6 + k * 9, 17, 1, 1, '#c3ccdb'); s.R(11 + k * 9, 17, 1, 1, '#c3ccdb'); }
  s.R(14, 2, 16, 8, COPPER); s.R(14, 2, 16, 2, lit(COPPER, 0.35)); s.R(14, 6, 16, 1, GOLD); s.R(21, 5, 2, 3, GOLD); s.R(21, 5, 1, 1, PALE); // the chest
  s.R(13, 9, 18, 1, '#8a5a34'); s.R(17, 2, 1, 8, '#8a5a34'); s.R(26, 2, 1, 8, '#8a5a34');
  s.R(1, 15, 3, 3, STEEL); s.R(0, 16, 1, 1, STEEL); // a ram on the front
});

// ------------------------------------------------------------------------------------------------ the lore fragments

const LORE_PALE = '#ffe9a8', PARCH = '#e9dcb4', PARCH_CURL = '#b08a58';
/**
 * A lore fragment lying on the map, 14 x 16 and outlined: a parchment scroll between two rolls with ink on it and a crimson
 * seal (arcane false), or a dark tablet of the void cut with glowing runes and footed in gold (arcane true: from fog or the Core).
 */
const loreSprite = (arcane) => sprite(arcane ? 'lore-tablet' : 'lore-scroll', 14, 16, (s) => {
  if (arcane) {
    const SL = '#3e2a5c';
    rows(s, 1, SL, [[4, 6], [3, 8], [2, 10]]); s.R(2, 4, 10, 10, SL); s.R(2, 4, 1, 10, lit(SL, 0.35)); s.R(11, 4, 1, 10, lit(SL, -0.35)); s.R(4, 1, 6, 1, lit(SL, 0.4));
    for (const [x, y] of [[4, 5], [8, 5], [6, 9]]) { s.R(x, y, 2, 1, VIOLET); s.R(x, y - 1, 1, 3, VIOLET); s.R(x, y, 1, 1, '#ecd0ff'); } // three runes
    s.R(4, 12, 6, 1, lit(VIOLET, -0.3)); s.R(1, 14, 12, 1, GOLD); s.R(1, 14, 3, 1, lit(GOLD, 0.5)); // a line of script, and the gold foot
    return;
  }
  const D = lit(PARCH_CURL, -0.4);
  s.R(2, 3, 10, 10, PARCH); s.R(2, 3, 1, 10, lit(PARCH, 0.35)); s.R(11, 4, 1, 9, lit(PARCH, -0.2)); // the sheet
  for (const y of [1, 12]) { s.R(1, y, 12, 3, PARCH_CURL); s.R(1, y, 12, 1, lit(PARCH_CURL, 0.35)); s.R(1, y + 2, 12, 1, D); s.R(1, y, 1, 3, D); s.R(12, y, 1, 3, D); } // the rolls, dark at their ends
  s.R(4, 5, 6, 1, INK); s.R(4, 7, 4, 1, '#8a5a34'); s.R(4, 9, 3, 1, INK); // the writing
  s.R(8, 9, 3, 2, '#c0303a'); s.R(8, 9, 1, 1, '#ff6a6a'); s.R(9, 11, 1, 1, GOLD); // the seal
});

// ------------------------------------------------------------------------------------------------ the painters

const PING_COL = { defend: AZURE, core: '#ffd84d', raid: '#ff5d5d', build: '#ff9a4d', heal: '#5fe07f', boss: '#c47dff' };
const CONDUIT_COL = { shatter_rounds: ['#7ee8ff', '#ffffff'], reinforced_plating: ['#8794ab', '#bfe9ff'], overcharged_relay: ['#ffd84d', '#ffffff'], ember_conduit: ['#ff9a4d', '#ff5d5d'] };
const HEAT = ['#5a3c6e', '#c2476f', '#ff5d5d', '#ff9a4d', '#ffd84d', '#ffffff'];

/** Painters for one canvas, made by createArt with its own helpers. Positions are art pixels on that canvas. */
export function createExtraArt(kit) {
  const { g, S, ring, meter, shadow, glow, pip, star, heroSprite, blueprintTile } = kit;
  const alpha = (a, paint) => { g.globalAlpha = a; paint(); g.globalAlpha = 1; };
  /** An ellipse's outline of dots, rx by ry, every gap-th one, turning with a0. */
  const oval = (x, y, rx, ry, col, gap = 1, a0 = 0, size = 1) => { const n = Math.max(8, Math.round(TAU * Math.max(rx, ry))); for (let k = 0; k < n; k += gap) { const a = a0 + (k / n) * TAU; S.R(x + Math.cos(a) * rx - size / 2, y + Math.sin(a) * ry - size / 2, size, size, col); } };
  /** Cracks in a structure as it is hurt, frac its health left, on the 20 x 20 tile at (x, y). */
  const cracks = (x, y, frac) => {
    if (frac < 0.7) { S.R(x + 6, y + 3, 1, 4, INK); S.R(x + 7, y + 6, 1, 3, INK); S.R(x + 5, y + 5, 1, 1, INK); }
    if (frac < 0.4) { S.R(x + 13, y + 8, 1, 5, INK); S.R(x + 14, y + 12, 2, 1, INK); S.R(x + 12, y + 4, 1, 3, INK); S.R(x + 3, y + 12, 3, 1, INK); }
  };
  /** A small flame, w wide and h tall, its foot at (x, y), flickering with f. */
  const flame = (x, y, w, h, f) => {
    for (let j = 0; j < h; j++) { const u = j / h, ww = Math.max(1, Math.round(w * (1 - u ** 1.4))), sway = Math.round(Math.sin(f + u * 4) * u * 1.5); S.R(x - ww / 2 + sway, y - j, ww, 1, u < 0.3 ? ALARM : u < 0.7 ? HOT : GOLD); }
    S.R(x, y - Math.round(h * 0.4), 1, 1, PALE);
  };
  /** A wheel round (cx, cy), r across: a wedge for each item ({ mid, col, icon(x, y, on) }), the active one lit and pushed out. */
  const radialWheel = (cx, cy, r, items, active, t) => {
    const n = items.length;
    alpha(0.55, () => S.E(cx, cy, r + 3, r + 3, INK));
    items.forEach(({ mid, col, icon }, i) => {
      const on = i === active, out = on ? 3 : 0, ox = Math.cos(mid) * out, oy = Math.sin(mid) * out;
      for (let rr = r * 0.4; rr < r; rr += 2) for (let k = -6; k <= 6; k++) { const a = mid + (k / 6) * (Math.PI / n) * 0.88; alpha(on ? 0.85 : 0.4, () => S.R(cx + ox + Math.cos(a) * rr, cy + oy + Math.sin(a) * rr, 2, 2, on ? lit(col, -0.4) : '#2a3554')); }
      for (let k = -6; k <= 6; k++) { const a = mid + (k / 6) * (Math.PI / n) * 0.88; S.R(cx + ox + Math.cos(a) * r, cy + oy + Math.sin(a) * r, 1, 1, on ? col : '#5b6b93'); }
      icon(cx + ox + Math.cos(mid) * r * 0.7, cy + oy + Math.sin(mid) * r * 0.7, on);
      if (on && Math.floor(t / 200) % 2) star(cx + ox + Math.cos(mid) * (r + 4), cy + oy + Math.sin(mid) * (r + 4));
    });
    S.E(cx, cy, r * 0.3, r * 0.3, '#1e2740'); oval(cx, cy, r * 0.3, r * 0.3, '#5b6b93', 2);
  };
  /** A cargo crate off a barge's crane, 11 x 11 and outlined, its foot at (x, y). */
  const crate = (x, y) => { S.R(x - 6, y - 12, 13, 13, INK); S.R(x - 5, y - 11, 11, 11, COPPER); S.R(x - 5, y - 11, 11, 2, lit(COPPER, 0.35)); S.R(x - 5, y - 2, 11, 2, lit(COPPER, -0.4)); line(S, x - 4, y - 9, x + 4, y - 3, BARK); line(S, x + 4, y - 9, x - 4, y - 3, BARK); S.R(x - 1, y - 7, 3, 3, GOLD); };
  /** A ping's icon, 7 x 7 and outlined, centred on (x, y). */
  function pingIcon(kind, x, y, col = PING_COL[kind] ?? WHITE) {
    x = Math.round(x); y = Math.round(y);
    const px = { defend: ['0111110', '0111110', '0111110', '0111110', '0011100', '0001000'], core: ['0001000', '0011100', '0111110', '1111111', '0111110', '0011100', '0001000'],
      raid: ['0000011', '0000110', '0001100', '1011000', '0110000', '0110000', '1001000'], build: ['1111100', '1111100', '0011000', '0011000', '0011000', '0011000'],
      heal: ['0011100', '0011100', '1111111', '1111111', '1111111', '0011100', '0011100'], boss: ['0111110', '1111111', '1001001', '1111111', '0110110', '0101010'] }[kind] ?? ['0011100', '0111110', '0111110', '0011100', '0000000', '0011100'];
    for (let pass = 0; pass < 2; pass++) px.forEach((row, j) => { for (let i = 0; i < 7; i++) if (row[i] === '1') { if (pass) S.R(x - 3 + i, y - 3 + j, 1, 1, col); else S.R(x - 4 + i, y - 4 + j, 3, 3, INK); } });
    if (kind === 'boss') { S.R(x - 2, y - 1, 2, 1, INK); S.R(x + 1, y - 1, 2, 1, INK); S.R(x - 2, y - 1, 1, 1, ALARM); S.R(x + 2, y - 1, 1, 1, ALARM); }
    else S.R(x - 2, y - 2, 1, 1, WHITE);
  }

  /** Statuses a hero or an AI enemy can carry from the new kits: burning, rooted, snared, woven, in an adrenaline rush, warped. top: the height of its middle above y. */
  function status(u, x, y, t, top = 12, size = 1) {
    const f = Math.floor(t / 90);
    if (u.burn) for (let k = 0; k < 3; k++) flame(x + (k - 1) * 5 * size, y - top + 6 * size - (k % 2) * 3, 3 * size, (4 + ((f + k) % 3)) * size, f + k * 2); // burning: three flames that climb it
    if (u.root > 0) { // rooted: vines wound round the feet, thorns standing out of them
      for (let k = 0; k < 10; k++) { const a = k * 0.63 + t / 2000, px = x + Math.cos(a) * 9 * size, py = y - 1 + Math.sin(a) * 3.5 * size - (k % 3); S.R(px - 1, py - 1, 3, 3, INK); S.R(px, py, 2, 1, k % 2 ? MOSS : BARK); if (k % 3 === 0) S.R(px, py - 1, 1, 1, '#dfe6f0'); }
      S.R(x - 3 * size, y - 4 * size, 1, 4 * size, LEAF); S.R(x + 3 * size, y - 5 * size, 1, 5 * size, LEAF);
    }
    if (u.snared > 0) { // snared (it takes more damage): a net of violet thread across it, and a broken-armour mark
      for (let d = -8; d <= 8; d += 4) { line(S, x - 8 * size, y - top + d * size, x + 8 * size, y - top - d * size, lit(VIOLET, -0.2)); }
      for (let d = -8; d <= 8; d += 8) line(S, x + d * size, y - top - 8 * size, x + d * size, y - top + 8 * size, VIOLET);
      S.R(x + 10 * size, y - top - 10 * size, 3, 3, INK); S.R(x + 11 * size, y - top - 9 * size, 1, 1, ALARM);
    }
    if (u.weave > 0) { // Aegis Weave: a hexagon of light, blue and gold strands, turning
      for (let k = 0; k < 6; k++) { const a = t / 700 + (k * TAU) / 6, b = a + TAU / 6, r = 14 * size; line(S, x + Math.cos(a) * r, y - top + Math.sin(a) * r, x + Math.cos(b) * r, y - top + Math.sin(b) * r, k % 2 ? AZURE : GOLD); }
    }
    if (u.adrenaline > 0) for (const side of [-1, 1]) { // an adrenaline rush: a red heartbeat trace either side, beating
      const bx = x + side * 12 * size, by = y - top, beat = Math.floor(t / 120) % 4;
      const trace = [0, 0, -3, 3, -1, 0];
      trace.forEach((dy, i) => { S.R(bx + side * i - 1, by + dy * (beat ? 1 : 1.5) - 1, 3, 3, INK); });
      trace.forEach((dy, i) => S.R(bx + side * i, by + dy * (beat ? 1 : 1.5), 1, 1, i === 3 ? WHITE : ALARM));
    }
    if (u.warp > 0) { // Time Warp: a clock face of ticks, its hands sweeping round fast
      const r = 12 * size, cy = y - top;
      for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; S.R(x + Math.cos(a) * r, cy + Math.sin(a) * r, 1, 1, k % 3 ? ICE : WHITE); }
      const a1 = t / 120, a2 = t / 1440;
      line(S, x, cy, x + Math.cos(a1) * r * 0.8, cy + Math.sin(a1) * r * 0.8, VIOLET); line(S, x, cy, x + Math.cos(a2) * r * 0.5, cy + Math.sin(a2) * r * 0.5, WHITE);
    }
  }
  /** What any AI enemy can carry, whichever file paints it: a Hexer's hex, and the statuses above. H: its height on the canvas. */
  function enemyStatus(e, x, y, t, H, scale) {
    if (e.hex > 0) { // hexed by a Hexer's aura (faster, shielded): a violet sigil over it, turning
      const hy = y - H - 6;
      for (let k = 0; k < 6; k++) { const a = t / 400 + (k * TAU) / 6; S.R(x + Math.cos(a) * 4 - 1, hy + Math.sin(a) * 4 - 1, 3, 3, INK); S.R(x + Math.cos(a) * 4, hy + Math.sin(a) * 4, 1, 1, k % 2 ? VIOLET : '#ecd0ff'); }
      S.R(x, hy, 1, 1, WHITE);
    }
    status(e, x, y, t, H / 2, scale);
  }

  return {
    pingIcon,
    /** The new kits' statuses on a hero (h.burn, h.root, h.snared, h.weave, h.adrenaline, h.warp). x, y: its feet. */
    heroStatus(h, x, y, t = 0) { status(h, x, y, t, 13); },
    enemyStatus,

    /**
     * What the new AI enemies and bosses show over their sprite. mid: the height of its middle; H, R its sprite's height
     * and half width on the canvas; scale 2 for a boss. Leviathan: its flank turrets where they float, each with its
     * health, tethered to it, and a shield pip for each turret alive. Void Weaver: its beam, a cone of warning while it
     * winds up and then the lane it sweeps; a mirage shimmers. Sapper: its fuse. Hexer: its channel and the hexed. Burrower:
     * the tunnel it is under and where it will come up. And the statuses heroes put on it.
     */
    enemyOver(e, x, y, t, mid, H, R, scale) {
      if (e.mirage) { // a mirage: violet scanlines over it, and a dotted rim that wavers
        alpha(0.5, () => { for (let j = 0; j < H; j += 3) S.R(x - R + ((Math.floor(t / 60) + j) % 3), y + 2 - H + j, R * 2, 1, VIOLET); });
        oval(x, mid, R + 2, H / 2 + 2, '#ecd0ff', 3, t / 300);
      }
      if (Array.isArray(e.turrets)) {
        const hp = ENEMIES.leviathan?.turrets?.hp ?? 260;
        e.turrets.forEach((part, n) => {
          const px = Number.isFinite(part.x) ? x + (part.x - e.x) * PX : x + (part.side ?? (n ? 1 : -1)) * (R + 10), py = Number.isFinite(part.y) ? y + (part.y - e.y) * PX : mid;
          alpha(0.7, () => line(S, x, mid, px, py - 6, '#7fe3d8'));
          shadow(px, py, 7);
          S.E(px, py - 4, 8, 6, INK); S.ball(px, py - 5, 7, 5, SEA); S.R(px - 5, py - 6, 10, 1, lit(SEA, 0.4));
          const side = part.side ?? (n ? 1 : -1), ca = side, cd = part.cd > 0 ? 1 : 0;
          for (let d = 4; d < 10 - cd * 2; d++) { S.R(px + ca * d - 1, py - 7, 3, 3, INK); S.R(px + ca * d, py - 6, 1, 1, '#c3ccdb'); }
          S.R(px - 1, py - 8, 2, 2, GOLD);
          meter(px - 7, py - 15, 14, part.hp / hp, '#7fe3d8', 2);
        });
        for (let k = 0; k < e.turrets.length; k++) { const sx = x - 3 * e.turrets.length + k * 6 + 1, sy = y - H - (e.hp < e.max ? 12 : 8); rows(S, sy - 1, INK, [[sx - 1, 6], [sx - 1, 6], [sx - 1, 6], [sx, 4], [sx + 1, 2]]); rows(S, sy, '#bfe9ff', [[sx, 4], [sx, 4], [sx + 1, 2]]); }
      }
      if (e.beam) { // the Void Weaver's beam
        const D = ENEMIES.void_weaver?.beam ?? { range: 360, width: 36, sweep: 1.885, windup: 1.1 }, range = D.range * PX, half = (D.width * PX) / 2;
        const sx = x, sy = mid;
        if (e.beam.age < 0) { // winding up: the fan it will sweep, dashed along both edges and filling as it comes
          const frac = clamp(1 + e.beam.age / D.windup, 0, 1), blink = Math.floor(t / (frac > 0.66 ? 60 : 120)) % 2;
          for (let d = 8; d < range; d += 3) for (let k = 0; k <= 8; k++) { const a = e.beam.start + (D.sweep * k) / 8; if (k % 8 === 0 || (d > range - 4 && k % 2 === 0) || hash(k, d) < frac * 0.12) { alpha(k % 8 === 0 ? (blink ? 1 : 0.6) : 0.35, () => S.R(sx + Math.cos(a) * d - 1, sy + Math.sin(a) * d - 1, 2, 2, k % 8 === 0 ? VIOLET : '#ecd0ff')); } }
          alpha(0.25 + frac * 0.5, () => S.E(sx, sy, 4 + frac * 4, 4 + frac * 4, VIOLET));
        } else { // sweeping: a lane of violet with a white core, its edges flickering
          const ca = Math.cos(e.beam.aim), sa = Math.sin(e.beam.aim), f = Math.floor(t / 50);
          for (let d = 6; d < range; d += 2) {
            const jit = hash(d, f) * 2, w = half + jit;
            alpha(0.35, () => S.R(sx + ca * d - sa * w - 1, sy + sa * d + ca * w - 1, 2, 2, VIOLET)); alpha(0.35, () => S.R(sx + ca * d + sa * w - 1, sy + sa * d - ca * w - 1, 2, 2, VIOLET));
            for (let v = -half * 0.5; v <= half * 0.5; v += 2) S.R(sx + ca * d - sa * v - 1, sy + sa * d + ca * v - 1, 2, 2, Math.abs(v) < 2 ? WHITE : '#ecd0ff');
          }
          star(sx + ca * range, sy + sa * range);
        }
      }
      if (e.fuse > 0) { // a lit fuse: a red ring of where it will burst, flashing faster as it burns down, and a spark on top
        const D = ENEMIES.sapper?.fuse ?? { time: 0.9, r: 85 }, left = clamp(e.fuse / D.time, 0, 1), on = Math.floor(t / (40 + left * 120)) % 2;
        alpha(on ? 0.9 : 0.45, () => ring(x, y - 2, D.r * PX, ALARM, { gap: 2, thick: 2, a0: t / 200 }));
        alpha(0.12 + (1 - left) * 0.2, () => S.E(x, y - 2, D.r * PX * (1 - left), D.r * PX * (1 - left), ALARM));
        S.R(x - 1, y - H - 2, 3, 3, INK); S.R(x, y - H - 1, 1, 1, on ? WHITE : GOLD);
      }
      if (e.channel > 0) { // a Hexer channelling: a circle of runes on the ground at the reach of its aura, rising runes at its staff
        const aura = ENEMIES.hexer?.aura ?? { r: 180, channel: 1.2 }, r = aura.r * PX, frac = 1 - clamp(e.channel / aura.channel, 0, 1);
        alpha(0.6, () => ring(x, y, r, VIOLET, { gap: 4, a0: -t / 500 }));
        alpha(0.9, () => ring(x, y, r, '#ecd0ff', { turn: frac, a0: -Math.PI / 2, thick: 2 }));
        for (let k = 0; k < 4; k++) { const u = ((t / 400 + k / 4) % 1), px = x + 7 + Math.sin(u * 6 + k) * 3, py = y - H - u * 14; alpha(1 - u, () => { S.R(px - 1, py, 3, 1, VIOLET); S.R(px, py - 1, 1, 3, VIOLET); }); }
      }
      if (e.tunnel) { // under the ground: a crack runs to where it will come up, and a ring there fills as it comes
        const D = ENEMIES.burrower?.tunnel ?? { r: 55, crackTime: 1.1, travelTime: 0.6 }, tx = x + (e.tunnel.x - e.x) * PX, ty = y + (e.tunnel.y - e.y) * PX;
        const frac = 1 - clamp((e.tunnel.ttl ?? 0) / (D.crackTime + D.travelTime), 0, 1), n = Math.max(1, Math.round(Math.hypot(tx - x, ty - y) / 2));
        for (let i = 0; i <= n * frac; i++) { const u = i / n, jx = (hash(i, e.id | 0) - 0.5) * 3; S.R(x + (tx - x) * u + jx, y + (ty - y) * u, 2, 1, i % 4 ? BARK : '#3a2a1a'); }
        alpha(0.15 + frac * 0.25, () => S.E(tx, ty, D.r * PX * frac, D.r * PX * frac * 0.8, BARK));
        alpha(Math.floor(t / 90) % 2 ? 1 : 0.6, () => oval(tx, ty, D.r * PX, D.r * PX * 0.8, HOT, 3, t / 300, 2));
        for (let k = 0; k < 5; k++) S.R(tx + (scatterX(k + (e.id | 0)) - 0.5) * 14, ty + (scatterY(k) - 0.5) * 8 - frac * 3, 2, 2, BARK);
      }
      enemyStatus(e, x, y, t, H, scale);
    },

    /** A Flame Mortar: a stone ring under a fat iron barrel tilted to fire where it aims, kicking back as it fires. Tier 2 bands it in gold, Tier 3 keeps a fire in its mouth. */
    mortar(st, x, y, t = 0) {
      const T = TEAMS[st.team].color, D = STRUCTS.mortar ?? { buildTime: 2.5, rate: 0.65 }, cx = x + 10, cy = y + 11, on = !(st.wait > 0), tier = st.tier | 0;
      const iron = on ? '#4b536e' : '#6b7390', band = !on ? '#8a93ad' : tier >= 2 ? GOLD : COPPER, recoil = on && st.cd > 0 ? clamp((st.cd * D.rate - 0.8) / 0.2, 0, 1) : 0;
      shadow(cx, cy + 6, 11);
      S.E(cx, cy + 3, 10, 6, INK); S.E(cx, cy + 2, 9, 5, lit(STEEL, -0.4)); S.E(cx, cy + 1, 9, 4.5, STEEL);
      for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4 + 0.39; S.R(cx + Math.cos(a) * 8, cy + 1 + Math.sin(a) * 4, 1, 1, lit(STEEL, -0.55)); }
      S.R(cx - 6, cy + 4, 12, 2, T); S.R(cx - 6, cy + 4, 12, 1, lit(T, 0.4));
      const ca = Math.cos(st.aim ?? 0), sa = Math.sin(st.aim ?? 0) * 0.6, at = (d) => [cx + ca * (d - recoil * 2), cy - 2 - d * 0.8 + sa * (d - recoil * 2)];
      for (let d = 0; d <= 6; d++) { const [bx, by] = at(d); S.E(bx, by, 4.4, 3.4, INK); }
      for (let d = 0; d <= 6; d++) { const [bx, by] = at(d); S.E(bx, by, 3.6, 2.7, d === 2 || d === 5 ? band : d === 6 ? lit(iron, 0.3) : iron); if (d < 6) S.R(bx - 3, by - 1, 1, 1, lit(iron, 0.45)); }
      const [mx, my] = at(6);
      S.E(mx, my, 2.6, 1.8, INK);
      pip(st.team, cx, cy + 5);
      if (!on) return meter(x + 2, y + 21, 16, 1 - st.wait / D.buildTime, WHITE, 2);
      if (tier >= 3) { S.E(mx, my, 1.8, 1.1, HOT); S.R(mx - 1, my, 1, 1, GOLD); if (Math.floor(t / 100) % 2) S.R(mx, my - 2, 1, 1, LAVA); glow(mx, my, 8, HOT, 0.4); }
      if (recoil > 0.5) { S.R(mx - 2, my - 3, 1, 1, '#c3ccdb'); S.R(mx + 2, my - 4, 1, 1, '#c3ccdb'); }
      if (st.hp < st.max) { cracks(x, y, st.hp / st.max); meter(x + 2, y + 21, 16, st.hp / st.max, T, 2); }
    },

    /** A Scrap Relay: a lattice mast on a plate, a dish at its head, a pulse of gold sent out from it while it works. Tier 2 adds a second dish, Tier 3 a red beacon. */
    relay(st, x, y, t = 0) {
      const T = TEAMS[st.team].color, D = STRUCTS.relay ?? { buildTime: 2 }, cx = x + 10, on = !(st.wait > 0), tier = st.tier | 0;
      const frame = on ? STEEL : '#8a93ad', dish = on ? '#c3ccdb' : '#9aa2b8';
      shadow(cx, y + 18, 10);
      S.R(x + 3, y + 13, 14, 6, INK); S.R(x + 4, y + 13, 12, 5, lit(frame, -0.3)); S.R(x + 4, y + 13, 12, 1, lit(frame, 0.3)); S.R(x + 4, y + 16, 12, 1, T);
      line(S, cx - 5, y + 14, cx - 1, y + 4, INK, 2); line(S, cx + 5, y + 14, cx + 1, y + 4, INK, 2);
      line(S, cx - 5, y + 14, cx - 1, y + 4, frame); line(S, cx + 5, y + 14, cx + 1, y + 4, frame);
      for (let j = 6; j < 14; j += 3) { const w = Math.round((j - 4) * 0.45); S.R(cx - w, y + j, w * 2 + 1, 1, lit(frame, -0.25)); }
      S.E(cx + 2, y + 3, 5.2, 3.2, INK); S.E(cx + 2, y + 3, 4.2, 2.3, dish); S.E(cx + 1, y + 2.6, 2, 1, WHITE); S.R(cx + 2, y + 1, 1, 2, INK);
      if (tier >= 2) { S.E(cx - 5, y + 7, 3, 2, INK); S.E(cx - 5, y + 7, 2.2, 1.4, on ? GOLD : dish); }
      S.R(cx - 1, y + 9, 2, 2, on ? T : '#6b7390'); S.R(x + 13, y + 14, 3, 2, on ? GOLD : '#8a93ad'); S.R(x + 13, y + 14, 1, 1, on ? PALE : '#b4bccf');
      pip(st.team, cx, y + 16);
      if (!on) return meter(x + 2, y + 21, 16, 1 - st.wait / D.buildTime, WHITE, 2);
      const u = (t / (tier >= 3 ? 700 : 900)) % 1;
      alpha(1 - u, () => ring(cx + 2, y + 3, 3 + u * (tier >= 3 ? 16 : 12), GOLD, { gap: 3 }));
      if (tier >= 3) { S.R(cx + 1, y - 1, 3, 2, INK); S.R(cx + 2, y - 1, 1, 1, Math.floor(t / 250) % 2 ? ALARM : HOT); }
      if (st.hp < st.max) { cracks(x, y, st.hp / st.max); meter(x + 2, y + 21, 16, st.hp / st.max, T, 2); }
    },

    /** A Jump Pad: a flat plate ringed in the team's colour, chevrons radiating outward (or running along st.aim when set). Tier 2 rims it in gold, Tier 3 adds red highlights. */
    jumppad(st, x, y, t = 0) {
      const T = TEAMS[st.team].color, D = STRUCTS.jumppad ?? { buildTime: 1 }, cx = x + 10, cy = y + 11, on = !(st.wait > 0), tier = st.tier | 0;
      const directed = Number.isFinite(st.aim) && st.aim !== 0;
      const a = directed ? st.aim : 0, ca = Math.cos(a), sa = Math.sin(a);
      S.E(cx, cy + 1, 9.5, 6.5, INK); S.E(cx, cy + 1, 8.5, 5.5, '#3a4158'); S.E(cx, cy, 7.5, 4.5, on ? '#4b536e' : '#5d6478'); S.E(cx - 2, cy - 1.5, 3, 1, lit('#4b536e', 0.35));
      oval(cx, cy + 0.5, 8.5, 5.5, on ? (tier >= 2 ? GOLD : T) : '#8a93ad', 2);
      for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { S.R(cx + i * 6 - 1, cy + j * 3, 2, 1, lit(STEEL, 0.3)); }
      if (directed) {
        const chevron = (along, col) => { for (let v = -3; v <= 3; v++) { const u = along - Math.abs(v) * 0.8; S.R(cx + ca * u - sa * v, cy + (sa * u + ca * v) * 0.6, 1, 1, col); } };
        const lanes = tier >= 3 ? 4 : 3;
        for (let c = 0; c < lanes; c++) {
          const along = on ? -5 + ((c * (12 / lanes) + t / 80) % 12) : -4 + c * 4, bright = along > 2;
          chevron(along, !on ? '#8a93ad' : tier >= 3 && c % 2 ? ALARM : bright ? WHITE : ICE);
        }
      } else {
        // Omnidirectional launch (matches sim.js using hero aim): four pulsing chevrons radiating N/E/S/W.
        const step = on ? 1.5 + ((t / 120) % 3) : 2.5;
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        dirs.forEach(([dx, dy], i) => {
          const col = !on ? '#8a93ad' : tier >= 3 && i % 2 ? ALARM : step > 3.2 ? WHITE : ICE;
          for (let v = -2; v <= 2; v++) {
            const along = step + 1.5 - Math.abs(v) * 0.7;
            S.R(cx + dx * along - dy * v, cy + (dy * along + dx * v) * 0.65, 1, 1, col);
          }
        });
      }
      pip(st.team, cx, cy);
      if (!on) return meter(x + 2, y + 21, 16, 1 - st.wait / D.buildTime, WHITE, 2);
      glow(cx + (directed ? ca * 4 : 0), cy + (directed ? sa * 2.4 : 0), 9, tier >= 3 ? HOT : ICE, 0.25);
      if (st.hp < st.max) { cracks(x, y + 4, st.hp / st.max); meter(x + 2, y + 21, 16, st.hp / st.max, T, 2); }
    },

    /** An adjacency synergy between two structures, from (x1, y1) to (x2, y2): a dotted line in its colours, pulses running along it, a node at each end. colours: [dim, bright] for a kind this file does not know. */
    conduit(x1, y1, x2, y2, kind, t = 0, colours) {
      const [dim, bright] = CONDUIT_COL[kind] ?? colours ?? ['#e8ecf5', WHITE], len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.round(len / 2));
      alpha(0.55, () => { for (let i = 0; i <= n; i += 2) S.R(x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n, 1, 1, dim); });
      for (let k = 0; k < 3; k++) {
        const u = ((t / 700 + k / 3) % 1), px = x1 + (x2 - x1) * u, py = y1 + (y2 - y1) * u;
        S.R(px - 2, py - 2, 4, 4, INK); S.R(px - 1, py - 1, 2, 2, k ? dim : bright);
      }
      for (const [px, py] of [[x1, y1], [x2, y2]]) { S.R(px - 2, py - 2, 5, 5, INK); S.R(px - 1, py - 1, 3, 3, dim); S.R(px, py, 1, 1, bright); }
    },

    /** An active terrain hazard from the snapshot (s.hazards): a Caldera vent warning that it will blow, then erupting, or a barge's crane pad about to be hit. */
    hazard(hz, x, y, t = 0) {
      const r = (hz.r ?? 60) * PX, f = Math.floor(t / 80);
      if (hz.kind === 'crane') { // the pad's rim beats in amber and red; the crate itself is the craneTelegraph and craneDrop bursts
        const beat = Math.floor(t / 140) % 2;
        alpha(0.1 + beat * 0.1, () => S.E(x, y, r, r, GOLD));
        alpha(beat ? 1 : 0.65, () => { ring(x, y, r, ALARM, { gap: 3, thick: 2, a0: t / 400 }); ring(x, y, r - 4, GOLD, { gap: 5, thick: 2, a0: -t / 400 }); });
      } else if (hz.phase === 'telegraph') { // the cracks glow brighter and faster, smoke rises, a dashed rim beats
        const beat = Math.floor(t / 140) % 2;
        alpha(0.12 + beat * 0.1, () => S.E(x, y, r, r, LAVA));
        alpha(beat ? 1 : 0.65, () => ring(x, y, r, ALARM, { gap: 3, thick: 2, a0: t / 400 }));
        for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU + 0.3, ca = Math.cos(a), sa = Math.sin(a); for (let d = r * 0.2; d < r * 0.85; d += 2) S.R(x + ca * d, y + sa * d, 2, 1, d < r * 0.5 ? GOLD : HOT); }
        for (let k = 0; k < 5; k++) { const u = ((t / 900 + k / 5) % 1), px = x + (scatterX(k) - 0.5) * r + Math.sin(u * 5 + k) * 3, py = y - u * 30; alpha((1 - u) * 0.6, () => S.E(px, py, 2 + u * 3, 1.5 + u * 2, ASH)); }
      } else if (hz.phase === 'eruption') { // a fountain of lava, drops thrown out, the ground lit round it
        glow(x, y - 10, r + 14, LAVA, 0.55);
        alpha(0.35, () => S.E(x, y, r, r, HOT));
        ring(x, y, r, LAVA, { thick: 2 });
        for (let j = 0; j < 34; j++) { const u = j / 34, w = Math.max(2, Math.round(r * 0.5 * (1 - u * 0.7))), sway = Math.round(Math.sin(f * 0.8 + u * 6) * u * 4); S.R(x - w / 2 + sway, y - j, w, 1, u < 0.25 ? ALARM : u < 0.6 ? LAVA : u < 0.85 ? HOT : GOLD); }
        S.R(x - 1, y - 30, 2, 26, PALE);
        for (let k = 0; k < 12; k++) { const a = scatterX(k + f) * TAU, u = ((t / 500 + scatterY(k)) % 1), far = r * u * 1.2, px = x + Math.cos(a) * far, py = y + Math.sin(a) * far * 0.6 - Math.sin(u * Math.PI) * 18; S.R(px - 1, py - 1, 3, 3, INK); S.R(px, py, 1 + (k % 2), 1 + (k % 2), k % 3 ? HOT : GOLD); }
      } else alpha(0.5, () => ring(x, y, r, HOT, { gap: 4, a0: t / 900 }));
    },

    /**
     * An area from the snapshot (s.zones), at (x, y): Cinder's Flame Wall and Supernova, Prism's decoy and Orbital Beam,
     * Bramble's Snare Mine and Thorn Dome, a Flame Mortar's shell in flight and the embers it leaves, a Solar Flare's strike.
     * Returns whether it knew the kind.
     */
    zone(z, x, y, t = 0) {
      const T = TEAMS[z.team]?.color ?? GOLD, f = Math.floor(t / 80), H = sim.HEROES ?? {};
      switch (z.kind) {
        case 'flameWall': { // a line of fire across the way it was cast, over a scorch on the ground
          const q = H.cinder?.q ?? { width: 240, depth: 40 }, half = ((z.w ?? q.width) * PX) / 2, ca = Math.cos(z.aim ?? 0), sa = Math.sin(z.aim ?? 0), deep = (q.depth * PX) / 2;
          alpha(0.3, () => { for (let v = -half; v <= half; v += 2) for (let u = -deep; u <= deep; u += 3) S.R(x + ca * u - sa * v, y + sa * u + ca * v, 2, 2, '#2b1a1c'); });
          for (let v = -half; v <= half; v += 4) { const px = x - sa * v, py = y + ca * v, k = Math.round(v); flame(px, py, 4, 5 + Math.floor(hash(k, f) * 6), f + k); }
          glow(x, y - 4, half * 0.8, HOT, 0.25);
          break;
        }
        case 'nova': { // Supernova: a ring of fire racing out, a gold one inside it, darts of flame thrown off
          const r = (z.radius ?? 0) * PX;
          ring(x, y, r, HOT, { thick: 3 }); ring(x, y, Math.max(0, r - 4), GOLD, { gap: 2 });
          for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU + f * 0.1, px = x + Math.cos(a) * (r + 3), py = y + Math.sin(a) * (r + 3); S.R(px - 1, py - 1, 3, 3, INK); S.R(px, py, 1, 1, k % 2 ? ALARM : PALE); }
          glow(x, y, r + 8, HOT, 0.3);
          break;
        }
        case 'orbital': { // the Orbital Beam's mark: a lane dashed along both edges, filling from the end, a target at its head
          const r = H.prism?.r ?? { range: 760, width: 96, windup: 0.7 }, len = r.range * PX, half = ((z.w ?? r.width) * PX) / 2, ca = Math.cos(z.aim ?? 0), sa = Math.sin(z.aim ?? 0);
          const frac = 1 - clamp(z.ttl / (z.windup ?? r.windup), 0, 1), blink = Math.floor(t / (frac > 0.66 ? 50 : 100)) % 2;
          for (let d = 4; d < len; d += 3) {
            if ((d + Math.floor(t / 40)) % 9 < 6) for (const side of [-1, 1]) S.R(x + ca * d - sa * half * side - 1, y + sa * d + ca * half * side - 1, 2, 2, blink ? T : WHITE);
            if (d > len * (1 - frac)) alpha(0.18, () => S.R(x + ca * d - sa * half, y + sa * d + ca * half, 2, 2, T)), alpha(0.18, () => { for (let v = -half; v < half; v += 4) S.R(x + ca * d - sa * v, y + sa * d + ca * v, 2, 2, T); });
          }
          const ex = x + ca * len, ey = y + sa * len;
          oval(ex, ey, 6, 6, WHITE, 2, t / 200, 2); star(ex, ey);
          break;
        }
        case 'dome': { // the Thorn Dome: a faint dome in the team's colour, thorns standing out round its rim, turning
          const r = (z.r ?? 175) * PX;
          alpha(0.1, () => S.E(x, y, r, r, LEAF)); alpha(0.06, () => S.E(x - r * 0.25, y - r * 0.3, r * 0.5, r * 0.35, WHITE));
          ring(x, y, r, MOSS, { thick: 2 }); alpha(0.8, () => ring(x, y, r - 3, T, { gap: 4, a0: t / 1500 }));
          const n = Math.max(12, Math.round(r / 3));
          for (let k = 0; k < n; k++) { const a = (k / n) * TAU + t / 3000, ca = Math.cos(a), sa = Math.sin(a), len = k % 2 ? 3 : 5; for (let d = 0; d < len; d++) S.R(x + ca * (r + d), y + sa * (r + d), 1, 1, d === len - 1 ? '#dfe6f0' : BARK); }
          break;
        }
        case 'mine': { // a Snare Mine: a seed-pod of thorns, its eye blinking, the reach that springs it marked faintly
          const q = H.bramble?.q ?? { triggerR: 45 }, blink = Math.floor(t / 400) % 3 === 0;
          alpha(0.3, () => ring(x, y, q.triggerR * PX, MOSS, { gap: 3 }));
          S.E(x, y + 1, 5, 3, INK); S.ball(x, y - 1, 4, 3, BARK);
          for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; S.R(x + Math.cos(a) * 5, y - 1 + Math.sin(a) * 3.5, 1, 1, '#dfe6f0'); }
          S.R(x - 1, y - 2, 2, 2, blink ? EMERALD : '#2c6b3a'); S.R(x - 4, y + 2, 2, 1, T);
          break;
        }
        case 'decoy': { // Prism's decoy: the hero's own picture, flickering like a hologram, with its health
          const hp = H.prism?.q?.hp ?? 55;
          if (heroSprite) { const c = heroSprite('prism', Math.max(0, z.team | 0)); alpha(0.45 + (f % 3 === 0 ? 0.2 : 0), () => g.drawImage(c, Math.round(x - c.width / 2), Math.round(y + 1 - c.height))); }
          alpha(0.5, () => { for (let j = 0; j < 30; j += 3) S.R(x - 9, y - 29 + j + (f % 3), 18, 1, T); });
          oval(x, y - 1, 10, 4, T, 2, t / 300);
          meter(x - 8, y - 35, 16, (z.hp ?? hp) / hp, T, 2);
          break;
        }
        case 'mortar': { // a mortar shell on its way: where it will land, dashed and filling; the shell up on its arc; its shadow on the ground
          const D = STRUCTS.mortar ?? { splashR: 85, arc: { flightTime: 0.85, height: 105 } }, p = 1 - clamp(z.ttl / D.arc.flightTime, 0, 1), r = D.splashR * PX;
          alpha(0.1 + p * 0.2, () => S.E(x, y, r * p, r * p * 0.8, ALARM));
          alpha(Math.floor(t / 80) % 2 ? 1 : 0.6, () => oval(x, y, r, r * 0.8, ALARM, 4, t / 300, 2));
          const fx = Number.isFinite(z.fromX) ? x + (z.fromX - z.x) * PX : x, fy = Number.isFinite(z.fromY) ? y + (z.fromY - z.y) * PX : y - 40;
          const gx = fx + (x - fx) * p, gy = fy + (y - fy) * p, up = 4 * p * (1 - p) * D.arc.height * PX;
          alpha(0.3, () => S.E(gx, gy, 3, 1.5, '#141a33'));
          for (let k = 1; k <= 4; k++) { const q = Math.max(0, p - k * 0.04), tx = fx + (x - fx) * q, ty = fy + (y - fy) * q - 4 * q * (1 - q) * D.arc.height * PX; alpha(1 - k * 0.22, () => S.R(tx - 1, ty - 1, 2, 2, k < 2 ? GOLD : HOT)); }
          S.E(gx, gy - up, 3, 3, INK); S.ball(gx, gy - up, 2.2, 2.2, '#4b536e'); S.R(gx - 1, gy - up - 1, 1, 1, z.hot ? HOT : '#c3ccdb');
          break;
        }
        case 'embers': { // a patch the Tier 3 mortar's shell set burning: scorch, glowing coals and small flames
          const r = (STRUCTS.mortar?.burn?.r ?? 75) * PX;
          alpha(0.3, () => S.E(x, y, r, r * 0.8, '#2b1a1c'));
          for (let k = 0; k < 14; k++) { const a = scatterX(k) * TAU, far = Math.sqrt(scatterY(k)) * r * 0.9, px = x + Math.cos(a) * far, py = y + Math.sin(a) * far * 0.8; S.R(px, py, 2, 1, (k + f) % 3 ? LAVA : GOLD); if (k % 3 === 0) flame(px, py, 3, 3 + ((k + f) % 3), f + k); }
          glow(x, y, r, LAVA, 0.2);
          break;
        }
        case 'solar': { // a Solar Flare about to strike: a sun burned into the ground, its rays turning, filling as it comes
          const D = ECLIPSES.solar_flare ?? { windup: 1.5, r: 105 }, r = (z.r ?? D.r) * PX, frac = 1 - clamp(z.ttl / D.windup, 0, 1);
          alpha(0.1 + frac * 0.2, () => S.E(x, y, r * frac, r * frac, GOLD));
          alpha(Math.floor(t / (frac > 0.66 ? 60 : 120)) % 2 ? 1 : 0.6, () => ring(x, y, r, HOT, { gap: 3, thick: 2, a0: t / 600 }));
          for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU + t / 900, ca = Math.cos(a), sa = Math.sin(a); for (let d = r * 0.35; d < r * (0.55 + (k % 2) * 0.15); d += 1.5) S.R(x + ca * d, y + sa * d, 1, 1, k % 2 ? GOLD : PALE); }
          S.E(x, y, r * 0.25, r * 0.25, GOLD); S.R(x - 1, y - 1, 2, 2, WHITE);
          break;
        }
        default: return false;
      }
      return true;
    },

    /** The Armored Convoy at (x, y), where its wheels touch: the wagon, a banner flying from its mast, its health and its time left. */
    convoy(c, x, y, t = 0) {
      const f = Math.floor(t / 120) % 4, spr = convoySprite(f), wave = Math.floor(t / 150) % 3;
      shadow(x, y + 1, 22);
      g.drawImage(spr, Math.round(x - spr.width / 2), Math.round(y + 2 - spr.height));
      const mx = x - 14, my = y - 28;
      S.R(mx - 1, my - 14, 3, 16, INK); S.R(mx, my - 13, 1, 15, BARK);
      for (let j = 0; j < 7; j++) { const len = 12 - Math.abs(j - 3), sway = Math.round(Math.sin(wave + j * 0.7) * 1.2); S.R(mx + 1, my - 13 + j, len + 2, 1, INK); S.R(mx + 1, my - 13 + j, len, 1, j === 3 ? GOLD : j % 2 ? ALARM : lit(ALARM, -0.25)); if (sway) S.R(mx + len - 1, my - 13 + j + sway, 1, 1, lit(ALARM, -0.4)); }
      S.R(mx + 3, my - 11, 3, 3, GOLD); S.R(mx + 4, my - 10, 1, 1, PALE);
      meter(x - 16, y - 36, 32, c.hp / (c.max || 1), '#e58cff', 3);
      if (c.ttl > 0) meter(x - 16, y - 31, 32, c.ttl / (CONVOY_DEF?.ttl ?? 30), GOLD, 1);
      if (Math.floor(t / 200) % 5 === 0) star(x + 2, y - 26);
    },

    /**
     * A lore fragment lying where it fell (p from the snapshot: src says where it came from, ttl how long it has left; it
     * blinks in its last five seconds): its shadow, a glow in its source's colour (violet from fog or the Core, gold from a
     * convoy, a boss or a shrine, pale gold from anywhere else), the scroll or tablet bobbing over it, sparks going round
     * it and motes rising off it.
     */
    lore(p, x, y, t = 0) {
      if (p.ttl < 5 && Math.floor(t / 150) % 2) return;
      const src = p.src, arcane = src === 'fog' || src === 'core', col = arcane ? VIOLET : src === 'convoy' || src === 'boss' || src === 'shrine' ? GOLD : LORE_PALE;
      const id = p.id | 0, gy = y - 12 + Math.round(Math.sin(t / 260 + id) * 2), spr = loreSprite(arcane);
      shadow(x, y, 6);
      glow(x, gy, 18, col, 0.5);
      g.drawImage(spr, Math.round(x - spr.width / 2), Math.round(gy - spr.height / 2));
      for (let k = 0; k < 4; k++) { const a = t / 420 + (k * TAU) / 4, px = x + Math.cos(a) * 11, py = gy + Math.sin(a) * 5; S.R(px - 1, py - 1, 3, 3, INK); S.R(px, py, 1, 1, k % 2 ? col : WHITE); }
      for (let k = 0; k < 3; k++) { const u = (t / 900 + k / 3) % 1, px = x + (scatterX(k + id) - 0.5) * 12, py = gy - 6 - u * 14; alpha(1 - u, () => S.R(px, py, 1, 1, k % 2 ? VIOLET : GOLD)); }
      g.globalAlpha = 1;
    },

    /** The Merchant's Anvil: a bronze anvil under a pair of scales, coins going round it, its band in col. */
    merchant(x, y, col = GOLD, t = 0) {
      const bronze = '#c08a4a', tilt = Math.round(Math.sin(t / 500) * 2), f = Math.floor(t / 110);
      shadow(x, y + 6, 12);
      S.E(x, y + 3, 11, 5, INK); S.E(x, y + 2, 10, 4, lit(bronze, -0.4)); S.E(x, y + 1, 10, 3.5, lit(bronze, -0.15));
      S.R(x - 7, y - 2, 14, 4, INK); S.R(x - 6, y - 2, 12, 3, lit(bronze, -0.2)); S.R(x - 6, y - 2, 12, 1, col);
      S.R(x - 4, y - 7, 8, 6, INK); S.R(x - 3, y - 7, 6, 5, bronze); S.R(x - 3, y - 7, 2, 5, lit(bronze, 0.3));
      S.R(x - 11, y - 11, 21, 5, INK); S.R(x - 10, y - 10, 19, 3, bronze); S.R(x - 10, y - 10, 19, 1, lit(bronze, 0.5)); S.R(x - 10, y - 8, 4, 1, INK);
      S.R(x - 1, y - 24, 2, 13, INK); S.R(x, y - 23, 1, 12, STEEL); // the scales' post, and their beam tipping slowly
      line(S, x - 9, y - 22 + tilt, x + 9, y - 22 - tilt, INK, 2); line(S, x - 9, y - 22 + tilt, x + 9, y - 22 - tilt, GOLD);
      for (const side of [-1, 1]) { const px = x + side * 9, py = y - 22 - side * tilt; line(S, px, py, px - 3, py + 5, STEEL); line(S, px, py, px + 3, py + 5, STEEL); S.R(px - 4, py + 5, 9, 2, INK); S.R(px - 3, py + 5, 7, 1, side < 0 ? GOLD : '#c3ccdb'); }
      S.R(x - 2, y - 26, 4, 3, INK); S.R(x - 1, y - 25, 2, 1, col);
      for (let k = 0; k < 4; k++) { const a = t / 380 + k * 1.57, px = x + Math.cos(a) * 14, py = y - 8 + Math.sin(a) * 5; S.R(px - 1, py - 1, 4, 4, INK); S.R(px, py, 2, 2, (k + f) % 4 ? GOLD : PALE); }
      glow(x, y - 14, 18, col, 0.35);
    },

    /** A grove's life over the ground: motes of green light rising out of it, and a ring in the colour of the team holding it (col), if one is. */
    grove(gr, x, y, t = 0, col) {
      const r = (gr.r ?? 90) * PX;
      if (col) alpha(0.85, () => ring(x, y, r, col, { gap: 3, a0: t / 1200, thick: 2 }));
      for (let k = 0; k < 10; k++) { const u = ((t / 2400 + scatterY(k)) % 1), a = scatterX(k) * TAU, far = r * 0.8 * scatterY(k + 3), px = x + Math.cos(a) * far + Math.sin(u * 6 + k) * 2, py = y + Math.sin(a) * far * 0.8 - u * 26; alpha(Math.sin(u * Math.PI), () => { S.R(px, py, 1, 1, k % 3 ? EMERALD : WHITE); if (k % 4 === 0) S.R(px, py + 1, 1, 1, GOOD); }); }
    },

    /** The ping wheel round (cx, cy), r across: a slice for each call in PINGS with its icon, the active one lit and pushed out. */
    pingWheel(cx, cy, r, active = -1, t = 0) {
      const kinds = sim.PINGS ?? ['defend', 'core', 'raid', 'build', 'heal', 'boss'], n = kinds.length;
      radialWheel(cx, cy, r, kinds.map((kind, i) => {
        const col = PING_COL[kind] ?? WHITE;
        return { mid: PING_WHEEL[i]?.angleMid ?? ((i + 0.5) * TAU) / n, col, icon: (x, y, on) => pingIcon(kind, x, y, on ? WHITE : col) };
      }), active, t);
      if (active >= 0) pingIcon(kinds[active], cx, cy, PING_COL[kinds[active]]);
    },

    /** The quick build wheel: a slice for each structure in BUILD_WHEEL, painted by icon(i, x, y) centred on (x, y). */
    buildWheel(cx, cy, r, icon, active = -1, t = 0) {
      radialWheel(cx, cy, r, BUILD_WHEEL.map((slice, i) => ({ mid: slice.angleMid, col: GOLD, icon: (x, y) => icon(i, x, y) })), active, t);
      if (active >= 0) icon(active, cx, cy);
    },

    /** A call to the bots where it was made (p from T.ping): a column of light in the call's colour, rings on the ground, its icon bobbing over it; it blinks as it runs out. */
    pingBeacon(p, x, y, t = 0) {
      if (p.ttl < 2 && Math.floor(t / 150) % 2) return;
      const col = PING_COL[p.kind] ?? WHITE, bob = Math.round(Math.sin(t / 250) * 2);
      for (let k = 0; k < 3; k++) { const u = ((t / 1200 + k / 3) % 1); alpha((1 - u) * 0.8, () => oval(x, y, 4 + u * 18, (4 + u * 18) * 0.45, col, 2)); }
      alpha(0.25, () => S.R(x - 2, y - 40, 5, 40, col));
      for (let k = 0; k < 5; k++) { const u = ((t / 600 + k / 5) % 1); alpha(1 - u, () => S.R(x, y - u * 40, 1, 3, k % 2 ? WHITE : col)); }
      glow(x, y - 44 + bob, 12, col, 0.4);
      pingIcon(p.kind, x, y - 46 + bob, col);
      if (p.by !== undefined) { const team = sim.teamOf ? sim.teamOf(p.by) : -1; if (TEAMS[team]) S.R(x - 3, y - 37 + bob, 7, 1, TEAMS[team].color); }
    },

    /**
     * Where heroes fell: deaths ({ x, y } in world units, or [x, y]) gathered into cells over a w by h box at (ox, oy),
     * each cell lit from violet through red and orange to gold and white by how many fell there and next to it.
     * Returns the most in any one cell.
     */
    heatmap(deaths, w, h, ox = 0, oy = 0) {
      const cell = Math.max(2, Math.round(w / 48)), cols = Math.ceil(w / cell), rowsN = Math.ceil(h / cell), heat = new Float32Array(cols * rowsN);
      for (const d of deaths ?? []) {
        const dx = Array.isArray(d) ? d[0] : d?.x, dy = Array.isArray(d) ? d[1] : d?.y;
        if (!Number.isFinite(dx) || !Number.isFinite(dy)) continue;
        const ci = Math.floor((dx / WORLD.w) * cols), cj = Math.floor((dy / WORLD.h) * rowsN);
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const u = ci + i, v = cj + j; if (u >= 0 && v >= 0 && u < cols && v < rowsN) heat[v * cols + u] += i || j ? 0.35 : 1; }
      }
      let most = 0;
      for (const v of heat) most = Math.max(most, v);
      if (!most) return 0;
      for (let j = 0; j < rowsN; j++) for (let i = 0; i < cols; i++) {
        const v = heat[j * cols + i] / most;
        if (v <= 0.05) continue;
        g.globalAlpha = 0.35 + 0.6 * v;
        S.R(ox + i * cell, oy + j * cell, cell, cell, HEAT[Math.min(HEAT.length - 1, Math.floor(v * HEAT.length))]);
      }
      g.globalAlpha = 1;
      return most;
    },

    /**
     * Each biome's air over the whole view, W by H art pixels, drawn after the world and before the HUD. Like the
     * weather it is worked out from each mote's number and the time t (ms), so it keeps nothing and allocates nothing a
     * frame. Glacier: ice crystals drifting down and aurora ribbons along the top. Ruin: runic dust and fireflies in the
     * lower half. Caldera: sparks rising and bands of heat shimmer. Spire: pollen and slanted shafts of forest light.
     * Returns whether it knew the map; an unknown one draws nothing.
     */
    ambient(mapId, W, H, t = 0) {
      switch (mapId) {
        case 'glacier': {
          for (let r = 0; r < 2; r++) for (let x = 0; x < W; x += 2) { // two ribbons, each a wave on a wave, fading in and out along its length
            g.globalAlpha = 0.04 + 0.05 * (0.5 + 0.5 * Math.sin(x / 29 + t / 900 + r * 2));
            S.R(x, 5 + r * 7 + Math.sin(x / 37 + t / 2400 + r * 1.7) * 4 + Math.sin(x / 13 - t / 1700) * 1.5, 2, 3 - r, r ? '#9f8bff' : '#7dffcf');
          }
          for (let k = 0; k < 28; k++) {
            const a = scatterX(k), b = scatterY(k), px = wrap(a * W + t * 0.006 * (1 + b) + Math.sin(t / 1500 + k) * 5, W), py = wrap(b * H + t * (0.01 + 0.012 * a), H);
            g.globalAlpha = k % 3 ? 0.5 : 0.85;
            if (k % 4) S.R(px, py, 1, 1, k % 2 ? FROSTED : WHITE);
            else { S.R(px - 1, py, 3, 1, FROSTED); S.R(px, py - 1, 1, 3, FROSTED); S.R(px, py, 1, 1, WHITE); } // a crystal: a little cross with a white heart
          }
          break;
        }
        case 'ruin': {
          for (let k = 0; k < 22; k++) { // dust motes rising slowly through the lower two thirds; every fifth a rune that glows and fades
            const a = scatterX(k + 11), b = scatterY(k + 11), px = wrap(a * W + Math.sin(t / 2100 + k) * 7, W), py = H * 0.35 + wrap(b * H * 0.65 - t * (0.003 + 0.004 * a), H * 0.65);
            if (k % 5) { g.globalAlpha = 0.35 + 0.2 * b; S.R(px, py, 1, 1, k % 2 ? BONE : STONE); continue; }
            g.globalAlpha = 0.3 + 0.4 * (0.5 + 0.5 * Math.sin(t / 700 + k));
            S.R(px, py - 1, 1, 3, '#9fe6ff'); S.R(px + 1, py - 1, 1, 1, '#9fe6ff'); S.R(px - 1, py + 1, 1, 1, '#9fe6ff');
          }
          for (let k = 0; k < 12; k++) { // fireflies wandering low, each blinking on its own beat
            if (Math.sin(t / 400 + k * 1.7) < 0.2) continue;
            const px = wrap(scatterX(k + 60) * W + Math.sin(t / 1300 + k * 2.3) * 14, W), py = H * 0.62 + scatterY(k + 60) * H * 0.36 + Math.cos(t / 900 + k) * 6;
            g.globalAlpha = 0.18; S.R(px - 1, py - 1, 3, 3, GOLD);
            g.globalAlpha = 0.9; S.R(px, py, 1, 1, PALE);
          }
          break;
        }
        case 'caldera': {
          for (let j = 0; j < 5; j++) { // heat haze: thin bands that ripple and creep up the view
            const y0 = wrap(scatterY(j + 50) * H - t * 0.004, H);
            g.globalAlpha = 0.05;
            for (let x = 0; x < W; x += 3) S.R(x, y0 + Math.sin(x / 9 + t / 220 + j) * 1.5, 3, 1, '#ffb36a');
          }
          for (let k = 0; k < 30; k++) { // sparks rising from below, white-hot at first and cooling to red as they climb
            const a = scatterX(k + 30), b = scatterY(k + 30), py = wrap(b * H - t * (0.02 + 0.03 * a), H), px = wrap(a * W + Math.sin(t / 600 + k) * 3 + (H - py) * 0.04, W), u = py / H;
            g.globalAlpha = 0.25 + 0.6 * u;
            S.R(px, py, 1, k % 6 ? 1 : 2, u > 0.7 ? PALE : u > 0.45 ? GOLD : u > 0.2 ? LAVA : ALARM);
          }
          break;
        }
        case 'spire': {
          for (let j = 0; j < 4; j++) { // shafts of light slanting down from the canopy, fading towards the ground and breathing slowly
            const x0 = wrap(scatterX(j + 70) * W + t * 0.002, W + 60) - 30, wd = 6 + j * 2, pulse = 0.75 + 0.25 * Math.sin(t / 2000 + j);
            for (let y = 0; y < H * 0.85; y += 2) { g.globalAlpha = 0.07 * pulse * (1 - y / (H * 0.9)); S.R(x0 + y * 0.45, y, wd, 2, PALE); }
          }
          for (let k = 0; k < 26; k++) { // pollen drifting on the breeze, bobbing
            const a = scatterX(k + 90), b = scatterY(k + 90), px = wrap(a * W + t * (0.004 + 0.006 * b), W), py = wrap(b * H + Math.sin(t / 1100 + k * 1.3) * 5 - t * 0.002, H);
            g.globalAlpha = k % 3 ? 0.5 : 0.8;
            S.R(px, py, 1, 1, k % 2 ? '#f3f0a0' : '#d8f5a0'); if (k % 7 === 0) S.R(px + 1, py, 1, 1, LEAF);
          }
          break;
        }
        default: return false;
      }
      g.globalAlpha = 1;
      return true;
    },

    /**
     * A blueprint in miniature for its card: each piece ({ type, dx, dy } round the anchor, as blueprints.js keeps them;
     * bp may be the blueprint or its items) as a tile of its own shape and colour, fitted and centred in a w by h box at
     * the canvas's corner, with the anchor marked. team: whose colour the pieces wear. Returns how many pieces it drew.
     */
    blueprintPreview(bp, w, h, team = 0) {
      const items = Array.isArray(bp) ? bp : Array.isArray(bp?.items) ? bp.items : [];
      const T = TEAMS[team]?.color ?? TEAMS[0].color, ok = (it) => Object.hasOwn(STRUCTS, it?.type) && Number.isFinite(it.dx) && Number.isFinite(it.dy);
      let x0 = 0, x1 = 0, y0 = 0, y1 = 0; // the anchor is always in the frame
      for (const it of items) if (ok(it)) { x0 = Math.min(x0, it.dx); x1 = Math.max(x1, it.dx); y0 = Math.min(y0, it.dy); y1 = Math.max(y1, it.dy); }
      const cols = x1 - x0 + 1, rowsN = y1 - y0 + 1, c = clamp(Math.floor(Math.min((w - 4) / cols, (h - 4) / rowsN)), 2, 12);
      const ox = Math.floor((w - cols * c) / 2), oy = Math.floor((h - rowsN * c) / 2), q = Math.max(1, Math.floor(c / 4)), m = Math.floor(c / 2);
      S.R(0, 0, w, h, '#1b2036'); S.R(0, 0, w, 1, '#2a3150'); S.R(0, h - 1, w, 1, INK);
      for (let j = 0; j <= rowsN; j++) for (let i = 0; i <= cols; i++) S.R(ox + i * c, oy + j * c, 1, 1, '#2a3150'); // the grid's corners
      const ax = ox + (0 - x0) * c + m, ay = oy + (0 - y0) * c + m;
      S.R(ax - 1, ay - 1, 3, 3, INK); S.R(ax, ay, 1, 1, HOT);
      let n = 0;
      for (const it of items) {
        if (!ok(it)) continue;
        const x = ox + (it.dx - x0) * c, y = oy + (it.dy - y0) * c, e = c - 1;
        switch (it.type) {
          case 'wall': S.R(x, y, e, e, STONE); S.R(x, y, e, q, lit(T, 0.1)); S.R(x, y + e - 1, e, 1, lit(STONE, -0.35)); if (c > 5) S.R(x + m, y + q, 1, e - q, lit(STONE, -0.2)); break;
          case 'turret': S.R(x, y, e, e, INK); S.E(x + e / 2, y + e / 2 + q / 2, e / 2 - 0.5, e / 2 - 0.5, T); S.R(x + m - 1, y, Math.max(1, q), m, STEEL); break;
          case 'spikes': S.R(x, y + e - q, e, q, lit(STEEL, -0.35)); for (let k = 0; k < e; k += Math.max(2, q * 2)) { S.R(x + k, y + q, 1, e - q, STEEL); S.R(x + k, y + q, 1, 1, WHITE); } break;
          case 'shield': for (let k = 0; k < e; k++) { const half = Math.round((m - Math.abs(k - m + 0.5)) * 0.9); if (half > 0) S.R(x + m - half, y + k, half * 2, 1, k < m ? ICE : AZURE); } S.R(x + m - 1, y + m - 1, Math.max(1, q), Math.max(1, q), T); break;
          case 'frost': S.R(x + m - Math.floor(q / 2), y, q, e, ICE); S.R(x, y + m - Math.floor(q / 2), e, q, ICE); S.R(x + m - Math.floor(q / 2), y + m - Math.floor(q / 2), q, q, WHITE); break;
          case 'mortar': S.E(x + e / 2, y + e / 2, e / 2, e / 2, COPPER); S.E(x + e / 2, y + e / 2, Math.max(0.6, e / 4), Math.max(0.6, e / 4), INK); S.R(x + m, y + m, 1, 1, HOT); break;
          case 'relay': S.R(x + m - Math.floor(q / 2), y, q, e, GOLD); S.R(x + q, y + e - q, e - q * 2, q, lit(GOLD, -0.3)); S.R(x + m - q, y, q * 2, q, T); break;
          case 'jumppad': S.E(x + e / 2, y + e / 2, e / 2, e / 3, '#c3ccdb'); S.R(x + m - q, y + m - q, q * 2, 1, T); S.R(x + m, y + m - q * 2, 1, 1, WHITE); break;
          default: blueprintTile?.(it.type, x, y, e, c, q, m, T);
        }
        n++;
      }
      return n;
    },

    /**
     * The end screen's trend in a w by h box at (ox, oy): a bar for the Scrap each wave earned, the Ember's health
     * through them as a line, and above its bar a red pip for a wave with a boss and a violet one for an Eclipse. waves:
     * the rows of telemetry.summary().waves ({ scrapEarned, emberHpPct 0 to 1, boss, eclipse }). Returns how many it drew.
     */
    analyticsChart(waves, w, h, ox = 0, oy = 0) {
      const list = Array.isArray(waves) ? waves : [], n = list.length;
      const left = ox + 3, bottom = oy + h - 4, top = oy + 6, ph = Math.max(1, bottom - top), pw = Math.max(1, w - 6);
      S.R(ox, oy, w, h, '#1b2036'); S.R(ox, oy, w, 1, '#2a3150'); S.R(left - 1, bottom + 1, pw + 2, 1, STONE);
      for (let k = 1; k < 4; k++) for (let x = 0; x < pw; x += 4) S.R(left + x, top + Math.round((ph * k) / 4), 1, 1, '#2a3150'); // quarter lines
      if (!n) return 0;
      let most = 1;
      for (const r of list) if (Number.isFinite(r?.scrapEarned)) most = Math.max(most, r.scrapEarned);
      const slot = pw / n, bw = Math.max(1, Math.floor(slot) - 1);
      const hpY = (r) => bottom - Math.round(clamp(Number.isFinite(r?.emberHpPct) ? r.emberHpPct : 0, 0, 1) * ph);
      for (let i = 0; i < n; i++) {
        const r = list[i], x = Math.round(left + i * slot), bh = Math.round((Math.max(0, Number.isFinite(r?.scrapEarned) ? r.scrapEarned : 0) / most) * ph);
        if (bh > 0) { S.R(x, bottom - bh + 1, bw, bh, lit(GOLD, -0.15)); S.R(x, bottom - bh + 1, bw, 1, PALE); if (bw > 2) S.R(x + bw - 1, bottom - bh + 2, 1, bh - 1, lit(GOLD, -0.4)); }
        if (r?.boss) { S.R(x + bw / 2 - 1, oy + 1, 3, 3, INK); S.R(x + bw / 2, oy + 2, 1, 1, ALARM); }
        if (r?.eclipse) { S.R(x + bw / 2 - 1 + (r?.boss ? 3 : 0), oy + 1, 3, 3, INK); S.R(x + bw / 2 + (r?.boss ? 3 : 0), oy + 2, 1, 1, VIOLET); }
      }
      const mid = (i) => Math.round(left + i * slot + bw / 2);
      for (let i = 1; i < n; i++) line(S, mid(i - 1), hpY(list[i - 1]), mid(i), hpY(list[i]), HOT); // the Ember's health from wave to wave
      for (let i = 0; i < n; i++) { const x = mid(i), y = hpY(list[i]); S.R(x - 1, y - 1, 3, 3, INK); S.R(x, y, 1, 1, WHITE); } // and a white point on each
      return n;
    },

    /** The three new Eclipses' weather over the whole view, W by H, as art.js's own: worked out from each fleck's number and the time. Returns whether it knew the Eclipse. */
    weatherMore(eclipse, W, H, t) {
      if (eclipse === 'solar_flare') { // sunlight in wide bands of gold, and motes of heat rising and shimmering
        g.globalAlpha = 0.06;
        for (let k = 0; k < 3; k++) S.R(0, wrap(scatterY(k) * H + t * 0.008, H), W, 3 + k, GOLD);
        for (let k = 0; k < 34; k++) {
          const a = scatterX(k), b = scatterY(k), px = wrap(a * W + Math.sin(t / 500 + k) * 4, W), py = wrap(b * H - t * (0.015 + 0.02 * a), H);
          g.globalAlpha = k % 3 ? 0.45 : 0.8;
          S.R(px, py, k % 5 ? 1 : 2, 1, k % 4 ? PALE : GOLD); if (k % 6 === 0) S.R(px, py + 1, 1, 1, WHITE);
        }
      } else if (eclipse === 'phantom_fog') { // fog in long wisps drifting slowly, and pale lights that come and go in it
        for (let k = 0; k < 12; k++) {
          const wx = wrap(scatterX(k) * W + t * 0.012 * (1 + (k % 3)), W), wy = wrap(scatterY(k) * H + Math.sin(t / 3000 + k) * 6, H);
          for (let j = 0; j < 3; j++) { g.globalAlpha = 0.05 + 0.03 * (2 - j); S.R(wx, Math.min(H, wy + j * 2), 30 + (k % 4) * 15 - j * 8, 2, j ? '#aeb8cc' : '#c8d0e0'); }
        }
        for (let k = 0; k < 9; k++) {
          if ((Math.floor(t / 400) + k) % 4 === 0) continue;
          g.globalAlpha = 0.5 + 0.3 * Math.sin(t / 300 + k);
          S.R(wrap(scatterX(k + 40) * W + Math.sin(t / 900 + k) * 8, W), wrap(scatterY(k + 40) * H - t * 0.003, H), 2, 2, k % 2 ? '#bfe9ff' : '#e8fbff');
        }
      } else if (eclipse === 'twin_moon') { // two moons over the top right, a large pale one and a small violet one, and silver motes falling
        const moon = (cx, cy, r, col, shade) => {
          g.globalAlpha = 0.25; ring(cx, cy, r + 3, col, { gap: 3 });
          g.globalAlpha = 0.85;
          for (let j = -r; j <= r; j++) { const half = Math.round(Math.sqrt(r * r - j * j)); if (half > 0) S.R(cx - half, cy + j, half * 2, 1, j < -r / 3 ? lit(col, 0.3) : col); }
          for (const [i, j, c] of [[-r / 3, -r / 4, 2], [r / 4, r / 3, 1], [r / 5, -r / 2, 1]]) S.R(cx + i, cy + j, c + 1, c, shade);
        };
        moon(W - 46, 26, 12, '#e8ecf5', '#b4bccf'); moon(W - 20, 18, 6, '#c9a8ff', '#8a63e6');
        for (let k = 0; k < 24; k++) {
          const a = scatterX(k), b = scatterY(k), px = wrap(a * W + Math.sin(t / 1200 + k) * 6, W), py = wrap(b * H + t * (0.01 + 0.01 * a), H);
          g.globalAlpha = k % 2 ? 0.55 : 0.3;
          S.R(px, py, 1, k % 4 ? 1 : 2, k % 3 ? '#e8ecf5' : '#c9a8ff');
        }
      } else return false;
      g.globalAlpha = 1;
      return true;
    },

    /**
     * The new bursts over art.js's own ring: p how far it has run (0 to 1), rad its radius now, r its full radius, col its
     * colour. Returns whether it knew the kind.
     */
    fxMore(f, x, y, rad, r, p, col) {
      const id = f.id | 0, kind = f.kind;
      g.globalAlpha = 1 - p;
      switch (kind) {
        case 'flame': { // a jet that fans out over the cone it burns, and no wider
          const half = (f.cone ?? 0.42) / 2;
          g.globalAlpha = 1 - p * 0.6;
          for (let k = 1; k <= 26; k++) {
            const u = k / 26, a = (f.aim ?? 0) + half * (scatterX(k + id) * 2 - 1), h = Math.round((5 + 7 * u) * (1 - p * 0.4));
            flame(x + Math.cos(a) * rad * u, y + Math.sin(a) * rad * u + h / 2, 3 + 4 * u, h, k + Math.floor(p * 8));
          }
          break;
        }
        case 'nova': ring(x, y, rad * 0.75, GOLD, { gap: 2 }); for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4 + id, ca = Math.cos(a), sa = Math.sin(a); for (let d = rad * 0.4; d < rad * 1.1; d += 2) S.R(x + ca * d, y + sa * d, 2, 1, d > rad * 0.9 ? PALE : HOT); } break;
        case 'orbital': { // the strike: a column of light down the lane it marked, white at its heart
          const ca = Math.cos(f.aim ?? 0), sa = Math.sin(f.aim ?? 0);
          for (let d = 0; d < r; d += 2) { S.R(x + ca * d - 2, y + sa * d - 2, 4, 4, col); S.R(x + ca * d - 1, y + sa * d - 1, 2, 2, WHITE); if (hash(d, id) < 0.15) S.R(x + ca * d - sa * 6, y + sa * d + ca * 6, 1, 1, PALE); }
          break;
        }
        case 'beam': for (let k = 0; k < 3; k++) { ring(x, y, Math.max(2, rad * (1 - ((p + k / 3) % 1)) * 0.4), k % 2 ? VIOLET : '#ecd0ff', { gap: 2 }); } S.R(x - 2, y - 2, 4, 4, VIOLET); S.R(x - 1, y - 1, 2, 2, WHITE); break;
        case 'burrow': for (let k = 0; k < 10; k++) { const a = scatterX(k + id) * TAU, far = rad * (0.3 + 0.8 * scatterY(k + id)), up = Math.sin(p * Math.PI) * 10 * scatterY(k); S.R(x + Math.cos(a) * far - 1, y + Math.sin(a) * far * 0.7 - up - 1, 3, 2, k % 3 ? BARK : '#3a2a1a'); } for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU + id; line(S, x, y, x + Math.cos(a) * rad * 0.6, y + Math.sin(a) * rad * 0.45, INK); } break;
        case 'convoy': for (let k = 0; k < 9; k++) { const a = scatterX(k + id) * TAU, far = rad * (0.4 + 0.7 * scatterY(k + id)), px = x + Math.cos(a) * far, py = y + Math.sin(a) * far - p * 14; S.R(px - 1, py - 1, 4, 4, INK); S.R(px, py, 2, 2, k % 3 ? GOLD : STEEL); S.R(px, py, 1, 1, WHITE); } break;
        case 'eruption': for (let j = 0; j < 60; j += 2) S.R(x - 2 + Math.round(Math.sin(j / 5 + p * 9) * 2), y - j, 4, 2, j < 20 ? HOT : j < 40 ? GOLD : PALE); for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + id; S.R(x + Math.cos(a) * rad, y + Math.sin(a) * rad * 0.7, 2, 2, k % 2 ? GOLD : HOT); } break;
        case 'ventTelegraph': ring(x, y, r * (0.4 + 0.6 * p), ALARM, { gap: 3, thick: 2, a0: p * 3 }); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + id; line(S, x, y, x + Math.cos(a) * r * (0.3 + 0.5 * p), y + Math.sin(a) * r * (0.3 + 0.5 * p), k % 2 ? HOT : GOLD); } break;
        case 'craneTelegraph': { // a crate let down on its chain, swaying, over a shadow that gathers as it comes
          const up = (1 - p) * 70 + 8, px = x + Math.sin(p * 9 + id) * 3 * (1 - p);
          g.globalAlpha = 0.15 + 0.3 * p; S.E(x, y, 3 + 7 * p, 1.5 + 3.5 * p, '#141a33');
          g.globalAlpha = 1; for (let d = 12; d < 60; d += 3) S.R(px, y - up - d, 1, 2, d % 2 ? '#c3ccdb' : INK);
          crate(px, y - up);
          break;
        }
        case 'craneDrop': // it lands: a flash, planks thrown out, dust rolling along the deck
          if (p < 0.5) crate(x, y); else S.E(x, y - 2, 6, 3, lit(COPPER, -0.4));
          for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU + id, far = rad * (0.4 + 0.6 * p), px = x + Math.cos(a) * far, py = y + Math.sin(a) * far * 0.8; S.E(px, py, 2 + p * 3, 1.5 + p * 2, '#c3ccdb'); S.R(px - 1, py - Math.sin(p * Math.PI) * 12 - 1, 5, 3, INK); S.R(px, py - Math.sin(p * Math.PI) * 12, 3, 1, k % 3 ? COPPER : GOLD); }
          break;
        case 'hex': for (let k = 0; k < 6; k++) { const a = p * 3 + (k * TAU) / 6, b = a + TAU / 6; line(S, x + Math.cos(a) * rad * 0.6, y + Math.sin(a) * rad * 0.6, x + Math.cos(b) * rad * 0.6, y + Math.sin(b) * rad * 0.6, VIOLET); S.R(x + Math.cos(a) * rad * 0.6 - 1, y + Math.sin(a) * rad * 0.6 - 1 - p * 6, 3, 3, '#ecd0ff'); } break;
        case 'jump': oval(x, y, rad, rad * 0.45, '#c3ccdb', 2); for (let c = 0; c < 3; c++) { const cy = y - p * 20 - c * 5; for (let v = -3; v <= 3; v++) S.R(x + v, cy + Math.abs(v), 1, 1, c ? ICE : WHITE); } break;
        case 'leech': for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + id, far = rad * (1 - p) + 2, px = x + Math.cos(a) * far, py = y + Math.sin(a) * far; S.R(px - 1, py - 1, 3, 3, INK); S.R(px, py, 1, 1 + (k % 2), BLOOD); } break;
        case 'mortar': { // a shell's blast: a fireball shrinking from white to red, smoke puffing out, shards thrown
          const fr = rad * 0.6 * (1 - p * 0.6);
          S.E(x, y, fr, fr * 0.8, p < 0.3 ? PALE : p < 0.6 ? HOT : ALARM); if (p < 0.5) S.E(x, y - 1, fr * 0.5, fr * 0.4, WHITE);
          for (let k = 0; k < 7; k++) { const a = scatterX(k + id) * TAU, far = rad * (0.6 + 0.5 * p), px = x + Math.cos(a) * far, py = y + Math.sin(a) * far * 0.8 - p * 6; S.E(px, py, 2 + p * 3, 1.5 + p * 2, ASH); }
          for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + id, far = rad * (0.5 + p); S.R(x + Math.cos(a) * far, y + Math.sin(a) * far * 0.8, 1, 1, GOLD); }
          break;
        }
        case 'reflect': for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + id, far = rad * (0.5 + 0.6 * p), px = x + Math.cos(a) * far, py = y + Math.sin(a) * far; line(S, px, py, px + Math.cos(a + 2.4) * 4, py + Math.sin(a + 2.4) * 4, k % 2 ? LEAF : WHITE); } if (p < 0.3) { S.R(x - 3, y - 1, 7, 3, WHITE); S.R(x - 1, y - 3, 3, 7, WHITE); } break;
        case 'shatter': for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU + id * 0.3, ca = Math.cos(a), sa = Math.sin(a), far = rad * (0.3 + 0.8 * p); for (let d = 0; d < 4; d++) S.R(x + ca * (far + d) - sa * (d < 2 ? 1 : 0), y + sa * (far + d) + ca * (d < 2 ? 1 : 0), 1, 1, d === 3 ? WHITE : ICE); } break;
        case 'snare': for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + id, far = rad * (1 - p * 0.7); let px = x + Math.cos(a) * far, py = y + Math.sin(a) * far; for (let d = 0; d < 8; d++) { const b = a + Math.PI + Math.sin(d * 0.8) * 0.6; px += Math.cos(b) * far / 9; py += Math.sin(b) * far / 9; S.R(px, py, 2, 1, d % 3 ? MOSS : BARK); if (d === 4) S.R(px, py - 1, 1, 1, '#dfe6f0'); } } break;
        case 'split': for (const side of [-1, 1]) { const ox = x + side * rad * 0.6 * p; ring(ox, y, rad * 0.4, '#ecd0ff', { gap: 2 }); S.R(ox - 1, y - 1, 2, 2, VIOLET); } break;
        case 'lore': { // a fragment taken: a white ring and a gold one inside the burst's, and scraps of parchment and runes rising out of it
          ring(x, y, rad * 0.6, WHITE, { gap: 2 }); ring(x, y, rad * 0.4, GOLD, { gap: 3 });
          for (let k = 0; k < 7; k++) {
            const px = x + (scatterX(k + id) - 0.5) * rad * 1.6, py = y + rad * 0.3 - p * 20 - scatterY(k + id) * rad * 0.8;
            S.R(px - 1, py - 1, 3, 3, INK);
            if (k % 3 === 0) { S.R(px - 1, py, 3, 1, PARCH); S.R(px, py, 1, 1, INK); } // a scrap of parchment with a word on it
            else { const c = k % 3 === 1 ? GOLD : VIOLET; S.R(px - 1, py, 3, 1, c); S.R(px, py - 1, 1, 3, c); S.R(px, py, 1, 1, WHITE); } // a rune
          }
          break;
        }
        case 'capture': for (let k = 0; k < 6; k++) { const u = ((p + k / 6) % 1); S.R(x - 2 + (k % 3) * 2, y - u * 30, 1, 3, k % 2 ? WHITE : col); } break;
        case 'fix': for (let k = 0; k < 5; k++) { const a = scatterX(k + id) * TAU, far = rad * 0.5 + p * 6; S.R(x + Math.cos(a) * far, y + Math.sin(a) * far - p * 6, 1, 1, k % 2 ? GOLD : WHITE); } break;
        case 'ult': for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU, ca = Math.cos(a), sa = Math.sin(a); S.R(x + ca * rad * 1.15, y + sa * rad * 1.15, k % 3 ? 1 : 2, k % 3 ? 1 : 2, k % 3 ? col : WHITE); } break;
        case 'down': S.R(x - 3, y - 3, 1, 1, ALARM); S.R(x - 2, y - 2, 1, 1, ALARM); S.R(x - 1, y - 1, 3, 3, ALARM); S.R(x + 2, y + 2, 1, 1, ALARM); S.R(x + 3, y + 3, 1, 1, ALARM); S.R(x + 3, y - 3, 1, 1, ALARM); S.R(x + 2, y - 2, 1, 1, ALARM); S.R(x - 2, y + 2, 1, 1, ALARM); S.R(x - 3, y + 3, 1, 1, ALARM); break;
        case 'power': for (let k = 0; k < 4; k++) { const a = p * 4 + k * 1.57; S.R(x + Math.cos(a) * rad * 0.6, y + Math.sin(a) * rad * 0.6, 1, 1, WHITE); } break;
        default: g.globalAlpha = 1; return false;
      }
      g.globalAlpha = 1;
      return true;
    },
  };
}
