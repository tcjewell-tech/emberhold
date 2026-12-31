// Act V (c13 to c16): bots win each mission, the one thing each is about does what it says, and a checkpoint or a second run brings it back.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as campaign from '../public/campaign.js';
import { MISSION_SCRIPTS, SALVAGE_RECORDS, getDialogue } from '../public/campaign-lore.js';
import { step, snapshot, campaignHelpers } from '../public/sim.js';
import { botInput } from '../public/bots.js';

const { createCampaignGame, restoreCheckpoint, campaignBotDirective, applyCampaignAction, getMission, PLACES } = campaign;
const IDS = ['c13_pear_whip', 'c14_mooring', 'c15_the_eighty_six', 'c16_three_weights'];
const DT = 1 / 60, TWELVE_MINUTES = 12 * 60;
const { spawnEnemy, hurtEnemy } = campaignHelpers;

before(() => campaign.loadMissionPacks());

const launch = (missionId, difficulty = 'keeper', seed = 101) => createCampaignGame(seed, { missionId, difficulty });
const phase = s => getMission(s.campaign.missionId).phases[s.campaign.phaseIndex].id;
const vars = s => s.campaign.rt.vars;
const objective = (s, id) => s.campaign.objectives.find(o => o.id === id);
const beacon = (s, id) => s.campaign.beacons.find(b => b.id === id);
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const tick = s => step(s, s.heroes.map(h => botInput(s, h.i, true)), DT);
const idle = s => step(s, s.heroes.map(h => ({ mx: 0, my: 0, aim: h.aim })), DT);
/** Every hero of ours well away from everything, standing still. */
const away = (s, at = { x: 1800, y: 420 }) => { for (const h of s.heroes) if (!h.out) Object.assign(h, { x: at.x, y: at.y, alive: true, hp: h.max }); };

function until(s, ok, seconds = 300, go = tick) {
  for (let i = 0; i < seconds * 60; i++) {
    if (ok(s)) return s;
    assert.equal(s.campaign.outcome, null, `ended early in ${phase(s)}: ${s.campaign.failure}`);
    go(s);
  }
  assert.fail(`still in ${phase(s)} after ${seconds} s`);
}
const reach = (s, id) => until(s, () => phase(s) === id && !s.campaign.cutscene, TWELVE_MINUTES);
const hush = s => { s.campaign.rt.queue = []; s.campaign.comms = undefined; };

for (const id of IDS) {
  for (const difficulty of ['keeper', 'veteran']) {
    test(`${id}, ${difficulty}: bots win it in under twelve minutes, on a small snapshot`, () => {
      const s = launch(id, difficulty);
      let peak = 0, ticks = 0;
      for (; !s.campaign.outcome && ticks < TWELVE_MINUTES * 60; ticks++) {
        tick(s);
        if (ticks % 60) continue;
        const seen = snapshot(s);
        peak = Math.max(peak, seen.length);
        for (const h of s.heroes) if (h.team === s.campaign.team) campaignBotDirective(JSON.parse(seen), h.i); // a touch player's page asks it on a snapshot
      }
      assert.equal(s.campaign.outcome, 'victory', `${phase(s)}: ${s.campaign.failure}`);
      assert.ok(peak < 80 * 1024, `${peak} bytes`);
      assert.deepEqual(getMission(id).records, [MISSION_SCRIPTS[id].recordUnlocked]);
    });
  }

  test(`${id}: two runs of one seed are the same`, () => {
    const run = () => {
      const s = launch(id, 'veteran', 77);
      for (let i = 0; i < 150 * 60 && !s.campaign.outcome; i++) tick(s);
      return JSON.stringify(s);
    };
    assert.equal(run(), run());
  });

  test(`${id}: every trigger asked for has speech, and all the speech is used`, () => {
    const source = readFileSync(join(import.meta.dirname, '../public/campaign-act5.js'), 'utf8'), say = `C${id.slice(1, 3)}`;
    const asked = new Set([...source.matchAll(new RegExp(`${say}(?:\\(|, )([^;\\n]*)`, 'g'))].flatMap(m => [...m[1].matchAll(/'([a-z_0-9]+)'/g)].map(q => q[1])));
    const told = { c15_the_eighty_six: ['stance_anvil', 'stance_dart', 'stance_patch', ...getMission(id).phases[0].beacons.map(b => b.id)], c16_three_weights: getMission(id).phases[0].beacons.map(b => b.id) }[id] ?? []; // named by a stance or a beacon
    const script = MISSION_SCRIPTS[id].commsByTrigger, shown = ['victory', 'defeat']; // the debrief shows these
    for (const t of told) assert.ok(getDialogue(id, t).length, t);
    for (const key of Object.keys(script)) assert.ok(asked.has(key) || told.includes(key) || shown.includes(key), `${key} is never said`);
    for (const m of source.matchAll(new RegExp(`(?:${say}\\(|tell\\(ctx, ${say}, )'([a-z_0-9]+)'`, 'g'))) assert.ok(getDialogue(id, m[1]).length, `${m[1]} has no speech`);
  });
}

test('the speech is short, has no long dashes, and each record belongs to its mission', () => {
  for (const [i, id] of IDS.entries()) {
    const m = MISSION_SCRIPTS[id], r = SALVAGE_RECORDS[m.recordUnlocked];
    for (const l of Object.values(m.commsByTrigger).flat()) assert.ok(l.text.length <= 140, l.text);
    for (const l of [...m.briefing, ...m.debriefing]) assert.ok(l.text.length <= 180, l.text);
    assert.doesNotMatch(JSON.stringify([m, r]), /[\u2013\u2014]/);
    assert.equal(r.index, 13 + i);
    assert.equal(r.unlockMissionId, id);
    assert.ok(r.marginNote);
  }
});

// ---------------------------------------------------------------- c13: Rootlight

const light = s => s.zones?.find(z => z.id === vars(s).lightId);

test('Rootlight comes up only at the turn, and slows, burns, mends and widens', () => {
  const s = reach(launch('c13_pear_whip'), 'worst');
  assert.equal(light(s), undefined);
  const fire = s.teams[0].ember, before = fire.hp;
  reach(s, 'rootlight');
  assert.ok(fire.hp < before, 'the hold is losing before it');

  s.enemies = [];
  s.structs.forEach(st => { if (st.type === 'turret') st.wait = 1e6; }); // no guns: only the light
  until(s, () => vars(s).light > 320, 10, idle);
  const first = vars(s).light, wall = s.structs.find(st => st.type === 'wall' && gap(st, fire) < 250);
  wall.hp = wall.max * 0.2;
  away(s, { x: 1800, y: 1900 });
  s.enemies = [];
  const near = spawnEnemy(s, 'breaker', 0, fire.x + 250, fire.y), far = spawnEnemy(s, 'breaker', 0, fire.x + 700, fire.y);
  assert.ok(gap(near, fire) < first);
  idle(s);
  assert.ok(gap(near, fire) >= first, 'none rises in it: it comes up at the rim');
  Object.assign(near, { x: fire.x + 300, y: fire.y + 20 });
  const nearHp = near.hp, farHp = far.hp, a = gap(near, fire), b = gap(far, fire), mended = wall.hp;
  for (let i = 0; i < 60; i++) idle(s);
  assert.ok(near.hp < nearHp, 'it burns');
  assert.equal(far.hp, farHp, 'and only inside');
  assert.ok(b - gap(far, fire) > 2 * (a - gap(near, fire)), 'it slows');
  assert.ok(wall.hp > mended, 'and works mend');
  until(s, () => s.campaign.rt.waves[0] >= 4, 60, idle);
  for (let i = 0; i < 60; i++) idle(s);
  assert.ok(vars(s).light > first + 20, 'a little wider with each wave');
});

test('a checkpoint in the light brings the light back', () => {
  const s = reach(launch('c13_pear_whip'), 'rootlight');
  until(s, () => vars(s).light > 360, 60);
  s.teams[0].ember.hp = 0;
  tick(s);
  assert.equal(s.campaign.outcome, 'defeat');
  assert.ok(restoreCheckpoint(s));
  assert.equal(phase(s), 'rootlight');
  assert.ok((vars(s).light ?? 0) < 340, 'as the phase began');
  until(s, () => vars(s).light > 340 && light(s)?.r > 340, 60);
  until(s, () => s.campaign.outcome === 'victory' || phase(s) === 'one_more');
});

// ---------------------------------------------------------------- c14: the capstans and the lines

test('a post is wound by walking round it, and faster than the crew alone', () => {
  const wind = walk => {
    const s = reach(launch('c14_mooring'), 'capstan'), post = beacon(s, 'post_north');
    for (let i = 0; i < 180; i++) {
      s.enemies = [];
      s.heroes.filter(h => !h.out).forEach(h => Object.assign(h, { x: 1800, y: 1000 }));
      if (walk) Object.assign(s.heroes[0], { x: post.x + Math.cos(i / 30) * 100, y: post.y + Math.sin(i / 30) * 100 });
      idle(s);
    }
    return post.prog;
  };
  const alone = wind(false), walked = wind(true);
  assert.ok(alone > 0 && walked > alone * 1.5, `${alone} ${walked}`);
});

test('a line slackens with a stake by it, tightens with a hero at it, and parts at nothing', () => {
  const s = reach(launch('c14_mooring'), 'lines'), run = (n, setup) => { for (let i = 0; i < n * 60; i++) { s.enemies = []; away(s); setup?.(); idle(s); } };
  assert.equal(s.eclipse, 'ash_storm');
  vars(s).taut = { north: 0.6, east: 0.6, west: 0.6 };
  const post = beacon(s, 'line_north');
  const spire = spawnEnemy(s, 'obelisk_bearer', 0, post.x + 90, post.y);
  spire.hexCd = 0.01;
  for (let i = 0; i < 120 && !s.zones?.some(z => z.kind === 'obelisk'); i++) { away(s); idle(s); }
  const stake = s.zones.find(z => z.kind === 'obelisk');
  assert.ok(stake, 'a stake is planted');
  assert.deepEqual(Object.keys(light(s)), Object.keys(stake), 'the light has the layout of any other zone');
  const at = { ...vars(s).taut };
  run(3);
  assert.ok(at.north - vars(s).taut.north > 2 * (at.east - vars(s).taut.east), 'the line by the stake goes first');
  run(10);
  assert.ok(s.zones.includes(stake), 'it does not go out by itself');

  const slack = vars(s).taut.east;
  run(3, () => Object.assign(s.heroes[0], { x: 2040 + 70, y: 1950 }));
  assert.ok(vars(s).taut.east > slack, 'a hero at the post tightens it');

  const broken = objective(s, 'stakes').cur;
  run(3, () => Object.assign(s.heroes[0], { x: stake.x + 30, y: stake.y }));
  assert.ok(!s.zones.includes(stake) && objective(s, 'stakes').cur === broken + 1, 'a stake comes out by hand');

  objective(s, 'fathoms').cur = 4;
  Object.assign(vars(s), { parted: {}, taut: { north: 0.001, east: 0.9, west: 0.9 } });
  run(0.2);
  assert.ok(vars(s).parted.north > 0 && objective(s, 'fathoms').cur < 3, 'a parted line takes her back up');
  vars(s).taut = { north: 0, east: 0.001, west: 0.001 };
  for (let i = 0; i < 30 && !s.campaign.outcome; i++) { away(s); idle(s); }
  assert.equal(s.campaign.outcome, 'defeat', 'with no line left there is no barge');
  restoreCheckpoint(s);
  assert.equal(phase(s), 'lines');
  assert.deepEqual(vars(s).taut, { north: 0.7, east: 0.7, west: 0.7 });
});

test('only Cog can tell it to hold still, until it has waited long enough', () => {
  const s = reach(launch('c14_mooring'), 'nell'), stand = (k, n) => { for (let i = 0; i < n * 60 && phase(s) === 'nell'; i++) { s.enemies = []; away(s); Object.assign(s.heroes[k], PLACES.well); idle(s); } };
  stand(0, 15);
  assert.equal(phase(s), 'nell');
  stand(3, 6);
  assert.equal(phase(s), 'home');
});

// ---------------------------------------------------------------- c15: the Chorus

const chorus = s => s.enemies.find(e => e.type === 'chorus' && !e.dead);

test('the Chorus gets up again from anything, and only the names quiet it', () => {
  const s = reach(launch('c15_the_eighty_six'), 'chorus');
  assert.ok(!s.spawn.some(sp => sp.type === 'chorus'), 'it does not come with the pack');
  hurtEnemy(s, chorus(s), 1e9, 0, 0);
  tick(s);
  assert.ok(chorus(s), 'no gun kills it');
  assert.equal(objective(s, 'down').cur, 1);
  chorus(s).hp = 1;
  tick(s);
  assert.ok(chorus(s).hp > chorus(s).max * 0.4, 'nor a slow death');
  until(s, () => phase(s) === 'manifest', 5);

  hurtEnemy(s, chorus(s), 1e9, 0, 0);
  tick(s);
  assert.ok(chorus(s));
  until(s, () => objective(s, 'list').done, 30);
  const settle = (setup, n = 3) => { const from = objective(s, 'names').cur; for (let i = 0; i < n * 60; i++) { s.enemies = s.enemies.filter(e => e.type === 'chorus' || e.keep); away(s); setup(); idle(s); } return objective(s, 'names').cur - from; };
  const orrin = s.heroes[0], here = () => Object.assign(orrin, { x: chorus(s).x + 120, y: chorus(s).y });
  assert.equal(settle(() => {}), 0, 'nobody reads from the hill');
  assert.ok(settle(here) > 4, 'Orrin reads beside it');
  const size = chorus(s).hp;
  const foe = spawnEnemy(s, 'breaker', 0, 0, 0);
  foe.keep = true;
  assert.equal(settle(() => { here(); Object.assign(foe, { x: orrin.x + 40, y: orrin.y, hp: foe.max }); }, 1), 0, 'not with something at his back');
  s.enemies = s.enemies.filter(e => e !== foe);

  s.teams[0].ember.hp = 0; // and all of it comes back with a checkpoint
  tick(s);
  restoreCheckpoint(s);
  assert.equal(phase(s), 'manifest');
  assert.equal(objective(s, 'names').cur, 0);
  assert.equal(chorus(s).id, vars(s).chorus);
  until(s, () => objective(s, 'names').cur > 40, 120);
  assert.ok(chorus(s).hp < size, 'it is smaller for every name');
  until(s, () => objective(s, 'names').done, 120);
  assert.ok(!chorus(s) && s.campaign.cutscene?.id === 'c15_all_hands');
});

test('the Sovereign does not come on Night 30, and nothing makes it', () => {
  const s = launch('c15_the_eighty_six');
  let seen = false;
  until(s, () => (seen ||= s.enemies.some(e => e.type === 'sovereign'), phase(s) === 'chorus'), 200);
  assert.equal(seen, false);
});

// ---------------------------------------------------------------- c16: three lamps

test('three lamps lit in one breath stay lit, and two of them gutter and bring the whole Tide up in the third', () => {
  const s = reach(launch('c16_three_weights'), 'breath'), seats = ['lamp_rise', 'lamp_point', 'lamp_step'].map(id => beacon(s, id));
  const blow = () => { s.campaign.rt.hornCd = 0; assert.ok(applyCampaignAction(s, 0, { type: 'triggerHorn', call: 'level' }).ok); };
  const stand = (n, at) => { for (let i = 0; i < n * 60 && phase(s) === 'breath'; i++) { s.enemies = []; away(s); at.forEach((b, k) => Object.assign(s.heroes[k], { x: b.x, y: b.y })); idle(s); } };
  stand(8, seats.slice(0, 2));
  assert.ok(seats.every(b => !b.done && !b.prog), 'nothing catches without the note');
  blow();
  stand(2, seats.slice(0, 2));
  assert.deepEqual(seats.map(b => b.done), [true, true, false]);

  let risen = [];
  for (let i = 0; i < 5 * 60 && seats[0].done; i++) {
    away(s); seats.slice(0, 2).forEach((b, k) => Object.assign(s.heroes[k], { x: b.x, y: b.y }));
    const was = new Set(s.enemies.map(e => e.id));
    idle(s);
    risen.push(...s.enemies.filter(e => !was.has(e.id)));
  }
  assert.ok(seats.every(b => !b.done), 'they gutter');
  assert.ok(risen.length >= 12 && risen.every(e => gap(e, seats[2]) < 420), 'all of it in the dark one');

  for (const at of [seats.slice(0, 2)]) stand(3, at);
  blow();
  stand(2, seats);
  assert.equal(phase(s), 'both_hands');
  assert.equal(objective(s, 'first').done, false, 'that was the second call');
});

test('Cog goes to the lamp of a hero whose player has walked away', () => {
  const s = reach(launch('c16_three_weights'), 'breath'), patch = s.heroes.find(h => h.i % 5 === 2);
  until(s, () => phase(s) !== 'breath', 240, v => step(v, v.heroes.map(h => (h === patch ? { mx: 0, my: 0, aim: h.aim } : botInput(v, h.i, true))), DT));
});

test('the seats are equal: each captain has as many lines, and the same share of the morning', () => {
  const { commsByTrigger: c } = MISSION_SCRIPTS.c16_three_weights, by = who => c.morning.filter(l => l.speaker === who).length;
  assert.equal(new Set(['seat_rise', 'seat_point', 'seat_step'].map(t => c[t].length)).size, 1);
  assert.deepEqual([by('dessa'), by('corin'), by('tamsin')], [1, 1, 1]);
});

test('the Mire-Dragger pulls the blue lamp over, hands hold it up, and dark it brings up the whole Tide', () => {
  const s = reach(launch('c16_three_weights'), 'shallows');
  const hold = (n, k) => { for (let i = 0; i < n * 60 && !s.campaign.outcome; i++) { s.enemies = s.enemies.filter(e => e.id === vars(s).dragger); away(s); for (let j = 0; j < k; j++) Object.assign(s.heroes[j], { x: 2560, y: 2230, hp: 1e6 }); idle(s); } };
  const start = vars(s).lean;
  hold(5, 0);
  const over = vars(s).lean;
  assert.ok(over > start);
  hold(5, 2);
  assert.ok(vars(s).lean < over);
  hold(30, 0);
  assert.equal(vars(s).out, true);
  s.enemies = s.enemies.filter(e => e.id === vars(s).dragger);
  for (let i = 0; i < 9 * 60; i++) { away(s); idle(s); }
  assert.ok(s.enemies.length > 8);
  hold(14, 2);
  assert.equal(vars(s).out, false, 'hands and the note light it again');
});
