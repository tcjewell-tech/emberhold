// Travelers' Tales: four stories told at a fire on the Ringwater. No Keeper will swear to any of them: the
// tales are hearsay, and of what is in them only what section 18 of lore/canon.md names is canon.
// They are where the expansion lives: Cinder, Prism and Bramble, the later works and the later Tide, the four countries and
// their weather. Contract: .audit/campaign-spec.md, section 5. Everything a tale must remember is in ctx.vars, so a checkpoint
// and a replay bring it back. A bot's directive is also asked by the client, on a snapshot with no ctx.vars: it reads only
// what is public.

import { registerMissionPack, PLACES } from './campaign.js';
import { getDialogue } from './campaign-lore.js';
import { generateMap, terrainBlocked } from './maps.js';
import * as sim from './sim.js'; // the two files import each other: read it only inside a function

const ANVIL = 0, DART = 1, COG = 3, FORGE = 4;
const CELL = 40; // sim.js's own, which cannot be read while this file loads
const LATER = 3600; // seconds: something that is always still to come, so that dawn waits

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
const near = (list, at, r) => list.filter(o => gap(o, at) <= r);
const byDistance = (list, at) => [...list].sort((a, b) => gap(a, at) - gap(b, at));
const heroOf = (ctx, k) => ctx.s.heroes[ctx.team * 5 + k];
const works = (ctx, type) => ctx.s.structs.filter(st => st.team === ctx.team && !(st.ttl > 0) && (!type || st.type === type));
const plain = ({ x, y, r }) => ({ x: Math.round(x), y: Math.round(y), r: Math.round(r) });

/** A marker to stand at. `kind` is for its painter only. */
const marker = (id, at, label, more) => ({ id, x: at.x, y: at.y, label, kind: 'stake', hold: 2.5, ...more });

/** The ground of a tale differs with its seed, so a marker that stands on a piece of it is moved there. */
function pin(ctx, places) {
  for (const b of ctx.c.beacons ?? []) if (places[b.id]) Object.assign(b, { x: places[b.id].x, y: places[b.id].y });
}

/** Works that stand at once: [[dx, dy], ...] in cells from Brazier Rise. A cell in use, or under a pillar, is passed over. */
function raise(ctx, type, cells, tier = 1) {
  const { s } = ctx, map = generateMap(s.map, s.mapSeed), cx = Math.floor(PLACES.rise.x / CELL), cy = Math.floor(PLACES.rise.y / CELL);
  for (const [dx, dy] of cells) {
    const x = (cx + dx + 0.5) * CELL, y = (cy + dy + 0.5) * CELL;
    if (sim.structAt(s, cx + dx, cy + dy) || !sim.inArena(x, y, CELL / 2) || terrainBlocked(map, cx + dx, cy + dy)) continue;
    const st = ctx.helpers.addStruct(s, type, ctx.team, cx + dx, cy + dy);
    if (tier > 1) {
      st.hp = st.max *= tier === 3 ? sim.TIER3 : sim.TIER2;
      st.tier = tier;
    }
    ctx.helpers.addFx(s, 'fix', st.x, st.y, 30, ctx.team);
  }
}

/** A piece the tale is about. If nobody has built one by `at`, whoever is telling it says that there was one. */
function thereWasOne(ctx, type, at, cells) {
  if (ctx.clock > at && !works(ctx, type).length && once(ctx, `there_was_${type}`)) raise(ctx, type, cells);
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

/** Dawn comes when nothing is left to come. These two say when that may be. */
const holdDawn = ctx => ctx.s.spawn.push({ type: 'skitter', team: ctx.team, at: ctx.s.t + LATER, angle: 0 });
const letDawn = ctx => { ctx.s.spawn = ctx.s.spawn.filter(sp => sp.at < ctx.s.t + LATER / 2); };

/** For the last phase of a night that began in an earlier one: if the sun was quicker, there is nothing left to wait for. */
function dawnIsHere(ctx) {
  if (ctx.s.phase === 'day' && rowOf(ctx, 'dawn')) ctx.objective('dawn', { done: true });
}

/** No objectives: ends once everything has been said, so victory cuts no line off. It waits its turn to begin. */
const lastWord = (label, say, onEnter) => ({
  id: 'last_word', label, objectives: [], emberSafe: true, checkpoint: false,
  onStep(ctx) {
    if (!quiet(ctx) || !once(ctx, 'last_word')) return;
    onEnter?.(ctx);
    ctx.say(say);
  },
});

const hearth = target => ({ id: 'hearth', kind: 'ember', label: `Keep the Ember above ${target}%`, target });
const falls = target => ({ id: 'falls', kind: 'deaths', label: `No more than ${target} falls`, target });
const holdUntilDawn = { id: 'dawn', kind: 'night', label: 'Hold until dawn', target: 1 };

// ---------------------------------------------------------------- what the four tales share

/**
 * Who is in them. The three strangers sit down where Anvil, Dart and Forge do; Patch and Cog stay, because even a tall tale
 * needs a medic and somebody to build. A seat whose player chose another hero for it keeps that hero.
 */
const STRANGERS = [[ANVIL, 'cinder'], [DART, 'prism'], [FORGE, 'bramble']];
function strangers(ctx) {
  for (const [k, kind] of STRANGERS) {
    const h = heroOf(ctx, k), was = sim.heroDef(h), { hp } = sim.HEROES[kind];
    if (h.kind !== sim.HERO_IDS[k]) continue;
    h.max += hp - was.hp; // a difference, because a Relic of the kit may have raised either already
    h.shieldMax -= was.shield?.max ?? 0; // none of the three carries one of their own
    Object.assign(h, { kind, hp: h.max, shield: h.shieldMax });
    h.aspect = undefined;
  }
}

/** Two small Tyrants under two moons, as sim.js makes them on a Twin Moon night. */
function twins(ctx, places, more) {
  ctx.vars.twins = places.map(at => {
    const e = ctx.helpers.spawnEnemy(ctx.s, 'colossus', ctx.team, at.x, at.y);
    e.hp = e.max = Math.round(e.max * 0.4 * more[ctx.difficulty.id]);
    e.mini = true;
    if (e.shield) e.shield = Math.round(e.shield * 0.4);
    ctx.helpers.addFx(ctx.s, 'ring', e.x, e.y, 140, -1);
    return e.id;
  });
}

/** The Armored Convoy, out of its hour. `share` is what earlier passes have left of it. */
function theWagon(ctx, share = 1) {
  const { s, helpers } = ctx, { route, hp, ttl, escorts } = sim.CONVOY_DEF, { x, y } = route[0], max = Math.round(hp * WAGON[ctx.difficulty.id]);
  s.convoy = { id: s.nextId++, x, y, age: 0, hp: Math.round(max * share), max, ttl };
  s.convoySpawned = true;
  const list = escorts.flatMap(({ type, count }) => Array(count).fill(type));
  for (const [n, type] of list.entries()) {
    const a = n * 2 * Math.PI / list.length;
    helpers.spawnEnemy(s, type, ctx.team, x + 80 * Math.cos(a), y + 80 * Math.sin(a)).escort = true;
  }
  helpers.addFx(s, 'convoy', x, y, 70, -1);
}
const WAGON = { keeper: 1, veteran: 1.4, iron_vow: 1.4 };

/** A Tyrant, as big as the teller makes it. */
function tyrant(ctx, type, at, more, say) {
  const e = ctx.helpers.spawnEnemy(ctx.s, type, ctx.team, at.x, at.y), bulk = more[ctx.difficulty.id];
  Object.assign(e, { hp: e.hp * bulk, max: e.max * bulk });
  ctx.vars[type] = e.id;
  tell(ctx, say, 'boss_arrival');
  return e;
}

/** One of the Tide by the id the tale kept, while it stands. */
const kept = (ctx, key) => ctx.s.enemies.find(e => e.id === ctx.vars[key] && !e.dead);

/** The objectives that follow what `tyrant` and `twins` sent, and the lines every tale has. */
function tellers(ctx, e, say) {
  const { vars } = ctx;
  if (e.on === 'down' && e.team === ctx.team) tell(ctx, say, 'hero_down');
  if (e.on !== 'kill') return;
  tell(ctx, say, 'first_blood');
  if (vars.twins?.includes(e.id)) advance(ctx, 'twins');
  for (const type of ['colossus', 'leviathan', 'void_weaver']) if (e.id === vars[type]) ctx.objective(type, { cur: 1 });
}
const guttering = say => [{ on: 'ember', at: 45, say: say('ember_low') }];

/** Works at the seat when a tale begins: it never begins with nothing. */
function standing(ctx) {
  raise(ctx, 'turret', [[-3, 2], [2, 2]]);
  raise(ctx, 'wall', [[-2, 4], [-1, 4], [1, 4], [2, 4]]);
  raise(ctx, 'spikes', [[0, 5]]);
}

/** Send the crew to the markers in turn; with none left dark, what the phase says for itself. */
function toMarkers(ctx, hero, builder = true) {
  const k = hero.i % 5, dark = (ctx.c.beacons ?? []).filter(b => !b.done);
  if (!dark.length || (builder && k === COG)) return null;
  const at = dark[k % dark.length];
  return { x: at.x, y: at.y, stopAt: 40, transit: true };
}

// ---------------------------------------------------------------- t01_sunken_causeway: the Sunken Ruin, Prism

const T01 = voice('t01_sunken_causeway');
const STONES = { keeper: 1.7, veteran: 1.7, iron_vow: 1 }; // what walks over the causeway
const PASSES = [1, 0.7, 0.4];                              // the wagon goes round three times, and each time with less left on it

const t01SunkenCauseway = {
  id: 't01_sunken_causeway',
  summary: 'Pillars, two causeways and a wagon made of iron. As told by somebody who had it from a cook on the Azure boat.',
  hero: DART,
  eclipse: { id: 'phantom_fog', night: 3 },
  bonus: [
    hearth(50), falls(6),
    { id: 'gather', kind: 'scrap', label: 'Gather 100 Scrap', target: 100 },
    { id: 'bridges', kind: 'manual', label: 'Hold two bridges at once for 5 seconds', target: 5 },
  ],

  phases: [
    {
      id: 'bells',
      label: 'Knocking under the water',
      clock: 'held',
      objectives: [
        { id: 'ring', kind: 'beacon', label: 'Ring the drowned bells', target: 2 },
        { id: 'works', kind: 'build', label: 'Have 10 works standing', target: 10 },
      ],
      beacons: [
        marker('bell_near', { x: 1800, y: 1260 }, 'The bell on the near bridge', { kind: 'bell', r: 100 }),
        marker('bell_south', { x: 2276, y: 2088 }, 'The bell on the south bridge', { kind: 'bell', r: 100 }),
      ],
      say: [
        line('boatman', 'It knocks at low water. Three, then two. We do not land there.'),
        ...T01('start'),
      ],
      onStep: ctx => thereWasOne(ctx, 'shield', 25, [[0, 2]]),
    },

    {
      id: 'lanes',
      label: 'Pillars cut sight',
      clock: 'held',
      objectives: [
        { id: 'spans', kind: 'beacon', label: 'Hold both bridges', target: 2 },
        { id: 'line', kind: 'kill', label: 'Line up 16 of them', target: 16 },
      ],
      beacons: [
        marker('near_span', { x: 1800, y: 1260 }, 'The near bridge', { kind: 'bridge', r: 125, hold: 10 }),
        marker('south_span', { x: 2276, y: 2088 }, 'The south bridge', { kind: 'bridge', r: 125, hold: 10 }),
      ],
      say: T01('phase_1'),
      waves: [
        { at: 3, every: 8, count: 6, types: { skitter: 5, spitter: 1 }, near: 'team', radius: 430 },
        { at: 16, types: { breaker: 1 }, near: 'team', radius: 430 },
      ],
      hard: [{ at: 8, every: 12, count: 2, types: { skitter: 3, spitter: 2 }, near: 'team', radius: 430 }],
      onStep: ctx => thereWasOne(ctx, 'mortar', 4, [[0, 3]]),
    },

    {
      id: 'ticking',
      label: 'It pays by day',
      clock: 'held',
      objectives: [
        { id: 'relay', kind: 'build', type: 'relay', label: 'Have a Scrap Relay standing', target: 1 },
        { id: 'pad', kind: 'build', type: 'jumppad', label: 'Have a Jump Pad standing', target: 1 },
        { id: 'paid', kind: 'scrap', label: 'Gather 30 Scrap', target: 30 },
      ],
      say: T01('phase_2'),
      waves: [{ at: 8, every: 11, count: 3, types: { skitter: 4 }, near: 'team', radius: 430 }],
      onStep(ctx) {
        thereWasOne(ctx, 'relay', 8, [[-1, 2]]);
        thereWasOne(ctx, 'jumppad', 12, [[0, 6]]);
        moveOn(ctx, 45, 'relay', 'pad', 'paid');
      },
    },

    // Thirty breaths a time. A teller who likes the listener lets it come round again.
    {
      id: 'wagon',
      label: 'Iron on wheels',
      clock: 'held',
      objectives: [{ id: 'convoy', kind: 'manual', label: 'Break the Armored Convoy', target: 1 }],
      hard: [{ at: 10, every: 14, count: 2, types: { skitter: 4 }, near: 'team', radius: 430 }],
      onStep: roundItGoes,
    },

    {
      id: 'fog',
      label: 'Night 3: fog on the causeway',
      begin: 'night',
      surges: { count: 1, every: 20 },
      objectives: [{ id: 'fog', kind: 'kill', label: 'Put down 24 in the fog', target: 24 }],
      say: T01('phase_3'),
      hard: [{ at: 10, every: 12, count: 3, types: { skitter: 6, spitter: 2 }, near: 'hold', radius: 430 }],
      vow: [{ at: 18, types: { breaker: 2 }, near: 'hold', radius: 430 }],
      onStep: sappersOnTheBridge,
    },

    {
      id: 'stones',
      label: 'The stones tell you first',
      objectives: [{ id: 'colossus', kind: 'manual', label: 'Break what crosses the causeway', target: 1 }, holdUntilDawn],
      waves: [{ at: 8, every: 12, count: 3, types: { skitter: 6, spitter: 1 }, near: 'hold', radius: 430 }],
      hard: [{ at: 12, every: 12, count: 2, types: { sapper: 2, skitter: 3 }, near: 'hold', radius: 430 }],
      onStep(ctx) {
        if (ctx.clock > 2 && once(ctx, 'crosses')) {
          tyrant(ctx, 'colossus', ctx.vars.bridges[0], STONES, T01);
          ctx.cutscene({ id: 't01_stones', at: ctx.vars.bridges[0], title: 'Something big', subtitle: 'The causeway was laid for carts. The teller stamps twice on the deck of the boat here, and everybody looks at the water.', speaker: 'traveler', ttl: 5 });
          letDawn(ctx);
        }
        dawnIsHere(ctx);
      },
    },

    lastWord('As I had it off a cook', [
      line('prism', 'When I had it first there was one bridge. You always add a bridge.'),
      line('traveler', 'It is a better story with two. Pass the cup.'),
    ]),
  ],

  triggers: guttering(T01),

  hooks: {
    onStart(ctx) {
      strangers(ctx);
      standing(ctx);
      raise(ctx, 'spikes', [[-1, 6], [1, 6]]);
      // Three bridges stand in the map, one on each road. The tale has only ever had two.
      ctx.vars.bridges = byDistance(generateMap('ruin', ctx.s.mapSeed).bridges, PLACES.rise).slice(0, 2).map(plain);
      ctx.s.coreSpawned = ctx.s.shrineSpawned = true;
    },
    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      if (phase.id === 'fog') {
        holdDawn(ctx);
        heroOf(ctx, DART).ult = 100;
      }
    },
    onStep(ctx) {
      const { bridges } = ctx.vars, [here, there] = bridges;
      hardWaves(ctx);
      pin(ctx, { bell_near: here, near_span: here, bell_south: there, south_span: there });
      if (bridges.every(b => near(ctx.heroes(), b, 130).length)) advance(ctx, 'bridges', ctx.dt);
      if (isDone(ctx, 'bridges')) tell(ctx, T01, 'secondary_done');
    },
    onEvent(ctx, e) {
      tellers(ctx, e, T01);
      if (e.on === 'convoy' && e.team === ctx.team) ctx.objective('convoy', { cur: 1 });
    },
    directive(ctx, hero) {
      if (ctx.phase.id === 'bells' || ctx.phase.id === 'lanes') return toMarkers(ctx, hero);
      const { convoy } = ctx.s;
      if (ctx.phase.id === 'wagon' && hero.i % 5 !== COG) return convoy ? { x: convoy.x, y: convoy.y, stopAt: 170 } : { x: 1800, y: 1330, stopAt: 120, transit: true };
      return null;
    },
  },
};

/** It comes round until somebody breaks it, or until the teller is tired of it. */
function roundItGoes(ctx) {
  const { s, vars, clock } = ctx;
  if (isDone(ctx, 'convoy') || s.convoy || clock < 3 + (vars.passes ?? 0) * 4) return;
  vars.passes = (vars.passes ?? 0) + 1;
  if (vars.passes > PASSES.length) return void ctx.objective('convoy', { done: true });
  theWagon(ctx, PASSES[vars.passes - 1]);
  tell(ctx, T01, 'convoy_spotted');
  if (vars.passes === 2) ctx.say(line('traveler', 'And round she comes again! Some leave this part out. I never do.'));
}

/** They come over the near bridge, and there is nowhere else for them to come. */
function sappersOnTheBridge(ctx) {
  const { vars, clock } = ctx, [bridge] = vars.bridges, n = vars.sappers ?? 0;
  if (n < 3 && clock > 6 + n * 11) {
    vars.sappers = n + 1;
    ctx.spawnWave({ types: { sapper: 2, skitter: 3 }, near: bridge, radius: 40 });
  }
  moveOn(ctx, 70, 'fog');
}

// ---------------------------------------------------------------- t02_caldera_vents: Cinder Caldera, Cinder

const T02 = voice('t02_caldera_vents');
const SLAG = { keeper: 3, veteran: 3.2, iron_vow: 1.05 }; // as big as the lie the teller is telling
const COOKED = 14;

const t02CalderaVents = {
  id: 't02_caldera_vents',
  summary: 'Ground that blows after dusk, an anvil that takes coin and Cinder, who thinks it is lovely. The Oar-Hand had it from an uncle.',
  bonus: [
    hearth(50), falls(8),
    { id: 'ash', kind: 'kill', label: 'Break 50 of the Tide', target: 50 },
    { id: 'feet', kind: 'manual', label: 'Nobody stands on a vent when it blows', target: 1 },
  ],

  phases: [
    {
      id: 'sulphur',
      label: 'Smell that?',
      clock: 'held',
      objectives: [
        { id: 'stakes', kind: 'beacon', label: 'Mark the two vents by the seat', target: 2 },
        { id: 'mortar', kind: 'build', type: 'mortar', label: 'Have 2 Flame Mortars standing', target: 2 },
      ],
      beacons: [
        marker('west_vent', { x: 1262, y: 714 }, 'It is warm here', { kind: 'vent' }),
        marker('east_vent', { x: 2407, y: 618 }, 'And here', { kind: 'vent' }),
      ],
      say: T02('start'),
      onStep(ctx) {
        thereWasOne(ctx, 'mortar', 8, [[-1, 2], [1, 2]]);
        if (ctx.clock > 20 && works(ctx, 'mortar').length < 2 && once(ctx, 'second')) raise(ctx, 'mortar', [[0, 3], [-3, 0], [3, 0], [0, -3]].slice(0, 2));
        moveOn(ctx, 60, 'mortar');
      },
    },

    // It haggles not at all.
    {
      id: 'anvil',
      label: 'The anvil that takes coin',
      clock: 'held',
      objectives: [{ id: 'trade', kind: 'shrine', label: 'Trade at the Merchant\'s Anvil', target: 1 }],
      waves: [{ at: 7, every: 10, count: 4, types: { skitter: 5, spitter: 1 }, near: 'team', radius: 430 }],
      hard: [{ at: 14, types: { burrower: 1, skitter: 4 }, near: 'team', radius: 430 }],
      onStep: theDifference,
    },

    {
      id: 'struck_sun',
      label: 'A sun that strikes',
      objectives: [
        { id: 'glare', kind: 'kill', label: 'Put down 16 in the glare', target: 16 },
        { id: 'rich', kind: 'scrap', label: 'Take 40 of the richer Scrap', target: 40 },
      ],
      say: [
        line('prism', 'Circles on the ground, and nothing above them but the sun. Walk out of each one. Do not run into the next.'),
        line('traveler', 'And every bit of Scrap under it worth a third more. That is the part they lean in for.'),
      ],
      waves: [{ at: 2, every: 6, count: 5, types: { skitter: 5, spitter: 1 }, near: 'team', radius: 430 }],
      hard: [{ at: 8, every: 9, count: 2, types: { breaker: 1, spitter: 1 }, near: 'team', radius: 430 }],
      onStep(ctx) {
        ctx.s.timer = Math.max(ctx.s.timer, 4); // the strikes go by the clock of the day, so it has to run. It may not run out
        moveOn(ctx, 40, 'glare', 'rich');
      },
    },

    {
      id: 'teeth',
      label: 'Night 4: teeth under the ground',
      begin: 'night',
      surges: { count: 1, every: 22 },
      objectives: [{ id: 'cooked', kind: 'manual', label: `Let the ground take ${COOKED} of them`, target: COOKED }],
      say: T02('phase_1'),
      hard: [{ at: 9, every: 12, count: 3, types: { skitter: 6, spitter: 2 }, near: 'hold', radius: 430 }],
      onStep(ctx) {
        ontoTheVents(ctx);
        moveOn(ctx, 60, 'cooked');
      },
    },

    {
      id: 'slag',
      label: 'A crack in the slag',
      objectives: [{ id: 'slag', kind: 'kill', label: 'Put down 28 out of the slag', target: 28 }],
      say: T02('phase_2'),
      waves: [
        { at: 2, every: 9, count: 4, types: { burrower: 2, leech: 2, skitter: 5 }, near: 'hold', radius: 400 },
      ],
      hard: [{ at: 6, every: 12, count: 2, types: { burrower: 1, spitter: 2, skitter: 3 }, near: 'hold', radius: 430 }],
      onStep(ctx) {
        ontoTheVents(ctx);
        moveOn(ctx, 60, 'slag');
      },
    },

    {
      id: 'as_big_as_the_lie',
      label: 'As big as the lie',
      objectives: [{ id: 'colossus', kind: 'manual', label: 'Break the thing from the slag', target: 1 }, holdUntilDawn],
      say: T02('phase_3'),
      waves: [{ at: 6, every: 9, count: 4, types: { skitter: 8, spitter: 2 }, near: 'hold', radius: 430 }],
      hard: [{ at: 11, every: 10, count: 3, types: { breaker: 1, leech: 2 }, near: 'hold', radius: 430 }],
      onStep(ctx) {
        ontoTheVents(ctx);
        if (ctx.clock > 1 && once(ctx, 'rises')) {
          const at = { x: 1800, y: 1240 };
          tyrant(ctx, 'colossus', at, SLAG, T02);
          ctx.cutscene({ id: 't02_slag', at, title: 'A ring under it, vents round it', subtitle: 'It was two men high when the teller\'s uncle had it. It has been growing ever since, and it has come for the seat.', speaker: 'traveler', ttl: 5 });
          letDawn(ctx);
        }
        dawnIsHere(ctx);
      },
    },

    lastWord('My uncle never got that far', [
      line('cinder', 'You left out the part where I sat on one.'),
      line('traveler', 'You asked me to.'),
    ], ctx => {
      if (ctx.vars.scorched) return;
      ctx.objective('feet', { cur: 1 });
      tell(ctx, T02, 'secondary_done');
    }),
  ],

  triggers: guttering(T02),

  hooks: {
    onStart(ctx) {
      strangers(ctx);
      standing(ctx);
      raise(ctx, 'shield', [[1, 1]]);
      ctx.vars.vents = byDistance(generateMap('caldera', ctx.s.mapSeed).vents, PLACES.rise).slice(0, 2).sort((a, b) => a.x - b.x).map(plain);
      ctx.s.coreSpawned = ctx.s.shrineSpawned = ctx.s.convoySpawned = true;
    },
    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      const { s } = ctx, cinder = heroOf(ctx, ANVIL);
      if (phase.id === 'anvil') {
        s.shrine = { kind: 'merchant_anvil', x: 1800, y: 1500, team: -1, prog: 0 };
        s.shrineSpawned = true;
        ctx.scrap(40); // the price of the first thing on it, so that nobody comes to it with nothing
        ctx.say(T02('merchant_offer')[0]);
      }
      if (phase.id === 'struck_sun') {
        s.shrine = undefined;
        s.solar = true;
      }
      if (phase.id === 'teeth') holdDawn(ctx);
      if (phase.id === 'as_big_as_the_lie') cinder.ult = 100;
    },
    onStep(ctx) {
      const { s, vars } = ctx;
      hardWaves(ctx);
      pin(ctx, { west_vent: vars.vents[0], east_vent: vars.vents[1] });
      for (const v of s.hazards ?? []) if (v.phase === 'eruption' && near(ctx.heroes(), v, v.r).length) vars.scorched = true;
    },
    onEvent(ctx, e) {
      tellers(ctx, e, T02);
      if (e.on === 'shrine' && e.team === ctx.team) ctx.say(T02('merchant_offer')[1]);
    },
    directive(ctx, hero) {
      if (ctx.phase.id === 'sulphur') return toMarkers(ctx, hero);
      return ctx.phase.id === 'anvil' ? undefined : null;
    },
  },
};

/** It wants forty, and somebody has built a Wall with it. Nobody in a tale was ever turned away for that. */
function theDifference(ctx) {
  const { s, vars, dt } = ctx, short = s.shrine?.prog > sim.SHRINE_DEF.channelTime - 0.01 && !isDone(ctx, 'trade');
  vars.short = short ? (vars.short ?? 0) + dt : 0;
  if (vars.short > 3) {
    vars.short = 0;
    ctx.scrap(40);
    if (once(ctx, 'difference')) ctx.say(line('traveler', 'They were short, so a boatman put in the difference. It is always a boatman. I am one.'));
  }
  moveOn(ctx, 75, 'trade');
}

/** The two vents by the seat glow, and there is a pack on the way that has never been told about them. */
function ontoTheVents(ctx) {
  const { s, vars } = ctx, drawn = vars.drawn ??= 0;
  for (const v of s.hazards ?? []) {
    if (!vars.vents.some(o => gap(o, v) < 60)) continue;
    if (v.phase === 'telegraph' && vars.lit !== v.ventId && drawn < 8) {
      vars.lit = v.ventId;
      vars.drawn = drawn + 1;
      for (const e of ctx.spawnWave({ types: { skitter: 4, spitter: 1 }, near: v, radius: 50 })) e.stun = 2.4; // Bramble's mine. Rooted things catch fire nicely
      tell(ctx, T02, 'vent_eruption');
    }
    // The small ones are gone by the time the blast can be seen, so who stood on it is counted a moment before.
    if (v.phase === 'telegraph') vars.onIt = near(s.enemies, v, v.r).length;
    else if (vars.onIt) {
      advance(ctx, 'cooked', vars.onIt);
      vars.onIt = 0;
    }
  }
  if (!(s.hazards ?? []).length) vars.lit = null;
}

// ---------------------------------------------------------------- t03_overgrown_terraces: the Overgrown Spire, Bramble

const T03 = voice('t03_overgrown_terraces');
const GRASS_HIGH = { keeper: 2.5, veteran: 2.5, iron_vow: 1.1 };
const GARDEN = 8; // works left standing after two nights

const t03OvergrownTerraces = {
  id: 't03_overgrown_terraces',
  summary: 'Tall grass, a grove that mends, and Bramble, who wants everybody to stop setting fire to things. As the Greenstep rowers sing it.',
  hero: FORGE,
  eclipse: { id: 'phantom_fog', night: 7 },
  bonus: [
    hearth(45), falls(8),
    { id: 'raise', kind: 'upgrade', label: 'Have 2 raised works', target: 2 },
    { id: 'garden', kind: 'manual', label: `Have ${GARDEN} works left after two nights`, target: 1 },
  ],

  phases: [
    {
      id: 'leaves',
      label: 'It is not wind',
      clock: 'held',
      objectives: [
        { id: 'listen', kind: 'beacon', label: 'Stand still in the tall grass', target: 2 },
        { id: 'works', kind: 'build', label: 'Have 10 works standing', target: 10 },
      ],
      beacons: [
        marker('west_grass', { x: 1620, y: 1399 }, 'The leaves move here', { kind: 'brush' }),
        marker('east_grass', { x: 2249, y: 1300 }, 'And stop here', { kind: 'brush' }),
      ],
      say: [
        line('boatman', 'The song says somebody brought cuttings out of there. They grew the wrong way.'),
        ...T03('start'),
      ],
    },

    {
      id: 'grove',
      label: 'The grove the rowers slow down for',
      clock: 'held',
      objectives: [
        { id: 'vault', kind: 'beacon', label: 'Hold the grove', target: 1 },
        { id: 'crowd', kind: 'kill', label: 'Give the chakrams a crowd of 16', target: 16 },
      ],
      beacons: [marker('grove', { x: 2354, y: 1517 }, 'The grove', { kind: 'grove', r: 120, hold: 12 })],
      say: T03('phase_1'),
      waves: [{ at: 3, every: 7, count: 6, types: { skitter: 6 }, near: 'team', radius: 400 }],
      hard: [{ at: 9, every: 10, count: 3, types: { spitter: 2, skitter: 3 }, near: 'team', radius: 430 }],
    },

    // Three breaths of nothing first. A good teller stops talking here.
    {
      id: 'ambush',
      label: 'Out of the brush, all at once',
      clock: 'held',
      objectives: [
        { id: 'hoods', kind: 'kill', type: 'hexer', label: 'Kill 2 Hexers', target: 2 },
        { id: 'brush', kind: 'manual', label: 'Leave nothing in the grass', target: 1 },
      ],
      waves: [
        { at: 3, types: { hexer: 1, sapper: 2, leech: 2, burrower: 1 }, near: 'team', radius: 330 },
        { at: 4, types: { skitter: 8 }, near: 'team', radius: 400 },
        { at: 15, types: { hexer: 1, sapper: 2, leech: 2, burrower: 1, skitter: 4 }, near: 'team', radius: 330 },
      ],
      hard: [{ at: 21, types: { hexer: 1, breaker: 2, leech: 2 }, near: 'team', radius: 400 }],
      vow: [{ at: 9, types: { burrower: 2, spitter: 3 }, near: 'team', radius: 400 }],
      onStep(ctx) {
        if (ctx.clock > 3) tell(ctx, T03, 'specialist_ambush');
        if (ctx.clock > 15) tell(ctx, T03, 'phase_2');
        if (ctx.clock > 23 && !ctx.s.enemies.some(e => e.team === ctx.team)) ctx.objective('brush', { cur: 1 });
        moveOn(ctx, 70, 'hoods', 'brush');
      },
    },

    {
      id: 'fog',
      label: 'Night 7: the story gets quiet',
      begin: 'night',
      surges: { count: 1, every: 24 },
      objectives: [holdUntilDawn],
      say: T03('phase_3'),
      waves: [{ at: 12, every: 14, count: 3, types: { leech: 2, skitter: 5 }, near: 'hold', radius: 430 }],
      hard: [{ at: 14, every: 9, count: 4, types: { breaker: 1, sapper: 1, spitter: 2, skitter: 5 }, near: 'hold', radius: 430 }],
      vow: [{ at: 26, types: { breaker: 2, hexer: 1 }, near: 'hold', radius: 430 }],
    },

    {
      id: 'dew',
      label: 'It grew in the night',
      clock: 'held',
      objectives: [
        { id: 'again', kind: 'beacon', label: 'Stand in the grove', target: 1 },
        { id: 'mended', kind: 'build', label: 'Have 12 works standing', target: 12 },
      ],
      beacons: [marker('grove', { x: 2354, y: 1517 }, 'The grove', { kind: 'grove', r: 120, hold: 6 })],
      say: [
        line('bramble', 'Two of the Walls have leaves on. Leave them. They will hold better.'),
        line('traveler', 'That was the fog. Now I tell them to look up, and there are two moons.'),
      ],
      onStep: ctx => moveOn(ctx, 60, 'mended'),
    },

    {
      id: 'two_moons',
      label: 'Night 8: taller than the grass',
      begin: 'night',
      surges: { count: 1, every: 24 },
      objectives: [
        { id: 'twins', kind: 'manual', label: 'Break the two under two moons', target: 2 },
        holdUntilDawn,
      ],
      waves: [{ at: 10, every: 10, count: 4, types: { hexer: 1, skitter: 7, spitter: 1 }, near: 'hold', radius: 430 }],
      hard: [{ at: 14, every: 9, count: 4, types: { breaker: 2, burrower: 1, spitter: 2 }, near: 'hold', radius: 430 }],
      onStep: twoMoons,
    },

    lastWord('Every boat has it with a different number of floors', [
      line('prism', 'I had a window for nine breaths. It was enough.'),
      line('bramble', 'You trod on a fern.'),
    ], ctx => {
      if (works(ctx).length < GARDEN) return;
      ctx.objective('garden', { cur: 1 });
      tell(ctx, T03, 'secondary_done');
    }),
  ],

  triggers: guttering(T03),

  hooks: {
    onStart(ctx) {
      strangers(ctx);
      standing(ctx);
      raise(ctx, 'frost', [[0, 3]]);
      raise(ctx, 'shield', [[1, 1]]);
      const { groves, brush } = generateMap('spire', ctx.s.mapSeed), grass = byDistance(brush, PLACES.rise);
      ctx.vars.grove = plain(byDistance(groves, PLACES.rise)[0]);
      ctx.vars.grass = grass.slice(0, 2).map(plain);
      ctx.s.coreSpawned = ctx.s.shrineSpawned = ctx.s.convoySpawned = true;
    },
    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      if (phase.id === 'two_moons') {
        holdDawn(ctx);
        heroOf(ctx, FORGE).ult = 100;
      }
    },
    onStep(ctx) {
      const { grove, grass } = ctx.vars;
      hardWaves(ctx);
      pin(ctx, { grove, west_grass: grass[0], east_grass: grass[1] });
    },
    onEvent(ctx, e) {
      const { s } = ctx;
      tellers(ctx, e, T03);
      if (e.on === 'beacon' && e.id === 'grove') tell(ctx, T03, 'grove_held');
      if (e.on === 'dusk' && s.wave === 8) s.eclipse = 'twin_moon'; // the fog has had its night. sim.js sends no pair of its own on this one
      if (e.on === 'dawn') ctx.s.coreSpawned = ctx.s.shrineSpawned = ctx.s.convoySpawned = true;
    },
    directive(ctx, hero) {
      const { id } = ctx.phase, k = hero.i % 5;
      if (id === 'leaves' || id === 'dew') return toMarkers(ctx, hero);
      if (id === 'grove') return k === COG || k === DART ? null : toMarkers(ctx, hero);
      return null;
    },
  },
};

/** One out of the grass on each side. The dome is for when they reach the seat, and not before. */
function twoMoons(ctx) {
  if (ctx.clock > 6 && once(ctx, 'pair')) {
    const pair = [{ x: 1240, y: 1240 }, { x: 2360, y: 1240 }];
    twins(ctx, pair, GRASS_HIGH);
    tell(ctx, T03, 'boss_arrival');
    ctx.cutscene({ id: 't03_two_moons', at: { x: 1800, y: 1240 }, title: 'Two moons', subtitle: 'One is the right size. The other one is not. The grass opens on both sides at once, and the teller holds a hand up over the fire.', speaker: 'traveler', ttl: 5 });
    letDawn(ctx);
  }
  dawnIsHere(ctx);
}

// ---------------------------------------------------------------- t04_iron_and_void: Glacier Basin, two Tyrants no hold has a page for

const T04 = voice('t04_iron_and_void');
const NORTH_ICE = { x: 1800, y: 1330 }, BEHIND_IT = { x: 1330, y: 1230 };
const IRON = { keeper: 4.5, veteran: 4.5, iron_vow: 1.9 };
const VOID = { keeper: 5, veteran: 5, iron_vow: 1.8 };
const IN_STEP = { keeper: 3, veteran: 3, iron_vow: 1.2 };
const TURRET = { keeper: 3, veteran: 3, iron_vow: 1.8 }; // of what sim.js gives each of the two
const FIRST_VOLLEY = 25;                                 // seconds, and the teller counts them slowly

const t04IronAndVoid = {
  id: 't04_iron_and_void',
  summary: 'Ice, two moons, a beast with guns on its back, and something that is not a spider. No one tells it the same way twice.',
  eclipse: { id: 'twin_moon', night: 13 },
  pack: ['cinder', 'prism', 'bramble', 'mortar', 'relay', 'jumppad'], // told to the end, it leaves the whole Traveler's Pack on the table
  bonus: [
    hearth(30), falls(14),
    { id: 'ash', kind: 'kill', label: 'Break 80 of the Tide', target: 80 },
    { id: 'volley', kind: 'manual', label: `Break both turrets within ${FIRST_VOLLEY} seconds`, target: 1 },
  ],

  phases: [
    {
      id: 'ice',
      label: 'Your boots keep going',
      clock: 'held',
      objectives: [
        { id: 'stop', kind: 'beacon', label: 'Learn to stop on the ice', target: 2 },
        { id: 'works', kind: 'build', label: 'Have 14 works standing', target: 14 },
      ],
      beacons: [
        marker('west_ice', { x: 1490, y: 1466 }, 'Stop here', { kind: 'ice', r: 80 }),
        marker('east_ice', { x: 2256, y: 1400 }, 'And here', { kind: 'ice', r: 80 }),
      ],
      say: [
        line('boatman', 'One is iron and it walks. The other one, you do not look at.'),
        ...T04('start'),
      ],
      onStep: ctx => moveOn(ctx, 70, 'works'),
    },

    // In broad daylight. The Tide does not do that, and every listener who has stood a night says so here.
    {
      id: 'turrets',
      label: 'Two guns on its back',
      clock: 'held',
      objectives: [{ id: 'turrets', kind: 'manual', label: 'Break both of its turrets', target: 2 }],
      waves: [{ at: 8, every: 11, count: 4, types: { skitter: 6, spitter: 1 }, near: 'hold', radius: 430 }],
      hard: [{ at: 14, every: 12, count: 2, types: { breaker: 1, spitter: 2 }, near: 'hold', radius: 430 }],
      onStep: gunsFirst,
    },

    {
      id: 'only_large',
      label: 'Now it is only large',
      clock: 'held',
      objectives: [
        { id: 'leviathan', kind: 'manual', label: 'Break the Iron Leviathan', target: 1 },
        { id: 'convoy', kind: 'manual', label: 'Break the Armored Convoy', target: 1, optional: true },
      ],
      say: T04('phase_2'),
      waves: [{ at: 4, every: 8, count: 6, types: { skitter: 8, spitter: 3 }, near: 'hold', radius: 430 }],
      hard: [{ at: 8, every: 10, count: 4, types: { breaker: 2, leech: 2 }, near: 'hold', radius: 430 }],
      onStep(ctx) {
        if (ctx.clock > 5 && kept(ctx, 'leviathan') && once(ctx, 'wagon')) {
          theWagon(ctx);
          tell(ctx, T04, 'convoy_spotted');
        }
      },
    },

    {
      id: 'second_page',
      label: 'A second page',
      clock: 'held',
      objectives: [
        { id: 'relay', kind: 'build', type: 'relay', label: 'Have a Scrap Relay standing', target: 1 },
        { id: 'mended', kind: 'build', label: 'Have 16 works standing', target: 16 },
      ],
      say: [
        line('traveler', 'That is where the short version stops. You can tell who has paid for the drink by who gets the rest.'),
        line('prism', 'It has a beam. A beam is a line. I know about lines.'),
        line('bramble', 'Do not stand in it.'),
      ],
      onStep(ctx) {
        thereWasOne(ctx, 'relay', 8, [[-1, 1], [0, -2], [-2, 0], [2, 0]].slice(0, 2));
        moveOn(ctx, 45, 'relay', 'mended');
      },
    },

    {
      id: 'pair_of_moons',
      label: 'Night 13: a pair of moons',
      begin: 'night',
      surges: { count: 1, every: 24 },
      objectives: [
        { id: 'twins', kind: 'manual', label: 'Break the two that march together', target: 2 },
        { id: 'split', kind: 'manual', label: 'Hurt the Void Weaver until it splits', target: 1 },
      ],
      hard: [{ at: 10, every: 9, count: 5, types: { skitter: 7, spitter: 3 }, near: 'hold', radius: 430 }],
      onStep: ironThenVoid,
    },

    {
      id: 'solid_one',
      label: 'Shoot the solid one',
      objectives: [{ id: 'void_weaver', kind: 'manual', label: 'Break the Void Weaver', target: 1 }, holdUntilDawn],
      waves: [{ at: 4, every: 8, count: 6, types: { skitter: 8, spitter: 3 }, near: 'hold', radius: 430 }],
      hard: [{ at: 7, every: 10, count: 4, types: { hexer: 1, breaker: 2, skitter: 3 }, near: 'hold', radius: 430 }],
      onStep(ctx) {
        if (once(ctx, 'last_of_it')) letDawn(ctx);
        if (!kept(ctx, 'void_weaver')) ctx.objective('void_weaver', { done: true }); // it was broken in the moment that it split
        dawnIsHere(ctx);
      },
    },

    lastWord('The whole pack', [
      line('traveler', 'And here is the bit I do not do for everybody. That is the pack it was all carried in.'),
      line('cinder', 'Three coats, a mortar, a relay and a thing you should not stand on. All yours.'),
      line('bramble', 'You may take them home. Nobody there will know what they are.'),
      line('prism', 'They will learn.'),
    ], ctx => {
      const { ember } = ctx;
      ctx.helpers.addFx(ctx.s, 'unity', ember.x, ember.y, 220, ctx.team);
      ctx.cutscene({ id: 't04_pack', at: 'rise', title: 'The Traveler\'s Pack', subtitle: 'It comes down on the boards between the cups, and it is heavier than it looked. Every buckle on it is a different country.', speaker: 'traveler', ttl: 6 });
    }),
  ],

  triggers: guttering(T04),

  hooks: {
    onStart(ctx) {
      strangers(ctx);
      standing(ctx);
      raise(ctx, 'turret', [[-1, 3], [3, 1]], 2);
      raise(ctx, 'frost', [[0, 3]], 2);
      raise(ctx, 'shield', [[1, 1]], 2);
      raise(ctx, 'mortar', [[-1, -2]]);
      ctx.vars.ice = byDistance(generateMap('glacier', ctx.s.mapSeed).ice, PLACES.rise).slice(0, 2).map(plain);
      ctx.s.coreSpawned = ctx.s.shrineSpawned = ctx.s.convoySpawned = true;
    },
    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      const { s } = ctx;
      if (phase.id === 'turrets') {
        const it = tyrant(ctx, 'leviathan', NORTH_ICE, IRON, T04);
        for (const t of it.turrets) t.hp *= TURRET[ctx.difficulty.id];
        ctx.cutscene({ id: 't04_leviathan', at: NORTH_ICE, title: 'The Iron Leviathan', subtitle: 'Plates, rivets, and two guns that look about on their own. It walks up out of the ice in the middle of the afternoon.', speaker: 'leviathan', ttl: 6 });
      }
      if (phase.id === 'pair_of_moons') {
        holdDawn(ctx);
        for (const h of ctx.heroes()) h.ult = Math.min(100, h.ult + 50);
      }
      if (phase.id === 'second_page') s.convoy = undefined;
    },
    onStep(ctx) {
      const { ice } = ctx.vars;
      hardWaves(ctx);
      pin(ctx, { west_ice: ice[0], east_ice: ice[1] });
      if (isDone(ctx, 'volley')) tell(ctx, T04, 'secondary_done');
    },
    onEvent(ctx, e) {
      tellers(ctx, e, T04);
      if (e.on === 'convoy' && e.team === ctx.team) ctx.objective('convoy', { cur: 1 });
    },
    directive(ctx, hero) {
      if (ctx.phase.id === 'ice') return toMarkers(ctx, hero);
      // It follows whoever it likes, round the whole island if they run. So nobody runs: they bring it to the guns at the seat.
      const beast = ctx.s.enemies.some(e => e.type === 'leviathan'), { x, y } = ctx.ember;
      return beast && hero.i % 5 !== COG ? { x, y, stopAt: 260 } : null;
    },
  },
};

/** While they stand it shrugs everything off. The tale is about somebody who worked that out. */
function gunsFirst(ctx) {
  const { clock } = ctx, it = kept(ctx, 'leviathan');
  if (clock > 5) tell(ctx, T04, 'phase_1');
  const broken = 2 - (it?.turrets.length ?? 0); // sim.js takes a broken one off its back
  if (it) it.hp = Math.max(it.hp, it.max * 0.75); // while they stand, nobody gets to the beast
  ctx.objective('turrets', { cur: broken });
  if (broken === 2 && clock <= FIRST_VOLLEY) ctx.objective('volley', { cur: 1 });
}

/** The small pair first, in step. Then the thing you do not look at, from behind where everybody is looking. */
function ironThenVoid(ctx) {
  const { clock, vars } = ctx;
  if (clock > 3 && once(ctx, 'march')) {
    twins(ctx, [{ x: 1640, y: 1330 }, { x: 1960, y: 1330 }], IN_STEP);
    ctx.say(line('traveler', 'Two moons, and under them two of the big ones, only small. They walk in step. Nobody likes that they walk in step.'));
  }
  if (clock > 14 && once(ctx, 'weaver')) {
    tyrant(ctx, 'void_weaver', BEHIND_IT, VOID, T04);
    ctx.cutscene({ id: 't04_weaver', at: BEHIND_IT, title: 'The Void Weaver', subtitle: 'It was there already. It is a hole with a thread through it, and it is sewing something shut.', speaker: 'void_weaver', ttl: 6 });
  }
  const it = kept(ctx, 'void_weaver');
  if (clock > 20 && (!it || it.beam)) tell(ctx, T04, 'phase_3');
  if (!vars.void_weaver || (it && !it.splitDone)) return;
  ctx.objective('split', { cur: 1 });
  tell(ctx, T04, 'weaver_split');
}

registerMissionPack([t01SunkenCauseway, t02CalderaVents, t03OvergrownTerraces, t04IronAndVoid]);
