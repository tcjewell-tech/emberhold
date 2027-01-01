// Act III, 262 D.: the Raid, the Matriarch and the Stakes. Days 6 to 14 of Wren Odell's vigil, and the last fire of Azure.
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
const heroOf = (ctx, k, team = ctx.team) => ctx.s.heroes[team * 5 + k];
const crewOf = (ctx, team) => ctx.s.heroes.filter(h => h.team === team && h.alive);
const works = (ctx, type, team = ctx.team) => ctx.s.structs.filter(st => st.team === team && !(st.ttl > 0) && (!type || st.type === type));

/** This hero fell on this very tick. A `down` event names only the team. */
const justFell = h => !h.alive && !h.out && h.respawn > sim.RESPAWN - 0.1;

/** A point, counted in cells from the middle of a hold. */
const spot = (hold, dx, dy) => ({ x: PLACES[hold].x + dx * CELL + CELL / 2, y: PLACES[hold].y + dy * CELL + CELL / 2 });

/** A marker to stand at. `kind` is for its painter only. */
const marker = (id, at, label, more) => ({ id, x: at.x, y: at.y, label, kind: 'stake', hold: 2.5, ...more });

const workAt = (ctx, hold, dx, dy) => sim.structAt(ctx.s, Math.floor(PLACES[hold].x / CELL) + dx, Math.floor(PLACES[hold].y / CELL) + dy);

/** Works that stand at once: [[dx, dy], ...] in cells from the hold. Cells in use are passed over. */
function raise(ctx, type, hold, cells, { team = ctx.team, tier = 1 } = {}) {
  const cx = Math.floor(PLACES[hold].x / CELL), cy = Math.floor(PLACES[hold].y / CELL);
  for (const [dx, dy] of cells) {
    const at = spot(hold, dx, dy);
    if (workAt(ctx, hold, dx, dy) || !sim.inArena(at.x, at.y, CELL / 2)) continue;
    const st = ctx.helpers.addStruct(ctx.s, type, team, cx + dx, cy + dy);
    fire(st, tier);
    ctx.helpers.addFx(ctx.s, 'fix', st.x, st.y, 30, team);
  }
}

/** Brass corners (tier 2) or red ones (tier 3), as an upgrade leaves them. Never takes a tier away. */
function fire(st, tier) {
  const mult = [0, 1, sim.TIER2, sim.TIER3], was = st.tier ?? 1;
  if (tier <= was) return;
  st.hp = st.max = st.max / mult[was] * mult[tier];
  st.tier = tier;
  if (st.by !== undefined) st.by = -1; // the mission's work now, even on a player's own piece
}

/** Bots share out the dark markers. The Engineer is left to build when `free` is true. */
function shareMarkers(ctx, hero, free = false) {
  const k = hero.i % 5, dark = (ctx.c.beacons ?? []).filter(b => !b.done);
  if (hero.team !== ctx.team || !dark.length) return undefined;
  if (free && k === COG) return null;
  const at = dark[k % dark.length];
  return { x: at.x, y: at.y, stopAt: 40, transit: true };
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

/** The chronicle passes over a night: a new morning, with its draft, its mended works and its wrecks. */
function nextMorning(ctx) {
  ctx.s.wave++;
  ctx.helpers.startDay(ctx.s);
}

/** A rival fire the chronicle still needs: tonight's Tide may bring it low, never put it out. */
function keepLit(ctx, team, share) {
  const { alive, ember } = ctx.s.teams[team];
  if (alive) ember.hp = Math.max(ember.hp, ember.max * share);
}

const burnt = (ctx, team, share) => { const { ember } = ctx.s.teams[team]; ember.hp = ember.max * share; };

/** No objectives: ends once everything has been said, so victory cuts no line off. It waits its turn to begin. */
const lastWord = (label, say) => ({
  id: 'last_word', label, objectives: [], emberSafe: true, checkpoint: false,
  onStep(ctx) { if (quiet(ctx) && once(ctx, 'last_word')) ctx.say(say); },
});

const LAMP = { x: 960, y: 2290 };         // the lamp stand on the seat's own terrace, on the side the Tide comes from
const SEED_BED = { x: 760, y: 2200 };     // the wall on the second terrace where the frost-kale was
const hearth = target => ({ id: 'hearth', kind: 'ember', label: `Keep the Ember above ${target}%`, target });
const falls = target => ({ id: 'falls', kind: 'deaths', label: `No more than ${target} falls`, target });
const holdUntilDawn = { id: 'dawn', kind: 'night', label: 'Hold until dawn', target: 1 };

/** The hold as five nights have left it. The gaps are for the Keeper to fill. */
function standingHold(ctx) {
  raise(ctx, 'turret', 'greenstep', [[2, -3], [2, 2]], { tier: 2 });
  raise(ctx, 'frost', 'greenstep', [[2, -4]], { tier: 2 });
  raise(ctx, 'shield', 'greenstep', [[1, 1]], { tier: 2 });
  raise(ctx, 'wall', 'greenstep', [[5, -2], [5, -1], [5, 1], [5, 2]]);
  raise(ctx, 'spikes', 'greenstep', [[6, 0], [3, -6], [3, 5]]);
}

// ---------------------------------------------------------------- c08_the_raid: Night 6 to Day 9

const C8 = voice('c08_the_raid');
const AMBER_WORKS = 6;     // what the raid has to pull down
const UNKEPT = { keeper: 1.6, veteran: 1.35, iron_vow: 1.1 }; // theirs were up all night with the iron band, and take more hurt for it
const HEARTH_CALL_AT = 75; // seconds on the hill before the call home comes, whatever is still standing
const AMBER_WALLS = [[-7, 3], [-6, 3], [-5, 4], [-4, 4], [-3, 5], [-7, 4], [-6, 4], [-5, 5], [-4, 5], [-3, 6]]; // two deep, towards the Greenstep
const AMBER_GUNS = [[-4, 2], [0, 4]];
const AMBER_TIER = { keeper: 1, veteran: 2, iron_vow: 3 };
const AZURE_AT_WALLS = [{ x: 1090, y: 2350 }, SEED_BED, { x: 1120, y: 2270 }]; // Anvil, Dart and Patch
const BEFORE_STORMFIRE = ['executioner', 'rapidbolt', 'swiftstep', 'pierce', 'vampiric', 'salvager']; // to fill the fourth to sixth hooks

// "Each piece gets one trick of its own up here."
const HEARTS = {
  heart_gun: { at: [2, -3], label: 'Turret', say: line('cog', 'Heart-fired! That\'s as far as anything goes. Corners like a coal, look. This one sees further.') },
  heart_wall: { at: [5, 1], label: 'Wall', say: line('cog', 'A Wall, raised that far, bites back at whatever bites it. One and a half times what it cost. I\'d pay it twice.') },
  heart_frost: { at: [2, -4], label: 'Frost Pylon', say: line('cog', 'The Pylon goes past brittle to something worse. Twice the hum. I may sleep now. I may not.') },
};

const c08TheRaid = {
  id: 'c08_the_raid',
  summary: 'Nights 6 to 8, and Day 9. Iron, brass, lightning, and four miles north to pull down somebody else\'s Walls.',
  wave: 5, // it opens on the sixth night and ends on the ninth afternoon
  rivals: [TEAM_AMBER, TEAM_AZURE],
  eclipse: { id: 'iron_tide', night: 6 },
  bonus: [
    hearth(40), falls(10),
    { id: 'rout', kind: 'rout', label: 'Put down 4 rival heroes', target: 4 },
    { id: 'coal', kind: 'manual', label: 'Dart chooses the Ember Kindling: for the fire, not for Dart', target: 1 },
  ],

  phases: [
    {
      id: 'band',
      label: 'Night 6: the iron band',
      begin: 'night',
      surges: { count: 2, every: 20 },
      objectives: [
        holdUntilDawn,
        { id: 'breakers', kind: 'kill', type: 'breaker', label: 'Break 8 Breakers', target: 8, optional: true },
      ],
      say: [
        ...C8('iron_tide'),
        line('patch', 'The night water has come up brown and heavy. Mend what is built before you mend me.'),
      ],
      waves: [{ at: 12, types: { breaker: 2 }, near: 'hold', radius: 430 }],
      hard: [{ at: 24, types: { breaker: 1, skitter: 5 }, near: 'hold', radius: 430 }],
    },

    // The seventh morning: the third fitting, and what each of them does with it.
    {
      id: 'heart',
      label: 'Red at the corners',
      clock: 'held',
      objectives: [
        { id: 'hearts', kind: 'beacon', label: 'Heart-fire three works with Cog', target: 3 },
        { id: 'proof', kind: 'kill', type: 'skitter', label: 'Let them try it: 10 Skitters', target: 10 },
      ],
      beacons: Object.entries(HEARTS).map(([id, w]) => marker(id, spot('greenstep', ...w.at), w.label, { hold: 3 })),
      say: [
        line('cog', 'Morning. Same post, same brass, a second time. Stand by it with me, it wants company while it takes.'),
        line('forge', 'The well came up yesterday, and we were too broken to contest it. The gold ran north.'),
      ],
      waves: [
        { at: 9, types: { skitter: 6 }, near: 'hold', radius: 420 },
        { at: 17, types: { skitter: 6 }, near: 'hold', radius: 420 },
      ],
      hard: [{ at: 21, types: { spitter: 4, breaker: 1 }, near: 'hold', radius: 420 }],
    },

    // The eighth: two things that belonged together, on one cord.
    {
      id: 'stormfire',
      label: 'Stormfire',
      clock: 'held',
      objectives: [
        { id: 'jumps', kind: 'manual', label: 'Let Dart\'s lightning jump 5 times', target: 5 },
        { id: 'stragglers', kind: 'kill', label: 'Clear the stragglers', target: 14 },
      ],
      say: [
        ...C8('stormfire'),
        line('patch', 'Some of the dead belonged together. So do their things. Together they make a third thing that neither of them was.'),
      ],
      waves: [
        { at: 4, types: { skitter: 6 }, near: 'hold', radius: 400 },
        { at: 12, types: { skitter: 5, spitter: 2 }, near: 'hold', radius: 400 },
        { at: 20, every: 9, types: { skitter: 5 }, near: 'hold', radius: 400, count: 3 },
      ],
      onStep: countJumps,
    },

    // The ninth: six hooks full. The fire can only deepen what is there, or ask for something itself.
    {
      id: 'note',
      label: 'One long note, rising',
      clock: 'held',
      call: 'raid',
      objectives: [
        { id: 'chosen', kind: 'manual', label: 'Everyone takes what the fire holds out', target: 5 },
        { id: 'raid_call', kind: 'horn', call: 'raid', label: 'Sound the Raid', target: 1, optional: true },
      ],
      say: [
        line('dart', 'Six hooks. That is all a remembered body has got. Past six it only offers to deepen what is there. Or that. A small coal.'),
        line('tamsin', 'We do not go north to kill a fire. We go to break Walls, so there is less in the Tide\'s way tonight.'),
        line('wren', 'I feel sick.'),
        line('tamsin', 'Good. Stay sick. The Keepers who stop feeling sick are the ones I do not sleep near.'),
      ],
      onStep: takeWhatIsOffered,
    },

    {
      id: 'raid',
      label: 'Brazier Rise',
      clock: 'held',
      call: 'raid',
      objectives: [
        { id: 'pull', kind: 'manual', label: `Pull down ${AMBER_WORKS} of Amber's works`, target: AMBER_WORKS },
        { id: 'rim', kind: 'manual', label: 'Get near enough to see the top of the rise', target: 1 },
        { id: 'breach', kind: 'manual', label: 'Take a tenth of their Ember', target: 10, optional: true },
      ],
      say: C8('start'),
      onStep: onTheirHill,
    },

    // Azure has been counting. Three of them, working without any fuss.
    {
      id: 'counter',
      label: 'Two short',
      clock: 'held',
      call: 'hearth',
      objectives: [
        { id: 'home', kind: 'manual', label: 'Get three home to the Greenstep', target: 3 },
        { id: 'drive', kind: 'manual', label: 'Stand on your own Walls until Azure goes', target: 10 },
      ],
      say: C8('ember_low'),
      onStep: azureAtTheWalls,
    },

    {
      id: 'aye',
      label: 'An hour of light left',
      clock: 'held',
      objectives: [
        { id: 'gather', kind: 'hold', label: 'Gather at the hearth', target: 6, at: 'greenstep', r: 230 },
        { id: 'hear', kind: 'manual', label: 'Give Lir the message', target: 6 },
      ],
      onStep: ctx => hearOut(ctx),
      say: [
        line('wren', 'Dessa Cael says the Foundries lost a hall. Fourteen hundred moved into full halls. She said to tell you.'),
        line('narrator', 'Lir takes it without a word.'),
        line('wren', 'And Azure? They could have had the fire. They walked away from it.'),
        line('tamsin', 'They do not want any fire out. They want every fire too weak to leave. It is a sane thing to want.'),
        line('wren', 'What do we want?'),
        line('tamsin', 'We want it to grow. We always cut the seat big. Every vigil. In case this is the one.'),
      ],
    },

    lastWord('What is the moon tonight?', [
      line('narrator', 'Seven Keepers round one hearth, looking at a sun with an hour still in it. The Almanac lies open. Tamsin stops a finger on one line.'),
      line('tamsin', 'The ember band. The one that only got one word.'),
    ]),
  ],

  hooks: {
    onStart(ctx) {
      standingHold(ctx);
      burnt(ctx, ctx.team, 0.72); // "the roughness that has not gone out of its voice since the fifth night"
      burnt(ctx, TEAM_AMBER, 0.8);
      burnt(ctx, TEAM_AZURE, 0.6);
    },

    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      const { s, vars, helpers } = ctx, dart = heroOf(ctx, DART);
      if (phase.id === 'heart') {
        s.shrineSpawned = s.coreSpawned = true; // the gold ran north, and nobody here went to look
        raise(ctx, 'turret', 'greenstep', [HEARTS.heart_gun.at]);
        raise(ctx, 'wall', 'greenstep', [HEARTS.heart_wall.at]);
        raise(ctx, 'frost', 'greenstep', [HEARTS.heart_frost.at]);
      }
      if (phase.id === 'stormfire') {
        for (const id of ['hollowpoint', 'arc_coil']) ctx.relic(id, dart);
        for (const id of BEFORE_STORMFIRE) if (dart.relics.length < 6) ctx.relic(id, dart);
        helpers.addFx(s, 'relic', dart.x, dart.y, 60, ctx.team, dart.i);
        nextMorning(ctx);
        s.shrineSpawned = s.coreSpawned = true;
        dart.draft = undefined; // the rod is what the fire holds out to Dart today
        vars.fxSeen = s.nextId;
      }
      if (phase.id === 'note') {
        nextMorning(ctx);
        s.shrineSpawned = s.coreSpawned = true;
        if (dart.alive && !dart.draft) helpers.dealDraft(s, dart);
      }
      if (phase.id === 'raid') {
        const tier = AMBER_TIER[ctx.difficulty.id];
        raise(ctx, 'wall', 'rise', AMBER_WALLS, { team: TEAM_AMBER, tier: Math.min(2, tier) });
        raise(ctx, 'turret', 'rise', AMBER_GUNS, { team: TEAM_AMBER, tier });
        s.teams[TEAM_AMBER].scrap = Math.min(s.teams[TEAM_AMBER].scrap, 60);
        vars.amberWorks = works(ctx, null, TEAM_AMBER).map(st => st.id);
        vars.amberEmber = s.teams[TEAM_AMBER].ember.hp;
        for (const h of s.heroes) if (h.team === TEAM_AMBER) h.damageTakenMult = UNKEPT[ctx.difficulty.id];
      }
      if (phase.id === 'counter') {
        AZURE_AT_WALLS.forEach((at, k) => {
          const h = heroOf(ctx, k, TEAM_AZURE);
          if (!h.alive) helpers.revive(s, h, true);
          Object.assign(h, at, { hp: h.max, shield: h.shieldMax });
        });
        for (const st of near(works(ctx), AZURE_AT_WALLS[0], 200)) st.hp *= 0.5; // taken apart the way a mason would
        const gun = workAt(ctx, 'greenstep', ...HEARTS.heart_gun.at);
        if (gun) gun.hp = Math.min(gun.hp, gun.max * 0.25); // one red corner left
      }
    },

    onStep(ctx) {
      hardWaves(ctx);
      keepLit(ctx, TEAM_AMBER, 0.25);
      keepLit(ctx, TEAM_AZURE, 0.25);
    },

    onEvent(ctx, e) {
      const heart = e.on === 'beacon' && HEARTS[e.id], st = heart && workAt(ctx, 'greenstep', ...heart.at);
      if (heart) {
        if (st?.team === ctx.team) {
          fire(st, 3);
          ctx.helpers.addFx(ctx.s, 'fix', st.x, st.y, 60, ctx.team);
        }
        ctx.say(heart.say);
      }
      if (e.on === 'down' && e.team === ctx.team && ctx.phase.id === 'raid') tell(ctx, C8, 'hero_down');
      if (e.on === 'horn' && e.call === 'raid' && once(ctx, 'question')) ctx.say(line('narrator', 'The horn-call goes up across the Slagfields like a question.'));
    },

    directive(ctx, hero) {
      const { phase } = ctx, k = hero.i % 5;
      if (hero.team === ctx.team) {
        switch (phase.id) {
          case 'heart': return shareMarkers(ctx, hero, true);
          case 'stormfire': return k === COG ? null : { ...LAMP, stopAt: 120, transit: false };
          case 'raid': return raider(ctx, hero);
          case 'counter': return { x: AZURE_AT_WALLS[0].x - 90, y: AZURE_AT_WALLS[0].y - 40 + 25 * k, stopAt: 90, transit: gap(hero, PLACES.greenstep) > 700 };
          default: return undefined;
        }
      }
      if (ctx.s.phase === 'night') return null;
      if (hero.team === TEAM_AZURE && phase.id === 'counter' && k <= PATCH && !ctx.vars.finished) return { ...AZURE_AT_WALLS[k], stopAt: 12, transit: true };
      // Three come out to meet us. The other two are on the far side of the fire with their hands full of bricks.
      if (hero.team === TEAM_AMBER && phase.id === 'raid') return k <= PATCH ? { x: PLACES.rise.x - 150, y: PLACES.rise.y + 170, stopAt: 200, transit: false } : { x: PLACES.rise.x + 190, y: PLACES.rise.y - 130, stopAt: 60, transit: true };
      const own = PLACES[hero.team === TEAM_AMBER ? 'rise' : 'point']; // everyone else is busy putting Walls back
      return { x: own.x, y: own.y, stopAt: 160, transit: !!ctx.vars.finished };
    },
  },
};

/** Our own on their hill: at whatever of theirs is nearest, then up to where the top can be seen. Public state only. */
function raider(ctx, hero) {
  const { rise } = PLACES;
  if (gap(hero, rise) > 1000) return { x: rise.x - 330, y: rise.y + 330, stopAt: 60, transit: true };
  if (isDone(ctx, 'pull')) return { x: rise.x - 200, y: rise.y + 200, stopAt: 60, transit: true };
  const next = ctx.helpers?.nearest(works(ctx, null, TEAM_AMBER), hero.x, hero.y, Infinity, st => st.type !== 'spikes');
  return next ? { x: next.x, y: next.y, stopAt: hero.i % 5 === ANVIL ? 90 : 230, transit: false } : { call: 'raid' };
}

/** Every hit of the rod leaves a white mark on the ground. */
function countJumps(ctx) {
  const { s, vars, clock } = ctx;
  for (const f of s.fx) {
    if (f.kind !== 'arc' || f.team !== ctx.team || f.id < vars.fxSeen) continue;
    vars.fxSeen = f.id + 1;
    advance(ctx, 'jumps');
  }
  if (clock > 60) ctx.objective('jumps', { done: true });
}

/** Nobody goes north with the fire still holding something out to them, unless they keep it waiting. */
function takeWhatIsOffered(ctx) {
  const { s, vars, clock } = ctx, dart = heroOf(ctx, DART);
  // The coal is the one choice with this effect. What the Ember gains does not tell it: a full one gains nothing.
  if (vars.mastery && s.fx.some(f => f.kind === 'heal' && f.owner === dart.i) && once(ctx, 'coal')) {
    ctx.objective('coal', { cur: 1 });
    ctx.say(line('dart', 'The kindling. For it. Not for me.'));
  }
  vars.mastery = !!dart.draft?.mastery;
  if (quiet(ctx) || clock > 30) ctx.objective('chosen', clock > 45 ? { done: true } : { cur: ctx.s.heroes.filter(h => h.team === ctx.team && !h.draft).length });
}

/** The raid, in the order the chapter has it. The call home comes in the end whatever is still standing. */
function onTheirHill(ctx) {
  const { s, vars, clock } = ctx, { rise } = PLACES, ours = ctx.heroes(), them = heroOf(ctx, DART, TEAM_AMBER), dart = heroOf(ctx, DART);
  const standing = works(ctx, null, TEAM_AMBER).map(st => st.id), there = near(ours, rise, 640).length > 0;
  const fell = vars.amberWorks.filter(id => !standing.includes(id)).length;
  vars.amberWorks = standing; // what their Engineer puts back up counts again when it comes down again
  if (fell) advance(ctx, 'pull', fell);
  ctx.objective('breach', { cur: Math.max(0, Math.min(10, 100 * (vars.amberEmber - s.teams[TEAM_AMBER].ember.hp) / s.teams[TEAM_AMBER].ember.max)) });

  if (them.alive && near(ours, them, 520).length || there) tell(ctx, C8, 'phase_1');
  if (vars.once?.say_phase_1 && there && (gap(dart, them) < 420 || clock > 22)) tell(ctx, C8, 'phase_2');
  if (justFell(them)) tell(ctx, C8, 'first_blood');
  if (isDone(ctx, 'pull')) tell(ctx, C8, 'secondary_done');
  if ((near(ours, rise, 470).length || clock > HEARTH_CALL_AT) && quiet(ctx) && once(ctx, 'dessa')) {
    ctx.cutscene({ id: 'c08_dessa', at: 'rise', title: 'Dessa Cael', subtitle: 'Soot to the elbows, a horn at her hip. Nobody has ever shot a Keeper.', speaker: 'dessa', ttl: 6 });
    tell(ctx, C8, 'phase_3');
    ctx.objective('rim', { cur: 1 });
  }
  if (clock > HEARTH_CALL_AT) ctx.objective('pull', { done: true });
}

/** They take the hold apart until there are people on it again. Then they stop, because that is all they came for. */
function azureAtTheWalls(ctx) {
  const { s, vars, clock, dt } = ctx, home = near(ctx.heroes(), ctx.ember, 560), three = crewOf(ctx, TEAM_AZURE).filter(h => h.i % 5 <= PATCH);
  if (vars.finished) return;
  // They work without any fuss: guns may wear them down, but nothing moves them before they have done what they came for.
  for (const h of three) Object.assign(h, AZURE_AT_WALLS[h.i % 5], { hp: Math.max(h.hp, h.max * 0.4) });
  if (!isDone(ctx, 'home')) ctx.objective('home', clock > 60 ? { done: true } : { cur: home.length });
  if (home.length && (quiet(ctx) || clock > 25)) advance(ctx, 'drive', dt * Math.min(2, home.length / 2));
  if (clock > 60) ctx.objective('drive', { done: true });
  if (!isDone(ctx, 'drive')) return;
  vars.finished = true;
  tell(ctx, C8, 'boss_arrival');
  for (const h of three) ctx.helpers.addFx(s, 'ring', h.x, h.y, 40, TEAM_AZURE);
}

// ---------------------------------------------------------------- c09_matriarch: Night 9 to the eleventh morning

const C9 = voice('c09_matriarch');
const SOUTH = { x: 1010, y: 2700 }; // the south terrace, where she comes up long and low
const CHAIN = 2;                    // bodies that go off together before it counts as a pack unzipped
const SEAM_EVERY = 2;               // as long as it takes the Azure Dart to be sure
const TERRACES = 0.3;               // the share of her that is left when the lamp goes out in the south-east
const HER_BULK = { keeper: 2, veteran: 1.4, iron_vow: 1 }; // she has to live long enough to be opened by two of them
const LEFT_BEHIND = { keeper: 4, veteran: 7, iron_vow: 10 };   // what the Tide at the Point turns round and sends here

const C9_WORKS = {
  red_east: [[6, -1], [6, 0], [6, 1]],
  red_south: [[2, 6], [3, 5], [4, 5]],
};

const c09Matriarch = {
  id: 'c09_matriarch',
  summary: 'Nights 9 and 10. They burst, she does not come alone, and somebody in blue comes to help.',
  wave: 8,
  dayLength: 90,
  eclipse: { id: 'volatile', night: 9 },
  bonus: [
    hearth(40), falls(10),
    { id: 'brood', kind: 'kill', type: 'skitter', label: 'Break 40 of the brood', target: 40 },
    { id: 'unzip', kind: 'manual', label: `Unzip 3 packs: ${CHAIN} bodies in one breath`, target: 3 },
  ],

  phases: [
    {
      id: 'one_word',
      label: 'Night 9: they burst',
      begin: 'night',
      surges: { count: 2, every: 20 },
      objectives: [
        holdUntilDawn,
        { id: 'arm', kind: 'manual', label: 'Set off a chain at arm\'s length', target: 1, optional: true },
      ],
      say: [
        line('cog', 'They burst! That is the word. That is the one word the Keeper had time for!'),
        ...C9('start'),
      ],
      triggers: [{ on: 'time', at: 24, say: line('patch', 'It looks as if they will clear themselves. They will not. You get the chain, but you still have to start it.') }],
      hard: [{ at: 14, every: 15, count: 2, types: { skitter: 7 }, near: 'hold', radius: 430 }],
      vow: [{ at: 26, types: { breaker: 2 }, near: 'hold', radius: 430 }],
    },

    {
      id: 'tenth',
      label: 'She does not come alone',
      clock: 'held',
      objectives: [
        { id: 'red', kind: 'beacon', label: 'Raise the Spikes red on both sides', target: 2 },
        { id: 'works', kind: 'build', label: 'Have 16 works standing', target: 16 },
        { id: 'hear', kind: 'manual', label: 'Read the sheet with Lir', target: 5 },
      ],
      onStep: ctx => hearOut(ctx),
      beacons: [
        marker('red_east', spot('greenstep', 5, 0), 'East Spikes', { hold: 3 }),
        marker('red_south', spot('greenstep', 3, 4), 'South Spikes', { hold: 3 }),
      ],
      say: [
        line('tamsin', 'Amber is still there. Lower, but there. Cael spends fire like water, and always has just enough left.'),
        line('tamsin', 'Night ten. She does not come alone. She is never alone again after the first breath.'),
        line('patch', 'Kill what hatches before you kill her, or I will be busy all night.'),
        line('tamsin', 'Sit down, Wren.'),
        line('wren', 'You have never called me that before.'),
      ],
    },

    {
      id: 'tap',
      label: 'Night 10: the Hive Matriarch',
      begin: 'night',
      objectives: [
        { id: 'hatch', kind: 'kill', type: 'skitter', label: 'Put down 20 Skitters', target: 20 },
        { id: 'opened', kind: 'manual', label: 'See her open twice', target: 2 },
      ],
      say: line('tamsin', 'One for every fire still burning. Look south-east. The blue lamp has been fluttering for five nights.'),
      hard: [{ at: 16, types: { skitter: 6, spitter: 2 }, near: SOUTH, radius: 150 }],
    },

    // Two Darts on one terrace, for as long as there is a fire for the second one to run home to.
    {
      id: 'blue_rim',
      label: 'A blue rim on the seed-bed wall',
      objectives: [{ id: 'seam', kind: 'manual', label: 'Open her with two Darts, down to a third', target: 1 }],
      say: C9('phase_2'),
      hard: [{ at: 12, every: 16, count: 2, types: { skitter: 5, spitter: 2 }, near: 'hold', radius: 430 }],
      vow: [{ at: 22, types: { breaker: 2 }, near: 'hold', radius: 430 }],
      onStep: twoDarts,
    },

    {
      id: 'alone',
      label: 'Nobody else to shoot into the seam',
      objectives: [
        { id: 'tyrant', kind: 'manual', label: 'Break the Hive Matriarch', target: 1 },
        holdUntilDawn,
      ],
      onStep: dawnIsHere,
    },

    lastWord('One brass round, standing on its end', [
      line('wren', 'What happens to it? To their third?'),
      line('tamsin', 'It banks. It sits dark in its seat until the Reckoning. Their Five are out, and their Keepers can only watch.'),
      line('wren', 'She knew. And she came here and shot at our Tyrant.'),
      line('tamsin', 'Azure does not want any fire out. I told you. You thought I was describing a strategy.'),
      line('narrator', 'Six people are walking over the Slagfields with no rim of light, and a lamp on a pole, lit, in broad day. The glass is blue.'),
      line('tamsin', 'Truce lamp. Put water on. That will be Corin Marrow, and he takes it black.'),
    ]),
  ],

  triggers: [{ on: 'ember', at: 45, say: C9('ember_low') }],

  hooks: {
    onStart(ctx) {
      standingHold(ctx);
      raise(ctx, 'wall', 'greenstep', [[-3, -4], [-2, -4], [-1, -4]]); // the seed-bed wall
      burnt(ctx, ctx.team, 0.8);
      burnt(ctx, TEAM_AZURE, 0.35); // "hardly more than the glow of a pipe"
      const dart = heroOf(ctx, DART);
      for (const id of ['hollowpoint', 'arc_coil']) ctx.relic(id, dart);
      ctx.vars.fxSeen = ctx.s.nextId;
    },

    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      const { s, helpers } = ctx;
      if (phase.id === 'tenth') s.coreSpawned = s.shrineSpawned = true; // Amber takes the well. Nobody has the heart to argue
      if (phase.id === 'blue_rim') {
        const venn = heroOf(ctx, DART, TEAM_AZURE);
        if (!venn.alive) helpers.revive(s, venn, true);
        Object.assign(venn, SEED_BED, { hp: venn.max, godmode: true });
        ctx.cutscene({ id: 'c09_blue_rim', at: SEED_BED, title: 'The wrong hill', subtitle: 'One knee down on the seed-bed wall, the rifle resting on the slag, perfectly still. The round goes over the Walls and into the open seam.', speaker: 'azure_dart', ttl: 6 });
      }
    },

    onStep(ctx) {
      const { s, vars } = ctx;
      hardWaves(ctx);
      if (!vars.fallen) keepLit(ctx, TEAM_AZURE, 0.12);
      chains(ctx);
      for (const f of s.fx) {
        if (f.kind !== 'arc' || f.team !== ctx.team || f.id < vars.fxSeen) continue;
        vars.fxSeen = f.id + 1;
        vars.jumps = (vars.jumps ?? 0) + 1;
      }
      if (vars.jumps >= 2 && s.wave === 10) tell(ctx, C9, 'secondary_done');
      const her = matriarch(ctx);
      if (!her) return;
      if (her.brood > (vars.brood ?? Infinity)) { // the count has gone back up: she has just opened
        advance(ctx, 'opened');
        tell(ctx, C9, 'phase_1');
      }
      vars.brood = her.brood;
      if (!vars.fallen) her.hp = Math.max(her.hp, her.max * TERRACES); // coming apart at the seams, but not yet
      else if (gap(her, ctx.ember) < 260) tell(ctx, C9, 'ember_low');
    },

    onEvent(ctx, e) {
      const { s, vars } = ctx, ours = e.team === ctx.team, red = e.on === 'beacon' && C9_WORKS[e.id];
      if (red) {
        raise(ctx, 'spikes', 'greenstep', red, { tier: 3 });
        for (const [dx, dy] of red) { // and whatever Cog had there already
          const st = workAt(ctx, 'greenstep', dx, dy);
          if (st?.team === ctx.team) fire(st, 3);
        }
      }
      if (e.on === 'spawn' && e.type === 'matriarch' && ours) {
        const her = s.enemies.find(o => o.id === e.id), more = HER_BULK[ctx.difficulty.id];
        Object.assign(her, SOUTH, { hp: her.hp * more, max: her.max * more });
        vars.her = e.id;
        ctx.cutscene({ id: 'c09_matriarch', at: SOUTH, title: 'The Hive Matriarch', subtitle: 'A long low back along the south terrace. The first thing she does is open.', speaker: 'matriarch', ttl: 6 });
        tell(ctx, C9, 'boss_arrival');
      }
      if (e.on === 'kill' && e.type === 'matriarch' && vars.her && !matriarch(ctx)) ctx.objective('tyrant', { cur: 1 });
      if (e.on === 'down' && ours) tell(ctx, C9, 'hero_down');
    },

    directive(ctx, hero) {
      const k = hero.i % 5;
      if (hero.team === TEAM_AZURE) return ctx.phase.id === 'blue_rim' && k === DART ? { ...SEED_BED, stopAt: 6, transit: true } : null;
      if (ctx.phase.id === 'tenth') return shareMarkers(ctx, hero, true) ?? null;
      return undefined;
    },
  },
};

/** Our own, by name: every fire still burning has one tonight. */
const matriarch = ctx => ctx.s.enemies.find(e => e.id === ctx.vars.her && !e.dead);

/** Several bodies in one breath is a chain; near enough to smoke the plate, and Anvil has something to say about it. */
function chains(ctx) {
  const { s, vars, rt } = ctx, n = rt.events.filter(e => e.on === 'kill').length, anvil = heroOf(ctx, ANVIL);
  if (s.eclipse !== 'volatile') return;
  if (n >= CHAIN) {
    advance(ctx, 'arm');
    advance(ctx, 'unzip');
  }
  if (n && s.fx.some(f => f.kind === 'blast' && gap(f, anvil) < f.r + 60) && anvil.alive && ctx.clock > 6) vars.smoke = (vars.smoke ?? 0) + 1;
  if (vars.smoke >= 2) tell(ctx, C9, 'first_blood');
}

/** The rifle speaks each time she is sure. Then there is no thread, because there is nowhere for it to run to. */
function twoDarts(ctx) {
  const { s, vars, clock, helpers } = ctx, her = matriarch(ctx), venn = heroOf(ctx, DART, TEAM_AZURE);
  if (clock > 8) tell(ctx, C9, 'phase_3');
  if (her && clock > (vars.shot ?? 1)) {
    vars.shot = clock + SEAM_EVERY;
    venn.aim = Math.atan2(her.y - venn.y, her.x - venn.x);
    helpers.addFx(s, 'pop', her.x, her.y, 26, TEAM_AZURE);
    helpers.hurtEnemy(s, her, her.max * 0.012, TEAM_AZURE, venn.i);
    for (const e of near(s.enemies.filter(o => o.type === 'skitter' && !o.dead), her, 95)) helpers.hurtEnemy(s, e, e.max, TEAM_AZURE, venn.i); // they fall out in pieces
  }
  const low = !her || her.hp <= her.max * (TERRACES + 0.02);
  const spent = ctx.ember.hp < ctx.ember.max * 0.45 && clock > 6; // no story is worth holding her at the glass for
  if (vars.fallen || !((low && clock > 20 && quiet(ctx)) || spent || clock > 45)) return;
  vars.fallen = true;
  venn.godmode = undefined;
  helpers.hurtEmber(s, TEAM_AZURE, Infinity, -1, -1);
  // Their Tyrant sits down on what it came for. A little of the rest turns round.
  let left = LEFT_BEHIND[ctx.difficulty.id];
  s.spawn = s.spawn.filter(sp => sp.team !== TEAM_AZURE);
  s.enemies = s.enemies.filter(e => e.team !== TEAM_AZURE || (e.type === 'skitter' && left-- > 0));
  ctx.objective('seam', { cur: 1 });
  ctx.cutscene({ id: 'c09_azure_fall', at: 'point', title: 'There is no lamp', subtitle: 'The blue rim thins, the way breath thins on cold glass. A round falls from where fingers were, and rings on the wall.', speaker: 'azure_dart', ttl: 7 });
  tell(ctx, C9, 'phase_3');
  tell(ctx, C9, 'azure_fall');
}

// ---------------------------------------------------------------- c10_the_stakes: Day 11 to Night 14

const C10 = voice('c10_the_stakes');
const VOWS = {
  kindled: { n: 1, name: 'Kindled' },
  cinder_tide: { n: 2, name: 'Cinder Tide' },
  eclipse_rising: { n: 3, name: 'Eclipse Rising' },
};
const CINDER_DAY = 40;    // seconds of light once Cinder Tide is driven
const BREATH_ALONE = 4;   // seconds with one body at the hearth, and nobody else near, before it stops
const BREATH_HELD = 5;
const HOLES = [{ x: 780, y: 2290 }, { x: 930, y: 2400 }, { x: 790, y: 2450 }]; // three of the five round the seat

const c10TheStakes = {
  id: 'c10_the_stakes',
  summary: 'Nights 11 to 14. Corin Marrow comes with six chairs, a truce lamp and a story about a Citadel.',
  bonus: [
    hearth(35), falls(12),
    { id: 'raise', kind: 'upgrade', label: 'Have 3 raised works', target: 3 },
    { id: 'vows', kind: 'manual', label: 'Drive all three stakes', target: 3 },
  ],

  phases: [
    {
      id: 'truce',
      label: 'Five empty holes',
      clock: 'held',
      objectives: [
        { id: 'hear', kind: 'manual', label: 'Hear Corin Marrow out', target: 5 },
        { id: 'works', kind: 'build', label: 'Have 14 works standing', target: 14 },
      ],
      onStep: ctx => hearOut(ctx),
      say: [
        line('corin', 'No stakes. Tamsin Lir, you have gone soft.'),
        line('tamsin', 'I had a Spark landing.'),
        line('corin', 'Each is a vow, and each vow asks the island for something worse. The first is Kindled. It brings the Crowned.'),
        line('wren', 'But why? It is hard enough.'),
        line('corin', 'We sit and watch people who cannot die do our fighting. It is the only way some of us have to put anything of our own on the table.'),
      ],
    },

    {
      id: 'iron',
      label: 'Iron in the seat',
      clock: 'held',
      checkpoint: false,
      objectives: [{ id: 'first', kind: 'beacon', label: 'Drive the first stake: Kindled', target: 1 }],
      beacons: [marker('kindled', HOLES[0], 'Kindled', { r: 60, hold: 3 })],
      say: [
        line('wren', 'Can anyone drive them?'),
        line('corin', 'The first is free. The rest you earn, each one on top of the last.'),
      ],
    },

    {
      id: 'kindled',
      label: 'Night 11: Kindled',
      begin: 'night',
      surges: { count: 3, every: 15 },
      objectives: [holdUntilDawn, { id: 'crowned', kind: 'kill', elite: true, label: 'Break 3 Crowned', target: 3 }],
      say: line('cog', 'One more crown in every rising! And we drove it in OURSELVES. I would like that in the book as well.'),
      waves: [
        { at: 10, types: { spitter: 1 }, near: 'hold', radius: 430, elite: 'frenzied' },
        { at: 18, types: { breaker: 1 }, near: 'hold', radius: 430, elite: 'plated' },
        { at: 27, types: { skitter: 3 }, near: 'hold', radius: 430, elite: 'frost' },
      ],
      hard: [{ at: 12, every: 12, count: 3, types: { skitter: 6, spitter: 3 }, near: 'hold', radius: 430 }],
      vow: [{ at: 20, every: 14, count: 2, types: { breaker: 2 }, near: 'hold', radius: 430 }],
    },

    // The second vow bites at once: the day it is driven on is already shorter.
    {
      id: 'cinder',
      label: 'Day 12: a short one',
      objectives: [
        { id: 'stakes', kind: 'beacon', label: 'Drive Cinder Tide and Eclipse Rising', target: 2, orElse: 'dusk' },
        { id: 'mend', kind: 'build', label: 'Have 16 works standing by dusk', target: 16, orElse: 'dusk' },
      ],
      beacons: [
        marker('cinder_tide', HOLES[1], 'Cinder Tide', { r: 60, hold: 3 }),
        marker('eclipse_rising', HOLES[2], 'Eclipse Rising', { r: 60, hold: 3 }),
      ],
      say: line('corin', 'The second is Cinder Tide. Short days, and dawn mends by half. The third brings the moons early. You need not. That is the point of it.'),
    },

    {
      id: 'ash',
      label: 'Night 12: ash out of a clear sky',
      begin: 'night',
      surges: { count: 3, every: 17 },
      objectives: [holdUntilDawn],
      say: C10('start'),
      waves: [
        { at: 14, every: 10, count: 4, types: { breaker: 3, skitter: 6, spitter: 3 }, near: 'hold', radius: 380 },
        { at: 34, types: { breaker: 1 }, near: 'hold', radius: 420, elite: 'plated' },
      ],
      hard: [{ at: 16, every: 13, count: 3, types: { skitter: 6, spitter: 3 }, near: 'hold', radius: 430 }],
      vow: [{ at: 24, every: 14, count: 2, types: { breaker: 2 }, near: 'hold', radius: 430, elite: 'frenzied' }],
      onStep: ashNight,
    },

    // The fourteenth day. Whoever is youngest at the fire that wins.
    {
      id: 'box',
      label: 'The box under the hearth-seat',
      clock: 'held',
      objectives: [
        { id: 'lid', kind: 'hold', label: 'Look under the hearth-seat', target: 4, at: 'greenstep', r: 150 },
        { id: 'hear', kind: 'manual', label: 'Sit with Lir', target: 5 },
        { id: 'ready', kind: 'build', label: 'Have 16 works standing', target: 16 },
      ],
      onStep: ctx => hearOut(ctx),
      say: [
        line('narrator', 'A flat case of black wood, long as an arm, the rope handle worn pale. She knows what is in it before she opens it.'),
        line('tamsin', 'Every hold has it. All three boxes have the same hammer in them. Do not ask me how.'),
        line('tamsin', 'If ours is the last fire, by noon somebody does what Maren Holt did. The youngest Keeper at it. You know that.'),
        line('wren', 'What if I can\'t?'),
        line('tamsin', 'Then I will, and you will hold the tongs. Your grandmother did it for me. The first blow does nothing. It gives you time.'),
      ],
      triggers: [{ on: 'time', at: 0.5, cutscene: { id: 'c10_hammer', at: 'greenstep', title: 'The same hammer', subtitle: 'Three pounds or so, the head dark, the handle darker where a hand has gone round it. It cannot be here and at the well. It is.', speaker: 'wren', ttl: 6 } }],
    },

    // Every vow at once: more crowns, half-mended works, and a moon that had no business coming.
    {
      id: 'vow',
      label: 'Night 14: all of it at once',
      begin: 'night',
      surges: { count: 3, every: 16 },
      objectives: [
        holdUntilDawn,
        { id: 'resolve', kind: 'kill', elite: true, label: 'Break 4 Crowned', target: 4 },
        { id: 'breath', kind: 'manual', label: 'One alone at the hearth: hold its breath', target: BREATH_ALONE, optional: true },
      ],
      waves: [
        { at: 9, types: { breaker: 1, skitter: 4 }, near: 'hold', radius: 430, elite: 'plated' },
        { at: 20, every: 9, count: 5, types: { breaker: 4, skitter: 6, spitter: 3 }, near: 'hold', radius: 380 },
        { at: 31, types: { spitter: 2 }, near: 'hold', radius: 430, elite: 'frenzied' },
      ],
      hard: [{ at: 14, every: 14, count: 3, types: { skitter: 7, spitter: 3 }, near: 'hold', radius: 430 }],
      vow: [{ at: 28, every: 12, count: 2, types: { breaker: 1, skitter: 3 }, near: 'hold', radius: 430, elite: 'frost' }],
      onStep: holdItsBreath,
    },

    lastWord('Two lamps left', [
      line('wren', 'My page in the big book. There are six lines on it now.'),
      line('tamsin', 'Tonight is the fifteenth night. The third Tyrant, and the red moon again. Both. One of us will not see the sixteenth morning.'),
      line('wren', 'What is the third Tyrant?'),
      line('tamsin', 'The only thing out there with a mind. Get some sleep.'),
    ]),
  ],

  triggers: [
    { on: 'down', side: 'own', say: C10('hero_down') },
    { on: 'ember', at: 35, say: C10('ember_low') },
  ],

  hooks: {
    onStart(ctx) {
      standingHold(ctx);
      burnt(ctx, ctx.team, 0.85);
    },

    onPhase(ctx, { phase, entering }) {
      if (!entering) return;
      if (phase.id === 'cinder') ctx.s.shrineSpawned = true;
      if (phase.id === 'box') { // the thirteenth night was a night like another, and nobody wrote it down
        nextMorning(ctx);
        ctx.s.coreSpawned = ctx.s.shrineSpawned = true;
      }
    },

    onStep: hardWaves,

    onEvent(ctx, e) {
      const { s } = ctx;
      if (e.on === 'beacon' && VOWS[e.id]) driveStake(ctx, e.id);
      if (e.on === 'dusk' && s.wave === 14 && s.stake >= VOWS.eclipse_rising.n) {
        s.eclipse = 'iron_tide';
        ctx.say(line('corin', 'Eclipse Rising. There is your moon, early, as you asked. Iron, by the colour of the water.'));
      }
      if (e.on === 'spawn' && e.type === 'breaker' && e.elite === 'plated' && ctx.phase.id === 'ash') tell(ctx, C10, 'boss_arrival');
      if (e.on === 'kill' && s.eclipse === 'ash_storm' && ctx.clock > 8) tell(ctx, C10, 'first_blood');
    },

    directive(ctx, hero) {
      if (hero.team !== ctx.team) return null;
      if (ctx.phase.id === 'iron' || ctx.phase.id === 'cinder') return shareMarkers(ctx, hero) ?? null;
      return undefined;
    },
  },
};

/** Iron in the seat. It holds till the vigil ends, and it is on top of every one under it. */
function driveStake(ctx, id) {
  const { s } = ctx, { n, name } = VOWS[id];
  s.stake = Math.max(s.stake, n);
  if (id === 'cinder_tide') {
    s.dayLength = Math.min(s.dayLength, CINDER_DAY);
    s.timer = Math.min(s.timer, CINDER_DAY);
  }
  ctx.helpers.addFx(s, 'ring', ctx.ember.x, ctx.ember.y, 150, ctx.team);
  advance(ctx, 'vows');
  if (id === 'kindled') ctx.cutscene({ id: 'c10_stake', at: 'greenstep', title: name, subtitle: 'Iron, as long as a forearm. It goes into the seat as if the stone had been waiting for it.', speaker: 'corin', ttl: 5 });
  tell(ctx, C10, 'stake_driven');
  if (isDone(ctx, 'vows')) tell(ctx, C10, 'secondary_done');
}

/** Quiet, and long enough for two people on a terrace wall to talk through. */
function ashNight(ctx) {
  const { clock } = ctx;
  if (clock > 6) tell(ctx, C10, 'phase_1');
  if (clock > 20) tell(ctx, C10, 'phase_2');
  if (clock > 34) tell(ctx, C10, 'phase_3');
}

/** "You may stop the world, but only when you are the only one in it." Once a night, and only for one. */
function holdItsBreath(ctx) {
  const { s, vars, clock, dt, ember } = ctx;
  if (clock > 4) tell(ctx, C10, 'solo_hold');
  if (vars.held || s.phase !== 'night') return;
  const close = near(ctx.heroes(), ember, 300);
  const alone = close.length === 1 && gap(close[0], ember) < 130;
  ctx.objective('breath', { cur: alone ? (vars.alone = (vars.alone ?? 0) + dt) : (vars.alone = 0) });
  if (vars.alone < BREATH_ALONE) return;
  vars.held = true;
  for (const e of s.enemies) e.stun = Math.max(e.stun, BREATH_HELD);
  ctx.helpers.addFx(s, 'ring', ember.x, ember.y, 600, ctx.team);
  ctx.say(line('narrator', 'All of it stops. The Tide stands with one leg lifted, at midnight, and the fire does not breathe out.'));
}

registerMissionPack([c08TheRaid, c09Matriarch, c10TheStakes]);
