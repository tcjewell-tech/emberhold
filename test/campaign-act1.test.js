// Book I's rules that a player's own pace can upset: the day skipped early, the marks out of order, the gifts a full fire
// hides, and a second press on Retry. Bots play to the phase, and the test sets up the moment itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step } from '../public/sim.js';
import { botInput } from '../public/bots.js';
import { CAMPAIGN_MISSIONS, TRAVELER_TALES, applyCampaignAction, evaluateCampaignOutcome, getMission, loadMissionPacks } from '../public/campaign.js';

const DT = 1 / 60;
await loadMissionPacks();
const launch = (missionId, more) => createGame(7, { campaign: { missionId, difficulty: 'keeper', ...more } });
const phase = (s) => getMission(s.campaign.missionId).phases[s.campaign.phaseIndex]?.id;
const row = (s, id) => s.campaign.objectives.find((o) => o.id === id);
const crew = (s) => s.heroes.filter((h) => h.team === s.campaign.team);
const idle = (s, seconds, inputs = {}) => { for (let i = 0; i < seconds * 60; i++) step(s, inputs, DT); };
function playTo(s, done, seconds = 600) {
  for (let i = 0; i < seconds * 60 && !done(s) && s.phase !== 'over'; i++) step(s, s.heroes.map((h) => botInput(s, h.i, true)), DT);
  assert.ok(done(s), `never came to it: ${s.campaign.missionId} is at ${phase(s)}`);
}

test('a day the first phase holds is held from the first tick, under the opening cutscene too', () => {
  let scenes = 0;
  for (const m of [...CAMPAIGN_MISSIONS, ...TRAVELER_TALES].filter((o) => o.phases[0].clock === 'held' && o.phases[0].begin !== 'night')) {
    const s = launch(m.id, { travelerPack: true, doctrine: 'alloy' });
    assert.equal(s.campaign.clock, 'held', m.id);
    step(s, {}, DT);
    if (s.campaign.cutscene) scenes++;
    assert.equal(s.campaign.clock, 'held', m.id);
  }
  assert.ok(scenes >= 9, `${scenes} of them open on a cutscene`);
});

test('c03: the run is inside 14 seconds only when all three marks are', () => {
  const visit = (s, id) => { const b = s.campaign.beacons.find((o) => o.id === id); crew(s).forEach((h) => Object.assign(h, { x: b.x, y: b.y })); idle(s, 0.6); };
  for (const [wait, want] of [[0, true], [20, false]]) {
    const s = launch('c03_the_mantle');
    applyCampaignAction(s, crew(s)[0].i, 'skipCutscene', true);
    visit(s, 'mark_field');
    assert.equal(row(s, 'swift').done, false, 'one of three');
    visit(s, 'mark_low');
    crew(s).forEach((h) => Object.assign(h, { x: 840, y: 2400 }));
    idle(s, wait);
    visit(s, 'mark_gate');
    assert.equal(s.campaign.rt.results.find((o) => o.id === 'swift').done, want, `after ${wait} s`);
  }
});

test('a marker put out in the middle of a phase has all its fields', () => {
  const s = launch('c03_the_mantle');
  playTo(s, () => phase(s) === 'crates' && s.campaign.beacons?.length);
  assert.ok('prog' in s.campaign.beacons[0]);
});

test('c04: a day skipped before the altar rises still has the red night on Night 3, under the Blood Moon', () => {
  const s = launch('c04_blood_moon');
  playTo(s, () => phase(s) === 'altar');
  s.structs.filter((st) => st.team === s.campaign.team).slice(3).forEach((st) => (st.hp = 0)); // too few works for the day's errand
  idle(s, 0.1, Object.fromEntries(s.heroes.map((h) => [h.i, { skipDay: true }])));
  playTo(s, () => s.campaign.comms || s.phase === 'night', 5);
  idle(s, 1);
  assert.deepEqual([s.phase, s.wave, s.eclipse, phase(s)], ['night', 3, 'blood_moon', 'red']);
});

test('c04: any of the six tears counts', () => {
  for (const kind of ['rush', 'fury', 'mend', 'surge', 'goldrush', 'unity']) {
    const s = launch('c04_blood_moon'), h = crew(s)[0];
    idle(s, 0.1);
    s.pickups.push({ id: s.nextId++, kind, x: h.x, y: h.y, ttl: 20 });
    idle(s, 0.2);
    assert.equal(row(s, 'tear').done, true, kind);
  }
});

test('c08: the Ember Kindling is the choice, whether the fire has room for it or not', () => {
  for (const [pick, want] of [['mend_ember', true], ['scrap', false]]) {
    const s = launch('c08_the_raid');
    playTo(s, () => phase(s) === getMission(s.campaign.missionId).phases.find((p) => p.objectives?.some((o) => o.id === 'chosen')).id);
    const dart = crew(s)[1], { ember } = s.teams[s.campaign.team];
    assert.equal(dart.kind, 'dart');
    dart.draft = { choices: ['scrap', 'mend_ember'], rerolls: 0, mastery: true };
    ember.hp = ember.max;
    idle(s, 0.1);
    step(s, { [dart.i]: { pick: dart.draft.choices.indexOf(pick) } }, DT);
    assert.equal(row(s, 'coal').done, want, pick);
  }
});

test('a double press on Retry is one retry, and a later one is another', () => {
  const s = launch('c04_blood_moon'), host = crew(s)[0].i, retry = () => applyCampaignAction(s, host, 'retryCheckpoint', true);
  idle(s, 2);
  s.teams[s.campaign.team].ember.hp = 0;
  idle(s, 0.1);
  assert.equal(s.campaign.outcome, 'defeat');
  assert.ok(retry().ok);
  idle(s, 0.2);
  assert.ok(retry().ok);
  assert.equal(evaluateCampaignOutcome(s).stats.retries, 1);
  idle(s, 2);
  retry();
  assert.equal(evaluateCampaignOutcome(s).stats.retries, 2);
});
