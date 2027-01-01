// Act V, 263 D.: the sixteenth Citadel from Night 28 to Night 32. The pear flowers, the barge comes down, the eighty-six
// come up, and three captains light one lamp each. Everything a mission must remember is in ctx.vars, so a checkpoint and
// a replay bring it back. A bot's directive is also asked by the client, on a snapshot with no ctx.vars: it reads only
// what is public.

import { registerMissionPack, PLACES } from './campaign.js';
import { getDialogue } from './campaign-lore.js';
import * as sim from './sim.js'; // the two files import each other: read it only inside a function

const ANVIL = 0, DART = 1, PATCH = 2, COG = 3, FORGE = 4;
const CELL = 40; // sim.js's own, which cannot be read while this file loads
const LATER = 3600; // seconds: a rising put off by this much waits until the story lets it come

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

/** Nothing is being said or waiting to be. */
const silent = ctx => !ctx.rt.queue.length && !ctx.c.comms;

/** For a quiet phase: `id` counts the lines said so far, one at a time. Speech skipped is speech heard. */
function hearOut(ctx, id = 'hear') {
  const row = ctx.c.objectives.find(o => o.id === id), left = ctx.rt.queue.length + (ctx.c.comms ? 1 : 0);
  if (row && ctx.clock > 1) ctx.objective(id, { cur: Math.max(row.cur, row.target - left) });
}

const isDone = (ctx, id) => !!ctx.c.objectives.find(o => o.id === id)?.done;

/** Raise a `manual` objective by n. */
function advance(ctx, id, n = 1) {
  const row = ctx.c.objectives.find(o => o.id === id);
  if (!row || row.done) return;
  const cur = row.cur + n;
  ctx.objective(id, cur > row.target - 0.001 ? { cur: row.target } : { cur }); // sixtieths of a second do not add up to a whole one
}

const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const near = (list, at, r) => list.filter(o => gap(o, at) <= r);
const heroOf = (ctx, k) => ctx.s.heroes[ctx.team * 5 + k];
const foes = ctx => ctx.s.enemies.filter(e => !e.dead);
const works = ctx => ctx.s.structs.filter(st => st.team === ctx.team && !(st.ttl > 0));
const beaconOf = (ctx, id) => ctx.c.beacons?.find(b => b.id === id);

/** True on one tick in every `every` seconds of the phase. */
const beat = (ctx, every) => Math.floor(ctx.clock / every) !== Math.floor((ctx.clock - ctx.dt) / every);

/** A point, counted in cells from the middle of a hold. */
const spot = (hold, dx, dy) => ({ x: PLACES[hold].x + dx * CELL + CELL / 2, y: PLACES[hold].y + dy * CELL + CELL / 2 });

/** A marker to stand at. With r: BY_HOOK the engine never lights it, and a hook does: at 0 it would, for a hero on the very spot. */
const BY_HOOK = -1;
const marker = (id, at, label, more) => ({ id, x: at.x, y: at.y, label, kind: 'stake', hold: 2.5, ...more });

/** A little nearer to lit, for a marker with r: BY_HOOK. True on the tick it is done. */
function warm(ctx, b, seconds) {
  if (b.done) return false;
  b.prog = Math.min(1, (b.prog ?? 0) + ctx.dt / seconds);
  if (b.prog < 1) return false;
  b.done = true;
  b.prog = undefined;
  ctx.rt.events.push({ on: 'beacon', id: b.id });
  return true;
}

/** Works that stand at once: [[dx, dy], ...] in cells from the hold. Cells in use are passed over. */
function raise(ctx, type, hold, cells, tier = 1) {
  const cx = Math.floor(PLACES[hold].x / CELL), cy = Math.floor(PLACES[hold].y / CELL);
  for (const [dx, dy] of cells) {
    const at = spot(hold, dx, dy);
    if (sim.structAt(ctx.s, cx + dx, cy + dy) || !sim.inArena(at.x, at.y, CELL / 2)) continue;
    const st = ctx.helpers.addStruct(ctx.s, type, ctx.team, cx + dx, cy + dy);
    if (tier > 1) {
      st.hp = st.max *= tier === 3 ? sim.TIER3 : sim.TIER2;
      st.tier = tier;
    }
  }
}

/** Beside a phase's `waves`: `hard` comes on Veteran and the Iron Vow, `vow` on the Iron Vow alone. Call it from onStep. */
const HARD_WAVES = { veteran: ['hard'], iron_vow: ['hard', 'vow'] };
function hardWaves(ctx) {
  const sent = ctx.vars.sent ??= {};
  for (const name of HARD_WAVES[ctx.difficulty.id] ?? []) {
    for (const [i, w] of (ctx.phase[name] ?? []).entries()) {
      const key = `${ctx.phase.id}:${name}:${i}`, n = sent[key] ?? 0, most = w.count ?? (w.every ? Infinity : 1);
      if (n >= most || ctx.clock < w.at + n * (w.every ?? 0)) continue;
      sent[key] = n + 1;
      ctx.spawnWave(w);
    }
  }
}

/** For the last phase of a night that began in an earlier one: if the sun was quicker, there is nothing left to wait for. */
function dawnIsHere(ctx) {
  if (ctx.s.phase === 'day') ctx.objective('dawn', { done: true });
}

/** Dawn is when nothing is left to come. This is something left to come, until letItDawn. */
const holdTheNight = ctx => ctx.s.spawn.push({ type: 'skitter', team: ctx.team, at: ctx.s.t + LATER, angle: 0 });
const letItDawn = ctx => { ctx.s.spawn = ctx.s.spawn.filter(sp => sp.at < ctx.s.t + LATER / 2); };

/** Tonight's own pack stays down until sendThePack. */
function keepThePack(ctx) {
  const { s, vars } = ctx;
  vars.first = s.spawn[0]?.at ?? s.t;
  for (const sp of s.spawn) sp.at += LATER;
}
function sendThePack(ctx) {
  const { s, vars } = ctx;
  for (const sp of s.spawn) sp.at += s.t + 1 - vars.first - LATER;
}

/** Things that have come for a place and not for the fire. Out of reach of a hero they walk there and wait, whatever the sim would have them do. */
function bind(ctx, list, at, stop = 50, shy = 150) {
  const bound = ctx.vars.bound ??= {};
  for (const e of list) bound[e.id] = { x: e.x, y: e.y, tx: at.x, ty: at.y, stop, shy };
}
function walkTheBound(ctx) {
  const { s, dt } = ctx, was = ctx.vars.bound ?? {}, bound = {}, crew = ctx.heroes();
  for (const e of s.enemies) {
    const b = was[e.id];
    if (!b || e.dead) continue;
    if (!crew.some(h => gap(h, e) < b.shy)) {
      const d = Math.hypot(b.tx - b.x, b.ty - b.y), step = e.stun > 0 || e.channel > 0 ? 0 : Math.min(Math.max(0, d - b.stop), sim.ENEMIES[e.type].speed * dt);
      e.x = b.x + (d ? (b.tx - b.x) / d * step : 0);
      e.y = b.y + (d ? (b.ty - b.y) / d * step : 0);
    }
    bound[e.id] = { ...b, x: e.x, y: e.y };
  }
  ctx.vars.bound = bound;
}
const free = ctx => { ctx.vars.bound = {}; };

/** No objectives: ends once everything has been said, so victory cuts no line off. It waits its turn to begin. */
const lastWord = (label, say) => ({
  id: 'last_word', label, clock: 'held', objectives: [], emberSafe: true, checkpoint: false, // held: no next night while they talk
  onStep(ctx) { if (!ctx.rt.queue.length && once(ctx, 'last_word')) ctx.say(say); },
});

const hearth = target => ({ id: 'hearth', kind: 'ember', label: `Keep the Ember above ${target}%`, target });
const holdUntilDawn = { id: 'dawn', kind: 'night', label: 'Hold until dawn', target: 1 };

/** Four weeks of ninety-four people building. Every mission of the act opens on it. Under five works at Tier 3, or it hands out a trophy. */
function standingHold(ctx) {
  raise(ctx, 'turret', 'rise', [[-3, 2], [2, 3], [-1, 4]], 3);
  raise(ctx, 'turret', 'rise', [[-2, -4], [2, -3], [4, 1], [-5, 0]], 2);
  raise(ctx, 'frost', 'rise', [[-4, 2], [3, 2], [0, -4]], 2);
  raise(ctx, 'shield', 'rise', [[1, 1], [-2, -1]], 2);
  raise(ctx, 'wall', 'rise', [[-5, 3], [-4, 4], [-3, 5], [3, 5], [4, 4], [-1, -5], [0, -5], [1, -5]], 2);
  raise(ctx, 'wall', 'rise', EAST_WALL, 2);
  raise(ctx, 'spikes', 'rise', [[-6, 4], [-5, 5], [5, 5], [6, 4], [0, -6]]);
}
const EAST_WALL = [[5, 3], [6, 2], [6, 1], [6, 0], [5, -1]];

// ---------------------------------------------------------------- Rootlight

/** What the light does to the Tide: `slow` of its pace, and `burn` of its health each second, up to `cap`. */
const BRIGHT = { slow: 0.6, burn: 0.16, cap: 60, mend: 0.012 };  // the night it comes up
const STANDING = { slow: 0.3, burn: 0.05, cap: 20, mend: 0.004 }; // every night after, once the Tide knows it is there
const FIRST_LIGHT = 330, WIDER = 13, WIDEST = 440; // the first reach, what each wave adds, and as far as it goes

/** Firelight along the roots, out to r from the stone: the Tide slows and burns in it, and works in it mend. Call it each tick. */
function rootlight(ctx, r, how = STANDING) {
  const { s, vars, ember, helpers, dt } = ctx;
  vars.light = Math.min(r, (vars.light ?? 0) + 120 * dt);
  let z = s.zones?.find(o => o.id === vars.lightId);
  if (!z) {
    z = { id: s.nextId++, kind: 'living_grove', x: ember.x, y: ember.y, ttl: 60, team: ctx.team, owner: -1, r: 0, aim: undefined, windup: undefined, hp: undefined, max: undefined,
      w: undefined, radius: undefined, dmg: undefined, hot: undefined, fromX: undefined, fromY: undefined, cd: undefined, scrap: undefined, hits: undefined }; // sim.js's own layout for a zone
    (s.zones ??= []).push(z);
    vars.lightId = z.id;
  }
  z.ttl = 60; // the sim puts a grove out at dawn. This is not one
  z.r = Math.round(vars.light);
  const inside = near(foes(ctx), ember, vars.light), half = beat(ctx, 0.5);
  vars.inside = inside.map(e => e.id);
  for (const e of inside) {
    e.soaked = Math.max(e.soaked ?? 0, 0.25);
    e.soakSlow = how.slow;
    if (half) helpers.hurtEnemy(s, e, Math.min(e.max * how.burn, how.cap) / 2, ctx.team, -1);
  }
  if (half) for (const st of near(works(ctx), ember, vars.light)) st.hp = Math.min(st.max, st.hp + st.max * how.mend / 2);
}

/** No enemy rises in the light: one that would have, comes up at the rim. */
function noneRise(ctx, e) {
  if (e.on !== 'spawn' || !ctx.vars.light) return;
  const { ember, vars } = ctx, it = ctx.s.enemies.find(o => o.id === e.id);
  if (!it || gap(it, ember) >= vars.light) return;
  const a = Math.atan2(it.y - ember.y, it.x - ember.x);
  Object.assign(it, { x: ember.x + Math.cos(a) * (vars.light + 20), y: ember.y + Math.sin(a) * (vars.light + 20) });
}

// ---------------------------------------------------------------- c13_pear_whip: Night 28 and the morning after

const C13 = voice('c13_pear_whip');
const EAST_SIDE = { x: 2330, y: 820 };
const BY_THE_STONE = spot('rise', 2, 1);
const ORDINARY = { keeper: 4, veteran: 4, iron_vow: 4 }; // health of the one Breaker everybody is listening for
const THE_WORST = 40; // seconds: nobody is left to notice something small for longer than this
const IN_THE_LIGHT = 24;
const LEANS = 0.0014;  // of the fire, each second, for each of them on the hill

const c13PearWhip = {
  id: 'c13_pear_whip',
  level: 5.8,
  summary: 'Night 28. No Citadel has ever stood this long, and a stick in the hearthstone is about to flower.',
  bonus: [
    hearth(50),
    { id: 'falls', kind: 'deaths', label: 'No more than 8 falls', target: 8 },
    { id: 'ordinary', kind: 'manual', label: 'Stop the Breaker before it touches the fire', target: 1 },
  ],

  phases: [
    {
      id: 'board',
      label: 'The board says twenty-seven',
      clock: 'held',
      cutscene: { id: 'c13_board', at: 'rise', title: 'Twenty-seven', subtitle: 'For four weeks Corin Marrow has told them what is coming. Tonight he does not know.', speaker: 'corin', ttl: 6 },
      objectives: [
        { id: 'knots', kind: 'beacon', label: 'Check the line on every lamp', target: 3 },
        { id: 'hear', kind: 'manual', label: 'Learn the boatman\'s name', target: 4 },
      ],
      beacons: [
        marker('rope_west', spot('rise', -6, 2), 'West lamp', { kind: 'lamp' }),
        marker('rope_east', spot('rise', 7, 1), 'East lamp', { kind: 'lamp' }),
        marker('rope_north', spot('rise', 0, -7), 'North lamp', { kind: 'lamp' }),
      ],
      say: C13('start'),
      onStep: ctx => hearOut(ctx),
    },

    {
      id: 'three_sides',
      label: 'Night 28: three sides',
      begin: 'night',
      surges: { count: 3, every: 15 },
      objectives: [{ id: 'hour', kind: 'timer', label: 'Stand until the hour it fell', target: 62 }],
      say: C13('phase_1'),
      hard: [{ at: 18, every: 14, count: 3, types: { skitter: 5, breaker: 1 }, near: 'hold', radius: 430 }],
      vow: [{ at: 30, types: { breaker: 2, spitter: 3 }, near: 'hold', radius: 430 }],
    },

    // Three years ago it was one Breaker, and quite an ordinary one.
    {
      id: 'about_now',
      label: 'About now',
      objectives: [
        { id: 'breaker', kind: 'manual', label: 'Stop the Breaker from the east', target: 1 },
        { id: 'breaths', kind: 'manual', label: 'Listen to the fire', target: 8 },
      ],
      say: C13('phase_2'),
      waves: [{ at: 5, every: 9, count: 3, types: { skitter: 5 }, near: { x: 1330, y: 1050 }, radius: 120 }],
      onStep: aboutNow,
    },

    {
      id: 'worst',
      label: 'The worst of it',
      objectives: [{ id: 'knee', kind: 'beacon', label: 'Something is touching Wren\'s knee', target: 1 }],
      beacons: [marker('knee', BY_THE_STONE, 'By the stone', { kind: 'root', r: BY_HOOK })],
      say: C13('worst'),
      waves: [
        { at: 1, every: 5, types: { skitter: 12, breaker: 3 }, near: EAST_SIDE, radius: 60 },
        { at: 3, every: 6, types: { skitter: 9, spitter: 4 }, near: 'hold', radius: 430 },
      ],
      hard: [{ at: 5, every: 9, types: { breaker: 2 }, near: EAST_SIDE, radius: 90 }],
      onStep: theWorstOfIt,
    },

    {
      id: 'rootlight',
      label: 'Rootlight',
      objectives: [
        { id: 'light', kind: 'manual', label: 'Draw them onto the warm ground', target: IN_THE_LIGHT },
        holdUntilDawn,
      ],
      say: C13('phase_3'),
      waves: [
        { at: 3, every: 7, count: 14, types: { skitter: 14, spitter: 4 }, near: 'hold', radius: 470 },
        { at: 8, every: 11, count: 8, types: { breaker: 5 }, near: 'hold', radius: 470 },
      ],
      hard: [{ at: 14, every: 12, count: 4, types: { breaker: 2, skitter: 5 }, near: 'hold', radius: 440 }],
      vow: [{ at: 40, types: { breaker: 2 }, near: 'hold', radius: 440, elite: 'plated' }],
      onStep: itGetsWider,
    },

    {
      id: 'one_more',
      label: 'One more than twenty-seven',
      clock: 'held',
      emberSafe: true,
      objectives: [
        { id: 'feet', kind: 'hold', label: 'Stand on the first warm ground there is', target: 6, at: 'rise', r: 220 },
        { id: 'hear', kind: 'manual', label: 'Let Cog count', target: 4 },
      ],
      say: C13('count'),
      onStep(ctx) {
        hearOut(ctx);
        if (!isDone(ctx, 'hear') || !once(ctx, 'horn')) return;
        for (let i = 0; i < 6; i++) ctx.helpers.addFx(ctx.s, 'ring', PLACES.well.x, PLACES.well.y, 120 + i * 90, -1);
        ctx.cutscene({ id: 'c13_horn', at: 'well', title: 'Lower than any horn on the island', subtitle: 'It comes down through the cloud with a rattle at the bottom of it, like something that has not been used for years.', speaker: 'narrator', ttl: 7 });
      },
    },

    lastWord('It has been counting', C13('horn')),
  ],

  triggers: [
    { on: 'down', side: 'own', say: C13('hero_down') },
    { on: 'ember', at: 30, say: C13('ember_low') },
    { on: 'kill', count: 25, say: C13('first_blood') },
  ],

  hooks: {
    onStart: standingHold,

    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      const { s, ember, helpers } = ctx;
      if (phase.id === 'three_sides') holdTheNight(ctx);
      if (phase.id === 'worst') {
        for (const st of works(ctx)) if (st.x > ember.x + 3.5 * CELL && gap(st, ember) < 330) helpers.hurtStruct(s, st, st.hp * 10, -1, -1); // not Infinity: the end screen's sums would be NaN
        for (const st of works(ctx)) st.hp = Math.min(st.hp, st.max * 0.4); // it has been at them all night
      }
      if (phase.id === 'rootlight') {
        helpers.addFx(s, 'grove_bloom', ember.x, ember.y, FIRST_LIGHT, ctx.team);
        for (const h of ctx.heroes()) h.ult = Math.min(100, h.ult + 50);
      }
    },

    onStep(ctx) {
      hardWaves(ctx);
      if (ctx.phase.id === 'last_word' || ctx.phase.id === 'one_more') rootlight(ctx, ctx.vars.light);
    },

    onEvent(ctx, e) {
      const { vars, phase } = ctx;
      noneRise(ctx, e);
      if (e.on !== 'kill') return;
      if (e.id === vars.breaker) {
        ctx.objective('breaker', { cur: 1 });
        if (!vars.touched) ctx.objective('ordinary', { cur: 1 });
        if (!vars.touched) tell(ctx, C13, 'secondary_done');
      }
      if (phase.id === 'rootlight' && vars.inside?.includes(e.id)) advance(ctx, 'light');
    },

    directive(ctx, hero) {
      const k = hero.i % 5, { phase } = ctx, clock = ctx.c.rt?.clock ?? 0;
      if (phase.id === 'about_now' && k !== PATCH) {
        const it = ctx.s.enemies.find(e => e.type === 'breaker' && !e.dead && e.x > PLACES.rise.x + 120);
        return it ? { x: it.x, y: it.y, stopAt: k === ANVIL ? 60 : 200, transit: true } : null;
      }
      if (phase.id === 'worst') return k === PATCH && clock > 14 ? { ...BY_THE_STONE, stopAt: 30, transit: true } : null;
      return undefined;
    },
  },
};

/** It comes in by the east, where nobody was left to be standing. Then everybody listens for as long as eight breaths. */
function aboutNow(ctx) {
  const { s, vars, clock, ember, helpers } = ctx;
  if (clock > 4 && once(ctx, 'breaker')) {
    const it = helpers.spawnEnemy(s, 'breaker', ctx.team, EAST_SIDE.x, EAST_SIDE.y), more = ORDINARY[ctx.difficulty.id];
    Object.assign(it, { hp: it.hp * more, max: it.max * more });
    vars.breaker = it.id;
    bind(ctx, [it], ember, 0, 90);
    tell(ctx, C13, 'boss_arrival');
  }
  walkTheBound(ctx);
  const it = s.enemies.find(e => e.id === vars.breaker && !e.dead);
  if (it && gap(it, ember) < 100) vars.touched = true;
  if (!isDone(ctx, 'breaker')) return;
  tell(ctx, C13, 'goes_on');
  if (beat(ctx, 1)) helpers.addFx(s, 'ring', ember.x, ember.y, 90, ctx.team);
  advance(ctx, 'breaths', ctx.dt);
}

/** The hold is losing, and one of them has to go back to the stone and look. The fire leans, and does not go out before somebody has. */
function theWorstOfIt(ctx) {
  const { clock, ember } = ctx, b = beaconOf(ctx, 'knee');
  ember.hp = Math.max(ember.max * 0.15, ember.hp - ember.max * LEANS * near(foes(ctx), ember, 560).length * ctx.dt);
  if (clock < 12) return;
  tell(ctx, C13, 'knee');
  if (near(ctx.heroes(), b, 95).length || clock > THE_WORST) warm(ctx, b, 2);
  if (b.done) ctx.cutscene({ id: 'pear_bloom', at: 'rise', title: 'Rootlight', subtitle: 'The hearthstone cracks, once, like a pond. Light the colour of honey runs out along the ground. On the stick there are five white flowers.', speaker: 'narrator', ttl: 8 });
}

/** A little wider with every wave that comes at it. */
function itGetsWider(ctx) {
  const { s, vars, clock, ember, dt } = ctx, waves = ctx.rt.waves[0] ?? 0;
  rootlight(ctx, Math.min(WIDEST, FIRST_LIGHT + Math.min(waves, 14) * WIDER), BRIGHT);
  if (ember.hp > 0) ember.hp = Math.min(ember.max, ember.hp + ember.max * 0.006 * dt); // a fire that is out does not mend
  if (clock < 3) for (const e of near(foes(ctx), ember, vars.light)) e.stun = Math.max(e.stun, 0.3); // everything on the warm ground stops
  if (waves > 3) tell(ctx, C13, 'wider');
  if (waves > 5) tell(ctx, C13, 'meant_to');
  if (((waves >= 8 && isDone(ctx, 'light')) || clock > 110) && once(ctx, 'dawn')) { // the last of them, and no more
    ctx.objective('light', { done: true });
    ctx.rt.waves = ctx.phase.waves.map(() => LATER);
    letItDawn(ctx);
  }
  dawnIsHere(ctx);
}

// ---------------------------------------------------------------- c14_mooring: Day and Night 29

const C14 = voice('c14_mooring');
const LINES = { north: { x: 1800, y: 1540, label: 'North line' }, east: { x: 2040, y: 1950, label: 'South line' }, west: { x: 1560, y: 1950, label: 'West line' } };
const LINE_IDS = Object.keys(LINES);
const HUMPS = { north: LINES.north, slag_east: { x: 2150, y: 1640 }, east: LINES.east, west: LINES.west, slag_west: { x: 1430, y: 1690 } };
const ROUND = [45, 160];        // how near a capstan, and how far off it, a walk counts
const LAPS = 14;                // times round, for one pair of legs
const CREW_ALONE = 80;          // seconds for eight on the bars with nobody helping
const FATHOMS = 8;              // twelve to the well, and at four the north line goes
const TAUT = 0.4;               // a line under this is slack, and she will not come down on it
const BY_HAND = 40;             // of its ninety, each second, for each hero who has hold of it
const REACH = 190;              // how near a stake has to be to cook a line
const TIGHTEN = 0.045, GIVES = 0.02, COOKS = 0.07;  // each second: one hero, the weather, one stake
const DROP = { keeper: 0.13, veteran: 0.115, iron_vow: 0.1 }; // fathoms a second on three tight lines

const c14Mooring = {
  id: 'c14_mooring',
  level: 5.1,
  summary: 'Day 29. The barge comes down through an ash squall with nothing to tie to, and Cog is running.',
  bonus: [
    hearth(45),
    { id: 'stakes', kind: 'manual', label: 'Break 4 black stakes', target: 4 },
    { id: 'tight', kind: 'manual', label: 'No line parts while she comes down', target: 1 },
  ],

  phases: [
    {
      id: 'squall',
      label: 'Two miles down, in this',
      clock: 'held',
      rally: { x: 1800, y: 1230 },
      cutscene: { id: 'c14_squall', at: { x: 1800, y: 1300 }, title: 'An ash squall', subtitle: 'Something long is coming down through it, and it has nothing to tie to.', speaker: 'cog', ttl: 6 },
      objectives: [
        { id: 'posts', kind: 'manual', label: 'Find Cog\'s three posts under the slag', target: 3 },
        { id: 'hear', kind: 'manual', label: 'Keep up with Cog', target: 5 },
      ],
      beacons: Object.entries(HUMPS).map(([id, at]) => marker(`hump_${id}`, at, 'A hump of slag', { kind: 'crate', hold: 3 })),
      say: C14('start'),
      waves: [{ at: 9, every: 12, count: 4, types: { skitter: 5 }, near: 'team', radius: 400 }],
      hard: [{ at: 15, every: 14, count: 2, types: { skitter: 3, spitter: 2 }, near: 'team', radius: 400 }],
      onStep: ctx => hearOut(ctx),
    },

    // A magnet, a ring at waist height, and eight square holes. Anybody off a boat knows what that is.
    {
      id: 'capstan',
      label: 'Walk it round',
      clock: 'held',
      objectives: [{ id: 'caps', kind: 'beacon', label: 'Wind the three posts: walk round them', target: 3 }],
      beacons: LINE_IDS.map(id => marker(`post_${id}`, LINES[id], 'Walk round it', { kind: 'pylon', r: BY_HOOK })),
      say: C14('phase_1'),
      waves: [
        { at: 8, every: 11, count: 6, types: { skitter: 6 }, near: 'well', radius: 460 },
        { at: 20, every: 18, count: 3, types: { spitter: 2, breaker: 1 }, near: 'well', radius: 460 },
      ],
      hard: [{ at: 14, every: 16, count: 3, types: { skitter: 4, breaker: 1 }, near: 'well', radius: 460 }],
      onStep: walkItRound,
    },

    {
      id: 'lines',
      label: 'Night 29: three lines',
      begin: 'night',
      objectives: [{ id: 'fathoms', kind: 'manual', label: 'Bring her down on tight lines', target: FATHOMS }],
      beacons: LINE_IDS.map(id => marker(`line_${id}`, LINES[id], LINES[id].label, { kind: 'pylon', r: BY_HOOK })),
      say: C14('phase_2'),
      waves: [{ at: 6, every: 9, types: { skitter: 6 }, near: 'well', radius: 480 }],
      hard: [{ at: 12, every: 16, types: { spitter: 2, breaker: 1 }, near: 'well', radius: 480 }],
      vow: [{ at: 22, every: 22, types: { breaker: 2 }, near: 'well', radius: 480 }],
      onStep: holdTheLines,
    },

    // The north line goes. She swings like a door, and there is one person she will listen to.
    {
      id: 'nell',
      label: 'It is asking for Nell',
      objectives: [{ id: 'nell', kind: 'beacon', label: 'Cog, under the barge: tell it to hold still', target: 1 }],
      beacons: [
        marker('nell', PLACES.well, 'Under the barge', { kind: 'horn', r: BY_HOOK }),
        ...['east', 'west'].map(id => marker(`line_${id}`, LINES[id], LINES[id].label, { kind: 'pylon', r: BY_HOOK })),
      ],
      say: C14('phase_3'),
      waves: [{ at: 4, every: 8, types: { skitter: 6 }, near: 'well', radius: 440 }],
      hard: [{ at: 9, every: 14, types: { breaker: 1, spitter: 2 }, near: 'well', radius: 440 }],
      onStep: ordersPlease,
    },

    {
      id: 'home',
      label: 'Eight breaths and two miles',
      objectives: [
        { id: 'back', kind: 'hold', label: 'Get back up the hill', target: 3, at: 'rise', r: 330 },
        holdUntilDawn,
      ],
      say: C14('home'),
      waves: [{ at: 14, every: 10, count: 4, types: { skitter: 7, spitter: 2 }, near: 'hold', radius: 430 }],
      hard: [{ at: 20, every: 14, count: 3, types: { breaker: 2, obelisk_bearer: 1 }, near: 'hold', radius: 430 }],
      onStep: dawnIsHere,
    },

    lastWord('Drops, today: nought', C14('nought')),
  ],

  triggers: [
    { on: 'down', side: 'own', say: C14('hero_down') },
    { on: 'ember', at: 35, say: C14('ember_low') },
  ],

  hooks: {
    onStart(ctx) {
      standingHold(ctx);
      ctx.s.coreSpawned = ctx.s.shrineSpawned = true;
    },

    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      const { s, vars } = ctx;
      switch (phase.id) {
        case 'lines':
          keepThePack(ctx);
          vars.taut = { north: 0.7, east: 0.7, west: 0.7 };
          break;
        case 'nell':
          vars.taut.north = 0;
          ctx.helpers.addFx(s, 'pop', LINES.north.x, LINES.north.y, 90, -1);
          break;
        case 'home':
          free(ctx);
          sendThePack(ctx);
          for (const h of ctx.heroes()) h.rush = Math.max(h.rush, 10); // they have never run it faster
          break;
        default:
      }
    },

    onStep(ctx) {
      const { s, phase } = ctx;
      hardWaves(ctx);
      rootlight(ctx, FIRST_LIGHT);
      if (phase.id !== 'last_word' && phase.id !== 'home') s.eclipse = 'ash_storm'; // it is weather, and not a moon: it does not wait for dusk
      if (phase.id === 'home' && s.phase === 'night') s.eclipse = null;
      if (phase.id === 'lines' || phase.id === 'nell') {
        stakes(ctx);
        spires(ctx);
        walkTheBound(ctx);
        drawTheLines(ctx);
      }
    },

    onEvent(ctx, e) {
      const { phase } = ctx;
      noneRise(ctx, e);
      if (e.on === 'beacon' && e.id.startsWith('hump_')) {
        const id = e.id.slice(5);
        if (!LINES[id]) return tell(ctx, C14, 'hump');
        ctx.helpers.addFx(ctx.s, 'fix', LINES[id].x, LINES[id].y, 70, ctx.team);
        advance(ctx, 'posts');
        tell(ctx, C14, 'post');
      }
      if (e.on === 'beacon' && e.id.startsWith('post_')) {
        const at = LINES[e.id.slice(5)];
        ctx.helpers.addFx(ctx.s, 'power', at.x, at.y, 110, -1);
        tell(ctx, C14, 'hum');
      }
      if (e.on === 'kill' && (phase.id === 'lines' || phase.id === 'nell')) tell(ctx, C14, 'first_blood');
    },

    directive(ctx, hero) {
      const k = hero.i % 5, { phase } = ctx, clock = ctx.c.rt?.clock ?? 0, all = ctx.c.beacons ?? [], dark = all.filter(b => !b.done);
      const { well } = PLACES;
      if (phase.id === 'squall' && dark.length) return { ...at(dark[k % dark.length]), stopAt: 40, transit: true };
      if (phase.id === 'capstan' && dark.length) return round(hero, dark[k % dark.length]);
      if (phase.id === 'lines') {
        const stake = ctx.helpers?.nearest(ctx.s.zones ?? [], hero.x, hero.y, k === DART || k === FORGE ? 700 : 260, z => z.kind === 'obelisk');
        if (stake) return { x: stake.x, y: stake.y, stopAt: 30, transit: true };
        const slackest = all.reduce((a, b) => ((b.prog ?? 0) < (a.prog ?? 0) ? b : a), all[0]);
        const post = k === DART || k === FORGE ? slackest : all[k === ANVIL ? 2 : k === PATCH ? 1 : 0]; // "Orrin, west. Sael, I'll be running about."
        return post ? { ...at(post), stopAt: 70, transit: true } : null;
      }
      if (phase.id === 'nell') {
        if (k === COG || clock > 40) return { ...well, stopAt: 30, transit: true };
        const post = all[k === ANVIL || k === DART ? 2 : 1];
        return post ? { ...at(post), stopAt: 70, transit: true } : null;
      }
      return undefined;
    },
  },
};

const at = b => ({ x: b.x, y: b.y });

/** The next step of a walk round a post, for a bot. */
function round(hero, post) {
  const a = Math.atan2(hero.y - post.y, hero.x - post.x) + 0.9;
  return { x: post.x + Math.cos(a) * 95, y: post.y + Math.sin(a) * 95, stopAt: 5, transit: true };
}

/** Every step round a post winds it, either way about. The crew on the bars walks too, while nothing is at their backs. */
function walkItRound(ctx) {
  const { vars, dt } = ctx, were = vars.walk ?? {}, walk = {};
  for (const b of ctx.c.beacons) {
    if (b.done) continue;
    let turned = near(foes(ctx), b, 120).length ? 0 : dt / CREW_ALONE;
    for (const h of ctx.heroes()) {
      const d = gap(h, b), key = `${b.id}:${h.i}`;
      if (d < ROUND[0] || d > ROUND[1]) continue;
      walk[key] = Math.atan2(h.y - b.y, h.x - b.x);
      if (were[key] === undefined) continue;
      const by = walk[key] - were[key];
      turned += Math.abs(Math.atan2(Math.sin(by), Math.cos(by))) / (2 * Math.PI * LAPS);
    }
    if (turned) warm(ctx, b, dt / turned);
  }
  vars.walk = walk;
  if (ctx.clock > 14) tell(ctx, C14, 'song');
}

/** A stake holds for as long as there is a line to cook, and it is gone only when somebody has broken it. */
function stakes(ctx) {
  const { s, vars } = ctx, up = (s.zones ?? []).filter(z => z.kind === 'obelisk'), ids = up.map(z => z.id);
  for (const id of vars.stakes ?? []) {
    if (ids.includes(id)) continue;
    advance(ctx, 'stakes');
    vars.broken = (vars.broken ?? 0) + 1;
    if (vars.broken === 3) tell(ctx, C14, 'secondary_done');
  }
  for (const z of up) {
    z.ttl = Math.max(z.ttl, 6);
    if ((z.hp -= near(ctx.heroes(), z, 60).length * BY_HAND * ctx.dt) <= 0) z.ttl = 0; // it comes out by hand, if you do not mind who is running at you
  }
  vars.stakes = ids;
  if (ids.length) tell(ctx, C14, 'boss_arrival');
}

/** The tall ones walk to a post, stoop, and press. They do not look up. */
const SPIRE_EVERY = { keeper: 11, veteran: 9, iron_vow: 8 }, UNHURRIED = 3; // seconds, and how much more of them there is than of any other
function spires(ctx) {
  const { vars, clock, s } = ctx, every = SPIRE_EVERY[ctx.difficulty.id];
  if (clock > 8 && beat(ctx, every) && Object.keys(vars.bound ?? {}).filter(id => s.enemies.some(e => e.id === +id && e.type === 'obelisk_bearer')).length < 3) {
    const id = LINE_IDS[(vars.sent_spires = (vars.sent_spires ?? -1) + 1) % 3], a = ctx.random() * Math.PI * 2, post = LINES[id];
    const it = ctx.helpers.spawnEnemy(s, 'obelisk_bearer', ctx.team, post.x + Math.cos(a) * 330, post.y + Math.sin(a) * 330);
    Object.assign(it, { hp: it.hp * UNHURRIED, max: it.max * UNHURRIED, hexCd: 1 });
    bind(ctx, [it], post, 110, 0);
  }
  for (const e of s.enemies) if (vars.bound?.[e.id] && e.type === 'obelisk_bearer' && gap(e, { x: vars.bound[e.id].tx, y: vars.bound[e.id].ty }) > 130) e.hexCd = Math.max(e.hexCd, 0.5); // not until it is there
  bind(ctx, s.enemies.filter(e => !e.dead && !vars.bound?.[e.id] && gap(e, PLACES.well) < 620 && e.type !== 'obelisk_bearer').slice(0, 40), LINES[LINE_IDS[s.wave % 3]], 90, 260);
}

/** How tight each line is: a hero at the post tightens it, the weather and every stake near it let it out. */
function pull(ctx, id, floor = 0) {
  const { s, vars, dt } = ctx, post = LINES[id];
  const hands = Math.min(2, near(ctx.heroes(), post, 130).length), hot = near((s.zones ?? []).filter(z => z.kind === 'obelisk'), post, REACH).length;
  vars.taut[id] = Math.max(floor, Math.min(1, vars.taut[id] + dt * (hands * TIGHTEN - GIVES - Math.min(3, hot) * COOKS)));
  const b = beaconOf(ctx, `line_${id}`);
  if (b) b.prog = Math.max(0.01, Math.min(0.99, vars.taut[id]));
  return vars.taut[id];
}

/** She comes down only on tight lines, and a line let go altogether takes her back up. */
function holdTheLines(ctx) {
  const { s, vars, dt } = ctx, parted = vars.parted ??= {};
  let tight = 0;
  for (const id of LINE_IDS) {
    if (parted[id] > 0) { // she is hauling it in, to throw it again
      parted[id] -= dt;
      if (parted[id] <= 0) vars.taut[id] = 0.5;
      beaconOf(ctx, `line_${id}`).prog = undefined;
      continue;
    }
    const taut = pull(ctx, id);
    if (taut >= TAUT) tight++;
    else tell(ctx, C14, 'slack');
    if (taut > 0) continue;
    parted[id] = 7;
    vars.lost = (vars.lost ?? 0) + 1;
    ctx.helpers.addFx(s, 'pop', LINES[id].x, LINES[id].y, 80, -1);
    const row = ctx.c.objectives.find(o => o.id === 'fathoms');
    row.cur = Math.max(0, row.cur - 2);
    tell(ctx, C14, 'parted');
  }
  if (LINE_IDS.every(id => parted[id] > 0)) return ctx.fail('The barge broke its lines');
  if (tight >= 2) advance(ctx, 'fathoms', DROP[ctx.difficulty.id] * tight / 3 * dt);
  if (isDone(ctx, 'fathoms') && !vars.lost) ctx.objective('tight', { cur: 1 });
}

/** Three lines from the posts to the ship, and the dark of her on the ground, closer as she comes. */
function drawTheLines(ctx) {
  const { s, vars, helpers } = ctx, { well } = PLACES;
  if (!beat(ctx, 0.4)) return;
  for (const id of LINE_IDS) {
    if (vars.parted?.[id] > 0 || !vars.taut[id]) continue;
    const post = LINES[id];
    helpers.addFx(s, 'tether', post.x, post.y, gap(post, well) - 60, -1).aim = Math.atan2(well.y - post.y, well.x - post.x);
  }
  const down = ctx.c.objectives.find(o => o.id === 'fathoms')?.cur ?? FATHOMS;
  if (beat(ctx, 1.2)) helpers.addFx(s, 'ring', well.x, well.y, 230 - down * 14, -1);
}

/** It only ever had the one person to learn from. After a while it will take the word of anyone who will stand there. */
function ordersPlease(ctx) {
  const { clock, vars, s, helpers } = ctx, b = beaconOf(ctx, 'nell'), cog = heroOf(ctx, COG);
  pull(ctx, 'east', 0.1);
  pull(ctx, 'west', 0.1);
  if (clock > 5) tell(ctx, C14, 'orders');
  if (clock < 8 || !near(ctx.heroes(), b, 95).some(h => h === cog || clock > 45)) return;
  if (!warm(ctx, b, 4)) return;
  vars.taut = { north: 1, east: 1, west: 1 };
  helpers.addFx(s, 'unity', b.x, b.y, 220, -1);
  ctx.cutscene({ id: 'barge_descent', at: 'well', title: 'Hold still, you great lump', subtitle: 'The end that was swinging stops. The third line comes down out of the dark as gently as somebody handing over a cup.', speaker: 'cog', ttl: 8 });
  tell(ctx, C14, 'hold_still');
}

// ---------------------------------------------------------------- c15_the_eighty_six: Day and Night 30

const C15 = voice('c15_the_eighty_six');
const LADDER = { x: 1800, y: 2080 };
const LOCKERS = { // number: whose key it is, and what the door says
  17: { k: ANVIL, x: 1610, y: 1760, label: '17 Brask' },
  38: { k: DART, x: 1690, y: 1670, label: '38 Dray' },
  52: { k: PATCH, x: 1800, y: 1635, label: '52 Tallow' },
  70: { k: FORGE, x: 1910, y: 1670, label: '70 Holt' },
  91: { k: COG, x: 1990, y: 1760, label: '91 Wick' },
};
const ALL_HANDS = 86;
const READS = 1.9;             // names a second
const EARSHOT = 210, AT_HIS_BACK = 95; // how near he has to stand to be heard, and how near a foe stops him
const LOW = 0.15;              // what no gun takes from it
const GETS_UP = [0.75, 0.55];  // with how much of itself, the first time and the second
const MANY = { keeper: 2.6, veteran: 2.2, iron_vow: 1.8 };

const c15TheUnremembered = {
  id: 'c15_the_eighty_six',
  level: 5.2,
  summary: 'Night 30. Ninety-one lockers, five of them answered for. The rest have heard the barge\'s horn too.',
  bonus: [
    hearth(40),
    { id: 'ladder', kind: 'manual', label: 'Keep it off the ladder until it is heard', target: 1 },
    { id: 'place', kind: 'manual', label: 'Never let Orrin lose his place', target: 1 },
  ],

  phases: [
    {
      id: 'lockers',
      label: 'Ninety-one lockers',
      clock: 'held',
      rally: 'well',
      cutscene: { id: 'lockers', at: 'well', title: 'Ninety-one grey doors', subtitle: 'The bunks have been cut out. The lamps have been cut out. Nobody has touched the lockers.', speaker: 'narrator', ttl: 6 },
      objectives: [
        { id: 'doors', kind: 'beacon', label: 'Each of the Five opens their own', target: 5 },
        { id: 'hear', kind: 'manual', label: 'What was left in them', target: 1 },
      ],
      beacons: Object.entries(LOCKERS).map(([no, l]) => marker(`locker_${no}`, l, l.label, { kind: 'locker', r: BY_HOOK })),
      say: C15('start'),
      onStep: openThem,
    },

    // The third Tyrant's night. The pack goes to the Rise, and there is no Tyrant in it.
    {
      id: 'wait',
      label: 'Night 30: it is not coming',
      begin: 'night',
      objectives: [
        { id: 'listen', kind: 'timer', label: 'Wait for the Sovereign', target: 12 },
        { id: 'hear', kind: 'manual', label: 'Listen to the guns on the Rise', target: 3 },
      ],
      say: C15('phase_1'),
      onStep: ctx => hearOut(ctx),
    },

    {
      id: 'chorus',
      label: 'The Chorus',
      objectives: [{ id: 'down', kind: 'manual', label: 'Put it down, and see if it stays down', target: 2 }],
      waves: [{ at: 14, every: 13, types: { skitter: 5 }, near: 'well', radius: 460 }],
      hard: [{ at: 20, every: 17, types: { spitter: 3, breaker: 1 }, near: 'well', radius: 460 }],
      vow: [{ at: 26, every: 26, types: { breaker: 2 }, near: 'well', radius: 460 }],
      onStep: itGetsUp,
    },

    {
      id: 'manifest',
      label: 'The manifest of ninety-one',
      objectives: [
        { id: 'list', kind: 'beacon', label: 'Fetch the list from the ladder', target: 1 },
        { id: 'names', kind: 'manual', label: 'Keep Orrin by the Chorus, and foes away from him', target: ALL_HANDS },
        holdUntilDawn,
      ],
      beacons: [marker('list', LADDER, 'Joss with the list', { kind: 'crate', r: 110, hold: 1.5 })],
      say: C15('phase_3'),
      waves: [{ at: 7, every: 9, count: 7, types: { skitter: 5 }, near: 'well', radius: 440 }],
      hard: [{ at: 14, every: 13, count: 4, types: { spitter: 2, skitter: 3 }, near: 'well', radius: 440 }],
      vow: [{ at: 30, types: { breaker: 2 }, near: 'well', radius: 440 }],
      onStep: goodEvening,
    },

    lastWord('Why has it gone so quiet?', C15('last_word')),
  ],

  triggers: [
    { on: 'down', side: 'own', say: C15('hero_down') },
    { on: 'ember', at: 35, say: C15('ember_low') },
    { on: 'kill', count: 6, say: C15('first_blood') },
  ],

  hooks: {
    onStart(ctx) {
      standingHold(ctx);
      ctx.s.coreSpawned = ctx.s.shrineSpawned = true;
    },

    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      const { s, vars, helpers } = ctx;
      if (phase.id === 'wait') {
        s.spawn = s.spawn.filter(sp => sp.type !== 'chorus'); // it does not come with the Tide
        holdTheNight(ctx);
        for (const k of [COG, FORGE]) Object.assign(heroOf(ctx, k), { x: PLACES.rise.x + (k - 3.5) * 120, y: PLACES.rise.y + 90, drift: undefined }); // "They have left Cog and Forge to hold the Rise"
      }
      if (phase.id === 'chorus') {
        const it = helpers.spawnEnemy(s, 'chorus', ctx.team, PLACES.well.x, PLACES.well.y - 60), more = MANY[ctx.difficulty.id];
        Object.assign(it, { hp: it.hp * more, max: it.max * more });
        vars.chorus = it.id;
        bind(ctx, [it], LADDER, 40, 80);
        helpers.addFx(s, 'ring', it.x, it.y, 300, -1);
        ctx.cutscene({ id: 'c15_chorus', at: 'well', title: 'The Chorus', subtitle: 'Where the head should be there is a face, almost. Then it is a different one. It turns round once, on the spot, looking for something.', speaker: 'chorus', ttl: 7 });
        tell(ctx, C15, 'boss_arrival');
      }
    },

    onStep(ctx) {
      hardWaves(ctx);
      rootlight(ctx, FIRST_LIGHT + WIDER);
      walkTheBound(ctx);
    },

    onEvent(ctx, e) {
      const { vars } = ctx;
      noneRise(ctx, e);
      if (e.on === 'beacon' && e.id.startsWith('locker_')) tell(ctx, C15, e.id);
      if (e.on === 'kill' && e.id === vars.chorus) standAgain(ctx); // whatever it was that hit it
    },

    directive(ctx, hero) {
      const k = hero.i % 5, { phase, s, c } = ctx, clock = c.rt?.clock ?? 0, { well } = PLACES;
      if (phase.id === 'lockers') {
        const mine = c.beacons?.find(b => !b.done && LOCKERS[b.id.slice(7)]?.k === k) ?? (clock > 60 ? c.beacons?.find(b => !b.done) : undefined);
        return mine ? { ...at(mine), stopAt: 40, transit: true } : { ...well, stopAt: 120, transit: true };
      }
      if (k === COG || k === FORGE) return undefined; // the hill
      const it = s.enemies.find(e => e.type === 'chorus' && !e.dead);
      if (phase.id === 'wait') return { ...well, stopAt: 110, transit: true };
      if (phase.id === 'chorus' && it) return { x: it.x + (LADDER.x - it.x) * 0.3, y: it.y + (LADDER.y - it.y) * 0.3, stopAt: k === ANVIL ? 60 : 210, transit: k === ANVIL };
      if (phase.id === 'manifest' && it) {
        const list = c.beacons?.find(b => b.id === 'list');
        if (!list?.done) return k === DART || clock > 25 ? { ...LADDER, stopAt: 40, transit: true } : { ...at(it), stopAt: 150, transit: true };
        return { ...at(it), stopAt: k === ANVIL ? 120 : 170, transit: true };
      }
      return undefined;
    },
  },
};

/** One key each. After a while somebody else turns it for whoever cannot. They wait for each other to finish talking. */
function openThem(ctx) {
  const { clock } = ctx, crew = ctx.heroes();
  if (ctx.rt.queue.length < 2) {
    const b = ctx.c.beacons.find(o => !o.done && near(crew, o, 95).some(h => h.i % 5 === LOCKERS[o.id.slice(7)].k || clock > 60));
    if (b) warm(ctx, b, 1.5);
  }
  if (isDone(ctx, 'doors') && silent(ctx)) ctx.objective('hear', { cur: 1 });
}

const theChorus = ctx => ctx.s.enemies.find(e => e.id === ctx.vars.chorus && !e.dead);

/** Down, and then not. It has eighty-six pairs of hands to get up with. */
function standAgain(ctx) {
  const { s, vars, helpers, phase } = ctx, fell = s.enemies.find(e => e.id === vars.chorus);
  const was = fell ?? vars.stood ?? PLACES.well;
  if (fell?.dead || !fell) {
    const it = helpers.spawnEnemy(s, 'chorus', ctx.team, was.x, was.y);
    Object.assign(it, { max: vars.whole ?? it.max, hp: 1, stance: 'patch' });
    vars.chorus = it.id;
    bind(ctx, [it], LADDER, 40, 80);
  }
  const it = theChorus(ctx);
  if (phase.id !== 'chorus') return void (it.hp = Math.max(it.hp, it.max * 0.1));
  vars.falls = (vars.falls ?? 0) + 1;
  it.hp = it.max * (GETS_UP[vars.falls - 1] ?? GETS_UP[1]);
  it.stun = 3;
  helpers.addFx(s, 'ring', it.x, it.y, 260, -1);
  advance(ctx, 'down');
  tell(ctx, C15, vars.falls === 1 ? 'phase_2' : 'barge');
}

/** Orrin's gate, Sael's run, Imre's left hand. It has its back to the fire, and it is trying to get on. */
function itGetsUp(ctx) {
  const { s, vars, helpers } = ctx, it = theChorus(ctx);
  if (!it) return;
  vars.whole = it.max;
  vars.stood = { x: it.x, y: it.y };
  tell(ctx, C15, `stance_${it.stance}`);
  if (it.hp <= it.max * LOW) return standAgain(ctx);
  if (gap(it, LADDER) > 70) return;
  // It means nobody any harm. It weighs what eighty-six people weigh.
  vars.climbed = true;
  tell(ctx, C15, 'ladder');
  if (beat(ctx, 1.5)) {
    helpers.addFx(s, 'ring', LADDER.x, LADDER.y, 130, -1);
    for (const h of near(ctx.heroes(), LADDER, 130)) helpers.hurtHero(s, h, 18, -1, -1);
  }
}

/** The one thing nobody has tried. He waits after each until he has been answered, and he cannot do it and hold the plate. */
function goodEvening(ctx) {
  const { s, vars, helpers, clock, dt } = ctx, it = theChorus(ctx);
  dawnIsHere(ctx);
  if (!it) return;
  const row = ctx.c.objectives.find(o => o.id === 'names');
  it.hp = Math.max(it.hp, it.max * 0.1, 1);
  if (!isDone(ctx, 'list')) {
    if (clock > 45) for (const b of ctx.c.beacons) b.done = true;
    it.stun = Math.max(it.stun, near(ctx.heroes(), it, 260).length ? 0.3 : 0);
    return;
  }
  it.stun = Math.max(it.stun, 0.3);
  it.hp = Math.max(1, it.max * Math.max(0.05, 0.55 * (1 - row.cur / ALL_HANDS)));
  const anvil = heroOf(ctx, ANVIL), reader = anvil.alive && gap(anvil, it) < EARSHOT ? anvil : null;
  const pressed = reader && near(foes(ctx).filter(e => e !== it), reader, AT_HIS_BACK).length > 0;
  if (!reader || pressed) {
    if (row.cur > 1) {
      vars.lostPlace = true;
      tell(ctx, C15, 'broken_off');
    }
    return;
  }
  const before = Math.floor(row.cur);
  advance(ctx, 'names', READS * dt);
  const now = Math.floor(row.cur);
  if (now === before) return;
  if (now % 2 === 0) helpers.addFx(s, 'power', it.x + (ctx.random() - 0.5) * 60, it.y - 20 - (now % 5) * 18, 20, -1); // up past the lamps, and in under the ribs
  if (now >= 2) tell(ctx, C15, 'names_first');
  if (now >= 34) tell(ctx, C15, 'names_hob');
  if (now >= 66) tell(ctx, C15, 'names_aske');
  if (!row.done) return;
  s.enemies = s.enemies.filter(e => e !== it); // quieted. Nobody killed it
  helpers.addFx(s, 'unity', it.x, it.y, 200, -1);
  letItDawn(ctx);
  if (!vars.climbed) ctx.objective('ladder', { cur: 1 });
  if (!vars.lostPlace) {
    ctx.objective('place', { cur: 1 });
    tell(ctx, C15, 'secondary_done');
  }
  ctx.cutscene({ id: 'c15_all_hands', at: LADDER, title: 'All hands', subtitle: 'He folds up the paper. He puts out his own hand, the big one, down to the ash, and he shakes it.', speaker: 'anvil', ttl: 8 });
  tell(ctx, C15, 'all_hands');
}

// ---------------------------------------------------------------- c16_three_weights: Day and Night 32

const C16 = voice('c16_three_weights');
const SEATS = { // [the three of them, in the order the holds have always been read]
  rise: { x: 1800, y: 1010, label: 'Dessa at the Rise', ks: [ANVIL, COG] },
  point: { x: 2560, y: 2230, label: 'Corin at the Point', ks: [DART, FORGE] },
  step: { x: 1040, y: 2230, label: 'Tamsin at the Greenstep', ks: [PATCH] },
};
const SEAT_IDS = Object.keys(SEATS);
const SHOWN = {
  step: { title: 'A hole as wide as a thumb', subtitle: 'Black glass where the fire was. Straight over the pear tree, in the grey, there is another colour.', speaker: 'tamsin' },
  point: { title: 'Facing out to sea', subtitle: 'The water is flat, and as deep as a person. There is something standing on the bottom, in rows.', speaker: 'corin' },
  rise: { title: 'It goes a bit slower each night', subtitle: 'A letter from Nineteen, folded small, and read so often that it opens by itself.', speaker: 'dessa' },
};
const AT_THE_LAMP = 110;
const ONE_BREATH = 5;          // seconds from the note until a lamp lit alone gutters
const CATCHES = 1.2;           // seconds for a lamp to take
const BY_THEMSELVES = 6;       // seconds of all three manned before the boats blow it unasked
const THE_WHOLE_TIDE = { keeper: 15, veteran: 18, iron_vow: 22 }; // what comes up each time, and the dark seats share it out
const TIDE_EVERY = 8;
const QUIET = 36;              // four hours of it
const ITS_ROPE = { keeper: 14, veteran: 12, iron_vow: 10 };
const IN_THE_SHALLOWS = { x: 2690, y: 2330 };

const c16ThreeWeights = {
  id: 'c16_three_weights',
  level: 5.3,
  summary: 'Day 32. Three captains, three answers, and three lamps that have to be lit in one breath.',
  bonus: [
    { id: 'first', kind: 'manual', label: 'Light all three on the first call', target: 1 },
    { id: 'hands', kind: 'manual', label: 'Build or raise 3 works while it is quiet', target: 3 },
    { id: 'upright', kind: 'manual', label: 'Never let the blue lamp lean past half', target: 1 },
  ],

  phases: [
    {
      id: 'seats',
      label: 'Three old seats',
      clock: 'held',
      objectives: [
        { id: 'seats', kind: 'beacon', label: 'See what each captain has to show you', target: 3 },
        { id: 'hear', kind: 'manual', label: 'Hear all three out', target: 1 },
      ],
      beacons: SEAT_IDS.map(id => marker(`seat_${id}`, SEATS[id], SEATS[id].label, { kind: 'lamp', r: BY_HOOK })),
      say: C16('start'),
      onStep: whatTheyShow,
    },

    {
      id: 'breath',
      label: 'Night 32: in one breath',
      begin: 'night',
      objectives: [{ id: 'lamps', kind: 'beacon', label: 'Hands at all three lamps, then blow Level', target: 3 }],
      beacons: SEAT_IDS.map(id => marker(`lamp_${id}`, SEATS[id], { rise: 'The Rise', point: 'Breakwater Point', step: 'The Greenstep' }[id], { kind: 'lamp', r: BY_HOOK })),
      say: C16('phase_1'),
      onStep: oneBreath,
    },

    // The only quiet there has been in a month.
    {
      id: 'both_hands',
      label: 'Both hands',
      objectives: [{ id: 'quiet', kind: 'timer', label: 'Four hours with nobody shooting', target: QUIET }],
      beacons: litLamps(),
      say: C16('phase_2'),
      onStep: hammers,
    },

    {
      id: 'shallows',
      label: 'Outside the light',
      objectives: [
        { id: 'dragger', kind: 'manual', label: 'Break the thing with the rope', target: 1 },
        { id: 'stand', kind: 'manual', label: 'Hold the blue lamp up', target: 20 },
        holdUntilDawn,
      ],
      beacons: litLamps(),
      say: C16('phase_3'),
      waves: [{ at: 6, every: 8, count: 6, types: { skitter: 6 }, near: IN_THE_SHALLOWS, radius: 70 }],
      hard: [{ at: 12, every: 12, count: 4, types: { skitter: 3, spitter: 2 }, near: IN_THE_SHALLOWS, radius: 70 }],
      vow: [{ at: 20, every: 20, count: 2, types: { breaker: 2 }, near: IN_THE_SHALLOWS, radius: 70 }],
      onStep: doingItBack,
    },

    lastWord('One has got to go first', C16('morning')),
  ],

  triggers: [
    { on: 'down', side: 'own', say: C16('hero_down') },
    { on: 'ember', at: 40, say: C16('ember_low') },
  ],

  hooks: {
    onStart(ctx) {
      standingHold(ctx);
      ctx.s.coreSpawned = ctx.s.shrineSpawned = true;
    },

    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      const { s, vars } = ctx;
      if (phase.id === 'breath') {
        s.spawn = []; // what comes tonight comes out of the seats
        holdTheNight(ctx);
      }
      if (phase.id === 'both_hands') {
        vars.built = handiwork(ctx);
        ctx.scrap(180);
      }
      if (phase.id === 'shallows') {
        const it = ctx.helpers.spawnEnemy(s, 'tetherer', ctx.team, IN_THE_SHALLOWS.x, IN_THE_SHALLOWS.y), more = ITS_ROPE[ctx.difficulty.id];
        Object.assign(it, { hp: it.hp * more, max: it.max * more });
        vars.dragger = it.id;
        vars.lean = 0.15;
        bind(ctx, [it], SEATS.point, 135, 0);
        ctx.cutscene({ id: 'c16_shallows', at: IN_THE_SHALLOWS, title: 'It has a rope', subtitle: 'Low and wide, in the shallows, outside the light. It swings something round and round, and lets go.', speaker: 'dart', ttl: 6 });
        tell(ctx, C16, 'boss_arrival');
      }
    },

    onStep(ctx) {
      hardWaves(ctx);
      rootlight(ctx, FIRST_LIGHT + 2 * WIDER);
      walkTheBound(ctx);
    },

    onEvent(ctx, e) {
      const { vars, phase } = ctx;
      noneRise(ctx, e);
      if (e.on === 'horn' && e.call === 'level' && (phase.id === 'breath' || phase.id === 'shallows')) theNote(ctx);
      if (e.on === 'kill' && phase.id === 'breath') tell(ctx, C16, 'first_blood');
      if (e.on === 'kill' && e.id === vars.dragger) {
        ctx.objective('dragger', { cur: 1 });
        tell(ctx, C16, 'stands_up');
      }
    },

    directive(ctx, hero) {
      const k = hero.i % 5, { phase, c } = ctx, clock = c.rt?.clock ?? 0;
      if (phase.id === 'seats' || phase.id === 'breath') {
        const dark = (c.beacons ?? []).filter(b => !b.done);
        const mine = dark.find(b => SEATS[b.id.slice(5)].ks.includes(k)) ?? (phase.id === 'seats' && clock > 12 ? dark[k % dark.length] : undefined);
        const empty = clock > 25 ? dark.find(b => !near(ctx.s.heroes.filter(h => h.team === hero.team && h.alive && h !== hero), b, 300).length) : undefined; // nobody has gone to that one
        const go = k === COG && empty ? empty : mine;
        return go ? { ...at(go), stopAt: 45, transit: true } : null;
      }
      if (phase.id === 'shallows' && !(isDone(ctx, 'stand') && isDone(ctx, 'dragger'))) {
        if (k === COG) return null; // somebody stays with the fire
        return { ...at(SEATS.point), stopAt: k === ANVIL || k === PATCH ? 50 : 100, transit: true };
      }
      return undefined;
    },
  },
};

function litLamps() {
  return SEAT_IDS.map(id => marker(`lit_${id}`, SEATS[id], { rise: 'Amber', point: 'Azure', step: 'Jade' }[id], { kind: 'lamp', r: BY_HOOK }));
}

/** Each of them gets one thing, three lines and the same time. They wait for each other to finish. */
function whatTheyShow(ctx) {
  const b = silent(ctx) || ctx.rt.queue.length < 1 ? ctx.c.beacons.find(o => !o.done && near(ctx.heroes(), o, AT_THE_LAMP).length) : null;
  if (b && warm(ctx, b, 2)) {
    const id = b.id.slice(5);
    ctx.cutscene({ id: `c16_${id}`, at: SEATS[id], ttl: 6, ...SHOWN[id] });
    tell(ctx, C16, b.id);
  }
  if (isDone(ctx, 'seats') && silent(ctx)) ctx.objective('hear', { cur: 1 });
}

/** The fourth call. For one breath after it, a lamp with a hero at it will catch. */
function theNote(ctx) {
  const { s, vars, ember } = ctx;
  if (vars.breath > 0) return;
  vars.breath = ONE_BREATH;
  vars.calls = (vars.calls ?? 0) + 1;
  for (const o of [ember, ...Object.values(SEATS)]) ctx.helpers.addFx(s, 'ring', o.x, o.y, 320, ctx.team);
}

/** The lot of them, out of whatever seats are dark. */
function outOfTheDark(ctx, dark) {
  const spent = Math.min(0.5, Math.max(0, ctx.clock - 60) / 200); // it has only so much to send
  const n = Math.round(THE_WHOLE_TIDE[ctx.difficulty.id] * (1 - spent) / dark.length), types = { skitter: Math.ceil(n * 0.7), spitter: Math.floor(n * 0.2), breaker: Math.max(0, n - Math.ceil(n * 0.7) - Math.floor(n * 0.2)) };
  for (const id of dark) ctx.spawnWave({ types, near: SEATS[id], radius: 210 });
  if (dark.length === 1) tell(ctx, C16, 'one_dark');
}

function oneBreath(ctx) {
  const { s, vars, dt } = ctx, lamps = ctx.c.beacons, crew = ctx.heroes();
  const manned = lamps.filter(b => near(crew, b, AT_THE_LAMP).length && !near(foes(ctx), b, 85).length); // nobody lights a lamp with something at their back
  vars.manned = manned.length === 3 ? (vars.manned ?? 0) + dt : 0;
  if (!(vars.breath > 0) && vars.manned > BY_THEMSELVES) theNote(ctx);
  if (vars.breath > 0) {
    for (const b of manned) if (warm(ctx, b, CATCHES)) ctx.helpers.addFx(s, 'power', b.x, b.y, 90, -1);
    vars.breath -= dt;
    if (lamps.every(b => b.done)) return threeLamps(ctx);
    if (vars.breath <= 0) { // not together. They gutter, and what was coming up in three places comes up in what was left
      const dark = lamps.filter(b => !b.done).map(b => b.id.slice(5));
      if (dark.length < 3) {
        outOfTheDark(ctx, dark);
        for (const b of lamps) if (b.done) ctx.helpers.addFx(s, 'pop', b.x, b.y, 60, -1);
      }
      for (const b of lamps) Object.assign(b, { done: false, prog: undefined });
      tell(ctx, C16, 'gutter');
    }
  }
  if (beat(ctx, TIDE_EVERY) || once(ctx, 'dusk')) outOfTheDark(ctx, SEAT_IDS.filter(id => !beaconOf(ctx, `lamp_${id}`).done));
}

function threeLamps(ctx) {
  const { s, vars } = ctx;
  vars.breath = 0;
  if (vars.calls === 1) {
    ctx.objective('first', { cur: 1 });
    tell(ctx, C16, 'secondary_done');
  }
  for (const at of Object.values(SEATS)) ctx.helpers.addFx(s, 'unity', at.x, at.y, 200, -1);
  ctx.cutscene({ id: 'three_lamps', at: 'well', title: 'Three lights', subtitle: 'South-west. South-east. Here. One for each hold, and nobody living has ever seen all three of them the same colour.', speaker: 'narrator', ttl: 8 });
}

const handiwork = ctx => works(ctx).reduce((n, st) => n + (st.tier ?? 1), 0);

/** Ninety-four people with both hands. Every few seconds something in the hold is whole again. */
function hammers(ctx) {
  for (const b of ctx.c.beacons) b.done = true;
  if (beat(ctx, 3)) {
    const worst = works(ctx).filter(st => st.hp < st.max).sort((a, b) => a.hp / a.max - b.hp / b.max || a.id - b.id)[0];
    if (worst) {
      worst.hp = worst.max;
      ctx.helpers.addFx(ctx.s, 'fix', worst.x, worst.y, 34, ctx.team);
    }
  }
  const more = handiwork(ctx) - ctx.vars.built;
  if (more > 0) ctx.objective('hands', { cur: Math.min(3, more) });
}

/** It pulls the lamp over, and whoever stands by it holds it up. Out, the whole of the Tide has one place to come from. */
function doingItBack(ctx) {
  const { s, vars, dt, helpers, clock } = ctx, lamp = beaconOf(ctx, 'lit_point'), it = s.enemies.find(e => e.id === vars.dragger && !e.dead);
  dawnIsHere(ctx);
  for (const b of ctx.c.beacons) if (b !== lamp) b.done = true;
  if (s.phase === 'day') return;
  const hands = Math.min(3, near(ctx.heroes(), lamp, 130).length);
  if (vars.out) { // relit as it was lit: hands on it, and the note
    if (beat(ctx, TIDE_EVERY)) outOfTheDark(ctx, ['point']);
    vars.manned = hands ? (vars.manned ?? 0) + dt : 0;
    if (vars.manned > BY_THEMSELVES) theNote(ctx);
    vars.breath = Math.max(0, (vars.breath ?? 0) - dt);
    lamp.done = false;
    if (vars.breath > 0 && hands && warm(ctx, lamp, CATCHES)) Object.assign(vars, { out: false, lean: 0.4 });
    return;
  }
  vars.lean = Math.max(0, Math.min(1, vars.lean + dt * ((it ? 0.035 : -0.05) - hands * 0.045)));
  if (vars.lean > 0.5) vars.leaned = true;
  lamp.done = vars.lean < 0.05;
  lamp.prog = lamp.done ? undefined : 1 - vars.lean;
  if (it && beat(ctx, 0.5)) helpers.addFx(s, 'tether', it.x, it.y, gap(it, lamp), -1).aim = Math.atan2(lamp.y - it.y, lamp.x - it.x);
  if (hands) advance(ctx, 'stand', dt);
  if (isDone(ctx, 'stand')) tell(ctx, C16, 'lamp_held');
  if (vars.lean >= 1) {
    Object.assign(vars, { out: true, manned: 0, breath: 0 });
    helpers.addFx(s, 'pop', lamp.x, lamp.y, 90, -1);
    outOfTheDark(ctx, ['point']);
  }
  if (!it && isDone(ctx, 'stand') && clock > 50 && once(ctx, 'dawn')) {
    if (!vars.leaned) ctx.objective('upright', { cur: 1 });
    letItDawn(ctx);
  }
}

registerMissionPack([c13PearWhip, c14Mooring, c15TheUnremembered, c16ThreeWeights]);
