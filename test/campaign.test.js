// The story campaign: its tables, the engine that runs a mission, the save slots, and the server's campaign rooms.
// The missions' own content belongs to the mission packs, so the rules are tried on a mission made here (stage).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../server.js';
import { createUnpacker } from '../public/net.js';
import { createGame, step, snapshot, startNight, spawnEnemy, addStruct, canBuild, buildCost, upgradeCost, lampBuildRadius, heroSpeed, enemyDmg, ENEMIES, RELIC_IDS, STRUCTS, PINGS, HEROES, ALL_HERO_IDS, campaignHelpers } from '../public/sim.js';
import { botInput } from '../public/bots.js';
import { EXTRA_ENEMIES, EXTRA_RELICS } from '../public/content.js';
import { encodeProfile, decodeProfile, summarizeRoom, createRoomManager } from '../public/rooms.js';
import { createAchievementStore } from '../public/achievements.js';
import { createReplayRecorder, exportReplay, parseReplay, createReplayPlayer } from '../public/replay.js';
import * as campaign from '../public/campaign.js';
import { SPEAKERS, SALVAGE_RECORDS, TRAVELER_JOURNAL, MISSION_SCRIPTS } from '../public/campaign-lore.js';

const {
  CAMPAIGN_ACTS, CAMPAIGN_MISSIONS, TRAVELER_TALES, MISSION_BY_ID, MISSION_IDS, TALE_IDS, DIFFICULTIES, HOLD_UPGRADES, CAMPAIGN_FILMS, CAMPAIGN_ACHIEVEMENT_EVENTS, RECORD_IDS,
  registerMissionPack, loadMissionPacks, getMission, listActMissions, nextMissionId, createCampaignGame, campaignBotDirective, applyCampaignAction, campaignActionError, campaignOrderWord,
  evaluateCampaignOutcome, createCampaignStore, sanitizeCampaignLaunch, createCheckpoint, restoreCheckpoint, holdEffects, vaultSize, usesDoctrine, DOCTRINES, DOCTRINE_IDS,
} = campaign;

const IDLE = {};
const DT = 1 / 60;
const STAGE = 'c02_the_count'; // the mission the tests put their own over: Team Jade alone, no Relics to start with
const JADE = 10;

const BARE = getMission(STAGE); // before the packs, so none of their hooks run on the stage
await loadMissionPacks();
const LOADED = getMission(STAGE);
const put = (m) => { MISSION_BY_ID[m.id] = m; CAMPAIGN_MISSIONS[CAMPAIGN_MISSIONS.findIndex((o) => o.id === m.id)] = m; };

/** Put a mission of our own over STAGE for one test. */
function stage(t, def) {
  t.after(() => put(LOADED));
  put(BARE);
  const plain = { team: 2, rivals: [], wave: 0, level: 1, climb: 1, kit: 0, scrap: 100, eclipse: null, shrine: null, film: null, bonus: [], triggers: [], records: [], relics: [], pack: [], hero: 0 };
  registerMissionPack([{ id: STAGE, ...plain, ...def }]);
}
const launch = (more) => createCampaignGame(7, { missionId: STAGE, ...more });
const run = (s, seconds, inputs = IDLE) => { for (let i = 0; i < Math.round(seconds * 60); i++) step(s, inputs, DT); return s; };
const wire = (s) => JSON.parse(snapshot(s)).campaign;
const wait = (id = 'wait', target = 999) => ({ id, kind: 'timer', label: 'Wait', target });
const crew = (s) => s.heroes.filter((h) => h.team === s.campaign.team);
const gather = (s, at) => crew(s).forEach((h, k) => Object.assign(h, { x: at.x + k * 12, y: at.y }));

// ---------------------------------------------------------------- tables

test('two books: twenty-three missions in seven acts and six tales, each one whole and each id its own', () => {
  assert.deepEqual(CAMPAIGN_ACTS.map((a) => a.id), ['act0_prologue', 'act1_landfall', 'act2_hearthwell', 'act3_thirds', 'act4_citadel', 'act5_thaw', 'act6_skyward', 'tales']);
  assert.deepEqual(CAMPAIGN_ACTS.map((a) => a.book), [1, 1, 1, 1, 1, 2, 2, 1]);
  assert.deepEqual(CAMPAIGN_MISSIONS.map((m) => m.id), ['p1_cradle', 'p2_first_night', 'p3_sundering', 'c01_landfall', 'c02_the_count', 'c03_the_mantle', 'c04_blood_moon', 'c05_wellfire', 'c06_the_anvil', 'c07_colossus', 'c08_the_raid', 'c09_matriarch', 'c10_the_stakes', 'c11_sovereign', 'c12_citadel',
    'c13_pear_whip', 'c14_mooring', 'c15_the_eighty_six', 'c16_three_weights', 'c17_sunk_marches', 'c18_unburnt_band', 'c19_ilkas_voice', 'c20_first_thaw']);
  assert.deepEqual(TRAVELER_TALES.map((m) => m.id), ['t01_sunken_causeway', 't02_caldera_vents', 't03_overgrown_terraces', 't04_iron_and_void', 't05_barge_ghost', 't06_drowned_bell']);
  assert.deepEqual(CAMPAIGN_ACTS.flatMap((a) => a.missions), [...MISSION_IDS, ...TALE_IDS]);
  for (const a of CAMPAIGN_ACTS) {
    listActMissions(a.id).forEach((m, i) => assert.deepEqual([m.act, m.era, m.index], [a.id, a.era, i], m.id));
  }
  for (const m of [...CAMPAIGN_MISSIONS, ...TRAVELER_TALES]) {
    assert.equal(getMission(m.id), m);
    for (const id of m.relics) assert.ok(RELIC_IDS.includes(id), `${m.id}: ${id}`);
    for (const f of Object.values(m.film ?? {})) assert.ok(CAMPAIGN_FILMS[f], `${m.id}: ${f}`);
  }
  assert.deepEqual(CAMPAIGN_MISSIONS.flatMap((m) => m.records), RECORD_IDS, 'every record, in the order the story finds them');
  for (const m of TRAVELER_TALES) assert.ok(MISSION_IDS.includes(m.after));
  for (const id of ['nope', '__proto__', 'constructor', undefined, 3]) assert.equal(getMission(id), null);
  assert.deepEqual(listActMissions('nope'), []);
  assert.deepEqual([nextMissionId('p3_sundering'), nextMissionId('c12_citadel'), nextMissionId('c20_first_thaw'), nextMissionId('t04_iron_and_void'), nextMissionId('nope')], ['c01_landfall', 'c13_pear_whip', null, 't05_barge_ghost', null]);
});

test('the engine and the lore file call the same things by the same names', () => {
  assert.deepEqual(Object.keys(MISSION_SCRIPTS), [...MISSION_IDS, ...TALE_IDS]);
  assert.deepEqual(Object.keys(SALVAGE_RECORDS), RECORD_IDS);
  for (const r of Object.values(SALVAGE_RECORDS)) assert.ok(getMission(r.unlockMissionId).records.includes(r.id), r.id);
  for (const j of Object.values(TRAVELER_JOURNAL)) assert.deepEqual(getMission(j.missionId).records, [j.id]);
  for (const m of [...CAMPAIGN_MISSIONS, ...TRAVELER_TALES]) {
    for (const l of [m, ...m.phases].flatMap((o) => [o.say ?? [], ...(o.triggers ?? []).map((v) => v.say ?? [])]).flat()) assert.ok(SPEAKERS[l.speaker], `${m.id}: ${l.speaker}`);
  }
});

test('Hold upgrades and trophies name things that exist', () => {
  for (const u of HOLD_UPGRADES) assert.ok(MISSION_IDS.includes(u.needs.mission) && u.cost > 0 && Object.keys(u.effects).length, u.id);
  assert.deepEqual(CAMPAIGN_ACHIEVEMENT_EVENTS.map((e) => e.id).sort(), ['campaign_act1', 'campaign_act2', 'campaign_act3', 'campaign_act5', 'campaign_complete', 'campaign_first_thaw', 'campaign_iron_vow', 'campaign_prologue', 'campaign_records', 'campaign_tales', 'campaign_thaw_records', 'campaign_thaw_tales', 'campaign_thaw_vow']);
  assert.equal(new Set(HOLD_UPGRADES.map((u) => u.id)).size, 20);
  const paid = HOLD_UPGRADES.slice(12);
  assert.deepEqual(paid.map((u) => [u.name, u.needs.mission.slice(0, 3)]), [['Grafting Knife', 'c13'], ['Barge Beacon', 'c14'], ['Pylon Brass', 'c14'], ['Capstone Shelf', 'c15'], ['Rowers\' Line', 'c16'], ['Tidal Charts', 'c17'], ['Cradle Ribs', 'c18'], ['First Water', 'c19']]);
  for (const k of ['cost', 'medals']) assert.deepEqual(paid.map((u) => u[k] ?? u.needs[k]), paid.map((u) => u[k] ?? u.needs[k]).sort((a, b) => a - b), k);
  assert.ok(paid.every((u) => u.cost > 180 && u.needs.medals >= 32 && u.needs.medals <= MISSION_IDS.indexOf(u.needs.mission) * 3), 'and its medal points can be had by then');
  assert.deepEqual([vaultSize([]), vaultSize(['vault_shelf']), vaultSize(['vault_shelf', 'deep_shelf'])], [1, 2, 3]);
  assert.equal(holdEffects(['seed_oil', 'whole_flame', 'nope']).emberHp, 500);
});

test('a pack lays its mission over the one that is there; a bad one is refused whole', (t) => {
  const onStep = () => {}, onStart = () => {}, phases = [{ id: 'only', label: 'Only', objectives: [wait()] }];
  stage(t, { hooks: { onStart }, phases });
  registerMissionPack([{ id: STAGE, act: 'tales', index: 9, era: 'x', title: 'Ours', hooks: { onStep } }]);
  const m = getMission(STAGE);
  assert.deepEqual([m.title, m.act, m.index, m.era], ['Ours', 'act1_landfall', 1, '262D'], 'who it is cannot be changed');
  assert.deepEqual([m.hooks.onStart, m.hooks.onStep], [onStart, onStep], 'hooks are laid over one by one');
  assert.ok(CAMPAIGN_MISSIONS.includes(m));
  const good = { id: STAGE, title: 'Never' };
  for (const bad of [{ id: 'nope' }, null, { id: STAGE, phases: [] }, { id: STAGE, phases: [{ id: 'a' }] }, { id: STAGE, phases: [{ id: 'a', label: 'A', objectives: [{ id: 'x', kind: 'dance', label: 'X', target: 1 }] }] },
    { id: STAGE, phases: [{ id: 'a', label: 'A', objectives: [wait('x'), wait('x')] }] }, { id: STAGE, phases: [{ id: 'a', label: 'A', cradle: { from: 'nowhere', to: 'rise' } }] }, { id: STAGE, hooks: { onDance: onStep } }]) {
    assert.throws(() => registerMissionPack([good, bad]), TypeError);
  }
  assert.equal(getMission(STAGE).title, 'Ours');
});

test('a pack not written yet is passed over; one that is broken is not', async () => {
  const gone = (file) => { throw Object.assign(new Error(`Cannot find module '/x/${file}' imported from /x/campaign.js`), { code: 'ERR_MODULE_NOT_FOUND' }); };
  assert.deepEqual((await loadMissionPacks(gone)).loaded, []);
  await assert.rejects(loadMissionPacks(() => { throw new SyntaxError('bad pack'); }), SyntaxError);
  await assert.rejects(loadMissionPacks((file) => { throw Object.assign(new Error(`Cannot find module '/x/other.js' imported from /x/${file}`), { code: 'ERR_MODULE_NOT_FOUND' }); }), /other/, 'a pack whose own import is missing is broken');
});

// ---------------------------------------------------------------- a match without a campaign

test('a match that is no mission carries nothing of the campaign, and an order word does nothing in it', () => {
  const a = createGame(3), b = createGame(3);
  run(a, 3);
  run(b, 3, { 0: { ping: 'campaign_horn_hearth' } });
  assert.equal(a.campaign, undefined);
  assert.ok(!('campaign' in JSON.parse(snapshot(a))));
  assert.equal(snapshot(a), snapshot(b));
  assert.equal(campaignBotDirective(a, 0), null);
  assert.equal(evaluateCampaignOutcome(a), null);
  assert.deepEqual(applyCampaignAction(a, 0, 'skipCutscene', true), { ok: false, error: 'no_campaign' });
  assert.ok(!PINGS.some((p) => p.startsWith('campaign_')), 'so a client cannot send one');
});

// ---------------------------------------------------------------- setting a mission up

test('a mission starts with its own hold, its rivals and nobody else', () => {
  const c02 = createGame(5, { campaign: { missionId: 'c02_the_count' } });
  assert.deepEqual(c02.teams.map((T) => T.alive), [false, false, true]);
  assert.ok(c02.heroes.filter((h) => h.team !== 2).every((h) => h.out && !h.alive));
  const raid = createGame(5, { campaign: { missionId: 'c08_the_raid' } });
  assert.ok(raid.teams[0].alive && raid.teams[2].alive, 'Brazier Rise is there to be raided');
  assert.throws(() => createCampaignGame(5, { missionId: 'nope' }), /unknown_mission/);
});

test('the snapshot has the fields the client is promised, and none of the engine\'s own', () => {
  const c = wire(createGame(5, { campaign: { missionId: 'p1_cradle' } }));
  for (const k of ['missionId', 'act', 'era', 'difficulty', 'phaseIndex', 'phaseLabel', 'objectives', 'checkpointPhase', 'checkpointReady', 'outcome', 'medal', 'unlockedRecords', 'travelerPack', 'upgrades', 'canonLock']) assert.ok(k in c, k);
  for (const k of ['rt', 'cradle', 'beacons', 'cutscene', 'failure']) assert.ok(!(k in c), `${k} is left out while it is not in use`);
  assert.deepEqual([c.outcome, c.medal, c.era], [null, 'none', '187D']);
  assert.deepEqual(Object.keys(c.objectives[0]), ['id', 'label', 'cur', 'target', 'done', 'optional']);
});

test('canon lock: the five of the chronicle and the classic works; the Traveler\'s Pack lifts it', () => {
  const picks = { heroChoices: { 11: { kind: 'prism', aspect: 1 }, 12: { kind: 'dart', aspect: 1 } } };
  const canon = launch(picks), pack = launch({ ...picks, travelerPack: true });
  assert.deepEqual([canon.heroes[11].kind, canon.heroes[12].kind, canon.heroes[12].aspect], ['dart', 'dart', 1]);
  assert.deepEqual([canon.campaign.canonLock, canon.disabledStructs], [true, ['mortar', 'relay', 'jumppad', 'arc_beacon', 'lamp', 'press']]);
  for (const type of ['arc_beacon', 'lamp', 'press']) assert.equal(canBuild(canon, 10, type, 10, 10), 'type');
  assert.equal(sanitizeCampaignLaunch({ missionId: STAGE, travelerPack: false, relicVault: ['pyre_brand', 'thorns'], upgrades: ['capstone_shelf'] }).relicVault.includes('pyre_brand'), false);
  assert.deepEqual([pack.heroes[11].kind, pack.campaign.canonLock, pack.disabledStructs], ['prism', false, undefined]);
  assert.equal(createGame(1, { campaign: { missionId: 't01_sunken_causeway', travelerPack: false } }).campaign.travelerPack, true, 'a tale always has the pack');
  const h = canon.heroes[10];
  h.relics.push('hollowpoint', 'overcharge', 'arc_coil');
  const dummy = spawnEnemy(canon, 'breaker', 2, h.x + 120, h.y);
  dummy.stun = 9;
  const canonHp = dummy.hp;
  h.qCd = 0;
  step(canon, { 10: { q: true, aim: 0 } }, DT);
  const canonDealt = canonHp - dummy.hp;
  const packH = pack.heroes[10];
  packH.relics.push('hollowpoint', 'overcharge', 'arc_coil');
  const packDummy = spawnEnemy(pack, 'breaker', 2, packH.x + 120, packH.y);
  packDummy.stun = 9;
  const packHp = packDummy.hp;
  packH.qCd = 0;
  step(pack, { 10: { q: true, aim: 0 } }, DT);
  assert.ok(packHp - packDummy.hp > canonDealt * 1.1, 'Trio Resonance is off under canonLock');
});

test('turning the Traveler\'s Pack on in a mission leaves that mission as it was', (t) => {
  stage(t, { phases: [{ id: 'a', label: 'A', clock: 'held', objectives: [wait()] }] });
  const travelers = (more) => {
    const s = launch(more), h = s.heroes[JADE];
    assert.equal(applyCampaignAction(s, JADE, 'toggleTravelerPack', true).travelerPack, !more?.travelerPack);
    let relics = 0, enemies = 0;
    for (let i = 0; i < 20; i++) {
      h.draft = { choices: [], rerolls: 1 };
      step(s, { [JADE]: { reroll: true } }, DT);
      relics += h.draft.choices.filter((id) => id in EXTRA_RELICS).length;
    }
    for (const wave of [9, 10, 11]) {
      Object.assign(s, { wave, phase: 'day', spawn: [] });
      startNight(s);
      enemies += JSON.stringify(s.spawn).match(new RegExp(Object.keys(EXTRA_ENEMIES).join('|'), 'g'))?.length ?? 0;
    }
    return [relics > 0, enemies > 0];
  };
  assert.deepEqual(travelers(), [false, false], 'on: still the classic Relics and enemies');
  assert.deepEqual(travelers({ travelerPack: true }), [true, true], 'off: still the travelers\' own');
});

test('a guard with a `from` holds until that phase, and counts from there', (t) => {
  const phases = [{ id: 'cold', label: 'Cold', objectives: [wait('first', 1)] }, { id: 'lit', label: 'Lit', objectives: [wait()] }];
  const guard = { id: 'hearth', kind: 'ember', label: 'Keep it above 30%', target: 30 };
  stage(t, { phases, bonus: [{ ...guard, from: 'lit' }] });
  const s = launch(), ember = s.teams[2].ember, held = () => wire(s).objectives.find((o) => o.id === 'hearth').done;
  ember.hp = ember.max * 0.02;
  run(s, 0.5);
  assert.deepEqual([wire(s).phaseIndex, held()], [0, true]);
  run(s, 1);
  assert.deepEqual([wire(s).phaseIndex, held()], [1, false]);
  ember.hp = ember.max;
  run(s, 0.1);
  assert.equal(held(), true);
  assert.throws(() => stage(t, { phases, bonus: [{ ...guard, from: 'nowhere' }] }), /unknown phase/);
  const citadel = getMission('c12_citadel');
  assert.equal(citadel.bonus.find((o) => o.kind === 'ember').from, 'seat', 'the citadel\'s hearth is cold until then');
});

test('Hold upgrades and the Vault are applied once, at the start', () => {
  const bare = launch(), all = launch({ upgrades: HOLD_UPGRADES.map((u) => u.id), relicVault: ['thorns', 'pierce', 'vampiric', 'capacitor'], slot: 11 });
  const em = all.teams[2].ember, h = all.heroes[JADE], fx = holdEffects(HOLD_UPGRADES.map((u) => u.id));
  assert.equal(em.max - bare.teams[2].ember.max, fx.emberHp);
  assert.equal(em.hp, em.max);
  assert.equal(all.teams[2].scrap - bare.teams[2].scrap, fx.scrap);
  assert.equal(h.max, Math.round(bare.heroes[JADE].max * (1 + fx.heroHp)));
  assert.deepEqual([h.ult, h.damageDealtMult, h.damageTakenMult], [fx.ult, 1 + fx.damage, 1 + fx.taken]);
  assert.equal(all.structs.filter((st) => st.type === 'wall' && st.team === 2).length, fx.walls);
  assert.deepEqual([...all.heroes[11].relics].sort(), ['capacitor', 'pierce', 'thorns', 'vampiric'], 'four shelves, so four Relics, for the hero who launched');
  assert.deepEqual(h.relics, []);
  assert.ok(!('damageDealtMult' in JSON.parse(snapshot(bare)).heroes[JADE]));
});

test('difficulty moves the Tide\'s health and damage, a Tyrant\'s health, the Scrap and the Stake', (t) => {
  stage(t, {});
  for (const [id, d] of Object.entries(DIFFICULTIES)) {
    const s = launch({ difficulty: id }), hp = (type) => spawnEnemy(s, type, 2, 840, 1900).max, near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${id} ${what}: ${a} for ${b}`);
    near(hp('skitter'), ENEMIES.skitter.hp * d.enemyHp, 'health');
    near(hp('colossus'), ENEMIES.colossus.hp * d.bossHp * (d.stake >= 4 ? 1.35 : 1), 'Tyrant');
    near(enemyDmg(s, 'skitter'), ENEMIES.skitter.dmg * d.enemyDmg * (d.stake >= 4 ? 1.1 : 1), 'damage');
    assert.equal(s.stake, d.stake);
    assert.equal(s.teams[2].scrap, Math.round(getMission(STAGE).scrap * d.scrap));
  }
  assert.ok(DIFFICULTIES.keeper.enemyHp < DIFFICULTIES.veteran.enemyHp && DIFFICULTIES.veteran.enemyHp < DIFFICULTIES.iron_vow.enemyHp);
});

test('the Tide\'s strength goes by the mission\'s level, not by the number of the night', (t) => {
  stage(t, { wave: 13, level: 2, climb: 0.5, phases: [{ id: 'n', label: 'Night', begin: 'night', objectives: [{ id: 'd', kind: 'night', label: 'Dawn', target: 2 }] }] });
  const s = launch();
  assert.equal(s.wave, 14);
  assert.ok(Math.abs(spawnEnemy(s, 'skitter', 2, 840, 1900).max - ENEMIES.skitter.hp * 1.25) < 1e-6);
  run(s, 0.1);
  s.spawn = [];
  s.enemies = [];
  run(s, 0.1);
  assert.deepEqual([s.phase, s.campaign.level], ['day', 2.5], 'it climbs at dawn');
});

// ---------------------------------------------------------------- phases, objectives, speech

test('phases follow one another as their objectives are done, and the last one wins', (t) => {
  stage(t, { records: ['rec_02_first_night'], bonus: [{ id: 'keep', kind: 'ember', label: 'Keep it', target: 50 }], phases: [
    { id: 'lamps', label: 'Lamps', clock: 'held', beacons: [{ id: 'a', x: 1000, y: 2200, label: 'A' }], objectives: [{ id: 'light', kind: 'beacon', label: 'Light it', target: 1 }] },
    { id: 'walls', label: 'Walls', objectives: [{ id: 'raise', kind: 'build', label: 'Raise', target: 2, type: 'wall' }] },
  ] });
  const s = launch(), timer = s.timer;
  run(s, 2);
  assert.deepEqual([wire(s).phaseLabel, wire(s).clock, s.campaign.beacons[0].done], ['Lamps', 'held', false]);
  assert.ok(Math.abs(s.timer - timer) < 1e-6, 'a held day does not run out');
  Object.assign(s.heroes[JADE], { x: 1000, y: 2200 });
  run(s, 3.2);
  assert.deepEqual([s.campaign.phaseIndex, wire(s).beacons, s.campaign.objectives.map((o) => o.id)], [1, undefined, ['raise', 'keep']]);
  addStruct(s, 'wall', 2, 20, 50);
  addStruct(s, 'spikes', 2, 22, 50);
  run(s, 1);
  assert.equal(s.campaign.objectives[0].cur, 1, 'only Walls count');
  addStruct(s, 'wall', 2, 21, 50);
  run(s, 1);
  assert.deepEqual([s.phase, s.winner, s.campaign.outcome, s.campaign.medal], ['over', 2, 'victory', 'gold']);
  const o = evaluateCampaignOutcome(s);
  assert.deepEqual(o.objectives.map((v) => [v.id, v.done, v.optional]), [['light', true, false], ['raise', true, false], ['keep', true, true]]);
  assert.deepEqual([o.recordsUnlocked, o.outcome], [['rec_02_first_night'], 'victory']);
});

test('a count that ran in an objective\'s label is gone once it is done', (t) => {
  stage(t, { phases: [{ id: 'a', label: 'A', objectives: [{ ...wait('fast', 1), label: 'Make it fast' }], onStep: (ctx) => ctx.objective('fast', { label: '88 fathoms, and sinking' }) }] });
  const s = run(launch(), 0.5);
  assert.equal(wire(s).objectives[0].label, '88 fathoms, and sinking');
  assert.deepEqual(evaluateCampaignOutcome(run(s, 1)).objectives.map((o) => [o.label, o.done]), [['Make it fast', true]]);
});

test('an errand of the day may be missed: night comes, and the mission goes on', (t) => {
  stage(t, { wave: 1, phases: [{ id: 'core', label: 'Core', objectives: [{ id: 'well', kind: 'core', label: 'Take it', target: 1, orElse: 'dusk' }] }, { id: 'night', label: 'Night', begin: 'night', objectives: [wait()] }] });
  const s = launch();
  s.timer = 0.5;
  run(s, 1);
  assert.deepEqual([s.phase, s.campaign.phaseIndex], ['night', 1]);
  assert.deepEqual(s.campaign.rt.results.map((o) => [o.id, o.done, o.optional]), [['well', false, true]]);
});

test('a night comes in surges, and dawn waits for the last of them', (t) => {
  stage(t, { phases: [{ id: 'n', label: 'Night', begin: 'night', surges: { count: 2, every: 20 }, objectives: [{ id: 'd', kind: 'night', label: 'Dawn', target: 1 }] }] });
  const s = launch(), first = s.spawn.filter((e) => e.at < 20).length;
  assert.equal(s.spawn.length, first * 3);
  assert.ok(s.spawn.every((e, i) => !i || e.at >= s.spawn[i - 1].at), 'in order');
  s.heroes.forEach((h) => (h.godmode = true));
  for (let i = 0; i < 60 * 30; i++) { step(s, IDLE, DT); s.enemies = []; }
  assert.equal(s.phase, 'night');
  for (let i = 0; i < 60 * 20; i++) { step(s, IDLE, DT); s.enemies = []; }
  assert.equal(s.campaign.outcome, 'victory');
});

test('speech waits its turn, is cut to length, and can be moved on', (t) => {
  stage(t, { phases: [{ id: 'a', label: 'A', objectives: [wait()], say: [{ speaker: 'cog', text: 'One.', ttl: 1 }, { speaker: 'cog', text: 'x'.repeat(900) }, { text: '' }] }] });
  const s = launch();
  run(s, 0.1);
  assert.deepEqual([wire(s).comms.speaker, wire(s).comms.portrait, wire(s).comms.text], ['cog', 'cog', 'One.']);
  run(s, 1);
  assert.equal(wire(s).comms.text.length, 180);
  assert.deepEqual(applyCampaignAction(s, JADE, 'advanceComms'), { ok: false, error: 'not_host' });
  assert.equal(applyCampaignAction(s, JADE, 'advanceComms', true).ok, true);
  assert.equal(wire(s).comms, undefined);
  assert.equal(applyCampaignAction(s, JADE, 'advanceComms', true).error, 'nothing_said');
});

test('a cutscene stops the world, ends by itself, and can be skipped if it allows it', (t) => {
  const show = (more) => stage(t, { phases: [{ id: 'a', label: 'A', cutscene: { id: 'look', at: 'well', title: 'The well', ttl: 2, ...more }, objectives: [wait()] }] });
  show();
  const s = launch(), x = s.heroes[JADE].x, go = { [JADE]: { mx: 1, my: 0 } };
  run(s, 1, go);
  assert.deepEqual([s.t, s.heroes[JADE].x, wire(s).cutscene.camX], [0, x, 1800]);
  run(s, 1.2, go);
  assert.ok(s.t > 0 && s.heroes[JADE].x > x && !wire(s).cutscene);
  const skip = launch();
  step(skip, { [JADE]: { ping: campaignOrderWord('skipCutscene') } }, DT);
  assert.ok(!skip.campaign.cutscene);
  show({ skippable: false });
  assert.equal(campaignActionError(launch(), JADE, 'skipCutscene', true), 'not_skippable');
});

test('triggers go off once, on what they wait for', (t) => {
  stage(t, { phases: [{ id: 'a', label: 'A', objectives: [wait()], triggers: [
    { on: 'kill', type: 'skitter', count: 2, record: 'rec_01_fall' }, { on: 'time', at: 1, film: 'crossing' }, { on: 'horn', spawn: { types: { skitter: 3 }, near: 'hold' } }] }] });
  const s = launch(), kill = (type) => campaignHelpers.hurtEnemy(s, spawnEnemy(s, type, 2, 1800, 1800), 1e6, 2, -1);
  kill('skitter');
  kill('breaker');
  run(s, 0.5);
  assert.deepEqual([s.campaign.unlockedRecords, s.campaign.film], [[], undefined]);
  kill('skitter');
  run(s, 1);
  assert.deepEqual([s.campaign.unlockedRecords, s.campaign.film, s.enemies.length], [['rec_01_fall'], 'crossing', 0]);
  assert.equal(applyCampaignAction(s, JADE, { type: 'triggerHorn', call: 'raid' }).ok, true, 'anyone on the crew may blow it');
  run(s, 0.1);
  assert.equal(s.enemies.length, 3);
  assert.deepEqual([s.teams[2].ping.kind, campaignActionError(s, JADE, 'triggerHorn')], ['raid', 'cooling']);
  assert.equal(campaignActionError(s, 0, 'triggerHorn'), 'not_seated');
  assert.equal(campaignActionError(s, JADE, { type: 'triggerHorn', call: 'level' }), 'no_such_call');
});

test('hooks run with a context that can drive the mission', (t) => {
  const seen = [];
  stage(t, { phases: [{ id: 'a', label: 'A', objectives: [{ id: 'm', kind: 'manual', label: 'By hand', target: 2 }] }, { id: 'b', label: 'B', objectives: [wait()] }], hooks: {
    onStart: (ctx) => { ctx.vars.n = 0; ctx.scrap(50); },
    onPhase: (ctx, { phase, entering }) => seen.push(`${phase.id}${entering ? '+' : '-'}`),
    onStep: (ctx) => { if (++ctx.vars.n === 10) ctx.objective('m', { cur: 2 }); if (ctx.phase.id === 'b' && ctx.clock > 0.5) ctx.win(); },
    onOutcome: (ctx, outcome) => seen.push(outcome), medal: () => 'silver' } });
  const s = launch({ difficulty: 'veteran' });
  assert.equal(s.teams[2].scrap, 150);
  run(s, 2);
  assert.deepEqual(seen, ['a+', 'a-', 'b+', 'b-', 'victory']);
  assert.equal(s.campaign.medal, 'silver');
});

test('the mission is lost with the Ember, unless the phase keeps it safe', (t) => {
  const make = (emberSafe) => { stage(t, { phases: [{ id: 'a', label: 'A', emberSafe, objectives: [wait()] }] }); const s = launch(); s.teams[2].ember.hp = 0; return run(s, 0.1); };
  const lost = make(false), safe = make(true);
  assert.deepEqual([lost.phase, lost.winner, lost.campaign.outcome, lost.campaign.medal], ['over', -1, 'defeat', 'none']);
  assert.equal(wire(lost).failure, 'The Ember went out');
  assert.deepEqual([evaluateCampaignOutcome(lost).salvage, evaluateCampaignOutcome(lost).relicRewards], [0, []]);
  assert.deepEqual([safe.phase, safe.teams[2].ember.hp], ['day', safe.teams[2].ember.max]);
});

// ---------------------------------------------------------------- the cradle

const ESCORT = { phases: [{ id: 'go', label: 'Go', clock: 'held', cradle: { from: 'greenstep', to: 'well', hp: 500, speed: 60 }, objectives: [{ id: 'carry', kind: 'escort', label: 'Carry', target: 100 }] }] };

test('the cradle rolls only while it is carried, faster with more hands and slower with the Tide on it', (t) => {
  stage(t, ESCORT);
  const roll = (hands, foe) => {
    const s = launch();
    crew(s).forEach((h, k) => Object.assign(h, k < hands ? { x: 840, y: 2360 } : { x: 1800, y: 900 }));
    if (foe) Object.assign(spawnEnemy(s, 'skitter', 2, 900, 2300), { stun: 99 });
    run(s, 0.5);
    assert.equal(s.campaign.cradle.carriers, hands);
    return s.campaign.cradle.progress;
  };
  assert.equal(roll(0), 0);
  assert.ok(roll(1) > 0 && roll(5) > roll(1) * 1.5);
  assert.ok(Math.abs(roll(5, true) - roll(5) / 2) < 1e-3);
});

test('the cradle brought in is the objective done', (t) => {
  stage(t, ESCORT);
  const s = launch();
  for (let i = 0; i < 60 * 40 && s.phase !== 'over'; i++) { gather(s, s.campaign.cradle); step(s, IDLE, DT); }
  assert.equal(s.campaign.outcome, 'victory');
  assert.equal(evaluateCampaignOutcome(s).objectives[0].cur, 100);
});

test('the Tide goes for the cradle, near and far, and breaking it loses the mission', (t) => {
  stage(t, ESCORT);
  for (const type of ['skitter', 'spitter']) {
    const s = launch();
    crew(s).forEach((h) => Object.assign(h, { x: 1800, y: 900 }));
    spawnEnemy(s, type, 2, 840, 2200);
    const hp = s.campaign.cradle.hp;
    run(s, 6);
    assert.ok(s.campaign.cradle.hp < hp, `${type} hurts it`);
    assert.equal(s.teams[2].ember.hp, s.teams[2].ember.max, 'the hold it left is not what they want');
    s.campaign.cradle.hp = 1;
    run(s, 3);
    assert.deepEqual([s.campaign.outcome, s.campaign.failure], ['defeat', 'The cradle fell']);
  }
});

// ---------------------------------------------------------------- checkpoints

test('a checkpoint is taken at each phase, kept off the wire, and put back in the same match', (t) => {
  stage(t, { bonus: [{ id: 'none', kind: 'deaths', label: 'Nobody', target: 9 }], phases: [{ id: 'a', label: 'A', objectives: [wait('one', 1)] }, { id: 'b', label: 'B', objectives: [wait('two', 5)] }] });
  const s = launch();
  run(s, 1.2);
  assert.deepEqual([wire(s).checkpointPhase, wire(s).checkpointReady], [1, true]);
  assert.ok(snapshot(s).length < 20000);
  const at = s.t, sv = s.sv;
  addStruct(s, 'wall', 2, 20, 50);
  run(s, 1);
  s.teams[2].ember.hp = 0;
  run(s, 0.1);
  const lost = { sv: s.sv, nextId: s.nextId };
  assert.equal(s.campaign.outcome, 'defeat');
  assert.deepEqual(applyCampaignAction(s, JADE, 'retryCheckpoint', true), { ok: true, type: 'retryCheckpoint', phaseIndex: 1 });
  assert.ok(Math.abs(s.t - at) < 0.3 && s.phase === 'day' && s.structs.length === 0 && s.teams[2].ember.hp > 0);
  assert.ok(s.sv > lost.sv && s.sv > sv && s.nextId >= lost.nextId, 'ids and the structure count never go back');
  run(s, 6);
  assert.deepEqual([s.campaign.outcome, s.campaign.medal, evaluateCampaignOutcome(s).stats.retries], ['victory', 'silver', 1], 'gold is for a run without a retry');
  assert.equal(campaignActionError(s, JADE, 'retryCheckpoint', true), 'won');
  assert.equal(createCheckpoint(s), false);
  assert.equal(restoreCheckpoint(createGame(1)), false);
});

test('a retry is easier than the try that was lost: the fire comes back whole, and the Tide a tenth weaker each time, down to half', (t) => {
  const nights = (cradle) => ({ phases: [{ id: 'a', label: 'A', objectives: [wait('one', 1)] }, { id: 'b', label: 'B', ...cradle, objectives: [wait('two', 60)] }] });
  const foe = (s) => { spawnEnemy(s, 'skitter', 2, 1800, 1800); return s.enemies.at(-1).max; };
  stage(t, nights());
  const s = launch({ difficulty: 'iron_vow' }), { ember } = s.teams[2], hp = foe(s), dmg = enemyDmg(s, 'skitter');
  ember.hp = ember.max * 0.4; // the checkpoint of the second phase keeps it hurt
  run(s, 1.2);
  assert.equal(wire(s).checkpointPhase, 1);
  for (const [n, share] of [[1, 0.9], [2, 0.8], [3, 0.7], [4, 0.6], [5, 0.5], [6, 0.5]]) {
    assert.ok(restoreCheckpoint(s));
    const T = s.teams[2];
    assert.equal(T.ember.hp, T.ember.max, `retry ${n}: a whole Ember`);
    assert.ok(Math.abs(foe(s) / hp - share) < 0.02, `retry ${n}: health ${foe(s) / hp}`);
    assert.ok(Math.abs(enemyDmg(s, 'skitter') / dmg - share) < 1e-9, `retry ${n}: damage`);
  }

  stage(t, nights({ cradle: { from: 'well', to: 'rise', hp: 1000, speed: 20 } }));
  const c = launch();
  run(c, 1.2);
  c.campaign.cradle.hp = 200;
  createCheckpoint(c);
  assert.ok(restoreCheckpoint(c));
  assert.equal(c.campaign.cradle.hp, c.campaign.cradle.max, 'and a whole cradle');
});

test('a retry brings the match back with the fields it is made with, off or on', (t) => {
  stage(t, { phases: [{ id: 'a', label: 'A', beacons: [{ id: 'one', x: 1800, y: 1800, label: 'One' }], objectives: [wait('one', 60)] }] });
  const s = launch();
  run(s, 0.2);
  const keys = () => [s, s.campaign, s.campaign.beacons[0], s.teams[0], s.heroes[0], s.wrecks[0]].map(o => Object.keys(o));
  const made = keys();
  assert.ok(createCheckpoint(s) && restoreCheckpoint(s));
  assert.deepEqual(keys(), made);
});

test('the same seed, launch and inputs give the same mission, and a replay repeats its actions', (t) => {
  stage(t, { phases: [{ id: 'a', label: 'A', cutscene: { id: 'x', ttl: 5 }, objectives: [wait('one', 3)] }, { id: 'b', label: 'B', begin: 'night', objectives: [wait('two', 20)] }] });
  const opts = { campaign: { ...sanitizeCampaignLaunch({ missionId: STAGE, difficulty: 'iron_vow', upgrades: ['frost_kale'], relicVault: ['thorns'] }) } };
  const words = { 20: 'skipCutscene', 400: { type: 'triggerHorn', call: 'well' }, 700: 'retryCheckpoint', 900: 'triggerHorn' };
  const play = () => {
    const s = createGame(11, opts), rec = createReplayRecorder({ seed: 11, opts });
    for (let i = 0; i < 1100; i++) {
      const inputs = s.heroes.map((h, k) => botInput(s, k));
      if (words[i]) inputs[JADE].ping = campaignOrderWord(words[i]);
      rec.recordTick(i, inputs);
      step(s, rec.getLastInputs(), DT); // as the file keeps them: it rounds a bot's stick
    }
    return { s, rec };
  };
  const { s: a, rec } = play(), { s: b } = play();
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.campaign.rt.retries, 1);
  const file = parseReplay(exportReplay(rec.finalize({ durationTicks: 1100, winner: null, wave: a.wave })));
  assert.ok(file.ok);
  const player = createReplayPlayer(file.replay, { createGameFn: createGame, stepFn: step });
  assert.equal(snapshot(player.seek(1100)), snapshot(a));
});

// ---------------------------------------------------------------- bots

test('a bot\'s directive follows the objective, and a hurt bot looks after itself', (t) => {
  stage(t, ESCORT);
  const s = launch(), k = s.campaign.cradle, h = s.heroes[JADE + 1];
  Object.assign(h, { x: 1800, y: 900 });
  const d = campaignBotDirective(s, h.i), dist = Math.hypot(d.x - k.x, d.y - k.y);
  assert.ok(dist < 100 && d.transit);
  const out = botInput(s, h.i), toward = (k.x - h.x) * out.mx + (k.y - h.y) * out.my;
  assert.ok(toward > 0);
  assert.equal(campaignBotDirective(s, 0), null, 'a rival bot has no part in it');
  stage(t, { phases: [{ id: 'a', label: 'A', objectives: [wait()] }], hooks: { directive: (ctx, o) => (o.kind === 'cog' ? { x: 1, y: 2 } : null) } });
  const own = launch();
  assert.deepEqual([campaignBotDirective(own, 13), campaignBotDirective(own, 12)], [{ x: 1, y: 2 }, null], 'a mission may say so itself');
  stage(t, { phases: [{ id: 'a', label: 'A', objectives: [wait()] }] });
  const ahead = launch();
  ahead.campaign.phaseIndex = 3; // what a browser without the mission's pack is sent: a phase it does not know
  assert.equal(campaignBotDirective(ahead, 13), null);
  assert.ok(botInput(JSON.parse(snapshot(ahead)), 13, false), 'a touch player\'s aim still has an answer');
});

for (const act of CAMPAIGN_ACTS) {
  test(`bots alone can win every mission of ${act.id} on Keeper, in a snapshot under 80 KB`, () => {
    for (const id of act.missions) {
      const s = createGame(101, { campaign: { missionId: id, difficulty: 'keeper', doctrine: 'graft' } });
      let most = 0;
      for (let i = 0; i < 60 * 60 * 20 && s.phase !== 'over'; i++) {
        if (i % 60 === 0) most = Math.max(most, snapshot(s).length);
        step(s, s.heroes.map((h, k) => botInput(s, k)), DT);
      }
      assert.equal(s.campaign.outcome, 'victory', `${id}: ${s.campaign.failure ?? `stuck in ${s.campaign.phaseLabel}`}`);
      assert.ok(most < 80000, `${id}: ${most} bytes`);
    }
  });
}

// ---------------------------------------------------------------- launches and saves

test('a launch is rebuilt from scratch: known ids, once each, inside their limits', () => {
  for (const raw of [null, undefined, 'c02_the_count', [], {}, { missionId: '__proto__' }, { missionId: ['c02_the_count'] }]) assert.equal(sanitizeCampaignLaunch(raw), null);
  assert.deepEqual(sanitizeCampaignLaunch({
    missionId: STAGE, difficulty: '__proto__', slotIndex: 99, upgrades: ['seed_oil', 'seed_oil', 'nope', {}], relicVault: ['thorns', 'pierce', 'nope'], travelerPack: 'yes', heroKind: 'prism', aspect: 1, slot: 1e9, maxPlayers: 40, public: 1, evil: 'x',
  }), { missionId: STAGE, difficulty: 'veteran', slotIndex: 2, upgrades: ['seed_oil'], relicVault: ['pierce'], travelerPack: false, doctrine: undefined, slot: 10 + getMission(STAGE).hero, heroKind: null, aspect: 0, maxPlayers: 5, public: false });
  for (const difficulty of [['keeper'], { toString: () => 'keeper' }, null, 1]) assert.equal(sanitizeCampaignLaunch({ missionId: STAGE, difficulty }).difficulty, 'veteran', 'only a string names a difficulty');
  assert.equal(createCampaignStore(memory({ version: 1, active: 0, slots: [{ name: 'A', difficulty: ['keeper'] }] })).exportCampaignBlock().slots[0].difficulty, 'veteran');
  const ok = sanitizeCampaignLaunch({ missionId: STAGE, travelerPack: true, heroKind: 'prism', aspect: 1, slot: 2, maxPlayers: 3, public: true });
  assert.deepEqual([ok.heroKind, ok.aspect, ok.slot, ok.maxPlayers, ok.public], ['prism', 1, 12, 3, true]);
  assert.deepEqual(sanitizeCampaignLaunch(ok), ok, 'a clean one is left as it is');
  const full = { t: 'startCampaign', key: 'k'.repeat(64), playerName: 'n'.repeat(24), passcode: 'p'.repeat(64), ...sanitizeCampaignLaunch({ missionId: 't06_drowned_bell', difficulty: 'iron_vow', doctrine: 'seawall', heroKind: 'kestrel', upgrades: HOLD_UPGRADES.map((u) => u.id), relicVault: RELIC_IDS }) };
  assert.ok(JSON.stringify(full).length < 2048, 'the largest there is fits one message');
});

function memory(kept) {
  const m = new Map(kept === undefined ? [] : [[campaign.CAMPAIGN_KEY, typeof kept === 'string' ? kept : JSON.stringify(kept)]]);
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}
const won = (missionId, more) => ({ missionId, outcome: 'victory', medal: 'silver', difficulty: 'veteran', salvage: 50, recordsUnlocked: getMission(missionId).records, relicRewards: getMission(missionId).relics, packUnlocks: getMission(missionId).pack, stats: { seconds: 100 }, ...more });

test('three save slots: each its own story, kept between visits', () => {
  const storage = memory(), store = createCampaignStore(storage);
  assert.deepEqual([store.active(), store.nextMission(), store.launch('p1_cradle'), store.exportCampaignBlock()], [null, null, null, null], 'an empty store starts nothing');
  store.create(0, { name: 'Wren', difficulty: 'iron_vow' });
  assert.deepEqual([store.isUnlocked('p1_cradle'), store.isUnlocked('p2_first_night'), store.nextMission()], [true, false, 'p1_cradle']);
  assert.equal(store.launch('p2_first_night'), null);
  assert.equal(store.launch('p1_cradle', { maxPlayers: 4 }).difficulty, 'iron_vow');
  assert.equal(store.recordResult(won('p1_cradle', { outcome: 'defeat' })), null);
  const first = store.recordResult(won('p1_cradle', { difficulty: 'iron_vow' }));
  assert.deepEqual([first.first, first.salvage, first.medal], [true, 50, 'silver']);
  assert.deepEqual([store.recordResult(won('p1_cradle')).salvage, store.recordResult(won('p1_cradle', { medal: 'gold', salvage: 70 })).salvage], [0, 20], 'paid once, and then only for doing better');
  assert.equal(store.nextMission(), 'p2_first_night');
  store.create(2, { name: 'Second' });
  assert.deepEqual(store.list().map((o) => [o.empty, o.name, o.done]), [[false, 'Wren', 1], [true, undefined, undefined], [false, 'Second', 0]]);
  const again = createCampaignStore(storage);
  assert.equal(again.activeIndex, 2);
  assert.ok(again.select(0) && !again.select(3));
  assert.deepEqual(again.active().missions.p1_cradle, { medal: 'gold', clears: 3, best: 100, ironVow: true, paid: 70 });
  assert.ok(again.erase(0) && !again.erase(0));
  assert.equal(again.active(), null);
});

test('upgrades want their mission, their medals and their Salvage; the Vault wants its shelves', () => {
  const store = createCampaignStore(memory());
  store.create(0);
  assert.equal(store.buyUpgrade('oiled_chain').error, 'mission');
  store.recordResult(won('p1_cradle', { salvage: 10 }));
  assert.equal(store.buyUpgrade('oiled_chain').error, 'salvage');
  store.recordResult(won('p1_cradle', { salvage: 100 }));
  assert.deepEqual(store.buyUpgrade('oiled_chain'), { ok: true, salvage: 60 });
  assert.deepEqual([store.buyUpgrade('oiled_chain').error, store.buyUpgrade('nope').error], ['owned', 'unknown']);
  store.recordResult(won('p2_first_night', { medal: 'bronze' }));
  store.recordResult(won('p3_sundering', { medal: 'bronze' }));
  assert.equal(store.upgradeError('seed_oil'), null);
  store.recordResult(won('c01_landfall', { medal: 'bronze' }));
  store.recordResult(won('c02_the_count', { medal: 'bronze' }));
  store.recordResult(won('c03_the_mantle', { medal: 'bronze', relicRewards: ['swiftstep', 'thorns', 'nope'] }));
  assert.deepEqual(store.active().vault, RELIC_IDS.filter((id) => ['swiftstep', 'thorns'].includes(id)));
  assert.deepEqual(store.equip(['thorns', 'swiftstep', 'pierce']).length, 1, 'one shelf');
  assert.deepEqual(store.launch('c04_blood_moon').upgrades, ['oiled_chain']);
  assert.equal(store.launch('c04_blood_moon').relicVault.length, 1);
  assert.equal(store.isUnlocked('t01_sunken_causeway'), false);
  store.configure({ travelerPack: true });
  assert.equal(store.isUnlocked('t01_sunken_causeway'), true, 'a tale opens after its mission, with the pack on');
});

test('a damaged or old save is read as far as it can be', () => {
  for (const kept of ['{', '[]', 'null', '7', 'x'.repeat(70000), { slots: 'x' }]) assert.equal(createCampaignStore(memory(kept)).active(), null);
  const bad = createCampaignStore(memory({ active: 9, slots: [{ name: 7, difficulty: 'x', salvage: -4, missions: { p1_cradle: { medal: 'platinum' }, nope: { medal: 'gold' }, p2_first_night: { medal: 'gold', clears: 'x' } }, upgrades: ['nope'], vault: ['thorns'], equipped: ['pierce'] }] }));
  bad.select(0);
  assert.ok(bad.active().born > 0, 'a save from before they had a name of their own is given one');
  assert.deepEqual({ ...bad.active(), born: 0 }, { name: 'Keeper', born: 0, difficulty: 'veteran', travelerPack: false, salvage: 0, missions: { p2_first_night: { medal: 'gold', clears: 1, best: 0, ironVow: false, paid: 0 } }, records: [], upgrades: [], vault: ['thorns'], equipped: [], pack: [], doctrine: null });
  assert.equal(createCampaignStore(memory({ name: 'Bare', missions: { p1_cradle: { medal: 'bronze', clears: 1 } } })).active().name, 'Bare', 'one bare save becomes the first slot');
  const store = createCampaignStore({ getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } });
  assert.ok(store.create(0), 'without storage it works and forgets');
});

test('two tabs: an older one never undoes what a newer one saved, whatever it writes', () => {
  const begun = (...names) => { // a browser with these saves, open in two tabs
    const disk = memory(), a = createCampaignStore(disk);
    names.forEach((name, i) => a.create(i, { name }));
    a.select(0);
    return { a, b: createCampaignStore(disk), now: () => createCampaignStore(disk) };
  };
  const writes = {
    win: (s) => s.recordResult(won('p1_cradle', { salvage: 10, medal: 'bronze' })), purchase: (s) => s.buyUpgrade('oiled_chain'), select: (s) => s.select(1),
    rename: (s) => s.configure({ name: 'New' }), difficulty: (s) => s.configure({ difficulty: 'iron_vow' }), equip: (s) => s.equip([]),
    'delete of another slot': (s) => s.erase(1), 'a new save in another slot': (s) => s.create(2, { name: 'Third' }), import: (s) => s.importCampaignBlock({ slots: [null, null, { name: 'Came' }] }),
  };
  for (const [what, write] of Object.entries(writes)) {
    const { a, b, now } = begun('Wren', 'Other');
    a.recordResult(won('p1_cradle', { salvage: 100 }));
    a.recordResult(won('p2_first_night'));
    write(b);
    const block = now().exportCampaignBlock().slots[0];
    assert.deepEqual([Object.keys(block.missions), block.missions.p1_cradle.medal], [['p1_cradle', 'p2_first_night'], 'silver'], what);
    assert.equal(block.salvage, what === 'purchase' ? 110 : 150, `${what}: the Salvage too, less only what was spent`);
  }

  const gone = begun('Wren');
  gone.a.erase(0);
  assert.deepEqual([gone.b.recordResult(won('p1_cradle')), gone.b.configure({ name: 'Back' }), gone.b.buyUpgrade('oiled_chain').ok, gone.b.select(1)], [null, false, false, true]);
  assert.equal(gone.now().exportCampaignBlock(), null, 'an erased save stays erased');

  const anew = begun('Wren');
  anew.a.erase(0);
  anew.a.create(0, { name: 'Robin' });
  assert.equal(anew.b.recordResult(won('p1_cradle')), null, 'a win of the old story is not written into the new one');
  assert.deepEqual(anew.now().list()[0], { index: 0, empty: false, name: 'Robin', difficulty: 'veteran', done: 0, medals: 0, records: 0, active: true });
  const late = begun('Wren');
  late.a.create(0, { name: 'Robin' });
  assert.equal(late.b.erase(0), false, 'nor is a save begun there since erased by a tab that never saw it');
  const empty = begun();
  empty.a.create(0, { name: 'Robin' });
  assert.equal(empty.b.create(0, { name: 'Over' }), null);
  assert.equal(empty.now().active().name, 'Robin');
});

test('a win told twice is saved once, and the debrief can still say what it gave', () => {
  const disk = memory(), a = createCampaignStore(disk), win = won('p1_cradle', { match: 'boot 1' });
  a.create(0);
  const gains = a.recordResult(win);
  assert.deepEqual(createCampaignStore(disk).recordResult(win), gains, 'after a reload');
  assert.deepEqual([a.recordResult(win).first, a.active().missions.p1_cradle.clears, a.active().salvage], [true, 1, 50]);
  assert.equal(a.recordResult({ ...win, match: 'boot 2' }).first, false);
  assert.equal(a.active().missions.p1_cradle.clears, 2, 'another match is another clear');
  for (let i = 3; i < 60; i++) a.recordResult({ ...win, match: `boot ${i}` });
  assert.ok(JSON.parse(disk.getItem(campaign.CAMPAIGN_KEY)).receipts.length <= 12);
  assert.ok(!('receipts' in a.exportCampaignBlock()));
  a.create(1);
  assert.equal(a.recordResult({ ...win, match: 'boot 59' }).first, true, 'a friend\'s seat may have been held for another save');
});

test('a win goes to the save its mission was started from, whatever another tab has made active, and never to a replacement', () => {
  const disk = memory(), a = createCampaignStore(disk);
  a.create(0, { name: 'A' });
  const place = JSON.parse(JSON.stringify(a.place())); // as it goes through a reload
  const b = createCampaignStore(disk);
  b.create(1, { name: 'B' });
  const again = createCampaignStore(disk);
  assert.equal(again.active().name, 'B');
  again.resume(place);
  assert.equal(again.active().name, 'A');
  const other = createCampaignStore(disk);
  assert.ok(other.recordResult(won('p1_cradle'), place));
  assert.deepEqual(createCampaignStore(disk).list().map((o) => o.done), [1, 0, undefined]);
  assert.equal(other.active().name, 'B', 'and this tab stays on its own');
  b.create(0, { name: 'C' });
  assert.equal(other.recordResult(won('p2_first_night'), place), null);
  other.resume(place);
  assert.equal(other.active().name, 'B');

  const empty = memory(), guest = createCampaignStore(empty), none = JSON.parse(JSON.stringify(guest.place()));
  createCampaignStore(empty).create(2, { name: 'Late' });
  assert.equal(guest.recordResult(won('p1_cradle'), none), null, 'a mission played with no save');
  assert.equal(guest.place().index, 2, 'but the next one finds the save another tab began');
});

test('a change the storage would not take is made again on what it holds by then', () => {
  const disk = memory(), a = createCampaignStore(disk);
  a.create(0);
  a.create(1, { name: 'Other' });
  a.select(0);
  const b = createCampaignStore(disk), put = disk.setItem;
  const full = (f) => { disk.setItem = () => { throw new Error('quota'); }; f(); disk.setItem = put; };
  full(() => { b.configure({ name: 'Offline' }); b.recordResult(won('p2_first_night', { match: 'm 2' })); });
  assert.deepEqual(Object.keys(b.active().missions), ['p2_first_night'], 'this tab knows of it');
  a.recordResult(won('p1_cradle'));
  b.select(1);
  const now = createCampaignStore(disk);
  now.select(0);
  assert.deepEqual([now.active().name, Object.keys(now.active().missions), now.active().salvage], ['Offline', ['p1_cradle', 'p2_first_night'], 100]);
  assert.equal(now.active().missions.p2_first_night.clears, 1);
  assert.equal(now.list()[1].done, 0, 'on the slot it was made for');

  full(() => b.select(0));
  full(() => b.configure({ name: 'Lost' }));
  a.erase(0);
  a.create(0, { name: 'New' });
  b.select(1);
  assert.equal(createCampaignStore(disk).list()[0].name, 'New', 'and not at all on a campaign begun there since');
});

test('saves from before they had a name: the same in every tab, and not the same as what comes after them', () => {
  const old = { version: 1, active: 0, slots: [{ name: 'Old', missions: { p1_cradle: { medal: 'gold', clears: 1, best: 30 } } }] };
  const disk = memory(old), a = createCampaignStore(disk), b = createCampaignStore(disk);
  assert.equal(a.active().born, b.active().born);
  assert.ok(a.recordResult(won('p2_first_night')) && b.recordResult(won('p3_sundering')));
  assert.deepEqual(Object.keys(createCampaignStore(disk).active().missions), ['p1_cradle', 'p2_first_night', 'p3_sundering']);
  a.erase(0);
  a.importCampaignBlock(old);
  assert.equal(b.erase(0), false, 'the same old save brought in again is another campaign');
  assert.equal(createCampaignStore(disk).active().name, 'Old');
});

test('a page from before saves had a name of their own writes one without it: a mission begun here still counts', () => {
  const old = { version: 1, active: 0, slots: [{ name: 'Old', missions: {} }] };
  const disk = memory(old), a = createCampaignStore(disk), place = a.place();
  disk.setItem('emberhold-campaign-v1', JSON.stringify({ ...old, slots: [{ name: 'Old', difficulty: 'iron_vow', missions: {} }] }));
  assert.ok(a.recordResult(won('p1_cradle'), place));
  assert.ok(createCampaignStore(disk).active().missions.p1_cradle);

  const later = a.place();
  disk.setItem('emberhold-campaign-v1', JSON.stringify({ ...old, slots: [{ name: 'Second', missions: {} }] }));
  assert.ok(!a.recordResult(won('p2_first_night'), later), 'but not in another campaign begun there');
});

test('the saves go through an EHP1 profile and join the ones already there', () => {
  const from = createCampaignStore(memory()), to = createCampaignStore(memory());
  from.create(1, { name: 'Wren' });
  from.recordResult(won('p1_cradle', { medal: 'gold', salvage: 80 }));
  from.recordResult(won('p2_first_night'));
  const text = encodeProfile({ stats: { kills: 3 }, campaign: from.exportCampaignBlock() }), back = decodeProfile(text);
  assert.deepEqual(back.data.campaign, from.exportCampaignBlock(), 'nothing is lost on the way');
  assert.ok(!('campaign' in decodeProfile(encodeProfile({ stats: { kills: 3 } })).data), 'a profile without one is as it always was');
  assert.ok(to.importCampaignBlock(back.data.campaign));
  assert.notEqual(to.active().born, from.active().born, 'in an empty slot it is a campaign of its own');
  assert.deepEqual({ ...to.active(), born: 0 }, { ...from.active(), born: 0 });
  const mine = createCampaignStore(memory());
  mine.create(1, { name: 'Mine' });
  mine.recordResult(won('p1_cradle', { salvage: 200 }));
  mine.importCampaignBlock(back.data.campaign);
  const merged = mine.active();
  assert.deepEqual([merged.name, merged.missions.p1_cradle.medal, merged.salvage, Object.keys(merged.missions).length], ['Mine', 'gold', 200, 2]);
  mine.importCampaignBlock(back.data.campaign);
  assert.deepEqual(mine.active(), merged, 'twice is the same as once');
  for (const bad of [null, 'x', {}, { slots: [null] }]) assert.equal(mine.importCampaignBlock(bad), false);
  const hostile = decodeProfile(encodeProfile({ campaign: { slots: [{ name: '\u202eevil\n', missions: { ['a'.repeat(200)]: {}, p1_cradle: { medal: 'gold', clears: -5, hostKey: 'x' } }, records: [{}, 'rec_01_fall', 'rec_01_fall'] }, 1, 2, 3, 4] } })).data.campaign;
  assert.deepEqual([hostile.slots.length, hostile.slots[0].name, hostile.slots[0].records, hostile.slots[0].missions], [3, 'evil', ['rec_01_fall'], { p1_cradle: { medal: 'gold', clears: 0, best: 0, ironVow: false, paid: 0 } }]);
});

test('the store\'s progress is what the trophies ask for', () => {
  const store = createCampaignStore(memory()), trophies = createAchievementStore(memory());
  store.create(0);
  for (const id of ['p1_cradle', 'p2_first_night']) store.recordResult(won(id));
  assert.deepEqual(trophies.recordExternal('campaign_progress', store.progress()), []);
  store.recordResult(won('p3_sundering'));
  assert.deepEqual(trophies.recordExternal('campaign_progress', store.progress()), ['campaign_prologue']);
  for (const id of MISSION_IDS.slice(3)) store.recordResult(won(id, { difficulty: 'iron_vow' }));
  assert.deepEqual(trophies.recordExternal('campaign_progress', store.progress()), ['campaign_act1', 'campaign_act2', 'campaign_act3', 'campaign_complete', 'campaign_records', 'campaign_iron_vow', 'campaign_act5', 'campaign_first_thaw', 'campaign_thaw_vow', 'campaign_thaw_records']);
});

test('a room list says which mission a campaign room is on, and nothing new of any other', () => {
  const rec = createRoomManager().createRoom({ name: 'Plain' });
  assert.ok(!('campaign' in summarizeRoom(rec)));
  rec.campaign = { missionId: STAGE, act: 'act1_landfall', title: 'The Count', difficulty: 'veteran', travelerPack: false, hostKey: 'secret' };
  assert.deepEqual(summarizeRoom(rec).campaign, { missionId: STAGE, act: 'act1_landfall', title: 'The Count', difficulty: 'veteran', travelerPack: false });
});

// ---------------------------------------------------------------- Book II: doctrines, their choice, upgrades and mantles

const SKY = 'c17_sunk_marches';
/** The same Act VI mission under a doctrine, or none, on dry ground with a held day. */
function sky(t, more, mission = {}) {
  const was = getMission(SKY);
  t.after(() => put(was));
  registerMissionPack([{ id: SKY, map: undefined, eclipse: null, triggers: [], hooks: Object.fromEntries(Object.keys(was.hooks).map((k) => [k, () => {}])), phases: [{ id: 'a', label: 'A', clock: 'held', objectives: [wait()] }], ...mission }]);
  return createCampaignGame(7, { missionId: SKY, ...more });
}
/** A finished structure of ours by the Ember. */
const work = (s, type, dx = 90, dy = 0) => {
  const em = s.teams[0].ember, st = addStruct(s, type, 0, Math.floor((em.x + dx) / 40), Math.floor((em.y + dy) / 40));
  st.wait = 0;
  return st;
};

test('a doctrine acts in Act VI and its two tales only, and is on the wire', (t) => {
  for (const id of [...MISSION_IDS, ...TALE_IDS]) {
    const on = id >= 'c17' && id < 'c21' || id === 't05_barge_ghost' || id === 't06_drowned_bell';
    assert.equal(usesDoctrine(getMission(id)), on, id);
    assert.equal(sanitizeCampaignLaunch({ missionId: id, doctrine: 'graft' }).doctrine, on ? 'graft' : undefined, id);
  }
  for (const bad of ['nope', '__proto__', 1, ['graft'], null]) assert.equal(sanitizeCampaignLaunch({ missionId: SKY, doctrine: bad }).doctrine, undefined);
  assert.equal(wire(sky(t, { doctrine: 'alloy' })).doctrine, 'alloy');
  for (const d of DOCTRINES) assert.ok(d.name && SPEAKERS[d.speaker] && d.want && d.desc && Object.keys(d.effects).length, d.id);
});

test('Hearthwright Alloy: works take less, and burn a melee enemy that strikes them', (t) => {
  const struck = (doctrine) => {
    const s = sky(t, { doctrine }), em = s.teams[0].ember, wall = work(s, 'wall', 0, 200);
    for (let x = -5; x <= 5; x++) for (let y = -5; y <= 5; y++) if (Math.max(Math.abs(x), Math.abs(y)) === 5 && (x || y !== 5)) work(s, 'wall', x * 40, y * 40); // shut in, so it must come through
    s.heroes.forEach((h) => { h.x = em.x; h.y = em.y - 120; });
    const e = spawnEnemy(s, 'breaker', 2, wall.x, wall.y + 45);
    run(s, 1.5);
    return { lost: wall.max - wall.hp, burnt: e.max - e.hp };
  };
  const bare = struck(), alloy = struck('alloy');
  assert.ok(bare.lost > 0 && Math.abs(alloy.lost / bare.lost - 0.88) < 0.01, `${alloy.lost} of ${bare.lost}`);
  assert.equal(bare.burnt, 0);
  assert.ok(alloy.burnt > 0 && alloy.burnt % 6 === 0, `6 a strike: ${alloy.burnt}`);
});

test('Tidewarden Seawall: the shield lingers, and a Lamp lets its team build further', (t) => {
  const none = sky(t), wall = sky(t, { doctrine: 'seawall' });
  assert.equal(lampBuildRadius(wall, 0) - lampBuildRadius(none, 0), 60);
  assert.equal(lampBuildRadius(wall, 1), lampBuildRadius(none, 0), 'ours, not a rival\'s');
  const [far, near] = [wall, none].map((s) => {
    const lamp = work(s, 'lamp', 0, 200), cx = lamp.cx, cy = lamp.cy + 5; // 200 units from the Lamp
    Object.assign(s.teams[0], { scrap: 999 });
    s.heroes[0].x = lamp.x - 900;
    return canBuild(s, 0, 'wall', cx, cy);
  });
  assert.deepEqual([near, far], ['range', null]);
  const linger = (s) => { const h = s.heroes[0], g = work(s, 'shield', 200); Object.assign(h, { x: g.x + 30, y: g.y }); step(s, IDLE, DT); return h.fieldTtl; };
  assert.equal(linger(sky(t, { doctrine: 'seawall' })) - linger(sky(t)), 4);
});

test('Seedkeeper Graft: works near the Ember mend, and each hero has one Relic empowered, drawn from nowhere', (t) => {
  const none = sky(t), graft = sky(t, { doctrine: 'graft' });
  assert.equal(graft.seed, none.seed, 'no number was taken from the match');
  const crewOf = (s) => s.heroes.slice(0, 5);
  assert.ok(crewOf(none).every((h) => !h.empowered?.length) && crewOf(graft).every((h) => h.empowered.length === 1 && h.relics.includes(h.empowered[0])));
  assert.deepEqual(crewOf(graft).map((h) => h.relics), crewOf(none).map((h) => h.relics));
  for (const [s, gain] of [[none, 0], [graft, 6]]) {
    const near = work(s, 'wall', 0, 200), far = work(s, 'wall', 0, 600);
    near.hp = far.hp = 50;
    run(s, 2);
    assert.ok(Math.abs(near.hp - 50 - gain) < 0.2 && far.hp === 50, `${near.hp}, ${far.hp}`);
  }
});

test('Book II\'s upgrades: cheaper works, a faster return, quicker feet in water, a crate at dawn', (t) => {
  const up = (...upgrades) => sky(t, { upgrades }), bare = up(), brass = up('pylon_brass');
  const price = (s) => [buildCost('anvil', 'wall', s.heroes[0]), upgradeCost('anvil', 'turret', 3, s.heroes[0])];
  assert.deepEqual(price(brass), [Math.round(STRUCTS.wall.cost * 0.9), Math.round(Math.round(STRUCTS.turret.cost * 0.9) * 1.5)]);
  assert.ok(price(bare)[0] > price(brass)[0]);
  assert.equal(buildCost('anvil', 'wall', JSON.parse(snapshot(brass)).heroes[0]), price(brass)[0], 'the client reads the same price from the wire');
  const back = (s) => { s.heroes[1].alive = false; s.heroes[1].respawn = 5; let n = 0; while (!s.heroes[1].alive && n++ < 600) step(s, IDLE, DT); return n / 60; };
  assert.ok(Math.abs(back(up()) - 5) < 0.1 && Math.abs(back(up('rowers_line')) - 4) < 0.1);
  const wet = (s) => { const h = s.heroes[2], dry = heroSpeed(h, s); Object.assign(h, { soaked: 1, soakSlow: 0.4 }); return heroSpeed(h, s) / dry; };
  assert.ok(Math.abs(wet(up()) - 0.6) < 1e-9 && Math.abs(wet(up('tidal_charts')) - 0.8) < 1e-9);
  const dawnScrap = (s) => { s.wrecks.length = 0; s.phase = 'night'; s.wave = 1; s.spawn.length = 0; s.enemies.length = 0; step(s, IDLE, DT); const em = s.teams[0].ember; return s.wrecks.filter((w) => w.drop && Math.hypot(w.x - em.x, w.y - em.y) < 260).map((w) => w.scrap); };
  const nights = { phases: [{ id: 'a', label: 'A', begin: 'night', objectives: [wait()] }] };
  const crates = (...upgrades) => { const s = sky(t, { upgrades }, nights); step(s, IDLE, DT); return dawnScrap(s); };
  assert.deepEqual([crates(), crates('barge_beacon')], [[], [45]]);
});

test('Book II\'s mantles: the third Aspect with the Thaw\'s kit, and its travelers with the pack', () => {
  const pick = (missionId, heroKind, travelerPack, aspect = 0) => { const l = sanitizeCampaignLaunch({ missionId, heroKind, travelerPack, aspect }); return [l.heroKind, l.aspect]; };
  assert.deepEqual([pick(SKY, 'dart', false, 2), pick('c13_pear_whip', 'dart', false, 2)], [['dart', 2], ['dart', 1]].map((v, i) => (i ? pick('c12_citadel', 'dart', false, 2) : v)));
  for (const kind of ['kestrel', 'loom', 'vesper']) {
    assert.equal(pick('c13_pear_whip', kind, true)[0], kind);
    assert.equal(pick('t05_barge_ghost', kind, false)[0], kind, 'a tale has the pack');
    assert.equal(pick('c13_pear_whip', kind, false)[0], null);
    assert.equal(pick('c12_citadel', kind, true)[0], null, 'not in Book I');
  }
  const store = createCampaignStore(memory());
  store.create(0);
  store.recordResult(won('t05_barge_ghost'));
  assert.ok(['kestrel', 'arc_beacon'].every((id) => store.active().pack.includes(id)), String(store.active().pack));
});

test('the choice of a doctrine: after chapter 16, before Act VI, and it stands until the story is told', () => {
  const store = createCampaignStore(memory()), upTo = (id) => { for (const m of MISSION_IDS.slice(0, MISSION_IDS.indexOf(id) + 1)) if (!store.active().missions[m]) store.recordResult(won(m)); };
  assert.equal(store.doctrineError('graft'), 'empty');
  store.create(0, { travelerPack: true });
  upTo('c15_the_eighty_six');
  assert.deepEqual([store.active().doctrine, store.needsDoctrine(), store.chooseDoctrine('graft')], [null, false, { ok: false, error: 'mission' }]);
  upTo('c16_three_weights');
  assert.deepEqual([store.needsDoctrine(), store.nextMission(), store.isUnlocked(SKY), store.launch(SKY)], [true, SKY, false, null]);
  assert.equal(store.chooseDoctrine('nope').error, 'unknown');
  assert.deepEqual(store.chooseDoctrine('seawall'), { ok: true });
  assert.deepEqual([store.needsDoctrine(), store.isUnlocked(SKY), store.launch(SKY).doctrine, store.launch('c16_three_weights').doctrine], [false, true, 'seawall', undefined]);
  assert.equal(store.chooseDoctrine('graft').error, 'stands');
  const block = store.exportCampaignBlock(), other = createCampaignStore(memory());
  other.importCampaignBlock(decodeProfile(encodeProfile({ campaign: block })).data.campaign);
  assert.equal(other.active().doctrine, 'seawall', 'it travels in a profile');
  other.erase(0);
  other.create(0);
  for (const m of MISSION_IDS.slice(0, 16)) other.recordResult(won(m));
  other.importCampaignBlock(block);
  assert.equal(other.active().doctrine, 'seawall', 'and joins a save that had not chosen');
  upTo('c20_first_thaw');
  assert.deepEqual([store.chooseDoctrine('graft'), store.active().doctrine, store.nextMission()], [{ ok: true }, 'graft', null]);
  const early = createCampaignStore(memory({ version: 1, active: 0, slots: [{ name: 'A', missions: {}, doctrine: 'graft' }] }));
  assert.equal(early.active().doctrine, null, 'a save that is not there yet has none');
});

test('a checkpoint and a replay keep a mission of Book II as it was, doctrine, upgrades and all', (t) => {
  const more = { doctrine: 'graft', upgrades: HOLD_UPGRADES.map((u) => u.id), relicVault: ['tidestone', 'thorns'], travelerPack: true, heroKind: 'kestrel', slot: 1 };
  const s = sky(t, more);
  run(s, 0.2);
  const keys = () => [s, s.campaign, s.heroes[0], s.teams[0]].map((o) => Object.keys(o)), made = keys();
  assert.ok(createCheckpoint(s) && restoreCheckpoint(s));
  assert.deepEqual(keys(), made);
  assert.deepEqual([s.campaign.doctrine, s.heroes[0].buildMult, s.heroes[0].empowered.length], ['graft', 0.9, 1]);
  const opts = { campaign: { ...sanitizeCampaignLaunch({ missionId: SKY, ...more }) }, heroChoices: { 1: { kind: 'kestrel', aspect: 0 } } };
  const live = createGame(11, opts), rec = createReplayRecorder({ seed: 11, opts });
  for (let i = 0; i < 600; i++) {
    rec.recordTick(i, live.heroes.map((h, k) => botInput(live, k)));
    step(live, rec.getLastInputs(), DT);
  }
  const file = parseReplay(exportReplay(rec.finalize({ durationTicks: 600, winner: null, wave: live.wave })));
  assert.ok(file.ok, file.error);
  assert.equal(snapshot(createReplayPlayer(file.replay, { createGameFn: createGame, stepFn: step }).seek(600)), snapshot(live));
});

// ---------------------------------------------------------------- the server

async function connect(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`), inbox = [];
  ws.binaryType = 'arraybuffer';
  let waiting = [];
  const feed = createUnpacker((m) => { inbox.push(m); waiting = waiting.filter((w) => !(w.pred(m) && (w.resolve(m), true))); });
  ws.addEventListener('message', (ev) => feed(ev.data));
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', () => reject(new Error('could not connect'))); });
  const next = (pred, what = 'a message', ms = 5000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${what}`)), ms);
    waiting.push({ pred, resolve: (m) => (clearTimeout(timer), resolve(m)) });
  });
  const send = (m) => ws.send(JSON.stringify(m));
  /** Send, and wait for the first answer of this type. */
  const ask = (m, type) => { const answer = next((r) => r.t === type, `${type} after ${m.t}`); send(m); return answer; };
  return { ws, inbox, next, send, ask, state: (ok = () => true, what = 'a state') => next((m) => m.t === 'state' && ok(m.s), what).then((m) => m.s) };
}
async function serve(t, options) {
  const server = await startServer({ port: 0, ...options });
  t.after(() => server.close());
  return server.port;
}
const PLAYABLE = { phases: [{ id: 'a', label: 'A', clock: 'held', say: [{ speaker: 'cog', text: 'Hold this.', ttl: 15 }], objectives: [wait()] }] };
const begin = (more) => ({ t: 'startCampaign', key: 'host', playerName: 'Wren', missionId: STAGE, difficulty: 'keeper', maxPlayers: 3, public: true, ...more });

test('startCampaign makes a room, seats the host on the mission\'s hold and starts it', async (t) => {
  const port = await serve(t);
  stage(t, PLAYABLE);
  const host = await connect(port), joined = host.next((m) => m.t === 'joined');
  const room = await host.ask(begin({ slot: 3, heroKind: 'dart', aspect: 1 }), 'roomJoined');
  assert.equal(room.campaign, STAGE);
  assert.equal((await joined).slot, 13);
  const lobby = await host.next((m) => m.t === 'lobby' && m.running);
  assert.deepEqual(lobby.out, [true, true, false]);
  assert.deepEqual([lobby.info.host, lobby.info.campaign.missionId, lobby.info.campaign.difficulty], [true, STAGE, 'keeper']);
  const s = await host.state();
  assert.deepEqual([s.campaign.missionId, s.campaign.difficulty, s.heroes[13].kind, s.heroes[13].aspect], [STAGE, 'keeper', 'dart', 1]);
  const { rooms } = await host.ask({ t: 'listRooms' }, 'rooms');
  assert.equal(rooms.find((r) => r.code === lobby.room).campaign.title, getMission(STAGE).title);
});

test('what startCampaign and campaignAction refuse', async (t) => {
  const port = await serve(t);
  stage(t, PLAYABLE);
  const a = await connect(port);
  assert.equal((await a.ask(begin({ missionId: 'nope' }), 'denied')).why, 'bad');
  assert.equal((await a.ask(begin({ key: '' }), 'denied')).why, 'key');
  assert.equal((await a.ask({ t: 'campaignAction', action: 'triggerHorn' }, 'campaignResult')).error, 'no_campaign');
  await a.ask(begin(), 'joined');
  await a.state();
  for (const [action, error] of [['dance', 'bad'], [{ type: '__proto__' }, 'bad'], [null, 'bad'], ['requestNext', 'not_won'], ['skipCutscene', 'no_cutscene']]) {
    const res = await a.ask({ t: 'campaignAction', action }, 'campaignResult');
    assert.deepEqual([res.ok, res.error], [false, error], String(action));
  }
  assert.equal((await a.ask({ t: 'roomConfig', mutators: { startScrap: 500 } }, 'denied')).why, 'campaign');
  assert.equal((await a.ask({ t: 'selectHero', slot: 10, kind: 'prism' }, 'denied')).why, 'canon');
  a.send({ t: 'skipDay' }); // the day is held, so there is nothing to skip
  a.send({ t: 'input', ping: 'campaign_retry_checkpoint' });
  const later = await a.state((s) => s.t > 1.5);
  assert.deepEqual([later.phase, later.teams[2].ping], ['day', undefined]);
  const closed = new Promise((resolve) => a.ws.addEventListener('close', resolve));
  a.send(begin({ junk: 'x'.repeat(3000) }));
  await closed; // over maxPayload
});

test('a friend drops in by the room\'s code, may blow the horn, and only the host moves the story', async (t) => {
  const port = await serve(t);
  stage(t, PLAYABLE);
  const host = await connect(port), lobby = host.next((m) => m.t === 'lobby' && m.room !== 'MAIN');
  host.send(begin());
  const { room: code } = await lobby;
  const guest = await connect(port);
  assert.equal((await guest.ask({ t: 'join', slot: 1, code, key: 'guest', playerName: 'Nell' }, 'denied')).why, 'out', 'no seat on a hold that is not the mission\'s');
  assert.equal((await guest.ask({ t: 'join', slot: 13, key: 'guest', kind: 'patch' }, 'joined')).slot, 13);
  await guest.state((s) => s.campaign.comms, 'speech');
  assert.equal((await guest.ask({ t: 'campaignAction', action: 'advanceComms' }, 'campaignResult')).error, 'not_host');
  assert.equal((await guest.ask(begin({ key: 'guest' }), 'denied')).why, 'not_host');
  assert.equal((await guest.ask({ t: 'campaignAction', action: 'triggerHorn', call: 'well' }, 'campaignResult')).ok, true);
  assert.deepEqual((await host.state((s) => s.teams[2].ping, 'the call')).teams[2].ping.by, 13);
  assert.equal((await host.ask({ t: 'campaignAction', action: 'advanceComms' }, 'campaignResult')).ok, true);
  await guest.state((s) => !s.campaign.comms, 'the line gone');
  const left = guest.next((m) => m.t === 'lobby' && m.info?.host, 'the host\'s crown');
  host.ws.close();
  await left;
});

test('the host\'s next launch sets the seats of the room that is there, never below the players in it', async (t) => {
  const port = await serve(t);
  stage(t, PLAYABLE);
  const host = await connect(port), guests = [await connect(port), await connect(port)];
  const { room: { code } } = await host.ask(begin({ maxPlayers: 2 }), 'roomJoined');
  await guests[0].ask({ t: 'joinRoom', code, key: 'g0' }, 'roomJoined');
  assert.equal((await guests[1].ask({ t: 'joinRoom', code, key: 'g1' }, 'denied')).why, 'full');
  const seats = (n) => host.next((m) => m.t === 'lobby' && m.info?.maxPlayers === n, `${n} seats`);
  const more = seats(3);
  host.send(begin({ maxPlayers: 3 }));
  await more;
  await guests[1].ask({ t: 'joinRoom', code, key: 'g1' }, 'roomJoined');
  await Promise.all([host.ask(begin({ maxPlayers: 4 }), 'joined'), seats(4)]);
  const fewer = seats(3);
  host.send(begin({ maxPlayers: 1 }));
  assert.equal((await fewer).info.players, 3);
});

test('a guest who leaves with calls still waiting takes them along: the host can still move the story', async (t) => {
  const port = await serve(t);
  stage(t, PLAYABLE);
  const host = await connect(port), lobby = host.next((m) => m.t === 'lobby' && m.room !== 'MAIN');
  host.send(begin());
  const { room: code } = await lobby;
  const guest = await connect(port);
  await guest.ask({ t: 'join', slot: 13, code, key: 'guest', playerName: 'Nell' }, 'joined');
  await guest.state((s) => s.campaign.comms, 'speech');
  for (let i = 0; i < 12; i++) guest.send({ t: 'campaignAction', action: 'triggerHorn', call: 'well' }); // all before the sim's next tick: more than may wait
  await guest.ask({ t: 'leave' }, 'left');
  const res = await host.ask({ t: 'campaignAction', action: 'advanceComms' }, 'campaignResult');
  assert.deepEqual([res.ok, res.error], [true, undefined]);
  await host.state((s) => !s.campaign.comms, 'the line gone');
});

test('defeat, a retry, victory, and on to the next mission on another hold with everyone in their place', async (t) => {
  const port = await serve(t);
  let fate = 'fail';
  const next = nextMissionId(STAGE), was = getMission(next);
  t.after(() => put(was));
  stage(t, { phases: [{ id: 'a', label: 'A', objectives: [wait()] }], hooks: { onStep: (ctx) => { if (ctx.clock > 0.3 && fate) ctx[fate](); } } });
  registerMissionPack([{ id: next, team: 0, rivals: [] }]);
  const host = await connect(port), lobby = host.next((m) => m.t === 'lobby' && m.room !== 'MAIN');
  const lost = host.next((m) => m.t === 'campaignOutcome');
  host.send(begin({ slot: 1 }));
  const { room: code } = await lobby;
  assert.deepEqual([(await lost).outcome, (await lost).missionId], ['defeat', STAGE]);
  const guest = await connect(port);
  await guest.ask({ t: 'join', slot: 12, code, key: 'guest' }, 'joined');
  fate = null;
  assert.equal((await host.ask({ t: 'campaignAction', action: 'retryCheckpoint' }, 'campaignResult')).ok, true);
  const back = await host.state((s) => s.phase === 'day', 'the match again');
  assert.deepEqual([back.campaign.outcome, back.winner], [null, null]);
  const outcome = guest.next((m) => m.t === 'campaignOutcome');
  fate = 'win';
  assert.deepEqual([(await outcome).outcome, (await outcome).stats.retries], ['victory', 1]);
  fate = null;
  assert.equal((await guest.ask({ t: 'campaignAction', action: 'requestNext' }, 'campaignResult')).error, 'not_host');
  const moved = [host.next((m) => m.t === 'joined'), guest.next((m) => m.t === 'joined')];
  assert.equal((await host.ask({ t: 'campaignAction', action: 'requestNext' }, 'campaignResult')).missionId, next);
  assert.deepEqual((await Promise.all(moved)).map((m) => m.slot), [1, 2]);
  assert.equal((await guest.state((s) => s.campaign.missionId === next, 'the next mission')).campaign.outcome, null);
  const { replay } = await host.ask({ t: 'getReplay' }, 'replay');
  assert.ok(replay, 'a mission is recorded');
});

test('chapter 16 to 17 in one room: refused without a doctrine, and with one the crew goes on under the host\'s', async (t) => {
  const port = await serve(t), from = 'c16_three_weights', kept = [from, SKY].map(getMission);
  t.after(() => kept.forEach(put));
  registerMissionPack([{ id: from, triggers: [], hooks: { onStep: (ctx) => ctx.win() } }]);
  const host = await connect(port), lobby = host.next((m) => m.t === 'lobby' && m.room !== 'MAIN'), done = host.next((m) => m.t === 'campaignOutcome');
  host.send(begin({ missionId: from, travelerPack: true, slot: 1, heroKind: 'kestrel' }));
  const { room: code } = await lobby, guest = await connect(port);
  await done;
  await guest.ask({ t: 'join', slot: 2, code, key: 'guest', kind: 'loom' }, 'joined');
  assert.equal((await host.ask({ t: 'campaignAction', action: 'requestNext' }, 'campaignResult')).error, 'doctrine');
  const moved = guest.state((s) => s.campaign.missionId === SKY, 'the next mission');
  host.send(begin({ missionId: SKY, travelerPack: true, doctrine: 'graft', upgrades: ['pylon_brass'], slot: 1, heroKind: 'kestrel' }));
  const s = await moved;
  assert.deepEqual([s.campaign.doctrine, s.heroes[1].kind, s.heroes[1].buildMult], ['graft', 'kestrel', 0.9]);
});

test('a player whose line was down as the mission ended gets the result when they come back', async (t) => {
  const port = await serve(t);
  let won = false;
  stage(t, { phases: [{ id: 'a', label: 'A', objectives: [wait()] }], hooks: { onStep: (ctx) => { if (won) ctx.win(); } } });
  const host = await connect(port), lobby = host.next((m) => m.t === 'lobby' && m.running && m.room !== 'MAIN');
  host.send(begin({ slot: 1 }));
  const { room: code, match } = await lobby;
  const guest = await connect(port);
  await guest.ask({ t: 'join', slot: 12, code, key: 'guest' }, 'joined');
  const told = guest.next((m) => m.t === 'campaignOutcome');
  host.ws.close();
  won = true;
  const theirs = await told;
  assert.equal(theirs.match, match, 'it names the match, so a browser told twice saves the win once');
  const back = await connect(port), mine = back.next((m) => m.t === 'campaignOutcome');
  assert.equal((await back.ask({ t: 'join', slot: 11, code, key: 'host', match }, 'joined')).slot, 11);
  assert.deepEqual(await mine, theirs);
  assert.equal(theirs.outcome, 'victory');
});

test('an address may open only so many mission rooms, and the next mission in one of them is not another', async (t) => {
  const port = await serve(t, { maxRoomsPerIp: 1 }), next = nextMissionId(STAGE), was = getMission(next);
  t.after(() => put(was));
  stage(t, PLAYABLE);
  registerMissionPack([{ id: next, team: 0, rivals: [] }]);
  const host = await connect(port), lobby = host.next((m) => m.t === 'lobby' && m.running && m.room !== 'MAIN');
  host.send(begin({ slot: 1 }));
  const { room: code } = await lobby;
  const guest = await connect(port), other = await connect(port);
  assert.equal((await guest.ask({ t: 'join', slot: 12, code, key: 'guest' }, 'joined')).slot, 12);
  assert.equal((await other.ask(begin({ key: 'other' }), 'denied')).why, 'rooms');

  // The debrief's Next Mission: a launch from the host's save, with what it has bought since.
  const moved = guest.next((m) => m.t === 'joined'), entered = guest.next((m) => m.t === 'lobby' && m.info?.campaign.missionId === next);
  assert.equal((await host.ask(begin({ missionId: next, upgrades: ['seed_oil'], maxPlayers: 3, public: false }), 'joined')).slot, 1);
  assert.equal((await moved).slot, 2, 'the guest keeps their place in the crew');
  const { room, info } = await entered;
  assert.deepEqual([room, info.maxPlayers, info.public, info.players], [code, 3, true, 2], 'the same room, as open as it was');
  const s = await guest.state((m) => m.campaign.missionId === next, 'the next mission');
  assert.deepEqual([s.campaign.upgrades, s.campaign.outcome], [['seed_oil'], null]);

  const gone = other.next((m) => m.t === 'lobby' && m.room !== 'MAIN' && m.running);
  await host.ask({ t: 'leaveRoom' }, 'leftRoom');
  await guest.ask({ t: 'leaveRoom' }, 'leftRoom');
  other.send(begin({ key: 'other' }));
  await gone; // the room is gone, and its place with it
});
