// The achievements: what unlocks each of the 124, how progress is counted and kept, which Ember Stakes they open,
// and what the Codex is told.
// A match here is a state from createGame changed by hand between two looks, as the bot tests do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../public/sim.js';
import { createGame, addStruct, teamOf, ENEMIES, ECLIPSE_IDS, HERO_IDS, ALL_HERO_IDS, BOSS_IDS, MAP_IDS, TEAM_SIZE, SYNERGIES } from '../public/sim.js';
import { encodeProfile, decodeProfile } from '../public/rooms.js';
import { CAMPAIGN_ACTS, RECORD_IDS, PLACES, loadMissionPacks } from '../public/campaign.js';
import { botInput } from '../public/bots.js';
import { ACHIEVEMENTS, ACHIEVEMENT_CATEGORIES, CATEGORY_LABELS, TITLES, STAKE_THRESHOLDS, LORE_CATEGORIES, LORE_CATEGORY_LABELS, unlockedTitles, unlockedStakes, selectedTitle, createAchievementStore } from '../public/achievements.js';
import * as lore from '../public/lore.js';
import { LORE_IDS, LORE_GROUPS, LORE_ENTRIES } from '../public/lore.js';

const BOSSES = ['colossus', 'matriarch', 'sovereign'];
const ICONS = ['sword', 'wall', 'star', 'fort', 'coin', 'gem', 'relic', 'target', 'skull', 'shield', 'heart', 'fire', 'core', 'moon', 'flag', 'shrine', 'boss', 'crown', 'trophy', 'map', 'convoy', 'blueprint', 'replay', 'medal', 'prism', 'flame', 'bramble', 'scroll', 'book'];
const ORIGINAL_40 = ['first_blood', 'builders_apprentice', 'master_tinkerer', 'tier3_master', 'scrapper', 'spark_of_power', 'relic_collector', 'crate_chaser',
  'sharpshooter', 'colossus_bane', 'rival_hunter', 'untouchable', 'field_medic', 'veteran_slayer', 'synergy_awakened', 'streak_master', 'sprint_runner',
  'fortress_architect', 'core_claimer', 'eclipse_survivor', 'eclipse_master', 'squad_commander', 'shrine_seeker', 'boss_trinity', 'goldrush_tycoon', 'ember_unity', 'fortress_titan',
  'win_anvil', 'win_dart', 'win_patch', 'win_cog', 'win_forge',
  'night_owl', 'eternal_flame', 'citadel_defender', 'stake_climber', 'unscathed_ember', 'against_all_odds', 'over_empowered', 'emberlord'];
const THAW_32 = ['trio_resonance', 'chorus_bane', 'hollow_star_bane', 'pear_keeper', 'beacon_keeper', 'shroud_fall_survivor', 'king_tide_survivor', 'march_victor', 'march_anchor',
  'marches_victor', 'barge_victor', 'rift_victor', 'arc_beacon_built', 'lamp_lit', 'press_built', 'gold_quintet', 'expedition_waystation', 'expedition_complete', 'expedition_vowed', 'expedition_weekly',
  'draft_victor', 'loadout_packed', 'campaign_act5', 'campaign_first_thaw', 'campaign_thaw_vow', 'campaign_thaw_records', 'campaign_thaw_tales', 'level_call',
  'endless_twenty', 'bloom_in_winter', 'ninety_fourth_hand', 'silence_the_choir'];

const KEY = 'emberhold-achievements-v1';
/** A stand-in for localStorage that counts the writes of the trophies. kept: what is already in it. */
function memory(kept) {
  const m = new Map(kept === undefined ? [] : [[KEY, typeof kept === 'string' ? kept : JSON.stringify(kept)]]);
  const box = { writes: 0, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { box.writes += k === KEY; m.set(k, String(v)); }, removeItem: (k) => m.delete(k), has: (k) => m.has(k) };
  return box;
}
/** The team's call as the sim leaves it when `slot` 0 blows Level. */
const blow = (s) => { s.teams[0].ping = { kind: 'defend', ttl: 8, by: 0 }; if (s.campaign) s.campaign.levelBy = 0; };
const fx = (g, kind, at, team, r = 30, owner) => g.fx.push({ id: g.nextId++, kind, x: at.x, y: at.y, r, team, ttl: 0.45, owner });
const boss = (g, type) => g.enemies.push({ id: g.nextId++, type, x: 0, y: 0, hp: 1, max: 1 });
const unlockedAt = (ids, at = 1) => Object.fromEntries(ids.map((id) => [id, at]));

/**
 * A player in `slot` of a match the store has had its first look at. step(change) changes the match and shows the
 * store the snapshots either side of the change, five seconds on, and returns the ids of what that unlocked.
 */
function play({ slot = 0, storage = memory(), endless = false, citadel = false, stake = 0, seed = 1, setup = () => {} } = {}) {
  const store = createAchievementStore(storage), team = teamOf(slot);
  let g, clock = 0;
  const step = (change = () => {}, { orders = [], ...meta } = {}) => {
    const prev = structuredClone(g);
    g.t += 1 / 30;
    change(g, g.heroes[slot], g.teams[team]);
    for (const o of orders) { const st = g.structs.find((b) => b.cx === o.cx && b.cy === o.cy && b.type === o.type && b.team === team); if (st) st.by ??= slot; } // the sim names who ordered it
    return store.observe(prev, g, slot, { now: (clock += 5000), ...meta }).map((a) => a.id);
  };
  /** A new match on the same server: its clock starts again. */
  const match = () => {
    g = createGame(seed);
    Object.assign(g, { endless, citadel, stake });
    setup(g, g.heroes[slot], g.teams[team]);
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

test('124 trophies in seven categories, each one whole, and thirteen titles that end where the trophies do', () => {
  assert.equal(ACHIEVEMENTS.length, 124);
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, 124, 'no id twice');
  assert.deepEqual(ACHIEVEMENT_CATEGORIES, ['first_steps', 'combat', 'world', 'heroes', 'mastery_worlds', 'lore', 'endless_secret']);
  assert.deepEqual(ACHIEVEMENT_CATEGORIES.map((c) => CATEGORY_LABELS[c]), ['First Steps', 'Combat', 'World + Siege', 'Heroes', 'Maps + Mastery', 'Chronicles', 'Endless + Secrets']);
  assert.deepEqual(ACHIEVEMENT_CATEGORIES.map((c) => ACHIEVEMENTS.filter((a) => a.category === c).length), [8, 16, 16, 12, 43, 14, 15]);
  assert.equal(LORE_CATEGORIES, lore.LORE_CATEGORIES, 'the Codex\'s lore shelves are re-exported as they are');
  assert.equal(LORE_CATEGORY_LABELS, lore.LORE_CATEGORY_LABELS);
  const byCat = (c) => ACHIEVEMENTS.filter((a) => a.category === c).map((a) => a.id);
  assert.deepEqual(byCat('lore'), ['first_chronicle', 'lore_seeker', 'lore_scholar', 'lore_complete', 'biome_chronicles', 'wreck_logs', 'convoy_manifest', 'shrine_apocrypha', 'relic_curator', 'duo_inscriptions', 'bestiary_ash', 'eclipse_almanac', 'hero_dossiers', 'field_expedition']);
  const firstLore = ACHIEVEMENTS.findIndex((a) => a.category === 'lore');
  assert.equal(ACHIEVEMENTS[firstLore - 1].id, 'level_call', 'the Chronicles follow Maps + Mastery');
  assert.equal(ACHIEVEMENTS[firstLore + 14].category, 'endless_secret', 'and come before Endless + Secrets');
  const target = (id) => ACHIEVEMENTS.find((a) => a.id === id).target;
  assert.deepEqual(['first_chronicle', 'lore_seeker', 'lore_scholar', 'lore_complete', 'biome_chronicles', 'wreck_logs', 'convoy_manifest', 'shrine_apocrypha', 'relic_curator', 'duo_inscriptions', 'bestiary_ash', 'eclipse_almanac', 'hero_dossiers', 'field_expedition', 'whispers_in_fog', 'cinder_ledger', 'first_ember_echo'].map(target),
    [1, 10, 25, 104, 7, 5, 1, 5, 32, 14, 14, 9, 11, 3, 1, 1, 1]);
  assert.equal(target('lore_complete'), LORE_IDS.length);
  assert.equal(THAW_32.length, 32);
  for (const id of [...ORIGINAL_40, ...THAW_32]) assert.ok(ACHIEVEMENTS.some((a) => a.id === id), `${id} is there`);
  for (const a of ACHIEVEMENTS) assert.ok(ICONS.includes(a.icon), `${a.id}: ${a.icon} is an icon the painters draw`);
  for (const a of ACHIEVEMENTS) {
    for (const k of ['id', 'name', 'desc', 'category', 'icon']) assert.ok(typeof a[k] === 'string' && a[k], `${a.id} has no ${k}`);
    assert.ok(Number.isInteger(a.target) && a.target >= 1, `${a.id} has a target`);
    assert.equal(a.secret === true, typeof a.hint === 'string', `${a.id}: a hint for every secret, and only for a secret`);
  }
  assert.deepEqual(ACHIEVEMENTS.filter((a) => a.secret).map((a) => a.id), ['unscathed_ember', 'against_all_odds', 'over_empowered', 'whispers_in_fog', 'cinder_ledger', 'first_ember_echo', 'bloom_in_winter', 'ninety_fourth_hand', 'silence_the_choir', 'emberlord']);
  assert.equal(ACHIEVEMENTS.find((a) => a.id === 'emberlord').target, 123);
  assert.equal(ACHIEVEMENTS.at(-1).id, 'emberlord', 'Emberlord is last, so that it counts what the same snapshot unlocked');
  assert.deepEqual(['relic_collector', 'synergy_awakened', 'streak_master', 'shrine_seeker', 'boss_trinity', 'stake_climber'].map((id) => { const a = ACHIEVEMENTS.find((o) => o.id === id); return [a.category, a.icon, a.target]; }),
    [['first_steps', 'relic', 3], ['combat', 'star', 1], ['combat', 'fire', 10], ['world', 'shrine', 1], ['world', 'boss', 3], ['endless_secret', 'fire', 1]]);
  for (const kind of ALL_HERO_IDS) assert.ok(ACHIEVEMENTS.some((a) => a.id === `win_${kind}`), `a win trophy for ${kind}`);
  assert.deepEqual(TITLES.map((t) => [t.at, t.name]), [[0, 'Spark'], [1, 'Kindled'], [5, 'Ember Guard'], [10, 'Siegebreaker'], [15, 'Eclipse Walker'], [20, 'Warden of Ash'], [30, 'Ashen Sovereign'], [48, 'Flame Architect'], [64, 'Chronicler'], [92, 'Grand Emberlord'], [95, 'Thawbearer'], [110, 'Barge Captain'], [124, 'Hearthstar Sovereign']]);
  assert.equal(TITLES.at(-1).at, ACHIEVEMENTS.length);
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

test('Tier 3 orders count as upgrades and Tier 3 structures count towards Fortress Architect', () => {
  const p = play();
  p.step((s) => {
    for (let i = 0; i < 9; i++) addStruct(s, 'wall', p.team, 40 + i, 30).tier = 3;
    addStruct(s, 'turret', p.team, 49, 30).tier = 2;
  });
  assert.ok(p.has('fortress_architect'));
  const order = { type: 'turret', cx: 49, cy: 30, tier: 3 };
  assert.deepEqual(p.step((s) => (s.structs[9].tier = 3), { orders: [order] }), ['master_tinkerer', 'tier3_master']);
  assert.equal(p.progress('builders_apprentice'), 0);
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

test('Gem Hunter: three power-ups our own hero takes', () => {
  const p = play();
  assert.deepEqual(p.step((s, h) => fx(s, 'power', h, p.team, 34, 1)), [], 'a teammate beside us took that one');
  assert.deepEqual(p.step((s, h) => fx(s, 'power', h, 1, 34, 5)), [], 'a rival took that one');
  assert.deepEqual(p.step((s, h) => fx(s, 'power', h, p.team, 34, 0)), []);
  assert.deepEqual(p.step((s, h) => fx(s, 'power', h, p.team, 34, 0)), []);
  assert.deepEqual(p.step(), [], 'a burst still on screen is not counted again');
  assert.equal(p.progress('spark_of_power'), 2);
  assert.deepEqual(p.step((s, h) => fx(s, 'power', h, p.team, 34, 0)), ['spark_of_power']);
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

test('Colossus Bane: a boss falls and our Ember sees the dawn', () => {
  const big = ENEMIES.colossus.r * 2, lost = play(), small = play(), p = play();
  small.night(5);
  small.step((s) => fx(s, 'pop', s.teams[0].ember, -1, ENEMIES.breaker.r * 2));
  assert.deepEqual(small.dawn(), ['untouchable', 'first_chronicle'], 'only a Breaker fell (the dawn opens the hero\'s dossier)');
  lost.night(5);
  lost.step((s) => fx(s, 'pop', s.teams[0].ember, -1, big));
  assert.deepEqual(lost.step((s, h, T) => Object.assign(T, { alive: false }) && Object.assign(s, { phase: 'over', winner: 1 })), ['first_chronicle'], 'our Ember fell with it: only the map\'s lore at the end');
  p.night(1); // the first night, so that nothing else is unlocked beside it
  assert.deepEqual(p.step((s) => fx(s, 'pop', s.teams[1].ember, -1, big)), [], 'not until the night is survived');
  assert.deepEqual(p.dawn(), ['colossus_bane', 'first_chronicle']);
  assert.equal(p.progress('untouchable'), 0);
  const stale = play();
  stale.night(1);
  stale.step((s) => fx(s, 'pop', s.teams[0].ember, -1, big));
  stale.step((s, h, T) => (T.alive = false)); // watched the dawn from a fallen team: no trophy, and the Colossus is behind us
  stale.dawn();
  stale.step((s, h, T) => (T.alive = true));
  stale.night(1);
  assert.deepEqual(stale.dawn(), ['first_chronicle'], 'an earlier night\'s Colossus does not count for this one');
  for (const r of [60, ...BOSSES.filter((id) => ENEMIES[id]).map((id) => ENEMIES[id].r * 2)]) {
    const any = play();
    any.night(1);
    any.step((s) => fx(s, 'pop', s.teams[1].ember, -1, r));
    assert.deepEqual(any.dawn(), ['colossus_bane', 'first_chronicle'], `a burst ${r} wide is a boss falling, whichever boss`);
  }
  const wide = play();
  wide.night(1);
  wide.step((s) => fx(s, 'pop', s.teams[1].ember, -1, 59));
  assert.deepEqual(wide.dawn(), ['first_chronicle'], 'nothing narrower is');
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
  assert.deepEqual(first.dawn(), ['first_chronicle'], 'the first night is too easy (the dawn opens only the hero\'s dossier)');
  const died = play();
  died.night(2);
  died.step((s, h) => h.stats.deaths++);
  assert.deepEqual(died.dawn(), ['first_chronicle']);
  // Joined with the night under way: its dusk was never seen.
  const joined = createAchievementStore(memory()), g = Object.assign(createGame(1), { phase: 'night', wave: 3 }), day = Object.assign(structuredClone(g), { phase: 'day', t: 1 });
  joined.observe(null, g, 0);
  assert.deepEqual(joined.observe(g, day, 0).map((a) => a.id), ['first_chronicle'], 'half a night is not a whole one: no Untouchable');
  const p = play();
  p.night(2);
  p.step((s, h) => h.stats.kills++);
  assert.deepEqual(p.dawn(), ['untouchable', 'first_chronicle']);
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

test('Fortress Architect: what a mission opens on is nobody\'s work, what is raised in it is', () => {
  const p = play(), walls = (s, row, by) => { for (let k = 0; k < 10; k++) Object.assign(addStruct(s, 'wall', p.team, 40 + k, row), { tier: 2, by }); };
  assert.deepEqual(p.step((s) => { s.campaign = { missionId: 'c13_pear_whip' }; walls(s, 30); }), []);
  assert.deepEqual(p.step((s) => walls(s, 31)), [], 'nor what its script raises later');
  assert.deepEqual(p.step((s) => walls(s, 32, 1)), ['fortress_architect', 'adjacency_craft'].filter((id) => p.has(id)));
  assert.ok(p.has('fortress_architect'));
});

test('Heart of the Arena: our team takes the Core', () => {
  const p = play();
  assert.deepEqual(p.step((s) => fx(s, 'capture', s.teams[0].ember, 2, 135)), [], 'Jade took that one');
  assert.deepEqual(p.step((s) => fx(s, 'capture', s.teams[0].ember, p.team, 135)), ['core_claimer']);
});

test('Under Dark Skies and Eclipse Master: each Eclipse survived counts once, and all nine make the master', () => {
  const p = play(), [a, b, ...rest] = ECLIPSE_IDS, d = rest.pop();
  assert.equal(ECLIPSE_IDS.length, 9);
  assert.equal(ECLIPSE_IDS.length, ACHIEVEMENTS.find((o) => o.id === 'eclipse_master').target, 'the master asks for every Eclipse there is');
  p.night(3, a);
  assert.deepEqual(p.dawn(), ['untouchable', 'eclipse_survivor', 'first_chronicle']);
  p.night(6, a);
  p.dawn();
  assert.equal(p.progress('eclipse_master'), 1, 'the same Eclipse again');
  p.night(9, b);
  assert.deepEqual(p.step((s, h, T) => Object.assign(T, { alive: false })), [], 'our Ember fell under it');
  const q = play({ storage: p.storage });
  assert.equal(q.progress('eclipse_master'), 1, 'and an Eclipse that outlived us is not survived');
  for (const id of [b, ...rest]) { q.night(3, id); q.dawn(); }
  assert.equal(q.progress('eclipse_master'), 8);
  q.night(12, d);
  assert.deepEqual(q.dawn(), ['eclipse_master', 'king_tide_survivor', 'lore_seeker', 'eclipse_almanac'], 'every Eclipse survived has also opened its chronicle entry, the tenth with the hero\'s');
  q.night(13);
  q.dawn();
  assert.deepEqual(q.store.state.stats.eclipsesSeen.sort(), [...ECLIPSE_IDS].sort(), 'a plain night adds nothing');
});

test('Tactician: a call to the bots, then the win', () => {
  const quiet = play();
  assert.deepEqual(quiet.win(), ['win_anvil', 'first_chronicle', 'unscathed_ember'], 'won without a word to the bots');
  const p = play();
  p.step((s, h, T) => (T.ping = { kind: 'raid', ttl: 8 }));
  p.step((s, h, T) => delete T.ping);
  assert.deepEqual(p.win(), ['squad_commander', 'win_anvil', 'first_chronicle', 'unscathed_ember']);
  const lost = play();
  lost.step((s, h, T) => (T.ping = { kind: 'defend', ttl: 8 }));
  assert.deepEqual(lost.step((s) => Object.assign(s, { phase: 'over', winner: 2 })), ['first_chronicle'], 'called, and lost');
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
  assert.deepEqual(p.step((s) => Object.assign(s, { phase: 'over', winner: -1 })), ['first_chronicle'], 'a draw is nobody\'s win');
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
  assert.deepEqual(p.night(10), ['first_chronicle', 'night_owl', 'first_ember_echo'], 'Night 10 reached alive also wakes the oldest memory');
  p.night(14);
  assert.deepEqual(p.step((s, h, T) => Object.assign(T, { alive: false }) && (s.wave = 15)), [], 'our Ember fell on Night 14');
  assert.equal(p.progress('eternal_flame'), 14);
  const q = play({ endless: true });
  assert.deepEqual(q.night(15), ['first_chronicle', 'night_owl', 'eternal_flame', 'first_ember_echo']);
});

test('night trophies: joining a match already past the night gives none, and the next one still to come does', () => {
  const at = (state) => play({ ...state, setup: (g) => Object.assign(g, { wave: 12 }) }), ids = ['night_owl', 'eternal_flame', 'citadel_defender'];
  const e = at({ endless: true }), c = at({ citadel: true });
  for (const p of [e, c]) assert.deepEqual([...p.step(() => {}), ...p.night(13)].filter((id) => ids.includes(id)), []);
  assert.equal(e.progress('night_owl'), 9);
  assert.equal(c.progress('citadel_defender'), 9);
  assert.deepEqual(e.night(15).filter((id) => ids.includes(id)), ['eternal_flame']);
});

test('Unscathed Hearth: a normal win with the Ember at three quarters or more', () => {
  const hurt = play();
  hurt.step((s, h, T) => (T.ember.hp = T.ember.max * 0.74));
  assert.deepEqual(hurt.win(), ['win_anvil', 'first_chronicle']);
  const p = play();
  p.step((s, h, T) => (T.ember.hp = T.ember.max * 0.75));
  assert.deepEqual(p.win(), ['win_anvil', 'first_chronicle', 'unscathed_ember']);
  const endless = play({ endless: true });
  assert.deepEqual(endless.win(), ['win_anvil', 'first_chronicle'], 'holding out longest in Endless is a win, but the Ember has fallen');
});

test('From Dying Coals: a win after the Ember burned below a quarter', () => {
  const p = play();
  p.step((s, h, T) => (T.ember.hp = T.ember.max * 0.25));
  assert.deepEqual(p.win(), ['win_anvil', 'first_chronicle'], 'a quarter exactly is not below it');
  p.match();
  p.step((s, h, T) => (T.ember.hp = T.ember.max * 0.2));
  p.step((s, h, T) => (T.ember.hp = T.ember.max)); // the Core mended it
  assert.deepEqual(p.win(), ['unscathed_ember', 'against_all_odds']);
  const endless = play({ endless: true });
  endless.step((s, h, T) => (T.ember.hp = 1));
  assert.deepEqual(endless.win(), ['win_anvil', 'first_chronicle'], 'every Endless winner\'s Ember ends at nothing: that is not a comeback');
});

test('Emberlord: the 123rd other trophy unlocks it in the same breath, and with it the last title', () => {
  const others = ACHIEVEMENTS.filter((a) => a.id !== 'emberlord' && a.id !== 'first_blood');
  assert.equal(others.length, 122);
  const p = play({ storage: memory({ unlocked: unlockedAt(others.map((a) => a.id)) }) });
  assert.equal(p.progress('emberlord'), 0, 'nothing counted until a match is looked at');
  assert.equal(p.store.snapshot().titleName, 'Barge Captain', '122 trophies wear the title opened at 110');
  assert.deepEqual(p.step(), []);
  assert.equal(p.store.state.progress.emberlord, 122);
  assert.equal(p.store.snapshot().unlockedCount, 122);
  assert.deepEqual(p.step((s, h) => h.stats.kills++), ['first_blood', 'emberlord']);
  const t = p.store.snapshot();
  assert.equal(t.unlockedCount, 124);
  assert.equal(t.total, 124);
  assert.equal(t.titleName, 'Hearthstar Sovereign');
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
  assert.equal(again.total, 124);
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
    JSON.stringify({ unlocked: { nope: 5, first_blood: 'yes' }, progress: { first_blood: 'NaN', sharpshooter: -3 }, stats: { kills: -5, maxStakeCleared: 'V', eclipsesSeen: ['made_up'], bossesSeen: 'colossus' }, title: 'king' })];
  for (const text of junk) assert.deepEqual(createAchievementStore(memory(text)).snapshot(), blank, text);
  const part = createAchievementStore(memory({ unlocked: { first_blood: 5, nope: 5 }, progress: { sharpshooter: 9999 }, stats: { kills: 12, maxStakeCleared: 99.5, eclipsesSeen: ['volatile', 'made_up'], bossesSeen: ['made_up', 'sovereign', 'sovereign'] }, title: 'kindled' }));
  assert.deepEqual(Object.keys(part.snapshot().unlocked), ['first_blood'], 'what is sound is kept');
  assert.equal(part.snapshot().progress.sharpshooter, 50, 'a count past its target is brought back to it');
  assert.deepEqual(part.state.stats.eclipsesSeen, ['volatile']);
  assert.deepEqual(part.state.stats.bossesSeen, ['sovereign']);
  assert.equal(part.state.stats.maxStakeCleared, 5, 'no Stake past the fifth');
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
    assert.ok(!said.includes(a.name) && (a.desc === a.hint || !said.includes(a.desc)), `${a.id} is not named`); // Masterwork's hint is its description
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
  const all = p.store.nextUp(200);
  assert.equal(all.length, 124 - 10 - 1, 'every locked one but the secrets');
  assert.ok(all.every((c) => !c.secret && !c.unlockedAt));
  assert.deepEqual(all.map((c) => c.progress / c.target), all.map((c) => c.progress / c.target).sort((a, b) => b - a), 'nearest first');
});

test('titles open with the count; the grandest is worn until another open one is chosen, and the choice is kept', () => {
  assert.deepEqual(unlockedTitles(0).map((t) => t.id), ['spark']);
  assert.deepEqual(unlockedTitles(5).map((t) => t.id), ['spark', 'kindled', 'ember_guard']);
  assert.equal(unlockedTitles(29).at(-1).id, 'warden_of_ash');
  assert.equal(unlockedTitles(47).at(-1).id, 'ashen_sovereign');
  assert.equal(unlockedTitles(63).at(-1).id, 'flame_architect');
  assert.equal(unlockedTitles(64).at(-1).id, 'chronicler');
  assert.equal(unlockedTitles(91).at(-1).id, 'chronicler');
  assert.deepEqual([92, 94, 95, 109, 110, 123, 124].map((n) => unlockedTitles(n).at(-1).id), ['grand_emberlord', 'grand_emberlord', 'thawbearer', 'thawbearer', 'barge_captain', 'barge_captain', 'hearthstar_sovereign']);
  assert.equal(selectedTitle({}).id, 'spark');
  assert.equal(selectedTitle(undefined).id, 'spark');
  assert.equal(selectedTitle({ unlocked: { first_blood: 1, made_up: 1 }, title: 'ember_guard' }).id, 'kindled', 'a title not earned is not worn, and only real trophies count');

  const storage = memory({ unlocked: unlockedAt(ACHIEVEMENTS.slice(0, 10).map((a) => a.id)) }), store = createAchievementStore(storage);
  assert.equal(selectedTitle(store).name, 'Siegebreaker');
  assert.deepEqual(store.snapshot().titles.map((t) => t.unlocked), TITLES.map((t, k) => k < 4));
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
  assert.deepEqual(p.win(), ['win_anvil', 'first_chronicle', 'unscathed_ember'], 'and so is the call made before it, and the lore found before it');
});

// ---------------------------------------------------------------- relics, streaks, shrines, bosses and Stakes

test('Relic Collector: three Relics picked in one match; the ones a bot left in the seat are not ours', () => {
  const p = play();
  assert.deepEqual(p.step((s, h) => (h.relics = ['hollowpoint', 'thorns'])), ['first_chronicle'], 'their entries open in the Codex');
  assert.equal(p.progress('relic_collector'), 2);
  p.match();
  assert.deepEqual(p.step((s, h) => (h.relics = ['hollowpoint', 'thorns'])), [], 'two and two in different matches');
  p.store.resetRun(); // Play again on the same match clock: the tally starts over
  const again = { match: 'again' };
  assert.deepEqual(p.step((s, h) => h.relics.push('capacitor'), again), [], 'three held, but one picked since the tally began');
  assert.equal(p.progress('relic_collector'), 2, 'the best single match so far');
  assert.deepEqual(p.step((s, h) => h.relics.push('swiftstep', 'pierce'), again), ['relic_collector']);
  assert.equal(p.store.state.stats.relics, 5, 'the most held at once is kept');
  assert.equal(createAchievementStore(p.storage).state.stats.relics, 5);

  const store = createAchievementStore(memory()), g = createGame(1), next = structuredClone(g);
  g.heroes[0].relics = ['hollowpoint', 'thorns', 'capacitor', 'pierce'];
  assert.deepEqual(store.observe(null, g, 0), [], 'a bot picked those before we sat down');
  Object.assign(next, { t: 1 }).heroes[0].relics = [...g.heroes[0].relics, 'swiftstep'];
  assert.deepEqual(store.observe(g, next, 0).map((a) => a.id), ['first_chronicle'], 'the one picked since opens its entry');
  assert.equal(store.snapshot().progress.relic_collector, 1, 'only the one picked since');
  assert.deepEqual(store.state.stats.loreSeen, ['lore_relic_swiftstep'], 'and only its entry: not those of the four the bot held');

  const old = createGame(1), bare = createAchievementStore(memory());
  for (const h of old.heroes) { delete h.relics; delete h.streak; }
  delete old.enemies;
  delete old.fx;
  bare.observe(null, old, 0);
  assert.deepEqual(bare.observe(old, Object.assign(structuredClone(old), { t: 1 }), 0), [], 'a match that carries none of it is read without it');
});

test('Synergy Awakened: the second Relic of a Duo, picked while we play', () => {
  const [duo] = Object.values(SYNERGIES), p = play();
  assert.deepEqual(p.step((s, h) => (h.relics = [duo.req[0]])), ['first_chronicle'], 'half a Duo (the Relic\'s entry opens)');
  assert.equal(p.progress('synergy_awakened'), 0);
  assert.deepEqual(p.step((s, h) => h.relics.push(duo.req[1])), ['synergy_awakened']);
  assert.equal(p.store.state.stats.synergies, 1);

  const store = createAchievementStore(memory()), g = createGame(1);
  g.heroes[0].relics = [...duo.req];
  assert.deepEqual(store.observe(null, g, 0), []);
  assert.deepEqual(store.observe(g, Object.assign(structuredClone(g), { t: 1 }), 0), [], 'a Duo the bot in our seat already had is not ours');
});

test('Streak Master: a 10x Kill Streak, the best of the match kept after it lapses', () => {
  const p = play();
  p.step((s, h) => (h.streak = 9));
  assert.deepEqual(p.step((s, h) => (h.streak = 0)), []);
  assert.equal(p.progress('streak_master'), 9);
  p.match();
  assert.deepEqual(p.step((s, h) => (h.streak = 4)), []);
  assert.equal(p.progress('streak_master'), 9, 'the best so far');
  assert.deepEqual(p.step((s, h) => (h.streak = 10)), ['streak_master']);
});

test('Streak Master: an inherited bot streak on hot-join does not unlock without earning ten kills', () => {
  const store = createAchievementStore(memory()), g = createGame(1);
  g.heroes[0].streak = 10;
  assert.deepEqual(store.observe(null, g, 0), []);
  const s2 = structuredClone(g);
  s2.t += 1;
  assert.deepEqual(store.observe(g, s2, 0), [], 'standing at inherited 10');
  const s3 = structuredClone(s2);
  s3.t += 1;
  s3.heroes[0].streak = 11;
  assert.deepEqual(store.observe(s2, s3, 0), [], 'one kill on top of inherited 10');
  assert.equal(store.snapshot().progress.streak_master, 1);
  const s4 = structuredClone(s3);
  s4.t += 1;
  s4.heroes[0].streak = 0;
  assert.deepEqual(store.observe(s3, s4, 0), []);
  const s5 = structuredClone(s4);
  s5.t += 1;
  s5.heroes[0].streak = 10;
  assert.deepEqual(store.observe(s4, s5, 0).map((a) => a.id), ['streak_master']);
});

test('Shrine Seeker: our team activates a shrine', () => {
  const p = play();
  assert.deepEqual(p.step((s) => fx(s, 'shrine', s.teams[1].ember, 1, 75)), [], 'a rival team\'s');
  assert.deepEqual(p.step(), [], 'and it is not ours for staying on screen');
  assert.deepEqual(p.step((s) => fx(s, 'shrine', s.teams[0].ember, p.team, 75)), ['shrine_seeker']);
  const seen = createAchievementStore(memory()), g = createGame(1);
  fx(g, 'shrine', g.teams[0].ember, 0, 75);
  assert.deepEqual(seen.observe(null, g, 0), [], 'one already going off as we join is not ours');
});

test('Boss Trinity: each boss whose night we survive counts once, and all three make the trinity', () => {
  const p = play(), seen = (o) => o.store.state.stats.bossesSeen;
  assert.equal(ACHIEVEMENTS.find((a) => a.id === 'boss_trinity').target, BOSSES.length);
  p.step((s) => boss(s, 'sovereign'));
  p.step((s) => (s.enemies.length = 0));
  p.night(5);
  p.step((s) => { boss(s, 'colossus'); s.enemies.push({ id: s.nextId++, type: 'breaker', x: 0, y: 0, hp: 1, max: 1 }); });
  p.step((s) => (s.enemies.length = 0)); // it fell, or was led away: either way it is no longer there at dawn
  assert.deepEqual(p.dawn(), ['untouchable', 'first_chronicle']);
  assert.deepEqual(seen(p), ['colossus'], 'one about by day was not a Boss night, and a Breaker is no boss');
  assert.equal(p.progress('boss_trinity'), 1);
  p.night(10);
  p.step((s) => boss(s, 'colossus'));
  p.dawn();
  assert.equal(p.progress('boss_trinity'), 1, 'the same boss again');
  p.night(15);
  p.step((s) => boss(s, 'matriarch'));
  assert.deepEqual(p.step((s, h, T) => Object.assign(T, { alive: false })), [], 'our Ember fell to her');
  p.dawn();
  assert.deepEqual(seen(p), ['colossus'], 'a boss that outlived our Ember is not survived');

  const q = play({ storage: p.storage });
  q.night(1);
  q.step((s) => boss(s, 'matriarch'));
  assert.deepEqual(q.dawn(), []);
  q.night(1);
  assert.deepEqual(q.dawn(), [], 'last night\'s boss is not counted for this one');
  assert.equal(q.progress('boss_trinity'), 2);
  q.night(1);
  q.step((s) => boss(s, 'sovereign'));
  assert.deepEqual(q.dawn(), ['boss_trinity']);
  assert.deepEqual(createAchievementStore(p.storage).state.stats.bossesSeen, BOSSES);

  const both = play();
  both.night(1);
  both.step((s) => BOSSES.forEach((type) => boss(s, type)));
  assert.deepEqual(both.dawn(), ['boss_trinity', 'first_chronicle'], 'three at once are three');
});

test('Stake Climber: a normal win, or Night 10 of Endless or Citadel, on Stake I or higher', () => {
  const cleared = (o) => o.store.state.stats.maxStakeCleared;
  const plain = play();
  assert.deepEqual(plain.win(), ['win_anvil', 'first_chronicle', 'unscathed_ember'], 'the standard game is no Stake');
  assert.equal(cleared(plain), 0);

  const p = play({ stake: 1 });
  assert.deepEqual(p.win(), ['win_anvil', 'first_chronicle', 'stake_climber', 'unscathed_ember'], 'Stake I is no Scorched Ledger');
  assert.equal(cleared(p), 1);
  const lost = play({ stake: 2 });
  assert.deepEqual(lost.step((s) => Object.assign(s, { phase: 'over', winner: 2 })), ['first_chronicle'], 'played on a Stake, and lost');
  assert.equal(cleared(lost), 0);

  const e = play({ endless: true, stake: 3 });
  e.night(9);
  assert.equal(cleared(e), 0, 'not yet');
  assert.deepEqual(e.night(10), ['first_chronicle', 'night_owl', 'stake_climber', 'cinder_ledger', 'first_ember_echo']);
  assert.equal(cleared(e), 3);
  assert.equal(e.store.snapshot().unlockedStake, 4, 'two trophies would open Stake II; clearing III opens IV');
  assert.equal(createAchievementStore(e.storage).snapshot().unlockedStake, 4, 'kept');
  const lower = play({ storage: e.storage, stake: 1 });
  lower.win();
  assert.equal(cleared(lower), 3, 'a lower Stake cleared later takes nothing back');

  const early = play({ endless: true, stake: 2 });
  early.night(4);
  assert.deepEqual(early.win(), ['win_anvil', 'first_chronicle'], 'the last Ember to fall in Endless, but before Night 10');
  assert.equal(cleared(early), 0);
  const fallen = play({ endless: true, stake: 2 });
  fallen.night(9);
  fallen.step((s, h, T) => Object.assign(T, { alive: false }) && (s.wave = 10));
  assert.equal(cleared(fallen), 0, 'Night 10 came after our Ember fell');

  const c = play({ citadel: true, stake: 2 });
  c.night(9);
  assert.deepEqual(c.night(10), ['first_chronicle', 'citadel_defender', 'stake_climber', 'first_ember_echo'], 'Citadel counts as Endless does');
  assert.equal(cleared(c), 2);

  const late = createAchievementStore(memory()), g = Object.assign(createGame(1), { endless: true, stake: 4, phase: 'night', wave: 12 });
  late.observe(null, g, 0);
  const got = late.observe(g, Object.assign(structuredClone(g), { t: 1, wave: 13 }), 0).map((a) => a.id);
  assert.ok(!got.includes('stake_climber') && late.state.stats.maxStakeCleared === 0, 'joining a match already past Night 10 clears nothing');

  const wild = play({ stake: 99 });
  wild.win();
  assert.equal(cleared(wild), 5, 'there is no Stake past the fifth, whatever the match says');
});

test('unlockedStakes: the Stake the trophies have opened, or the one after the highest cleared, never past the fifth', () => {
  assert.deepEqual(STAKE_THRESHOLDS, [0, 0, 2, 5, 10, 15]);
  if (sim.STAKES) assert.deepEqual(sim.STAKES.map((o) => o.unlockAt), STAKE_THRESHOLDS, 'the game\'s own table agrees');
  const ids = ACHIEVEMENTS.map((a) => a.id), held = (n, maxStakeCleared) => ({ unlocked: unlockedAt(ids.slice(0, n)), stats: { maxStakeCleared } });
  assert.deepEqual([0, 1, 2, 4, 5, 9, 10, 14, 15, 32].map((n) => unlockedStakes(held(n))), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5], 'by trophies');
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => unlockedStakes(held(0, n))), [1, 2, 3, 4, 5, 5], 'by the highest cleared');
  assert.equal(unlockedStakes(held(10, 1)), 4, 'the higher of the two');
  assert.equal(unlockedStakes(held(2, 3)), 4);
  for (const none of [undefined, null, {}, { unlocked: { made_up: 1 }, stats: { maxStakeCleared: 'x' } }]) assert.equal(unlockedStakes(none), 1, 'Stake I is always open');

  const p = play({ storage: memory({ unlocked: unlockedAt(['win_dart']) }) });
  assert.equal(unlockedStakes(p.store), 1, 'a store, or its bare data');
  assert.equal(unlockedStakes(p.store.state), 1);
  assert.deepEqual(p.step((s, h) => h.stats.kills++), ['first_blood']);
  assert.equal(p.store.snapshot().unlockedStake, 2, 'the second trophy opens Stake II');
  p.step((s, h) => (h.stats.scrap = 50));
  p.step((s, h) => (h.stats.pvp = 3));
  assert.equal(p.store.snapshot().unlockedStake, 2, 'four trophies');
  p.step((s, h) => (h.stats.heal = 1000));
  assert.deepEqual([p.store.snapshot().unlockedCount, p.store.snapshot().unlockedStake], [5, 3]);
  p.store.reset();
  assert.equal(p.store.snapshot().unlockedStake, 1);
});

test('two tabs: bosses survived are pooled, the highest Stake cleared is kept, and a reset in one clears both', () => {
  const shared = memory(), a = play({ storage: shared, stake: 2 }), b = play({ storage: shared, stake: 4, endless: true });
  a.night(1);
  a.step((s) => boss(s, 'colossus'));
  a.dawn();
  a.win();
  b.night(9);
  b.step((s) => boss(s, 'sovereign'));
  b.dawn();
  b.night(10);
  const both = createAchievementStore(shared);
  assert.deepEqual(both.state.stats.bossesSeen, ['colossus', 'sovereign']);
  assert.equal(both.state.stats.maxStakeCleared, 4);
  assert.equal(both.snapshot().unlockedStake, 5);
  assert.ok(both.snapshot().unlocked.win_anvil && both.snapshot().unlocked.night_owl, 'and the trophies of both');
  a.step((s, h) => h.stats.scrap++); // the first tab's next write takes in what the second kept
  assert.deepEqual([a.store.state.stats.bossesSeen, a.store.state.stats.maxStakeCleared, a.store.snapshot().unlockedStake], [['colossus', 'sovereign'], 4, 5]);

  a.store.reset(999999);
  b.step((s, h) => h.stats.scrap++);
  for (const store of [b.store, createAchievementStore(shared)]) {
    assert.deepEqual([store.state.stats.bossesSeen, store.state.stats.maxStakeCleared], [[], 0], 'what was cleared before the reset does not come back from the other tab');
    assert.deepEqual([store.snapshot().unlockedCount, store.snapshot().unlockedStake], [0, 1]);
  }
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
  const corrupt = memory({ progress: { sharpshooter: 50, emberlord: 31 } });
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
  assert.deepEqual(pDeath.dawn(), ['first_chronicle'], 'dying on the first tick of night disqualifies untouchable');
  const pEndedMidNight = play();
  pEndedMidNight.night(3, 'blood_moon');
  assert.deepEqual(pEndedMidNight.win(), ['win_anvil', 'first_chronicle', 'unscathed_ember'], 'match ending mid-night does not grant eclipse_survivor or untouchable');

  // 5. Half-paid Core at dusk does not unlock core_claimer.
  const pHalfCore = play();
  pHalfCore.step((s) => { s.phase = 'night'; fx(s, 'capture', s.teams[0].ember, pHalfCore.team, 135); });
  assert.equal(pHalfCore.has('core_claimer'), false, 'partial dusk Core payout is not a capture');

  // 6. meta.pinged: false prevents teammate ping from granting squad_commander.
  const pTeammatePing = play();
  pTeammatePing.step((s, h, T) => (T.ping = { kind: 'raid', ttl: 8 }), { pinged: false });
  assert.deepEqual(pTeammatePing.step((s) => Object.assign(s, { phase: 'over', winner: pTeammatePing.team }), { pinged: false }), ['win_anvil', 'first_chronicle', 'unscathed_ember']);
  pTeammatePing.match();
  pTeammatePing.step((s, h, T) => (T.ping = { kind: 'raid', ttl: 8 }), { pinged: true });
  assert.deepEqual(pTeammatePing.step((s) => Object.assign(s, { phase: 'over', winner: pTeammatePing.team }), { pinged: false }), ['squad_commander']);
});

// ---------------------------------------------------------------- the eight added with Tier 3, Sprint, drops and the team power-ups

test('an old 32-trophy save is read whole: its unlocks, counts and title kept, the new counts starting at nothing', () => {
  const added = ['tier3_master', 'crate_chaser', 'sprint_runner', 'goldrush_tycoon', 'ember_unity', 'fortress_titan', 'citadel_defender', 'over_empowered'];
  const old = ACHIEVEMENTS.map((a) => a.id).filter((id) => !added.includes(id)).slice(0, 20);
  const store = createAchievementStore(memory({ unlocked: unlockedAt(old), progress: { sharpshooter: 12, emberlord: 31 }, stats: { kills: 80, scrap: 60, built: 7, upgraded: 2, powerups: 4, relics: 3, synergies: 1, maxStakeCleared: 2, eclipsesSeen: ['volatile'], bossesSeen: [] }, title: 'grand_emberlord', resetAt: 0 }));
  const d = store.state;
  assert.deepEqual(Object.keys(d.unlocked).sort(), [...old].sort());
  assert.deepEqual([d.stats.kills, d.stats.upgraded, d.stats.tier3Built, d.stats.dropsScavenged], [80, 2, 0, 0]);
  assert.equal(d.progress.emberlord, 31, 'within the new target');
  assert.equal(store.snapshot().titleId, 'warden_of_ash', 'the old top title asked 32; it now asks 92, so the grandest open one is worn');
  const g = createGame(1);
  store.observe(null, g, 0);
  assert.deepEqual(store.observe(g, Object.assign(structuredClone(g), { t: 1 }), 0), [], 'and the store runs on it');
});

test('Crimson Bastion: our own order taking a structure to Tier 3', () => {
  const p = play();
  p.step((s) => (addStruct(s, 'turret', p.team, 40, 30).tier = 2));
  assert.deepEqual(p.step((s) => (s.structs[0].tier = 3)), [], 'not ours');
  p.step((s) => (addStruct(s, 'wall', p.team, 41, 30).tier = 2));
  assert.deepEqual(p.step((s) => (s.structs[1].tier = 3), { orders: [{ type: 'wall', cx: 41, cy: 30, tier: 3 }] }), ['master_tinkerer', 'tier3_master']);
  assert.equal(p.store.state.stats.tier3Built, 1);
  assert.equal(createAchievementStore(p.storage).state.stats.tier3Built, 1, 'kept');
});

test('Sky Salvager: three Scrap drops gone from beside us as our Scrap rises', () => {
  const p = play();
  const drop = (s, at) => { const w = { id: s.nextId++, x: at.x, y: at.y, scrap: 30, drop: true }; s.wrecks.push(w); return w; };
  let w;
  p.step((s, h) => (w = drop(s, h)));
  assert.deepEqual(p.step((s) => (s.wrecks = s.wrecks.filter((o) => o.id !== w.id))), [], 'gone, but our Scrap did not move: someone else took it');
  p.step((s, h) => (w = drop(s, { x: h.x + 200, y: h.y })));
  assert.deepEqual(p.step((s, h) => { s.wrecks = s.wrecks.filter((o) => o.id !== w.id); h.stats.scrap += 30; }), [], 'too far off to be ours');
  p.step((s, h) => (w = drop(s, { x: h.x + 40, y: h.y })));
  p.step((s, h) => { s.wrecks = s.wrecks.filter((o) => o.id !== w.id); h.stats.scrap += 30; });
  p.step((s, h) => (w = { ...drop(s, h), drop: undefined }) && delete s.wrecks.at(-1).drop);
  p.step((s, h) => { s.wrecks = s.wrecks.filter((o) => o.id !== w.id); h.stats.scrap += 10; });
  assert.equal(p.progress('crate_chaser'), 1, 'a plain wreck is no drop');
  p.step((s, h) => (w = drop(s, h)));
  p.step((s, h) => { s.wrecks = s.wrecks.filter((o) => o.id !== w.id); h.stats.scrap += 30; });
  p.step((s, h) => (w = drop(s, h)));
  assert.deepEqual(p.step((s, h) => { s.wrecks = s.wrecks.filter((o) => o.id !== w.id); h.stats.scrap += 30; }), ['crate_chaser']);
});

test('Flash Step: five Sprints of our own in one match', () => {
  const p = play(), sprint = (s, h, owner = 0) => s.fx.push({ id: s.nextId++, kind: 'sprint', x: h.x, y: h.y, r: 26, team: h.team, owner, ttl: 0.4 });
  assert.deepEqual(p.step((s, h) => sprint(s, h, 1)), [], 'a teammate\'s');
  for (let k = 0; k < 4; k++) p.step((s, h) => sprint(s, h));
  p.match();
  assert.equal(p.progress('sprint_runner'), 4);
  for (let k = 0; k < 4; k++) assert.deepEqual(p.step((s, h) => sprint(s, h)), [], 'four and four in different matches');
  assert.deepEqual(p.step((s, h) => sprint(s, h)), ['sprint_runner']);
});

test('Goldrush and One Flame: our team sets them off, by burst or by the team timer coming on', () => {
  const p = play();
  assert.deepEqual(p.step((s) => fx(s, 'goldrush', s.teams[1].ember, 1)), [], 'a rival team\'s');
  assert.deepEqual(p.step((s) => fx(s, 'goldrush', s.teams[0].ember, p.team)), ['goldrush_tycoon']);
  assert.deepEqual(p.step((s, h, T) => (T.unity = 20)), ['ember_unity'], 'the timer alone, coming on');
  const q = createAchievementStore(memory()), g = createGame(1);
  g.teams[0].unity = 20;
  q.observe(null, g, 0);
  assert.deepEqual(q.observe(g, Object.assign(structuredClone(g), { t: 1 }), 0), [], 'already on when we joined');
});

test('Gem Hunter counts the Goldrush and Unity gems we take', () => {
  const p = play();
  p.step((s, h) => fx(s, 'goldrush', h, p.team, 44, 0));
  p.step((s, h) => fx(s, 'unity', h, p.team, 64, 0));
  assert.equal(p.progress('spark_of_power'), 2);
  assert.ok(p.step((s, h) => fx(s, 'power', h, p.team, 34, 0)).includes('spark_of_power'));
});

test('Red Citadel: five of our team\'s structures at Tier 3 at once', () => {
  const p = play();
  p.step((s) => { for (let k = 0; k < 4; k++) addStruct(s, 'wall', p.team, 40 + k, 30).tier = 3; addStruct(s, 'wall', 1, 60, 30).tier = 3; addStruct(s, 'wall', p.team, 61, 30).tier = 2; });
  assert.equal(p.progress('fortress_titan'), 4, 'a rival\'s and a Tier 2 do not count');
  assert.deepEqual(p.step((s) => (addStruct(s, 'turret', p.team, 44, 30).tier = 3)), ['fortress_titan']);
});

test('Fortress Architect and Red Citadel are a late player\'s too: the team has the works standing when they sit down', () => {
  const late = createAchievementStore(memory()), g = Object.assign(createGame(1), { phase: 'night', wave: 6 });
  for (let k = 0; k < 10; k++) addStruct(g, 'wall', 0, 40 + k, 30).tier = k < 5 ? 3 : 2;
  const got = [...late.observe(null, g, 0), ...late.observe(g, Object.assign(structuredClone(g), { t: 1 }), 0)].map((a) => a.id);
  assert.ok(got.includes('fortress_architect') && got.includes('fortress_titan'), got.join());
});

test('Citadel Bastion: Night 10 of a Citadel with our Ember standing', () => {
  const c = play({ citadel: true });
  c.night(9);
  assert.equal(c.progress('citadel_defender'), 9);
  assert.deepEqual(c.night(10), ['first_chronicle', 'citadel_defender', 'first_ember_echo']);
  const fallen = play({ citadel: true });
  fallen.step((s, h, T) => Object.assign(T, { alive: false }));
  assert.deepEqual(fallen.night(10), [], 'not with the Ember fallen');
  assert.deepEqual(play({ endless: true }).night(10), ['first_chronicle', 'night_owl', 'first_ember_echo'], 'Endless is not a Citadel');
});

test('Masterwork: a Relic empowered while we play, not one the bot in our seat already had', () => {
  const p = play();
  p.step((s, h) => (h.relics = ['thorns']));
  assert.deepEqual(p.step((s, h) => (h.empowered = ['thorns'])), ['over_empowered']);
  const q = createAchievementStore(memory()), g = createGame(1);
  g.heroes[0].empowered = ['thorns'];
  q.observe(null, g, 0);
  assert.deepEqual(q.observe(g, Object.assign(structuredClone(g), { t: 1 }), 0), []);
});

// ---------------------------------------------------------------- the 24 added with the expansion

const ordered = (type, cx, cy = 30) => ({ orders: [{ type, cx, cy }] });

test('Wildfire, Refraction, Thornwall and the Thaw three: a win as that hero, and no one else\'s', () => {
  for (const kind of ['cinder', 'prism', 'bramble', 'loom', 'vesper', 'kestrel']) {
    const p = play({ setup: (g, h) => (h.kind = kind) });
    assert.deepEqual(p.win().filter((id) => id.startsWith('win_')), [`win_${kind}`]);
  }
});

test('Other Face: a win with the alternate Aspect, not the standard one', () => {
  assert.ok(!play().win().includes('aspect_victor'), 'the standard Aspect');
  assert.ok(play({ setup: (g, h) => (h.aspect = 1) }).win().includes('aspect_victor'));
  assert.ok(play({ setup: (g, h) => (h.aspect = 2) }).win().includes('aspect_victor'), 'the third Aspect too');
  const lost = play({ setup: (g, h) => (h.aspect = 1) });
  assert.deepEqual(lost.step((s) => Object.assign(s, { phase: 'over', winner: 1 })), ['first_chronicle'], 'a loss with it is not');
});

test('Seven Tyrants: all seven Bosses survived, and Boss Trinity still opens at three of them', () => {
  assert.equal(BOSS_IDS.length, 7);
  assert.equal(ACHIEVEMENTS.find((a) => a.id === 'boss_pentad').target, 7);
  const p = play();
  p.night(1);
  p.step((s) => BOSS_IDS.slice(0, 3).forEach((type) => boss(s, type)));
  assert.deepEqual(p.dawn(), ['boss_trinity', 'first_chronicle']);
  assert.equal(p.progress('boss_pentad'), 3);
  p.night(2);
  p.step((s) => BOSS_IDS.slice(3).forEach((type) => boss(s, type)));
  assert.deepEqual(p.dawn(), ['untouchable', 'boss_pentad']);
  assert.deepEqual([...p.store.state.stats.bossesSeen].sort(), [...BOSS_IDS].sort());
});

test('Leviathan Bane and Weaver Unwoven: that boss gone in a boss-wide burst where it stood, and the night survived', () => {
  const fall = (p, type) => {
    let e;
    p.step((s) => { e = { id: s.nextId++, type, x: 900, y: 900, hp: 1, max: 1 }; s.enemies.push(e); });
    return p.step((s) => { s.enemies = s.enemies.filter((o) => o.id !== e.id); fx(s, 'pop', e, -1, ENEMIES[type].r * 2); });
  };
  const p = play();
  p.night(1);
  assert.deepEqual(fall(p, 'leviathan'), [], 'not until dawn');
  assert.deepEqual(p.dawn(), ['colossus_bane', 'leviathan_bane', 'first_chronicle']);
  const q = play();
  q.night(1);
  fall(q, 'void_weaver');
  assert.deepEqual(q.dawn(), ['colossus_bane', 'void_weaver_bane', 'first_chronicle']);

  const away = play();
  away.night(1);
  away.step((s) => boss(s, 'leviathan'));
  away.step((s) => { s.enemies.length = 0; fx(s, 'pop', { x: 3000, y: 3000 }, -1, 72); }); // a burst far off: another boss, not this one
  assert.ok(!away.dawn().includes('leviathan_bane'), 'it left, and something else burst elsewhere');
  const lost = play();
  lost.night(1);
  fall(lost, 'leviathan');
  lost.step((s, h, T) => (T.alive = false));
  assert.deepEqual(lost.dawn(), [], 'our Ember fell before dawn');
  const stale = play();
  stale.night(1);
  fall(stale, 'void_weaver');
  stale.step((s, h, T) => (T.alive = false));
  stale.dawn();
  stale.step((s, h, T) => (T.alive = true));
  stale.night(2);
  assert.ok(!stale.dawn().includes('void_weaver_bane'), 'last night\'s fall does not count for this one');
});

test('a Boss that falls between two snapshots a second apart still counts, and a mini or a mirage that goes does not', () => {
  const gone = (extra, gap = 1) => {
    const p = play();
    p.night();
    p.step((s) => { boss(s, 'colossus'); Object.assign(s.enemies.at(-1), extra); });
    p.step((s) => { s.enemies = []; s.t += gap; });
    return p.dawn().includes('colossus_bane');
  };
  assert.deepEqual([gone({}), gone({ mini: true }), gone({ mirage: 0 }), gone({}, 0)], [true, false, false, false]);
});

test('a reset in another tab takes this match\'s tally too', () => {
  const storage = memory(), p = play({ storage });
  p.step((s, h) => h.relics.push('swiftstep', 'pierce'));
  createAchievementStore(storage).reset();
  p.step((s, h) => { h.stats.kills++; }); // it hears of the reset as it saves
  p.step((s, h) => h.relics.push('thorns'));
  assert.equal(p.progress('relic_collector'), 1, 'only the one picked since');
});

test('a Twin Moon mini-Colossus is no Boss: seeing or felling one opens none of the boss trophies, and a whole Colossus still does', () => {
  const bossTrophies = ['colossus_bane', 'boss_trinity', 'boss_pentad'];
  const others = BOSS_IDS.filter((id) => id !== 'colossus');
  const fall = (p, mini) => {
    let e;
    p.step((s) => { e = { id: s.nextId++, type: 'colossus', x: 900, y: 900, hp: 1, max: 1, ...(mini ? { mini: true } : {}) }; s.enemies.push(e); });
    return p.step((s) => { s.enemies = s.enemies.filter((o) => o.id !== e.id); fx(s, 'pop', e, -1, ENEMIES.colossus.r * 2); if (mini) s.fx.at(-1).tag = 'mini'; }); // the sim bursts a mini as wide as a whole one
  };
  const trio = play();
  trio.night(1);
  trio.step((s) => others.slice(0, 2).forEach((type) => boss(s, type)));
  assert.deepEqual(fall(trio, true), [], 'not until dawn');
  assert.ok(!trio.dawn().some((id) => bossTrophies.includes(id)), 'a mini seen and felled is no Colossus');
  assert.equal(trio.progress('boss_trinity'), 2, 'the two whole bosses count, the mini does not');
  assert.ok(!trio.store.state.stats.bossesSeen.includes('colossus'));
  const five = play();
  five.night(1);
  five.step((s) => others.forEach((type) => boss(s, type)));
  fall(five, true);
  const got = five.dawn();
  assert.ok(got.includes('boss_trinity') && !got.includes('boss_pentad') && !got.includes('colossus_bane'), `six whole bosses and a mini: ${got}`);
  assert.equal(five.progress('boss_pentad'), 6);
  const whole = play();
  whole.night(1);
  whole.step((s) => others.forEach((type) => boss(s, type)));
  fall(whole, false);
  const all = whole.dawn();
  for (const id of bossTrophies) assert.ok(all.includes(id), `a whole Colossus opens ${id}: ${all}`);
  const pair = play();
  pair.night(1);
  pair.step((s) => { s.enemies.push({ id: s.nextId++, type: 'colossus', x: 900, y: 900, hp: 1, max: 1, mini: true }, { id: s.nextId++, type: 'colossus', x: 900, y: 900, hp: 1, max: 1 }); });
  pair.step((s) => { s.enemies.length = 0; for (const tag of ['mini', undefined]) { fx(s, 'pop', { x: 900, y: 900 }, -1, ENEMIES.colossus.r * 2); s.fx.at(-1).tag = tag; } });
  assert.ok(pair.dawn().includes('colossus_bane'), 'a whole Colossus falling where a mini fell still counts');
});

test('Trinity of Relics: the third Duo Synergy picked while we play', () => {
  const duos = Object.values(SYNERGIES).slice(0, 3).map((d) => d.req);
  assert.equal(duos.length, 3);
  const p = play();
  p.step((s, h) => (h.relics = duos.slice(0, 2).flat()));
  assert.equal(p.progress('triple_synergy'), 2);
  assert.deepEqual(p.step((s, h) => (h.relics = duos.flat())), ['triple_synergy']);
  const seat = play({ setup: (g, h) => (h.relics = duos.flat()) });
  assert.deepEqual(seat.step(), [], 'three a bot already held in our seat are not ours');
});

test('Cartographer: a match finished on each of the seven maps, kept across matches; a win is not needed', () => {
  assert.deepEqual(MAP_IDS, ['glacier', 'ruin', 'caldera', 'spire', 'marches', 'barge', 'hearthvein']);
  const storage = memory();
  MAP_IDS.forEach((map, k) => {
    const p = play({ storage, setup: (g) => (g.map = map) });
    const got = p.step((s) => Object.assign(s, { phase: 'over', winner: 1 }));
    assert.equal(p.progress('map_explorer'), k + 1);
    assert.deepEqual(got.includes('map_explorer'), k === MAP_IDS.length - 1);
  });
  const again = play({ storage, setup: (g) => (g.map = 'glacier') });
  assert.deepEqual(createAchievementStore(storage).state.stats.mapsSeen, MAP_IDS);
  assert.deepEqual(again.step(), []);
});

test('Ash Walker, Ruin Tactician and Spire Stalker: wins on their maps; Night 5 on the Caldera is enough', () => {
  assert.ok(play({ setup: (g) => (g.map = 'caldera') }).win().includes('caldera_survivor'));
  assert.ok(play({ setup: (g) => (g.map = 'ruin') }).win().includes('ruin_tactician'));
  assert.ok(play({ setup: (g) => (g.map = 'spire') }).win().includes('spire_stalker'));
  const wrong = play({ setup: (g) => (g.map = 'glacier') }).win();
  for (const id of ['caldera_survivor', 'ruin_tactician', 'spire_stalker']) assert.ok(!wrong.includes(id), `${id} not on the Glacier`);
  const c = play({ setup: (g) => (g.map = 'caldera') });
  c.night(4);
  c.dawn();
  assert.ok(c.night(5).includes('caldera_survivor'));
  const late = play({ setup: (g) => Object.assign(g, { map: 'caldera', wave: 6 }) });
  assert.ok(!late.night(7).includes('caldera_survivor'), 'joining past Night 5 is not reaching it');
  const fallen = play({ setup: (g) => (g.map = 'caldera') });
  fallen.step((s, h, T) => (T.alive = false));
  assert.ok(!fallen.night(5).includes('caldera_survivor'), 'not with our Ember gone');
});

test('Convoy Raider: our team destroys the convoy; its arrival and a rival\'s kill do not count', () => {
  const p = play();
  assert.deepEqual(p.step((s) => fx(s, 'convoy', { x: 0, y: 0 }, -1, 70)), [], 'it arrives');
  assert.deepEqual(p.step((s) => fx(s, 'convoy', { x: 0, y: 0 }, 1, 100)), [], 'a rival destroyed it');
  assert.deepEqual(p.step((s) => fx(s, 'convoy', { x: 0, y: 0 }, p.team, 100)), ['convoy_raider', 'first_chronicle', 'convoy_manifest']);
});

test('Merchant Patron: our team activates a Merchant\'s Anvil, not another shrine', () => {
  const at = (kind) => (s) => (s.shrine = { kind, x: 0, y: 0, team: -1, prog: 0 });
  const offer = (team) => (s) => { s.shrine = null; fx(s, 'shrine', { x: 0, y: 0 }, team, 75); };
  const p = play();
  p.step(at('blood_altar'));
  assert.ok(!p.step(offer(p.team)).includes('merchant_patron'), 'a Blood Altar');
  const q = play();
  q.step(at('merchant_anvil'));
  assert.deepEqual(q.step(offer(1)), [], 'a rival bought from it');
  q.step(at('merchant_anvil'));
  assert.deepEqual(q.step(offer(q.team)), ['shrine_seeker', 'merchant_patron', 'first_chronicle']);
});

test('Barrage, Relay Network and Sky Hopper: our own order for each new structure', () => {
  const p = play();
  assert.deepEqual(p.step((s) => addStruct(s, 'mortar', p.team, 40, 30)), [], 'a teammate\'s mortar');
  assert.deepEqual(p.step((s) => addStruct(s, 'mortar', p.team, 41, 30), ordered('mortar', 41)), ['mortar_barrage']);
  assert.deepEqual(p.step((s) => addStruct(s, 'relay', p.team, 42, 30), ordered('relay', 42)), ['relay_network']);
  assert.deepEqual(p.step((s) => addStruct(s, 'jumppad', p.team, 43, 30), ordered('jumppad', 43)), ['sky_hopper']);
  assert.deepEqual(p.store.state.stats.newStructs, ['mortar', 'relay', 'jumppad']);
  assert.equal(p.progress('builders_apprentice'), 3, 'they count as builds too');
});

test('Interlocked: two of our finished structures linked by an adjacency synergy while we watch', () => {
  const finished = (s, type, team, cx) => Object.assign(addStruct(s, type, team, cx, 30), { wait: 0 });
  const p = play();
  assert.deepEqual(p.step((s) => { finished(s, 'frost', 1, 40); finished(s, 'turret', 1, 41); }), [], 'a rival\'s pair');
  assert.deepEqual(p.step((s) => { addStruct(s, 'frost', p.team, 50, 30); finished(s, 'turret', p.team, 51); }), [], 'the Frost Pylon is still being built');
  assert.deepEqual(p.step((s) => { finished(s, 'wall', p.team, 60); finished(s, 'turret', p.team, 61); }), [], 'a wall and a turret do not link');
  assert.deepEqual(p.step((s) => (s.structs.find((o) => o.cx === 50).wait = 0)), ['adjacency_craft']);
  const seat = play({ setup: (g) => { finished(g, 'shield', 0, 40); finished(g, 'wall', 0, 41); } });
  assert.deepEqual(seat.step(), [], 'a link that stood before we came is not ours to make');
});

test('Duelist: a win in a match that began with two Embers', () => {
  const twoTeams = (g) => Object.assign(g.teams[2], { alive: false, ember: { ...g.teams[2].ember, hp: 0 } });
  assert.ok(play({ setup: twoTeams }).win().includes('duel_champion'));
  assert.ok(!play().win().includes('duel_champion'), 'three teams');
  const fell = play();
  fell.step((s) => (s.teams[2].alive = false));
  assert.ok(!fell.win().includes('duel_champion'), 'a third Ember falling on the way is still a three-team match');
  assert.ok(!play({ setup: (g) => { twoTeams(g); g.wave = 3; } }).win().includes('duel_champion'), 'joined late: we cannot know how it began');
});

test('Veteran Conqueror: a win against Veteran bots', () => {
  assert.ok(play({ setup: (g) => (g.botDifficulty = 'veteran') }).win().includes('veteran_conqueror'));
  assert.ok(!play({ setup: (g) => (g.botDifficulty = 'recruit') }).win().includes('veteran_conqueror'));
  const alone = play({ citadel: true, setup: (g) => Object.assign(g, { botDifficulty: 'veteran', march: { hp: 100, max: 100 } }) }).win();
  assert.ok(alone.includes('march_victor') && !alone.includes('veteran_conqueror'), 'a March with one team has no rival bots');
});

// ---------------------------------------------------------------- recordExternal

test('recordExternal: scenario medals, blueprint stamps and replays, kept, and nothing for a made-up event', () => {
  const storage = memory(), store = createAchievementStore(storage);
  assert.deepEqual(store.recordExternal('scenario_medal', { medal: 'none', now: 1 }), [], 'no medal');
  assert.deepEqual(store.recordExternal('scenario_medal', { medal: 'platinum', now: 1 }), []);
  assert.deepEqual(store.recordExternal('nonsense', { now: 1 }), []);
  assert.deepEqual(store.recordExternal('__proto__', { now: 1 }), []);
  assert.equal(storage.writes, 0, 'nothing to keep');
  assert.deepEqual(store.recordExternal('scenario_medal', { medal: 'bronze', now: 5 }), ['scenario_clear']);
  assert.deepEqual(store.recordExternal('scenario_medal', { medal: 'gold', now: 6 }), ['scenario_gold']);
  assert.deepEqual(store.recordExternal('blueprint_stamp', { now: 7 }), ['blueprint_architect']);
  assert.deepEqual(store.recordExternal('replay_watch', { now: 8 }), ['historian']);
  assert.deepEqual(store.recordExternal('replay_watch', { now: 9 }), [], 'once');
  const kept = createAchievementStore(storage).state;
  assert.deepEqual([kept.unlocked.scenario_clear, kept.unlocked.historian], [5, 8]);
  assert.deepEqual([kept.stats.scenarioMedals, kept.stats.scenarioGolds, kept.stats.blueprintStamps, kept.stats.replaysWatched], [2, 1, 1, 2]);
  assert.deepEqual(createAchievementStore(memory()).recordExternal('scenario_medal', { medal: 'gold' }), ['scenario_clear', 'scenario_gold'], 'a first gold is a medal too');
});

test('recordExternal: the 123rd other trophy brings Emberlord with it', () => {
  const others = ACHIEVEMENTS.filter((a) => !['emberlord', 'historian'].includes(a.id)).map((a) => a.id);
  const store = createAchievementStore(memory({ unlocked: unlockedAt(others) }));
  assert.deepEqual(store.recordExternal('replay_watch', { now: 50 }), ['historian', 'emberlord']);
  assert.equal(store.snapshot().titleId, 'hearthstar_sovereign');
});

// ---------------------------------------------------------------- old saves

test('an old 40-trophy save, without the new stats, is read whole and the new ones start at nothing', () => {
  const old = { unlocked: unlockedAt(ORIGINAL_40.slice(0, 39)), progress: { emberlord: 39, sharpshooter: 12 }, stats: { kills: 300, scrap: 90, built: 20, eclipsesSeen: ['blood_moon', 'volatile', 'made_up'], bossesSeen: ['colossus', 'matriarch', 'sovereign'] }, title: 'grand_emberlord', resetAt: 0 };
  const store = createAchievementStore(memory(old)), d = store.state;
  assert.equal(Object.keys(d.unlocked).length, 39);
  assert.deepEqual([d.stats.mapsSeen, d.stats.newStructs, d.stats.scenarioMedals, d.stats.replaysWatched], [[], [], 0, 0]);
  assert.deepEqual(d.stats.eclipsesSeen, ['blood_moon', 'volatile'], 'only Eclipses there are');
  assert.equal(d.progress.emberlord, 39, 'within the new target of 123');
  assert.ok(!d.unlocked.emberlord, 'what was every other trophy is not any more');
  assert.equal(store.snapshot().titleId, 'ashen_sovereign', 'Grand Emberlord now asks 92');
  const p = play({ storage: memory(old) });
  p.night(1);
  p.step((s) => boss(s, 'leviathan'));
  assert.ok(!p.dawn().includes('leviathan_bane'), 'it was there, but it did not fall');
  assert.equal(p.progress('boss_pentad'), 4, 'the old bosses count towards the seven');
});

// ---------------------------------------------------------------- profiles

test('exportProfile and importProfile carry trophies, counts, the title and the Daily Run between browsers', () => {
  const from = memory(), a = createAchievementStore(from);
  from.setItem('emberhold-daily', JSON.stringify({ date: '2026-12-18', best: 9 }));
  a.recordExternal('blueprint_stamp', { now: 100 });
  const p = play({ storage: from });
  p.step((s, h) => (h.stats.kills = 3));
  const src = createAchievementStore(from);
  src.selectTitle('kindled');
  const code = src.exportProfile({ exportedAt: 1234 });
  assert.match(code, /^EHP2\./);
  const decoded = decodeProfile(code);
  assert.ok(decoded.ok);
  assert.equal(decoded.data.exportedAt, 1234);
  assert.deepEqual(decoded.data.dailyBest, { date: '2026-12-18', best: 9 });

  const to = memory(), b = createAchievementStore(to);
  b.recordExternal('replay_watch', { now: 50 });
  to.setItem('emberhold-daily', JSON.stringify({ date: '2026-12-18', best: 4 }));
  const res = b.importProfile(code, 9999);
  assert.equal(res.ok, true);
  assert.deepEqual(res.unlocked.sort(), ['blueprint_architect', 'first_blood']);
  assert.equal(res.title, 'kindled');
  assert.deepEqual(res.dailyBest, { date: '2026-12-18', best: 9 });
  const d = createAchievementStore(to).state;
  assert.deepEqual(Object.keys(d.unlocked).sort(), ['blueprint_architect', 'first_blood', 'historian'], 'joined, not replaced');
  assert.deepEqual([d.stats.kills, d.stats.blueprintStamps, d.stats.replaysWatched], [3, 1, 1]);
  assert.equal(d.title, 'kindled');
  assert.deepEqual(JSON.parse(to.getItem('emberhold-daily')), { date: '2026-12-18', best: 9 });
  assert.deepEqual(b.importProfile(code, 9999).unlocked, [], 'a second import adds nothing');
});

test('importProfile refuses garbage and tampering whole, and never lets an import undo or outrun this store', () => {
  const storage = memory(), store = createAchievementStore(storage);
  store.recordExternal('replay_watch', { now: 10 });
  const before = storage.getItem(KEY);
  for (const bad of [undefined, null, 42, '', 'hello', 'EHP1.', 'EHP1.abc.zzzzzzzz', 'EHP9.e30.00000000', 'x'.repeat(70000)]) {
    const res = store.importProfile(bad);
    assert.equal(res.ok, false, `refused: ${String(bad).slice(0, 20)}`);
    assert.deepEqual(res.unlocked, []);
  }
  const good = encodeProfile({ achievements: { unlocked: { first_blood: 5 } } });
  const flipped = good.slice(0, 10) + (good[10] === 'A' ? 'B' : 'A') + good.slice(11);
  assert.equal(store.importProfile(flipped).error, 'checksum');
  assert.equal(store.importProfile(encodeProfile({ prefs: { build: 'auto' } })).error, 'empty');
  assert.equal(storage.getItem(KEY), before, 'nothing written by a refusal');

  const odd = encodeProfile({ achievements: { unlocked: { first_blood: 9e12, made_up: 5, historian: 3, win_anvil: -4 }, progress: { sharpshooter: 9999, veteran_slayer: 'lots' }, stats: { kills: 12, eclipsesSeen: ['blood_moon', 'made_up'], mapsSeen: ['ruin'] }, title: 'not_a_title', resetAt: 9e12 } });
  const res = store.importProfile(odd, 1000);
  assert.ok(res.ok);
  const d = store.state;
  assert.equal(d.unlocked.first_blood, 1000, 'an unlock from the future is stamped now');
  assert.equal(d.unlocked.historian, 3, 'the earlier unlock is kept');
  assert.ok(!('made_up' in d.unlocked) && !('win_anvil' in d.unlocked));
  assert.equal(d.progress.sharpshooter, 50, 'no further than the target');
  assert.deepEqual([d.stats.kills, d.stats.eclipsesSeen, d.stats.mapsSeen], [12, ['blood_moon'], ['ruin']]);
  assert.equal(d.title, null);
  assert.equal(d.resetAt, 0, 'the import\'s reset marker is not ours');

  const list = createAchievementStore(memory()).importProfile(encodeProfile({ achievements: ['first_blood', 'nope'] }), 77);
  assert.deepEqual(list.unlocked, ['first_blood'], 'a bare list of ids is understood too');
});

test('importProfile completes Emberlord when the import brings the last other trophy', () => {
  const others = ACHIEVEMENTS.filter((a) => a.id !== 'emberlord').map((a) => a.id);
  const store = createAchievementStore(memory({ unlocked: unlockedAt(others.slice(1)) }));
  const res = store.importProfile(encodeProfile({ achievements: { unlocked: { [others[0]]: 2 } } }), 500);
  assert.deepEqual(res.unlocked.sort(), [others[0], 'emberlord'].sort());
  assert.equal(res.title, 'hearthstar_sovereign');
});

// ---------------------------------------------------------------- the campaign

test('campaign_progress: each act, the records, the vow and the tales bring their own trophy, once', () => {
  const storage = memory(), store = createAchievementStore(storage), missions = [];
  const report = (more = {}) => store.recordExternal('campaign_progress', { missions, now: 5, ...more });
  const act = (id) => missions.push(...CAMPAIGN_ACTS.find((a) => a.id === id).missions);
  assert.deepEqual(report(), [], 'nothing done yet');
  missions.push('p1_cradle', 'p2_first_night');
  assert.deepEqual(report(), [], 'part of an act is not the act');
  for (const [id, trophy] of [['act0_prologue', 'campaign_prologue'], ['act1_landfall', 'campaign_act1'], ['act2_hearthwell', 'campaign_act2'], ['act3_thirds', 'campaign_act3'], ['act4_citadel', 'campaign_complete'], ['act5_thaw', 'campaign_act5'], ['act6_skyward', 'campaign_first_thaw']]) {
    act(id);
    assert.deepEqual(report(), [trophy]);
    assert.deepEqual(report(), [], 'sent again, it counts nothing twice');
  }
  const tales = CAMPAIGN_ACTS.find((a) => a.id === 'tales').missions;
  for (const [k, id] of tales.entries()) {
    missions.push(id);
    assert.deepEqual(report(), k === 3 ? ['campaign_tales'] : k === 5 ? ['campaign_thaw_tales'] : [], id);
  }
  assert.deepEqual(report({ records: RECORD_IDS.slice(0, 11) }), []);
  assert.equal(store.snapshot().progress.campaign_records, 11);
  assert.deepEqual(report({ records: RECORD_IDS.slice(0, 21) }), ['campaign_records'], 'nine of Book II\'s ten');
  assert.deepEqual(report({ records: RECORD_IDS }), ['campaign_thaw_records']);
  assert.deepEqual(report({ ironVow: ['c11_sovereign'] }), [], 'the vow is kept at the last mission');
  assert.deepEqual(report({ ironVow: ['c12_citadel'] }), ['campaign_iron_vow']);
  assert.deepEqual(createAchievementStore(storage).state.stats.campaignIronVow, ['c11_sovereign', 'c12_citadel'], 'kept');
  assert.deepEqual(report({ ironVow: ['c19_ilkas_voice'] }), []);
  assert.deepEqual(report({ ironVow: ['c20_first_thaw'] }), ['campaign_thaw_vow']);
  const guest = createAchievementStore(memory());
  assert.deepEqual(guest.recordExternal('campaign_progress', { missions: ['c20_first_thaw'], now: 5 }), ['campaign_first_thaw'], 'First Thaw alone, with a friend\'s crew');
});

test('campaign_progress takes only ids it knows, and lists', () => {
  const store = createAchievementStore(memory());
  for (const payload of [undefined, {}, { missions: 'p1_cradle' }, { missions: ['nope', '__proto__', 7] }, { records: 12 }, { ironVow: { c12_citadel: true } }]) assert.deepEqual(store.recordExternal('campaign_progress', payload), []);
  assert.deepEqual([store.state.stats.campaignMissions, store.state.stats.campaignRecords, store.state.stats.campaignIronVow], [[], [], []]);
});

test('a profile carries campaign trophies, and hands the campaign block on', () => {
  const from = createAchievementStore(memory()), to = createAchievementStore(memory());
  from.recordExternal('campaign_progress', { missions: CAMPAIGN_ACTS[0].missions, now: 5 });
  const res = to.importProfile(from.exportProfile({ campaign: { version: 1, active: 0, slots: [{ name: 'Wren', missions: { p1_cradle: { medal: 'gold', clears: 1 } } }] } }), 9);
  assert.deepEqual([res.ok, res.unlocked], [true, ['campaign_prologue']]);
  assert.equal(res.campaign.slots[0].missions.p1_cradle.medal, 'gold');
});

test('a won campaign mission wins no match trophy and clears no Stake', () => {
  const p = play({ stake: 4, setup: (g) => Object.assign(g, { campaign: { missionId: 'c07_colossus' } }) });
  const got = p.win();
  for (const id of ['win_anvil', 'stake_climber', 'unscathed_ember']) assert.ok(!got.includes(id), id);
  assert.equal(p.store.state.stats.maxStakeCleared, 0);
});

test('a campaign mission opens no lore: not a night, a boss, a Relic, a map, nor a fragment', () => {
  for (const campaign of [undefined, { missionId: 'c07_colossus' }]) {
    const p = play({ stake: 4, setup: (g) => Object.assign(g, { ...(campaign && { campaign }) }) });
    p.step((s, h) => { h.relics = ['thorns']; frag(s, h, 'wreck'); });
    p.night(5);
    p.dawn();
    p.win();
    if (!campaign) assert.ok(seen(p).length >= 4, 'the same match without a mission opens them');
    else assert.deepEqual([seen(p), p.store.consumeLore(), p.has('cinder_ledger')], [[], [], false]);
  }
});

// ---------------------------------------------------------------- lore: the 17 Chronicles trophies and the Codex's entries

const ORIGIN = 'lore_origin_first_ember';
const LORE_TROPHIES = ACHIEVEMENTS.filter((a) => a.category === 'lore').map((a) => a.id);
/** A lore fragment picked up: its burst carries the picker's slot as owner and where it lay as tag ('wreck', 'boss:colossus', ...). */
const frag = (g, at, tag, owner = 0) => g.fx.push({ id: g.nextId++, kind: 'lore', x: at.x, y: at.y, r: 20, team: teamOf(owner), owner, tag, ttl: 0.4 });
const seen = (o) => (o.store ?? o).state.stats.loreSeen;
const relicKey = (id) => id.replace('lore_relic_', '');
/** A store's save holding these entries already found, with the trophies they would have unlocked. */
const foundAlready = (ids, unlocked = []) => memory({ unlocked: unlockedAt(unlocked), stats: { loreSeen: ids } });

test('Torn Page, Ash Reader, Keeper of the Codex and Living Chronicle: 1, 10, 25 and all 104 entries', () => {
  assert.equal(LORE_IDS.length, 104);
  const p = play();
  assert.deepEqual(p.step((s, h) => frag(s, h, 'wreck')), ['first_chronicle'], 'the first entry found');
  assert.deepEqual(seen(p), ['lore_note_1'], 'a wreck gives up the next Field Note');

  const nine = LORE_GROUPS.relics.slice(0, 9);
  const q = play({ storage: foundAlready(nine, ['first_chronicle']) });
  assert.equal(q.progress('lore_seeker'), 9);
  assert.deepEqual(q.step((s, h) => (h.relics = [relicKey(LORE_GROUPS.relics[9])])), ['lore_seeker'], 'the tenth');

  const r = play({ storage: foundAlready(LORE_GROUPS.relics.slice(0, 24), ['first_chronicle', 'lore_seeker']) });
  r.night(1);
  assert.deepEqual(r.dawn(), ['lore_scholar'], 'the 25th: the hero\'s dossier on top of 24 Relics');

  const allBut = LORE_IDS.filter((id) => id !== 'lore_note_5');
  const done = LORE_TROPHIES.filter((id) => !['lore_complete', 'wreck_logs', 'field_expedition'].includes(id)).concat('first_ember_echo');
  const t = play({ storage: foundAlready(allBut, done) });
  assert.equal(t.progress('lore_complete'), 103);
  assert.deepEqual(t.step((s, h) => frag(s, h, 'drop')), ['lore_complete'], 'the last Field Note completes the Codex');
  assert.equal(seen(t).length, 104);
  assert.deepEqual(t.step((s, h) => frag(s, h, 'wreck')), [], 'nothing left to find');
  assert.equal(t.store.state.stats.wreckLore, 2, 'but the fragment still counts as recovered');
  assert.equal(t.store.snapshot().loreCount, 104);
});

test('Atlas of Embers: the seven arenas\' entries, by finishing a match on each or by a map fragment', () => {
  assert.equal(ACHIEVEMENTS.find((a) => a.id === 'biome_chronicles').target, MAP_IDS.length);
  const storage = memory();
  MAP_IDS.slice(0, -1).forEach((map, k) => {
    const p = play({ storage, setup: (g) => (g.map = map) });
    p.step((s) => Object.assign(s, { phase: 'over', winner: 1 }));
    assert.equal(p.progress('biome_chronicles'), k + 1, `${map}: a lost match is still finished`);
  });
  const p = play({ storage, setup: (g) => (g.map = 'glacier') });
  assert.deepEqual(p.step((s, h) => frag(s, h, 'map:hearthvein')), ['biome_chronicles'], 'the Rift\'s entry from a fragment, played elsewhere');
  assert.ok(!seen(p).includes('lore_note_1'));
  p.step((s, h) => frag(s, h, 'map'));
  assert.ok(seen(p).includes('lore_note_1'), 'a map fragment whose entry is known gives up a Field Note instead');

  const bare = play({ setup: (g) => (g.map = 'ruin') });
  assert.deepEqual(bare.step((s, h) => frag(s, h, 'map')), ['first_chronicle']);
  assert.deepEqual(seen(bare), ['lore_map_ruin'], 'a fragment without a named map is the match\'s own');
});

test('Field Notes: five fragments from wrecks or Scrap drops, and only our own', () => {
  const p = play();
  assert.deepEqual(p.step((s, h) => frag(s, h, 'wreck', 1)), [], 'a teammate picked that one up');
  assert.deepEqual(p.step((s, h) => frag(s, h, 'boss:colossus')), ['first_chronicle'], 'a boss\'s fragment is not a wreck\'s');
  assert.equal(p.store.state.stats.wreckLore, 0);
  for (const tag of ['wreck', 'drop', 'wreck', 'drop']) assert.deepEqual(p.step((s, h) => frag(s, h, tag)), []);
  assert.equal(p.progress('wreck_logs'), 4);
  assert.deepEqual(seen(p).filter((id) => id.startsWith('lore_note_')), ['lore_note_1', 'lore_note_2', 'lore_note_3', 'lore_note_4'], 'Field Notes in order');
  p.match();
  assert.deepEqual(p.step((s, h) => frag(s, h, 'drop')), ['wreck_logs'], 'counted across matches');
  assert.ok(seen(p).includes('lore_note_5'));
  assert.ok(!seen(p).includes(ORIGIN), 'the Field Notes stop before the secret');
  assert.ok(!seen(p).includes('lore_map_glacier'));
  p.step((s, h) => frag(s, h, 'wreck'));
  assert.ok(seen(p).includes('lore_map_glacier'), 'with every Field Note read, a wreck gives up the arena\'s entry');
  assert.equal(createAchievementStore(p.storage).state.stats.wreckLore, 6, 'kept');
});

test('Smuggler\'s Manifest: from a convoy fragment, or our team destroying the convoy; not a rival\'s kill', () => {
  const p = play();
  assert.deepEqual(p.step((s, h) => frag(s, h, 'convoy')), ['first_chronicle', 'convoy_manifest']);
  assert.ok(!p.has('convoy_raider'), 'reading its waybill is not destroying it');
  const q = play();
  assert.deepEqual(q.step((s) => fx(s, 'convoy', { x: 0, y: 0 }, 1, 100)), [], 'a rival destroyed it');
  assert.deepEqual(q.step((s) => fx(s, 'convoy', { x: 0, y: 0 }, -1, 70)), [], 'its arrival');
  assert.deepEqual(seen(q), []);
});

test('Shrine Apocrypha: all five Shrines, by our team\'s offering or a shrine fragment', () => {
  const at = (kind) => (s) => (s.shrine = { kind, x: 0, y: 0, team: -1, prog: 0 });
  const offer = (team) => (s) => { s.shrine = null; fx(s, 'shrine', { x: 0, y: 0 }, team, 75); };
  const p = play();
  p.step(at('blood_altar'));
  assert.deepEqual(p.step(offer(1)), [], 'a rival\'s offering opens nothing');
  p.step(at('blood_altar'));
  assert.deepEqual(p.step(offer(p.team)), ['shrine_seeker', 'first_chronicle']);
  p.step(at('relic_forge'));
  p.step(offer(p.team));
  assert.equal(p.progress('shrine_apocrypha'), 2);
  p.step((s, h) => frag(s, h, 'shrine:merchant_anvil'));
  p.step((s, h) => frag(s, h, 'shrine:root_shrine'));
  assert.deepEqual(p.step((s, h) => frag(s, h, 'shrine:barge_beacon')), ['shrine_apocrypha']);
  assert.deepEqual(seen(p), ['blood_altar', 'relic_forge', 'merchant_anvil', 'root_shrine', 'barge_beacon'].map((id) => `lore_shrine_${id}`));
  const q = play();
  assert.deepEqual(q.step((s, h) => frag(s, h, 'shrine:made_up')), ['first_chronicle'], 'an unknown shrine falls back to a Field Note');
  assert.deepEqual(seen(q), ['lore_note_1']);
});

test('Reliquary Curator: all 32 Relics picked while we play; a bot\'s Relics in our seat open nothing', () => {
  const ids = Object.keys(sim.RELICS);
  assert.equal(ids.length, 32);
  assert.deepEqual(ids.map((id) => `lore_relic_${id}`).sort(), [...LORE_GROUPS.relics].sort(), 'an entry for every Relic');
  const p = play();
  for (const id of ids.slice(0, 31)) p.step((s, h) => (h.relics = [...(h.relics ?? []), id]));
  assert.equal(p.progress('relic_curator'), 31);
  assert.ok(p.step((s, h) => h.relics.push(ids[31])).includes('relic_curator'));

  const seat = play({ setup: (g, h) => (h.relics = [...ids]) });
  assert.deepEqual(seat.step(), [], 'all 32 held by the bot before us');
  assert.deepEqual(seen(seat), [], 'and not one of their entries');
});

test('Bound in Ash: all fourteen Duo Synergies awakened while we play; a bot\'s Duos in our seat open nothing', () => {
  const duos = Object.entries(SYNERGIES);
  assert.equal(duos.length, 14);
  const p = play();
  duos.slice(0, 13).forEach(([, d]) => p.step((s, h) => (h.relics = [...d.req])));
  assert.equal(p.progress('duo_inscriptions'), 13);
  assert.ok(p.step((s, h) => (h.relics = [...duos[13][1].req])).includes('duo_inscriptions'));
  for (const [id] of duos) assert.ok(seen(p).includes(`lore_duo_${id}`), id);

  const seat = play({ setup: (g, h) => (h.relics = duos.flatMap(([, d]) => d.req)) });
  assert.deepEqual(seat.step(), []);
  assert.deepEqual(seen(seat), [], 'no Duo or Relic entry from the seat we took');
});

test('Bestiary of Ash: the seven Bosses and seven specialists, each survived to dawn', () => {
  const specialists = ['leech', 'sapper', 'hexer', 'burrower', 'warden_husk', 'obelisk_bearer', 'tetherer'];
  assert.equal(ACHIEVEMENTS.find((a) => a.id === 'bestiary_ash').target, BOSS_IDS.length + specialists.length);
  const p = play();
  p.step((s) => specialists.forEach((type) => boss(s, type))); // by day: not a night survived
  p.step((s) => (s.enemies.length = 0));
  p.night(1);
  p.step((s) => { BOSS_IDS.forEach((type) => boss(s, type)); boss(s, 'leech'); boss(s, 'sapper'); boss(s, 'breaker'); });
  p.dawn();
  assert.equal(p.progress('bestiary_ash'), 9, 'the seven Bosses and the two specialists of the night; a Breaker has no entry');
  p.night(2);
  p.step((s) => boss(s, 'hexer'));
  p.step((s, h, T) => (T.alive = false));
  p.dawn();
  assert.equal(p.progress('bestiary_ash'), 9, 'a night our Ember did not survive');
  p.step((s, h, T) => (T.alive = true));
  p.night(3);
  assert.equal(p.progress('bestiary_ash'), 9, 'last night\'s Hexer is not counted for this one');
  p.step((s) => specialists.slice(2).forEach((type) => boss(s, type)));
  assert.ok(p.dawn().includes('bestiary_ash'));
  for (const id of LORE_GROUPS.bestiary) assert.ok(seen(p).includes(id), id);

  const frags = play();
  assert.deepEqual(frags.step((s, h) => frag(s, h, 'boss:void_weaver')), ['first_chronicle']);
  assert.deepEqual(seen(frags), ['lore_boss_void_weaver'], 'a boss\'s fragment opens that boss\'s entry');
  assert.deepEqual(frags.step((s, h) => frag(s, h, 'boss:void_weaver')), []);
  assert.deepEqual(seen(frags), ['lore_boss_void_weaver', 'lore_note_1'], 'a repeat boss fragment falls back to an unseen Field Note');
  frags.step((s, h) => frag(s, h, 'boss:made_up'));
  assert.deepEqual(seen(frags), ['lore_boss_void_weaver', 'lore_note_1', 'lore_note_2'], 'one with no such boss gives up the next Field Note');
  frags.step((s, h) => frag(s, h, 'convoy'));
  frags.step((s, h) => frag(s, h, 'convoy'));
  assert.deepEqual([...seen(frags)].sort(), ['lore_boss_void_weaver', 'lore_convoy_manifest', 'lore_note_1', 'lore_note_2', 'lore_note_3'], 'a repeat convoy fragment falls back to a Field Note');
  frags.step((s, h) => frag(s, h, 'shrine:blood_altar'));
  frags.step((s, h) => frag(s, h, 'shrine:blood_altar'));
  assert.deepEqual([...seen(frags)].sort(), ['lore_boss_void_weaver', 'lore_convoy_manifest', 'lore_note_1', 'lore_note_2', 'lore_note_3', 'lore_note_4', 'lore_shrine_blood_altar'], 'a repeat shrine fragment falls back to a Field Note');
});

test('Eclipse Almanac: all nine Eclipses survived to dawn', () => {
  const p = play();
  ECLIPSE_IDS.slice(0, 8).forEach((id, k) => { p.night(k + 1, id); p.dawn(); });
  assert.equal(p.progress('eclipse_almanac'), 8);
  p.night(9, ECLIPSE_IDS[8]);
  p.step((s, h, T) => (T.alive = false));
  p.dawn();
  assert.equal(p.progress('eclipse_almanac'), 8, 'an Eclipse that outlived our Ember');
  p.step((s, h, T) => (T.alive = true));
  p.night(10, ECLIPSE_IDS[8]);
  assert.ok(p.dawn().includes('eclipse_almanac'));
  const fog = play();
  assert.deepEqual(fog.step((s, h) => frag(s, h, 'fog')), ['first_chronicle']);
  assert.deepEqual(seen(fog), ['lore_eclipse_phantom_fog'], 'a fog fragment is the Phantom Fog\'s entry first');
});

test('Faces of the Flame: all eleven heroes\' dossiers, by a dawn or a match finished as each', () => {
  assert.equal(ALL_HERO_IDS.length, 11);
  const storage = memory();
  ALL_HERO_IDS.forEach((kind, k) => {
    const p = play({ storage, setup: (g, h) => (h.kind = kind) });
    const got = k % 2 ? (p.night(1), p.dawn()) : p.step((s) => Object.assign(s, { phase: 'over', winner: 2 }));
    assert.equal(p.progress('hero_dossiers'), k + 1, kind);
    assert.equal(got.includes('hero_dossiers'), k === ALL_HERO_IDS.length - 1);
  });
  const fallen = play({ setup: (g, h) => (h.kind = 'prism') });
  fallen.night(1);
  fallen.step((s, h, T) => (T.alive = false));
  assert.deepEqual(fallen.dawn(), [], 'no dossier from a dawn our Ember did not see');
});

test('Expedition Log: three fragments in one match, then the dawn', () => {
  const p = play();
  p.night(1);
  for (let k = 0; k < 3; k++) p.step((s, h) => frag(s, h, 'wreck'));
  assert.equal(p.progress('field_expedition'), 2, 'the third waits on the dawn');
  assert.ok(p.dawn().includes('field_expedition'));

  const split = play();
  split.step((s, h) => frag(s, h, 'wreck'));
  split.step((s, h) => frag(s, h, 'wreck'));
  split.match();
  split.step((s, h) => frag(s, h, 'wreck'));
  split.night(1);
  assert.ok(!split.dawn().includes('field_expedition'), 'two and one in different matches');

  const lost = play();
  lost.night(1);
  for (let k = 0; k < 3; k++) lost.step((s, h) => frag(s, h, 'drop'));
  lost.step((s, h, T) => (T.alive = false));
  assert.ok(!lost.dawn().includes('field_expedition'), 'not if our Ember fell first');
  const others = play();
  others.night(1);
  for (let k = 0; k < 3; k++) others.step((s, h) => frag(s, h, 'wreck', 2));
  assert.ok(!others.dawn().includes('field_expedition'), 'a teammate\'s three are not ours');
});

test('Whispers in the Fog: a fragment recovered during a Phantom Fog Eclipse', () => {
  const p = play();
  p.night(3, 'blood_moon');
  assert.ok(!p.step((s, h) => frag(s, h, 'wreck')).includes('whispers_in_fog'), 'another Eclipse');
  p.dawn();
  p.night(6, 'phantom_fog');
  assert.ok(!p.step((s, h) => (h.relics = ['thorns'])).includes('whispers_in_fog'), 'lore found by other means is no fragment');
  assert.ok(!p.step((s, h) => frag(s, h, 'wreck', 1)).includes('whispers_in_fog'), 'a teammate\'s fragment');
  assert.deepEqual(p.step((s, h) => frag(s, h, 'wreck')), ['whispers_in_fog']);
});

test('Scorched Ledger: lore found, or a fragment recovered, on Ember Stake III or higher', () => {
  const low = play({ stake: 2 });
  assert.deepEqual(low.step((s, h) => (h.relics = ['thorns'])), ['first_chronicle'], 'Stake II');
  const p = play({ stake: 3 });
  assert.deepEqual(p.step(), [], 'nothing found');
  assert.deepEqual(p.step((s, h) => (h.relics = ['thorns'])), ['first_chronicle', 'cinder_ledger']);
  const earned = LORE_TROPHIES.filter((id) => !['wreck_logs', 'field_expedition'].includes(id)).concat('first_ember_echo');
  const full = play({ stake: 5, storage: foundAlready(LORE_IDS, earned) });
  assert.deepEqual(full.step((s, h) => frag(s, h, 'wreck')), ['cinder_ledger'], 'a fragment counts even with nothing left to find');
});

test('Echo of the First Ember: the Core taken with an Empowered Relic, a Core fragment, or Night 10 of Endless or Citadel', () => {
  const p = play();
  p.step((s, h) => (h.relics = ['thorns']));
  p.step((s, h) => (h.empowered = ['thorns']));
  assert.deepEqual(p.step((s) => fx(s, 'capture', s.teams[0].ember, p.team, 135)), ['core_claimer', 'first_ember_echo']);
  assert.deepEqual(p.store.consumeLore().at(-1), { id: ORIGIN, title: 'The First Ember', category: 'field_notes', icon: 'core', secret: true });

  const plain = play();
  assert.deepEqual(plain.step((s) => fx(s, 'capture', s.teams[0].ember, plain.team, 135)), ['core_claimer'], 'no Empowered Relic');
  const rival = play();
  rival.step((s, h) => (h.empowered = ['thorns']));
  assert.ok(!rival.step((s) => fx(s, 'capture', s.teams[0].ember, 1, 135)).includes('first_ember_echo'), 'a rival\'s capture');
  const dusk = play();
  dusk.step((s, h) => (h.empowered = ['thorns']));
  assert.ok(!dusk.step((s) => { s.phase = 'night'; fx(s, 'capture', s.teams[0].ember, dusk.team, 135); }).includes('first_ember_echo'), 'the dusk\'s half-payment is no capture');

  const core = play();
  assert.deepEqual(core.step((s, h) => frag(s, h, 'core')), ['first_chronicle', 'first_ember_echo']);
  core.step((s, h) => frag(s, h, 'core'));
  assert.deepEqual(seen(core), ['lore_note_1', ORIGIN], 'a second Core fragment gives up a Field Note (kept in reading order)');

  assert.ok(play({ citadel: true }).night(10).includes('first_ember_echo'));
  assert.ok(play({ endless: true }).night(10).includes('first_ember_echo'));
  assert.ok(!play().night(10).includes('first_ember_echo'), 'not in a normal match');
  const late = createAchievementStore(memory()), g = Object.assign(createGame(1), { endless: true, phase: 'night', wave: 12 });
  late.observe(null, g, 0);
  assert.deepEqual(late.observe(g, Object.assign(structuredClone(g), { t: 1, wave: 13 }), 0), [], 'joining past Night 10');
});

test('lore never leaks from the seat we take: a bot\'s Relics, Duos, Empowered Relic and fragments, or another hero\'s fragment', () => {
  const [duo] = Object.values(SYNERGIES), store = createAchievementStore(memory()), g = createGame(1);
  Object.assign(g.heroes[0], { relics: [...duo.req, 'thorns'], empowered: ['thorns'] });
  frag(g, g.heroes[0], 'core'); // already in the air as we sit down
  assert.deepEqual(store.observe(null, g, 0), []);
  const next = structuredClone(g);
  next.t += 1;
  frag(next, next.heroes[0], 'convoy', 1); // a teammate's pickup
  frag(next, next.heroes[0], 'wreck', 7); // a rival's
  assert.deepEqual(store.observe(g, next, 0), []);
  assert.deepEqual(store.state.stats.loreSeen, []);
  assert.equal(store.state.stats.wreckLore, 0);
  assert.deepEqual(store.consumeLore(), []);
  const later = structuredClone(next);
  later.t += 30;
  frag(later, later.heroes[0], 'core');
  assert.deepEqual(store.observe(null, later, 0), [], 'a reconnection is not a pickup');
  assert.deepEqual(store.state.stats.loreSeen, []);
});

test('consumeLore hands each find to the client once; reset and resetRun drop what is waiting', () => {
  const p = play();
  assert.deepEqual(p.store.consumeLore(), []);
  p.step((s, h) => { h.relics = ['thorns']; frag(s, h, 'wreck'); });
  const got = p.store.consumeLore();
  assert.deepEqual(got.map((e) => e.id).sort(), ['lore_note_1', 'lore_relic_thorns']);
  assert.deepEqual(got.find((e) => e.id === 'lore_relic_thorns'), { id: 'lore_relic_thorns', title: 'Thorns', category: 'relics', icon: 'relic', secret: false });
  assert.deepEqual(p.store.consumeLore(), [], 'drained');
  p.step((s, h) => frag(s, h, 'wreck'));
  p.store.resetRun();
  assert.deepEqual(p.store.consumeLore(), [], 'Play again drops the unshown');
  assert.ok(seen(p).includes('lore_note_2'), 'but not the entry itself');
  p.step((s, h) => frag(s, h, 'wreck'));
  p.store.reset(999999);
  assert.deepEqual(p.store.consumeLore(), []);
  assert.deepEqual(seen(p), []);
  assert.equal(p.store.state.stats.wreckLore, 0);
});

test('a lore find is written at once, even when it unlocks nothing', () => {
  const storage = foundAlready([], ['first_chronicle']), p = play({ storage });
  const writes = storage.writes;
  assert.deepEqual(p.step((s, h) => frag(s, h, 'wreck')), []);
  assert.equal(storage.writes, writes + 1);
  assert.deepEqual(createAchievementStore(storage).state.stats.loreSeen, ['lore_note_1']);
});

test('the Codex\'s lore: every entry, the secret origin masked to its hint until found', () => {
  const p = play(), snap = () => p.store.snapshot(), entry = (id) => snap().lore.find((e) => e.id === id);
  assert.deepEqual([snap().loreCount, snap().loreTotal, snap().lore.length], [0, 104, 104]);
  assert.deepEqual(snap().lore.map((e) => e.id), LORE_IDS, 'in reading order');
  const origin = LORE_ENTRIES.find((e) => e.id === ORIGIN), said = JSON.stringify(entry(ORIGIN));
  assert.deepEqual(entry(ORIGIN), { id: ORIGIN, category: 'field_notes', group: 'origin', secret: true, unlocked: false, hidden: true, title: '???', icon: 'lock', source: '', body: origin.hint });
  assert.ok(!said.includes(origin.title) && !said.includes(origin.body.slice(0, 30)));
  assert.deepEqual(entry('lore_map_glacier'), { id: 'lore_map_glacier', category: 'world', group: 'maps', secret: false, unlocked: false, hidden: false, title: 'Glacier Basin', icon: 'map', source: LORE_ENTRIES[0].source, body: '' }, 'a plain entry shows its name, not its words');
  p.step((s, h) => frag(s, h, 'core'));
  p.step((s) => Object.assign(s, { phase: 'over', winner: 1 }));
  assert.deepEqual(entry(ORIGIN), { id: ORIGIN, category: 'field_notes', group: 'origin', secret: true, unlocked: true, hidden: false, title: origin.title, icon: 'core', source: origin.source, body: origin.body });
  assert.equal(entry('lore_map_glacier').body, LORE_ENTRIES.find((e) => e.id === 'lore_map_glacier').body);
  assert.equal(snap().loreCount, 3);
  for (const k of ['unlocked', 'progress', 'total', 'unlockedCount', 'titles', 'titleId', 'titleName', 'nextUp', 'cards', 'unlockedStake']) assert.ok(k in snap(), `the snapshot still carries ${k}`);
});

test('profiles carry the lore found: a round trip, a union with what is here, and made-up entries dropped', () => {
  const from = memory(), p = play({ storage: from });
  p.step((s, h) => frag(s, h, 'wreck'));
  p.step((s, h) => frag(s, h, 'convoy'));
  const code = createAchievementStore(from).exportProfile({ exportedAt: 1 });
  assert.deepEqual(decodeProfile(code).data.achievements.stats.loreSeen.sort(), ['lore_convoy_manifest', 'lore_note_1']);

  const to = memory(), q = play({ storage: to });
  q.step((s, h) => (h.relics = ['thorns']));
  q.step((s, h) => frag(s, h, 'drop'));
  q.step((s, h) => frag(s, h, 'drop'));
  const res = q.store.importProfile(code, 9999);
  assert.ok(res.ok);
  assert.deepEqual(res.unlocked, ['convoy_manifest'], 'what it brings, and nothing this store had');
  const d = createAchievementStore(to).state;
  assert.deepEqual([...d.stats.loreSeen].sort(), ['lore_convoy_manifest', 'lore_note_1', 'lore_note_2', 'lore_relic_thorns'], 'joined, not replaced');
  assert.equal(d.stats.wreckLore, 2, 'the higher count');

  const fresh = createAchievementStore(memory());
  const bare = encodeProfile({ achievements: { stats: { loreSeen: ['lore_relic_thorns', 'lore_made_up', 7, ORIGIN, ORIGIN], wreckLore: 5 } } });
  const got = fresh.importProfile(bare, 50);
  assert.ok(got.ok);
  assert.deepEqual(fresh.state.stats.loreSeen, ['lore_relic_thorns', ORIGIN], 'only entries there are, once each');
  assert.deepEqual(got.unlocked.sort(), ['first_chronicle', 'first_ember_echo', 'wreck_logs'].sort(), 'and the trophies the imported lore earns');
});

test('two tabs: lore found in each is pooled, and a reset in one clears both', () => {
  const shared = memory(), a = play({ storage: shared }), b = play({ storage: shared });
  a.step((s, h) => frag(s, h, 'boss:colossus'));
  b.step((s, h) => frag(s, h, 'wreck'));
  b.step((s, h) => frag(s, h, 'drop'));
  const both = createAchievementStore(shared).state.stats;
  assert.deepEqual(both.loreSeen, ['lore_boss_colossus', 'lore_note_1', 'lore_note_2'], 'in reading order, each once');
  assert.equal(both.wreckLore, 2);
  a.step((s, h) => frag(s, h, 'shrine:blood_altar'));
  assert.deepEqual(a.store.state.stats.loreSeen, ['lore_shrine_blood_altar', 'lore_boss_colossus', 'lore_note_1', 'lore_note_2'], 'the first tab\'s write takes in what the second found');
  assert.equal(a.store.state.stats.wreckLore, 2);
  b.store.consumeLore();
  a.store.reset(999999);
  b.step((s, h) => frag(s, h, 'wreck')); // the write that learns of the reset takes the other tab's blank state whole, as it does counts
  assert.deepEqual(b.store.consumeLore(), [], 'a find wiped by a newer reset is not surfaced as a phantom toast');
  for (const st of [b.store.state.stats, createAchievementStore(shared).state.stats]) {
    assert.deepEqual([st.loreSeen, st.wreckLore], [[], 0], 'what was found before the reset does not come back from the other tab');
  }
  b.step((s, h) => frag(s, h, 'map:ruin'));
  assert.deepEqual(createAchievementStore(shared).state.stats.loreSeen, ['lore_map_ruin'], 'what is found after it is kept');

  const shared2 = memory(), t1 = play({ storage: shared2 }), t2 = play({ storage: shared2 });
  t1.store.reset(1000);
  t2.step((s, h) => frag(s, h, 'map:caldera'), { now: 1000005 });
  assert.deepEqual(t2.store.state.stats.loreSeen, ['lore_map_caldera'], 'a post-reset discovery survives the reset merge');
  assert.ok(t2.has('first_chronicle'), 'and stays consistent with first_chronicle');
  assert.deepEqual(t2.store.consumeLore().map((e) => e.id), ['lore_map_caldera']);
});

test('an old 64-trophy save is read whole: its unlocks kept, the lore starting at nothing, Emberlord now asking 123', () => {
  const lored = new Set([...LORE_TROPHIES, 'whispers_in_fog', 'cinder_ledger', 'first_ember_echo']);
  const old64 = ACHIEVEMENTS.map((a) => a.id).filter((id) => !lored.has(id) && !id.startsWith('campaign_') && !THAW_32.includes(id) && !['win_loom', 'win_vesper', 'win_kestrel'].includes(id));
  assert.equal(old64.length, 64);
  const others = old64.filter((id) => id !== 'emberlord');
  const save = { unlocked: unlockedAt(others), progress: { emberlord: 63 }, stats: { kills: 900, eclipsesSeen: [...ECLIPSE_IDS] }, title: 'grand_emberlord', resetAt: 0 };
  const store = createAchievementStore(memory(save)), d = store.state;
  assert.deepEqual(Object.keys(d.unlocked).sort(), [...others].sort());
  assert.deepEqual([d.stats.loreSeen, d.stats.wreckLore], [[], 0]);
  assert.equal(d.progress.emberlord, 63, 'within the new target');
  assert.equal(store.snapshot().titleId, 'flame_architect', 'the old top title asked 64 trophies; it now asks 92');
  const first = createAchievementStore(memory(save)).observe(null, createGame(1), 0).map((a) => a.id);
  assert.deepEqual(first, ['shroud_fall_survivor', 'king_tide_survivor'], 'Eclipses this player survived before their trophies existed');
  const p = play({ storage: memory({ ...save, stats: { kills: 900 } }) });
  assert.deepEqual(p.step((s, h) => frag(s, h, 'wreck')), ['first_chronicle'], 'the old save plays on');
  assert.ok(!p.has('emberlord'), 'Emberlord waits on the Chronicles too');
  assert.equal(p.store.snapshot().titleName, 'Chronicler', 'the 64th trophy');

  const whole = createAchievementStore(memory({ ...save, unlocked: unlockedAt(old64) }));
  assert.equal(whole.snapshot().unlockedCount, 64, 'every one of the 64 kept, an Emberlord earned under the old rule included');
  assert.equal(whole.snapshot().titleId, 'chronicler');
  assert.deepEqual(whole.state.stats.loreSeen, []);
});

// ---------------------------------------------------------------- the Long Thaw

/** What a change unlocked of the Long Thaw's own trophies. */
const thaw = (ids) => ids.filter((id) => THAW_32.includes(id));
const shrine = (kind) => (s) => (s.shrine = { kind, x: 0, y: 0, team: -1, prog: 0 });
const activated = (team) => (s) => { s.shrine = null; fx(s, 'shrine', { x: 0, y: 0 }, team, 75); };
const lose = (p) => p.step((s) => Object.assign(s, { phase: 'over', winner: 1 }));

test('Three of a Kind: the third Relic of an archetype, picked while we play', () => {
  const p = play();
  assert.deepEqual(thaw(p.step((s, h) => (h.relics = ['vampiric', 'capacitor']))), [], 'two');
  assert.deepEqual(thaw(p.step((s, h) => (h.relics = [...h.relics, 'swiftstep']))), [], 'a third of another kind');
  assert.deepEqual(thaw(p.step((s, h) => (h.relics = [...h.relics, 'cryo_core']))), ['trio_resonance']);
  assert.ok(seen(p).includes('lore_thaw_graft'));
  const seat = play({ setup: (g, h) => (h.relics = ['vampiric', 'capacitor', 'cryo_core']) });
  assert.deepEqual(thaw(seat.step((s, h) => (h.relics = [...h.relics, 'swiftstep']))), [], 'one a bot left in the seat is not ours');
  const locked = play({ setup: (g) => (g.campaign = { missionId: 'c07_colossus', canonLock: true }) });
  assert.deepEqual(thaw(locked.step((s, h) => (h.relics = ['vampiric', 'capacitor', 'overcharge', 'cryo_core']))), [], 'a Book I mission has no Resonances');
});

test('Eighty-Six Names and Nobody Under It: that Tyrant falls, and we see the dawn', () => {
  for (const [type, id] of [['chorus', 'chorus_bane'], ['hollow_star', 'hollow_star_bane']]) {
    const night = (fell, held = true) => {
      const p = play();
      p.night(5);
      p.step((s) => s.enemies.push({ id: 9000, type, x: 900, y: 900, hp: 1, max: 1 }));
      if (fell) assert.deepEqual(thaw(p.step((s) => { s.enemies = []; fx(s, 'pop', { x: 900, y: 900 }, -1, ENEMIES[type].r * 2); })), [], 'not until dawn');
      if (!held) p.step((s, h, T) => (T.alive = false));
      return thaw(p.dawn());
    };
    assert.deepEqual(night(true), [id]);
    assert.deepEqual(night(false), [], `${type} was there and did not fall`);
    assert.deepEqual(night(true, false), [], 'our Ember fell first');
  }
});

test('Green Thumb, Barge Ahoy and Bloom in Winter: our team at the Thaw\'s two shrines', () => {
  const at = (map) => play({ setup: (g) => (g.map = map) }), p = at('ruin');
  p.step(shrine('root_shrine'));
  assert.deepEqual(thaw(p.step(activated(1))), [], 'a rival woke it');
  p.step(shrine('blood_altar'));
  assert.deepEqual(thaw(p.step(activated(p.team))), [], 'another shrine');
  p.step(shrine('root_shrine'));
  assert.deepEqual(thaw(p.step(activated(p.team))), ['pear_keeper'], 'no winter on the Ruin');
  p.step(shrine('barge_beacon'));
  assert.deepEqual(thaw(p.step(activated(p.team))), ['beacon_keeper']);
  const snow = at('glacier');
  snow.step(shrine('barge_beacon'));
  assert.deepEqual(thaw(snow.step(activated(snow.team))), ['beacon_keeper'], 'nothing blooms from a beacon');
  snow.step(shrine('root_shrine'));
  assert.deepEqual(thaw(snow.step(activated(snow.team))), ['pear_keeper', 'bloom_in_winter']);
});

test('Falling Sky and High-Water Mark: that Eclipse survived', () => {
  for (const [eclipse, id] of [['shroud_fall', 'shroud_fall_survivor'], ['tide_surge', 'king_tide_survivor']]) {
    const p = play();
    p.night(3, 'blood_moon');
    assert.deepEqual(thaw(p.dawn()), []);
    p.night(4, eclipse);
    assert.deepEqual(thaw(p.dawn()), [id]);
    const lost = play();
    lost.night(4, eclipse);
    lost.step((s, h, T) => (T.alive = false));
    assert.deepEqual(thaw(lost.dawn()), []);
  }
});

test('Haul Away and Made Fast: a March won, and an Anchor our own team opens', () => {
  const at = () => play({ setup: (g) => (g.march = { x: 0, y: 0, hp: 1, max: 1 }) }), p = at();
  assert.deepEqual(thaw(p.step((s) => fx(s, 'anchor', { x: 0, y: 0 }, 1))), [], 'a rival\'s Anchor');
  assert.deepEqual(thaw(p.step((s) => fx(s, 'anchor', { x: 0, y: 0 }, p.team))), ['march_anchor']);
  assert.ok(seen(p).includes('lore_thaw_sun_cradle'));
  assert.deepEqual(thaw(p.win()), ['march_victor']);
  assert.deepEqual(thaw(lose(at())), []);
  assert.deepEqual(thaw(play().win()), [], 'not without a Cradle');
});

test('Low Water, All Hands and Down the Crack: a win on each of the Thaw\'s maps', () => {
  for (const [map, id] of [['marches', 'marches_victor'], ['barge', 'barge_victor'], ['hearthvein', 'rift_victor']]) {
    const at = () => play({ setup: (g) => (g.map = map) });
    assert.deepEqual(thaw(at().win()), [id]);
    assert.deepEqual(thaw(lose(at())), []);
  }
});

test('Lightning Rod, Carried Light and Scrap Iron: our own order for each of the Thaw\'s structures', () => {
  const p = play();
  for (const [k, [type, id]] of [['arc_beacon', 'arc_beacon_built'], ['lamp', 'lamp_lit'], ['press', 'press_built']].entries()) {
    assert.deepEqual(p.step((s) => addStruct(s, type, p.team, 40 + k, 30)), [], 'a teammate\'s');
    assert.equal(seen(p).includes('lore_thaw_hearth_lamp'), type === 'press', 'a teammate\'s Lamp opens no page');
    assert.deepEqual(thaw(p.step((s) => addStruct(s, type, p.team, 40 + k, 32), ordered(type, 40 + k, 32))), [id]);
  }
  assert.ok(seen(p).includes('lore_thaw_hearth_lamp'));
});

test('the Expedition four: a stage cleared, a run finished, two Vows, and the week\'s own', () => {
  const stage = (n, { vows = [], weekly, won = true } = {}) => {
    const p = play({ citadel: true, setup: (g) => (g.expedition = { stage: n, tyrant: 'colossus', blessings: [], vows, last: (n + 1) * 3 }) });
    const got = p.step((s) => Object.assign(s, { phase: 'over', winner: won ? 0 : -1 }), { weekly });
    assert.equal(seen(p).includes('lore_thaw_lockers'), won);
    assert.ok(!got.includes('win_anvil'), 'a stage is no match won');
    return thaw(got);
  };
  assert.deepEqual(stage(0), ['expedition_waystation']);
  assert.deepEqual(stage(0, { won: false }), []);
  assert.deepEqual(stage(1, { vows: ['ash', 'bare'], weekly: true }), ['expedition_waystation'], 'not finished yet');
  assert.deepEqual(stage(2, { vows: ['ash'] }), ['expedition_complete'], 'one Vow is not two');
  assert.deepEqual(stage(2, { vows: ['ash', 'bare'] }), ['expedition_complete', 'expedition_vowed']);
  assert.deepEqual(stage(2, { weekly: true }), ['expedition_complete', 'expedition_weekly']);
  assert.deepEqual(stage(2, { vows: ['ash', 'bare'], weekly: true, won: false }), []);
});

test('Called It: a win in a match that began with a draft', () => {
  const run = (drafted, wave = 0) => { // drafted: the server's word on this match
    const store = createAchievementStore(memory()), g = Object.assign(createGame(1), { wave }), night = Object.assign(structuredClone(g), { t: 1, phase: 'night', wave: wave + 1 });
    store.observe(null, g, 0, { drafted });
    store.observe(g, night, 0, { drafted });
    return thaw(store.observe(night, Object.assign(structuredClone(night), { t: 2, phase: 'over', winner: 0 }), 0, { drafted }).map((a) => a.id));
  };
  assert.deepEqual(run(true), ['draft_victor']);
  assert.deepEqual(run(false), []);
  assert.deepEqual(run(true, 3), [], 'not there on the first day');
  const back = (seed) => { // the line drops on the way
    const store = createAchievementStore(memory()), g = createGame(1);
    store.observe(null, g, 0, { drafted: true });
    store.resetRun();
    const later = Object.assign(structuredClone(g), { t: 300, wave: 4, mapSeed: seed ?? g.mapSeed });
    store.observe(null, later, 0, { drafted: true });
    return thaw(store.observe(later, Object.assign(structuredClone(later), { t: 301, phase: 'over', winner: 0 }), 0, { drafted: true }).map((a) => a.id));
  };
  assert.deepEqual(back(), ['draft_victor'], 'the same match, come back to');
  assert.deepEqual(back(77), [], 'another match');
});

test('The Fourth Call: Level blown by this player, and the mission won, checkpoints and all', () => {
  const mission = (seed = 7) => play({ seed, setup: (g) => (g.campaign = { missionId: 'c12_citadel' }) });
  const p = mission();
  assert.deepEqual(thaw(p.step(blow, { level: true })), [], 'not until the win');
  assert.deepEqual(thaw(p.win()), ['level_call']);
  assert.deepEqual(thaw(mission().win()), [], 'nobody blew it');
  const lost = mission();
  lost.step(blow, { level: true });
  assert.deepEqual(thaw(lose(lost)), []);
  const again = mission();
  again.step((s) => Object.assign(s, { t: 90 }));
  again.step(blow, { level: true });
  again.step((s) => Object.assign(s, { t: 40 }));
  assert.deepEqual(thaw(again.win()), ['level_call'], 'the match went back to its checkpoint, and the call still counts');
  const store = createAchievementStore(memory());
  for (const [seed, level, want] of [[7, true, []], [8, false, []]]) { // blown in one mission, won in the next
    const g = Object.assign(createGame(seed), { campaign: { missionId: 'c12_citadel' } });
    store.observe(null, g, 0, { level });
    if (seed === 8) assert.deepEqual(thaw(store.observe(g, Object.assign(structuredClone(g), { t: 1, phase: 'over', winner: 0 }), 0).map((a) => a.id)), want);
  }
});

test('Five Golds and Silence the Choir: Gold in different official challenges, and in Chorus Choir', () => {
  const storage = memory(), store = createAchievementStore(storage), five = sim.SCENARIO_IDS.filter((id) => id !== 'chorus_choir').slice(0, 5);
  const gold = (golds, medal = 'gold') => thaw(store.recordExternal('scenario_medal', { medal, golds, now: 5 }));
  for (let k = 0; k < 6; k++) assert.deepEqual(gold([five[0]]), [], 'the same challenge again is one');
  assert.equal(store.snapshot().progress.gold_quintet, 1);
  assert.deepEqual(gold(['forge', 'nope', ...five.slice(0, 4)]), [], 'a made challenge is no official one');
  assert.deepEqual(gold(five), ['gold_quintet']);
  assert.deepEqual(gold(five, 'silver'), []);
  assert.deepEqual(gold(['chorus_choir']), ['silence_the_choir']);
  assert.equal(createAchievementStore(storage).state.stats.goldScenarios.length, 6, 'kept');
  const [a, b] = [createAchievementStore(memory()), createAchievementStore(memory())];
  a.recordExternal('scenario_medal', { medal: 'gold', golds: five.slice(0, 3) });
  b.recordExternal('scenario_medal', { medal: 'gold', golds: five.slice(2) });
  assert.deepEqual(thaw(a.importProfile(b.exportProfile()).unlocked), ['gold_quintet'], 'two browsers\' Golds are pooled');
});

test('Packed Kit: a loadout saved', () => {
  const store = createAchievementStore(memory());
  assert.deepEqual(store.recordExternal('blueprint_stamp', { now: 5 }), ['blueprint_architect'], 'a Blueprint is no loadout');
  assert.deepEqual(store.recordExternal('loadout_save', { now: 5 }), ['loadout_packed']);
  assert.deepEqual(store.recordExternal('loadout_save', { now: 6 }), []);
});

test('Twentieth Night: Night 20 of Endless reached while we play', () => {
  const at = (wave, more = {}) => play({ endless: true, storage: memory({ unlocked: unlockedAt(['night_owl', 'eternal_flame']) }), ...more, setup: (g) => Object.assign(g, { wave }, more.state) });
  const p = at(18);
  assert.deepEqual(thaw(p.night(19)), []);
  assert.deepEqual(thaw(p.night(20)), ['endless_twenty']);
  const late = at(20);
  assert.deepEqual(thaw(late.night(21)), [], 'joined on Night 20');
  assert.equal(late.progress('endless_twenty'), 19);
  assert.deepEqual(thaw(at(19, { endless: false }).night(20)), []);
  assert.deepEqual(thaw(at(19, { state: { campaign: { missionId: 'c12_citadel' } } }).night(20)), []);
});

test('Ninety-Fourth Hand: the last of the team on their feet, until dawn', () => {
  const down = (s, h) => { for (const o of s.heroes) if (o.team === h.team && o !== h) o.alive = false; };
  const p = play();
  p.night(3);
  p.step(down);
  assert.deepEqual(thaw(p.step((s, h) => { for (const o of s.heroes) o.alive = true; })), [], 'the others are back, and the night is not over');
  assert.deepEqual(thaw(p.dawn()), ['ninety_fourth_hand']);
  for (const winner of [0, -1]) { // an Expedition's stage is over at its last dawn
    const stage = play({ citadel: true, setup: (g) => Object.assign(g, { timer: 0, expedition: { stage: 0, tyrant: 'chorus', blessings: [], vows: [], last: 3 } }) });
    stage.night(3);
    stage.step(down);
    assert.equal(stage.step((s) => Object.assign(s, { phase: 'over', winner, timer: winner ? 0 : 40 })).includes('ninety_fourth_hand'), winner === 0);
  }
  const benched = play();
  benched.step((s, h) => { for (const o of s.heroes) if (o.team === h.team && o !== h) Object.assign(o, { alive: false, out: true }); });
  benched.night(3);
  assert.deepEqual(thaw(benched.dawn()), [], 'nobody fell: the others were never there (Last Medic)');
  const fell = play();
  fell.night(3);
  fell.step(down);
  fell.step((s, h) => (h.alive = false));
  fell.step((s) => { for (const o of s.heroes) o.alive = true; });
  assert.deepEqual(thaw(fell.dawn()), [], 'we went down after them');
  const one = play();
  one.night(3);
  one.step((s, h) => { down(s, h); s.heroes[1].alive = true; });
  assert.deepEqual(thaw(one.dawn()), [], 'one other was still up');
  const day = play();
  day.step(down);
  day.step((s) => { for (const o of s.heroes) o.alive = true; });
  day.night(3);
  assert.deepEqual(thaw(day.dawn()), [], 'by day it is nothing');
});

test('The Thaw Vigil: a match won opens it, a lost one or a mission does not', () => {
  const has = (p) => seen(p).includes('lore_thaw_vigil');
  const p = play(), lost = play(), story = play({ setup: (g) => (g.campaign = { missionId: 'c12_citadel' }) });
  p.win(); lose(lost); story.win();
  assert.deepEqual([p, lost, story].map(has), [true, false, false]);
});

test('a player\'s own challenge and the sandbox give no trophy and no page, whatever is done in them', () => {
  for (const kind of [{ scenario: 'forge' }, { sandbox: true }]) {
    const p = play({ endless: true, setup: (g) => Object.assign(g, kind, { wave: 19, map: 'barge' }) });
    assert.deepEqual([p.step((s, h) => (h.stats.kills += 300)), p.night(20), p.dawn(), p.win(), seen(p)], [[], [], [], [], []]);
  }
});

test('an old 92-trophy save keeps all it had: Emberlord, its title and the meaning of the old campaign four', () => {
  const old = ACHIEVEMENTS.map((a) => a.id).filter((id) => !THAW_32.includes(id));
  assert.equal(old.length, 92);
  const save = { unlocked: unlockedAt(old), stats: { kills: 900, scenarioGolds: 7, newStructs: ['mortar'] }, title: 'grand_emberlord', resetAt: 0 };
  const whole = createAchievementStore(memory(save));
  assert.deepEqual(Object.keys(whole.state.unlocked).sort(), [...old].sort());
  assert.deepEqual([whole.state.stats.goldScenarios, whole.state.stats.loadoutsSaved], [[], 0]);
  assert.deepEqual([whole.snapshot().titleId, whole.snapshot().unlockedCount], ['grand_emberlord', 92]);
  assert.deepEqual(whole.recordExternal('scenario_medal', { medal: 'gold', golds: ['boss_rush'] }), [], 'seven old Golds may all be one challenge');
  const fresh = createAchievementStore(memory());
  assert.equal(fresh.importProfile(encodeProfile({ achievements: { unlocked: save.unlocked, stats: save.stats, progress: {} } })).unlocked.length, 92);
  const book1 = createAchievementStore(memory());
  book1.recordExternal('campaign_progress', { missions: CAMPAIGN_ACTS.filter((a) => a.book === 1 && a.id !== 'tales').flatMap((a) => a.missions), records: RECORD_IDS.slice(0, 12), ironVow: ['c12_citadel'] });
  for (const id of ['campaign_complete', 'campaign_records', 'campaign_iron_vow']) assert.ok(book1.state.unlocked[id], `${id} still asks for Book I alone`);
  assert.deepEqual(thaw(Object.keys(book1.state.unlocked)), []);
});

// ---------------------------------------------------------------- the trophy audit: shared storage, dropped lines and whose work it was

test('two tabs: kills and builds of both add up, once each, and an import still keeps the higher count', () => {
  const shared = memory(), a = play({ storage: shared }), b = play({ storage: shared, slot: 1 });
  for (let k = 0; k < 3; k++) for (const p of [a, b]) p.step((s, h) => h.stats.kills++);
  for (const p of [a, b, a, b]) p.step((s, h) => h.stats.heal++); // writes that bring no kills
  assert.equal(createAchievementStore(shared).state.stats.kills, 6);
  a.store.importProfile(a.store.exportProfile());
  b.step((s, h) => h.stats.kills++);
  assert.equal(createAchievementStore(shared).state.stats.kills, 7, 'our own profile back in adds nothing');
});

test('two tabs: a tab whose write was lost or overwritten puts its counts back, never lower and never twice', () => {
  const shared = memory(), a = play({ storage: shared });
  a.step((s, h) => h.stats.kills++);
  const old = shared.getItem(KEY), write = shared.setItem;
  a.step((s, h) => (h.stats.kills += 2));
  write(KEY, old); // another tab wrote over it in the same moment
  a.step((s, h) => h.stats.kills++);
  assert.equal(createAchievementStore(shared).state.stats.kills, 4);
  shared.setItem = () => { throw new Error('full'); };
  a.step((s, h) => h.stats.kills++);
  a.step((s, h) => h.stats.kills++);
  assert.equal(a.store.state.stats.kills, 6, 'kept in the tab while storage is full');
  shared.setItem = write;
  a.step((s, h) => h.stats.kills++);
  assert.equal(createAchievementStore(shared).state.stats.kills, 7);
});

test('two tabs: the title chosen last stays when the other tab saves', () => {
  const shared = memory({ unlocked: unlockedAt(['first_blood']) }), a = play({ storage: shared }), b = createAchievementStore(shared);
  a.store.selectTitle('kindled');
  b.selectTitle('spark');
  a.step((s, h) => h.stats.kills++);
  assert.equal(createAchievementStore(shared).snapshot().titleId, 'spark');
  assert.equal(a.store.snapshot().titleId, 'spark');
});

/** The real sim from the dusk of `wave` in `g`, seen from hero 0 a tick at a time. during(g) runs once the night is under way, and the field is then cleared. */
function lastNight(g, wave, during = () => {}) {
  const store = createAchievementStore(memory());
  g.wave = wave - 1;
  let prev = structuredClone(g);
  store.observe(null, prev, 0);
  const see = () => { store.observe(prev, g, 0); prev = structuredClone(g); };
  sim.startNight(g);
  see();
  during(g);
  see();
  if (g.phase === 'night') g.spawn = g.enemies = [];
  sim.step(g, []);
  see();
  return { g, has: (id) => id in store.snapshot().unlocked, seen: store.state.stats };
}

test('a match that ends on its last dawn: a drawn March and Hollow Eclipse count the night, an end at night does not', () => {
  const march = () => createGame(5, { march: true, stake: 3 });
  const drawn = lastNight(march(), 8);
  assert.deepEqual([drawn.g.phase, drawn.g.winner], ['over', -1]);
  assert.ok(drawn.has('untouchable') && drawn.seen.eclipsesSeen.length === 1);

  const cut = lastNight(march(), 8, (g) => { for (const T of g.teams.slice(1)) T.ember.hp = 0; Object.assign(g, { phase: 'over', winner: 0 }); });
  assert.ok(!cut.has('untouchable') && cut.seen.eclipsesSeen.length === 0, 'over with the night still on');

  const star = lastNight(createGame(3, { scenario: 'hollow_eclipse' }), 8, (g) => {
    g.enemies = [{ ...g.enemies[0], id: g.nextId++, type: 'hollow_star', x: 900, y: 900 }];
  });
  assert.equal(star.g.phase, 'over');
  assert.ok(star.has('untouchable') && star.seen.bossesSeen.includes('hollow_star') && star.seen.eclipsesSeen.length === 1);
});

test('the end of a match is written at once, though it unlocks nothing', () => {
  const p = play({ storage: memory({ unlocked: unlockedAt(ACHIEVEMENTS.map((a) => a.id)), stats: { loreSeen: LORE_IDS } }) }), g = createGame(1);
  p.store.observe(null, g, 0, { now: 1e6 });
  const shot = Object.assign(structuredClone(g), { t: 1 });
  shot.heroes[0].stats.kills = 1;
  p.store.observe(g, shot, 0, { now: 1e6 + 10 }); // written: the last save is now
  const end = Object.assign(structuredClone(shot), { t: 2, phase: 'over', winner: 1 });
  end.heroes[0].stats.kills = 2;
  p.store.observe(shot, end, 0, { now: 1e6 + 20 });
  const { stats } = createAchievementStore(p.storage).state;
  assert.deepEqual([stats.kills, stats.mapsSeen], [2, [g.map]]);
});

test('two teammates order the same piece on the same cell: only the one who got it built is credited', () => {
  const g = createGame(1), stores = [0, 1].map(() => createAchievementStore(memory()));
  const [a, b] = g.heroes, order = { type: 'jumppad', cx: Math.floor(a.x / sim.CELL) + 2, cy: Math.floor(a.y / sim.CELL) + 2 };
  Object.assign(b, { x: a.x, y: a.y });
  g.teams[0].scrap = 500;
  const see = () => {
    const prev = structuredClone(g);
    sim.step(g, [{ build: order }, { build: order }]);
    stores.forEach((s, slot) => s.observe(prev, g, slot));
  };
  see();
  assert.equal(g.structs.length, 1);
  assert.deepEqual(stores.map((s) => s.state.stats.built), [1, 0]);
  assert.equal(JSON.parse(sim.snapshot(g)).structs[0].by, 0, 'and the client is told whose it is');
});

test('Heart of the Arena: a whole Core taken in the same look as the dusk counts, a half-paid one does not', () => {
  const at = (coreBuff) => play().step((s, h, T) => { Object.assign(s, { phase: 'night', wave: 1 }); T.coreBuff = coreBuff; fx(s, 'capture', h, 0, 135); });
  assert.deepEqual([at(1).includes('core_claimer'), at(0).includes('core_claimer')], [true, false]);
});

test('Colossus Bane: a mini-Colossus that walked away from where we last saw it is still no Boss', () => {
  const g = Object.assign(createGame(1), { phase: 'night', wave: 2, spawn: [] }), store = createAchievementStore(memory());
  const e = sim.spawnEnemy(g, 'colossus', 0, 900, 900);
  Object.assign(e, { mini: true, hp: 1 });
  const prev = structuredClone(g);
  Object.assign(e, { x: 1000, y: 900 });
  g.shots.push({ id: g.nextId++, x: 1000, y: 900, vx: 1, vy: 0, ttl: 1, dmg: 999, team: 0, owner: 0 });
  sim.step(g, []);
  store.observe(prev, g, 0);
  assert.ok(g.fx.some((f) => f.kind === 'pop' && f.tag === 'mini'));
  const day = Object.assign(structuredClone(g), { phase: 'day', t: g.t + 1 });
  assert.ok(!store.observe(g, day, 0).some((a) => a.id === 'colossus_bane'));
});

test('Gem Hunter: a gem a teammate beside us takes in the real match is theirs', () => {
  const take = (slot, kind) => {
    const g = createGame(1), store = createAchievementStore(memory()), [me, mate] = g.heroes;
    Object.assign(me, { x: 1200, y: 1200 });
    Object.assign(mate, { x: 1250, y: 1200 });
    const h = g.heroes[slot];
    g.pickups = [{ id: g.nextId++, kind, x: h.x + (slot ? 5 : -5), y: h.y, ttl: 9 }];
    const prev = structuredClone(g);
    sim.step(g, []);
    assert.equal(g.pickups.length, 0, 'it was taken');
    store.observe(prev, g, 0);
    return store.state.stats.powerups;
  };
  for (const kind of ['rush', 'goldrush', 'unity']) assert.deepEqual([take(0, kind), take(1, kind)], [1, 0], kind);
});

test('a Citadel that is also endless, as No-Wall Bastion is, gives Citadel Bastion and no Endless trophy', () => {
  const got = play({ citadel: true, endless: true }).night(20);
  assert.ok(got.includes('citadel_defender'));
  for (const id of ['night_owl', 'eternal_flame', 'endless_twenty']) assert.ok(!got.includes(id), id);
});

test('Junkyard Scavenger: the Salvage Cache card is no scavenging', () => {
  const g = createGame(1), store = createAchievementStore(memory());
  g.heroes[0].draft = { mastery: true, choices: ['scrap', 'mend_ember'] };
  const prev = structuredClone(g);
  sim.step(g, [{ pick: 0 }]);
  assert.equal(g.heroes[0].stats.scrap, 45, 'the card paid');
  store.observe(prev, g, 0);
  assert.equal(store.state.stats.scrap, 0);
});

test('importProfile: the maps, Eclipses and Bosses of two browsers settle at once, and only what neither had is `earned`', () => {
  const half = (from, to) => ({ mapsSeen: MAP_IDS.slice(from, to), eclipsesSeen: ECLIPSE_IDS.slice(from, to), bossesSeen: BOSS_IDS.slice(from, to) });
  const store = createAchievementStore(memory({ unlocked: unlockedAt(['eclipse_survivor', 'boss_trinity', 'shroud_fall_survivor', 'king_tide_survivor']), stats: half(0, 4) }));
  const res = store.importProfile(encodeProfile({ achievements: { unlocked: { first_blood: 1 }, stats: half(4) } }));
  assert.deepEqual(res.earned.sort(), ['boss_pentad', 'eclipse_master', 'map_explorer']);
  assert.ok(res.unlocked.includes('first_blood'));
});

test('a night that falls while our line is down still counts on our return, and never for a newcomer', () => {
  const look = (wave, t) => Object.assign(createGame(1), { endless: true, stake: 1, phase: 'night', wave, t });
  const back = (first, second, slot = 0) => {
    const store = createAchievementStore(memory());
    store.observe(null, look(9, 500), 0, { match: first });
    store.resetRun(); // a new connection starts in the open match, which may not be running
    return store.observe(null, look(10, 530), slot, { match: second }).map((a) => a.id);
  };
  assert.deepEqual(back('m1', 'm1'), ['first_chronicle', 'night_owl', 'stake_climber', 'first_ember_echo']);
  assert.deepEqual(back('m1', 'm2'), [], 'another match');
  assert.deepEqual(back('m1', 'm1', 1), [], 'another seat');
  const reset = createAchievementStore(memory());
  reset.observe(null, look(9, 500), 0);
  reset.reset();
  assert.deepEqual(reset.observe(null, look(10, 530), 0), [], 'a reset forgets the seat too');
});

test('a win is ours only from a seat held since day 1 or through a dusk, and a dropped line or a reload does not lose it', () => {
  const look = (wave, t, more = {}) => Object.assign(createGame(1, { map: 'ruin' }), { stake: 5, phase: 'night', wave, t, ...more });
  const meta = { match: 'm1', drafted: true }, WIN = ['win_anvil', 'ruin_tactician', 'stake_climber', 'unscathed_ember'];
  const won = (store, slot = 0, more = {}) => store.observe(look(5, 700, more), look(5, 701, { ...more, phase: 'over', winner: 0 }), slot, meta).map((a) => a.id);
  const wins = (ids) => WIN.filter((id) => ids.includes(id));

  const late = createAchievementStore(memory());
  late.observe(null, look(5, 699), 0, meta);
  assert.deepEqual(wins(won(late)), [], 'a seat taken in the last night');
  assert.equal(late.state.stats.maxStakeCleared, 0, 'nor is the Stake cleared');

  const dusk = createAchievementStore(memory());
  dusk.observe(null, look(4, 600, { phase: 'day' }), 0, meta);
  assert.deepEqual(wins(won(dusk)), WIN, 'the last night fell while we sat there');

  const two = (g) => Object.assign(g.teams[2], { alive: false }) && g, storage = memory();
  const first = createAchievementStore(storage);
  first.observe(null, two(look(0, 1, { phase: 'day' })), 0, meta);
  first.observe(two(look(0, 1, { phase: 'day' })), two(look(0, 2, { phase: 'day' })), 0, { ...meta, pinged: true });
  first.resetRun(); // the line drops
  first.observe(null, look(5, 690), 0, meta);
  const page = createAchievementStore(storage); // and then the page is loaded again
  page.observe(null, look(5, 699), 0, meta);
  const got = won(page);
  assert.deepEqual(wins(got), WIN);
  for (const id of ['duel_champion', 'draft_victor', 'squad_commander']) assert.ok(got.includes(id), `${id} is kept too`);

  const other = createAchievementStore(storage);
  other.observe(null, look(5, 699), 1, meta);
  assert.deepEqual(won(other, 1).filter((id) => id.startsWith('win_')), [], 'another seat is a newcomer\'s');
  page.reset();
  const after = createAchievementStore(storage);
  after.observe(null, look(5, 699), 0, meta);
  assert.deepEqual(wins(won(after)), [], 'a reset forgets the seat');
  storage.setItem('emberhold-seats-v1', '[null,["m1 0"],7]');
  assert.doesNotThrow(() => createAchievementStore(storage), 'a broken record is dropped');

  const blitz = createAchievementStore(memory());
  blitz.observe(null, look(5, 0.1, { scenario: 'core_blitz' }), 0, meta);
  assert.ok(won(blitz, 0, { scenario: 'core_blitz' }).includes('win_anvil'), 'a Challenge may open past day 1, and its player is there from the start');
});

test('a stage of an Expedition joined as it is cleared is not ours', () => {
  const look = (t, more) => Object.assign(createGame(1), { citadel: true, phase: 'night', wave: 9, t, expedition: { stage: 2, tyrant: 'colossus', blessings: [], vows: [], last: 9 }, ...more });
  const store = createAchievementStore(memory());
  store.observe(null, look(300), 0);
  assert.ok(!store.observe(look(300), look(301, { phase: 'over', winner: 0 }), 0).some((a) => a.id === 'expedition_complete'));
});

/** A store with Web Locks, as in a browser: run() lets each waiting save have its turn. */
function locked(t, storage) {
  const waiting = [], was = ['localStorage', 'navigator'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: { locks: { request: (_, f) => (waiting.push(f), Promise.resolve()) } }, configurable: true });
  t.after(() => was.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k])));
  return { run: () => waiting.splice(0).forEach((f) => f()) };
}

test('two tabs that import the same profile, before either has saved, come to its counts and no more', (t) => {
  const storage = memory({ stats: { blueprintStamps: 2 } }), from = createAchievementStore(memory({ stats: { blueprintStamps: 5 } })).exportProfile();
  const { run } = locked(t, storage), a = createAchievementStore(), b = createAchievementStore();
  a.importProfile(from);
  b.importProfile(from);
  b.recordExternal('blueprint_stamp');
  assert.equal(a.state.stats.blueprintStamps, 5);
  run();
  assert.equal(createAchievementStore(storage).state.stats.blueprintStamps, 6, 'and the one stamped since');
});

test('a profile exported before its counts were saved does not bring them back to be added again', () => {
  const storage = memory(), a = play({ storage }), b = createAchievementStore(storage);
  a.step((s, h) => (h.stats.kills = 1));
  a.step((s, h) => (h.stats.kills = 11), { now: 5001 }); // within two seconds of the last save
  b.importProfile(a.store.exportProfile());
  a.step((s, h) => (h.stats.kills = 21));
  assert.equal(createAchievementStore(storage).state.stats.kills, 21);
});

test('a count that two tabs bring to its target together opens the trophy, and the page is told', () => {
  const storage = memory(), told = [], [a, b] = [0, 1].map(() => createAchievementStore(storage, (list) => told.push(...list.map((x) => x.id))));
  for (const store of [a, b]) {
    const g = createGame(1), next = structuredClone(g);
    next.t = 1;
    next.heroes[0].stats.kills = 125;
    store.observe(g, next, 0);
  }
  assert.deepEqual(told, ['veteran_slayer']);
  const kept = createAchievementStore(storage).snapshot();
  assert.ok(kept.unlocked.veteran_slayer && b.snapshot().unlocked.veteran_slayer);
  assert.equal(kept.progress.veteran_slayer, 250);
});

test('what was done in this match goes on after a dropped line or a reload, and not after leaving the seat', () => {
  const meta = { match: 'm1', pinged: false }, sprint = (s) => fx(s, 'sprint', s.heroes[0], 0, 30, 0);
  const rest = (how) => {
    const storage = memory();
    let store = createAchievementStore(storage), g = createGame(1);
    Object.assign(g.teams[2], { alive: false }); // a Duel
    const step = (change, more) => {
      const prev = structuredClone(g);
      Object.assign(g, { t: g.t + 3 });
      change(g, g.heroes[0]);
      return store.observe(prev, g, 0, { ...meta, now: 1000 * g.t, ...more }).map((a) => a.id);
    };
    store.observe(null, g, 0, meta);
    for (let i = 0; i < 4; i++) step(sprint);
    step((s, h) => { frag(s, h, 'wreck'); frag(s, h, 'wreck'); });
    step(blow, { level: true });
    if (how === 'reload') store = createAchievementStore(storage);
    if (how === 'left') store.leaveSeat('m1', 0);
    store.resetRun();
    store.observe(null, g, 0, meta);
    const run = step((s) => { sprint(s); s.phase = 'night'; s.wave = 1; });
    step((s, h) => frag(s, h, 'wreck'));
    const got = [...run, ...step((s) => Object.assign(s, { phase: 'day' })), ...step((s) => Object.assign(s, { phase: 'over', winner: 0 }))];
    return ['sprint_runner', 'field_expedition', 'duel_champion'].filter((id) => got.includes(id));
  };
  assert.deepEqual(rest('drop'), ['sprint_runner', 'field_expedition', 'duel_champion']);
  assert.deepEqual(rest('reload'), ['sprint_runner', 'field_expedition', 'duel_champion']);
  assert.deepEqual(rest('left'), ['duel_champion'], 'a newcomer, here on the first day');

  const storage = memory(), look = (t, more) => Object.assign(createGame(1), { t, campaign: {}, ...more });
  createAchievementStore(storage).observe(null, look(5, { campaign: { levelBy: 0 } }), 0, { ...meta, level: true });
  assert.ok(createAchievementStore(storage).observe(null, look(50, { phase: 'over', winner: 0 }), 0, meta).some((a) => a.id === 'level_call'), 'the Level horn, then a reload, and the mission won meanwhile');
});

test('a seat left on purpose and taken again later: the nights between were the bot\'s', () => {
  const storage = memory(), look = (wave, t) => Object.assign(createGame(1), { endless: true, stake: 2, phase: 'night', wave, t }), meta = { match: 'm1' };
  const store = createAchievementStore(storage);
  store.observe(null, look(0, 1), 0, meta);
  store.leaveSeat('m1', 0);
  for (const s of [store, createAchievementStore(storage)]) assert.deepEqual(s.observe(null, look(20, 900), 0, meta), []);
  assert.equal(store.state.stats.maxStakeCleared, 0);
});

test('a match won while our line was down is won, once, and only from a seat that was ours', () => {
  const look = (phase, t, more) => Object.assign(createGame(1, { map: 'ruin' }), { wave: 5, t, phase, winner: phase === 'over' ? 0 : null, ...more }), meta = { match: 'm1' };
  const storage = memory(), ids = (list) => list.map((a) => a.id).filter((id) => id.startsWith('win_'));
  const first = createAchievementStore(storage);
  first.observe(null, look('day', 400, { wave: 4 }), 0, meta);
  const page = createAchievementStore(storage);
  assert.deepEqual(ids(page.observe(null, look('over', 500), 0, meta)), ['win_anvil']);
  assert.deepEqual(page.state.stats.mapsSeen, ['ruin']);
  const late = createAchievementStore(memory());
  for (let i = 0; i < 2; i++) { // someone who sits down at the end screen, and comes back to it
    late.resetRun();
    assert.deepEqual(late.observe(null, look('over', 500), 0, meta), []);
  }
  assert.deepEqual(late.state.stats.mapsSeen, []);
  const run = (stage, t, phase) => look(phase, t, { citadel: true, wave: 9, expedition: { stage, vows: [] } }), crew = createAchievementStore(memory());
  crew.observe(null, { ...run(1, 10, 'day'), wave: 6 }, 0, meta);
  assert.deepEqual(crew.observe(null, run(2, 300, 'over'), 0, meta).filter((a) => a.id.startsWith('expedition')), [], 'a stage we never saw');
});

test('the kept runs are few, and a broken one does no harm', () => {
  const storage = memory(), SEATS = 'emberhold-seats-v1';
  for (let i = 0; i < 20; i++) createAchievementStore(storage).observe(null, createGame(1), 0, { match: `m${i}` });
  assert.ok(JSON.parse(storage.getItem(SEATS)).length <= 8 && storage.getItem(SEATS).length < 8000);
  storage.setItem(SEATS, JSON.stringify([['m 0', { since: 0, run: { t: 0, sprints: 'x', bosses: ['nope', 7], night: 4, levelIn: {}, streak: -3, mood: 9 } }], ['m 1', { since: 0 }], [7], null]));
  const store = createAchievementStore(storage);
  assert.doesNotThrow(() => { store.observe(null, createGame(1), 0, { match: 'm' }); });
});

test('Junkyard Scavenger: the Salvage Cache card is no scavenging after a gap in the snapshots either', () => {
  for (const gap of [0.1, 0.5, 2]) {
    const g = createGame(1), store = createAchievementStore(memory());
    g.heroes[0].draft = { mastery: true, choices: ['scrap', 'mend_ember'] };
    const prev = structuredClone(g);
    sim.step(g, [{ pick: 0 }]);
    for (let t = 0; t < gap; t += 1 / 60) sim.step(g, []);
    assert.ok(g.heroes[0].stats.scrap >= 45);
    store.observe(prev, g, 0);
    assert.equal(store.state.stats.scrap, g.heroes[0].stats.scrap - 45, `${gap} s`);
  }
});

test('a mission gives no trophy for what its script raised, captured or burst, and still gives one for the real thing', () => {
  const mission = () => play({ setup: (g) => (g.campaign = { missionId: 'c12_citadel' }) });
  const reds = (by, row = 30) => (s) => { for (let k = 0; k < 5; k++) Object.assign(addStruct(s, 'wall', 0, 40 + 2 * k, row), { tier: 3, by }); };
  const p = mission();
  assert.deepEqual(p.step((s) => fx(s, 'capture', s.teams[0].ember, 0, 240)), [], 'the Well bows');
  assert.ok(p.step((s, h, T) => { fx(s, 'capture', h, 0, 135); T.coreBuff = 1; }).includes('core_claimer'), 'a real Core');
  assert.deepEqual(p.step((s) => fx(s, 'unity', s.teams[0].ember, 0, 260)), [], 'a light, not a power-up');
  assert.deepEqual(p.step((s) => fx(s, 'unity', s.heroes[1], 0, 64, 1)), ['ember_unity']);
  assert.deepEqual(p.step(reds()), []);
  assert.ok(p.step(reds(1, 34)).includes('fortress_titan'), 'a teammate ordered these');

  const q = mission();
  q.night(1);
  q.step((s) => fx(s, 'pop', s.teams[0].ember, -1, 90));
  assert.ok(!q.dawn().includes('colossus_bane'), 'no Boss was there');
  q.night(2);
  q.step((s) => boss(s, 'colossus'));
  q.step((s) => { s.enemies = []; fx(s, 'pop', { x: 0, y: 0 }, -1, 90); });
  assert.ok(q.dawn().includes('colossus_bane'));
});

test('Interlocked: in a mission only a link with a piece a hero ordered, and an upgrade makes no new link', () => {
  const p = play({ setup: (g) => (g.campaign = { missionId: 'c13_pear_whip' }) });
  const pair = (row, by) => (s) => { addStruct(s, 'frost', 0, 40, row).wait = 0; Object.assign(addStruct(s, 'turret', 0, 41, row), { wait: 0, by }); };
  assert.ok(sim.computeAdjacencies((() => { const g = createGame(1); pair(30)(g); return g.structs; })()).links.length, 'the two do link');
  assert.deepEqual(p.step(pair(30)), []);
  assert.deepEqual(p.step((s) => Object.assign(s.structs[1], { tier: 2, by: 1 })), []);
  assert.deepEqual(p.step(pair(34, 1)), ['adjacency_craft']);
});

test('The Fourth Call: two blow Level at once, and only the one the sim took has it', () => {
  const won = (by, kept) => {
    const p = play({ setup: (g) => { g.campaign = { missionId: 'c14_mooring' }; if (kept) g.teams[0].ping = { kind: 'defend', ttl: 5, by: 0 }; } });
    p.step((s, h, T) => { if (by !== undefined) { T.ping = { kind: 'core', ttl: 8, by: 3 }; s.campaign.levelBy = by; } }, { level: true });
    return p.win().includes('level_call');
  };
  assert.deepEqual([won(0), won(1), won(undefined, true)], [true, false, false], 'and an older call of ours is not it');
});

test('a mission that upgrades a player\'s own piece takes it over', async () => {
  await loadMissionPacks();
  const g = createGame(11, { campaign: { missionId: 'c09_matriarch', difficulty: 'keeper' } }), at = PLACES.greenstep, cell = (v, d) => Math.floor(v / sim.CELL) + d;
  const [cx, cy] = [cell(at.x, 6), cell(at.y, 0)], st = sim.structAt(g, cx, cy) ?? addStruct(g, 'wall', g.campaign.team, cx, cy);
  st.by = 12; // a hero's order
  for (let k = 0; k < 90 * 60 && st.tier !== 3 && !st.dead; k++) sim.step(g, g.heroes.map((h) => botInput(g, h.i, false)), 1 / 60);
  assert.equal(st.tier, 3, 'the red line went up');
  assert.equal(st.by, -1);
});

test('Streak Master: after a dropped line the bot\'s kills in our seat are not our streak', () => {
  const p = play();
  p.step((s, h) => (h.streak = 2));
  const after = structuredClone(createGame(1)); // the first snapshot back: the bot took the streak to 9
  Object.assign(after, { t: 20 });
  after.heroes[0].streak = 9;
  assert.deepEqual(p.store.observe(null, after, 0, { now: 1e6 }), []);
  const more = structuredClone(after);
  more.t += 1 / 30;
  more.heroes[0].streak = 10;
  assert.deepEqual(p.store.observe(after, more, 0, { now: 1.1e6 }), [], 'one kill of ours, not ten');
});

test('Fortress Architect counts a player\'s works the mission raised, and Red Citadel does not', () => {
  const p = play({ setup: (g) => { g.campaign = { missionId: 'c09_matriarch' }; for (let i = 0; i < 20; i++) addStruct(g, 'wall', 0, 40 + i, 30); } });
  p.step((s) => s.structs.forEach((st) => { st.by = -1; }));
  const ids = p.step((s) => s.structs.forEach((st) => { st.tier = 3; }));
  assert.ok(p.has('fortress_architect') && !p.has('fortress_titan'), ids.join());
});
