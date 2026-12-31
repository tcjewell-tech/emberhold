// Static terrain is reproducible from (id, seed). Generation never consumes a
// match RNG draw. All coordinates and velocities use world units and seconds.
// Keep this module below sim.js in the import graph. maps.test.js checks the
// geometry against the live simulation, including its slightly offset Embers.
const CELL = 40;
const COLS = 90, ROWS = 85;
const EMBERS = [
  { x: 1800, y: 720 },
  { x: 2760, y: 2360 },
  { x: 840, y: 2360 },
];
const ARENA = { x: 1800, y: (720 + 2360 + 2360) / 3, r: 1580 };
const EMBER_CLEARANCE = 6 * CELL;
const CORE_CLEARANCE = 180;
const HALF_DIAGONAL = CELL / Math.SQRT2;
const TURN = 2 * Math.PI / 3;
const EPS = 1e-8;
// A tide level at or above this floods the flats. Night is level 1.
const TIDE_FLOOD = 0.5;

export const MAP_IDS = ['glacier', 'ruin', 'caldera', 'spire', 'marches', 'barge', 'hearthvein'];

// Neutral values let a caller apply a multiplier without special-casing
// every biome. A zero cycle disables that hazard entirely.
const BASE = {
  iceFriction: 1,
  brushAggroMult: 1,
  brushRevealRange: 0,
  groveHealPerSec: 0,
  ventCycle: 0,
  ventTelegraph: 0,
  ventDuration: 0,
  ventRadius: 0,
  ventDamageHero: 0,
  ventDamageEnemy: 0,
  fogVisionMult: 0.5,
  tideSpeedMult: 1,
  conveyorSpeed: 0,
  craneCycle: 0,
  craneTelegraph: 0,
  craneDuration: 0,
  craneRadius: 0,
  craneDamageHero: 0,
  craneDamageEnemy: 0,
  craneScrap: 0,
  crystalRange: 0,
  fissureHealPerSec: 0,
};

// mood indexes art.MOODS. The extra palette is for biome-specific ground
// details, zone edges and particles. Track keys are independent of FX names.
export const MAPS = {
  glacier: {
    ...BASE,
    name: 'Glacier Basin',
    tagline: 'Carry your speed across the ice.',
    description: 'Open snowfields surround the Core. Frozen pools let runners coast through turns but slow their stops.',
    mood: 0,
    ambientTrack: 'glacier',
    palette: {
      ground: '#b4c6d8',
      shadow: '#648aa8',
      edge: '#e3fcff',
      accent: '#7ee8ff',
      water: '#2c4a6e',
    },
    featureFlags: { ice: true },
    // Fraction of the gap to requested velocity closed in one 60 Hz step.
    iceFriction: 0.085,
  },
  ruin: {
    ...BASE,
    name: 'Sunken Ruin',
    tagline: 'Hold the crossing or flank the pillars.',
    description: 'Stone pillars cut sight lines along the causeways. Funnel a wave across a bridge into Spikes or a Frost Pylon.',
    mood: 1,
    ambientTrack: 'ruin',
    palette: {
      ground: '#91aca4',
      shadow: '#526676',
      edge: '#d9d5b7',
      accent: '#56ccb2',
      water: '#255561',
    },
    featureFlags: { pillars: true, bridges: true },
  },
  caldera: {
    ...BASE,
    name: 'Cinder Caldera',
    tagline: 'Watch the vents after dusk.',
    description: 'Outer lanes glow before each blast. Step clear or draw a pursuing pack onto a vent as it erupts.',
    mood: 2,
    ambientTrack: 'caldera',
    palette: {
      ground: '#886668',
      shadow: '#462e42',
      edge: '#ffce72',
      accent: '#ff643c',
      water: '#502e43',
    },
    featureFlags: { vents: true },
    ventCycle: 12,
    ventTelegraph: 2,
    ventDuration: 0.5,
    ventRadius: 96,
    ventDamageHero: 28,
    ventDamageEnemy: 48,
  },
  spire: {
    ...BASE,
    name: 'Overgrown Spire',
    tagline: 'Hide in the brush and claim a grove.',
    description: 'Tall brush conceals heroes from distant rivals and shortens enemy pursuit range. Groves mend wounds while one team holds them.',
    mood: 1,
    ambientTrack: 'spire',
    palette: {
      ground: '#799a75',
      shadow: '#30564e',
      edge: '#d3eca1',
      accent: '#7dffa8',
      water: '#234f51',
    },
    featureFlags: { brush: true, groves: true },
    brushAggroMult: 0.55,
    brushRevealRange: 112,
    groveHealPerSec: 8,
  },
  marches: {
    ...BASE,
    name: 'The Sunk Marches',
    tagline: 'Keep to the viaducts when the tide comes in.',
    description: 'Low flats lie across and between the lanes. At night they flood and slow anyone who wades through. The raised stone viaducts stay dry.',
    mood: 1,
    ambientTrack: 'marches',
    palette: {
      ground: '#8a9a8c',
      shadow: '#4a5c5e',
      edge: '#d8cfae',
      accent: '#6fd0c0',
      water: '#2a4f5c',
    },
    featureFlags: { tidalFlats: true, viaducts: true },
    tideSpeedMult: 0.7,
  },
  barge: {
    ...BASE,
    name: 'The Provident Deck',
    tagline: 'Ride the belts and watch the cranes.',
    description: 'Moving belts carry anyone who stands on them. After dusk the cranes drop crates on marked pads. Step clear, then scavenge the wreck.',
    mood: 0,
    ambientTrack: 'barge',
    palette: {
      ground: '#8e8f96',
      shadow: '#4b4f5c',
      edge: '#e8d9a8',
      accent: '#ffb347',
      water: '#27425e',
    },
    featureFlags: { conveyors: true, cranePads: true },
    conveyorSpeed: 70,
    craneCycle: 10,
    craneTelegraph: 1.5,
    craneDuration: 0.4,
    craneRadius: 80,
    craneDamageHero: 45,
    craneDamageEnemy: 45,
    // Scrap in the small wreck a dropped crate leaves.
    craneScrap: 12,
  },
  hearthvein: {
    ...BASE,
    name: 'The Hearthvein Rift',
    tagline: 'Build by the crystals and rest in the roots.',
    description: 'Crystal veins answer structures built close by with a pulse of shield and warmth. Living fissures slowly mend any hero who stands in them.',
    mood: 2,
    ambientTrack: 'hearthvein',
    palette: {
      ground: '#7d6a7c',
      shadow: '#3f2f4a',
      edge: '#f4d9b0',
      accent: '#ffb86b',
      water: '#3d2c4d',
    },
    featureFlags: { crystals: true, rootFissures: true },
    crystalRange: 120,
    fissureHealPerSec: 3,
  },
};

// Vents and crane pads share one timeline: a warning, one impact, a quiet
// gap. Each list runs on its own biome's numbers.
const VENT = {
  key: 'vents', kind: 'vent', id: 'ventId', active: 'eruption',
  cycle: MAPS.caldera.ventCycle,
  telegraph: MAPS.caldera.ventTelegraph,
  duration: MAPS.caldera.ventDuration,
  radius: MAPS.caldera.ventRadius,
};
const CRANE = {
  key: 'cranePads', kind: 'crane', id: 'padId', active: 'drop',
  cycle: MAPS.barge.craneCycle,
  telegraph: MAPS.barge.craneTelegraph,
  duration: MAPS.barge.craneDuration,
  radius: MAPS.barge.craneRadius,
};
const pulseOf = (map) => map?.id === 'caldera' ? VENT : map?.id === 'barge' ? CRANE : null;

const mapIdOf = (id) => MAP_IDS.includes(id) ? id : 'glacier';
const distance2 = (x, y, p) => (x - p.x) ** 2 + (y - p.y) ** 2;
const contains = (p, x, y) => distance2(x, y, p) <= p.r ** 2 + EPS;
const inArena = (x, y) => contains(ARENA, x, y);
const cell = (x) => Math.floor(x / CELL);
const center = (cx) => (cx + 0.5) * CELL;
const point = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
const circle = (p) => point(p) && Number.isFinite(p.r) && p.r > 0;

function safeZones() {
  return [
    { kind: 'core', x: ARENA.x, y: ARENA.y, r: CORE_CLEARANCE },
    ...EMBERS.map((p) => ({ kind: 'ember', ...p, r: EMBER_CLEARANCE })),
  ];
}

// A local Mulberry32 stream, matching sim.js. A second stream keeps changes
// to the decorative scatter independent of gameplay geometry.
function randomStream(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (rand, lo, hi) => lo + (hi - lo) * rand();

// Author one sector in polar coordinates. Angle zero points north along
// Amber's lane. Never snap the copies to Ember bearings or cell centres.
function orbit(list, radius, angle, properties) {
  for (let k = 0; k < 3; k++) {
    const a = angle + k * TURN;
    const x = ARENA.x + radius * Math.sin(a);
    const y = ARENA.y - radius * Math.cos(a);
    list.push({ x, y, ...properties });
  }
}

function glacier(map, rand) {
  // Keep the direct approach to mid on snow. Shorter arcs between lanes
  // cross the ice, giving a runner a choice of routes.
  const side = rand() < 0.5 ? -1 : 1;
  orbit(map.ice, between(rand, 420, 480), side * between(rand, 0.61, 0.83), {
    r: between(rand, 100, 125),
  });
  orbit(map.ice, between(rand, 730, 805), -side * between(rand, 0.44, 0.62), {
    r: between(rand, 125, 155),
  });
  orbit(map.ice, between(rand, 990, 1080), side * between(rand, 0.65, 0.83), {
    r: between(rand, 135, 165),
  });
  orbit(map.ice, between(rand, 1280, 1370), -side * between(rand, 0.39, 0.58), {
    r: between(rand, 100, 130),
  });
}

// Equal circles can cover different numbers of squares at each bearing.
// Sample a whole orbit at a time, retaining only equal-area footprints.
// The last candidate is a pre-checked layout, bounding generation time.
function pillarOrbit(map, sample, fallback, mirror = false) {
  for (let attempt = 0; attempt <= 64; attempt++) {
    const [distance, angle, r] = attempt === 64 ? fallback : sample();
    const trio = [];
    orbit(trio, distance, angle, { r });
    const sizes = trio.map((p) => [...pillarCells(p)].length);
    if (!sizes.every((n) => n === sizes[0])) continue;
    map.pillars.push(...trio);
    // ARENA.x lies on a grid boundary, so reflection preserves cell count.
    if (mirror) orbit(map.pillars, distance, -angle, { r });
    return trio[0];
  }
  throw new Error('No balanced pillar layout for this grid');
}

function ruin(map, rand) {
  // Each bank clears the full deck even after rasterisation. A grid
  // square can protrude up to HALF_DIAGONAL beyond a pillar.
  const bank = (along, across, radius) => [
    Math.hypot(along, across), Math.atan2(across, along), radius,
  ];
  const first = pillarOrbit(map, () => bank(
    between(rand, 505, 620), between(rand, 162, 180), between(rand, 64, 75),
  ), bank(570, 170, 68), true);

  // A bridge is a walkable rectangle along the radial axis. Its bounding
  // radius is useful to reserve clearance and cull it for rendering.
  const distance = ARENA.y - first.y;
  const width = 112, length = between(rand, 210, 260);
  orbit(map.bridges, distance, 0, {
    width, length, r: Math.hypot(width, length) / 2,
  });

  // Stagger the islands of cover between Embers so there's still a way
  // around both sides of each crossing.
  pillarOrbit(map, () => [
    between(rand, 790, 880), between(rand, 0.86, 1.15), between(rand, 68, 88),
  ], [820, 0.98, 87]);
  pillarOrbit(map, () => [
    between(rand, 1150, 1250), between(rand, 0.46, 0.64), between(rand, 60, 80),
  ], [1200, 0.55, 64], true);
}

function caldera(map, rand) {
  // One triplet fires at a time. The offset belongs to the entire orbit,
  // so all three lanes get the same warning and the same blast window.
  const { ventRadius: r, ventCycle } = MAPS.caldera;
  const side = rand() < 0.5 ? -1 : 1;
  orbit(map.vents, between(rand, 935, 1070), between(rand, 0.91, 1.17), {
    r, offset: 0,
  });
  orbit(map.vents, between(rand, 1140, 1270), side * between(rand, 0.39, 0.56), {
    r, offset: ventCycle / 3,
  });
  orbit(map.vents, between(rand, 1250, 1380), -side * between(rand, 0.37, 0.54), {
    r, offset: 2 * ventCycle / 3,
  });
}

function spire(map, rand) {
  // The three groves sit between lanes. A team must leave the nearby
  // cover to contest a heal, and the Core itself is always visible.
  orbit(map.groves, between(rand, 615, 710), between(rand, 0.98, 1.11), {
    r: between(rand, 86, 104),
  });
  for (const side of [-1, 1]) {
    orbit(map.brush, between(rand, 410, 475), side * between(rand, 0.36, 0.49), {
      r: between(rand, 85, 108),
    });
    orbit(map.brush, between(rand, 895, 975), side * between(rand, 0.46, 0.59), {
      r: between(rand, 115, 145),
    });
  }
  orbit(map.brush, between(rand, 1190, 1320), between(rand, 0.91, 1.18), {
    r: between(rand, 135, 165),
  });
}

const wrapAngle = (a) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
const angleGap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

// A deck has a heading as well as a place. heading is measured from the
// outward radial of the first copy. The stored angle is in screen radians
// (the direction of its long axis, and of a belt's travel) and turns with
// each copy.
function orbitDecks(list, radius, angle, heading, properties) {
  const trio = [];
  orbit(trio, radius, angle, properties);
  for (const [k, p] of trio.entries()) {
    list.push({ ...p, angle: wrapAngle(angle - Math.PI / 2 + heading + k * TURN) });
  }
}

function marches(map, rand) {
  // Each lane crosses a flat. The deck over it stays dry at high tide, so
  // a runner picks the narrow viaduct or a slow wade round it.
  const side = rand() < 0.5 ? -1 : 1;
  const lane = between(rand, 490, 550);
  const width = 120, length = between(rand, 320, 400);
  orbitDecks(map.viaducts, lane, 0, 0, {
    width, length, r: Math.hypot(width, length) / 2,
  });
  orbit(map.tidalFlats, lane, 0, { r: between(rand, 140, Math.min(180, length / 2 - 4)) });
  orbit(map.tidalFlats, between(rand, 640, 720), side * between(rand, 0.95, 1.14), {
    r: between(rand, 130, 160),
  });
  orbit(map.tidalFlats, between(rand, 960, 1050), side * between(rand, 0.42, 0.58), {
    r: between(rand, 125, 155),
  });
  orbit(map.tidalFlats, between(rand, 1270, 1350), -side * between(rand, 0.4, 0.56), {
    r: between(rand, 100, 125),
  });
}

function barge(map, rand) {
  const { conveyorSpeed: speed, craneRadius: r, craneCycle } = MAPS.barge;
  const side = rand() < 0.5 ? -1 : 1;
  const width = 96;
  const belt = (length) => ({ width, length, speed, r: Math.hypot(width, length) / 2 });
  // A lane belt runs to or from the Core, the same way for every team.
  orbitDecks(map.conveyors, between(rand, 470, 540), 0, rand() < 0.5 ? 0 : Math.PI,
    belt(between(rand, 240, 300)));
  // The belts between lanes all turn the same way round the Core.
  orbitDecks(map.conveyors, between(rand, 760, 850), side * between(rand, 0.98, 1.12),
    side * Math.PI / 2, belt(between(rand, 300, 380)));
  // As with vents, an offset belongs to a whole orbit of pads.
  orbit(map.cranePads, between(rand, 590, 650), side * between(rand, 0.46, 0.56), {
    r, offset: 0,
  });
  orbit(map.cranePads, between(rand, 1000, 1090), -side * between(rand, 0.4, 0.55), {
    r, offset: craneCycle / 2,
  });
}

function hearthvein(map, rand) {
  // r is a crystal's own footprint. Its reach is MAPS.hearthvein.crystalRange.
  const side = rand() < 0.5 ? -1 : 1;
  orbit(map.crystals, between(rand, 520, 600), side * between(rand, 0.5, 0.66), {
    r: between(rand, 42, 54),
  });
  orbit(map.crystals, between(rand, 930, 1010), -side * between(rand, 0.42, 0.56), {
    r: between(rand, 42, 54),
  });
  orbit(map.rootFissures, between(rand, 680, 770), between(rand, 0.97, 1.12), {
    r: between(rand, 90, 110),
  });
  orbit(map.rootFissures, between(rand, 1180, 1270), side * between(rand, 0.4, 0.55), {
    r: between(rand, 85, 105),
  });
}

const LAYOUTS = { glacier, ruin, caldera, spire, marches, barge, hearthvein };
const FEATURES = [
  'pillars', 'bridges', 'ice', 'brush', 'groves', 'vents',
  'tidalFlats', 'viaducts', 'conveyors', 'cranePads', 'crystals', 'rootFissures',
];

/** Each call returns independent JSON, including a fresh night clock. */
export function generateMap(mapId, seed = 1) {
  const id = mapIdOf(mapId);
  const map = {
    id,
    seed: seed | 0,
    bounds: { ...ARENA, w: COLS * CELL, h: ROWS * CELL },
    safeZones: safeZones(),
    pillars: [],
    bridges: [],
    ice: [],
    brush: [],
    groves: [],
    vents: [],
    tidalFlats: [],
    viaducts: [],
    conveyors: [],
    cranePads: [],
    crystals: [],
    rootFissures: [],
    props: [],
    hazards: {},
  };
  LAYOUTS[id](map, randomStream(map.seed));
  map.props = biomePropLayout(map);
  return map;
}

const PROPS = {
  glacier: ['iceShard', 'snowdrift', 'frostRock'],
  ruin: ['stoneSlab', 'pottery', 'reeds'],
  caldera: ['basalt', 'embers', 'cinderRock'],
  spire: ['fern', 'mushroom', 'fallenLog'],
  marches: ['barnacleRock', 'driftwood', 'tidalPool'],
  barge: ['rivetPlate', 'cargoCrate', 'mooringBollard'],
  hearthvein: ['glassSpire', 'pearRoot', 'veinShard'],
};

// Reserve the whole footprint, including the most distant corner of a
// grid square or bridge. Check the actual Ember coordinates on every copy.
function clearGround(x, y, pad) {
  if (pad >= ARENA.r || distance2(x, y, ARENA) > (ARENA.r - pad) ** 2) return false;
  if (distance2(x, y, ARENA) <= (CORE_CLEARANCE + pad) ** 2) return false;
  return EMBERS.every((p) => distance2(x, y, p) > (EMBER_CLEARANCE + pad) ** 2);
}

/** Small nonblocking decorations, reproducible even if props aren't sent. */
export function biomePropLayout(map) {
  const rand = randomStream(map.seed ^ 0x34ef1897);
  const kinds = PROPS[mapIdOf(map.id)];
  const features = FEATURES.flatMap((key) => map[key]);
  const props = [];
  for (let attempt = 0; attempt < 96 && props.length < 24; attempt++) {
    const trio = [];
    const kind = kinds[Math.floor(rand() * kinds.length)];
    orbit(trio, Math.sqrt(rand()) * ARENA.r, rand() * TURN, {
      kind, r: 16, variant: Math.floor(rand() * 4),
    });
    const clear = (p) => {
      if (!clearGround(p.x, p.y, p.r)) return false;
      if (props.some((q) => distance2(p.x, p.y, q) < 90 ** 2)) return false;
      return features.every((q) => distance2(p.x, p.y, q) > (q.r + 45) ** 2);
    };
    if (trio.every(clear)) props.push(...trio);
  }
  return props;
}

// ---------------------------------------------------------------- terrain

function discAt(list, x, y) {
  if (list) {
    for (const p of list) if (contains(p, x, y)) return p;
  }
  return null;
}

/** A pillar occupies exactly the squares whose centres fall inside it. */
function pillarAtCell(map, cx, cy) {
  return discAt(map?.pillars, center(cx), center(cy));
}

function* pillarCells(p) {
  const right = Math.min(COLS - 1, cell(p.x + p.r));
  const bottom = Math.min(ROWS - 1, cell(p.y + p.r));
  for (let cy = Math.max(0, cell(p.y - p.r)); cy <= bottom; cy++) {
    for (let cx = Math.max(0, cell(p.x - p.r)); cx <= right; cx++) {
      if (contains(p, center(cx), center(cy))) yield { cx, cy };
    }
  }
}

/**
 * Row-major order matches the flow-field index. Keep the raster derived:
 * 120-degree rotations are exact in world space only. A square grid cannot
 * represent them exactly. Never round a copy before rotating it again.
 */
export function terrainBlockingCells(map) {
  const cells = new Map();
  for (const p of map?.pillars ?? []) {
    for (const c of pillarCells(p)) cells.set(c.cy * COLS + c.cx, c);
  }
  return [...cells.values()].sort((a, b) => a.cy - b.cy || a.cx - b.cx);
}

export function terrainBlocked(map, cx, cy) {
  return pillarAtCell(map, cx, cy) !== null;
}

/** A free cell for neutral objects. Team respawns use sim.post instead. */
export function isSafeSpawnCell(map, cx, cy) {
  if (!Number.isInteger(cx) || !Number.isInteger(cy)) return false;
  if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return false;
  const x = center(cx), y = center(cy);
  if (!clearGround(x, y, HALF_DIAGONAL) || terrainBlocked(map, cx, cy)) return false;
  const struck = (v) => distance2(x, y, v) <= (v.r + HALF_DIAGONAL) ** 2;
  return !map?.vents?.some(struck) && !map?.cranePads?.some(struck);
}

function onBridge(b, x, y) {
  // Project onto unit vectors along and across the radial centreline.
  const dx = b.x - ARENA.x, dy = b.y - ARENA.y;
  const length = Math.hypot(dx, dy);
  const u = x - b.x, v = y - b.y;
  return Math.abs(dx * u + dy * v) <= length * b.length / 2 + EPS &&
    Math.abs(dx * v - dy * u) <= length * b.width / 2 + EPS;
}

// A viaduct or belt carries its own heading, unlike a radial bridge.
function onDeck(d, x, y) {
  const c = Math.cos(d.angle), s = Math.sin(d.angle);
  const u = x - d.x, v = y - d.y;
  return Math.abs(u * c + v * s) <= d.length / 2 + EPS &&
    Math.abs(v * c - u * s) <= d.width / 2 + EPS;
}

const deckAt = (list, x, y) => list?.find((d) => onDeck(d, x, y)) ?? null;

export function inBrush(map, x, y) {
  return discAt(map?.brush, x, y) !== null;
}

export function onIce(map, x, y) {
  return discAt(map?.ice, x, y) !== null;
}

export function onViaduct(map, x, y) {
  return deckAt(map?.viaducts, x, y) !== null;
}

/** A flat is wet at night, or at a tide level (0 to 1) given in place of
 * the phase. A viaduct over it stays dry. */
export function inFloodedTide(map, x, y, phase) {
  const level = typeof phase === 'number' ? phase : phase === 'night' ? 1 : 0;
  return level >= TIDE_FLOOD && discAt(map?.tidalFlats, x, y) !== null && !onViaduct(map, x, y);
}

/** The push of a belt in units per second, zero off every belt. */
export function conveyorForce(map, x, y) {
  const belt = deckAt(map?.conveyors, x, y);
  if (!belt) return { vx: 0, vy: 0 };
  return { vx: belt.speed * Math.cos(belt.angle), vy: belt.speed * Math.sin(belt.angle) };
}

/** The crystal whose centre is within radius, nearest first. The caller
 * decides which structures count. */
export function nearCrystalVein(map, x, y, radius = MAPS.hearthvein.crystalRange) {
  const crystal = nearest(map?.crystals, x, y);
  return crystal && distance2(x, y, crystal) <= radius ** 2 + EPS ? crystal : null;
}

export function inRootFissure(map, x, y) {
  return discAt(map?.rootFissures, x, y) !== null;
}

/** zone is the actual feature record (null on open ground or water).
 * A vent or crane pad remains identifiable between blasts. A deck names
 * the zone over a flat. Only pillars block land. */
export function zoneAt(map, x, y) {
  const land = inArena(x, y);
  const pillar = pillarAtCell(map, cell(x), cell(y));
  const bridge = map?.bridges?.find((b) => onBridge(b, x, y));
  const viaduct = deckAt(map?.viaducts, x, y);
  const conveyor = deckAt(map?.conveyors, x, y);
  const ice = discAt(map?.ice, x, y);
  const brush = discAt(map?.brush, x, y);
  const grove = discAt(map?.groves, x, y);
  const vent = discAt(map?.vents, x, y);
  const tidalFlat = discAt(map?.tidalFlats, x, y);
  const cranePad = discAt(map?.cranePads, x, y);
  const crystal = discAt(map?.crystals, x, y);
  const rootFissure = discAt(map?.rootFissures, x, y);
  const zone = pillar ?? bridge ?? viaduct ?? conveyor ?? ice ?? brush ?? grove ?? vent ??
    tidalFlat ?? cranePad ?? crystal ?? rootFissure;
  const kind = pillar ? 'pillar' : bridge ? 'bridge' : viaduct ? 'viaduct' :
    conveyor ? 'conveyor' : ice ? 'ice' : brush ? 'brush' : grove ? 'grove' :
    vent ? 'vent' : tidalFlat ? 'tidalFlat' : cranePad ? 'cranePad' :
    crystal ? 'crystal' : rootFissure ? 'rootFissure' : land ? 'ground' : 'water';
  return {
    kind,
    zone,
    inArena: land,
    ice: Boolean(ice),
    brush: Boolean(brush),
    grove: Boolean(grove),
    bridge: Boolean(bridge),
    vent: Boolean(vent),
    tidalFlat: Boolean(tidalFlat),
    viaduct: Boolean(viaduct),
    conveyor: Boolean(conveyor),
    cranePad: Boolean(cranePad),
    crystal: Boolean(crystal),
    rootFissure: Boolean(rootFissure),
    blocked: Boolean(pillar),
  };
}

function nearest(list, x, y) {
  let result = null, best = Infinity;
  for (const p of list ?? []) {
    const d = distance2(x, y, p);
    if (d < best - EPS || (Math.abs(d - best) <= EPS && nearerMid(p, result))) {
      best = d;
      result = p;
    }
  }
  return result;
}

// Equidistant mirrors also tie on radius. Use a stable spatial order so
// shuffling a list of records never changes the choice.
function nearerMid(a, b) {
  if (!b) return true;
  const d = distance2(a.x, a.y, ARENA) - distance2(b.x, b.y, ARENA);
  if (Math.abs(d) > EPS) return d < 0;
  return a.y < b.y || (a.y === b.y && a.x < b.x);
}

export function nearestGrove(map, x, y) {
  return nearest(map?.groves, x, y);
}

export function nearestVent(map, x, y) {
  return nearest(map?.vents, x, y);
}

// -------------------------------------------------------------- visibility

function segmentDistance2(p, x, y, dx, dy) {
  const length2 = dx * dx + dy * dy;
  if (length2 === 0) return distance2(x, y, p);
  const t = Math.min(1, Math.max(0, ((p.x - x) * dx + (p.y - y) * dy) / length2));
  return distance2(x + t * dx, y + t * dy, p);
}

// Clip the segment to the cell's x and y intervals. A ray grazing a
// corner is stopped, as is a diagonal step through touching wall corners.
function cellEntry(x, y, dx, dy, cx, cy) {
  const left = cx * CELL, top = cy * CELL;
  let enter = 0, leave = 1;
  if (dx === 0) {
    if (x < left || x > left + CELL) return Infinity;
  } else {
    const a = (left - x) / dx, b = (left + CELL - x) / dx;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  if (dy === 0) {
    if (y < top || y > top + CELL) return Infinity;
  } else {
    const a = (top - y) / dy, b = (top + CELL - y) / dy;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter <= leave ? enter : Infinity;
}

/**
 * First contact along a sight line or projectile path, as a fraction of
 * the full displacement. A hit at t = 0 starts inside solid terrain.
 * Constructed walls and their team ownership belong to sim.js.
 */
export function terrainRaycast(map, x1, y1, x2, y2) {
  if (!map?.pillars?.length) return null;
  const dx = x2 - x1, dy = y2 - y1;
  let first = null;
  for (const p of map.pillars) {
    // Cheap rejection covers even the outer corners of the grid footprint.
    if (segmentDistance2(p, x1, y1, dx, dy) > (p.r + HALF_DIAGONAL) ** 2) continue;
    for (const { cx, cy } of pillarCells(p)) {
      const t = cellEntry(x1, y1, dx, dy, cx, cy);
      if (t === Infinity || (first && t > first.t)) continue;
      if (first && t === first.t && !nearerMid(p, first.pillar)) continue;
      first = {
        cx, cy, t,
        x: x1 + dx * t,
        y: y1 + dy * t,
        pillar: p,
      };
    }
  }
  return first;
}

export function hasLineOfSight(map, x1, y1, x2, y2) {
  return terrainRaycast(map, x1, y1, x2, y2) === null;
}

const HERO_VISION = 720;
const AI_AGGRO = 170;

// An enemy's team field names the Ember it attacks. It does not grant
// allied vision. Structures also have a type but occupy a grid cell.
function isEnemyUnit(unit) {
  return unit.type != null && unit.cx == null;
}

/**
 * Return a distance, or zero for an occluded target. Supply visionRange
 * or aggroRange on the observer to incorporate upgrades and wave effects.
 * A teamless observer defaults to AI aggro. Concealment applies to the
 * target; looking out of brush doesn't reduce your own vision.
 */
export function mapVisionRange(state, observer, target) {
  const map = state?.mapState;
  const def = MAPS[mapIdOf(map?.id)];
  const ai = isEnemyUnit(observer) || observer.aggroRange != null ||
    (observer.visionRange == null && (observer.team == null || observer.team < 0));
  const ally = !ai && !isEnemyUnit(target) && observer.team != null &&
    observer.team >= 0 && observer.team === target.team;
  const base = observer.visionRange ?? observer.aggroRange ?? observer.range ?? (ai ? AI_AGGRO : HERO_VISION);
  if (!hasLineOfSight(map, observer.x, observer.y, target.x, target.y)) return 0;

  let range = Math.max(0, base);
  if (!ally && inBrush(map, target.x, target.y)) {
    range = ai ? range * def.brushAggroMult : Math.min(range, def.brushRevealRange);
  }
  if (state?.eclipse === 'phantom_fog') range *= def.fogVisionMult;
  return range;
}

/** Inclusive at the reveal radius, including a zero-length sight line
 * only when both positions are on open terrain. */
export function mapCanSee(state, observer, target) {
  const range = mapVisionRange(state, observer, target);
  return range > 0 && distance2(observer.x, observer.y, target) <= range ** 2 + EPS;
}

/**
 * Blend current velocity toward requested velocity in units per second.
 * Off ice, input takes effect immediately. Use exponential retention so
 * a pair of half steps handles braking and turning like one full step.
 * The caller owns velocity storage and resolves position against walls.
 */
export function iceDriftVelocity(map, unit, desiredVx, desiredVy, dt) {
  const vx = unit.vx ?? 0, vy = unit.vy ?? 0;
  if (!(dt > 0)) return { vx, vy };
  if (!onIce(map, unit.x, unit.y)) return { vx: desiredVx, vy: desiredVy };
  const friction = MAPS[mapIdOf(map.id)].iceFriction;
  const keep = (1 - friction) ** (dt * 60);
  return {
    vx: desiredVx + (vx - desiredVx) * keep,
    vy: desiredVy + (vy - desiredVy) * keep,
  };
}

// --------------------------------------------------------- map interactions

const living = (unit) => unit && unit.alive !== false && !unit.dead && !unit.out && (unit.hp == null || unit.hp > 0);

/** Even a full-health rival can deny healing. AI enemies don't claim
 * territory. Status is derived each step so a contested grove reopens
 * as soon as the last rival leaves or falls. */
export function groveStatus(grove, heroes = []) {
  let owner = null, contested = false, occupants = 0;
  for (const h of heroes) {
    if (!living(h) || !contains(grove, h.x, h.y)) continue;
    occupants++;
    const team = h.team ?? 0;
    if (owner !== null && owner !== team) contested = true;
    owner = team;
  }
  return {
    owner: contested ? null : owner,
    contested,
    occupants,
    healPerSec: !occupants || contested ? 0 : MAPS.spire.groveHealPerSec,
  };
}

// Like other regeneration, accrue fractional HP per sim step. No timers
// on individual heroes, no stored credit after leaving or losing a grove.
function stepGroves(state, dt, hooks) {
  const heroes = state.heroes ?? [];
  for (const grove of state.mapState.groves) {
    const { owner, healPerSec } = groveStatus(grove, heroes);
    if (owner === null) continue;
    for (const h of heroes) {
      if (!living(h) || (h.team ?? 0) !== owner || !contains(grove, h.x, h.y)) continue;
      const missing = (h.max ?? h.maxHp) - h.hp;
      if (missing > 0) hooks.onGroveHealHero?.(h, Math.min(healPerSec * dt, missing), grove);
    }
  }
}

// One impact: every live unit inside the circle is reported once.
function strike(state, zone, hooks, heroDamage, enemyDamage) {
  for (const h of state.heroes ?? []) {
    if (living(h) && contains(zone, h.x, h.y)) hooks.onHazardDamageHero?.(h, heroDamage, zone);
  }
  for (const e of state.enemies ?? []) {
    if (living(e) && contains(zone, e.x, e.y)) hooks.onHazardDamageEnemy?.(e, enemyDamage, zone);
  }
}

function erupt(state, vent, hooks) {
  const def = MAPS.caldera;
  hooks.onEruption?.(vent);
  hooks.onFx?.('ventEruption', vent.x, vent.y, vent.r, def.ventDuration);
  strike(state, vent, hooks, def.ventDamageHero, def.ventDamageEnemy);
}

// The crate lands after the hits, so the wreck it leaves is never hurt.
function dropCrate(state, pad, hooks) {
  const def = MAPS.barge;
  hooks.onFx?.('craneDrop', pad.x, pad.y, pad.r, def.craneDuration);
  strike(state, pad, hooks, def.craneDamageHero, def.craneDamageEnemy);
  hooks.onCraneCrate?.(pad);
}

// Timeline in seconds from dusk. Damage is a single impulse at the start
// of the active window. The rest of that window is visual only.
function pulseTiming(pulse, offset, elapsed) {
  const { cycle, telegraph, duration } = pulse;
  if (elapsed + EPS < offset) {
    return { phase: 'cooldown', remaining: offset - elapsed, next: offset + telegraph };
  }
  const count = Math.floor((elapsed + EPS - offset) / cycle);
  const warning = offset + count * cycle;
  const hit = warning + telegraph;
  if (elapsed + EPS < hit) {
    return { phase: 'telegraph', remaining: Math.min(telegraph, hit - elapsed), next: hit };
  }
  const expires = hit + duration;
  if (elapsed + EPS < expires) {
    return { phase: pulse.active, remaining: Math.min(duration, expires - elapsed), next: hit + cycle };
  }
  return { phase: 'cooldown', remaining: warning + cycle - elapsed, next: hit + cycle };
}

/**
 * Vent timeline in seconds from dusk: 'cooldown', 'telegraph' or 'eruption'.
 * Returning the next deadline lets an AI plan an escape and a renderer
 * animate the warning without serializing a countdown on every vent.
 */
export function ventTiming(vent, elapsed) {
  const { phase, remaining, next } = pulseTiming(VENT, vent.offset, elapsed);
  return { phase, remaining, nextBlast: next };
}

/** The same for a crane pad: 'cooldown', 'telegraph' or 'drop'. */
export function craneTiming(pad, elapsed) {
  const { phase, remaining, next } = pulseTiming(CRANE, pad.offset, elapsed);
  return { phase, remaining, nextDrop: next };
}

/** Compact snapshot records. A client can use ventId or padId to find the
 * immutable source zone or paint the record directly without the layout. */
export function activeMapHazards(map) {
  const pulse = pulseOf(map);
  const elapsed = map?.hazards?.elapsed;
  if (!pulse || elapsed == null) return [];
  const active = [];
  for (const [id, p] of map[pulse.key].entries()) {
    const { phase } = pulseTiming(pulse, p.offset, elapsed);
    if (phase === 'cooldown') continue;
    active.push({ kind: pulse.kind, phase, [pulse.id]: id, x: p.x, y: p.y, r: p.r });
  }
  return active;
}

// Collect only transitions crossed in (from, to]. Include zero on the
// first step of a night. Compare with the same tolerance as pulseTiming
// so accumulated 1/60 steps cannot show an impact before applying it.
function pulseTransitions(pulse, list, from, to) {
  const { cycle, telegraph } = pulse;
  const events = [];
  const start = Math.max(0, Math.floor(from / cycle)) * cycle;
  for (let at = start; at <= to + EPS; at += cycle) {
    for (const zone of list) {
      const warning = at + zone.offset;
      const hit = warning + telegraph;
      if (warning > from + EPS && warning <= to + EPS) {
        events.push({ at: warning, zone, hit: false });
      }
      if (hit > from + EPS && hit <= to + EPS) {
        events.push({ at: hit, zone, hit: true });
      }
    }
  }
  // A long step can cross transitions for multiple triplets. Preserve
  // their chronological order even after a snapshot round trip.
  return events.sort((a, b) => a.at - b.at);
}

function stepPulses(state, dt, hooks, pulse) {
  const map = state.mapState;
  const clock = map.hazards;
  const from = clock.elapsed ?? -1;
  const to = Math.max(0, from) + dt;
  const impact = pulse === VENT ? erupt : dropCrate;
  for (const event of pulseTransitions(pulse, map[pulse.key], from, to)) {
    const p = event.zone;
    if (event.hit) impact(state, p, hooks);
    else hooks.onFx?.(`${pulse.kind}Telegraph`, p.x, p.y, p.r, pulse.telegraph);
  }
  clock.elapsed = to;

  // Off is undefined, never a deleted key: the state keeps one layout.
  const active = activeMapHazards(map);
  if (active.length) state.hazards = active;
  else if (state.hazards !== undefined) state.hazards = undefined;
}

// Gentle and uncontested: every living hero in a fissure mends, rivals
// too. The sim owns the structure test for a crystal, so each one is
// only reported with the step.
function stepRift(state, dt, hooks) {
  const map = state.mapState;
  const amount = MAPS.hearthvein.fissureHealPerSec * dt;
  for (const h of state.heroes ?? []) {
    if (!living(h)) continue;
    const fissure = discAt(map.rootFissures, h.x, h.y);
    const missing = (h.max ?? h.maxHp) - h.hp;
    if (fissure && missing > 0) hooks.onFissureHealHero?.(h, Math.min(amount, missing), fissure);
  }
  if (hooks.onCrystalPulse) for (const c of map.crystals) hooks.onCrystalPulse(c, dt);
}

/**
 * Advance once per simulation step. Each match owns its own generated
 * mapState. Only mapState.hazards.elapsed, state.hazards and, on the
 * Marches, state.tideLevel are written. A cleared state.hazards is set to
 * undefined, never deleted. Daytime cancels pending warnings and resets
 * the next night's schedule.
 *
 * Optional synchronous callbacks:
 *   onHazardDamageHero(hero, damage, zone)     a vent or a crane pad
 *   onHazardDamageEnemy(enemy, damage, zone)
 *   onGroveHealHero(hero, amount, grove)
 *   onFissureHealHero(hero, amount, fissure)
 *   onCrystalPulse(crystal, dt)                every step, for each crystal
 *   onCraneCrate(pad)                          after a drop's hits
 *   onFx(kind, x, y, radius, seconds)          ventTelegraph, ventEruption,
 *                                              craneTelegraph, craneDrop
 *   onEruption(vent)
 *
 * The simulation alone resolves shields, health, deaths and credit. A
 * replay without hooks can reconstruct the display without applying hits.
 */
export function stepMapHazards(state, dt, hooks = {}) {
  if (!state || !(dt > 0) || !Number.isFinite(dt)) return;
  const map = state.mapState;
  const night = state.phase === 'night';
  // shortcut: the tide is 0 or 1 with the phase, write a ramp here when the art wants a rising tide.
  if (map?.id === 'marches') state.tideLevel = night ? 1 : 0;
  const pulse = pulseOf(map);
  if (pulse && night) {
    stepPulses(state, dt, hooks, pulse);
    return;
  }

  if (state.hazards !== undefined) state.hazards = undefined;
  // mapState is derived and never in a snapshot, so its clock may lose the key.
  if (map?.hazards?.elapsed !== undefined) delete map.hazards.elapsed;
  if (state.phase === 'over') return;
  if (map?.id === 'spire') stepGroves(state, dt, hooks);
  else if (map?.id === 'hearthvein') stepRift(state, dt, hooks);
}

// ---------------------------------------------------- layout diagnostics

/** A small menu/debug summary without any references to mutable layout data. */
export function mapSummary(map) {
  const def = MAPS[map.id];
  return {
    id: map.id,
    seed: map.seed,
    name: def.name,
    tagline: def.tagline,
    mood: def.mood,
    ambientTrack: def.ambientTrack,
    pillars: map.pillars.length,
    blockedCells: terrainBlockingCells(map).length,
    bridges: map.bridges.length,
    ice: map.ice.length,
    brush: map.brush.length,
    groves: map.groves.length,
    vents: map.vents.length,
    tidalFlats: map.tidalFlats.length,
    viaducts: map.viaducts.length,
    conveyors: map.conveyors.length,
    cranePads: map.cranePads.length,
    crystals: map.crystals.length,
    rootFissures: map.rootFissures.length,
    activeHazards: activeMapHazards(map).length,
    props: map.props.length,
  };
}

function validateBounds(map, errors) {
  const b = map.bounds;
  if (!circle(b) || b.x !== ARENA.x || b.y !== ARENA.y || b.r !== ARENA.r ||
      b.w !== COLS * CELL || b.h !== ROWS * CELL) {
    errors.push('bounds do not match the arena');
  }

  const required = safeZones();
  if (!Array.isArray(map.safeZones) || map.safeZones.length !== required.length) {
    errors.push('expected a safe zone for the Core and each Ember');
    return;
  }
  for (const p of required) {
    if (!map.safeZones.some((q) => q?.kind === p.kind && q.x === p.x && q.y === p.y && q.r === p.r)) {
      errors.push(`missing ${p.kind} protection at ${p.x},${p.y}`);
    }
  }
}

// Check symmetry from geometry alone. A valid saved layout may have its
// records in another order. Match each feature to its clockwise neighbour.
function rotatedCopy(p, list) {
  const dx = p.x - ARENA.x, dy = p.y - ARENA.y;
  const x = ARENA.x - dx / 2 - dy * Math.sqrt(3) / 2;
  const y = ARENA.y - dy / 2 + dx * Math.sqrt(3) / 2;
  return list.find((q) => circle(q) && distance2(x, y, q) < EPS ** 2 &&
    q.r === p.r && q.width === p.width && q.length === p.length && q.offset === p.offset &&
    q.speed === p.speed && turnedHeading(p, q));
}

// A deck's heading turns with it. Angles wrap, so compare round the circle.
function turnedHeading(p, q) {
  if (p.angle === undefined || q.angle === undefined) return p.angle === q.angle;
  return angleGap(q.angle, p.angle + TURN) < 1e-6;
}

function validateFeature(key, p, label, errors) {
  if (!circle(p) || !clearGround(p.x, p.y, p.r)) {
    errors.push(`${label} has an invalid footprint or touches protected ground`);
    return false;
  }
  const deck = key === 'viaducts' || key === 'conveyors';
  if (key === 'bridges' || deck) {
    if (!Number.isFinite(p.width) || !Number.isFinite(p.length) ||
        p.width <= 0 || p.length <= 0 || Math.abs(Math.hypot(p.width, p.length) / 2 - p.r) > EPS) {
      errors.push(`${label} has invalid deck dimensions`);
      return false;
    }
  }
  if (deck && !Number.isFinite(p.angle)) {
    errors.push(`${label} has no heading`);
    return false;
  }
  if (key === 'conveyors' && !(Number.isFinite(p.speed) && p.speed > 0)) {
    errors.push(`${label} has an invalid belt speed`);
    return false;
  }
  const pulse = key === 'vents' ? VENT : key === 'cranePads' ? CRANE : null;
  if (pulse) {
    if (p.r !== pulse.radius || !Number.isFinite(p.offset) ||
        p.offset < 0 || p.offset + pulse.telegraph + pulse.duration > pulse.cycle) {
      errors.push(`${label} has invalid blast geometry or timing`);
      return false;
    }
  }
  return true;
}

function validateFeatures(map, errors) {
  const flags = MAPS[map.id].featureFlags;
  const placed = [];
  for (const key of FEATURES) {
    const list = map[key];
    if (!Array.isArray(list) || list.length % 3 !== 0 || Boolean(list.length) !== Boolean(flags[key])) {
      errors.push(`${key} must contain complete triplets for ${map.id}`);
      continue;
    }
    for (const [i, p] of list.entries()) {
      const label = `${key}[${i}]`;
      if (!validateFeature(key, p, label, errors)) continue;
      const copy = rotatedCopy(p, list);
      if (!copy) {
        errors.push(`${label} has no matching 120 degree rotation`);
      } else if (key === 'pillars') {
        const count = [...pillarCells(p)].length;
        if (!count || count !== [...pillarCells(copy)].length) {
          errors.push(`${label} has an unequal blocking footprint`);
        }
      }
      // Decks have a bounding circle that can overlap their banks. Test
      // those against the grid below using the actual deck geometry.
      // A viaduct is built over a flat on purpose.
      if (key === 'bridges' || key === 'viaducts') continue;
      for (const other of placed) {
        if (distance2(p.x, p.y, other.p) < (p.r + other.p.r) ** 2) {
          errors.push(`${label} overlaps ${other.label}`);
        }
      }
      placed.push({ p, label });
    }
  }
}

// Rotational symmetry alone would allow all nine vents to fire together.
// Preserve a quiet interval between groups, including across the boundary
// between one cycle and the next. Crane pads keep the same rule.
function validatePulseSchedule(list, pulse, errors) {
  const { kind, cycle, telegraph, duration } = pulse;
  const groups = new Map();
  for (const v of list) {
    groups.set(v.offset, (groups.get(v.offset) ?? 0) + 1);
  }
  const times = [...groups.keys()].sort((a, b) => a - b);
  if (times[0] !== 0) errors.push(`expected a ${kind} warning at dusk`);
  for (const [i, time] of times.entries()) {
    if (groups.get(time) !== 3) errors.push(`expected a single ${kind} triplet at ${time}`);
    const next = times[i + 1] ?? cycle + times[0];
    if (next - time <= telegraph + duration) {
      errors.push(`missing ${kind} cooldown after ${time}`);
    }
  }
}

// Separating axes for a grid square and an oriented bridge rectangle:
// the two world axes and the two deck axes. Centre-only tests miss cells
// whose outer corner clips a diagonal crossing.
function clipsDeck(x, y, b) {
  const dx = b.x - ARENA.x, dy = b.y - ARENA.y;
  const length = Math.hypot(dx, dy);
  const ux = dx / length, uy = dy / length;
  const ax = Math.abs(ux), ay = Math.abs(uy);
  const hx = (ax * b.length + ay * b.width + CELL) / 2;
  const hy = (ay * b.length + ax * b.width + CELL) / 2;
  const u = x - b.x, v = y - b.y;
  if (Math.abs(u) > hx || Math.abs(v) > hy) return false;
  const pad = (ax + ay) * CELL / 2;
  return Math.abs(u * ux + v * uy) <= b.length / 2 + pad &&
    Math.abs(u * uy - v * ux) <= b.width / 2 + pad;
}

function validateRoutes(map, errors) {
  // Two overlapping decks could have valid individual dimensions and
  // rotations but lead to the same lane. Require one crossing per Ember.
  const decks = map.id === 'ruin' ? map.bridges : map.id === 'marches' ? map.viaducts : null;
  if (decks) {
    for (const e of EMBERS) {
      const crossings = decks.filter((b) =>
        segmentDistance2(b, e.x, e.y, ARENA.x - e.x, ARENA.y - e.y) <= (b.width / 2) ** 2);
      if (crossings.length !== 1) errors.push(`expected one bridge on the lane from ${e.x},${e.y}`);
    }
  }
  for (const { cx, cy } of terrainBlockingCells(map)) {
    const x = center(cx), y = center(cy);
    if (!clearGround(x, y, HALF_DIAGONAL)) {
      errors.push(`blocked cell ${cx},${cy} touches protected ground`);
    }
    if (map.bridges.some((b) => clipsDeck(x, y, b))) {
      errors.push(`blocked cell ${cx},${cy} clips a bridge`);
    }
    // Reserve a continuous straight strip two cells wide. This is
    // stronger than finding a single winding route through the walls.
    for (const e of EMBERS) {
      const d2 = segmentDistance2({ x, y }, e.x, e.y, ARENA.x - e.x, ARENA.y - e.y);
      if (d2 <= (CELL + HALF_DIAGONAL) ** 2) {
        errors.push(`blocked cell ${cx},${cy} narrows the lane from ${e.x},${e.y}`);
      }
    }
  }
}

function validateProps(map, errors) {
  if (!Array.isArray(map.props)) {
    errors.push('missing prop layout');
    return;
  }
  for (const [i, p] of map.props.entries()) {
    if (!circle(p) || !clearGround(p.x, p.y, p.r) || !PROPS[map.id].includes(p.kind) ||
        !Number.isInteger(p.variant) || p.variant < 0 || p.variant > 3) {
      errors.push(`props[${i}] is invalid`);
    }
  }
}

/**
 * Check a generated or restored layout without touching the live match.
 * This is a setup/debug check, never required in the movement hot path.
 * Validate the actual features, including their grid projection, instead
 * of comparing a saved map with a fresh run of the same generator.
 */
export function validateMapState(map) {
  if (!MAP_IDS.includes(map?.id)) return { ok: false, errors: ['unknown map id'] };
  const errors = [];
  if (!Number.isInteger(map.seed) || (map.seed | 0) !== map.seed) {
    errors.push('seed must be a signed 32-bit integer');
  }
  validateBounds(map, errors);
  validateFeatures(map, errors);
  validateProps(map, errors);
  const clock = map.hazards;
  if (!clock || typeof clock !== 'object' || Array.isArray(clock)) {
    errors.push('missing map hazard clock');
  } else if (clock.elapsed !== undefined &&
      (!pulseOf(map) || !Number.isFinite(clock.elapsed) || clock.elapsed < 0)) {
    errors.push('invalid night elapsed time');
  }
  const pulse = pulseOf(map);
  if (!errors.length && pulse) validatePulseSchedule(map[pulse.key], pulse, errors);
  if (!errors.length) validateRoutes(map, errors);
  return { ok: errors.length === 0, errors };
}
