// Act VI, the end of Book II: c17 to c20. Bots alone win each on Keeper and Veteran, the rule each mission is built on does
// what it says, a retry brings it back, and every line written is said somewhere.
// The whole matches go on worker threads (this file is its own worker), each played twice from one seed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { createGame, step, snapshot, campaignHelpers as helpers, ENEMIES } from '../public/sim.js';
import { botInput } from '../public/bots.js';
import { getMission, loadMissionPacks, restoreCheckpoint, campaignBotDirective } from '../public/campaign.js';
import { getDialogue } from '../public/campaign-lore.js';
import { act6Scripts } from '../public/campaign-lore-act6.js';

const MISSIONS = ['c17_sunk_marches', 'c18_unburnt_band', 'c19_ilkas_voice', 'c20_first_thaw'];
const DOCTRINES = ['alloy', 'seawall', 'graft'];
const scripts = act6Scripts((speaker, tone, text) => ({ speaker, text }));
const DT = 1 / 60, MAX_TICKS = 60 * 60 * 12, IDLE = {};

await loadMissionPacks();
const newGame = (missionId, more) => createGame(101, { campaign: { missionId, difficulty: 'keeper', ...more } });
const bots = s => s.heroes.map(h => botInput(s, h.i, true));
const phaseOf = s => getMission(s.campaign.missionId).phases[s.campaign.phaseIndex]?.id;
const row = (s, id) => s.campaign.objectives.find(o => o.id === id);
const vars = s => s.campaign.rt.vars;
const beacon = (s, id) => s.campaign.beacons.find(b => b.id === id);
const put = (h, at) => Object.assign(h, { x: at.x, y: at.y });

/** Bots play on until `done`, or the test has waited long enough. */
function playTo(s, done) {
  for (let i = 0; i < MAX_TICKS && s.phase !== 'over'; i++) {
    if (done(s)) return s;
    step(s, bots(s), DT);
  }
  if (done(s)) return s;
  assert.fail(`never came to it: ${s.campaign.missionId} is at ${phaseOf(s)}, ${s.campaign.outcome}`);
}
const at = (missionId, phase, more) => playTo(newGame(missionId, more), s => phaseOf(s) === phase && !s.campaign.cutscene);

/** Nobody does anything for `seconds`, but for what `each` does before every tick. */
function stand(s, seconds, each) {
  for (let i = 0; i < seconds * 60; i++) {
    each?.(s);
    step(s, s.heroes.map(() => IDLE), DT);
  }
}
const nobodyComes = s => { s.enemies = s.enemies.filter(e => e.dummy); s.spawn = [{ type: 'skitter', team: 0, at: s.t + 3600, angle: 0 }]; };

function play(missionId, difficulty, doctrine) {
  const s = newGame(missionId, { difficulty, doctrine }), phases = [], said = new Set();
  let i = 0, peak = 0;
  for (; i < MAX_TICKS && s.phase !== 'over'; i++) {
    step(s, bots(s), DT);
    if (phases.at(-1) !== s.campaign.phaseIndex) phases.push(s.campaign.phaseIndex);
    if (s.campaign.comms) said.add(s.campaign.comms.text);
    if (i % 30) continue;
    const wire = snapshot(s);
    peak = Math.max(peak, Buffer.byteLength(wire));
    const seen = JSON.parse(wire); // a browser asks for the orders too, and has no ctx.vars
    for (let k = 0; k < 5; k++) campaignBotDirective(seen, k);
  }
  return { outcome: s.campaign.outcome, failure: s.campaign.failure, seconds: i / 60, phases, peak, said, final: JSON.stringify([s.campaign, s.heroes]) };
}

if (!isMainThread) {
  const { missionId, difficulty, doctrine } = workerData;
  parentPort.postMessage(doctrine ? play(missionId, difficulty, doctrine) : [play(missionId, difficulty), play(missionId, difficulty)]);
} else suite();

function suite() {
  const job = data => new Promise((resolve, reject) => { new Worker(new URL(import.meta.url), { workerData: data }).once('message', resolve).once('error', reject); });
  const runs = new Map(MISSIONS.flatMap(missionId => ['keeper', 'veteran'].map(difficulty => [`${missionId} on ${difficulty}`, job({ missionId, difficulty })])));
  const answered = MISSIONS.flatMap(missionId => DOCTRINES.map(doctrine => ({ missionId, doctrine, run: job({ missionId, difficulty: 'keeper', doctrine }) })));

  for (const [name, run] of runs) {
    test(`bots win ${name}, and the same seed plays the same`, async () => {
      const [a, b] = await run;
      assert.equal(a.outcome, 'victory', `${a.failure} in phase ${a.phases.at(-1)} after ${Math.round(a.seconds)} s`);
      assert.deepEqual(a.phases, getMission(name.split(' ')[0]).phases.map((_, i) => i), 'every phase, in order');
      assert.ok(a.peak < 80 * 1024, `snapshot of ${a.peak} bytes`);
      assert.equal(a.final, b.final);
    });
  }

  test('every line of Act VI is said somewhere, and nothing asks for a line that is not there', () => {
    const src = readFileSync(new URL('../public/campaign-act6.js', import.meta.url), 'utf8');
    assert.deepEqual(Object.keys(scripts), MISSIONS);
    for (const id of MISSIONS) {
      const voice = id.slice(0, 3).toUpperCase(), used = new Set(['victory', 'defeat', 'first_blood', 'hero_down']); // the debrief says two, everyMission the others
      const words = text => [...text.matchAll(/'(\w+)'/g)].map(m => m[1]);
      for (const m of src.matchAll(new RegExp(`\\b${voice}\\(([^)]*)\\)|(?:tell|aside)\\(ctx, ${voice}, ([^)]*)\\)`, 'g'))) for (const w of words(m[1] ?? m[2])) used.add(w);
      for (const m of src.matchAll(new RegExp(`answer\\(ctx, ${voice}, ([^)]*)\\)`, 'g'))) {
        for (const w of words(m[1])) {
          for (const d of DOCTRINES) used.add(`${w}_${d}`);
          if (getDialogue(id, `${w}_none`).length) used.add(`${w}_none`);
        }
      }
      if (voice === 'C20') { // two tables say theirs by name
        for (const m of src.matchAll(/say: '(count_\d)'/g)) used.add(m[1]);
        for (const b of getMission(id).phases[0].beacons) used.add(b.id);
      }
      assert.deepEqual([...used].sort(), Object.keys(scripts[id].commsByTrigger).sort(), id);
      const answers = DOCTRINES.map(d => Object.keys(scripts[id].commsByTrigger).filter(k => k.endsWith(`_${d}`)).length);
      assert.ok(answers.every(n => n >= 2), `${id}: two exchanges for each doctrine`);
    }
  });

  test('a mission is told in the words that fit what the player told the captains, and won whatever that was', async () => {
    const lines = (missionId, end) => Object.entries(scripts[missionId].commsByTrigger).filter(([k]) => k.endsWith(`_${end}`)).flatMap(([, v]) => v.map(l => l.text));
    for (const { missionId, doctrine, run } of answered) {
      const { outcome, said } = await run;
      assert.equal(outcome, 'victory', `${missionId}, ${doctrine}`);
      for (const end of [...DOCTRINES, 'none']) {
        for (const text of lines(missionId, end)) assert.equal(said.has(text), end === doctrine || lines(missionId, doctrine).includes(text), `${missionId}, ${doctrine}: ${text}`);
      }
    }
    for (const missionId of MISSIONS) {
      const [{ said }] = await runs.get(`${missionId} on keeper`);
      for (const text of lines(missionId, 'none')) assert.ok(said.has(text), `${missionId}, no answer: ${text}`);
    }
  });

  test('c17: after its dawn the day waits for the coils, and no Night 40 comes', () => {
    const s = at('c17_sunk_marches', 'high_water'), night = s.wave, away = () => { for (const h of s.heroes) put(h, { x: 1800, y: 1900 }); };
    s.enemies = [];
    s.spawn = [];
    stand(s, 100, away);
    assert.deepEqual([s.phase, s.wave, s.campaign.outcome], ['day', night, null]);
  });

  test('c17: the sea takes the streets from the bottom up, and a coil under it is slow, wet work and not dry', () => {
    const work = clock => { // seconds to take the Quay Street coil from `clock` on
      const s = at('c17_sunk_marches', 'coils'), h = s.heroes[0], coil = beacon(s, 'quay');
      stand(s, clock, nobodyComes);
      const t = s.t;
      for (const o of s.heroes) put(o, { x: 1800, y: 700 });
      while (!coil.done && s.t - t < 90) stand(s, DT, () => { nobodyComes(s); put(h, coil); h.hp = h.max; });
      return { s, took: s.t - t, h };
    };
    const early = work(1), late = work(36);
    assert.equal(row(early.s, 'dry').cur, 1);
    assert.equal(row(late.s, 'dry').cur, 0);
    assert.ok(late.took > early.took * 2.5, `${early.took} s dry, ${late.took} s under water`);
    assert.ok(late.h.soaked > 0 && !(early.h.soaked > 0));
    assert.equal(beacon(late.s, 'yard').label, 'The barge-yard', 'the yard is the last to go');
  });

  test('c17: one street goes under, and steps go under', () => {
    const s = at('c17_sunk_marches', 'coils'), seen = new Set();
    stand(s, 60, () => seen.add(row(s, 'coils').label.replace(/ \d+ s$/, '')));
    assert.ok(seen.has('Work four coils loose. Quay Street goes under in') && seen.has('Work four coils loose. Church steps go under in'), [...seen].join('\n'));
  });

  test('c17: the bell rings once', () => {
    const s = newGame('c17_sunk_marches');
    let rings = 0, was;
    playTo(s, () => { const id = s.campaign.cutscene?.id; if (id === 'c17_bell' && was !== id) rings++; was = id; return s.campaign.phaseIndex === 3; });
    assert.equal(rings, 1);
  });

  test('c18: a rope drags the barge down until it is cut, whoever is holding it', () => {
    const s = at('c18_unburnt_band', 'climb'), h = s.heroes[0], away = { x: 1800, y: 760 };
    for (const o of s.heroes) put(o, away);
    const climb = (seconds, each) => { const from = vars(s).height; stand(s, seconds, each); return (vars(s).height - from) / seconds; };
    const calm = () => { for (const o of s.heroes) put(o, away); for (const e of s.enemies) e.dead ||= !Object.values(vars(s).roped).includes(e.id); s.spawn = [{ type: 'skitter', team: 0, at: s.t + 3600, angle: 0 }]; };
    for (const b of s.campaign.beacons) if (b.kind === 'stake') b.done = true;
    const free = climb(1, calm);
    for (const n of [1, 2, 3]) beacon(s, `rope_${n}`).done = false;
    const roped = climb(1, calm);
    assert.ok(free > 0 && roped < 0, `${free} free, ${roped} with three on`);
    for (const e of s.enemies) e.dead = true;
    assert.ok(climb(1, calm) < 0, 'a shot dragger leaves its rope behind');
    const cut = row(s, 'lines').cur;
    for (let i = 0; i < 180 && !beacon(s, 'rope_1').done; i++) stand(s, DT, () => { calm(); put(h, beacon(s, 'rope_1')); });
    assert.ok(beacon(s, 'rope_1').done && row(s, 'lines').cur === cut + 1);
  });

  test('c18: what goes over the side lifts her, and has its price', () => {
    const s = at('c18_unburnt_band', 'climb'), h = s.heroes[0], T = s.teams[0];
    const over = id => {
      const b = beacon(s, id), from = { height: vars(s).height, scrap: T.scrap, ember: T.ember.hp };
      for (let i = 0; i < 400 && !b.done; i++) stand(s, DT, () => { nobodyComes(s); for (const o of s.campaign.beacons) if (o.kind === 'stake') o.done = true; put(h, b); });
      return { height: vars(s).height - from.height, scrap: T.scrap - from.scrap, ember: (T.ember.hp - from.ember) / T.ember.max };
    };
    T.scrap = 100;
    const crate = over('crate_1');
    assert.ok(crate.scrap === -40 && crate.height > 4, JSON.stringify(crate));
    assert.ok(row(s, 'kept').done);
    const coil = over('coil_1');
    assert.ok(coil.height > 18 && coil.ember < -0.14, JSON.stringify(coil));
    assert.equal(row(s, 'kept').done, false);
    vars(s).height = 0.01;
    for (const n of [1, 2, 3, 4]) beacon(s, `rope_${n}`).done = false;
    stand(s, 0.5);
    assert.equal(s.campaign.outcome, 'defeat', 'and at nothing they have her');
  });

  test('c19: it walks faster beside somebody, and stops when it is struck', () => {
    const s = playTo(newGame('c19_ilkas_voice'), v => vars(v).walked > 0.05);
    const it = s.enemies.find(e => e.type === 'sovereign'), far = { x: 1130, y: 900 };
    const pace = (seconds, each) => { const y = it.y; stand(s, seconds, each); return (y - it.y) / seconds; };
    const alone = pace(1, () => { for (const h of s.heroes) put(h, far); });
    const together = pace(1, () => put(s.heroes[0], { x: it.x + 100, y: it.y }));
    assert.ok(alone > 5 && together > alone * 1.3, `${alone} alone, ${together} together`);
    assert.ok(row(s, 'gentle').done);
    helpers.hurtEnemy(s, it, 40, 0, 0);
    stand(s, DT);
    assert.equal(it.hp, it.max, 'it is not to be killed');
    assert.equal(row(s, 'gentle').done, false);
    assert.equal(pace(4, () => put(s.heroes[0], { x: it.x + 100, y: it.y })), 0);
    stand(s, 2);
    assert.ok(pace(1) > 5, 'and by and by it comes on');
  });

  test('c19: a ring a gun broke mends. One on a level note from all three boats does not', () => {
    const s = at('c19_ilkas_voice', 'one_each'), star = s.enemies.find(e => e.id === vars(s).star);
    const posts = s.campaign.beacons, whole = star.rings[0];
    const man = n => () => { s.enemies = [star]; s.shots = []; s.heroes.forEach((h, i) => put(h, i < n ? posts[i] : { x: 1800, y: 420 })); for (const h of s.heroes) h.hp = h.max; };
    vars(s).torn = [0, 0, 0]; // as if none had been broken till now
    star.rings = star.rings.map(() => 0);
    stand(s, 1, man(0));
    assert.ok(star.rings.every(r => r === 0));
    stand(s, 3, man(0));
    assert.ok(star.rings.every(r => r > 0) && star.rings.length === ENEMIES.hollow_star.rings.count, `${star.rings} of ${whole}`);
    star.hp = star.max * 0.2;
    stand(s, DT, man(0));
    assert.ok(star.hp > star.max * 0.29, 'no gun shuts it while a ring is round it');
    stand(s, 8, man(2));
    assert.equal(row(s, 'rings').cur, 0, 'two horns are two horns');
    stand(s, 5, man(3));
    assert.equal(row(s, 'rings').cur, 1);
    stand(s, 5, man(0));
    assert.equal(star.rings[0], 0, 'it stays open');
    assert.ok(star.rings[1] > 0);
    stand(s, 10, man(3));
    assert.equal(row(s, 'rings').cur, 3);
  });

  test('c19: a post may stand empty for a breath, and no longer', () => {
    const s = at('c19_ilkas_voice', 'one_each'), posts = s.campaign.beacons;
    const man = n => () => { s.enemies = s.enemies.filter(e => e.id === vars(s).star); s.heroes.forEach((h, i) => { put(h, i < n ? posts[i] : { x: 1800, y: 420 }); h.hp = h.max; }); };
    stand(s, 3, man(3));
    stand(s, 0.8, man(2));
    assert.equal(vars(s).dropped, false);
    stand(s, 1, man(3));
    stand(s, 1.5, man(2));
    assert.equal(vars(s).dropped, true);
  });

  test('c19: a level horn call holds the note for whoever has lost theirs', () => {
    const s = at('c19_ilkas_voice', 'one_each'), posts = s.campaign.beacons;
    const one = () => { s.enemies = s.enemies.filter(e => e.id === vars(s).star); s.heroes.forEach((h, i) => { put(h, i ? { x: 1800, y: 420 } : posts[0]); h.hp = h.max; }); };
    stand(s, 5, one);
    assert.equal(row(s, 'rings').cur, 0);
    step(s, s.heroes.map(h => (h.i ? IDLE : { ping: 'campaign_horn_level' })), DT);
    stand(s, 5, one);
    assert.equal(row(s, 'rings').cur, 1);
  });

  test('c20: some of it wants the hill and some of it wants the line, both at once', () => {
    const s = at('c20_first_thaw', 'two_fronts'), em = s.teams[0].ember, from = { ember: em.hp, line: s.campaign.cradle.hp };
    stand(s, 40, () => { for (const h of s.heroes) { put(h, { x: 700, y: 2600 }); h.hp = h.max; } for (const st of s.structs) st.cd = 1; });
    assert.ok(em.hp < from.ember, 'the Ember is struck');
    assert.ok(s.campaign.cradle.hp < from.line, 'and so is the mooring');
  });

  test('c20: nothing goes on until everybody is back from the stone', () => {
    const s = at('c20_first_thaw', 'off_the_stone'), em = s.teams[0].ember, back = { x: em.x, y: em.y + 360 };
    const stay = touching => () => s.heroes.forEach((h, i) => { put(h, touching && !i ? { x: em.x + 80, y: em.y } : back); h.hp = h.max; });
    stand(s, 20, stay(true));
    assert.equal(phaseOf(s), 'off_the_stone');
    assert.equal(row(s, 'back').cur, 0);
    assert.ok(em.hp > 0, 'a banked fire does not go out');
    stand(s, 6, stay(false));
    assert.equal(phaseOf(s), 'held_breath');
  });

  test('c20: everything stops but the one who walks, and she counts them all', () => {
    const s = at('c20_first_thaw', 'held_breath');
    stand(s, 0.5);
    const tide = s.enemies.map(e => [e.x, e.y, e.hp]), n = s.enemies.length, em = s.teams[0].ember.hp;
    assert.ok(n > 60 && s.enemies.every(e => e.dummy));
    const go = to => s.heroes.map((h, i) => (i === 3 ? { mx: Math.sign(to.x - h.x) * (Math.abs(to.x - h.x) > 8), my: Math.sign(to.y - h.y) * (Math.abs(to.y - h.y) > 8), fire: true, aim: 0 } : { mx: 1, my: 0, fire: true }));
    // Cog moves first, so Cog is Wren until morning
    for (let i = 0; i < 30; i++) step(s, s.heroes.map((h, k) => (k === 3 ? { mx: 0, my: -1 } : IDLE)), DT);
    assert.equal(vars(s).walker, 3);
    const others = JSON.stringify(s.heroes.filter(h => h.i !== 3).map(h => [h.x, h.y]));
    let last = 0;
    for (let i = 0; i < 60 * 90 && !(row(s, 'count').cur >= 2206); i++) {
      step(s, go(s.campaign.beacons.at(-1)), DT);
      assert.ok(row(s, 'count').cur >= last, 'the count never goes back');
      last = row(s, 'count').cur;
    }
    assert.equal(last, 2206);
    assert.equal(JSON.stringify(s.heroes.filter(h => h.i !== 3).map(h => [h.x, h.y])), others, 'the rest of the crew stood');
    const now = s.enemies.map(e => [e.x, e.y, e.hp]);
    assert.deepEqual(now.filter((e, i) => String(e) !== String(tide[i])), [], 'so did the Tide, and nobody touched it');
    assert.equal(now.length, n);
    assert.equal(s.shots.length, 0);
    assert.equal(s.teams[0].ember.hp, em);
    playTo(s, () => phaseOf(s) === 'tin_cup');
    assert.equal(s.phase, 'day');
    assert.equal(s.enemies.length, 0, 'the light has been over all of it');
    assert.ok(s.heroes.every(h => !h.draft && !(h.stun > 0)));
  });

  test('a retry brings the rule of the mission back as it was', () => {
    const cases = [['c17_sunk_marches', 'tower'], ['c18_unburnt_band', 'pay_out'], ['c19_ilkas_voice', 'one_each'], ['c20_first_thaw', 'two_fronts'], ['c20_first_thaw', 'held_breath']];
    for (const [id, phase] of cases) {
      const s = playTo(newGame(id), v => phaseOf(v) === phase), c = s.campaign, look = () => structuredClone({ vars: vars(s), phase: c.phaseIndex, t: s.t, objectives: c.objectives, tide: s.enemies.length, structs: s.structs.length });
      const kept = look();
      for (let k = 0; k < 240 || c.cutscene; k++) step(s, bots(s), DT);
      const { emberSafe } = getMission(id).phases[c.phaseIndex];
      if (emberSafe !== true) {
        if (c.cradle) c.cradle.hp = -100; else s.teams[0].ember.hp = -100;
        for (let k = 0; k < 10; k++) step(s, bots(s), DT);
        assert.equal(c.outcome, 'defeat', `${id} ${phase}`);
      }
      assert.ok(restoreCheckpoint(s));
      assert.deepEqual(look(), kept, `${id} ${phase}`);
      playTo(s, () => c.outcome === 'victory' || c.phaseIndex > kept.phase + 1);
    }
  });
}
