import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDraft, draftAct, draftTick, draftTurn, draftGone, draftView, heroFree, DRAFT_TIME } from '../public/draft.js';
import { ALL_HERO_IDS, HERO_IDS, MAP_IDS, TEAM_SIZE, teamOf } from '../public/sim.js';

const seats = (...slots) => slots.map((slot) => ({ slot, name: `P${slot}` }));
const make = (opts = {}) => createDraft({ seed: 7, teams: 2, players: seats(0, 1, 5, 6), ...opts });
const skipVote = (d) => draftTick(d, DRAFT_TIME);
const lock = (d, kind) => draftAct(d, draftTurn(d).slot, { type: 'lock', kind, aspect: 0 });

test('three of the maps are offered, and the seed alone settles which and a tie', () => {
  const a = make(), b = make();
  assert.deepEqual(a.maps, b.maps);
  assert.equal(new Set(a.maps).size, 3);
  assert.ok(a.maps.every((m) => MAP_IDS.includes(m)));
  draftAct(a, 0, { type: 'vote', map: 2 });
  draftAct(a, 1, { type: 'vote', map: 1 });
  skipVote(a);
  assert.equal(a.map, a.maps[[1, 2][7 % 2]]);
  for (const slot of [0, 1, 5, 6]) draftAct(b, slot, { type: 'vote', map: slot === 6 ? 0 : 1 });
  assert.equal(b.map, b.maps[1], 'the vote closes once everybody has voted');
});

test('one ban a team, then picks snake between the teams in seat order', () => {
  const d = make();
  skipVote(d);
  const order = d.order.map((t) => `${t.ban ? 'ban' : 'pick'}${t.slot}`);
  const [a, b] = teamOf(d.order[0].slot) === 0 ? [[0, 1], [5, 6]] : [[5, 6], [0, 1]];
  assert.deepEqual(order, [`ban${a[0]}`, `ban${b[0]}`, `pick${a[0]}`, `pick${b[0]}`, `pick${b[1]}`, `pick${a[1]}`]);
  assert.equal(make({ teams: 1, players: seats(0, 1) }).order.some((t) => t.ban), false, 'a lone team bans nothing');
});

test('out of turn, banned and repeated heroes are refused', () => {
  const d = make();
  assert.equal(draftAct(d, 0, { type: 'lock', kind: 'anvil', aspect: 0 }), false, 'not during the vote');
  skipVote(d);
  const first = draftTurn(d).slot, other = d.order[1].slot;
  assert.equal(draftAct(d, other, { type: 'lock', kind: HERO_IDS[0] }), false);
  assert.equal(draftAct(d, 9, { type: 'lock', kind: HERO_IDS[0] }), false, 'no such seat');
  assert.equal(draftAct(d, first, { type: 'lock', kind: 'nobody' }), false);
  assert.equal(draftAct(d, first, { type: 'lock', kind: HERO_IDS[0], aspect: 99 }), false);
  assert.ok(lock(d, HERO_IDS[0]));
  assert.equal(lock(d, HERO_IDS[0]), false, 'already banned');
  assert.equal(draftAct(d, other, { type: 'choose', kind: HERO_IDS[0] }), false, 'nor pointed at, or a ban that times out is wasted on it');
  assert.ok(lock(d, HERO_IDS[1]));
  assert.equal(lock(d, HERO_IDS[1]), false, 'banned for everybody');
  assert.ok(lock(d, HERO_IDS[2]));
  assert.ok(lock(d, HERO_IDS[2]), 'the other team may have it too');
  assert.equal(lock(d, HERO_IDS[2]), false, 'no repeat inside a team');
});

test('time out takes the chosen hero if free, else the first free one', () => {
  const d = make({ teams: 1, players: seats(0, 1, 2) });
  skipVote(d);
  draftAct(d, 0, { type: 'choose', kind: HERO_IDS[3], aspect: 0 });
  draftAct(d, 1, { type: 'choose', kind: HERO_IDS[3], aspect: 0 });
  draftTick(d, DRAFT_TIME);
  assert.equal(d.picks[0].kind, HERO_IDS[3]);
  draftTick(d, DRAFT_TIME);
  assert.equal(d.picks[1].kind, ALL_HERO_IDS.find((k) => k !== HERO_IDS[3]));
  draftTick(d, DRAFT_TIME - 1);
  assert.equal(draftView(d).clock, 1);
  draftTick(d, 1);
  assert.equal(d.phase, 'done');
});

test('a ban that times out takes the hero pointed at, which only its owner sees', () => {
  const d = make();
  skipVote(d);
  const { slot } = draftTurn(d);
  draftAct(d, slot, { type: 'choose', kind: HERO_IDS[4] });
  assert.equal(draftView(d, slot).hover, HERO_IDS[4]);
  assert.equal(draftView(d).hover, null);
  draftTick(d, DRAFT_TIME);
  assert.deepEqual(d.bans, [HERO_IDS[4]]);
  draftTick(d, DRAFT_TIME);
  assert.deepEqual(d.bans, [HERO_IDS[4]], 'nothing pointed at bans nothing');
});

test('every seat ends with a hero, no team twice, and nobody gets a banned one', () => {
  const d = createDraft({ seed: 3, teams: 3, players: seats(2, 7) });
  for (let i = 0; i < 99 && d.phase !== 'done'; i++) draftTick(d, DRAFT_TIME);
  assert.equal(d.phase, 'done');
  for (let team = 0; team < 3; team++) {
    const kinds = Array.from({ length: TEAM_SIZE }, (_, k) => d.picks[team * TEAM_SIZE + k].kind);
    assert.equal(new Set(kinds).size, TEAM_SIZE);
    assert.ok(kinds.every((k) => !d.bans.includes(k)));
  }
  assert.deepEqual(JSON.parse(JSON.stringify(d)), d, 'plain JSON');
});

test('a player who left is not waited for, unless everybody has left', () => {
  const d = make();
  for (const slot of [0, 1, 5]) draftAct(d, slot, { type: 'vote', map: 0 });
  draftGone(d, 6, true);
  assert.equal(d.phase, 'ban');
  const banner = draftTurn(d).slot;
  draftGone(d, banner, true);
  assert.notEqual(draftTurn(d).slot, banner);
  assert.equal(draftAct(d, banner, { type: 'lock', kind: HERO_IDS[0] }), false);
  draftGone(d, banner, false);
  assert.ok(draftAct(d, banner, { type: 'choose', kind: HERO_IDS[0] }));

  const alone = make({ players: seats(0) });
  draftGone(alone, 0, true);
  draftTick(alone, 1);
  assert.equal(alone.phase, 'map', 'the clock runs, so they can come back');
  assert.equal(heroFree(alone, 0, HERO_IDS[0]), true);
});
