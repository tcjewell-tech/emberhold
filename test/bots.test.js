import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../public/sim.js';
import { botInput, nextPiece, RESERVE } from '../public/bots.js';

const DT = 1 / 60;
const AMBER = 0, AZURE = S.TEAM_SIZE;
const ANVIL = 0, DART = 1, PATCH = 2, COG = 3, FORGE = 4;
const MID = { x: 1820, y: 1500 };
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const place = (h, x, y) => Object.assign(h, { x, y });
const squad = (g, team) => g.heroes.filter((h) => h.team === team);

/** Every hero played by a bot. */
function play(g, seconds, { spend = true, until, each } = {}) {
  for (let n = Math.round(seconds / DT); n > 0 && !(until && until(g)); n--) {
    S.step(g, g.heroes.map((h) => botInput(g, h.i, spend)), DT);
    if (each) each(g, n);
  }
  return g;
}

/** Things that must hold in every state of every match. */
function assertSane(g) {
  const at = ` (t=${g.t.toFixed(1)}s, wave ${g.wave})`;
  const inWorld = (o) => o.x >= 0 && o.y >= 0 && o.x <= S.WORLD.w && o.y <= S.WORLD.h;
  for (const h of g.heroes) {
    assert.ok([h.x, h.y, h.aim, h.hp, h.ult].every(Number.isFinite), `hero ${h.i} has a non-number${at}`);
    assert.ok(h.hp >= 0 && h.hp <= h.max && h.ult >= 0 && h.ult <= 100 && inWorld(h), `hero ${h.i} out of range${at}`);
    assert.ok(h.alive ? h.hp > 0 : h.hp === 0, `hero ${h.i} alive/hp mismatch${at}`);
  }
  for (const e of g.enemies) assert.ok(Number.isFinite(e.x + e.y + e.hp) && e.hp > 0 && e.hp <= e.max && inWorld(e), `bad enemy ${JSON.stringify(e)}${at}`);
  for (const sh of g.shots) assert.ok(Number.isFinite(sh.x + sh.y + sh.vx + sh.vy), `bad shot${at}`);
  for (const T of g.teams) {
    assert.ok(Number.isInteger(T.scrap) && T.scrap >= 0, `Scrap ${T.scrap}${at}`);
    assert.ok(T.ember.hp >= 0 && T.ember.hp <= T.ember.max, `Ember hp ${T.ember.hp}${at}`);
    assert.equal(T.alive, T.ember.hp > 0, `Ember alive/hp mismatch${at}`);
  }
  const cells = new Set(g.structs.map((st) => st.cy * S.COLS + st.cx));
  assert.equal(cells.size, g.structs.length, `two structures share a cell${at}`);
  for (const st of g.structs) assert.ok(st.hp > 0 && st.hp <= st.max && g.teams[st.team].alive, `bad structure ${JSON.stringify(st)}${at}`);
  // One layout for each kind: an optional field is undefined, never deleted or added late ("State is plain JSON" in CLAUDE.md).
  for (const [kind, list] of Object.entries({ hero: g.heroes, enemy: g.enemies, shot: g.shots, structure: g.structs, effect: g.fx, wreck: g.wrecks, team: g.teams, zone: g.zones ?? [] })) {
    const layouts = new Set(list.map((o) => Object.keys(o).join()));
    assert.ok(layouts.size <= 1, `${kind}s have ${layouts.size} layouts${at}: ${[...layouts].join(' | ')}`);
  }
}

test('bot draft preferences vary by role, favour a completed duo and leave the state untouched', () => {
  const g = S.createGame(13);
  for (const [i, first] of ['thorns', 'rapidbolt', 'overcharge', 'fortifier', 'overcharge'].entries()) {
    const h = g.heroes[i];
    h.draft = { choices: ['executioner', first, 'vampiric'], rerolls: 1 };
    assert.equal(botInput(g, i).pick, 1);
  }
  const h = g.heroes[DART];
  h.relics = ['hollowpoint'];
  h.draft = { choices: ['salvager', 'thorns', 'arc_coil'], rerolls: 1 };
  const before = JSON.stringify(g);
  assert.equal(botInput(g, DART).pick, 2);
  assert.deepEqual(botInput(g, DART), botInput(g, DART));
  assert.equal(JSON.stringify(g), before);
  h.alive = false;
  assert.equal(botInput(g, DART).pick, 2);
});

test('bots resolve Mastery day or night, mending first below 75%, then empowering or salvaging', () => {
  const g = quiet(), h = g.heroes[ANVIL], em = g.teams[0].ember;
  h.draft = { choices: ['scrap', 'mend_ember', 'empower'], mastery: true, rerolls: 0 };
  for (const phase of ['day', 'night']) {
    g.phase = phase;
    em.hp = em.max * 0.75;
    assert.equal(botInput(g, h.i).pick, 2);
    em.hp--;
    assert.equal(botInput(g, h.i).pick, 1);
  }
  em.hp = em.max;
  h.draft.choices.pop();
  assert.equal(botInput(g, h.i).pick, 0);
});

test('Anvil meets Breakers and elites and peels a lone Skitter off a teammate', () => {
  const g = quiet(), em = g.teams[0].ember, h = place(g.heroes[ANVIL], em.x, em.y);
  g.phase = 'night';
  const e = S.spawnEnemy(g, 'breaker', 0, h.x + 230, h.y);
  for (const type of ['breaker', 'skitter']) {
    e.type = type;
    if (type === 'skitter') e.elite = 'plated';
    const action = botInput(g, h.i);
    assert.ok(action.q && heading(action, h, e) > 0.99);
  }
  delete e.elite;
  place(g.heroes[PATCH], e.x + 20, e.y);
  assert.ok(botInput(g, h.i).q);
});

test('Forge saves Reforge for damaged defenses ahead of nearby Spikes', () => {
  const g = quiet(), em = g.teams[0].ember, h = place(g.heroes[FORGE], em.x - 100, em.y);
  g.phase = 'night';
  const spikes = S.addStruct(g, 'spikes', 0, em.x / S.CELL - 4, em.y / S.CELL);
  const wall = S.addStruct(g, 'wall', 0, em.x / S.CELL + 4, em.y / S.CELL);
  spikes.hp = 1;
  wall.hp /= 2;
  const repair = botInput(g, h.i);
  assert.ok(!repair.q && heading(repair, h, wall) > 0.99);
  wall.hp = wall.max;
  assert.ok(botInput(g, h.i).q);
});

test('bots dodge an imminent slam even when a closer enemy is in the way, except a Fortified Anvil', () => {
  const g = S.createGame(17);
  const h = place(g.heroes[ANVIL], MID.x, MID.y);
  S.spawnEnemy(g, 'skitter', 0, h.x - 40, h.y);
  const boss = S.spawnEnemy(g, 'colossus', 0, h.x + S.ENEMIES.colossus.slam.r + 20, h.y);
  assert.ok(botInput(g, h.i).mx > 0);
  boss.slam = 1;
  const action = botInput(g, h.i);
  assert.ok(action.mx < -0.99 && action.fire && action.sprint);
  h.fortify = 2;
  assert.ok(botInput(g, h.i).mx > 0);
});

test('bots focus an elite at comparable health and finish a nearly dead regular first', () => {
  const g = S.createGame(1);
  const h = place(g.heroes[DART], MID.x, MID.y);
  const regular = S.spawnEnemy(g, 'skitter', 0, h.x + 50, h.y);
  S.spawnEnemy(g, 'skitter', 0, h.x, h.y + 200, 'plated');
  assert.equal(botInput(g, h.i).aim, Math.PI / 2);
  regular.hp = 1;
  assert.equal(botInput(g, h.i).aim, 0);
});

test('bots scavenge by day and are back at their Ember by nightfall', () => {
  const g = play(S.createGame(1), S.DAY_LENGTH + 1, { until: (g) => g.phase === 'night' });
  assert.equal(g.phase, 'night');
  for (let team = 0; team < 3; team++) {
    assert.ok(squad(g, team).reduce((n, h) => n + h.stats.scrap, 0) > 0, `team ${team} gathered Scrap`);
  }
  for (const h of g.heroes) assert.ok(gap(h, g.teams[h.team].ember) < 300, `hero ${h.i} is home`);
});

test('bots hold their Embers through the first night', () => {
  const g = play(S.createGame(2), 240, { until: (g) => g.wave === 1 && g.phase === 'day' });
  assert.equal(g.phase, 'day');
  assert.ok(g.teams.every((T) => T.alive));
  for (let team = 0; team < 3; team++) {
    assert.ok(squad(g, team).reduce((n, h) => n + h.stats.kills, 0) > 0, `team ${team} got kills`);
  }
});

test('a bot Cog fortifies an all-bot base, but never spends a human team\'s Scrap', () => {
  const built = play(S.createGame(1), S.DAY_LENGTH - 5);
  for (let team = 0; team < 3; team++) assert.ok(built.structs.some((st) => st.team === team && st.ttl === 0), `team ${team} built`);

  const saved = play(S.createGame(1), S.DAY_LENGTH - 5, { spend: false });
  assert.equal(saved.structs.filter((st) => st.ttl === 0).length, 0);
  assert.ok(saved.teams.every((T) => T.scrap >= S.START_SCRAP));
});

test('bots fight rival heroes they meet', () => {
  const g = S.createGame(1);
  g.timer = 1e9;
  g.wrecks = [];
  const mine = place(g.heroes[AMBER + DART], MID.x, MID.y);
  const theirs = place(g.heroes[AZURE + ANVIL], MID.x + 200, MID.y);
  assert.equal(botInput(g, mine.i).fire, true);
  assert.equal(botInput(g, theirs.i).fire, true, 'both open fire on sight');
  for (let n = 0; n < 180; n++) S.step(g, { [mine.i]: botInput(g, mine.i), [theirs.i]: botInput(g, theirs.i) }, DT);
  // Only the Anvil is sure to be hurt: a Dart backs away faster than Scattergun pellets can reach it.
  assert.ok(theirs.shield < theirs.shieldMax);
  assert.ok(gap(mine, theirs) > 200, 'the Dart keeps its distance');
});

test('Anvil and Dart bots set out to raid a rival Ember once the first night is over', () => {
  const firstDay = play(S.createGame(1), 5);
  const later = S.createGame(1);
  later.wave = 1;
  play(later, 5);
  for (const k of [ANVIL, DART]) {
    const nearestRival = (g) => Math.min(gap(g.heroes[AMBER + k], g.teams[1].ember), gap(g.heroes[AMBER + k], g.teams[2].ember));
    assert.ok(nearestRival(later) < nearestRival(firstDay) - 200, `hero ${k} closed on a rival Ember`);
  }
  assert.ok(gap(later.heroes[AMBER + PATCH], later.teams[0].ember) < 900, 'Patch stays near home');
});

/** Which rival Ember (team index) a team's Dart bot is walking towards. */
function raidTarget(g, team) {
  const anvil = g.heroes[team * S.TEAM_SIZE + DART], input = botInput(g, anvil.i);
  const toward = (k) => {
    const em = g.teams[k].ember, d = gap(anvil, em);
    return (input.mx * (em.x - anvil.x) + input.my * (em.y - anvil.y)) / d;
  };
  const [a, b] = [0, 1, 2].filter((k) => k !== team);
  return toward(a) > toward(b) ? a : b;
}

test('with the Embers level, each team raids a different rival', () => {
  const g = S.createGame(1);
  g.wave = 1;
  assert.deepEqual([0, 1, 2].map((team) => raidTarget(g, team)), [1, 2, 0]);
});

test('a badly hurt Ember draws both rivals', () => {
  const g = S.createGame(1);
  g.wave = 1;
  g.teams[0].ember.hp *= 0.5;
  assert.equal(raidTarget(g, 1), 0);
  assert.equal(raidTarget(g, 2), 0);
});

test('a raiding bot in range of a rival Ember shoots at it', () => {
  const g = S.createGame(1);
  g.wave = 1;
  g.wrecks = [];
  const az = g.teams[1].ember;
  g.heroes.slice(AZURE, AZURE + S.TEAM_SIZE).forEach((h) => place(h, 300, 300));
  const dart = place(g.heroes[AMBER + DART], az.x - 400, az.y);
  S.addStruct(g, 'wall', 1, Math.floor(dart.x / S.CELL) + 2, Math.floor(dart.y / S.CELL) + 3); // nearer, but off the line
  const input = botInput(g, dart.i);
  assert.equal(input.fire, true);
  assert.ok(Math.abs(input.aim) < 0.01, 'aims straight at the Ember, not at the nearest Wall');
});

test('the Patch bot mends a hurt teammate standing next to it', () => {
  const g = S.createGame(1);
  const patch = g.heroes[AMBER + PATCH], mate = g.heroes[AMBER + DART];
  place(mate, patch.x + 20, patch.y);
  assert.equal(botInput(g, patch.i).q, false);
  mate.hp = mate.max * 0.3;
  assert.equal(botInput(g, patch.i).q, true);
});

for (const seed of [1, 2, 3]) {
  test(`soak: twelve bots play seed ${seed} to the end without breaking the match`, (t) => {
    const g = S.createGame(seed);
    const CAP_MINUTES = 40;
    let biggest = 0;
    const started = performance.now();
    play(g, CAP_MINUTES * 60, {
      until: (g) => g.phase === 'over',
      each: (g, n) => {
        if (n % 20 === 0) assertSane(g);
        if (n % 600 === 0) biggest = Math.max(biggest, S.snapshot(g).length);
      },
    });
    assertSane(g);
    assert.equal(g.phase, 'over', `match still running after ${CAP_MINUTES} simulated minutes`);
    assert.ok(g.winner >= -1 && g.winner <= 2);
    const pvp = g.heroes.reduce((n, h) => n + h.stats.pvp, 0);
    const winner = g.winner < 0 ? 'draw' : `Team ${S.TEAMS[g.winner].name} wins`;
    t.diagnostic(
      `seed ${seed}: ${winner} on wave ${g.wave} after ${(g.t / 60).toFixed(1)} simulated min; ` +
        `${pvp} hero-vs-hero kills; biggest snapshot ${(biggest / 1024).toFixed(1)} KB; ` +
        `${((performance.now() - started) / g.t).toFixed(2)} ms of CPU per simulated second`,
    );
  });
}

// ---------------------------------------------------------------- smarter decisions

/** A quiet daytime match with no wrecks, for asking one bot what it would do. */
function quiet() {
  const g = S.createGame(1);
  g.timer = 1e9;
  g.wrecks = [];
  return g;
}
/** How directly an input walks from a hero towards a point: 1 straight at it, -1 straight away, 0 standing still. */
const heading = (input, h, p) => (input.mx * (p.x - h.x) + input.my * (p.y - h.y)) / (gap(h, p) || 1);

test('a raider steps back towards home from a rival Mortar\'s shell, not on into the base', () => {
  const g = quiet(), em = g.teams[0].ember, rival = g.teams[1].ember, dart = place(g.heroes[AMBER + DART], MID.x, MID.y);
  dart.aim = Math.atan2(rival.y - dart.y, rival.x - dart.x);
  const shell = { kind: 'mortar', team: 1, x: dart.x, y: dart.y, ttl: 0.8 };
  g.zones = [shell];
  const input = botInput(g, dart.i);
  assert.ok(heading(input, dart, em) > 0.99 && input.sprint);
  place(dart, em.x + 30, em.y);
  Object.assign(shell, { x: em.x, y: em.y });
  assert.ok(heading(botInput(g, dart.i), dart, em) < -0.99, 'one on our own Ember is run from');
});

test('a bot finishes off the weakest hostile in range rather than the nearest', () => {
  const g = quiet();
  const dart = place(g.heroes[AMBER + DART], MID.x, MID.y);
  S.spawnEnemy(g, 'breaker', 0, MID.x + 100, MID.y);
  const weak = S.spawnEnemy(g, 'breaker', 0, MID.x, MID.y + 250);
  weak.hp = 5;
  const input = botInput(g, dart.i);
  assert.equal(input.fire, true);
  assert.ok(Math.abs(input.aim - Math.PI / 2) < 0.01, `aim ${input.aim}`);
});

test('a raider picks off a rival Turret from outside its reach', () => {
  const g = quiet();
  g.wave = 1;
  g.heroes.slice(AZURE, AZURE + S.TEAM_SIZE).forEach((h) => place(h, 300, 300));
  const turret = S.addStruct(g, 'turret', 1, 60, 59); // west of Azure's Ember
  const anvil = g.heroes[AMBER + ANVIL];
  assert.ok(S.HEROES.anvil.gun.range > S.STRUCTS.turret.range, 'the Scattergun outranges a Turret');

  place(anvil, turret.x - 250, turret.y); // inside the Turret's reach
  let input = botInput(g, anvil.i);
  assert.equal(input.fire, true);
  assert.ok(Math.abs(input.aim) < 0.01, 'aims at the Turret');
  assert.ok(heading(input, anvil, turret) < -0.9, 'backs out of its reach');

  place(anvil, turret.x - (S.STRUCTS.turret.range + 20), turret.y); // out of its reach, inside our own
  input = botInput(g, anvil.i);
  assert.equal(input.fire, true);
  assert.ok(Math.abs(input.aim) < 0.01);
  assert.equal(Math.hypot(input.mx, input.my), 0, 'holds there');
});

test('by day, bots near home run back when their Ember is attacked', () => {
  const g = quiet();
  const em = g.teams[0].ember;
  const patch = place(g.heroes[AMBER + PATCH], em.x, em.y + 700);
  g.wrecks.push({ id: 9001, x: em.x, y: em.y + 850, scrap: 20 });
  assert.ok(heading(botInput(g, patch.i), patch, g.wrecks[0]) > 0.9, 'normally it goes for the wreck');
  place(g.heroes[AZURE + DART], em.x + 200, em.y);
  assert.ok(heading(botInput(g, patch.i), patch, em) > 0.9, 'with a raider at the Ember it heads home');
});

test('a badly hurt bot under attack falls back to its Patch', () => {
  const g = quiet();
  g.phase = 'night';
  const em = g.teams[0].ember;
  const dart = place(g.heroes[AMBER + DART], em.x + 150, em.y);
  const patch = place(g.heroes[AMBER + PATCH], em.x - 150, em.y);
  S.spawnEnemy(g, 'skitter', 0, em.x + 400, em.y);
  dart.hp = dart.max * 0.2;
  const input = botInput(g, dart.i);
  assert.ok(heading(input, dart, patch) > 0.9);
  assert.equal(input.fire, true, 'still shooting as it goes');
});

test('the Patch bot goes to a hurt teammate', () => {
  const g = quiet();
  g.phase = 'night';
  const em = g.teams[0].ember;
  const patch = place(g.heroes[AMBER + PATCH], em.x - 150, em.y);
  const mate = place(g.heroes[AMBER + ANVIL], em.x + 150, em.y + 100);
  assert.ok(heading(botInput(g, patch.i), patch, mate) < 0.9, 'not while everyone is healthy');
  mate.hp = mate.max * 0.4;
  assert.ok(heading(botInput(g, patch.i), patch, mate) > 0.9);
});

test('Patch breaks a tie between equally injured, equidistant patients by position in either slot order', () => {
  const g = quiet(), patch = place(g.heroes[PATCH], MID.x, MID.y);
  const a = g.heroes[ANVIL], b = g.heroes[DART];
  a.hp = a.max / 2;
  b.hp = b.max / 2;
  for (const sign of [1, -1]) {
    place(a, MID.x + sign * 200, MID.y);
    place(b, MID.x - sign * 200, MID.y);
    const patient = S.nearerMid(a, b) ? a : b;
    assert.ok(heading(botInput(g, patch.i), patch, patient) > 0.99);
  }
});

test('a raider turns for home at half health', () => {
  const g = quiet();
  g.wave = 1;
  const em = g.teams[0].ember, rival = g.teams[1].ember;
  const dart = place(g.heroes[AMBER + DART], (em.x + rival.x) / 2, (em.y + rival.y) / 2);
  assert.ok(heading(botInput(g, dart.i), dart, rival) > 0.9, 'healthy: presses on');
  dart.hp = dart.max * 0.45;
  assert.ok(heading(botInput(g, dart.i), dart, em) > 0.9, 'hurt: heads back');
});

test('a raiding Anvil whose shield is broken pulls back to let it refill', () => {
  const g = quiet();
  g.wave = 1;
  const em = g.teams[0].ember, rival = g.teams[1].ember;
  const anvil = place(g.heroes[AMBER + ANVIL], (em.x + rival.x) / 2, (em.y + rival.y) / 2);
  place(g.heroes[AMBER + DART], anvil.x + (rival.x - em.x) * 0.1, anvil.y + (rival.y - em.y) * 0.1); // its Dart, further along
  anvil.hp = anvil.max * 0.7;
  assert.ok(heading(botInput(g, anvil.i), anvil, rival) > 0.9, 'shield up: presses on');
  anvil.shield = 0;
  assert.ok(heading(botInput(g, anvil.i), anvil, em) > 0.9, 'shield down: backs off');
});

test('Anvil covers nearby allies against a rival, then sprints home when hurt', () => {
  const g = quiet(), h = place(g.heroes[ANVIL], MID.x, MID.y);
  g.wave = 1;
  const rival = place(g.heroes[AZURE + DART], MID.x + 250, MID.y);
  const mate = place(g.heroes[DART], MID.x - 100, MID.y);
  Object.assign(h, { hp: h.max * 0.45, shield: 0 });
  const input = () => botInput(g, h.i);
  assert.ok(heading(input(), h, rival) > 0.95 && input().fire);
  place(mate, MID.x - 400, MID.y);
  assert.ok(heading(input(), h, S.post(0, ANVIL)) > 0.95, 'without support, withdraws');
  place(mate, MID.x - 100, MID.y);
  h.hp = h.max * 0.3;
  assert.ok(input().sprint && heading(input(), h, S.post(0, ANVIL)) > 0.95);
});

test('the Anvil bot raids a step ahead of its Dart, never alone', () => {
  const g = quiet();
  g.wave = 1;
  const em = g.teams[0].ember, rival = g.teams[1].ember;
  const anvil = place(g.heroes[AMBER + ANVIL], (em.x + rival.x) / 2, (em.y + rival.y) / 2);
  const dart = place(g.heroes[AMBER + DART], anvil.x, anvil.y - 400); // off to one side of the road to Azure
  assert.ok(heading(botInput(g, anvil.i), anvil, dart) > 0.9, 'goes to its Dart, not the rival Ember');
  const d = gap(em, rival);
  place(dart, anvil.x - (rival.x - em.x) * 50 / d, anvil.y - (rival.y - em.y) * 50 / d); // 50 px behind, on the road to Azure
  const ahead = botInput(g, anvil.i);
  assert.equal(Math.hypot(ahead.mx, ahead.my), 0, 'holds its place in front');
  Object.assign(dart, { alive: false, hp: 0 });
  assert.ok(heading(botInput(g, anvil.i), anvil, em) > 0.9, 'Dart down: heads home');
});

test('a bot Cog on a team with a human leaves the reserve in the pool, and spends freely once the team has 80', () => {
  const g = quiet(), cog = g.heroes[AMBER + COG], turret = S.buildCost('cog', 'turret');
  const builds = (scrap, reserve) => {
    g.teams[0].scrap = scrap;
    return botInput(g, cog.i, true, reserve).build !== null;
  };
  assert.equal(nextPiece(g, cog).type, 'turret', 'the first piece of the base is a Turret');
  assert.ok(builds(turret, 0), 'on a team of bots it spends its last Scrap');
  assert.ok(!builds(turret, RESERVE), 'beside a human it does not');
  assert.ok(!builds(turret + RESERVE - 1, RESERVE), 'nor when building would leave one Scrap less than the reserve');
  assert.ok(builds(turret + RESERVE, RESERVE), 'it builds when the reserve is left whole');
  assert.ok(builds(80, RESERVE), 'and with 80 in the pool');
});

// ---------------------------------------------------------------- Shield Generators and the Forge bot

test('every team\'s bot base adds Shield Generators after its first Turrets, their fields cover every guard post, and each group of pieces goes up nearest mid-map first', () => {
  const mid = { x: (S.TEAMS[0].x + S.TEAMS[1].x + S.TEAMS[2].x) / 3, y: (S.TEAMS[0].y + S.TEAMS[1].y + S.TEAMS[2].y) / 3 };
  for (const team of [0, 1, 2]) {
    const g = quiet(), cog = g.heroes[team * S.TEAM_SIZE + COG], built = [], name = S.TEAMS[team].name;
    g.teams[team].scrap = 1e6;
    for (let p; (p = nextPiece(g, cog)) && !p.up && built.length < 300;) built.push(Object.assign(S.addStruct(g, p.type, team, p.cx, p.cy), { wait: 0 }));
    assert.deepEqual(built.slice(0, 6).map((st) => st.type), ['turret', 'turret', 'turret', 'turret', 'shield', 'shield'], name);
    const gens = built.filter((st) => st.type === 'shield');
    assert.equal(gens.length, 4);
    for (let k = 0; k < S.TEAM_SIZE; k++) assert.ok(gens.some((st) => gap(st, S.post(team, k)) <= S.STRUCTS.shield.radius), `${name}: post ${k} is in a field`);
    // A group is a run of one type. Listed in one order for all, Azure spiked its gate facing mid-map first and Jade its own seventh.
    built.forEach((st, n) => n && built[n - 1].type === st.type && assert.ok(gap(st, mid) >= gap(built[n - 1], mid) - 1e-6, `${name}: piece ${n}, a ${st.type}, is nearer mid-map than the one before it`));
  }
});

test('the Forge bot goes to a broken structure at its base and Reforges it', () => {
  const g = quiet();
  g.phase = 'night';
  const em = g.teams[0].ember, forge = place(g.heroes[AMBER + FORGE], em.x - 100, em.y - 200);
  const wall = S.addStruct(g, 'wall', 0, em.x / S.CELL - 5, em.y / S.CELL); // west of the Ember; the Forge's guard post is east
  assert.ok(heading(botInput(g, forge.i), forge, wall) < 0.9, 'not while everything is whole');
  wall.hp = wall.max * 0.5;
  let input = botInput(g, forge.i);
  assert.ok(heading(input, forge, wall) > 0.9 && !input.q, 'out of reach: walks to it');
  place(forge, wall.x + 60, wall.y);
  input = botInput(g, forge.i);
  assert.ok(input.q && !input.r);
  // While Reforge was just spent (> 5.5 s left), Forge briefly holds off on running in to repair.
  place(forge, em.x - 100, em.y - 200);
  forge.qCd = 7;
  assert.ok(heading(botInput(g, forge.i), forge, wall) < 0.9, 'waits while Reforge is on cooldown');
  forge.qCd = 0;
  assert.ok(heading(botInput(g, forge.i), forge, wall) > 0.9, 'walks in once Reforge is ready');
});

test('the Forge bot keeps Aegis for the moment a wave lands on its squad', () => {
  const g = quiet();
  g.phase = 'night';
  g.wave = 3;
  const em = g.teams[0].ember, forge = g.heroes[AMBER + FORGE];
  forge.ult = 100;
  for (let k = 0; k < 12; k++) S.spawnEnemy(g, 'skitter', 0, em.x + 500, em.y - 120 + k * 20);
  assert.ok(!botInput(g, forge.i).r, 'the wave is still on its way');
  g.enemies.slice(0, 2).forEach((e) => place(e, forge.x + 20, forge.y));
  assert.ok(!botInput(g, forge.i).r, 'two that ran ahead are not the wave');
  g.enemies.forEach((e, k) => place(e, forge.x + 20, forge.y - 30 + k * 5));
  assert.ok(botInput(g, forge.i).r, 'the wave is on the squad');
  forge.ult = 99;
  assert.ok(!botInput(g, forge.i).r, 'nothing to spend');

  g.enemies = [];
  forge.ult = 100;
  g.heroes[AMBER + ANVIL].hp *= 0.4;
  assert.ok(!botInput(g, forge.i).r, 'one hurt teammate and no wave: it waits');
  g.heroes[AMBER + DART].hp *= 0.4;
  assert.ok(botInput(g, forge.i).r, 'two badly hurt teammates, as a raid leaves them: it does not');
});

test('a hurt Anvil bot Fortifies under fire from range, not only with a foe at arm’s length', () => {
  const g = quiet(), anvil = place(g.heroes[AMBER + ANVIL], MID.x, MID.y);
  place(g.heroes[AZURE + DART], MID.x + 400, MID.y); // well outside the Anvil's own gun
  assert.equal(botInput(g, anvil.i).r, false, 'unhurt: it keeps Fortify');
  anvil.hp = anvil.max * 0.5;
  assert.equal(botInput(g, anvil.i).r, true);
  place(g.heroes[AZURE + DART], MID.x + 900, MID.y);
  assert.equal(botInput(g, anvil.i).r, false, 'nobody in sight: nothing to Fortify against');
});

test('a Forge bot out on its own goes home when a rival hero comes in sight, but stands and fights with a teammate beside it', () => {
  const g = quiet(), forge = place(g.heroes[AMBER + FORGE], MID.x, MID.y), home = S.post(0, FORGE);
  const away = gap(forge, home), rival = g.heroes[AZURE + DART];
  place(rival, forge.x + ((forge.x - home.x) / away) * 400, forge.y + ((forge.y - home.y) / away) * 400); // on the far side from home
  let input = botInput(g, forge.i);
  assert.ok(heading(input, forge, home) > 0.9, 'alone: straight home');
  assert.equal(input.fire, true, 'shooting back as it goes');
  place(g.heroes[AMBER + COG], forge.x + 50, forge.y + 50);
  assert.ok(heading(botInput(g, forge.i), forge, rival) > 0.9, 'with company: it closes to firing range instead');
});

// ---------------------------------------------------------------- the Core and Eclipses

test('with the Core standing by day, the Dart and the Anvil go and hold it; the medic follows once one is there; Cog and Forge stay home', () => {
  const g = quiet();
  g.wave = 1;
  const core = (g.core = { x: S.ARENA.x, y: S.ARENA.y, team: -1, prog: 0 });
  const towards = (k) => heading(botInput(g, AMBER + k), g.heroes[AMBER + k], core);
  assert.ok(towards(DART) > 0.95 && towards(ANVIL) > 0.95, `Dart ${towards(DART)}, Anvil ${towards(ANVIL)}`);
  for (const k of [PATCH, COG, FORGE]) {
    const withCore = botInput(g, AMBER + k);
    g.core = null;
    assert.deepEqual(withCore, botInput(g, AMBER + k), `${g.heroes[AMBER + k].kind} does just what it would with no Core`);
    g.core = core;
  }
  place(g.heroes[AMBER + ANVIL], core.x + 150, core.y);
  assert.ok(towards(PATCH) > 0.95, 'the medic goes once a teammate is nearly there');

  const dart = place(g.heroes[AMBER + DART], core.x + 20, core.y), anvil = place(g.heroes[AMBER + ANVIL], core.x - 20, core.y);
  const there = [botInput(g, dart.i), botInput(g, anvil.i)];
  assert.deepEqual(there.map((i) => [i.mx, i.my]), [[0, 0], [0, 0]], 'in the Core, they stand');
  const rival = place(g.heroes[AZURE + DART], core.x + 200, core.y);
  const holds = botInput(g, anvil.i), kites = botInput(g, dart.i);
  assert.ok(holds.fire && Math.abs(holds.aim) < 0.01 && kites.fire, 'both shoot the rival that comes for it');
  assert.ok(kites.mx < -0.9 && holds.mx === 0, 'the Dart fights as it does anywhere and backs off to its range; the Anvil holds the ring');
  place(rival, 300, 300);

  S.spawnEnemy(g, 'breaker', 0, g.teams[0].ember.x + 200, g.teams[0].ember.y);
  place(dart, g.teams[0].ember.x + 600, g.teams[0].ember.y);
  assert.ok(heading(botInput(g, dart.i), dart, core) < 0.5, 'and with its Ember under attack, home comes first');
});

test('a medic steps into a contested Core and stands there when that ties it or wins the lead, and not otherwise', () => {
  const g = quiet();
  g.wave = 1;
  const core = (g.core = { x: S.ARENA.x, y: S.ARENA.y, team: -1, prog: 0 });
  const patch = g.heroes[AMBER + PATCH], rival = place(g.heroes[AZURE + DART], core.x + 60, core.y);
  place(g.heroes[AMBER + ANVIL], core.x - 30, core.y); // one each in the ring: a tie, which drains it
  const from = (dy) => botInput(g, place(patch, core.x, core.y + dy).i);
  assert.ok(heading(from(-250), patch, core) > 0.95, 'from outside it walks in, where it used to stop at its gun\'s range from the rival');
  assert.deepEqual([from(-40).mx, from(-40).my], [0, 0], 'and in the ring it stands, where it used to back away from a rival this close');
  const rim = S.CORE_DEF.radius * 0.85;
  assert.ok(heading(from(-rim - 10), patch, core) > 0.95 && from(-rim + 5).my === 0, 'it stops just inside the rim, as far from the fight as still counts');
  patch.hp = patch.max * 0.5;
  assert.ok(heading(from(-40), patch, rival) < -0.5, 'at half health it does not stand in a contested ring');
  g.core.team = 0;
  assert.deepEqual([from(-40).mx, from(-40).my], [0, 0], 'unless the progress in it is its own team\'s: then it stays on, down to 40%');
  patch.hp = patch.max * 0.38;
  assert.ok(heading(from(-40), patch, rival) < -0.5);
  Object.assign(g.core, { team: -1 });
  patch.hp = patch.max;

  const dart = place(g.heroes[AMBER + DART], core.x - 60, core.y + 30);
  assert.ok(heading(from(-40), patch, rival) < -0.5, 'two teammates there already lead without it: it fights as it does anywhere, and backs off');
  place(dart, 300, 300);
  const more = [place(g.heroes[AZURE + ANVIL], core.x + 80, core.y + 40), place(g.heroes[AZURE + PATCH], core.x + 80, core.y - 40)];
  assert.ok(heading(from(-40), patch, rival) < -0.5, 'one against three: its coming would change nothing, so it does not stand in it');
  more.forEach((h) => place(h, 300, 400 + h.i * 40));

  const cog = place(g.heroes[AMBER + COG], core.x - 300, core.y - 250);
  cog.hp = cog.max * 0.5;
  assert.ok(heading(from(-250), patch, core) > 0.95, 'a teammate who can wait does not keep it out of the ring: it heals from inside');
  cog.hp = cog.max * 0.2;
  assert.ok(heading(from(-250), patch, cog) > 0.95, 'one who is nearly gone does');
  cog.hp = cog.max;

  S.spawnEnemy(g, 'breaker', 0, g.teams[0].ember.x + 200, g.teams[0].ember.y);
  assert.ok(heading(from(-250), patch, core) < 0.5, 'and with its Ember under attack, home comes first');
});

test('the Anvil holds the ring of the Core against a rival within reach, and gives it up when outnumbered alone or hurt', () => {
  const g = quiet();
  g.wave = 1;
  const core = (g.core = { x: S.ARENA.x, y: S.ARENA.y, team: -1, prog: 0 });
  const anvil = place(g.heroes[AMBER + ANVIL], core.x - 20, core.y), rival = place(g.heroes[AZURE + ANVIL], core.x + 40, core.y);
  const input = () => botInput(g, anvil.i);
  assert.deepEqual([input().mx, input().my, input().fire], [0, 0, true], 'in the ring it stands and shoots, where it used to back away from a rival this close');
  place(anvil, core.x - 200, core.y);
  assert.ok(heading(input(), anvil, core) > 0.95, 'and from outside it walks in, where it used to stop at the range of its gun from the rival');
  place(anvil, core.x - 20, core.y);

  const second = place(g.heroes[AZURE + DART], core.x + 60, core.y + 40);
  assert.ok(heading(input(), anvil, rival) < -0.5, 'two of one rival team in the ring and no teammate near: it backs out');
  const mate = place(g.heroes[AMBER + DART], core.x - 150, core.y);
  assert.deepEqual([input().mx, input().my], [0, 0], 'with a teammate near it holds, one against two in the ring');
  place(mate, 300, 300);
  place(second, 300, 340);

  Object.assign(anvil, { shield: 0, hp: anvil.max * 0.7 });
  assert.ok(heading(input(), anvil, S.post(0, ANVIL)) > 0.9, 'its shield broken and a quarter of its health gone, it turns for home');
  Object.assign(anvil, { shield: anvil.shieldMax, hp: anvil.max * 0.45 });
  assert.ok(heading(input(), anvil, S.post(0, ANVIL)) > 0.9, 'as it does under half health');
});

test('a raider with no teammate near does not walk into a Core that two or more of one rival team hold', () => {
  const g = quiet();
  g.wave = 1;
  const core = (g.core = { x: S.ARENA.x, y: S.ARENA.y, team: -1, prog: 0 });
  // Two of Azure on the far side of the ring. The Anvil, just outside the near side, is 242 from them: in its gun's range.
  const pair = [place(g.heroes[AZURE + ANVIL], core.x - 30, core.y + 100), place(g.heroes[AZURE + DART], core.x + 30, core.y + 100)];
  const anvil = place(g.heroes[AMBER + ANVIL], core.x, core.y - 140), gun = S.HEROES.anvil.gun;
  const walks = () => heading(botInput(g, anvil.i), anvil, core);
  assert.ok(gap(anvil, core) > S.CORE_DEF.radius && gap(anvil, pair[0]) < gun.range * 0.8 && gap(anvil, pair[0]) > gun.range * 0.45);
  assert.deepEqual([walks(), botInput(g, anvil.i).fire], [0, true], 'it stands off at its gun\'s range and shoots, as any bot does: nothing holds it to the ring');
  place(anvil, core.x, core.y - 400);
  assert.ok(walks() > 0.95, 'which it comes up to from further off');
  place(anvil, core.x, core.y - 140);
  const mate = place(g.heroes[AMBER + DART], core.x + 200, core.y - 180); // 269 from the Core: near enough to count
  assert.ok(walks() > 0.95, 'with a teammate near the Core it goes in');
  place(mate, 300, 300);
  place(pair[1], 300, 340);
  assert.ok(walks() > 0.95, 'and against one rival it goes in alone');

  place(pair[1], core.x + 30, core.y + 100);
  const dart = place(g.heroes[AMBER + DART], core.x, core.y - 200), poke = botInput(g, dart.i);
  assert.ok(poke.fire && poke.mx === 0 && poke.my === 0, 'a Dart at its range from the pair stands off and shoots, as it always did');
});

test('a bot holding the ring steps out for a power-up beside it, but not for one further off; one on its way to a patient takes neither', () => {
  const g = quiet(), R = S.CORE_DEF.radius;
  g.wave = 1;
  const core = (g.core = { x: S.ARENA.x, y: S.ARENA.y, team: -1, prog: 0 });
  const anvil = place(g.heroes[AMBER + ANVIL], core.x - 20, core.y);
  place(g.heroes[AZURE + ANVIL], core.x + 40, core.y); // a rival in the ring: without the hold, the Anvil would back away from it
  const gem = { id: 9001, kind: 'rush', x: core.x - 20, y: core.y - R - 40, ttl: 10 };
  g.pickups = [gem];
  assert.ok(heading(botInput(g, anvil.i), anvil, gem) > 0.95, '40 outside the ring: worth the step');
  gem.y = core.y - R - 100;
  assert.deepEqual([botInput(g, anvil.i).mx, botInput(g, anvil.i).my], [0, 0], '100 outside: it keeps its place');

  const patch = place(g.heroes[AMBER + PATCH], core.x - 600, core.y), cog = place(g.heroes[AMBER + COG], core.x - 900, core.y);
  cog.hp = cog.max * 0.2; // nearly gone: even a ring it could tip does not keep the medic from it
  g.pickups = [{ ...gem, x: patch.x, y: patch.y - 60 }];
  assert.ok(heading(botInput(g, patch.i), patch, cog) > 0.95, 'a medic with a patient to reach walks past one at its elbow');
});

test('a ping from a player sends the team\'s roaming bots to defend home, to the Core or to raid, and only while it stands', () => {
  const g = quiet(), em = g.teams[0].ember;
  g.wave = 1;
  const call = (kind) => (kind ? (g.teams[0].ping = { kind, ttl: 5 }) : delete g.teams[0].ping);
  const cog = place(g.heroes[AMBER + COG], MID.x, MID.y), forge = place(g.heroes[AMBER + FORGE], MID.x + 40, MID.y);
  const to = (h, p) => heading(botInput(g, h.i), h, p);

  const target = [1, 2].map((k) => g.teams[k].ember).find((e) => to(place(g.heroes[AMBER + DART], MID.x, MID.y + 40), e) > 0.95);
  assert.ok(target, 'the Dart is off to raid one of the two rival Embers');
  assert.ok(to(cog, target) < 0.5 && to(forge, target) < 0.5, 'which the Cog and the Forge leave to it');
  const azure = botInput(g, AZURE + COG);
  call('raid');
  assert.ok(to(cog, target) > 0.95 && to(forge, target) > 0.95, 'called to raid, they go too');
  assert.equal(botInput(g, cog.i).build, null, 'and the Cog builds nothing on the way');
  assert.deepEqual(botInput(g, AZURE + COG), azure, 'a call is its own team\'s only');

  const core = (g.core = { x: S.ARENA.x, y: S.ARENA.y, team: -1, prog: 0 });
  assert.ok(to(cog, target) > 0.95, 'a call to raid stands even with a Core up');
  call('core');
  assert.ok(to(cog, core) > 0.95 && to(forge, core) > 0.95, 'called to the Core, every roaming bot goes');
  g.core = null;
  assert.ok(to(cog, em) > 0.9, 'with no Core standing the call changes nothing: the Cog is off home to build');

  const dart = place(g.heroes[AMBER + DART], target.x, target.y - 500), guard = place(g.heroes[(target === g.teams[1].ember ? 1 : 2) * S.TEAM_SIZE + ANVIL], dart.x + 300, dart.y);
  for (const o of g.heroes) if (o.team === guard.team && o !== guard) place(o, 300, 300); // one rival, not its whole team, which it would back away from
  call(null);
  assert.ok(to(dart, em) < 0.5, 'a Dart raiding far from home, with a rival in sight, stays in the fight');
  call('defend');
  assert.ok(to(dart, S.post(0, DART)) > 0.95 && to(cog, S.post(0, COG)) > 0.95, 'called to defend, it and the Cog make for their posts');
  assert.ok(gap(dart, guard) < 520 && botInput(g, dart.i).fire, 'shooting what is in range as it goes');
  call(null);
  assert.ok(to(dart, em) < 0.5, 'and when the call lapses each goes back to what it was doing');
});

test('on a Volatile night a bot backs away from an AI enemy that is about to burst, unless it is unhurt and the burst is small', () => {
  const g = quiet(), dart = place(g.heroes[AMBER + DART], MID.x, MID.y);
  g.phase = 'night';
  const e = S.spawnEnemy(g, 'skitter', 0, MID.x + 60, MID.y);
  e.hp = 25;
  dart.hp = dart.max - 1;
  const steps = () => heading(botInput(g, dart.i), dart, e);
  const calm = steps();
  g.eclipse = 'volatile';
  assert.ok(steps() < -0.95, `straight away from it: ${steps()}`);
  assert.ok(calm > -0.95, 'which it does not do on another night');
  e.hp = 40;
  assert.equal(steps(), calm, 'nor from one with health to spare');
  e.hp = 25;
  dart.hp = dart.max;
  assert.equal(steps(), calm, 'at full health one small burst is not worth moving for');
  S.spawnEnemy(g, 'skitter', 0, MID.x + 60, MID.y + 20).hp = 25;
  assert.ok(steps() < -0.95, 'two are, and it backs away from the nearer');
});

test('how near death an AI enemy must be before a bot clears out grows with the enemy: a late Breaker long before a Skitter', () => {
  const flees = (wave, type, hp, endless = false) => {
    const g = Object.assign(quiet(), { wave, endless, phase: 'night', eclipse: 'volatile' }), dart = place(g.heroes[AMBER + DART], MID.x, MID.y);
    dart.hp = dart.max - 1; // hurt at all, it can afford no burst
    S.spawnEnemy(g, type, 0, MID.x + 60, MID.y).hp = hp;
    return heading(botInput(g, dart.i), dart, g.enemies[0]) < -0.95;
  };
  // A Breaker has 260 health on night 1 and reaches the retreat cap on night 9. A Skitter crosses the 30 HP retreat floor between nights 8 and 9.
  assert.deepEqual([flees(1, 'breaker', 45), flees(1, 'breaker', 40)], [false, true]);
  assert.deepEqual([flees(9, 'breaker', 130), flees(9, 'breaker', 120)], [false, true], 'on night 9 it leaves a Breaker with 120 left, four times what it used to wait for');
  assert.deepEqual([flees(8, 'skitter', 31), flees(8, 'skitter', 30)], [false, true], 'the floor still holds for small ones');
  assert.deepEqual([flees(9, 'skitter', 34), flees(9, 'skitter', 33)], [false, true], '16% of 210 is 33.6');
  assert.deepEqual([flees(9, 'breaker', 100, true), flees(9, 'breaker', 80, true)], [false, true], 'endless night 9 is as hard as night 5: 16% of 520 is 83.2');
});

test('on a Volatile night a medic at a dying teammate and a Fortified Anvil stay while they can afford it, and a Forge on a repair run keeps a wider berth', () => {
  const night = () => Object.assign(quiet(), { phase: 'night', eclipse: 'volatile' });
  const bomb = (g, x, y) => Object.assign(S.spawnEnemy(g, 'skitter', 0, x, y), { hp: 25 });

  let g = night();
  const patch = place(g.heroes[AMBER + PATCH], MID.x, MID.y), mate = place(g.heroes[AMBER + COG], MID.x - 120, MID.y);
  patch.hp = patch.max - 1;
  const e = bomb(g, MID.x + 60, MID.y);
  mate.hp = mate.max * 0.25;
  assert.ok(heading(botInput(g, patch.i), patch, mate) > 0.95, 'a teammate under 30%: the medic goes on to it past the burst');
  mate.hp = mate.max * 0.5;
  assert.ok(heading(botInput(g, patch.i), patch, e) < -0.95, 'one that can wait: it steps clear first');
  mate.hp = mate.max * 0.25;
  for (const dy of [8, 16, 24, 32]) bomb(g, MID.x + 60, MID.y + dy);
  assert.ok(heading(botInput(g, patch.i), patch, e) < -0.95, 'and five bursts at once would cost it most of its own health: it steps clear');

  g = night();
  const anvil = place(g.heroes[AMBER + ANVIL], MID.x, MID.y);
  anvil.hp = anvil.max - 1;
  bomb(g, MID.x + 60, MID.y);
  const flees = () => heading(botInput(g, anvil.i), anvil, g.enemies[0]) < -0.95;
  assert.ok(flees(), 'an Anvil that is hurt steps clear');
  anvil.fortify = 3;
  assert.ok(!flees(), 'Fortified, it takes a quarter of the burst and stays in the fight');

  g = night();
  const em = g.teams[0].ember, wall = S.addStruct(g, 'wall', 0, em.x / S.CELL + 5, em.y / S.CELL);
  wall.hp = 100;
  bomb(g, wall.x - 160, wall.y); // 90 from the two heroes below: outside a burst's 75, inside a Forge's berth
  const walks = (k) => {
    const h = place(g.heroes[AMBER + k], wall.x - 250, wall.y), was = (g.eclipse = null, botInput(g, h.i));
    g.eclipse = 'volatile';
    return [heading(was, h, wall), heading(botInput(g, h.i), h, wall), was];
  };
  const [before, after] = walks(FORGE);
  assert.ok(before > 0.95 && after < -0.95, `the Forge was walking to the broken Wall (${before}) and now backs off (${after}), unhurt as it is`);
  const cog = walks(COG); // leaves the Cog there on a Volatile night
  assert.deepEqual(botInput(g, AMBER + COG), cog[2], 'a Cog on the same spot is out of reach and carries on as on any night');
});

test('of two hostiles with the same health a bot shoots the nearer, not the one whose team comes first', () => {
  const g = quiet(), dart = place(g.heroes[AMBER + DART], MID.x, MID.y), JADE = 2 * S.TEAM_SIZE;
  const azure = place(g.heroes[AZURE + DART], MID.x + 300, MID.y), jade = place(g.heroes[JADE + DART], MID.x - 200, MID.y);
  assert.ok(Math.abs(Math.abs(botInput(g, dart.i).aim) - Math.PI) < 0.01, 'Jade\'s Dart, to the west: nearer, though Azure\'s comes first in the list');
  place(azure, MID.x + 200, MID.y);
  place(jade, MID.x - 300, MID.y);
  assert.ok(Math.abs(botInput(g, dart.i).aim) < 0.01, 'and Azure\'s when that is the nearer');
  jade.hp -= 1;
  assert.ok(Math.abs(Math.abs(botInput(g, dart.i).aim) - Math.PI) < 0.01, 'health still comes before distance');
});

test('bots dodge an imminent Sovereign blink even when a Skitter is closer', () => {
  const g = quiet(), h = place(g.heroes[ANVIL], MID.x, MID.y);
  S.spawnEnemy(g, 'skitter', 0, h.x - 40, h.y);
  const boss = S.spawnEnemy(g, 'sovereign', 0, h.x + S.ENEMIES.sovereign.blink.r + 20, h.y);
  boss.blink = 1.1;
  assert.ok(botInput(g, h.i).mx > 0);
  boss.blink = 1;
  const action = botInput(g, h.i);
  assert.ok(action.mx < -0.99 && action.fire && action.sprint);
});

test('a hurt Cog sprints back to its post and stops sprinting once there', () => {
  const g = quiet(), h = place(g.heroes[COG], MID.x, MID.y), home = S.post(0, COG);
  h.hp = h.max * 0.3;
  const action = botInput(g, COG);
  assert.ok(action.sprint && heading(action, h, home) > 0.99);
  place(h, home.x, home.y);
  assert.ok(!botInput(g, COG).sprint);
});

test('the Cog blueprint builds and upgrades two Frost Pylons per team', () => {
  for (const k of [0, 1, 2]) {
    const g = quiet(), h = g.heroes[k * S.TEAM_SIZE + COG];
    place(h, S.TEAMS[k].x, S.TEAMS[k].y);
    g.teams[k].scrap = 10000;
    for (let i = 0; i < 300; i++) S.step(g, { [h.i]: botInput(g, h.i) });
    const pylons = g.structs.filter((st) => st.type === 'frost');
    assert.equal(pylons.length, 2);
    assert.ok(pylons.every((st) => st.tier === 2));
    assert.equal(nextPiece(g, h), null);
  }
});

test('raiders skip the Merchant until their team can afford the cheapest offer', () => {
  const g = quiet();
  g.wave = 2;
  g.teams[0].ember.hp -= 100;
  g.shrine = { kind: 'merchant_anvil', x: MID.x, y: MID.y, team: -1, prog: 0 };
  for (const i of [DART, ANVIL]) {
    const h = place(g.heroes[i], MID.x - 200, MID.y);
    g.teams[0].scrap = 24;
    assert.ok(heading(botInput(g, i), h, g.shrine) < 0.99);
    g.teams[0].scrap = 25;
    assert.ok(heading(botInput(g, i), h, g.shrine) > 0.99);
  }
});

test('healthy raiders channel an uncontested shrine but skip it at half Ember health', () => {
  const g = quiet(), em = g.teams[0].ember;
  g.wave = 2;
  g.shrine = { kind: 'blood_altar', x: MID.x, y: MID.y, team: -1, prog: 0 };
  for (const i of [DART, ANVIL]) {
    const h = place(g.heroes[i], MID.x - 200, MID.y);
    assert.ok(heading(botInput(g, i), h, g.shrine) > 0.99);
    em.hp = em.max / 2;
    assert.ok(heading(botInput(g, i), h, g.shrine) < 0.99);
    em.hp = em.max;
  }
  for (let i = 0; i < 300 && g.shrine; i++) S.step(g, { [DART]: botInput(g, DART), [ANVIL]: botInput(g, ANVIL) });
  assert.equal(g.shrine, null);
  assert.equal(g.teams[0].scrap, S.START_SCRAP + S.SHRINE_DEF.scrapReward);
});

test('bots dodge an imminent Sovereign blink from landing reach and Forge Aegis counts Sovereign and Matriarch bursts', () => {
  const g1 = quiet(), h = place(g1.heroes[ANVIL], MID.x, MID.y);
  const sov = S.spawnEnemy(g1, 'sovereign', 0, h.x + 200, h.y);
  sov.blink = 1;
  assert.ok(botInput(g1, h.i).mx < -0.99, 'dodges beyond origin radius when blink landing reaches it');

  // Forge Aegis triggers when a Sovereign or Matriarch burst raises incoming DPS past AEGIS_WORTH.
  for (const [type, inDist, outDist, field] of [['sovereign', 260, 310, 'blink'], ['matriarch', 290, 330, 'brood']]) {
    const g2 = quiet(), forge = place(g2.heroes[AMBER + FORGE], MID.x, MID.y);
    for (const o of g2.heroes) if (o.team === 0 && o.i !== forge.i) o.alive = false;
    forge.ult = 100;
    g2.wave = 10;
    const boss = S.spawnEnemy(g2, type, 0, MID.x + inDist, MID.y);
    boss[field] = 3;
    // With only Forge alive (hpSum=150), threshold is 0.35*150/6=8.75 DPS. Wave 10 Sovereign and Matriarch both exceed it.
    assert.equal(botInput(g2, forge.i).r, true, `${type} burst counts toward Aegis`);
    boss.x = MID.x + outDist;
    assert.equal(botInput(g2, forge.i).r, false, `${type} outside burst reach does not trigger Aegis`);
  }
});

/** A quiet match with some heroes swapped for others (slot: { kind, aspect }), on a map of choice. */
function kit(heroChoices, opts = {}) {
  const g = S.createGame(1, { heroChoices, ...opts });
  g.timer = 1e9;
  g.wrecks = [];
  return g;
}

test('a hurt Cinder keeps retreating under fire even when Patch is already in Mend range', () => {
  for (const aspect of [0, 1]) {
    const g = kit({ [ANVIL]: { kind: 'cinder', aspect } });
    g.phase = 'night';
    const em = g.teams[0].ember;
    const h = place(g.heroes[ANVIL], em.x, em.y + 220);
    place(g.heroes[PATCH], h.x, h.y - 40);
    const foe = S.spawnEnemy(g, 'spitter', 0, h.x, h.y + 185);
    const healthy = botInput(g, h.i);
    assert.ok(healthy.fire && !healthy.mx && !healthy.my, 'holds the firing band while healthy');
    h.hp = h.max * 0.3;
    const retreat = botInput(g, h.i);
    assert.ok(retreat.fire && retreat.sprint && heading(retreat, h, foe) < -0.99, 'backs away while firing');
    foe.y = h.y + S.heroDef(h).gun.range + 10;
    assert.ok(heading(botInput(g, h.i), h, foe) < -0.99, 'a Spitter still has range here');
    foe.y = h.y + S.ENEMIES.spitter.range + 10;
    const safe = botInput(g, h.i);
    assert.ok(!safe.mx && !safe.my, 'stays with Patch once outside Spitter range');
  }
});

test('a Cinder bot walls off a foe in reach and saves Supernova for a burning pack', () => {
  const g = kit({ [AMBER + ANVIL]: { kind: 'cinder' } }), def = S.HEROES.cinder;
  const cinder = place(g.heroes[AMBER + ANVIL], MID.x, MID.y);
  assert.equal(cinder.kind, 'cinder');
  const e = S.spawnEnemy(g, 'breaker', 1, MID.x + def.gun.range - 30, MID.y);
  let input = botInput(g, cinder.i);
  assert.ok(input.fire && input.q && !input.r, 'flames and a Flame Wall for a foe in reach, nothing burning to detonate');
  e.burn = { owner: cinder.i, ttl: 1 };
  assert.ok(!botInput(g, cinder.i).r, 'one burning AI enemy is not worth the nova');
  const pack = [e, S.spawnEnemy(g, 'breaker', 1, e.x, MID.y + 40), S.spawnEnemy(g, 'breaker', 1, e.x, MID.y - 40)];
  for (const o of pack) o.burn = { owner: cinder.i, ttl: 1 };
  assert.ok(botInput(g, cinder.i).r, 'three burning within Supernova\'s reach: detonate them');
  for (const o of pack) o.x = MID.x + def.q.range + 60;
  input = botInput(g, cinder.i);
  assert.ok(!input.q && input.r, 'past the wall\'s reach but still burning inside the nova\'s');
  for (const o of pack) o.x = MID.x + def.r.r + 40;
  assert.ok(!botInput(g, cinder.i).r, 'and not once they are out of reach');
  const rival = place(g.heroes[AZURE + DART], MID.x + 200, MID.y);
  rival.burn = { owner: cinder.i, ttl: 1 };
  assert.ok(botInput(g, cinder.i).r, 'a burning rival hero is worth it alone');
});

test('a bot steps sideways out of a rival Prism\'s marked Orbital Beam lane, and ignores its own team\'s', () => {
  const g = kit({ [AZURE + DART]: { kind: 'prism' }, [AMBER + DART]: { kind: 'prism' } });
  const medic = place(g.heroes[AMBER + PATCH], MID.x, MID.y);
  const prism = place(g.heroes[AZURE + DART], MID.x - 300, MID.y);
  g.zones = [{ kind: 'orbital', owner: prism.i, team: prism.team, x: prism.x, y: prism.y + 10, aim: 0, ttl: 0.5 }];
  let input = botInput(g, medic.i);
  assert.ok(Math.abs(input.my) > 0.99 && input.my < 0, 'out of the lane, on the side it already leans to: ' + JSON.stringify(input));
  assert.ok(input.sprint, 'at a sprint');
  const mate = g.heroes[AMBER + DART];
  g.zones = [{ kind: 'orbital', owner: mate.i, team: mate.team, x: MID.x - 300, y: MID.y + 10, aim: 0, ttl: 0.5 }];
  input = botInput(g, medic.i);
  assert.ok(!(Math.abs(input.my) > 0.99 && input.my < 0 && input.sprint), 'a teammate\'s beam cannot hurt it');
  g.zones = [{ kind: 'orbital', owner: prism.i, team: prism.team, x: prism.x, y: prism.y + 200, aim: 0, ttl: 0.5 }];
  input = botInput(g, medic.i);
  assert.ok(!(Math.abs(input.my) > 0.99 && input.my < 0 && input.sprint), 'nor does a lane that misses it');
});

test('a Prism bot blinks away from a foe on top of it and lays its Orbital Beam on what it shoots', () => {
  const g = kit({ [AMBER + DART]: { kind: 'prism' } }), def = S.HEROES.prism;
  const prism = place(g.heroes[AMBER + DART], MID.x, MID.y);
  const e = S.spawnEnemy(g, 'breaker', 1, MID.x + 100, MID.y);
  let input = botInput(g, prism.i);
  assert.ok(input.q && input.mx < -0.99, 'a foe within arm\'s length: Decoy Blink, away from it');
  assert.ok(input.fire && input.r, 'and the beam on its target');
  e.x = MID.x + def.gun.range - 40;
  input = botInput(g, prism.i);
  assert.ok(!input.q && input.fire && input.r, 'at range: no blink, the rail and the beam');
  e.x = MID.x + def.gun.range + 300;
  input = botInput(g, prism.i);
  assert.ok(!input.q && !input.r && !input.fire, 'nothing in reach, nothing spent');
});

test('a Bramble bot sets a Snare Mine for a foe in reach and raises Thorn Dome against a crowd or fire coming its way', () => {
  const g = kit({ [AMBER + PATCH]: { kind: 'bramble' } }), def = S.HEROES.bramble;
  const bramble = place(g.heroes[AMBER + PATCH], MID.x, MID.y);
  S.spawnEnemy(g, 'skitter', 1, MID.x + def.q.range, MID.y);
  let input = botInput(g, bramble.i);
  assert.ok(input.q && !input.r, 'one foe in reach: a mine, no dome');
  for (const dy of [-60, 60]) S.spawnEnemy(g, 'skitter', 1, MID.x + 150, MID.y + dy);
  assert.ok(botInput(g, bramble.i).r, 'three about it: the dome');
  g.enemies.length = 0;
  const shot = { id: 9001, team: 1, owner: AZURE + DART, x: MID.x + 200, y: MID.y, vx: -800, vy: 0, dmg: 5, ttl: 1 };
  g.shots.push(shot);
  input = botInput(g, bramble.i);
  assert.ok(input.r && !input.q, 'a rival shot coming at it: the dome, and no foe for a mine');
  shot.vx = 800;
  assert.ok(!botInput(g, bramble.i).r, 'one flying away is no threat');
});

test('bots play an alternate Aspect by its own numbers', () => {
  const g = kit({ [AMBER + DART]: { kind: 'dart', aspect: 1 }, [AMBER + ANVIL]: { kind: 'anvil', aspect: 1 } });
  const dart = place(g.heroes[AMBER + DART], MID.x, MID.y), plain = S.HEROES.dart.gun.range, reach = S.heroDef(dart).gun.range;
  assert.ok(dart.aspect === 1 && reach > plain, 'the Outrider outranges the Runner');
  S.spawnEnemy(g, 'breaker', 1, MID.x + (plain + reach) / 2, MID.y);
  assert.ok(botInput(g, dart.i).fire, 'it shoots past the Runner\'s reach');
  delete dart.aspect;
  assert.ok(!botInput(g, dart.i).fire, 'which the Runner does not');
  const anvil = g.heroes[AMBER + ANVIL], ram = S.heroDef(anvil);
  assert.ok(anvil.aspect === 1 && ram.q.lunge > S.HEROES.anvil.q.lunge && anvil.max === ram.hp, 'a Battering Ram lunges further, on its own health');
});

test('the new calls: heal brings the medic to the caller, build the Cog to the spot, boss every bot to the boss', () => {
  const g = quiet();
  g.wave = 1;
  const caller = place(g.heroes[AMBER + ANVIL], MID.x, MID.y);
  const patch = place(g.heroes[AMBER + PATCH], MID.x - 600, MID.y), cog = place(g.heroes[AMBER + COG], MID.x, MID.y + 600);
  const to = (h, p) => heading(botInput(g, h.i), h, p);
  g.teams[0].ping = { kind: 'heal', ttl: 5, by: caller.i };
  assert.ok(to(patch, caller) > 0.95, 'called to heal, the medic comes to the caller');
  const spot = { x: MID.x + 300, y: MID.y };
  g.teams[0].ping = { kind: 'build', ttl: 5, by: caller.i, pingPos: spot, ...spot };
  assert.ok(to(cog, spot) > 0.95, 'called to build at a spot, the Cog goes there');
  const boss = S.spawnEnemy(g, 'colossus', 1, MID.x + 500, MID.y + 300);
  g.teams[0].ping = { kind: 'boss', ttl: 5, by: caller.i };
  for (const h of [patch, cog]) assert.ok(to(h, boss) > 0.95, `called to the boss, the ${h.kind} goes`);
  delete g.teams[0].ping;
  assert.ok(to(cog, g.teams[0].ember) > 0.95, 'and without the call the Cog leaves it be and goes home to build');
});

test('bots clear a Caldera vent before it erupts, and a hurt bot on the Spire heals in a grove no rival contests', () => {
  const g = kit({}, { map: 'caldera' });
  const dart = place(g.heroes[AMBER + DART], MID.x, MID.y);
  g.hazards = [{ kind: 'vent', phase: 'telegraph', ventId: 0, x: MID.x + 30, y: MID.y, r: 70 }];
  let input = botInput(g, dart.i);
  assert.ok(input.mx < -0.99 && input.sprint, 'on a waking vent: sprint straight off it');
  g.hazards[0].x = MID.x + 200;
  assert.ok(!botInput(g, dart.i).sprint, 'one well clear changes nothing');

  const s = kit({}, { map: 'spire' }), grove = S.mapTerrain(s).groves[0];
  const cog = place(s.heroes[AMBER + COG], grove.x - 300, grove.y);
  cog.hp = cog.max * 0.2;
  assert.ok(heading(botInput(s, cog.i), cog, grove) > 0.95, 'hurt, it makes for the grove');
  place(s.heroes[AZURE + DART], grove.x, grove.y);
  place(s.heroes[AMBER + ANVIL], grove.x + 20, grove.y);
  assert.ok(heading(botInput(s, cog.i), cog, grove) < 0, 'a contested grove heals nobody: it goes home instead');
  cog.hp = cog.max;
  s.heroes[AZURE + DART].alive = false;
  input = botInput(s, cog.i);
  assert.ok(heading(input, cog, grove) < 0.95, 'and unhurt it has no call to go');
});

test('Cinder drafts for close-range survival while Prism intercepts the convoy and both answer a raid call', () => {
  const g = kit({ [ANVIL]: { kind: 'cinder' }, [DART]: { kind: 'prism' } });
  g.wave = 3;
  const cinder = g.heroes[ANVIL], prism = g.heroes[DART];
  cinder.draft = { choices: ['rapidbolt', 'thorns', 'capacitor'], rerolls: 1 };
  assert.equal(botInput(g, cinder.i).pick, 1);
  assert.equal(botInput(g, cinder.i).mx, 0);
  assert.equal(botInput(g, prism.i).mx, 0);
  g.convoy = { x: prism.x + 750, y: prism.y, ttl: 25 };
  assert.ok(heading(botInput(g, prism.i), prism, g.convoy) > 0.99);
  place(cinder, prism.x, prism.y); // the escort moves to a point just ahead of its marksman
  g.teams[0].ping = { kind: 'raid', by: COG, ttl: 3 };
  for (const h of [cinder, prism]) {
    const input = botInput(g, h.i);
    assert.ok(g.teams.slice(1).some(t => heading(input, h, t.ember) > 0.99));
  }
});

test('raiders run down a passing convoy and shoot its cargo', () => {
  const g = quiet();
  g.wave = 3;
  const dart = place(g.heroes[AMBER + DART], MID.x, MID.y);
  g.convoy = { id: 9001, x: MID.x + 700, y: MID.y, age: 0, hp: 720, max: 720, ttl: 30 };
  assert.ok(heading(botInput(g, dart.i), dart, g.convoy) > 0.95, 'a raider makes for the convoy');
  g.convoy.x = MID.x + 400;
  const input = botInput(g, dart.i);
  assert.ok(input.fire && Math.abs(input.aim) < 0.01, 'and shoots the cargo once it is in reach');
  assert.deepEqual([input.mx, input.my], [0, 0], 'from the edge of its range');
  const cog = place(g.heroes[AMBER + COG], MID.x, MID.y + 40);
  assert.ok(heading(botInput(g, cog.i), cog, g.convoy) < 0.5, 'a Cog with a base to build leaves the convoy to the raiders');
});

test('bots shoot Hexers and Sappers ahead of a weaker Breaker, and step clear of a Sapper\'s fuse', () => {
  const g = quiet(), dart = place(g.heroes[AMBER + DART], MID.x, MID.y);
  const breaker = S.spawnEnemy(g, 'breaker', 1, MID.x + 200, MID.y);
  breaker.hp = 80;
  const hexer = S.spawnEnemy(g, 'hexer', 1, MID.x, MID.y + 200);
  assert.ok(hexer.hp > breaker.hp && Math.abs(botInput(g, dart.i).aim - Math.PI / 2) < 0.01, 'the Hexer, healthier though it is');
  g.enemies.splice(g.enemies.indexOf(hexer), 1);
  const sapper = S.spawnEnemy(g, 'sapper', 1, MID.x, MID.y - 250);
  assert.ok(Math.abs(botInput(g, dart.i).aim + Math.PI / 2) < 0.01, 'the Sapper, before it reaches anyone');
  place(sapper, MID.x + 60, MID.y);
  const input = botInput(g, dart.i);
  assert.ok(input.mx < -0.99 && input.sprint, 'and away from one about to blow');
});

test('bot difficulty: Casual aims loosely, holds fire at times and saves Scrap; Veteran leads a moving target; Standard aims straight', () => {
  const g = quiet(), dart = place(g.heroes[AMBER + DART], MID.x, MID.y);
  const e = S.spawnEnemy(g, 'breaker', 1, MID.x + 300, MID.y + 100);
  const straight = Math.atan2(e.y - dart.y, e.x - dart.x);
  assert.equal(botInput(g, dart.i).aim, straight, 'the default is Standard');
  assert.equal(botInput(g, dart.i, true, 'standard').aim, straight);
  const vet = botInput(g, dart.i, true, 'veteran');
  assert.ok(vet.fire && Math.abs(vet.aim - straight) > 1e-3 && Math.abs(vet.aim - straight) < 0.4, 'a Veteran aims ahead of it');
  let held = 0, off = 0;
  for (let k = 0; k < 40; k++) {
    g.t = k * 0.05;
    const casual = botInput(g, dart.i, true, 'casual');
    if (!casual.fire) held++;
    if (Math.abs(casual.aim - straight) > 1e-3) off++;
  }
  assert.ok(held > 0 && held < 40 && off > 0, `a Casual bot holds fire ${held} of 40 times and aims off ${off}`);
  g.botDifficulty = 'veteran';
  assert.deepEqual(botInput(g, dart.i), botInput(g, dart.i, true, 'veteran'), 'the match\'s own setting is the default');
  assert.equal(botInput(g, dart.i, true, 'nonsense').aim, botInput(g, dart.i, true, 'standard').aim, 'an unknown tier plays as Standard');

  const h = quiet(), em = h.teams[0].ember, cog = place(h.heroes[AMBER + COG], em.x, em.y);
  const piece = nextPiece(h, cog);
  h.teams[0].scrap = S.buildCost('cog', piece.type, cog) + 2;
  assert.ok(botInput(h, cog.i, true, 'standard').build, 'with just enough Scrap a Standard Cog builds');
  assert.equal(botInput(h, cog.i, true, 'casual').build, null, 'a Casual one keeps a little back');
});

test('in Phantom Fog a visible Spitter cannot pin short-range defenders just beyond half their gun range', () => {
  const jade = 2 * S.TEAM_SIZE;
  const g = S.createGame(712, { map: 'ruin', heroChoices: { [jade + ANVIL]: { kind: 'cinder' } } });
  g.phase = 'night';
  g.eclipse = 'phantom_fog';
  const cinder = place(g.heroes[jade + ANVIL], 895, 2124);
  const patch = place(g.heroes[jade + PATCH], 890, 2245);
  const spitter = S.spawnEnemy(g, 'spitter', 2, 980, 2026);
  for (const h of [cinder, patch]) {
    assert.ok(gap(h, spitter) > S.heroDef(h).gun.range / 2);
    assert.equal(botInput(g, h.i).fire, true);
  }
  place(spitter, patch.x, patch.y - 280);
  assert.equal(botInput(g, patch.i).fire, false, 'beyond the fog sight limit');
});

test('bot-only play stays deterministic with the new heroes, Aspects, maps and Eclipses', () => {
  const heroChoices = { 0: { kind: 'cinder' }, 1: { kind: 'prism', aspect: 1 }, 7: { kind: 'bramble' }, 11: { kind: 'dart', aspect: 1 }, 12: { kind: 'cinder', aspect: 1 } };
  for (const [map, eclipse] of [['caldera', 'twin_moon'], ['spire', 'phantom_fog'], ['ruin', 'solar_flare']]) {
    const run = () => {
      const g = Object.assign(S.createGame(5, { map, heroChoices }), { onlyEclipse: eclipse, wave: 2, timer: 1 });
      let seen = null;
      play(g, 15, { each: () => void (seen ??= g.eclipse) });
      assertSane(g);
      return [seen, JSON.stringify(g)];
    };
    const [a, b] = [run(), run()];
    assert.equal(a[0], eclipse, `${map}: the night falls under ${eclipse}`);
    assert.equal(a[1], b[1], `${map} under ${eclipse} replays exactly`);
  }
});

// ---------------------------------------------------------------- the Thaw

test('Thaw: every hero ranks its Relics, and Loom, Vesper and Kestrel draft by role', () => {
  const g = kit({ [AMBER + ANVIL]: { kind: 'loom' }, [AMBER + DART]: { kind: 'vesper' }, [AMBER + PATCH]: { kind: 'kestrel' } });
  const pick = (slot, ...choices) => {
    g.heroes[slot].draft = { choices, rerolls: 1 };
    return choices[botInput(g, slot).pick];
  };
  assert.equal(pick(AMBER + ANVIL, 'thorns', 'echo_chime', 'pierce'), 'echo_chime', 'Loom wants its Surge back sooner');
  assert.equal(pick(AMBER + DART, 'hollowpoint', 'graft_sap', 'thorns'), 'graft_sap', 'Vesper stands by what its team built');
  assert.equal(pick(AMBER + PATCH, 'pierce', 'hearth_compass', 'thorns'), 'hearth_compass', 'Kestrel lives on its legs');
  assert.equal(pick(AZURE + ANVIL, 'pierce', 'barge_anchor', 'swiftstep'), 'barge_anchor', 'an Anvil holds its ground');
  // Every Thaw Relic has a place of its own on every hero's list, ahead of the cards a hero has no use for.
  for (const h of g.heroes.filter((h) => h.team !== 2)) { // Berserker is on none of these heroes' lists
    for (const id of S.RELIC_IDS.slice(-8)) assert.equal(pick(h.i, 'berserker', id), id, h.kind + ' ' + id);
  }
});

test('Thaw: Loom, Vesper and Kestrel bots spend their kits on what is in front of them', () => {
  const lone = (kind, dx) => {
    const g = kit({ [AMBER + DART]: { kind } }), h = place(g.heroes[AMBER + DART], MID.x, MID.y);
    return { g, h, def: S.heroDef(h), foe: S.spawnEnemy(g, 'breaker', 1, MID.x + dx, MID.y) };
  };
  const loom = lone('loom', 200);
  let input = botInput(loom.g, loom.h.i);
  assert.ok(input.fire && input.q && !input.r, 'a foe inside the wave: the Surge, and no Well for one');
  for (const dy of [-50, 50, 90]) S.spawnEnemy(loom.g, 'skitter', 1, loom.foe.x, MID.y + dy);
  assert.ok(botInput(loom.g, loom.h.i).r, 'a pack round its target: the Well');
  for (const e of loom.g.enemies) e.x += 150;
  input = botInput(loom.g, loom.h.i);
  assert.ok(!input.q && input.fire, 'past the wave it keeps to the lance');

  const vesper = lone('vesper', S.HEROES.vesper.gun.range - 30);
  input = botInput(vesper.g, vesper.h.i);
  assert.ok(input.q && !input.r, 'a foe in gun range: a Rootling, and no Canopy for one');
  for (const k of [ANVIL, PATCH]) Object.assign(place(vesper.g.heroes[AMBER + k], MID.x + 40, MID.y + 40 * k), { hp: 20 });
  assert.ok(botInput(vesper.g, vesper.h.i).r, 'two hurt teammates in its reach: the Canopy');

  const kestrel = lone('kestrel', 300);
  assert.ok(!botInput(kestrel.g, kestrel.h.i).q, 'a healthy target: no hook, which would land it beside its mark');
  kestrel.foe.hp = kestrel.def.q.dmg;
  input = botInput(kestrel.g, kestrel.h.i);
  assert.ok(input.q && !input.r, 'a lone target the hook and a volley will kill: finish it');
  kestrel.h.hp = kestrel.h.max * 0.5;
  assert.ok(!botInput(kestrel.g, kestrel.h.i).q, 'not when hurt');
  kestrel.h.hp = kestrel.h.max;
  for (const dy of [-60, 60]) S.spawnEnemy(kestrel.g, 'skitter', 1, kestrel.foe.x, MID.y + dy);
  input = botInput(kestrel.g, kestrel.h.i);
  assert.ok(!input.q && input.r, 'a pack: the Salvo, and no hook into the middle of it');
  kestrel.g.enemies.length = 0;
  S.spawnEnemy(kestrel.g, 'colossus', 1, MID.x + 300, MID.y);
  assert.ok(!botInput(kestrel.g, kestrel.h.i).q, 'and never onto a boss');
  const cog = kit({});
  place(cog.heroes[AMBER + COG], MID.x, MID.y);
  S.spawnEnemy(cog, 'breaker', 1, MID.x + 200, MID.y);
  assert.ok(botInput(cog, AMBER + COG).q, 'the Cog still sets its Sentry');
});

test('Thaw: bots get out from under the Shroud, a crane, a rival Salvo and the Hollow Star beam', () => {
  const g = quiet(), dart = place(g.heroes[AMBER + DART], MID.x, MID.y);
  const flees = () => {
    const input = botInput(g, dart.i);
    return input.mx < -0.99 && input.sprint;
  };
  g.zones = [{ kind: 'shroud_meteor', team: -1, x: MID.x + 30, y: MID.y, r: 95, ttl: 1 }];
  assert.ok(flees(), 'a piece of the Shroud marked on the ground over it');
  g.zones[0].x = MID.x + 300;
  assert.ok(!flees(), 'not one that falls well clear');
  g.zones = [{ kind: 'salvo', team: 1, owner: AZURE + DART, x: MID.x + 30, y: MID.y, r: 95, ttl: 0.5 }];
  assert.ok(flees(), 'a rival Kestrel shell');
  g.zones[0].team = 0;
  assert.ok(!flees(), 'not its own team\'s');
  g.zones = undefined;
  g.hazards = [{ kind: 'crane', phase: 'telegraph', padId: 0, x: MID.x + 30, y: MID.y, r: 80 }];
  assert.ok(flees(), 'a crane pad with a load coming');
  g.hazards = undefined;
  const star = S.spawnEnemy(g, 'hollow_star', 1, MID.x + 250, MID.y);
  assert.ok(!botInput(g, dart.i).sprint, 'the Hollow Star with no beam');
  star.beam = { aim: Math.PI - 0.1, age: 0.2, start: Math.PI - 0.1 };
  const input = botInput(g, dart.i);
  assert.ok(input.sprint && Math.abs(input.my) > 0.99, 'its beam coming round: sideways, behind the sweep');
});

test('Thaw: bots shoot a Cinder-Spire, a Mire-Dragger and an Obelisk first, and an Aegis-Husk from its unplated side', () => {
  const g = quiet(), dart = place(g.heroes[AMBER + DART], MID.x, MID.y), range = S.heroDef(dart).gun.range;
  const aimsAt = (o) => Math.abs(Math.atan2(Math.sin(botInput(g, dart.i).aim - Math.atan2(o.y - dart.y, o.x - dart.x)), 1)) < 0.01;
  const breaker = S.spawnEnemy(g, 'breaker', 1, MID.x + 200, MID.y);
  breaker.hp = 80;
  for (const type of ['obelisk_bearer', 'tetherer']) {
    const urgent = S.spawnEnemy(g, type, 1, MID.x, MID.y + 200);
    assert.ok(urgent.hp > breaker.hp && aimsAt(urgent), type + ', healthier though it is');
    g.enemies.splice(g.enemies.indexOf(urgent), 1);
  }
  const husk = Object.assign(S.spawnEnemy(g, 'warden_husk', 1, MID.x - 200, MID.y), { hp: 60, aim: 0 });
  assert.ok(aimsAt(breaker), 'a Husk that faces it turns most of a shot: the Breaker first');
  husk.aim = Math.PI;
  assert.ok(aimsAt(husk), 'the same Husk seen from behind is the weaker of the two');
  breaker.x = MID.x + range * 0.6;
  husk.x = MID.x - range * 0.6;
  g.zones = [{ kind: 'obelisk', team: -1, x: MID.x, y: MID.y - range + 40, r: 160, hp: 90, max: 90, ttl: 10 }];
  assert.ok(aimsAt(g.zones[0]) && botInput(g, dart.i).fire, 'an Obelisk in range comes down first');
  breaker.x = MID.x + range * 0.3;
  assert.ok(aimsAt(breaker), 'unless something is already on top of it');
});

test('Thaw: a full bot match on the Provident Deck with its heroes and third Aspects stays sane', (t) => {
  const heroChoices = { 0: { kind: 'loom' }, 1: { kind: 'kestrel' }, 2: { kind: 'vesper' }, 3: { kind: 'cog', aspect: 2 }, 4: { kind: 'forge', aspect: 2 },
    5: { kind: 'anvil', aspect: 2 }, 6: { kind: 'dart', aspect: 2 }, 7: { kind: 'patch', aspect: 2 }, 10: { kind: 'kestrel', aspect: 1 }, 11: { kind: 'loom', aspect: 1 }, 12: { kind: 'vesper', aspect: 1 } };
  const g = S.createGame(4, { map: 'barge', heroChoices });
  let biggest = 0;
  const zones = new Set(), walkers = new Set();
  play(g, 40 * 60, {
    until: (g) => g.phase === 'over',
    each: (g, n) => {
      if (n % 20 === 0) {
        assertSane(g);
        for (const z of g.zones ?? []) zones.add(z.kind);
        for (const e of g.enemies) walkers.add(e.type);
      }
      if (n % 600 === 0) biggest = Math.max(biggest, S.snapshot(g).length);
    },
  });
  assertSane(g);
  assert.equal(g.phase, 'over');
  for (const kind of ['rootling', 'breakwater', 'salvo', 'maelstrom', 'canopy']) assert.ok(zones.has(kind), kind + ' among ' + [...zones]);
  assert.ok(walkers.has('warden_husk'), [...walkers].join());
  assert.ok(g.heroes.every((h) => h.stats.dmg > 0), 'every hero fought');
  t.diagnostic(`wave ${g.wave} after ${(g.t / 60).toFixed(1)} min; biggest snapshot ${(biggest / 1024).toFixed(1)} KB; zones ${[...zones].join(' ')}`);
});

test('Thaw: bot-only play stays sane and deterministic on its maps, under its Eclipses, and after a trip through JSON', () => {
  const heroChoices = { 0: { kind: 'loom' }, 1: { kind: 'kestrel', aspect: 1 }, 2: { kind: 'patch', aspect: 2 }, 6: { kind: 'vesper' }, 8: { kind: 'cog', aspect: 2 },
    10: { kind: 'anvil', aspect: 2 }, 11: { kind: 'dart', aspect: 2 }, 12: { kind: 'vesper', aspect: 1 }, 14: { kind: 'forge', aspect: 2 } };
  const walkers = new Set();
  for (const [map, eclipse] of [['marches', 'tide_surge'], ['barge', 'shroud_fall'], ['hearthvein', 'shroud_fall']]) {
    const run = () => {
      const g = Object.assign(S.createGame(5, { map, heroChoices }), { onlyEclipse: eclipse, wave: 5, timer: 1 });
      let seen = null;
      play(g, 30, { each: (g, n) => {
        seen ??= g.eclipse;
        if (n % 30 === 0) assertSane(g);
        for (const e of g.enemies) walkers.add(e.type);
      } });
      return [seen, g];
    };
    const [a, b] = [run(), run()];
    assert.equal(a[0], eclipse, `${map}: the night falls under ${eclipse}`);
    assert.equal(JSON.stringify(a[1]), JSON.stringify(b[1]), `${map} under ${eclipse} replays exactly`);
    const back = S.reshape(JSON.parse(JSON.stringify(a[1])));
    play(a[1], 5);
    play(back, 5);
    assertSane(back);
    assert.equal(JSON.stringify(back), JSON.stringify(a[1]), `${map}: a state back from JSON plays on the same`);
  }
  for (const id of ['warden_husk', 'obelisk_bearer', 'tetherer']) assert.ok(walkers.has(id), id + ' walked');
});

test('two Cog bots beside a human leave the reserve alone', () => {
  const g = S.createGame(1, { heroChoices: { 0: { kind: 'cog' } } });
  g.teams[0].scrap = RESERVE + 30;
  for (let n = 0; n < 8; n++) S.step(g, [0, COG].map((i) => [i, botInput(g, i, true, RESERVE)]).reduce((all, [i, input]) => ({ ...all, [i]: input }), {}), DT);
  assert.equal(g.teams[0].scrap, RESERVE);
  assert.deepEqual(g.structs.map((st) => [st.type, st.tier]), [['turret', undefined]], 'one Turret, and no second order on its cell');
});

test('called to raid a bare Ember, a bot with a short gun walks up until it can hit it', () => {
  for (const kind of ['cog', 'forge', 'cinder', 'bramble', 'loom', 'anvil']) {
    const g = S.createGame(1, { heroChoices: { [DART]: { kind } } }), h = g.heroes[DART], em = g.teams[1].ember;
    for (const o of g.heroes) if (o !== h) place(o, o.team ? 300 : 340, 300);
    place(h, em.x - 600, em.y);
    g.wrecks = [];
    for (let n = 0; n < 60 * 7; n++) {
      if (n % 60 === 0) g.teams[0].ping = { kind: 'raid', ttl: 8, by: PATCH };
      S.step(g, { [DART]: botInput(g, DART) }, DT);
    }
    assert.ok(em.hp < em.max, `${kind} stands at ${Math.round(gap(h, em))}`);
  }
});

test('a Kestrel bot shoots a rival in brush as far off as High Ground shows it', () => {
  const g = S.createGame(1, { map: 'spire', heroChoices: { [DART]: { kind: 'kestrel' } } }), h = g.heroes[DART], foe = g.heroes[AZURE + DART];
  const brush = S.mapTerrain(g).brush[0];
  for (const o of g.heroes) if (o !== h && o !== foe) place(o, 300, 300);
  place(foe, brush.x, brush.y);
  place(h, brush.x - 140, brush.y);
  assert.ok(S.visible(g, h, foe, 470) && botInput(g, DART).fire);
  h.kind = 'dart';
  assert.ok(!S.visible(g, h, foe, 460) && !botInput(g, DART).fire, 'nobody else sees that far in');
});
