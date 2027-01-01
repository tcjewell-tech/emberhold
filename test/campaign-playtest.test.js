// Playtest gate for the whole campaign: every mission of both books and the Travelers' Tales by bots alone,
// headless and over the real server, and the saves, the EHP2. profile and the campaign trophies they feed.
// The headless runs go on worker threads (this file is its own worker), each mission played twice from one seed, side by side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { startServer } from '../server.js';
import { createUnpacker } from '../public/net.js';
import { createGame, step, snapshot, campaignHelpers, TEAM_SIZE } from '../public/sim.js';
import { EXTRA_RELICS } from '../public/content.js';
import { botInput } from '../public/bots.js';
import { parseReplay, createReplayPlayer } from '../public/replay.js';
import { createSound } from '../public/sound.js';
import { campaignCues } from '../public/campaign-sound.js';
import { createAchievementStore } from '../public/achievements.js';
import * as campaign from '../public/campaign.js';

const { getMission, loadMissionPacks, createCampaignGame, evaluateCampaignOutcome, restoreCheckpoint, campaignSnapshot, createCampaignStore, CAMPAIGN_FILMS, MISSION_IDS, TALE_IDS, RECORD_IDS, TALE_RECORD_IDS, DOCTRINE_IDS } = campaign;
const LATE = ['c05_wellfire', 'c06_the_anvil', 'c07_colossus', 'c08_the_raid', 'c09_matriarch', 'c10_the_stakes']; // Acts II and III
const ACT4 = ['c11_sovereign', 'c12_citadel'];
const MISSIONS = [...MISSION_IDS, ...TALE_IDS];
const CANON = ['p2_first_night', 'p3_sundering', 'c02_the_count', 'c04_blood_moon', ...LATE];
const RETRY_AT = { c07_colossus: 2, c09_matriarch: 3, c12_citadel: 5, t04_iron_and_void: 4 }; // go back into the Tyrant fight itself, not only the first night
const SPECIALISTS = ['leech', 'sapper', 'hexer', 'burrower'];
const DIFFS = ['keeper', 'veteran'];
const SEED = 101, DT = 1 / 60, MAX_TICKS = 60 * 60 * 20;
const PACKS = ['campaign-prologue.js', 'campaign-act1.js', 'campaign-act2.js', 'campaign-act3.js', 'campaign-act4.js', 'campaign-tales.js', 'campaign-act5.js', 'campaign-act6.js', 'campaign-tales2.js'];

const BARE = Object.fromEntries(MISSIONS.map((id) => [id, getMission(id)]));
const LOAD = await loadMissionPacks();
const tick = (s) => step(s, s.heroes.map((h) => botInput(s, h.i, true)), DT);
/** Act VI and its tales take the three doctrines in turn, so that each is played. The engine drops it anywhere else. */
const newGame = (id, difficulty) => createGame(SEED, { campaign: { missionId: id, difficulty, doctrine: DOCTRINE_IDS[MISSIONS.indexOf(id) % 3] } });

/** One whole mission by bots, and everything the tests ask about it. Plain data, so it crosses from a worker. */
function play(id, difficulty) {
  const names = new Set(createSound().names), s = newGame(id, difficulty);
  const out = { phases: [], comms: new Set(), badCues: new Set(), cues: 0, peak: 0, specialists: new Set(), frost: 0, enemies: 0, drafts: new Set(), extraRelics: new Set() };
  const saw = { enemies: new Set(), works: new Set(), shrines: new Set(), eclipses: new Set(), convoy: false };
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
    for (const h of s.heroes) {
      if (h.draft && !h.draft.mastery) out.drafts.add(`${h.i}:${h.draft.choices}`);
      for (const id of [...(h.draft?.choices ?? []), ...h.relics, ...(h.empowered ?? [])]) if (id in EXTRA_RELICS) out.extraRelics.add(id);
    }
    for (const e of s.enemies) saw.enemies.add(e.type);
    for (const st of s.structs) saw.works.add(st.type);
    if (s.shrine) saw.shrines.add(s.shrine.kind);
    if (s.eclipse) saw.eclipses.add(s.eclipse);
    saw.convoy ||= Boolean(s.convoy);
    if (i % 2 === 0) look();
    if (i % 30 === 0) out.peak = Math.max(out.peak, Buffer.byteLength(snapshot(s)));
  }
  look();
  out.peak = Math.max(out.peak, Buffer.byteLength(snapshot(s)));
  return {
    ...out, comms: out.comms.size, badCues: [...out.badCues], specialists: [...out.specialists], drafts: out.drafts.size, extraRelics: [...out.extraRelics], ticks: i,
    outcome: s.campaign.outcome, failure: s.campaign.failure ?? null, stuck: s.campaign.phaseLabel, wave: s.wave,
    result: evaluateCampaignOutcome(s), final: JSON.stringify(s.campaign),
    map: s.map, kinds: s.heroes.filter((h) => h.team === s.campaign.team).map((h) => h.kind), pack: s.campaign.travelerPack, canonLock: s.campaign.canonLock,
    saw: { ...Object.fromEntries(['enemies', 'works', 'shrines', 'eclipses'].map((k) => [k, [...saw[k]]])), convoy: saw.convoy },
  };
}

/** Run to the second phase and a little on, break the hold, take the checkpoint back and finish. */
function retry(id) {
  const s = newGame(id, 'keeper');
  let i = 0, kept = null;
  while (i++ < MAX_TICKS && s.phase !== 'over' && !kept) {
    tick(s);
    if (s.campaign.checkpointPhase >= (RETRY_AT[id] ?? 1)) kept = { phaseIndex: s.campaign.phaseIndex, t: s.t, structs: s.structs.length, objectives: campaignSnapshot(s).objectives, vars: structuredClone(s.campaign.rt.vars) };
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
  const back = { phaseIndex: s.campaign.phaseIndex, t: s.t, structs: s.structs.length, objectives: campaignSnapshot(s).objectives, vars: structuredClone(s.campaign.rt.vars) };
  const alive = { outcome: s.campaign.outcome, phase: s.phase, ember: s.teams[s.campaign.team].ember.hp };
  while (i++ < MAX_TICKS && s.phase !== 'over') tick(s);
  return { safe, forced, ok, kept, back, alive, outcome: s.campaign.outcome, failure: s.campaign.failure ?? null, retries: s.campaign.rt.retries };
}

/** Every card of forty forced drafts a hero, and how many of them are expansion Relics. */
function offeredExtras(id, travelerPack) {
  const s = createGame(SEED, { campaign: { missionId: id, travelerPack } }), seen = new Set();
  for (let n = 0; n < 40; n++) {
    for (const h of s.heroes) {
      Object.assign(h, { draft: null, relics: [] });
      campaignHelpers.dealDraft(s, h);
      for (const c of h.draft.choices) if (c in EXTRA_RELICS) seen.add(c);
    }
  }
  return seen.size;
}

/** Something with localStorage's three methods, forgetting with the test. */
function memory() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

if (!isMainThread) {
  const { kind, id, difficulty } = workerData;
  parentPort.postMessage(kind === 'retry' ? retry(id) : play(id, difficulty));
} else {
  suite();
}

function suite() {
  let free = Math.max(1, availableParallelism() - 2); // one for this thread, one for the server's match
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
    for (const difficulty of DIFFS) for (const id of MISSIONS) runs.set(`${id}/${difficulty}`, Promise.all([job({ id, difficulty }), job({ id, difficulty })]));
    for (const id of MISSIONS) retries.set(id, job({ kind: 'retry', id }));
  };

  // First, so that the server's match runs beside the headless workers and not after them.
  test('server, co-op: host and guest take c12_citadel to victory, and the fourth horn call sounds', async (t) => {
    start();
    const port = await serve(t, { seed: SEED }), host = await connect(port);
    const lobby = host.next((m) => m.t === 'lobby' && m.room !== 'MAIN');
    host.send({ t: 'startCampaign', key: 'host', playerName: 'Wren', missionId: 'c12_citadel', difficulty: 'keeper', maxPlayers: 2 });
    const { room: code } = await lobby;
    const guest = await connect(port);
    assert.equal((await guest.ask({ t: 'join', slot: 2, code, key: 'guest', playerName: 'Nell' }, 'joined')).slot, 2);
    await guest.state((s) => s.campaign?.missionId === 'c12_citadel', 'the mission');
    const called = host.state((s) => s.teams[0].ping, 'the guest\'s call');
    const horn = await guest.act('triggerHorn', 'level');
    assert.deepEqual([horn.ok, horn.action], [true, 'triggerHorn'], String(horn.error));
    assert.equal((await called).teams[0].ping.by, 2);
    await host.state((s) => s.campaign.objectives.find((o) => o.id === 'fourth')?.done, 'the level call counted');

    const real = performance.now.bind(performance);
    t.mock.method(performance, 'now', () => real() * 30);
    const [outcome, theirs] = await Promise.all([host, guest].map((c) => c.next((m) => m.t === 'campaignOutcome', 'campaignOutcome', 90000)));
    assert.deepEqual(theirs, outcome, 'the guest hears the same outcome');
    assert.deepEqual([outcome.missionId, outcome.outcome], ['c12_citadel', 'victory'], outcome.failure);
    assert.ok(outcome.objectives.find((o) => o.id === 'fourth').done);
    t.diagnostic(`SERVER c12_citadel keeper co-op: ${outcome.outcome} ${outcome.medal} ${outcome.stats.seconds}s ember ${outcome.stats.ember}% deaths ${outcome.stats.deaths} kills ${outcome.stats.kills}`);
  });

  test('loadMissionPacks loaded all nine packs, none missing, and they cover every mission', () => {
    for (const f of PACKS) assert.ok(LOAD.loaded.includes(f), `${f} not loaded (missing: ${LOAD.missing})`);
    assert.equal(LOAD.missing.length, 0, String(LOAD.missing));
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
        t.diagnostic(`ROW ${id} ${difficulty}: ${a.outcome} ${a.result.medal} ${secs}s phases ${a.phases.length}/${getMission(id).phases.length} peak ${(a.peak / 1024).toFixed(1)}KB comms ${a.comms} cues ${a.cues} deaths ${st.deaths} ember ${st.ember}% kills ${st.kills} drafts ${a.drafts} missed-optional [${a.result.objectives.filter((o) => !o.done).map((o) => o.id)}]`);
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

  for (const difficulty of DIFFS) {
    test(`canon on ${difficulty}: c05 to c10 offer and grant no expansion Relic`, async () => {
      start();
      let drafts = 0;
      for (const id of LATE) {
        const a = (await runs.get(`${id}/${difficulty}`))[0];
        assert.deepEqual(a.extraRelics, [], id);
        drafts += a.drafts;
      }
      assert.ok(drafts > 0, 'no Dawn Relic Draft was seen, so this proves nothing');
    });
  }

  test('canon: many forced drafts in c05 to c10 never offer an expansion Relic, and with the pack they do', () => {
    for (const id of LATE) {
      assert.equal(offeredExtras(id, false), 0, id);
      assert.ok(offeredExtras(id, true) > 0, `${id}: the control saw none`);
    }
  });

  for (const difficulty of DIFFS) {
    test(`canon on ${difficulty}: c11 and c12 keep the pack off, with no specialists and no expansion Relic`, async () => {
      start();
      for (const id of ACT4) {
        const a = (await runs.get(`${id}/${difficulty}`))[0];
        assert.deepEqual([a.canonLock, a.pack], [true, false], id);
        assert.deepEqual(a.specialists, [], id);
        assert.deepEqual(a.extraRelics, [], id);
      }
    });
  }

  test('canon: many forced drafts in c11 and c12 never offer an expansion Relic, and with the pack they do', () => {
    for (const id of ACT4) {
      assert.equal(offeredExtras(id, false), 0, id);
      assert.ok(offeredExtras(id, true) > 0, `${id}: the control saw none`);
    }
  });

  const TALE_SHAPE = {
    t01_sunken_causeway: { map: 'ruin', pack: ['prism', 'jumppad'], convoy: true, enemies: ['sapper', 'colossus'], works: ['mortar', 'relay', 'jumppad'], eclipses: ['phantom_fog'] },
    t02_caldera_vents: { map: 'caldera', pack: ['cinder', 'mortar'], shrines: ['merchant_anvil'], enemies: ['burrower', 'leech', 'colossus'], works: ['mortar'] },
    t03_overgrown_terraces: { map: 'spire', pack: ['bramble'], enemies: ['hexer', 'sapper', 'leech', 'burrower'], eclipses: ['phantom_fog', 'twin_moon'] },
    t04_iron_and_void: { map: 'glacier', pack: ['cinder', 'prism', 'bramble', 'mortar', 'relay', 'jumppad'], convoy: true, enemies: ['leviathan', 'void_weaver'], works: ['mortar', 'relay'], eclipses: ['twin_moon'] },
    t05_barge_ghost: { map: 'barge', pack: ['kestrel', 'arc_beacon'], kinds: ['kestrel'], eclipses: ['twin_moon'] },
    t06_drowned_bell: { map: 'marches', pack: ['loom', 'vesper', 'lamp', 'press'], kinds: ['loom', 'vesper'], enemies: ['leviathan'], eclipses: ['tide_surge'] },
  };
  for (const difficulty of DIFFS) {
    test(`tales on ${difficulty}: each on its own country, with its travelers, expansion mechanics and pack unlocks`, async () => {
      start();
      for (const [id, want] of Object.entries(TALE_SHAPE)) {
        const a = (await runs.get(`${id}/${difficulty}`))[0];
        assert.deepEqual([a.map, a.pack, a.canonLock], [want.map, true, false], id);
        for (const kind of want.kinds ?? ['cinder', 'prism', 'bramble']) assert.ok(a.kinds.includes(kind), `${id}: no ${kind} among ${a.kinds}`);
        for (const key of ['enemies', 'works', 'shrines', 'eclipses']) {
          for (const v of want[key] ?? []) assert.ok(a.saw[key].includes(v), `${id}: ${key} never had ${v} (${a.saw[key]})`);
        }
        if (want.convoy) assert.ok(a.saw.convoy, `${id}: no Armored Convoy rolled`);
        assert.deepEqual(a.result.packUnlocks, want.pack, id);
      }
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
    assert.equal(CAMPAIGN_FILMS.greenstep.when, 'start');
    assert.equal(getMission('c01_landfall').film.start, 'greenstep');
    assert.equal(getMission('c01_landfall').film.end, undefined);
    assert.equal(CAMPAIGN_FILMS.hearthwell.when, 'start');
    assert.equal(getMission('c05_wellfire').film.start, 'hearthwell');
    assert.equal(getMission('c05_wellfire').film.end, undefined);
    assert.equal(CAMPAIGN_FILMS['last-ember'].mission, null);
    assert.equal(CAMPAIGN_FILMS['last-ember'].when, 'skirmish');
    assert.equal(getMission('c11_sovereign').film, null);
    assert.equal(getMission('c12_citadel').film.end, 'citadel');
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

  test('campaign saves: three slots keep their own progress, survive a reload, and travel in one EHP2. profile', () => {
    const disk = memory(), store = createCampaignStore(disk);
    const won = (missionId) => ({ missionId, outcome: 'victory', medal: 'silver', difficulty: 'keeper', salvage: 10, stats: { seconds: 100 } });
    ['Wren', 'Tamsin', 'Corin'].forEach((name, i) => {
      assert.ok(store.create(i, { name, difficulty: ['keeper', 'veteran', 'iron_vow'][i], travelerPack: i === 2 }));
      assert.ok(store.recordResult(won(MISSION_IDS[i])));
    });
    assert.equal(store.create(3, { name: 'No' }), null);
    assert.equal(store.select(3), false);
    assert.equal(store.select(1), true);
    const reload = createCampaignStore(disk);
    assert.equal(reload.activeIndex, 1);
    assert.deepEqual(reload.list(), store.list());
    assert.deepEqual(reload.list().map((r) => [r.name, r.difficulty, r.done]), [['Wren', 'keeper', 1], ['Tamsin', 'veteran', 1], ['Corin', 'iron_vow', 1]]);
    assert.deepEqual(reload.progress().missions, MISSION_IDS.slice(0, 3));

    const profile = createAchievementStore(memory()).exportProfile({ campaign: reload.exportCampaignBlock() });
    assert.ok(profile.startsWith('EHP2.'));
    const read = createAchievementStore(memory()).importProfile(profile), fresh = createCampaignStore(memory());
    assert.ok(read.ok, read.error);
    assert.equal(fresh.importCampaignBlock(read.campaign), true);
    assert.deepEqual(fresh.list(), reload.list());

    assert.equal(reload.erase(1), true);
    assert.deepEqual(createCampaignStore(disk).list().map((r) => r.empty), [false, true, false]);
  });

  test('the whole story and every tale: store, EHP2. export, import into a fresh browser, and every campaign trophy but Seven Crates (First Thaw on Iron Vow)', async (t) => {
    start();
    const store = createCampaignStore(memory());
    store.create(0, { name: 'Wren', difficulty: 'veteran', travelerPack: true });
    for (const id of MISSIONS) {
      const { result } = (await runs.get(`${id}/veteran`))[0];
      assert.ok(store.recordResult({ ...result, ...(id === 'c12_citadel' && { difficulty: 'iron_vow' }) }), `${id} was not recorded`);
    }
    const progress = store.progress();
    assert.deepEqual(progress.missions, MISSIONS);
    assert.deepEqual(progress.records, RECORD_IDS);
    assert.deepEqual(progress.ironVow, ['c12_citadel']);
    for (const r of TALE_RECORD_IDS) assert.ok(store.active().records.includes(r), r);

    // the exporting browser never told its trophies, so every unlock below comes from the imported saves
    const text = createAchievementStore(memory()).exportProfile({ campaign: store.exportCampaignBlock() });
    assert.ok(text.startsWith('EHP2.'));
    const disk = memory(), trophies = createAchievementStore(disk), saves = createCampaignStore(disk), read = trophies.importProfile(text);
    assert.ok(read.ok, read.error);
    assert.equal(saves.importCampaignBlock(read.campaign), true);
    assert.deepEqual(saves.progress(), progress);
    const ids = ['campaign_prologue', 'campaign_act1', 'campaign_act2', 'campaign_act3', 'campaign_complete', 'campaign_records', 'campaign_iron_vow', 'campaign_tales', 'campaign_act5', 'campaign_first_thaw', 'campaign_thaw_records', 'campaign_thaw_tales'];
    const earned = trophies.recordExternal('campaign_progress', saves.progress());
    for (const id of ids) assert.ok(earned.includes(id), `${id} did not unlock (${earned})`);
    assert.deepEqual(Object.keys(createAchievementStore(disk).state.unlocked).filter((id) => id.startsWith('campaign_')).sort(), [...ids].sort(), 'and they are kept');
    t.diagnostic(`EHP2 ${text.length} characters, ${progress.missions.length} missions, ${progress.records.length} records, trophies ${earned.join(' ')}`);
  });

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

async function serve(t, opts) {
  const srv = await startServer({ port: 0, ...opts });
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

  let finished; // the c05 server match, for the replay check after it
  test('server, co-op: host and guest take c05_wellfire to its end, with a campaignOutcome and a replay that parses', async (t) => {
    const port = await serve(t, { seed: SEED }), host = await connect(port);
    const lobby = host.next((m) => m.t === 'lobby' && m.room !== 'MAIN');
    host.send({ t: 'startCampaign', key: 'host', playerName: 'Wren', missionId: 'c05_wellfire', difficulty: 'keeper', maxPlayers: 2 });
    const { room: code } = await lobby;
    const guest = await connect(port);
    assert.equal((await guest.ask({ t: 'join', slot: 12, code, key: 'guest', playerName: 'Nell' }, 'joined')).slot, 12);
    await guest.state((s) => s.campaign?.missionId === 'c05_wellfire', 'the mission');
    const horn = await guest.act('triggerHorn', 'well');
    assert.deepEqual([horn.ok, horn.action], [true, 'triggerHorn'], horn.error);
    const called = await host.state((s) => s.teams[2].ping, 'the guest\'s call');
    assert.deepEqual([called.teams[2].ping.by, called.teams[2].ping.kind], [12, 'core']);

    // The server's own clock, run fast: its loop takes at most a quarter of a second a turn, so this is about 16 times real.
    const real = performance.now.bind(performance);
    t.mock.method(performance, 'now', () => real() * 30);
    const ends = [host, guest].map((c) => c.next((m) => m.t === 'campaignOutcome', 'campaignOutcome', 40000));
    const [outcome, theirs] = await Promise.all(ends);
    assert.deepEqual(theirs, outcome, 'the guest hears the same outcome');
    assert.equal(outcome.missionId, 'c05_wellfire');
    assert.equal(outcome.outcome, 'victory', outcome.failure);
    t.diagnostic(`SERVER c05_wellfire keeper co-op: ${outcome.outcome} ${outcome.medal} ${outcome.stats.seconds}s ember ${outcome.stats.ember}% kills ${outcome.stats.kills}`);

    const { replay } = await host.ask({ t: 'getReplay' }, 'replay');
    const parsed = parseReplay(replay);
    assert.ok(parsed.ok, parsed.error);
    assert.equal(parsed.replay.opts.campaign.missionId, 'c05_wellfire');
    finished = { replay, outcome, ticks: parsed.replay.totalTicks };
  });

  // server.js steps with the recorder's own rounded inputs (getLastInputs), so what the file keeps is what was played.
  test('server, co-op: the c05_wellfire replay ends as the live match did', () => {
    const end = createReplayPlayer(finished.replay, { createGameFn: createGame, stepFn: step }).seek(finished.ticks);
    assert.deepEqual({ t: 'campaignOutcome', match: finished.outcome.match, ...evaluateCampaignOutcome(end) }, finished.outcome);
  });
}
