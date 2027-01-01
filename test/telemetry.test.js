import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRunTelemetry } from '../public/telemetry.js';
import { createGame, snapshot } from '../public/sim.js';

function state(t, mine = 0, ally = 0, rival = 0) {
  const hero = (team, kind, dmg) => ({ team, kind, alive: true, out: false, stats: { dmg, kills: 0, scrap: 0 } });
  return {
    t, wave: 1, phase: 'night', nextId: 100, fx: [], enemies: [], structs: [],
    heroes: [hero(0, 'anvil', mine), hero(0, 'forge', ally), hero(1, 'forge', rival)],
    teams: [0, 1].map(() => ({ alive: true, scrap: 50, ember: { hp: 100, max: 100 } })),
  };
}

for (const mode of ['endless', 'citadel']) {
  test(mode + ' server snapshots keep opening prep separate and group each night with the next day', () => {
    const run = createRunTelemetry(), game = createGame(1, { [mode]: true });
    let prev = null;
    function feed(t, wave, phase, dmg, scrap, kills) {
      Object.assign(game, { t, wave, phase });
      Object.assign(game.heroes[0].stats, { dmg, kills });
      game.heroes[1].stats.dmg = dmg * 2;
      game.teams[0].scrap = scrap;
      const next = JSON.parse(snapshot(game));
      assert.equal(next[mode], true);
      run.observe(prev, next, 0);
      prev = next;
    }
    feed(0, 0, 'day', 0, 50, 0);
    feed(3, 0, 'day', 0, 57, 0);
    feed(5, 1, 'night', 30, 40, 2);
    game.teams[0].ember.hp = game.teams[0].ember.max / 2;
    feed(8, 1, 'day', 50, 45, 3);
    feed(9, 2, 'night', 60, 46, 4);
    const result = run.summary();
    assert.deepEqual(result.waves.map((w) => [w.wave, w.duration, w.scrapEarned, w.kills]), [
      [0, 3, 7, 0], [1, 5, 5, 3], [2, 1, 1, 1],
    ]);
    assert.deepEqual(result.waves[1], {
      wave: 1, duration: 5, teamDmg: 150, myDmg: 50, teamDps: 30, myDps: 10,
      scrapEarned: 5, kills: 3, emberHpPct: 0.5, eclipse: null, boss: null,
    });
    assert.equal(result.totalScrapEarned, 13);
    assert.equal(result.totalMyDmg, 60);
    assert.equal(result.totalTeamDmg, 180);
    assert.equal(result.wavesSurvived, 2);
  });
}

test('zero duration, invalid clocks, counter decreases and Ember bounds stay safe', () => {
  const run = createRunTelemetry(), a = state(0), b = state(0, 10, 5), c = state(0, 4);
  b.teams[0].ember.hp = 120;
  run.observe(a, b, 0);
  assert.equal(run.summary().waves[0].emberHpPct, 1);
  c.teams[0].ember.max = 0;
  run.observe(b, c, 0);
  run.observe(c, state(Infinity, 100), 0);
  const row = run.summary().waves[0];
  assert.equal(row.duration, 0);
  assert.equal(row.myDps, 10);
  assert.equal(row.teamDps, 15);
  assert.equal(row.emberHpPct, 0);
});

test('five-second peaks include the exact boundary, age out older hits and persist across waves', () => {
  const run = createRunTelemetry();
  const a = state(0), b = state(1, 50), c = state(6, 75, 25), d = state(6.01, 85, 150);
  c.wave = d.wave = 2;
  run.observe(a, b, 0);
  assert.equal(run.summary().myPeakDps, 10);
  run.observe(b, c, 0);
  assert.equal(run.summary().myPeakDps, 15);
  assert.equal(run.summary().teamPeakDps, 20);
  run.observe(c, d, 0);
  assert.equal(run.summary().myPeakDps, 15);
  assert.equal(run.summary().teamPeakDps, 37);
});

test('only fresh personal abilities or team arcs move damage out of gun credit', () => {
  const run = createRunTelemetry();
  let prev = state(0);
  for (const [i, fx] of [
    { id: 99, kind: 'ring', owner: 0 }, { id: 100, kind: 'ult', owner: 1 },
    { id: 100, kind: 'arc', team: 1 }, { id: 101, kind: 'power', owner: 0 },
    { id: 100, kind: 'ring', owner: 0 }, { id: 100, kind: 'ult', owner: 0 },
    { id: 100, kind: 'fix', owner: 0 }, { id: 101, kind: 'arc', team: 0 },
  ].entries()) {
    const next = state(i + 1, 10 * (i + 1), i + 1, 100);
    next.fx = [fx, fx];
    run.observe(prev, next, 0);
    assert.equal(run.summary().sources.myAbilities, Math.max(0, i - 3) * 10);
    prev = next;
  }
  assert.deepEqual(run.summary().sources, { myGun: 40, myAbilities: 40, teammates: 8, structures: 0 });
});

test('defenses share only the residual shield and HP loss near them after all hero credit', () => {
  const enemy = (id, x, hp) => ({ id, x, y: 0, hp });
  for (const type of ['turret', 'spikes', 'frost', 'arc_beacon']) {
    const run = createRunTelemetry(), a = state(0), b = state(2, 10, 5, 25);
    a.enemies = [{ ...enemy(1, 320, 100), shield: 20 }, enemy(2, 1000, 100), enemy(3, 0, 100)];
    b.enemies = [enemy(2, 1000, 60), enemy(1, 320, 60), enemy(4, 0, 20)];
    const defense = { type, x: 0, y: 0, hp: 10, team: 0 };
    b.structs = [defense, defense, ...[{ team: 1 }, { hp: 0 }, { wait: 1 }, { type: 'wall' }]
      .map((change) => ({ ...defense, x: 1000, ...change }))];
    run.observe(a, b, 0);
    // 100 observed loss, 40 already credited, 60% in range of our defenses.
    const result = run.summary();
    assert.deepEqual(result.sources, { myGun: 10, myAbilities: 0, structures: 36, teammates: 5 });
    assert.equal(result.totalTeamDmg, 51);
    assert.equal(result.waves[0].teamDps, 25.5);
    assert.equal(result.teamPeakDps, 51 / 5);
    const c = state(3, 110, 5, 25);
    c.structs = b.structs;
    c.enemies = [enemy(1, 320, 30), enemy(2, 1000, 30)];
    run.observe(b, c, 0);
    assert.equal(run.summary().sources.structures, 36);
  }
});

test('decimal hero damage leaves no phantom structure credit', () => {
  const run = createRunTelemetry(), a = state(0), b = state(1, 0.1);
  a.enemies = [{ id: 1, x: 0, y: 0, hp: 1.1 }];
  b.enemies = [{ ...a.enemies[0], hp: 1 }];
  b.structs = [{ type: 'turret', hp: 100, team: 0, x: 0, y: 0 }];
  run.observe(a, b, 0);
  assert.equal(run.summary().sources.structures, 0);
});

test('Scrap spent between two snapshots does not hide what the squad gathered', () => {
  const run = createRunTelemetry(), a = state(0), b = state(1);
  b.heroes[1].stats.scrap = 30;
  b.teams[0].scrap = a.teams[0].scrap + 30 - 20;
  run.observe(a, b, 0);
  assert.equal(run.summary().totalScrapEarned, 30);
});

test('missing team Scrap falls back to positive squad gains only', () => {
  const run = createRunTelemetry(), a = state(0), b = state(1);
  delete b.teams[0].scrap;
  b.heroes[0].stats.scrap = 5;
  b.heroes[1].stats.scrap = 10;
  b.heroes[2].stats.scrap = 100;
  run.observe(a, b, 0);
  assert.equal(run.summary().totalScrapEarned, 15);
});

test('squad shares include respawns and exclude rivals, with zero shares before any damage', () => {
  const run = createRunTelemetry(), a = state(0), b = state(1, 75, 25, 500);
  run.observe(null, a, 0);
  assert.deepEqual(run.summary().squadDamage.map((h) => h.pct), [0, 0]);
  b.heroes[1].alive = false;
  run.observe(a, b, 0);
  assert.deepEqual(run.summary().squadDamage, [
    { kind: 'anvil', dmg: 75, pct: 75 }, { kind: 'forge', dmg: 25, pct: 25 },
  ]);
});

test('a living boss and eclipse remain on their wave after dawn', () => {
  const run = createRunTelemetry(), types = ['colossus', 'matriarch', 'sovereign'];
  let prev = null;
  for (const [i, type] of types.entries()) {
    const wave = (i + 1) * 5;
    const night = { ...state(wave), wave, eclipse: 'ash_storm', enemies: [{ type: 'sovereign', hp: 0 }, { type, hp: 1 }] };
    const dawn = { ...state(wave + 1), wave, phase: 'day', eclipse: null };
    run.observe(prev, night, 0);
    run.observe(night, dawn, 0);
    prev = dawn;
  }
  assert.deepEqual(run.summary().waves.map((w) => [w.boss, w.eclipse]), types.map((type) => [type, 'ash_storm']));
});

test('reconnection preserves history without counting a gap or replaying a pair', () => {
  const run = createRunTelemetry(), a = state(0), b = state(1, 10), c = state(20, 500), d = state(21, 515);
  run.observe(a, b, 0);
  run.observe(null, c, 0);
  run.observe(c, d, 0);
  run.observe(c, d, 0);
  const result = run.summary();
  assert.equal(result.totalMyDmg, 25);
  assert.equal(result.waves[0].duration, 2);
  assert.equal(result.myPeakDps, 3);
});

test('slot change and clock rewind establish new baselines without cross-run damage', () => {
  const run = createRunTelemetry(), a = state(2, 10), b = state(3, 60, 10), c = state(4, 80, 90);
  run.observe(a, b, 0);
  run.observe(b, c, 1);
  assert.equal(run.summary().totalTeamDmg, 0);
  const d = state(5, 80, 100);
  run.observe(c, d, 1);
  assert.equal(run.summary().totalMyDmg, 10);
  assert.equal(run.summary().teamPeakDps, 2);
  run.observe(d, { ...state(0, 150, 200), wave: 0 }, 1);
  assert.equal(run.summary().totalMyDmg, 0);
  assert.equal(run.summary().teamPeakDps, 0);
  assert.deepEqual(run.summary().waves.map((w) => w.wave), [0]);
});

test('elimination keeps the final squad scoreboard and stops counting spectator waves', () => {
  const run = createRunTelemetry(), a = state(0), b = state(1, 20, 30);
  b.teams[0].alive = false;
  b.teams[0].ember.hp = 0;
  b.heroes[0].out = b.heroes[1].out = true;
  run.observe(a, b, 0);
  const result = run.summary();
  assert.equal(result.waves[0].emberHpPct, 0);
  assert.deepEqual(result.squadDamage.map((h) => h.pct), [40, 60]);
  run.observe(b, { ...b, t: 20, wave: 2, timer: 30 }, 0);
  assert.deepEqual(run.summary(), result);
});

test('the nights held are our own Ember\'s: the night it fell in does not count, nor what the others held after it', () => {
  const run = createRunTelemetry(), at = (t, wave, timer, alive = true) => { const s = state(t); Object.assign(s, { wave, timer }); s.teams[0].alive = alive; return s; };
  let prev = null;
  for (const s of [at(0, 8, 40), at(1, 9, 0), at(2, 9, 0, false), at(3, 10, 30, false)]) { run.observe(prev, s, 0); prev = s; }
  assert.equal(run.summary().nightsHeld, 8);
  const late = createRunTelemetry(); // a page loaded again after the fall
  late.observe(null, at(4, 12, 30, false), 0);
  assert.equal(late.summary().nightsHeld, null, 'on which night it fell is not known');
});

test('summary returns defensive copies and reset clears the entire run including peak samples', () => {
  const run = createRunTelemetry(), empty = run.summary(), a = state(0), b = state(1, 50);
  run.observe(a, b, 0);
  const copy = run.summary();
  copy.waves[0].myDmg = copy.sources.myGun = copy.squadDamage[0].dmg = -1;
  const result = run.summary();
  assert.equal(result.waves[0].myDmg, 50);
  assert.equal(result.sources.myGun, 50);
  assert.equal(result.squadDamage[0].dmg, 50);
  run.reset();
  assert.deepEqual(run.summary(), empty);
  run.observe(b, state(2, 55), 0);
  assert.equal(run.summary().myPeakDps, 1);
});

const stats = (more) => ({ gun: 0, ability: 0, relic: 0, struct: 0, heal: 0, mitigated: 0, ...more });

test('without matchStats the summary says so and its new fields stay empty', () => {
  const run = createRunTelemetry(), a = state(0), b = state(1, 10);
  run.observe(a, b, 0);
  const r = run.summary();
  assert.equal(r.authoritative, false);
  assert.deepEqual(r.teamBreakdown, stats());
  assert.deepEqual([r.mitigated, r.heal, r.relicDmg, r.deaths, r.teamDeaths, r.enemyDeaths], [0, 0, 0, [], 0, 0]);
  assert.deepEqual(r.waveMarkers, [{ wave: 1, t: 1 }]);
});

test('the server\'s matchStats give the exact team breakdown and replace the structure estimate', () => {
  const run = createRunTelemetry(), a = state(0), b = state(2, 10, 5, 25);
  a.matchStats = { teams: [stats({ gun: 100, struct: 40 }), stats({ gun: 999 })], deaths: [] };
  b.matchStats = { teams: [stats({ gun: 115, ability: 20, relic: 7, struct: 52, heal: 30, mitigated: 18 }), stats({ gun: 999 })], deaths: [] };
  // Enemies that would give the estimate 36 near a Turret: the server's 12 wins.
  a.enemies = [{ id: 1, x: 0, y: 0, hp: 100 }];
  b.enemies = [{ id: 1, x: 0, y: 0, hp: 0 }];
  b.structs = [{ type: 'turret', x: 0, y: 0, hp: 10, team: 0 }];
  run.observe(a, b, 0);
  const r = run.summary();
  assert.equal(r.authoritative, true);
  assert.deepEqual(r.teamBreakdown, { gun: 115, ability: 20, relic: 7, struct: 52, heal: 30, mitigated: 18 });
  assert.deepEqual([r.mitigated, r.heal, r.relicDmg], [18, 30, 7]);
  assert.deepEqual(r.sources, { myGun: 10, myAbilities: 0, structures: 12, teammates: 5 });
  assert.equal(r.totalTeamDmg, 27);
  r.teamBreakdown.gun = -1;
  assert.equal(run.summary().teamBreakdown.gun, 115, 'a copy');

  const c = state(3, 10, 5, 25);
  c.matchStats = { teams: [stats({ struct: 50, heal: NaN }), stats()], deaths: [] };
  run.observe(b, c, 0);
  assert.equal(run.summary().sources.structures, 12, 'a counter that went back (a new match) adds nothing');
  assert.equal(run.summary().teamBreakdown.heal, 0, 'and a bad number reads as zero');
});

test('downs are kept once each across snapshots, marked as ours, our team\'s or a rival\'s', () => {
  const run = createRunTelemetry(), a = state(0), b = state(1), c = state(2);
  a.matchStats = { teams: [stats(), stats()], deaths: [[10, 20, 0, 1, 0.5]] };
  b.matchStats = { teams: [stats(), stats()], deaths: [[10, 20, 0, 1, 0.5], [30, 40, 1, 2, 0.9], [5, 5, 0, 0, 1], 'junk', [1, 2]] };
  c.matchStats = { teams: [stats(), stats()], deaths: [[30, 40, 1, 2, 0.9], [5, 5, 0, 0, 1], [7, 7, 0, 0, 2]] }; // the oldest has scrolled off
  run.observe(null, a, 0);
  run.observe(a, b, 0);
  run.observe(b, c, 0);
  const r = run.summary();
  assert.deepEqual(r.deaths, [
    { x: 10, y: 20, team: 0, slot: 1, t: 0.5, ally: true, me: false },
    { x: 30, y: 40, team: 1, slot: 2, t: 0.9, ally: false, me: false },
    { x: 5, y: 5, team: 0, slot: 0, t: 1, ally: true, me: true },
    { x: 7, y: 7, team: 0, slot: 0, t: 2, ally: true, me: true },
  ]);
  assert.deepEqual([r.teamDeaths, r.enemyDeaths], [3, 1]);
  run.reset();
  assert.deepEqual(run.summary().deaths, []);
});

test('wave markers note when each wave was first seen, and the report exports the waves as CSV', () => {
  const run = createRunTelemetry(), a = state(0), b = state(4, 30), c = { ...state(9, 60), wave: 2, eclipse: 'blood_moon, red' };
  a.wave = 0;
  run.observe(null, a, 0);
  run.observe(a, b, 0);
  run.observe(b, c, 0);
  assert.deepEqual(run.summary().waveMarkers, [{ wave: 0, t: 0 }, { wave: 1, t: 4 }, { wave: 2, t: 9 }]);
  const rows = run.csvRows();
  assert.deepEqual(rows[0], ['wave', 'duration', 'teamDmg', 'myDmg', 'teamDps', 'myDps', 'scrapEarned', 'kills', 'emberHpPct', 'eclipse', 'boss']);
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[2].slice(0, 4), [1, 4, 30, 30]);
  const report = run.buildReport();
  assert.equal(report.wavesSurvived, 2);
  const lines = report.csv.split('\n');
  assert.equal(lines.length, 4);
  assert.equal(lines[2], '1,4,30,30,7.5,7.5,0,0,1,,');
  assert.ok(lines[3].endsWith(',"blood_moon, red",'), 'a cell with a comma is quoted');
});

test('every boss in the game is caught on its wave, the newest included', () => {
  const run = createRunTelemetry(), types = ['leviathan', 'void_weaver', 'chorus', 'hollow_star'];
  let prev = null;
  for (const [i, type] of types.entries()) {
    const wave = (i + 4) * 5;
    const night = { ...state(wave), wave, enemies: [{ type, hp: 5 }] };
    run.observe(prev, night, 0);
    prev = night;
  }
  assert.deepEqual(run.summary().waves.map((w) => w.boss), types);
});

test('a real match snapshot carries matchStats the run reads as authoritative', () => {
  const run = createRunTelemetry(), game = createGame(3);
  run.observe(null, JSON.parse(snapshot(game)), 0);
  assert.equal(run.summary().authoritative, true);
  assert.deepEqual(Object.keys(run.summary().teamBreakdown), ['gun', 'ability', 'relic', 'struct', 'heal', 'mitigated']);
});

/** state() with our hero's Relics and downs, and structures; more: anything else of the snapshot. */
function built(t, { relics = [], empowered = [], deaths = 0, structs = [], ...more } = {}) {
  const s = { ...state(t), ...more, structs };
  Object.assign(s.heroes[0], { relics, empowered });
  s.heroes[0].stats.deaths = deaths;
  return s;
}
function watch(run, ...states) {
  let prev = null;
  for (const s of states) { run.observe(prev, s, 0); prev = s; }
}
const marks = (run) => run.summary().milestones.map((m) => [m.kind, m.id, m.t]);

test('milestones: Relics, empowerments, Duos, Trios, first tiers and our downs, each at the snapshot that showed it', () => {
  const run = createRunTelemetry(), tier = (n, team = 0) => ({ team, type: 'wall', tier: n, hp: 1 });
  watch(run,
    built(0), built(10, { relics: ['hollowpoint'], phase: 'day' }),
    built(20, { relics: ['hollowpoint'], structs: [tier(3, 1), tier(undefined)] }), // a rival's tier 3 is not ours
    built(30, { relics: ['hollowpoint', 'arc_coil'], structs: [tier(2)] }), // Stormfire
    built(40, { relics: ['hollowpoint', 'arc_coil'], empowered: ['arc_coil'], structs: [tier(2)], deaths: 1 }),
    built(50, { relics: ['hollowpoint', 'arc_coil', 'overcharge'], empowered: ['arc_coil'], structs: [tier(3)], deaths: 1 }),
    built(60, { relics: ['hollowpoint', 'arc_coil', 'overcharge'], empowered: ['arc_coil'], structs: [], deaths: 1 }),
    built(70, { relics: ['hollowpoint', 'arc_coil', 'overcharge'], empowered: ['arc_coil'], structs: [tier(2)], deaths: 2 })); // only the first Tier 2 counts
  assert.deepEqual(marks(run), [
    ['relic', 'hollowpoint', 10], ['relic', 'arc_coil', 30], ['duo', 'stormfire', 30], ['tier', 2, 30],
    ['empowered', 'arc_coil', 40], ['down', null, 40],
    ['relic', 'overcharge', 50], ['trio', 'pyre', 50], ['tier', 3, 50], ['down', null, 70],
  ]);
  assert.deepEqual(run.summary().milestones[0], { kind: 'relic', id: 'hollowpoint', t: 10, wave: 1, day: true });
  assert.equal(run.summary().seenTo, 70);
  run.reset();
  assert.deepEqual(marks(run), []);
});

test('milestones: what was there when we came, or came while we were away, is not marked', () => {
  const run = createRunTelemetry(), a = built(100, { relics: ['hollowpoint'], deaths: 4, structs: [{ team: 0, tier: 2 }] });
  const b = built(110, { relics: ['hollowpoint', 'arc_coil'], deaths: 6, structs: [{ team: 0, tier: 2 }] });
  const c = built(120, { relics: ['hollowpoint', 'arc_coil', 'pierce'], deaths: 6 });
  run.observe(null, a, 0);
  assert.deepEqual(marks(run), [], 'joined halfway');
  run.observe(null, b, 0); // the line dropped, and a bot played on
  run.observe(b, c, 0);
  assert.deepEqual(marks(run), [['relic', 'pierce', 120]]);
  const stage = built(0, { relics: ['hollowpoint', 'arc_coil', 'pierce'] }); // an Expedition's next stage: the clock starts again
  run.observe(c, stage, 0);
  run.observe(stage, built(5, { relics: ['hollowpoint', 'arc_coil', 'pierce', 'rapidbolt'] }), 0);
  assert.deepEqual(marks(run), [['relic', 'rapidbolt', 5], ['duo', 'gatling', 5]], 'Relics carried in are not milestones');
});

test('milestones: a mission taken back to its checkpoint keeps what came before it, once', () => {
  const run = createRunTelemetry(), at = (t, relics, more) => Object.assign(built(t, { relics, ...more }), { mapSeed: 9 });
  watch(run, at(0, []), at(10, ['pierce']), at(20, ['pierce'], { deaths: 1 }), at(40, ['pierce', 'thorns'], { deaths: 2 }));
  watch(run, at(25, ['pierce'], { deaths: 1 }), at(45, ['pierce', 'thorns'], { deaths: 1 }));
  assert.deepEqual(marks(run), [['relic', 'pierce', 10], ['down', null, 20], ['relic', 'thorns', 45]]);
  run.observe(null, Object.assign(built(5, {}), { mapSeed: 10 }), 0);
  assert.deepEqual(marks(run), [], 'another match');
});

test('milestones: a long match keeps the last twenty downs and counts the rest, and a swapped Relic is marked once', () => {
  const run = createRunTelemetry();
  watch(run, ...Array.from({ length: 501 }, (_, i) => built(i, { deaths: i, relics: i % 2 ? ['pierce'] : [] })));
  const { milestones, earlierDowns } = run.summary(), downs = milestones.filter((m) => m.kind === 'down');
  assert.deepEqual([downs.length, downs[0].t, downs.at(-1).t, earlierDowns], [20, 481, 500, 480]);
  assert.equal(milestones.length, 21);
});

test('milestones: a mission with the first book\'s kit has no Trios', () => {
  for (const [missionId, trios] of [['c01_landfall', 0], ['c16_three_weights', 1]]) {
    const run = createRunTelemetry(), campaign = { missionId, canonLock: true };
    watch(run, built(0, { campaign }), built(1, { campaign, relics: ['hollowpoint', 'arc_coil', 'overcharge'] }));
    assert.equal(run.summary().milestones.filter((m) => m.kind === 'trio').length, trios, missionId);
  }
});
