import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWARDS, computeMatchAwards, gradeHeroPerformance, analyzeWaveEconomy, computeDeathHotspots, buildMatchInsights, zoneOf } from '../public/analytics.js';
import { ALL_HERO_IDS, HEROES, TEAMS, ARENA, HERO_IDS, TEAM_SIZE } from '../public/sim.js';

const stat = (o = {}) => ({ dmg: 0, heal: 0, scrap: 0, kills: 0, pvp: 0, deaths: 0, ...o });

/** A finished 10-minute match: 15 heroes at their Embers, every stat zero unless a test sets it. */
function match(over = {}) {
  const heroes = [];
  for (let t = 0; t < 3; t++) {
    for (let k = 0; k < TEAM_SIZE; k++) {
      heroes.push({ i: t * TEAM_SIZE + k, team: t, kind: HERO_IDS[k], x: TEAMS[t].x + k * 10, y: TEAMS[t].y, hp: 100, max: 100,
        alive: true, relics: [], empowered: [], shotsFired: 0, stats: stat() });
    }
  }
  return {
    t: 600, wave: 6, heroes, structs: [], enemies: [],
    teams: TEAMS.map((T) => ({ alive: true, scrap: 0, ember: { x: T.x, y: T.y, hp: 1000, max: 1000 } })),
    matchStats: { teams: TEAMS.map(() => ({ gun: 0, ability: 0, relic: 0, struct: 0, heal: 0, mitigated: 0 })), deaths: [] },
    ...over,
  };
}
const award = (list, id) => list.find((a) => a.awardId === id);

test('AWARDS: nine distinct, complete definitions', () => {
  const ids = ['siegebreaker', 'guardian_angel', 'scrap_baron', 'boss_slayer', 'fortress_architect', 'clutch_survivor', 'relic_master', 'sharpshooter', 'team_mvp'];
  assert.deepEqual(Object.keys(AWARDS), ids);
  for (const id of ids) {
    const a = AWARDS[id];
    assert.equal(a.id, id);
    for (const key of ['name', 'desc', 'icon', 'tone']) assert.ok(typeof a[key] === 'string' && a[key].length, `${id}.${key}`);
  }
  assert.equal(new Set(ids.map((id) => AWARDS[id].name)).size, 9);
});

test('computeMatchAwards: each award goes to the hero best at it, with the full row', () => {
  const s = match();
  s.heroes[1].stats = stat({ pvp: 4, dmg: 3000 });
  s.heroes[7].stats = stat({ heal: 2500 });
  s.heroes[13].stats = stat({ scrap: 400 });
  s.heroes[11].relics = ['a', 'b', 'c'];
  s.heroes[6].shotsFired = 100;
  s.heroes[6].stats = stat({ dmg: 2400 });
  s.heroes[1].shotsFired = 300;
  const awards = computeMatchAwards(s, { waves: [] });
  const siege = award(awards, 'siegebreaker');
  assert.deepEqual({ slot: siege.slot, team: siege.team, kind: siege.kind, value: siege.value }, { slot: 1, team: 0, kind: 'dart', value: 4 });
  assert.equal(siege.label, '4 rival takedowns');
  for (const key of ['name', 'desc', 'icon', 'tone']) assert.equal(siege[key], AWARDS.siegebreaker[key]);
  assert.equal(award(awards, 'guardian_angel').slot, 7);
  assert.equal(award(awards, 'scrap_baron').slot, 13);
  assert.equal(award(awards, 'relic_master').slot, 11);
  s.heroes[11].relics = ['magnet'];
  assert.equal(award(computeMatchAwards({ ...s, heroes: [s.heroes[11]] }, { waves: [] }), 'relic_master').label, '1 Relic, 0 Duos');
  assert.equal(award(awards, 'sharpshooter').slot, 6); // 24 a shot beats 10
  assert.ok(award(awards, 'team_mvp'));
  assert.equal(award(awards, 'boss_slayer'), undefined, 'no boss night, no Boss Slayer');
});

test('computeMatchAwards: Boss Slayer needs a boss night, Fortress Architect credits the Engineer', () => {
  const s = match();
  s.heroes[5].stats = stat({ dmg: 9000 });
  s.structs = [
    { id: 1, type: 'turret', team: 1, x: 2700, y: 2300, hp: 100, max: 100, tier: 3 },
    { id: 2, type: 'wall', team: 1, x: 2740, y: 2300, hp: 50, max: 100 },
    { id: 3, type: 'wall', team: 2, x: 900, y: 2300, hp: 100, max: 100 },
    { id: 4, type: 'wall', team: 2, x: 900, y: 2340, hp: 100, max: 100, wait: 2 }, // unfinished: no credit
  ];
  const awards = computeMatchAwards(s, { waves: [{ wave: 5, boss: 'colossus' }] });
  assert.equal(award(awards, 'boss_slayer').slot, 5);
  assert.match(award(awards, 'boss_slayer').label, /1 boss night$/);
  const fort = award(awards, 'fortress_architect');
  assert.equal(fort.team, 1);
  assert.equal(fort.kind, 'cog');
  assert.equal(fort.value, 2.7);
});

test('computeMatchAwards: Clutch Survivor only from a standing hero on a standing team', () => {
  const s = match();
  for (const h of s.heroes) h.stats = stat({ deaths: 3 });
  s.heroes[2].stats = stat({ deaths: 0 });
  s.teams[0].alive = false;
  s.teams[0].ember.hp = 0;
  s.heroes[9].stats = stat({ deaths: 1, kills: 5 });
  s.heroes[12].stats = stat({ deaths: 1 });
  s.heroes[12].alive = false;
  assert.equal(award(computeMatchAwards(s, null), 'clutch_survivor').slot, 9);
});

test('computeMatchAwards: ties go to the hero nearer mid-map, never by slot or team', () => {
  const s = match();
  s.heroes[0].stats = stat({ heal: 500 });
  s.heroes[14].stats = stat({ heal: 500 });
  s.heroes[14].x = ARENA.x + 50;
  s.heroes[14].y = ARENA.y;
  assert.equal(award(computeMatchAwards(s, null), 'guardian_angel').slot, 14);
  // Same picture with the slots' places swapped: the hero at mid-map still wins.
  s.heroes[14].x = TEAMS[2].x; s.heroes[14].y = TEAMS[2].y;
  s.heroes[0].x = ARENA.x + 50; s.heroes[0].y = ARENA.y;
  assert.equal(award(computeMatchAwards(s, null), 'guardian_angel').slot, 0);
  // And the result does not depend on the order heroes are listed in, only on what they did and where.
  const a = computeMatchAwards(s, null);
  const b = computeMatchAwards({ ...s, heroes: [...s.heroes].reverse() }, null);
  assert.deepEqual(b.map((x) => [x.awardId, x.slot]).sort(), a.map((x) => [x.awardId, x.slot]).sort());
});

test('computeMatchAwards: empty, missing and corrupt input give an empty or partial list, never a throw', () => {
  assert.deepEqual(computeMatchAwards(null, null), []);
  assert.deepEqual(computeMatchAwards({}, {}), []);
  assert.deepEqual(computeMatchAwards({ heroes: [null, 5, { kind: 'nobody' }] }, undefined), []);
  const s = match({ t: 0, teams: null, structs: 'bad', matchStats: null });
  s.heroes[3] = { kind: 'cog' }; // no stats, no position
  s.heroes[4].stats = stat({ scrap: NaN, heal: Infinity, pvp: -3 });
  const awards = computeMatchAwards(s, { waves: 'nope' });
  for (const a of awards) assert.ok(Number.isFinite(a.value), a.awardId);
  assert.equal(award(awards, 'siegebreaker'), undefined);
});

test('gradeHeroPerformance: grades all ten roles on their own measure', () => {
  const roles = new Set();
  const s = match();
  for (const kind of ALL_HERO_IDS) {
    const role = HEROES[kind].role;
    roles.add(role);
    const idle = gradeHeroPerformance({ kind, team: 0, stats: stat() }, s, { dmg: 0, heal: 0, scrap: 0, size: 5 });
    assert.equal(idle.grade, 'C', `${kind} idle`);
    const strong = gradeHeroPerformance({ kind, team: 0, stats: stat({ dmg: 20000, heal: 9000, scrap: 500, kills: 80, pvp: 5 }), alive: true },
      s, { dmg: 40000, heal: 15000, scrap: 1200, size: 5 });
    assert.ok(['S', 'A'].includes(strong.grade), `${kind} strong graded ${strong.grade} (${strong.score})`);
    assert.ok(strong.score > idle.score);
    assert.ok(strong.roleMetric.value > 0 && strong.roleMetric.label.length);
    assert.ok(strong.score >= 0 && strong.score <= 100);
  }
  assert.deepEqual([...roles].sort(), ['Aerial Skirmisher', 'Bio-Alchemist', 'Controller', 'Engineer', 'Marksman', 'Medic', 'Pyromancer', 'Striker', 'Support', 'Vanguard']);
});

test('gradeHeroPerformance: playing as well as a bot grades B or A in every role', () => {
  // Ten minutes at about the bots' averages from the 12-match mixed-roster balance run.
  const s = match();
  const fair = { dmg: 50000, heal: 10000, scrap: 1500, size: 5 };
  for (const kind of ['cinder', 'patch', 'anvil', 'cog', 'prism', 'bramble', 'dart', 'forge', 'loom', 'vesper', 'kestrel']) {
    const g = gradeHeroPerformance({ kind, stats: stat({ dmg: { cinder: 15500, prism: 12200, bramble: 12200, loom: 12200, vesper: 14800, kestrel: 16500 }[kind] ?? 10800, heal: kind === 'patch' ? 2000 : kind === 'forge' ? 8000 : kind === 'vesper' ? 2700 : 50, scrap: 250, kills: 42, deaths: 1 }) }, s, fair);
    assert.ok(['A', 'B'].includes(g.grade), `${kind} graded ${g.grade} (${g.score})`);
  }
});

test('gradeHeroPerformance: role decides what counts', () => {
  const s = match();
  const healer = stat({ heal: 2000, dmg: 300 });
  const team = { dmg: 5000, heal: 2500, scrap: 300, size: 5 };
  const medic = gradeHeroPerformance({ kind: 'patch', stats: healer }, s, team);
  const striker = gradeHeroPerformance({ kind: 'dart', stats: healer }, s, team);
  assert.ok(medic.score > striker.score + 20, `${medic.score} vs ${striker.score}`);
  assert.equal(medic.roleMetric.key, 'heal');
  assert.equal(medic.roleMetric.value, 200);
  assert.ok(medic.highlights.some((h) => /80% of the team's healing/.test(h)));
});

test('gradeHeroPerformance: downs cost points; stats per minute, so a long match is not a free A', () => {
  const s = match();
  const base = stat({ dmg: 9000, kills: 40 });
  const clean = gradeHeroPerformance({ kind: 'dart', stats: base }, s);
  const feeding = gradeHeroPerformance({ kind: 'dart', stats: { ...base, deaths: 6 } }, s);
  assert.ok(clean.score > feeding.score);
  const long = gradeHeroPerformance({ kind: 'dart', stats: base }, { ...s, t: 6000 });
  assert.ok(long.score < clean.score);
});

test('gradeHeroPerformance: safe on missing stats, eliminated heroes, zero time and unknown kinds', () => {
  const s = match();
  for (const [hero, state] of [[{ kind: 'anvil' }, s], [{ kind: 'anvil', stats: stat({ dmg: 900 }) }, { t: 0 }], [{ kind: 'ghost', stats: stat() }, s], [null, null], [{ kind: 'forge', stats: stat({ dmg: NaN }) }, { t: NaN }]]) {
    const g = gradeHeroPerformance(hero, state);
    assert.equal(g.grade, 'C');
    assert.equal(g.score, 0);
    assert.ok(Array.isArray(g.highlights));
    assert.ok(Number.isFinite(g.roleMetric.value));
  }
  const fallen = gradeHeroPerformance({ kind: 'cinder', alive: false, out: true, stats: stat({ dmg: 1000 }) }, s);
  assert.ok(fallen.highlights.includes('Fell before the end'));
  assert.ok(Number.isFinite(fallen.score));
});

const waves = [
  { wave: 1, duration: 60, teamDmg: 1200, scrapEarned: 100, emberHpPct: 1, eclipse: null, boss: null },
  { wave: 2, duration: 70, teamDmg: 2000, scrapEarned: 100, emberHpPct: 0.9, eclipse: null, boss: null },
  { wave: 3, duration: 80, teamDmg: 3000, scrapEarned: 150, emberHpPct: 0.6, eclipse: 'blood_moon', boss: null },
  { wave: 5, duration: 90, teamDmg: 4000, scrapEarned: 0, emberHpPct: 0.3, eclipse: null, boss: 'colossus' },
];

test('analyzeWaveEconomy: efficiency, Ember deltas, peak threat and totals', () => {
  const e = analyzeWaveEconomy({ waves: [...waves].reverse(), wavesSurvived: 5 });
  assert.deepEqual(e.waves.map((w) => w.wave), [1, 2, 3, 5]);
  assert.deepEqual(e.waves.map((w) => w.efficiency), [12, 20, 20, 0]);
  assert.deepEqual(e.emberDeltas, [0, -0.1, -0.3, -0.3]);
  assert.equal(e.totalScrap, 350);
  assert.equal(e.avgScrapPerWave, 87.5);
  assert.equal(e.efficiency, round(10200 / 350, 2));
  assert.equal(e.peakThreatWave, 5); // 30 lost plus a boss beats 30 lost plus an Eclipse
  assert.equal(e.pacing.trend, 'collapsing');
  assert.equal(e.pacing.nights, 5);
  assert.equal(e.pacing.avgWaveSeconds, 75);
});
const round = (v, p) => Math.round(v * 10 ** p) / 10 ** p;

test('analyzeWaveEconomy: a recovering and a steady run', () => {
  const up = analyzeWaveEconomy({ waves: [
    { wave: 1, emberHpPct: 0.5 }, { wave: 2, emberHpPct: 0.4 }, { wave: 3, emberHpPct: 0.6 }] });
  assert.equal(up.pacing.trend, 'recovering');
  const flat = analyzeWaveEconomy({ waves: [{ wave: 1, emberHpPct: 1 }, { wave: 2, emberHpPct: 1 }, { wave: 3, emberHpPct: 1 }] });
  assert.equal(flat.pacing.trend, 'steady');
  assert.equal(flat.peakThreatWave, null);
});

test('analyzeWaveEconomy: empty and corrupt input are zeros, never NaN', () => {
  for (const input of [null, undefined, {}, { waves: [] }, { waves: 'x' }, { waves: [null, { wave: 'a' }, { wave: 1, teamDmg: NaN, scrapEarned: -5, emberHpPct: 7 }] }]) {
    const e = analyzeWaveEconomy(input, { wave: 4 });
    for (const key of ['totalScrap', 'avgScrapPerWave', 'efficiency']) assert.ok(Number.isFinite(e[key]), `${key} of ${JSON.stringify(input)}`);
    assert.ok(Array.isArray(e.waves) && Array.isArray(e.emberDeltas));
    assert.ok(e.pacing.nights >= 4);
    assert.ok(typeof e.pacing.insight === 'string');
  }
  assert.equal(analyzeWaveEconomy(null).peakThreatWave, null);
});

test('zoneOf names the Core, each perimeter and the lanes', () => {
  assert.equal(zoneOf(ARENA.x, ARENA.y), 'Center Core');
  assert.equal(zoneOf(TEAMS[0].x, TEAMS[0].y), 'Amber Perimeter');
  assert.equal(zoneOf(TEAMS[1].x + 100, TEAMS[1].y), 'Azure Perimeter');
  assert.equal(zoneOf(TEAMS[2].x, TEAMS[2].y - 200), 'Jade Perimeter');
  assert.equal(zoneOf(ARENA.x + 1500, ARENA.y - 600), 'Outer Lanes');
});

test('computeDeathHotspots: clusters tuples and objects into named, sorted zones', () => {
  const deaths = [];
  for (let i = 0; i < 6; i++) deaths.push([TEAMS[0].x + i * 5, TEAMS[0].y + i * 3, 1, 5, i]); // six at Amber
  for (let i = 0; i < 3; i++) deaths.push({ x: ARENA.x + i * 4, y: ARENA.y, team: 2 }); // three mid-map
  deaths.push([TEAMS[2].x, TEAMS[2].y, 0, 0, 9]);
  const spots = computeDeathHotspots(deaths, 4);
  assert.equal(spots.length, 3);
  assert.deepEqual(spots.map((s) => s.zone), ['Amber Perimeter', 'Center Core', 'Jade Perimeter']);
  assert.deepEqual(spots.map((s) => s.count), [6, 3, 1]);
  assert.equal(spots[0].share, 0.6);
  assert.deepEqual(spots[0].teamCounts, [0, 6, 0]);
  assert.deepEqual(spots[1].teamCounts, [0, 0, 3]);
  assert.ok(Math.abs(spots[0].x - (TEAMS[0].x + 12.5)) <= 1);
});

test('computeDeathHotspots: deterministic whatever the order, and safe on bad input', () => {
  const deaths = Array.from({ length: 40 }, (_, i) => [600 + ((i * 397) % 2600), 500 + ((i * 211) % 2400), i % 3, i, i]);
  const a = computeDeathHotspots(deaths, 4);
  const b = computeDeathHotspots([...deaths].reverse(), 4);
  assert.deepEqual(a, b);
  assert.ok(a.length <= 4);
  assert.equal(a.reduce((n, s) => n + s.count, 0), 40);
  for (let i = 1; i < a.length; i++) assert.ok(a[i - 1].count >= a[i].count);
  assert.deepEqual(computeDeathHotspots(null), []);
  assert.deepEqual(computeDeathHotspots([null, [NaN, 1], { x: 'a' }, 'x']), []);
  assert.equal(computeDeathHotspots([[100, 100, 0, 0, 0], [100, 100, 1, 1, 1]], 4).length, 1, 'stacked points make one hotspot');
  assert.equal(computeDeathHotspots(deaths, 0).length, 1);
  assert.equal(computeDeathHotspots(deaths, 'x').length, 1);
});

test('buildMatchInsights: one payload with MVP, grade, awards, hotspots, economy and lines', () => {
  const s = match();
  s.heroes[3].stats = stat({ scrap: 250, dmg: 1500, heal: 600, kills: 8 });
  s.heroes[1].stats = stat({ dmg: 15000, kills: 50, pvp: 4 });
  s.matchStats.deaths = [[TEAMS[1].x, TEAMS[1].y, 1, 6, 10], [TEAMS[1].x + 20, TEAMS[1].y, 1, 7, 20]];
  const out = buildMatchInsights(s, { waves }, 3);
  assert.deepEqual(Object.keys(out).sort(), ['awards', 'economy', 'hotspots', 'lines', 'mvp', 'playerGrade']);
  assert.equal(out.mvp.awardId, 'team_mvp');
  assert.equal(out.mvp.slot, 1);
  assert.equal(out.playerGrade.roleMetric.key, 'scrap');
  assert.equal(out.hotspots[0].zone, 'Azure Perimeter');
  assert.equal(out.economy.peakThreatWave, 5);
  assert.ok(out.lines.length >= 5 && out.lines.every((l) => typeof l === 'string' && l.length && !/undefined|NaN/.test(l)), out.lines.join('\n'));
  assert.match(out.lines[0], /^Cog \(Engineer\) graded [SABC]/);
  assert.ok(out.lines.some((l) => /Your awards: .*Scrap Baron/.test(l)));
  assert.ok(out.lines.some((l) => /Most downs came in Azure Perimeter \(100%\)/.test(l)));
});

test('buildMatchInsights: the first day is not counted as a wave', () => {
  const line = (...nums) => buildMatchInsights(match(), { waves: nums.map((wave) => ({ wave, scrapEarned: 10, teamDmg: 10, emberHpPct: 1 })) }, 3).lines.find((l) => l.includes(' Scrap'));
  assert.deepEqual([line(0, 1, 2), line(0, 1), line(0)], ['30 Scrap over 2 waves, 1 damage for each Scrap.', '20 Scrap over 1 wave, 1 damage for each Scrap.', '10 Scrap, 1 damage for each Scrap.']);
});

test('buildMatchInsights: survives an empty match and a slot with no hero', () => {
  for (const [state, summary, slot] of [[null, null, 0], [{}, {}, 3], [match({ t: 0 }), { waves: [] }, 99]]) {
    const out = buildMatchInsights(state, summary, slot);
    assert.ok(Array.isArray(out.awards) && Array.isArray(out.hotspots) && Array.isArray(out.lines));
    assert.equal(out.playerGrade, null);
    assert.ok(out.lines.every((l) => !/undefined|NaN/.test(l)));
  }
});

test('analytics.js stays pure: no DOM, no unseeded randomness, no clock, no eval', () => {
  const src = readFileSync(join(import.meta.dirname, '..', 'public', 'analytics.js'), 'utf8');
  for (const banned of [/Math\.random/, /Date\.now/, /new Date\b/, /performance\.now/, /innerHTML/, /\beval\s*\(/, /new Function/, /\bdocument\./, /\bwindow\./, /localStorage/]) {
    assert.doesNotMatch(src, banned);
  }
  const imports = [...src.matchAll(/^import .* from '(.+)';$/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ['./sim.js']);
});
