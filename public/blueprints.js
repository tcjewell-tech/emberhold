// Blueprints describe a desired layout, never a change to the simulation.
// Coordinates are in cells with positive y pointing down the screen.
/**
 * @typedef {object} BlueprintTile
 * @property {number} dx Horizontal offset from the placement cell
 * @property {number} dy Vertical offset from the placement cell
 * @property {string} type Structure key from BLUEPRINT_STRUCT_TYPES
 * @property {number} [tier] Desired tier (omitted for tier one)
 *
 * @typedef {object} Blueprint
 * @property {string} id Empty until saved for the first time
 * @property {string} name
 * @property {string} desc
 * @property {boolean} builtIn
 * @property {BlueprintTile[]} items Sorted by row, then column
 *
 * @typedef {object} BuildOrder
 * @property {number} cx Absolute column
 * @property {number} cy Absolute row
 * @property {string} type
 *
 * @typedef {object} Placement
 * @property {number} cx
 * @property {number} cy
 * @property {string} type
 * @property {'build'|'upgrade'|'same'|'blocked'} action
 * @property {string|null} reason Simulation refusal code for blocked cells
 * @property {number} cost Scrap for this pass, including a quoted shortfall
 */

const costs = Object.freeze({
  wall: 10,
  turret: 40,
  spikes: 15,
  shield: 35,
  frost: 30,
  mortar: 55,
  relay: 45,
  jumppad: 25,
  arc_beacon: 50,
  lamp: 30,
  press: 65,
});

export const BLUEPRINT_STRUCT_TYPES = Object.freeze(Object.keys(costs));

const maxCells = 64;
const maxOffset = 32;
const maxImportLength = 65536;
const maxName = 40;
const maxDesc = 160;
const known = (type) => typeof type === 'string' && Object.hasOwn(costs, type);
const keyOf = (x, y) => x + ',' + y;
const cellKey = (item) => keyOf(item.dx, item.dy);
const compare = (a, b) => a.dy - b.dy || a.dx - b.dx ||
  (a.type < b.type ? -1 : a.type > b.type ? 1 : 0);
const copy = (bp) => ({ ...bp, items: bp.items.map((item) => ({ ...item })) });

// Dots are open ground. Each pattern is centered on its middle cell.
const symbols = {
  W: 'wall', T: 'turret', S: 'spikes', G: 'shield',
  F: 'frost', M: 'mortar', R: 'relay', J: 'jumppad',
  A: 'arc_beacon', L: 'lamp', P: 'press',
};

function starter(id, name, desc, rows) {
  const items = [];
  const x = Math.floor(rows[0].length / 2);
  const y = Math.floor(rows.length / 2);
  rows.forEach((row, cy) => {
    for (let cx = 0; cx < row.length; cx++) {
      const type = symbols[row[cx]];
      if (type) items.push(Object.freeze({ dx: cx - x, dy: cy - y, type }));
    }
  });
  return Object.freeze({ id, name, desc, builtIn: true, items: Object.freeze(items) });
}

export const STARTER_BLUEPRINTS = Object.freeze([
  starter('citadel_box', 'Citadel Box', 'Center on your Ember. Spiked gates leave four exits between the corner guns.', [
    '.WWSWW.',
    'WT...TW',
    'W.....W',
    'S.....S',
    'W.....W',
    'WT...TW',
    '.WWSWW.',
  ]),
  starter('turret_corner', 'Turret Corner', 'Protect a turret with an L-shaped wall. Rotate the wall toward incoming fire.', [
    'WWW',
    'WT.',
    'W..',
  ]),
  starter('frost_killbox', 'Frost Killbox', 'Face the open end toward the wave. A frost pylon slows enemies on the spikes.', [
    'W...W',
    'WSSSW',
    'T.S.T',
    '..F..',
    '.....',
  ]),
  starter('mortar_battery', 'Mortar Battery', 'Two mortars behind a shielded firing line. Leave space in front of the wall.', [
    '.WWW.',
    'T.G.T',
    '.M.M.',
  ]),
  starter('relay_econ', 'Relay Outpost', 'Cover a relay with a turret and leave a jump pad at the rear.', [
    'WWW',
    'TR.',
    '.J.',
  ]),
  starter('field_station', 'Field Station', 'A shield and two side walls with a clear approach for teammates.', [
    '.G.',
    'W.W',
    '...',
  ]),
  starter('first_watch', 'First Watch', 'Spend the starting 60 Scrap on a turret with two forward walls.', [
    'WW.',
    '.T.',
    '...',
  ]),
  starter('spike_gate', 'Spike Gate', 'Leave a narrow passage between two walls. Spikes cover the walkable lane.', [
    '.S.',
    'WSW',
    '...',
  ]),
  starter('storm_bastion', 'Storm Bastion', 'Face the walls toward the wave. A frost pylon and an Arc Beacon back two turrets.', [
    'WW.WW',
    'T.F.T',
    '..A..',
  ]),
  starter('foundry_loop', 'Foundry Loop', 'A walled Scrap Press and Scrap Relay around a Hearth Lamp. The rear stays open.', [
    'WWWWW',
    'WPR.W',
    'W.L.W',
  ]),
]);

function cleanText(value, limit) {
  if (typeof value !== 'string') return '';
  // Keep international names, without controls, direction overrides or markup.
  const text = value.slice(0, limit * 4)
    .replace(/[\p{Cc}\p{Cf}<>]/gu, ' ')
    .replace(/\s+/gu, ' ').trim();
  return [...text].slice(0, limit).join('').trim();
}

function safeId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id) &&
    !Object.hasOwn(Object.prototype, id) ? id : '';
}

function metadata(raw) {
  return {
    id: safeId(raw.id),
    name: cleanText(raw.name, maxName) || 'Untitled base',
    desc: cleanText(raw.desc, maxDesc),
    builtIn: false,
  };
}

function decode(raw, limit) {
  if (typeof raw !== 'string') return raw;
  if (raw.length > limit) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function offset(n) {
  return Number.isInteger(n) && Math.abs(n) <= maxOffset;
}

// First valid tile at each position wins. Only copy known fields, including
// when reading our own saves. Tier one is implicit in the wire format.
function normalizedItems(items) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const result = [];
  for (const item of items) {
    if (!known(item?.type) || !offset(item.dx) || !offset(item.dy)) continue;
    const key = cellKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    const tile = { dx: item.dx || 0, dy: item.dy || 0, type: item.type };
    if (item.tier === 2 || item.tier === 3) tile.tier = item.tier;
    result.push(tile);
    if (result.length === maxCells) break;
  }
  return result.sort(compare);
}

/**
 * Accept JSON text or a parsed object. An empty or unusable layout returns null.
 * Imported metadata can never confer starter privileges. Use importBlueprint
 * to assign a fresh id before adding a shared layout to the library.
 * @param {unknown} raw
 * @returns {Blueprint|null}
 */
export function validateBlueprint(raw) {
  const value = decode(raw, maxImportLength);
  if (!value || !Array.isArray(value.items)) return null;
  const items = normalizedItems(value.items);
  return items.length ? { ...metadata(value), items } : null;
}

/** Snap cursor cell coordinates to the nearest cell. Invalid input has no anchor. */
export function normalizeAnchor(cx, cy) {
  if (cx && typeof cx === 'object') ({ cx, cy } = cx);
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  if (Math.abs(cx) > Number.MAX_SAFE_INTEGER - maxOffset ||
      Math.abs(cy) > Number.MAX_SAFE_INTEGER - maxOffset) return null;
  return { cx: Math.round(cx) || 0, cy: Math.round(cy) || 0 };
}

function finished(st) {
  return !(st.wait > 0 || st.ttl > 0 || st.dead || st.hp <= 0);
}

/**
 * Capture a circular area. Keep the nearest 64 cells in crowded bases, then
 * return them in row order. Set includeTier to remember paid upgrades.
 * An empty capture is useful for previews but can't be saved.
 * @param {object[]} structs Snapshot structures
 * @param {number} team Friendly team index, including zero
 * @param {number} anchorCx
 * @param {number} anchorCy
 * @param {number} [radius]
 * @param {{name?: string, desc?: string, id?: string, includeTier?: boolean}} [opts]
 * @returns {Blueprint}
 */
export function captureBlueprint(structs, team, anchorCx, anchorCy, radius = 6, opts = {}) {
  const anchor = normalizeAnchor(anchorCx, anchorCy);
  const bp = { ...metadata(opts), items: [] };
  if (!anchor || !Array.isArray(structs) || !Number.isInteger(team) || team < 0 ||
      !Number.isFinite(radius) || radius < 0) return bp;

  const candidates = [];
  for (const st of structs) {
    if (st?.team !== team || !known(st.type) || !finished(st)) continue;
    if (!Number.isInteger(st.cx) || !Number.isInteger(st.cy)) continue;
    const dx = st.cx - anchor.cx;
    const dy = st.cy - anchor.cy;
    const distance = dx * dx + dy * dy;
    if (distance > radius * radius || !offset(dx) || !offset(dy)) continue;
    candidates.push({ dx, dy, type: st.type, tier: opts.includeTier ? st.tier : 1, distance });
  }
  candidates.sort((a, b) => a.distance - b.distance || compare(a, b) || (b.tier ?? 1) - (a.tier ?? 1));
  bp.items = normalizedItems(candidates);
  return bp;
}

function transform(bp, project) {
  const items = bp.items.map((item) => {
    const [x, y] = project(item.dx, item.dy);
    // Do not leak negative zero into geometric equality checks.
    return { ...item, dx: x || 0, dy: y || 0 };
  });
  return { ...bp, items: items.sort(compare) };
}

/** One turn maps right to down. Negative turns go counterclockwise. */
export function rotateBlueprint(bp, steps = 1) {
  const turns = Number.isFinite(steps) ? (Math.trunc(steps) % 4 + 4) % 4 : 0;
  return transform(bp, (x, y) => {
    switch (turns) {
      case 1: return [-y, x];
      case 2: return [-x, -y];
      case 3: return [y, -x];
      default: return [x, y];
    }
  });
}

/** x flips left and right, y flips top and bottom. */
export function mirrorBlueprint(bp, axis = 'x') {
  return transform(bp, (x, y) => [axis === 'x' ? -x : x, axis === 'y' ? -y : y]);
}

/** Inclusive bounds relative to the anchor, with dimensions in cells. */
export function blueprintBounds(bp) {
  if (!bp?.items?.length) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const { dx, dy } of bp.items) {
    minX = Math.min(minX, dx);
    minY = Math.min(minY, dy);
    maxX = Math.max(maxX, dx);
    maxY = Math.max(maxY, dy);
  }
  return { minX, minY, maxX, maxY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

function price(type, tier, hero, helpers) {
  const kind = hero?.kind;
  const build = () => helpers.buildCost?.(kind, type, hero) ?? costs[type];
  if (tier === 1) return build();
  return helpers.upgradeCost?.(kind, type, tier, hero) ??
    Math.round(build() * (tier === 3 ? 1.5 : 1));
}

function estimateItems(items, hero, helpers) {
  if (typeof hero === 'function') {
    helpers = { buildCost: hero };
    hero = null;
  }
  if (typeof helpers === 'function') helpers = { buildCost: helpers };
  let total = 0;
  for (const item of items) {
    for (let tier = 1; tier <= (item.tier ?? 1); tier++) {
      total += price(item.type, tier, hero, helpers);
    }
  }
  return total;
}

/**
 * Estimate from bare ground through every requested tier. Pass the hero and
 * simulation cost functions for discounts. A single buildCost function is
 * also accepted in place of helpers.
 */
export function blueprintCostEstimate(bp, hero = null, helpers = {}) {
  return estimateItems(normalizedItems(bp?.items), hero, helpers);
}

export function blueprintStats(bp, hero = null, helpers = {}) {
  const items = normalizedItems(bp?.items);
  const byType = {};
  for (const item of items) byType[item.type] = (byType[item.type] ?? 0) + 1;
  return {
    count: items.length,
    byType,
    bounds: blueprintBounds({ items }),
    totalCost: estimateItems(items, hero, helpers),
  };
}

/** Report replacements and tier changes separately from added and removed cells. */
export function diffBlueprints(before, after) {
  const index = (bp) => new Map(normalizedItems(bp?.items).map((item) => [cellKey(item), item]));
  const a = index(before);
  const b = index(after);
  const added = [], removed = [], changed = [], same = [];
  for (const [key, item] of a) {
    const next = b.get(key);
    if (!next) removed.push(item);
    else if (item.type === next.type && item.tier === next.tier) same.push(item);
    else changed.push({ before: item, after: next });
  }
  for (const [key, item] of b) {
    if (!a.has(key)) added.push(item);
  }
  return { added, removed, changed, same };
}

// Without the simulation cache, scan a snapshot at most once per preview.
// Never retain this index across snapshots or attach it to the game state.
function indexStructures(structs) {
  const cells = new Map();
  if (Array.isArray(structs)) {
    for (const st of structs) {
      if (st) cells.set(keyOf(st.cx, st.cy), st);
    }
  }
  return (_, cx, cy) => cells.get(keyOf(cx, cy));
}

function previewTile(state, slot, hero, tile, anchor, helpers) {
  const cx = anchor.cx + tile.dx;
  const cy = anchor.cy + tile.dy;
  const type = tile.type;
  const result = (action, reason = null, cost = 0) => ({ cx, cy, type, action, reason, cost });
  if (!hero || hero.alive === false) return result('blocked', 'down');
  if (!helpers.canBuild && (cx < 0 || cy < 0)) return result('blocked', 'bounds');
  const st = helpers.structAt(state, cx, cy);
  if (st) {
    if (st.team !== hero.team || st.type !== type || !finished(st)) return result('blocked', 'occupied');
    if ((st.tier ?? 1) >= (tile.tier ?? 1)) return result('same');
  }

  // The sim returns null on success or a short reason. Boolean predicates
  // are convenient for standalone editors without a simulation.
  const check = helpers.canBuild?.(state, slot, type, cx, cy);
  const reason = check === false ? 'blocked' : typeof check === 'string' ? check : null;
  if (reason && reason !== 'scrap') return result('blocked', reason);

  const nextTier = st ? (st.tier ?? 1) + 1 : 1;
  const cost = price(type, nextTier, hero, helpers);
  if (!Number.isFinite(cost) || cost < 0) return result('blocked', 'cost');
  // Retain the quote for a shortfall so the UI can show the required Scrap.
  if (reason === 'scrap') return result('blocked', reason, cost);
  return result(st ? 'upgrade' : 'build', null, cost);
}

/**
 * Quote one input per cell against a single snapshot. Re-preview after the
 * server confirms construction to work toward higher tiers. No local spending.
 * Pass the simulation helpers for map, range, enemy and discount checks.
 * A set of individually legal orders can exceed the shared team budget.
 * Inspect affordable before enqueueing a stamp that must fit in full.
 *
 * @param {object} state Authoritative snapshot
 * @param {number} slot Index into state.heroes
 * @param {Blueprint} bp
 * @param {number} anchorCx
 * @param {number} anchorCy
 * @param {{canBuild?: Function, structAt?: Function, buildCost?: Function, upgradeCost?: Function}} [helpers]
 * @returns {{items: Placement[], orders: BuildOrder[], totalCost: number,
 *   buildCount: number, upgradeCount: number, blockedCount: number, affordable: boolean}}
 */
export function previewBlueprint(state, slot, bp, anchorCx, anchorCy, helpers = {}) {
  const anchor = normalizeAnchor(anchorCx, anchorCy);
  const hero = state?.heroes?.[slot];
  const scrap = state?.teams?.[hero?.team]?.scrap;
  const items = [];
  const orders = [];
  let totalCost = 0, buildCount = 0, upgradeCount = 0, blockedCount = 0;
  let shortfall = false;
  if (anchor) {
    if (!helpers.structAt) helpers = { ...helpers, structAt: indexStructures(state?.structs) };
    for (const tile of normalizedItems(bp?.items)) {
      const item = previewTile(state, slot, hero, tile, anchor, helpers);
      items.push(item);
      totalCost += item.cost;
      if (item.action === 'blocked') {
        blockedCount++;
        if (item.reason === 'scrap') shortfall = true;
      } else if (item.action !== 'same') {
        if (item.action === 'build') buildCount++;
        else upgradeCount++;
        orders.push({ type: item.type, cx: item.cx, cy: item.cy });
      }
    }
  }
  const affordable = !!anchor && !!hero && !shortfall && Number.isFinite(scrap) && totalCost <= scrap;
  return { items, totalCost, buildCount, upgradeCount, blockedCount, affordable, orders };
}

const priority = ['turret', 'frost', 'mortar', 'arc_beacon', 'shield', 'spikes', 'wall', 'lamp', 'relay', 'press', 'jumppad'];

/**
 * How many pieces of a previewed stamp the team's Scrap covers, in the order the queue places them, and how many
 * it asks for: the ones only Scrap stands in the way of are asked for too.
 */
export function stampCoverage(plan, scrap) {
  const wanted = plan.items.filter((p) => p.action === 'build' || p.action === 'upgrade' || p.reason === 'scrap');
  let left = scrap, covered = 0;
  for (const p of wanted.sort((a, b) => priority.indexOf(a.type) - priority.indexOf(b.type))) {
    if (p.action === 'blocked' || p.cost > left) continue;
    left -= p.cost;
    covered++;
  }
  return { covered, wanted: wanted.length };
}

/**
 * Call next once per input tick. Queue only wire fields, regardless of whether
 * callers give us preview items or orders. An overlapping stamp cannot turn
 * an already pending build into a second, accidental upgrade.
 *
 * Each enqueue appends a batch after earlier orders and returns the number
 * accepted. Both cancellation methods discard everything still pending.
 * @returns {{
 *   enqueue: (items: (BuildOrder|Placement)[]) => number,
 *   next: () => BuildOrder|null,
 *   cancel: () => number,
 *   clear: () => number,
 *   remaining: () => number,
 *   isEmpty: () => boolean,
 *   snapshot: () => BuildOrder[]
 * }}
 */
export function createBlueprintQueue() {
  const pending = [];
  const cells = new Set();

  function enqueue(items) {
    if (!Array.isArray(items)) return 0;
    const batch = [];
    for (const item of items) {
      if (!known(item?.type)) continue;
      if (item.action && item.action !== 'build' && item.action !== 'upgrade') continue;
      const { cx, cy, type } = item;
      if (!Number.isSafeInteger(cx) || !Number.isSafeInteger(cy)) continue;
      const key = keyOf(cx, cy);
      if (cells.has(key)) continue;
      cells.add(key);
      batch.push({ type, cx, cy });
      if (batch.length === maxCells) break;
    }
    // Stable sort retains the preview's geometric order within a type.
    batch.sort((a, b) => priority.indexOf(a.type) - priority.indexOf(b.type));
    pending.push(...batch);
    return batch.length;
  }

  function next() {
    const order = pending.shift();
    if (!order) return null;
    cells.delete(keyOf(order.cx, order.cy));
    return order;
  }

  function clear() {
    const count = pending.length;
    pending.length = 0;
    cells.clear();
    return count;
  }

  return {
    enqueue,
    next,
    cancel: clear,
    clear,
    remaining: () => pending.length,
    isEmpty: () => !pending.length,
    snapshot: () => pending.map((order) => ({ ...order })),
  };
}

const starters = new Map(STARTER_BLUEPRINTS.map((bp) => [bp.id, bp]));

/**
 * Saved designs live in memory even when storage is unavailable. Save returns
 * a detached design or null on invalid input or a full library. Explicit saves
 * may update a custom id. Imports and starter edits always create a new copy.
 */
export function createBlueprintStore(storage = null, {
  key = 'emberhold-blueprints-v1',
  maxSaved = 24,
} = {}) {
  const limit = Number.isSafeInteger(maxSaved) && maxSaved >= 0 ? maxSaved : 24;
  const saved = new Map();
  let serial = 1;

  function restore() {
    let raw;
    try {
      raw = storage?.getItem(key);
    } catch {
      return;
    }
    const entries = decode(raw, maxImportLength * Math.max(1, limit));
    if (!Array.isArray(entries)) return;
    for (const entry of entries) {
      if (saved.size >= limit) break;
      const bp = validateBlueprint(entry);
      if (!bp?.id || starters.has(bp.id) || saved.has(bp.id)) continue;
      saved.set(bp.id, bp);
    }
  }

  function persist() {
    try {
      if (!saved.size && storage?.removeItem) storage.removeItem(key);
      else storage?.setItem(key, JSON.stringify([...saved.values()]));
    } catch {
      // Keep the in-memory library. The next edit retries the entire write.
    }
  }

  function freshId() {
    let id;
    do {
      id = 'custom_' + serial++;
    } while (saved.has(id) || starters.has(id));
    return id;
  }

  function get(id) {
    const bp = starters.get(id) ?? saved.get(id);
    return bp ? copy(bp) : null;
  }

  function save(raw) {
    const bp = validateBlueprint(raw);
    if (!bp) return null;
    if (!saved.has(bp.id) && saved.size >= limit) return null;
    if (!bp.id || starters.has(bp.id)) bp.id = freshId();
    saved.set(bp.id, bp);
    persist();
    return copy(bp);
  }

  function remove(id) {
    if (!saved.delete(id)) return false;
    persist();
    return true;
  }

  function rename(id, name) {
    const bp = saved.get(id);
    const clean = cleanText(name, maxName);
    if (!bp || !clean) return false;
    bp.name = clean;
    persist();
    return true;
  }

  function exportBlueprint(id) {
    const bp = get(id);
    return bp ? JSON.stringify(bp) : null;
  }

  function importBlueprint(raw) {
    const bp = validateBlueprint(raw);
    if (!bp) return null;
    // Pasted JSON must never overwrite an existing design.
    bp.id = '';
    return save(bp);
  }

  function clearSaved() {
    saved.clear();
    persist();
  }

  restore();
  return {
    list: () => [...STARTER_BLUEPRINTS, ...saved.values()].map(copy),
    save,
    remove,
    rename,
    get,
    exportBlueprint,
    importBlueprint,
    clearSaved,
  };
}
