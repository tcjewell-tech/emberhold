// The Prologue, 187 D.: the chain cradle, the first night and the Sundering. The Five are alive, and nobody knows the Tide yet.
// Contract: .audit/campaign-spec.md, section 5. Everything a mission must remember is in ctx.vars, so a checkpoint and a
// replay bring it back. campaign-act1.js uses the small kit at the head of this file too.

import { registerMissionPack, PLACES } from './campaign.js';
import { getDialogue } from './campaign-lore.js';
import * as sim from './sim.js'; // sim.js and campaign.js import each other: read it only inside a function

// ---------------------------------------------------------------- the kit both packs use

const CELL = 40; // sim.js's CELL, which is not there yet while the modules load

/** The speech of one mission: voice('p1_cradle')('phase_1'). */
export const voice = missionId => trigger => getDialogue(missionId, trigger);

/** One line that is not in the lore file. */
export const line = (speaker, text, more) => ({ speaker, text, ...more });

/** True the first time a mission asks for `key`, and never again. */
export function once(ctx, key) {
  const seen = ctx.vars.once ??= {};
  if (seen[key]) return false;
  seen[key] = true;
  return true;
}

/** Whether an objective on show is done. */
export const isDone = (ctx, id) => !!ctx.c.objectives.find(o => o.id === id)?.done;

/** Raise a `manual` objective by n. */
export function advance(ctx, id, n = 1) {
  const row = ctx.c.objectives.find(o => o.id === id);
  if (row && !row.done) ctx.objective(id, { cur: row.cur + n });
}

export const near = (list, at, r) => list.filter(o => Math.hypot(o.x - at.x, o.y - at.y) <= r);

/** A point, counted in cells from the middle of a hold. */
export const spot = (hold, dx, dy) => ({ x: PLACES[hold].x + dx * CELL + CELL / 2, y: PLACES[hold].y + dy * CELL + CELL / 2 });

/** A marker to stand at. `kind` is for its painter only. */
export const marker = (id, at, label, more) => ({ id, x: at.x, y: at.y, label, kind: 'stake', hold: 2.5, ...more });

/** Put one more marker on the field while a phase runs. Standing at it for 3 seconds lights it, as any beacon. */
export function addMarker(ctx, id, at, label, kind = 'beacon') {
  (ctx.c.beacons ??= []).push({ id, x: Math.round(at.x), y: Math.round(at.y), label, kind, done: false });
}

/** The works the crew raises at one marker: [[dx, dy], ...] in cells from the hold. Cells in use are passed over. */
export function raise(ctx, type, hold, cells) {
  const cx = Math.floor(PLACES[hold].x / CELL), cy = Math.floor(PLACES[hold].y / CELL);
  for (const [dx, dy] of cells) {
    const at = spot(hold, dx, dy);
    if (sim.structAt(ctx.s, cx + dx, cy + dy) || !sim.inArena(at.x, at.y, CELL / 2)) continue;
    const st = ctx.helpers.addStruct(ctx.s, type, ctx.team, cx + dx, cy + dy);
    ctx.helpers.addFx(ctx.s, 'fix', st.x, st.y, 30, ctx.team);
  }
}

/** Scrap found on the way. It goes by the difficulty as any Scrap does, and counts for the hero who found it. */
export function find(ctx, amount, hero) {
  const n = Math.round(amount * ctx.difficulty.scrap);
  ctx.scrap(n);
  if (hero) hero.stats.scrap += n;
}

/**
 * A fall the story asks for. The hero stays down until standUp, and it does not count against the crew.
 * Returns false when there is nobody to fell: down already, or unhurtable.
 */
export function fell(ctx, k) {
  const h = ctx.s.heroes[ctx.team * 5 + k];
  if (!h?.alive) return false;
  ctx.helpers.hurtHero(ctx.s, h, 99999, -1, -1);
  if (h.alive) return false;
  h.stats.deaths--;
  h.respawn = 999;
  return true;
}

/** The hero of place k stands up again at the Ember, with the light round them. */
export function standUp(ctx, k) {
  const h = ctx.s.heroes[ctx.team * 5 + k];
  if (h && !h.alive) ctx.helpers.revive(ctx.s, h, true);
  ctx.helpers.addFx(ctx.s, 'ult', ctx.ember.x, ctx.ember.y, 160, ctx.team);
}

/**
 * Works nobody has thought of yet in this mission's year and day. Canon: no Walls before the morning of Night 3, 187 D.
 * (Record 4), no Shield Generator before Day 4 (Record 6), no Frost Pylon before Day 3 of Wren's vigil (chapter 4).
 */
export function notYet(ctx, ...types) {
  const off = ctx.s.disabledStructs ??= [];
  for (const type of types) if (!off.includes(type)) off.push(type);
}

/** Speech for the first of these optional objectives that is done. */
export function sayFirstDone(ctx, ids, lines) {
  if (ids.some(id => isDone(ctx, id)) && once(ctx, 'secondary')) ctx.say(lines);
}

/**
 * Bots share out the dark markers. They read only what is public: the client asks this too, on a snapshot without ctx.vars.
 * The Engineer (place 3) is left to build when `free` is true.
 */
export function shareMarkers(ctx, hero, free = false) {
  const k = hero.i % 5, dark = (ctx.c.beacons ?? []).filter(b => !b.done);
  if (hero.team !== ctx.team || !dark.length) return undefined;
  if (free && k === 3) return null;
  const at = dark[k % dark.length];
  return { x: at.x, y: at.y, stopAt: 40, transit: true };
}

/** Send the nearest n of the crew to a point, and leave the rest to hold the Ember. */
export function sendNearest(ctx, hero, at, n) {
  if (hero.team !== ctx.team || !at) return undefined;
  const d = h => Math.hypot(h.x - at.x, h.y - at.y);
  const first = ctx.heroes().sort((a, b) => d(a) - d(b) || a.i - b.i).slice(0, n);
  return first.includes(hero) ? { x: at.x, y: at.y, stopAt: 30, transit: true } : null;
}

/**
 * A phase may carry two more lists of waves beside its `waves`: `hard` comes on Veteran and the Iron Vow, `vow` on the Iron
 * Vow alone. The engine's own numbers make each foe tougher; these make the story's set pieces fuller. Call it from onStep.
 */
const HARD_WAVES = { veteran: { hard: 2 }, iron_vow: { hard: 2, vow: 1 } }; // how many sides each wave comes from
export function hardWaves(ctx) {
  const sent = ctx.vars.sent ??= {};
  for (const [name, sides] of Object.entries(HARD_WAVES[ctx.difficulty.id] ?? {})) {
    for (const [i, w] of (ctx.phase[name] ?? []).entries()) {
      const key = `${ctx.phase.id}:${name}:${i}`, n = sent[key] ?? 0, most = w.count ?? (w.every ? Infinity : 1);
      if (n >= most || ctx.clock < w.at + n * (w.every ?? 0)) continue;
      sent[key] = n + 1;
      for (let k = 0; k < sides; k++) ctx.spawnWave(w);
    }
  }
}

/** For the last phase of a night that began in an earlier one: if the sun was quicker, there is nothing left to wait for. */
export function dawnIsHere(ctx) {
  if (ctx.s.phase === 'day') ctx.objective('dawn', { done: true });
}

/** The first morning: a phase that ends when everyone has taken a Relic, or has had `limit` seconds to do it. */
const DRAFT_LIMIT = 40; // a friend who has walked away from the keyboard must not hold the crew here
export const draftPhase = (label, more) => ({
  id: 'draft', label, clock: 'held',
  objectives: [{ id: 'relics', kind: 'manual', label: 'Everyone takes a Dawn Relic', target: 5 }],
  onStep(ctx) {
    if (ctx.c.comms || ctx.rt.queue.length) return; // this may be the last phase: what is being said is said first
    const crew = ctx.s.heroes.filter(h => h.team === ctx.team), taken = crew.filter(h => !h.draft).length;
    ctx.objective('relics', ctx.clock > DRAFT_LIMIT ? { done: true } : { cur: taken });
  },
  ...more,
});

// ---------------------------------------------------------------- p1_cradle: Day 1, 187 D.

const P1 = voice('p1_cradle');
const HALFWAY = { x: 1690, y: 1290 }; // where the slope eases, and the chains change hands

// Day 1: the Tide has not risen yet, so what hurts the cradle is a short chain. With too few hands on, it drags on the slag.
const HANDS_NEEDED = 4, DRAG = 6; // health a second for each pair of hands short

const p1Cradle = {
  id: 'p1_cradle',
  bonus: [
    { id: 'chain', kind: 'cradle', label: 'Bring the cradle in above 60% health', target: 60 },
    { id: 'gather', kind: 'scrap', label: 'Gather 60 Scrap on the way', target: 60 },
  ],

  phases: [
    // The intro cutscene is a trigger and not the phase's own: a match must not open on a stopped clock.
    {
      id: 'muster',
      label: 'Take up the chains',
      clock: 'held',
      rally: 'well',
      objectives: [
        { id: 'hands', kind: 'hold', label: 'Stand with the cradle', target: 10, at: 'well', r: 150 },
        { id: 'hull', kind: 'scrap', label: 'Strip 25 Scrap from the wreckage', target: 25 },
      ],
      say: P1('start'),
      triggers: [
        {
          on: 'time', at: 0.5,
          cutscene: { id: 'p1_well', at: 'well', title: 'The Hearthwell', subtitle: 'Day 1, 187 D. Three ships and a sky-barge. Ninety-one people, and one fallen star.', ttl: 7 },
        },
        { on: 'time', at: 7, say: P1('crew_rally') },
      ],
    },

    // The first leg goes left round the soft ground, as Dart said it would.
    {
      id: 'climb',
      label: 'North, on Nell\'s count',
      clock: 'held',
      cradle: { from: 'well', via: [{ x: 1620, y: 1610 }], to: HALFWAY, hp: 1100, speed: 20 },
      objectives: [{ id: 'carry', kind: 'escort', label: 'Carry the Ember to the halfway stone', target: 100 }],
      say: P1('phase_1'),
      triggers: [
        { on: 'progress', at: 10, say: P1('first_blood') },
        { on: 'progress', at: 45, say: P1('boss_arrival') },
      ],
    },

    // The cradle is down on the stone and cannot run. This is the stand of the mission.
    {
      id: 'halfway',
      label: 'Change hands',
      clock: 'held',
      cradle: 'keep',
      objectives: [{ id: 'change', kind: 'hold', label: 'Hold the halfway stone while the chains change hands', target: 18, at: HALFWAY, r: 170 }],
      say: P1('phase_2'),
    },

    {
      id: 'brow',
      label: 'The steep part',
      clock: 'held',
      cradle: { from: HALFWAY, via: [{ x: 1880, y: 1030 }], to: 'rise', hp: 1100, speed: 17 },
      objectives: [{ id: 'carry', kind: 'escort', label: 'Bring the Ember up to the hearthstone', target: 100 }],
      triggers: [
        { on: 'progress', at: 40, say: line('forge', 'My forge stays at the bottom, for the heat. When this is up, look for me there.') },
        { on: 'progress', at: 65, say: P1('hero_down') },
        { on: 'progress', at: 85, say: line('idris', 'I can see the stone. Nobody lets go of a chain because they can see a stone.') },
      ],
    },

    {
      id: 'stone',
      label: 'Set the hearthstone',
      clock: 'held',
      objectives: [{ id: 'pegs', kind: 'beacon', label: 'Peg out the camp round the stone', target: 3 }],
      beacons: [
        marker('stake_south', spot('rise', -1, 4), 'South stake'),
        marker('stake_east', spot('rise', 4, 0), 'East stake'),
        marker('stake_west', spot('rise', -5, 0), 'West stake'),
      ],
      say: P1('phase_3'),
      cutscene: { id: 'p1_stone', at: 'rise', title: 'Brazier Rise', subtitle: 'Lowered as you would set down a sleeping child. A child the size of a house.', ttl: 5 },
      triggers: [
        { on: 'beacon', count: 1, say: line('cog', 'Peg, peg, gap, peg. The gap is on purpose. You have to be able to get home.') },
      ],
    },

    // Nothing to do but look. It ends when the last line is said.
    {
      id: 'dusk',
      label: 'The light goes',
      clock: 'held',
      checkpoint: false,
      cutscene: { id: 'p1_dusk', at: 'rise', title: 'Dusk', subtitle: 'Ninety-one people sat down round one fire, and nobody was missing.', ttl: 6 },
      say: line('cog', 'It gets dark here. I do not like how it gets dark here.'),
    },
  ],

  hooks: {
    onStart(ctx) { notYet(ctx, 'wall', 'shield', 'frost'); },

    onPhase(ctx, { phase, entering }) {
      const { cradle } = ctx.c;
      if (phase.id === 'halfway' && !entering) ctx.vars.cradle = cradle.hp / cradle.max;
      // A new leg starts a new cradle. It is the same one, with the same burns; never so many that a retry is lost at the start.
      if (phase.id === 'brow' && entering) ctx.hurtCradle(cradle.max * (1 - Math.max(0.45, ctx.vars.cradle ?? 1)));
    },

    onStep(ctx, dt) {
      const { cradle } = ctx.c;
      notYet(ctx, 'wall', 'shield', 'frost');
      if (cradle && cradle.progress < 1 && cradle.carriers && cradle.carriers < HANDS_NEEDED) ctx.hurtCradle((HANDS_NEEDED - cradle.carriers) * DRAG * dt);
      // The Ember rides in the cradle, so its trouble is the cradle's.
      if (cradle && cradle.hp < cradle.max * 0.35 && once(ctx, 'ember_low')) ctx.say(P1('ember_low'));
    },

    onEvent(ctx, e) {
      // Its own words tie this line to the last peg, not to whichever errand is done first.
      if (e.on === 'beacon' && ctx.c.beacons.every(b => b.done)) ctx.say(P1('secondary_done'));
    },

    directive(ctx, hero) {
      return ctx.phase.id === 'stone' ? shareMarkers(ctx, hero, true) : undefined;
    },
  },
};

// ---------------------------------------------------------------- p2_first_night: Night 1, 187 D.

const P2 = voice('p2_first_night');
const ANVIL = 0;
const EAST_GAP = { x: 2040, y: 760 };      // the trench that had water in it
const BRASK_LIES = { x: 2010, y: 756 };    // where Orrin Brask goes down
const EIGHT_BREATHS = 8;

const p2FirstNight = {
  id: 'p2_first_night',
  bonus: [
    { id: 'hearth', kind: 'ember', label: 'Keep the Ember above 85%', target: 85 },
    { id: 'falls', kind: 'deaths', label: 'No more than 3 falls', target: 3 },
    { id: 'gather', kind: 'scrap', label: 'Gather 60 Scrap', target: 60 },
    { id: 'name', kind: 'kill', type: 'skitter', label: 'Break 50 of them', target: 50 },
  ],

  phases: [
    {
      id: 'prep',
      label: 'Before dusk',
      clock: 'held',
      objectives: [
        { id: 'stakes', kind: 'beacon', label: 'Read the ground stakes', target: 3 },
        { id: 'works', kind: 'build', label: 'Dig in round the stone: 5 works', target: 5 },
      ],
      beacons: [
        marker('gate', spot('rise', -1, 6), 'Gate stake', { hold: 2 }),
        marker('north', spot('rise', -6, -3), 'Ridge stake', { hold: 2 }),
        marker('east', EAST_GAP, 'East trench', { hold: 2 }),
      ],
      say: line('cog', 'Ground temperature is falling at the stakes. Read them for me. I have a Turret in each hand.'),
      triggers: [
        {
          on: 'beacon', id: 'east',
          say: line('dart', 'There is water in this trench. It was dry at noon. It has not rained.'),
        },
      ],
    },

    // The rising. It ends on Nell's count, not on dawn: the night goes on through the next three phases.
    {
      id: 'rising',
      label: 'The first rising',
      begin: 'night',
      surges: { count: 4, every: 17 },
      objectives: [{ id: 'fourteen', kind: 'kill', label: 'Count fourteen', target: 14 }],
      say: P2('start'),
      triggers: [{ on: 'kill', count: 10, say: P2('phase_2') }], // the porter, and the count given up: both before the east gap
      cutscene: { id: 'p2_rising', at: EAST_GAP, title: 'Night 1', subtitle: 'The ground stands up. It has no eyes, and all of it is looking at the fire.', ttl: 5 },
    },

    {
      id: 'trench',
      label: 'The east trench',
      objectives: [{ id: 'gap', kind: 'timer', label: 'Hold the east gap', target: 16 }],
      say: P2('phase_3'),
      waves: [
        { at: 0.5, types: { skitter: 5 }, near: EAST_GAP, radius: 200 },
        { at: 5, types: { skitter: 5 }, near: EAST_GAP, radius: 200 },
        { at: 10, types: { skitter: 7 }, near: EAST_GAP, radius: 240 },
      ],
      hard: [{ at: 3, every: 5, count: 3, types: { skitter: 11 }, near: 'hold', radius: 340 }],
      vow: [{ at: 7, types: { skitter: 10 }, near: 'hold', radius: 340 }],
    },

    // Orrin Brask goes down. Imre Tallow carries him to the warmest place there is, and so finds the Second Wind.
    {
      id: 'collar',
      label: 'Anvil is down',
      objectives: [
        { id: 'reach', kind: 'manual', label: 'Reach Brask at the east gap', target: 1 },
        { id: 'breaths', kind: 'manual', label: 'Lay him in the light and count eight breaths', target: EIGHT_BREATHS },
      ],
      waves: [{ at: 4, every: 7, count: 3, types: { skitter: 3 }, near: EAST_GAP, radius: 240 }],
      hard: [{ at: 3, every: 5, count: 3, types: { skitter: 9 }, near: 'hold', radius: 340 }],
      vow: [{ at: 6, types: { skitter: 10 }, near: 'hold', radius: 340 }],
      cutscene: { id: 'p2_down', at: BRASK_LIES, title: 'The east gap', subtitle: 'Anvil down. Brask down. Three on him.', ttl: 4 },
    },

    {
      id: 'night',
      label: 'Until it stops',
      objectives: [{ id: 'dawn', kind: 'night', label: 'Hold until dawn', target: 1 }],
      waves: [
        { at: 0.5, types: { skitter: 6 }, near: EAST_GAP, radius: 260 },
        { at: 7, types: { skitter: 6 }, near: 'hold', radius: 460 },
        { at: 14, types: { skitter: 8 }, near: EAST_GAP, radius: 300 },
        { at: 21, types: { skitter: 9 }, near: 'hold', radius: 460 },
      ],
      hard: [{ at: 4, every: 6, count: 4, types: { skitter: 12 }, near: 'hold', radius: 340 }],
      vow: [{ at: 10, every: 9, count: 2, types: { skitter: 15 }, near: 'hold', radius: 340 }],
    },

    draftPhase('What the ash leaves', {
      cutscene: { id: 'p2_dawn', at: 'rise', title: 'Dawn', subtitle: 'Count of the dead: nine. Count of the dead standing: one.', ttl: 5 },
      say: [
        line('patch', 'There are pieces of it in the ash, and they are still warm. One each. I do not know why one each.'),
        line('cog', 'Mine hums. I am going to put it in something.'),
      ],
    }),
  ],

  triggers: [
    { on: 'kill', say: P2('first_blood') },
    { on: 'kill', count: 6, say: P2('phase_1') },
    { on: 'ember', at: 35, say: P2('ember_low') },
  ],

  hooks: {
    onStart(ctx) { notYet(ctx, 'wall', 'shield', 'frost'); },

    onPhase(ctx, { phase, entering }) {
      if (phase.id === 'collar') return entering ? dropBrask(ctx) : raiseBrask(ctx);
      if (!entering) return;
      if (phase.id === 'night') dawnIsHere(ctx);
    },

    onStep(ctx, dt) {
      notYet(ctx, 'wall', 'shield', 'frost');
      hardWaves(ctx);
      sayFirstDone(ctx, ['name'], P2('secondary_done'));
      if (ctx.phase.id === 'collar') carryBrask(ctx, dt);
    },

    onEvent(ctx, e) {
      if (e.on === 'beacon' && e.id === 'brask') ctx.objective('reach', { cur: 1 });
      // The scripted fall has its own lines; this is for anyone after or before him.
      if (e.on === 'down' && e.team === ctx.team && ctx.phase.id !== 'collar' && once(ctx, 'hero_down')) ctx.say(P2('hero_down'));
    },

    directive(ctx, hero) {
      if (ctx.phase.id === 'prep') return shareMarkers(ctx, hero, true);
      if (ctx.phase.id === 'collar') return sendNearest(ctx, hero, ctx.c.beacons?.find(b => !b.done), 2);
      return undefined;
    },
  },
};

/** The east gap, a moment later: he is down, and there is a marker over him. */
function dropBrask(ctx) {
  const h = ctx.s.heroes[ctx.team * 5 + ANVIL];
  ctx.say(P2('boss_arrival'));
  if (h.alive) Object.assign(h, BRASK_LIES);
  fell(ctx, ANVIL);
  Object.assign(h, BRASK_LIES, { respawn: 999 }); // down already? then this is where he fell
  addMarker(ctx, 'brask', BRASK_LIES, 'Orrin Brask', 'fallen');
}

/** He is carried to the light, and eight breaths are counted. */
function carryBrask(ctx, dt) {
  const h = ctx.s.heroes[ctx.team * 5 + ANVIL];
  if (h.alive) { // a Patch with a full charge can be quicker than the story
    ctx.objective('reach', { cur: 1 });
    ctx.objective('breaths', { cur: EIGHT_BREATHS });
    return;
  }
  h.respawn = 999;
  if (!isDone(ctx, 'reach')) return;
  Object.assign(h, { x: ctx.ember.x + 60, y: ctx.ember.y + 40 });
  advance(ctx, 'breaths', dt);
}

function raiseBrask(ctx) {
  standUp(ctx, ANVIL);
  ctx.say(P2('second_wind'));
}

// ---------------------------------------------------------------- p3_sundering: Night 5, 187 D.

const P3 = voice('p3_sundering');
const ANVIL_RING = 190;
const FIRST_BLOW = 14, SECOND_BLOW = 34; // seconds the ring must be held for each
const BIG_ONE_FLOOR = 0.45;              // the rise must break: until the anvil, the Colossus cannot be brought below this share

// Five shield-posts, three of them round the anvil. Each marker raises the post's Shield Generator.
const P3_POSTS = {
  post_gate: ['rise', -1, 2],
  post_ridge: ['rise', 0, -3],
  post_north: ['well', 0, -4],
  post_east: ['well', 4, 2],
  post_west: ['well', -5, 2],
};
const post = (id, label) => marker(id, spot(...P3_POSTS[id]), label, { kind: 'post', hold: 2 });

// The way each third goes, a short walk from the anvil.
const ROADS = {
  road_north: { x: 1800, y: 1490 },
  road_south_east: { x: 2100, y: 1990 },
  road_south_west: { x: 1500, y: 1990 },
};
const road = (id, label) => marker(id, ROADS[id], label, { kind: 'road', hold: 4, r: 110 });

const p3Sundering = {
  id: 'p3_sundering',
  bonus: [
    { id: 'chain', kind: 'cradle', label: 'Bring the cradle in above 55% health', target: 55 },
    { id: 'falls', kind: 'deaths', label: 'No more than 4 falls', target: 4 },
    { id: 'ash', kind: 'kill', label: 'Break 70 of the Tide', target: 70 },
    { id: 'big_one', kind: 'kill', type: 'colossus', label: 'Break the Colossus before the third fire leaves', target: 1 },
  ],

  phases: [
    {
      id: 'prep',
      label: 'The fifth dusk',
      clock: 'held',
      objectives: [
        { id: 'posts', kind: 'beacon', label: 'Light the five shield-posts', target: 5 },
        { id: 'guns', kind: 'build', type: 'turret', label: 'Raise 3 Turrets on the rise', target: 3 },
      ],
      beacons: [
        post('post_gate', 'Gate post'),
        post('post_ridge', 'Ridge post'),
        post('post_north', 'Forge post, north'),
        post('post_east', 'Forge post, east'),
        post('post_west', 'Forge post, west'),
      ],
      say: line('anvil', 'Four nights. Each one worse. Stand behind the plate and leave me the gap.'),
      triggers: [{ on: 'beacon', count: 5, say: P3('start') }],
    },

    // It cannot be won here. Fifty seconds is what the rise has in it.
    {
      id: 'stand',
      label: 'The big one',
      begin: 'night',
      emberSafe: true,
      objectives: [{ id: 'stand', kind: 'timer', label: 'Hold Brazier Rise', target: 50 }],
      hard: [{ at: 18, every: 12, count: 3, types: { skitter: 6, spitter: 2 }, near: 'hold' }],
      vow: [{ at: 24, types: { breaker: 3 }, near: 'hold' }],
      triggers: [
        { on: 'time', at: 38, say: line('forge', 'I can hear it from down here. When it breaks the trench, bring the fire to me. Do not be brave.') },
      ],
    },

    {
      id: 'descent',
      label: 'Down to the forge',
      cradle: { from: 'rise', via: [{ x: 1890, y: 1160 }, { x: 1710, y: 1480 }], to: 'well', hp: 1650, speed: 27 },
      objectives: [{ id: 'carry', kind: 'escort', label: 'Run the cradle down to the Hearthwell', target: 100 }],
      cutscene: { id: 'p3_break', at: 'rise', title: 'The rise breaks', subtitle: 'It broke the trench. The fire goes back down the hill it was carried up.', ttl: 5 },
      say: line('forge', 'Bring the fire down to me. Now.'),
      waves: [
        { at: 6, every: 10, count: 4, types: { skitter: 5, spitter: 1 }, near: 'cradle' },
        { at: 21, types: { breaker: 1 }, near: 'cradle' },
      ],
      hard: [{ at: 10, every: 10, count: 4, types: { skitter: 3, spitter: 3 }, near: 'cradle' }],
      vow: [{ at: 15, types: { breaker: 1 }, near: 'cradle' }],
    },

    {
      id: 'anvil',
      label: 'Two blows',
      cradle: 'keep',
      objectives: [
        { id: 'ring', kind: 'hold', label: 'Hold the ring while Maren strikes', target: SECOND_BLOW, at: 'well', r: ANVIL_RING },
        { id: 'blows', kind: 'manual', label: 'Blows struck', target: 2 },
      ],
      say: P3('crew_rally'),
      waves: [
        { at: 3, every: 9, count: 5, types: { skitter: 5 }, near: 'cradle' },
        { at: 12, every: 14, count: 2, types: { breaker: 1, spitter: 2 }, near: 'cradle' },
      ],
      hard: [{ at: 6, every: 9, count: 3, types: { skitter: 3, spitter: 3 }, near: 'cradle' }],
      vow: [{ at: 16, types: { breaker: 1 }, near: 'cradle' }],
    },

    // Three fires, three roads. Whoever stands at a road sees that third away.
    {
      id: 'thirds',
      label: 'Three fires',
      emberSafe: true,
      objectives: [{ id: 'roads', kind: 'beacon', label: 'Clear the roads for the three thirds', target: 3 }],
      beacons: [
        road('road_north', 'North, to the rise'),
        road('road_south_east', 'South-east, to the point'),
        road('road_south_west', 'South-west, to the terraces'),
      ],
      say: P3('phase_2'),
      cutscene: { id: 'p3_three', at: 'well', title: 'The Sundering', subtitle: 'One for each of them, so that no one night can put out all of it.', speaker: 'forge', ttl: 6 },
      waves: [
        { at: 1, types: { skitter: 3 }, near: ROADS.road_north, radius: 180 },
        { at: 1, types: { skitter: 3 }, near: ROADS.road_south_east, radius: 180 },
        { at: 1, types: { skitter: 3 }, near: ROADS.road_south_west, radius: 180 },
        { at: 8, every: 8, count: 4, types: { skitter: 4 }, near: 'well', radius: 360 },
      ],
      triggers: [{ on: 'beacon', count: 2, say: P3('phase_3') }],
    },

    // The last carriers go over the hill. It ends when the last line is said; the film follows.
    {
      id: 'alone',
      label: 'Do not look down here again',
      emberSafe: true,
      checkpoint: false,
      say: line('anvil', 'That is the three of them away. I believe the rest of the evening is ours.'),
    },
  ],

  hooks: {
    onStart(ctx) { notYet(ctx, 'frost'); },

    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      if (phase.id === 'descent') breakTheRise(ctx);
      // The gangs are clear of the well only when the three thirds have gone.
      if (phase.id === 'alone' && (isDone(ctx, 'ash') || isDone(ctx, 'big_one'))) ctx.say(P3('secondary_done'));
    },

    onStep(ctx) {
      const { s, vars } = ctx, { cradle } = ctx.c, phase = ctx.phase.id;
      notYet(ctx, 'frost');
      hardWaves(ctx);
      // No dawn before the Sundering: while the queue is empty, one straggler is still on its way up.
      if (phase !== 'prep' && s.phase === 'night' && !s.spawn.length) s.spawn.push({ type: 'skitter', team: ctx.team, at: s.t + 6 });
      if (cradle && cradle.hp < cradle.max * 0.35 && once(ctx, 'ember_low')) ctx.say(P3('ember_low'));
      if (phase === 'anvil') strike(ctx);

      const big = vars.colossus && s.enemies.find(e => e.id === vars.colossus && !e.dead);
      if (!big) return;
      if (phase === 'stand' || phase === 'descent') big.hp = Math.max(big.hp, big.max * BIG_ONE_FLOOR);
      if (big.slam < 1.1 && near(ctx.heroes(), big, 420).length && once(ctx, 'red_ring')) ctx.say(P3('phase_1'));
    },

    onEvent(ctx, e) {
      if (e.on === 'beacon' && P3_POSTS[e.id]) {
        const [hold, dx, dy] = P3_POSTS[e.id];
        raise(ctx, 'shield', hold, [[dx, dy]]);
      }
      if (e.on === 'kill' && e.elite && once(ctx, 'crowned')) ctx.say(P3('first_blood'));
      // Her line is "at the well": a fall on the rise, before the fire comes down, does not get it.
      if (e.on === 'down' && e.team === ctx.team && (ctx.phase.id === 'anvil' || ctx.phase.id === 'thirds') && once(ctx, 'hero_down')) ctx.say(P3('hero_down'));
      if (e.on === 'spawn' && e.type === 'colossus' && once(ctx, 'boss')) {
        const big = ctx.s.enemies.find(o => o.id === e.id);
        ctx.vars.colossus = e.id;
        ctx.say(P3('boss_arrival'));
        ctx.cutscene({ id: 'p3_colossus', at: big, title: 'The first Colossus', subtitle: 'Night 5. It has learned to be large.', speaker: 'colossus', ttl: 5 });
      }
    },

    directive(ctx, hero) {
      return ctx.phase.id === 'prep' ? shareMarkers(ctx, hero, true) : undefined;
    },
  },
};

/** The hold breaks: the two works nearest the Colossus go down at once, and the rest are cracked. */
function breakTheRise(ctx) {
  const { s, helpers, ember } = ctx, big = s.enemies.find(e => e.id === ctx.vars.colossus) ?? ember;
  const works = near(s.structs.filter(st => st.team === ctx.team), ember, 320)
    .sort((a, b) => Math.hypot(a.x - big.x, a.y - big.y) - Math.hypot(b.x - big.x, b.y - big.y) || a.id - b.id);
  works.forEach((st, i) => {
    if (i < 2) {
      helpers.addFx(s, 'blast', st.x, st.y, 60, -1);
      helpers.removeStruct(s, st);
    } else st.hp = Math.min(st.hp, st.max * 0.6);
  });
  helpers.addFx(s, 'ring', big.x, big.y, 200, -1);
}

/** Maren's two blows. The first does nothing to the Ember; what is near the anvil feels them both. */
function strike(ctx) {
  const held = ctx.c.objectives.find(o => o.id === 'ring')?.cur ?? 0, [first, second, ring] = P3('sund_hammer');
  if (held >= FIRST_BLOW && once(ctx, 'blow_1')) blow(ctx, 1.2, [first]);
  if (held >= SECOND_BLOW - 0.1 && once(ctx, 'blow_2')) blow(ctx, 3, [second, ring]);
}

function blow(ctx, stun, lines) {
  const at = PLACES.well;
  ctx.say(lines.filter(Boolean));
  advance(ctx, 'blows');
  ctx.helpers.addFx(ctx.s, 'ring', at.x, at.y, 360, ctx.team);
  for (const e of near(ctx.s.enemies, at, 420)) e.stun = Math.max(e.stun, stun);
}

registerMissionPack([p1Cradle, p2FirstNight, p3Sundering]);
