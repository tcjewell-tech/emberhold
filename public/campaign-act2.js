// Act II, 262 D.: the Wellfire, the Anvil and the Colossus. Days 4 and 5 of Wren Odell's vigil, and the fifth night.
// Contract: .audit/campaign-spec.md, section 5. Everything a mission must remember is in ctx.vars, so a checkpoint and a
// replay bring it back. A bot's directive is also asked by the client, on a snapshot with no ctx.vars: for this crew's
// heroes it reads only what is public.

import { registerMissionPack, PLACES, TEAM_AMBER, TEAM_AZURE } from './campaign.js';
import { getDialogue } from './campaign-lore.js';
import * as sim from './sim.js'; // the two files import each other: read it only inside a function

const ANVIL = 0, DART = 1, PATCH = 2, COG = 3, FORGE = 4;
const CELL = 40; // sim.js's own, which cannot be read while this file loads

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
const heroOf = (ctx, k) => ctx.s.heroes[ctx.team * 5 + k];
const works = (ctx, type) => ctx.s.structs.filter(st => st.team === ctx.team && !(st.ttl > 0) && (!type || st.type === type));

/** A point, counted in cells from the middle of a hold. */
const spot = (hold, dx, dy) => ({ x: PLACES[hold].x + dx * CELL + CELL / 2, y: PLACES[hold].y + dy * CELL + CELL / 2 });

/** A marker to stand at. `kind` is for its painter only. One with r: 0 is lit by the mission, never by the engine. */
const marker = (id, at, label, more) => ({ id, x: at.x, y: at.y, label, kind: 'stake', hold: 2.5, ...more });

/** Works that stand at once: [[dx, dy], ...] in cells from the hold. Cells in use are passed over. Returns the new ones. */
function raise(ctx, type, hold, cells) {
  const cx = Math.floor(PLACES[hold].x / CELL), cy = Math.floor(PLACES[hold].y / CELL), made = [];
  for (const [dx, dy] of cells) {
    const at = spot(hold, dx, dy);
    if (sim.structAt(ctx.s, cx + dx, cy + dy) || !sim.inArena(at.x, at.y, CELL / 2)) continue;
    const st = ctx.helpers.addStruct(ctx.s, type, ctx.team, cx + dx, cy + dy);
    ctx.helpers.addFx(ctx.s, 'fix', st.x, st.y, 30, ctx.team);
    made.push(st);
  }
  return made;
}

/** Corners turned to brass, as an upgrade leaves them. For a work of tier 1. */
function gild(st) {
  st.tier = 2;
  st.hp = st.max = st.max * sim.TIER2;
}

/** Bots share out the dark markers. The Engineer is left to build when `free` is true. */
function shareMarkers(ctx, hero, free = false) {
  const k = hero.i % 5, dark = (ctx.c.beacons ?? []).filter(b => !b.done);
  if (hero.team !== ctx.team || !dark.length) return undefined;
  if (free && k === COG) return null;
  const at = dark[k % dark.length];
  return { x: at.x, y: at.y, stopAt: 40, transit: true };
}

/**
 * A phase may carry two more lists of waves beside its `waves`: `hard` comes on Veteran and the Iron Vow, `vow` on the Iron
 * Vow alone. The engine's own numbers make each foe tougher; these make the story's set pieces fuller. Call it from onStep.
 */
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

/** A rival fire the chronicle still needs: tonight's Tide may bring it low, never put it out. */
function keepLit(ctx, team, share = 0.2) {
  const { alive, ember } = ctx.s.teams[team];
  if (alive) ember.hp = Math.max(ember.hp, ember.max * share);
}

/** No objectives: ends once everything has been said, so victory cuts no line off. It waits its turn to begin. */
const lastWord = (label, say) => ({
  id: 'last_word', label, objectives: [], emberSafe: true, checkpoint: false,
  onStep(ctx) { if (quiet(ctx) && once(ctx, 'last_word')) ctx.say(say); },
});

const LAMP = { x: 960, y: 2290 }; // the lamp stand on the seat's own terrace, on the side the Tide comes from
const hearth = target => ({ id: 'hearth', kind: 'ember', label: `Keep the Ember above ${target}%`, target });
const falls = target => ({ id: 'falls', kind: 'deaths', label: `No more than ${target} falls`, target });

// ---------------------------------------------------------------- c05_wellfire: Day 4 and Night 4

const C5 = voice('c05_wellfire');
const RIM = { x: 1560, y: 1950 };          // where the five wait until all of them are there
const AMBER_WALLS = { x: 2080, y: 1040 };  // where Azure goes to spend the rest of the day
const AZURE_AT_WELL = [[-10, 40], [95, 55], [40, -60]]; // Anvil, Dart and Patch, in the ring before anyone
const OUR_RING = [[-45, 25], [-105, 30], [-80, 75], [-20, 85], [-75, -30]];
const HELD_SECONDS = 8, AZURE_PROGRESS = 4.5; // Azure counts and waits: it never fills the last of the ring while it is watched

// Night 4's tears. `from`: what it falls out of, if one of those is near the hold when it is due.
const TEARS = [
  { at: 9, kind: 'fury', from: 'spitter' },
  { at: 13, kind: 'mend', from: 'skitter' },
  { at: 25, kind: 'surge', from: 'skitter' },
  { at: 36, kind: 'goldrush', from: 'breaker' },
];
const TEAR_LINES = { fury: 'first_blood', surge: 'secondary_done', goldrush: 'boss_arrival' };

const c05Wellfire = {
  id: 'c05_wellfire',
  rivals: [TEAM_AMBER, TEAM_AZURE],
  film: { end: 'hearthwell' },
  bonus: [
    hearth(50), falls(8),
    { id: 'calls', kind: 'manual', label: 'Sound all three calls: Hearth, Well and Raid', target: 3 },
    { id: 'tears', kind: 'manual', label: 'Take 5 Tears before they cool', target: 5 },
  ],

  phases: [
    // "So do not be one of three. Be one of five."
    {
      id: 'call',
      label: 'A falling note is the Well',
      clock: 'held',
      objectives: [
        { id: 'five', kind: 'manual', label: 'Bring all five to the rim', target: 5 },
        { id: 'hear', kind: 'manual', label: 'Learn the three calls', target: 3 },
        { id: 'well_call', kind: 'horn', call: 'well', label: 'Sound the Well-call', target: 1, optional: true },
      ],
      say: [
        line('tamsin', 'A falling note is the Well. Two short is the Hearth. One long and rising is the Raid. A call carries eight breaths.'),
        ...C5('start'),
      ],
    },

    // Azure is in the ring first, with most of it filled. It leaves when it is outnumbered for long enough, and not before.
    {
      id: 'ring',
      label: 'Five to three',
      clock: 'objective',
      objectives: [
        { id: 'outnumber', kind: 'manual', label: 'Hold more of the ring than Azure', target: HELD_SECONDS },
        { id: 'well', kind: 'core', label: 'Take the Core', target: 1 },
      ],
      say: C5('phase_2'),
    },

    // The Blessing lasts until dawn, and the day is still running.
    {
      id: 'blessed',
      label: 'Blessed, and an hour of light',
      objectives: [
        { id: 'home', kind: 'hold', label: 'Carry the Blessing home', target: 3, at: LAMP, r: 160, orElse: 'dusk' },
        { id: 'works', kind: 'build', label: 'Have 12 works standing by dusk', target: 12, orElse: 'dusk' },
        { id: 'hear', kind: 'manual', label: 'Get your breath back together', target: 3, orElse: 'dusk' },
      ],
      onStep: ctx => hearOut(ctx),
      say: [
        line('anvil', 'It is a little of what it was like when the fire was whole. A very little.'),
        line('wren', 'The blue Dart is on the ridge. She raised one hand, flat. What was that?'),
        line('dart', 'That is the most that is left.'),
      ],
    },

    {
      id: 'fourth',
      label: 'Night 4: the tears come down',
      begin: 'night',
      surges: { count: 3, every: 18 },
      objectives: [
        { id: 'windfall', kind: 'timer', label: 'Hold while the tears come down', target: 50 },
        { id: 'strip', kind: 'scrap', label: 'Gather 120 Scrap', target: 120, optional: true },
      ],
      waves: [
        { at: 5, types: { spitter: 3 }, near: 'hold', radius: 400 },
        { at: 32, types: { breaker: 1, skitter: 4 }, near: 'hold', radius: 400 },
      ],
      hard: [{ at: 10, every: 14, count: 3, types: { skitter: 6, spitter: 2 }, near: 'hold', radius: 420 }],
      vow: [{ at: 22, every: 14, count: 2, types: { breaker: 2 }, near: 'hold', radius: 420 }],
      onStep: fourthNight,
    },

    // The last tear. Whoever takes it, the whole hold has it, and everything left in the ground comes to see.
    {
      id: 'amber',
      label: 'Older than theirs',
      objectives: [
        { id: 'take', kind: 'manual', label: 'Take the amber tear', target: 1 },
        { id: 'dawn', kind: 'night', label: 'Hold until dawn', target: 1 },
      ],
      say: line('wren', 'Whose is that?'),
      onStep: amberTear,
    },

    lastWord('The sun comes up', [
      line('dart', 'Do not ask me what I saw.'),
      line('wren', 'I saw it too.'),
      line('forge', 'It is tomorrow. The well brings up the other thing, and I would like you to see it from where I stood. In my mantle.'),
    ]),
  ],

  triggers: [
    { on: 'capture', side: 'own', cutscene: { id: 'c05_blessing', at: 'well', title: 'The Blessing', subtitle: 'The whole column bows, lies down along the ground, and runs for home. There is gold on all five.', speaker: 'dart', ttl: 6 } },
    { on: 'ember', at: 35, say: C5('ember_low') },
  ],

  hooks: {
    onStart(ctx) {
      AZURE_AT_WELL.forEach(([dx, dy], k) => Object.assign(ctx.s.heroes[TEAM_AZURE * 5 + k], { x: PLACES.well.x + dx, y: PLACES.well.y + dy }));
    },

    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      if (phase.id === 'ring') { // the ground opens its gold eye as the fifth one gets there
        const { s } = ctx;
        s.core = { x: PLACES.well.x, y: PLACES.well.y, team: TEAM_AZURE, prog: AZURE_PROGRESS };
        s.coreSpawned = true;
      }
      if (phase.id === 'amber') {
        const anvil = heroOf(ctx, ANVIL), at = anvil.alive ? anvil : LAMP;
        dropTear(ctx, 'unity', { x: at.x + 120, y: at.y - 60 });
      }
    },

    onStep(ctx) {
      hardWaves(ctx);
      keepLit(ctx, TEAM_AMBER);
      keepLit(ctx, TEAM_AZURE);
      countTears(ctx);
      if (ctx.phase.id === 'call') { gatherAtRim(ctx); hearOut(ctx); }
      if (ctx.phase.id === 'ring') fiveToThree(ctx);
    },

    onEvent(ctx, e) {
      if (e.on === 'horn' && once(ctx, `horn_${e.call}`)) advance(ctx, 'calls');
      if (e.on === 'down' && e.team === ctx.team) tell(ctx, C5, 'hero_down');
      if (e.on === 'goldrush' && e.team === ctx.team) tell(ctx, C5, 'boss_arrival');
      if (e.on === 'unity' && e.team === ctx.team && ctx.phase.id === 'amber' && once(ctx, 'unity')) {
        ctx.objective('take', { cur: 1 });
        ctx.cutscene({ id: 'c05_unity', at: ctx.ember, title: 'Five voices', subtitle: 'There is a fire as big as a house, the colour of honey, and five of them round it.', speaker: 'wren', ttl: 6 });
        tell(ctx, C5, 'ember_unity');
        // Fifteen breaths in which the hold moves like one animal, and something for it to move against.
        ctx.spawnWave({ types: { skitter: 9 }, near: 'hold', radius: 380 });
        ctx.spawnWave({ types: { skitter: 6, spitter: 3 }, near: 'hold', radius: 420 });
        ctx.spawnWave({ types: { breaker: 2 }, near: 'hold', radius: 360 });
      }
    },

    directive(ctx, hero) {
      const { s, phase } = ctx, k = hero.i % 5, { well } = PLACES;
      if (s.phase === 'night') return null;
      if (hero.team === TEAM_AZURE && k <= PATCH) {
        if (ctx.vars.counted) return { ...AMBER_WALLS, stopAt: 60, transit: true };
        const [dx, dy] = AZURE_AT_WELL[k];
        return { x: well.x + dx, y: well.y + dy, stopAt: 15, transit: true };
      }
      if (hero.team !== ctx.team) return { x: PLACES[hero.team === TEAM_AMBER ? 'rise' : 'point'].x, y: PLACES[hero.team === TEAM_AMBER ? 'rise' : 'point'].y, stopAt: 160, transit: false };
      if (phase.id === 'call') return { x: RIM.x + 30 * (k - 2), y: RIM.y + 20 * (k % 2), stopAt: 30, transit: true };
      if (phase.id === 'ring') return { x: well.x + OUR_RING[k][0], y: well.y + OUR_RING[k][1], stopAt: 15, transit: true };
      return phase.id === 'blessed' && k === COG ? null : undefined;
    },
  },
};

/** The most that have stood at the rim together. Somebody who is down, or away from the keyboard, holds the rest up only so long. */
function gatherAtRim(ctx) {
  const here = near(ctx.heroes(), PLACES.well, 430).length;
  ctx.objective('five', ctx.clock > 40 ? { done: true } : { cur: here });
}

/** The ring, by heads. Azure stays while it holds; then it counts, stands up, and goes in step. */
function fiveToThree(ctx) {
  const { s, vars, clock, dt } = ctx, blue = s.heroes.filter(h => h.alive && h.team === TEAM_AZURE);
  if (near(ctx.heroes(), PLACES.well, 300).length) tell(ctx, C5, 'phase_1');
  if (!s.core) return;
  if (!vars.counted && s.core.team === TEAM_AZURE) s.core.prog = Math.min(s.core.prog, AZURE_PROGRESS);
  const { n } = sim.coreContestants(s);
  if (n[ctx.team] > n[TEAM_AZURE]) advance(ctx, 'outnumber', dt);
  if (n[ctx.team] >= 4 || clock > 14) tell(ctx, C5, 'phase_3');
  if (clock > 60) ctx.objective('outnumber', { done: true });
  if (isDone(ctx, 'outnumber') && !vars.counted) {
    vars.counted = true;
    tell(ctx, C5, 'wellfire_pull');
    for (const h of blue) if (h.i % 5 <= PATCH) h.sprint = 1.4; // walking backward, guns up, and not slowly
  }
}

function dropTear(ctx, kind, at) {
  const { s, vars } = ctx, p = { id: s.nextId++, kind, x: at.x, y: at.y, ttl: sim.PICKUP_TTL };
  s.pickups.push(p);
  ctx.helpers.addFx(s, 'power', p.x, p.y, 34, -1);
  (vars.tears ??= []).push({ id: p.id, until: s.t + sim.PICKUP_TTL - 0.5 });
}

/** A tear gone before its time was taken by somebody; at night there is nobody at the hold but us. */
function countTears(ctx) {
  const { s, vars } = ctx;
  vars.tears = (vars.tears ?? []).filter(t => {
    if (s.pickups.some(p => p.id === t.id)) return true;
    if (s.t < t.until) advance(ctx, 'tears');
    return false;
  });
}

/** Each tear falls out of what the chronicle says it fell out of, if there is one of those near enough to fall. */
function fourthNight(ctx) {
  const { s, clock, helpers } = ctx;
  for (const t of TEARS) {
    if (clock < t.at || ctx.vars.once?.[`tear_${t.kind}`]) continue;
    const from = near(s.enemies.filter(e => e.type === t.from && !e.dead), ctx.ember, 400).sort((a, b) => a.hp - b.hp || a.id - b.id)[0];
    if (!from && clock < t.at + 6) continue; // give it a little longer to walk in
    once(ctx, `tear_${t.kind}`);
    dropTear(ctx, t.kind, from ?? LAMP);
    if (from) helpers.hurtEnemy(s, from, from.hp + (from.shield ?? 0) + 1, ctx.team, -1);
    if (TEAR_LINES[t.kind]) tell(ctx, C5, TEAR_LINES[t.kind]);
  }
}

/** "Take it. I can't make my hand do it." If nobody has after a while, it jumps to the nearest hand by itself. */
function amberTear(ctx) {
  const { s, clock, helpers } = ctx;
  dawnIsHere(ctx);
  if (isDone(ctx, 'take') || clock < 12) return;
  const hand = helpers.nearest(ctx.heroes(), LAMP.x, LAMP.y, Infinity, () => true);
  const tear = s.pickups.find(p => p.kind === 'unity');
  if (!hand) return;
  if (tear) Object.assign(tear, { x: hand.x, y: hand.y });
  else dropTear(ctx, 'unity', hand); // it cooled while all five were down
}

// ---------------------------------------------------------------- c06_the_anvil: Day 5, before dusk

const C6 = voice('c06_the_anvil');
const STONE = { x: 1610, y: 1950 }; // "where we fell"

// Where the hearth-crew fell, in the order every child on the Terraces can say. The fifth place is the anvil's own.
const FELL = [
  { id: 'fell_sael', at: { x: 1060, y: 2230 }, label: 'Sael first, out ahead', say: line('dart', 'Sael first, out ahead. That is me. There is a skipping rhyme. I hate it.') },
  { id: 'fell_nell', at: { x: 1210, y: 2150 }, label: 'Nell at the gun', say: line('cog', 'Nell at the gun. Here. I was counting nails. I had four.') },
  { id: 'fell_imre', at: { x: 1350, y: 2080 }, label: 'Imre with his hands full', say: line('patch', 'Imre with his hands full. They were. It did not help anybody.') },
  { id: 'fell_orrin', at: { x: 1480, y: 2010 }, label: 'Orrin in the door', say: line('anvil', 'Orrin in the door. I held it as long as there was a door.') },
];
// Not the way she does it. Orrin in with her, Imre at the rim, Sael and Nell wide, on the ground they come up through.
const PLACES_IN_RING = [
  { id: 'orrin', k: ANVIL, at: { x: 1838, y: 1800 }, label: 'Orrin: in with her' },
  { id: 'imre', k: PATCH, at: { x: 1745, y: 1850 }, label: 'Imre: at the rim' },
  { id: 'sael', k: DART, at: { x: 1900, y: 1650 }, label: 'Sael: wide' },
  { id: 'nell', k: COG, at: { x: 1960, y: 1930 }, label: 'Nell: wide' },
];
const MARK_SECONDS = 3.5;  // long enough to say who it was
const PLACE_SECONDS = 2;
const BLOCK_BREATHS = 14; // breaths of Breakers at the block before the tools are no longer square

const c06TheAnvil = {
  id: 'c06_the_anvil',
  shrine: null, // two of them come up today, so the mission raises each one itself
  bonus: [
    hearth(80), falls(4),
    { id: 'raise', kind: 'upgrade', label: 'Have 2 raised works', target: 2 },
    { id: 'square', kind: 'manual', label: 'Leave the tools square: keep the Breakers off the block', target: 1 },
  ],

  phases: [
    // A walk at the pace of the oldest of them, past four places on a slope. The marks answer only to Maren, and only in company.
    {
      id: 'walk',
      label: 'At Forge\'s pace',
      clock: 'held',
      objectives: [{ id: 'pace', kind: 'manual', label: 'Walk with Maren, two or more beside her', target: FELL.length }],
      beacons: FELL.map(f => marker(f.id, f.at, f.label, { kind: 'mark', r: 0 })),
      say: [
        line('wren', 'Everything hurts. Is it always like this?'),
        line('forge', 'It is seventy. Mind the step. I would like, once, to be kept.'),
      ],
      onStep: walkWithMaren,
    },

    {
      id: 'stone',
      label: 'The black stone, where they fell',
      clock: 'held',
      objectives: [
        { id: 'altar_offering', kind: 'shrine', label: 'Kneel at the Blood Altar', target: 1 },
        { id: 'stone_guard', kind: 'kill', type: 'skitter', label: 'Put down what rises', target: 12 },
      ],
      say: [
        line('wren', 'The black stone. The Altar.'),
        line('forge', 'Is where we fell. That is why the fire pays there. It is the nearest it comes to grief.'),
      ],
      triggers: [{ on: 'shrine', side: 'own', say: [
        line('tamsin', 'It has paid. A tenth of what it had, and it made no sound at all.'),
        line('patch', 'Five up, and the last one wears a crown. Close in on whoever knelt.'),
      ] }],
      waves: [ // grief carries a long way under the ground
        { at: 9, types: { skitter: 5 }, near: STONE, radius: 330 },
        { at: 17, types: { skitter: 4, spitter: 2 }, near: STONE, radius: 330 },
      ],
      hard: [{ at: 14, types: { skitter: 5, spitter: 2 }, near: STONE, radius: 320 }],
      vow: [{ at: 18, types: { skitter: 5 }, near: STONE, radius: 320, elite: 'frenzied' }],
    },

    // The one quiet place in the act.
    {
      id: 'truth',
      label: 'The book left open',
      clock: 'held',
      emberSafe: true,
      objectives: [{ id: 'listen', kind: 'manual', label: 'Stand with Maren at the anvil and hear her out', target: 7 }], // her lines, and Wren's
      say: [
        line('forge', 'They ran the fire down here to me, and three captains came with it, shouting. The boats. The well. The ground.'),
        line('wren', 'Which of them was right?'),
        line('forge', 'All of them. That was the horror of it. So I thought: three. Three fires, and no one night can reach them all.'),
        line('forge', 'I hit it twice. The first blow did nothing. I had time to change my mind.'),
        line('forge', 'I thought: I have left the book open. And then I woke up. Three times. On three hills.'),
        line('wren', 'Fifteen of you, on three hills. And there were only ever five.'),
        line('forge', 'I have never got used to the arithmetic.'),
      ],
      triggers: [{ on: 'time', at: 0.5, cutscene: { id: 'c06_anvil', at: 'well', title: 'The anvil', subtitle: 'An ordinary smith\'s anvil, on a block. The tools are laid out square, as at the end of a day.', speaker: 'forge', ttl: 6 } }],
      onStep: hearHerOut,
    },

    {
      id: 'kept',
      label: 'Not the way she does it',
      clock: 'held',
      objectives: [
        { id: 'formation', kind: 'manual', label: 'Take your places round Maren', target: PLACES_IN_RING.length },
        { id: 'forge_temper', kind: 'shrine', label: 'Offer at the anvil and deepen a Relic', target: 1 },
      ],
      beacons: PLACES_IN_RING.map(p => marker(p.id, p.at, p.label, { kind: 'mark', r: 0 })),
      say: C6('start'),
      onStep: standRoundMaren,
    },

    // The ground objects. They come for the block and the tools, not for the heroes.
    {
      id: 'object',
      label: 'The ground objects',
      clock: 'held',
      objectives: [
        { id: 'guards', kind: 'kill', type: 'breaker', label: 'Break the three Breakers', target: 3 },
        { id: 'crowned', kind: 'kill', elite: true, label: 'Break the Crowned among them', target: 1 },
        { id: 'block', kind: 'timer', label: 'Stand in front of her things', target: 45 },
      ],
      say: C6('phase_2'),
      waves: [
        { at: 7, types: { skitter: 5 }, near: 'well', radius: 380 },
        { at: 15, types: { skitter: 1 }, near: 'well', radius: 340, elite: 'frenzied' },
        { at: 19, types: { breaker: 2, skitter: 3 }, near: 'well', radius: 380 },
        { at: 29, types: { breaker: 1, spitter: 3 }, near: 'well', radius: 380 },
      ],
      hard: [
        { at: 10, types: { spitter: 4, skitter: 4 }, near: 'well', radius: 380 },
        { at: 20, types: { breaker: 1, skitter: 4 }, near: 'well', radius: 380 },
      ],
      vow: [{ at: 26, types: { breaker: 1 }, near: 'well', radius: 380, elite: 'plated' }],
      onStep: standInFrontOfHerThings,
    },

    {
      id: 'home',
      label: 'Why it keeps happening',
      clock: 'held',
      objectives: [{ id: 'home', kind: 'manual', label: 'Bring Maren home to the seat', target: 1 }],
      say: [
        line('forge', 'Hm.'),
        line('wren', 'Every vigil ends with one fire, whole. Why not leave it?'),
        line('forge', 'Because it counts the nights. Every one worse than the last. The only thing that quiets it is to move the fire.'),
        line('forge', 'A whole one takes about ninety pairs of hands. A third, six people can carry. So somebody takes my hammer.'),
      ],
      onStep(ctx) {
        const maren = heroOf(ctx, FORGE);
        const company = near(ctx.heroes(), ctx.ember, 300);
        if ((maren.alive && company.includes(maren) && company.length >= 3) || ctx.clock > 60) ctx.objective('home', { cur: 1 });
      },
    },

    lastWord('Corners turned to brass', [
      line('wren', 'What comes tonight?'),
      line('forge', 'The same thing that came the first time. It has not had a new idea about walls in seventy-five years. It does not need one.'),
    ]),
  ],

  triggers: [
    { on: 'down', side: 'own', say: C6('hero_down') },
    { on: 'ember', at: 35, say: C6('ember_low') },
  ],

  hooks: {
    onStart(ctx) { // what the anvil will reach for from a mile away
      raise(ctx, 'frost', 'greenstep', [[2, -4]]);
      raise(ctx, 'shield', 'greenstep', [[1, 1]]);
    },

    onPhase(ctx, { phase, entering }) {
      if (phase.id === 'stone' && entering) callUp(ctx, 'blood_altar', STONE);
      if (phase.id === 'object' && !entering && (ctx.vars.block ?? 0) < BLOCK_BREATHS) ctx.objective('square', { cur: 1 });
    },

    onStep(ctx) {
      hardWaves(ctx);
      const gold = type => works(ctx, type).some(st => st.tier >= 2);
      if (gold('frost') && gold('shield')) tell(ctx, C6, 'secondary_done');
    },

    onEvent(ctx, e) {
      if (e.on === 'shrine' && ctx.phase.id === 'kept') {
        const maren = heroOf(ctx, FORGE); // the line names Yusta Kell's level, so that is the one that takes the gold
        ctx.relic('fortifier', maren);
        if (!sim.isEmpowered(maren, 'fortifier')) ctx.helpers.grantRelic(maren, 'fortifier', true);
        tell(ctx, C6, 'forge_temper');
        for (const type of ['frost', 'shield']) if (!works(ctx, type).some(st => st.tier >= 2)) works(ctx, type).slice(0, 1).forEach(gild); // it chose these two
      }
      if (e.on === 'spawn' && e.type === 'breaker' && e.elite) tell(ctx, C6, 'boss_arrival');
    },

    directive(ctx, hero) {
      if (hero.team !== ctx.team) return null;
      const k = hero.i % 5, maren = ctx.s.heroes[ctx.team * 5 + FORGE], a = k * Math.PI / 2;
      const beside = r => (maren.alive ? { x: maren.x + Math.cos(a) * r, y: maren.y + Math.sin(a) * r, stopAt: 20, transit: true } : null);
      switch (ctx.phase.id) {
        case 'walk': {
          const next = ctx.c.beacons?.find(b => !b.done);
          return k === FORGE ? next && { x: next.x, y: next.y, stopAt: 20, transit: true } : beside(70);
        }
        case 'truth': return { x: PLACES.well.x + Math.cos(a) * 60, y: PLACES.well.y + Math.sin(a) * 60, stopAt: 20, transit: true };
        case 'kept': {
          if (k === FORGE) return { ...PLACES.well, stopAt: 8, transit: true };
          return { ...PLACES_IN_RING.find(p => p.k === k).at, stopAt: 10, transit: true };
        }
        case 'object': return k === ANVIL ? { x: PLACES.well.x + 40, y: PLACES.well.y, stopAt: 30, transit: true } : { x: PLACES.well.x, y: PLACES.well.y, stopAt: 150, transit: false };
        case 'home': return k === FORGE ? { ...LAMP, stopAt: 40, transit: true } : beside(80);
        default: return undefined;
      }
    },
  },
};

/** Bring a shrine up where the story has it. The day's own draw is spent, so there is never a second one beside it. */
function callUp(ctx, kind, at) {
  ctx.s.shrine = { kind, x: at.x, y: at.y, team: -1, prog: 0 };
  ctx.s.shrineSpawned = true;
}

/** Each mark is lit by Maren standing at it with two others in reach of her dome, and says who fell there. */
function walkWithMaren(ctx) {
  const maren = heroOf(ctx, FORGE), mark = ctx.c.beacons.find(b => !b.done);
  if (!mark) return;
  const kept = maren.alive && gap(maren, mark) < 90 && near(ctx.heroes(), maren, 200).length >= 3;
  if (!kept || !quiet(ctx)) return;
  mark.prog = Math.min(1, (mark.prog ?? 0) + ctx.dt / MARK_SECONDS);
  if (mark.prog < 1) return;
  mark.done = true;
  delete mark.prog;
  ctx.say(FELL.find(f => f.id === mark.id).say);
  advance(ctx, 'pace');
}

/** To whoever is standing there with her. */
function hearHerOut(ctx) {
  if (near(ctx.heroes(), PLACES.well, 170).length || ctx.clock > 90) hearOut(ctx, 'listen');
}

/** The anvil comes up when they are placed, or when they have been long enough about it. */
function standRoundMaren(ctx) {
  const others = ctx.heroes().filter(h => h.i % 5 !== FORGE);
  for (const b of ctx.c.beacons) {
    if (b.done || !near(others, b, 55).length) continue;
    b.prog = (b.prog ?? 0) + ctx.dt / PLACE_SECONDS;
    if (b.prog < 1) continue;
    b.done = true;
    delete b.prog;
  }
  if (near(ctx.heroes().filter(h => h.i % 5 === ANVIL), PLACES.well, 90).length) tell(ctx, C6, 'phase_1');
  ctx.objective('formation', ctx.clock > 30 ? { done: true } : { cur: ctx.c.beacons.filter(b => b.done).length });
  if (isDone(ctx, 'formation') && (quiet(ctx) || ctx.clock > 40) && once(ctx, 'anvil_up')) callUp(ctx, 'relic_forge', PLACES.well);
}

/** Breakers go for the block. While Orrin is in the way he is what they hit, and Reforge has something built to work on. */
function standInFrontOfHerThings(ctx) {
  const { s, vars, clock, dt, helpers } = ctx, anvil = heroOf(ctx, ANVIL), maren = heroOf(ctx, FORGE);
  const heavy = s.enemies.filter(e => e.type === 'breaker' && !e.dead);
  const inTheWay = anvil.alive && gap(anvil, PLACES.well) < 130;
  for (const e of heavy) if (inTheWay && gap(e, anvil) < 420) Object.assign(e, { taunt: anvil.i, tauntTtl: 0.5 });
  if (!inTheWay) vars.block = (vars.block ?? 0) + dt * near(heavy, PLACES.well, 110).length;
  if (clock > 5 && anvil.alive && maren.alive && gap(anvil, maren) < 200 && once(ctx, 'plate')) {
    anvil.shield = anvil.shieldMax;
    helpers.heal(s, maren, anvil, 90);
    helpers.addFx(s, 'fix', anvil.x, anvil.y, 60, ctx.team);
    tell(ctx, C6, 'phase_3');
  }
  if (vars.once?.plate && clock > 9 && near(heavy, PLACES.well, 200).length) tell(ctx, C6, 'first_blood');
}

// ---------------------------------------------------------------- c07_colossus: Day 5 at dusk, and Night 5

const C7 = voice('c07_colossus');
const EAST = { x: 1440, y: 2330 };   // the side that stands up all in one piece
const TRICKS = 3;                    // great tricks up at once that rock it on its feet
const TWO_TURRETS = 2;
// A Tyrant has to stand long enough to be fought by five great tricks. The Vow's own armour already sees to that.
const HILL_OF_SLAG = { keeper: 2.4, veteran: 1.7, iron_vow: 1.1 };
const C7_WORKS = {
  wall_east: { type: 'wall', cells: [[6, -2], [6, -1], [6, 0], [6, 1]] },
  gap_south: { type: 'spikes', cells: [[5, 4], [4, 5], [6, 3], [5, 5]] },
  wall_well: { type: 'wall', cells: [[1, -6], [2, -6], [3, -6]] },
};

const c07Colossus = {
  id: 'c07_colossus',
  bonus: [
    hearth(45), falls(8),
    { id: 'rings', kind: 'manual', label: 'Be outside the ring for 4 blows', target: 4 },
    { id: 'together', kind: 'manual', label: `Have ${TRICKS} Ultimates running at once`, target: 1 },
  ],

  phases: [
    {
      id: 'orders',
      label: 'Standing orders for a Tyrant night',
      clock: 'held',
      objectives: [
        { id: 'fortify', kind: 'beacon', label: 'Fortify the east side', target: 3 },
        { id: 'works', kind: 'build', label: 'Have 20 works standing', target: 20 },
        { id: 'brass', kind: 'upgrade', label: 'Have 4 works at tier 2', target: 4, optional: true },
      ],
      beacons: [
        marker('wall_east', spot('greenstep', 5, -1), 'East Wall'),
        marker('gap_south', spot('greenstep', 4, 4), 'South gap'),
        marker('wall_well', spot('greenstep', 2, -5), 'Well-side Wall'),
      ],
      say: [
        line('tamsin', 'The ground gathers before the blow. Be outside the ring when it closes. The rest of the sheet is for when you are bored.'),
        line('patch', 'It fills with red from the middle. About a breath. When the red reaches the rim, be somewhere else.'),
        line('cog', 'And the moon has an edge on it. Iron band. It is due tomorrow, not tonight! It breaks what is built.'),
      ],
    },

    // Breakers first. The Tyrant waits under them. No moon tonight: they come every third night, and this is the fifth.
    {
      id: 'breakers',
      label: 'Breakers first',
      begin: 'night',
      surges: { count: 2, every: 22 },
      objectives: [
        { id: 'under', kind: 'timer', label: 'Hold the works against the Breakers', target: 30 },
        { id: 'iron', kind: 'kill', type: 'breaker', label: 'Break 4 Breakers', target: 4, optional: true },
      ],
      say: line('tamsin', 'Two short. Everyone home tonight. Sit.'),
      waves: [
        { at: 3, types: { breaker: 2 }, near: EAST, radius: 120 },
        { at: 13, types: { breaker: 2, skitter: 4 }, near: 'hold', radius: 430 },
      ],
      hard: [{ at: 8, every: 10, count: 2, types: { breaker: 1, skitter: 5 }, near: 'hold', radius: 430 }],
      vow: [{ at: 20, types: { breaker: 2 }, near: 'hold', radius: 430 }],
    },

    {
      id: 'tyrant',
      label: 'The Colossus',
      objectives: [
        { id: 'tyrant', kind: 'kill', type: 'colossus', label: 'Break the Colossus', target: 1 },
        { id: 'seat', kind: 'ember', label: 'Keep it off the seat: Ember above 60%', target: 60, optional: true },
        { id: 'turrets', kind: 'manual', label: 'Have 2 Turrets standing when it falls', target: 1, optional: true },
      ],
      say: C7('start'),
      hard: [{ at: 20, every: 18, count: 3, types: { skitter: 6, spitter: 2 }, near: 'hold', radius: 430 }],
      vow: [{ at: 30, every: 24, count: 2, types: { breaker: 2 }, near: 'hold', radius: 430 }],
      onStep: tyrantNight,
    },

    {
      id: 'after',
      label: 'It lets go of itself',
      objectives: [{ id: 'dawn', kind: 'night', label: 'Hold until dawn', target: 1 }],
      say: [
        line('dart', 'A Tyrant always leaves a tear. Orrin. That is yours.'),
        line('tamsin', 'Dawn mends what is built. It does not mend the fire. We have held on less.'),
      ],
      onStep: dawnIsHere,
    },

    lastWord('The far side of the fifth night', [
      line('forge', 'That is the first fifth night in a long while that I have seen the far side of and not thought about the well.'),
      line('tamsin', 'Stood a Tyrant night. Came back running. That goes in the book.'),
    ]),
  ],

  triggers: [{ on: 'ember', at: 45, say: C7('ember_low') }],

  hooks: {
    onStart(ctx) {
      for (const st of [...raise(ctx, 'frost', 'greenstep', [[2, -4]]), ...raise(ctx, 'shield', 'greenstep', [[1, 1]])]) gild(st); // Maren's anvil did that
      raise(ctx, 'turret', 'greenstep', [[2, 2], [2, -3]]);
      raise(ctx, 'wall', 'greenstep', [[4, -2], [4, -1], [4, 0], [4, 1]]);
      for (const h of ctx.heroes()) h.ult = Math.max(h.ult, 50); // "a bright weight that has been filling for five nights"
    },

    onPhase(ctx, { phase, entering }) {
      if (phase.id !== 'tyrant' || !entering) return;
      const { s } = ctx, held = s.spawn.find(sp => sp.type === 'colossus');
      if (held) wakeAt(s, held, s.t + 3);
      else ctx.helpers.spawnEnemy(s, 'colossus', ctx.team, EAST.x, EAST.y);
    },

    onStep: hardWaves,

    onEvent(ctx, e) {
      const { s, phase } = ctx, work = e.on === 'beacon' && C7_WORKS[e.id];
      if (work) raise(ctx, work.type, 'greenstep', work.cells);
      // It is in tonight's list like any Tyrant. It stays under the ground until its own phase, and dawn waits for it.
      if (e.on === 'dusk') for (const sp of s.spawn.filter(o => o.type === 'colossus')) wakeAt(s, sp, s.t + 3600);
      if (e.on === 'spawn' && e.type === 'colossus') {
        const hill = s.enemies.find(o => o.id === e.id), more = HILL_OF_SLAG[ctx.difficulty.id];
        Object.assign(hill, EAST, { hp: hill.hp * more, max: hill.max * more });
        ctx.vars.tyrant = { id: e.id, at: ctx.clock };
        ctx.cutscene({ id: 'c07_colossus', at: EAST, title: 'The Colossus', subtitle: 'The frost lifts like a blanket with someone under it, and goes on lifting.', speaker: 'colossus', ttl: 6 });
        tell(ctx, C7, 'boss_arrival');
      }
      if (e.on === 'kill' && e.type === 'colossus' && works(ctx, 'turret').length >= TWO_TURRETS) {
        ctx.objective('turrets', { cur: 1 });
        tell(ctx, C7, 'secondary_done');
      }
      if (e.on === 'down' && e.team === ctx.team && phase.id === 'tyrant') tell(ctx, C7, 'hero_down');
    },

    directive(ctx, hero) {
      return ctx.phase.id === 'orders' ? shareMarkers(ctx, hero, true) : undefined;
    },
  },
};

/** Move one of tonight's risings to another time. The list is kept in order, as step() reads only its head. */
function wakeAt(s, sp, at) {
  sp.at = at;
  s.spawn.sort((a, b) => a.at - b.at);
}

/** The blows, the breaths between them, and what the Five spend to stand under them. */
function tyrantNight(ctx) {
  const { s, vars } = ctx, e = vars.tyrant && s.enemies.find(o => o.id === vars.tyrant.id && !o.dead);
  if (!e) return;
  const { r, every } = sim.ENEMIES.colossus.slam, T = s.teams[ctx.team], since = ctx.clock - vars.tyrant.at;
  const anvil = heroOf(ctx, ANVIL), dart = heroOf(ctx, DART), patch = heroOf(ctx, PATCH), cog = heroOf(ctx, COG), forge = heroOf(ctx, FORGE);

  // A blow has landed when the count goes back up. Whoever fell to it is still lying where it hit.
  if (vars.slam !== undefined && e.slam > vars.slam + every / 2) {
    const caught = near([anvil, dart, patch, cog, forge], e, r).some(h => h.alive || h.respawn > sim.RESPAWN - 0.1);
    if (!caught) advance(ctx, 'rings');
  }
  vars.slam = e.slam;
  if (since > 3) tell(ctx, C7, 'phase_1');
  if (e.slam < 1.1 && near(ctx.heroes(), e, r + 20).some(h => h.sprintCd > 0 && !(h.sprint > 0))) tell(ctx, C7, 'first_blood');

  // Five nights of charge: the first three have theirs when it reaches the Walls, the last two when it is hurt or the fire is.
  if (since > 10 && once(ctx, 'charged')) for (const h of [anvil, dart, cog]) h.ult = 100;
  if ((e.hp < e.max * 0.6 || ctx.ember.hp < ctx.ember.max * 0.6) && once(ctx, 'not_this_time')) for (const h of [patch, forge]) h.ult = 100;

  if (anvil.fortify > 0) tell(ctx, C7, 'phase_2');
  if (T.overclock > 0 || dart.overdrive > 0) tell(ctx, C7, 'phase_3');
  if (T.aegis > 0) tell(ctx, C7, 'aegis_up');
  if ((vars.patchUlt ?? 0) >= 100 && patch.ult < 50) tell(ctx, C7, 'second_wind');
  vars.patchUlt = patch.ult;

  const running = [anvil.fortify > 0, dart.overdrive > 0, T.overclock > 0, T.aegis > 0].filter(Boolean).length;
  if (running >= TRICKS && once(ctx, 'rocked')) {
    e.stun = Math.max(e.stun, 3);
    ctx.helpers.addFx(s, 'ring', e.x, e.y, r, ctx.team);
    ctx.objective('together', { cur: 1 });
    ctx.say(line('dart', 'All at once, and it rocks! Three breaths. Everything you have!'));
  }
}

registerMissionPack([c05Wellfire, c06TheAnvil, c07Colossus]);
