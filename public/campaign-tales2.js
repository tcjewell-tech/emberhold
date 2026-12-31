// The two Travelers' Tales of Book II, on the Thaw's countries and with its three strangers: Kestrel, Loom and Vesper.
// Hearsay, as the first four are (campaign-tales.js): the teller changes the story and the mission changes with it.
// Everything a tale must remember is in ctx.vars, so a checkpoint and a replay bring it back. A bot's directive is also
// asked by the client, on a snapshot with no ctx.vars: it reads only what is public.

import { registerMissionPack, PLACES } from './campaign.js';
import { getDialogue } from './campaign-lore.js';
import { generateMap, terrainBlocked, conveyorForce } from './maps.js';
import * as sim from './sim.js'; // the two files import each other: read it only inside a function

const ANVIL = 0, DART = 1, PATCH = 2, COG = 3, FORGE = 4;
const CELL = 40; // sim.js's own, which cannot be read while this file loads
const LATER = 3600; // seconds: something that is always still to come, so that dawn waits

// ---------------------------------------------------------------- the kit (copied from campaign-tales.js)

const voice = missionId => trigger => getDialogue(missionId, trigger);

/** True the first time a mission asks for `key`. */
function once(ctx, key) {
  const seen = ctx.vars.once ??= {};
  if (seen[key]) return false;
  seen[key] = true;
  return true;
}

/** Speech of the lore file, said once a mission. */
const tell = (ctx, say, trigger) => { if (once(ctx, `say_${trigger}`)) ctx.say(say(trigger)); };
const quiet = ctx => !ctx.rt.queue.length;
const rowOf = (ctx, id) => ctx.c.objectives.find(o => o.id === id);
const isDone = (ctx, id) => !!rowOf(ctx, id)?.done;

/** Raise a `manual` objective by n. */
function advance(ctx, id, n = 1) {
  const row = rowOf(ctx, id);
  if (!row || row.done) return;
  const cur = row.cur + n;
  ctx.objective(id, cur > row.target - 0.001 ? { cur: row.target } : { cur }); // sixtieths of a second do not add up to a whole one
}

/** A tale does not wait for ever: past `at` seconds the named objectives count as done. */
function moveOn(ctx, at, ...ids) {
  if (ctx.clock > at) for (const id of ids) if (!isDone(ctx, id)) ctx.objective(id, { done: true });
}

const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const byDistance = (list, at) => [...list].sort((a, b) => gap(a, at) - gap(b, at));
const heroOf = (ctx, k) => ctx.s.heroes[ctx.team * 5 + k];
const works = (ctx, type) => ctx.s.structs.filter(st => st.team === ctx.team && !(st.ttl > 0) && st.type === type);

/** A beacon as the engine lays one out: one layout, whoever puts it there. */
const beacon = (id, at, label, kind, done = false) => ({ id, x: Math.round(at.x), y: Math.round(at.y), label, kind, done, prog: undefined });
/** How long to stand at a beacon and how near, for beacons the tale puts up itself. The place comes later. */
const spec = (id, label, kind, more) => ({ id, x: PLACES.rise.x, y: PLACES.rise.y, label, kind, ...more });

/** Works that stand at once: [[dx, dy], ...] in cells from Brazier Rise. A cell in use is passed over. */
function raise(ctx, type, cells) {
  const { s } = ctx, map = generateMap(s.map, s.mapSeed), cx = Math.floor(PLACES.rise.x / CELL), cy = Math.floor(PLACES.rise.y / CELL);
  for (const [dx, dy] of cells) {
    const x = (cx + dx + 0.5) * CELL, y = (cy + dy + 0.5) * CELL;
    if (sim.structAt(s, cx + dx, cy + dy) || !sim.inArena(x, y, CELL / 2) || terrainBlocked(map, cx + dx, cy + dy)) continue;
    const st = ctx.helpers.addStruct(s, type, ctx.team, cx + dx, cy + dy);
    ctx.helpers.addFx(s, 'fix', st.x, st.y, 30, ctx.team);
  }
}

/** A piece the tale is about. If nobody has built one by `at`, whoever is telling it says that there was one. */
function thereWasOne(ctx, type, at, cells) {
  if (ctx.clock > at && !works(ctx, type).length && once(ctx, `there_was_${type}`)) raise(ctx, type, cells);
}

/** Beside a phase's `waves`: `hard` comes on Veteran. Call it from onStep. */
function hardWaves(ctx) {
  if (ctx.difficulty.id !== 'veteran') return; // on the Iron Vow the Tide is already four stakes strong, and these on top of it put both tales out
  const sent = ctx.vars.sent ??= {};
  for (const [i, w] of (ctx.phase.hard ?? []).entries()) {
    const key = `${ctx.phase.id}:${i}`, n = sent[key] ?? 0, most = w.count ?? (w.every ? Infinity : 1);
    if (n >= most || ctx.clock < w.at + n * (w.every ?? 0)) continue;
    sent[key] = n + 1;
    ctx.spawnWave(w);
  }
}

/** Dawn comes when nothing is left to come. These two say when that may be. */
const holdDawn = ctx => ctx.s.spawn.push({ type: 'skitter', team: ctx.team, at: ctx.s.t + LATER, angle: 0 });
const letDawn = ctx => { ctx.s.spawn = ctx.s.spawn.filter(sp => sp.at < ctx.s.t + LATER / 2); };

/** For the last phase of a night that began in an earlier one: if the sun was quicker, there is nothing left to wait for. */
function dawnIsHere(ctx) {
  if (ctx.s.phase === 'day' && rowOf(ctx, 'dawn')) ctx.objective('dawn', { done: true });
}

/** No objectives: ends once everything has been said, so victory cuts no line off. */
const lastWord = (label, onEnter) => ({
  id: 'last_word', label, clock: 'held', objectives: [], emberSafe: true, checkpoint: false, // held: no next night while they talk
  onStep(ctx) {
    if (quiet(ctx) && once(ctx, 'last_word')) onEnter(ctx);
  },
});

const falls = target => ({ id: 'falls', kind: 'deaths', label: `No more than ${target} falls`, target });
const holdUntilDawn = { id: 'dawn', kind: 'night', label: 'Hold until dawn', target: 1 };
const guttering = say => [{ on: 'ember', at: 45, say: say('ember_low') }];

/** Works at the seat when a tale begins: it never begins with nothing. */
function standing(ctx) {
  raise(ctx, 'turret', [[-3, 2], [2, 2]]);
  raise(ctx, 'wall', [[-2, 4], [-1, 4], [1, 4], [2, 4]]);
  raise(ctx, 'spikes', [[0, 5]]);
  ctx.s.coreSpawned = ctx.s.shrineSpawned = ctx.s.convoySpawned = true;
}

/** The tale's strangers sit down in these seats. A seat whose player chose another hero for it keeps that hero. */
function strangers(ctx, seats) {
  for (const [k, kind] of seats) {
    const h = heroOf(ctx, k), was = sim.heroDef(h), { hp } = sim.HEROES[kind];
    if (h.kind !== sim.HERO_IDS[k]) continue;
    h.max += hp - was.hp; // a difference, because a Relic of the kit may have raised either already
    h.shieldMax -= was.shield?.max ?? 0; // none of them carries one of their own
    Object.assign(h, { kind, hp: h.max, shield: h.shieldMax });
    h.aspect = undefined;
  }
}

function tellers(ctx, e, say) {
  if (e.on === 'down' && e.team === ctx.team) tell(ctx, say, 'hero_down');
  if (e.on === 'kill') tell(ctx, say, 'first_blood');
}

/**
 * One bot to each thing the tale has lit, so that two of them are not left to the same pair; everybody else keeps to the
 * phase. Not Cog, who is building, and not a bot too hurt to heed it (the same line as bots.js draws).
 */
function sendOne(ctx, hero, marks) {
  let free = ctx.heroes().filter(h => h.i % 5 !== COG && h.hp >= h.max * 0.35);
  for (const at of marks) {
    const [first] = byDistance(free, at);
    if (first === hero) return { x: at.x, y: at.y, stopAt: 40, transit: true };
    free = free.filter(h => h !== first);
  }
  return undefined;
}

// ---------------------------------------------------------------- t05_barge_ghost: the barge's deck, Kestrel

const T05 = voice('t05_barge_ghost');
const LAMP_FIRST = 7, LAMP_EVERY = 17, LAMP_STAYS = 9; // seconds: the captain's lamp on the high rail
const RIVET = { small: 260, tyrant: 140 };
const BOARDING = { keeper: 4, veteran: 4, iron_vow: 1.7 }; // the two under two moons
const TEA = 45;

/** The belts of this barge: the one that runs toward the seat (the cargo rides it) and the two beside it. */
function belts(seed) {
  const all = generateMap('barge', seed).conveyors.map(({ x, y, angle, length, speed }) => ({ x, y, angle, length, speed }));
  const near = byDistance(all, PLACES.rise).slice(0, 3);
  const end = (b, along) => ({ x: Math.round(b.x + Math.cos(b.angle) * along), y: Math.round(b.y + Math.sin(b.angle) * along) });
  const gain = b => gap(end(b, -b.length / 2), PLACES.rise) - gap(end(b, b.length / 2), PLACES.rise);
  const ride = [...near].sort((a, b) => gain(b) - gain(a))[0];
  return { near, ride: { from: end(ride, -ride.length / 2 + 12), to: end(ride, ride.length / 2 - 6) } };
}

/** Three crates come down one after another, and each rides its belt round and round until somebody stands on it. */
function cargoDrops(ctx) {
  const { c, vars, clock, dt } = ctx, n = vars.dropped ?? 0;
  if (n < 3 && clock > 4 + n * 9) {
    vars.dropped = n + 1;
    const b = vars.belts.near[n], half = b.length / 2 - 12;
    const at = { x: b.x - Math.cos(b.angle) * half, y: b.y - Math.sin(b.angle) * half };
    c.beacons.push(beacon(`crate_${n + 1}`, at, `Drop ${n + 1}`, 'crate'));
    ctx.helpers.addFx(ctx.s, 'ring', at.x, at.y, 90, ctx.team);
    tell(ctx, T05, 'crate_down');
  }
  for (const b of c.beacons ?? []) {
    const k = Number(b.id.slice(6)) - 1, belt = vars.belts.near[k];
    if (b.done || !b.id.startsWith('crate_') || !belt) continue;
    const dx = Math.cos(belt.angle), dy = Math.sin(belt.angle), half = belt.length / 2 - 12;
    let along = (b.x - belt.x) * dx + (b.y - belt.y) * dy + belt.speed * dt;
    if (along > half) along = -half;
    b.x = Math.round((belt.x + dx * along) * 100) / 100;
    b.y = Math.round((belt.y + dy * along) * 100) / 100;
  }
}

/** A belt carries the cargo as it carries anybody: with its run it goes by itself, against it the crew must push harder. */
function beltCarries(ctx) {
  const { c, rt, dt, s } = ctx, k = c.cradle;
  if (!k || k.progress >= 1) return;
  const push = conveyorForce(generateMap('barge', s.mapSeed), k.x, k.y);
  if (!push.vx && !push.vy) return;
  let left = rt.travelled, i = 0; // which leg of the way it is on
  for (; i < rt.path.length - 2 && left > gap(rt.path[i], rt.path[i + 1]); i++) left -= gap(rt.path[i], rt.path[i + 1]);
  const a = rt.path[i], b = rt.path[i + 1], leg = gap(a, b) || 1;
  const along = (push.vx * (b.x - a.x) + push.vy * (b.y - a.y)) / leg;
  if (along > 20) tell(ctx, T05, 'belt_ride');
  rt.travelled = Math.max(0, rt.travelled + along * dt);
}

/**
 * The captain never lands. Every so often a lamp shows on the high rail; whoever stands under it and looks up gets
 * three rivets in a neat row into whatever is nearest. Miss it and it goes out.
 */
function captainsLamp(ctx) {
  const { c, vars, s, clock } = ctx;
  c.beacons ??= [];
  const lamp = c.beacons.find(b => b.id === 'lamp');
  if (lamp) {
    if (lamp.done) rivets(ctx, lamp);
    else if (s.t < vars.lampOut) return;
    else tell(ctx, T05, 'lamp_missed');
    c.beacons.splice(c.beacons.indexOf(lamp), 1);
    return;
  }
  if (clock < (vars.lampAt ?? LAMP_FIRST)) return;
  vars.lampAt = clock + LAMP_EVERY;
  vars.lampOut = s.t + LAMP_STAYS;
  const by = c.cradle ?? ctx.ember, a = ctx.random() * Math.PI * 2;
  c.beacons.push(beacon('lamp', { x: by.x + Math.cos(a) * 130, y: by.y + Math.sin(a) * 130 }, 'Look up', 'lamp'));
  tell(ctx, T05, 'lamp_seen');
}

function rivets(ctx, at) {
  const { s, helpers, team } = ctx;
  for (const e of byDistance(s.enemies.filter(e => !e.dead && gap(e, at) <= 520), at).slice(0, 3)) {
    const boss = sim.ENEMIES[e.type].boss;
    helpers.addFx(s, 'ring', e.x, e.y, 46, team);
    if (!boss) e.stun = Math.max(e.stun, 1.5);
    helpers.hurtEnemy(s, e, boss ? RIVET.tyrant : RIVET.small, team, -1, 'struct');
  }
  tell(ctx, T05, ctx.vars.caught ? 'captain_again' : 'captain_drops');
  ctx.vars.caught = (ctx.vars.caught ?? 0) + 1;
  advance(ctx, 'lamps');
  if (isDone(ctx, 'lamps')) tell(ctx, T05, 'secondary_done');
}

/** A Jump Pad or a Tether: either way somebody has left the ground. */
function countAloft(ctx) {
  const air = ctx.vars.air ??= {};
  for (const h of ctx.heroes()) {
    const up = Math.max(h.jumpCd ?? 0, h.highGround ?? 0);
    if (up > (air[h.i] ?? 0) + 0.5) advance(ctx, 'aloft');
    air[h.i] = up;
  }
}

const t05BargeGhost = {
  id: 't05_barge_ghost',
  summary: 'The Provident has a captain, the crews say. Born on the high rail, and never once on the ground.',
  boss: null, // the two under two moons are all the Tyrant this one has
  bonus: [
    { id: 'whole', kind: 'cradle', label: 'Land the cargo above 60% health', target: 60, from: 'carry' },
    { id: 'lamps', kind: 'manual', label: 'Stand under the captain\'s lamp 3 times', target: 3 },
    { id: 'aloft', kind: 'manual', label: 'Leave the ground 4 times', target: 4 },
  ],

  phases: [
    {
      id: 'drops',
      label: 'Cargo nobody ordered',
      clock: 'held',
      objectives: [
        { id: 'open', kind: 'beacon', label: 'Catch the three drops off the belts', target: 3 },
        { id: 'pad', kind: 'build', type: 'jumppad', label: 'Have a Jump Pad standing', target: 1 },
        { id: 'mortar', kind: 'build', type: 'mortar', label: 'Have a Flame Mortar standing', target: 1 },
      ],
      beacons: [1, 2, 3].map(n => spec(`crate_${n}`, `Drop ${n}`, 'crate', { r: 70, hold: 1 })),
      cutscene: { id: 'barge_deck', at: { x: 1800, y: 1200 }, title: 'A lamp on the high rail', subtitle: 'The Oar-Hand points straight up and waits until everybody has looked. There is a deck up there, and belts, and somebody.', speaker: 'traveler', ttl: 6 },
      say: T05('start'),
      waves: [{ at: 12, every: 9, count: 5, types: { skitter: 7, spitter: 2 }, near: 'team', radius: 430 }],
      hard: [{ at: 18, every: 10, count: 4, types: { breaker: 1, leech: 2 }, near: 'team', radius: 430 }],
      onStep(ctx) {
        cargoDrops(ctx);
        thereWasOne(ctx, 'jumppad', 45, [[0, 6]]);
        thereWasOne(ctx, 'mortar', 45, [[0, 3]]);
        moveOn(ctx, 50, 'pad', 'mortar');
        moveOn(ctx, 90, 'open');
      },
    },

    {
      id: 'carry',
      label: 'Two moons, one crate',
      begin: 'night',
      objectives: [{ id: 'carry', kind: 'escort', label: 'Get the crate to the seat, by the belt', target: 100 }],
      beacons: [spec('lamp', 'Look up', 'lamp', { r: 70, hold: 1.2 })],
      say: T05('phase_1'),
      waves: [{ at: 6, every: 8, types: { skitter: 9, spitter: 2, breaker: 1 }, near: 'cradle', radius: 430 }],
      hard: [{ at: 10, every: 9, types: { breaker: 2, leech: 2, hexer: 1 }, near: 'cradle', radius: 430 }],
      onStep(ctx) {
        beltCarries(ctx);
        captainsLamp(ctx);
      },
    },

    // Halfway through, the teller has it from another boat: it was never cargo. It was tea.
    {
      id: 'tea',
      label: 'No, it was tea',
      objectives: [{ id: 'tea', kind: 'manual', label: `Keep the Tide off the tea for ${TEA} seconds`, target: TEA }],
      beacons: [spec('lamp', 'Look up', 'lamp', { r: 70, hold: 1.2 })],
      say: T05('phase_2'),
      waves: [{ at: 3, every: 8, types: { skitter: 10, spitter: 3 }, near: 'hold', radius: 430 }],
      hard: [{ at: 7, every: 9, types: { breaker: 2, leech: 2, sapper: 2 }, near: 'hold', radius: 430 }],
      onStep(ctx) {
        captainsLamp(ctx);
        const { ember, s } = ctx;
        if (!s.enemies.some(e => e.team === ctx.team && gap(e, ember) < 250)) advance(ctx, 'tea', ctx.dt);
        moveOn(ctx, 150, 'tea');
      },
    },

    {
      id: 'boarders',
      label: 'Two moons over the deck',
      objectives: [{ id: 'twins', kind: 'manual', label: 'Break the two that boarded', target: 2 }, holdUntilDawn],
      beacons: [spec('lamp', 'Look up', 'lamp', { r: 70, hold: 1.2 })],
      say: T05('phase_3'),
      waves: [{ at: 6, every: 8, count: 7, types: { skitter: 10, spitter: 3, breaker: 1 }, near: 'hold', radius: 430 }],
      hard: [{ at: 10, every: 9, count: 6, types: { breaker: 2, hexer: 1, leech: 2 }, near: 'hold', radius: 430 }],
      onStep(ctx) {
        captainsLamp(ctx);
        if (ctx.clock > 2 && once(ctx, 'board')) {
          ctx.vars.twins = [{ x: 1420, y: 1150 }, { x: 2180, y: 1150 }].map(at => {
            const e = ctx.helpers.spawnEnemy(ctx.s, 'colossus', ctx.team, at.x, at.y);
            e.hp = e.max = Math.round(e.max * 0.4 * BOARDING[ctx.difficulty.id]);
            e.mini = true;
            ctx.helpers.addFx(ctx.s, 'ring', e.x, e.y, 140, -1);
            return e.id;
          });
          tell(ctx, T05, 'boss_arrival');
          letDawn(ctx);
        }
        dawnIsHere(ctx);
      },
    },

    lastWord('Never once on the ground', ctx => {
      ctx.say([{ speaker: 'kestrel', text: 'Tell them I came down once. No. Tell them I nearly did.' }, { speaker: 'traveler', text: 'On some boats the captain has white hair now, and takes tea. I only carry it.' }]);
    }),
  ],

  triggers: guttering(T05),

  hooks: {
    onStart(ctx) {
      strangers(ctx, [[ANVIL, 'cinder'], [DART, 'kestrel'], [FORGE, 'bramble']]);
      standing(ctx);
      ctx.vars.belts = belts(ctx.s.mapSeed);
    },
    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      // The lamp and the crates are put up as they come, not all at once as the phase begins.
      ctx.c.beacons = phase.id === 'tea' ? [beacon('tea', { x: ctx.ember.x, y: ctx.ember.y + 90 }, 'The tea', 'crate', true)] : [];
      ctx.vars.lampAt = null; // null, not undefined: a checkpoint goes through JSON
      if (phase.id === 'carry') {
        const { from, to } = ctx.vars.belts.ride;
        ctx.startCradle({ from, via: to, to: 'rise', hp: 1500, speed: 20 });
        holdDawn(ctx);
      }
    },
    onStep(ctx) {
      hardWaves(ctx);
      countAloft(ctx);
    },
    onEvent(ctx, e) {
      tellers(ctx, e, T05);
      if (e.on === 'beacon' && e.id.startsWith('crate_')) {
        ctx.scrap(20);
        tell(ctx, T05, 'crate_open');
      }
      if (e.on === 'kill' && ctx.vars.twins?.length) {
        const left = ctx.vars.twins.filter(id => ctx.s.enemies.some(o => o.id === id && !o.dead)).length;
        ctx.objective('twins', { cur: 2 - left });
      }
    },
    directive: (ctx, hero) => sendOne(ctx, hero, ctx.c.beacons?.filter(b => b.id === 'lamp' && !b.done) ?? []),
  },
};

// ---------------------------------------------------------------- t06_drowned_bell: the Sunk Marches, Loom and Vesper

const T06 = voice('t06_drowned_bell');
/** Seconds a rung bell goes on by itself, and then how long it may wait in the dark before the rope is lost. */
const RINGS = { keeper: 24, veteran: 20, iron_vow: 18 };
const WAITS = { keeper: 30, veteran: 24, iron_vow: 18 };
const SLEEPY = 10; // the bonus: no bell kept waiting longer than this
const GATE = { x: 1800, y: 1150 };
const BESIDE_THE_GATE = 60, BOTH_BELLS = 60, IN_GOOD_TIME = 90;
const IRON = { keeper: 4, veteran: 4, iron_vow: 1.8 };
const BELL_IDS = ['bell', 'bell_two'];

const bellSpec = (id, label) => spec(id, label, 'bell', { r: 90, hold: 1.5 });

/** Two places under the water, one each side of the seat. They flood at night. */
function quays(seed) {
  const flats = byDistance(generateMap('marches', seed).tidalFlats, PLACES.rise);
  const [first, second] = [flats[0], flats.find(f => Math.abs(f.x - flats[0].x) > 600) ?? flats[2]].map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) }));
  return { bell: first, bell_two: second };
}

/**
 * Loom and Vesper keep the bell, and they are tired. Rung, it goes on for a while; then it goes dark and somebody must
 * stand at it. Kept waiting too long, the sea takes the rope.
 */
function keepRinging(ctx) {
  const { vars, c, dt } = ctx, d = ctx.difficulty.id, kept = vars.bells ??= {};
  for (const b of c.beacons ?? []) {
    if (!BELL_IDS.includes(b.id)) continue;
    Object.assign(b, vars.quays[b.id]);
    const bell = kept[b.id] ??= { left: null, dark: true };
    if (b.done && bell.dark) { // somebody has just rung it
      if (bell.left !== null) tell(ctx, T06, 'bell_rung');
      Object.assign(bell, { left: RINGS[d] + WAITS[d], dark: false });
    }
    if (bell.left === null) continue; // not rung yet: it waits as long as anybody likes
    bell.left -= dt;
    bell.dark = bell.left <= WAITS[d];
    if (bell.dark) {
      tell(ctx, T06, 'bell_quiet');
      if (WAITS[d] - bell.left > SLEEPY) vars.slept = true;
      b.done = false;
      b.label = `Ring it: ${Math.max(0, Math.ceil(bell.left))}`;
      if (bell.left <= 0) ctx.fail('The bell stopped, and nobody rowed');
    } else {
      b.done = true;
      b.prog = undefined;
      b.label = 'The bell is ringing';
    }
  }
}

const ringing = (ctx, id) => ctx.vars.bells?.[id]?.dark === false;

/** It comes in under the viaducts, and it has its guns with it. */
function itWades(ctx) {
  const { vars, clock, s } = ctx;
  if (clock > 3 && once(ctx, 'wades')) {
    const at = { x: 1800, y: 1600 }, e = ctx.helpers.spawnEnemy(s, 'leviathan', ctx.team, at.x, at.y), bulk = IRON[ctx.difficulty.id];
    Object.assign(e, { hp: e.hp * bulk, max: e.max * bulk });
    vars.leviathan = e.id;
    vars.rose = clock;
    tell(ctx, T06, 'boss_arrival');
    ctx.cutscene({ id: 't06_wader', at, title: 'Something under the arches', subtitle: 'The water stands off it in a ridge. Plates, rivets, two guns. The teller will not say how it got there.', speaker: 'leviathan', ttl: 6 });
    letDawn(ctx);
  }
  if (vars.leviathan !== undefined && !s.enemies.some(e => e.id === vars.leviathan && !e.dead) && !isDone(ctx, 'leviathan')) {
    ctx.objective('leviathan', { cur: 1 });
    if (clock - vars.rose <= IN_GOOD_TIME) ctx.objective('quick', { cur: 1 });
  }
  dawnIsHere(ctx);
}

const t06DrownedBell = {
  id: 't06_drowned_bell',
  summary: 'It rings at low water with nobody near it. If it stops, one of them has fallen asleep, and you should row.',
  boss: null, // the Leviathan is the tale's own: it wades in when the teller says so, not as the night begins
  bonus: [
    { id: 'awake', kind: 'manual', label: `Never leave a bell dark for ${SLEEPY} seconds`, target: 1 },
    { id: 'quick', kind: 'manual', label: `Break the Leviathan within ${IN_GOOD_TIME} seconds`, target: 1 },
    falls(8),
  ],

  phases: [
    {
      id: 'low_water',
      label: 'Low water at Candle Quay',
      clock: 'held',
      objectives: [
        { id: 'ring', kind: 'manual', label: 'Ring the bell under the quay', target: 1 },
        { id: 'lamp', kind: 'build', type: 'lamp', label: 'Have a Hearth Lamp standing', target: 1 },
        { id: 'press', kind: 'build', type: 'press', label: 'Have a Scrap Press standing', target: 1 },
      ],
      beacons: [bellSpec('bell', 'The bell')],
      cutscene: { id: 'sunk_marches', at: { x: 1800, y: 1000 }, title: 'Candle Quay', subtitle: 'Low water. Roofs, steps, the tops of windows. Under it all something goes on ringing, and the teller stops to let you hear it.', speaker: 'traveler', ttl: 6 },
      say: T06('start'),
      waves: [{ at: 8, every: 9, count: 5, types: { skitter: 7, spitter: 2 }, near: 'team', radius: 430 }],
      hard: [{ at: 14, every: 10, count: 4, types: { breaker: 1, leech: 2 }, near: 'team', radius: 430 }],
      onStep(ctx) {
        keepRinging(ctx);
        if (ringing(ctx, 'bell')) ctx.objective('ring', { cur: 1 });
        thereWasOne(ctx, 'lamp', 35, [[-1, 3]]);
        thereWasOne(ctx, 'press', 40, [[1, 3]]);
        moveOn(ctx, 45, 'lamp', 'press');
      },
    },

    {
      id: 'gate',
      label: 'King Tide on the gate',
      begin: 'night',
      objectives: [{ id: 'gate', kind: 'hold', label: 'Hold Loom\'s gate on the viaduct', target: BESIDE_THE_GATE, at: GATE, r: 170 }],
      beacons: [bellSpec('bell', 'The bell'), spec('gate', 'Loom\'s gate', 'stake', { ...GATE })],
      say: T06('phase_1'),
      waves: [{ at: 6, every: 8, types: { skitter: 9, spitter: 3, breaker: 1 }, near: GATE, radius: 420 }],
      hard: [{ at: 10, every: 9, types: { breaker: 2, leech: 2, sapper: 2 }, near: GATE, radius: 420 }],
      onStep: keepRinging,
    },

    // Did the teller say one bell? There are two keepers.
    {
      id: 'two_bells',
      label: 'Did I say one bell?',
      objectives: [{ id: 'both', kind: 'manual', label: `Keep both bells ringing for ${BOTH_BELLS} seconds`, target: BOTH_BELLS }],
      beacons: [bellSpec('bell', 'The bell'), bellSpec('bell_two', 'The other bell')],
      say: T06('phase_2'),
      waves: [{ at: 4, every: 8, types: { skitter: 9, spitter: 3, breaker: 1 }, near: 'team', radius: 430 }],
      hard: [{ at: 8, every: 10, types: { breaker: 2, sapper: 2, hexer: 1 }, near: 'hold', radius: 430 }],
      onStep(ctx) {
        keepRinging(ctx);
        if (BELL_IDS.every(id => ringing(ctx, id))) advance(ctx, 'both', ctx.dt);
        moveOn(ctx, 200, 'both');
      },
    },

    {
      id: 'wades',
      label: 'It wades in under the arches',
      objectives: [{ id: 'leviathan', kind: 'manual', label: 'Break the Iron Leviathan', target: 1 }, holdUntilDawn],
      beacons: [bellSpec('bell', 'The bell')],
      say: T06('phase_3'),
      waves: [{ at: 6, every: 8, count: 8, types: { skitter: 9, spitter: 3, breaker: 1 }, near: 'hold', radius: 430 }],
      hard: [{ at: 10, every: 9, count: 6, types: { breaker: 2, hexer: 1, leech: 2 }, near: 'hold', radius: 430 }],
      onStep(ctx) {
        keepRinging(ctx);
        itWades(ctx);
      },
    },

    lastWord('It was for the ferry', ctx => {
      ctx.say([{ speaker: 'traveler', text: 'Maren Holt says there was a bell, and it was for the ferry.' }, { speaker: 'loom', text: 'It is for the ferry.' }, { speaker: 'vesper', text: 'Somebody is still coming across.' }]);
      if (ctx.vars.slept) return;
      ctx.objective('awake', { cur: 1 });
      tell(ctx, T06, 'secondary_done');
    }),
  ],

  triggers: guttering(T06),

  hooks: {
    onStart(ctx) {
      strangers(ctx, [[ANVIL, 'loom'], [PATCH, 'vesper']]);
      standing(ctx);
      ctx.vars.quays = quays(ctx.s.mapSeed);
    },
    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      // A phase begins with every bell it has just rung, so a checkpoint is never taken with the rope nearly lost.
      for (const bell of Object.values(ctx.vars.bells ?? {})) {
        if (bell.left !== null) Object.assign(bell, { left: RINGS[ctx.difficulty.id] + WAITS[ctx.difficulty.id], dark: false });
      }
      for (const b of ctx.c.beacons ?? []) {
        if (b.id === 'gate') b.done = true; // a marker to find it by, not a thing to light
        else Object.assign(b, ctx.vars.quays[b.id]);
      }
      if (phase.id === 'gate') holdDawn(ctx);
    },
    onStep: hardWaves,
    onEvent(ctx, e) { tellers(ctx, e, T06); },
    directive: (ctx, hero) => sendOne(ctx, hero, ctx.c.beacons?.filter(b => b.kind === 'bell' && !b.done) ?? []),
  },
};

registerMissionPack([t05BargeGhost, t06DrownedBell]);
