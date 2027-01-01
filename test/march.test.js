import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as S from '../public/sim.js';
import { botInput } from '../public/bots.js';
import { MARCH, emberOf, haul, hurtCradle, marchEnd, openAnchors, trackPoint } from '../public/march.js';

const DT = 1 / 60, AMBER = 0, AZURE = 1, JADE = 2;
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** A March on its first day, with every hero at its own Hearthstone. */
const march = (opts = {}, seed = 5) => S.createGame(seed, { march: true, ...opts });
/** Stand n of a team's heroes at the Cradle. */
const gather = (g, team, n) => g.heroes.filter((h) => h.team === team).slice(0, n).forEach((h, k) => Object.assign(h, { x: g.march.x + 40 + k * 12, y: g.march.y + 40 }));
const run = (g, seconds) => { for (let n = Math.round(seconds / DT); n > 0 && g.phase !== 'over'; n--) S.step(g, [], DT); return g; };
/** Put the Cradle `along` a team's leg. */
const put = (g, team, along) => { haul(g, (g.march.leg + 1) % 3, g.march.along); haul(g, team, along); };
/** End the night: nothing left to come and nothing left to fight. */
const dawn = (g) => { g.spawn.length = g.enemies.length = 0; g.pending = 0; for (let n = 0; g.phase === 'night' && n < 60 * 200; n++) { S.step(g, [], DT); g.spawn.length = g.enemies.length = 0; } return g; };

test('the track is a straight leg from mid-arena to each Hearthstone, clear of the Ruin\'s pillars', () => {
  for (const [k, T] of S.TEAMS.entries()) {
    assert.ok(gap(trackPoint(k, 0), S.ARENA) < 1e-9);
    assert.ok(gap(trackPoint(k, MARCH.leg), T) < 1e-9);
  }
  for (let seed = 1; seed <= 6; seed++) {
    const map = S.mapTerrain(march({ map: 'ruin' }, seed));
    for (const p of map.pillars) for (let k = 0; k < 3; k++) for (let a = 0; a <= MARCH.leg; a += 20) {
      assert.ok(gap(trackPoint(k, a), p) > (p.r ?? 0) + 30, `seed ${seed}: a pillar stands on leg ${k} at ${a}`);
    }
  }
});

test('the team with more living heroes in the ring hauls, faster with more up to three', () => {
  const far = [1, 2, 3, 5].map((n) => { const g = march(); gather(g, AZURE, n); run(g, 1); assert.equal(g.march.haul, AZURE); return g.march.along; });
  assert.ok(far[0] < far[1] && far[1] < far[2], String(far));
  assert.equal(far[2], far[3]);
  const g = march();
  gather(g, AZURE, 3);
  gather(g, JADE, 2);
  assert.equal(run(g, 1).march.leg, AZURE);
  for (const h of g.heroes) if (h.team === AZURE) h.alive = false;
  const { along } = g.march;
  run(g, 0.5);
  assert.ok(g.march.haul === JADE && g.march.along < along, 'the dead haul nothing, and Jade takes it off Azure\'s leg');
});

test('a tie holds the Cradle, and so does an empty ring', () => {
  const g = march();
  gather(g, AMBER, 2);
  gather(g, JADE, 2);
  run(g, 1);
  assert.deepEqual([g.march.haul, g.march.leg, g.march.along], [-1, -1, 0]);
  const quiet = run(march(), 1);
  assert.deepEqual([quiet.march.haul, quiet.march.along], [-1, 0]);
});

test('on a rival\'s leg it goes back to the middle first, then out along its own', () => {
  const g = march();
  haul(g, AZURE, 100);
  assert.deepEqual([g.march.leg, g.march.along], [AZURE, 100]);
  haul(g, JADE, 60);
  assert.deepEqual([g.march.leg, g.march.along], [AZURE, 40]);
  haul(g, JADE, 40);
  assert.deepEqual([g.march.leg, g.march.along], [-1, 0], 'dead centre is nobody\'s leg');
  haul(g, AZURE, 40);
  haul(g, JADE, 60);
  assert.deepEqual([g.march.leg, g.march.along], [JADE, 20], 'what is left of the pull carries over');
  assert.ok(gap(g.march, trackPoint(JADE, 20)) < 1e-9);
});

test('an Anchor opens to its leg\'s team once the Cradle has passed it, and closes when it is hauled back', () => {
  const g = march({ map: 'glacier' }), at = trackPoint(AZURE, MARCH.anchors[0]), h = g.heroes[S.TEAM_SIZE];
  g.teams[AZURE].scrap = g.teams[JADE].scrap = 500;
  const free = (slot) => { for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) { if (S.canBuild(g, slot, 'wall', S.cellOf(at.x) + dx, S.cellOf(at.y) + dy) === null) return true; } return false; };
  assert.ok(gap(h, at) > S.BUILD_RANGE + MARCH.anchorReach && !free(h.i), 'out of reach before');
  put(g, AZURE, MARCH.anchors[0] + 90);
  assert.equal(openAnchors(g, AZURE).length, 1);
  assert.deepEqual(openAnchors(g, JADE), []);
  assert.ok(g.fx.some((f) => f.kind === 'anchor' && f.team === AZURE));
  assert.ok(free(h.i), 'Azure builds round it from its own Hearthstone');
  assert.ok(!free(S.TEAM_SIZE * JADE), 'and nobody else does');
  put(g, AZURE, 100);
  assert.ok(!free(h.i), 'hauled back, it is shut');
});

test('at dusk the Cradle is chained down, is the only Ember, and a rival\'s Hearthstone forbids nobody to fortify it', () => {
  const g = march({ map: 'glacier' });
  put(g, AMBER, MARCH.leg - 150);
  const by = g.heroes[S.TEAM_SIZE * JADE], cell = [S.cellOf(g.march.x + 120), S.cellOf(g.march.y + 60)];
  Object.assign(by, { x: g.march.x + 120, y: g.march.y + 120 });
  g.teams[JADE].scrap = 200;
  assert.ok(Math.hypot(g.march.x + 120 - S.TEAMS[AMBER].x, g.march.y + 60 - S.TEAMS[AMBER].y) < S.NO_BUILD_NEAR_RIVAL);
  assert.equal(S.canBuild(g, by.i, 'wall', ...cell), null);
  assert.notEqual(S.canBuild(g, by.i, 'wall', S.cellOf(g.march.x), S.cellOf(g.march.y)), null, 'nothing goes up against the Cradle');
  hurtCradle(g, 500);
  assert.equal(g.march.hp, g.march.max, 'by day it cannot be hurt');
  S.startNight(g);
  const { along } = g.march;
  gather(g, JADE, 5);
  run(g, 2);
  assert.deepEqual([g.march.locked, g.march.haul, g.march.along], [true, -1, along], 'five haulers do not move it');
  for (const k of [AMBER, AZURE, JADE]) assert.equal(emberOf(g, k), g.march);
  const hp = g.teams.map((T) => T.ember.hp);
  for (const e of g.enemies) Object.assign(e, { x: g.march.x + 50, y: g.march.y });
  for (const h of g.heroes) Object.assign(h, { x: S.TEAMS[AZURE].x, y: S.TEAMS[AZURE].y });
  for (let n = 0; n < 60 * 30 && g.march.hp === g.march.max; n++) S.step(g, [], DT);
  assert.ok(g.march.hp < g.march.max, 'the Tide hurts it');
  assert.deepEqual(g.teams.map((T) => T.ember.hp), hp, 'and no Hearthstone');
});

test('a broken Cradle is thrown back to mid-arena at half health, and the dawn mends part of it', () => {
  const g = march();
  put(g, JADE, 500);
  S.startNight(g);
  hurtCradle(g, g.march.max + 5);
  assert.deepEqual([g.march.leg, g.march.along, g.march.hp], [-1, 0, g.march.max * MARCH.broken]);
  assert.ok(gap(g.march, S.ARENA) < 1e-9 && g.march.locked);
  assert.ok(g.fx.some((f) => f.kind === 'cradle_break'));
  assert.equal(marchEnd(g), null, 'the match goes on');
  dawn(g);
  assert.equal(g.phase, 'day');
  assert.equal(g.march.locked, false);
  assert.ok(Math.abs(g.march.hp / g.march.max - MARCH.broken - MARCH.mend) < 0.01);
});

test('hauling it onto your Hearthstone wins', () => {
  const g = march();
  put(g, AZURE, MARCH.leg - 1);
  gather(g, AZURE, 3);
  run(g, 3);
  assert.deepEqual([g.phase, g.winner], ['over', AZURE]);
  assert.equal(marchEnd(g).how, 'home');
});

test('after the last night the team whose leg it stands on wins, and dead centre is a draw', () => {
  for (const [along, winner] of [[70, JADE], [0, -1]]) {
    const g = march();
    put(g, JADE, along);
    g.wave = MARCH.lastNight - 2;
    S.startNight(g);
    assert.equal(dawn(g).phase, 'day', 'the night before it ends nothing');
    S.startNight(g);
    assert.equal(g.wave, MARCH.lastNight);
    dawn(g);
    assert.deepEqual([g.phase, g.winner, marchEnd(g).how], ['over', winner, 'nights']);
  }
});

test('an escort is won at the Hearthstone and lost when the Cradle breaks', () => {
  const won = march({ citadel: true });
  put(won, AMBER, MARCH.leg - 1);
  gather(won, AMBER, 3);
  run(won, 3);
  assert.deepEqual([won.phase, won.winner, marchEnd(won).how], ['over', AMBER, 'home']);
  const lost = march({ citadel: true });
  S.startNight(lost);
  hurtCradle(lost, lost.march.max);
  run(lost, 0.1);
  assert.deepEqual([lost.phase, lost.winner, marchEnd(lost).how], ['over', -1, 'broken']);
});

test('from an escort\'s second day the Ash contests the ring', () => {
  const g = march({ citadel: true });
  run(g, MARCH.ash.at + 1);
  assert.equal(g.enemies.length, 0, 'none on the first day');
  S.startNight(g);
  dawn(g);
  run(g, MARCH.ash.at + 0.1);
  assert.equal(g.enemies.length, MARCH.ash.count);
  gather(g, AMBER, 3);
  for (const e of g.enemies) Object.assign(e, { x: g.march.x - 60, y: g.march.y, stun: 9 });
  run(g, 0.1);
  assert.equal(g.march.haul, -1, 'three of them hold off three haulers');
  g.enemies.length = 1;
  run(g, 0.1);
  assert.equal(g.march.haul, AMBER);
});

test('bots play their parts: Anvil goes to the ring, Cog builds round an open Anchor, and at night all aim at the Tide', () => {
  const g = march({ map: 'glacier' }), [anvil, , , cog] = g.heroes, at = trackPoint(AMBER, MARCH.anchors[0]);
  g.wrecks = [];
  put(g, AMBER, MARCH.anchors[0] + 60);
  for (const h of g.heroes.slice(0, 5)) Object.assign(h, { x: g.march.x + 250, y: g.march.y });
  g.teams[AMBER].scrap = 300;
  const walk = botInput(g, anvil.i);
  assert.ok(walk.mx < -0.7, 'Anvil walks back into the ring');
  const { build } = botInput(g, cog.i);
  assert.ok(build && Math.hypot((build.cx + 0.5) * S.CELL - at.x, (build.cy + 0.5) * S.CELL - at.y) < MARCH.anchorReach + S.CELL, JSON.stringify(build));
  S.startNight(g);
  Object.assign(g.heroes[S.TEAM_SIZE], { x: anvil.x + 80, y: anvil.y });
  S.spawnEnemy(g, 'skitter', 0, anvil.x - 100, anvil.y);
  const input = botInput(g, anvil.i);
  assert.ok(input.fire && Math.abs(Math.abs(input.aim) - Math.PI) < 0.3, 'at the Skitter, not at the rival beside it');
});

test('a March has no Core, no shrine, no endless and no Daily Run', () => {
  const g = march({ endless: true, daily: '2026-12-18' });
  assert.deepEqual([g.endless, g.daily], [false, '']);
  for (const wave of [1, 2]) {
    Object.assign(g, { wave, phase: 'day', timer: 5, coreSpawned: false, shrineSpawned: false });
    run(g, 4);
    assert.deepEqual([g.core, g.shrine], [null, null]);
  }
  assert.ok(S.createGame(5, { mutators: { march: true } }).march, 'a room turns it on by its mutator');
  for (const bad of ['yes', 1, {}]) assert.equal(S.createGame(5, { march: bad }).march, undefined, 'only a plain true does');
});

test('a March comes back from its snapshot and plays on exactly the same', () => {
  const g = march();
  const bots = (s) => s.heroes.map((h) => botInput(s, h.i));
  for (let n = 0; n < 60 * 50; n++) S.step(g, bots(g), DT);
  const layout = Object.keys(g.march).join(), back = S.reshape(JSON.parse(JSON.stringify(g)));
  assert.deepEqual(Object.keys(back.march).join(), layout);
  for (let n = 0; n < 60 * 20; n++) { S.step(g, bots(g), DT); S.step(back, bots(back), DT); }
  assert.equal(S.snapshot(back), S.snapshot(g));
  assert.ok(JSON.stringify(JSON.parse(S.snapshot(g)).march).length < 160, 'and it is small on the wire');
  assert.equal(Object.keys(g.march).join(), layout, 'no field came or went');
});

test('the Tide is marked from where the Cradle stands, for all three teams', () => {
  const g = march();
  assert.deepEqual(S.tideArcs(g, AMBER), [], 'no shore is near mid-map');
  S.spawnEnemy(g, 'skitter', AZURE, S.ARENA.x + 300, S.ARENA.y);
  const [[from, to]] = S.tideArcs(g, AMBER);
  assert.ok(from < 0 && to > 0, 'due east of the Cradle, whichever team it was sent at');
  g.enemies.length = 0;
  put(g, JADE, MARCH.leg - 40);
  const [[lo, hi]] = S.tideArcs(g, AMBER), T = S.TEAMS[JADE], home = Math.atan2(T.y - S.ARENA.y, T.x - S.ARENA.x);
  assert.ok(lo < home && home < hi, 'the shore behind the leg it stands on');
});

test('with no March the state has the field undefined, and no number of the seed is spent on it', () => {
  const g = S.createGame(5), m = march();
  assert.ok('march' in g && g.march === undefined && !('march' in JSON.parse(S.snapshot(g))));
  assert.deepEqual(Object.keys(g), Object.keys(m), 'one layout for the state, March or not');
  assert.equal(g.seed, m.seed);
  assert.equal(emberOf(g, AZURE), g.teams[AZURE].ember);
});

test('every burst a March adds has a sound', async () => {
  const read = (f) => readFile(new URL(`../public/${f}`, import.meta.url), 'utf8');
  const [src, client] = await Promise.all([read('march.js'), read('client.js')]);
  const kinds = [...src.matchAll(/addFx\(s, '(\w+)'/g)].map((m) => m[1]);
  assert.ok(kinds.length >= 3);
  for (const kind of kinds) assert.match(client.match(/const FX_SOUND = \{([^}]+)\}/)[1], new RegExp(`\\b${kind}: '`));
});

test('an escort\'s Ash walk into the ring by themselves and stop the haul, on every map', () => {
  for (const map of S.MAP_IDS) {
    const g = march({ citadel: true, map });
    S.startNight(g);
    dawn(g);
    run(g, MARCH.ash.at - 1);
    gather(g, AMBER, 1);
    g.heroes[0].godmode = true;
    let held = false;
    for (let n = 0; n < 60 * 15 && !held; n++) { S.step(g, {}, DT); held = g.march.haul === -1; }
    assert.ok(held && g.phase === 'day', map);
  }
});

test('a Scrap drop keeps its distance from the Cradle, not from the cold Hearthstones', () => {
  let drops = 0, byStone = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const g = S.createGame(seed, { march: true });
    g.wrecks = [];
    g.timer = 1e9;
    for (let n = 0; n < 4; n++) {
      g.dropTimer = 0;
      S.step(g, {}, DT);
    }
    for (const w of g.wrecks) {
      drops++;
      assert.ok(Math.hypot(w.x - g.march.x, w.y - g.march.y) >= S.SCRAP_DROP.minEmberDist, `seed ${seed}`);
      byStone += S.TEAMS.some((T) => Math.hypot(w.x - T.x, w.y - T.y) < S.SCRAP_DROP.minEmberDist);
    }
  }
  assert.ok(drops > 100 && byStone > 0);
});
