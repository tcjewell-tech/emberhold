// The fifth and sixth Travelers' Tales: won by bots, the one thing each does, a checkpoint retry, and their speech.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGame, step, snapshot, spawnEnemy } from '../public/sim.js';
import { botInput } from '../public/bots.js';
import { loadMissionPacks, getMission, restoreCheckpoint, campaignSnapshot, campaignBotDirective, evaluateCampaignOutcome } from '../public/campaign.js';
import { MISSION_SCRIPTS, TRAVELER_JOURNAL, SPEAKERS } from '../public/campaign-lore.js';

await loadMissionPacks();

const T05 = 't05_barge_ghost', T06 = 't06_drowned_bell', TALES = [T05, T06];
const SEED = 101, DT = 1 / 60;
const newGame = (id, difficulty = 'keeper') => createGame(SEED, { campaign: { missionId: id, difficulty } });
const tick = s => step(s, s.heroes.map(h => botInput(s, h.i, true)), DT);
const crew = s => s.heroes.filter(h => h.team === s.campaign.team);
const phaseId = s => getMission(s.campaign.missionId).phases[s.campaign.phaseIndex].id;
const row = (s, id) => s.campaign.objectives.find(o => o.id === id);
const beaconOf = (s, id) => s.campaign.beacons.find(b => b.id === id);

/** Bots play until the named phase has begun. */
function reach(id, phase) {
  const s = newGame(id);
  for (let i = 0; phaseId(s) !== phase && s.phase !== 'over' && i < 60 * 600; i++) tick(s);
  assert.equal(phaseId(s), phase);
  return s;
}

/**
 * Nobody presses anything, for `seconds`: the crew stands where it is put (`at`, or a corner out of everybody's way) and
 * no new Tide lasts, so a rule of the tale can be watched by itself. `hold` keeps the phase from moving on.
 */
function still(s, seconds, { at, hold = true, keep = [] } = {}) {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    crew(s).forEach((h, k) => Object.assign(h, k === 0 && at ? { x: at.x, y: at.y } : { x: 700 + k * 30, y: 1700 }, { hp: h.max, alive: true }));
    s.enemies = s.enemies.filter(e => keep.includes(e.id));
    if (hold) s.campaign.rt.clock = 0;
    s.campaign.cutscene = undefined;
    step(s, {}, DT);
  }
}

function play(id, difficulty) {
  const s = newGame(id, difficulty);
  let peak = 0;
  for (let i = 0; i < 60 * 60 * 12 && s.phase !== 'over'; i++) {
    tick(s);
    if (i % 60 === 0) peak = Math.max(peak, Buffer.byteLength(snapshot(s)));
  }
  return { s, peak, result: evaluateCampaignOutcome(s), final: JSON.stringify(campaignSnapshot(s)) };
}

for (const id of TALES) {
  for (const difficulty of ['keeper', 'veteran']) {
    test(`${id} on ${difficulty}: bots win inside 12 minutes, twice the same, under 80 KB`, t => {
      const a = play(id, difficulty), b = play(id, difficulty);
      t.diagnostic(`${a.result.outcome} ${a.result.medal} ${a.result.stats.seconds}s ember ${a.result.stats.ember}% falls ${a.result.stats.deaths} peak ${a.peak} B`);
      assert.equal(a.result.outcome, 'victory', a.result.failure);
      assert.equal(a.final, b.final);
      assert.deepEqual(a.result, b.result);
      assert.ok(a.peak < 80 * 1024, `${a.peak} bytes`);
    });
  }

  test(`${id}: a checkpoint retry brings the tale back as the phase began`, () => {
    const s = newGame(id);
    for (let i = 0; s.campaign.checkpointPhase < 2 && s.phase !== 'over' && i < 60 * 600; i++) tick(s);
    const kept = () => ({ phase: s.campaign.phaseIndex, vars: structuredClone(s.campaign.rt.vars), cradle: s.campaign.cradle?.progress, objectives: campaignSnapshot(s).objectives });
    const at = kept();
    for (let i = 0; i < 600; i++) tick(s);
    s.campaign.cutscene = undefined;
    s.teams[s.campaign.team].ember.hp = 0;
    if (s.campaign.cradle) s.campaign.cradle.hp = -100;
    for (let i = 0; i < 5 && s.phase !== 'over'; i++) tick(s);
    assert.equal(s.campaign.outcome, 'defeat');
    assert.ok(restoreCheckpoint(s));
    assert.deepEqual(kept(), at);
    for (let i = 0; i < 60 * 600 && s.phase !== 'over'; i++) tick(s);
    assert.equal(s.campaign.outcome, 'victory', s.campaign.failure);
  });
}

test('t05 seats Kestrel, and t06 Loom and Vesper', () => {
  assert.deepEqual(crew(newGame(T05)).map(h => h.kind), ['cinder', 'kestrel', 'patch', 'cog', 'bramble']);
  assert.deepEqual(crew(newGame(T06)).map(h => h.kind), ['loom', 'dart', 'vesper', 'cog', 'forge']);
});

test('t05: a drop rides its belt until somebody stands on it', () => {
  const s = newGame(T05);
  still(s, 5, { hold: false });
  const crate = beaconOf(s, 'crate_1'), from = { x: crate.x, y: crate.y };
  still(s, 1, { hold: false });
  assert.ok(Math.abs(Math.hypot(crate.x - from.x, crate.y - from.y) - 70) < 3, `moved ${Math.hypot(crate.x - from.x, crate.y - from.y)}`);
  for (let i = 0; i < 90 && !crate.done; i++) still(s, DT, { at: crate, hold: false });
  assert.ok(crate.done);
  assert.equal(row(s, 'open').cur, 1);
});

test('t05: the belt carries the crate with nobody pushing it', () => {
  const s = reach(T05, 'carry');
  still(s, 2, { hold: false });
  assert.equal(s.campaign.cradle.carriers, 0);
  assert.ok(s.campaign.rt.travelled > 100, `travelled ${s.campaign.rt.travelled}`);
});

test('t05: under the captain\'s lamp, three rivets into the three nearest', () => {
  const s = reach(T05, 'carry');
  for (let i = 0; i < 30 * 60 && !beaconOf(s, 'lamp'); i++) still(s, DT, { hold: false });
  const lamp = beaconOf(s, 'lamp');
  assert.ok(lamp, 'no lamp');
  const foes = [60, 120, 180, 240].map(d => {
    const e = spawnEnemy(s, 'skitter', s.campaign.team, lamp.x + d, lamp.y);
    Object.assign(e, { hp: 5000, max: 5000, stun: 60 });
    return e;
  });
  const before = row(s, 'lamps').cur;
  for (let i = 0; i < 120 && beaconOf(s, 'lamp'); i++) still(s, DT, { at: lamp, keep: foes.map(e => e.id), hold: false });
  assert.equal(row(s, 'lamps').cur, before + 1);
  assert.deepEqual(foes.map(e => e.hp < 5000), [true, true, true, false]);
});

test('t05: a lamp nobody stands under goes out', () => {
  const s = reach(T05, 'carry');
  for (let i = 0; i < 30 * 60 && !beaconOf(s, 'lamp'); i++) still(s, DT, { hold: false });
  still(s, 10, { hold: false });
  assert.equal(beaconOf(s, 'lamp'), undefined);
});

test('t06: the bell goes on, goes dark, wants ringing, and loses the night if nobody comes', () => {
  const s = newGame(T06), bell = beaconOf(s, 'bell');
  still(s, 60);
  assert.equal(s.phase, 'day');
  assert.equal(s.campaign.outcome, null, 'a bell never rung waits');
  still(s, 2, { at: bell });
  assert.equal(beaconOf(s, 'bell').done, true);
  still(s, 26);
  assert.equal(beaconOf(s, 'bell').done, false);
  assert.match(beaconOf(s, 'bell').label, /^Ring it: \d+$/);
  still(s, 2, { at: bell });
  assert.equal(beaconOf(s, 'bell').done, true, 'rung again');
  still(s, 60);
  assert.equal(s.campaign.failure, 'The bell stopped, and nobody rowed');
});

test('t06: bots go to a dark bell, from a state and from a snapshot of it', () => {
  const s = reach(T06, 'two_bells');
  const dark = s.campaign.beacons.filter(b => b.kind === 'bell' && !b.done);
  assert.equal(s.campaign.beacons.filter(b => b.kind === 'bell').length, 2);
  assert.ok(dark.length > 0);
  for (const from of [s, JSON.parse(snapshot(s))]) {
    const sent = crew(from).map(h => campaignBotDirective(from, h.i)).filter(o => o && dark.some(b => b.x === o.x && b.y === o.y));
    assert.equal(sent.length, dark.length);
  }
});

test('the tales\' speech: every line short and plain, every trigger spoken, every speech used', () => {
  const source = readFileSync(join(import.meta.dirname, '../public/campaign-tales2.js'), 'utf8');
  const [first, second] = source.split('// ---------------------------------------------------------------- t06');
  const shared = ['first_blood', 'hero_down', 'ember_low', 'victory', 'defeat']; // said by tellers, guttering and the debrief
  for (const [id, voice, text] of [[T05, 'T05', first], [T06, 'T06', second]]) {
    const script = MISSION_SCRIPTS[id], keys = Object.keys(script.commsByTrigger);
    const asked = [...text.matchAll(new RegExp(`(?:${voice}\\(|tell\\(ctx, ${voice}, [^)]*?)'(\\w+)'`, 'g'))].map(m => m[1]);
    for (const trigger of [...asked, ...shared]) assert.ok(keys.includes(trigger), `${id}: no speech for ${trigger}`);
    for (const key of keys) assert.ok(shared.includes(key) || text.includes(`'${key}'`), `${id}: ${key} is never said`);
    for (const l of [...script.briefing, ...script.debriefing, ...Object.values(script.commsByTrigger).flat()]) {
      assert.ok(SPEAKERS[l.speaker], `${id}: ${l.speaker}`);
      assert.ok(l.text.length <= 140 && !l.text.includes('\u2014'), `${id}: ${l.text}`);
    }
    assert.ok(script.briefing.length >= 4 && script.briefing.length <= 8);
    for (const l of script.briefing) assert.ok(l.beat, `${id}: no beat for ${l.text}`);
    const page = TRAVELER_JOURNAL[id];
    assert.equal(page.missionId, id);
    assert.deepEqual(getMission(id).records, [page.id]);
  }
});
