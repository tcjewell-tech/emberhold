import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MUTATOR_DEFAULTS, BOT_DIFFICULTIES, sanitizeMutators, diffMutators,
  formatRoomCode, validateCode, validateRoomName, createRoomManager, summarizeRoom,
  shareUrlQuery, summarizeLobby, MAX_PROFILE_LENGTH, encodeProfile, decodeProfile, fnv1a32,
  createLeaderboard, computeRunScore,
} from '../public/rooms.js';

test('mutators default malformed types and ignore inherited and unknown properties', () => {
  const invalid = {
    teams: 4, startScrap: '0', dayLength: Infinity, pvp: 0, botDifficulty: ['casual'],
    map: 'ice', endless: 1, citadel: 'true', stake: NaN, daily: '2025-02-29',
    seed: 2 ** 53, lagComp: null, maxPlayers: false, hostKey: 'mine',
  };
  for (const raw of [undefined, null, [], 'x', 0, invalid, Object.create({ stake: 5 })]) {
    assert.deepEqual(sanitizeMutators(raw), MUTATOR_DEFAULTS);
  }
  assert.ok(Object.isFrozen(MUTATOR_DEFAULTS));
  assert.deepEqual(diffMutators({ pvp: false, stake: 7 }), { pvp: false, stake: 5 });
  assert.deepEqual(diffMutators({ teams: 2 }, { teams: 2 }), {});
});

test('the mutator whitelist rejects prototype names and unsafe enum lookups', () => {
  const raw = JSON.parse('{"__proto__":{"pvp":false},"constructor":{"prototype":{"seed":6}},"prototype":2}');
  for (const name of ['constructor', 'prototype', '__proto__', 'toString', 'valueOf']) {
    assert.deepEqual(sanitizeMutators({ ...raw, botDifficulty: name, map: name }), MUTATOR_DEFAULTS);
  }
  assert.equal({}.seed, undefined);
  assert.equal({}.pvp, undefined);
});

test('mutator limits, safe seeds, valid dates and alternate maps', () => {
  assert.deepEqual(diffMutators({
    startScrap: -10, dayLength: 1, maxPlayers: -2, seed: -8, map: 'spire', daily: '2024-02-29',
    teams: 2, botDifficulty: 'veteran', pvp: false, lagComp: false, stake: 3.7, endless: true,
  }), {
    startScrap: 0, dayLength: 15, maxPlayers: 1, seed: -8, map: 'spire', daily: '2024-02-29',
    teams: 2, botDifficulty: 'veteran', pvp: false, lagComp: false, stake: 3, endless: true,
  });
  const high = sanitizeMutators({ startScrap: 999, dayLength: 999, stake: 999, maxPlayers: 999, seed: 0 });
  assert.deepEqual([high.startScrap, high.dayLength, high.stake, high.maxPlayers, high.seed], [500, 120, 5, 15, 0]);
  for (const daily of ['1900-02-29', '2026-04-31', '2026-13-01', '2026-2-01', '2026-01-00']) {
    assert.equal(sanitizeMutators({ daily }).daily, '');
  }
  for (const map of ['glacier', 'ruin', 'caldera', 'spire', 'marches', 'barge', 'hearthvein']) assert.equal(sanitizeMutators({ map }).map, map);
  for (const botDifficulty of ['casual', 'standard', 'veteran']) {
    assert.equal(sanitizeMutators({ botDifficulty }).botDifficulty, botDifficulty);
    assert.ok(Object.isFrozen(BOT_DIFFICULTIES[botDifficulty]));
  }
  assert.equal(BOT_DIFFICULTIES.casual.aimSpread, 1.35);
  assert.equal(BOT_DIFFICULTIES.standard.reaction, 1);
  assert.ok(BOT_DIFFICULTIES.veteran.macro > 1);
});

test('Citadel forces one team and takes precedence over Endless', () => {
  for (const raw of [{ teams: 1 }, { citadel: true }, { teams: 1, citadel: false }]) {
    assert.deepEqual(diffMutators({ ...raw, endless: true }), { teams: 1, citadel: true });
  }
});

test('a Cradle March turns off Endless and the Daily Run, goes with Citadel, and only a plain true turns it on', () => {
  assert.deepEqual(diffMutators({ march: true, endless: true, daily: '2026-12-18', stake: 2 }), { march: true, stake: 2 });
  assert.deepEqual(diffMutators({ march: true, citadel: true }), { teams: 1, citadel: true, march: true });
  for (const march of ['true', 1, {}, null]) assert.deepEqual(diffMutators({ march }), {});
});

test('codes normalize only ASCII letters and reserve MAIN as the lone exception', () => {
  assert.equal(formatRoomCode(' ab2c '), 'AB2C');
  assert.equal(shareUrlQuery('ab2c'), '?room=AB2C');
  assert.equal(shareUrlQuery('foo&key=secret'), '');
  for (const code of ['ABCD', '2345', 'maIn']) assert.equal(validateCode(code), true);
  for (const code of [null, 1234, 'OOPS', 'A1AA', 'AIAA', 'A0AA', 'A BC', 'abc', 'AAAAA', 'aßa']) {
    assert.equal(validateCode(code), false);
  }
  assert.ok(validateRoomName('🔥 Ember Squad'));
  for (const name of ['', '  ', 'a\nb', 'x'.repeat(41), {}]) assert.equal(validateRoomName(name), false);
});

test('deterministic generations, bounded collisions and room limits', () => {
  function sequence(seed) {
    const manager = createRoomManager({ seed });
    return Array.from({ length: 32 }, () => manager.createRoom().code);
  }
  assert.deepEqual(sequence(42), sequence(42));
  assert.notDeepEqual(sequence(42), sequence(43));
  assert.ok(sequence(42).every(code => validateCode(code) && code !== 'MAIN'));
  const m = createRoomManager({ rngFn: () => 0, maxRooms: 2 });
  assert.equal(m.createRoom().code, 'AAAA');
  assert.equal(m.createRoom({ code: 'aaaa' }), null);
  assert.equal(m.createRoom().code, 'AAAB');
  assert.equal(m.createRoom(), null);
  assert.equal(m.deleteRoom('aaaa'), true);
  assert.equal(m.createRoom().code, 'AAAA');
  assert.equal(createRoomManager({ rngFn: () => NaN }).createRoom(), null);
  assert.ok(validateCode(createRoomManager().createRoom().code));
});

function lobby(opts = {}) {
  const m = createRoomManager({ nowFn: () => 100 });
  const room = m.createRoom({ code: 'ABCD', ...opts });
  const join = (key, extra = {}) => m.joinRoom('abcd', { key, ...extra });
  return { m, room, join };
}

test('public queries, summaries and join responses expose no credentials or live references', () => {
  const passcode = 'Secret.🔒';
  const { m, room, join } = lobby({ passcode, name: '  Friends  ', hostKey: 'host-secret' });
  m.createRoom({ code: 'HUSH', public: false });
  assert.equal(room.status, 'lobby');
  assert.equal(room.gameRef, null);
  room.status = 'playing';
  room.gameRef = { secret: 'game-secret' };
  room.gameRef.cycle = room;
  for (const wrong of [null, '', 'secret.🔒', 'Secret.🔒\0', passcode.slice(0, -1), 'a'.repeat(65)]) {
    assert.deepEqual(join('guest-secret', { passcode: wrong }), { ok: false, error: 'passcode' });
  }
  assert.equal(room.members.size, 0);
  assert.equal(join('host-secret', { passcode }).host, true);
  const result = join('guest-secret', { passcode, playerName: 'Guest' });
  assert.equal(result.ok, true);
  assert.ok(m.assignSeat('ABCD', 'guest-secret', 1, { kind: 'dart' }));
  const list = m.listPublic();
  assert.deepEqual(list, [summarizeRoom(room)]);
  assert.deepEqual([list[0].name, list[0].locked, list[0].players, list[0].status], ['Friends', true, 2, 'playing']);
  assert.equal(m.shareUrlQuery(room), '?room=ABCD');
  assert.doesNotMatch(JSON.stringify([list, result]), /passcode|Secret|key|secret|HUSH/i);
  list[0].mutators.stake = 5;
  assert.equal(room.mutators.stake, 0);
});

test('reject invalid creation and requests without registering orphan members', () => {
  const { m, room, join } = lobby();
  for (const opts of [{ code: 'x' }, { passcode: 1234 }, { passcode: 'x'.repeat(65) }, { hostKey: [] }]) {
    assert.equal(m.createRoom(opts), null);
  }
  for (const key of [null, ' ', {}, 'x'.repeat(65)]) assert.equal(join(key).ok, false);
  assert.equal(m.ensureRoom(undefined), null);
  assert.equal(m.getRoom('NOPE'), null);
  assert.equal(m.joinRoom('GONE', { key: 'a' }).ok, false);
  assert.equal(m.voteRematch('GONE', 'a'), null);
  assert.equal(m.deleteRoom('GONE'), false);
  assert.equal(room.members.size, 0);
});

test('membership and seat ownership are isolated, moves atomic and reconnects idempotent', () => {
  const { m, room, join } = lobby({ mutators: { maxPlayers: 2 } });
  const other = m.ensureRoom('EFGH');
  const choice = { kind: 'dart', aspect: 'swift' };
  join('a', { playerName: 'Alice' });
  join('b');
  assert.deepEqual(join('c'), { ok: false, error: 'full' });
  assert.equal(m.assignSeat('EFGH', 'a', 1, choice), false);
  assert.equal(other.seats.size, 0);
  for (const slot of [-1, 15, 1.5, '3']) assert.equal(m.assignSeat('ABCD', 'a', slot, choice), false);
  assert.ok(m.assignSeat('ABCD', 'a', 0, choice));
  assert.ok(m.assignSeat('ABCD', 'b', 14, choice));
  assert.equal(m.assignSeat('ABCD', 'a', 14, choice), false);
  assert.equal(m.assignSeat('ABCD', 'a', 3, { kind: '__proto__' }), false);
  assert.equal(m.selectHero('ABCD', 'b', 0, choice), false);
  assert.deepEqual(room.seats.get(0), { ...choice, key: 'a', playerName: 'Alice', connected: true });
  room.seats.get(0).connected = false;
  assert.equal(join('a', { playerName: 'Al' }).slot, 0);
  assert.equal(room.seats.get(0).connected, true);
  assert.equal(room.seats.get(0).playerName, 'Al');
  assert.equal(room.members.size, 2);
  assert.ok(m.assignSeat('ABCD', 'a', 2, choice));
  assert.equal(room.seats.has(0), false);
  assert.equal(room.heroChoices.has(0), false);
  assert.ok(m.selectHero('ABCD', 'a', 2, { kind: 'cog' }));
  assert.deepEqual(room.heroChoices.get(2), { kind: 'cog', aspect: '' });
  assert.equal(room.seats.get(2).kind, 'cog');
  assert.ok(m.leaveRoom('ABCD', 'a'));
  assert.equal(room.seats.has(2), false);
  assert.equal(room.heroChoices.has(2), false);
  assert.ok(join('c').ok);
});

test('only the host may change configuration, invalid edits are atomic', () => {
  const { m, room, join } = lobby();
  const edit = patch => m.updateConfig('ABCD', 'a', patch);
  assert.equal(m.updateConfig('ABCD', '', { public: false }), false);
  join('a');
  join('b');
  assert.equal(m.updateConfig('ABCD', 'b', { stake: 4 }), false);
  assert.equal(edit({ name: 'Changed', maxPlayers: 1 }), false);
  assert.equal(edit({ name: 'Changed', passcode: 5 }), false);
  assert.equal(room.name, 'ABCD');
  assert.ok(m.assignSeat('ABCD', 'b', 10, { kind: 'patch' }));
  assert.equal(edit({ teams: 2 }), false);
  assert.ok(m.leaveRoom('ABCD', 'b'));
  assert.ok(edit({ name: 'Changed', public: false, passcode: 'new', mutators: { teams: 1, stake: 3 } }));
  assert.equal(room.name, 'Changed');
  assert.equal(m.listPublic().length, 0);
  assert.equal(join('b').ok, false);
  assert.ok(join('b', { passcode: 'new' }).ok);
  assert.equal(m.assignSeat('ABCD', 'b', 5, { kind: 'cog' }), false);
  assert.equal(summarizeRoom(room).maxPlayers, 5);
  assert.ok(edit({ teams: 2, hostKey: 'b', code: 'ZZZZ', status: 'ended' }));
  assert.equal(room.mutators.citadel, false);
  assert.equal(room.mutators.stake, 3);
  assert.equal(room.hostKey, 'a');
  assert.equal(room.code, 'ABCD');
  assert.equal(room.status, 'lobby');
  assert.ok(edit({ citadel: true }));
  assert.ok(edit({ endless: true }));
  assert.equal(room.mutators.endless, true);
  assert.equal(room.mutators.teams, 3);
});

test('host transfer, host-only kick, leave and removal of votes and choices', () => {
  const { m, room, join } = lobby();
  for (const key of ['a', 'b', 'c']) join(key);
  assert.equal(room.hostKey, 'a');
  assert.equal(m.kick('ABCD', 'a', 'a'), false);
  assert.equal(m.kick('ABCD', 'b', 'a'), false);
  assert.equal(m.transferHost('ABCD', 'd'), false);
  assert.ok(m.transferHost('ABCD', 'c'));
  assert.equal(room.hostKey, 'c');
  m.assignSeat('ABCD', 'a', 0, { kind: 'anvil' });
  m.voteRematch('ABCD', 'a');
  assert.ok(m.kick('ABCD', 'c', 'a'));
  assert.equal(room.rematchVotes.size + room.seats.size + room.heroChoices.size, 0);
  assert.ok(m.transferHost('ABCD'));
  assert.equal(room.hostKey, 'b');
  assert.ok(m.leaveRoom('ABCD', 'b'));
  assert.equal(room.hostKey, 'c');
  assert.ok(m.leaveRoom('ABCD', 'c'));
  assert.equal(room.hostKey, '');
  assert.equal(join('d').host, true);
});

test('rematch votes count members once with majority and unanimity thresholds', () => {
  const { m, room, join } = lobby();
  for (const key of ['a', 'b', 'c', 'd']) join(key);
  const vote = key => m.voteRematch('ABCD', key);
  assert.equal(vote('z'), null);
  assert.deepEqual(vote('a'), { votes: 1, needed: 3, ready: false });
  assert.deepEqual(vote('a'), { votes: 1, needed: 3, ready: false });
  vote('b');
  assert.deepEqual(vote('c'), { votes: 3, needed: 3, ready: true });
  m.clearRematchVotes('ABCD');
  assert.equal(room.rematchVotes.size, 0);
  m.updateConfig('ABCD', 'a', { unanimous: true });
  vote('a');
  vote('b');
  assert.deepEqual(vote('c'), { votes: 3, needed: 4, ready: false });
  assert.deepEqual(vote('d'), { votes: 4, needed: 4, ready: true });
});

test('idle grace runs from the last departure and never destroys MAIN or occupied rooms', () => {
  let now = 0;
  const m = createRoomManager({ nowFn: () => now, idleGraceMs: 10 });
  const main = m.ensureRoom('main');
  assert.equal(m.ensureRoom('MAIN', { name: 'Overwrite' }), main);
  assert.equal(m.deleteRoom('MAIN'), false);
  const active = m.createRoom({ code: 'PLAY' });
  m.joinRoom('PLAY', { key: 'a' });
  m.ensureRoom('FREE');
  now = 10;
  assert.deepEqual(m.pruneIdle(), ['FREE']);
  m.leaveRoom('PLAY', 'a');
  assert.equal(active.lastActiveAt, 10);
  now = 19;
  assert.deepEqual(m.pruneIdle(), []);
  now++;
  assert.deepEqual(m.pruneIdle(), ['PLAY']);
  assert.equal(m.getRoom('MAIN'), main);
  assert.equal(m.getRoom('PLAY'), null);
  assert.equal(createRoomManager().createRoom({ code: 'MAIN' }).code, 'MAIN');
});

test('lobby summary includes numeric aspects and votes without revealing who owns a key', () => {
  const { m, room, join } = lobby();
  join('host-secret');
  join('guest-secret');
  for (const [key, slot] of [['host-secret', 1], ['guest-secret', 0]]) {
    assert.ok(m.assignSeat('ABCD', key, slot, { kind: 'anvil', aspect: slot }));
  }
  assert.equal(m.selectHero('ABCD', 'host-secret', 1, { kind: 'anvil', aspect: 3 }), false);
  m.voteRematch('ABCD', 'host-secret');
  const lobbyView = summarizeLobby(room);
  assert.deepEqual(lobbyView.seats.map(seat => [seat.slot, seat.aspect, seat.host, seat.voted]),
    [[0, 0, false, false], [1, 1, true, true]]);
  assert.doesNotMatch(JSON.stringify(lobbyView), /secret|key|passcode/i);
  lobbyView.seats[0].kind = 'other';
  assert.equal(room.seats.get(0).kind, 'anvil');
  assert.ok(m.selectHero('ABCD', 'host-secret', 1, { kind: 'anvil', aspect: 2 }));
  assert.equal(summarizeLobby(room).seats[1].aspect, 2);
});

// Form a fresh checksum for hostile but structurally valid envelopes. A checksum
// alone cannot make imported data trustworthy.
function envelope(payload, prefix = 'EHP2.') {
  return prefix + payload + '.' + fnv1a32(payload).toString(16).padStart(8, '0');
}

function packRaw(text) {
  const bytes = new TextEncoder().encode(text);
  return envelope(btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''));
}

test('UTF-8 profile agrees with independent base64url encoding and known FNV-1a vectors', () => {
  assert.equal(fnv1a32(''), 0x811c9dc5);
  assert.equal(fnv1a32('hello'), 0x4f9f2cab);
  for (const title of ['A', 'AB', 'ABC', '火の番人 🛡️', 'Équipe', '𠮷']) {
    const encoded = encodeProfile({ title });
    assert.equal(encoded, packRaw(JSON.stringify({ title })));
    assert.match(encoded, /^EHP2\.[A-Za-z0-9_-]+\.[0-9a-f]{8}$/);
    assert.deepEqual(decodeProfile(encoded), { ok: true, data: { title }, version: 2 });
    const old = envelope(encoded.slice(5, -9), 'EHP1.'); // a string from before version 2 still imports
    assert.deepEqual(decodeProfile(old), { ok: true, data: { title }, version: 1 });
  }
});

test('profile round-trip preserves real achievement, daily, scenario and blueprint shapes', () => {
  const data = {
    achievements: {
      unlocked: { first_blood: 1300 }, progress: { first_blood: 1 },
      stats: { kills: 2, bossesSeen: ['colossus'] }, title: 'spark', resetAt: 0,
    },
    stats: { kills: 42, eclipsesSeen: ['a', 'b'] },
    title: 'warden_of_ash',
    dailyBest: { date: '2026-12-18', best: 8 },
    scenarios: { ice: { id: 'ice', attempts: 4, completions: 3, bestMetric: 5, bestMedal: 'gold' } },
    blueprints: [{ id: 'north', name: '雪', items: [{ type: 'wall', dx: -2, dy: 3, tier: 2 }] }],
    prefs: { shake: false, build: 'auto', fov: 'high', volume: 0.45 },
    career: { runs: 12, wins: 6, bestEndless: 10 },
    exportedAt: 1797644625000,
  };
  const encoded = encodeProfile(data);
  const imported = decodeProfile('  ' + encoded + '\n');
  assert.deepEqual(imported, { ok: true, data, version: 2 });
  assert.equal(encodeProfile(imported.data), encoded);
  const sparse = {
    achievements: ['first_blood'], title: null, dailyBest: { '2026-03-04': 10 },
    scenarios: [{ id: 'run', attempts: 1, completions: 0, bestMetric: 0, bestMedal: 'none' }],
  };
  assert.deepEqual(decodeProfile(encodeProfile(sparse)).data, sparse);
});

test('profile import drops unrecognized fields, credentials, invalid types and prototype injection', () => {
  const hostile = '{"__proto__":{"polluted":true},"key":"secret","settings":true,' +
    '"prefs":{"__proto__":{"x":1},"constructor":1,"shake":"yes","fov":"weird","numbers":true},' +
    '"stats":{"kills":-3,"bad":"4","token":"secret"},"title":22,"exportedAt":-7,' +
    '"achievements":{"unlocked":{"a":-1},"progress":{"b":4.5}},' +
    '"blueprints":[{"prototype":2,"id":"one","items":[{"hostKey":"secret","dx":-1}]}],' +
    '"scenarios":{"fire":{"attempts":1,"completions":42}},"career":{"runs":3.2},"dailyBest":{"date":"bad"}}';
  const expected = {
    prefs: { numbers: true }, stats: { kills: 0 }, dailyBest: {}, career: { runs: 3 },
    achievements: { unlocked: { a: 0 }, progress: { b: 4 } },
    blueprints: [{ id: 'one', items: [{ dx: -1 }] }],
    scenarios: { fire: { attempts: 1, completions: 1 } },
  };
  assert.deepEqual(decodeProfile(packRaw(hostile)).data, expected);
  assert.deepEqual(decodeProfile(encodeProfile(JSON.parse(hostile))).data, expected);
  assert.equal({}.polluted, undefined);
});

test('malformed, corrupted, noncanonical and oversized profiles fail without throwing on decode', () => {
  const good = encodeProfile({ title: 'A' });
  const corrupt = good.slice(0, -1) + (good.endsWith('0') ? '1' : '0');
  assert.equal(decodeProfile(corrupt).error, 'checksum');
  assert.equal(decodeProfile(good.replace('EHP2.', 'EHP3.')).error, 'version');
  assert.equal(decodeProfile(' '.repeat(MAX_PROFILE_LENGTH + 1)).error, 'size');
  for (const value of [
    null, {}, 5, '', 'EHP1.', good.slice(0, -5), good + 'x', good.replace('ey', 'ex'),
    envelope('!'), envelope('abcd='), envelope('e31'), envelope('_w'), envelope('e3$'),
    packRaw('null'), packRaw('[]'), packRaw('{'), packRaw('{"blueprints":' + '['.repeat(12) + ']'.repeat(12) + '}'),
  ]) {
    const result = decodeProfile(value);
    assert.equal(result.ok, false);
    assert.ok(result.error);
  }
  assert.throws(() => encodeProfile({ blueprints: Array(5000).fill('a') }), RangeError);
  assert.throws(() => encodeProfile({ blueprints: Array(300).fill('a'.repeat(200)) }), RangeError);
  const cycle = {};
  cycle.data = cycle;
  assert.throws(() => encodeProfile({ blueprints: cycle }), RangeError);
});

function run(player, extra = {}) {
  return {
    player, board: 'classic', medal: 'silver', wave: 4, score: 100,
    seconds: 60, recordedAt: 500, ...extra,
  };
}

test('medal > wave > score > faster time > older record, independent of insertion order', () => {
  const rows = [
    run('Gold', { medal: 'gold', wave: 1 }),
    run('Wave', { wave: 5, score: 10 }),
    run('Score', { score: 101, seconds: 400 }),
    run('Time', { seconds: 59.9, recordedAt: 501 }),
    run('Early', { recordedAt: 499 }),
    run('Alpha'),
    run('Beta'),
    run('Bronze', { medal: 'bronze', wave: 99 }),
  ];
  const expected = rows.map(row => row.player);
  for (const order of [rows, rows.toReversed()]) {
    const store = createLeaderboard();
    for (const row of order) assert.ok(store.submit(row));
    assert.deepEqual(store.getBoard('classic').map(row => row.player), expected);
    assert.deepEqual(store.getBoard('classic', { limit: 2 }).map(row => row.player), expected.slice(0, 2));
    assert.deepEqual(store.getBoard('classic', { limit: 0 }), []);
    assert.deepEqual(store.getBoard('classic', { limit: -1 }), []);
  }
});

test('leaderboard keeps one personal best per board and protects IDs across players and boards', () => {
  const s = createLeaderboard();
  assert.ok(s.submit(run('Éloise', { id: 'one' })));
  assert.equal(s.submit(run('E\u0301loise', { id: 'two', score: 99 })), null);
  assert.equal(s.submit(run('ÉLOISE', { id: 'aaa' })), null);
  assert.equal(s.submit(run('Other', { id: 'one', score: 300 })), null);
  assert.equal(s.submit(run('Éloise', { id: 'one', board: 'endless' })), null);
  assert.ok(s.submit(run('éloise', { id: 'two', score: 101 })));
  assert.ok(s.submit(run('Éloise', { board: 'endless' })));
  assert.equal(s.getBoard('classic').length, 1);
  assert.equal(s.getPlayerBest('classic', ' Éloise ').id, 'two');
  assert.equal(s.getPlayerBest('endless', 'Éloise').score, 100);
  assert.equal(s.remove('one'), false);
  assert.equal(s.remove('two'), true);
  assert.equal(s.getPlayerBest('classic', 'éloise'), null);
  assert.deepEqual(s.listBoards(), ['endless']);
});

test('valid boards, exact allowed entry fields, numeric aspects and strict verification flag', () => {
  const s = createLeaderboard();
  for (const board of ['', 'daily:2026-02-29', 'scenario:', 'scenario:../x', 'scenario:__proto__', 'other']) {
    assert.equal(s.submit(run('A', { board })), null);
  }
  for (const entry of [null, {}, run(' '), run('x', { id: 'constructor' })]) assert.equal(s.submit(entry), null);
  const board = 'daily:2024-02-29';
  const entry = s.submit(run('  One\nTwo ', {
    id: 'my-id', board, title: 'Warden', hero: 'cog', aspect: 1, map: 'bad', stake: 12,
    wave: -10, score: 3.2, seconds: 10.54, medal: 'GOLD', date: '1999-12-10',
    recordedAt: 42, verified: 'true', key: 'private', extra: { pollution: true },
  }));
  assert.deepEqual(entry, {
    id: 'my-id', board, player: 'One Two', title: 'Warden', hero: 'cog', aspect: 1,
    map: 'glacier', stake: 5, wave: 0, score: 3, seconds: 10.54, medal: 'gold',
    date: '2024-02-29', recordedAt: 42, verified: false,
  });
  const scenario = s.submit(run('A', { board: 'scenario:hold_line', verified: true, aspect: 0 }));
  assert.equal(scenario.verified, true);
  assert.equal(scenario.aspect, 0);
  assert.deepEqual(s.listBoards(), [board, 'scenario:hold_line']);
  for (const map of ['marches', 'barge', 'hearthvein']) {
    const row = s.submit(run(map, { board: 'classic', map, aspect: 2 }));
    assert.deepEqual([row.map, row.aspect], [map, 2]);
  }
});

test('per-board retention, removal, pruning and detached results', () => {
  const s = createLeaderboard({ maxEntries: 2 });
  const first = s.submit(run('A'));
  s.submit(run('B', { wave: 5 }));
  s.submit(run('C', { wave: 6 }));
  assert.equal(s.remove(first.id), false);
  assert.equal(s.submit(run('D')), null);
  const b = s.getPlayerBest('classic', 'B');
  b.score = 0;
  s.getBoard('classic')[1].wave = 0;
  s.toJSON().entries[1].player = 'Wrong';
  const c = s.submit(run('C', { wave: 7 }));
  c.wave = 0;
  assert.equal(s.getPlayerBest('classic', 'C').wave, 7);
  assert.equal(s.getPlayerBest('classic', 'B').score, 100);
  assert.equal(s.getPlayerBest('classic', 'B').wave, 5);
  assert.equal(s.prune(), 0);
  assert.equal(createLeaderboard({ maxEntries: 0 }).submit(run('a')), null);
});

test('leaderboard JSON round-trip restores rankings, sanitizes records and honors smaller limits', () => {
  const source = createLeaderboard();
  source.submit(run('A'));
  source.submit(run('B', { wave: 5 }));
  source.submit(run('A', { board: 'scenario:ice', medal: 'gold' }));
  const json = JSON.stringify(source);
  const restored = createLeaderboard();
  assert.ok(restored.loadJSON(json));
  assert.deepEqual(restored.toJSON(), source.toJSON());
  for (const raw of ['bad', { version: 2, entries: [] }, null, {}]) {
    assert.equal(restored.loadJSON(raw), false);
    assert.deepEqual(restored.toJSON(), source.toJSON());
  }
  const one = createLeaderboard({ maxEntries: 1 });
  const raw = JSON.parse(json);
  raw.entries.reverse();
  raw.entries.push(null, run('C', { board: 'bad' }), run('B', { wave: 2 }));
  assert.ok(one.loadJSON(raw));
  assert.deepEqual(one.getBoard('classic').map(row => row.player), ['B']);
  assert.equal(one.getBoard('scenario:ice').length, 1);
  assert.ok(restored.submit(run('New')));
  assert.equal(restored.getBoard('classic').length, 3);
});

test('optional run score counts combat, support and resources with a bounded stake bonus', () => {
  const stats = { kills: 2, pvp: 1, dmg: 1000, heal: 500, scrap: 15 };
  assert.equal(computeRunScore(stats), 100);
  assert.equal(computeRunScore({ stats, stake: 50 }), 150);
  assert.equal(computeRunScore({ dmg: -2, scrap: Infinity, kills: '5' }), 0);
  assert.equal(computeRunScore(null), 0);
});
