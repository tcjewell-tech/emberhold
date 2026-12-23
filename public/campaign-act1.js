// Act I, 262 D.: Landfall, the Count, the Mantle and the Blood Moon. Wren Odell comes to the Greenstep and learns the hold.
// Contract: .audit/campaign-spec.md, section 5. Everything a mission must remember is in ctx.vars, so a checkpoint and a
// replay bring it back. The kit at the head of campaign-prologue.js does what the two eras have in common.

import { registerMissionPack, PLACES } from './campaign.js';
import {
  voice, line, once, isDone, advance, near, spot, marker, addMarker, raise, find, fell, sayFirstDone, shareMarkers, sendNearest, hardWaves, draftPhase, notYet,
} from './campaign-prologue.js';

const ANVIL = 0, DART = 1, COG = 3, FORGE = 4;
const LAMP = { x: 960, y: 2290 }; // the lamp stand on the seat's own terrace, on the side the Tide comes from

/** Bots: the Engineer is left to build until the phase has its works; the rest do what the phase asks. */
const cogBuilds = (ctx, hero, id) => (hero.team === ctx.team && hero.i % 5 === COG && !isDone(ctx, id) ? null : undefined);

// ---------------------------------------------------------------- c01_landfall: Day 1 to dusk, 262 D.

const C1 = voice('c01_landfall');
const LOW_LAMP = { x: 1010, y: 2230 }, THIRD_TERRACE = { x: 720, y: 2180 }, HEARTH_LAMP = { x: 960, y: 2470 };

// What each stake becomes when somebody stands at it. The Walls leave the corners open; the Spikes go in the corners.
const C1_WORKS = {
  wall_north: { type: 'wall', cells: [[-1, -5], [0, -5], [1, -5]] },
  wall_east: { type: 'wall', cells: [[4, -2], [4, -1], [4, 0]] },
  wall_west: { type: 'wall', cells: [[-5, -2], [-5, -1], [-5, 0]] },
  gap_north_east: { type: 'spikes', cells: [[3, -5], [4, -5], [4, -4], [5, -5]] },
  gap_south_east: { type: 'spikes', cells: [[4, 3], [4, 4], [3, 4], [5, 4]] },
};

const c01Landfall = {
  id: 'c01_landfall',
  bonus: [
    { id: 'hearth', kind: 'ember', label: 'Keep the Ember above 90%', target: 90 },
    { id: 'falls', kind: 'deaths', label: 'No more than 2 falls', target: 2 },
    { id: 'gather', kind: 'scrap', label: 'Gather 100 Scrap', target: 100 },
    { id: 'seedlings', kind: 'manual', label: 'Bed in the frost-kale and the pear whip', target: 2 },
  ],

  phases: [
    // Five things to do on seven terraces, and five pairs of hands. The seedlings are the two nobody has to do.
    {
      id: 'shore',
      label: 'The seven terraces',
      clock: 'held',
      rally: HEARTH_LAMP,
      objectives: [
        { id: 'lamps', kind: 'manual', label: 'Light the terrace lamps', target: 3 },
        { id: 'door', kind: 'scrap', label: 'Strip the tram door for 30 Scrap', target: 30 },
      ],
      beacons: [
        marker('lamp_low', LOW_LAMP, 'Low lamp', { kind: 'lamp', hold: 3 }),
        marker('lamp_third', THIRD_TERRACE, 'Third terrace', { kind: 'lamp', hold: 3 }),
        marker('lamp_hearth', HEARTH_LAMP, 'Hearth lamp', { kind: 'lamp', hold: 3 }),
        marker('seed_kale', { x: 600, y: 2210 }, 'Frost-kale bed', { kind: 'seed', hold: 4 }),
        marker('seed_pear', { x: 690, y: 2060 }, 'Pear whip', { kind: 'seed', hold: 4 }),
      ],
      say: C1('start'),
      triggers: [
        { on: 'time', at: 12, say: line('cog', 'Hold this. Sixty Scrap. It is always sixty. Do not put your hands in anything that hums.') },
      ],
    },

    {
      id: 'walls',
      label: 'Walls first',
      clock: 'held',
      objectives: [
        { id: 'courses', kind: 'beacon', label: 'Pace out the Walls', target: 3 },
        { id: 'gun', kind: 'build', type: 'turret', label: 'Raise 2 Turrets behind them', target: 2 },
      ],
      beacons: [
        marker('wall_north', spot('greenstep', 0, -5), 'North Wall'),
        marker('wall_east', spot('greenstep', 4, -1), 'East Wall'),
        marker('wall_west', spot('greenstep', -5, -1), 'West Wall'),
      ],
      say: C1('phase_1'),
    },

    {
      id: 'gaps',
      label: 'A thorn hedge in iron',
      clock: 'held',
      objectives: [
        { id: 'hedge', kind: 'beacon', label: 'Lay Spikes in the gaps', target: 2 },
        { id: 'works', kind: 'build', label: 'Have 20 works standing', target: 20 },
      ],
      beacons: [
        marker('gap_north_east', spot('greenstep', 4, -5), 'Well-side gap'),
        marker('gap_south_east', spot('greenstep', 4, 4), 'Shore-side gap'),
      ],
      say: C1('phase_2'),
    },

    {
      id: 'lamp',
      label: 'You hold a lamp',
      clock: 'held',
      objectives: [{ id: 'stand', kind: 'hold', label: 'Take your place at the lamp', target: 6, at: LAMP, r: 110 }],
      say: C1('phase_3'),
    },

    // Chapter 1 ends as the ground first stands up. The rest of that night, and its count, are c02_the_count.
    {
      id: 'dusk',
      label: 'The ground stands up',
      begin: 'night',
      objectives: [
        { id: 'rise', kind: 'timer', label: 'Hold your lamp while the first ones rise', target: 30 },
        { id: 'count', kind: 'hold', label: 'Keep a hand on the lamp', target: 20, at: LAMP, r: 130, optional: true },
        { id: 'relight', kind: 'manual', label: 'Relight the low lamp', target: 1, optional: true },
      ],
      cutscene: { id: 'c01_dusk', at: LAMP, title: 'Dusk', subtitle: 'The sun slides under. Twenty paces out, the ground goes soft and begins to stand up.', ttl: 6 },
      waves: [
        { at: 4, types: { skitter: 5 }, near: LOW_LAMP, radius: 260 },
        { at: 16, types: { skitter: 7 }, near: 'hold', radius: 440 },
      ],
      hard: [{ at: 6, every: 8, count: 3, types: { skitter: 9 }, near: 'hold', radius: 380 }],
      vow: [{ at: 12, every: 9, count: 2, types: { skitter: 8 }, near: 'hold', radius: 380 }],
      triggers: [{ on: 'time', at: 15, say: C1('boss_arrival') }],
    },
    // No objectives: ends once everything queued has been said, so victory cuts no line off.
    { id: 'last_word', label: 'The ground stands up', objectives: [], emberSafe: true, checkpoint: false },
  ],

  triggers: [
    { on: 'kill', say: C1('first_blood') },
    { on: 'down', side: 'own', say: C1('hero_down') },
    { on: 'ember', at: 35, say: C1('ember_low') },
  ],

  hooks: {
    onStep(ctx) {
      notYet(ctx, 'frost');
      hardWaves(ctx);
      sayFirstDone(ctx, ['seedlings'], C1('secondary_done'));
      // The wind takes the low lamp, once, and somebody has to walk out to it.
      if (ctx.phase.id === 'dusk' && ctx.clock > 8 && once(ctx, 'low_lamp')) {
        addMarker(ctx, 'relight', LOW_LAMP, 'Low lamp, out', 'lamp');
        ctx.say(line('tamsin', 'Low lamp is out. What is in the dark there is in the dark. Somebody quick.'));
      }
    },

    onEvent(ctx, e) {
      if (e.on !== 'beacon') return;
      const work = C1_WORKS[e.id];
      if (work) raise(ctx, work.type, 'greenstep', work.cells);
      else if (e.id.startsWith('seed_')) advance(ctx, 'seedlings');
      else if (e.id.startsWith('lamp_')) advance(ctx, 'lamps');
      else if (e.id === 'relight') {
        advance(ctx, 'relight');
        find(ctx, 15, near(ctx.heroes(), LOW_LAMP, 120)[0]);
      }
    },

    directive(ctx, hero) {
      switch (ctx.phase.id) {
        case 'shore': return shareMarkers(ctx, hero);
        case 'walls': case 'gaps': return shareMarkers(ctx, hero, true);
        case 'dusk': return sendNearest(ctx, hero, ctx.c.beacons?.find(b => !b.done), 1) ?? null; // the lamp is a player's errand, not a bot's post
        default: return undefined;
      }
    },
  },
};

// ---------------------------------------------------------------- c02_the_count: Night 1 and the second dawn

const C2 = voice('c02_the_count');
const EIGHT_BREATHS = 8;

const c02TheCount = {
  id: 'c02_the_count',
  level: 1, // the first night sends the plain ones: no Spitters yet
  bonus: [
    { id: 'hearth', kind: 'ember', label: 'Keep the Ember above 80%', target: 80 },
    { id: 'falls', kind: 'deaths', label: 'No more than 3 falls', target: 3 },
    { id: 'tally', kind: 'kill', label: 'Count to sixty', target: 60 },
    { id: 'standing', kind: 'manual', label: 'Lose no piece on the first night', target: 1 },
  ],

  phases: [
    {
      id: 'prep',
      label: 'Before the lamp',
      clock: 'held',
      objectives: [
        { id: 'works', kind: 'build', label: 'Raise 5 works at the hold', target: 5 },
        { id: 'post', kind: 'hold', label: 'Stand at the lamp', target: 4, at: LAMP, r: 110 },
      ],
      say: [
        line('tamsin', 'Hold the lamp and count. Out loud. The best anyone has managed is fourteen.'),
        line('wren', 'Fourteen what?'),
      ],
    },

    // Night 1. In the middle of it Dart goes out too far, and Wren learns what eight breaths are for.
    {
      id: 'first',
      label: 'Night 1: count them',
      begin: 'night',
      surges: { count: 3, every: 18 },
      objectives: [
        { id: 'dawn', kind: 'night', label: 'Hold until dawn', target: 1 },
        { id: 'breaths', kind: 'manual', label: 'Count eight breaths for Dart', target: EIGHT_BREATHS },
      ],
      say: C2('start'),
      waves: [
        { at: 26, types: { skitter: 7 }, near: LAMP, radius: 420 },
        { at: 40, types: { skitter: 9 }, near: 'hold', radius: 440 },
      ],
      hard: [{ at: 10, every: 13, count: 4, types: { skitter: 9 }, near: 'hold', radius: 380 }],
      vow: [{ at: 18, every: 16, count: 3, types: { skitter: 10 }, near: 'hold', radius: 380 }],
      triggers: [
        { on: 'time', at: 34, say: C2('boss_arrival') },
        { on: 'time', at: 48, say: C2('phase_3') },
      ],
    },

    draftPhase('The dawn offering', {
      say: [
        line('tamsin', 'Watch the green. It holds out three things to each of them, and each takes one. Nobody knows why.'),
        line('wren', 'It is warm. It is all warm.'),
      ],
    }),
  ],

  triggers: [
    { on: 'kill', count: 5, say: C2('phase_1') },
    { on: 'kill', count: 60, say: C2('phase_2') },
    { on: 'ember', at: 35, say: C2('ember_low') },
  ],

  hooks: {
    onStep(ctx) {
      notYet(ctx, 'frost');
      hardWaves(ctx);
      if (ctx.phase.id === 'first') dartGoesOut(ctx);
    },

    onEvent(ctx, e) {
      const { vars } = ctx;
      if (e.on === 'dusk') vars.raised ??= ctx.s.structs.filter(st => st.team === ctx.team).map(st => st.id);
      if (e.on === 'dawn' && once(ctx, 'first_dawn')) {
        if (vars.raised?.every(id => ctx.s.structs.some(st => st.id === id))) {
          ctx.objective('standing', { cur: 1 });
          ctx.say(C2('secondary_done'));
        } else ctx.objective('standing', { label: 'A piece was lost on the first night' });
      }
      // Dart's own fall has its own lines.
      if (e.on === 'down' && e.team === ctx.team && vars.dart !== 'falling' && once(ctx, 'hero_down')) ctx.say(C2('hero_down'));
    },

    directive(ctx, hero) {
      return ctx.phase.id === 'prep' ? cogBuilds(ctx, hero, 'works') : undefined;
    },
  },
};

/** Thirteen seconds in, four of them close on Dart. A little later she is down; eight breaths later she is not. */
function dartGoesOut(ctx) {
  const { s, vars, clock } = ctx, h = s.heroes[ctx.team * 5 + DART];
  if (!vars.dart && clock > 13 && h.alive) {
    vars.dart = 'out';
    ctx.spawnWave({ types: { skitter: 4 }, near: { x: h.x, y: h.y }, radius: 130 });
  } else if (vars.dart === 'out' && clock > 15) {
    vars.dart = 'falling';
    if (h.alive && fell(ctx, DART)) ctx.cutscene({ id: 'c02_dart', at: h, title: 'Dart is down', subtitle: 'Count your breaths. Out loud. One.', speaker: 'tamsin', ttl: 3 });
    ctx.say(C2('first_blood'));
    h.respawn = Math.min(h.respawn, EIGHT_BREATHS);
  } else if (vars.dart === 'falling') {
    if (!h.alive) ctx.objective('breaths', { cur: Math.min(EIGHT_BREATHS - 0.01, EIGHT_BREATHS - h.respawn) });
    else {
      vars.dart = 'up';
      ctx.say(C2('respawn'));
    }
  }
  // Up again; or the sun came before any of it could happen.
  if (vars.dart === 'up' || s.phase === 'day') ctx.objective('breaths', { cur: EIGHT_BREATHS });
}

// ---------------------------------------------------------------- c03_the_mantle: Day 2, up to dusk

const C3 = voice('c03_the_mantle');
const CRATES_WANTED = 3, AMBER_AT_MOST = 2, CRATE_SCRAP = 20;

// The Provident's drops: "furthest out, never by a fire". The next one falls before the last is home, so there is always a choice to make.
const DROPS = [
  { id: 'crate_1', at: 1, x: 1240, y: 1620 },
  { id: 'crate_2', at: 4, x: 1480, y: 2330 },
  { id: 'crate_3', at: 13, x: 1900, y: 2420 },
  { id: 'crate_4', at: 22, x: 1120, y: 1330 },
  { id: 'crate_5', at: 31, x: 2060, y: 1950 },
];

const c03TheMantle = {
  id: 'c03_the_mantle',
  bonus: [
    { id: 'hearth', kind: 'ember', label: 'Keep the Ember above 70%', target: 70 },
    { id: 'falls', kind: 'deaths', label: 'No more than 6 falls', target: 6 },
    { id: 'gather', kind: 'scrap', label: 'Gather 90 Scrap', target: 90 },
    { id: 'breath', kind: 'manual', label: 'Spend a second breath 4 times (Sprint)', target: 4 },
  ],

  phases: [
    {
      id: 'run',
      label: 'A passenger',
      clock: 'held',
      objectives: [
        { id: 'marks', kind: 'beacon', label: 'Run the terraces down to the slag', target: 3 },
        { id: 'swift', kind: 'manual', label: 'Do it inside 14 seconds', target: 1, optional: true },
      ],
      beacons: [
        marker('mark_low', LOW_LAMP, 'Low lamp', { kind: 'mark', hold: 0.4 }),
        marker('mark_gate', { x: 1150, y: 2030 }, 'Slag gate', { kind: 'mark', hold: 0.4 }),
        marker('mark_field', { x: 1290, y: 1880 }, 'The Slagfields', { kind: 'mark', hold: 0.4 }),
      ],
      say: C3('start'),
      cutscene: { id: 'c03_mantle', at: 'greenstep', title: 'The mantle', subtitle: 'Day 2. Wren leans in. Her knees are wonderful, and they are not hers.', ttl: 5 },
    },

    // The crate race. Amber's Dart and Engineer want them too, and may take two of the five.
    {
      id: 'crates',
      label: 'The Provident\'s last order',
      clock: 'held',
      objectives: [{ id: 'crates', kind: 'manual', label: 'Bring in the Provident\'s crates', target: CRATES_WANTED }],
      say: C3('provident_crate'),
      triggers: [
        { on: 'beacon', count: 1, say: line('dart', 'That is one. Do not stand there reading the label. Theirs is running too.') },
      ],
    },

    // The clock runs here, and goes on running while the Core is up: two crews who hang level must not hold the sun still.
    {
      id: 'well',
      label: 'The gold column',
      call: 'core',
      objectives: [
        { id: 'rim', kind: 'hold', label: 'Reach the rim of the Hearthwell', target: 2, at: 'well', r: 220, orElse: 'dusk' },
        { id: 'pull', kind: 'core', label: 'Most heads has the pull: take the Core', target: 1, orElse: 'dusk' },
      ],
      say: C3('phase_2'),
    },

    // Chapter 3 ends as the second night comes on. This phase only lets the last words be said.
    {
      id: 'home',
      label: 'Home before the lamp',
      clock: 'held',
    },
  ],

  triggers: [
    // Both of these are about being dead, so the first is the first of the crew to fall and not the first kill.
    { on: 'down', side: 'own', say: C3('first_blood') },
    { on: 'down', side: 'own', count: 2, say: C3('hero_down') },
    { on: 'ember', at: 35, say: C3('ember_low') },
  ],

  hooks: {
    onStep(ctx, dt) {
      notYet(ctx, 'frost');
      countBreaths(ctx);
      if (ctx.phase.id === 'crates') crateRace(ctx, dt);
      if (ctx.phase.id === 'well') atTheWell(ctx);
    },

    onPhase(ctx, { phase, entering }) {
      if (phase.id === 'home' && entering) greetAmber(ctx); // she has the last word if the two never met at the well
    },

    onEvent(ctx, e) {
      if (e.on !== 'beacon') return;
      if (e.id === 'mark_field' && ctx.clock <= 14) ctx.objective('swift', { cur: 1 });
      if (e.id === 'mark_gate' && once(ctx, 'second_breath')) ctx.say(C3('phase_1'));
      const crate = DROPS.find(d => d.id === e.id);
      if (!crate) return;
      advance(ctx, 'crates');
      if (isDone(ctx, 'crates')) ctx.say(C3('secondary_done'));
      find(ctx, CRATE_SCRAP, near(ctx.heroes(), crate, 120)[0]);
      ctx.helpers.addFx(ctx.s, 'scrap', crate.x, crate.y, 60, ctx.team);
    },

    directive(ctx, hero) {
      const k = hero.i % 5, ours = hero.team === ctx.team;
      if (ctx.phase.id === 'crates') {
        const dark = (ctx.c.beacons ?? []).filter(b => !b.done);
        if (ours) return k === COG || k === FORGE ? null : shareMarkers(ctx, hero);
        if (!dark.length || (k !== DART && k !== COG)) return undefined;
        const [to] = dark.sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y));
        return { x: to.x, y: to.y, stopAt: 40, transit: true };
      }
      // Amber sends its Anvil, its Dart and its Forge to the well: "their Anvil, their Forge, and her with my face".
      // They set out on the call, as we do, and wait at their own side of the rim until it opens.
      if (ctx.phase.id === 'well' && !ours && (k === 0 || k === DART || k === FORGE)) {
        return ctx.s.core ? { call: 'core' } : { x: PLACES.well.x + 60 * (k - 2), y: PLACES.well.y - 260, stopAt: 60, transit: false };
      }
      return undefined;
    },
  },
};

/** Each new Sprint of the crew's counts once. The first is also Dart's lesson. */
function countBreaths(ctx) {
  const was = ctx.vars.sprinting ??= {};
  for (const h of ctx.heroes()) {
    const now = h.sprint > 0;
    if (now && !was[h.i]) {
      advance(ctx, 'breath');
      if (once(ctx, 'second_breath')) ctx.say(C3('phase_1'));
    }
    was[h.i] = now;
  }
}

/** Drops the crates on their times, and lets Amber's runners carry some of them off. */
function crateRace(ctx, dt) {
  const { s, vars, clock } = ctx, rivals = s.heroes.filter(h => h.alive && h.team !== ctx.team);
  for (const d of DROPS) {
    if (clock < d.at || !once(ctx, d.id)) continue;
    addMarker(ctx, d.id, d, 'Provident crate', 'crate');
    ctx.helpers.addFx(s, 'scrapdrop', d.x, d.y, 42, -1);
  }
  const grip = vars.grip ??= {};
  for (const b of ctx.c.beacons ?? []) {
    if (b.done || (vars.lost ?? 0) >= AMBER_AT_MOST) continue;
    const theirs = near(rivals, b, 95).length && !near(ctx.heroes(), b, 140).length;
    grip[b.id] = theirs ? (grip[b.id] ?? 0) + dt : 0;
    if (grip[b.id] < 3) continue;
    // Taken: the marker goes out without a beacon event, so nothing counts it for us.
    vars.lost = (vars.lost ?? 0) + 1;
    Object.assign(b, { done: true, label: 'Taken by Amber' });
    ctx.helpers.addFx(s, 'scrap', b.x, b.y, 60, rivals[0].team);
    if (once(ctx, 'amber_took')) ctx.say(line('dart', 'Amber has that one. She waved. Next.'));
  }
}

/** The pull, and who else has come for it. */
function atTheWell(ctx) {
  const { s } = ctx, { well } = PLACES;
  if (!s.core) return;
  if (once(ctx, 'pull')) ctx.say(C3('wellfire_pull'));
  const theirs = near(s.heroes.filter(h => h.alive && h.team !== ctx.team), well, 520);
  if (theirs.length >= 2 && once(ctx, 'amber_crew')) ctx.say(C3('boss_arrival'));
  if (theirs.some(h => h.i % 5 === DART && near(ctx.heroes(), h, 300).length)) greetAmber(ctx);
}

function greetAmber(ctx) {
  if (once(ctx, 'amber_dart')) ctx.say(C3('phase_3'));
}

// ---------------------------------------------------------------- c04_blood_moon: Night 2, Day 3 and Night 3

const C4 = voice('c04_blood_moon');
const CROWNED_AT = 24; // seconds into the red night

const c04BloodMoon = {
  id: 'c04_blood_moon',
  wave: 1, level: 2, climb: 1, // opens on Night 2, which has Spitters and no Breakers; Night 3 is the red one
  bonus: [
    { id: 'hearth', kind: 'ember', label: 'Keep the Ember above 60%', target: 60 },
    { id: 'falls', kind: 'deaths', label: 'No more than 6 falls', target: 6 },
    { id: 'crowned', kind: 'kill', elite: true, label: 'Break 2 Crowned', target: 2 },
    { id: 'tear', kind: 'manual', label: 'Take a Tear before it cools', target: 1 },
  ],

  phases: [
    // Night 2. The new thing hangs back and spits.
    {
      id: 'stragglers',
      label: 'Night 2: they hang back and spit',
      begin: 'night',
      surges: { count: 2, every: 20 },
      objectives: [
        { id: 'dawn', kind: 'night', label: 'Hold until dawn', target: 1 },
        { id: 'spit', kind: 'kill', type: 'spitter', label: 'Clear 9 Spitters off the terraces', target: 9, optional: true },
      ],
      say: C4('start'),
      waves: [
        { at: 4, types: { spitter: 4 }, near: 'hold', radius: 420 },
        { at: 18, types: { spitter: 4, skitter: 3 }, near: 'hold', radius: 420 },
        { at: 32, types: { spitter: 4 }, near: 'hold', radius: 420 },
      ],
      hard: [{ at: 8, every: 8, count: 3, types: { spitter: 3, skitter: 4 }, near: 'hold', radius: 420 }],
    },

    {
      id: 'altar',
      label: 'The black stone',
      clock: 'objective',
      objectives: [{ id: 'kneel', kind: 'shrine', label: 'Kneel at the Blood Altar', target: 1, orElse: 'dusk' }],
      say: line('dart', 'If one of us kneels, the fire pays. A tenth of what it has. You will hear it.'),
      triggers: [{ on: 'shrine', side: 'own', say: C4('altar_offering') }],
    },

    // The one day in this act that runs out by itself. Everything here is worth doing, and there is not time for all of it.
    {
      id: 'brass',
      label: 'Ember-brass, before dusk',
      objectives: [
        { id: 'works', kind: 'build', label: 'Have 12 works standing', target: 12, orElse: 'dusk' },
        { id: 'pylon', kind: 'build', type: 'frost', label: 'Raise a Frost Pylon', target: 1, optional: true },
        { id: 'corners', kind: 'upgrade', label: 'Upgrade 3 works to tier 2', target: 3, optional: true },
        { id: 'ready', kind: 'manual', label: 'Be ready at dusk', target: 1 },
      ],
      say: C4('phase_1'),
    },

    {
      id: 'red',
      label: 'The red moon',
      begin: 'night',
      surges: { count: 2, every: 21 },
      objectives: [{ id: 'dawn', kind: 'night', label: 'Hold until dawn', target: 1 }],
      say: C4('blood_moon_rise'),
      cutscene: { id: 'c04_moon', at: 'greenstep', title: 'Blood Moon', subtitle: 'They run faster, and they smell the Five from much further off.', speaker: 'tamsin', ttl: 6 },
      waves: [
        { at: 15, types: { skitter: 7, spitter: 3 }, near: 'hold', radius: 440 },
        { at: 34, types: { skitter: 8, breaker: 1 }, near: 'hold', radius: 440 },
      ],
      hard: [{ at: 9, every: 12, count: 4, types: { skitter: 5, spitter: 3 }, near: 'hold', radius: 380 }],
      vow: [{ at: 20, every: 15, count: 2, types: { breaker: 3 }, near: 'hold', radius: 380 }],
      triggers: [
        { on: 'spawn', type: 'breaker', say: C4('boss_arrival') },
        { on: 'spawn', type: 'breaker', count: 3, say: C4('phase_2') },
      ],
    },
    // No objectives: ends once everything queued has been said, so victory cuts no line off.
    { id: 'last_word', label: 'The red moon sets', objectives: [], emberSafe: true, checkpoint: false },
  ],

  hooks: {
    onPhase(ctx, { phase, entering }) {
      if (phase.id === 'red' && entering) raisePylon(ctx);
      if (phase.id !== 'brass' || !entering) return;
      find(ctx, 60);
      ctx.say(line('cog', 'Sixty in the sling, and I was never here. Pylon first. Then the corners.'));
    },

    onStep(ctx) {
      hardWaves(ctx);
      sayFirstDone(ctx, ['tear'], C4('secondary_done'));
      const { s, phase, clock } = ctx;
      // Rush and Fury come only from what falls out of the Tide, or from the well.
      if (phase.id !== 'stragglers' && ctx.heroes().some(h => h.rush > 0 || h.fury > 0)) ctx.objective('tear', { cur: 1 });
      if (phase.id === 'brass') {
        const allDone = ['works', 'pylon', 'corners'].every(id => isDone(ctx, id));
        if (allDone || s.phase === 'night') ctx.objective('ready', { cur: 1 });
      }
      if (ctx.ember.hp <= ctx.ember.max * 0.35 && phase.id === 'red' && once(ctx, 'ember_low')) ctx.say(C4('ember_low'));
      // Whatever the draw brought, the Frost Crowned comes, and it comes where the cold is.
      if (phase.id === 'red' && clock > CROWNED_AT && once(ctx, 'frost_crowned')) {
        const pylon = s.structs.find(st => st.team === ctx.team && st.type === 'frost');
        ctx.spawnWave({ types: { breaker: 1 }, near: pylon ? { x: pylon.x, y: pylon.y } : 'hold', radius: 300, elite: 'frost' });
        ctx.say(C4('phase_3'));
      }
    },

    onEvent(ctx, e) {
      if (e.on === 'spawn' && e.elite && once(ctx, 'crowned')) ctx.say(C4('first_blood'));
      // "He is down. The red moon..." is for the Vanguard, on the red night.
      if (e.on === 'down' && e.team === ctx.team && ctx.phase.id === 'red' && !ctx.s.heroes[ctx.team * 5 + ANVIL].alive && once(ctx, 'hero_down')) ctx.say(C4('hero_down'));
    },
  },
};

/** Chapter 4: the first Pylon is up before the red moon, or nothing Frost Crowned could rise under it. */
function raisePylon(ctx) {
  const has = () => ctx.s.structs.some(st => st.team === ctx.team && st.type === 'frost');
  for (const cell of [[2, 2], [3, 1], [1, 3], [-2, 2], [2, -3]]) if (!has()) raise(ctx, 'frost', 'greenstep', [cell]);
}

registerMissionPack([c01Landfall, c02TheCount, c03TheMantle, c04BloodMoon]);
