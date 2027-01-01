import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PING_WHEEL, sliceById, sliceByKey, sliceFromVector, createPingTracker, createKillFeed, BUILD_WHEEL,
} from '../public/pings.js';
import { createGame, snapshot, step, ECLIPSES, STRUCTS } from '../public/sim.js';

const definitions = [
  ['defend', 'Z', 'Defend', '#ff5d5d', 'Defend the Ember!'],
  ['core', 'X', 'Core', '#ffd84d', 'Take the Core!'],
  ['raid', 'C', 'Raid', '#ffb347', 'Raid enemy Ember!'],
  ['build', 'V', 'Build', '#5ab0ff', 'Build here!'],
  ['heal', 'G', 'Need Heal', '#5fe07f', 'Need healing!'],
  ['boss', 'H', 'Boss', '#c47dff', 'Focus the boss!'],
];
const ping = (by = 0, team = 0, kind = 'core') => ({ by, team, kind, x: 32, y: 12 });
const kinds = (items) => items.map((event) => event.kind);

test('six immutable wheel slices match the keyboard bindings and badge text in order', () => {
  assert.equal(PING_WHEEL.length, definitions.length);
  definitions.forEach(([id, key, label, color, badge], index) => {
    const slice = PING_WHEEL[index];
    assert.equal(slice.index, index);
    assert.deepEqual([slice.id, slice.key, slice.label, slice.color, slice.badge], [id, key, label, color, badge]);
    assert.equal(typeof slice.urgent, 'boolean');
    assert.ok(slice.short);
    assert.equal(sliceById(id), slice);
    for (const code of [key, key.toLowerCase(), 'Key' + key]) assert.equal(sliceByKey(code), slice);
  });
  for (const bad of [null, false, {}, '__proto__', 'KeyQ', 'zz', 3]) {
    assert.equal(sliceById(bad), null);
    assert.equal(sliceByKey(bad), null);
  }
  assert.throws(() => { PING_WHEEL[0].color = 'green'; }, TypeError);
});

test('wheel covers exactly 2π with no gaps or overlaps, including all six boundary rays', () => {
  const tau = 2 * Math.PI;
  const at = (angle) => sliceFromVector(Math.cos(angle), Math.sin(angle));
  let end = 0;
  for (const slice of PING_WHEEL) {
    assert.equal(slice.angleStart, end);
    assert.ok(Math.abs(slice.angleEnd - slice.angleStart - tau / 6) < 1e-12);
    assert.equal(at(slice.angleMid), slice);
    assert.equal(at(slice.angleStart), slice);
    assert.equal(at(slice.angleEnd - 1e-8), slice);
    assert.equal(at(slice.angleEnd), PING_WHEEL[(slice.index + 1) % 6]);
    end = slice.angleEnd;
  }
  assert.equal(end, tau);
  for (let i = 0; i < 3600; i++) {
    const angle = tau * (i + 0.5) / 3600;
    const matches = PING_WHEEL.filter((s) => s.angleStart <= angle && angle < s.angleEnd);
    assert.deepEqual(matches, [at(angle)]);
  }
});

test('radial deadzone includes the origin and filters nonfinite or invalid inputs', () => {
  assert.equal(sliceFromVector(0, 0, 0), null);
  assert.equal(sliceFromVector(0.15, 0.15), null);
  assert.equal(sliceFromVector(0.25, 0), PING_WHEEL[0]);
  assert.equal(sliceFromVector(0.01, 0, 0.005), PING_WHEEL[0]);
  assert.equal(sliceFromVector(0, -1, 2), null);
  for (const n of [undefined, '3', NaN, Infinity, -Infinity, null]) {
    assert.equal(sliceFromVector(n, 1), null);
    assert.equal(sliceFromVector(1, n), null);
  }
  assert.equal(sliceFromVector(1, 0, -1), null);
  assert.equal(sliceFromVector(1, 0, NaN), null);
});

test('tracker enforces cooldown per caller across kinds and keeps teams independent', () => {
  const tracker = createPingTracker();
  const first = tracker.push(ping());
  assert.deepEqual(first, { ...ping(), id: first.id, ttl: 8, maxTtl: 8, createdAt: 0 });
  assert.equal(tracker.push(ping(0, 0, 'heal')), null);
  assert.ok(tracker.push(ping(1)));
  assert.ok(tracker.push(ping(0, 1)));
  tracker.step(0.59);
  assert.equal(tracker.push(ping()), null);
  tracker.step(0.01);
  const later = tracker.push(ping());
  assert.ok(later);
  assert.notEqual(later.id, first.id);
  assert.equal(later.createdAt, 0.6);
  assert.equal(tracker.active(0).length, 3);
  assert.equal(tracker.active(1).length, 1);
  assert.equal(tracker.active().length, 4);
  tracker.clear();
  assert.deepEqual(tracker.active(), []);
  assert.ok(tracker.push(ping()));
});

test('tracker rejects malformed pings and duplicate ids, never exposes its internal state', () => {
  const tracker = createPingTracker({ cooldown: 0 });
  for (const invalid of [
    null, {}, { ...ping(), x: NaN }, { ...ping(), y: Infinity },
    ping(0, -1), ping(0, 1.1), ping(0, 0, 'oops'), { ...ping(), ttl: 0 },
  ]) assert.equal(tracker.push(invalid), null);
  const input = { ...ping(), id: 'first', maxTtl: 4, ttl: 3 };
  const saved = tracker.push(input);
  assert.equal(tracker.push(input), null);
  input.y = 80;
  saved.x = 90;
  tracker.active()[0].ttl = 42;
  assert.deepEqual(tracker.active(), [{ ...ping(), id: 'first', ttl: 3, maxTtl: 4, createdAt: 0 }]);
});

test('team capacity evicts only that team’s oldest marker, expiry also works inside cooldown', () => {
  const tracker = createPingTracker({ maxActive: 2, ttl: 1, cooldown: 2 });
  for (const by of [0, 1, 2]) tracker.push(ping(by));
  tracker.push(ping(0, 1));
  assert.deepEqual(tracker.active().map((p) => p.by), [1, 2, 0]);
  for (const dt of [-1, 0, Infinity, NaN]) tracker.step(dt);
  assert.equal(tracker.active()[0].ttl, 1);
  tracker.step(0.25);
  assert.equal(tracker.active()[0].ttl, 0.75);
  tracker.step(0.75);
  assert.deepEqual(tracker.active(), []);
  assert.equal(tracker.push(ping(0)), null);
  tracker.step(1);
  assert.ok(tracker.push(ping(0)));
  assert.equal(createPingTracker({ maxActive: 0 }).push(ping()), null);
});

test('ingest reconciles repeated snapshots, fresh calls and authoritative positions without mutating input', () => {
  const tracker = createPingTracker();
  const teams = [
    { ping: { ...ping(3), id: 9, ttl: 7.5 } },
    { ping: { kind: 'defend', ttl: 5 }, ember: { x: 20, y: 10 } },
  ];
  const original = structuredClone(teams);
  const added = tracker.ingestTeamPings(teams, 22);
  assert.deepEqual(teams, original);
  assert.equal(added.length, 2);
  assert.deepEqual(added[0], { ...ping(3), id: 9, ttl: 7.5, maxTtl: 8, createdAt: 22 });
  assert.equal(added[1].team, 1);
  assert.equal(added[1].x, 20);
  assert.equal(added[1].y, 10);
  assert.deepEqual(tracker.ingestTeamPings(teams, 22), []);
  teams[0].ping.ttl = 7;
  teams[1].ping.ttl = 4.5;
  assert.deepEqual(tracker.ingestTeamPings(teams, 22.5), []);
  assert.equal(tracker.active(0)[0].ttl, 7);
  teams[0].ping.id = 10;
  teams[1].ping.ttl = 8;
  assert.equal(tracker.ingestTeamPings(teams, 23).length, 2);
  assert.equal(tracker.active().length, 4);
  tracker.step(8);
  assert.deepEqual(tracker.active(), []);
  assert.deepEqual(tracker.ingestTeamPings(teams, 31), []);
  tracker.ingestTeamPings([], 32);
  assert.equal(tracker.ingestTeamPings(teams, 33).length, 2);
  tracker.clear();
  assert.deepEqual(tracker.ingestTeamPings([{ ping: { kind: 'invalid' } }], 1), []);
  assert.equal(tracker.ingestTeamPings(teams, 1).length, 2);
});

test('legacy snapshot calls survive a real server round trip and produce one marker and badge', () => {
  const game = createGame(42);
  const tracker = createPingTracker();
  const feed = createKillFeed();
  const prev = JSON.parse(snapshot(game));
  step(game, [{ ping: 'defend' }], 1 / 60);
  const next = JSON.parse(snapshot(game));
  assert.equal(tracker.ingestTeamPings(next.teams, next.t).length, 1);
  assert.deepEqual(kinds(feed.observe(prev, next, 0)), ['ping']);
  step(game, [], 1 / 60);
  const after = JSON.parse(snapshot(game));
  assert.deepEqual(tracker.ingestTeamPings(after.teams, after.t), []);
  assert.deepEqual(feed.observe(next, after, 0), []);
  assert.equal(feed.items()[0].text, 'Defend the Ember!');
});

test('server echoes correct local positions once, invalid positions never become Ember calls', () => {
  const tracker = createPingTracker();
  const local = { ...ping(1), id: 'ping-1' };
  tracker.push(local);
  assert.equal(tracker.push(ping(2)).id, 'ping-2');
  const team = { ember: { x: 120, y: 40 }, ping: { ...local, x: 91, ttl: 7 } };
  assert.deepEqual(tracker.ingestTeamPings([team], 1), []);
  assert.equal(tracker.active()[0].x, 91);
  assert.equal(tracker.active()[0].ttl, 7);
  tracker.ingestTeamPings([{}], 8);
  assert.deepEqual(tracker.active().map((p) => p.by), [2]);
  team.ping.x = NaN;
  assert.deepEqual(tracker.ingestTeamPings([team], 9), []);
});

test('60 Hz frame steps release the cooldown and expire both default lifetimes on time', () => {
  const tracker = createPingTracker();
  const feed = createKillFeed();
  tracker.push(ping());
  feed.push({ kind: 'kill' });
  for (let i = 1; i <= 480; i++) {
    tracker.step(1 / 60);
    feed.step(1 / 60);
    if (i === 35) assert.equal(tracker.push(ping()), null);
    if (i === 36) assert.ok(tracker.push({ ...ping(), ttl: 0.1 }));
    if (i === 419) assert.equal(feed.items().length, 1);
    if (i === 420) assert.deepEqual(feed.items(), []);
    if (i === 479) assert.equal(tracker.active().length, 1);
  }
  assert.deepEqual(tracker.active(), []);
});

test('manual feed is newest first, bounded, immutable to callers and expires mixed lifetimes', () => {
  const feed = createKillFeed({ maxItems: 2, ttl: 2 });
  for (const invalid of [null, {}, { kind: 'other' }, { kind: 'ping', ttl: -1 }]) {
    assert.equal(feed.push(invalid), null);
  }
  feed.push({ kind: 'kill' });
  const pushed = feed.push({ kind: 'pvp', text: 'Dart', team: 1, by: 2 });
  pushed.text = 'changed';
  feed.push({ kind: 'streak', count: 10, ttl: 0.5 });
  assert.deepEqual(kinds(feed.items()), ['streak', 'pvp']);
  feed.items()[1].text = 'changed';
  assert.equal(feed.items()[1].text, 'Dart');
  for (const dt of [NaN, 0, -1, Infinity]) feed.step(dt);
  assert.equal(feed.items()[0].ttl, 0.5);
  feed.step(0.5);
  assert.deepEqual(kinds(feed.items()), ['pvp']);
  assert.equal(feed.items()[0].ttl, 1.5);
  assert.equal(feed.items()[0].maxTtl, 2);
  feed.step(1.5);
  assert.deepEqual(feed.items(), []);
  feed.push({ kind: 'kill' });
  feed.clear();
  assert.deepEqual(feed.items(), []);
  assert.equal(createKillFeed({ maxItems: 0 }).push({ kind: 'kill' }), null);
});

function snapshotPair() {
  const prev = {
    t: 1, seed: 7, wave: 3, phase: 'day', eclipse: null, nextId: 21,
    fx: [{ id: 20, kind: 'capture', team: 1 }], enemies: [], convoy: null,
    heroes: [{ i: 0, kind: 'dart', team: 0, stats: { kills: 3, pvp: 1 }, streak: 4 }],
    teams: [0, 1].map(() => ({ alive: true, coreBuff: 0, ember: { hp: 100 } })),
  };
  const next = structuredClone(prev);
  next.t = 2;
  return { prev, next };
}

test('feed names the players it is given names for, and the other heroes by their kind', () => {
  const { prev, next } = snapshotPair();
  next.heroes[0].stats = { kills: 3, pvp: 2 };
  assert.equal(createKillFeed().observe(prev, next, 0, { 0: 'Bea' })[0].text, 'Bea (Dart) · 1 rival down');
  assert.equal(createKillFeed().observe(prev, next, 0, { 0: '' })[0].text, 'Dart · 1 rival down');
});

test('AI kills do not push the news out: one line for our own, none for the others', () => {
  const feed = createKillFeed(), { prev } = snapshotPair();
  prev.heroes.push({ ...structuredClone(prev.heroes[0]), i: 1, kind: 'cog' });
  feed.push({ kind: 'ember', team: 1, text: 'Azure Ember fell' });
  let last = prev;
  for (let k = 1; k <= 8; k++) {
    const next = structuredClone(last);
    next.t += 0.1;
    for (const h of next.heroes) h.stats.kills++;
    feed.observe(last, next, 0, {}, 0);
    last = next;
  }
  assert.deepEqual(feed.items().map((e) => e.text), ['Dart · 8 kills', 'Azure Ember fell']);
});

test('feed aggregates skipped counters, matches streak cadence and does not infer victims', () => {
  const feed = createKillFeed();
  const { prev, next } = snapshotPair();
  next.heroes[0].stats = { kills: 6, pvp: 3 };
  next.heroes[0].streak = 9;
  const expected = structuredClone(next);
  const added = feed.observe(prev, next, 0);
  assert.deepEqual(next, expected);
  assert.deepEqual(added.map(({ kind, by, count }) => [kind, by, count]), [
    ['kill', 0, 3], ['pvp', 0, 2], ['streak', 0, 5],
  ]);
  assert.deepEqual(feed.observe(next, next, 0), []);
  const later = structuredClone(next);
  next.heroes[0].streak = 20;
  later.heroes[0].streak = 29;
  later.heroes[0].stats.kills = 0;
  assert.deepEqual(feed.observe(next, later, 0), []);
  later.heroes[0].streak = 31;
  assert.equal(feed.observe(next, later, 0)[0].count, 30);
});

test('FX and state changes agree on one event per objective, ignoring old effects and rival orders', () => {
  const { prev, next } = snapshotPair();
  const feed = createKillFeed({ maxItems: 12 });
  next.fx.push(
    { id: 21, kind: 'capture', team: 0 }, { id: 22, kind: 'shrine', team: 1 },
    { id: 23, kind: 'convoy', team: 0 }, { id: 24, kind: 'fall', team: 1 },
  );
  next.nextId = 25;
  next.teams[0].coreBuff = 1;
  next.teams[1].alive = false;
  next.teams[1].ember.hp = 0;
  next.teams[0].ping = { kind: 'heal', by: 0, ttl: 8 };
  next.teams[1].ping = { kind: 'raid', by: 5, ttl: 8 };
  next.eclipse = 'storm';
  const added = feed.observe(prev, next, 0);
  assert.deepEqual(kinds(added), ['core', 'shrine', 'convoy', 'ember', 'eclipse', 'ping']);
  assert.equal(added.at(-1).team, 0);
  assert.equal(added.at(-1).ping, 'heal');
  assert.equal(added.at(-1).text, 'Need healing!');
  assert.deepEqual(feed.observe(next, structuredClone(next), 0), []);
  feed.step(7);
  assert.deepEqual(feed.items(), []);
});

test('the feed names an Eclipse as the game does, not by its id', () => {
  for (const [id, { name }] of Object.entries(ECLIPSES)) {
    const { prev, next } = snapshotPair();
    next.eclipse = id;
    assert.equal(createKillFeed().observe(prev, next, 0).find((e) => e.kind === 'eclipse').text, `Eclipse · ${name}`);
  }
});

test('feed detects boss arrivals and departures, convoy lifecycle and fallback objective state changes', () => {
  const feed = createKillFeed({ maxItems: 20 });
  const { prev, next } = snapshotPair();
  next.enemies = ['colossus', 'matriarch', 'sovereign', 'leviathan', 'void_weaver', 'crawler']
    .map((type, id) => ({ id, type, team: 1 }));
  next.convoy = { id: 7 };
  next.teams[0].coreBuff = 1;
  next.teams[1].ember.hp = 0;
  const added = feed.observe(prev, next, 0);
  assert.deepEqual(kinds(added), [...Array(5).fill('boss'), 'core', 'ember', 'convoy']);
  const after = { ...next, t: 3, enemies: [], convoy: null };
  assert.deepEqual(kinds(feed.observe(next, after, 0)), [...Array(5).fill('boss'), 'convoy']);
});

test('uncaptured objectives vanishing at dusk are silent and a reconnect or rewind clears stale events', () => {
  const { prev, next } = snapshotPair();
  const feed = createKillFeed();
  prev.core = { team: 1, prog: 0.2 };
  prev.shrine = { team: 0, prog: 0.1 };
  next.phase = 'night';
  assert.deepEqual(feed.observe(prev, next, 0), []);
  next.mapSeed = 7;
  for (const before of [null, { ...prev, t: 20 }, { ...prev, mapSeed: 55 }, { ...prev, wave: 5 }]) {
    feed.push({ kind: 'kill' });
    assert.deepEqual(feed.observe(before, next, 0), []);
    assert.deepEqual(feed.items(), []);
  }
  // The RNG's state (s.seed) changes with every draw, a kill's power-up roll included: it is no new match.
  feed.push({ kind: 'kill' });
  feed.observe({ ...prev, mapSeed: 7, seed: 1 }, { ...next, seed: 2 }, 0);
  assert.equal(feed.items().length, 1, 'the feed is kept when only the RNG moved on');
});

test('the build wheel has a sector for each structure, in the build bar\'s order, read by the same vector', () => {
  assert.deepEqual(BUILD_WHEEL.map((s) => s.id), Object.keys(STRUCTS));
  for (const slice of BUILD_WHEEL) assert.equal(sliceFromVector(Math.cos(slice.angleMid), Math.sin(slice.angleMid), 0.25, BUILD_WHEEL), slice);
  assert.equal(sliceFromVector(0.1, 0, 0.25, BUILD_WHEEL), null);
});
