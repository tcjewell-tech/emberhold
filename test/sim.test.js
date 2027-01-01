import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../public/sim.js';
import { loreHash } from '../public/lore.js';
import { terrainBlockingCells } from '../public/maps.js';
import * as rooms from '../public/rooms.js';
import { botInput } from '../public/bots.js';

const DT = 1 / 60;
const AMBER = 0, AZURE = S.TEAM_SIZE, JADE = 2 * S.TEAM_SIZE; // first hero slot of each team
const ANVIL = 0, DART = 1, PATCH = 2, COG = 3, FORGE = 4; // offset within a team
const MID = { x: 1820, y: 1500, cx: 45, cy: 37 }; // centre of a cell on open ground, far from every Ember

/** A match with the clock frozen in daytime and no wrecks, so only what a test adds matters. */
function arena(seed = 1) {
  const g = S.createGame(seed);
  g.timer = 1e9;
  g.dropTimer = 1e9;
  g.wrecks = [];
  return g;
}

function run(g, seconds, inputs = {}) {
  for (let n = Math.round(seconds / DT); n > 0; n--) S.step(g, typeof inputs === 'function' ? inputs(g) : inputs, DT);
  return g;
}

const place = (h, x, y) => Object.assign(h, { x, y });
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const strandAmber = (g) => g.heroes.slice(AMBER, AMBER + S.TEAM_SIZE).forEach((h) => place(h, 300, 300));

/** Amber's Ember boxed in by its own Walls, optionally with a two-cell gap on the north side. */
function ringAroundAmber(g, leaveGap) {
  const ex = g.teams[0].ember.x / S.CELL, ey = g.teams[0].ember.y / S.CELL;
  const walls = [];
  for (let dx = -5; dx <= 4; dx++) for (let dy = -5; dy <= 4; dy++) {
    if (dx !== -5 && dx !== 4 && dy !== -5 && dy !== 4) continue;
    if (leaveGap && dy === -5 && (dx === -1 || dx === 0)) continue;
    walls.push(S.addStruct(g, 'wall', 0, ex + dx, ey + dy));
  }
  return walls;
}

// ---------------------------------------------------------------- setup and movement

test('a new match has three teams of five heroes camped at their own Ember', () => {
  const g = S.createGame(1);
  assert.equal(g.phase, 'day');
  assert.equal(g.teams.length, 3);
  assert.equal(g.heroes.length, 15);
  for (const h of g.heroes) {
    assert.ok(gap(h, g.teams[h.team].ember) < 150);
    assert.equal(h.hp, S.HEROES[h.kind].hp);
  }
  assert.deepEqual(g.heroes.slice(JADE).map((h) => h.kind), S.HERO_IDS);
  assert.equal(g.heroes[JADE].team, 2);
  assert.deepEqual(g.teams.map((t) => t.scrap), [S.START_SCRAP, S.START_SCRAP, S.START_SCRAP]);
  assert.ok(g.wrecks.length > 10);
});

test('every team has the same wrecks on its doorstep', () => {
  for (const seed of [1, 2, 3]) {
    const g = S.createGame(seed);
    const count = [0, 0, 0], worth = [0, 0, 0];
    for (const w of g.wrecks) {
      const d = g.teams.map((T) => gap(w, T.ember));
      const home = d.indexOf(Math.min(...d));
      count[home]++;
      worth[home] += w.scrap;
    }
    assert.deepEqual(count, [count[0], count[0], count[0]], `seed ${seed} counts ${count}`);
    assert.ok(Math.max(...worth) - Math.min(...worth) <= 0.05 * Math.max(...worth), `seed ${seed} worth ${worth}`);
  }
});

test('a hero moves at its own speed and stops at the edge of the round arena', () => {
  const g = arena();
  const h = place(g.heroes[AMBER + DART], 1000, 1000);
  run(g, 1, { [AMBER + DART]: { mx: 1, my: 0 } });
  assert.ok(Math.abs(h.x - (1000 + S.HEROES.dart.speed)) < 1);
  run(g, 30, { [AMBER + DART]: { mx: 1, my: 0 } });
  assert.ok(Math.abs(gap(h, S.ARENA) - (S.ARENA.r - S.HERO_R)) < 0.01, 'held at the shore');
  assert.ok(h.x < S.WORLD.w - 200, 'well short of the old square edge');
});

test('the arena is round: nothing is built, spawned or shot beyond its edge', () => {
  const g = arena();
  const corner = { x: 60, y: 60 }; // a corner of the old square map, out over the water
  assert.equal(S.inArena(corner.x, corner.y), false);
  const h = place(g.heroes[AMBER + COG], S.ARENA.x, S.ARENA.y - S.ARENA.r + 100);
  const cx = Math.floor(h.x / S.CELL), cy = Math.floor((S.ARENA.y - S.ARENA.r - 30) / S.CELL);
  g.teams[0].scrap = 1000;
  assert.equal(S.canBuild(g, h.i, 'wall', cx, cy), 'bounds');
  const e = S.spawnEnemy(g, 'skitter', 0, corner.x, corner.y);
  assert.ok(S.inArena(e.x, e.y), 'a spawn out over the water comes ashore');
  for (const T of S.TEAMS) assert.ok(gap(T, S.ARENA) < S.ARENA.r - 400, 'every Ember has room behind it');
  const d = S.TEAMS.map((T) => gap(T, S.ARENA));
  assert.ok(Math.max(...d) - Math.min(...d) < 30, 'and they sit about equally far from the middle');
});

test('AI enemies sometimes drop power-ups; any hero who walks over one gets its effect', () => {
  const g = arena();
  const dart = place(g.heroes[AMBER + DART], 1500, 1500);
  let drops = 0;
  for (let k = 0; k < 40; k++) { // the Colossus always drops; Breakers often
    const e = S.spawnEnemy(g, k ? 'breaker' : 'colossus', 0, 1500, 1200);
    e.hp = 1;
    g.shots.push({ id: g.nextId++, x: e.x, y: e.y, vx: 0, vy: 0, ttl: 1, dmg: 5, team: 0, owner: dart.i });
    S.step(g, [], DT);
    drops = g.pickups.length;
  }
  assert.ok(drops >= 5 && drops < 40, `${drops} drops from 40 kills`);
  assert.ok(g.pickups.every((p) => p.kind in S.POWERUPS && p.ttl > 0));

  g.pickups = [{ id: 1, kind: 'rush', x: 1500, y: 1500, ttl: 5 }];
  S.step(g, [], DT);
  assert.equal(g.pickups.length, 0);
  assert.ok(dart.rush > 9, 'Rush is on');
  const x0 = dart.x;
  run(g, 1, { [dart.i]: { mx: 1, my: 0 } });
  assert.ok(Math.abs(dart.x - x0 - S.HEROES.dart.speed * S.POWERUPS.rush.speed) < 2, 'and the hero runs 40% faster');

  dart.hp = 20;
  g.pickups = [{ id: 2, kind: 'mend', x: dart.x, y: dart.y, ttl: 5 }];
  S.step(g, [], DT);
  assert.equal(dart.hp, 20 + dart.max * S.POWERUPS.mend.heal, 'Mend heals half');

  g.pickups = [{ id: 3, kind: 'fury', x: 3000, y: 3000, ttl: 0.5 }];
  run(g, 1);
  assert.equal(g.pickups.length, 0, 'an untouched power-up fades');
});

test('Fury makes gun shots hit harder', () => {
  const g = arena();
  const dart = place(g.heroes[AMBER + DART], 1500, 1500);
  dart.fury = 5;
  S.step(g, { [dart.i]: { fire: true, aim: 0 } }, DT);
  assert.equal(g.shots.at(-1).dmg, S.HEROES.dart.gun.dmg * S.POWERUPS.fury.mult);
});

test('Sprint starts before movement, rejects non-booleans and stun, and cannot refresh during cooldown', () => {
  const g = arena(), h = place(g.heroes[COG], MID.x, MID.y);
  assert.deepEqual(S.SPRINT, { mult: 1.55, dur: 1.4, cd: 6 });
  S.step(g, { [COG]: { sprint: 1 } });
  h.stun = DT;
  S.step(g, { [COG]: { sprint: true } });
  assert.deepEqual([h.sprint, h.sprintCd, g.fx.length], [0, 0, 0]);
  S.step(g, { [COG]: { sprint: true, mx: 1 } });
  assert.deepEqual([h.sprint, h.sprintCd], [1.4, 6]);
  approx(h.x - MID.x, S.HEROES.cog.speed * 1.55 * DT);
  const f = g.fx[0];
  assert.deepEqual([f.kind, f.team, f.owner, f.x, f.y, f.r], ['sprint', 0, COG, MID.x, MID.y, 26]);
  S.step(g, { [COG]: { sprint: true } });
  approx(h.sprint, 1.4 - DT);
  assert.equal(g.fx.length, 1);
  run(g, 1.4, { [COG]: { sprint: true } });
  assert.equal(h.sprint, 0);
  assert.ok(h.sprintCd > 4);
  run(g, 4.6);
  S.step(g, { [COG]: { sprint: true } });
  assert.equal(h.sprint, 1.4);
});

test('Sprint and its cooldown reset on death, revival and elimination', () => {
  const g = arena(), h = place(g.heroes[COG], MID.x, MID.y);
  const sprint = { [COG]: { sprint: true } };
  S.step(g, sprint);
  hit(g, g.heroes[AZURE + DART], h, 999);
  assert.deepEqual([h.alive, h.sprint, h.sprintCd], [false, 0, 0]);
  S.step(g, sprint);
  assert.equal(h.sprintCd, 0);
  Object.assign(h, { respawn: DT, sprint: 1, sprintCd: 4 });
  S.step(g, sprint);
  assert.deepEqual([h.alive, h.sprint, h.sprintCd], [true, 0, 0]);
  g.teams[0].ember.hp = 0;
  S.step(g, sprint);
  assert.deepEqual([h.out, h.sprint, h.sprintCd], [true, 0, 0]);
});

test('Rush and Fury add 30 seconds up to 45 and unclaimed power-ups last 45 seconds', () => {
  const g = arena(), h = place(g.heroes[DART], MID.x, MID.y);
  const boss = S.spawnEnemy(g, 'colossus', 0, MID.x + 400, MID.y);
  hit(g, h, boss, 1e5);
  assert.equal(S.PICKUP_TTL, 45);
  approx(g.pickups[0].ttl, 45 - DT);
  for (const kind of ['rush', 'fury']) {
    const collect = () => {
      g.pickups.push({ id: g.nextId++, kind, x: h.x, y: h.y, ttl: 45 });
      S.step(g);
    };
    collect();
    assert.equal(h[kind], 30);
    h[kind] = 5;
    collect();
    approx(h[kind], 35 - DT);
    collect();
    assert.equal(h[kind], 45);
  }
  run(g, 44);
  assert.equal(g.pickups.length, 1);
  run(g, 1);
  assert.equal(g.pickups.length, 0);
});

test('falling Scrap uses seeded open ground, rewards distance, and can be scavenged', () => {
  const drops = [];
  for (let seed = 1; seed <= 30; seed++) {
    const g = S.createGame(seed);
    assert.equal(g.dropTimer, 10);
    g.dropTimer = DT;
    S.step(g);
    const w = g.wrecks.at(-1);
    assert.ok(w.drop && S.inArena(w.x, w.y, 120));
    const d = Math.min(...g.teams.map((T) => gap(w, T.ember)));
    assert.ok(d >= 340 && w.scrap >= 14 && w.scrap <= 32);
    drops.push({ d, scrap: w.scrap });
    assert.equal(g.dropTimer, 10);
    const f = g.fx.find((f) => f.kind === 'scrapdrop');
    assert.deepEqual([f.x, f.y, f.team, f.r], [w.x, w.y, -1, 42]);
    if (seed !== 1) continue;
    const cx = Math.floor(w.x / S.CELL), cy = Math.floor(w.y / S.CELL);
    const open = S.createGame(seed);
    S.addStruct(open, 'spikes', 0, cx, cy);
    open.dropTimer = 2 * DT;
    S.step(open);
    assert.ok(!open.wrecks.some((o) => o.drop));
    S.step(open);
    const same = open.wrecks.at(-1);
    assert.deepEqual([same.x, same.y, same.scrap], [w.x, w.y, w.scrap], 'same seed and nonblocking Spikes');
    const replay = S.createGame(seed);
    const wall = S.addStruct(replay, 'wall', 0, cx, cy);
    replay.dropTimer = DT;
    S.step(replay);
    const next = replay.wrecks.at(-1);
    assert.ok(next.drop && (Math.floor(next.x / S.CELL) !== wall.cx || Math.floor(next.y / S.CELL) !== wall.cy));
    const before = g.teams[0].scrap;
    place(g.heroes[DART], w.x, w.y);
    run(g, 1, { [DART]: { use: true } });
    assert.ok(!g.wrecks.includes(w));
    assert.equal(g.teams[0].scrap, before + w.scrap);
  }
  drops.sort((a, b) => a.d - b.d);
  assert.ok(drops.at(-1).scrap > drops[0].scrap);
  assert.ok(drops.every((v, i) => !i || v.scrap >= drops[i - 1].scrap));
});

test('falling Scrap respects both caps and the longer night interval', () => {
  const g = arena();
  const drop = () => { g.dropTimer = DT; S.step(g); };
  for (let i = 0; i < 7; i++) drop();
  assert.equal(g.wrecks.length, 6);
  g.wrecks.pop();
  while (g.wrecks.length < S.SCRAP_DROP.maxWrecks) g.wrecks.push({ id: g.nextId++, x: MID.x, y: MID.y, scrap: 1 });
  drop();
  assert.equal(g.wrecks.length, 32);
  g.wrecks.pop();
  S.startNight(g);
  drop();
  assert.equal(g.dropTimer, 18);
  assert.equal(g.wrecks.filter((w) => w.drop).length, 6);
});

test('moving diagonally is no faster than moving straight', () => {
  const g = arena();
  const h = place(g.heroes[AMBER + DART], 1000, 1000);
  run(g, 1, { [AMBER + DART]: { mx: 1, my: 1 } });
  assert.ok(Math.abs(gap(h, { x: 1000, y: 1000 }) - S.HEROES.dart.speed) < 1);
});

// ---------------------------------------------------------------- shooting, teams, PvP

test('shots kill an AI enemy and pay the shooter\'s team', () => {
  const g = arena();
  const h = place(g.heroes[AMBER + DART], MID.x, MID.y);
  S.spawnEnemy(g, 'skitter', 0, MID.x + 150, MID.y);
  const before = g.teams[0].scrap;
  run(g, 1.5, { [AMBER + DART]: { aim: 0, fire: true } });
  assert.equal(g.enemies.length, 0);
  assert.equal(g.teams[0].scrap, before + S.ENEMIES.skitter.bounty);
  assert.equal(h.stats.kills, 1);
  assert.ok(h.ult > 0);
});

test('there is no friendly fire', () => {
  const g = arena();
  const me = place(g.heroes[AMBER + DART], MID.x, MID.y);
  const mate = place(g.heroes[AMBER + PATCH], MID.x + 100, MID.y);
  run(g, 1, { [AMBER + DART]: { aim: 0, fire: true } });
  assert.equal(mate.hp, mate.max);
  assert.equal(me.hp, me.max, 'nor does a hero hit themself');
});

test('a rival hero can be shot down, pays a bounty, and respawns at their own Ember', () => {
  const g = arena();
  const me = place(g.heroes[AMBER + DART], MID.x, MID.y);
  const rival = place(g.heroes[AZURE + COG], MID.x + 100, MID.y);
  const before = g.teams[0].scrap;
  run(g, 6, { [AMBER + DART]: { aim: 0, fire: true } });
  assert.equal(rival.alive, false);
  assert.equal(g.teams[0].scrap, before + S.HERO_BOUNTY);
  assert.equal(me.stats.pvp, 1);
  assert.equal(rival.stats.deaths, 1);
  run(g, S.RESPAWN);
  assert.equal(rival.alive, true);
  assert.equal(rival.hp, rival.max);
  assert.ok(gap(rival, g.teams[1].ember) < 150);
});

test('a Wall stops rival shots and rival heroes but not its owners', () => {
  const g = arena();
  const me = place(g.heroes[AMBER + DART], MID.x, MID.y);
  const wall = S.addStruct(g, 'wall', 1, MID.cx + 2, MID.cy); // Azure's, spans x 1880..1920
  const behind = place(g.heroes[AZURE + PATCH], MID.x + 160, MID.y);
  run(g, 0.5, { [AMBER + DART]: { aim: 0, fire: true } });
  assert.ok(wall.hp < wall.max);
  assert.equal(behind.hp, behind.max);
  run(g, 0.5, { [AZURE + PATCH]: { aim: Math.PI, fire: true } });
  assert.ok(me.hp < me.max, 'the owner shoots out through their own Wall');
  run(g, 2, { [AMBER + DART]: { mx: 1 } });
  assert.ok(me.x < 1880, 'a rival cannot walk in');
  run(g, 2, { [AZURE + PATCH]: { mx: -1 } });
  assert.ok(behind.x < 1880, 'the owner walks through');
});

test('an Ember shrugs off most hero fire', () => {
  const g = arena();
  const az = g.teams[1].ember;
  place(g.heroes[AMBER + DART], az.x - 200, az.y);
  run(g, 1.2, { [AMBER + DART]: { aim: 0, fire: true } }); // 8 shots land: about 70 damage before armour
  const lost = az.max - az.hp;
  assert.ok(lost > 0 && lost < 40, `lost ${lost}`);
});

test('destroying a rival Ember pays out and eliminates that team', () => {
  const g = arena();
  const az = g.teams[1];
  place(g.heroes[AMBER + DART], az.ember.x, az.ember.y - 200); // from the north: no Azure hero stands in that line of fire
  S.addStruct(g, 'wall', 1, 60, 50);
  az.ember.hp = 20;
  const before = g.teams[0].scrap;
  run(g, 2, { [AMBER + DART]: { aim: Math.PI / 2, fire: true } });
  assert.equal(az.alive, false);
  assert.equal(g.teams[0].scrap, before + S.EMBER_BOUNTY);
  assert.ok(g.heroes.slice(AZURE, AZURE + S.TEAM_SIZE).every((h) => h.out && !h.alive));
  assert.equal(g.structs.filter((st) => st.team === 1).length, 0);
  assert.equal(g.phase, 'day');
  assert.equal(g.winner, null);
});

test('AI enemies of a fallen Ember march on the nearest survivor', () => {
  const g = arena();
  const e = S.spawnEnemy(g, 'skitter', 1, 2700, 1800);
  g.teams[1].ember.hp = 0;
  run(g, 0.1);
  assert.equal(e.team, 0);
});

test('the last Ember standing wins', () => {
  const g = arena();
  g.teams[0].ember.hp = 0;
  run(g, DT);
  assert.equal(g.phase, 'day');
  g.teams[2].ember.hp = 0;
  run(g, DT);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 1);
});

test('two last Embers falling together is a draw, and a finished match is frozen', () => {
  const g = arena();
  g.teams[0].ember.hp = 0;
  run(g, DT);
  g.teams[1].ember.hp = 0;
  g.teams[2].ember.hp = 0;
  run(g, DT);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, -1);
  const frozen = JSON.stringify(g);
  run(g, 1, { [AMBER + DART]: { mx: 1, fire: true } });
  assert.equal(JSON.stringify(g), frozen);
});

// ---------------------------------------------------------------- abilities

test('Shockwave hurts, stuns and throws back nearby hostiles, then goes on cooldown', () => {
  const g = arena();
  const anvil = place(g.heroes[AMBER + ANVIL], MID.x, MID.y);
  const e = S.spawnEnemy(g, 'breaker', 0, MID.x + 200, MID.y);
  const rival = place(g.heroes[AZURE + DART], MID.x, MID.y + 80);
  run(g, DT, { [AMBER + ANVIL]: { q: true } });
  assert.ok(e.x > MID.x + 200 + 50);
  assert.ok(e.stun > 0);
  assert.equal(e.hp, e.max - S.HEROES.anvil.q.dmg);
  assert.ok(rival.y > MID.y + 80 + 50);
  assert.equal(rival.hp, rival.max - S.HEROES.anvil.q.dmg);
  run(g, DT, { [AMBER + ANVIL]: { q: true } });
  assert.equal(e.hp, e.max - S.HEROES.anvil.q.dmg, 'no second blast while cooling down');
  assert.ok(anvil.qCd > S.HEROES.anvil.q.cd - 0.1);
});

test('Dash blinks Dart along its movement, but not through a rival Wall', () => {
  const g = arena();
  const h = place(g.heroes[AMBER + DART], MID.x, MID.y);
  run(g, DT, { [AMBER + DART]: { mx: 0, my: -1, q: true } });
  assert.ok(Math.abs(MID.y - h.y - S.HEROES.dart.q.dist) < 5);

  const g2 = arena();
  const h2 = place(g2.heroes[AMBER + DART], MID.x, MID.y);
  S.addStruct(g2, 'wall', 1, MID.cx + 2, MID.cy);
  run(g2, DT, { [AMBER + DART]: { mx: 1, my: 0, q: true } });
  assert.ok(h2.x < 1880);
});

test('a tiny move does not stretch Dash beyond its distance', () => {
  const g = arena();
  const h = place(g.heroes[AMBER + DART], MID.x, MID.y);
  run(g, DT, { [AMBER + DART]: { mx: 5e-324, my: 5e-324, q: true } });
  const went = gap(h, MID);
  assert.ok(Math.abs(went - S.HEROES.dart.q.dist) < 5, `went ${went}`);
});

test('Mend heals teammates in range up to full health, and nobody else', () => {
  const g = arena();
  const patch = place(g.heroes[AMBER + PATCH], MID.x, MID.y);
  const mate = place(g.heroes[AMBER + DART], MID.x + 50, MID.y);
  const rival = place(g.heroes[AZURE + DART], MID.x, MID.y + 50);
  mate.hp = 30;
  rival.hp = 30;
  patch.hp = patch.max - 10;
  run(g, DT, { [AMBER + PATCH]: { q: true } });
  assert.equal(mate.hp, 30 + S.HEROES.patch.q.heal);
  assert.equal(patch.hp, patch.max);
  assert.equal(rival.hp, 30);
  assert.equal(patch.stats.heal, S.HEROES.patch.q.heal + 10);
  assert.ok(patch.ult > 0);
});

test('Sentry drops a free Turret that expires', () => {
  const g = arena();
  place(g.heroes[AMBER + COG], MID.x, MID.y);
  const before = g.teams[0].scrap;
  run(g, DT, { [AMBER + COG]: { q: true } });
  assert.equal(g.structs.length, 1);
  assert.equal(g.structs[0].type, 'turret');
  assert.equal(g.structs[0].team, 0);
  assert.equal(g.teams[0].scrap, before);
  run(g, S.HEROES.cog.q.ttl + 0.1);
  assert.equal(g.structs.length, 0);
});

// ---------------------------------------------------------------- ultimates

test('an ultimate needs a full charge and spends it', () => {
  const g = arena();
  const anvil = g.heroes[AMBER + ANVIL];
  anvil.ult = 99;
  run(g, DT, { [AMBER + ANVIL]: { r: true } });
  assert.equal(anvil.fortify, 0);
  anvil.ult = 100;
  run(g, DT, { [AMBER + ANVIL]: { r: true } });
  assert.ok(anvil.fortify > 0);
  assert.equal(anvil.ult, 0);
});

test('Fortify cuts damage taken by 75%', () => {
  const g = arena();
  const anvil = place(g.heroes[AMBER + ANVIL], MID.x, MID.y);
  anvil.ult = 100;
  run(g, DT, { [AMBER + ANVIL]: { r: true } });
  S.spawnEnemy(g, 'skitter', 0, MID.x + 20, MID.y);
  run(g, 0.2);
  assert.equal(anvil.shieldMax - anvil.shield, S.ENEMIES.skitter.dmg * 0.25);
});

test('Fortify pulls in AI enemies that would otherwise walk past', () => {
  const g = arena();
  const anvil = place(g.heroes[AMBER + ANVIL], MID.x, MID.y);
  const e = S.spawnEnemy(g, 'skitter', 2, MID.x - 200, MID.y); // Jade's Ember lies further left
  run(g, 0.5);
  const ignoring = gap(e, anvil);
  assert.ok(ignoring > 200);
  anvil.ult = 100;
  run(g, 1, { [AMBER + ANVIL]: { r: true } });
  assert.ok(gap(e, anvil) < ignoring - 60);
});

test('Overdrive doubles Dart\'s fire rate', () => {
  const shotsInOneSecond = (overdrive) => {
    const g = arena();
    const h = place(g.heroes[AMBER + DART], MID.x, MID.y);
    if (overdrive) {
      h.ult = 100;
      run(g, DT, { [AMBER + DART]: { r: true } });
    }
    const first = g.nextId;
    run(g, 1, { [AMBER + DART]: { aim: 0, fire: true } });
    return g.nextId - first;
  };
  const normal = shotsInOneSecond(false), fast = shotsInOneSecond(true);
  assert.ok(normal >= 7 && normal <= 9, `normal ${normal}`);
  assert.ok(fast >= 15 && fast <= 17, `overdrive ${fast}`);
});

test('Second Wind revives downed teammates and fully heals the team', () => {
  const g = arena();
  const patch = g.heroes[AMBER + PATCH], downed = g.heroes[AMBER + DART], hurt = g.heroes[AMBER + ANVIL];
  Object.assign(downed, { alive: false, hp: 0, respawn: 5 });
  hurt.hp = 10;
  patch.ult = 100;
  run(g, DT, { [AMBER + PATCH]: { r: true } });
  assert.equal(downed.alive, true);
  assert.equal(downed.hp, downed.max);
  assert.equal(hurt.hp, hurt.max);
  assert.equal(patch.ult, 0, 'its own healing does not recharge it');
});

test('Overclock repairs the team\'s own structures only', () => {
  const g = arena();
  const cog = place(g.heroes[AMBER + COG], MID.x, MID.y);
  const mine = S.addStruct(g, 'wall', 0, MID.cx + 1, MID.cy);
  const theirs = S.addStruct(g, 'wall', 1, MID.cx + 3, MID.cy);
  mine.hp = theirs.hp = 5;
  cog.ult = 100;
  run(g, DT, { [AMBER + COG]: { r: true } });
  assert.equal(mine.hp, mine.max);
  assert.equal(theirs.hp, 5);
});

test('Overclock makes Turrets fire about twice as fast', () => {
  const dealt = (overclock) => {
    const g = arena();
    S.addStruct(g, 'turret', 0, MID.cx, MID.cy);
    const rival = place(g.heroes[AZURE + COG], MID.x + 150, MID.y);
    if (overclock) g.heroes[AMBER + COG].ult = 100;
    run(g, 2, { [AMBER + COG]: { r: true } });
    return rival.max - rival.hp;
  };
  const normal = dealt(false);
  assert.ok(normal > 0);
  assert.ok(dealt(true) >= normal * 1.5);
});

// ---------------------------------------------------------------- scavenging and building

test('holding use next to a wreck for long enough banks its Scrap', () => {
  const g = arena();
  const h = place(g.heroes[AMBER + PATCH], MID.x, MID.y);
  g.wrecks.push({ id: 9001, x: MID.x + 20, y: MID.y, scrap: 25 });
  const before = g.teams[0].scrap;
  run(g, S.SCAV_TIME - 0.2, { [AMBER + PATCH]: { use: true } });
  assert.equal(g.wrecks.length, 1);
  run(g, 0.3, { [AMBER + PATCH]: { use: true } });
  assert.equal(g.wrecks.length, 0);
  assert.equal(g.teams[0].scrap, before + 25);
  assert.equal(h.stats.scrap, 25);
});

test('letting go of use, or standing too far away, banks nothing', () => {
  const g = arena();
  place(g.heroes[AMBER + PATCH], MID.x, MID.y);
  g.wrecks.push({ id: 9001, x: MID.x + 20, y: MID.y, scrap: 25 });
  run(g, 1, { [AMBER + PATCH]: { use: true } });
  run(g, 0.1);
  run(g, 1, { [AMBER + PATCH]: { use: true } });
  assert.equal(g.wrecks.length, 1);

  g.wrecks[0].x = MID.x + S.SCAV_RANGE + 30;
  run(g, 3, { [AMBER + PATCH]: { use: true } });
  assert.equal(g.wrecks.length, 1);
});

test('Dart scavenges twice as fast', () => {
  const g = arena();
  place(g.heroes[AMBER + DART], MID.x, MID.y);
  g.wrecks.push({ id: 9001, x: MID.x + 20, y: MID.y, scrap: 25 });
  run(g, S.SCAV_TIME / 2 + 0.1, { [AMBER + DART]: { use: true } });
  assert.equal(g.wrecks.length, 0);
});

test('building spends Scrap and is refused when a rule is broken', () => {
  const g = arena();
  const me = AMBER + ANVIL;
  const h = place(g.heroes[me], MID.x, MID.y);
  const T = g.teams[0];
  T.scrap = 100;
  run(g, DT, { [me]: { build: { type: 'wall', cx: MID.cx + 1, cy: MID.cy } } });
  assert.equal(T.scrap, 100 - S.STRUCTS.wall.cost);
  assert.equal(g.structs.length, 1);

  const why = (type, cx, cy) => S.canBuild(g, me, type, cx, cy);
  assert.equal(why('wall', MID.cx + 2, MID.cy), null);
  assert.equal(why('turret', MID.cx + 1, MID.cy), 'occupied');
  assert.equal(why('wall', MID.cx + 12, MID.cy), 'range');
  assert.equal(why('constructor', MID.cx + 2, MID.cy), 'type');
  assert.equal(why('wall', MID.cx + 0.5, MID.cy), 'bounds');
  assert.equal(why('wall', -1, MID.cy), 'bounds');
  S.spawnEnemy(g, 'skitter', 0, MID.x + 3 * S.CELL, MID.y).stun = 100;
  assert.equal(why('wall', MID.cx + 3, MID.cy), 'unit', 'no walling an enemy in place');
  assert.equal(why('spikes', MID.cx + 3, MID.cy), null);
  T.scrap = 5;
  assert.equal(why('wall', MID.cx + 2, MID.cy), 'scrap');
  T.scrap = 100;

  place(h, T.ember.x + 100, T.ember.y);
  assert.equal(why('wall', T.ember.x / S.CELL, T.ember.y / S.CELL), 'ember');

  const az = g.teams[1].ember;
  place(h, az.x - 300, az.y);
  const near = { type: 'wall', cx: Math.floor(h.x / S.CELL) + 1, cy: Math.floor(h.y / S.CELL) };
  assert.equal(why(near.type, near.cx, near.cy), 'rival');
  run(g, DT, { [me]: { build: near } });
  assert.equal(T.scrap, 100, 'a refused order costs nothing');
  assert.equal(g.structs.length, 1);
});

test('Cog builds for 25% less', () => {
  const g = arena();
  place(g.heroes[AMBER + COG], MID.x, MID.y);
  g.teams[0].scrap = 100;
  run(g, DT, { [AMBER + COG]: { build: { type: 'turret', cx: MID.cx + 1, cy: MID.cy } } });
  assert.equal(g.teams[0].scrap, 100 - S.STRUCTS.turret.cost * 0.75);
});

test('removing your own structure refunds half its cost, scaled by its health', () => {
  const g = arena();
  place(g.heroes[AMBER + ANVIL], MID.x, MID.y);
  place(g.heroes[AZURE + COG], MID.x, MID.y + 40);
  const T = g.teams[0];
  const whole = S.addStruct(g, 'wall', 0, MID.cx + 1, MID.cy);
  const dented = S.addStruct(g, 'wall', 0, MID.cx + 2, MID.cy);
  dented.hp = dented.max / 2;

  run(g, DT, { [AZURE + COG]: { remove: { cx: whole.cx, cy: whole.cy } } });
  assert.equal(g.structs.length, 2, 'a rival cannot remove it');

  const before = T.scrap;
  run(g, DT, { [AMBER + ANVIL]: { remove: { cx: whole.cx, cy: whole.cy } } });
  assert.equal(T.scrap, before + S.STRUCTS.wall.cost);
  run(g, DT, { [AMBER + ANVIL]: { remove: { cx: dented.cx, cy: dented.cy } } });
  assert.equal(T.scrap, before + S.STRUCTS.wall.cost + Math.floor(S.STRUCTS.wall.cost / 2));
  assert.equal(g.structs.length, 0);
});

// ---------------------------------------------------------------- AI enemies and fortifications

test('AI enemies walk round to a gap rather than chew through a Wall', () => {
  const g = arena();
  strandAmber(g);
  const walls = ringAroundAmber(g, true);
  const em = g.teams[0].ember;
  S.spawnEnemy(g, 'skitter', 0, em.x, em.y + 560);
  run(g, 25);
  assert.ok(em.hp < em.max, 'the enemy reached the Ember');
  assert.ok(walls.every((w) => w.hp === w.max), 'no Wall was attacked');
});

test('AI enemies break through when a base is sealed', () => {
  const g = arena();
  strandAmber(g);
  const walls = ringAroundAmber(g, false);
  const em = g.teams[0].ember;
  S.spawnEnemy(g, 'skitter', 0, em.x, em.y + 560);
  run(g, 25);
  assert.equal(em.hp, em.max);
  assert.ok(walls.some((w) => w.hp < w.max));
});

test('AI enemies that reach an Ember damage it', () => {
  const g = arena();
  strandAmber(g);
  const em = g.teams[0].ember;
  S.spawnEnemy(g, 'skitter', 0, em.x + 150, em.y);
  run(g, 3);
  assert.ok(em.hp < em.max);
});

test('a Turret shoots rival heroes and AI enemies, never teammates', () => {
  const g = arena();
  S.addStruct(g, 'turret', 0, MID.cx, MID.cy);
  const mate = place(g.heroes[AMBER + DART], MID.x + 60, MID.y);
  const rival = place(g.heroes[AZURE + COG], MID.x - 120, MID.y);
  const e = S.spawnEnemy(g, 'breaker', 2, MID.x, MID.y + 200);
  e.stun = 100;
  run(g, 1.5);
  assert.ok(rival.hp < rival.max);
  assert.equal(mate.hp, mate.max);
  Object.assign(rival, { alive: false, respawn: 1e9 });
  run(g, 1.5);
  assert.ok(e.hp < e.max);
});

test('Spikes hurt AI enemies and rival heroes standing on them, then wear out', () => {
  const g = arena();
  const spikes = S.addStruct(g, 'spikes', 0, MID.cx, MID.cy);
  const e = S.spawnEnemy(g, 'breaker', 2, MID.x, MID.y);
  e.stun = 100;
  const rival = place(g.heroes[AZURE + COG], MID.x + 5, MID.y + 5);
  const mate = place(g.heroes[AMBER + DART], MID.x - 5, MID.y - 5);
  run(g, 1);
  assert.ok(e.hp < e.max);
  assert.ok(rival.hp < rival.max);
  assert.equal(mate.hp, mate.max);
  assert.ok(spikes.hp < spikes.max);
  e.hp = e.max = 2000;
  run(g, 20);
  assert.equal(g.structs.length, 0);
});

// ---------------------------------------------------------------- day and night

test('when the day runs out, night sends an equal pack at every living Ember', () => {
  const g = S.createGame(3);
  g.timer = 0.05;
  run(g, 0.1);
  assert.equal(g.phase, 'night');
  assert.equal(g.wave, 1);
  const per = [0, 0, 0];
  for (const sp of g.spawn) per[sp.team]++;
  assert.ok(per[0] > 0);
  assert.deepEqual(per, [per[0], per[0], per[0]]);
});

test('clearing the night brings dawn: Walls repaired, fresh wrecks, Embers not healed', () => {
  const g = S.createGame(3);
  g.timer = 0.05;
  run(g, 0.1);
  const wall = S.addStruct(g, 'wall', 0, MID.cx, MID.cy);
  wall.hp = 10;
  g.teams[0].ember.hp = 900;
  g.spawn = [];
  g.enemies = [];
  g.wrecks = [];
  run(g, DT);
  assert.equal(g.phase, 'day');
  assert.equal(wall.hp, wall.max);
  assert.ok(g.wrecks.length > 10);
  assert.equal(g.teams[0].ember.hp, 900);
  assert.ok(Math.abs(g.timer - S.DAY_LENGTH) < 0.1);
});

// ---------------------------------------------------------------- engine guarantees

test('the same seed and inputs always produce the same match', () => {
  const script = (g) => ({
    [AMBER + DART]: { mx: Math.cos(g.t), my: Math.sin(g.t), aim: g.t, fire: true },
    [AZURE + COG]: { mx: -1, my: -1, aim: 4, fire: true, q: true },
    [JADE + COG]: { q: true, build: { type: 'wall', cx: 25, cy: 60 } },
  });
  const play = (seed) => {
    const g = S.createGame(seed);
    g.timer = 3;
    return JSON.stringify(run(g, 15, script));
  };
  assert.equal(play(7), play(7));
  assert.notEqual(play(7), play(8));
});

test('garbage input cannot corrupt the match', () => {
  const g = arena();
  const junk = {
    0: 'lol',
    1: { mx: NaN, my: Infinity, aim: 'x', fire: 1, build: { type: 'wall', cx: 1e9, cy: NaN }, remove: 7 },
    2: null,
    3: { q: 1, r: {}, build: 'x', remove: { cx: 'a' } },
  };
  run(g, 0.5, junk);
  const numbers = g.heroes.flatMap((h) => [h.x, h.y, h.aim, h.hp]);
  assert.ok(numbers.every(Number.isFinite));
  assert.ok(g.teams.every((t) => Number.isInteger(t.scrap) && t.scrap >= 0));
});

test('a snapshot is JSON for the client, with a count in place of the spawn queue', () => {
  const g = S.createGame(1);
  g.timer = 0.01;
  run(g, 0.1);
  const snap = JSON.parse(S.snapshot(g));
  assert.equal(snap.heroes.length, 15);
  assert.equal(snap.spawn, undefined);
  assert.equal(snap.pending, g.spawn.length);
  assert.ok(snap.pending > 0);
  const sentry = S.addStruct(g, 'turret', 0, 30, 30);
  sentry.ttl = 1e-13; // a Sentry's last tick, by the sum's rounding
  assert.ok(JSON.parse(S.snapshot(g)).structs.find((st) => st.id === sentry.id).ttl > 0, 'not 0: that is a Turret which stays, and links');
  assert.ok(!S.snapshot(Object.assign(g, { onlyEclipse: 'volatile' })).includes('onlyEclipse'), 'what the balance harness sets on a match is not sent either');
});

test('a ping stands on the caller\'s team for eight seconds; a hero that is down can make one; nothing else is taken for one', () => {
  const g = arena(), dart = g.heroes[AMBER + DART];
  assert.ok(g.teams.every((T) => T.ping === undefined), 'a new match has none, so none is in the snapshot');
  run(g, DT, { [dart.i]: { ping: 'core' } });
  assert.deepEqual([g.teams[0].ping.kind, Math.round(g.teams[0].ping.ttl)], ['core', S.PING_TTL]);
  assert.ok(g.teams[1].ping === undefined && g.teams[2].ping === undefined, 'only its own team');
  run(g, 5);
  Object.assign(dart, { alive: false, hp: 0, respawn: 100 });
  run(g, DT, { [dart.i]: { ping: 'raid' } });
  assert.deepEqual([g.teams[0].ping.kind, Math.round(g.teams[0].ping.ttl)], ['raid', S.PING_TTL], 'a new call takes the old one\'s place, with its own eight seconds');
  run(g, S.PING_TTL);
  assert.ok(g.teams[0].ping === undefined, 'and then it is gone from the state, not left there empty');
  for (const junk of ['attack', 7, true, null, {}, ['core']]) run(g, DT, { [dart.i]: { ping: junk } });
  assert.ok(g.teams[0].ping === undefined, 'only the three known calls count');
});

// ---------------------------------------------------------------- Anvil's shield

test('only Anvil carries a shield, and it soaks damage before health does', () => {
  const g = arena();
  assert.deepEqual(g.heroes.slice(0, 4).map((h) => h.shieldMax), [S.HEROES.anvil.shield.max, 0, 0, 0]);
  const anvil = place(g.heroes[AMBER + ANVIL], MID.x, MID.y);
  S.spawnEnemy(g, 'skitter', 0, MID.x + 20, MID.y);
  run(g, 0.2);
  assert.equal(anvil.shield, anvil.shieldMax - S.ENEMIES.skitter.dmg);
  assert.equal(anvil.hp, anvil.max);
});

test('a hit bigger than the shield spills into health', () => {
  const g = arena();
  const anvil = place(g.heroes[AMBER + ANVIL], MID.x, MID.y);
  Object.assign(anvil, { shield: 3, shieldCd: 1 }); // hit a moment ago, so not refilling
  S.spawnEnemy(g, 'skitter', 0, MID.x + 20, MID.y);
  run(g, 0.2);
  assert.equal(anvil.shield, 0);
  assert.equal(anvil.hp, anvil.max - (S.ENEMIES.skitter.dmg - 3));
});

test('the shield refills only after a spell without taking damage', () => {
  const g = arena();
  const anvil = place(g.heroes[AMBER + ANVIL], MID.x, MID.y);
  const { delay, rate } = S.HEROES.anvil.shield;
  S.spawnEnemy(g, 'skitter', 0, MID.x + 20, MID.y);
  run(g, 0.2);
  g.enemies = [];
  anvil.shield = 0;
  run(g, delay - 0.5);
  assert.equal(anvil.shield, 0, 'still waiting');
  run(g, 1.5);
  assert.ok(Math.abs(anvil.shield - rate) < rate * 0.4, `about one second of refill, got ${anvil.shield}`);
  run(g, 10);
  assert.equal(anvil.shield, anvil.shieldMax, 'and it stops at full');
});

test('a respawned Anvil comes back with a full shield', () => {
  const g = arena();
  const anvil = g.heroes[AMBER + ANVIL];
  Object.assign(anvil, { alive: false, hp: 0, shield: 0, respawn: 0.1 });
  run(g, 0.2);
  assert.equal(anvil.alive, true);
  assert.equal(anvil.shield, anvil.shieldMax);
});

test('a match keeps one colour mood from start to finish, and seeds in a row take each mood in turn', () => {
  const g = S.createGame(7);
  const mood = g.mood;
  for (let n = 0; n < 600; n++) S.step(g, [], DT);
  assert.equal(g.mood, mood);
  assert.deepEqual([7, 8, 9].map((seed) => S.createGame(seed).mood).sort(), [0, 1, 2]);
});

// ---------------------------------------------------------------- Shield Generator and Forge

test('a Shield Generator, once built, gives friendly heroes in its field a barrier that soaks damage', () => {
  const g = arena(), D = S.STRUCTS.shield;
  const dart = place(g.heroes[AMBER + DART], MID.x, MID.y);
  const rival = place(g.heroes[AZURE + DART], MID.x + 40, MID.y + 40);
  const far = place(g.heroes[AMBER + PATCH], MID.x + 40 + D.radius + 20, MID.y);
  S.addStruct(g, 'shield', 0, MID.cx + 1, MID.cy); // one cell east: 40 from dart and rival, just out of reach of far
  run(g, D.buildTime - 0.5);
  assert.equal(dart.shieldMax, 0, 'nothing while it is still being built');
  run(g, 0.5 + D.absorb / D.rate + 0.1);
  assert.equal(dart.shield, D.absorb, 'the barrier fills');
  assert.equal(rival.shieldMax, 0, 'a rival in the field gets nothing');
  assert.equal(far.shieldMax, 0, 'nor does a teammate outside it');

  S.spawnEnemy(g, 'skitter', 0, MID.x - 20, MID.y);
  run(g, 0.2);
  assert.equal(dart.shield, D.absorb - S.ENEMIES.skitter.dmg);
  assert.equal(dart.hp, dart.max, 'the barrier took the hit');

  g.enemies = [];
  place(dart, MID.x - 300, MID.y);
  run(g, DT);
  assert.deepEqual([dart.shieldMax, dart.shield], [D.absorb, D.absorb - S.ENEMIES.skitter.dmg], 'barrier lingers on leaving the field');
  run(g, D.linger - 0.5);
  assert.equal(dart.shield, D.absorb - S.ENEMIES.skitter.dmg, 'still held within linger window without refilling');
  // Taking damage outside does not refill above base max, and breaking the retained barrier drops it immediately.
  dart.shield = 5;
  dart.shieldCd = 0;
  run(g, 0.2);
  assert.equal(dart.shield, 5, 'retained barrier does not refill outside the field');
  S.spawnEnemy(g, 'skitter', 0, dart.x + 20, dart.y);
  run(g, 0.2);
  assert.deepEqual([dart.shieldMax, dart.shield], [0, 0], 'breaking the retained portion drops it at once');
  // Re-enter, leave with full barrier, and let linger expire naturally after 5 s.
  g.enemies = [];
  place(dart, MID.x, MID.y);
  run(g, D.delay + D.absorb / D.rate + 0.2);
  assert.equal(dart.shield, D.absorb);
  place(dart, MID.x - 300, MID.y);
  run(g, D.linger + 0.2);
  assert.deepEqual([dart.shieldMax, dart.shield], [0, 0], 'barrier expires after linger window');
});

test('a Forge carries the same field: teammates beside it gain the barrier until it goes down', () => {
  const g = arena(), D = S.STRUCTS.shield;
  const forge = place(g.heroes[AMBER + FORGE], MID.x, MID.y);
  const mate = place(g.heroes[AMBER + DART], MID.x + 50, MID.y);
  const rival = place(g.heroes[AZURE + DART], MID.x - 50, MID.y);
  run(g, DT);
  assert.deepEqual([forge.shieldMax, mate.shieldMax, rival.shieldMax], [D.absorb, D.absorb, 0]);
  run(g, D.absorb / D.rate + 0.1);
  assert.deepEqual([forge.shieldMax, mate.shieldMax, rival.shieldMax], [D.absorb, D.absorb, 0]);
  Object.assign(forge, { alive: false, hp: 0, respawn: 5, fieldShield: 0, fieldTtl: 0 });
  run(g, DT);
  assert.equal(mate.shieldMax, D.absorb, 'teammate retains lingering barrier when Forge goes down');
  run(g, D.linger + 0.1);
  assert.equal(mate.shieldMax, 0, 'expires after linger window');
  run(g, DT);
  assert.equal(mate.shieldMax, 0);
});

test('Reforge repairs the team\'s own structures in reach, and is not spent when nothing needs it', () => {
  const g = arena(), q = S.HEROES.forge.q, me = AMBER + FORGE;
  const forge = place(g.heroes[me], MID.x, MID.y);
  const wall = S.addStruct(g, 'wall', 0, MID.cx + 2, MID.cy), far = S.addStruct(g, 'wall', 0, MID.cx + 8, MID.cy);
  const theirs = S.addStruct(g, 'wall', 1, MID.cx - 2, MID.cy);
  run(g, DT, { [me]: { q: true } });
  assert.equal(forge.qCd, 0, 'nothing damaged: the cooldown is kept');
  for (const st of [wall, far, theirs]) st.hp = 50;
  run(g, DT, { [me]: { q: true } });
  assert.deepEqual([wall.hp, far.hp, theirs.hp], [50 + q.repair, 50, 50], 'only its own team\'s, only in reach');
  assert.equal(forge.qCd, q.cd);
  assert.ok(forge.ult > 0, 'repairing charges Aegis');
});

test('the burst of a hero\'s Q or R names its hero, so that hero\'s client can tell it from a teammate\'s', () => {
  const g = arena(), me = AMBER + ANVIL;
  place(g.heroes[me], MID.x, MID.y).ult = 100;
  run(g, DT, { [me]: { q: true, r: true } });
  assert.deepEqual(g.fx.map((f) => [f.kind, f.owner]), [['ring', me], ['ult', me]]);
  g.fx.length = 0;
  S.spawnEnemy(g, 'skitter', 0, MID.x + 120, MID.y).hp = 0.1;
  g.heroes[me].aim = 0;
  for (let k = 0; k < 60 && !g.fx.length; k++) run(g, DT, { [me]: { fire: true, aim: 0 } });
  assert.ok(g.fx.length && g.fx.every((f) => f.owner === undefined), 'nothing else carries one: it would only be bytes in every snapshot');
});

test('canCast, heroSpeed and heroFireMult say what step itself will do (the client predicts by them)', () => {
  const g = arena(), anvil = place(g.heroes[AMBER + ANVIL], MID.x, MID.y), forge = place(g.heroes[AMBER + FORGE], MID.x, MID.y);
  assert.equal(S.canCast(g, anvil, 'q'), true);
  assert.equal(S.canCast(g, anvil, 'r'), false, 'no charge yet');
  anvil.ult = 100;
  assert.equal(S.canCast(g, anvil, 'r'), true);
  anvil.qCd = 2;
  assert.equal(S.canCast(g, anvil, 'q'), false, 'cooling down');
  Object.assign(anvil, { qCd: 0, stun: 0.5 });
  assert.deepEqual([S.canCast(g, anvil, 'q'), S.canCast(g, anvil, 'r')], [false, false], 'stunned');
  Object.assign(anvil, { stun: 0, alive: false });
  assert.deepEqual([S.canCast(g, anvil, 'q'), S.canCast(g, anvil, 'r')], [false, false], 'down');

  const wall = S.addStruct(g, 'wall', 0, MID.cx + 2, MID.cy);
  assert.equal(S.canCast(g, forge, 'q'), false, 'Reforge with nothing to mend');
  wall.hp -= 1;
  assert.equal(S.canCast(g, forge, 'q'), true);
  assert.equal(S.canCast(g, { ...forge, x: forge.x + 2000 }, 'q'), false, 'asked of another spot: out of reach');

  const dart = g.heroes[AMBER + DART];
  assert.equal(S.heroSpeed(dart), S.HEROES.dart.speed);
  assert.equal(S.heroFireMult(dart), 1);
  Object.assign(dart, { rush: 1, overdrive: 1 });
  assert.equal(S.heroSpeed(dart), S.HEROES.dart.speed * S.POWERUPS.rush.speed);
  assert.equal(S.heroFireMult(dart), S.HEROES.dart.r.mult);
});

test('Triage: a Patch walks a fifth faster towards an injured teammate, and no faster otherwise', () => {
  const g = arena(), T = S.HEROES.patch.triage, base = S.HEROES.patch.speed;
  const patch = place(g.heroes[AMBER + PATCH], MID.x, MID.y), mate = place(g.heroes[AMBER + COG], MID.x + 200, MID.y);
  assert.equal(S.heroSpeed(patch, g, 1, 0), base, 'nobody is hurt');
  mate.hp = mate.max * T.below - 1;
  assert.equal(S.heroSpeed(patch, g, 1, 0), base * T.speed, 'straight at a teammate under half health');
  assert.equal(S.heroSpeed(patch, g, -1, 0), base, 'walking straight away from them');
  assert.equal(S.heroSpeed(patch, g, 0, 1), base, 'or across: circling is not going to them');
  assert.equal(S.heroSpeed(patch, g, 0.5, 0.3), base * T.speed, 'a little off the line still is, and at any pace');
  assert.equal(S.heroSpeed({ ...patch, x: mate.x + 200 }, g, -1, 0), base * T.speed, 'asked of a copy standing elsewhere, as the client asks: it is the way from there that counts');
  Object.assign(mate, { alive: false, hp: 0 });
  assert.equal(S.heroSpeed(patch, g, 1, 0), base, 'a teammate who is down is not a patient');
  Object.assign(mate, { alive: true, hp: mate.max * T.below - 1 });
  assert.equal(S.heroSpeed(patch, g, 0, 0), base, 'standing still');
  assert.equal(S.heroSpeed(patch), base, 'asked without the match and the move, it is the plain speed as before');
  assert.equal(S.heroSpeed(g.heroes[AMBER + DART], g, 1, 0), S.HEROES.dart.speed, 'only the Patch has it');
  const rival = place(g.heroes[AZURE + COG], MID.x - 200, MID.y);
  rival.hp = 1;
  assert.equal(S.heroSpeed(patch, g, -1, 0), base, 'a hurt rival is nobody\'s patient');
  run(g, 0.5, { [patch.i]: { mx: 1, my: 0 } });
  assert.ok(Math.abs(patch.x - (MID.x + base * T.speed * 0.5)) < 0.01, 'and step moves it by that speed');
});

test('Aegis halves the damage the whole team takes, for as long as it lasts', () => {
  const g = arena(), r = S.HEROES.forge.r, bite = S.ENEMIES.skitter.dmg;
  const dart = place(g.heroes[AMBER + DART], MID.x, MID.y);
  const hitTaken = () => {
    dart.hp = dart.max;
    S.spawnEnemy(g, 'skitter', 0, MID.x + 20, MID.y);
    run(g, 0.2);
    g.enemies = [];
    return dart.max - dart.hp;
  };
  g.heroes[AMBER + FORGE].ult = 100;
  run(g, DT, { [AMBER + FORGE]: { r: true } }); // from its post, far from the Dart
  assert.equal(hitTaken(), bite * r.taken);
  run(g, r.time);
  assert.equal(hitTaken(), bite, 'full damage again once it runs out');
});

test('shotHit names what a shot has run into: a rival Wall but not its own team\'s, an AI enemy, a rival hero', () => {
  const g = S.createGame(1), shot = (team, x, y) => ({ x, y, team });
  const wall = S.addStruct(g, 'wall', 0, 40, 40);
  assert.equal(S.shotHit(g, shot(0, wall.x, wall.y)), null, 'a team shoots through its own Walls');
  assert.equal(S.shotHit(g, shot(1, wall.x, wall.y)).st, wall);
  assert.equal(S.shotHit(g, shot(-1, wall.x, wall.y)).st, wall, 'AI shots are stopped by everyone\'s');
  const e = S.spawnEnemy(g, 'skitter', 0, 1500, 1500);
  assert.equal(S.shotHit(g, shot(0, 1505, 1500)).e, e);
  assert.equal(S.shotHit(g, shot(-1, 1505, 1500)), null, 'AI shots pass AI enemies');
  const rival = g.heroes[AZURE];
  assert.equal(S.shotHit(g, shot(0, rival.x, rival.y)).h, rival);
  assert.equal(S.shotHit(g, shot(1, rival.x, rival.y)), null, 'no friendly fire');
  assert.equal(S.shotHit(g, shot(0, g.teams[2].ember.x, g.teams[2].ember.y)).ember, 2);
});

test('endless mode plays on with one Ember left, and ends when it falls with the last to fall as winner', () => {
  const g = arena();
  g.endless = true;
  g.teams[0].ember.hp = 0;
  g.teams[2].ember.hp = 0;
  run(g, DT);
  assert.equal(g.phase, 'day', 'one Ember left: not over');
  S.startNight(g);
  assert.ok(g.spawn.every((sp) => sp.team === 1) && g.spawn.length > 0, 'the nights keep coming, for the team that is left');
  g.teams[1].ember.hp = 0;
  run(g, DT);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, 1);

  const draw = arena();
  draw.endless = true;
  for (const T of draw.teams) T.ember.hp = 0;
  run(draw, DT);
  assert.equal(draw.phase, 'over');
  assert.equal(draw.winner, -1, 'all falling together is a draw');
});

test('endless mode climbs in difficulty at a gentler pace, night for night', () => {
  const night5 = (endless) => {
    const g = arena();
    g.endless = endless;
    g.wave = 4;
    S.startNight(g);
    return { pack: g.spawn.length, hp: S.spawnEnemy(g, 'skitter', 0, 1500, 1500).max, dmg: S.enemyDmg(g, 'skitter') };
  };
  const normal = night5(false), endless = night5(true), first = S.ENEMIES.skitter;
  assert.ok(endless.pack < normal.pack && endless.hp < normal.hp && endless.dmg < normal.dmg, 'easier than a normal fifth night');
  assert.ok(endless.hp > first.hp && endless.dmg > first.dmg, 'but harder than the first');
});

test('dash, which the client borrows to predict its own, blinks the way the hero moves or else the way it aims', () => {
  const g = S.createGame(1), h = { x: 1800, y: 1500, aim: Math.PI / 2, team: 0 }, far = S.HEROES.dart.q.dist;
  S.dash(g, h, 1, 0);
  assert.ok(Math.abs(h.x - (1800 + far)) < 1e-6 && h.y === 1500);
  S.dash(g, h, 0, 0);
  assert.ok(Math.abs(h.y - (1500 + far)) < 1e-6, 'standing still: along the aim');
  const wall = S.addStruct(g, 'wall', 1, Math.floor(h.x / S.CELL) + 2, Math.floor(h.y / S.CELL));
  S.dash(g, h, 1, 0);
  assert.ok(h.x < wall.x - S.CELL / 2, 'a rival Wall stops it');
});

// ---------------------------------------------------------------- tier-2 upgrades

test('ordering the same structure upgrades it twice and recycling accounts for all three payments', () => {
  const g = arena();
  const me = AMBER + ANVIL, T = g.teams[0], cell = { cx: MID.cx + 2, cy: MID.cy };
  place(g.heroes[me], MID.x, MID.y);
  T.scrap = 200;
  const order = (type, who = me) => run(g, DT, { [who]: { build: { type, ...cell } } });
  order('turret');
  const st = g.structs[0], sv = g.sv;
  st.hp = 10;
  assert.equal(S.canBuild(g, me, 'wall', cell.cx, cell.cy), 'occupied', 'a different structure is not an upgrade');
  place(g.heroes[AZURE + ANVIL], MID.x, MID.y + 60);
  assert.equal(S.canBuild(g, AZURE + ANVIL, 'turret', cell.cx, cell.cy), 'occupied', 'nor is a rival\'s order');
  T.scrap = S.STRUCTS.turret.cost - 1;
  assert.equal(S.canBuild(g, me, 'turret', cell.cx, cell.cy), 'scrap');
  T.scrap = 100;
  order('turret');
  assert.deepEqual([g.structs.length, st.tier, st.max, st.hp, T.scrap, g.sv], [1, 2, S.STRUCTS.turret.hp * 1.5, S.STRUCTS.turret.hp * 1.5, 100 - S.STRUCTS.turret.cost, sv], 'the same structure, mended and tougher; nothing was added, so no rebuild of the cache');
  T.scrap = 59;
  assert.equal(S.canBuild(g, me, 'turret', cell.cx, cell.cy), 'scrap');
  T.scrap++;
  order('turret');
  assert.deepEqual([st.tier, st.max, st.hp, st.cost, T.scrap, st.placedAt], [3, 330, 330, 140, 0, g.t]);
  assert.equal(S.canBuild(g, me, 'turret', cell.cx, cell.cy), 'occupied');
  g.t += 64;
  run(g, DT, { [me]: { remove: cell } });
  assert.equal(T.scrap, 84, '60% of all three payments');
});

test('Tier 3 charges the rounded discounted upgrade cost, preserves Fortifier once and keeps damaged refund age', () => {
  const g = arena(), h = place(g.heroes[COG], MID.x, MID.y), T = g.teams[0];
  const build = { type: 'turret', cx: MID.cx + 1, cy: MID.cy };
  h.relics = ['fortifier'];
  T.scrap = 91;
  assert.equal(S.upgradeCost('cog', 'turret', 2, h), 26);
  assert.equal(S.upgradeCost('cog', 'turret', 3, h), 39);
  assert.equal(S.upgradeCost('cog', 'wall', 3, h), 9, 'round the base price first');
  const order = () => S.step(g, { [COG]: { build } });
  order();
  order();
  const st = g.structs[0], placedAt = st.placedAt;
  g.t += 64;
  st.hp--;
  order();
  assert.deepEqual([st.tier, st.cost, T.scrap, st.placedAt], [3, 91, 0, placedAt]);
  approx(st.max, 150 * 1.2 * 2.2);
  assert.equal(st.hp, st.max);
  S.step(g, { [COG]: { remove: build } });
  assert.equal(T.scrap, Math.floor(91 * 0.6));
});

test('Tier 3 Walls reflect eight damage once per AI melee strike', () => {
  for (const tier of [2, 3]) {
    const g = arena(), st = S.addStruct(g, 'wall', 0, MID.cx, MID.cy);
    st.tier = tier;
    place(g.heroes[DART], MID.x + 60, MID.y);
    const e = S.spawnEnemy(g, 'skitter', 0, MID.x - 30, MID.y);
    S.step(g);
    assert.ok(st.hp < st.max);
    assert.equal(e.hp, e.max - (tier === 3 ? 8 : 0));
    const hp = e.hp;
    S.step(g);
    assert.equal(e.hp, hp, 'no reflection on attack cooldown');
  }
});

test('Tier 3 Turrets reach 40 units farther, including projectile travel', () => {
  for (const [tier, distance, fires] of [[2, 300, false], [3, 319, true], [3, 321, false]]) {
    const g = arena(), st = S.addStruct(g, 'turret', 0, MID.cx, MID.cy);
    st.tier = tier;
    const e = S.spawnEnemy(g, 'skitter', 0, MID.x + distance, MID.y);
    e.stun = 1;
    run(g, 0.5);
    approx(e.max - e.hp, fires ? S.STRUCTS.turret.dmg * 2.2 : 0);
  }
});

test('Tier 3 Spikes slow AI enemies briefly after contact and preserve longer slows', () => {
  const g = arena(), st = S.addStruct(g, 'spikes', 0, MID.cx, MID.cy);
  st.tier = 3;
  const e = S.spawnEnemy(g, 'skitter', 0, MID.x, MID.y);
  S.step(g);
  approx(e.frost, 0.25);
  approx(gap(e, MID), S.ENEMIES.skitter.speed * (1 - S.STRUCTS.frost.slow) * DT);
  e.frost = 0.5;
  S.step(g);
  approx(e.frost, 0.5 - DT);
  place(e, MID.x + 100, MID.y);
  run(g, 0.5);
  assert.ok(e.frost === undefined);
});

test('Tier 3 Shield Generators lend a six-second barrier after leaving the field', () => {
  const g = arena(), h = place(g.heroes[DART], MID.x, MID.y);
  Object.assign(S.addStruct(g, 'shield', 0, MID.cx + 1, MID.cy), { tier: 3, wait: 0 });
  run(g, 5);
  approx(h.shield, 110);
  assert.equal(h.fieldTtl, 6);
  place(h, MID.x - 200, MID.y);
  run(g, 5.9);
  approx(h.shieldMax, 110);
  run(g, 0.2);
  assert.equal(h.shieldMax, 0);
});

test('a structure still being built, and a Sentry, cannot be upgraded', () => {
  const g = arena();
  const me = AMBER + COG, T = g.teams[0];
  place(g.heroes[me], MID.x, MID.y);
  T.scrap = 500;
  run(g, DT, { [me]: { build: { type: 'shield', cx: MID.cx + 2, cy: MID.cy } } });
  assert.equal(S.canBuild(g, me, 'shield', MID.cx + 2, MID.cy), 'occupied', 'not until it works');
  run(g, S.STRUCTS.shield.buildTime + DT);
  assert.equal(S.canBuild(g, me, 'shield', MID.cx + 2, MID.cy), null);
  run(g, DT, { [me]: { q: true } });
  const sentry = g.structs.find((st) => st.ttl > 0);
  assert.equal(S.canBuild(g, me, 'turret', sentry.cx, sentry.cy), 'occupied');
});

test('an upgraded Turret, Spikes and Shield Generator each do half as much more', () => {
  const g = arena();
  const me = AMBER + DART, h = place(g.heroes[me], MID.x, MID.y), T = g.teams[0];
  T.scrap = 1000;
  const twice = (type, cx) => {
    run(g, DT, { [me]: { build: { type, cx, cy: MID.cy } } });
    run(g, 3); // a Shield Generator takes two seconds to build
    run(g, DT, { [me]: { build: { type, cx, cy: MID.cy } } });
    return g.structs.find((st) => st.cx === cx);
  };
  assert.equal(h.shieldMax, 0);
  assert.equal(twice('shield', MID.cx + 1).tier, 2);
  run(g, DT);
  assert.equal(h.shieldMax, S.STRUCTS.shield.absorb * 1.5, 'the field of an upgraded generator lends a barrier of 75');

  const spikes = twice('spikes', MID.cx + 4), turret = twice('turret', MID.cx - 2);
  const foe = S.spawnEnemy(g, 'breaker', 0, spikes.x, spikes.y);
  foe.stun = 100;
  const before = foe.hp;
  run(g, DT);
  assert.ok(Math.abs(before - foe.hp - (S.STRUCTS.spikes.dps + foe.max * 0.02) * 1.5 * DT) < 1e-9, 'Spikes cut half as deep again');
  run(g, 0.2);
  const shot = g.shots.find((sh) => sh.owner === -1 && sh.team === 0);
  assert.equal(shot.dmg, S.STRUCTS.turret.dmg * 1.5, `the Turret (tier ${turret.tier}) hits half as hard again`);
});

// ---------------------------------------------------------------- Eclipses

test('every third night falls under an Eclipse, never the same one twice running, and it lifts at dawn', () => {
  const nights = (g, n) => {
    const seen = [];
    for (let k = 1; k <= n; k++) {
      S.startNight(g);
      seen.push(g.eclipse);
      g.spawn = [];
      S.startDay(g);
      assert.equal(g.eclipse, null, 'dawn lifts it');
    }
    return seen;
  };
  const seen = nights(arena(7), 90);
  seen.forEach((id, k) => assert.equal(id !== null, (k + 1) % 3 === 0, `night ${k + 1}`));
  const had = seen.filter(Boolean);
  assert.ok(had.every((id) => S.ECLIPSE_IDS.includes(id)));
  assert.ok(had.every((id, k) => id !== had[k - 1]), `no two running the same: ${had}`);
  assert.equal(new Set(had).size, 9, 'all nine Eclipses come up');
  assert.deepEqual(S.ECLIPSE_IDS, ['blood_moon', 'iron_tide', 'ash_storm', 'volatile', 'solar_flare', 'phantom_fog', 'twin_moon', 'shroud_fall', 'tide_surge']);

  const endless = nights(Object.assign(arena(7), { endless: true }), 16).map((id) => id !== null);
  assert.deepEqual(endless.slice(8), [true, false, false, true, false, true, true, true], 'endless mode: nights 9, 12, 14, 15 and 16 of 9 to 16');
});

test('a match told to play one Eclipse has it on every Eclipse night, and no match is told so unless something sets it', () => {
  assert.equal(S.createGame(1).onlyEclipse, undefined, 'off in a match as it is made');
  const g = Object.assign(arena(), { onlyEclipse: 'volatile', wave: 2 }), seen = [];
  for (let night = 3; night <= 8; night++) {
    S.startNight(g);
    seen.push(g.eclipse);
    S.startDay(g);
  }
  assert.deepEqual(seen, ['volatile', null, null, 'volatile', null, null], 'nights 3 and 6: the same one twice running, which the game by itself never does');
});

test('Blood Moon: AI enemies move a quarter faster and pick up heroes from 60% further off', () => {
  const walked = (eclipse) => {
    const g = Object.assign(arena(), { eclipse });
    const e = S.spawnEnemy(g, 'skitter', 0, MID.x, MID.y);
    run(g, 1);
    return gap(e, MID);
  };
  assert.ok(Math.abs(walked('blood_moon') / walked(null) - 1.25) < 1e-6);

  const chases = (eclipse) => {
    const g = Object.assign(arena(), { eclipse });
    const e = S.spawnEnemy(g, 'skitter', 0, MID.x, MID.y);
    const hero = place(g.heroes[JADE + DART], MID.x, MID.y + S.AGGRO * 1.5); // away from the way to Amber's Ember
    const before = gap(e, hero);
    run(g, 0.5);
    return gap(e, hero) < before - 20;
  };
  assert.deepEqual([chases(null), chases('blood_moon')], [false, true]);
});

test('Iron Tide: twice the Breakers, and AI enemies hit structures a quarter harder but Embers as before', () => {
  let tides = 0;
  for (let seed = 1; seed <= 60; seed++) { // nine Eclipses now: the first Iron Tide of a third night is seed 52
    const g = arena(seed);
    g.wave = 2;
    S.startNight(g);
    const breakers = g.spawn.filter((sp) => sp.team === 0 && sp.type === 'breaker').length;
    assert.equal(breakers, g.eclipse === 'iron_tide' ? 4 : 2, `seed ${seed}, ${g.eclipse}`);
    tides += g.eclipse === 'iron_tide';
  }
  assert.ok(tides > 0, 'some seed gave an Iron Tide');

  const slammed = (eclipse) => {
    const g = Object.assign(arena(), { eclipse });
    const wall = S.addStruct(g, 'wall', 0, MID.cx + 2, MID.cy);
    S.spawnEnemy(g, 'colossus', 0, MID.x, MID.y).slam = DT / 2; // its ground-slam goes off on the first tick
    run(g, DT);
    return wall.max - wall.hp;
  };
  const slam = S.ENEMIES.colossus.dmg * S.ENEMIES.colossus.structMult;
  assert.deepEqual([slammed(null), slammed('iron_tide')], [slam, slam * 1.25]);

  const g = Object.assign(arena(), { eclipse: 'iron_tide' }), em = g.teams[0].ember;
  strandAmber(g);
  S.spawnEnemy(g, 'skitter', 0, em.x + S.EMBER_R + 12, em.y);
  run(g, 0.1);
  assert.equal(em.max - em.hp, S.ENEMIES.skitter.dmg, 'the Ember takes the usual bite');
});

test('Ash Storm: Turrets see three quarters as far, and AI enemies come with a shield that goes before their health', () => {
  const fires = (eclipse, away) => {
    const g = Object.assign(arena(), { eclipse });
    S.addStruct(g, 'turret', 0, MID.cx, MID.cy);
    S.spawnEnemy(g, 'breaker', 0, MID.x + away, MID.y).stun = 100;
    run(g, 0.5);
    return g.shots.length > 0;
  };
  const range = S.STRUCTS.turret.range;
  assert.deepEqual([fires(null, range * 0.9), fires('ash_storm', range * 0.9), fires('ash_storm', range * 0.7)], [true, false, true]);

  const g = Object.assign(arena(), { eclipse: 'ash_storm' });
  const spikes = S.addStruct(g, 'spikes', 0, MID.cx, MID.cy);
  const e = S.spawnEnemy(g, 'breaker', 0, spikes.x, spikes.y);
  e.stun = 100;
  assert.equal(e.shield, 26, 'on a first night, the shield in the table');
  run(g, 0.5);
  const damage = (ticks) => (30 + e.max * 0.02) * DT * (1 + (ticks - 1) * 1.15);
  approx(e.shield, 26 - damage(30));
  assert.equal(e.hp, e.max);
  run(g, 1);
  assert.ok(e.shield === undefined);
  approx(e.max - e.hp, damage(90) - 26);
  assert.equal(S.spawnEnemy(Object.assign(arena(), { eclipse: null }), 'breaker', 0, MID.x, MID.y).shield, undefined, 'no shield on another night');
});

test('an Ash Storm\'s shield and a Volatile burst grow with the night, at half pace in endless mode', () => {
  const A = S.ECLIPSES.ash_storm, V = S.ECLIPSES.volatile, on = (wave, more) => Object.assign(arena(), { wave, ...more });
  assert.deepEqual([1, 3, 6, 9].map((wave) => S.ashShield(on(wave))), [26, 34, 46, 57], 'under the old flat 35 on night 3, the first with an Eclipse, and over it from night 6');
  assert.equal(S.ashShield(on(9, { endless: true })), Math.round(A.shield * (1 + A.shieldGrow * 4)), 'night 9 of an endless match is as hard as night 5');
  assert.equal(S.spawnEnemy(on(6, { eclipse: 'ash_storm' }), 'skitter', 0, MID.x, MID.y).shield, 46, 'which is what an AI enemy arrives with');
  for (const [wave, blast] of [[1, 22], [3, 24.2], [6, 27.5], [9, 30.8]]) assert.ok(Math.abs(S.volatileBlast(on(wave)) - blast) < 1e-9, `night ${wave}: ${S.volatileBlast(on(wave))}`);
  assert.ok(Math.abs(S.volatileBlast(on(9, { endless: true })) - V.blast * (1 + V.blastGrow * 4)) < 1e-9);

  const g = on(6, { eclipse: 'volatile' });
  const spikes = S.addStruct(g, 'spikes', 0, MID.cx, MID.cy);
  const e = S.spawnEnemy(g, 'skitter', 0, spikes.x, spikes.y);
  Object.assign(e, { stun: 100, hp: 10 });
  const dart = place(g.heroes[AZURE + DART], spikes.x, spikes.y + V.r - 5), out = place(g.heroes[JADE + DART], spikes.x, spikes.y - V.r - 5);
  run(g, 0.5);
  assert.ok(e.dead && Math.abs(dart.max - dart.hp - 27.5) < 1e-9, `the burst on night 6 does ${dart.max - dart.hp}`);
  assert.equal(out.hp, out.max, 'and reaches no further than it did');
});

test('every rule an Eclipse brings that is not a number is registered against that Eclipse', () => {
  assert.deepEqual(Object.keys(S.ECLIPSE_HOOKS), ['ash_storm', 'volatile', 'solar_flare', 'phantom_fog', 'twin_moon', 'shroud_fall', 'tide_surge']);
  for (const [id, hooks] of Object.entries(S.ECLIPSE_HOOKS)) {
    assert.ok(id in S.ECLIPSES, id);
    for (const [when, fn] of Object.entries(hooks)) assert.ok(['spawn', 'death', 'vision', 'day', 'pack', 'night'].includes(when) && typeof fn === 'function', `${id}.${when}`);
  }
});

test('a Volatile chain of any length goes off in one tick without a deeper stack, and a structure that falls to it costs its neighbours nothing', () => {
  // 8000 AI enemies in one spot, each a burst from death: as calls within calls that is 16000 frames, more than the stack holds.
  const g = Object.assign(arena(), { eclipse: 'volatile' }), N = 8000;
  strandAmber(g);
  const pack = Array.from({ length: N }, () => Object.assign(S.spawnEnemy(g, 'skitter', 0, MID.x, MID.y), { hp: 9 })); // under the 9.9 a burst does to an AI enemy
  const frail = S.addStruct(g, 'wall', 1, MID.cx + 1, MID.cy), wall = S.addStruct(g, 'wall', 1, MID.cx - 1, MID.cy), turret = S.addStruct(g, 'turret', 1, MID.cx, MID.cy + 1);
  frail.hp = 10; // falls to the first burst, while the loop over the structures is on it
  Object.assign(wall, { hp: 1e7, max: 1e7 });
  Object.assign(turret, { hp: 1e7, max: 1e7 });
  const scrap = g.teams[0].scrap, sv = g.sv;
  pack[0].dead = true;
  S.ECLIPSE_HOOKS.volatile.death(g, pack[0], 0);
  assert.ok(pack.every((e) => e.dead), 'the first burst set off all the rest');
  assert.equal(g.teams[0].scrap - scrap, (N - 1) * S.ENEMIES.skitter.bounty, 'each paid to the team that started it, at its plain bounty');
  assert.equal(g.fx.filter((f) => f.kind === 'blast').length, N, 'one burst each');
  assert.ok(frail.dead && !g.structs.includes(frail) && g.sv === sv + 1, 'the frail Wall is gone, and the structures are known to have changed');
  const took = [wall, turret].map((st) => Math.round((st.max - st.hp) / S.volatileBlast(g)));
  assert.deepEqual(took, [N, N], 'and the Wall and the Turret beside it were hit by every burst, none skipped');

  // A second chain in the same match starts clean: nothing was left waiting from the first.
  const [a, b] = [0, 1].map(() => Object.assign(S.spawnEnemy(g, 'skitter', 0, MID.x + 400, MID.y), { hp: 9 }));
  a.dead = true;
  S.ECLIPSE_HOOKS.volatile.death(g, a, 0);
  assert.ok(b.dead);
});

test('Volatile: a dying AI enemy bursts, hurting heroes and structures near it in full and other AI enemies at 45% (in chains) but no Ember; a kill pays one more Scrap, a death in the chain does not', () => {
  const g = Object.assign(arena(), { eclipse: 'volatile' }), em = g.teams[0].ember, V = S.ECLIPSES.volatile;
  strandAmber(g);
  const spikes = S.addStruct(g, 'spikes', 0, em.x / S.CELL + 1, em.y / S.CELL); // 63 from the Ember's middle: inside every burst below
  const a = S.spawnEnemy(g, 'skitter', 0, spikes.x, spikes.y);
  const b = S.spawnEnemy(g, 'skitter', 0, spikes.x, spikes.y - 50);
  const c = S.spawnEnemy(g, 'skitter', 0, spikes.x, spikes.y + 30); // off the Spikes; 30 from a, 80 from b: in reach of the first burst only
  a.stun = b.stun = c.stun = 100;
  b.hp = 9; // the first burst is enough to set it off
  const wall = S.addStruct(g, 'wall', 2, spikes.cx + 1, spikes.cy); // 40 from a, 64 from b
  const dart = place(g.heroes[AZURE + DART], spikes.x, spikes.y + 50); // 50 from a, 100 from b
  const far = place(g.heroes[JADE + DART], spikes.x, spikes.y + 200);
  const scrap = g.teams[0].scrap;
  run(g, 1.2); // the Spikes take a's 30 health in a second
  assert.ok(a.dead && b.dead, 'the burst of the first set off the second');
  assert.equal(dart.max - dart.hp, V.blast, 'one burst reached the hero');
  assert.equal(far.hp, far.max);
  assert.equal(wall.max - wall.hp, 2 * V.blast, 'both reached the Wall');
  assert.equal(em.hp, em.max, 'neither hurt the Ember');
  assert.ok(!c.dead && Math.abs(c.max - c.hp - V.blast * V.toEnemies) < 1e-9, `an AI enemy takes ${V.toEnemies} of a burst, so a healthy one outlives it: ${c.max - c.hp}`);
  assert.equal(g.teams[0].scrap - scrap, 2 * S.ENEMIES.skitter.bounty + V.scrap, 'the team whose Spikes killed the first is paid for both, with the extra for the one it killed and not for the one the burst did');

  const calm = arena();
  const sp = S.addStruct(calm, 'spikes', 0, MID.cx, MID.cy);
  S.spawnEnemy(calm, 'skitter', 0, sp.x, sp.y).stun = 100;
  const near = place(calm.heroes[AZURE + DART], sp.x, sp.y + 50);
  run(calm, 1.2);
  assert.deepEqual([near.hp, calm.teams[0].scrap - scrap], [near.max, S.ENEMIES.skitter.bounty], 'on another night nothing bursts');
});

// ---------------------------------------------------------------- the Core

const coreIn = (g) => (g.core = { x: S.ARENA.x, y: S.ARENA.y, team: -1, prog: 0 });
const atCore = (h, dx = 0) => place(h, S.ARENA.x + dx, S.ARENA.y);

test('the Core appears twelve seconds into every other day from the second, once, and goes at dusk', () => {
  const g = S.createGame(1);
  run(g, 20);
  assert.equal(g.core, null, 'not on the first day');
  Object.assign(g, { wave: 1, timer: S.DAY_LENGTH, coreSpawned: false });
  run(g, S.CORE_DEF.spawnDelay - 0.1);
  assert.equal(g.core, null);
  run(g, 0.2);
  assert.deepEqual(g.core, { x: S.ARENA.x, y: S.ARENA.y, team: -1, prog: 0 });
  assert.equal(S.shotHit(g, { x: g.core.x, y: g.core.y, team: 0 }), null, 'it is not in the way of a shot');
  g.core = null; // as if taken
  run(g, 5);
  assert.equal(g.core, null, 'only one a day');
  coreIn(g);
  g.timer = 0.05;
  run(g, 0.1);
  assert.deepEqual([g.phase, g.core], ['night', null], 'dusk takes it away');
  g.enemies = [];
  g.spawn = [];
  run(g, DT);
  assert.deepEqual([g.phase, g.wave, g.coreSpawned], ['day', 2, false]);
  run(g, S.CORE_DEF.spawnDelay + 5);
  assert.equal(g.core, null, 'the third day has none: it is left for raiding');
  for (const [wave, has] of [[3, true], [4, false], [5, true]]) {
    Object.assign(g, { wave, timer: S.DAY_LENGTH, core: null, coreSpawned: false });
    run(g, S.CORE_DEF.spawnDelay + 0.1);
    assert.equal(g.core !== null, has, `day ${wave + 1}`);
  }
});

test('who is in the Core\'s ring: the living heroes of standing teams, and the lead goes to the team with the most', () => {
  const g = arena(), D = S.CORE_DEF;
  coreIn(g);
  assert.deepEqual(S.coreContestants(g), { n: [0, 0, 0], teams: 0, lead: -1 });
  atCore(g.heroes[AMBER + DART], D.radius - 1);
  const azure = atCore(g.heroes[AZURE + DART], -D.radius - 1); // a step outside
  assert.deepEqual(S.coreContestants(g), { n: [1, 0, 0], teams: 1, lead: 0 });
  atCore(azure, -40);
  assert.deepEqual(S.coreContestants(g), { n: [1, 1, 0], teams: 2, lead: -1 }, 'one each: nobody leads');
  const anvil = atCore(g.heroes[AZURE + ANVIL], 40);
  atCore(g.heroes[JADE + COG]);
  assert.deepEqual(S.coreContestants(g), { n: [1, 2, 1], teams: 3, lead: 1 }, 'more than any other team, not more than the rest together');
  Object.assign(anvil, { alive: false, hp: 0, respawn: 100 });
  assert.deepEqual(S.coreContestants(g), { n: [1, 1, 1], teams: 3, lead: -1 }, 'a hero that is down does not count');
  g.teams[1].alive = g.teams[2].alive = false;
  assert.deepEqual(S.coreContestants(g), { n: [1, 0, 0], teams: 1, lead: 0 }, 'nor do the heroes of a team whose Ember has fallen');
});

test('one team alone at the Core takes it in six seconds, and is paid: Scrap, Ember health, Ultimate charge and Rush', () => {
  const g = arena(), T = g.teams[0], D = S.CORE_DEF;
  coreIn(g);
  atCore(g.heroes[AMBER + DART], D.radius - 5);
  Object.assign(g.heroes[AMBER + COG], { alive: false, hp: 0, respawn: 100 });
  T.ember.hp = 1000;
  g.heroes[AMBER + ANVIL].ult = 80;
  const scrap = T.scrap;
  run(g, D.captureTime - 0.1);
  assert.deepEqual([g.core.team, Math.round(g.core.prog * 10) / 10, T.scrap], [0, 5.9, scrap], 'nearly there, nothing paid yet');
  run(g, 0.2);
  assert.equal(g.core, null);
  assert.deepEqual([T.scrap - scrap, T.ember.hp], [D.scrapReward, 1000 + D.emberHeal]);
  assert.deepEqual(g.heroes.slice(AMBER, AMBER + S.TEAM_SIZE).map((h) => h.ult), [100, D.ultGrant, D.ultGrant, 0, D.ultGrant], 'every living hero of the team, wherever it is; capped at 100; nothing for the one that is down');
  assert.ok(g.heroes[AMBER + PATCH].rush > D.rush - 0.2 && g.heroes[AZURE + DART].rush === 0);
  assert.ok(g.fx.some((f) => f.kind === 'capture' && f.team === 0));

  const full = arena();
  coreIn(full);
  atCore(full.heroes[JADE + ANVIL]);
  full.teams[2].ember.hp = full.teams[2].ember.max - 20;
  run(full, D.captureTime + 0.1);
  assert.equal(full.teams[2].ember.hp, full.teams[2].ember.max, 'the Ember is never mended past full');
});

test('full Core capture boosts team movement, gun damage and fire rate through night until dawn', () => {
  const g = arena(), h = place(g.heroes[COG], MID.x, MID.y), def = S.HEROES.cog;
  coreIn(g);
  atCore(g.heroes[DART]);
  run(g, S.CORE_DEF.captureTime + S.CORE_DEF.rush + 0.5);
  assert.deepEqual(g.teams.map((T) => T.coreBuff), [1, 0, 0]);
  assert.equal(h.rush, 0);
  approx(S.heroSpeed(h, g), def.speed * 1.12);
  assert.equal(S.heroFireMult(h), 1);
  assert.equal(S.heroFireMult(h, g), 1.15);
  assert.equal(S.heroFireMult(g.heroes[AZURE + COG], g), 1);
  S.startNight(g);
  g.spawn = [{ at: g.t + 100, type: 'skitter', team: 0 }];
  h.fireCd = DT;
  S.step(g, { [COG]: { fire: true, mx: 1, sprint: true } });
  approx(h.x - MID.x, def.speed * 1.12 * S.SPRINT.mult * DT);
  approx(h.fireCd, 1 / (def.gun.rate * 1.15));
  approx(g.shots[0].dmg, def.gun.dmg * 1.15);
  run(g, 30);
  assert.equal(g.teams[0].coreBuff, 1);
  g.spawn = [];
  S.step(g);
  assert.equal(g.phase, 'day');
  assert.equal(S.heroFireMult(h, g), 1);
  assert.equal(S.heroSpeed(h, g), def.speed);
  assert.ok(g.teams.every((T) => T.coreBuff === 0));
});

test('at dusk a Core half taken or more pays the team that leads it with its own progress half, and any other Core nothing', () => {
  const D = S.CORE_DEF;
  /** Amber's Ember and Scrap after a dusk that finds Amber's progress at `prog` and the ring as `setup` left it. */
  const dusk = (prog, setup) => {
    const g = arena(), T = g.teams[0];
    Object.assign(coreIn(g), { team: 0, prog });
    setup(g);
    T.ember.hp = 1000;
    const scrap = T.scrap, rival = g.teams[1].scrap;
    S.startNight(g);
    assert.equal(g.core, null, 'the Core goes at dusk whatever it paid');
    assert.equal(g.teams[1].scrap, rival, 'a rival is never paid for progress that is not its own');
    return { g, paid: [T.scrap - scrap, T.ember.hp - 1000], taken: g.fx.some((f) => f.kind === 'capture') };
  };
  const amber = (g) => atCore(g.heroes[AMBER + DART], -40), azure = (g) => atCore(g.heroes[AZURE + DART], 40);
  const half = dusk(D.captureTime * D.dusk, amber);
  assert.deepEqual([half.paid, half.taken], [[Math.round(D.scrapReward * D.dusk), Math.round(D.emberHeal * D.dusk)], true], 'half the Scrap and half the mending, and the capture is shown');
  assert.equal(half.g.teams[0].coreBuff, 0, 'dusk payouts grant no blessing');
  assert.deepEqual([half.g.heroes[AMBER + ANVIL].ult, half.g.heroes[AMBER + ANVIL].rush], [D.ultGrant * D.dusk, 0], 'half the Ultimate charge, and no Rush');
  const none = [[0, 0], false];
  assert.deepEqual(Object.values(dusk(D.captureTime * D.dusk - 0.1, amber)).slice(1), none, 'under half way: nothing');
  assert.deepEqual(Object.values(dusk(5, (g) => (amber(g), azure(g)))).slice(1), none, 'tied at dusk: nothing');
  assert.deepEqual(Object.values(dusk(5, azure)).slice(1), none, 'a rival alone in the ring, still running Amber\'s progress down: nothing, to either');
  assert.deepEqual(Object.values(dusk(5, () => {})).slice(1), none, 'nobody there: nothing');
});

test('a contested Core goes, slower, to the team with the most heroes at it; a tie holds it where it is; a rival\'s progress is run down before a new team\'s counts', () => {
  const g = arena(), D = S.CORE_DEF, cents = (v) => Math.round(v * 100) / 100;
  coreIn(g);
  const amber = atCore(g.heroes[AMBER + DART], -40), azure = g.heroes[AZURE + DART], home = { x: azure.x, y: azure.y };
  const prog = () => cents(g.core.prog);
  run(g, 2);
  assert.deepEqual([g.core.team, prog()], [0, 2]);
  atCore(azure, 40);
  run(g, 3);
  assert.deepEqual([g.core.team, prog()], [0, 2], 'one against one: it stays where it is, and nobody gains or loses');
  const second = atCore(g.heroes[AMBER + ANVIL], -80);
  run(g, 2);
  assert.deepEqual([g.core.team, prog()], [0, cents(2 + 2 * D.contestedRate)], 'two against one: Amber fills it again, at the contested pace');
  atCore(g.heroes[AZURE + ANVIL], 80);
  atCore(g.heroes[AZURE + PATCH], 110);
  run(g, 1);
  const left = cents(2 + 2 * D.contestedRate - D.contestedRundown);
  assert.deepEqual([g.core.team, prog()], [0, left], 'three against two: Azure has it now, and runs Amber\'s progress down first');
  place(amber, 300, 300);
  place(second, 300, 340);
  run(g, 1);
  assert.deepEqual([g.core.team, prog()], [0, cents(left - 1)], 'faster with Amber gone: a second a second');
  run(g, left - 1 + 1);
  assert.ok(g.core.team === 1 && prog() > 0.9 && prog() <= 1, `then it is Azure\'s, and climbs: ${prog()}`);

  const fresh = arena();
  coreIn(fresh);
  atCore(fresh.heroes[AMBER + DART], -40);
  atCore(fresh.heroes[AZURE + DART], 40);
  atCore(fresh.heroes[AZURE + ANVIL], 80);
  run(fresh, 2);
  assert.deepEqual([fresh.core.team, cents(fresh.core.prog)], [1, cents(2 * D.contestedRate)], 'an empty Core fought over two to one fills for the two, at the contested pace');
  run(fresh, (D.captureTime - 2 * D.contestedRate) / D.contestedRate + 0.1);
  assert.equal(fresh.core, null, 'and they take it in the end: no stalemate');
  assert.ok(fresh.fx.some((f) => f.kind === 'capture' && f.team === 1));

  for (const h of g.heroes) if (h.team === 1 && h !== azure) place(h, 300, 300 + h.i * 40);
  g.core.prog = 1;
  place(azure, home.x, home.y);
  run(g, 1);
  assert.deepEqual([g.core.team, prog()], [1, 1 - D.decayRate], 'nobody there: it drains at half speed');
  run(g, 1.5);
  assert.deepEqual([g.core.team, prog()], [-1, 0], 'to nothing, and then it is nobody\'s');
  Object.assign(azure, { alive: false, hp: 0, respawn: 100 });
  atCore(azure);
  run(g, 1);
  assert.equal(prog(), 0, 'a hero that is down does not hold it');
});

test('the same seed and inputs give the same match with an Eclipse and a Core in it', () => {
  const play = (seed) => {
    const g = S.createGame(seed), seen = { core: false, eclipse: false, taken: false };
    Object.assign(g, { wave: 5, timer: S.DAY_LENGTH }); // the sixth day has a Core, and the sixth night brings an Eclipse
    run(g, 75, (s) => {
      seen.core ||= s.core !== null;
      seen.eclipse ||= s.eclipse !== null;
      seen.taken ||= s.fx.some((f) => f.kind === 'capture');
      const h = s.heroes[AMBER + DART], to = s.core || s.teams[0].ember;
      const dx = to.x - h.x, dy = to.y - h.y, d = Math.hypot(dx, dy);
      return { [AMBER + DART]: { mx: d > 30 ? dx / d : 0, my: d > 30 ? dy / d : 0, aim: Math.atan2(dy, dx), fire: s.phase === 'night' }, [AZURE + COG]: { q: true, fire: true, aim: s.t } };
    });
    assert.deepEqual(seen, { core: true, eclipse: true, taken: true }, 'the match had a Core, taken, and an Eclipse');
    return JSON.stringify(g);
  };
  assert.equal(play(11), play(11));
  assert.notEqual(play(11), play(12));
});

test('shared math and spatial helpers behave at boundaries and tie-breaks', () => {
  assert.equal(S.clamp(-5, 0, 10), 0);
  assert.equal(S.clamp(15, 0, 10), 10);
  assert.equal(S.clamp(4, 0, 10), 4);
  assert.equal(S.num(3.5), 3.5);
  assert.equal(S.num(NaN), 0);
  assert.equal(S.num(Infinity), 0);
  assert.equal(S.dist2(1, 2, 4, 6), 25);
  assert.equal(S.cellOf(S.CELL * 3 - 1), 2);
  assert.equal(S.cellOf(S.CELL * 3), 3);

  const items = [{ id: 1, x: 10, y: 0, ok: false }, { id: 2, x: 20, y: 0, ok: true }, { id: 3, x: 5, y: 0, ok: true }];
  assert.equal(S.nearest(items, 0, 0, 25, (o) => o.ok).id, 3);
  assert.equal(S.nearest(items, 0, 0, 5, (o) => o.ok), null, 'strict range excludes exact boundary');

  const g = arena();
  const h = place(g.heroes[AZURE + DART], MID.x + 100, MID.y);
  const e = S.spawnEnemy(g, 'skitter', 0, MID.x + 100, MID.y);
  assert.equal(S.nearestHostile(g, 0, MID.x, MID.y, 200), e, 'at equal distance an AI enemy takes precedence over a rival hero');
  e.dead = true;
  assert.equal(S.nearestHostile(g, 0, MID.x, MID.y, 200), h);

  // An expired pickup on a hero's position is removed without granting its buff.
  const dart = place(g.heroes[AMBER + DART], MID.x, MID.y);
  g.pickups.push({ id: g.nextId++, kind: 'rush', x: MID.x, y: MID.y, ttl: DT / 2 });
  S.step(g, {}, DT);
  assert.equal(g.pickups.length, 0);
  assert.equal(dart.rush, 0);
});

test('fast snapshot matches rounded JSON.stringify across all entity and optional fields', () => {
  const g = S.createGame(7);
  g.wave = 5;
  g.eclipse = 'ash_storm';
  g.lastEclipse = 'volatile';
  g.onlyEclipse = 'ash_storm';
  g.core = { x: 1800.126, y: 1813.334, team: 1, prog: 2.3456 };
  g.teams[0].ping = { kind: 'raid', ttl: 4.567 };
  const st = S.addStruct(g, 'turret', 0, MID.cx, MID.cy);
  st.tier = 2;
  S.spawnEnemy(g, 'colossus', 0, MID.x, MID.y); // carries both slam and Ash Storm shield
  S.spawnEnemy(g, 'spitter', 0, MID.x + 120, MID.y, 'frost');
  Object.assign(g.heroes[DART], { shotsFired: 3, chill: 1.234, streak: 6, streakTtl: 4.567, relics: ['arc_coil', 'pierce', 'rapidbolt'] });
  g.heroes[PATCH].draft = { choices: ['thorns', 'capacitor', 'swiftstep'], rerolls: 1 };
  g.pickups.push({ id: g.nextId++, kind: 'fury', x: MID.x + 10.333, y: MID.y, ttl: 12.345 });
  S.step(g, { [AMBER + DART]: { mx: 1, my: 0, aim: 0.4567, fire: true, q: true } }, DT);
  g.shots.push({ ...g.shots[0], id: g.nextId++, hitId: -4 });

  const expected = JSON.stringify(
    { ...g, spawn: undefined, trail: undefined, onlyEclipse: undefined, pending: g.spawn.length },
    (_k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v),
  );
  assert.equal(S.snapshot(g), expected);
});

const approx = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
const offer = (h, ...choices) => { h.draft = { choices, rerolls: 1 }; };
function hit(g, h, target, dmg) {
  g.shots.push({ id: g.nextId++, x: target.x, y: target.y, vx: 0, vy: 0, ttl: 1, dmg, team: h.team, owner: h.i });
  S.step(g);
}

test('seeded drafts skip the opening day, owned relics and eliminated teams, switching to Mastery at six', () => {
  assert.equal(S.RELIC_IDS.length, 32);
  assert.equal(S.hasRelic(null, 'thorns'), false);
  assert.deepEqual(S.heroSynergies({ relics: S.RELIC_IDS }), ['stormfire', 'bloodforged', 'gatling', 'architect',
    'shatter_storm', 'phoenix_protocol', 'chain_lightning', 'iron_fortress', 'greed_engine', 'time_warp',
    'living_bastion', 'tempest_surge', 'apex_hunter', 'skyline_raider']);
  function play() {
    const g = arena(115);
    S.startDay(g);
    assert.ok(g.heroes.every((h) => h.draft === null));
    const h = g.heroes[DART];
    h.relics = S.RELIC_IDS.slice(0, 5);
    g.heroes[COG].relics = S.RELIC_IDS.slice(0, 6);
    g.teams[2].alive = false;
    g.wave = 1;
    S.startDay(g);
    assert.deepEqual(g.heroes[COG].draft, { choices: Object.keys(S.MASTERY_CHOICES), rerolls: 0, mastery: true });
    assert.equal(g.heroes[JADE].draft, null);
    const first = h.draft.choices;
    S.step(g, { [DART]: { pick: 3, reroll: true } });
    const second = h.draft.choices;
    assert.equal(h.draft.rerolls, 0);
    assert.equal(new Set([...first, ...second, ...h.relics]).size, 11);
    S.step(g, { [DART]: { pick: '1', reroll: true } });
    assert.deepEqual(h.draft.choices, second);
    S.step(g, { [DART]: { pick: 1 } });
    assert.equal(h.relics[5], second[1]);
    assert.equal(h.draft, null);
    assert.ok(g.fx.some((f) => f.kind === 'relic' && f.owner === DART && f.r === 44));
    S.startNight(g);
    assert.ok(g.heroes[COG].draft.mastery);
    assert.equal(g.heroes[ANVIL].relics.length, 0);
    return g;
  }
  assert.deepEqual(play(), play());
});

test('Thorns and Capacitor apply immediately on pick after dusk, stack with fields and persist through respawn', () => {
  const g = arena(), h = place(g.heroes[ANVIL], MID.x, MID.y);
  h.hp -= 40;
  offer(h, 'thorns');
  S.step(g, { [ANVIL]: { pick: 0 } });
  assert.deepEqual([h.hp, h.max], [355, 395]);
  offer(h, 'capacitor', 'rapidbolt');
  offer(g.heroes[DART], 'thorns');
  S.startNight(g);
  assert.deepEqual(h.draft.choices, ['capacitor', 'rapidbolt']);
  assert.equal(g.heroes[DART].max, 120);
  S.step(g, { [ANVIL]: { pick: 0 }, [DART]: { pick: 0 } });
  assert.deepEqual([h.shield, h.shieldMax, h.draft, g.heroes[DART].max], [135, 135, null, 155]);
  const forge = place(g.heroes[FORGE], h.x, h.y);
  S.step(g);
  assert.equal(h.shieldMax, 185);
  place(forge, h.x - 400, h.y);
  const field = S.addStruct(g, 'shield', 0, MID.cx, MID.cy);
  Object.assign(field, { tier: 2, wait: 0 });
  h.shield = 0;
  S.step(g);
  assert.equal(h.shieldMax, 210);
  approx(h.shield, 25 * DT);
  place(h, h.x + 250, h.y);
  S.step(g);
  Object.assign(h, { alive: false, hp: 0, shield: 0, respawn: DT });
  S.step(g);
  assert.deepEqual([h.hp, h.shieldMax, h.shield], [395, 135, 135]);
});

test('Hollow Point and Rapid Bolt scale the gun, Pierce skips the original target, Gatling boosts rate and penetration', () => {
  for (const rapid of [false, true]) {
    const g = arena(), h = place(g.heroes[DART], MID.x, MID.y), gun = S.HEROES.dart.gun;
    h.relics = ['pierce', 'hollowpoint'];
    if (rapid) h.relics.push('rapidbolt');
    const first = S.spawnEnemy(g, 'breaker', 0, h.x + 40, h.y);
    const second = place(g.heroes[AZURE + DART], h.x + 115, h.y);
    const third = S.spawnEnemy(g, 'breaker', 0, h.x + 200, h.y);
    first.stun = third.stun = 2;
    S.step(g, { [DART]: { fire: true } });
    const sh = g.shots[0], dmg = gun.dmg * 1.16;
    approx(Math.hypot(sh.vx, sh.vy), gun.speed * (rapid ? 1.12 : 1));
    approx(S.heroFireMult(h), rapid ? 1.15 * 1.1 : 1);
    approx(sh.dmg, dmg);
    run(g, 0.3);
    approx(first.max - first.hp, dmg);
    approx(second.max - second.hp, dmg * 1.15 * (rapid ? 0.8 : 0.65));
    assert.equal(third.hp, third.max);
    assert.equal(g.shots.length, 0);
  }
});

test('Arc Coil triggers once per fourth volley, Stormfire hits two distinct nearby hostiles at boosted damage', () => {
  for (const storm of [false, true]) {
    const g = arena(), h = place(g.heroes[ANVIL], MID.x, MID.y);
    h.relics = storm ? ['arc_coil', 'hollowpoint'] : ['arc_coil'];
    h.shotsFired = 2;
    S.step(g, { [ANVIL]: { fire: true } });
    assert.ok(g.shots.every((sh) => !sh.arc));
    g.shots = [];
    h.fireCd = 0;
    const [first, second, third, far] = [0, 45, -80, 130].map((dy) => {
      const e = S.spawnEnemy(g, 'skitter', 0, h.x + 60, h.y + dy);
      if (!dy) e.hp = e.max = 100;
      e.stun = 2;
      return e;
    });
    S.step(g, { [ANVIL]: { fire: true } });
    assert.equal(g.shots.filter((sh) => sh.arc).length, 1);
    const dmg = g.shots[0].dmg * 0.55 * (storm ? 1.25 : 1);
    run(g, 0.15);
    assert.ok(first.hp < first.max);
    approx(second.max - second.hp, dmg);
    approx(third.max - third.hp, storm ? dmg : 0);
    assert.equal(far.hp, far.max);
    assert.equal(g.fx.filter((f) => f.kind === 'arc').length, storm ? 2 : 1);
  }
});

test('Executioner applies once to elites, Colossi and targets strictly below 35% HP', () => {
  for (const [type, elite, fraction, expected] of [
    ['breaker', null, 0.35, 10], ['breaker', null, 0.34, 12.8], ['breaker', 'plated', 0.2, 12.8],
    ['breaker', 'frost', 1, 12.8], ['colossus', null, 1, 12.8],
  ]) {
    const g = arena(), h = g.heroes[DART];
    h.relics = ['executioner'];
    const e = S.spawnEnemy(g, type, 0, MID.x, MID.y, elite);
    const before = e.hp = e.max * fraction;
    hit(g, h, e, 10);
    approx(before - e.hp, expected * (elite || S.ENEMIES[type].boss ? 1.15 : 1));
  }
});

test('Overcharge shortens Q and boosts charge from damage and healing but never charges Second Wind', () => {
  const g = arena(), h = place(g.heroes[PATCH], MID.x, MID.y);
  h.relics = ['overcharge'];
  h.hp -= 50;
  S.step(g, { [PATCH]: { q: true } });
  approx(h.qCd, S.HEROES.patch.q.cd * 0.82);
  approx(h.ult, 24);
  hit(g, h, S.spawnEnemy(g, 'skitter', 0, h.x + 200, h.y), 10);
  approx(h.ult, 27);
  h.hp -= 50;
  h.ult = 100;
  S.step(g, { [PATCH]: { r: true } });
  assert.deepEqual([h.hp, h.ult], [h.max, 0]);
});

test('Fortifier discounts Cog builds and upgrades once, Architect speeds only nearby friendly Turrets', () => {
  const g = arena(), h = place(g.heroes[COG], MID.x, MID.y);
  const build = { type: 'turret', cx: MID.cx, cy: MID.cy };
  h.relics = ['fortifier', 'salvager'];
  assert.equal(S.buildCost('cog', 'turret'), 30);
  assert.equal(S.buildCost('cog', 'turret', h), 26);
  assert.equal(S.buildCost('patch', 'turret', h), 34);
  g.teams[0].scrap = 52;
  S.step(g, { [COG]: { build } });
  const st = g.structs[0];
  assert.deepEqual([st.hp, st.max, g.teams[0].scrap], [180, 180, 26]);
  S.step(g, { [COG]: { build } });
  assert.deepEqual([st.hp, st.max, g.teams[0].scrap], [270, 270, 0]);
  const far = S.addStruct(g, 'turret', 0, MID.cx + 6, MID.cy);
  const rival = S.addStruct(g, 'turret', 1, MID.cx + 1, MID.cy);
  st.cd = far.cd = rival.cd = 1;
  S.step(g, {}, 0.1);
  approx(st.cd, 1 - 0.1 * 1.15 * 1.15); // Architect and Tinker Aura stack
  approx(far.cd, 0.9);
  approx(rival.cd, 0.9);
});

test('Salvager accelerates scavenging and earns whole Scrap from wrecks and kills, Vampiric heals without extra charge', () => {
  const g = arena(), h = place(g.heroes[DART], MID.x, MID.y);
  h.relics = ['salvager', 'vampiric'];
  g.wrecks.push({ id: g.nextId++, x: h.x, y: h.y, scrap: 20 });
  run(g, 0.55, { [DART]: { use: true } });
  assert.deepEqual([h.stats.scrap, g.wrecks.length], [25, 0]);
  h.hp = 60;
  for (let i = 0; i < 4; i++) {
    const e = S.spawnEnemy(g, 'skitter', 0, MID.x + 250, MID.y);
    e.hp = 1;
    hit(g, h, e, 20);
  }
  assert.deepEqual([h.hp, h.ult, g.teams[0].scrap], [76, 1, S.START_SCRAP + 30]);
  const rival = place(g.heroes[AZURE + DART], MID.x, MID.y + 200);
  rival.hp = 1;
  hit(g, h, rival, 5);
  assert.deepEqual([h.hp, h.streak, h.ult, g.teams[0].scrap], [100, 5, 7.25, S.START_SCRAP + 55]);
  hit(g, h, place(g.heroes[JADE + DART], rival.x, rival.y), 500);
  assert.equal(h.hp, h.max);
});

test('Thorns reflects close melee strikes and Bloodforged restores reflected damage, neither reflects ranged fire', () => {
  for (const blood of [false, true]) {
    const g = arena(), h = place(g.heroes[DART], MID.x, MID.y);
    h.relics = blood ? ['thorns', 'vampiric'] : ['thorns'];
    h.hp = 80;
    const e = S.spawnEnemy(g, 'skitter', 0, h.x + 20, h.y);
    S.step(g);
    assert.equal(e.hp, e.max - 12);
    assert.equal(h.hp, 72 + (blood ? 12 : 0));
    const spitter = S.spawnEnemy(g, 'spitter', 0, h.x - 65, h.y);
    run(g, 0.2);
    assert.equal(h.hp, 62 + (blood ? 12 : 0));
    assert.equal(spitter.hp, spitter.max);
  }
});

test('elite counts follow wave thresholds for each living team, avoid bosses and replay exactly', () => {
  for (const [wave, count] of [[2, 0], [3, 1], [5, 1], [6, 2], [10, 3]]) {
    function night() {
      const g = arena(37);
      g.wave = wave - 1;
      g.teams[2].alive = false;
      S.startNight(g);
      const elites = g.spawn.filter((sp) => sp.elite);
      assert.deepEqual(g.teams.map((_, k) => elites.filter((sp) => sp.team === k).length), [count, count, 0]);
      assert.ok(elites.every((sp) => S.ELITE_IDS.includes(sp.elite) && sp.type !== 'colossus'));
      g.t = g.spawn.at(-1).at;
      S.step(g);
      assert.deepEqual(g.enemies.filter((e) => e.elite !== undefined).map((e) => e.elite), elites.map((sp) => sp.elite));
      return g;
    }
    assert.deepEqual(night(), night());
  }
});

test('Plated has extra health, Scrap and a guaranteed drop, Frenzied runs faster and hits harder', () => {
  const g = arena(), h = place(g.heroes[DART], MID.x, MID.y);
  const plated = S.spawnEnemy(g, 'skitter', 0, h.x - 300, h.y, 'plated');
  assert.equal(plated.hp, S.ENEMIES.skitter.hp * 1.75);
  hit(g, h, plated, 100);
  assert.deepEqual([g.teams[0].scrap, g.pickups.length], [S.START_SCRAP + 7, 1]);
  const e = S.spawnEnemy(g, 'skitter', 0, h.x + 100, h.y, 'frenzied');
  S.step(g, {}, 0.1);
  approx(e.x - h.x, 85);
  e.x = h.x + 20;
  S.step(g);
  approx(h.max - h.hp, S.ENEMIES.skitter.dmg * 1.2);
});

test('Frost chills on contact or projectile impact and Swiftstep stacks with the temporary slow', () => {
  for (const type of ['skitter', 'spitter']) {
    const g = arena(), h = place(g.heroes[DART], MID.x, MID.y);
    h.relics = ['swiftstep'];
    const e = S.spawnEnemy(g, type, 0, h.x + (type === 'skitter' ? 20 : 70), h.y, 'frost');
    assert.equal(e.max, S.ENEMIES[type].hp * 1.2);
    S.step(g);
    if (type === 'spitter') {
      assert.equal(h.chill, 0);
      while (g.shots.length) S.step(g);
    }
    assert.equal(h.chill, 1.5);
    approx(S.heroSpeed(h), S.HEROES.dart.speed * 0.8 * 1.14);
    g.enemies = [];
    run(g, 1.6);
    assert.equal(h.chill, 0);
    approx(S.heroSpeed(h), S.HEROES.dart.speed * 1.14);
  }
});

test('magnets pull at 240/s to the nearest living hero, Swiftstep reaches farther and Surge caps Ultimate and halves Q', () => {
  const g = arena(), h = place(g.heroes[DART], MID.x, MID.y);
  const p = { id: g.nextId++, kind: 'surge', x: h.x + 140, y: h.y, ttl: 10 };
  g.pickups.push(p);
  S.step(g);
  assert.equal(p.x, h.x + 140);
  h.relics = ['swiftstep'];
  S.step(g);
  assert.equal(p.x, h.x + 136);
  const closer = place(g.heroes[AZURE + DART], p.x + 70, h.y);
  Object.assign(place(g.heroes[PATCH], p.x, p.y), { alive: false, hp: 0, respawn: 5 });
  S.step(g);
  assert.equal(p.x, h.x + 140);
  closer.ult = 80;
  closer.qCd = 4;
  S.step(g, {}, 0.2);
  assert.deepEqual([closer.ult, closer.qCd, g.pickups.length, h.ult], [100, 1.9, 0, 0]);
  g.pickups.push({ ...p, ttl: 5, x: h.x });
  S.step(g);
  assert.equal(h.ult, 35);
});

test('kill streaks pay at 5, 10, 15, 20 then every ten, expire after 5.5 seconds and reset on death', () => {
  const g = arena(), h = g.heroes[DART];
  const kill = () => {
    const e = S.spawnEnemy(g, 'skitter', 0, MID.x, MID.y);
    e.hp = 1;
    hit(g, h, e, 4);
  };
  for (let i = 1; i <= 40; i++) {
    const before = h.ult;
    kill();
    const bonus = [5, 10, 15, 20, 30, 40].includes(i);
    assert.deepEqual([h.streak, h.streakTtl, h.ult], [i, 5.5, before + 0.25 + (bonus ? 6 : 0)]);
    assert.equal(g.fx.some((f) => f.kind === 'streak' && f.ttl > 0.43), bonus);
  }
  run(g, 5.4);
  assert.equal(h.streak, 40);
  run(g, 0.2);
  assert.deepEqual([h.streak, h.streakTtl], [0, 0]);
  kill();
  place(h, MID.x, MID.y);
  hit(g, g.heroes[AZURE + DART], h, 1000);
  assert.deepEqual([h.alive, h.streak, h.streakTtl], [false, 0, 0]);
});

test('review regressions: same-tick reroll blocks pick, respawn recomputes shield field, and Bloodforged matches Executioner reflect', () => {
  // 1. Reroll + pick in the same step rerolls without picking an unseen rolled card.
  const g1 = arena();
  g1.wave = 1;
  S.startDay(g1);
  const before = [...g1.heroes[DART].draft.choices];
  S.step(g1, { [DART]: { reroll: true, pick: 0 } }, DT);
  assert.equal(g1.heroes[DART].relics.length, 0);
  assert.ok(g1.heroes[DART].draft && g1.heroes[DART].draft.rerolls === 0);
  assert.notDeepEqual(g1.heroes[DART].draft.choices, before);

  // 2. Respawning away from a Shield Generator does not retain its shield for the respawn tick.
  const g2 = arena();
  const dart = place(g2.heroes[DART], MID.x, MID.y);
  const gen = S.addStruct(g2, 'shield', 0, MID.cx, MID.cy);
  gen.wait = 0;
  run(g2, 0.1);
  assert.equal(dart.shieldMax, S.STRUCTS.shield.absorb);
  Object.assign(dart, { alive: false, hp: 0, respawn: DT / 2 });
  S.step(g2, {}, DT);
  assert.deepEqual([dart.alive, dart.shieldMax, dart.shield], [true, 0, 0]);

  // 3. Bloodforged heals 100% of Executioner-boosted Thorns reflection damage.
  const g3 = arena();
  const hero = place(g3.heroes[DART], MID.x, MID.y);
  hero.relics.push('vampiric', 'thorns', 'executioner');
  hero.hp = 80;
  const elite = S.spawnEnemy(g3, 'skitter', 1, MID.x + 10, MID.y, 'plated');
  const eliteHpBefore = elite.hp;
  S.step(g3, {}, DT);
  const expectedReflect = 12 * 1.28 * 1.15;
  assert.ok(Math.abs((eliteHpBefore - elite.hp) - expectedReflect) < 1e-6);
  const taken = S.enemyDmg(g3, 'skitter') * S.ELITES.plated.dmgMult;
  assert.ok(Math.abs(hero.hp - (80 - taken + expectedReflect)) < 1e-6);
});

test('boss waves rotate once every five nights and never assign an elite slot to a boss', () => {
  assert.deepEqual(S.BOSS_IDS, ['colossus', 'matriarch', 'sovereign', 'leviathan', 'void_weaver', 'chorus', 'hollow_star']);
  assert.equal(S.bossForWave(4), null);
  for (const [night, type] of [[4, null], [5, 'colossus'], [6, null], [10, 'matriarch'], [15, 'sovereign'], [20, 'leviathan'], [25, 'void_weaver'], [30, 'chorus'], [35, 'hollow_star'], [40, 'colossus']]) {
    const g = S.createGame(11, { stake: 4 });
    g.onlyEclipse = 'blood_moon'; // Twin Moon's extra pair is checked separately.
    g.wave = night - 1;
    S.startNight(g);
    const bosses = g.spawn.filter((sp) => S.ENEMIES[sp.type].boss);
    if (type) assert.equal(S.bossForWave(night), type);
    assert.deepEqual(bosses.map((sp) => sp.type), type ? Array(3).fill(type) : []);
    assert.ok(bosses.every((sp) => !sp.elite));
  }
});

test('Matriarch telegraphs, summons three Skitters and fires a centred hostile fan', () => {
  const g = arena(), e = S.spawnEnemy(g, 'matriarch', 1, MID.x, MID.y);
  place(g.heroes[DART], MID.x + 250, MID.y);
  assert.equal(e.brood, 5.5);
  e.brood = 1.11;
  S.step(g);
  assert.ok(e.brood <= 1.1 && !g.shots.length);
  e.brood = DT;
  const aim = Math.atan2(MID.y - e.y, MID.x + 250 - e.x);
  S.step(g);
  assert.equal(e.brood, 5.5);
  assert.equal(g.enemies.length, 4);
  assert.ok(g.enemies.slice(1).every((o) => o.type === 'skitter' && o.team === 1 && S.inArena(o.x, o.y)));
  assert.equal(g.shots.length, 5);
  assert.ok(g.shots.every((sh) => sh.team === -1 && sh.owner === -1));
  const angles = g.shots.map((sh) => Math.atan2(sh.vy, sh.vx));
  approx(angles[2], aim);
  assert.ok(angles[0] < aim && angles[4] > aim);
  assert.ok(g.fx.some((f) => f.kind === 'brood' && f.r === 90));
});

test('Sovereign telegraphs, blinks up to 160, drains shields before damage and hits structures through Iron Tide', () => {
  for (const wall of [false, true]) {
    const g = arena(), e = S.spawnEnemy(g, 'sovereign', 0, MID.x, MID.y);
    assert.equal(e.blink, 5);
    const h = place(g.heroes[ANVIL], MID.x + 190, MID.y);
    g.eclipse = 'iron_tide';
    const st = S.addStruct(g, 'wall', 0, MID.cx + 2, MID.cy + (wall ? 0 : 1));
    e.blink = 1.11;
    S.step(g);
    assert.ok(e.blink <= 1.1 && h.shield === 100);
    place(e, MID.x, MID.y);
    e.blink = DT;
    S.step(g);
    assert.equal(e.blink, 5);
    if (wall) assert.ok(e.x < st.x - S.CELL / 2);
    else approx(e.x, MID.x + 160);
    assert.equal(h.shield, 100 - 40 - 34);
    approx(st.hp, st.max - 34 * 1.8 * 1.25);
    assert.ok(g.fx.some((f) => f.kind === 'blink' && f.r === 145 && f.x === e.x));
  }
});

test('daily seeds replay deterministically and stakes are cumulative and clamped', () => {
  const date = '2026-12-18', seed = S.dailySeed(date);
  assert.ok(Number.isInteger(seed) && seed > 0 && seed <= 0x7fffffff);
  assert.notEqual(seed, S.dailySeed('2026-12-19'));
  assert.deepEqual(S.createGame(seed), S.createGame(S.dailySeed(date), {}));
  assert.deepEqual(S.STAKES.map((o) => o.unlockAt), [0, 0, 2, 5, 10, 15]);
  assert.equal(S.createGame(1, { stake: -1 }).stake, 0);
  assert.equal(S.createGame(1, { stake: 6 }).stake, 5);
  for (let stake = 0; stake <= 5; stake++) {
    const g = S.createGame(seed, { daily: date, stake });
    assert.equal(g.timer, stake >= 2 ? 40 : S.DAY_LENGTH);
    assert.equal(g.teams[0].scrap, stake === 5 ? 45 : 60);
    const wall = S.addStruct(g, 'wall', 0, MID.cx, MID.cy);
    wall.hp = 20;
    g.wave = 1;
    S.startNight(g);
    assert.equal(g.spawn.filter((sp) => sp.elite && !sp.team).length, stake >= 1 ? 2 : 0);
    assert.equal(Boolean(g.eclipse), stake >= 3);
    S.startDay(g);
    assert.equal(g.timer, stake >= 2 ? 40 : S.DAY_LENGTH);
    assert.equal(wall.hp, stake >= 2 ? 170 : 300);
    g.eclipse = 'ash_storm';
    const boss = S.spawnEnemy(g, 'colossus', 0, MID.x - 400, MID.y);
    approx(boss.hp, 2500 * 1.25 * (stake >= 4 ? 1.35 : 1));
    assert.equal(boss.shield, S.ashShield(g) + (stake >= 4 ? Math.round(boss.hp * 0.25) : 0));
    assert.equal(S.enemyShieldMax(g, boss), boss.shield, 'a fresh boss carries the fullest shield it can');
    boss.shield = 1;
    assert.equal(S.enemyShieldMax(g, boss), S.ashShield(g) + (stake >= 4 ? Math.round(boss.max * 0.25) : 0), 'and its bar still measures against that once worn down');
    approx(S.enemyDmg(g, 'skitter'), 8 * 1.1 * (stake >= 4 ? 1.1 : 1));
    const e = S.spawnEnemy(g, 'skitter', 0, MID.x + 400, MID.y), before = { ...e };
    S.step(g);
    approx(gap(e, before), 120 * DT * (stake === 5 ? 1.1 : 1));
  }
});

test('Citadel keeps only Amber, mirrors wrecks, attacks from three directions and loses on the last fall', () => {
  const g = S.createGame(37, { citadel: true }), em = g.teams[0].ember;
  assert.deepEqual(g.teams.map((t) => t.alive), [true, false, false]);
  assert.ok(g.teams.slice(1).every((t) => t.ember.hp === 0));
  assert.ok(g.heroes.slice(S.TEAM_SIZE).every((h) => h.out && !h.alive && h.hp === 0));
  assert.equal(g.wrecks.length, 14);
  for (let i = 0; i < 14; i += 2) {
    const a = g.wrecks[i], b = g.wrecks[i + 1];
    approx(a.x + b.x, 2 * em.x);
    assert.equal(a.y, b.y);
    assert.equal(a.scrap, b.scrap);
    assert.ok(S.inArena(a.x, a.y) && S.inArena(b.x, b.y));
  }
  assert.equal(g.wrecks.filter((w) => w.scrap === 40).length, 2);
  S.startNight(g);
  assert.equal(g.spawn.length, 13);
  assert.ok(new Set(g.spawn.map((sp) => sp.angle)).size > 3, 'randomized angles within the three flank sectors');
  assert.ok(g.spawn.every((sp) => sp.team === 0));
  g.spawn.length = 0;
  S.step(g);
  assert.equal(g.phase, 'day');
  run(g, 12.1);
  approx(gap(g.core, em), 440);
  S.startNight(g);
  approx(S.enemyDmg(g, 'skitter'), 8 * 1.05);
  g.spawn.length = 0;
  S.step(g);
  run(g, 12.1);
  approx(gap(g.shrine, em), 440);
  em.hp = 0;
  S.step(g);
  assert.equal(g.phase, 'over');
  assert.equal(g.winner, -1);
});

test('shrines alternate with the Core, respect short days and disappear at dusk', () => {
  const g = S.createGame(11, { stake: 2 });
  g.wave = 2;
  S.startDay(g);
  run(g, 11.9);
  assert.equal(g.shrine, null);
  run(g, 0.1);
  assert.ok(S.SHRINE_IDS.includes(g.shrine.kind));
  assert.equal(g.shrineSpawned, true);
  approx(gap(g.shrine, S.ARENA), 0);
  assert.equal(g.core, null);
  S.startNight(g);
  assert.equal(g.shrine, null);
  S.startDay(g);
  assert.equal(g.shrineSpawned, false);
  run(g, 12.1);
  assert.ok(g.core && !g.shrine);
});

function shrineAtMid(g, kind, prog = 0) {
  g.shrineSpawned = true;
  g.shrine = { kind, x: MID.x, y: MID.y, team: prog ? 0 : -1, prog };
  return place(g.heroes[DART], MID.x, MID.y);
}

test('shrines hold a tie, drain when empty and require a new team to erase rival progress', () => {
  const g = arena(), h = shrineAtMid(g, 'blood_altar');
  run(g, 1);
  approx(g.shrine.prog, 1);
  const rival = place(g.heroes[AZURE], MID.x, MID.y);
  run(g, 1);
  approx(g.shrine.prog, 1);
  place(h, MID.x + 100, MID.y);
  run(g, 0.5);
  approx(g.shrine.prog, 0.5);
  place(rival, MID.x - 100, MID.y);
  run(g, 1.1);
  assert.equal(g.shrine.team, -1);
  assert.equal(g.shrine.prog, 0);
});

test('Blood Altar risks Ember health, raises an elite pack and grants living heroes charge and a bonus draft up to eight', () => {
  for (const count of [6, 7, 8]) {
    const g = arena(), h = shrineAtMid(g, 'blood_altar'), T = g.teams[0];
    h.relics = S.RELIC_IDS.slice(0, count);
    h.ult = 90;
    Object.assign(g.heroes[PATCH], { alive: false, respawn: 6 });
    if (count === 7) T.ember.hp = 10;
    run(g, 3);
    assert.equal(g.shrine, null);
    assert.equal(T.ember.hp, count === 7 ? 1 : T.ember.max * 0.9);
    assert.equal(T.scrap, S.START_SCRAP + 35);
    assert.equal(g.heroes[ANVIL].ult, 25);
    assert.equal(g.heroes[PATCH].ult, 0);
    assert.equal(h.ult, 100);
    assert.equal(g.enemies.length, 5);
    assert.ok(g.enemies.every((e) => e.type === 'skitter' && e.team === 0));
    assert.equal(g.enemies.filter((e) => S.ELITE_IDS.includes(e.elite)).length, 1);
    assert.ok(g.fx.some((f) => f.kind === 'shrine' && f.team === 0));
    if (count < 8) {
      assert.equal(h.draft.choices.length, 3);
      assert.equal(h.draft.rerolls, 1);
      S.step(g, { [DART]: { pick: 0 } });
      assert.equal(h.relics.length, count + 1);
    } else {
      assert.ok(h.draft.mastery);
      S.step(g, { [DART]: { pick: 1 } });
      assert.equal(h.relics.length, 8);
    }
    assert.equal(h.draft, null);
  }
});

test('Cursed Forge empowers only unempowered relics, upgrades two eligible structures for free and sends elite Breakers', () => {
  for (const id of ['thorns', 'capacitor', 'hollowpoint', null]) {
    const g = arena(), h = shrineAtMid(g, 'relic_forge', 2.999);
    h.relics = ['swiftstep'];
    h.empowered = ['swiftstep'];
    if (id) {
      offer(h, id);
      S.step(g, { [DART]: { pick: 0 } });
    } else S.step(g);
    if (id) assert.ok(S.isEmpowered(h, id));
    else assert.equal(h.draft.choices.length, 3);
    if (id === 'thorns') assert.equal(h.hp, S.HEROES.dart.hp + 44);
    if (id === 'capacitor') assert.equal(h.shield, 44);
    approx(S.heroSpeed(h), S.HEROES.dart.speed * 1.175);
    S.step(g, { [DART]: { fire: true } });
    if (id === 'hollowpoint') approx(g.shots[0].dmg, S.HEROES.dart.gun.dmg * 1.2);
    if (id === 'capacitor') assert.equal(h.shieldMax, 44);
    assert.equal(g.enemies.length, 3);
    assert.ok(g.enemies.every((e) => e.type === 'breaker' && e.team === 0));
    assert.equal(g.enemies.filter((e) => e.elite).length, 1);
  }
  const g = arena();
  shrineAtMid(g, 'relic_forge', 2.999);
  const walls = [0, 1, 2].map((i) => S.addStruct(g, 'wall', 0, 40 + i, 20));
  const skipped = [S.addStruct(g, 'wall', 1, 43, 20), S.addStruct(g, 'turret', 0, 44, 20, 2), S.addStruct(g, 'shield', 0, 45, 20)];
  S.step(g);
  assert.equal(walls.filter((st) => st.tier === 2 && st.hp === st.max && st.max === 450).length, 2);
  assert.ok(skipped.every((st) => !st.tier));
  assert.equal(g.teams[0].scrap, S.START_SCRAP);
});

test('Cursed Forge prioritizes Tier 1, promotes distinct Tier 2 structures and adds no refund value', () => {
  for (const basics of [0, 1, 2]) {
    const g = arena();
    shrineAtMid(g, 'relic_forge', 2.999);
    const wall = (i) => S.addStruct(g, 'wall', 0, 40 + i, 20);
    const first = Array.from({ length: basics }, (_, i) => wall(i));
    const second = [wall(2), wall(3)].map((st) => Object.assign(st, { tier: 2, max: 540, hp: 1, cost: 18 }));
    const maxed = Object.assign(wall(4), { tier: 3, hp: 10, max: 660 });
    S.step(g);
    assert.ok(first.every((st) => st.tier === 2 && st.max === 450 && st.cost === 10));
    const promoted = second.filter((st) => st.tier === 3);
    assert.equal(promoted.length, 2 - basics);
    for (const st of promoted) {
      approx(st.max, 360 * 2.2);
      assert.equal(st.hp, st.max);
      assert.equal(S.refundAmount(st, g.t), 18);
    }
    assert.deepEqual([maxed.tier, maxed.hp], [3, 10]);
    assert.equal(g.teams[0].scrap, S.START_SCRAP);
  }
});

test('Frost Pylons require construction, slow and damage enemies, chill only rivals and amplify shots at higher tiers', () => {
  for (const [tier, scale, speed, taken] of [[1, 1, 0.55, 1], [2, 1.5, 0.4, 1.15], [3, 2.2, 0.35, 1.25]]) {
    const g = arena(), st = S.addStruct(g, 'frost', 0, MID.cx, MID.cy);
    const e = S.spawnEnemy(g, 'skitter', 0, MID.x + 120, MID.y);
    const h = place(g.heroes[DART], MID.x, MID.y - 110), rival = place(g.heroes[AZURE + DART], MID.x, MID.y - 120);
    S.step(g);
    assert.ok(!e.frost && !rival.chill);
    st.wait = 0;
    if (tier >= 2) st.tier = tier;
    const before = { ...e }, dmg = 8 * scale * DT;
    S.step(g);
    approx(gap(e, before), 120 * DT * speed);
    approx(e.hp, e.max - dmg * taken);
    approx(rival.hp, rival.max - dmg);
    assert.equal(rival.chill, 0.3);
    assert.equal(h.chill, 0);
    assert.equal(h.hp, h.max);
    assert.equal(Boolean(e.brittle), tier >= 2);
    assert.equal(Boolean(e.deepBrittle), tier === 3);
    place(e, MID.x + 300, MID.y);
    const hp = e.hp;
    hit(g, h, e, 10);
    approx(hp - e.hp, 10 * taken);
    run(g, 0.3);
    assert.ok(e.frost === undefined && e.brittle === undefined && e.deepBrittle === undefined);
  }
});

test('rounded snapshot preserves field order with all expansion fields and empowered Pierce', () => {
  const g = S.createGame(14, { daily: '2026-12-18', stake: 5, citadel: true });
  const h = shrineAtMid(g, 'blood_altar', 0.12345);
  h.relics = ['pierce'];
  h.empowered = ['pierce'];
  g.onlyEclipse = g.eclipse = 'ash_storm';
  const st = S.addStruct(g, 'frost', 0, MID.cx, MID.cy + 2);
  st.wait = 0;
  st.tier = 3;
  g.dropTimer = 0;
  g.teams[0].coreBuff = 1;
  S.spawnEnemy(g, 'matriarch', 0, MID.x + 90, MID.y + 80);
  S.spawnEnemy(g, 'sovereign', 0, MID.x - 90, MID.y + 80);
  S.step(g, { [DART]: { fire: true, sprint: true } });
  assert.ok(g.wrecks.some((w) => w.drop));
  assert.ok(g.enemies.every((e) => e.deepBrittle && e.brittle && e.frost && e.shield));
  assert.equal(S.snapshot(g), JSON.stringify({ ...g, spawn: undefined, trail: undefined, onlyEclipse: undefined, pending: g.spawn.length },
    (_, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v));
});

test('empowerment scales relic bonuses without scaling base stats or independent synergy bonuses', () => {
  const g = arena(), h = place(g.heroes[DART], MID.x, MID.y);
  h.empowered = h.relics = ['rapidbolt', 'pierce', 'overcharge', 'fortifier', 'executioner', 'arc_coil'];
  h.shotsFired = 3;
  S.step(g, { [DART]: { fire: true, q: true } });
  const shot = g.shots[0];
  approx(S.heroFireMult(h), 1.1875 * 1.1);
  approx(Math.hypot(shot.vx, shot.vy), S.HEROES.dart.gun.speed * 1.15);
  approx(shot.pierce, 1);
  approx(h.qCd, S.HEROES.dart.q.cd * 0.775);
  assert.equal(S.buildCost(h.kind, 'turret', h), 33);
  const boss = S.spawnEnemy(g, 'matriarch', 0, shot.x + 30, shot.y);
  const other = S.spawnEnemy(g, 'skitter', 0, shot.x + 30, shot.y + 85);
  boss.stun = other.stun = 1;
  S.step(g);
  approx(boss.max - boss.hp, S.HEROES.dart.gun.dmg * 1.35 * 1.15 * S.TRIO_RESONANCES.hunter.effect.eliteBossRivalMult); // three hunter Relics: the Trio Resonance, which empowerment leaves alone
  approx(other.max - other.hp, S.HEROES.dart.gun.dmg * 0.55 * 1.25);
  approx(h.ult, h.stats.dmg * 0.25 * 1.25);
});

test('empowered Salvager pays whole Scrap, and empowered Vampiric and Thorns restore their exact bonuses', () => {
  const g = arena(), h = place(g.heroes[DART], MID.x, MID.y);
  h.empowered = h.relics = ['salvager', 'vampiric', 'thorns'];
  h.hp = 20;
  for (let i = 0; i < 16; i++) {
    const e = S.spawnEnemy(g, 'skitter', 0, MID.x + 250, MID.y);
    hit(g, h, e, 50);
  }
  assert.equal(g.teams[0].scrap, S.START_SCRAP + 21);
  assert.equal(h.hp, 100);
  const melee = S.spawnEnemy(g, 'breaker', 0, MID.x + 30, MID.y);
  S.step(g);
  assert.equal(melee.max - melee.hp, 15);
  assert.equal(h.hp, 100 - 25 + 15);
});

test('review regressions: closest hero takes shrine reward, Matriarch caps brood & avoids walls, and sovereignStep matches blink landing', () => {
  // 1. Shrine personal reward goes to the hero closest to the center, not lowest slot (Anvil).
  const g1 = arena(), sh = shrineAtMid(g1, 'blood_altar', 2.999);
  place(g1.heroes[ANVIL], MID.x + 120, MID.y);
  place(g1.heroes[DART], MID.x + 10, MID.y);
  S.step(g1);
  assert.equal(g1.shrine, null);
  assert.ok(g1.heroes[DART].draft && !g1.heroes[ANVIL].draft);

  // 2. Matriarch caps active Skitters per team at 18 and never spawns Skitters inside or behind blocking Walls.
  const g2 = arena();
  const mat = S.spawnEnemy(g2, 'matriarch', 0, MID.x, MID.y);
  const wall = S.addStruct(g2, 'wall', 0, MID.cx + 1, MID.cy);
  mat.brood = DT;
  S.step(g2);
  const firstBrood = g2.enemies.filter((e) => e.type === 'skitter');
  assert.equal(firstBrood.length, 3);
  assert.ok(firstBrood.every((e) => e.x < wall.x - S.CELL / 2 || S.structAt(g2, S.cellOf(e.x), S.cellOf(e.y)) !== wall));
  for (let i = 0; i < 16; i++) S.spawnEnemy(g2, 'skitter', 0, MID.x - 100, MID.y);
  assert.equal(g2.enemies.filter((e) => e.type === 'skitter').length, 19);
  mat.brood = DT;
  S.step(g2);
  assert.equal(g2.enemies.filter((e) => e.type === 'skitter').length, 19);

  // 3. sovereignStep matches blink landing in open space and stops before a blocking Wall.
  for (const blocked of [false, true]) {
    const g3 = arena(), sov = S.spawnEnemy(g3, 'sovereign', 0, MID.x, MID.y);
    place(g3.heroes[ANVIL], MID.x + 220, MID.y);
    if (blocked) S.addStruct(g3, 'wall', 0, MID.cx + 2, MID.cy);
    const predicted = S.sovereignStep(g3, sov);
    sov.blink = DT;
    S.step(g3);
    approx(sov.x, predicted.x);
    approx(sov.y, predicted.y);
    if (blocked) assert.ok(sov.x < (MID.cx + 2) * S.CELL);
    else approx(sov.x, MID.x + 160);
  }
});

test('structure recycle refunds 100% of actual paid cost within 3 s, decays 75% to 60% over 60 s, and damaged upgrades keep old placedAt', () => {
  const g = arena(), cog = place(g.heroes[AMBER + COG], MID.x, MID.y), anvil = place(g.heroes[AMBER + ANVIL], MID.x + 10, MID.y), T = g.teams[0];
  T.scrap = 200;
  run(g, DT, { [AMBER + COG]: { build: { type: 'turret', cx: MID.cx + 1, cy: MID.cy } } });
  const paid = S.buildCost('cog', 'turret', cog);
  assert.equal(T.scrap, 200 - paid);
  run(g, 2);
  run(g, DT, { [AMBER + COG]: { remove: { cx: MID.cx + 1, cy: MID.cy } } });
  assert.equal(T.scrap, 200, '100% refund of Cog discounted cost within 3 s');

  const st = S.addStruct(g, 'wall', 0, MID.cx + 2, MID.cy);
  assert.equal(S.refundAmount(st, st.placedAt + 3), 10, '100% at exactly 3 s');
  assert.equal(S.refundAmount(st, st.placedAt + 3.1), 7, 'drops to 75% after 3 s');
  assert.equal(S.refundAmount({ ...st, cost: 100 }, st.placedAt + 33), 67, '67.5% halfway through decay');
  assert.equal(S.refundAmount({ ...st, cost: 100 }, st.placedAt + 63), 60, '60% floor at 63 s');
  assert.equal(S.refundAmount({ ...st, cost: 100 }, st.placedAt + 300), 60, 'holds 60% floor');

  st.placedAt = g.t - 65;
  st.hp = st.max * 0.4;
  run(g, DT, { [AMBER + ANVIL]: { build: { type: 'wall', cx: st.cx, cy: st.cy } } });
  assert.ok(g.t - st.placedAt > 60, 'upgrading damaged structure does not reset 3 s window');
  const before = T.scrap;
  run(g, DT, { [AMBER + ANVIL]: { remove: { cx: st.cx, cy: st.cy } } });
  assert.equal(T.scrap, before + 12, '60% of 20 paid cost');
  void anvil;
});

test('classic spawns spread across varied on-land angles and distances and avoid blocking walls', () => {
  const g = S.createGame(42);
  S.startNight(g);
  g.spawn = g.spawn.filter((sp) => sp.team === 0);
  const em = g.teams[0].ember;
  S.addStruct(g, 'wall', 0, Math.floor((em.x + 500) / S.CELL), Math.floor(em.y / S.CELL));
  run(g, 20);
  const angles = new Set(g.enemies.map((e) => Math.round(Math.atan2(e.y - em.y, e.x - em.x) * 10)));
  const dists = new Set(g.enemies.map((e) => Math.round(gap(e, em) / 20)));
  assert.ok(g.enemies.length >= 10);
  assert.ok(angles.size >= 4 && dists.size >= 2, 'varied angles and distances');
  assert.ok(g.enemies.every((e) => S.inArena(e.x, e.y, S.ENEMIES[e.type].r)));
});

test('Overclock doubles Pylons, flat Spike DPS and Generator rate, and Aegis reduces incoming structure damage', () => {
  const frostDmg = (oc) => {
    const g = arena(), st = S.addStruct(g, 'frost', 0, MID.cx, MID.cy);
    st.wait = 0;
    const e = S.spawnEnemy(g, 'breaker', 0, MID.x + 80, MID.y);
    e.stun = 5;
    if (oc) g.teams[0].overclock = 5;
    run(g, 1);
    return e.max - e.hp;
  };
  approx(frostDmg(true), frostDmg(false) * 2);

  const spikesDmg = (oc) => {
    const g = arena();
    S.addStruct(g, 'spikes', 0, MID.cx, MID.cy);
    const e = S.spawnEnemy(g, 'breaker', 0, MID.x, MID.y);
    e.stun = 5;
    if (oc) g.teams[0].overclock = 5;
    run(g, 1);
    return e.max - e.hp;
  };
  approx(spikesDmg(true) - spikesDmg(false), 30 * (1 + 59 * 1.15) / 60);

  const filled = (oc) => {
    const g = arena(), st = S.addStruct(g, 'shield', 0, MID.cx, MID.cy);
    st.wait = 0;
    const h = place(g.heroes[AMBER + DART], MID.x, MID.y);
    if (oc) g.teams[0].overclock = 5;
    run(g, 0.5);
    return h.shield;
  };
  approx(filled(true), filled(false) * 2);

  const g = arena();
  const mine = ['wall', 'turret', 'shield', 'frost'].map((type, i) => S.addStruct(g, type, 0, MID.cx - 10 + i * 5, MID.cy));
  const spikes = S.addStruct(g, 'spikes', 0, MID.cx, MID.cy + 6);
  const rival = S.addStruct(g, 'wall', 1, MID.cx + 15, MID.cy);
  g.teams[0].aegis = 6;
  g.eclipse = 'volatile';
  for (const st of [...mine, rival]) {
    st.hp = st.max;
    const bomb = S.spawnEnemy(g, 'skitter', 0, st.x + 30, st.y); // outside the cell so the shot kills the Skitter, inside Volatile's r=75 blast
    bomb.hp = 1;
    bomb.stun = 5;
    hit(g, g.heroes[AZURE + DART], bomb, 10);
  }
  const blast = S.volatileBlast(g);
  for (const st of mine) approx(st.max - st.hp, blast * S.HEROES.forge.r.structTaken);
  approx(rival.max - rival.hp, blast);
  const b0 = S.spawnEnemy(g, 'breaker', 0, spikes.x, spikes.y), wear = spikes.hp;
  b0.stun = 5;
  S.step(g);
  approx(wear - spikes.hp, (30 + b0.max * 0.02) * 0.4 * DT);
});

test('missed offers preserve order, Dawn and Altar caps, and queue at most four behind the open draft', () => {
  const g = arena(37), h = shrineAtMid(g, 'blood_altar', 3 - DT);
  h.relics = S.RELIC_IDS.slice(0, 5);
  g.wave = 2;
  S.startDay(g);
  const first = structuredClone(h.draft);
  S.step(g);
  assert.equal(h.pendingDrafts, 1);
  S.startNight(g);
  for (let i = 0; i < 5; i++) S.startDay(g);
  assert.deepEqual(h.draft, first);
  assert.equal(h.pendingDrafts, 4);
  const wire = JSON.parse(S.snapshot(g)).heroes[DART];
  assert.equal(wire.pendingDrafts, 4);
  assert.ok(!('pendingCaps' in wire));
  S.step(g, { [DART]: { pick: 2 } });
  assert.equal(h.relics[5], first.choices[2]);
  assert.equal(h.draft.rerolls, 1, 'Altar still offers a seventh Relic');
  S.step(g, { [DART]: { pick: 1 } });
  assert.equal(h.relics.length, 7);
  for (let i = 0; i < 3; i++) {
    assert.equal(h.draft.mastery, true);
    S.step(g, { [DART]: { pick: 0 } });
  }
  assert.equal(new Set(h.empowered).size, 3);
  assert.equal(h.draft, null);
  assert.ok(!('pendingDrafts' in JSON.parse(S.snapshot(g)).heroes[DART]));
});

test('Mastery empowers Thorns and Capacitor once and keeps offering capped healing or team Scrap', () => {
  for (const id of ['thorns', 'capacitor']) {
    const g = arena(), h = place(g.heroes[DART], MID.x, MID.y), T = g.teams[0];
    h.relics = S.RELIC_IDS.filter((r) => !['thorns', 'capacitor'].includes(r)).slice(0, 5);
    h.empowered = [...h.relics];
    offer(h, id);
    S.step(g, { [DART]: { pick: 0 } });
    g.wave = 6;
    S.startDay(g);
    S.step(g, { [DART]: { pick: 0 } });
    assert.ok(h.empowered.includes(id));
    if (id === 'thorns') assert.deepEqual([h.hp, h.max], [164, 164]);
    else assert.deepEqual([h.shield, h.shieldMax], [44, 44]);
    S.startDay(g);
    assert.deepEqual(h.draft, { choices: ['scrap', 'mend_ember'], rerolls: 0, mastery: true });
    S.step(g, { [DART]: { pick: 2, reroll: true } });
    assert.ok(h.draft);
    S.step(g, { [DART]: { pick: 0 } });
    assert.deepEqual([T.scrap, h.stats.scrap, h.ult], [S.START_SCRAP + 45, 45, 30]);
    assert.ok(g.fx.some((f) => f.kind === 'scrap' && f.owner === DART && f.r === 38));
    T.ember.hp -= 200;
    for (const missing of [50, 0]) {
      S.startDay(g);
      S.step(g, { [DART]: { pick: 1 } });
      assert.equal(T.ember.hp, T.ember.max - missing);
    }
    assert.equal(h.ult, 80);
    assert.ok(g.fx.some((f) => f.kind === 'heal' && f.owner === DART && f.r === 44));
  }
});

test('Citadel cycles the oldest unclaimed crate and protects a living scavenger', () => {
  const g = S.createGame(25, { citadel: true });
  const drop = () => { g.dropTimer = 0; S.step(g, { [DART]: { use: true } }); };
  for (let i = 0; i < 6; i++) drop();
  const [first, second, third] = g.wrecks.filter((w) => w.drop);
  place(g.heroes[DART], first.x, first.y).scavId = first.id;
  drop();
  assert.ok(g.wrecks.includes(first) && !g.wrecks.includes(second));
  assert.equal(g.wrecks.filter((w) => w.drop).length, 6);
  Object.assign(g.heroes[DART], { alive: false, respawn: 3 });
  drop();
  assert.ok(!g.wrecks.includes(first) && g.wrecks.includes(third));
});

test('Spikes scale with max HP, cap boss damage, shred follow-up hits and partially re-arm at dawn', () => {
  for (const [type, pct, stake] of [['breaker', 0.02, 0], ['colossus', 0.005, 2]]) {
    const g = arena(), st = S.addStruct(g, 'spikes', 0, MID.cx, MID.cy);
    g.stake = stake;
    const e = S.spawnEnemy(g, type, 0, st.x, st.y);
    e.stun = 10;
    S.step(g);
    const dmg = (30 + pct * e.max) * DT;
    approx(e.max - e.hp, dmg);
    approx(st.max - st.hp, dmg * 0.4);
    assert.equal(e.shred, 1.5);
    e.x += 120;
    hit(g, g.heroes[PATCH], e, 10);
    approx(e.max - e.hp, dmg + 11.5);
    run(g, 1.5);
    assert.ok(e.shred === undefined);
    st.hp = 50;
    S.startDay(g);
    assert.equal(st.hp, stake ? 150 : 250);
  }
});

test('Vanguard lunge follows aim or tiny move vectors, respects walls and taunts past aggro range', () => {
  const g = arena(), h = place(g.heroes[ANVIL], MID.x, MID.y);
  const predicted = { ...h };
  S.vanguardLunge(g, predicted, Number.MIN_VALUE, Number.MIN_VALUE);
  approx(gap(h, predicted), 95);
  S.addStruct(g, 'wall', 1, MID.cx - 1, MID.cy);
  S.vanguardLunge(g, h, -1, 0);
  assert.equal(S.cellOf(h.x), MID.cx);
  place(h, MID.x, MID.y);
  const e = S.spawnEnemy(g, 'breaker', 0, MID.x + 220, MID.y);
  const ghost = { ...h };
  S.vanguardLunge(g, ghost, 0, 0);
  S.step(g, { [ANVIL]: { q: true } });
  assert.equal(h.x, MID.x + 95);
  assert.equal(h.x, ghost.x);
  assert.equal(e.taunt, ANVIL);
  approx(e.tauntTtl, 3.5 - DT);
  approx(e.frost, 2 - DT);
  assert.ok(gap(h, e) > S.AGGRO);
  place(g.heroes[PATCH], e.x + 55, e.y);
  const x = e.x;
  run(g, 1.8);
  assert.ok(e.x < x, 'moves toward Anvil despite a nearer Patch');
  run(g, 1.8);
  assert.ok(e.taunt === undefined && e.tauntTtl === undefined);
});

test('Fortify slows AI movement only within 150 units', () => {
  for (const d of [145, 155]) {
    const g = arena(), h = place(g.heroes[ANVIL], MID.x, MID.y);
    h.ult = 100;
    const e = S.spawnEnemy(g, 'skitter', 0, h.x + d, h.y);
    S.step(g, { [ANVIL]: { r: true } });
    approx(h.x + d - e.x, S.ENEMIES.skitter.speed * DT * (d < 150 ? 0.8 : 1));
  }
});

test('Dash grants tempo, priority damage stacks, and Mend cleanses and hastens nearby allies', () => {
  const g = arena(), h = place(g.heroes[DART], MID.x, MID.y);
  S.step(g, { [DART]: { q: true } });
  assert.equal(h.tempo, 2.5);
  approx(S.heroSpeed(h), S.HEROES.dart.speed * 1.15);
  const e = S.spawnEnemy(g, 'spitter', 0, h.x + 20, h.y);
  e.stun = 5;
  S.step(g, { [DART]: { fire: true } });
  approx(e.max - e.hp, S.HEROES.dart.gun.dmg * 1.25 * 1.15);
  place(g.heroes[PATCH], h.x - 160, h.y);
  h.chill = h.stun = 5;
  h.hp = 10;
  S.step(g, { [PATCH]: { q: true } });
  assert.deepEqual([h.chill, h.stun, h.haste, h.hp], [0, 0, 2.5, 85]);
  approx(S.heroSpeed(h), S.HEROES.dart.speed * 1.15 * 1.2);
  run(g, 2.6);
  approx(S.heroSpeed(h), S.HEROES.dart.speed);
});

test('Tinker Aura boosts friendly generators and pylons only near a living Cog, who also builds faster', () => {
  const g = arena(), cog = place(g.heroes[COG], MID.x, MID.y);
  const build = { type: 'shield', cx: MID.cx + 1, cy: MID.cy };
  S.step(g, { [COG]: { build } });
  const shield = g.structs[0];
  approx(shield.wait, 2 * 0.7 - DT);
  const frost = S.addStruct(g, 'frost', 0, MID.cx, MID.cy - 1);
  shield.wait = frost.wait = 0;
  const e = S.spawnEnemy(g, 'breaker', 0, MID.x + 110, MID.y);
  e.stun = 5;
  const h = place(g.heroes[DART], MID.x, MID.y);
  for (const mult of [1.15, 1]) {
    const hp = e.hp, before = h.shield;
    S.step(g);
    approx(hp - e.hp, 8 * DT * mult);
    approx(h.shield - before, 25 * DT * mult);
    Object.assign(cog, { alive: false, respawn: 3 });
  }
});

test('Reforge pulses shields and tempers repaired Spikes against wear', () => {
  const g = arena(), h = place(g.heroes[FORGE], MID.x, MID.y);
  const mate = place(g.heroes[ANVIL], MID.x - 160, MID.y);
  mate.shield = 30;
  mate.shieldCd = 3;
  const st = S.addStruct(g, 'spikes', 0, MID.cx + 4, MID.cy);
  st.hp = 10;
  assert.ok(S.canCast(g, h, 'q'));
  S.step(g, { [FORGE]: { q: true } });
  assert.deepEqual([st.hp, mate.shield], [120, 55]);
  approx(st.temper, 5 - DT);
  const e = S.spawnEnemy(g, 'breaker', 0, st.x, st.y);
  e.stun = 8;
  S.step(g);
  approx(120 - st.hp, (30 + e.max * 0.02) * DT * 0.4 * 0.8);
  run(g, 5);
  assert.ok(st.temper === undefined);
});

function collect(g, h, kind) {
  g.pickups.push({ id: g.nextId++, kind, x: h.x, y: h.y, ttl: 30 });
  S.step(g);
}

test('Goldrush multiplies team kill and wreck rewards, stacks to 45 and expires', () => {
  const g = arena(), T = g.teams[0], h = place(g.heroes[DART], MID.x, MID.y);
  collect(g, g.heroes[PATCH], 'goldrush');
  assert.equal(T.goldrush, 30);
  collect(g, h, 'goldrush');
  assert.equal(T.goldrush, 45);
  assert.ok(g.fx.some((f) => f.kind === 'goldrush' && f.r === 44));
  hit(g, h, S.spawnEnemy(g, 'breaker', 0, h.x + 300, h.y), 500);
  hit(g, h, place(g.heroes[AZURE + PATCH], h.x - 300, h.y), 500);
  assert.equal(T.scrap, S.START_SCRAP + 2 + 30);
  for (const drop of [true, false]) {
    g.wrecks.push({ id: g.nextId++, x: h.x, y: h.y, scrap: 11, drop });
    run(g, 0.8, { [DART]: { use: true } });
  }
  assert.equal(h.stats.scrap, 34);
  assert.equal(T.scrap, S.START_SCRAP + 66);
  T.goldrush = DT;
  S.step(g);
  assert.equal(T.goldrush, 0);
});

test('Unity grants and refreshes a single team shield, regen, chill immunity, damage reduction and structure haste', () => {
  const g = arena(), h = place(g.heroes[DART], MID.x, MID.y), T = g.teams[0];
  h.chill = 4;
  collect(g, g.heroes[PATCH], 'unity');
  assert.deepEqual([T.unity, h.shield, h.shieldMax, h.chill], [15, 40, 40, 0]);
  assert.ok(g.fx.some((f) => f.kind === 'unity' && f.r === 64));
  assert.equal(g.teams[1].unity, 0);
  assert.equal(S.heroFireMult(h, g), 1.2);
  approx(S.heroSpeed(h, g), S.HEROES.dart.speed * 1.2);
  const e = S.spawnEnemy(g, 'skitter', 0, h.x + 20, h.y, 'frost');
  S.step(g);
  approx(h.shield, 40 - S.enemyDmg(g, e.type) * S.ELITES.frost.dmgMult * 0.8);
  assert.equal(h.chill, 0);
  collect(g, h, 'unity');
  assert.deepEqual([T.unity, h.shield, h.shieldMax], [25, 40, 40]);
  const st = S.addStruct(g, 'turret', 0, MID.cx - 2, MID.cy);
  st.hp = h.hp = 50;
  st.cd = 1;
  S.step(g, {}, 0.25);
  approx(st.cd, 1 - 0.25 * 1.3);
  assert.deepEqual([h.hp, st.hp], [52, 53]);
  T.unity = DT;
  S.step(g);
  assert.deepEqual([T.unity, h.shield, h.shieldMax], [0, 0, 0]);
});

test('new active timers round deterministically on the wire, leaving taunt internal and inactive fields absent', () => {
  const g = arena(), h = g.heroes[DART], T = g.teams[0];
  const e = S.spawnEnemy(g, 'breaker', 0, MID.x, MID.y);
  const st = S.addStruct(g, 'spikes', 0, MID.cx, MID.cy);
  e.taunt = ANVIL;
  e.tauntTtl = 1;
  h.tempo = h.haste = T.unity = T.goldrush = e.shred = st.temper = 2.3456;
  const wire = JSON.parse(S.snapshot(g));
  assert.equal(S.snapshot(g), S.snapshot(structuredClone(g)));
  assert.ok(!('taunt' in wire.enemies[0]) && !('tauntTtl' in wire.enemies[0]));
  assert.deepEqual([wire.heroes[DART].tempo, wire.heroes[DART].haste, wire.teams[0].unity, wire.teams[0].goldrush,
    wire.enemies[0].shred, wire.structs[0].temper], Array(6).fill(2.35));
  h.tempo = h.haste = e.shred = st.temper = 0;
  assert.doesNotMatch(S.snapshot(g), /"(tempo|haste|temper|shred|pendingDrafts)":/);
});

test('seeded Unity rolls straddle the 8%, 20% and 50% thresholds after the pickup drop roll', () => {
  // Each seed drops a gem and lands within 0.001 of the relevant boundary on its second draw.
  for (const [type, elite, below, above] of [
    ['breaker', null, 910, 2994], ['breaker', 'plated', 4218, 9330], ['colossus', null, 1177, 2007],
  ]) {
    for (const seed of [below, above]) {
      const g = arena(), e = S.spawnEnemy(g, type, 0, MID.x, MID.y, elite);
      g.seed = seed;
      hit(g, g.heroes[PATCH], e, 5000);
      assert.equal(g.pickups.length, 1);
      assert.equal(g.pickups[0].kind === 'unity', seed === below);
    }
  }
});

test('expanded choices keep all fifteen seats and apply modifiers without changing the classic definitions', () => {
  const heroChoices = Object.fromEntries(S.ALL_HERO_IDS.map((kind, i) => [i, { kind, aspect: 1 }]));
  const g = S.createGame(10, { heroChoices });
  assert.deepEqual(S.HERO_IDS, ['anvil', 'dart', 'patch', 'cog', 'forge']);
  assert.deepEqual(S.EXTRA_HERO_IDS, ['cinder', 'prism', 'bramble']);
  assert.equal(g.heroes.length, S.SLOTS);
  assert.equal(S.SLOTS, 15);
  assert.equal(Object.keys(S.STRUCTS).length, 11);
  assert.equal(Object.keys(S.ENEMIES).length, 17);
  assert.equal(g.map, 'glacier');
  for (const h of g.heroes) {
    assert.equal(h.team, Math.floor(h.i / 5));
    const base = S.HEROES[h.kind], aspect = S.aspectOf(h);
    approx(h.max, base.hp * (aspect.statMod.hp ?? 1));
    approx(S.heroSpeed(h), base.speed * (aspect.statMod.speed ?? 1));
    approx(S.heroDef(h).gun.dmg, base.gun.dmg * (aspect.gunMod.dmg ?? 1));
  }
  const wire = JSON.parse(S.snapshot(g));
  assert.equal(wire.heroes[7].aspect, 1);
  assert.ok(!('aspect' in wire.heroes[S.ALL_HERO_IDS.length])); // the first seat past the choices
  assert.ok(!('hazards' in wire || 'convoy' in wire || 'scenario' in wire || 'sandbox' in wire));
  assert.equal(S.createGame(1, { heroChoices: { 1: { kind: '__proto__', aspect: -1 } } }).heroes[1].kind, 'dart');
});

test('Duel, co-op, day length, wave scale and PvP rules apply at authoritative boundaries', () => {
  const g = S.createGame(1, { mutators: { teams: 2, startScrap: 77, dayLength: 21, pvp: false,
    waveScale: 2, botDifficulty: 'veteran' } });
  assert.deepEqual(g.teams.map(T => T.alive), [true, true, false]);
  assert.ok(g.heroes.slice(JADE).every(h => h.out));
  assert.equal(g.teams[0].scrap, 77);
  assert.equal(g.timer, 21);
  assert.equal(g.botDifficulty, 'veteran');
  const h = place(g.heroes[0], MID.x, MID.y);
  const rival = place(g.heroes[AZURE + DART], MID.x + 40, MID.y);
  const wall = S.addStruct(g, 'wall', 1, MID.cx + 3, MID.cy);
  for (const o of [rival, wall, g.teams[1].ember]) hit(g, h, o, 2000);
  S.step(g, { 0: { q: true } });
  assert.equal(rival.stun, 0);
  for (const o of [rival, wall, g.teams[1].ember]) assert.equal(o.hp, o.max);
  S.startNight(g);
  assert.equal(g.spawn.length, 40);
  S.startDay(g);
  assert.equal(g.timer, 21);
  const solo = S.createGame(3, { mutators: { teams: 1, startScrap: -4, dayLength: 200 } });
  assert.deepEqual([solo.citadel, solo.teams[0].scrap, solo.timer], [true, 0, 120]);
});

test('static terrain, ice carry, brush visibility, grove healing and Caldera restart stay deterministic', () => {
  const ruin = S.createGame(2, { map: 'ruin' }), terrain = S.mapTerrain(ruin);
  const { cx, cy } = terrainBlockingCells(terrain)[0];
  const h = place(ruin.heroes[0], cx * S.CELL + 20, cy * S.CELL - 1);
  assert.equal(S.canBuild(ruin, h.i, 'wall', cx, cy), 'terrain');
  S.moveHero(ruin, h, 0, 5);
  assert.ok(h.y < cy * S.CELL);
  assert.ok(S.shotHit(ruin, { x: cx * S.CELL + 20, y: cy * S.CELL + 20, team: 0 }).terrain);
  S.addStruct(ruin, 'wall', 0, 40, 18);
  assert.equal(S.mapTerrain(ruin), terrain);
  const ice = arena(), patch = S.mapTerrain(ice).ice[0], skater = place(ice.heroes[1], patch.x, patch.y);
  S.moveHero(ice, skater, 3, 0);
  S.moveHero(ice, skater, 0, 0);
  assert.ok(skater.x > patch.x + 3 && skater.x < patch.x + 6);
  const spire = S.createGame(1, { map: 'spire' }), { brush, groves } = S.mapTerrain(spire);
  const o = place(spire.heroes[1], brush[0].x, brush[0].y);
  assert.equal(S.visible(spire, { x: o.x - 160, y: o.y, team: 2 }, o, 500), false);
  place(o, groves[0].x, groves[0].y);
  o.hp = 30;
  S.step(spire, {}, 0.5);
  assert.equal(o.hp, 34);
  const spitter = S.spawnEnemy(spire, 'spitter', 0, brush[0].x, brush[0].y);
  const defender = place(spire.heroes[PATCH], spitter.x - 160, spitter.y);
  assert.equal(S.visible(spire, defender, spitter, 280), false);
  S.step(spire);
  assert.ok(spitter.cd > 0 && S.visible(spire, defender, spitter, 280), 'defenders can return fire into brush');
  spire.eclipse = 'phantom_fog';
  assert.equal(S.visible(spire, defender, spitter, 280), false, 'revealing the attacker still respects fog');
  const g = S.createGame(5, { map: 'caldera' });
  S.startNight(g);
  g.spawn = [{ type: 'skitter', at: 100, team: 0 }];
  const vent = S.mapTerrain(g).vents.reduce((a, b) => a.offset < b.offset ? a : b);
  place(g.heroes[1], vent.x, vent.y);
  run(g, vent.offset + 0.2);
  assert.ok(g.hazards?.length && g.fx.some(f => f.kind === 'ventTelegraph'));
  const restored = JSON.parse(JSON.stringify(g));
  run(g, 1.9);
  run(restored, 1.9);
  assert.equal(S.snapshot(g), S.snapshot(restored));
  assert.ok(g.fx.some(f => f.kind === 'eruption'));
  assert.equal(g.heroes[1].hp, g.heroes[1].max - S.MAPS.caldera.ventDamageHero);
  S.startDay(g);
  assert.doesNotMatch(S.snapshot(g), /"(hazards|mapState|terrain|positionHistory|adjacencies)":/);
});

function customHero(kind, aspect = 0) {
  const g = S.createGame(88, { heroChoices: { 1: { kind, aspect } } });
  const h = place(g.heroes[1], MID.x, MID.y);
  const enemy = (x, y = 0) => Object.assign(S.spawnEnemy(g, 'breaker', 0, h.x + x, h.y + y), { stun: 5 });
  return { g, h, enemy };
}

test('Cinder burns a cone and a wall, then detonates the burning front as the ring reaches it', () => {
  const { g, h, enemy } = customHero('cinder', 1);
  const front = enemy(170), side = enemy(170, 100), behind = enemy(-170);
  S.step(g, { 1: { fire: true, q: true, aim: 0 } });
  assert.ok(front.burn && side.burn && !behind.burn);
  assert.equal(h.qCd, 10);
  h.ult = 100;
  S.step(g, { 1: { r: true } });
  assert.ok(front.hp > 230);
  run(g, 0.4);
  assert.ok(front.hp < 180 && side.hp < 180 && behind.hp === behind.max);
  assert.ok(g.fx.some(f => f.kind === 'nova'));
  assert.ok(g.matchStats.teams[0].ability > 100 && g.matchStats.teams[0].gun > 0);
  assert.ok(h.ult < 10, `the nova's own hits do not charge the next one (only the burns before it do): ${h.ult}`);
});

test('Prism pierces three distinct targets, leaves a decoy and strikes the telegraphed lane once', () => {
  const { g, h, enemy } = customHero('prism');
  const pack = [100, 200, 300, 400].map(x => enemy(x));
  S.step(g, { 1: { fire: true } });
  run(g, 0.3);
  assert.deepEqual(pack.map(e => e.max - e.hp), [44, 33, 24.75, 0]);
  h.ult = 100;
  S.step(g, { 1: { r: true } });
  run(g, 0.5);
  assert.equal(pack[3].hp, pack[3].max);
  const charged = h.ult;
  run(g, 0.3);
  assert.equal(pack[3].max - pack[3].hp, 155);
  assert.ok(h.ult <= charged, 'nor does the beam\'s');
  const x = h.x;
  S.step(g, { 1: { q: true } });
  approx(h.x - x, 160);
  assert.equal(g.zones[0].x, x);
  assert.equal(g.zones[0].kind, 'decoy');
});

test('Bramble bounces a chakram, roots a pack and reflects a hostile projectile at the dome edge', () => {
  const { g, h, enemy } = customHero('bramble');
  const a = enemy(110), b = enemy(180, 50), c = enemy(230, 125);
  S.step(g, { 1: { fire: true, q: true } });
  assert.ok(a.root && b.root && a.snared);
  run(g, 0.6);
  assert.ok([a, b, c].every(e => e.hp < e.max));
  h.ult = 100;
  g.shots.push({ id: g.nextId++, x: h.x - 180, y: h.y, vx: 600, vy: 0, dmg: 10, team: -1, owner: -1, ttl: 1 });
  S.step(g, { 1: { r: true } });
  const shot = g.shots.find(o => o.vx < 0);
  assert.deepEqual([shot.owner, shot.team, shot.dmg], [1, 0, 7]);
});

test('adjacency graph activates after construction, refreshes after removal and applies plating to a wall', () => {
  const g = arena(), wall = S.addStruct(g, 'wall', 0, MID.cx, MID.cy);
  const shield = S.addStruct(g, 'shield', 0, MID.cx + 1, MID.cy);
  const relay = S.addStruct(g, 'relay', 0, MID.cx + 2, MID.cy);
  const turret = S.addStruct(g, 'turret', 0, MID.cx + 3, MID.cy);
  const frost = S.addStruct(g, 'frost', 0, MID.cx + 4, MID.cy);
  assert.equal(S.structureAdjacencies(g).links.length, 0);
  run(g, 2.1);
  const graph = S.structureAdjacencies(g);
  assert.deepEqual(graph.byId[turret.id].effects, { range: 1.15, chilledDmg: 1.25 });
  assert.equal(graph.byId[relay.id].effects.output, 1.15);
  assert.equal(graph.byId[wall.id].effects.taken, 0.8);
  hit(g, g.heroes[AZURE], wall, 100);
  assert.equal(wall.hp, 220);
  hit(g, g.heroes[AZURE], shield, 500);
  assert.equal(S.structureAdjacencies(g).byId[wall.id].effects.taken, undefined);
  assert.ok(!S.structureAdjacencies(g).byId[shield.id]);
  assert.equal(S.structureAdjacencies(g).byId[frost.id].neighbors[0], turret.id);
});

test('relay pays whole daytime Scrap, awards its raid bounty and a pad has separate rider cooldowns', () => {
  const g = arena(), relay = S.addStruct(g, 'relay', 0, MID.cx, MID.cy);
  relay.wait = 0;
  run(g, 5);
  assert.equal(g.teams[0].scrap, S.START_SCRAP + 2);
  hit(g, g.heroes[AZURE], relay, 500);
  assert.equal(g.teams[1].scrap, S.START_SCRAP + S.STRUCTS.relay.bounty);
  const pad = S.addStruct(g, 'jumppad', 0, MID.cx, MID.cy);
  pad.wait = 0;
  const a = place(g.heroes[0], pad.x, pad.y), b = place(g.heroes[1], pad.x, pad.y);
  S.step(g, { 0: { aim: Math.PI }, 1: { aim: 0 } });
  assert.equal(b.x - a.x, S.STRUCTS.jumppad.launchDist * 2);
  assert.equal(g.fx.filter(f => f.kind === 'jump').length, 2);
  place(a, pad.x, pad.y);
  S.step(g);
  assert.equal(a.x, pad.x);
});

test('mortars skip the dead zone, arc over walls, splash and leave Tier 3 fire', () => {
  const g = arena(), mortar = S.addStruct(g, 'mortar', 0, MID.cx, MID.cy);
  mortar.wait = 0;
  mortar.tier = 3;
  S.addStruct(g, 'wall', 2, MID.cx + 4, MID.cy);
  const enemies = [50, 250, 300].map(d => Object.assign(S.spawnEnemy(g, 'breaker', 0, MID.x + d, MID.y), { stun: 3 }));
  run(g, 0.6);
  assert.ok(enemies.every(e => e.hp === e.max));
  run(g, 0.4);
  assert.equal(enemies[0].hp, enemies[0].max);
  assert.ok(enemies.slice(1).every(e => e.hp < e.max - 101));
  assert.ok(g.fx.some(f => f.kind === 'mortar') && g.zones.some(z => z.kind === 'embers'));
  assert.ok(g.matchStats.teams[0].struct > 200);
});

test('specialists join progressively and the sapper, hexer, burrower and leech use distinct mechanics', () => {
  for (const wave of [2, 3, 4]) {
    const g = arena();
    g.wave = wave - 1;
    S.startNight(g);
    const kinds = new Set(g.spawn.map(sp => sp.type));
    assert.ok(kinds.has('leech'));
    assert.equal(kinds.has('sapper'), wave >= 3);
    assert.equal(kinds.has('hexer'), wave >= 3);
    assert.equal(kinds.has('burrower'), wave >= 4);
  }
  const g = arena(), wall = S.addStruct(g, 'wall', 0, MID.cx, MID.cy);
  const sapper = S.spawnEnemy(g, 'sapper', 0, wall.x, wall.y + 40);
  const digger = S.spawnEnemy(g, 'burrower', 0, wall.x, wall.y + 75);
  S.spawnEnemy(g, 'hexer', 0, wall.x + 300, wall.y);
  const ally = S.spawnEnemy(g, 'breaker', 0, wall.x + 350, wall.y);
  S.step(g);
  assert.ok(sapper.fuse && digger.tunnel && g.fx.some(f => f.kind === 'hex'));
  run(g, 1.3);
  assert.ok(sapper.dead && wall.hp < wall.max && ally.shield && ally.hex);
  run(g, 0.5);
  assert.ok(digger.y < wall.y && !digger.tunnel);
  const anvil = place(g.heroes[0], MID.x - 300, MID.y);
  const leech = S.spawnEnemy(g, 'leech', 0, anvil.x - 20, anvil.y);
  leech.hp = 20;
  S.step(g);
  assert.equal(leech.hp, 29);
  assert.equal(anvil.shield, 71);
  assert.ok(g.fx.some(f => f.kind === 'leech'));
});

test('Leviathan loses protection with each destroyed gun, Weaver splits once and sweeps after warning', () => {
  const g = arena(), h = g.heroes[PATCH];
  const boss = S.spawnEnemy(g, 'leviathan', 0, MID.x, MID.y);
  boss.stun = 2;
  hit(g, h, boss, 100);
  assert.equal(boss.max - boss.hp, 60);
  hit(g, h, boss.turrets[0], 300);
  assert.equal(boss.turrets.length, 1);
  hit(g, h, boss, 100);
  assert.equal(boss.max - boss.hp, 140);
  const weaver = S.spawnEnemy(g, 'void_weaver', 0, MID.x + 400, MID.y);
  place(h, weaver.x + 200, weaver.y);
  weaver.beamCd = DT;
  hit(g, h, weaver, weaver.max / 2);
  assert.ok(weaver.beam.age < 0);
  assert.equal(g.enemies.filter(e => e.mirage).length, 2);
  hit(g, h, weaver, 1);
  assert.equal(g.enemies.filter(e => e.mirage).length, 2);
  run(g, 2.4);
  assert.ok(h.hp < h.max);
});

test('a sandbox convoy ordered at night moves and retires with its escorts before dawn', () => {
  const g = S.createGame(7, { sandbox: true });
  S.startNight(g);
  assert.equal(S.applySandboxCommand(g, 0, 'spawn_convoy').ok, true);
  const { x, y, ttl } = g.convoy;
  S.step(g);
  assert.ok(gap(g.convoy, { x, y }) > 0);
  approx(g.convoy.ttl, ttl - DT);
  g.convoy.age = ttl - DT / 2;
  S.step(g);
  assert.equal(g.phase, 'night');
  assert.ok(!g.convoy && !g.enemies.some(e => e.escort));
});

test('merchant spends only on an eligible offer, convoy pays once and escorts retire', () => {
  const g = arena(), h = place(g.heroes[1], MID.x, MID.y);
  h.relics = ['cryo_core'];
  g.shrine = { x: h.x, y: h.y, kind: 'merchant_anvil', prog: 3, team: 0 };
  S.step(g);
  assert.deepEqual(h.empowered, h.relics);
  assert.equal(g.teams[0].scrap, 20);
  g.wave = 3;
  g.timer = g.dayLength - S.CONVOY_DEF.spawnDelay;
  S.step(g);
  const c = g.convoy, x = c.x;
  assert.equal(g.enemies.filter(o => o.escort).length, 6);
  S.step(g);
  assert.ok(c.x > x);
  hit(g, h, c, 800);
  assert.ok(!g.convoy && h.draft && !g.enemies.some(o => o.escort));
  assert.equal(g.teams[0].scrap, 80);
  S.step(g);
  assert.ok(!g.convoy && g.fx.some(f => f.kind === 'convoy'));
});

test('the merchant waits for funds, deals the purchaser a personal draft or repairs only missing Ember HP', () => {
  const g = arena(), h = place(g.heroes[COG], MID.x, MID.y), team = g.teams[0];
  const ready = () => ({ x: h.x, y: h.y, kind: 'merchant_anvil', prog: 3, team: 0 });
  g.shrine = ready();
  team.scrap = 54;
  S.step(g);
  assert.ok(g.shrine && team.scrap === 54 && !h.draft);
  team.scrap++;
  S.step(g);
  assert.equal(team.scrap, 0);
  assert.equal(h.draft.choices.length, 3);
  assert.equal(g.heroes.filter(o => o.draft).length, 1);
  g.shrine = ready();
  team.scrap = 25;
  team.ember.hp -= 45;
  S.step(g);
  assert.equal(team.ember.hp, team.ember.max);
  assert.equal(team.scrap, 0);
});

test('sim.js re-exports the lobby tables so one import gives the whole contract', () => {
  assert.equal(S.MUTATOR_DEFAULTS, rooms.MUTATOR_DEFAULTS);
  assert.equal(S.BOT_DIFFICULTIES, rooms.BOT_DIFFICULTIES);
  assert.equal(S.sanitizeMutators, rooms.sanitizeMutators);
  const g = S.createGame(1), skitter = S.spawnEnemy(g, 'skitter', 0, MID.x, MID.y);
  assert.equal(S.enemyShieldMax(g, skitter), 0, 'a plain enemy on a plain night has no shield to show');
});

test('rewind keeps exactly twelve pre-step positions across structure edits and never rewinds the live world', () => {
  const g = arena(), rival = g.heroes[AZURE + PATCH];
  for (let i = 0; i < 13; i++) {
    place(rival, MID.x + i * 5, MID.y); // a walk: further than legs can go is a Dash, which is never judged in the past
    if (i === 6) S.addStruct(g, 'wall', 0, MID.cx, MID.cy + 4);
    S.step(g);
  }
  const original = JSON.stringify(g);
  for (let n = 1; n <= 12; n++) {
    const x = MID.x + (13 - n) * 5, edge = S.HERO_R - 1;
    for (const side of [-edge, edge]) assert.equal(S.rewindHitCheck(g, n, x + side, MID.y, 0, 0), rival);
    for (const side of [-edge - 2, edge + 2]) assert.equal(S.rewindHitCheck(g, n, x + side, MID.y, 0, 0), null);
    assert.equal(S.rewindHitCheck(g, n, x, MID.y, 0, 1), null);
  }
  assert.equal(S.rewindHitCheck(g, 13, MID.x, MID.y, 0, 0), null);
  assert.equal(S.rewindHitCheck(g, 0, rival.x, rival.y, 0, 0), rival);
  assert.equal(JSON.stringify(g), original);
  assert.equal(S.rewindHitCheck(JSON.parse(original), 1, rival.x, rival.y, 0, 0).i, rival.i, 'a reloaded state still knows');
  const off = S.createGame(2, { mutators: { lagComp: false } });
  place(off.heroes[AZURE], MID.x, MID.y);
  S.step(off);
  assert.equal(S.rewindHitCheck(off, 1, MID.x, MID.y, 0, 0), null);
});

test('overlapping hero hit circles use the same geometric tie-break for live and historical shots', () => {
  const g = arena(), shot = { x: MID.x, y: MID.y, team: 0 };
  const farther = place(g.heroes[AZURE], MID.x + 8, MID.y);
  const closer = place(g.heroes[JADE], MID.x - 8, MID.y);
  assert.ok(S.nearerMid(closer, farther));
  S.step(g);
  assert.equal(S.shotHit(g, shot).h, closer);
  place(closer, MID.x - 15, MID.y);
  assert.equal(S.rewindHitCheck(g, 1, shot.x, shot.y, 3, shot.team), closer);
  assert.equal(S.shotHit(g, { ...shot, rewind: 1 }).h, closer);
  assert.equal(S.shotHit(g, shot).h, farther);
});

/** A rival strafes across a hero's line for 40 ticks, and is then shot at where it stood `ago` ticks before. */
function strafe({ ago = 8, aimTick = ago, kind, mutators, setup, each } = {}) {
  const g = S.createGame(4, { mutators, heroChoices: kind && { [DART]: { kind } } });
  g.timer = 1e9;
  g.wrecks = [];
  const gap = kind === 'cinder' ? 120 : 300;
  const h = place(g.heroes[DART], MID.x, MID.y), rival = place(g.heroes[AZURE + DART], MID.x + gap, MID.y - 170);
  rival.max = rival.hp = 1000;
  setup?.(g, h, rival);
  const walk = { [AZURE + DART]: { mx: 0, my: 1 } }, seen = [];
  for (let n = 0; n < 40; n++) {
    S.step(g, walk);
    seen.push({ x: rival.x, y: rival.y });
  }
  const p = seen.at(-1 - ago);
  const flight = kind === 'cinder' ? 0 : gap / S.heroDef(h).gun.speed * 60; // a player leads what they see, and the drawn world runs on with the shot
  const aim = Math.atan2(p.y + 215 / 60 * flight - h.y, p.x - h.x);
  S.step(g, { ...walk, [DART]: { aim, fire: true, aimTick } });
  each?.(g, h, rival);
  for (let n = 0; n < 40; n++) S.step(g, walk);
  return { g, h, rival, hurt: 1000 - rival.hp };
}

test('a shot aimed on a slow line hits a strafing rival where the shooter saw it, up to ten ticks back', () => {
  assert.ok(strafe().hurt > 0, 'aimed true at the picture of eight ticks ago');
  assert.equal(strafe({ aimTick: null }).hurt, 0, 'without the tick it was aimed at it is judged now, and misses');
  assert.equal(strafe({ mutators: { lagComp: false } }).hurt, 0, 'the house rule turns it off');
  assert.ok(strafe({ ago: 0 }).hurt > 0, 'on a fast line it hits as ever');
  strafe({ aimTick: 500, each: (g) => assert.equal(g.shots[0].rewind, S.REWIND_TICKS, 'a claim of more is cut to the most allowed') });
  for (const bad of [-3, 1.5, NaN, '8', null, {}]) strafe({ aimTick: bad, each: (g) => assert.equal(g.shots[0].rewind, undefined) });
  assert.ok(strafe({ kind: 'cinder', ago: 10 }).hurt > 0, "Cinder's cone burns what was in it on the shooter's screen");
  assert.equal(strafe({ kind: 'cinder', ago: 10, aimTick: null }).hurt, 0);
});

test('lag compensation never reaches past cover, nor a rival who has dashed away, died or only just come back', () => {
  const wall = (dx) => (g, h) => { for (let dy = -3; dy <= 2; dy++) S.addStruct(g, 'wall', 1, S.cellOf(h.x + dx), S.cellOf(h.y) + dy); };
  assert.equal(strafe({ setup: wall(150) }).hurt, 0, 'a Wall that stands stops the shot');
  assert.equal(strafe({ kind: 'cinder', ago: 10, setup: wall(70) }).hurt, 0, 'and a flame');

  const g = arena(), rival = place(g.heroes[AZURE + DART], MID.x, MID.y), at = { x: MID.x, y: MID.y, team: 0, rewind: 5 };
  for (let n = 0; n < 12; n++) S.step(g);
  assert.equal(S.shotHit(g, at).h, rival);
  S.dash(g, rival, 1, 0);
  assert.equal(S.shotHit(g, at), null, 'the spot it dashed from is empty');
  assert.equal(S.shotHit(g, { ...at, x: rival.x }).h, rival, 'it is judged where it has gone');
  place(rival, MID.x, MID.y);
  Object.assign(rival, { alive: false, respawn: 8 });
  assert.equal(S.shotHit(g, at), null, 'nobody dies twice');
  for (let n = 0; n < 6; n++) S.step(g);
  Object.assign(rival, { alive: true, hp: rival.max, x: MID.x + 20 });
  S.step(g);
  assert.equal(S.shotHit(g, { ...at, x: MID.x - 5 }), null, 'back a tick ago: it is where it stands, not where it fell');
  assert.equal(S.shotHit(g, { ...at, x: MID.x + 20 }).h, rival);
  const e = S.spawnEnemy(g, 'skitter', 0, MID.x - 200, MID.y);
  assert.equal(S.shotHit(g, { ...at, x: e.x }).e, e, 'AI enemies are met where they are');
});

test('a bounce and a Thorn Dome end the compensation, a pierce keeps it', () => {
  const g = arena(), h = place(g.heroes[DART], MID.x, MID.y);
  const first = place(g.heroes[AZURE + DART], MID.x + 60, MID.y), second = place(g.heroes[JADE + DART], MID.x + 100, MID.y);
  for (const o of [first, second]) o.max = o.hp = 500;
  h.relics = ['ricochet'];
  for (let n = 0; n < 6; n++) S.step(g);
  S.step(g, { [DART]: { aim: 0, fire: true, aimTick: 4 } });
  const sh = g.shots[0];
  assert.equal(sh.rewind, 4);
  while (first.hp === 500) S.step(g);
  assert.equal(sh.ricochet, undefined);
  assert.equal(sh.rewind, undefined, 'it chose its next target itself');
  h.relics = ['pierce'];
  h.fireCd = 0;
  g.shots.length = 0;
  first.hp = 500;
  S.step(g, { [DART]: { aim: 0, fire: true, aimTick: 4 } });
  while (first.hp === 500) S.step(g);
  assert.equal(g.shots[0].rewind, 4);
  h.relics = [];
  h.fireCd = 0;
  g.shots.length = 0;
  Object.assign(first, { kind: 'bramble', x: MID.x + 250, ult: 100 });
  second.x = MID.x + 600;
  S.step(g, { [AZURE + DART]: { r: true } });
  S.step(g, { [DART]: { aim: 0, fire: true, aimTick: 4 } });
  const back = g.shots.find((o) => o.owner === DART);
  assert.equal(back.rewind, 4);
  while (back.team === h.team) S.step(g);
  assert.equal(back.rewind, undefined, "it is the dome's shot now");
});

test('with nothing to compensate a match is the same match, and a reloaded one goes on as it would have', () => {
  const play = (aimTick, mutators, reload) => {
    let g = S.createGame(9, { mutators });
    for (let n = 0; n < 900; n++) {
      if (n === reload) g = S.reshape(JSON.parse(JSON.stringify(g)));
      S.step(g, g.heroes.map((h) => ({ ...botInput(g, h.i), aimTick })));
    }
    return JSON.stringify(g);
  };
  assert.equal(play(0), play(undefined));
  assert.equal(play(9, { lagComp: false }), play(undefined, { lagComp: false }));
  assert.equal(play(9, undefined, 450), play(9));
});

test('a skipped day is an input: the night falls inside the step, once, and only by day', () => {
  const g = S.createGame(3);
  S.step(g, { [DART]: { skipDay: 'yes' } });
  assert.equal(g.phase, 'day');
  S.step(g, { [DART]: { skipDay: true } });
  assert.deepEqual([g.phase, g.wave], ['night', 1]);
  S.step(g, { [DART]: { skipDay: true } });
  assert.deepEqual([g.phase, g.wave], ['night', 1]);
});

test('team pings copy valid points for every call and discard invalid or stale positions', () => {
  const g = arena(), pos = { x: MID.x, y: MID.y };
  for (const ping of S.PINGS) {
    S.step(g, { [COG]: { ping, pingPos: pos } });
    const message = JSON.parse(S.snapshot(g)).teams[0].ping;
    assert.deepEqual(message.pingPos, pos);
    assert.equal(message.by, COG);
    assert.equal(message.kind, ping);
    assert.notEqual(g.teams[0].ping.pingPos, pos);
  }
  S.step(g, { [PATCH]: { ping: 'heal', pingPos: { x: -1, y: NaN } } });
  assert.ok(!('pingPos' in g.teams[0].ping));
  run(g, S.PING_TTL + DT);
  assert.ok(g.teams[0].ping === undefined);
});

test('Glass Cannon doubles shots once in both directions and Zero Turrets invalidates the structure cache', () => {
  const g = S.createGame(7, { scenario: 'glass_cannon' }), h = place(g.heroes[PATCH], MID.x, MID.y);
  const e = S.spawnEnemy(g, 'breaker', 0, MID.x + 300, MID.y);
  hit(g, h, e, 10);
  assert.equal(e.max - e.hp, 20);
  hit(g, { team: -1, i: -1 }, h, 10);
  assert.equal(h.max - h.hp, 20);
  const zero = S.createGame(3, { scenario: 'zero_turrets' });
  const gun = S.addStruct(zero, 'turret', 0, MID.cx, MID.cy), version = zero.sv;
  assert.equal(S.structAt(zero, MID.cx, MID.cy), gun);
  S.step(zero);
  assert.equal(zero.sv, version + 1);
  assert.equal(S.structAt(zero, MID.cx, MID.cy), undefined);
});

test('sandbox commands require a sandbox and use live spawn and maintenance hooks', () => {
  const normal = arena(), g = S.createGame(1, { sandbox: true });
  const command = { id: 'spawn_boss', boss: 'leviathan' };
  assert.equal(S.applySandboxCommand(normal, PATCH, command).error, 'not_sandbox');
  assert.equal(normal.enemies.length, 0);
  assert.ok(S.applySandboxCommand(g, PATCH, command).ok);
  assert.equal(g.enemies[0].turrets.length, 2);
  assert.ok(S.applySandboxCommand(g, PATCH, 'toggle_godmode').ok);
  assert.ok(S.applySandboxCommand(g, PATCH, 'infinite_scrap').ok);
  const h = place(g.heroes[PATCH], MID.x, MID.y);
  g.teams[0].scrap = 0;
  hit(g, { team: -1, i: -1 }, h, 1e4);
  assert.ok(h.alive && h.hp === h.max && g.teams[0].scrap > 1000);
});

test('Solar Flare previews its Eclipse by day, pays extra Scrap and strikes the marked ground after warning', () => {
  const g = arena(), flare = S.ECLIPSES.solar_flare;
  g.wave = 2;
  g.onlyEclipse = 'solar_flare';
  S.startDay(g);
  assert.ok(g.solar);
  const h = place(g.heroes[PATCH], MID.x, MID.y);
  g.wrecks = [{ id: g.nextId++, x: h.x, y: h.y, scrap: 20 }];
  run(g, S.SCAV_TIME + DT, { [PATCH]: { use: true } });
  assert.equal(h.stats.scrap, 26);
  g.timer = g.dayLength - flare.every + DT / 2;
  S.step(g);
  assert.equal(g.zones.filter(z => z.kind === 'solar').length, 3);
  assert.equal(h.hp, h.max);
  run(g, flare.windup);
  assert.equal(h.hp, h.max - flare.dmg);
  S.startNight(g);
  assert.equal(g.lastEclipse, 'solar_flare');
  assert.ok(!g.solar);
});

test('Phantom Fog shortens targeting and Twin Moon adds two smaller simultaneous bosses per living team', () => {
  const g = arena(), e = S.spawnEnemy(g, 'breaker', 0, MID.x + 150, MID.y);
  assert.equal(S.nearestHostile(g, 0, MID.x, MID.y, 200), e);
  g.eclipse = 'phantom_fog';
  assert.equal(S.nearestHostile(g, 0, MID.x, MID.y, 200), null);
  const twin = S.createGame(9, { mutators: { teams: 2 } });
  twin.onlyEclipse = 'twin_moon';
  twin.wave = 14;
  S.startNight(twin);
  const minis = twin.spawn.filter(o => o.mini);
  assert.deepEqual(minis.map(o => o.team), [0, 1, 0, 1]);
  assert.ok(minis.every(o => o.at === minis[0].at));
  assert.equal(twin.spawn.filter(o => o.type === 'sovereign').length, 2);
  twin.spawn = [minis[0]];
  twin.t = minis[0].at;
  S.step(twin);
  const mini = twin.enemies[0], boss = S.spawnEnemy(twin, 'colossus', 0, MID.x, MID.y);
  assert.equal(mini.max, Math.round(boss.max * S.ECLIPSES.twin_moon.bossHp));
  const wire = JSON.parse(S.snapshot(twin));
  assert.equal(wire.enemies[0].mini, true);
  assert.ok(!('mini' in wire.enemies[1]));
  const offset = S.ENEMIES.colossus.r + 1;
  assert.equal(S.shotHit(twin, { x: mini.x + offset, y: mini.y, team: 0 }), null);
  assert.equal(S.shotHit(twin, { x: boss.x + offset, y: boss.y, team: 0 }).e, boss);
  const h = twin.heroes[PATCH], start = twin.teams[0].scrap;
  h.relics = ['bounty_hunter'];
  hit(twin, h, mini, 1e5);
  assert.equal(twin.teams[0].scrap - start, S.ENEMIES.colossus.bounty);
});

test('mini Colossi can drop nothing, a common pickup or Unity on their reduced odds', () => {
  // First rolls are .364, .238 and .288. The two drops roll .404 and .076 for Unity.
  for (const [seed, expected] of [[68, 'none'], [15, 'common'], [12, 'unity']]) {
    const g = arena(), mini = S.spawnEnemy(g, 'colossus', 0, MID.x, MID.y);
    mini.mini = true;
    g.seed = seed;
    hit(g, g.heroes[PATCH], mini, 1e5);
    const drop = g.pickups[0];
    assert.equal(!drop ? 'none' : drop.kind === 'unity' ? 'unity' : 'common', expected);
  }
});

test('Cryo Core sets up Shatter Storm and the ricochet credits its secondary damage to relics', () => {
  const g = arena(), h = place(g.heroes[PATCH], MID.x, MID.y);
  h.relics = ['cryo_core', 'ricochet'];
  h.empowered = ['cryo_core', 'ricochet'];
  const first = S.spawnEnemy(g, 'breaker', 0, MID.x + 90, MID.y);
  const second = S.spawnEnemy(g, 'breaker', 0, first.x, first.y + 70);
  first.stun = second.stun = 1;
  first.hp = 1;
  S.step(g, { [PATCH]: { fire: true, aim: 0 } });
  run(g, 0.25);
  const damage = 24 + S.HEROES.patch.gun.dmg * 0.45 * 1.25;
  assert.ok(first.dead);
  assert.equal(first.frost, 0.75, 'empowered gun hit chills before checking the kill');
  approx(second.max - second.hp, damage);
  const stats = S.getMatchStats(g).teams[0];
  assert.equal(stats.gun, 1, 'only the remaining HP counts as gun damage');
  approx(stats.relic, damage);
});

test('Ember Heart heals, Aegis Weave expires and Phoenix Protocol gives a shorter respawn with a shield', () => {
  const g = arena(), h = g.heroes[PATCH];
  h.relics = ['ember_heart', 'aegis_weave'];
  h.empowered = ['aegis_weave'];
  h.hp -= 10;
  run(g, 1);
  approx(h.max - h.hp, 5);
  approx(S.getMatchStats(g).teams[0].heal, 5);
  place(h, MID.x, MID.y);
  S.step(g, { [PATCH]: { q: true } });
  assert.equal(h.shield, 31.25);
  run(g, 3.8);
  assert.equal(h.shield, 0);
  assert.ok(h.weave === undefined);
  hit(g, g.heroes[AZURE + PATCH], h, 1000);
  assert.equal(h.respawn, S.RESPAWN - 2);
  run(g, h.respawn + DT);
  assert.ok(h.alive && h.shield === 50);
});

test('Berserker, Adrenaline and Chrono Shard stack with the Time Warp haste and cooldown reset', () => {
  const g = arena(), h = place(g.heroes[PATCH], MID.x, MID.y);
  h.relics = ['berserker', 'adrenaline', 'chrono_shard', 'overcharge'];
  h.hp = 10;
  h.qCd = 3;
  const speed = S.heroSpeed(h, g);
  assert.equal(S.heroFireMult(h, g), 1.25);
  hit(g, h, S.spawnEnemy(g, 'skitter', 0, MID.x + 200, MID.y), 50);
  approx(h.qCd, 3 - DT - 0.4);
  approx(S.heroSpeed(h, g), speed * 1.2);
  h.ult = 100;
  S.step(g, { [PATCH]: { r: true } });
  assert.equal(h.qCd, 0);
  assert.equal(h.warp, 3);
  approx(S.heroSpeed(h, g), speed * 1.2 * 1.25);
  assert.equal(S.heroFireMult(h, g), 1.25, 'fully healed by Second Wind, haste only');
});

test('scavRange includes the normal and empowered Scrap Magnet bonus', () => {
  const h = arena().heroes[PATCH];
  assert.equal(S.scavRange(h), S.SCAV_RANGE);
  h.relics.push('scrap_magnet');
  assert.equal(S.scavRange(h), S.SCAV_RANGE + 80);
  h.empowered.push('scrap_magnet');
  assert.equal(S.scavRange(h), S.SCAV_RANGE + 100);
});

test('Bounty Hunter pays on elite and boss kills, Scrap Magnet reaches drops and Greed Engine boosts them', () => {
  const g = arena(), h = place(g.heroes[PATCH], MID.x, MID.y);
  h.relics = ['bounty_hunter', 'scrap_magnet'];
  const start = g.teams[0].scrap, elite = S.spawnEnemy(g, 'skitter', 0, MID.x + 300, MID.y, 'frost');
  hit(g, h, elite, 100);
  const bonus = S.ENEMIES.skitter.bounty + S.ELITES.frost.scrapBonus + 6;
  assert.equal(g.teams[0].scrap, start + bonus);
  hit(g, h, S.spawnEnemy(g, 'colossus', 0, MID.x + 300, MID.y), 1e5);
  assert.equal(g.teams[0].scrap, start + bonus + S.ENEMIES.colossus.bounty + 15);
  g.wrecks = [{ id: g.nextId++, x: h.x + S.SCAV_RANGE + 75, y: h.y, scrap: 20, drop: true }];
  run(g, S.SCAV_TIME + DT, { [PATCH]: { use: true } });
  assert.equal(h.stats.scrap, 26);
});

test('Siege Breaker and Iron Fortress apply on opposite sides of a wall hit, Phase Cloak works during sprint', () => {
  const g = arena(), h = g.heroes[PATCH], rival = place(g.heroes[AZURE + PATCH], MID.x, MID.y + 100);
  h.relics = ['siege_breaker'];
  rival.relics = ['fortifier', 'siege_breaker', 'phase_cloak'];
  const wall = S.addStruct(g, 'wall', 1, MID.cx, MID.cy);
  hit(g, h, wall, 100);
  approx(wall.max - wall.hp, 108);
  approx(g.matchStats.teams[1].mitigated, 27);
  S.step(g, { [rival.i]: { sprint: true } });
  hit(g, h, rival, 50);
  approx(rival.max - rival.hp, 30);
  approx(g.matchStats.teams[1].mitigated, 47);
  run(g, 0.8);
  hit(g, h, rival, 50);
  approx(rival.max - rival.hp, 80);
});

test('a Tesla Pylon chains once per second beyond its ordinary Frost radius', () => {
  const g = arena(), h = g.heroes[COG];
  h.relics = ['tesla_pylon', 'arc_coil'];
  const pylon = S.addStruct(g, 'frost', 0, MID.cx, MID.cy);
  pylon.wait = 0;
  const first = S.spawnEnemy(g, 'breaker', 0, MID.x + 165, MID.y);
  const second = S.spawnEnemy(g, 'breaker', 0, MID.x + 235, MID.y);
  first.stun = second.stun = 3;
  run(g, 0.9);
  approx(first.max - first.hp, 14);
  approx(second.max - second.hp, 14 * 0.6);
  run(g, 0.2);
  approx(g.matchStats.teams[0].relic, 2 * 14 * 1.6);
  assert.equal(g.matchStats.teams[0].struct, 0);
});

test('match stats retain the most recent 64 deaths in compact chronological order', () => {
  const g = arena(), h = g.heroes[PATCH];
  for (let n = 0; n < 69; n++) {
    place(h, MID.x + n, MID.y);
    h.alive = true;
    h.hp = h.max;
    hit(g, { team: -1, i: -1 }, h, 1000);
  }
  const { deaths } = S.getMatchStats(g);
  assert.equal(deaths.length, 64);
  assert.equal(deaths[0][0], MID.x + 5);
  assert.deepEqual(deaths.at(-1), [MID.x + 68, MID.y, 0, PATCH, 1.15]);
  assert.deepEqual(JSON.parse(S.snapshot(g)).matchStats.deaths, deaths);
});

// ---------------------------------------------------------------- lore fragments

test('ambient lore waits 16 seconds, coexists with objectives and resets at dawn without consuming a draw', () => {
  for (const map of S.MAP_IDS) {
    const g = S.createGame(83, { map }), seed = g.seed, first = g.nextId;
    assert.ok(!(g.lore !== undefined || g.loreSpawned !== undefined));
    g.timer = g.dayLength - S.LORE_FRAGMENT_DEF.spawnDelay + 2 * DT;
    S.step(g);
    assert.ok(!(g.lore !== undefined || g.loreSpawned !== undefined));
    assert.equal(g.nextId, first);
    const copy = structuredClone(g);
    S.step(g);
    S.step(copy);
    assert.equal(g.seed, seed);
    assert.deepEqual(g.lore, copy.lore);
    assert.equal(g.loreSpawned, true);
    const [p] = g.lore;
    assert.deepEqual(p, { id: first, x: p.x, y: p.y, src: 'map', ttl: 75 - DT, ref: map });
    assert.ok(S.inArena(p.x, p.y, 120));
    assert.ok(g.teams.every(t => gap(p, t.ember) >= S.LORE_FRAGMENT_DEF.minEmberDist));
    assert.ok(!terrainBlockingCells(S.mapTerrain(g)).some(c => c.cx === S.cellOf(p.x) && c.cy === S.cellOf(p.y)));
    S.step(g);
    assert.equal(g.lore.length, 1);
    for (const wave of [1, 2]) {
      g.wave = wave;
      S.startDay(g);
      assert.ok(g.loreSpawned === undefined);
      g.timer = g.dayLength - S.LORE_FRAGMENT_DEF.spawnDelay;
      S.step(g);
      assert.ok(wave === 1 ? g.core : g.shrine);
      assert.equal(g.lore.length, wave + 1);
      assert.ok(gap(g.lore.at(-1), p) > 0);
    }
  }
});

test('Phantom Fog adds two distinct fragments at dusk, leaving the wave RNG untouched', () => {
  const g = arena(42);
  g.wave = 2;
  g.onlyEclipse = 'phantom_fog';
  const clear = structuredClone(g), repeat = structuredClone(g);
  clear.onlyEclipse = 'blood_moon';
  for (const state of [g, clear, repeat]) S.startNight(state);
  assert.equal(g.seed, clear.seed);
  assert.deepEqual(g.spawn, clear.spawn);
  assert.ok(clear.lore === undefined);
  assert.deepEqual(g.lore, repeat.lore);
  assert.equal(g.lore.length, 2);
  assert.ok(gap(...g.lore) > 0);
  assert.ok(g.lore.every(p => p.src === 'fog' && p.ttl === 75 && !('ref' in p) && S.inArena(p.x, p.y, 120)));
});

test('scavenging uses separate deterministic wreck and drop odds and places the fragment toward mid', () => {
  for (const drop of [false, true]) {
    const outcomes = new Set();
    for (let id = 30; id < 48; id++) {
      const g = arena(1), seed = g.seed;
      g.wave = 1;
      g.nextId = id + 1;
      const w = { id, x: S.ARENA.x, y: MID.y, scrap: 10, drop };
      g.wrecks.push(w);
      const h = place(g.heroes[DART], w.x, w.y - 40);
      h.scavId = id;
      h.scav = S.SCAV_TIME - DT;
      S.step(g, { [h.i]: { use: true } });
      assert.equal(g.seed, seed);
      assert.equal(g.wrecks.length, 0);
      const expected = loreHash(g.mapSeed, id * 17 + g.wave * 131) < (drop ? 0.5 : 0.35);
      outcomes.add(expected);
      assert.equal(g.lore !== undefined, expected);
      if (!expected) continue;
      assert.equal(g.lore[0].src, drop ? 'drop' : 'wreck');
      approx(g.lore[0].x, w.x);
      approx(g.lore[0].y, w.y + 28 - 240 * DT); // one tick of pull back toward the scavenger
    }
    assert.equal(outcomes.size, 2);
  }
});

test('only a full Core capture and a completed shrine leave fragments, with no extra Scrap or RNG draw', () => {
  for (const dusk of [true, false]) {
    const g = arena(), seed = g.seed;
    place(g.heroes[DART], MID.x + 110, MID.y);
    g.core = { x: MID.x, y: MID.y, team: 0, prog: S.CORE_DEF.captureTime - DT / 2 };
    const before = g.teams[0].scrap;
    if (dusk) S.startNight(g);
    else S.step(g);
    assert.equal(g.core, null);
    assert.equal(g.seed, seed);
    assert.equal(g.teams[0].scrap - before, Math.round(S.CORE_DEF.scrapReward * (dusk ? S.CORE_DEF.dusk : 1)));
    if (dusk) assert.ok(g.lore === undefined);
    else assert.deepEqual(g.lore, [{ id: g.nextId - 1, x: MID.x, y: MID.y, src: 'core', ttl: 75 - DT }]);
  }
  const g = arena(), h = shrineAtMid(g, 'merchant_anvil', S.SHRINE_DEF.channelTime);
  g.teams[0].scrap = 0;
  S.step(g);
  assert.ok(g.shrine && !g.lore);
  h.relics = ['pierce'];
  g.teams[0].scrap = 40;
  S.step(g);
  assert.equal(g.shrine, null);
  assert.ok(g.fx.some(f => f.kind === 'lore' && f.tag === 'shrine:merchant_anvil' && f.owner === h.i));
});

test('a fragment inside a Ruin pillar moves deterministically to nearby open ground', () => {
  const g = S.createGame(29, { map: 'ruin' }), seed = g.seed;
  const cells = terrainBlockingCells(S.mapTerrain(g));
  const x = (cells[0].cx + 0.5) * S.CELL, y = (cells[0].cy + 0.5) * S.CELL;
  g.core = { x, y, team: 0, prog: S.CORE_DEF.captureTime };
  place(g.heroes[DART], x, y - 125);
  const repeat = structuredClone(g);
  S.step(g);
  S.step(repeat);
  const [p] = g.lore;
  assert.deepEqual(g.lore, repeat.lore);
  assert.equal(g.seed, seed);
  assert.ok(S.inArena(p.x, p.y, 24) && gap(p, { x, y }) <= 2 * S.CELL);
  assert.ok(!cells.some(c => c.cx === S.cellOf(p.x) && c.cy === S.cellOf(p.y)));
});

test('a destroyed convoy and real bosses leave lore, mirages do not, and a fifth fragment evicts the oldest', () => {
  const g = arena(), h = g.heroes[DART];
  g.wave = 3;
  g.timer = g.dayLength - S.CONVOY_DEF.spawnDelay;
  S.step(g);
  const c = g.convoy;
  hit(g, h, c, 800);
  assert.ok(!g.convoy);
  assert.equal(g.lore[0].src, 'convoy');
  assert.equal(gap(g.lore[0], c), 0);
  const first = g.lore[0].id;
  const fake = S.spawnEnemy(g, 'void_weaver', 0, MID.x, MID.y);
  fake.mirage = S.ENEMIES.void_weaver.split.ttl;
  fake.stun = 1;
  hit(g, h, fake, 10000);
  assert.ok(fake.dead);
  assert.equal(g.lore.length, 1);
  for (const type of S.BOSS_IDS) {
    const boss = S.spawnEnemy(g, type, 0, MID.x, MID.y);
    boss.stun = 1;
    hit(g, h, boss, 10000);
    const p = g.lore.at(-1);
    assert.equal(p.src, 'boss');
    assert.equal(p.ref, type);
    assert.equal(gap(p, boss), 0);
    assert.ok(g.lore.length <= 4);
  }
  assert.equal(g.lore.length, 4);
  assert.ok(!g.lore.some(p => p.id === first));
  assert.deepEqual(g.lore.map(p => p.ref), S.BOSS_IDS.slice(-4));
  const n = g.nextId, mini = S.spawnEnemy(g, 'colossus', 0, MID.x, MID.y);
  Object.assign(mini, { mini: true, stun: 1 });
  hit(g, h, mini, 1e5);
  assert.ok(mini.dead && !g.lore.some(p => p.id >= n), "a Twin Moon's mini-Colossus is no Boss");
});

test('a campaign mission lays no lore, by day or from a boss', () => {
  const g = S.createGame(83, { campaign: { missionId: 'c02_the_count' } });
  g.campaign.cutscene = null;
  for (let i = 0; i < 25 / DT; i++) S.step(g);
  const boss = S.spawnEnemy(g, 'colossus', 0, MID.x, MID.y);
  boss.stun = 1;
  hit(g, g.heroes.find(Boolean), boss, 1e6);
  assert.ok(boss.dead && g.t > 16);
  assert.ok(!(g.lore !== undefined || g.loreSpawned !== undefined));
});

test('lore reach stacks Swiftstep and Scrap Magnet independently of power-ups, and expires without an FX', () => {
  const g = arena(), h = place(g.heroes[PATCH], MID.x, MID.y);
  const p = { id: g.nextId++, x: h.x + 220, y: h.y, src: 'drop', ttl: 1 };
  g.lore = [p];
  g.pickups.push({ id: g.nextId++, kind: 'rush', x: p.x, y: p.y, ttl: 1 });
  for (const relics of [[], ['swiftstep'], ['scrap_magnet']]) {
    h.relics = relics;
    S.step(g);
    assert.equal(gap(p, h), 220);
  }
  h.relics = ['swiftstep', 'scrap_magnet'];
  S.step(g);
  assert.equal(gap(p, h), 220 - 240 * DT);
  assert.equal(gap(g.pickups[0], h), 220);
  p.ttl = DT;
  place(h, p.x, p.y);
  S.step(g);
  assert.ok(g.lore === undefined);
  assert.ok(!g.fx.some(f => f.kind === 'lore'));
});

test('lore collection ignores downed heroes and resolves equal distances by position in either slot order', () => {
  for (const [near, far] of [[DART, JADE], [JADE, DART]]) {
    const g = arena(), seed = g.seed;
    const winner = place(g.heroes[near], MID.x, MID.y + 28);
    place(g.heroes[far], MID.x, MID.y - 28);
    Object.assign(place(g.heroes[PATCH], MID.x, MID.y), { alive: false, hp: 0, respawn: 2 });
    g.lore = [{ id: g.nextId++, x: MID.x, y: MID.y, src: 'wreck', ttl: 1 }];
    S.step(g);
    assert.ok(g.lore === undefined);
    assert.equal(g.seed, seed);
    assert.equal(g.pickups.length, 0);
    assert.equal(g.fx.length, 1);
    const [f] = g.fx;
    assert.equal(f.kind, 'lore');
    assert.equal(f.owner, winner.i);
    assert.equal(f.team, winner.team);
    assert.equal(f.tag, 'wreck');
    assert.equal(f.r, 38);
    assert.equal(f.y, MID.y + 240 * DT);
  }
});

test('active lore and tagged collection FX survive the rounded snapshot and JSON state round trip', () => {
  const g = S.createGame(42), h = g.heroes[ANVIL];
  g.lore = [
    { id: g.nextId++, x: MID.x + 0.126, y: MID.y + 0.234, src: 'boss', ttl: 9.876, ref: 'void_weaver' },
    { id: g.nextId++, x: h.x, y: h.y, src: 'map', ttl: 30, ref: g.map },
  ];
  g.loreSpawned = true;
  S.step(g);
  const wire = S.snapshot(g);
  assert.equal(wire, JSON.stringify({ ...g, spawn: undefined, trail: undefined, pending: g.spawn.length },
    (_, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v));
  const state = JSON.parse(wire);
  assert.equal(state.lore.length, 1);
  assert.equal(state.lore[0].x, MID.x + 0.13);
  assert.equal(state.fx[0].tag, `map:${g.map}`);
  assert.equal(state.fx[0].owner, 0);
  assert.equal(S.snapshot(JSON.parse(JSON.stringify(g))), wire);
});

test('a state back from JSON is rebuilt with the layouts of a running match and the same values', () => {
  const g = S.createGame(3);
  S.addStruct(g, 'turret', AMBER, MID.cx, MID.cy);
  for (let i = 0; i < 120; i++) S.step(g, g.heroes.map(() => ({ mx: 0, my: 0, aim: 0, fire: true })), DT);
  S.spawnEnemy(g, 'skitter', AMBER, MID.x, MID.y);
  const back = S.reshape(JSON.parse(JSON.stringify(g)));
  assert.equal(JSON.stringify(back), JSON.stringify(g));
  assert.deepEqual(Object.keys(back), Object.keys(g));
  assert.deepEqual(Object.keys(back.teams[0]), Object.keys(g.teams[0]));
  for (const list of ['heroes', 'enemies', 'shots', 'structs', 'wrecks']) {
    assert.ok(g[list].length, list);
    assert.deepEqual(Object.keys(back[list][0]), Object.keys(g[list][0]), list);
  }
});

// ---------------------------------------------------------------- the Thaw

test('Thaw: the merged tables hold its heroes, Aspects, structures and Relics beside the old ones', () => {
  assert.deepEqual(S.ALL_HERO_IDS.slice(-3), S.THAW_HERO_IDS);
  for (const kind of S.ALL_HERO_IDS) assert.equal(S.HERO_ASPECTS[kind].length, S.HERO_IDS.includes(kind) ? 3 : 2, kind);
  assert.equal(S.aspectOf({ kind: 'anvil', aspect: 2 }).id, 'gatekeeper');
  assert.equal(S.aspectOf({ kind: 'loom', aspect: 1 }).id, 'riptide');
  assert.equal(S.aspectOf({ kind: 'cinder', aspect: 2 }).id, 'kindler', 'an Aspect a hero does not have is its standard one');
  const h = { kind: 'kestrel', aspect: 1 };
  assert.equal(S.heroDef(h), S.heroDef(h), 'one prepared record for each kind and Aspect');
  approx(S.heroDef(h).q.range, S.HEROES.kestrel.q.range * 1.2);
  assert.equal(S.applyAspectToHeroDef({ kind: 'kestrel', aspect: 0 }, S.HEROES.kestrel).q.range, S.HEROES.kestrel.q.range);
  for (const type of ['arc_beacon', 'lamp', 'press']) assert.ok(S.STRUCTS[type].cost > 0, type);
  assert.ok(S.ADJACENCY_SYNERGIES.storm_grid && S.ADJACENCY_SYNERGIES.catapult_battery);
  assert.ok(!S.RELIC_IDS.some((id) => ['pyre', 'bastion', 'hunter', 'tide'].includes(id)), 'archetypes are not Relics');
  assert.equal(S.RELIC_ARCHETYPES.tidestone, 'tide');
  assert.deepEqual(S.computeTrioResonances(['thorns', 'salvager', 'graft_sap']).active, ['bastion']);
  assert.ok(S.TRIO_RESONANCES.hunter.effect.eliteBossRivalMult > 1);
  assert.deepEqual(S.SHRINE_IDS.slice(-2), ['root_shrine', 'barge_beacon']);
});

test('Thaw: Loom soaks and shoves with its lance, washes a rival zone away with the Surge and drags a pack into the Well', () => {
  const { g, h, enemy } = customHero('loom'), def = S.HEROES.loom;
  const foe = enemy(200), x = foe.x;
  S.step(g, { 1: { fire: true, aim: 0 } });
  run(g, 0.4);
  assert.ok(foe.soaked > 0 && foe.x > x, 'a lance hit soaks and shoves');
  const mate = place(g.heroes[0], h.x - 100, h.y), hurt = foe.hp, pushed = foe.x;
  g.zones = [{ id: g.nextId++, kind: 'mine', x: h.x + 150, y: h.y, ttl: 10, team: 1, owner: AZURE + 1 }];
  S.step(g, { 1: { q: true, aim: 0 } });
  assert.ok(hurt - foe.hp >= def.q.dmg && foe.x - pushed > def.q.push * 0.9, 'the wave hits and carries what is in front of it');
  assert.ok(!g.zones.some((z) => z.kind === 'mine'), 'and washes a rival mine off the ground');
  assert.ok(g.fx.some((f) => f.kind === 'breakwater' && f.aim === 0));
  assert.ok(mate.phoenix >= def.q.shield && mate.slipstream > 0 && h.slipstream > 0, 'teammates near it get a shield and the slipstream');
  approx(S.heroSpeed(mate, g) / S.heroDef(mate).speed, def.undertow.speed);
  run(g, def.q.shieldTime + 0.1);
  assert.ok(!mate.phoenix && !mate.slipstream, 'both run out');

  const well = customHero('loom'), a = well.enemy(250), b = well.enemy(250, 140);
  well.h.ult = 100;
  S.step(well.g, { 1: { r: true, aim: 0 } });
  const zone = well.g.zones.find((z) => z.kind === 'maelstrom');
  assert.ok(zone && gap(zone, a) < 1, 'the Well opens on the nearest foe down the aim');
  const far = gap(zone, b);
  run(well.g, 1);
  assert.ok(gap(zone, b) < far - 40 && b.hp < b.max, 'it drags a foe in and hurts it');
  assert.equal(well.h.ult, 0, 'and charges no Ultimate');
});

test('Thaw: Vesper pops pollen, grows two Rootlings at most and roots what walks into the Canopy', () => {
  const { g, h, enemy } = customHero('vesper'), def = S.HEROES.vesper;
  const foe = enemy(200), beside = enemy(200, 70);
  const mate = place(g.heroes[0], h.x + 200, h.y - 60);
  mate.hp = 50;
  run(g, 1.5, { 1: { fire: true, aim: 0 } });
  assert.ok(beside.hp < beside.max, 'the third stack bursts on what stands beside the target');
  assert.ok(mate.hp >= 50 + def.gun.pollen.heal, 'and heals a teammate there');
  for (let n = 0; n < 3; n++) {
    h.qCd = 0;
    S.step(g, { 1: { q: true, aim: 0 } });
  }
  assert.equal(g.zones.filter((z) => z.kind === 'rootling').length, def.q.max, 'the oldest Rootling makes room for a third');
  assert.ok(g.zones.some((z) => z.kind === 'blossom') && g.fx.some((f) => f.kind === 'rootling'), 'bursting into mist');
  const before = foe.hp + beside.hp;
  run(g, 3);
  assert.ok(foe.hp + beside.hp < before, 'Rootlings strike what they reach');

  const bloom = customHero('vesper'), ally = place(bloom.g.heroes[0], bloom.h.x + 50, bloom.h.y);
  ally.hp = 40;
  bloom.h.ult = 100;
  S.step(bloom.g, { 1: { r: true } });
  const walker = S.spawnEnemy(bloom.g, 'breaker', 0, bloom.h.x - 150, bloom.h.y);
  run(bloom.g, 1);
  assert.ok(ally.hp > 40 + def.r.hps * 0.8, 'the Canopy heals a teammate in it');
  assert.ok(walker.root > 0 || gap(walker, bloom.h) > 140, 'and roots a foe that enters');
  assert.ok(bloom.g.zones.some((z) => z.kind === 'canopy' && z.hits.length === 1), 'once each');
});

test('Thaw: Kestrel hooks itself to a foe and marks it, and walks three shells out along its aim', () => {
  const { g, h, enemy } = customHero('kestrel'), def = S.HEROES.kestrel;
  const foe = enemy(300), other = enemy(-300);
  S.step(g, { 1: { q: true, aim: 0 } });
  assert.ok(foe.marked > 0 && foe.max - foe.hp >= def.q.dmg && gap(h, foe) < 60 && h.highGround > 0);
  assert.ok(g.fx.some((f) => f.kind === 'harpoon' && f.aim === 0));
  const rival = g.heroes[AZURE];
  let hp = foe.hp;
  hit(g, rival, foe, 10);
  const marked = hp - foe.hp;
  hp = other.hp;
  hit(g, rival, other, 10);
  approx(marked / (hp - other.hp), def.q.mark.taken);
  place(h, MID.x, MID.y - 400);
  h.root = 1;
  h.qCd = 0;
  S.step(g, { 1: { q: true, aim: 0 } });
  assert.equal(h.qCd, 0, 'a rooted Kestrel cannot throw the hook');

  const salvo = customHero('kestrel'), near = salvo.enemy(150), mid = salvo.enemy(260), out = salvo.enemy(600);
  salvo.h.ult = 100;
  S.step(salvo.g, { 1: { r: true, aim: 0 } });
  assert.deepEqual(salvo.g.zones.filter((z) => z.kind === 'salvo').map((z) => Math.round(z.x - salvo.h.x)), [40, 150, 260]);
  run(salvo.g, def.r.windup + def.r.interval * 2 + 0.1);
  assert.ok(near.max - near.hp >= def.r.dmg && mid.max - mid.hp >= def.r.dmg && out.hp === out.max);
  assert.ok(salvo.g.wrecks.some((w) => w.drop && w.scrap === def.r.crateScrap), 'the last shell leaves a crate');
  assert.equal(salvo.h.ult, 0, 'and the shells charge no Ultimate');
});

test('Thaw: each classic hero has a third Aspect that plays by its own rule', () => {
  const gate = customHero('anvil', 2), front = gate.enemy(60), behind = gate.enemy(-60);
  S.step(gate.g, { 1: { q: true, aim: 0 } });
  assert.ok(front.hp < front.max && behind.hp === behind.max, 'a Gatekeeper slams only the way it aims');
  const slam = gate.g.fx.find((f) => f.kind === 'ring');
  assert.deepEqual([slam.aim, slam.cone], [0, 1.9], 'and its ring is sent with that shape');

  const lance = customHero('dart', 2), first = lance.enemy(150), second = lance.enemy(260);
  approx(S.heroDef(lance.h).gun.range, S.HEROES.dart.gun.range * 1.25);
  S.step(lance.g, { 1: { fire: true, aim: 0 } });
  run(lance.g, 0.5);
  assert.ok(first.hp < first.max && second.hp < second.max, 'a Harpoonist shot goes through one foe into the next');

  const garden = customHero('patch', 2), mate = place(garden.g.heroes[0], garden.h.x + 30, garden.h.y);
  mate.hp = 20;
  S.step(garden.g, { 1: { q: true } });
  const mended = mate.hp;
  assert.ok(garden.g.zones.some((z) => z.kind === 'blossom'), 'a Botanist leaves a blossom');
  run(garden.g, 1);
  assert.ok(mate.hp > mended + 5, 'which goes on healing');

  const barge = customHero('cog', 2), tinker = customHero('cog');
  for (const c of [barge, tinker]) S.step(c.g, { 1: { q: true } });
  assert.equal(barge.g.structs.at(-1).linked, true, 'a Bargewright Sentry joins Adjacency Synergies');
  assert.equal(tinker.g.structs.at(-1).linked, undefined);
  const pair = (linked) => S.computeAdjacencies([{ id: 1, type: 'lamp', team: 0, cx: 5, cy: 5, hp: 1 }, { id: 2, type: 'turret', team: 0, cx: 6, cy: 5, hp: 1, ttl: 10, linked }]);
  assert.equal(pair(true).byId[2].effects.bastionRate, 1.15);
  assert.equal(pair(undefined).byId[2], undefined, 'any other Sentry stays out of them');
  assert.ok(pair(true).byId[1], 'and a piece with no clock needs no mark');

  const ring = customHero('forge', 2), em = ring.g.teams[0].ember;
  em.hp = em.max - 100;
  ring.h.ult = 100;
  S.step(ring.g, { 1: { r: true } });
  assert.equal(em.hp, em.max - 40, 'a Ringmaster Aegis restores the Ember');
  const walls = [S.addStruct(ring.g, 'wall', 0, MID.cx + 2, MID.cy), S.addStruct(ring.g, 'wall', 0, MID.cx + 3, MID.cy)];
  for (const st of walls) st.hp = 10;
  place(ring.h, walls[0].x - S.heroDef(ring.h).q.r + 5, walls[0].y);
  ring.h.qCd = 0;
  S.step(ring.g, { 1: { q: true } });
  approx(walls[1].hp - 10, (walls[0].hp - 10) * 0.5);
});

test('Thaw: an Arc Beacon chains down the nearest foes, a Hearth Lamp lets its team build near it and a Scrap Press mends and pays', () => {
  const g = arena(), B = S.STRUCTS.arc_beacon;
  const built = (type, cx, cy) => { // standing, with its building time behind it
    const st = Object.assign(S.addStruct(g, type, 0, cx, cy), { wait: 0 });
    g.sv++;
    return st;
  };
  strandAmber(g);
  const beacon = built('arc_beacon', MID.cx, MID.cy);
  const foes = [60, 90, 120, 150].map((dx) => Object.assign(S.spawnEnemy(g, 'breaker', 0, beacon.x + dx, beacon.y), { stun: 9 }));
  foes[0].soaked = 9;
  S.step(g);
  const arcs = () => g.fx.filter((f) => f.kind === 'arc_chain');
  assert.equal(arcs().length, B.chains);
  assert.ok(arcs().every((f) => Number.isFinite(f.aim)), 'each hop carries its bearing');
  assert.equal(foes[3].hp, foes[3].max, 'the fourth is one hop too far');
  approx((foes[0].max - foes[0].hp) / (foes[1].max - foes[1].hp), B.soakMult);
  built('frost', MID.cx, MID.cy - 1);
  g.fx = [];
  beacon.cd = 0;
  S.step(g);
  assert.equal(arcs().length, B.chains + 1, 'a Frost Pylon beside it makes a Storm Grid: one more hop');
  g.enemies.length = 0;

  const cog = place(g.heroes[COG], MID.x, MID.y + 320), far = [MID.cx + 12, MID.cy + 8];
  assert.equal(S.canBuild(g, cog.i, 'wall', ...far), 'range');
  const lamp = built('lamp', MID.cx + 10, MID.cy + 8);
  assert.equal(S.canBuild(g, cog.i, 'wall', ...far), null, 'a finished Lamp lets its team build near it from anywhere');
  assert.equal(S.canBuild(g, AZURE + COG, 'wall', ...far), 'range', 'its own team only');
  lamp.wait = 1;
  assert.equal(S.canBuild(g, cog.i, 'wall', ...far), 'range', 'and not while it is going up');
  lamp.wait = 0;
  for (const dx of [1, 2]) built('lamp', MID.cx + dx, MID.cy + 8);
  assert.equal(S.canBuild(g, cog.i, 'lamp', MID.cx + 3, MID.cy + 8), 'limit', 'three Lamps a team');

  const press = built('press', MID.cx - 8, MID.cy), wall = built('wall', MID.cx - 7, MID.cy);
  wall.hp -= 40;
  const hp = wall.hp;
  run(g, 1);
  assert.ok(Math.abs(wall.hp - hp - S.STRUCTS.press.repairHps) < 0.3, 'the Press mends the piece beside it');
  const scrap = g.teams[0].scrap, bounty = S.ENEMIES.skitter.bounty;
  for (let n = 0; n < 4; n++) hit(g, cog, Object.assign(S.spawnEnemy(g, 'skitter', 0, press.x + 100, press.y), { stun: 9 }), 9999);
  assert.equal(g.teams[0].scrap - scrap, 4 * bounty + Math.floor(4 * bounty * S.STRUCTS.press.scrapBonus + 1e-9), 'kills near it pay a quarter more, fractions carried');
});

test('Thaw: its eight Relics, a Duo and a Trio Resonance each change one rule', () => {
  const surge = (relics) => {
    const c = customHero('loom'), foe = c.enemy(150), mate = place(c.g.heroes[0], c.h.x - 80, c.h.y);
    c.h.relics = relics;
    S.step(c.g, { 1: { q: true, aim: 0 } });
    return { ...c, foe, mate };
  };
  const plain = surge([]), cd = S.HEROES.loom.q.cd;
  assert.ok(!plain.foe.burn && Math.abs(plain.h.qCd - cd) < 0.02);
  const brand = surge(['pyre_brand']);
  assert.equal(brand.foe.burn.dps, S.RELICS.pyre_brand.stats.abilityBurnDps, 'Pyre Brand: an ability sets its target alight');
  const chime = surge(['echo_chime']);
  assert.ok(Math.abs(chime.h.qCd - cd * 0.8) < 0.02, 'Echo Chime: a Q that lands gives a fifth of its cooldown back');
  const tide = surge(['vampiric', 'cryo_core', 'aegis_weave']);
  approx(tide.mate.phoenix / plain.mate.phoenix, S.TRIO_RESONANCES.tide.effect.shieldHealMult);
  assert.ok(Math.abs(tide.h.qCd - cd * S.TRIO_RESONANCES.tide.effect.qHasteMult) < 0.02, 'three Tide Relics: a faster Q and stronger shields');

  const { g, h, enemy } = customHero('dart'), foe = enemy(150);
  const dealt = () => {
    const hp = foe.hp;
    hit(g, h, foe, 10);
    return hp - foe.hp;
  };
  const base = dealt();
  h.relics = ['shatter_lens'];
  approx(dealt() / base, 1 + S.RELICS.shatter_lens.stats.ccCritBonus);
  h.relics = ['tidestone'];
  S.step(g, { 1: { fire: true, aim: 0 } });
  run(g, 0.3);
  assert.ok(foe.soaked > 0 && foe.soaked <= S.RELICS.tidestone.stats.soakTime, 'Tidestone: a gun hit soaks');

  const taken = () => {
    const before = h.hp + h.shield;
    g.shots.push({ id: g.nextId++, x: h.x, y: h.y, vx: 0, vy: 0, ttl: 1, dmg: 20, team: -1, owner: -1 });
    S.step(g);
    return before - h.hp - h.shield;
  };
  h.relics = [];
  const full = taken();
  h.relics = ['barge_anchor'];
  run(g, 0.2);
  assert.ok(h.stationTime > 0);
  approx(taken() / full, 1 - S.RELICS.barge_anchor.stats.anchorDR);
  S.step(g, { 1: { mx: 1, my: 0 } });
  assert.equal(h.stationTime, undefined, 'Barge Anchor holds only while its hero stands');

  h.relics = ['hearth_compass'];
  approx(S.heroSpeed(h, g) / S.heroDef(h).speed, 1 + S.RELICS.hearth_compass.stats.roamBonus);
  const em = g.teams[0].ember;
  place(h, em.x + 120, em.y);
  approx(S.heroSpeed(h, g), S.heroDef(h).speed);

  place(h, MID.x, MID.y - 300);
  const wall = S.addStruct(g, 'wall', 0, MID.cx + 2, MID.cy - 7);
  const mend = (relics) => {
    h.relics = relics;
    h.hp = 50;
    wall.hp = wall.max - 30;
    run(g, 1);
    return [h.hp - 50, wall.hp - wall.max + 30];
  };
  const [none, still] = mend([]), [sap, alone] = mend(['graft_sap']), [, grown] = mend(['graft_sap', 'fortifier']);
  assert.ok(Math.abs(sap - none - S.RELICS.graft_sap.stats.nearStructRegen) < 0.3, 'Graft Sap: its hero mends beside a structure');
  assert.equal(alone, still, 'the structure does not, without the Duo');
  assert.ok(Math.abs(grown - still - S.SYNERGIES.living_bastion.effect.structRegen) < 0.3, 'Living Bastion: the structure mends too');

  h.relics = ['slag_capacitor'];
  h.ult = 0;
  g.wrecks = [{ id: g.nextId++, x: h.x + 20, y: h.y, scrap: 10, drop: true, dead: undefined }];
  run(g, S.SCAV_TIME + 0.2, { 1: { use: true } });
  assert.ok(g.wrecks.length === 0 && h.ult >= S.RELICS.slag_capacitor.stats.scavUlt && h.phoenix > 0, 'Slag Capacitor: a wreck gives a shield and charge');
});

test('Thaw: a canon mission keeps its Relics, Eclipses and specialists out', () => {
  const g = arena(115);
  g.campaign = { canonLock: true };
  g.wave = 3;
  for (const h of g.heroes) h.relics = [];
  const seen = new Set();
  for (let n = 0; n < 40; n++) {
    S.startDay(g);
    for (const h of g.heroes) {
      for (const id of h.draft?.choices ?? []) seen.add(id);
      h.draft = undefined;
    }
  }
  assert.ok(seen.size >= 10 && [...seen].every((id) => S.RELIC_IDS.indexOf(id) < 12), 'only the first twelve: ' + [...seen]);
  const nights = new Set(), walkers = new Set();
  for (let wave = 2; wave < 60; wave++) {
    g.wave = wave;
    S.startNight(g);
    nights.add(g.eclipse);
    for (const x of g.spawn) walkers.add(x.type);
    g.spawn.length = 0;
  }
  assert.ok(nights.has('blood_moon') && !nights.has('shroud_fall') && !nights.has('tide_surge'), [...nights].join());
  assert.ok(!['warden_husk', 'obelisk_bearer', 'tetherer'].some((id) => walkers.has(id)), [...walkers].join());
});

test('Thaw: the Marches flood at night, the Deck carries what stands on its belts and drops crates, and the Rift mends and answers a structure', () => {
  const marsh = S.createGame(3, { map: 'marches' }), flats = S.mapTerrain(marsh).tidalFlats;
  const wet = flats.flatMap((f) => [0, 1, 2, 3].map((k) => ({ x: f.x + Math.cos(k * 1.57) * f.r / 2, y: f.y + Math.sin(k * 1.57) * f.r / 2 })))
    .find((p) => S.inFloodedTide(S.mapTerrain(marsh), p.x, p.y, 1));
  const wader = place(marsh.heroes[DART], wet.x, wet.y), speed = S.heroDef(wader).speed;
  S.step(marsh);
  assert.equal(marsh.tideLevel, 0);
  approx(S.heroSpeed(wader, marsh), speed);
  Object.assign(marsh, { timer: 0.01 });
  run(marsh, 0.1);
  assert.equal(marsh.phase, 'night');
  assert.equal(JSON.parse(S.snapshot(marsh)).tideLevel, 1, 'the tide is in the snapshot');
  place(wader, wet.x, wet.y);
  S.step(marsh);
  approx(S.heroSpeed(wader, marsh), speed * S.MAPS.marches.tideSpeedMult);
  assert.ok(wader.soaked > 0, 'wading soaks');

  const deck = S.createGame(3, { map: 'barge' }), belt = S.mapTerrain(deck).conveyors[0], pad = S.mapTerrain(deck).cranePads[0];
  deck.wrecks = [];
  deck.dropTimer = 1e9;
  const rider = place(deck.heroes[DART], belt.x, belt.y);
  run(deck, 0.5);
  const moved = { x: rider.x - belt.x, y: rider.y - belt.y };
  assert.ok(Math.abs(moved.x * Math.cos(belt.angle) + moved.y * Math.sin(belt.angle) - belt.speed * 0.5) < 3, 'a belt carries a hero who stands on it');
  // No belt holds an AI enemy back: whichever Ember it walks to, a Breaker (slower than a belt) still makes half its pace.
  const walkers = S.mapTerrain(deck).conveyors.flatMap((c) => [0, 1, 2].map((team) => S.spawnEnemy(deck, 'breaker', team, c.x, c.y)));
  const from = walkers.map((e) => ({ x: e.x, y: e.y }));
  run(deck, 1);
  walkers.forEach((e, k) => assert.ok(gap(e, from[k]) >= S.ENEMIES.breaker.speed / 2 - 1, 'a Breaker on belt ' + Math.floor(k / 3) + ' moved ' + gap(e, from[k])));
  deck.enemies.length = 0;
  deck.timer = 0.01;
  const under = place(deck.heroes[COG], pad.x, pad.y);
  run(deck, 0.1);
  assert.ok(deck.dusk !== undefined, 'the night clock the cranes run on');
  let warned = false;
  for (let n = 0; n < 60 * (S.MAPS.barge.craneCycle + 2) && !deck.wrecks.some((w) => w.drop); n++) {
    place(under, pad.x, pad.y);
    under.hp = under.max;
    S.step(deck);
    warned ||= deck.hazards?.some((v) => v.kind === 'crane') ?? false;
  }
  assert.ok(warned, 'a crane warns on its pad first');
  const crate = deck.wrecks.find((w) => w.drop);
  assert.ok(crate && crate.scrap === S.MAPS.barge.craneScrap && gap(crate, pad) < 1, 'and leaves a crate where it drops');
  assert.ok(under.hp < under.max, 'on whoever stood there');
  assert.ok(deck.wrecks.filter((w) => w.drop).length <= S.SCRAP_DROP.maxActive);

  const rift = S.createGame(3, { map: 'hearthvein' }), map = S.mapTerrain(rift), fissure = map.rootFissures[0], crystal = map.crystals[0];
  const resting = place(rift.heroes[DART], fissure.x, fissure.y);
  resting.hp = 40;
  run(rift, 1);
  assert.ok(Math.abs(resting.hp - 40 - S.MAPS.hearthvein.fissureHealPerSec) < 0.2, 'a fissure mends a hero in it');
  S.addStruct(rift, 'wall', 0, Math.floor(crystal.x / S.CELL) + 1, Math.floor(crystal.y / S.CELL));
  const warmed = place(rift.heroes[COG], crystal.x + 30, crystal.y + 30), rival = place(rift.heroes[AZURE + COG], crystal.x - 30, crystal.y + 30);
  warmed.hp = rival.hp = 40;
  rift.timer = 0.01;
  rift.onlyEclipse = 'blood_moon';
  for (let n = 0; n < 60 * 9 && !rift.fx.some((f) => f.kind === 'crystal_pulse'); n++) {
    for (const o of [warmed, rival]) Object.assign(place(o, o.x, o.y), { hp: 40 });
    place(warmed, crystal.x + 30, crystal.y + 30);
    place(rival, crystal.x - 30, crystal.y + 30);
    S.step(rift);
  }
  assert.ok(warmed.hp > 40 && warmed.phoenix > 0, 'a crystal pulses for the team that built beside it');
  assert.ok(!rival.phoenix, 'and for no other');
});

/** A match in which the next night falls at once under one Eclipse, on the third night. */
function duskUnder(eclipse, opts) {
  const g = Object.assign(S.createGame(9, opts), { onlyEclipse: eclipse, wave: 2, timer: 0.01, dropTimer: 1e9, wrecks: [] });
  run(g, 0.1);
  assert.equal(g.eclipse, eclipse);
  return g;
}

test('Thaw: Shroud Fall drops a marked piece near each team, and a King Tide slows waders and pays more', () => {
  const g = duskUnder('shroud_fall'), E = S.ECLIPSES.shroud_fall;
  const meteors = () => g.zones?.filter((z) => z.kind === 'shroud_meteor') ?? [];
  run(g, E.every - 0.2);
  assert.equal(meteors().length, 0, 'none before the first is due');
  run(g, 0.3);
  assert.equal(meteors().length, 3, 'one for each standing team');
  for (const z of meteors()) assert.ok(g.heroes.some((h) => gap(h, z) <= 121) && z.r === E.r && z.team === -1);
  const z = meteors()[0], victim = place(g.heroes[DART], z.x, z.y), before = victim.hp + victim.shield;
  const drops = g.wrecks.length;
  for (let n = 0; n < 60 * E.windup + 6; n++) {
    place(victim, z.x, z.y);
    S.step(g);
  }
  assert.ok(before - victim.hp - victim.shield >= E.dmg - 1e-6, 'it hurts whoever stays under it');
  assert.ok(g.fx.some((f) => f.kind === 'shroud_meteor'));
  assert.ok(g.wrecks.length > drops && g.wrecks.filter((w) => w.drop).every((w) => w.scrap === E.scrapDrop), 'and leaves Scrap where it lands');

  const tide = duskUnder('tide_surge'), T = S.ECLIPSES.tide_surge, h = tide.heroes[DART], speed = S.heroDef(h).speed;
  place(h, S.ARENA.x + S.ARENA.r - T.ringInward / 2, S.ARENA.y);
  approx(S.heroSpeed(h, tide), speed * (1 - T.slow));
  place(h, S.ARENA.x + S.ARENA.r - T.ringInward - 40, S.ARENA.y);
  approx(S.heroSpeed(h, tide), speed);
  const scrap = tide.teams[0].scrap;
  hit(tide, h, Object.assign(S.spawnEnemy(tide, 'breaker', 0, h.x - 200, h.y), { stun: 9 }), 99999);
  assert.equal(tide.teams[0].scrap - scrap, Math.round(S.ENEMIES.breaker.bounty * T.scrapMult));
  let rolled = false;
  for (let n = 0; n < 60 * 7 && !rolled; n++) {
    S.step(tide);
    rolled = tide.fx.some((f) => f.kind === 'tide_surge');
  }
  assert.ok(rolled, 'the water is shown coming in');
});

test('Thaw: an Aegis-Husk turns shots on its plate, a Cinder-Spire raises an Obelisk and a Mire-Dragger holds a hero', () => {
  const nights = (wave) => {
    const g = Object.assign(S.createGame(1), { wave: wave - 1, onlyEclipse: 'blood_moon' });
    S.startNight(g);
    return new Set(g.spawn.map((x) => x.type));
  };
  assert.deepEqual(['warden_husk', 'obelisk_bearer', 'tetherer'].map((id) => [3, 4, 5, 6].find((w) => nights(w).has(id))), [4, 5, 6]);

  const { g, h } = customHero('dart'), husk = Object.assign(S.spawnEnemy(g, 'warden_husk', 0, h.x + 200, h.y), { stun: 9, aim: Math.PI });
  const shoot = (from) => {
    const hp = husk.hp;
    g.shots.push({ id: g.nextId++, x: husk.x - from * 12, y: husk.y, vx: from * 600, vy: 0, ttl: 1, dmg: 10, team: 0, owner: 1 });
    S.step(g);
    return hp - husk.hp;
  };
  approx(shoot(1), 10 * (1 - S.ENEMIES.warden_husk.frontalDR));
  approx(shoot(-1), 10);
  g.enemies.length = 0;

  const O = S.ENEMIES.obelisk_bearer, spire = S.spawnEnemy(g, 'obelisk_bearer', 0, h.x, h.y + 500);
  run(g, O.plantEvery / 2 + O.plantTime + 0.2);
  const obelisk = g.zones.find((z) => z.kind === 'obelisk');
  assert.ok(obelisk && obelisk.hp === O.obelisk.hp && obelisk.team === -1, 'the Obelisk stands');
  const runner = S.spawnEnemy(g, 'skitter', 0, obelisk.x + 40, obelisk.y);
  S.step(g);
  assert.ok(runner.haste > 0 && spire.hexCd > 0, 'and hastens the AI enemies round it');
  hit(g, h, obelisk, O.obelisk.hp + 1);
  S.step(g);
  assert.ok(!g.zones?.some((z) => z.kind === 'obelisk'), 'until a hero shoots it down');
  g.enemies.length = 0;

  const D = S.ENEMIES.tetherer.tether, drag = S.spawnEnemy(g, 'tetherer', 0, h.x + 150, h.y);
  run(g, D.windup + 0.1);
  assert.ok(h.tethered > 0 && drag.tetherTarget && g.fx.some((f) => f.kind === 'tether' && Number.isFinite(f.aim)), 'the line goes on after its wind-up');
  const far = gap(h, drag);
  S.step(g, { 1: { sprint: true, mx: -1, my: 0 } });
  assert.ok(!(h.sprint > 0), 'a held hero cannot sprint');
  run(g, 0.5);
  assert.ok(gap(h, drag) < far, 'and is drawn in');
  hit(g, h, drag, 99999);
  assert.equal(h.tethered, undefined, 'its death lets go');
});

test('Thaw: the Chorus changes stance and the Hollow Star hides behind turning rings', () => {
  const { g, h } = customHero('patch'), C = S.ENEMIES.chorus; // a gun with no rule of its own against bosses
  const chorus = S.spawnEnemy(g, 'chorus', 0, h.x + 400, h.y);
  const lose = (target, dmg, dx = 0) => {
    const hp = target.hp;
    g.shots.push({ id: g.nextId++, x: target.x + dx, y: target.y, vx: 0, vy: 0, ttl: 1, dmg, team: 0, owner: 1 });
    S.step(g);
    return hp - target.hp;
  };
  S.step(g);
  assert.equal(chorus.stance, 'anvil');
  const shrugged = lose(chorus, 100);
  run(g, C.stanceEvery);
  assert.equal(chorus.stance, 'dart');
  approx(shrugged / lose(chorus, 100), C.stanceRules.anvil.taken);
  run(g, C.stanceEvery);
  assert.equal(chorus.stance, 'patch');
  assert.ok(g.fx.some((f) => f.kind === 'stance_shift'));
  const pup = S.spawnEnemy(g, 'breaker', 0, chorus.x + 60, chorus.y);
  pup.hp -= 50;
  const hp = chorus.hp, pupHp = pup.hp;
  run(g, 1);
  assert.ok(chorus.hp - hp > C.stanceRules.patch.regen * 0.9 && pup.hp > pupHp, 'in its Patch stance it mends itself and the pack');
  g.enemies.length = 0;

  const star = S.spawnEnemy(g, 'hollow_star', 0, h.x + 400, h.y), R = S.ENEMIES.hollow_star.rings;
  assert.deepEqual(star.rings, [R.hp, R.hp, R.hp]);
  assert.equal(lose(star, 50, 10), 0, 'a shot that meets a ring is spent on it');
  assert.equal(star.rings[0], R.hp - 50);
  assert.equal(lose(star, 50, -10), 50, 'one that comes between two rings lands');
  const left = star.rings[0];
  assert.ok(Math.abs(lose(star, left + 80, 10) - 80) < 0.5 && star.rings[0] === 0, 'a shot that breaks a ring goes on with what is left (the ring mends a little first)');
  assert.ok(g.fx.some((f) => f.kind === 'ring_break'));
  assert.equal(lose(star, 50, 10), 50, 'and the gap stays open');
  assert.ok(star.spin > 0, 'the rings turn');
  for (let n = 0; n < 60 * 9 && !star.beam; n++) S.step(g);
  assert.ok(star.beam && Number.isFinite(star.beam.aim + star.beam.start), 'it sweeps a beam as the Void Weaver does');
});

test('Thaw: the Pear Sapling grows a grove for 30 Scrap and the Provident Beacon calls down crates and trouble', () => {
  const g = arena(), h = shrineAtMid(g, 'root_shrine'), R = S.SHRINES.root_shrine, T = g.teams[0];
  T.scrap = R.cost - 1;
  run(g, S.SHRINE_DEF.channelTime + 0.5);
  assert.ok(g.shrine && T.scrap === R.cost - 1, 'it waits for a team that can pay');
  T.scrap = R.cost + 5;
  S.step(g);
  assert.equal(T.scrap, 5);
  assert.ok(!g.shrine && h.draft, 'the Scrap is taken and a hero with nothing to reforge drafts');
  const grove = g.zones.find((z) => z.kind === 'living_grove');
  assert.ok(grove && grove.team === 0 && gap(grove, T.ember) < 1 && g.fx.some((f) => f.kind === 'grove_bloom'));
  const mate = place(g.heroes[COG], T.ember.x + 100, T.ember.y), rival = place(g.heroes[AZURE], T.ember.x - 100, T.ember.y);
  mate.hp = rival.hp = 30;
  run(g, 1);
  assert.ok(Math.abs(mate.hp - 30 - R.healPerSec) < 0.3 && rival.hp <= 30.01, 'the grove heals its own team');
  S.startDay(g);
  S.step(g);
  assert.ok(!g.zones?.some((z) => z.kind === 'living_grove'), 'until the next dawn');

  const b = arena(), lit = shrineAtMid(b, 'barge_beacon');
  lit.x += 70; // in the ring, clear of the Tear that opens at its middle
  const drops = () => b.wrecks.filter((w) => w.drop);
  run(b, S.SHRINE_DEF.channelTime + 0.1);
  assert.equal(drops().length, S.SHRINES.barge_beacon.drops);
  assert.ok(drops().every((w) => w.scrap === S.SCRAP_DROP.maxScrap && Math.abs(gap(w, MID) - 70) < 1));
  assert.equal(b.pickups.length, 1, 'a Tear opens');
  assert.ok(b.enemies.length >= 5 && b.fx.some((f) => f.kind === 'foghorn') && lit.alive, 'and the foghorn is heard');
});

test('Thaw: its fields ride the snapshot and come back from JSON in the one layout', () => {
  const g = duskUnder('shroud_fall', { map: 'marches', heroChoices: { 1: { kind: 'loom' }, 2: { kind: 'vesper' }, 6: { kind: 'kestrel', aspect: 1 }, 5: { kind: 'anvil', aspect: 2 } } });
  for (const type of ['warden_husk', 'obelisk_bearer', 'tetherer', 'hollow_star', 'chorus']) S.spawnEnemy(g, type, 0, MID.x, MID.y);
  const bots = (s) => Object.fromEntries(s.heroes.map((h) => [h.i, { fire: true, q: h.i % 2 === 0, aim: h.i }]));
  for (const h of g.heroes) h.ult = 100;
  S.step(g, Object.fromEntries(g.heroes.map((h) => [h.i, { r: true, q: true, aim: 0 }])));
  run(g, 9, bots);
  const wire = JSON.parse(S.snapshot(g));
  assert.equal(wire.tideLevel, 1);
  assert.ok(wire.zones.length && wire.zones.every((z) => z.kind && Number.isFinite(z.x + z.y + z.ttl)));
  assert.ok(wire.enemies.some((e) => e.rings) && wire.enemies.some((e) => e.stance) && wire.enemies.some((e) => e.aim !== undefined));
  const back = S.reshape(JSON.parse(JSON.stringify(g)));
  for (const list of ['heroes', 'enemies', 'structs', 'wrecks', 'zones', 'fx']) {
    assert.ok(g[list].length, list);
    assert.equal(new Set(g[list].map((o) => Object.keys(o).join())).size, 1, list + ' share a layout');
    assert.deepEqual(Object.keys(back[list][0]), Object.keys(g[list][0]), list);
  }
  assert.deepEqual(Object.keys(back), Object.keys(g));
  run(g, 3, bots);
  run(back, 3, bots);
  assert.equal(JSON.stringify(back), JSON.stringify(g), 'and the match plays on from it as it would have');
});

test('Thaw edge rules: Pyre Brand/Resonance, fireCone decoys, Gatekeeper barrier, Tide shields, Ringmaster guard, Tidestone empower, lampReach recycle, crane drops, harpoonReach', () => {
  // 1. Pyre Brand burn ticks do not charge Ultimate (even after Loom's Maelstrom Well).
  {
    const { g, h } = customHero('loom');
    h.relics.push('pyre_brand');
    h.ult = 100;
    const dummy = S.spawnEnemy(g, 'breaker', 0, h.x + 120, h.y);
    dummy.stun = 9;
    S.step(g, { [h.i]: { r: true, aim: 0 } });
    run(g, 3);
    assert.equal(h.ult, 0, 'Pyre Brand burns from an Ultimate must not refill Ult');
  }

  // 2. Pyre Resonance boosts burn tick damage by 1.15x.
  {
    const burnTotal = (extraRelics) => {
      const { g, h } = customHero('cinder');
      h.relics.push(...extraRelics);
      const dummy = S.spawnEnemy(g, 'breaker', 0, h.x + 120, h.y);
      dummy.stun = 9;
      dummy.burn = { owner: h.i, ttl: 1, dps: undefined };
      const before = dummy.hp;
      run(g, 1.1);
      return before - dummy.hp;
    };
    approx(burnTotal(['pyre_brand', 'overcharge', 'arc_coil']) / burnTotal([]), 1.15);
  }

  // 3. Cinder fireCone damages an Obelisk and a rival Rootling.
  {
    const { g, h } = customHero('cinder');
    const ob = { id: g.nextId++, kind: 'obelisk', x: h.x + 110, y: h.y, ttl: 10, team: -1, owner: -1, hp: 90, max: 90 };
    g.zones = [ob];
    run(g, 0.5, { [h.i]: { fire: true, aim: 0 } });
    assert.ok(ob.hp < 90, 'fireCone damages Obelisk');
    const rival = g.heroes[AZURE];
    const root = { id: g.nextId++, kind: 'rootling', x: h.x + 110, y: h.y, ttl: 10, team: rival.team, owner: rival.i, hp: 70, max: 70 };
    g.zones = [root];
    run(g, 0.5, { [h.i]: { fire: true, aim: 0 } });
    assert.ok(root.hp < 70, 'fireCone damages rival Rootling');
  }

  // 4. Gatekeeper Q raises a 60-point barrier for 3 s, scaled by Tide Resonance.
  {
    const gate = (relics) => {
      const { g, h } = customHero('anvil', 2);
      h.relics.push(...relics);
      const baseMax = h.shieldMax;
      S.step(g, { [h.i]: { q: true, aim: 0 } });
      return { g, h, gained: h.shieldMax - baseMax };
    };
    const plain = gate([]), tide = gate(['vampiric', 'tidestone', 'cryo_core']);
    approx(plain.gained, 60);
    approx(tide.gained, 60 * 1.15);
    run(plain.g, 3.1);
    assert.equal(plain.h.shieldMax, 100, 'Gatekeeper barrier expires after 3 s');
  }

  // 5. Tide Resonance scales Forge Q, Aegis Weave, and Slag Capacitor shields.
  {
    const { g, h } = customHero('forge');
    h.relics.push('vampiric', 'aegis_weave', 'tidestone', 'slag_capacitor');
    S.addStruct(g, 'wall', h.team, Math.floor(h.x / S.CELL), Math.floor(h.y / S.CELL)).hp = 100;
    h.shieldMax = 200;
    h.shield = 0;
    h.shieldCd = 9;
    S.step(g, { [h.i]: { q: true, aim: 0 } });
    const mult = S.TRIO_RESONANCES.tide.effect.shieldHealMult;
    approx(h.shield, (25 + S.RELICS.aegis_weave.stats.qShield) * mult);
    g.wrecks.push({ id: g.nextId++, x: h.x, y: h.y, scrap: 10 });
    h.phoenix = h.phoenixTtl = undefined;
    const maxBefore = h.shieldMax;
    run(g, S.SCAV_TIME + 0.1, { [h.i]: { use: true } });
    approx(h.shieldMax - maxBefore, S.RELICS.slag_capacitor.stats.scavShield * mult);
  }

  // 6. Ringmaster Aegis does not revive a dead Ember.
  {
    const { g, h } = customHero('forge', 2);
    g.teams[h.team].ember.hp = 0;
    h.ult = 100;
    S.step(g, { [h.i]: { r: true } });
    assert.equal(g.teams[h.team].ember.hp, 0);
  }

  // 7. Empowered Tidestone slows more than unempowered Tidestone and clears on expiry.
  {
    const soakSpeed = (emp) => {
      const { g, h } = customHero('dart');
      h.relics.push('tidestone');
      if (emp) h.empowered.push('tidestone');
      const e = Object.assign(S.spawnEnemy(g, 'breaker', 0, h.x + 120, h.y), { stun: 0 });
      g.shots.push({ id: g.nextId++, x: e.x - 10, y: e.y, vx: 600, vy: 0, ttl: 1, dmg: 1, team: 0, owner: h.i });
      S.step(g);
      const x1 = e.x, y1 = e.y;
      S.step(g);
      return { g, e, speed: Math.hypot(e.x - x1, e.y - y1) / DT };
    };
    const plain = soakSpeed(false), emp = soakSpeed(true);
    assert.ok(emp.speed < plain.speed - 0.5 && emp.e.soaked > 0);
    run(emp.g, 3);
    assert.equal(emp.e.soaked, undefined);
    assert.equal(emp.e.soakSlow, undefined);
  }

  // 8. tryRemove recycles a structure inside lampReach outside BUILD_RANGE.
  {
    const { g, h } = customHero('cog');
    const lcx = Math.floor((h.x + S.BUILD_RANGE - 40) / S.CELL), lcy = Math.floor(h.y / S.CELL);
    S.addStruct(g, 'lamp', h.team, lcx, lcy).wait = 0;
    const wcx = lcx + 3, wcy = lcy;
    const wall = S.addStruct(g, 'wall', h.team, wcx, wcy);
    assert.ok(gap(h, wall) > S.BUILD_RANGE);
    const scrapBefore = g.teams[h.team].scrap;
    S.step(g, { [h.i]: { remove: { cx: wcx, cy: wcy } } });
    assert.equal(S.structAt(g, wcx, wcy), undefined);
    assert.ok(g.teams[h.team].scrap > scrapBefore);
  }

  // 9. Crane crates (12 Scrap) never evict richer 20 Scrap drops when the cap is full.
  {
    const g = S.createGame(42, { map: 'barge' });
    g.timer = g.dropTimer = 1e9;
    const m = S.mapTerrain(g);
    g.wrecks = Array.from({ length: S.SCRAP_DROP.maxActive }, (_, k) => ({
      id: g.nextId++, x: MID.x + k * 20, y: MID.y, scrap: 20, drop: true, dead: undefined,
    }));
    S.startNight(g);
    run(g, S.MAPS.barge.craneCycle + 1);
    assert.ok(m.cranePads.length > 0);
    assert.ok(g.wrecks.filter((w) => w.drop).every((w) => w.scrap === 20), '12 Scrap crane crates did not evict 20 Scrap drops');
  }

  // 10. harpoonReach stops at a friendly blocking Wall in front of a foe.
  {
    const { g, h } = customHero('kestrel');
    h.aim = 0;
    const foe = S.spawnEnemy(g, 'breaker', 0, h.x + 220, h.y);
    const cx = Math.floor((h.x + 120) / S.CELL), cy = Math.floor(h.y / S.CELL);
    S.addStruct(g, 'wall', h.team, cx, cy).wait = 0;
    const res = S.harpoonReach(g, h, S.HEROES.kestrel.q.range);
    assert.equal(res.hooked, null);
    assert.ok(res.reach < Math.hypot(foe.x - h.x, foe.y - h.y));
  }
});

test('the Tide is marked on the shore behind our Ember, then in the directions it has risen from', () => {
  const g = S.createGame(1);
  const bearing = (x, y) => Math.atan2(y - S.ARENA.y, x - S.ARENA.x);
  const [shore, ...more] = S.tideArcs(g, 0);
  assert.equal(more.length, 0);
  assert.ok(shore[0] < bearing(S.TEAMS[0].x, S.TEAMS[0].y) && bearing(S.TEAMS[0].x, S.TEAMS[0].y) < shore[1]);
  assert.ok(shore[1] - shore[0] < Math.PI / 2, 'only the near shore');
  S.spawnEnemy(g, 'skitter', 1, S.TEAMS[1].x - 300, S.TEAMS[1].y);
  assert.deepEqual(S.tideArcs(g, 0), [shore], 'another team\'s Tide is not ours');
  S.spawnEnemy(g, 'skitter', 0, S.TEAMS[0].x + 300, S.TEAMS[0].y);
  const [[from, to]] = S.tideArcs(g, 0);
  assert.ok(to - from < 0.3);
  assert.ok(Math.abs((from + to) / 2 - shore[0]) < Math.PI / 2, 'east of the Ember');
  assert.ok((from + to) / 2 > bearing(S.TEAMS[0].x, S.TEAMS[0].y));
  assert.deepEqual(S.tideArcs(g, 0, () => false), [shore], 'what we cannot see marks nothing');
});

test('everybody on a Daily Run is offered the same Relics and finds the same wrecks, whatever they shot', () => {
  const deal = (daily, drawn) => {
    const g = S.createGame(77, { daily });
    for (let n = 0; n < drawn; n++) S.step(g, { [DART]: { fire: true, aim: 0 } }, DT);
    S.startNight(g);
    S.startDay(g);
    const offers = g.heroes.map((h) => h.draft.choices), wrecks = g.wrecks.map(({ x, y, scrap }) => [x, y, scrap]);
    S.step(g, { [DART]: { reroll: true } }, DT);
    return [offers, g.heroes[DART].draft.choices, wrecks];
  };
  const quiet = deal('2026-12-31', 1), busy = deal('2026-12-31', 90);
  assert.deepEqual(quiet, busy);
  assert.ok(!quiet[1].some((id) => quiet[0][DART].includes(id)), 'a reroll shows three others');
  assert.ok(new Set(quiet[0].map(String)).size > 10, 'each seat has its own');
  assert.notDeepEqual(deal('', 1), deal('', 90), 'any other match draws as it did');
});

test('two rivals who finish a wreck in the same tick: the nearer has it, whichever slot it sits in', () => {
  for (const near of [AMBER + PATCH, AZURE + PATCH]) {
    const g = arena(), far = near === AMBER + PATCH ? AZURE + PATCH : AMBER + PATCH;
    g.wrecks = [{ id: 900, x: MID.x, y: MID.y, scrap: 20, drop: undefined, dead: undefined }];
    place(g.heroes[near], MID.x + 2, MID.y);
    place(g.heroes[far], MID.x - 30, MID.y);
    const before = g.teams.map((T) => T.scrap);
    run(g, S.SCAV_TIME + 0.1, { [near]: { use: true }, [far]: { use: true } });
    assert.deepEqual(g.teams.map((T, k) => T.scrap - before[k]), before.map((_, k) => (k === g.heroes[near].team ? 20 : 0)));
    assert.deepEqual([g.heroes[far].scav, g.heroes[near].scav, g.wrecks.length], [0, 0, 0]);
  }
});

test('a shot a Thorn Dome sends back earns Bramble no Ultimate', () => {
  const { g, h, enemy } = customHero('bramble'), foe = enemy(-290);
  h.ult = 100;
  g.shots.push({ id: g.nextId++, x: h.x - 180, y: h.y, vx: 600, vy: 0, dmg: 50, team: -1, owner: -1, ttl: 1 });
  S.step(g, { 1: { r: true } });
  const shot = g.shots.find((o) => o.vx < 0), hp = foe.hp, before = h.ult;
  assert.equal(shot.source, 'ability');
  for (let n = 0; n < 60 && foe.hp === hp; n++) S.step(g, {});
  assert.ok(foe.hp < hp, 'it hit');
  assert.ok(h.ult - before < 2, 'only the slow charge of time');
});

test('Cinder\'s own flames do not put out the hotter Pyre Brand', () => {
  const { g, h, enemy } = customHero('cinder'), foe = enemy(100);
  h.relics = ['pyre_brand'];
  foe.burn = { owner: 1, ttl: 2, dps: S.RELICS.pyre_brand.stats.abilityBurnDps };
  S.step(g, { 1: { fire: true, aim: 0 } });
  assert.ok(foe.hp < foe.max);
  assert.equal(foe.burn.dps, S.RELICS.pyre_brand.stats.abilityBurnDps);
  foe.burn = undefined;
  run(g, 1, { 1: { fire: true, aim: 0 } });
  assert.ok(foe.burn && foe.burn.dps === undefined, 'with none alight, the gun lights its own');
});

test('a chilled rival hero feeds Apex Hunter and Shatter Storm, and a Scrap Press pays for a hero kill', () => {
  const kill = (relics, chill, press) => {
    const g = arena(), dart = place(g.heroes[DART], MID.x - 400, MID.y), foe = place(g.heroes[AZURE], MID.x, MID.y), by = place(g.heroes[AZURE + DART], MID.x + 60, MID.y);
    if (press) S.addStruct(g, 'press', 0, MID.cx, MID.cy + 3).wait = 0;
    dart.relics = relics;
    Object.assign(foe, { hp: 1, chill, shield: 0 });
    const scrap = g.teams[0].scrap;
    hit(g, dart, foe, 50);
    assert.ok(!foe.alive);
    return { ult: dart.ult, hurt: by.max - by.hp, scrap: g.teams[0].scrap - scrap };
  };
  const { apex_hunter: apex, shatter_storm: storm } = S.SYNERGIES;
  const gain = kill(apex.req, 1).ult - kill(apex.req, 0).ult;
  assert.ok(Math.abs(gain - apex.effect.apexUlt) < 1e-6, `apex gave ${gain}`);
  assert.ok(kill(storm.req, 1).hurt >= storm.effect.shatterDmg, 'the burst reaches the hero beside');
  assert.equal(kill(['cryo_core'], 1).hurt, 0);
  const plain = kill([], 0).scrap;
  assert.equal(kill([], 0, true).scrap, plain + Math.floor(plain * S.STRUCTS.press.scrapBonus));
});

test('a Cursed Forge gives a third tier the health a Bastion Resonance gives a built one', () => {
  const g = arena(), h = shrineAtMid(g, 'relic_forge', 2.999);
  h.relics = ['thorns', 'salvager', 'ember_heart'];
  const wall = Object.assign(S.addStruct(g, 'wall', 0, 40, 20), { tier: 2, max: 450 });
  S.step(g);
  assert.equal(wall.tier, 3);
  approx(wall.max, 660 * S.TRIO_RESONANCES.bastion.effect.tier3HpMult);
});

test('with rival harm off, Cinder\'s cone burns through a rival Wall as shots fly through it', () => {
  for (const pvp of [undefined, false]) {
    const { g, h, enemy } = customHero('cinder'), foe = enemy(150);
    if (pvp === false) g.pvp = false;
    S.addStruct(g, 'wall', 1, MID.cx + 2, MID.cy).wait = 0;
    S.step(g, { 1: { fire: true, aim: 0 } });
    assert.equal(foe.hp < foe.max, pvp === false);
    assert.ok(h.alive);
  }
});

test('Stake IV raises a Sapper\'s blast like every other hit', () => {
  const blast = (stake) => {
    const g = arena(), h = place(g.heroes[DART], MID.x, MID.y);
    g.stake = stake;
    S.spawnEnemy(g, 'sapper', 0, MID.x + 20, MID.y).fuse = DT / 2;
    S.step(g);
    return h.max - h.hp;
  };
  assert.ok(blast(0) > 0);
  approx(blast(4), blast(0) * 1.1);
});

test('Echo Chime also pays for a Q that lands after it is cast', () => {
  const cast = (kind, chime, at) => {
    const { g, h, enemy } = customHero(kind);
    if (chime) h.relics = ['echo_chime'];
    S.step(g, { 1: { q: true, aim: 0 } });
    const fresh = h.qCd, z = g.zones.at(-1);
    if (at) enemy(z.x - h.x + 10, z.y - h.y);
    run(g, 2);
    return { fresh, left: h.qCd, cd: S.heroDef(h).q.cd };
  };
  for (const kind of ['cinder', 'bramble', 'vesper']) {
    const plain = cast(kind, false, true), hit = cast(kind, true, true), miss = cast(kind, true, false);
    assert.equal(hit.fresh, plain.fresh, `${kind}: nothing back before it lands`);
    assert.ok(Math.abs(plain.left - hit.left - plain.cd * 0.2) < 1e-6, `${kind}: a fifth back, once`);
    assert.ok(Math.abs(plain.left - miss.left) < 1e-6, `${kind}: nothing for a miss`);
  }
});

test('Echo Chime: an area of an older Q pays nothing once the next Q is cast', () => {
  for (const kind of ['cinder', 'bramble', 'vesper']) {
    const { g, h, enemy } = customHero(kind);
    h.relics = ['echo_chime'];
    S.step(g, { 1: { q: true, aim: 0 } });
    const old = g.zones.at(-1);
    h.qCd = 0;
    S.step(g, { 1: { q: true, aim: Math.PI } });
    const fresh = h.qCd;
    enemy(old.x - h.x + 10, old.y - h.y);
    run(g, 1);
    assert.ok(Math.abs(fresh - h.qCd - 1) < 0.02, `${kind}: only time takes from it: ${fresh} to ${h.qCd}`);
  }
  const { g, h, enemy } = customHero('vesper'); // a Canopy's own list of who is in it stays
  h.relics = ['echo_chime'];
  h.ult = 100;
  S.step(g, { 1: { r: true } });
  const foe = enemy(60);
  S.step(g, { 1: { q: true, aim: Math.PI } });
  run(g, 0.1);
  assert.deepEqual(g.zones.find((z) => z.kind === 'canopy').hits.length, 1);
  assert.ok(foe.root > 0);
});

test('a Solar Flare strike still on its way at dusk never lands', () => {
  const g = arena(), flare = S.ECLIPSES.solar_flare;
  Object.assign(g, { wave: 2, onlyEclipse: 'solar_flare' });
  S.startDay(g);
  const h = place(g.heroes[PATCH], MID.x, MID.y);
  g.timer = g.dayLength - flare.every + DT / 2;
  S.step(g);
  assert.ok(g.zones.some((z) => z.kind === 'solar'));
  S.step(g, { [PATCH]: { skipDay: true } });
  assert.equal(g.phase, 'night');
  assert.ok(!g.zones?.some((z) => z.kind === 'solar'), 'its warning goes too');
  g.spawn = [{ type: 'skitter', team: 0, at: g.t + 99 }];
  run(g, flare.windup);
  assert.equal(h.hp, h.max);
  assert.ok(!g.fx.some((f) => f.kind === 'eruption'));
});

test('Aegis shields Spikes from a hit, but not from their own wear', () => {
  const lost = (aegis, by) => {
    const g = arena(), spikes = S.addStruct(g, 'spikes', 0, MID.cx, MID.cy);
    spikes.wait = 0;
    if (aegis) g.teams[0].aegis = 5;
    by(g, spikes);
    return spikes.max - spikes.hp;
  };
  const blast = (g) => { S.spawnEnemy(g, 'sapper', 0, MID.x + 50, MID.y).fuse = DT / 2; S.step(g); }; // beside the cell, so it does not wear them
  const walk = (g) => { S.spawnEnemy(g, 'breaker', 0, MID.x, MID.y).stun = 5; run(g, 0.5); };
  assert.ok(lost(false, blast) > 0);
  approx(lost(true, blast), lost(false, blast) * S.HEROES.forge.r.structTaken);
  assert.ok(lost(false, walk) > 0);
  approx(lost(true, walk), lost(false, walk));
});
