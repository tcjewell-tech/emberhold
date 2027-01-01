// Replay Theater, the tutorial checklist, the challenge browser and the solo
// Sandbox drawer. The pure helpers come first so Node can test them. The DOM
// controllers build every node with createElement and textContent, never an
// HTML string, and colour nothing inline (classes and CSS tokens only), so a
// replay file or a renamed library entry always stays inert text.
import {
  REPLAY_SPEEDS, CAMERA_MODES, formatReplayTime, replayTimelineSummary,
  computeInputStats, HIGHLIGHT_CLIP, parseReplay, exportReplay,
} from './replay.js';
import { TUTORIAL_STEPS, SCENARIO_IDS, SCENARIOS, SANDBOX_COMMANDS } from './scenarios.js';
import {
  ALL_HERO_IDS, HEROES, ENEMIES, BOSS_IDS, ECLIPSE_IDS, ECLIPSES,
  RELIC_IDS, RELICS, MAP_IDS, MAPS, RULES_VERSION, SHRINE_IDS, TEAMS,
} from './sim.js';

export const MARKER_TYPES = Object.freeze(['wave', 'boss', 'ember', 'capture', 'eclipse']);
/** The marker whose colour each kind of highlight wears. */
const HIGHLIGHT_MARK = { ember: 'ember', save: 'ember', boss: 'boss', steal: 'capture', streak: 'eclipse', stand: 'end' };
const MEDAL_TIERS = ['bronze', 'silver', 'gold'];
const MEDAL_RANK = { none: 0, bronze: 1, silver: 2, gold: 3 };
const METRIC_ONE = { bosses: 'boss', nights: 'night', relics: 'relic', captures: 'capture' };
// replay.js refuses anything larger, so do not even read such a file.
const MAX_IMPORT = 64 * 1024 * 1024;
const NAME_MAX = 96; // the replay library cuts names to this length

const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const finite = (v, fallback = 0) => Number.isFinite(v) ? v : fallback;
const count = v => Number.isSafeInteger(v) && v >= 0 ? v : 0;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const round2 = n => Math.round(n * 100) / 100;
const cap = s => typeof s === 'string' && s ? s[0].toUpperCase() + s.slice(1) : '';
// Replay data is user-supplied: only a table's own keys may name anything,
// so 'constructor' or '__proto__' in a marker never reads Object's members.
const own = (table, id) => typeof id === 'string' && Object.hasOwn(table, id) ? table[id] : null;
const teamName = k => Number.isInteger(k) && k >= 0 ? TEAMS[k]?.name ?? `Team ${k + 1}` : null;
const metricText = (n, metric) => `${n} ${n === 1 ? METRIC_ONE[metric] ?? metric : metric}`;

// ---- Pure helpers --------------------------------------------------------

/** A short readable name for a replay marker. */
export function markerLabel(type, data) {
  const team = teamName(data?.team);
  switch (type) {
    case 'wave': {
      const n = Number.isInteger(data) ? data : data?.wave;
      return Number.isInteger(n) ? `Wave ${n}` : 'Wave';
    }
    case 'boss': {
      const def = own(ENEMIES, typeof data === 'string' ? data : data?.type ?? data?.boss);
      return def ? `Boss: ${def.name}` : 'Boss';
    }
    case 'ember':
      return team ? `${team} Ember fell` : 'Ember fell';
    case 'capture':
      return team ? `${team} took the Core` : 'Core captured';
    case 'eclipse': {
      const def = own(ECLIPSES, typeof data === 'string' ? data : data?.kind ?? data?.eclipse);
      return def ? `Eclipse: ${def.name}` : 'Eclipse';
    }
    case 'end':
      return 'Match end';
    default:
      return String(type ?? '');
  }
}

/**
 * Where each marker sits along the scrubber, as 0..100. Only the five event
 * kinds are drawn ('end' is the scrubber's own right edge). A replay with no
 * length puts every marker at 0 rather than dividing by zero.
 */
export function markerPositions(markers, totalTicks) {
  if (!Array.isArray(markers)) return [];
  const total = Number.isFinite(totalTicks) && totalTicks > 0 ? totalTicks : 0;
  return markers
    .filter(m => object(m) && MARKER_TYPES.includes(m.type) && Number.isFinite(m.tick))
    .map(m => {
      const tick = Math.max(0, Math.round(m.tick));
      return {
        pct: total ? round2(clamp(tick / total * 100, 0, 100)) : 0,
        tick,
        type: m.type,
        label: markerLabel(m.type, m.data),
        cls: `th-marker-${m.type}`,
      };
    })
    .sort((a, b) => a.tick - b.tick || MARKER_TYPES.indexOf(a.type) - MARKER_TYPES.indexOf(b.type));
}

/**
 * Polyline points for a sparkline inside width x height, inset by pad. Values
 * that are not finite are skipped; a flat series runs along the middle and a
 * single value is drawn as a flat line across. `svg` is the same points in
 * the form an SVG polyline's points attribute takes.
 */
export function buildSparklinePath(values, width, height, pad = 2) {
  const nums = Array.isArray(values) ? values.filter(Number.isFinite) : [];
  const w = Math.max(0, finite(Number(width)));
  const h = Math.max(0, finite(Number(height)));
  const p = clamp(finite(Number(pad)), 0, Math.min(w, h) / 2);
  if (!nums.length) return { points: [], svg: '', min: 0, max: 0, last: null };
  let min = nums[0];
  let max = nums[0];
  for (const v of nums) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = max - min;
  const innerW = w - 2 * p;
  const innerH = h - 2 * p;
  const yOf = v => round2(span ? p + innerH * (1 - (v - min) / span) : h / 2);
  const points = nums.length === 1
    ? [{ x: round2(p), y: yOf(nums[0]) }, { x: round2(w - p), y: yOf(nums[0]) }]
    : nums.map((v, i) => ({ x: round2(p + innerW * i / (nums.length - 1)), y: yOf(v) }));
  return {
    points,
    svg: points.map(pt => `${pt.x},${pt.y}`).join(' '),
    min,
    max,
    last: nums[nums.length - 1],
  };
}

function dateText(value) {
  if (typeof value !== 'string' && !Number.isFinite(value)) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

/** Were other rules in force when this was recorded? 'older', 'newer' or ''. Recordings from before the number have none. */
const rulesAge = header => header?.rules === RULES_VERSION ? '' : header?.rules > RULES_VERSION ? 'newer' : 'older';

/** One row of the replay library, from an entry of createReplayLibrary().list(). */
export function replayCardInfo(entry) {
  const row = object(entry) ? entry : {};
  const header = object(row.header) ? row.header : {};
  const meta = object(row.meta) ? row.meta : {};
  const summary = object(row.summary) ? row.summary : null;
  const rate = Number.isInteger(row.tickRate) && row.tickRate > 0 ? row.tickRate : 60;
  const mapId = [meta.map, header.map, row.opts?.map].find(id => own(MAPS, id));
  const w = summary?.winner;
  const winner = Number.isInteger(w) && w >= 0 ? `${teamName(w)} won` : w === -1 ? 'No winner' : 'No result';
  const wave = count(summary?.wave);
  const size = Number.isFinite(row.size) && row.size >= 0 ? row.size : null;
  const nameOf = v => typeof v === 'string' && v.trim() ? v.trim().slice(0, NAME_MAX) : '';
  const info = {
    id: typeof row.id === 'string' ? row.id : '',
    title: nameOf(row.name) || nameOf(header.name) || 'Replay',
    map: mapId ? MAPS[mapId].name : '',
    duration: formatReplayTime(count(row.totalTicks), rate),
    winner,
    wave: wave ? `Wave ${wave}` : '',
    sizeKB: size === null ? '' : `${(size / 1024).toFixed(1)} KB`,
    date: dateText(meta.date ?? meta.savedAt ?? header.date),
    rules: rulesAge(header) && `${cap(rulesAge(header))} rules`,
  };
  info.subtitle = [info.map, info.duration, info.winner, info.wave, info.sizeKB, info.date, info.rules]
    .filter(Boolean).join(' · ');
  return info;
}

const REPLAY_ERRORS = {
  empty: 'Paste a replay or choose a .ehrep file first.',
  invalid_json: 'That is not valid replay JSON.',
  invalid_magic: 'That is not an Emberhold replay.',
  unsupported_version: 'That replay comes from an unsupported version.',
  invalid_size: 'That file is too large to be a replay.',
  checksum_mismatch: 'That replay is damaged or was edited (checksum mismatch).',
  unreadable: 'That file could not be read.',
};

/** Words for a parseReplay error code. */
export function replayErrorText(code) {
  const key = typeof code === 'string' ? code : '';
  return own(REPLAY_ERRORS, key) ?? `Replay rejected (${key.replace(/_/g, ' ') || 'unknown error'}).`;
}

/** File name and text for downloading a replay as .ehrep. */
export function replayDownload(replay, name = 'replay') {
  const base = String(name ?? '').trim().replace(/[^\w.-]+/g, '_').replace(/^[._]+/, '').slice(0, 64);
  return { filename: `${base || 'replay'}.ehrep`, text: exportReplay(replay), mime: 'application/json' };
}

/** The theater's static view of a parsed replay: pass it straight to update(). slot: whose numbers it gives (left out: everyone's together); hero: their name. */
export function replayOverview(replay, { slot = null, hero = '' } = {}) {
  const summary = replayTimelineSummary(replay), age = rulesAge(replay.header);
  return {
    rulesNote: age && `This replay was made with ${age} rules and may not match what happened.`,
    totalTicks: summary.totalTicks,
    tickRate: summary.tickRate,
    markers: replay.markers,
    stats: { ...computeInputStats(replay, slot), hero },
    winner: summary.winner,
    wave: summary.wave,
  };
}

/** Readable rows from computeInputStats for one hero (a share is of the replay's length). */
export function replayStatRows(stats, totalTicks, tickRate = 60) {
  if (!object(stats)) return [];
  const total = Math.max(0, finite(totalTicks));
  const minutes = total && tickRate > 0 ? total / tickRate / 60 : 0;
  const share = ticks => total ? `${Math.round(clamp(finite(ticks) / total, 0, 1) * 100)}%` : '0%';
  const n = key => count(stats[key]);
  return [
    ...(stats.hero ? [{ label: 'Hero', value: stats.hero }] : []),
    { label: 'Actions', value: String(n('actions')) },
    { label: 'APM', value: String(minutes ? Math.round(n('actions') / minutes) : 0) },
    { label: 'Abilities', value: String(n('q') + n('r')) },
    { label: 'Sprints', value: String(n('sprint')) },
    { label: 'Builds', value: String(n('build')) },
    { label: 'Moving', value: share(stats.movingTicks) },
    { label: 'Firing', value: share(stats.fireTicks) },
  ];
}

const STATUS_BADGE = { done: 'Done', active: 'Now', pending: 'Next' };

/** The checklist's view of an evaluateTutorial result (null: nothing done yet). */
export function tutorialViewModel(evalResult) {
  const steps = Array.isArray(evalResult?.steps)
    ? evalResult.steps
    : TUTORIAL_STEPS.map(step => ({ ...step, completed: false }));
  const current = steps.find(step => !step.completed) ?? null;
  const items = steps.map((step, index) => {
    const status = step.completed ? 'done' : step === current ? 'active' : 'pending';
    return {
      id: step.id,
      index: Number.isInteger(step.index) ? step.index : index,
      title: step.title,
      objective: step.objective,
      hint: step.hint,
      icon: step.icon,
      status,
      badge: STATUS_BADGE[status],
    };
  });
  const completed = items.filter(item => item.status === 'done').length;
  const total = items.length;
  const guide = current ? evalResult?.guide ?? null : null;
  return {
    items,
    completed,
    total,
    pct: total ? Math.round(completed / total * 100) : 0,
    progressText: `${completed} / ${total}`,
    done: total > 0 && !current,
    currentId: current?.id ?? null,
    title: current?.title ?? 'Tutorial complete',
    objective: current?.objective ?? 'You know the basics. Try a challenge next.',
    hint: guide?.hint ?? current?.hint ?? '', // the guide's own says which half of a step is missing
    stepPct: Math.round(clamp(finite(guide?.progress), 0, 1) * 100),
  };
}

/** Every challenge's card, in SCENARIO_IDS order, from a createScenarioStore (or none). */
export function scenarioCardList(scenarioStore) {
  let rows = [];
  try {
    rows = typeof scenarioStore?.list === 'function' ? scenarioStore.list() : [];
  } catch {
    rows = [];
  }
  const byId = new Map((Array.isArray(rows) ? rows : []).filter(object).map(row => [row.id, row]));
  return SCENARIO_IDS.map(id => {
    const def = SCENARIOS[id];
    const row = byId.get(id) ?? {};
    const attempts = count(row.attempts);
    const best = attempts ? count(row.bestMetric) : 0;
    // The medal follows from the best result, as the store itself works it out.
    const medal = MEDAL_TIERS.filter(tier => best >= def.medals[tier]).at(-1) ?? 'none';
    const targets = MEDAL_TIERS.map(tier => ({
      tier,
      value: def.medals[tier],
      text: `${cap(tier)}: ${metricText(def.medals[tier], def.metric)}`,
      earned: best >= def.medals[tier],
    }));
    return {
      id,
      name: def.name,
      desc: def.desc,
      role: def.role,
      roleName: own(HEROES, def.role)?.name ?? cap(def.role),
      diff: def.diff,
      diffLabel: cap(def.diff),
      rules: [...def.rules],
      rulesSummary: def.rules.join(' · '),
      metric: def.metric,
      medal,
      medalLabel: medal === 'none' ? 'No medal' : cap(medal),
      bestMetric: best,
      bestText: attempts ? `Best: ${metricText(best, def.metric)}` : 'Not attempted',
      attempts,
      attemptsText: `${attempts} ${attempts === 1 ? 'attempt' : 'attempts'}`,
      targets,
      nextTarget: targets.find(t => !t.earned)?.text ?? null,
    };
  });
}

/** Medals earned over all cards: a gold counts its bronze and silver too. */
export function medalTally(cards) {
  const list = Array.isArray(cards) ? cards : [];
  const earned = list.reduce((sum, card) => sum + (MEDAL_RANK[card?.medal] ?? 0), 0);
  const total = list.length * MEDAL_TIERS.length;
  const by = tier => list.filter(card => card?.medal === tier).length;
  return { earned, total, text: `${earned} / ${total}`, bronze: by('bronze'), silver: by('silver'), gold: by('gold') };
}

export const SANDBOX_GROUPS = Object.freeze([
  Object.freeze({ id: 'economy', title: 'Economy & State',
    ids: Object.freeze(['infinite_scrap', 'heal_all', 'toggle_day_night', 'jump_wave', 'set_eclipse']) }),
  Object.freeze({ id: 'spawn', title: 'Spawn Units',
    ids: Object.freeze(['spawn_enemy', 'spawn_boss', 'spawn_dummy', 'clear_enemies']) }),
  Object.freeze({ id: 'world', title: 'World Events',
    ids: Object.freeze(['spawn_core', 'spawn_shrine', 'spawn_convoy']) }),
  Object.freeze({ id: 'hero', title: 'Hero Tools',
    ids: Object.freeze(['grant_relic', 'toggle_godmode', 'reset_cooldowns']) }),
]);

/** The drawer's four sections, each with its command specs in drawer order. */
export function groupSandboxCommands(commands = SANDBOX_COMMANDS) {
  const byId = new Map((Array.isArray(commands) ? commands : [])
    .filter(c => object(c) && typeof c.id === 'string').map(c => [c.id, c]));
  return SANDBOX_GROUPS.map(group => ({
    id: group.id,
    title: group.title,
    commands: group.ids.filter(id => byId.has(id)).map(id => byId.get(id)),
  }));
}

// Each rule turns a raw control value into [value] or null. The bounds are the
// ones applySandboxCommand enforces, so a clamped order is never refused there.
const BOOL = v => typeof v === 'boolean' ? [v] : null;
const int = (lo, hi) => v => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? [clamp(Math.round(n), lo, hi)] : null;
};
const oneOf = list => v => typeof v === 'string' && list.includes(v) ? [v] : null;
const ECLIPSE = v => v === null || v === 'none' ? [null] : oneOf(ECLIPSE_IDS)(v);
export const REGULAR_ENEMY_IDS = Object.freeze(Object.keys(ENEMIES).filter(id => !ENEMIES[id].boss));

const ARG_RULES = {
  infinite_scrap: { enabled: BOOL },
  heal_all: {},
  toggle_day_night: {},
  jump_wave: { wave: int(1, 999) },
  set_eclipse: { eclipse: ECLIPSE },
  spawn_enemy: { type: oneOf(REGULAR_ENEMY_IDS), count: int(1, 32) },
  spawn_boss: { type: oneOf(BOSS_IDS) },
  spawn_dummy: { hp: int(1, 1000000) },
  clear_enemies: {},
  spawn_core: {},
  spawn_shrine: { kind: oneOf(SHRINE_IDS) },
  spawn_convoy: {},
  grant_relic: { relic: oneOf(RELIC_IDS) },
  toggle_godmode: { enabled: BOOL },
  reset_cooldowns: {},
};
const REQUIRED = { jump_wave: ['wave'], set_eclipse: ['eclipse'] };

/**
 * Check and clamp one drawer order before it leaves the page. Returns
 * { ok: true, cmd: { id, params } } (send it as { t: 'sandboxCmd', cmd }) or
 * { ok: false, error }. Unknown commands, unknown keys and values outside the
 * tables are refused; numbers are rounded and clamped to the server's range.
 */
export function validateSandboxArgs(cmdId, rawArgs = {}) {
  const fail = error => ({ ok: false, error });
  if (!own(ARG_RULES, cmdId) || !SANDBOX_COMMANDS.some(spec => spec.id === cmdId)) return fail('unknown_command');
  const args = rawArgs ?? {};
  if (!object(args)) return fail('invalid_args');
  const rules = ARG_RULES[cmdId];
  const params = {};
  for (const key of Object.keys(args)) {
    if (args[key] === undefined) continue;
    const rule = own(rules, key);
    if (!rule) return fail('unexpected_arg');
    const value = rule(args[key]);
    if (!value) return fail(`invalid_${key}`);
    params[key] = value[0];
  }
  for (const key of REQUIRED[cmdId] ?? []) {
    if (!Object.hasOwn(params, key)) return fail(`invalid_${key}`);
  }
  return { ok: true, cmd: { id: cmdId, params } };
}

const SANDBOX_ERRORS = {
  not_sandbox: 'Commands only work in the Sandbox.',
  invalid_slot: 'Your hero cannot use commands right now.',
  unknown_command: 'Unknown command.',
  invalid_command: 'Unknown command.',
  invalid_params: 'The server refused those settings.',
  unexpected_arg: 'That command takes no such setting.',
  invalid_type: 'Pick an enemy from the list.',
  invalid_enemy: 'Pick an enemy from the list.',
  invalid_count: 'Count must be a number.',
  enemy_limit: 'Too many enemies on the field already.',
  invalid_wave: 'Enter a wave from 1 to 999.',
  invalid_relic: 'Pick a Relic from the list.',
  duplicate_relic: 'Your hero already has that Relic.',
  relic_limit: 'Your hero holds every Relic already.',
  invalid_eclipse: 'Pick an Eclipse from the list.',
  not_day: 'A Solar Flare comes by day: switch to day first.',
  invalid_kind: 'Pick a shrine from the list.',
  invalid_shrine: 'Pick a shrine from the list.',
  invalid_hp: 'Dummy health must be a number.',
  invalid_enabled: 'That toggle needs on or off.',
  invalid_toggle: 'That toggle needs on or off.',
  invalid_position: 'That spot is outside the arena.',
  invalid_team: 'That team has no Ember.',
};

/** The status line's words for a command result ({ ok, error }). */
export function sandboxResultText(result, label = 'Command') {
  if (result?.ok) return `${label}: done.`;
  const code = typeof result?.error === 'string' ? result.error : '';
  return own(SANDBOX_ERRORS, code) ?? `${label} failed (${code.replace(/_/g, ' ') || 'no reason given'}).`;
}

// ---- Canvas --------------------------------------------------------------

function cssToken(node, token) {
  if (typeof token !== 'string' || !token.startsWith('--')) return 'currentColor';
  try {
    const value = globalThis.getComputedStyle?.(node)?.getPropertyValue(token)?.trim();
    return value || 'currentColor';
  } catch {
    return 'currentColor';
  }
}

/**
 * Draw a sparkline on a canvas sized by its width and height attributes, in
 * the colour of a CSS custom property (`token`) or else the canvas's own text
 * colour. Returns false, drawing nothing, where there is no 2D context.
 */
export function drawSparkline(canvas, series, { token = '--gold', pad = 2, lineWidth = 1 } = {}) {
  let ctx = null;
  try {
    ctx = canvas?.getContext?.('2d') ?? null;
  } catch {
    ctx = null;
  }
  if (!ctx) return false;
  const values = Array.isArray(series) ? series : series?.values;
  const w = finite(canvas.width);
  const h = finite(canvas.height);
  const { points } = buildSparklinePath(values, w, h, pad);
  ctx.clearRect(0, 0, w, h);
  if (points.length < 2) return true;
  const colour = cssToken(canvas, token);
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.stroke();
  const last = points[points.length - 1];
  ctx.fillRect(last.x - 1, last.y - 1, 2, 2);
  return true;
}

// ---- DOM plumbing ----------------------------------------------------------

export function kit(container, callbacks) {
  const doc = container?.ownerDocument ?? globalThis.document;
  if (!doc?.createElement || !container?.appendChild) throw new TypeError('theater_needs_container');
  const hooks = object(callbacks) ? callbacks : {};
  function el(tag, { cls, text, attrs, type, on } = {}, ...kids) {
    const node = doc.createElement(tag);
    if (cls) node.classList.add(...cls.split(' ').filter(Boolean));
    if (type) node.type = type;
    if (text != null) node.textContent = String(text);
    for (const [key, value] of Object.entries(attrs ?? {})) node.setAttribute(key, String(value));
    for (const [event, fn] of Object.entries(on ?? {})) node.addEventListener(event, fn);
    for (const kid of kids.flat()) if (kid) node.appendChild(kid);
    return node;
  }
  const button = (text, act, onClick, attrs = {}) =>
    el('button', { type: 'button', cls: 'th-btn', text, attrs: { 'data-act': act, ...attrs }, on: { click: onClick } });
  const call = (name, ...args) => typeof hooks[name] === 'function' ? hooks[name](...args) : undefined;
  function select(act, options, value, label) {
    const node = el('select', { cls: 'th-select', attrs: { 'data-act': act, 'aria-label': label } });
    for (const [id, text] of options) {
      const option = el('option', { text });
      option.value = id;
      node.appendChild(option);
    }
    node.value = value;
    return node;
  }
  const field = (text, control) => el('label', { cls: 'th-field' }, el('span', { text }), control);
  const pressed = (node, on) => node.setAttribute('aria-pressed', String(!!on));
  return { doc, el, button, call, select, field, pressed };
}

// ---- Replay Theater --------------------------------------------------------

/**
 * The replay player's controls. It only draws and reports: every press goes
 * to a callback and nothing changes until the owner calls update() with the
 * player's new state. update() takes any subset of
 * { playing, speed, tick, totalTicks, tickRate, cameraMode, followLabel,
 *   markers, highlights, stats, rulesNote, series } and keeps the rest; markers are the
 * replay's own ({ tick, type, data }), series is [{ id, label, values, token }].
 */
export function createReplayTheaterUI({ container, callbacks = {} } = {}) {
  const { el, button, call, pressed } = kit(container, callbacks);
  const EMPTY = {
    playing: false, speed: 1, tick: 0, totalTicks: 0, tickRate: 60, cameraMode: CAMERA_MODES[0],
    followLabel: '', markers: [], highlights: [], finding: null, watching: false, stats: null, rulesNote: '',
  };
  let view = EMPTY;
  let dragging = false;
  let drawn = { markers: null, markerTotal: -1, highlights: null, finding: null, stats: null, statTotal: -1 };
  const total = () => Math.max(0, Math.round(finite(view.totalTicks)));
  const rate = () => Number.isFinite(view.tickRate) && view.tickRate > 0 ? view.tickRate : 60;
  const clampTick = t => clamp(Math.round(finite(t)), 0, total());

  const playBtn = button('Play', 'play', () => call('onPlayPause', !view.playing), { 'aria-pressed': 'false' });
  const stepBtns = [
    ['-1s', 'Back one second', () => call('onSeek', clampTick(view.tick - rate()))],
    ['-1f', 'Back one frame', () => call('onStepFrame', -1)],
    ['+1f', 'Forward one frame', () => call('onStepFrame', 1)],
    ['+1s', 'Forward one second', () => call('onSeek', clampTick(view.tick + rate()))],
  ].map(([text, label, fn]) => button(text, 'step', fn, { 'aria-label': label, 'data-step': text }));
  const speedBtns = REPLAY_SPEEDS.map(speed =>
    button(`${speed}×`, 'speed', () => call('onSetSpeed', speed), { 'data-speed': speed, 'aria-pressed': 'false' }));
  const timecode = el('span', { cls: 'th-timecode', attrs: { 'data-act': 'timecode' } });

  const scrub = el('input', { type: 'range', cls: 'th-scrub', attrs: { 'aria-label': 'Seek', 'data-act': 'scrub' } });
  scrub.min = '0';
  scrub.step = '1';
  scrub.addEventListener('pointerdown', () => { dragging = true; });
  scrub.addEventListener('input', () => call('onSeek', clampTick(Number(scrub.value))));
  for (const event of ['pointerup', 'change', 'blur']) scrub.addEventListener(event, () => { dragging = false; });
  const markerLayer = el('div', { cls: 'th-markers' });
  const bookmarkLayer = el('div', { cls: 'th-markers th-bookmarks' });

  const camBtns = CAMERA_MODES.map(mode =>
    button(cap(mode), 'camera', () => call('onSetCamera', mode), { 'data-mode': mode, 'aria-pressed': 'false' }));
  const followLabel = el('span', { cls: 'th-follow-label' });
  const prevHero = button('Prev hero', 'follow-prev', () => call('onFollowDelta', -1));
  const nextHero = button('Next hero', 'follow-next', () => call('onFollowDelta', 1));

  const statList = el('dl', { cls: 'th-stats' });
  const sparkWrap = el('div', { cls: 'th-sparks' });
  const sparks = new Map();

  const highlightList = el('ol', { cls: 'th-highlights' });
  const highlightToggle = button('Highlights', 'highlights-toggle', () => {
    highlightList.hidden = !highlightList.hidden;
    highlightToggle.setAttribute('aria-expanded', String(!highlightList.hidden));
  }, { 'aria-expanded': 'true' });
  const nextHighlight = button('Next highlight', 'highlight-next', () => call('onNextHighlight'), { title: 'Next highlight (N)' });
  const watchHighlights = button('Watch highlights', 'highlight-watch', () => call('onWatchHighlights', !view.watching), { 'aria-pressed': 'false', title: 'Watch highlights (H)' });

  // Library drawer: saved replays, import by paste or file.
  const libraryList = el('ul', { cls: 'th-library-list' });
  const importBox = el('textarea', {
    cls: 'th-import-text',
    attrs: { 'aria-label': 'Paste a .ehrep replay', placeholder: 'Paste a .ehrep replay here', 'data-act': 'import-text' },
  });
  const importError = el('div', { cls: 'th-banner th-error', attrs: { role: 'alert', 'data-act': 'import-error' } });
  importError.hidden = true;
  const fileInput = el('input', { type: 'file', cls: 'th-import-file', attrs: { 'aria-label': 'Choose a .ehrep file', 'data-act': 'import-file' } });
  fileInput.accept = '.ehrep,.json,application/json';
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) importFile(file).finally(() => { fileInput.value = ''; });
  });
  const exportCurrent = button('Export current', 'export-current', () => call('onExportReplay', null));
  const libraryPanel = el('div', { cls: 'th-library' },
    el('h3', { text: 'Replay library' }),
    libraryList,
    el('div', { cls: 'th-import' },
      importBox,
      el('div', { cls: 'th-row' },
        button('Import', 'import', () => importText(importBox.value)),
        fileInput,
        exportCurrent),
      importError));
  libraryPanel.hidden = true;
  const libraryToggle = button('Library', 'library-toggle', () => {
    libraryPanel.hidden = !libraryPanel.hidden;
    libraryToggle.setAttribute('aria-expanded', String(!libraryPanel.hidden));
  }, { 'aria-expanded': 'false' });

  const rulesNote = el('div', { cls: 'th-banner', attrs: { role: 'status', 'data-act': 'rules-note' } });

  const root = el('section', { cls: 'th-theater', attrs: { 'aria-label': 'Replay Theater' } },
    el('header', { cls: 'th-head' },
      el('h2', { text: 'Replay Theater' }),
      libraryToggle,
      button('Close', 'close', () => call('onClose'))),
    rulesNote,
    el('div', { cls: 'th-transport' }, playBtn, ...stepBtns, el('span', { cls: 'th-speeds' }, ...speedBtns), timecode),
    el('div', { cls: 'th-scrubber' }, scrub, markerLayer, bookmarkLayer),
    el('div', { cls: 'th-camera' }, ...camBtns, prevHero, followLabel, nextHero),
    el('div', { cls: 'th-panels' },
      statList,
      sparkWrap,
      el('div', { cls: 'th-highlight-box' }, highlightToggle, el('div', { cls: 'th-row' }, nextHighlight, watchHighlights), highlightList)),
    libraryPanel);
  container.appendChild(root);

  function showImportError(code) {
    importError.hidden = !code;
    importError.textContent = code ? replayErrorText(code) : '';
  }

  // Check a pasted or dropped replay here, so a bad file is named at once
  // and only a verified replay reaches the owner.
  function importText(raw) {
    const text = typeof raw === 'string' ? raw.trim() : raw;
    if (text === '' || text == null) {
      showImportError('empty');
      return { ok: false, error: 'empty' };
    }
    const result = parseReplay(text);
    if (!result.ok) {
      showImportError(result.error);
      return result;
    }
    showImportError(null);
    importBox.value = '';
    call('onImportReplay', result.replay);
    return result;
  }

  async function importFile(file) {
    if (!file || typeof file.text !== 'function') {
      showImportError('unreadable');
      return { ok: false, error: 'unreadable' };
    }
    if (Number.isFinite(file.size) && file.size > MAX_IMPORT) {
      showImportError('invalid_size');
      return { ok: false, error: 'invalid_size' };
    }
    try {
      return importText(await file.text());
    } catch {
      showImportError('unreadable');
      return { ok: false, error: 'unreadable' };
    }
  }

  function renderMarkers() {
    markerLayer.replaceChildren(...markerPositions(view.markers, total()).map(m => {
      const time = formatReplayTime(m.tick, rate());
      const node = button('', 'marker', () => call('onSeek', clampTick(m.tick)), {
        'data-tick': m.tick, 'data-type': m.type, title: `${m.label} (${time})`, 'aria-label': `${m.label} at ${time}`,
      });
      node.classList.add('th-marker', m.cls);
      node.style.left = `${m.pct}%`;
      return node;
    }));
  }

  function renderHighlights() {
    const list = Array.isArray(view.highlights) ? view.highlights.filter(h => object(h) && Number.isFinite(h.tick)) : [];
    const finding = Number.isFinite(view.finding);
    highlightToggle.textContent = finding ? `Highlights (finding, ${Math.floor(view.finding * 100)}%)` : `Highlights (${list.length})`;
    nextHighlight.disabled = watchHighlights.disabled = !list.length;
    const time = h => formatReplayTime(h.tick, rate());
    const mark = h => `th-marker-${own(HIGHLIGHT_MARK, h.kind) ?? 'end'}`;
    // A click starts a few seconds before the moment, to see it coming.
    const show = h => () => call('onSeek', clampTick(h.tick - HIGHLIGHT_CLIP.before * rate()));
    bookmarkLayer.replaceChildren(...list.map(h => {
      const node = button('', 'bookmark', show(h), { 'data-tick': h.tick, title: `${h.label} (${time(h)})`, 'aria-label': `Highlight: ${h.label} at ${time(h)}` });
      node.classList.add('th-marker', mark(h));
      node.style.left = `${total() ? round2(clamp(h.tick / total() * 100, 0, 100)) : 0}%`;
      return node;
    }));
    highlightList.replaceChildren(...list.length
      ? list.map(h => el('li', { cls: `th-highlight ${mark(h)}` }, button(`${time(h)} ${h.label}`, 'highlight', show(h), { 'data-tick': h.tick })))
      : [el('li', { cls: 'th-empty', text: finding ? 'Looking through the match for its best moments.' : total() ? 'No highlights in this replay.' : 'Open Library to load a replay.' })]);
  }

  function renderStats() {
    statList.replaceChildren(...replayStatRows(view.stats, total(), rate()).flatMap(row => [
      el('dt', { text: row.label }),
      el('dd', { text: row.value }),
    ]));
  }

  function renderSeries(series) {
    const seen = new Set();
    for (const item of Array.isArray(series) ? series : []) {
      if (!object(item) || typeof item.id !== 'string') continue;
      seen.add(item.id);
      let spark = sparks.get(item.id);
      if (!spark) {
        const canvas = el('canvas', { cls: 'th-spark-canvas', attrs: { width: 96, height: 24, 'aria-hidden': 'true' } });
        spark = { canvas, label: el('span', { cls: 'th-spark-label' }), value: el('span', { cls: 'th-spark-value' }) };
        spark.node = el('div', { cls: 'th-spark', attrs: { 'data-series': item.id } }, spark.label, canvas, spark.value);
        sparks.set(item.id, spark);
        sparkWrap.appendChild(spark.node);
      }
      spark.label.textContent = typeof item.label === 'string' ? item.label : item.id;
      const values = Array.isArray(item.values) ? item.values : [];
      const last = values.filter(Number.isFinite).at(-1);
      spark.value.textContent = last === undefined ? '' : String(Math.round(last));
      drawSparkline(spark.canvas, values, { token: item.token });
    }
    for (const [id, spark] of sparks) {
      if (seen.has(id)) continue;
      spark.node.remove?.();
      sparks.delete(id);
    }
  }

  function update(next = {}) {
    if (object(next)) view = { ...view, ...next };
    const end = total();
    const tick = clampTick(view.tick);
    for (const node of [playBtn, ...stepBtns, ...speedBtns, scrub, ...camBtns, prevHero, nextHero, exportCurrent]) node.disabled = !end; // no replay loaded: nothing for them to act on
    playBtn.textContent = view.playing ? 'Pause' : 'Play';
    pressed(playBtn, view.playing);
    rulesNote.hidden = !view.rulesNote;
    if (rulesNote.textContent !== view.rulesNote) rulesNote.textContent = view.rulesNote;
    speedBtns.forEach((node, i) => pressed(node, REPLAY_SPEEDS[i] === view.speed));
    timecode.textContent = `${formatReplayTime(tick, rate())} / ${formatReplayTime(end, rate())}`;
    scrub.max = String(end);
    // Writing the value mid-drag would yank the thumb back under the pointer.
    if (!dragging) scrub.value = String(tick);
    camBtns.forEach((node, i) => pressed(node, CAMERA_MODES[i] === view.cameraMode));
    followLabel.textContent = view.cameraMode === 'follow' && typeof view.followLabel === 'string' ? view.followLabel : '';
    // Rebuild the lists only when they change, not on every frame's update.
    if (drawn.markers !== view.markers || drawn.markerTotal !== end) {
      drawn.markers = view.markers;
      drawn.markerTotal = end;
      renderMarkers();
    }
    pressed(watchHighlights, view.watching);
    if (drawn.highlights !== view.highlights || drawn.finding !== view.finding) {
      renderHighlights();
      drawn.highlights = view.highlights;
      drawn.finding = view.finding;
    }
    if (drawn.stats !== view.stats || drawn.statTotal !== end) {
      drawn.stats = view.stats;
      drawn.statTotal = end;
      renderStats();
    }
    if (object(next) && Object.hasOwn(next, 'series')) renderSeries(next.series);
  }

  function renderLibrary(entries) {
    const rows = Array.isArray(entries) ? entries.filter(object) : [];
    if (!rows.length) {
      libraryList.replaceChildren(el('li', { cls: 'th-empty', text: 'No saved replays yet.' }));
      return;
    }
    libraryList.replaceChildren(...rows.map(entry => {
      const info = replayCardInfo(entry);
      const nameInput = el('input', { type: 'text', cls: 'th-rename', attrs: { 'aria-label': `Rename ${info.title}`, 'data-act': 'rename-input' } });
      nameInput.value = info.title;
      nameInput.maxLength = NAME_MAX;
      let armed = false;
      const deleteBtn = button('Delete', 'delete', () => {
        // Two presses, so one stray click cannot lose a saved match.
        if (!armed) {
          armed = true;
          deleteBtn.textContent = 'Confirm delete';
          deleteBtn.classList.add('th-armed');
          return;
        }
        call('onDeleteReplay', info.id);
      });
      return el('li', { cls: 'th-library-row', attrs: { 'data-id': info.id } },
        el('div', { cls: 'th-library-title', text: info.title }),
        el('div', { cls: 'th-library-meta', text: info.subtitle }),
        el('div', { cls: 'th-row' },
          button('Load', 'load', () => call('onOpenReplay', info.id)),
          button('Export .ehrep', 'export', () => call('onExportReplay', info.id)),
          nameInput,
          button('Rename', 'rename', () => {
            const name = String(nameInput.value ?? '').trim().slice(0, NAME_MAX);
            if (name && name !== info.title) call('onRenameReplay', info.id, name);
          }),
          deleteBtn));
    }));
  }

  update();
  renderLibrary([]);
  return {
    root,
    update,
    /** No replay loaded: as it was when new. */
    clear: () => update(EMPTY),
    renderLibrary,
    importText,
    importFile,
    showImportError,
    setVisible: on => { root.hidden = !on; },
  };
}

// ---- Tutorial checklist ----------------------------------------------------

/** The five-step checklist. Feed update() each evaluateTutorial result. */
export function createTutorialUI({ container, callbacks = {} } = {}) {
  const { el, button, call } = kit(container, callbacks);
  const fill = el('div', { cls: 'th-progress-fill' });
  const bar = el('div', {
    cls: 'th-progress',
    attrs: { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Tutorial progress' },
  }, fill);
  const counter = el('span', { cls: 'th-count' });
  const rows = new Map();
  const list = el('ol', { cls: 'th-steps' }, TUTORIAL_STEPS.map(step => {
    const badge = el('span', { cls: 'th-badge' });
    const node = el('li', { cls: 'th-step', attrs: { 'data-step': step.id } },
      badge,
      el('span', { cls: 'th-step-title', text: step.title }),
      el('span', { cls: 'th-step-objective', text: step.objective }));
    rows.set(step.id, { node, badge, status: null });
    return node;
  }));
  const title = el('h3', { cls: 'th-objective-title' });
  const objective = el('p', { cls: 'th-objective' });
  const hint = el('p', { cls: 'th-hint' });
  const stepFill = el('div', { cls: 'th-progress-fill' });
  const stepBar = el('div', { cls: 'th-progress th-progress-step', attrs: { 'aria-hidden': 'true' } }, stepFill);
  const banner = el('div', { cls: 'th-banner th-ok', attrs: { role: 'status' }, text: 'Tutorial complete! You are ready for a real match.' });
  const skipBtn = button('Skip', 'skip', () => call('onSkip'));
  const root = el('section', { cls: 'th-tutorial', attrs: { 'aria-label': 'Tutorial' } },
    el('header', { cls: 'th-head' }, el('h2', { text: 'Tutorial' }), counter),
    bar,
    list,
    el('div', { cls: 'th-objective-box' }, title, objective, hint, stepBar),
    banner,
    el('div', { cls: 'th-row' },
      button('Restart', 'restart', () => call('onRestart')),
      skipBtn,
      button('Close', 'close', () => call('onClose'))));
  container.appendChild(root);

  function update(evalResult) {
    const vm = tutorialViewModel(evalResult);
    fill.style.width = `${vm.pct}%`;
    bar.setAttribute('aria-valuenow', String(vm.pct));
    counter.textContent = vm.progressText;
    for (const item of vm.items) {
      const row = rows.get(item.id);
      if (!row) continue;
      if (row.status) row.node.classList.remove(`th-${row.status}`);
      row.node.classList.add(`th-${item.status}`);
      row.status = item.status;
      row.badge.textContent = item.badge;
      if (item.status === 'active') row.node.setAttribute('aria-current', 'step');
      else row.node.setAttribute('aria-current', 'false');
    }
    title.textContent = vm.title;
    objective.textContent = vm.objective;
    hint.textContent = vm.hint;
    hint.hidden = !vm.hint;
    stepFill.style.width = `${vm.stepPct}%`;
    stepBar.hidden = vm.done;
    banner.hidden = !vm.done;
    skipBtn.hidden = vm.done;
    return vm;
  }

  update(null);
  return { root, update, setVisible: on => { root.hidden = !on; } };
}

// ---- Challenge browser -----------------------------------------------------

/** Tutorial, Sandbox and the challenges, with medals from a scenario store; a second tab holds the forge (forge-ui.js). */
export function createScenariosUI({ container, store = null, callbacks = {} } = {}) {
  const { el, button, call, select, field } = kit(container, callbacks);
  let current = store;
  const counter = el('span', { cls: 'th-medal-count', attrs: { 'data-act': 'medal-count' } });
  const mapSel = select('sandbox-map', MAP_IDS.map(id => [id, MAPS[id].name]), MAP_IDS[0], 'Sandbox map');
  const heroSel = select('sandbox-hero',
    ALL_HERO_IDS.map(id => [id, `${HEROES[id].name} · ${HEROES[id].role}`]), ALL_HERO_IDS[0], 'Sandbox hero');
  const tutorialCard = el('article', { cls: 'th-card th-card-tutorial' },
    el('h3', { text: 'Tutorial' }),
    el('p', { text: `${TUTORIAL_STEPS.length} guided steps: ${TUTORIAL_STEPS.map(s => s.title).join(', ')}.` }),
    button('Start tutorial', 'launch-tutorial', () => call('onLaunchTutorial')));
  const sandboxCard = el('article', { cls: 'th-card th-card-sandbox' },
    el('h3', { text: 'Sandbox' }),
    el('p', { text: 'A solo practice arena with a command drawer: spawn anything, skip nights, grant Relics.' }),
    field('Map', mapSel),
    field('Hero', heroSel),
    button('Open sandbox', 'launch-sandbox', () => {
      const map = MAP_IDS.includes(mapSel.value) ? mapSel.value : MAP_IDS[0];
      const hero = ALL_HERO_IDS.includes(heroSel.value) ? heroSel.value : ALL_HERO_IDS[0];
      call('onLaunchSandbox', { map, hero });
    }));
  const grid = el('div', { cls: 'th-card-grid' });
  const official = el('div', { cls: 'th-scenarios', attrs: { role: 'tabpanel' } },
    el('div', { cls: 'th-card-grid' }, tutorialCard, sandboxCard),
    grid);
  const forgeBox = el('div', { attrs: { role: 'tabpanel' } });
  const tab = (text, name) => el('button', { type: 'button', cls: 'tab', text, attrs: { role: 'tab', 'data-act': `tab-${name}` }, on: { click: () => showTab(name) } });
  const tabs = { official: tab('Official', 'official'), forge: tab('Make your own', 'forge') };
  function showTab(name) {
    official.hidden = name !== 'official';
    forgeBox.hidden = name !== 'forge';
    for (const [id, node] of Object.entries(tabs)) node.setAttribute('aria-selected', String(id === name));
  }
  showTab('official');
  const root = el('section', { cls: 'th-scenarios', attrs: { 'aria-label': 'Challenges' } },
    el('header', { cls: 'th-head' },
      el('h2', { text: 'Challenges' }),
      counter,
      button('Close', 'close', () => call('onClose'))),
    el('div', { cls: 'tabs', attrs: { role: 'tablist' } }, tabs.official, tabs.forge),
    official,
    forgeBox);
  container.appendChild(root);

  function card(c) {
    return el('article', { cls: `th-card th-scenario th-medal-${c.medal}`, attrs: { 'data-id': c.id } },
      el('header', { cls: 'th-card-head' },
        el('h3', { text: c.name }),
        el('span', { cls: `th-diff th-diff-${c.diff}`, text: c.diffLabel }),
        el('span', { cls: 'th-role', text: c.roleName })),
      el('p', { cls: 'th-desc', text: c.desc }),
      el('ul', { cls: 'th-rules' }, c.rules.map(rule => el('li', { text: rule }))),
      el('ul', { cls: 'th-targets' }, c.targets.map(t =>
        el('li', { cls: `th-target th-target-${t.tier}${t.earned ? ' th-earned' : ''}`, text: t.text }))),
      el('div', { cls: 'th-row' },
        el('span', { cls: `th-medal-badge th-medal-${c.medal}`, attrs: { 'data-act': 'medal' }, text: c.medalLabel }),
        el('span', { cls: 'th-record', text: `${c.attemptsText} · ${c.bestText}` })),
      button('Launch', 'launch', () => call('onLaunch', c.id), { 'data-id': c.id }));
  }

  function refresh(nextStore = current) {
    current = nextStore;
    const cards = scenarioCardList(current);
    const tally = medalTally(cards);
    counter.textContent = `Medals ${tally.text}`;
    grid.replaceChildren(...cards.map(card));
    return { cards, tally };
  }

  refresh();
  return { root, refresh, forgeBox, showTab, setVisible: on => { root.hidden = !on; } };
}

// ---- Sandbox drawer --------------------------------------------------------

/**
 * The solo Sandbox's command drawer. Hidden unless setVisible(true) (pass
 * state.sandbox === true). Every order goes through validateSandboxArgs and
 * reaches onCommand(cmd) only when valid; show the server's answer with
 * setStatus(result).
 */
export function createSandboxUI({ container, callbacks = {} } = {}) {
  const { el, button, call, select, field, pressed } = kit(container, callbacks);
  const specs = new Map(SANDBOX_COMMANDS.map(spec => [spec.id, spec]));
  const label = id => specs.get(id)?.label ?? id;
  const defaults = id => specs.get(id)?.params ?? {};
  let lastLabel = 'Command';
  let collapsed = false;

  const status = el('p', { cls: 'th-status', attrs: { role: 'status', 'aria-live': 'polite', 'data-act': 'status' } });

  function setStatus(result, text) {
    const ok = !!result?.ok;
    status.textContent = typeof text === 'string' ? text : sandboxResultText(result, lastLabel);
    status.classList.toggle('th-ok', ok);
    status.classList.toggle('th-error', !ok);
  }

  function send(id, args = {}) {
    lastLabel = label(id);
    const checked = validateSandboxArgs(id, args);
    if (!checked.ok) {
      setStatus(checked);
      return checked;
    }
    status.textContent = `${lastLabel}…`;
    status.classList.remove('th-ok', 'th-error');
    call('onCommand', checked.cmd);
    return checked;
  }

  const order = (id, args) => button(label(id), id, () => send(id, typeof args === 'function' ? args() : args));
  const number = (act, value, min, max, aria) => {
    const node = el('input', { type: 'number', cls: 'th-number', attrs: { 'data-act': act, 'aria-label': aria } });
    node.min = String(min);
    node.max = String(max);
    node.step = '1';
    node.value = String(value);
    return node;
  };

  const scrapBtn = order('infinite_scrap', () => ({ enabled: scrapBtn.getAttribute('aria-pressed') !== 'true' }));
  const godBtn = order('toggle_godmode', () => ({ enabled: godBtn.getAttribute('aria-pressed') !== 'true' }));
  pressed(scrapBtn, false);
  pressed(godBtn, false);
  const waveInput = number('wave-input', defaults('jump_wave').wave ?? 1, 1, 999, 'Wave number');
  const eclipseSel = select('eclipse-select',
    [['none', 'No Eclipse'], ...ECLIPSE_IDS.map(id => [id, ECLIPSES[id].name])], 'none', 'Eclipse');
  const enemySel = select('enemy-select',
    REGULAR_ENEMY_IDS.map(id => [id, ENEMIES[id].name]), defaults('spawn_enemy').type ?? REGULAR_ENEMY_IDS[0], 'Enemy type');
  const countInput = number('enemy-count', defaults('spawn_enemy').count ?? 1, 1, 32, 'Enemy count');
  const bossSel = select('boss-select',
    BOSS_IDS.map(id => [id, ENEMIES[id].name]), defaults('spawn_boss').type ?? BOSS_IDS[0], 'Boss');
  const relicSel = select('relic-select',
    RELIC_IDS.map(id => [id, RELICS[id].name]), defaults('grant_relic').relic ?? RELIC_IDS[0], 'Relic');

  const controls = {
    infinite_scrap: scrapBtn,
    heal_all: order('heal_all'),
    toggle_day_night: order('toggle_day_night'),
    jump_wave: el('div', { cls: 'th-row' }, field('Wave', waveInput), order('jump_wave', () => ({ wave: waveInput.value }))),
    set_eclipse: el('div', { cls: 'th-row' }, eclipseSel, order('set_eclipse', () => ({ eclipse: eclipseSel.value }))),
    spawn_enemy: el('div', { cls: 'th-row' }, enemySel, field('Count', countInput),
      order('spawn_enemy', () => ({ type: enemySel.value, count: countInput.value }))),
    spawn_boss: el('div', { cls: 'th-row' }, bossSel, order('spawn_boss', () => ({ type: bossSel.value }))),
    spawn_dummy: order('spawn_dummy'),
    clear_enemies: order('clear_enemies'),
    spawn_core: order('spawn_core'),
    spawn_shrine: order('spawn_shrine'),
    spawn_convoy: order('spawn_convoy'),
    grant_relic: el('div', { cls: 'th-row' }, relicSel, order('grant_relic', () => ({ relic: relicSel.value }))),
    toggle_godmode: godBtn,
    reset_cooldowns: order('reset_cooldowns'),
  };

  const body = el('div', { cls: 'th-drawer-body' },
    groupSandboxCommands().map(group =>
      el('section', { cls: `th-group th-group-${group.id}`, attrs: { 'data-group': group.id } },
        el('h3', { text: group.title }),
        group.commands.map(spec => controls[spec.id]))),
    status);
  const collapseBtn = button('Hide', 'collapse', () => {
    setCollapsed(!collapsed);
    call('onToggleCollapse', collapsed);
  }, { 'aria-expanded': 'true' });
  const root = el('aside', { cls: 'th-sandbox', attrs: { 'aria-label': 'Sandbox commands' } },
    el('header', { cls: 'th-head' },
      el('h2', { text: 'Sandbox' }),
      collapseBtn,
      button('Reset arena', 'reset-arena', () => call('onResetArena')),
      button('Exit', 'exit', () => call('onExit'))),
    body);
  root.hidden = true;
  container.appendChild(root);

  function setCollapsed(on) {
    collapsed = !!on;
    body.hidden = collapsed;
    collapseBtn.textContent = collapsed ? 'Show' : 'Hide';
    collapseBtn.setAttribute('aria-expanded', String(!collapsed));
  }

  // Strict: only a literal true shows the drawer, never a truthy stand-in.
  function setVisible(isSandbox) {
    root.hidden = isSandbox !== true;
  }

  /** Follow a snapshot: visibility and the two toggles' pressed state. */
  function sync(state, slot) {
    setVisible(state?.sandbox === true);
    const hero = Number.isInteger(slot) ? state?.heroes?.[slot] : null;
    const team = hero ? state?.teams?.[hero.team] : null;
    pressed(scrapBtn, team?.infiniteScrap === true);
    pressed(godBtn, hero?.godmode === true);
  }

  return { root, send, setStatus, setVisible, setCollapsed, sync };
}
