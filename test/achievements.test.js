// The achievements: what unlocks each of the 26, how progress is counted and kept, and what the Codex is told.
// A match here is a state from createGame changed by hand between two looks, as the bot tests do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, addStruct, teamOf, ENEMIES, ECLIPSE_IDS, HERO_IDS, TEAM_SIZE, PICKUP_R } from '../public/sim.js';
import { ACHIEVEMENTS, ACHIEVEMENT_CATEGORIES, CATEGORY_LABELS, TITLES, unlockedTitles, selectedTitle, createAchievementStore } from '../public/achievements.js';

const KEY = 'emberhold-achievements-v1';
/** A stand-in for localStorage that counts its writes. kept: what is already in it. */
function memory(kept) {
  const m = new Map(kept === undefined ? [] : [[KEY, typeof kept === 'string' ? kept : JSON.stringify(kept)]]);
  const box = { writes: 0, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { box.writes++; m.set(k, String(v)); }, removeItem: (k) => m.delete(k), has: (k) => m.has(k) };
  return box;
}
const fx = (g, kind, at, team, r = 30) => g.fx.push({ id: g.nextId++, kind, x: at.x, y: at.y, r, team, ttl: 0.45 });

/**
 * A player in `slot` of a match the store has had its first look at. step(change) changes the match and shows the
 * store the snapshots either side of the change, five seconds on, and returns the ids of what that unlocked.
 */
function play({ slot = 0, storage = memory(), endless = false, seed = 1 } = {}) {
  const store = createAchievementStore(storage), team = teamOf(slot);
  let g, clock = 0;
  const step = (change = () => {}, meta = {}) => {
    const prev = structuredClone(g);
    g.t += 1 / 30;
    change(g, g.heroes[slot], g.teams[team]);
    return store.observe(prev, g, slot, { now: (clock += 5000), ...meta }).map((a) => a.id);
  };
  /** A new match on the same server: its clock starts again. */
  const match = () => {
    g = createGame(seed);
    g.endless = endless;
    assert.deepEqual(store.observe(null, g, slot, { now: (clock += 5000) }), [], 'a first look unlocks nothing');
  };
  match();
  const win = () => step((s, h, T) => { // in Endless the winner is the last Ember to fall
    if (endless) Object.assign(T, { alive: false }, { ember: { ...T.ember, hp: 0 } });
    Object.assign(s, { phase: 'over', winner: team });
  });
  const night = (wave, eclipse = null) => step((s) => Object.assign(s, { phase: 'night', wave, eclipse }));
  const dawn = () => step((s) => Object.assign(s, { phase: 'day', eclipse: null }));
  return { store, storage, step, match, win, night, dawn, team, progress: (id) => store.snapshot().progress[id], has: (id) => id in store.snapshot().unlocked };
}

test('26 trophies in five categories, each one whole, and seven titles that end where the trophies do', () => {
  assert.equal(ACHIEVEMENTS.length, 26);
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, 26, 'no id twice');
  assert.deepEqual(ACHIEVEMENT_CATEGORIES, ['first_steps', 'combat', 'world', 'heroes', 'endless_secret']);
  assert.deepEqual(ACHIEVEMENT_CATEGORIES.map((c) => CATEGORY_LABELS[c]), ['First Steps', 'Combat', 'World & Siege', 'Heroes', 'Endless & Secrets']);
  assert.deepEqual(ACHIEVEMENT_CATEGORIES.map((c) => ACHIEVEMENTS.filter((a) => a.category === c).length), [5, 6, 5, 5, 5]);
  for (const a of ACHIEVEMENTS) {
    for (const k of ['id', 'name', 'desc', 'category', 'icon']) assert.ok(typeof a[k] === 'string' && a[k], `${a.id} has no ${k}`);
    assert.ok(Number.isInteger(a.target) && a.target >= 1, `${a.id} has a target`);
    assert.equal(a.secret === true, typeof a.hint === 'string', `${a.id}: a hint for every secret, and only for a secret`);
  }
  assert.deepEqual(ACHIEVEMENTS.filter((a) => a.secret).map((a) => a.id), ['unscathed_ember', 'against_all_odds', 'emberlord']);
  assert.equal(ACHIEVEMENTS.find((a) => a.id === 'emberlord').target, ACHIEVEMENTS.length - 1, 'Emberlord asks for every other trophy');
  for (const kind of HERO_IDS) assert.ok(ACHIEVEMENTS.some((a) => a.id === `win_${kind}`), `a win trophy for ${kind}`);
  assert.deepEqual(TITLES.map((t) => [t.at, t.name]), [[0, 'Spark'], [1, 'Kindled'], [5, 'Ember Guard'], [10, 'Siegebreaker'], [15, 'Eclipse Walker'], [20, 'Warden of Ash'], [26, 'Grand Emberlord']]);
});

// ---------------------------------------------------------------- first steps

test('First Blood: the first AI enemy killed, and the trophy comes back whole', () => {
  const p = play(), prev = createGame(1), next = structuredClone(prev);
  assert.deepEqual(p.step((s, h) => h.stats.dmg++), [], 'hurting one is not killing it');
  assert.deepEqual(p.step((s, h) => h.stats.kills++), ['first_blood']);
  assert.deepEqual(p.step((s, h) => h.stats.kills++), [], 'and it is not unlocked twice');
  next.t += 1;
  next.heroes[0].stats.kills = 1;
  assert.deepEqual(createAchievementStore(memory()).observe(prev, next, 0), [{ id: 'first_blood', name: 'First Blood', desc: 'Kill an AI enemy.', category: 'first_steps', icon: 'sword', secret: false }]);
});

test('Brick by Brick: five structures where this player ordered them; nobody else\'s count', () => {
  const p = play();
  const build = (cx, team = p.team, ordered = true) => p.step((s) => addStruct(s, 'wall', team, cx, 30), { orders: ordered ? [{ type: 'wall', cx, cy: 30 }] : [] });
  assert.deepEqual(build(40, p.team, false), [], 'a bot teammate built that one');
  assert.deepEqual(build(41, 1), [], 'a rival built where we had meant to');
  assert.deepEqual(p.step((s) => addStruct(s, 'turret', p.team, 42, 30), { orders: [{ type: 'wall', cx: 42, cy: 30 }] }), [], 'not the piece we ordered');
  assert.equal(p.progress('builders_apprentice'), 0);
  for (const cx of [50, 51, 52, 53]) assert.deepEqual(build(cx), []);
  assert.equal(p.progress('builders_apprentice'), 4);
  assert.deepEqual(p.step(() => {}, { orders: [{ type: 'wall', cx: 53, cy: 30 }] }), [], 'an order still listed is not built a second time');
  assert.deepEqual(build(54), ['builders_apprentice']);
});

test('Golden Corners: our own order upgrades a structure; a teammate\'s upgrade does not count', () => {
  const p = play();
  let st;
  p.step((s) => (st = addStruct(s, 'turret', p.team, 40, 30)));
  assert.deepEqual(p.step((s) => (s.structs[0].tier = 2)), [], 'upgraded, but not by us');
  p.step((s) => addStruct(s, 'turret', p.team, 41, 30));
  assert.deepEqual(p.step((s) => (s.structs[1].tier = 2), { orders: [{ type: 'turret', cx: 41, cy: 30, tier: 2 }] }), ['master_tinkerer']);
  assert.equal(st.type, 'turret');
  assert.equal(p.progress('builders_apprentice'), 0, 'an upgrade is not a build');
});

test('Junkyard Scavenger: 50 Scrap from wrecks, counted across matches', () => {
  const p = play();
  assert.deepEqual(p.step((s, h) => (h.stats.scrap += 30)), []);
  assert.equal(p.progress('scrapper'), 30);
  p.match();
  assert.deepEqual(p.step((s, h) => (h.stats.scrap += 19)), []);
  assert.deepEqual(p.step((s, h) => (h.stats.scrap += 15)), ['scrapper']);
  assert.equal(p.progress('scrapper'), 50, 'never shown past its target');
});

test('Gem Hunter: three power-ups taken where we stand', () => {
  const p = play();
  assert.deepEqual(p.step((s, h) => fx(s, 'power', { x: h.x + 400, y: h.y }, p.team)), [], 'a teammate far off took that one');
  assert.deepEqual(p.step((s, h) => fx(s, 'power', h, 1)), [], 'a rival took that one');
  assert.deepEqual(p.step((s, h) => { h.alive = false; fx(s, 'power', h, p.team); }), [], 'nobody takes one while down');
  p.step((s, h) => (h.alive = true));
  assert.deepEqual(p.step((s, h) => fx(s, 'power', h, p.team)), []);
  assert.deepEqual(p.step((s, h) => fx(s, 'power', { x: h.x + PICKUP_R, y: h.y }, p.team)), []);
  assert.deepEqual(p.step(), [], 'a burst still on screen is not counted again');
  assert.equal(p.progress('spark_of_power'), 2);
  assert.deepEqual(p.step((s, h) => fx(s, 'power', h, p.team)), ['spark_of_power']);
});

// ---------------------------------------------------------------- combat

test('Sharpshooter: 50 AI kills in one match, not 50 over two', () => {
  const p = play();
  p.step((s, h) => (h.stats.kills = 30));
  p.match();
  assert.deepEqual(p.step((s, h) => (h.stats.kills = 30)), []);
  assert.equal(p.progress('sharpshooter'), 30, 'the best single match so far');
  assert.equal(p.progress('veteran_slayer'), 60);
  assert.deepEqual(p.step((s, h) => (h.stats.kills = 49)), []);
  assert.deepEqual(p.step((s, h) => (h.stats.kills = 50)), ['sharpshooter']);
});

test('Colossus Bane: a Colossus falls and our Ember sees the dawn', () => {
  const big = ENEMIES.colossus.r * 2, lost = play(), small = play(), p = play();
  small.night(5);
  small.step((s) => fx(s, 'pop', s.teams[0].ember, -1, ENEMIES.breaker.r * 2));
  assert.deepEqual(small.dawn(), ['untouchable'], 'only a Breaker fell');
  lost.night(5);
  lost.step((s) => fx(s, 'pop', s.teams[0].ember, -1, big));
  assert.deepEqual(lost.step((s, h, T) => Object.assign(T, { alive: false }) && Object.assign(s, { phase: 'over', winner: 1 })), [], 'our Ember fell with it');
  p.night(1); // the first night, so that nothing else is unlocked beside it
  assert.deepEqual(p.step((s) => fx(s, 'pop', s.teams[1].ember, -1, big)), [], 'not until the night is survived');
  assert.deepEqual(p.dawn(), ['colossus_bane']);
  assert.equal(p.progress('untouchable'), 0);
  const stale = play();
  stale.night(1);
  stale.step((s) => fx(s, 'pop', s.teams[0].ember, -1, big));
  stale.step((s, h, T) => (T.alive = false)); // watched the dawn from a fallen team: no trophy, and the Colossus is behind us
  stale.dawn();
  stale.step((s, h, T) => (T.alive = true));
  stale.night(1);
  assert.deepEqual(stale.dawn(), [], 'an earlier night\'s Colossus does not count for this one');
});

test('Rival Hunter: three rival heroes in one match', () => {
  const p = play();
  p.step((s, h) => (h.stats.pvp = 2));
  assert.equal(p.progress('rival_hunter'), 2);
  p.match();
  assert.deepEqual(p.step((s, h) => (h.stats.pvp = 2)), [], 'two and two in different matches');
  assert.deepEqual(p.step((s, h) => (h.stats.pvp = 3)), ['rival_hunter']);
});

test('Untouchable: a whole night from the second on without going down', () => {
  const first = play();
  first.night(1);
  assert.deepEqual(first.dawn(), [], 'the first night is too easy');
  const died = play();
  died.night(2);
  died.step((s, h) => h.stats.deaths++);
  assert.deepEqual(died.dawn(), []);
  // Joined with the night under way: its dusk was never seen.
  const joined = createAchievementStore(memory()), g = Object.assign(createGame(1), { phase: 'night', wave: 3 }), day = Object.assign(structuredClone(g), { phase: 'day', t: 1 });
  joined.observe(null, g, 0);
  assert.deepEqual(joined.observe(g, day, 0), [], 'half a night is not a whole one');
  const p = play();
  p.night(2);
  p.step((s, h) => h.stats.kills++);
  assert.deepEqual(p.dawn(), ['untouchable']);
});

test('Field Medic: 1,000 healed or repaired in one match', () => {
  const p = play({ slot: 2 });
  p.step((s, h) => (h.stats.heal = 999.5));
  assert.equal(p.progress('field_medic'), 999, 'whole numbers on the card');
  assert.deepEqual(p.step((s, h) => (h.stats.heal = 1000.2)), ['field_medic']);
});

test('Century Slayer: 250 AI kills over every match played', () => {
  const p = play();
  for (let k = 0; k < 4; k++) {
    assert.deepEqual(p.step((s, h) => (h.stats.kills = 49)), k ? [] : ['first_blood']);
    p.match();
  }
  assert.equal(p.progress('veteran_slayer'), 196);
  p.step((s, h) => (h.stats.kills = 49));
  assert.ok(!p.has('veteran_slayer') && !p.has('sharpshooter'));
  p.match();
  assert.deepEqual(p.step((s, h) => (h.stats.kills = 5)), ['veteran_slayer']);
});

// ---------------------------------------------------------------- world and siege

test('Fortress Architect: ten of our team\'s structures at Tier 2 at once', () => {
  const p = play();
  p.step((s) => { for (let k = 0; k < 9; k++) addStruct(s, 'wall', p.team, 40 + k, 30).tier = 2; addStruct(s, 'wall', 1, 60, 30).tier = 2; addStruct(s, 'wall', p.team, 61, 30); });
  assert.equal(p.progress('fortress_architect'), 9, 'a rival\'s, and one never upgraded, are not counted');
  p.step((s) => s.structs.splice(0, 4));
  assert.equal(p.progress('fortress_architect'), 9, 'the most there has been');
  assert.deepEqual(p.step((s) => { for (let k = 0; k < 5; k++) addStruct(s, 'spikes', p.team, 40 + k, 31).tier = 2; }), ['fortress_architect']);
});

test('Heart of the Arena: our team takes the Core', () => {
  const p = play();
  assert.deepEqual(p.step((s) => fx(s, 'capture', s.teams[0].ember, 2, 135)), [], 'Jade took that one');
  assert.deepEqual(p.step((s) => fx(s, 'capture', s.teams[0].ember, p.team, 135)), ['core_claimer']);
});

test('Under Dark Skies and Eclipse Master: each Eclipse survived counts once, and all four make the master', () => {
  const p = play(), [a, b, c, d] = ECLIPSE_IDS;
  assert.equal(ECLIPSE_IDS.length, ACHIEVEMENTS.find((o) => o.id === 'eclipse_master').target, 'the master asks for every Eclipse there is');
  p.night(3, a);
  assert.deepEqual(p.dawn(), ['untouchable', 'eclipse_survivor']);
  p.night(6, a);
  p.dawn();
  assert.equal(p.progress('eclipse_master'), 1, 'the same Eclipse again');
  p.night(9, b);
  assert.deepEqual(p.step((s, h, T) => Object.assign(T, { alive: false })), [], 'our Ember fell under it');
  const q = play({ storage: p.storage });
  assert.equal(q.progress('eclipse_master'), 1, 'and an Eclipse that outlived us is not survived');
  for (const id of [b, c]) { q.night(3, id); q.dawn(); }
  assert.equal(q.progress('eclipse_master'), 3);
  q.night(12, d);
  assert.deepEqual(q.dawn(), ['eclipse_master']);
  q.night(13);
  q.dawn();
  assert.deepEqual(q.store.state.stats.eclipsesSeen.sort(), [...ECLIPSE_IDS].sort(), 'a plain night adds nothing');
});

test('Tactician: a call to the bots, then the win', () => {
  const quiet = play();
  assert.deepEqual(quiet.win(), ['win_anvil', 'unscathed_ember'], 'won without a word to the bots');
  const p = play();
  p.step((s, h, T) => (T.ping = { kind: 'raid', ttl: 8 }));
  p.step((s, h, T) => delete T.ping);
  assert.deepEqual(p.win(), ['squad_commander', 'win_anvil', 'unscathed_ember']);
  const lost = play();
  lost.step((s, h, T) => (T.ping = { kind: 'defend', ttl: 8 }));
  assert.deepEqual(lost.step((s) => Object.assign(s, { phase: 'over', winner: 2 })), [], 'called, and lost');
});

// ---------------------------------------------------------------- heroes

test('a win as each hero unlocks that hero\'s trophy and no other hero\'s', () => {
  const storage = memory();
  HERO_IDS.forEach((kind, k) => {
    const p = play({ slot: TEAM_SIZE + k, storage }), got = p.win().filter((id) => id.startsWith('win_'));
    assert.deepEqual(got, [`win_${kind}`]);
    assert.deepEqual(p.step(), [], 'a match that stays over is won once');
  });
  const p = play({ slot: 3 });
  assert.deepEqual(p.step((s) => Object.assign(s, { phase: 'over', winner: -1 })), [], 'a draw is nobody\'s win');
  const over = Object.assign(createGame(1), { phase: 'over', winner: 0 }), seen = createAchievementStore(memory());
  seen.observe(null, over, 0);
  assert.deepEqual(seen.observe(over, structuredClone(over), 0), [], 'joining a match already won is not winning it');
});

// ---------------------------------------------------------------- endless and secrets

test('Night Owl and Eternal Flame: nights reached in Endless mode with our Ember standing', () => {
  const normal = play();
  normal.night(15);
  assert.ok(!normal.has('night_owl') && normal.progress('night_owl') === 0, 'not in a normal match');
  const p = play({ endless: true });
  p.night(9);
  assert.equal(p.progress('night_owl'), 9);
  assert.equal(p.progress('eternal_flame'), 9);
  assert.deepEqual(p.night(10), ['night_owl']);
  p.night(14);
  assert.deepEqual(p.step((s, h, T) => Object.assign(T, { alive: false }) && (s.wave = 15)), [], 'our Ember fell on Night 14');
  assert.equal(p.progress('eternal_flame'), 14);
  const q = play({ endless: true });
  assert.deepEqual(q.night(15), ['night_owl', 'eternal_flame']);
});

test('Unscathed Hearth: a normal win with the Ember at three quarters or more', () => {
  const hurt = play();
  hurt.step((s, h, T) => (T.ember.hp = T.ember.max * 0.74));
  assert.deepEqual(hurt.win(), ['win_anvil']);
  const p = play();
  p.step((s, h, T) => (T.ember.hp = T.ember.max * 0.75));
  assert.deepEqual(p.win(), ['win_anvil', 'unscathed_ember']);
  const endless = play({ endless: true });
  assert.deepEqual(endless.win(), ['win_anvil'], 'holding out longest in Endless is a win, but the Ember has fallen');
});

test('From Dying Coals: a win after the Ember burned below a quarter', () => {
  const p = play();
  p.step((s, h, T) => (T.ember.hp = T.ember.max * 0.25));
  assert.deepEqual(p.win(), ['win_anvil'], 'a quarter exactly is not below it');
  p.match();
  p.step((s, h, T) => (T.ember.hp = T.ember.max * 0.2));
  p.step((s, h, T) => (T.ember.hp = T.ember.max)); // the Core mended it
  assert.deepEqual(p.win(), ['unscathed_ember', 'against_all_odds']);
  const endless = play({ endless: true });
  endless.step((s, h, T) => (T.ember.hp = 1));
  assert.deepEqual(endless.win(), ['win_anvil'], 'every Endless winner\'s Ember ends at nothing: that is not a comeback');
});

test('Emberlord: the 25th other trophy unlocks it in the same breath, and with it the last title', () => {
  const others = ACHIEVEMENTS.filter((a) => a.id !== 'emberlord' && a.id !== 'first_blood');
  const p = play({ storage: memory({ unlocked: Object.fromEntries(others.map((a) => [a.id, 1])) }) });
  assert.equal(p.progress('emberlord'), 0, 'nothing counted until a match is looked at');
  assert.equal(p.store.snapshot().titleName, 'Warden of Ash');
  assert.deepEqual(p.step(), []);
  assert.equal(p.store.state.progress.emberlord, 24);
  assert.deepEqual(p.step((s, h) => h.stats.kills++), ['first_blood', 'emberlord']);
  const t = p.store.snapshot();
  assert.equal(t.unlockedCount, 26);
  assert.equal(t.titleName, 'Grand Emberlord');
  assert.ok(t.titles.every((o) => o.unlocked) && t.nextUp.length === 0 && t.cards.every((c) => c.unlockedAt && !c.hidden));
});

// ---------------------------------------------------------------- the store

test('progress is kept under one key and read back by the next store; an unlock is written at once, counts every two seconds', () => {
  const storage = memory(), store = createAchievementStore(storage), g = createGame(1);
  const look = (kills, now) => {
    const prev = structuredClone(g);
    g.t += 1 / 30;
    g.heroes[0].stats.kills = kills;
    return store.observe(prev, g, 0, { now });
  };
  store.observe(null, g, 0, { now: 0 });
  assert.equal(storage.writes, 0, 'nothing to write yet');
  assert.equal(look(1, 1000)[0].id, 'first_blood');
  assert.equal(storage.writes, 1);
  assert.equal(JSON.parse(storage.getItem(KEY)).unlocked.first_blood, 1000, 'stamped with the time it was unlocked');
  look(2, 1100);
  look(3, 1200);
  assert.equal(storage.writes, 1, 'counts wait their turn');
  look(3, 3100);
  assert.equal(storage.writes, 2);
  look(3, 9000);
  assert.equal(storage.writes, 2, 'and nothing is written when nothing changed');
  const again = createAchievementStore(storage).snapshot();
  assert.equal(again.progress.veteran_slayer, 3);
  assert.equal(again.progress.sharpshooter, 3);
  assert.deepEqual(Object.keys(again.unlocked), ['first_blood']);
  assert.equal(again.unlockedCount, 1);
  assert.equal(again.total, 26);
});

test('a bot\'s score in the seat we take, and a reconnection, are not counted as ours', () => {
  const store = createAchievementStore(memory()), g = createGame(1);
  Object.assign(g.heroes[0].stats, { kills: 80, pvp: 5, heal: 4000, scrap: 90 });
  assert.deepEqual(store.observe(null, g, 0), []);
  const next = structuredClone(g);
  next.t += 1;
  next.heroes[0].stats.kills = 82;
  assert.deepEqual(store.observe(g, next, 0).map((a) => a.id), ['first_blood']);
  const later = structuredClone(next);
  later.t += 30;
  later.heroes[0].stats.kills = 90; // a bot held the seat while the line was down
  assert.deepEqual(store.observe(null, later, 0), []);
  const t = store.snapshot();
  assert.deepEqual([t.progress.veteran_slayer, t.progress.sharpshooter, t.progress.rival_hunter, t.progress.field_medic, t.progress.scrapper], [2, 2, 0, 0, 0]);
  assert.deepEqual(store.observe(later, later, 3), [], 'another seat');
  assert.deepEqual(store.observe(null, null, 0), [], 'no match to look at');
  assert.deepEqual(store.observe(null, g, 99), [], 'no such hero');
});

test('storage that is corrupt, missing or broken leaves a store that works from nothing', () => {
  const blank = createAchievementStore(memory()).snapshot();
  const junk = ['{not json', 'null', '[]', '7', '"x"', JSON.stringify({ unlocked: 'x', progress: [1], stats: 4, title: 9 }),
    JSON.stringify({ unlocked: { nope: 5, first_blood: 'yes' }, progress: { first_blood: 'NaN', sharpshooter: -3 }, stats: { kills: -5, eclipsesSeen: ['made_up'] }, title: 'king' })];
  for (const text of junk) assert.deepEqual(createAchievementStore(memory(text)).snapshot(), blank, text);
  const part = createAchievementStore(memory({ unlocked: { first_blood: 5, nope: 5 }, progress: { sharpshooter: 9999 }, stats: { kills: 12, eclipsesSeen: ['volatile', 'made_up'] }, title: 'kindled' }));
  assert.deepEqual(Object.keys(part.snapshot().unlocked), ['first_blood'], 'what is sound is kept');
  assert.equal(part.snapshot().progress.sharpshooter, 50, 'a count past its target is brought back to it');
  assert.deepEqual(part.state.stats.eclipsesSeen, ['volatile']);
  assert.equal(part.snapshot().titleId, 'kindled');

  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); }, removeItem() { throw new Error('denied'); } };
  for (const storage of [broken, null, {}, undefined]) {
    const store = createAchievementStore(storage), g = createGame(1), next = structuredClone(g);
    next.t += 1;
    next.heroes[0].stats.kills = 1;
    store.observe(null, g, 0);
    assert.deepEqual(store.observe(g, next, 0).map((a) => a.id), ['first_blood']);
    assert.equal(store.snapshot().unlockedCount, 1);
    assert.equal(store.selectTitle('kindled'), true);
    assert.doesNotThrow(() => store.reset());
    assert.equal(store.snapshot().unlockedCount, 0);
  }
});

test('a secret gives away only its hint until it is unlocked', () => {
  const p = play(), card = (id) => p.store.snapshot().cards.find((c) => c.id === id);
  for (const a of ACHIEVEMENTS.filter((o) => o.secret)) {
    const c = card(a.id), said = JSON.stringify(c);
    assert.deepEqual([c.name, c.desc, c.icon, c.hidden, c.progress], ['???', a.hint, 'lock', true, 0]);
    assert.ok(!said.includes(a.name) && !said.includes(a.desc), `${a.id} is not named`);
  }
  assert.equal(p.store.snapshot().progress.emberlord, 0, 'nor is how near it is');
  assert.ok(p.win().includes('unscathed_ember'));
  const c = card('unscathed_ember');
  assert.deepEqual([c.name, c.icon, c.hidden, c.secret, c.progress], ['Unscathed Hearth', 'shield', false, true, 1]);
  assert.ok(c.unlockedAt > 0);
  const plain = card('sharpshooter');
  assert.deepEqual([plain.name, plain.icon, plain.hidden, plain.secret, plain.target], ['Sharpshooter', 'target', false, false, 50]);
});

test('Next up: the locked trophies nearest done, never a secret, the first steps leading when nothing is begun', () => {
  const p = play();
  assert.deepEqual(p.store.nextUp().map((c) => c.id), ['first_blood', 'builders_apprentice', 'master_tinkerer']);
  p.step((s, h) => Object.assign(h.stats, { scrap: 40, pvp: 2, kills: 10 })); // 80%, 67%, and First Blood done
  assert.deepEqual(p.store.nextUp().map((c) => c.id), ['scrapper', 'rival_hunter', 'sharpshooter']);
  assert.deepEqual(p.store.snapshot().nextUp, p.store.nextUp(3), 'the snapshot carries the same three');
  assert.deepEqual(p.store.nextUp(1).map((c) => [c.id, c.progress, c.target]), [['scrapper', 40, 50]]);
  const all = p.store.nextUp(99);
  assert.equal(all.length, 26 - 3 - 1, 'every locked one but the secrets');
  assert.ok(all.every((c) => !c.secret && !c.unlockedAt));
  assert.deepEqual(all.map((c) => c.progress / c.target), all.map((c) => c.progress / c.target).sort((a, b) => b - a), 'nearest first');
});

test('titles open with the count; the grandest is worn until another open one is chosen, and the choice is kept', () => {
  assert.deepEqual(unlockedTitles(0).map((t) => t.id), ['spark']);
  assert.deepEqual(unlockedTitles(5).map((t) => t.id), ['spark', 'kindled', 'ember_guard']);
  assert.equal(unlockedTitles(25).at(-1).id, 'warden_of_ash');
  assert.equal(unlockedTitles(26).length, TITLES.length);
  assert.equal(selectedTitle({}).id, 'spark');
  assert.equal(selectedTitle(undefined).id, 'spark');
  assert.equal(selectedTitle({ unlocked: { first_blood: 1, made_up: 1 }, title: 'ember_guard' }).id, 'kindled', 'a title not earned is not worn, and only real trophies count');

  const storage = memory({ unlocked: Object.fromEntries(ACHIEVEMENTS.slice(0, 10).map((a) => [a.id, 1])) }), store = createAchievementStore(storage);
  assert.equal(selectedTitle(store).name, 'Siegebreaker');
  assert.deepEqual(store.snapshot().titles.map((t) => t.unlocked), [true, true, true, true, false, false, false]);
  assert.equal(store.selectTitle('eclipse_walker'), false, 'not open yet');
  assert.equal(store.selectTitle('nonsense'), false);
  assert.equal(store.snapshot().titleId, 'siegebreaker');
  assert.equal(store.selectTitle('kindled'), true);
  assert.deepEqual([store.snapshot().titleId, store.snapshot().titleName], ['kindled', 'Kindled']);
  assert.equal(createAchievementStore(storage).snapshot().titleName, 'Kindled', 'kept');
});

test('reset forgets trophies, progress, counts, the title and this match\'s tally, and writes a reset marker', () => {
  const p = play();
  p.step((s, h) => Object.assign(h.stats, { kills: 40, scrap: 20 }));
  p.step((s, h, T) => (T.ping = { kind: 'core', ttl: 8 }));
  p.step((s, h, T) => delete T.ping);
  p.store.selectTitle('kindled');
  assert.ok(p.storage.has(KEY) && p.has('first_blood'));
  p.store.reset(999999);
  const kept = JSON.parse(p.storage.getItem(KEY));
  assert.deepEqual(kept.unlocked, {});
  assert.deepEqual(kept.progress, {});
  assert.equal(kept.title, null);
  assert.ok(kept.resetAt >= 999999);
  assert.deepEqual(p.store.snapshot(), createAchievementStore(memory()).snapshot());
  assert.deepEqual(p.store.state.stats, createAchievementStore(memory()).state.stats);
  assert.deepEqual(p.step((s, h) => (h.stats.kills = 49)), ['first_blood'], 'the next kills count from nothing');
  assert.equal(p.progress('sharpshooter'), 9, 'the 40 before the reset are gone');
  assert.deepEqual(p.win(), ['win_anvil', 'unscathed_ember'], 'and so is the call made before it');
});

test('relics and synergies, should a match ever carry them, are read without being needed', () => {
  const p = play();
  assert.deepEqual(p.step((s, h, T) => { h.relics = ['ashen_ring', 'cinder']; T.synergies = { forge_cog: true }; }), []);
  assert.deepEqual([p.store.state.stats.relics, p.store.state.stats.synergies], [2, 1]);
  p.step((s, h) => (h.relics = ['cinder']));
  assert.equal(p.store.state.stats.relics, 2, 'the most held at once');
  assert.equal(createAchievementStore(p.storage).state.stats.relics, 2);
});

test('review regressions: reconnect newer-clock reset, corrupted target progress, multi-tab sync/reset, night/core edge cases, and Tactician ping', () => {
  // 1. Reconnecting to a newer-clock match (higher t, different mood or lower kills) resets per-match tallies.
  const store1 = createAchievementStore(memory()), m1 = createGame(1), m1Next = structuredClone(m1);
  store1.observe(null, m1, 0, { now: 100 });
  m1Next.t = 60;
  m1Next.heroes[0].stats.kills = 49;
  store1.observe(m1, m1Next, 0, { now: 200 });
  const m2 = createGame(2), m2Next = structuredClone(m2);
  m2.t = 120; m2.heroes[0].stats.kills = 5;
  m2Next.t = 121; m2Next.heroes[0].stats.kills = 6;
  store1.observe(null, m2, 0, { now: 300 });
  store1.observe(m2, m2Next, 0, { now: 400 });
  assert.equal(store1.snapshot().unlocked.sharpshooter, undefined, '49 kills in match 1 + 1 kill in match 2 is not 50');

  // 2. Corrupted progress at target without unlocked timestamp does not block unlocking.
  const corrupt = memory({ progress: { sharpshooter: 50, emberlord: 25 } });
  const pCorrupt = play({ storage: corrupt });
  assert.deepEqual(pCorrupt.step((s, h) => (h.stats.kills = 50)).includes('sharpshooter'), true);
  assert.ok(pCorrupt.has('sharpshooter'));

  // 3. Multi-tab sync merges unlocks and respects newer resetAt across tabs.
  const shared = memory();
  const tabA = createAchievementStore(shared), tabB = createAchievementStore(shared);
  const gA = createGame(1), gA2 = structuredClone(gA); gA2.t = 1; gA2.heroes[0].stats.kills = 1;
  tabA.observe(null, gA, 0, { now: 1000 });
  tabA.observe(gA, gA2, 0, { now: 1100 });
  const gB = createGame(1), gB2 = structuredClone(gB); gB2.t = 1; gB2.heroes[0].stats.scrap = 50;
  tabB.observe(null, gB, 0, { now: 1200 });
  tabB.observe(gB, gB2, 0, { now: 1300 });
  const check = createAchievementStore(shared).snapshot();
  assert.ok(check.unlocked.first_blood && check.unlocked.scrapper, 'both tabs\' unlocks survive merge');
  tabA.reset(5000);
  const gB3 = structuredClone(gB2); gB3.t = 5; gB3.heroes[0].stats.kills = 2;
  tabB.observe(gB2, gB3, 0, { now: 5100 });
  const afterReset = createAchievementStore(shared).snapshot();
  assert.equal(afterReset.unlocked.scrapper, undefined, 'pre-reset unlocks are not resurrected by another tab');

  // 4. First-tick night death disqualifies untouchable, and match ending mid-night is not surviving dawn.
  const pDeath = play();
  pDeath.step((s) => Object.assign(s, { phase: 'night', wave: 2 }, s.heroes[0].stats.deaths++ ? {} : {}));
  assert.deepEqual(pDeath.dawn(), [], 'dying on the first tick of night disqualifies untouchable');
  const pEndedMidNight = play();
  pEndedMidNight.night(3, 'blood_moon');
  assert.deepEqual(pEndedMidNight.win(), ['win_anvil', 'unscathed_ember'], 'match ending mid-night does not grant eclipse_survivor or untouchable');

  // 5. Half-paid Core at dusk does not unlock core_claimer.
  const pHalfCore = play();
  pHalfCore.step((s) => { s.phase = 'night'; fx(s, 'capture', s.teams[0].ember, pHalfCore.team, 135); });
  assert.equal(pHalfCore.has('core_claimer'), false, 'partial dusk Core payout is not a capture');

  // 6. meta.pinged: false prevents teammate ping from granting squad_commander.
  const pTeammatePing = play();
  pTeammatePing.step((s, h, T) => (T.ping = { kind: 'raid', ttl: 8 }), { pinged: false });
  assert.deepEqual(pTeammatePing.step((s) => Object.assign(s, { phase: 'over', winner: pTeammatePing.team }), { pinged: false }), ['win_anvil', 'unscathed_ember']);
  pTeammatePing.match();
  pTeammatePing.step((s, h, T) => (T.ping = { kind: 'raid', ttl: 8 }), { pinged: true });
  assert.deepEqual(pTeammatePing.step((s) => Object.assign(s, { phase: 'over', winner: pTeammatePing.team }), { pinged: false }), ['squad_commander']);
});
