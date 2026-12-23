// Act IV, 262 D.: the Reckoning of the 312th vigil, and the sixteenth Citadel. Day 15 to the first night in the north.
// Contract: .audit/campaign-spec.md, section 5. Everything a mission must remember is in ctx.vars, so a checkpoint and a
// replay bring it back. A bot's directive is also asked by the client, on a snapshot with no ctx.vars: for this crew's
// heroes it reads only what is public.

import { registerMissionPack, PLACES, TEAM_AMBER } from './campaign.js';
import { getDialogue } from './campaign-lore.js';
import * as sim from './sim.js'; // the two files import each other: read it only inside a function

const ANVIL = 0, DART = 1, PATCH = 2, COG = 3, FORGE = 4;
const CELL = 40; // sim.js's own, which cannot be read while this file loads
const LATER = 3600; // seconds: a rising put off by this much waits until the story lets it come

// ---------------------------------------------------------------- the kit

const voice = missionId => trigger => getDialogue(missionId, trigger);
const line = (speaker, text, more) => ({ speaker, text, ...more });

/** True the first time a mission asks for `key`. */
function once(ctx, key) {
  const seen = ctx.vars.once ??= {};
  if (seen[key]) return false;
  seen[key] = true;
  return true;
}

/** Speech of the lore file, said once a mission whichever way it comes up first. */
const tell = (ctx, say, trigger) => { if (once(ctx, `say_${trigger}`)) ctx.say(say(trigger)); };

/** Nothing is waiting to be said: the story may move on without talking over itself. */
const quiet = ctx => !ctx.rt.queue.length;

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
const between = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const heroOf = (ctx, k, team = ctx.team) => ctx.s.heroes[team * 5 + k];
const works = (ctx, type) => ctx.s.structs.filter(st => st.team === ctx.team && !(st.ttl > 0) && (!type || st.type === type));

/** A point, counted in cells from the middle of a hold. */
const spot = (hold, dx, dy) => ({ x: PLACES[hold].x + dx * CELL + CELL / 2, y: PLACES[hold].y + dy * CELL + CELL / 2 });

/** A marker to stand at. `kind` is for its painter only. */
const marker = (id, at, label, more) => ({ id, x: at.x, y: at.y, label, kind: 'stake', hold: 2.5, ...more });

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
    ctx.helpers.addFx(ctx.s, 'fix', st.x, st.y, 30, ctx.team);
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

/** An Ember Unity tear at a place. Nobody has to know what it is: after twelve seconds it goes to whoever is nearest. */
function weep(ctx, at) {
  const { s } = ctx, id = s.nextId++;
  s.pickups.push({ id, kind: 'unity', x: at.x, y: at.y, ttl: sim.PICKUP_TTL });
  ctx.helpers.addFx(s, 'power', at.x, at.y, 34, -1);
  (ctx.vars.tears ??= []).push(id);
}

function tearsFindAHand(ctx) {
  for (const p of ctx.s.pickups) {
    if (p.ttl > sim.PICKUP_TTL - 12 || !ctx.vars.tears?.includes(p.id)) continue;
    const hero = ctx.helpers.nearest(ctx.heroes(), p.x, p.y, Infinity, () => true);
    if (hero) Object.assign(p, { x: hero.x, y: hero.y });
  }
}

/** One of the Tide by the id the mission kept, while it stands. */
const kept = (ctx, key) => ctx.s.enemies.find(e => e.id === ctx.vars[key] && !e.dead);

/** No objectives: ends once everything has been said, so victory cuts no line off. It waits its turn to begin. */
const lastWord = (label, say) => ({
  id: 'last_word', label, objectives: [], emberSafe: true, checkpoint: false,
  onStep(ctx) { if (quiet(ctx) && once(ctx, 'last_word')) ctx.say(say); },
});

const hearth = target => ({ id: 'hearth', kind: 'ember', label: `Keep the Ember above ${target}%`, target });
const falls = target => ({ id: 'falls', kind: 'deaths', label: `No more than ${target} falls`, target });
const holdUntilDawn = { id: 'dawn', kind: 'night', label: 'Hold until dawn', target: 1 };

// ---------------------------------------------------------------- c11_sovereign: Day 15 to the sixteenth morning

const C11 = voice('c11_sovereign');
const LAMP = { x: 960, y: 2290 };          // the lamp stand on the seat's own terrace, on the side the Tide comes from
const FORTY_PACES = { x: 1190, y: 2190 };  // where it stands when they first see it. Nobody sees it come
const ITS_BULK = { keeper: 5, veteran: 4.2, iron_vow: 2.5 }; // it has to live long enough to choose, and to speak
const ITS_WILL = { red_moon: 0.92, one_arm: 0.78, chooses: 0.55, whisper: 0.5 }; // the share of the coat no gun takes before its hour
const STEPS = 4;                           // Patch, Cog, and Forge twice
const RIVER = 15;                          // seconds for the light of two hills to run down to the Greenstep

const c11Sovereign = {
  id: 'c11_sovereign',
  summary: 'Night 15, the Reckoning. The Tide holds still, something with a mind steps out of the ash, and it speaks to the fire.',
  rivals: [TEAM_AMBER],
  level: 5,
  pvp: false, // the last two fires have one night each, and nobody has a shot to spare
  bonus: [
    hearth(30), falls(12),
    { id: 'crowned', kind: 'kill', elite: true, label: 'Break 5 Crowned', target: 5 },
    { id: 'pylon', kind: 'manual', label: 'Have a Frost Pylon outlive the Sovereign', target: 1 },
  ],

  phases: [
    {
      id: 'two_lamps',
      label: 'Two lamps left',
      clock: 'held',
      objectives: [
        { id: 'trim', kind: 'beacon', label: 'Trim the lamp and look to the north Walls', target: 2 },
        { id: 'works', kind: 'build', label: 'Have 16 works standing', target: 16 },
        { id: 'hear', kind: 'manual', label: 'Hear Lir out', target: 6 },
      ],
      beacons: [
        marker('lamp', LAMP, 'The green lamp', { kind: 'lamp' }),
        marker('north_wall', spot('greenstep', 5, 0), 'The gap in the Walls'),
      ],
      onStep: ctx => hearOut(ctx),
      say: [
        line('narrator', 'Two lamps on the whole island. Green here, and amber four miles north. There were three until the tenth night.'),
        line('tamsin', 'One of us will not see the sixteenth morning. I do not know which. I have never known.'),
        line('tamsin', 'What went out at the Point went into the ground. Tonight it all goes to whoever is left.'),
        line('dart', 'There is no line to hold with the third one. No line. It decides where the line is.'),
        line('forge', 'Then we stand near each other, and not near enough to be drunk together.'),
        line('patch', 'If I go to someone who is hurt, it will go there too. I will go anyway. I am telling you so you know.'),
      ],
    },

    // The red moon comes up and for once nothing comes with it. It is holding them.
    {
      id: 'red_moon',
      label: 'Night 15: nothing comes up',
      begin: 'night',
      surges: { count: 1, every: 24 },
      objectives: [
        { id: 'watch', kind: 'timer', label: 'Watch the terraces', target: 9 },
        { id: 'coat', kind: 'manual', label: 'Find what is holding them', target: 1 },
      ],
      onStep: nothingComesUp,
    },

    {
      id: 'one_arm',
      label: 'It lifts one arm',
      objectives: [
        { id: 'three', kind: 'kill', elite: true, label: 'Break the three it has crowned', target: 3 },
        { id: 'run', kind: 'kill', label: 'Put down 30 of the ring', target: 30 },
      ],
      say: C11('start'),
      waves: [
        { at: 3, types: { breaker: 1 }, near: FORTY_PACES, radius: 150, elite: 'plated' },
        { at: 4, types: { spitter: 1 }, near: FORTY_PACES, radius: 170, elite: 'frost' },
        { at: 5, types: { skitter: 1 }, near: FORTY_PACES, radius: 150, elite: 'frenzied' },
        { at: 6, every: 7, count: 5, types: { skitter: 8, spitter: 3, breaker: 1 }, near: 'hold', radius: 430 },
      ],
      hard: [{ at: 9, every: 9, count: 3, types: { skitter: 5, breaker: 2 }, near: 'hold', radius: 430 }],
      vow: [{ at: 14, types: { breaker: 2, spitter: 3 }, near: 'hold', radius: 430 }],
      onStep: ctx => { if (ctx.clock > 16) tell(ctx, C11, 'phase_1'); },
    },

    // Anvil's plate is dark. Now it goes to whoever is mending something.
    {
      id: 'chooses',
      label: 'It chooses',
      objectives: [{ id: 'steps', kind: 'manual', label: `Live through ${STEPS} of its steps`, target: STEPS }],
      say: line('dart', 'Count it. It steps, it bursts, then there are five breaths. Shoot in the five. Never be where it would like you.'),
      waves: [{ at: 4, every: 8, count: 4, types: { skitter: 8, spitter: 3 }, near: 'hold', radius: 430 }],
      hard: [{ at: 7, every: 9, count: 3, types: { breaker: 2 }, near: 'hold', radius: 430 }],
      onStep: itSteps,
    },

    // It has stopped fighting them. It is talking over their heads, to the fire, and the fire is listening.
    {
      id: 'whisper',
      label: 'Come home',
      objectives: [
        { id: 'stand', kind: 'hold', label: 'Stand between the voice and the fire', target: 12, at: 'greenstep', r: 190 },
        { id: 'hear', kind: 'manual', label: 'Do not answer it', target: 5 },
      ],
      waves: [{ at: 8, every: 9, count: 3, types: { skitter: 9 }, near: 'hold', radius: 430 }],
      hard: [{ at: 14, every: 10, count: 2, types: { breaker: 1 }, near: 'hold', radius: 430 }],
      onStep: comeHome,
    },

    {
      id: 'north',
      label: 'Only the coat',
      objectives: [{ id: 'tyrant', kind: 'manual', label: 'Break the Ash Sovereign', target: 1 }],
      waves: [
        { at: 3, every: 8, count: 6, types: { skitter: 9, spitter: 3 }, near: 'hold', radius: 430 },
        { at: 9, every: 14, count: 3, types: { breaker: 3 }, near: 'hold', radius: 430 },
      ],
      hard: [{ at: 6, every: 10, count: 4, types: { breaker: 1, skitter: 6 }, near: 'hold', radius: 430 }],
      onStep: ctx => { if (ctx.clock > 6) tell(ctx, C11, 'phase_3'); },
    },

    // What Amber was for a whole vigil comes down the hill, and there is a seat cut to fit it.
    {
      id: 'two_rivers',
      label: 'Two rivers of light',
      objectives: [
        { id: 'rivers', kind: 'manual', label: 'Let the light of two hills reach the seat', target: 100 },
        holdUntilDawn,
      ],
      waves: [{ at: 6, types: { skitter: 6 }, near: 'hold', radius: 430 }],
      onStep: twoRivers,
    },

    {
      id: 'tear',
      label: 'The sixteenth morning',
      clock: 'held',
      emberSafe: true,
      objectives: [
        { id: 'find', kind: 'beacon', label: 'Pick up what the coat left', target: 1 },
        { id: 'climb', kind: 'manual', label: 'Carry the tear up seven terraces', target: 1 },
      ],
      beacons: [marker('tear', FORTY_PACES, 'The tear. This one is amber', { kind: 'tear', r: 80, hold: 3 })],
      say: [
        line('narrator', 'It is the size of a house now, and the colour of honey. No green in it, and no blue. It fits.'),
        line('cog', 'There is a tear down there where it stood. A whole one. Nobody has touched it. Why has nobody touched it?'),
        line('patch', 'I think I know whose it is. I will take it.'),
      ],
      onStep: upSevenTerraces,
    },

    {
      id: 'symptom',
      label: 'An offer',
      clock: 'held',
      emberSafe: true,
      objectives: [
        { id: 'offer', kind: 'hold', label: 'Hold it out to the fire', target: 5, at: 'greenstep', r: 150 },
        { id: 'hear', kind: 'manual', label: 'Wait for an answer', target: 4 },
      ],
      say: C11('patch_tear'),
      onStep: theFireLeans,
    },

    lastWord('A case of black wood', [
      line('dart', 'It is like remembering one dream three ways.'),
      line('wren', 'It is Day 16. It is morning. I have never written that.'),
      line('narrator', 'Tamsin Lir has gone to the hearth-seat and come back. She has something long under one arm.'),
    ]),
  ],

  triggers: [
    { on: 'down', side: 'own', say: C11('hero_down') },
    { on: 'ember', at: 35, say: C11('ember_low') },
  ],

  hooks: {
    onStart(ctx) {
      raise(ctx, 'turret', 'greenstep', [[2, -3], [2, 2], [-3, 2]], 2);
      raise(ctx, 'frost', 'greenstep', [[2, -4], [3, 3]], 2);
      raise(ctx, 'shield', 'greenstep', [[1, 1]], 2);
      raise(ctx, 'wall', 'greenstep', [[5, -3], [5, -2], [5, 1], [5, 2]], 2);
      raise(ctx, 'spikes', 'greenstep', [[6, 0], [6, 1], [3, -6]]);
      ctx.ember.hp = ctx.ember.max * 0.85;
      const north = ctx.s.teams[TEAM_AMBER].ember;
      north.hp = north.max * 0.6; // "They never got their Walls back"
      for (const id of ['hollowpoint', 'arc_coil']) ctx.relic(id, heroOf(ctx, DART)); // the stormfire rod of the seventh morning
      ctx.s.coreSpawned = ctx.s.shrineSpawned = true;
    },

    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      const { s, vars } = ctx, dart = heroOf(ctx, DART);
      let it;
      switch (phase.id) {
        case 'red_moon':
          s.spawn = s.spawn.filter(sp => sp.type !== 'sovereign' || sp.team !== ctx.team); // ours does not rise. It is simply there
          vars.first = s.spawn[0]?.at ?? s.t;
          for (const sp of s.spawn) sp.at += LATER;
          tell(ctx, C11, 'blood_moon_rise');
          break;
        case 'one_arm':
          for (const sp of s.spawn) sp.at += s.t + 1 - vars.first - LATER;
          ctx.helpers.addFx(s, 'ring', FORTY_PACES.x, FORTY_PACES.y, 420, -1);
          break;
        case 'whisper':
          it = kept(ctx, 'it');
          if (it) { // back where they first saw it
            ctx.helpers.addFx(s, 'blink', it.x, it.y, 60, -1);
            Object.assign(it, FORTY_PACES);
          }
          ctx.cutscene({ id: 'c11_come_home', at: 'greenstep', title: 'Come home', subtitle: 'Eighty-six voices, and one of them is Hob. They are not talking to Wren. They are talking over Wren\'s head, to the fire.', speaker: 'sovereign', ttl: 6 });
          tell(ctx, C11, 'sovereign_whisper');
          break;
        case 'north': // "I can." Wren's hands do what Sael cannot make hers do
          Object.assign(dart, { ult: 100, qCd: 0 });
          ctx.helpers.addFx(s, 'ult', dart.x, dart.y, 70, ctx.team);
          break;
        case 'two_rivers': amberGoesOut(ctx); break;
        default: // the days after are for one thing each
      }
    },

    onStep(ctx) {
      const { s, vars, phase } = ctx, it = kept(ctx, 'it'), north = s.teams[TEAM_AMBER];
      hardWaves(ctx);
      tearsFindAHand(ctx);
      if (north.alive) north.ember.hp = Math.max(north.ember.hp, north.ember.max * 0.12); // leaning. Not out, until it is
      if (!it) return;
      it.hp = Math.max(it.hp, it.max * (ITS_WILL[phase.id] ?? 0));
      vars.stepped = it.blink > (vars.blink ?? Infinity); // the count has gone back up: it has just stepped, and burst
      vars.blink = it.blink;
      if (!vars.stepped) return;
      const anvil = heroOf(ctx, ANVIL), forge = heroOf(ctx, FORGE);
      if (gap(anvil, it) < 180) tell(ctx, C11, 'phase_1');
      if (vars.once?.say_phase_1 && gap(forge, it) < 180) tell(ctx, C11, 'first_blood');
    },

    onEvent(ctx, e) {
      const { vars } = ctx;
      if (e.on !== 'kill' || e.id !== vars.it) return;
      ctx.objective('tyrant', { cur: 1 });
      ctx.cutscene({ id: 'c11_home', at: FORTY_PACES, title: 'Home', subtitle: 'One voice this time, Hob\'s alone, and it does not sound angry. Under the coat there is nothing. All of it lets go of all the rest.', speaker: 'sovereign', ttl: 6 });
      if (!works(ctx, 'frost').length) return;
      ctx.objective('pylon', { cur: 1 });
      tell(ctx, C11, 'secondary_done');
    },

    directive(ctx, hero) {
      if (hero.team !== ctx.team) return null;
      const k = hero.i % 5, { phase } = ctx, waited = (ctx.c.rt?.clock ?? 0) > 25;
      if (phase.id === 'two_lamps' && k === COG) return null;
      if (phase.id === 'whisper' && k !== ANVIL && k !== PATCH) return null; // two stand in the way. The rest see to the ring
      if (phase.id === 'tear') {
        if (k !== PATCH && !waited) return { ...LAMP, stopAt: 110, transit: true };
        return isDone(ctx, 'find') ? { ...PLACES.greenstep, stopAt: 60, transit: true } : { ...FORTY_PACES, stopAt: 30, transit: true };
      }
      return undefined;
    },
  },
};

/** A red moon, and still water. Then somebody looks at the terrace they have been looking at all along. */
function nothingComesUp(ctx) {
  const { s, vars, clock, helpers } = ctx;
  if (clock > 6 && once(ctx, 'forty_paces')) {
    const it = helpers.spawnEnemy(s, 'sovereign', ctx.team, FORTY_PACES.x, FORTY_PACES.y), more = ITS_BULK[ctx.difficulty.id];
    Object.assign(it, { hp: it.hp * more, max: it.max * more });
    vars.it = it.id;
    ctx.cutscene({ id: 'c11_sovereign', at: FORTY_PACES, title: 'The Ash Sovereign', subtitle: 'A head taller than Anvil, and nobody saw it come. A coat of ash, and a ring of dark over it. It does not hurry, because it is not here for them.', speaker: 'sovereign', ttl: 7 });
    tell(ctx, C11, 'boss_arrival');
  }
  const it = kept(ctx, 'it');
  if (!it) return;
  it.stun = Math.max(it.stun, 0.3);
  if ((quiet(ctx) && !ctx.c.comms) || clock > 24) ctx.objective('coat', { cur: 1 });
}

/** Two steps, and somebody says aloud what it is doing. Two more, and Forge has nothing left to say no with. */
function itSteps(ctx) {
  const { vars, clock } = ctx;
  if (vars.stepped) advance(ctx, 'steps');
  const { cur } = ctx.c.objectives.find(o => o.id === 'steps');
  if (cur >= 2) tell(ctx, C11, 'phase_2');
  if (cur >= 3) tell(ctx, C11, 'first_blood');
  if (clock > 45) ctx.objective('steps', { done: true });
}

/** While it speaks it does nothing else. With nobody in the way, the fire goes a little towards it every second. */
function comeHome(ctx) {
  const { s, clock, dt, ember } = ctx, it = kept(ctx, 'it');
  hearOut(ctx);
  if (it) {
    it.stun = Math.max(it.stun, 0.3);
    if (Math.floor(clock / 2) !== Math.floor((clock - dt) / 2)) ctx.helpers.addFx(s, 'ring', it.x, it.y, 260, -1);
  }
  if (!near(ctx.heroes(), ember, 190).length) ember.hp = Math.max(ember.max * 0.1, ember.hp - ember.max * 0.012 * dt);
  if (clock > 40) ctx.objective('stand', { done: true });
}

/** It stands up very tall, the way a lamp does. What was on its way there turns round, and has nowhere to go. */
function amberGoesOut(ctx) {
  const { s } = ctx;
  ctx.helpers.hurtEmber(s, TEAM_AMBER, Infinity, -1, -1);
  s.spawn = s.spawn.filter(sp => sp.team !== TEAM_AMBER);
  s.enemies = s.enemies.filter(e => e.team !== TEAM_AMBER);
  ctx.cutscene({ id: 'c11_amber_fall', at: 'rise', title: 'Brazier Rise goes out', subtitle: 'The amber lamp stands up very tall, and then there is one lamp on the island. Something bright starts down the hill.', speaker: 'corin', ttl: 7 });
}

/** Amber from the north, blue-white from the south-east. They climb the terraces and the fire gets up to meet them. */
function twoRivers(ctx) {
  const { s, vars, clock, dt, ember, helpers } = ctx, t = Math.min(1, clock / RIVER), { rise, point, greenstep } = PLACES;
  dawnIsHere(ctx);
  ctx.objective('rivers', { cur: 100 * t });
  if (Math.floor(clock * 2) !== Math.floor((clock - dt) * 2) && t < 1) {
    for (const from of [rise, point]) {
      const at = between(from, greenstep, t);
      helpers.addFx(s, 'power', at.x, at.y, 60, from === rise ? TEAM_AMBER : 1);
    }
  }
  if (t > 0.5) ember.hp = Math.min(ember.max, ember.hp + ember.max * 0.1 * dt);
  if (t < 1 || vars.whole) return;
  vars.whole = true;
  helpers.addFx(s, 'unity', ember.x, ember.y, 220, ctx.team);
  weep(ctx, { x: ember.x + 60, y: ember.y + 40 });
  ctx.say(line('narrator', 'The green goes out of it from the edges inward, the way it goes out of a leaf. The fire rises to fill its seat.'));
}

/** Patch walks up with it, whoever lit the marker. It is warm, and it weighs what a plum weighs. */
function upSevenTerraces(ctx) {
  const { s, vars, clock, dt, ember } = ctx;
  if (!isDone(ctx, 'find')) {
    if (clock > 60) for (const b of ctx.c.beacons) b.done = true;
    return;
  }
  vars.bearer ??= heroOf(ctx, PATCH).i;
  const bearer = s.heroes[vars.bearer];
  if (bearer && Math.floor(clock * 3) !== Math.floor((clock - dt) * 3)) ctx.helpers.addFx(s, 'power', bearer.x, bearer.y, 24, ctx.team);
  if (near(ctx.heroes(), ember, 170).some(h => h.i === vars.bearer) || clock > 75) ctx.objective('climb', { cur: 1 });
}

/** Nobody can say if it was asked. It was offered something, and it took it. */
function theFireLeans(ctx) {
  const { s, ember } = ctx;
  hearOut(ctx);
  if (ctx.clock > 45) ctx.objective('offer', { done: true });
  if (ctx.c.objectives.find(o => o.id === 'hear').cur < 2 || !once(ctx, 'leans')) return;
  ember.hp = ember.max;
  ctx.helpers.addFx(s, 'unity', ember.x, ember.y, 260, ctx.team);
  for (const h of ctx.heroes()) ctx.helpers.heal(s, h, h, h.max, false);
}

// ---------------------------------------------------------------- c12_citadel: Day 16 and the first night

const C12 = voice('c12_citadel');
const PAIRS = 27;                       // the Keepers of three holds and one Five. Sixty-four short
const BOATS = { green_boat: 22, blue_boat: 22, amber_boat: 23 }; // and what stepped ashore made it three over
const COLD_SEAT = 0.02;                 // the first hearthstone, with nothing on it yet
const SOUTH_WEST = { x: 1330, y: 1180 }, SOUTH_EAST = { x: 2270, y: 1180 }, NORTH_SLOPE = { x: 1800, y: 320 };
const WHOLE = { keeper: 4.5, veteran: 4, iron_vow: 2 };  // what a whole fire brings out of the ground
const ECHO = { keeper: 1, veteran: 1, iron_vow: 0.8 };  // and the two that get up again for the third
const LEVEL_MEND = 0.35;                // what ninety-four pairs of hands put back on each work when the long note sounds

const THREE_GAPS = {
  gap_west: [[-5, 3], [-4, 4], [-3, 5]],
  gap_east: [[4, 4], [5, 3], [3, 5]],
  gap_north: [[-1, -5], [0, -5], [1, -5]],
};

const c12Citadel = {
  id: 'c12_citadel',
  level: 5,
  summary: 'Day 16. Do not strike it. Sound a fourth call, carry a whole fire north, and hold one night with everybody in it.',
  bonus: [
    { ...hearth(30), from: 'seat' }, falls(15), // the hearth is cold until the fire is seated
    { id: 'fourth', kind: 'horn', label: 'Sound the level call', target: 1, call: 'level' },
    { id: 'pear', kind: 'manual', label: 'Bed the pear whip by the stone', target: 1 },
  ],

  phases: [
    {
      id: 'morning',
      label: 'The winner\'s morning',
      clock: 'held',
      emberSafe: true,
      rally: 'greenstep',
      objectives: [
        { id: 'bud', kind: 'beacon', label: 'Look at the pear whip', target: 1 },
        { id: 'hear', kind: 'manual', label: 'Wait for noon with Dessa Cael', target: 4 },
      ],
      beacons: [marker('bud', { x: 760, y: 2200 }, 'A bud, in Frostfall', { kind: 'seed' })],
      say: [
        line('tamsin', 'The fire that wins gets the morning. If it is going to root, it roots by noon. We wait. Nobody talks about it.'),
        line('cog', 'The pear whip has a bud. In Frostfall. I counted it twice. It is one bud.'),
        line('narrator', 'Dessa Cael comes up the seven terraces with eight Keepers behind her, and does not sit down.'),
        line('dessa', 'Well. It suits the seat. I will give you that.'),
      ],
      onStep: ctx => hearOut(ctx),
    },

    {
      id: 'hammer',
      label: 'The same hammer',
      clock: 'held',
      emberSafe: true,
      objectives: [
        { id: 'block', kind: 'beacon', label: 'Stand at the block', target: 1 },
        { id: 'refuse', kind: 'manual', label: 'Refuse the hammer', target: 5 },
      ],
      beacons: [marker('block', { x: 900, y: 2330 }, 'The block', { kind: 'hammer', r: 80, hold: 4 })],
      say: line('forge', 'I stood at this once. The first blow does nothing. It is the second one you have to live with.'),
      onStep: layItDown,
    },

    // Three calls in the book, and not one of them says "everybody".
    {
      id: 'fourth_call',
      label: 'One long level note',
      clock: 'held',
      emberSafe: true,
      objectives: [
        { id: 'call', kind: 'manual', label: 'Sound a call nobody has heard', target: 1 },
        { id: 'pairs', kind: 'manual', label: 'Find the hands to carry a whole fire', target: 94 },
      ],
      beacons: [
        marker('green_boat', { x: 540, y: 2150 }, 'The Greenstep boat', { kind: 'boat', hold: 3 }),
        marker('blue_boat', { x: 1130, y: 2830 }, 'The Azure boat', { kind: 'boat', hold: 3 }),
        marker('amber_boat', { x: 560, y: 2560 }, 'The Amber boat', { kind: 'boat', hold: 3 }),
      ],
      say: C12('crew_rally'),
      onStep: askTheBoats,
    },

    {
      id: 'carry',
      label: 'Ninety-four pairs',
      clock: 'held',
      emberSafe: true,
      cradle: { from: 'greenstep', via: ['well'], to: 'rise', hp: 2200, speed: 29 },
      objectives: [{ id: 'carry', kind: 'escort', label: 'Carry the whole fire to the first hearthstone', target: 100 }],
      say: C12('phase_2'),
      waves: [
        { at: 14, every: 12, count: 6, types: { skitter: 6, spitter: 2 }, near: 'cradle', radius: 430 },
        { at: 44, every: 18, count: 2, types: { breaker: 2, skitter: 3 }, near: 'cradle', radius: 430 },
      ],
      hard: [{ at: 28, every: 20, count: 3, types: { skitter: 4, spitter: 1 }, near: 'cradle', radius: 430 }],
      vow: [{ at: 46, types: { breaker: 1 }, near: 'cradle', radius: 430 }],
      triggers: [
        { on: 'progress', at: 74, say: line('cog', 'Four miles and nobody has put a corner down. I want that written BIGGER than the rest.') },
      ],
      onStep: pastTheWell,
    },

    {
      id: 'seat',
      label: 'The first hearthstone',
      clock: 'held',
      objectives: [
        { id: 'gaps', kind: 'manual', label: 'Close the three gaps', target: 3 },
        { id: 'works', kind: 'build', label: 'Have 18 works standing', target: 18 },
        { id: 'hear', kind: 'manual', label: 'Write the roll', target: 5 },
      ],
      beacons: [
        marker('pear', spot('rise', 2, 1), 'A crack by the stone', { kind: 'seed', hold: 2 }),
        marker('gap_west', spot('rise', -4, 3), 'South-west gap', { hold: 3 }),
        marker('gap_east', spot('rise', 4, 3), 'South-east gap', { hold: 3 }),
        marker('gap_north', spot('rise', 0, -4), 'North gap', { hold: 3 }),
      ],
      say: [
        line('narrator', 'It goes into the seat at sunset. Nobody has struck it. It is all there.'),
        line('cog', 'A whole fire and ninety-four people, and it is STILL sixty Scrap. Wall, wall, gap, wall. Three gaps.'),
        line('tamsin', 'No stakes tonight. Not with ninety-four Sparks at the fire.'),
        line('wren', 'The year. The vigil. Who carried it. Then a column for nights stood.'),
        line('wren', 'I leave that one empty. That is how it is done.'),
      ],
      onStep: ctx => hearOut(ctx),
    },

    // One night, three sides, and a Tyrant for each of them.
    {
      id: 'three_sides',
      label: 'Night 16: from the south-west',
      begin: 'night',
      surges: { count: 3, every: 18 },
      objectives: [{ id: 'colossus', kind: 'manual', label: 'Break the Colossus', target: 1 }],
      say: C12('long_night'),
      hard: [{ at: 20, every: 12, count: 4, types: { skitter: 7, spitter: 3 }, near: 'hold', radius: 430 }],
      vow: [{ at: 34, types: { breaker: 2 }, near: 'hold', radius: 430 }],
      onStep: ctx => { if (ctx.clock > 14) rise(ctx, 'colossus'); },
    },

    {
      id: 'south_east',
      label: 'From the south-east',
      objectives: [{ id: 'matriarch', kind: 'manual', label: 'Break the Hive Matriarch', target: 1 }],
      say: line('dart', 'Her, not her brood. She is the tap. Boat-crew, get behind the Walls, not beside them.'),
      waves: [{ at: 5, every: 9, count: 5, types: { skitter: 8, spitter: 3 }, near: SOUTH_WEST, radius: 160 }],
      hard: [{ at: 9, every: 11, count: 4, types: { breaker: 2 }, near: SOUTH_WEST, radius: 120 }],
      vow: [{ at: 24, types: { breaker: 1 }, near: SOUTH_WEST, radius: 120, elite: 'plated' }],
      onStep: ctx => { if (ctx.clock > 4) rise(ctx, 'matriarch'); },
    },

    {
      id: 'north_slope',
      label: 'From the north, and all of it at once',
      objectives: [
        { id: 'sovereign', kind: 'manual', label: 'Break the Ash Sovereign', target: 1 },
        { id: 'again', kind: 'manual', label: 'Put the other two down again', target: 2 },
        holdUntilDawn,
      ],
      say: [
        line('dart', 'North slope. Right under our feet, and further out on both sides than I have ever seen. Look up.'),
        line('wren', 'It told the fire to come home. Let it see who is standing round the fire.'),
      ],
      waves: [{ at: 6, every: 9, count: 7, types: { skitter: 8, spitter: 3 }, near: 'hold', radius: 430 }],
      hard: [{ at: 10, every: 11, count: 5, types: { breaker: 2, skitter: 4 }, near: 'hold', radius: 430 }],
      onStep: allThree,
    },

    lastWord('Morning, on a hill', [
      line('boatman', 'I counted. I lost count, and then it got light. Is that how it goes?'),
      line('tamsin', 'That is how it goes.'),
      line('dessa', 'Somebody get that person a cup of something.'),
    ]),
  ],

  hooks: {
    onStart(ctx) {
      ctx.ember.hp = ctx.ember.max * COLD_SEAT;
      ctx.s.coreSpawned = ctx.s.shrineSpawned = true;
      ctx.vars.pairs = PAIRS;
    },

    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      const { s, vars, ember, helpers } = ctx;
      switch (phase.id) {
        case 'fourth_call':
          ctx.objective('pairs', { cur: PAIRS });
          break;
        case 'carry':
          ctx.rally('greenstep');
          ctx.cutscene({ id: 'c12_cradle', at: 'greenstep', title: 'Ninety-four pairs', subtitle: 'Ship\'s chain, oiled every spring for seventy-five years, and a fire the size of a house. It was made for ninety-one. It lifts.', speaker: 'cog', ttl: 6 });
          break;
        case 'seat':
          ember.hp = ember.max;
          helpers.addFx(s, 'unity', ember.x, ember.y, 260, ctx.team);
          theHoldInTheNorth(ctx);
          break;
        case 'three_sides':
          // Dawn is when nothing is left to come. While a side has not risen yet, something is.
          s.spawn.push({ type: 'skitter', team: ctx.team, at: s.t + LATER, angle: 0 });
          weep(ctx, { x: ember.x, y: ember.y + 90 });
          break;
        case 'south_east':
        case 'north_slope':
          weep(ctx, { x: ember.x, y: ember.y + 90 });
          for (const h of ctx.heroes()) h.ult = Math.min(100, h.ult + 40);
          break;
        default:
      }
      vars.lifted = false; // the long note puts hands on the Walls once in each part of the night
    },

    onStep(ctx) {
      const { s } = ctx;
      hardWaves(ctx);
      tearsFindAHand(ctx);
      if (s.phase === 'night' && ctx.ember.hp < ctx.ember.max * 0.4) tell(ctx, C12, 'ember_low');
    },

    onEvent(ctx, e) {
      const { s, vars } = ctx, night = s.phase === 'night';
      if (e.on === 'beacon' && THREE_GAPS[e.id]) {
        raise(ctx, 'wall', 'rise', THREE_GAPS[e.id], 2);
        advance(ctx, 'gaps');
      }
      if (e.on === 'beacon' && e.id === 'pear') {
        ctx.objective('pear', { cur: 1 });
        tell(ctx, C12, 'secondary_done');
      }
      if (e.on === 'beacon' && BOATS[e.id]) {
        advance(ctx, 'pairs', BOATS[e.id]);
        const boat = ctx.c.beacons.find(b => b.id === e.id);
        ctx.helpers.addFx(s, 'ring', boat.x, boat.y, 120, ctx.team);
      }
      if (e.on === 'horn' && e.call === 'level') levelCall(ctx);
      if (e.on === 'kill' && night) tell(ctx, C12, 'first_blood');
      if (e.on === 'down' && e.team === ctx.team) tell(ctx, C12, 'hero_down');
      if (e.on !== 'kill') return;
      for (const type of ['colossus', 'matriarch', 'sovereign']) {
        if (e.id === vars[type]) ctx.objective(type, { cur: 1 });
      }
      if (vars.echoes?.includes(e.id)) advance(ctx, 'again');
    },

    directive(ctx, hero) {
      const k = hero.i % 5, { phase } = ctx, { greenstep } = PLACES;
      if (phase.id === 'hammer' && isDone(ctx, 'block')) return { ...greenstep, stopAt: 150, transit: true };
      if (phase.id === 'morning' && isDone(ctx, 'bud')) return { ...greenstep, stopAt: 150, transit: true };
      if (phase.id === 'fourth_call' || phase.id === 'seat') {
        const dark = (ctx.c.beacons ?? []).filter(b => !b.done), at = dark[k % dark.length], seat = phase.id === 'seat';
        if (seat && (k === COG || !at)) return null;
        return at ? { x: at.x, y: at.y, stopAt: 40, transit: true } : { ...greenstep, stopAt: 110, transit: true };
      }
      return undefined;
    },
  },
};

/** Wren stands where Maren Holt stood, with the same iron in the same hand, and hears one clear note. */
function layItDown(ctx) {
  if (isDone(ctx, 'block') && once(ctx, 'struck')) {
    ctx.helpers.addFx(ctx.s, 'ring', PLACES.greenstep.x, PLACES.greenstep.y, 180, ctx.team);
    ctx.cutscene({ id: 'c12_no', at: 'greenstep', title: 'No', subtitle: 'The first blow does nothing. One clear note, and it gives her time. She squares the hammer on the block, as a tidy worker does.', speaker: 'wren', ttl: 6 });
    tell(ctx, C12, 'refuse_hammer');
    tell(ctx, C12, 'start'); // Dessa still means it, and only now is there something to ask for
    tell(ctx, C12, 'phase_1');
    return;
  }
  if (isDone(ctx, 'block')) hearOut(ctx, 'refuse');
}

/** The horn if somebody has it. Otherwise Wren has. */
function askTheBoats(ctx) {
  const { clock } = ctx;
  if (!isDone(ctx, 'call') && ((quiet(ctx) && !ctx.c.comms) || clock > 25)) levelCall(ctx);
}

/** Hearth, Well, Raid, and one more. By day it asks. By night, ninety-four pairs of hands know what to do about a Wall. */
function levelCall(ctx) {
  const { s, vars, phase } = ctx, at = phase.id === 'fourth_call' ? PLACES.greenstep : ctx.ember;
  ctx.helpers.addFx(s, 'ring', at.x, at.y, 600, ctx.team);
  if (phase.id === 'fourth_call') return void ctx.objective('call', { cur: 1 });
  if (s.phase !== 'night' || vars.lifted) return;
  vars.lifted = true;
  for (const st of works(ctx)) {
    st.hp = Math.min(st.max, st.hp + st.max * LEVEL_MEND);
    st.temper = 5;
  }
  ctx.say(line('boatman', 'That is us. That is OUR one. Hands on the Wall, all of you!'));
}

/** Nobody has carried a whole fire past the Hearthwell. It bows, and it does not ask whose. */
function pastTheWell(ctx) {
  const { s, c } = ctx;
  if (!c.cradle || c.cradle.progress < 0.48 || !once(ctx, 'bow')) return;
  ctx.healCradle(c.cradle.max * 0.3);
  for (const h of ctx.heroes()) Object.assign(h, { ult: 100, rush: Math.max(h.rush, 12) });
  ctx.helpers.addFx(s, 'capture', PLACES.well.x, PLACES.well.y, 240, ctx.team);
  ctx.cutscene({ id: 'c12_well', at: 'well', title: 'The Wellfire bows', subtitle: 'Gold, and all of it one way. It has pulled between three for seventy-five years, and now there is nobody left to pull against.', speaker: 'dart', ttl: 6 });
  tell(ctx, C12, 'phase_3'); // the gold in the air is this
}

/** Brazier Rise as Amber left it, with a second hold's works in it and some of a third's. */
function theHoldInTheNorth(ctx) {
  raise(ctx, 'turret', 'rise', [[-3, 2], [2, 3], [-1, 4]], 2);
  raise(ctx, 'turret', 'rise', [[-2, -4], [2, -3]]);
  raise(ctx, 'frost', 'rise', [[-4, 2], [3, 2]], 2);
  raise(ctx, 'shield', 'rise', [[1, 1], [-2, -1]], 2);
  raise(ctx, 'spikes', 'rise', [[-6, 4], [-5, 5], [5, 5], [6, 4], [0, -6]]);
}

const SIDES = {
  colossus: { at: SOUTH_WEST, title: 'South-west: the Colossus', subtitle: 'The first answer the ash ever gave to a wall. It has come to the first hearthstone, and there are ninety-four people on it.' },
  matriarch: { at: SOUTH_EAST, title: 'South-east: the Hive Matriarch', subtitle: 'Long and low, over the ground where the Azure lamp went out. She is never alone.' },
  sovereign: { at: NORTH_SLOPE, title: 'The north slope: the Ash Sovereign', subtitle: 'The same coat. Behind it, on the other two sides, what was put down is getting up.' },
};

/** A Tyrant on its own side of the hill, once. */
function rise(ctx, type) {
  if (!once(ctx, `rise_${type}`)) return;
  const { s } = ctx, { at, ...said } = SIDES[type], e = ctx.helpers.spawnEnemy(s, type, ctx.team, at.x, at.y), more = WHOLE[ctx.difficulty.id];
  Object.assign(e, { hp: e.hp * more, max: e.max * more });
  ctx.vars[type] = e.id;
  ctx.cutscene({ id: `c12_${type}`, at, speaker: type, ttl: 5, ...said });
  tell(ctx, C12, 'boss_arrival');
}

/** The third Tyrant, and then the first two again, thinner, from where they fell. After that there is nothing left to come. */
function allThree(ctx) {
  const { s, vars, clock } = ctx;
  if (clock > 3) rise(ctx, 'sovereign');
  if (clock > 16 && once(ctx, 'echoes')) {
    vars.echoes = [['colossus', SOUTH_WEST], ['matriarch', SOUTH_EAST]].map(([type, at]) => {
      const e = ctx.helpers.spawnEnemy(s, type, ctx.team, at.x, at.y), less = ECHO[ctx.difficulty.id];
      Object.assign(e, { hp: e.hp * less, max: e.max * less });
      ctx.helpers.addFx(s, 'ring', at.x, at.y, 160, -1);
      return e.id;
    });
    weep(ctx, { x: ctx.ember.x, y: ctx.ember.y + 90 });
    ctx.say(line('tamsin', 'Three sides, and a Tyrant on each. It has never sent three in one night. It has never seen this many of us either.'));
    s.spawn = s.spawn.filter(sp => sp.at < s.t + LATER / 2);
  }
  dawnIsHere(ctx);
}

registerMissionPack([c11Sovereign, c12Citadel]);
