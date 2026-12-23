// Playtest gate for the Prologue and Act I: all seven missions by bots alone, headless and over the real server.
// The headless runs go on worker threads (this file is its own worker), each mission played twice from one seed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { startServer } from '../server.js';
import { createUnpacker } from '../public/net.js';
import { createGame, step, snapshot, TEAM_SIZE } from '../public/sim.js';
import { botInput } from '../public/bots.js';
import { parseReplay } from '../public/replay.js';
import { createSound } from '../public/sound.js';
import { campaignCues } from '../public/campaign-sound.js';
import * as campaign from '../public/campaign.js';

const { getMission, loadMissionPacks, createCampaignGame, evaluateCampaignOutcome, restoreCheckpoint, campaignSnapshot, CAMPAIGN_FILMS } = campaign;
const MISSIONS = ['p1_cradle', 'p2_first_night', 'p3_sundering', 'c01_landfall', 'c02_the_count', 'c03_the_mantle', 'c04_blood_moon'];
const CANON = ['p2_first_night', 'p3_sundering', 'c02_the_count', 'c04_blood_moon'];
const SPECIALISTS = ['leech', 'sapper', 'hexer', 'burrower'];
const DIFFS = ['keeper', 'veteran'];
const SEED = 101, DT = 1 / 60, MAX_TICKS = 60 * 60 * 20;
const PACKS = ['campaign-prologue.js', 'campaign-act1.js'];

const BARE = Object.fromEntries(MISSIONS.map((id) => [id, getMission(id)]));
const LOAD = await loadMissionPacks();
const tick = (s) => step(s, s.heroes.map((h) => botInput(s, h.i, true)), DT);
const newGame = (id, difficulty) => createGame(SEED, { campaign: { missionId: id, difficulty } });

/** One whole mission by bots, and everything the tests ask about it. Plain data, so it crosses from a worker. */
function play(id, difficulty) {
  const names = new Set(createSound().names), s = newGame(id, difficulty);
  const out = { phases: [], comms: new Set(), badCues: new Set(), cues: 0, peak: 0, specialists: new Set(), frost: 0, enemies: 0 };
  let prev, i = 0;
  const look = () => {
    const now = JSON.parse(JSON.stringify(campaignSnapshot(s)));
    for (const cue of campaignCues(prev, now)) { out.cues++; if (!names.has(cue)) out.badCues.add(cue); }
    if (now.comms) out.comms.add(now.comms.id);
    prev = now;
  };
  look();
  for (; i < MAX_TICKS && s.phase !== 'over'; i++) {
    tick(s);
    if (!out.phases.includes(s.campaign.phaseIndex)) out.phases.push(s.campaign.phaseIndex);
    out.enemies = Math.max(out.enemies, s.enemies.length + (id === 'p1_cradle' ? s.spawn.length : 0));
    for (const e of s.enemies) {
      if (SPECIALISTS.includes(e.type)) out.specialists.add(e.type);
      if (e.elite === 'frost') out.frost++;
    }
    if (i % 2 === 0) look();
    if (i % 30 === 0) out.peak = Math.max(out.peak, Buffer.byteLength(snapshot(s)));
  }
  look();
  out.peak = Math.max(out.peak, Buffer.byteLength(snapshot(s)));
  return {
    ...out, comms: out.comms.size, badCues: [...out.badCues], specialists: [...out.specialists], ticks: i,
    outcome: s.campaign.outcome, failure: s.campaign.failure ?? null, stuck: s.campaign.phaseLabel, wave: s.wave,
    result: evaluateCampaignOutcome(s), final: JSON.stringify(s.campaign),
  };
}

/** Run to the second phase and a little on, break the hold, take the checkpoint back and finish. */
function retry(id) {
  const s = newGame(id, 'keeper');
  let i = 0, kept = null;
  while (i++ < MAX_TICKS && s.phase !== 'over' && !kept) {
    tick(s);
    if (s.campaign.checkpointPhase >= 1) kept = { phaseIndex: s.campaign.phaseIndex, t: s.t, structs: s.structs.length, objectives: campaignSnapshot(s).objectives };
  }
  if (!kept) return { error: `never reached a second checkpoint (${s.campaign.outcome})` };
  for (let k = 0; k < 120 || s.campaign.cutscene; k++) tick(s); // a cutscene stops the match, defeat check and all
  // Force a defeat where the phase allows one; a phase that keeps the Ember safe is retried mid-way instead.
  // Well below zero: a carried cradle mends before the defeat check, so exactly 0 would live.
  const safe = getMission(id).phases[s.campaign.phaseIndex].emberSafe === true && !s.campaign.cradle;
  if (s.campaign.cradle) s.campaign.cradle.hp = -100; else s.teams[s.campaign.team].ember.hp = 0;
  for (let k = 0; k < 10 && s.phase !== 'over'; k++) tick(s);
  const forced = s.campaign.outcome;
  const ok = restoreCheckpoint(s);
  const back = { phaseIndex: s.campaign.phaseIndex, t: s.t, structs: s.structs.length, objectives: campaignSnapshot(s).objectives };
  const alive = { outcome: s.campaign.outcome, phase: s.phase, ember: s.teams[s.campaign.team].ember.hp };
  while (i++ < MAX_TICKS && s.phase !== 'over') tick(s);
  return { safe, forced, ok, kept, back, alive, outcome: s.campaign.outcome, failure: s.campaign.failure ?? null, retries: s.campaign.rt.retries };
}

if (!isMainThread) {
  const { kind, id, difficulty } = workerData;
  parentPort.postMessage(kind === 'retry' ? retry(id) : [play(id, difficulty), play(id, difficulty)]);
} else {
  suite();
}

function suite() {
  let free = Math.max(1, availableParallelism() - 1);
  const waiting = [];
  const job = async (data) => {
    if (free) free--; else await new Promise((r) => waiting.push(r));
    try {
      return await new Promise((resolve, reject) => {
        const w = new Worker(new URL(import.meta.url), { workerData: data });
        w.once('message', resolve).once('error', reject).once('exit', (code) => code && reject(new Error(`worker exit ${code}`)));
      });
    } finally {
      const next = waiting.shift();
      if (next) next(); else free++;
    }
  };
  const runs = new Map(), retries = new Map();
  const start = () => {
    if (runs.size) return;
    for (const difficulty of DIFFS) for (const id of MISSIONS) runs.set(`${id}/${difficulty}`, job({ id, difficulty }));
    for (const id of MISSIONS) retries.set(id, job({ kind: 'retry', id }));
  };

  test('loadMissionPacks loaded the Prologue and Act I packs', () => {
    for (const f of PACKS) assert.ok(LOAD.loaded.includes(f), `${f} not loaded (missing: ${LOAD.missing})`);
    for (const id of MISSIONS) {
      const shape = (m) => JSON.stringify([m.phases.map((p) => p.id), m.phases.flatMap((p) => p.triggers ?? []), m.triggers, Object.keys(m.hooks)]);
      assert.notEqual(shape(getMission(id)), shape(BARE[id]), `${id} is still the bare mission`);
    }
  });

  for (const difficulty of DIFFS) {
    for (const id of MISSIONS) {
      test(`headless ${id} on ${difficulty}: victory, every phase, speech, sounds, size, determinism`, async (t) => {
        start();
        const [a, b] = await runs.get(`${id}/${difficulty}`);
        const secs = a.result.stats.seconds, st = a.result.stats;
        t.diagnostic(`ROW ${id} ${difficulty}: ${a.outcome} ${a.result.medal} ${secs}s phases ${a.phases.length}/${getMission(id).phases.length} peak ${(a.peak / 1024).toFixed(1)}KB comms ${a.comms} cues ${a.cues} deaths ${st.deaths} ember ${st.ember}% kills ${st.kills} missed-optional [${a.result.objectives.filter((o) => !o.done).map((o) => o.id)}]`);
        assert.equal(a.outcome, 'victory', `${id} seed ${SEED}: ${a.failure ?? `stuck in ${a.stuck}`}`);
        assert.deepEqual(a.phases, getMission(id).phases.map((_, i) => i), 'every phase, in order');
        for (const o of a.result.objectives) if (!o.optional) assert.ok(o.done, `objective ${o.id} not done`);
        assert.ok(a.comms > 0, 'no speech');
        assert.ok(a.cues > 0);
        assert.deepEqual(a.badCues, [], 'campaignCues named a sound createSound does not have');
        assert.ok(a.peak < 80 * 1024, `${a.peak} bytes`);
        assert.equal(a.final, b.final, 's.campaign differs between two runs of one seed');
        assert.deepEqual(a.result, b.result);
        assert.equal(a.ticks, b.ticks);
      });
    }
  }

  for (const difficulty of DIFFS) {
    test(`canon on ${difficulty}: no specialists, no Frost Crowned in 187 D., nothing rises on Day 1`, async () => {
      start();
      const of = async (id) => (await runs.get(`${id}/${difficulty}`))[0];
      for (const id of CANON) assert.deepEqual((await of(id)).specialists, [], id);
      for (const id of ['p2_first_night', 'p3_sundering']) assert.equal((await of(id)).frost, 0, id);
      assert.equal((await of('p1_cradle')).enemies, 0, 'p1_cradle is Day 1');
    });
  }

  for (const id of ['p1_cradle', 'p2_first_night']) {
    test(`canon: Breakwater Blocks raises no Wall in ${id} (no Walls before Day 3)`, () => {
      const s = createCampaignGame(SEED, { missionId: id, upgrades: ['breakwater_blocks'] });
      assert.equal(s.structs.filter((st) => st.type === 'wall').length, 0, `${id} seed ${SEED}`);
    });
  }

  test('canon: the films sit where the story puts them', () => {
    assert.equal(CAMPAIGN_FILMS.crossing.mission, 'p1_cradle');
    assert.equal(getMission('p1_cradle').film.start, 'crossing');
    assert.equal(getMission('c01_landfall').film.end, 'greenstep');
    assert.equal(getMission('c01_landfall').film.start, undefined);
  });

  for (const id of MISSIONS) {
    test(`checkpoint retry in ${id} restores cleanly and finishes to victory`, async (t) => {
      start();
      const r = await retries.get(id);
      assert.equal(r.error, undefined);
      t.diagnostic(`RETRY ${id}: phase ${r.kept.phaseIndex}, forced ${r.forced ?? 'none (mid-phase retry)'}, then ${r.outcome}`);
      assert.ok(r.ok, 'restoreCheckpoint refused');
      assert.equal(r.forced, r.safe ? null : 'defeat', 'the forced failure');
      assert.deepEqual(r.back, r.kept);
      assert.deepEqual([r.alive.outcome, r.alive.phase === 'over', r.alive.ember > 0], [null, false, true]);
      assert.equal(r.outcome, 'victory', `${id} seed ${SEED}: ${r.failure}`);
      assert.equal(r.retries, 1);
    });
  }

  server();
}

// ---------------------------------------------------------------- the real server

async function connect(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  ws.binaryType = 'arraybuffer';
  let waiting = [];
  const feed = createUnpacker((m) => { waiting = waiting.filter((w) => !(w.pred(m) && (w.resolve(m), true))); });
  ws.addEventListener('message', (ev) => feed(ev.data));
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', () => reject(new Error('could not connect'))); });
  const next = (pred, what = 'a message', ms = 15000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${what}`)), ms);
    waiting.push({ pred, resolve: (m) => (clearTimeout(timer), resolve(m)) });
  });
  const send = (m) => ws.send(JSON.stringify(m));
  const ask = (m, type) => { const answer = next((r) => r.t === type, `${type} after ${m.t}`); send(m); return answer; };
  const state = (ok = () => true, what = 'a state') => next((m) => m.t === 'state' && ok(m.s), what).then((m) => m.s);
  const act = (action, call) => ask({ t: 'campaignAction', action, call }, 'campaignResult');
  return { ws, next, send, ask, state, act };
}

async function serve(t) {
  const srv = await startServer({ port: 0 });
  t.after(async () => { await srv.close(); });
  return srv.port;
}

function server() {
  test('server, solo: p1_cradle launches, cutscene and speech move on, the horn sounds, bad actions are refused', async (t) => {
    const port = await serve(t), host = await connect(port);
    const joined = host.next((m) => m.t === 'joined'), first = host.state((s) => s.campaign, 'a campaign state');
    const room = await host.ask({ t: 'startCampaign', key: 'host', playerName: 'Wren', missionId: 'p1_cradle', difficulty: 'keeper' }, 'roomJoined');
    assert.equal(room.campaign, 'p1_cradle');
    assert.equal((await joined).slot, getMission('p1_cradle').team * TEAM_SIZE + getMission('p1_cradle').hero);
    assert.equal((await first).campaign.missionId, 'p1_cradle');
    const playing = await host.state((s) => s.campaign.cutscene, 'the opening cutscene');
    assert.ok(playing.campaign.cutscene.skippable);
    assert.equal((await host.act('skipCutscene')).ok, true);
    const talking = await host.state((s) => !s.campaign.cutscene && s.campaign.comms, 'speech');
    assert.equal((await host.act('advanceComms')).ok, true);
    await host.state((s) => s.campaign.comms?.id !== talking.campaign.comms.id, 'the next line');
    assert.equal((await host.act('triggerHorn', 'hearth')).ok, true);
    const called = await host.state((s) => s.teams[0].ping, 'the call');
    assert.equal(called.teams[0].ping.kind, 'defend');
    assert.equal((await host.act('triggerHorn', 'hearth')).error, 'cooling');
    for (const [action, call, error] of [['win', undefined, 'bad'], [{ type: '__proto__' }, undefined, 'bad'], ['triggerHorn', 'level', 'no_such_call'], ['triggerHorn', 'nope', 'bad'], ['requestNext', undefined, 'not_won']]) {
      assert.equal((await host.act(action, call)).error, error, JSON.stringify(action));
    }
    assert.equal((await host.ask({ t: 'roomConfig', mutators: { startScrap: 500 } }, 'denied')).why, 'campaign');
    host.send({ t: 'input', ping: 'campaign_retry_checkpoint' }); // a client cannot write the sim's own order word
    const later = await host.state((s) => s.t > called.t + 0.5, 'a later state');
    assert.equal(later.campaign.phaseIndex, called.campaign.phaseIndex);
  });

  test('server, co-op: a guest drops into c01_landfall, blows the horn, is refused host actions, and the replay parses', async (t) => {
    const port = await serve(t), host = await connect(port);
    const lobby = host.next((m) => m.t === 'lobby' && m.room !== 'MAIN');
    host.send({ t: 'startCampaign', key: 'host', playerName: 'Wren', missionId: 'c01_landfall', difficulty: 'veteran', maxPlayers: 2 });
    const { room: code } = await lobby;
    const guest = await connect(port);
    assert.equal((await guest.ask({ t: 'join', slot: 12, code, key: 'guest', playerName: 'Nell' }, 'joined')).slot, 12);
    await guest.state((s) => s.campaign?.missionId === 'c01_landfall', 'the mission');
    for (const action of ['skipCutscene', 'retryCheckpoint', 'requestNext']) assert.equal((await guest.act(action)).error, 'not_host', action);
    assert.equal((await guest.act('triggerHorn', 'well')).ok, true);
    const called = await host.state((s) => s.teams[2].ping, 'the guest\'s call');
    assert.deepEqual([called.teams[2].ping.by, called.teams[2].ping.kind], [12, 'core']);
    const { replay } = await host.ask({ t: 'getReplay' }, 'replay');
    const parsed = parseReplay(replay);
    assert.ok(parsed.ok, parsed.error);
    assert.equal(parsed.replay.opts.campaign.missionId, 'c01_landfall');
  });
}
