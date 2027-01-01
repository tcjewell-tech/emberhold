// Act VI, 263 D.: a town under the sea, the high air, the bottom of a stair, and the last night. Day 39 to the First Thaw.
// Everything a mission must remember is in ctx.vars, so a checkpoint and a replay bring it back. Everything said is in
// campaign-lore-act6.js. A bot's directive is also asked by the client, on a snapshot with no ctx.vars: it reads only what
// is public (the phase, its beacons and objectives, the heroes).

import { registerMissionPack, PLACES } from './campaign.js';
import { getDialogue } from './campaign-lore.js';
import * as sim from './sim.js'; // the two files import each other: read it only inside a function

const ANVIL = 0, DART = 1, PATCH = 2, COG = 3, FORGE = 4;
const CELL = 40; // sim.js's own, which cannot be read while this file loads
const LATER = 3600; // seconds: a rising put off by this much never comes, and until it does it is not dawn

// ---------------------------------------------------------------- the kit

const voice = missionId => trigger => getDialogue(missionId, trigger);

/** True the first time a mission asks for `key`. */
function once(ctx, key) {
  const seen = ctx.vars.once ??= {};
  if (seen[key]) return false;
  seen[key] = true;
  return true;
}

/** Speech of the lore file, said once a mission whichever way it comes up first. */
const tell = (ctx, say, trigger) => { if (once(ctx, `say_${trigger}`)) ctx.say(say(trigger)); };

/** For what is only true while it happens: with others still waiting to speak it is left for the next time, or never said. */
const aside = (ctx, say, trigger) => { if (ctx.rt.queue.length < 2) tell(ctx, say, trigger); };

/** `tell`, in the words that fit what the player told the three captains. Some have no words for no answer. */
const answer = (ctx, say, trigger) => { if (once(ctx, `say_${trigger}`)) ctx.say(say(`${trigger}_${ctx.doctrine ?? 'none'}`)); };

/** Nothing is being said, and nothing is waiting to be. */
const quiet = ctx => !ctx.rt.queue.length && !ctx.c.comms;

/** For a quiet phase: `id` counts the lines said so far, one at a time. Speech skipped is speech heard. */
function hearOut(ctx, id = 'hear') {
  const row = ctx.c.objectives.find(o => o.id === id), left = ctx.rt.queue.length + (ctx.c.comms ? 1 : 0);
  if (row && ctx.clock > 1) ctx.objective(id, { cur: Math.max(row.cur, row.target - left) });
}

const isDone = (ctx, id) => !!ctx.c.objectives.find(o => o.id === id)?.done;

/** Raise a `manual` objective by n. */
function advance(ctx, id, n = 1) {
  const row = ctx.c.objectives.find(o => o.id === id);
  if (row && !row.done) ctx.objective(id, { cur: Math.min(row.target, row.cur + n) });
}

const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const near = (list, at, r) => list.filter(o => gap(o, at) <= r);
const between = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const round = (at, r, turn) => ({ x: Math.round(at.x + r * Math.cos(turn * 2 * Math.PI)), y: Math.round(at.y + r * Math.sin(turn * 2 * Math.PI)) });
const heroOf = (ctx, k) => ctx.s.heroes[ctx.team * 5 + k];
const go = (at, stopAt = 30) => ({ x: at.x, y: at.y, stopAt, transit: true });
/** Every `n` seconds of the phase. */
const every = (ctx, n) => Math.floor(ctx.clock / n) !== Math.floor((ctx.clock - ctx.dt) / n);

/** A marker to stand at. `kind` is for its painter only. */
const marker = (id, at, label, kind = 'stake', more = undefined) => ({ id, x: at.x, y: at.y, label, kind, hold: 2.5, ...more });
const beaconOf = (ctx, id) => ctx.c.beacons?.find(b => b.id === id);
/** One of the phase's own markers, put out when the story comes to it. */
function putOut(ctx, id) {
  const b = ctx.phase.beacons.find(o => o.id === id);
  ctx.c.beacons.push({ id, x: b.x, y: b.y, label: b.label, kind: b.kind, done: false, prog: undefined });
}

/** Works that stand at once round the Rise: [[dx, dy], ...] in cells from the Ember. Cells in use are passed over. */
function raise(ctx, type, cells, tier = 1) {
  const cx = Math.floor(PLACES.rise.x / CELL), cy = Math.floor(PLACES.rise.y / CELL);
  for (const [dx, dy] of cells) {
    if (sim.structAt(ctx.s, cx + dx, cy + dy)) continue;
    const st = ctx.helpers.addStruct(ctx.s, type, ctx.team, cx + dx, cy + dy);
    if (tier === 1) continue;
    st.hp = st.max *= sim.TIER2;
    st.tier = tier;
  }
}

/** What Book II's hold has standing before the player lays a hand on it. */
function works(ctx) {
  raise(ctx, 'turret', [[-3, 3], [3, 3], [0, 5], [-4, -2], [4, -2]], 2);
  raise(ctx, 'frost', [[-2, 4], [2, 4]], 2);
  raise(ctx, 'shield', [[-2, 1], [2, 1]], 2);
  raise(ctx, 'wall', [[-5, 4], [-4, 5], [-3, 6], [3, 6], [4, 5], [5, 4], [-6, 0], [6, 0]], 2);
}

/** Beside a phase's `waves`: `hard` comes on Veteran and the Iron Vow (or on Veteran alone, where it says `only`), `vow` on the Iron Vow alone. */
const HARD_WAVES = { veteran: ['hard'], iron_vow: ['hard', 'vow'] };
function hardWaves(ctx) {
  const sent = ctx.vars.sent ??= {};
  for (const name of HARD_WAVES[ctx.difficulty.id] ?? []) {
    for (const [i, w] of (ctx.phase[name] ?? []).entries()) {
      const key = `${ctx.phase.id}:${name}:${i}`, n = sent[key] ?? 0, most = w.count ?? (w.every ? Infinity : 1);
      if ((w.only && w.only !== ctx.difficulty.id) || n >= most || ctx.clock < w.at + n * (w.every ?? 0)) continue;
      sent[key] = n + 1;
      ctx.spawnWave(w);
    }
  }
}

/** No dawn, however few of them are left. */
const holdDawn = ctx => ctx.s.spawn.push({ type: 'skitter', team: ctx.team, at: ctx.s.t + LATER, angle: 0 });

/** The night is over for the Tide and not for anybody else: nothing is left, nothing comes, and it does not get light. */
function stillNight(ctx) {
  const { s } = ctx;
  s.enemies = [];
  s.shots = [];
  s.spawn = [];
  holdDawn(ctx);
  s.eclipse = null;
  for (const z of s.zones ?? []) if (z.team < 0) z.ttl = 0;
}

function everybodyUp(ctx) {
  for (let k = 0; k < 5; k++) {
    const h = heroOf(ctx, k);
    if (!h.alive) ctx.helpers.revive(ctx.s, h, true);
    h.hp = h.max;
  }
}

const holdFire = ctx => { for (const st of ctx.s.structs) st.cd = Math.max(st.cd, 1); };

/** A Frost Pylon has no finger to take off a trigger. */
const unhurt = ctx => { for (const e of ctx.s.enemies) if (!(e.shield > 0)) e.hp = e.max; };

/** Nobody in the crew lifts a hand. */
const hush = ctx => { for (let k = 0; k < 5; k++) { const h = heroOf(ctx, k); Object.assign(h, { fireCd: 0.5, qCd: Math.max(h.qCd, 0.5), ult: Math.min(h.ult, 99) }); } };

/**
 * One of the Tide that goes without being killed. A browser shows the last health of whatever has gone as the blow that
 * did it, so its health is made a barrier a moment before: the sum stays the same, and nothing is left to show.
 */
function fade(e) {
  if (e.hp <= 0.4) return;
  e.shield = (e.shield ?? 0) + e.hp - 0.4;
  e.hp = 0.4;
}

/** One of the Tide by the id the mission kept, while it stands. */
const kept = (ctx, key) => ctx.s.enemies.find(e => e.id === ctx.vars[key] && !e.dead);

/** What every mission has somebody say: the first of the Tide put down, and the first of the crew. */
function everyMission(ctx, say, e) {
  if (e.on === 'kill') aside(ctx, say, 'first_blood');
  if (e.on === 'down' && e.team === ctx.team) aside(ctx, say, 'hero_down');
}

const lastWord = (label, onEnter, more) => ({
  id: 'last_word', label, clock: 'held', objectives: [], emberSafe: true, checkpoint: false, ...more, // held: no next night while they talk
  onStep(ctx) { if (once(ctx, 'last_word')) onEnter(ctx); },
});

const hearth = target => ({ id: 'hearth', kind: 'ember', label: `Keep the Ember above ${target}%`, target });
const holdUntilDawn = { id: 'dawn', kind: 'night', label: 'Hold until dawn', target: 1 };

// ---------------------------------------------------------------- c17_sunk_marches: Day 39 and Night 39

const C17 = voice('c17_sunk_marches');
const HOUSE = { x: 1330, y: 1240 };  // the fourth from the corner
const TOWER = { x: 1800, y: 1220 };
const HOOK = { x: 1800, y: 900 };    // where the crane lets its line down
// The streets from the lowest up, and the second of the phase at which the sea has each.
const STREETS = [
  { id: 'quay', at: { x: 1500, y: 2120 }, name: 'Quay Street', under: 34 },
  { id: 'lock', at: { x: 2100, y: 2120 }, name: 'The lock', under: 52 },
  { id: 'church', at: { x: 2100, y: 1500 }, name: 'Church steps', many: true, under: 72 },
  { id: 'yard', at: { x: 1500, y: 1500 }, name: 'The barge-yard', under: 92 },
];
const COIL_HOLD = 18, WADING = 1 / 3; // seconds to work a coil loose, and how much of that a second is worth under water
const COOLING = 0.032, COOL_EVERY = 8, COOL_FLOOR = 0.5, COIL_HEAT = 0.12; // shares of the Ember: a cutting off its slag burns itself, a spit at a time
const LEANING = { keeper: 7, veteran: 8, iron_vow: 7 }; // the two on the last coil have their heels in. The Iron Vow already gives them a fifth more
const IN_THE_DARK = 0.5; // and nobody gets them below this until there is a light to see them by

const c17 = {
  id: 'c17_sunk_marches',
  bonus: [
    hearth(45),
    { id: 'dry', kind: 'manual', label: 'Take all four coils before the sea does', target: 4 },
    { id: 'candle', kind: 'manual', label: 'At high water, leave a candle in the window', target: 1 },
  ],
  phases: [
    {
      id: 'candle_quay',
      label: 'Low water at Candle Quay',
      clock: 'held',
      cutscene: { id: 'sunk_marches', at: HOUSE, title: 'The Sunk Marches', subtitle: 'The sea has gone thin. Under it, quite clear and grey, there is a street.', speaker: 'narrator', ttl: 7 },
      say: C17('start'),
      objectives: [
        { id: 'house', kind: 'beacon', label: 'Go up to the house, fourth from the corner', target: 1 },
        { id: 'hear', kind: 'manual', label: 'Let Forge look out of the window', target: 6 },
      ],
      beacons: [marker('house', HOUSE, 'Fourth from the corner')],
      onStep: ctx => { if (once(ctx, 'house_seen') || !isDone(ctx, 'house')) return; tell(ctx, C17, 'house'); answer(ctx, C17, 'side'); hearOut(ctx); },
    },

    // The sea comes back for the town one street at a time, and it starts at the bottom.
    {
      id: 'coils',
      label: 'The tide has turned',
      clock: 'held',
      say: C17('phase_1'),
      objectives: [{ id: 'coils', kind: 'beacon', label: 'Work four coils loose', target: 4 }],
      beacons: STREETS.map(o => marker(o.id, o.at, o.name, 'coil', { hold: COIL_HOLD })),
      onStep: theTideTurns,
    },

    {
      id: 'tower',
      label: 'The last coil is going the wrong way',
      begin: 'night',
      surges: { count: 1, every: 26 },
      say: [...C17('boss_arrival'), ...C17('phase_2')],
      objectives: [
        { id: 'lamp', kind: 'beacon', label: 'Put the lamp back in the tower', target: 1 },
        { id: 'ropes', kind: 'manual', label: 'Get two Mire-Draggers off the coil', target: 2 },
      ],
      beacons: [marker('tower', TOWER, 'The empty tower', 'lamp', { hold: 14 })],
      hard: [{ at: 14, only: 'veteran', types: { skitter: 5, spitter: 1 }, near: 'hold', radius: 430 }], // three are away at the tower: on the Iron Vow the night alone is enough
      onStep: twoOnTheRope,
    },

    {
      id: 'high_water',
      label: 'High water',
      clock: 'held', // after the dawn it waits for the coils, not for Night 40
      say: C17('phase_3'),
      objectives: [{ id: 'lift', kind: 'manual', label: 'Stand under the hook and see four coils aboard', target: 4 }, holdUntilDawn],
      beacons: [marker('hook', HOOK, 'The hook', 'coil', { hold: Infinity }), marker('candle', HOUSE, 'The top window', 'lamp', { hold: 3 })],
      waves: [{ at: 5, every: 13, count: 5, types: { skitter: 6, spitter: 1, tetherer: 1 }, near: 'hold', radius: 430 }],
      onStep: upSheGoes,
    },

    lastWord('Somebody might want the ferry', ctx => ctx.say(C17('away'))),
  ],

  triggers: [{ on: 'ember', at: 35, say: C17('ember_low') }],

  hooks: {
    onStart(ctx) {
      works(ctx);
      ctx.s.coreSpawned = ctx.s.shrineSpawned = true;
    },
    onPhase(ctx, { phase, entering }) {
      if (!entering || phase.id !== 'tower') return;
      ctx.vars.leaning = [{ x: 1440, y: 1330 }, { x: 1560, y: 1390 }].map(at => {
        const e = ctx.helpers.spawnEnemy(ctx.s, 'tetherer', ctx.team, at.x, at.y), more = LEANING[ctx.difficulty.id];
        return Object.assign(e, { hp: e.hp * more, max: e.max * more }).id;
      });
    },
    onStep: hardWaves,
    onEvent(ctx, e) {
      everyMission(ctx, C17, e);
      if (e.on === 'beacon' && ctx.phase.id === 'coils') coilLoose(ctx, STREETS.findIndex(o => o.id === e.id));
      if (e.on === 'beacon' && e.id === 'tower') tell(ctx, C17, 'lamp_lit');
      if (e.on === 'beacon' && e.id === 'candle') {
        ctx.objective('candle', { cur: 1 });
        tell(ctx, C17, 'candle');
      }
      if (e.on === 'kill' && ctx.vars.leaning?.includes(e.id)) advance(ctx, 'ropes');
      if (e.on === 'kill' && isDone(ctx, 'ropes')) tell(ctx, C17, 'ropes_off');
    },
    directive(ctx, hero) {
      const k = hero.i % 5, { phase } = ctx;
      if (phase.id === 'candle_quay') return go(round(HOUSE, 50, k / 5));
      if (phase.id === 'coils') { // three to the street the sea wants next, two to the one after
        const left = STREETS.filter(o => !beaconOf(ctx, o.id)?.done);
        return left.length ? go(round((k === COG || k === FORGE) && left[1] ? left[1].at : left[0].at, 40, k / 5)) : null;
      }
      if (phase.id === 'tower') {
        if (k === COG || k === PATCH) return null; // somebody stays by the fire
        if (!isDone(ctx, 'lamp') && k !== ANVIL && k !== DART) return go(round(TOWER, 45, k / 5));
        return isDone(ctx, 'ropes') ? null : go(round({ x: 1500, y: 1360 }, 130, k / 5 - 0.35));
      }
      return phase.id === 'high_water' && !isDone(ctx, 'lift') && (k === FORGE || k === ANVIL) ? go(round(HOOK, 40, k / 5)) : null;
    },
  },
};

/** The sea has a street from its hour on: whoever is in it is slow and wet, and a coil takes three times as long. */
function theTideTurns(ctx) {
  const { s, vars, clock, ember, helpers } = ctx, was = vars.was ??= {};
  if (every(ctx, COOL_EVERY)) ember.hp = Math.max(Math.min(ember.hp, ember.max * COOL_FLOOR), ember.hp - ember.max * COOLING);
  for (const o of STREETS) {
    const b = beaconOf(ctx, o.id);
    if (clock >= o.under) {
      if (!b.done && b.prog > (was[o.id] ?? 0)) b.prog = (was[o.id] ?? 0) + (b.prog - (was[o.id] ?? 0)) * WADING;
      if (every(ctx, 3) || once(ctx, `under_${o.id}`)) helpers.addFx(s, 'tide_surge', o.at.x, o.at.y, 170, -1).ttl = 1.5;
      for (const h of near(ctx.heroes(), o.at, 170)) h.soaked = Math.max(h.soaked ?? 0, 0.5);
      if (!b.done) b.label = `${o.name}: under`;
    }
    was[o.id] = b.prog ?? 0;
  }
  const next = STREETS.find(o => clock < o.under && !beaconOf(ctx, o.id).done);
  ctx.objective('coils', { label: next ? `Work four coils loose. ${next.name} ${next.many ? 'go' : 'goes'} under in ${Math.ceil(next.under - clock)} s` : 'Work the last of the coils loose' });
  if (clock >= STREETS[0].under) aside(ctx, C17, 'street_under');
  if (clock > 30) theBell(ctx);
  if (vars.bell !== undefined && clock > vars.bell + 5 && every(ctx, 11)) {
    ctx.spawnWave({ types: { skitter: ctx.difficulty.id === 'keeper' ? 4 : 6, spitter: 1 }, near: 'team', radius: 330 });
  }
}

/** It rings once. Nobody goes down to look. After it, what the sea left in the gutters gets up. */
function theBell(ctx) {
  if (!once(ctx, 'bell')) return;
  ctx.vars.bell = ctx.clock;
  ctx.helpers.addFx(ctx.s, 'ring', HOUSE.x, HOUSE.y, 700, -1);
  ctx.cutscene({ id: 'c17_bell', at: HOUSE, title: 'The ferry bell', subtitle: 'It is slow and deep, and it has water in it. There has not been a ferry for a hundred and twenty years.', speaker: 'forge', ttl: 5 });
  tell(ctx, C17, 'bell');
}

function coilLoose(ctx, i) {
  const { ember, clock } = ctx;
  ember.hp = Math.min(ember.max, ember.hp + ember.max * COIL_HEAT);
  tell(ctx, C17, 'first_coil');
  if (clock < STREETS[i].under) advance(ctx, 'dry');
  if (isDone(ctx, 'dry')) tell(ctx, C17, 'secondary_done');
  if (ctx.c.beacons.filter(b => b.done).length >= 2) theBell(ctx);
}

/** Two of them, low and wide, leaning back on their heels as the rowers do. */
function twoOnTheRope(ctx) {
  for (const e of ctx.s.enemies) {
    if (!ctx.vars.leaning.includes(e.id)) continue;
    e.root = 0.3;
    if (!isDone(ctx, 'lamp')) e.hp = Math.max(e.hp, e.max * IN_THE_DARK);
  }
  theLight(ctx, isDone(ctx, 'lamp'));
}

/** On and off, over the black water. Where it goes round nothing stands up. */
function theLight(ctx, lit) {
  const { s, helpers } = ctx;
  if (!lit || !every(ctx, 5)) return;
  helpers.addFx(s, 'ring', TOWER.x, TOWER.y, 460, ctx.team);
  for (const e of near(s.enemies, TOWER, 460)) {
    e.stun = Math.max(e.stun, 1.3);
    helpers.hurtEnemy(s, e, 30, ctx.team, -1);
  }
}

/** A coil goes up while somebody is under the hook and nothing has hold of the line. */
function upSheGoes(ctx) {
  const { s, vars, clock, dt } = ctx, hook = beaconOf(ctx, 'hook');
  theLight(ctx, true);
  if (s.phase === 'day') ctx.objective('dawn', { done: true });
  if (clock > 26) answer(ctx, C17, 'gutter');
  if (hook.done) return;
  if (near(ctx.heroes(), HOOK, 110).length && !near(s.enemies, HOOK, 90).length) vars.lifted = (vars.lifted ?? 0) + dt / 13;
  const up = vars.lifted ?? 0;
  hook.prog = up % 1;
  const lift = ctx.c.objectives.find(o => o.id === 'lift');
  if (Math.floor(up) > lift.cur) { // aboard, and burning: the cutting has its back to it
    ctx.ember.hp = Math.min(ctx.ember.max, ctx.ember.hp + ctx.ember.max * COIL_HEAT);
    ctx.objective('lift', { cur: Math.floor(up) });
  }
  if (up < 4) return;
  hook.done = true;
  hook.prog = undefined;
  tell(ctx, C17, 'six');
}

// ---------------------------------------------------------------- c18_unburnt_band: Night 44

const C18 = voice('c18_unburnt_band');
const ROPES = Array.from({ length: 6 }, (_, n) => ({ id: `rope_${n + 1}`, at: round(PLACES.rise, 330, n / 6 + 1 / 12) }));
const CRATES = Array.from({ length: 3 }, (_, n) => ({ id: `crate_${n + 1}`, at: round(PLACES.rise, 200, n / 3 + 0.25) }));
const COILS = [{ id: 'coil_1', at: round(PLACES.rise, 175, 0.08) }, { id: 'coil_2', at: round(PLACES.rise, 175, 0.42) }];
const NINE = Array.from({ length: 9 }, (_, n) => ({ id: `fast_${n + 1}`, at: round(PLACES.rise, n % 2 ? 210 : 290, n / 9) }));
const START_AT = 22, CEILING = 100;       // fathoms
const LIFT = 0.7, DRAG = 0.5, STALL = 0.35; // fathoms a second: the barge, each rope on it, and all forty at once
const CRATE_LIFT = 4, CRATE_COST = 40, COIL_LIFT = 18, COIL_COST = 0.15;
const ROPE_EVERY = { keeper: 7, veteran: 6, iron_vow: 5 };

const c18 = {
  id: 'c18_unburnt_band',
  bonus: [
    hearth(40),
    { id: 'kept', kind: 'manual', label: 'Throw neither coil over the side', target: 1 },
    { id: 'lines', kind: 'manual', label: 'Get 15 ropes off the rail', target: 15 },
  ],
  phases: [
    {
      id: 'cast_off',
      label: 'Let go of the three posts',
      clock: 'held',
      cutscene: { id: 'barge_deck', at: 'rise', title: 'The Unburnt Band', subtitle: 'Sunset. Eight living people, and a fire the size of a pear.', speaker: 'narrator', ttl: 7 },
      say: C18('start'),
      objectives: [
        { id: 'posts', kind: 'beacon', label: 'Cast off three lines', target: 3 },
        { id: 'works', kind: 'build', label: 'Have 20 works on the deck', target: 20 },
        { id: 'hear', kind: 'manual', label: 'Hear what is coming with you', target: 4 },
      ],
      beacons: [0, 1, 2].map(n => marker(`post_${n + 1}`, round(PLACES.rise, 300, n / 3 + 0.08), 'A mooring line', 'pylon')),
      onStep: ctx => { if (isDone(ctx, 'posts')) { answer(ctx, C18, 'stores'); hearOut(ctx); } if (ctx.clock > 100) ctx.objective('works', { done: true }); },
    },

    // Every rope on the hull is a weight. Shooting whatever holds it only makes room for the next.
    {
      id: 'climb',
      label: 'The climb',
      begin: 'night',
      surges: { count: 1, every: 40 },
      objectives: [{ id: 'height', kind: 'manual', label: 'Climb to a hundred fathoms', target: CEILING }],
      beacons: [
        ...ROPES.map(o => marker(o.id, o.at, 'The rail', 'stake', { hold: 1.6 })),
        ...CRATES.map(o => marker(o.id, o.at, `Over the side: ${CRATE_COST} Scrap`, 'crate', { r: 60, hold: 2 })),
        ...COILS.map(o => marker(o.id, o.at, 'A coil. It is warm', 'coil', { r: 45, hold: 4 })),
      ],
      waves: [{ at: 12, every: 15, types: { skitter: 6, spitter: 1 }, near: 'hold', radius: 430 }],
      hard: [{ at: 18, every: 20, types: { skitter: 4, breaker: 1 }, near: 'hold', radius: 430 }],
      onStep: theClimb,
    },

    // "What are you pulling for?" The whole of the ground has hold of them, so they give it something to hold.
    {
      id: 'pay_out',
      label: 'Pay out',
      say: C18('phase_2'),
      objectives: [{ id: 'fast', kind: 'beacon', label: 'Make their ropes fast to nine crates', target: 9 }],
      beacons: NINE.map(o => marker(o.id, o.at, 'Tie it on', 'crate', { r: 75, hold: 9 })),
      waves: [{ at: 4, every: 10, types: { tetherer: 2, skitter: 5 }, near: 'hold', radius: 420 }],
      hard: [{ at: 9, every: 12, types: { skitter: 4, breaker: 1 }, near: 'hold', radius: 420 }],
      onStep: payOut,
    },

    {
      id: 'above',
      label: 'Out of the top of the cloud',
      emberSafe: true,
      objectives: [
        { id: 'rail', kind: 'beacon', label: 'Look over the rail', target: 1 },
        { id: 'hear', kind: 'manual', label: 'Sit with the old man a while', target: 9 },
      ],
      beacons: [marker('rail', round(PLACES.rise, 260, 0.2), 'The rail')],
      onStep(ctx) {
        if (!ctx.vars.once.say_phase_3) { // the last of the noise goes down with the crates
          if (!quiet(ctx)) return;
          ctx.cutscene({ id: 'unburnt_band', at: 'rise', title: 'Above the Cloud', subtitle: 'There are the stars. Along the bottom of the black, a long way off, there is a dull red line.', speaker: 'corin', ttl: 8 });
          tell(ctx, C18, 'phase_3');
          if (isDone(ctx, 'kept')) tell(ctx, C18, 'secondary_done');
        }
        if (!isDone(ctx, 'rail') || !quiet(ctx) && !ctx.vars.once.say_rail) return;
        tell(ctx, C18, 'rail');
        answer(ctx, C18, 'below');
        tell(ctx, C18, 'thats_us');
        hearOut(ctx);
      },
    },

    lastWord('Somebody has hold of your foot', ctx => ctx.say(C18('patch_comes'))),
  ],

  triggers: [{ on: 'ember', at: 35, say: C18('ember_low') }],

  hooks: {
    onStart(ctx) {
      works(ctx);
      ctx.s.coreSpawned = ctx.s.shrineSpawned = true;
      ctx.objective('kept', { cur: 1 });
    },
    onPhase(ctx, { phase, entering }) {
      const { s, vars } = ctx;
      if (entering && phase.id === 'climb') {
        tell(ctx, C18, 'cast_off');
        tell(ctx, C18, 'phase_1');
        vars.height = START_AT;
        holdDawn(ctx);
        vars.roped = {};
        for (const o of ROPES) beaconOf(ctx, o.id).done = true; // nothing on them yet
      }
      if (!entering && phase.id === 'pay_out') theDrop(ctx);
      if (entering && phase.id === 'above') {
        stillNight(ctx);
        everybodyUp(ctx);
        ctx.ember.hp = Math.max(ctx.ember.hp, s.teams[ctx.team].ember.max * 0.5);
      }
    },
    onStep: hardWaves,
    onEvent(ctx, e) {
      everyMission(ctx, C18, e);
      if (e.on !== 'beacon' || ctx.phase.id !== 'climb') return;
      if (ROPES.some(o => o.id === e.id)) ropeOff(ctx, e.id);
      else overTheSide(ctx, e.id);
    },
    directive(ctx, hero) {
      const k = hero.i % 5, { phase, s } = ctx, dark = (ctx.c.beacons ?? []).filter(b => !b.done);
      if (phase.id === 'climb') {
        if (k === COG) { // two crates' worth is kept back for the works
          const crate = s.teams[hero.team].scrap >= CRATE_COST * 3 && dark.find(b => b.kind === 'crate');
          return go(crate ?? round(PLACES.rise, 250, 0.45), 20);
        }
        const on = dark.filter(b => b.kind === 'stake'), at = on[k % on.length];
        return go(at && k !== FORGE ? at : round(PLACES.rise, 250, k / 5 + 0.25), 40);
      }
      if (phase.id === 'pay_out') return dark.length ? go(dark[k * 2 % dark.length], 25) : null;
      if (phase.id === 'above') return go(k === DART && dark.length ? dark[0] : round(PLACES.rise, 150, k / 5 + 0.2));
      return undefined; // the posts are what the engine sends them to
    },
  },
};

/** Up by itself, down by the rope. */
function theClimb(ctx) {
  const { s, vars, clock, dt, ember, helpers } = ctx, team = ctx.team;
  const on = ROPES.filter(o => !beaconOf(ctx, o.id).done);
  vars.height = Math.min(CEILING, vars.height + (LIFT - DRAG * on.length) * dt);
  ctx.objective('height', { cur: vars.height, label: on.length ? `Climb to a hundred fathoms. Ropes on the hull: ${on.length}` : 'Climb to a hundred fathoms' });
  if (vars.height <= 0) return ctx.fail('They had the barge down');
  if (vars.height < START_AT - 6) aside(ctx, C18, 'sinking');

  // Whoever is on a rope stands at the foot of it with its heels in. If it is shot, another has the rope by and by.
  for (const o of on) {
    const id = vars.roped[o.id], e = s.enemies.find(v => v.id === id && !v.dead);
    if (e) e.root = 0.3;
    else if (every(ctx, 6)) vars.roped[o.id] = helpers.spawnEnemy(s, 'tetherer', team, ...foot(o)).id;
  }
  if (clock > 4 && every(ctx, ROPE_EVERY[ctx.difficulty.id])) {
    const free = ROPES.filter(o => beaconOf(ctx, o.id).done), o = free[Math.floor(ctx.random() * free.length)];
    if (o) {
      Object.assign(beaconOf(ctx, o.id), { done: false, prog: undefined, label: 'A wet grey rope' });
      vars.roped[o.id] = helpers.spawnEnemy(s, 'tetherer', team, ...foot(o)).id;
      helpers.addFx(s, 'ring', o.at.x, o.at.y, 80, -1);
    }
  }
  for (const o of [...CRATES, ...COILS]) { // one has to mean it: walking past one now and then does not push it over
    const b = beaconOf(ctx, o.id);
    if (b.prog && !near(ctx.heroes(), b, 60).length) b.prog = undefined;
  }
  if (every(ctx, 20)) for (const o of CRATES) Object.assign(beaconOf(ctx, o.id), { done: false, prog: undefined }); // a crane swings over
  if (clock > 26) tell(ctx, C18, 'shroud');
  if (clock > 44 && once(ctx, 'lights')) {
    helpers.addFx(s, 'unity', ember.x, ember.y, 200, team);
    tell(ctx, C18, 'it_lights');
  }
}

const foot = o => { const at = round(PLACES.rise, 420, (ROPES.indexOf(o)) / 6 + 1 / 12); return [at.x, at.y]; };

function ropeOff(ctx, id) {
  const e = ctx.s.enemies.find(v => v.id === ctx.vars.roped[id] && !v.dead), b = beaconOf(ctx, id);
  if (e) ctx.helpers.hurtEnemy(ctx.s, e, e.hp + (e.shield ?? 0) + 1e6, ctx.team, -1); // it goes down with the rope
  b.label = 'The rail';
  ctx.vars.roped[id] = null;
  advance(ctx, 'lines');
}

/** A crate costs what was in it. A coil costs the fire some of what was keeping it warm. */
function overTheSide(ctx, id) {
  const { s, vars, ember } = ctx, coil = COILS.some(o => o.id === id), b = beaconOf(ctx, id);
  if (!coil && s.teams[ctx.team].scrap < CRATE_COST) return void Object.assign(b, { done: false, prog: undefined }); // empty: it weighs nothing
  vars.height += coil ? COIL_LIFT : CRATE_LIFT;
  ctx.helpers.addFx(s, 'ring', b.x, b.y, 140, ctx.team);
  if (!coil) ctx.scrap(-CRATE_COST);
  else {
    ember.hp = Math.max(1, ember.hp - ember.max * COIL_COST);
    ctx.objective('kept', { cur: 0, done: false });
  }
  aside(ctx, C18, coil ? 'coil_over' : 'crate_over');
}

function payOut(ctx) {
  const { vars, clock, dt } = ctx;
  if (vars.height === undefined) return;
  vars.height -= STALL * dt;
  ctx.objective('fast', { label: `Make their ropes fast to nine crates. ${Math.max(0, Math.ceil(vars.height))} fathoms, and sinking` });
  if (vars.height <= 0) ctx.fail('They had the barge down');
  if (clock > 10) tell(ctx, C18, 'boss_arrival');
}

/** Nine yellow squares fall open. Down in the dark they are given everything they asked for. */
function theDrop(ctx) {
  for (const b of ctx.c.beacons) ctx.helpers.addFx(ctx.s, 'ring', b.x, b.y, 160, ctx.team);
  tell(ctx, C18, 'drops');
}

// ---------------------------------------------------------------- c19_ilkas_voice: Day 45 and Night 45

const C19 = voice('c19_ilkas_voice');
const COLD = { x: 1800, y: 1813 };       // the place the roots have not got to
const LIGHT_EDGE = { x: 1800, y: 960 };  // where the last of them come down
const BESIDE = 170, WITH = 27, ALONE = 19; // it walks faster beside somebody
const A_BLOW = 3;                        // health in one tick. A Frost Pylon's chill is less, and is nobody's doing
const HURT_FOR = 5;                      // seconds it stands still when it has been struck
const POSTS = [
  { id: 'horn_green', at: { x: 1540, y: 860 }, label: 'Green boat: Lir' },
  { id: 'horn_amber', at: { x: 1800, y: 1010 }, label: 'Amber boat: Bess' },
  { id: 'horn_blue', at: { x: 2060, y: 860 }, label: 'Blue boat: Rusk' },
];
const ROOTS = [marker('root_1', { x: 1500, y: 1130 }, 'A thread of root', 'root', { hold: 5 }), marker('root_2', { x: 2080, y: 1300 }, 'A thread of root', 'root', { hold: 5 }), marker('root_3', { x: 1760, y: 1540 }, 'The last of the light', 'root', { hold: 5 })];
const HORN_R = 95, NOTE = 4.5;           // seconds of one level note to a ring
const BREATH = 1;                        // seconds a post may stand empty before the note is lost: one falls, another steps up
const MENDS = 3;                         // seconds a ring that a gun broke stays broken
const SHUT = 0.3;                        // the share of it no gun can take while a ring is round it

const c19 = {
  id: 'c19_ilkas_voice',
  eclipse: { id: 'ash_storm', night: 45 },
  bonus: [
    hearth(35),
    { id: 'gentle', kind: 'manual', label: 'Never strike what is only asking', target: 1 },
    { id: 'one_note', kind: 'manual', label: 'Break all three rings on one unbroken note', target: 1 },
  ],
  phases: [
    {
      id: 'stair',
      label: 'The stair under the stone',
      clock: 'held',
      cutscene: { id: 'hearthvein', at: COLD, title: 'The Hearthvein', subtitle: 'The crack in the hearthstone is a stair now. It goes down under the roots of the pear, and it is all glass.', speaker: 'narrator', ttl: 7 },
      say: C19('start'),
      objectives: [
        { id: 'roots', kind: 'beacon', label: 'Bring the roots down to light the way', target: 3 },
        { id: 'hear', kind: 'manual', label: 'Keep your voices down', target: 3 },
      ],
      beacons: ROOTS,
      waves: [{ at: 7, every: 11, count: 3, types: { skitter: 5, spitter: 1 }, near: 'team', radius: 360 }],
      hard: [{ at: 12, every: 12, count: 2, types: { skitter: 4, tetherer: 1 }, near: 'team', radius: 360 }],
      onStep: ctx => { if (ctx.clock > 9) { answer(ctx, C19, 'glass'); if (isDone(ctx, 'roots')) hearOut(ctx); } },
    },

    // It does not fight. All there is to do is not to, and to walk beside it.
    {
      id: 'asks',
      label: 'It has one voice left',
      clock: 'held',
      emberSafe: true,
      objectives: [
        { id: 'hear', kind: 'manual', label: 'Guns down. Hear it out', target: 10 },
        { id: 'walk', kind: 'manual', label: 'Walk beside it into the light', target: 100 },
      ],
      say: [...C19('phase_1'), ...C19('ilka'), ...C19('phase_2')],
      onStep: itAsks,
    },

    {
      id: 'wanting',
      label: 'What is left when it has gone',
      begin: 'night',
      surges: { count: 1, every: 30 },
      say: C19('boss_arrival'),
      objectives: [{ id: 'guns', kind: 'manual', label: 'Break the rings round it', target: 3 }],
      onStep: gunsAtIt,
    },

    {
      id: 'one_each',
      label: 'One to a ring',
      say: C19('phase_3'),
      objectives: [
        { id: 'rings', kind: 'manual', label: 'Hold all three horns, level and together', target: 3 },
        { id: 'star', kind: 'manual', label: 'Shut the Hollow Star', target: 1 },
      ],
      beacons: POSTS.map(o => marker(o.id, o.at, o.label, 'horn', { r: HORN_R, hold: Infinity })),
      waves: [{ at: 6, every: 14, types: { skitter: 6, spitter: 1 }, near: 'hold', radius: 430 }],
      hard: [{ at: 11, every: 18, types: { skitter: 4, breaker: 1 }, near: 'hold', radius: 430 }],
      onStep: level,
    },

    lastWord('Two short and one long', ctx => ctx.say(C19('goodnight'))),
  ],

  triggers: [{ on: 'ember', at: 35, say: C19('ember_low') }],

  hooks: {
    onStart(ctx) {
      works(ctx);
      ctx.s.coreSpawned = ctx.s.shrineSpawned = true;
      ctx.objective('gentle', { cur: 1 });
    },
    onPhase(ctx, { phase, entering }) {
      const { s, vars, helpers } = ctx;
      if (!entering) return;
      if (phase.id === 'stair') ctx.c.beacons = ctx.c.beacons.slice(0, 1); // each is brought down from the one above it
      if (phase.id === 'asks') {
        s.enemies = [];
        s.shots = [];
        everybodyUp(ctx);
        vars.walked = 0;
      }
      if (phase.id === 'wanting') {
        s.spawn = s.spawn.filter(sp => sp.type !== 'hollow_star'); // the night would bring one of its own from the shore
        const star = helpers.spawnEnemy(s, 'hollow_star', ctx.team, LIGHT_EDGE.x, LIGHT_EDGE.y + 190);
        vars.star = star.id;
        vars.torn = [0, 0, 0];
        vars.shut = [false, false, false];
        ctx.cutscene({ id: 'c19_wanting', at: star, title: 'The Hollow Star', subtitle: 'The black ring is still there. There is nothing under it and nothing in it, and it is not stopping.', speaker: 'hollow_star', ttl: 6 });
      }
      if (phase.id === 'one_each') Object.assign(vars, { note: 0, gasp: 0, dropped: false });
      if (phase.id === 'last_word') {
        stillNight(ctx);
        everybodyUp(ctx);
        if (isDone(ctx, 'gentle')) tell(ctx, C19, 'secondary_done');
      }
    },
    onStep: hardWaves,
    onEvent(ctx, e) {
      everyMission(ctx, C19, e);
      if (e.on === 'beacon' && ctx.phase.id === 'stair' && ctx.c.beacons.length < ROOTS.length) putOut(ctx, ROOTS[ctx.c.beacons.length].id);
      if (e.on === 'horn' && e.call === 'level') ctx.vars.carried = ctx.rt.time + 6; // somebody with breath to spare holds the note for whoever has lost theirs
      if (e.on === 'kill' && e.id === ctx.vars.star) ctx.objective('star', { cur: 1 });
    },
    directive(ctx, hero) {
      const k = hero.i % 5, { phase, s } = ctx;
      if (phase.id === 'asks') return go(k % 2 ? { x: 1130, y: 760 + k * 40 } : { x: 2470, y: 760 + k * 40 }, 20); // a bot shoots at whatever it can reach, so it stands where it cannot
      if (phase.id !== 'one_each' || isDone(ctx, 'rings')) return undefined;
      const able = [DART, PATCH, FORGE, COG, ANVIL].map(n => s.heroes[hero.team * 5 + n]).filter(h => h.alive), post = POSTS[able.indexOf(hero)];
      return post ? go(post.at, 40) : undefined;
    },
  },
};

/** It says its piece. Then it comes, at the pace of whoever is beside it, and stands still for a while if it is struck. */
function itAsks(ctx) {
  const { s, vars, clock, dt, helpers } = ctx;
  holdFire(ctx);
  hearOut(ctx);
  if (vars.stepped && quiet(ctx)) ctx.objective('walk', { cur: 100 }); // once it has gone in there is only to let people finish
  if (clock > 7 && once(ctx, 'it_comes')) { // not before the crew has had the time to stand back
    const o = helpers.spawnEnemy(s, 'sovereign', ctx.team, COLD.x, COLD.y);
    o.dummy = true; // the sim leaves it alone: it neither steps nor bursts. This walks it
    vars.it = o.id;
    helpers.addFx(s, 'ring', o.x, o.y, 260, -1);
  }
  const it = kept(ctx, 'it');
  if (!it) return;
  const blow = vars.stepped ? 0 : it.max - it.hp;
  if (!vars.stepped) it.hp = it.max;
  if (blow > A_BLOW) {
    if (!(vars.hurt > clock)) {
      ctx.objective('gentle', { cur: 0, done: false });
      if (once(ctx, 'struck_first')) tell(ctx, C19, 'struck');
      else tell(ctx, C19, 'struck_again');
      helpers.addFx(s, 'ring', it.x, it.y, 200, -1);
    }
    vars.hurt = clock + HURT_FOR;
  }
  if (every(ctx, 2)) helpers.addFx(s, 'grove_bloom', LIGHT_EDGE.x, LIGHT_EDGE.y, 130, ctx.team);
  if (ctx.c.objectives.find(o => o.id === 'hear').cur < 6 || vars.hurt > clock) return; // it has asked by then, and starts without waiting for a yes
  const whole = gap(COLD, LIGHT_EDGE);
  vars.walked = Math.min(1, vars.walked + (near(ctx.heroes(), it, BESIDE).length ? WITH : ALONE) * dt / whole);
  Object.assign(it, between(COLD, LIGHT_EDGE, vars.walked));
  ctx.objective('walk', { cur: Math.min(99, vars.walked * 100) });
  if (vars.walked > 0.7) tell(ctx, C19, 'halfway');
  if (vars.walked < 1 || !quiet(ctx) && !vars.stepped) return;
  if (!vars.stepped) {
    vars.stepped = true;
    ctx.cutscene({ id: 'c19_step', at: LIGHT_EDGE, title: 'It steps up', subtitle: 'The coat goes first. It is not ash by the time it gets as high as the roots. It is something finer, with a glint in it.', speaker: 'ilka', ttl: 7 });
    tell(ctx, C19, 'into_the_light');
    answer(ctx, C19, 'after');
    fade(it);
  } else {
    s.enemies = s.enemies.filter(e => e !== it);
    helpers.addFx(s, 'unity', LIGHT_EDGE.x, LIGHT_EDGE.y, 220, ctx.team);
  }
}

/** A ring a gun has broken comes together again. Only a level note keeps one open. Returns how many guns broke this tick. */
function ringsMend(ctx, star) {
  const { s, vars, dt } = ctx, R = sim.ENEMIES.hollow_star.rings, whole = R.hp * star.max / sim.ENEMIES.hollow_star.hp;
  let broken = 0;
  for (let i = 0; i < R.count; i++) {
    if (vars.shut[i]) star.rings[i] = 0;
    else if (star.rings[i] > 0) vars.torn[i] = 0;
    else {
      if (!vars.torn[i]) broken++;
      vars.torn[i] += dt;
      if (vars.torn[i] < MENDS) continue;
      star.rings[i] = whole;
      vars.torn[i] = 0;
      ctx.helpers.addFx(s, 'ring', star.x, star.y, 110, -1);
      aside(ctx, C19, 'ring_mends');
    }
  }
  if (vars.shut.includes(false)) star.hp = Math.max(star.hp, star.max * SHUT);
  else if (!quiet(ctx)) { // small and bare, and it stands until somebody has said who is to shut it
    star.hp = Math.max(star.hp, star.max * 0.04);
    star.stun = Math.max(star.stun, 0.5);
  }
  return broken;
}

function gunsAtIt(ctx) {
  const star = kept(ctx, 'star');
  if (star) advance(ctx, 'guns', ringsMend(ctx, star));
  if (ctx.clock > 45) ctx.objective('guns', { done: true });
}

/** All three horns at once. The note grows while each has somebody at it and dies away when one has not. */
function level(ctx) {
  const { s, vars, rt, dt, helpers } = ctx, star = kept(ctx, 'star');
  if (!star) return;
  ringsMend(ctx, star);
  if (isDone(ctx, 'rings')) return;
  const manned = POSTS.map(o => near(ctx.heroes(), o.at, HORN_R).length > 0), carried = vars.carried > rt.time && manned.includes(true);
  const steady = carried || !manned.includes(false);
  vars.gasp = steady ? 0 : vars.gasp + dt;
  if (steady) {
    vars.note += dt;
    if (every(ctx, 1)) for (const o of POSTS) helpers.addFx(s, 'ring', o.at.x, o.at.y, 60 + 40 * (vars.note % NOTE), ctx.team);
  } else if (vars.note > 0 && vars.gasp > BREATH) {
    if (vars.note % NOTE > 0.5) vars.dropped = true;
    const held = Math.floor(vars.note / NOTE) * NOTE; // a ring that is open stays open
    vars.note = Math.max(held, vars.note - dt * 1.5);
    if (vars.dropped) aside(ctx, C19, 'not_level');
  }
  for (const [i, o] of POSTS.entries()) beaconOf(ctx, o.id).prog = Math.min(0.99, manned[i] || carried ? Math.max(0.05, vars.note % NOTE / NOTE) : 0);
  const open = Math.min(3, Math.floor(vars.note / NOTE));
  for (let i = 0; i < open; i++) {
    if (vars.shut[i]) continue;
    vars.shut[i] = true;
    helpers.addFx(s, 'ring_break', star.x, star.y, 90, ctx.team);
    star.stun = Math.max(star.stun, 1);
    advance(ctx, 'rings');
    tell(ctx, C19, 'ring_breaks');
  }
  if (open < 3) return;
  for (const b of ctx.c.beacons) Object.assign(b, { done: true, prog: undefined });
  if (!vars.dropped) ctx.objective('one_note', { cur: 1 });
  star.stun = Math.max(star.stun, 4);
  tell(ctx, C19, 'last_ring');
}

// ---------------------------------------------------------------- c20_first_thaw: Night 48, and after

const C20 = voice('c20_first_thaw');
const BAND_OVER = 150;            // seconds until they are under the middle of it
const FIRST_CRATE = 52, CRATE_GAP = 6;
const SEVEN = ['Annet Crewe', 'Sorley', 'The other Sorley', 'Tarrant', 'Jory', 'Joss Pellow', 'Wren Odell'].map((label, n) =>
  ({ id: `down_${n + 1}`, label, at: { x: 1800 + [-330, 300, -190, 360, -400, 170, 0][n], y: 1130 + n * 75 } }));
const STONE = 300;                // how far back is back
const BANKED = 0.12;              // what a hearth nobody is touching goes down to, and no further
const ALL_OF_THEM = 2206;
// Wren's way up from the Slagfields, and the number she has got to at each place she stops.
const WALK = [
  { id: 'walk_1', at: { x: 1620, y: 1590 }, label: 'A foot in the air', n: 113, say: 'count_1' },
  { id: 'walk_2', at: { x: 1980, y: 1440 }, label: 'Like parked carts', n: 702, say: 'count_2' },
  { id: 'walk_3', at: { x: 1660, y: 1260 }, label: 'Careful as a nurse', n: 1360, say: 'count_3' },
  { id: 'walk_4', at: { x: 1840, y: 1080 }, label: 'The south gate', n: 1904, say: 'count_4' },
  { id: 'walk_5', at: { x: 1930, y: 880 }, label: 'A place in the ring', n: ALL_OF_THEM, say: 'count_5' },
];
const DAWN_EDGE = 420;            // units a second: the light has an edge, and it comes from the east

const c20 = {
  id: 'c20_first_thaw',
  hero: PATCH,
  bonus: [
    { id: 'hearth', kind: 'manual', label: 'Have the Ember above 60% when the horns blow', target: 1 },
    { id: 'line', kind: 'cradle', label: 'Keep the mooring above 50%', target: 50 },
    { id: 'seven', kind: 'manual', label: 'Meet all seven crates as they land', target: 7 },
  ],
  phases: [
    {
      id: 'last_day',
      label: 'The last of the light',
      clock: 'held',
      say: C20('start'),
      objectives: [
        { id: 'round', kind: 'beacon', label: 'Go round and look at everything', target: 3 },
        { id: 'works', kind: 'build', label: 'Have 22 works standing', target: 22 },
        { id: 'hear', kind: 'manual', label: 'Say what there is to say while it is light', target: 6 },
      ],
      beacons: [
        marker('board', { x: 1900, y: 800 }, 'The Citadel Roll'),
        marker('pear', { x: 1700, y: 800 }, 'The pear tree', 'root'),
        marker('line', { x: 1800, y: 1740 }, 'The mooring', 'pylon'),
      ],
      onStep: ctx => { if (isDone(ctx, 'round')) { answer(ctx, C20, 'ready'); hearOut(ctx); } if (ctx.clock > 100) ctx.objective('works', { done: true }); },
    },

    // The hill and the well, eleven hundred paces apart, and nobody can stand at both.
    {
      id: 'two_fronts',
      label: 'The hill and the well',
      begin: 'night',
      surges: { count: 2, every: 34 },
      cradle: { from: 'well', to: 'well', hp: 2400, speed: 0 },
      emberSafe: false,
      say: C20('phase_1'),
      objectives: [{ id: 'band', kind: 'timer', label: 'Hold the fire and the line until the band comes over', target: BAND_OVER }],
      beacons: SEVEN.map(o => marker(o.id, o.at, o.label, 'crate', { hold: 1.5 })),
      waves: [
        { at: 8, every: 15, types: { skitter: 6, spitter: 1, tetherer: 1 }, near: 'cradle' },
        { at: 14, every: 14, types: { skitter: 8, breaker: 2 }, near: 'hold', radius: 430 },
      ],
      hard: [{ at: 24, every: 24, types: { skitter: 4, breaker: 1 }, near: 'cradle' }],
      vow: [{ at: 40, every: 30, types: { breaker: 2 }, near: 'hold', radius: 430 }],
      onStep: twoFronts,
    },

    // The hardest thing anybody has been asked to do all vigil.
    {
      id: 'off_the_stone',
      label: 'Three horns, level',
      emberSafe: false,
      objectives: [{ id: 'back', kind: 'manual', label: 'Get everybody back from the hearthstone', target: 5 }],
      waves: [{ at: 0.5, every: 3, types: { skitter: 14, breaker: 3, spitter: 2 }, near: 'hold', radius: 430 }],
      onStep: offTheStone,
    },

    {
      id: 'held_breath',
      label: 'He said an hour',
      emberSafe: true,
      objectives: [
        { id: 'count', kind: 'manual', label: 'Walk home, and count them', target: ALL_OF_THEM },
        { id: 'stand', kind: 'manual', label: 'Put your hands behind you', target: 1 },
      ],
      beacons: WALK.map(o => marker(o.id, o.at, o.label, 'lamp', { r: 70, hold: 2.5 })),
      onStep: sheWalksHome,
    },

    {
      id: 'blue',
      label: 'Look up',
      emberSafe: true,
      clock: 'held',
      objectives: [{ id: 'hear', kind: 'manual', label: 'Look up', target: 7 }],
      say: C20('lets_go'),
      onStep: itIsBlue,
    },

    {
      id: 'tin_cup',
      label: 'The fire holds out three things',
      emberSafe: true,
      clock: 'held',
      say: C20('three_things'),
      objectives: [
        { id: 'cup', kind: 'beacon', label: 'Take the third one out of the fire', target: 1 },
        { id: 'hear', kind: 'manual', label: 'Drink it while it is hot', target: 6 },
      ],
      beacons: [marker('cup', { x: 1800, y: 830 }, 'A tin cup', 'locker', { r: 70, hold: 3 })],
      onStep(ctx) {
        if (!isDone(ctx, 'cup')) return;
        tell(ctx, C20, 'cup');
        if (!quiet(ctx) && !ctx.vars.once.say_spark) return;
        tell(ctx, C20, 'spark');
        tell(ctx, C20, 'still_burning');
        hearOut(ctx);
      },
    },
  ],

  hooks: {
    onStart(ctx) {
      works(ctx);
      raise(ctx, 'wall', [[-1, 7], [1, 7], [-6, 2], [6, 2]], 2);
      ctx.s.coreSpawned = ctx.s.shrineSpawned = true;
    },
    onPhase(ctx, { phase, entering }) {
      const { s, c, vars, helpers, ember } = ctx;
      if (!entering) return;
      switch (phase.id) {
        case 'two_fronts':
          c.beacons = []; // they come down one by one
          vars.raiders = [];
          holdDawn(ctx);
          break;
        case 'off_the_stone':
          if (ember.hp >= ember.max * 0.6) ctx.objective('hearth', { cur: 1 });
          for (const at of [{ x: 1500, y: 980 }, { x: 1800, y: 1060 }, { x: 2100, y: 980 }]) helpers.addFx(s, 'ring', at.x, at.y, 520, ctx.team).ttl = 1.5;
          for (const e of s.enemies) if (vars.raiders.includes(e.id)) e.root = undefined; // with no line to pull on, all of it wants the hill
          tell(ctx, C20, 'phase_3');
          break;
        case 'held_breath':
          everythingStops(ctx);
          break;
        case 'blue':
          everybodyUp(ctx);
          for (let k = 0; k < 5; k++) Object.assign(heroOf(ctx, k), { ...round(ember, 210, k / 5 + 0.05), stun: 0, drift: undefined });
          ember.hp = ember.max;
          break;
        default:
      }
    },
    onStep: hardWaves,
    onEvent(ctx, e) {
      const { s, vars, phase, ember } = ctx;
      everyMission(ctx, C20, e);
      if (e.on === 'spawn' && phase.id === 'two_fronts') { // what rises by the hill wants the hill. A spitter would rather have the line
        const o = s.enemies.find(v => v.id === e.id);
        if (o && !sim.ENEMIES[o.type].range && gap(o, ember) < gap(o, PLACES.well)) vars.raiders.push(e.id);
      }
      if (e.on !== 'beacon') return;
      if (phase.id === 'last_day') tell(ctx, C20, e.id);
      if (phase.id === 'two_fronts') {
        advance(ctx, 'seven');
        if (isDone(ctx, 'seven')) tell(ctx, C20, 'secondary_done');
      }
      if (phase.id === 'held_breath') oneMore(ctx, WALK.findIndex(o => o.id === e.id));
    },
    directive(ctx, hero) {
      const k = hero.i % 5, { phase, c, s } = ctx, em = s.teams[hero.team].ember, dark = (c.beacons ?? []).filter(b => !b.done);
      if (phase.id === 'two_fronts') {
        if (k === DART && dark.length) return go(dark[0], 40);
        return k === DART || k === PATCH || k === FORGE ? go(round(PLACES.well, 85, k / 3), 25) : null;
      }
      if (phase.id === 'off_the_stone') return go(round(em, STONE + 70, k / 10 + 0.05), 25);
      if (phase.id === 'held_breath') return hero.stun > 0 || !c.beacons?.length || !s.heroes.some(h => h.team === hero.team && h.stun > 0) ? go(hero) : go(dark[0] ?? hero, 25);
      if (phase.id === 'blue') return go(hero);
      if (phase.id === 'tin_cup') return dark.length && k === PATCH ? go(dark[0], 25) : go(round(em, 170, k / 5));
      return undefined;
    },
  },
};

/** Both at once. The engine sends the Tide to a cradle whenever there is one, so what wants the hill is walked there by hand. */
function twoFronts(ctx) {
  const { c, vars, clock, ember, s } = ctx;
  const landed = Math.min(SEVEN.length, Math.floor((clock - FIRST_CRATE) / CRATE_GAP) + 1);
  while (c.beacons.length < landed) {
    const o = SEVEN[c.beacons.length];
    putOut(ctx, o.id);
    ctx.helpers.addFx(s, 'scrapdrop', o.at.x, o.at.y, 60, ctx.team);
  }
  if (every(ctx, 2)) vars.raiders = vars.raiders.filter(id => s.enemies.some(e => e.id === id));
  raid(ctx);
  if (clock > 14) tell(ctx, C20, 'up');
  if (clock > 34) answer(ctx, C20, 'hold');
  if (clock > 46) tell(ctx, C20, 'phase_2');
  if (clock > 64) tell(ctx, C20, 'seven');
  if (clock > 92) tell(ctx, C20, 'crew');
  if (clock > 112) tell(ctx, C20, 'count_them');
  if (clock > 20 && ember.hp < ember.max * 0.4) aside(ctx, C20, 'ember_low');
  if (c.cradle.hp < c.cradle.max * 0.4) aside(ctx, C20, 'line_low');
}

/** Held by a root the sim does not walk one of the Tide, but it still strikes what it touches: so this is only the walking. */
function raid(ctx) {
  const { s, vars, dt, ember, helpers } = ctx;
  for (const e of s.enemies) {
    if (e.dead || !vars.raiders.includes(e.id)) continue;
    e.root = 0.3;
    if (e.stun > 0) continue;
    const def = sim.ENEMIES[e.type], d = gap(e, ember), reach = def.r + sim.EMBER_R + 4;
    if (d <= reach) continue;
    const ux = (ember.x - e.x) / d, uy = (ember.y - e.y) / d;
    const ahead = sim.structAt(s, Math.floor((e.x + ux * (def.r + 4)) / CELL), Math.floor((e.y + uy * (def.r + 4)) / CELL));
    if (ahead && sim.STRUCTS[ahead.type].blocks) {
      helpers.hurtStruct(s, ahead, sim.enemyDmg(s, e.type) * (def.structMult ?? 1) * def.rate * dt, -1);
      continue;
    }
    const step = def.speed * (e.frost > 0 || e.brittle > 0 ? 0.5 : 1) * dt;
    e.x += ux * step;
    e.y += uy * step;
  }
}

/** Dessa knows. She was very rude about it. */
function offTheStone(ctx) {
  const { clock, dt, ember } = ctx, row = ctx.c.objectives.find(o => o.id === 'back');
  ember.hp = Math.max(ember.hp, ember.max * BANKED);
  if (clock > 0.2 && once(ctx, 'rush')) tell(ctx, C20, 'boss_arrival');
  if (clock > 6) {
    tell(ctx, C20, 'hands_off');
    holdFire(ctx); // everybody means the Turrets too
  }
  if (near(ctx.heroes(), ember, STONE).length) ctx.objective('back', { cur: 0 });
  else if (!row.done && ctx.vars.once.say_hands_off && quiet(ctx)) ctx.objective('back', { cur: Math.min(row.target, row.cur + dt) });
  if (clock > 60) ctx.objective('back', { done: true });
}

/** They are all looking at the fire. */
function everythingStops(ctx) {
  const { s, c, vars, helpers } = ctx;
  c.beacons = [];
  putOut(ctx, WALK[0].id);
  everybodyUp(ctx);
  ctx.rally('well');
  s.shots = [];
  s.pickups = [];
  s.spawn = [];
  holdDawn(ctx);
  for (const z of s.zones ?? []) z.ttl = 0;
  // What was already at the fire stays there, the rest is set out in ranks, and nothing stands in anything else: the sim
  // pushes two that overlap apart, and today nothing moves.
  const size = e => sim.ENEMIES[e.type].r * 1.5;
  s.enemies = s.enemies.filter(e => e.y < 860).reduce((all, e) => (all.some(o => gap(o, e) < size(o) + size(e)) ? all : [...all, e]), []);
  const kinds = ['skitter', 'skitter', 'spitter', 'skitter', 'breaker', 'skitter', 'tetherer', 'skitter', 'skitter', 'obelisk_bearer'];
  for (let n = 0; s.enemies.length < 105; n++) { // in ranks up the slope, with a lane left where somebody could walk
    const rank = Math.floor(n / 10), side = n % 2 ? 1 : -1, out = 60 + Math.floor(n % 10 / 2) * 82 + ctx.random() * 20;
    helpers.spawnEnemy(s, kinds[(n * 7 + rank) % kinds.length], ctx.team, 1800 + side * out, 1640 - rank * 74 + ctx.random() * 34);
  }
  for (const e of s.enemies) Object.assign(e, { dummy: true, root: undefined }); // the sim passes them over: no step, no blow, no burn
  vars.stood = [0, 1, 2, 3, 4].map(k => ({ x: heroOf(ctx, k).x, y: heroOf(ctx, k).y }));
  vars.walker = null; // nobody yet
  ctx.cutscene({ id: 'c20_stopped', at: { x: 1800, y: 1240 }, title: 'Everything stops', subtitle: '"You may stop the world," he had told her, "but only when you\'re the only one in it."', speaker: 'wren', ttl: 7 });
  tell(ctx, C20, 'stopped');
}

/**
 * The Five stop with the Tide, and whoever is living walks. The first of the crew to take a step is Wren until morning,
 * and the rest stand where they are. If nobody does (a mission of bots), it is the mission's own hero, after a while.
 */
function sheWalksHome(ctx) {
  const { c, vars, clock } = ctx;
  holdFire(ctx);
  hush(ctx); // nobody touch it
  unhurt(ctx);
  for (let k = 0; k < 5; k++) {
    const h = heroOf(ctx, k);
    if (vars.walker === null && (gap(h, vars.stood[k]) > 12 || clock > 9 && k === ctx.mission.hero)) {
      vars.walker = k;
      const gate = heroOf(ctx, k === DART ? ANVIL : DART); // one of them had got as far as the south gate
      Object.assign(gate, { x: 1755, y: 1050, aim: Math.PI / 2 });
    }
  }
  if (vars.walker === null) return;
  for (let k = 0; k < 5; k++) if (k !== vars.walker) heroOf(ctx, k).stun = 0.3;
  const i = c.beacons.length - 1, to = WALK[i], from = WALK[i - 1] ?? { at: PLACES.well, n: 0 }, row = c.objectives.find(o => o.id === 'count');
  if (!beaconOf(ctx, to.id).done) {
    const t = Math.max(0, 1 - gap(heroOf(ctx, vars.walker), to.at) / gap(from.at, to.at));
    ctx.objective('count', { cur: Math.max(row.cur, Math.floor(from.n + (to.n - 1 - from.n) * t)) });
  } else if (vars.once[`say_${to.say}`] && quiet(ctx)) { // and on to the next when she has done looking at this one
    if (WALK[i + 1]) putOut(ctx, WALK[i + 1].id);
    else ctx.objective('stand', { cur: 1 });
  }
}

function oneMore(ctx, i) {
  ctx.objective('count', { cur: WALK[i].n });
  tell(ctx, C20, WALK[i].say);
}

/** He lets go. It goes along the bottom of the Shroud, not hurrying, and then the light comes over the hill and they are gone. */
function itIsBlue(ctx) {
  const { s, vars, dt, helpers } = ctx;
  holdFire(ctx);
  hush(ctx);
  unhurt(ctx);
  if (vars.dawn === undefined) {
    if (!quiet(ctx)) return;
    vars.dawn = 3500; // the Greywater side
    helpers.startDay(s);
    for (const h of s.heroes) Object.assign(h, { draft: null, pendingDrafts: undefined }); // the fire holds nothing out today
    ctx.cutscene({ id: 'blue_sky', at: 'rise', title: '', subtitle: 'It goes all the way up. It does not stop anywhere.', speaker: 'narrator', ttl: 10, skippable: false });
    return;
  }
  tell(ctx, C20, 'blue');
  hearOut(ctx);
  if (!s.enemies.length) return;
  vars.dawn -= DAWN_EDGE * dt;
  for (const e of s.enemies) if (e.x >= vars.dawn - 200) fade(e);
  const gone = s.enemies.filter(e => e.x >= vars.dawn || vars.dawn < 0);
  for (const e of gone) helpers.addFx(s, 'repair_spark', e.x, e.y, 26, ctx.team);
  if (gone.length) s.enemies = s.enemies.filter(e => !gone.includes(e));
}

registerMissionPack([c17, c18, c19, c20]);
