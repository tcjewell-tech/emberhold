// The story campaign: its missions, the engine that runs one, and the save slots.
// Pure and headless, like sim.js: no DOM, no clock, no Math.random. sim.js and this file import each other, so nothing
// here may touch `sim.` while the module loads; it is read inside functions only (as scenarios.js does).
// Everything a mission needs to remember is plain JSON in s.campaign. The part the wire never sees is s.campaign.rt.
// The contract for mission packs and the client is .audit/campaign-spec.md.
import * as sim from './sim.js';

const freeze = Object.freeze;
const isRecord = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => (isRecord(o) && Object.hasOwn(o, k) ? o[k] : undefined);
const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const whole = (v, lo, hi, fallback = lo) => (Number.isFinite(v) ? clamp(Math.trunc(v), lo, hi) : fallback);
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const r2 = v => Math.round(v * 100) / 100;
const asList = v => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const known = (list, allowed, max) => (Array.isArray(list) ? allowed.filter(id => list.includes(id)).slice(0, max) : []);
const line = (v, max) => (typeof v === 'string' ? Array.from(v.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').trim()).slice(0, max).join('') : '');

export const TEAM_AMBER = 0;
export const TEAM_AZURE = 1;
export const TEAM_JADE = 2;
const TEAM_SIZE = 5;

/** Places a mission may name instead of giving a point. The three holds are the three Embers; the well is mid-map. */
export const PLACES = freeze({
  rise: freeze({ x: 1800, y: 720 }),
  point: freeze({ x: 2760, y: 2360 }),
  greenstep: freeze({ x: 840, y: 2360 }),
  well: freeze({ x: 1800, y: 1813 }),
});

export const MEDALS = freeze(['none', 'bronze', 'silver', 'gold']);
/** Ids of campaign-lore.js: SALVAGE_RECORDS, one a chapter, and TRAVELER_JOURNAL, one a tale. */
export const RECORD_IDS = freeze([
  'rec_01_fall', 'rec_02_first_night', 'rec_03_provident_ledger', 'rec_04_field_bestiary', 'rec_05_assay_of_tears', 'rec_06_holts_forge_book',
  'rec_07_tyrant_night_orders', 'rec_08_captains_letters', 'rec_09_kit_list', 'rec_10_almanac_and_stakes', 'rec_11_sovereign_said', 'rec_12_citadel_roll',
  'rec_13_flight_log', 'rec_14_manifest', 'rec_15_cold_halls', 'rec_16_notes_on_a_pear', 'rec_17_fourth_call', 'rec_18_candle_quay', 'rec_19_sun_cradle',
  'rec_20_deckhands_letter', 'rec_21_what_it_asked', 'rec_22_the_roll',
]);
export const TALE_RECORD_IDS = freeze(['journal_t01', 'journal_t02', 'journal_t03', 'journal_t04', 'journal_t05', 'journal_t06']);
const ALL_RECORDS = freeze([...RECORD_IDS, ...TALE_RECORD_IDS]);

const CLASSIC_HEROES = freeze(['anvil', 'dart', 'patch', 'cog', 'forge']);
const TRAVELER_HEROES = freeze(['cinder', 'prism', 'bramble']);
const THAW_HEROES = freeze(['kestrel', 'loom', 'vesper']); // the second book's travelers
const TRAVELER_STRUCTS = freeze(['mortar', 'relay', 'jumppad']);
const THAW_STRUCTS = freeze(['arc_beacon', 'lamp', 'press']);
const THAW_RELICS = freeze(['pyre_brand', 'graft_sap', 'tidestone', 'barge_anchor', 'shatter_lens', 'echo_chime', 'slag_capacitor', 'hearth_compass']);
const CLASSIC_RELICS = freeze(['hollowpoint', 'rapidbolt', 'pierce', 'vampiric', 'overcharge', 'thorns', 'swiftstep', 'salvager', 'fortifier', 'executioner', 'capacitor', 'arc_coil']);

// ---------------------------------------------------------------- difficulty

/**
 * enemyHp, enemyDmg, bossHp and scrap multiply the sim's own numbers. stake is the Ember Stake the match runs on, so it
 * brings that Stake's rules with it (1: one more elite; 4: Tyrants rise armoured, dawn mends less).
 */
export const DIFFICULTIES = freeze({
  keeper: freeze({ id: 'keeper', name: 'Keeper', desc: 'For the story. A softer Tide and more Scrap.', stake: 0, enemyHp: 0.75, enemyDmg: 0.7, bossHp: 0.65, scrap: 1.25, cradleHp: 1.35, salvage: 1 }),
  veteran: freeze({ id: 'veteran', name: 'Veteran', desc: 'The vigil as it was kept.', stake: 1, enemyHp: 1, enemyDmg: 1, bossHp: 1, scrap: 1, cradleHp: 1, salvage: 1.25 }),
  iron_vow: freeze({ id: 'iron_vow', name: 'Iron Vow', desc: 'Four stakes driven. Tyrants rise armoured.', stake: 4, enemyHp: 1.2, enemyDmg: 1.15, bossHp: 1.2, scrap: 0.85, cradleHp: 0.8, salvage: 1.5 }),
});
/** A difficulty's id as it came in, or the default. Only a string will do: ['keeper'] would pass as a key and be kept as an array. */
const difficultyId = d => (typeof d === 'string' && Object.hasOwn(DIFFICULTIES, d) ? d : 'veteran');
const difficultyOf = c => DIFFICULTIES[c.difficulty] ?? DIFFICULTIES.veteran;

// ---------------------------------------------------------------- films

/** src is a file name in public/. `canon` films are the three the game already ships; `campaign` films belong to later waves. */
export const CAMPAIGN_FILMS = freeze({
  crossing: freeze({ id: 'crossing', title: 'The Crossing', src: 'crossing.mp4', kind: 'campaign', mission: 'p1_cradle', when: 'start' }),
  greenstep: freeze({ id: 'greenstep', title: 'The Greenstep', src: 'greenstep.mp4', kind: 'campaign', mission: 'c01_landfall', when: 'start' }),
  hearthwell: freeze({ id: 'hearthwell', title: 'The Hearthwell', src: 'hearthwell.mp4', kind: 'campaign', mission: 'c05_wellfire', when: 'start' }),
  citadel: freeze({ id: 'citadel', title: 'The Sixteenth Citadel', src: 'citadel.mp4', kind: 'campaign', mission: 'c12_citadel', when: 'end' }),
  sundering: freeze({ id: 'sundering', title: 'The Sundering', src: 'sundering.mp4', kind: 'canon', mission: 'p3_sundering', when: 'end' }),
  nightfall: freeze({ id: 'nightfall', title: 'Nightfall', src: 'nightfall.mp4', kind: 'canon', mission: 'c02_the_count', when: 'start' }),
  'last-ember': freeze({ id: 'last-ember', title: 'The Last Ember', src: 'last-ember.mp4', kind: 'canon', mission: null, when: 'skirmish' }),
});

// ---------------------------------------------------------------- the Hold (War Table upgrades)

const U = (id, name, desc, mission, scrap, medals, effects) => freeze({ id, name, desc, needs: freeze({ mission, medals }), cost: scrap, effects: freeze(effects) });
/**
 * Bought once per save slot with Salvage. needs.mission: the main mission that must be done; needs.medals: medal points
 * held (bronze 1, silver 2, gold 3). effects are added together and applied once, when a mission starts.
 */
export const HOLD_UPGRADES = freeze([
  U('oiled_chain', 'Oiled Cradle Chain', 'The cradle has 25% more health and rolls 10% faster.', 'p1_cradle', 40, 0, { cradleHp: 0.25, cradleSpeed: 0.1 }),
  U('scrap_cache', 'Banked Scrap', 'Start each mission with 40 more Scrap.', 'p2_first_night', 50, 2, { scrap: 40 }),
  U('seed_oil', 'Seed-oil Ration', 'The Ember holds 200 more health.', 'p3_sundering', 60, 4, { emberHp: 200 }),
  U('breakwater_blocks', 'Breakwater Blocks', 'Up to four Walls stand before the hold when a mission starts, wherever nothing stands yet.', 'c02_the_count', 70, 6, { walls: 4 }),
  U('second_breath', 'Second Breath', 'Heroes start with 30% Ultimate charge.', 'c03_the_mantle', 80, 8, { ult: 30 }),
  U('frost_kale', 'Frost-kale Broth', 'Heroes have 10% more health.', 'c04_blood_moon', 90, 11, { heroHp: 0.1 }),
  U('sea_horn', 'Sea-beast Horn', 'Horn calls carry 12 breaths and can be blown again sooner.', 'c05_wellfire', 90, 13, { hornTtl: 4, hornCd: -4 }),
  U('ember_brass', 'Ember-brass Tips', 'Heroes deal 8% more damage.', 'c06_the_anvil', 110, 16, { damage: 0.08 }),
  U('vault_shelf', 'Vault Shelf', 'Carry two Relics from the Vault into a mission, not one.', 'c07_colossus', 120, 18, { vault: 1 }),
  U('tempered_mail', 'Tempered Mail', 'Heroes take 8% less damage.', 'c09_matriarch', 130, 22, { taken: -0.08 }),
  U('deep_shelf', 'Deep Shelf', 'Carry a third Relic from the Vault.', 'c10_the_stakes', 150, 26, { vault: 1 }),
  U('whole_flame', 'Whole Flame', 'The Ember holds 300 more health and heroes start with 20% more Ultimate charge.', 'c11_sovereign', 180, 30, { emberHp: 300, ult: 20 }),
  U('grafting_knife', 'Grafting Knife', 'Patch binds a cut as she binds a branch. Heroes have 10% more health.', 'c13_pear_whip', 190, 32, { heroHp: 0.1 }),
  U('barge_beacon', 'Barge Beacon', 'The Provident lets a crate of 45 Scrap down beside the hold at each dawn.', 'c14_mooring', 200, 35, { crate: 45 }),
  U('pylon_brass', 'Pylon Brass', 'Building and raising works costs 10% less Scrap.', 'c14_mooring', 210, 38, { works: -0.1 }),
  U('capstone_shelf', 'Capstone Shelf', 'Carry one more Relic from the Vault.', 'c15_the_eighty_six', 220, 42, { vault: 1 }),
  U('rowers_line', 'Rowers\' Line', 'Two rowers hold the other end. Fallen heroes are back a fifth sooner.', 'c16_three_weights', 230, 46, { rescue: 0.25 }),
  U('tidal_charts', 'Tidal Charts', 'Heroes know where to step. Water slows them half as much.', 'c17_sunk_marches', 240, 50, { water: 0.5 }),
  U('cradle_ribs', 'Cradle Ribs', 'The cradle has 30% more health.', 'c18_unburnt_band', 250, 55, { cradleHp: 0.3 }),
  U('first_water', 'First Water', 'The Ember holds 300 more health and heroes start with 20% more Ultimate charge.', 'c19_ilkas_voice', 280, 60, { emberHp: 300, ult: 20 }),
]);
export const HOLD_UPGRADE_IDS = freeze(HOLD_UPGRADES.map(u => u.id));
/** The effects of a list of upgrades, added together: { [effect]: total }. */
export function holdEffects(ids) {
  const total = {};
  for (const u of HOLD_UPGRADES) if (ids?.includes(u.id)) for (const [k, v] of Object.entries(u.effects)) total[k] = (total[k] ?? 0) + v;
  return total;
}
const holds = new WeakMap(); // a list of upgrades -> its effects, so the sim may ask every tick
/** One number of the upgrades the campaign's crew holds; 0 for any other team, and in any other match. For the rules that act while the match runs. */
export function holdEffect(s, team, key) {
  const c = s.campaign;
  if (!c || c.team !== team || !c.upgrades?.length) return 0;
  let fx = holds.get(c.upgrades);
  if (!fx) holds.set(c.upgrades, fx = holdEffects(c.upgrades));
  return fx[key] ?? 0;
}
export const vaultSize = upgrades => 1 + (holdEffects(upgrades).vault ?? 0);

/**
 * Book II's one choice, made after c16: what the three captains want done with a rooted fire. effects are read as an
 * upgrade's are, in Act VI and the two tales after it only. A mission reads ctx.doctrine for what people say.
 */
const D = (id, name, speaker, want, desc, effects) => freeze({ id, name, speaker, want, desc, effects: freeze(effects) });
export const DOCTRINES = freeze([
  D('alloy', 'Hearthwright Alloy', 'dessa', 'Put the heat into metal, which travels. Pour it, ship it, warm the cold halls.',
    'Your works take 12% less damage, and burn what strikes them up close.', { structTaken: -0.12, structThorns: 6 }),
  D('seawall', 'Tidewarden Seawall', 'corin', 'Wall it and light it. Nothing leaves until we know that nothing follows.',
    'A Generator\'s shield stays on you 4 seconds longer, and Hearth Lamps let you build and see further.', { shieldLinger: 4, lampReach: 60 }),
  D('graft', 'Seedkeeper Graft', 'tamsin', 'Take a living cutting up, and light the sky.',
    'Works near the Ember mend by themselves, and each hero starts with one Relic empowered.', { rootMend: 3, empower: 1 }),
]);
export const DOCTRINE_IDS = freeze(DOCTRINES.map(d => d.id));
const DOCTRINE_FX = freeze(Object.fromEntries(DOCTRINES.map(d => [d.id, d.effects])));
/** One number of the doctrine the campaign's crew chose; 0 with none, for any other team, and in any other match. The client asks it too. */
export function doctrineEffect(s, team, key) {
  const c = s.campaign;
  return c?.doctrine && c.team === team ? DOCTRINE_FX[c.doctrine]?.[key] ?? 0 : 0;
}
/** The choice opens after the first of these, and stands until the second is done. */
const DOCTRINE_FROM = 'c16_three_weights', DOCTRINE_UNTIL = 'c20_first_thaw';
/** The missions a doctrine is asked for and acts in. */
export const usesDoctrine = m => m?.act === 'act6_skyward' || m?.id === 't05_barge_ghost' || m?.id === 't06_drowned_bell';

// ---------------------------------------------------------------- missions: shorthand

/** speaker: a key of SPEAKERS in campaign-lore.js. */
const say = (speaker, text, more) => ({ speaker, text, ...more });
const build = (target, label = `Raise ${target} works at the hold`, more) => ({ id: 'build', kind: 'build', label, target, ...more });
const dawn = (target = 1, label = 'Hold until dawn') => ({ id: 'dawn', kind: 'night', label, target });
const kills = (id, label, target, more) => ({ id, kind: 'kill', label, target, ...more });
const hearth = (percent) => ({ id: 'hearth', kind: 'ember', label: `Keep the Ember above ${percent}%`, target: percent });
const falls = (most) => ({ id: 'falls', kind: 'deaths', label: `No more than ${most} falls`, target: most });
/** A phase that waits for the player: the day does not run out until its objectives are done. */
const prep = (label, objectives, more) => ({ id: 'prep', label, clock: 'held', objectives, ...more });
/** A night comes in `surges.count` more waves after its first, `surges.every` seconds apart; dawn waits for all of them. */
const night = (label, objectives = [dawn()], more) => ({ id: 'night', label, begin: 'night', surges: { count: 2, every: 20 }, objectives, ...more });

/**
 * One mission's metadata, playable as it stands. A mission pack replaces any of it but the identity (id, act, index, era).
 * team: whose hold the players keep. rivals: the other teams that have an Ember. wave: nights already stood, so the
 * first night is wave + 1. level: how strong the Tide is, set apart from the night's number, since nobody arrives at
 * night 15 with fourteen nights of Relics; it climbs by `climb` each dawn. kit: Relics each hero starts with.
 * What a mission opens under the canon lock: works, later structures; risen, the Thaw's creatures that walk in its nights;
 * thawKit, the Thaw's Relics and the five's third Aspect. boss: the Tyrant of its fifth nights (null: none), if not the sim's own.
 */
const M = (id, title, summary, more) => ({
  id, title, summary, map: 'glacier', team: TEAM_JADE, rivals: [], pvp: true, citadel: false, wave: 0, level: 1, climb: 0.5, kit: 0,
  scrap: 120, dayLength: 60, waveScale: 1, hero: 1, eclipse: null, shrine: null, works: [], risen: [], thawKit: false, boss: undefined, records: [], relics: [], pack: [], horns: ['hearth', 'well', 'raid'],
  salvage: 40, film: null, triggers: [], bonus: [], hooks: {}, ...more,
});

const PROLOGUE = [
  M('p1_cradle', 'The Cradle', 'Day 1. Ninety-one people carry a fallen star up to the north hearthstone.', {
    team: TEAM_AMBER, hero: 0, scrap: 90, salvage: 30, place: 'well', film: { start: 'crossing' }, chapter: 'lore/chapters/06-the-anvil.md',
    bonus: [{ id: 'chain', kind: 'cradle', label: 'Bring the cradle in above 60% health', target: 60 }, falls(3), { id: 'gather', kind: 'scrap', label: 'Gather 40 Scrap on the way', target: 40 }],
    phases: [
      { id: 'chains', label: 'Take up the chains', clock: 'held', rally: 'well', objectives: [{ id: 'muster', kind: 'hold', label: 'Stand with the cradle', target: 4, at: 'well', r: 150 }],
        say: [say('idris', 'It took the whole crew to lift it. North, to the hearthstone. Nobody lets go of a chain.')] },
      { id: 'climb', label: 'Carry it north', clock: 'held', cradle: { from: 'well', to: 'rise', hp: 1100, speed: 18 }, objectives: [{ id: 'carry', kind: 'escort', label: 'Bring the cradle to Brazier Rise', target: 100 }],
        waves: [{ at: 14, every: 13, types: { skitter: 4 }, near: 'cradle' }],
        triggers: [{ on: 'progress', at: 50, say: say('forge', 'I set my forge at the bottom, for the heat. Go on. I will hear it from there.') }] },
      prep('Set the hearthstone', [build(3)], { say: [say('cog', 'Wall, wall, gap, wall. It gets dark here. Build something before it does.')] }),
    ],
  }),
  M('p2_first_night', 'The First Night', 'Night 1. The ground stands up for the first time, and it wants only the fire.', {
    team: TEAM_AMBER, hero: 2, scrap: 130, salvage: 35, place: 'rise', chapter: 'lore/record/02-first-night.md',
    bonus: [hearth(60), falls(9), { id: 'gather', kind: 'scrap', label: 'Gather 60 Scrap', target: 60 }],
    phases: [
      prep('Before dusk', [build(4)], { say: [say('cog', 'Ground temperature is falling at the east stakes. There is water in a trench that was dry at noon.')] }),
      night('The first rising', [dawn()], { triggers: [
        { on: 'time', at: 6, say: say('cog', 'They do not go for people. They all face the Ember.') },
        { on: 'down', side: 'own', say: say('patch', 'Lay them at the hearthstone, in the light. I could not think where else.') },
      ] }),
    ],
  }),
  M('p3_sundering', 'The Sundering', 'Night 5. The hold breaks. The fire goes back down the hill to an anvil.', {
    team: TEAM_AMBER, hero: 4, wave: 4, level: 3, kit: 1, scrap: 220, salvage: 45, place: 'rise', film: { end: 'sundering' }, chapter: 'lore/record/06-holts-forge-book.md',
    bonus: [{ id: 'chain', kind: 'cradle', label: 'Bring the cradle in above 50% health', target: 50 }, falls(10), kills('ash', 'Break 60 of the Tide', 60)],
    phases: [
      prep('The fifth dusk', [build(5)], { say: [say('anvil', 'Four nights. Each one worse. Stand behind the plate and leave me the gap.')] }),
      night('The big one', [{ id: 'stand', kind: 'timer', label: 'Hold Brazier Rise', target: 45 }], { emberSafe: true, triggers: [{ on: 'time', at: 30, say: say('forge', 'It broke the trench. Bring the fire down to me. Now.') }] }),
      { id: 'descent', label: 'Down to the forge', cradle: { from: 'rise', to: 'well', hp: 1400, speed: 22 }, objectives: [{ id: 'carry', kind: 'escort', label: 'Run the cradle down to the Hearthwell', target: 100 }],
        waves: [{ at: 8, every: 12, types: { skitter: 4, spitter: 1 }, near: 'cradle' }] },
      { id: 'anvil', label: 'Two blows', cradle: 'keep', objectives: [{ id: 'hammer', kind: 'hold', label: 'Hold the anvil while Maren strikes', target: 35, at: 'well', r: 190 }],
        waves: [{ at: 4, every: 10, types: { skitter: 5, breaker: 1 }, near: 'cradle' }],
        say: [say('forge', 'Three. One for each of them, so that no one night can put out all of it.')] },
    ],
  }),
];

const ACT_1 = [
  M('c01_landfall', 'Landfall', 'Day 1. Wren Odell steps off the boat at the Greenstep, the youngest Keeper by forty years.', {
    hero: 1, scrap: 100, salvage: 30, place: 'greenstep', records: ['rec_01_fall'], film: { start: 'greenstep' }, chapter: 'lore/chapters/01-landfall.md',
    bonus: [hearth(90), falls(2), { id: 'gather', kind: 'scrap', label: 'Gather 70 Scrap', target: 70 }],
    phases: [
      { id: 'shore', label: 'The seven terraces', clock: 'held', beacons: [
        { id: 'lamp_low', x: 1010, y: 2230, label: 'Low lamp', kind: 'lamp' }, { id: 'lamp_mid', x: 720, y: 2180, label: 'Third terrace', kind: 'lamp' }, { id: 'lamp_high', x: 960, y: 2470, label: 'Hearth lamp', kind: 'lamp' }],
        objectives: [{ id: 'lamps', kind: 'beacon', label: 'Light the terrace lamps', target: 3 }],
        say: [say('tamsin', 'You are the Spark. Good. Light the lamps, and do not put your hands in anything that hums.')] },
      prep('Make her useful', [build(4)], { say: [say('cog', 'Hold this. Sixty Scrap. It is always sixty.')] }),
    ],
  }),
  M('c02_the_count', 'The Count', 'Night 1. Wren holds the lamp and counts. Nobody has ever kept the count.', {
    hero: 0, level: 1.5, scrap: 150, salvage: 35, place: 'greenstep', records: ['rec_02_first_night'], film: { start: 'nightfall' }, chapter: 'lore/chapters/02-the-count.md',
    bonus: [hearth(70), falls(3), kills('count', 'Count to thirty', 30)],
    phases: [
      prep('Before the lamp', [build(5)], { say: [say('tamsin', 'Hold the lamp and count. The best anyone has managed is fourteen.')] }),
      night('The Tide rises', [dawn()], { triggers: [{ on: 'kill', count: 14, say: say('wren', 'Fourteen. Fifteen. I have lost it.') }] }),
    ],
  }),
  M('c03_the_mantle', 'The Mantle', 'Day 2. Wren leans in, and runs in a dead woman\'s boots to the Hearthwell.', {
    hero: 1, wave: 1, level: 2.5, kit: 1, scrap: 160, rivals: [TEAM_AMBER], salvage: 40, place: 'greenstep', records: ['rec_03_provident_ledger'], relics: ['swiftstep'], chapter: 'lore/chapters/03-the-mantle.md',
    bonus: [hearth(60), falls(6), { id: 'gather', kind: 'scrap', label: 'Gather 90 Scrap', target: 90 }],
    phases: [
      { id: 'run', label: 'A passenger', clock: 'objective', objectives: [{ id: 'reach', kind: 'hold', label: 'Reach the Hearthwell', target: 3, at: 'well', r: 170 }],
        say: [say('dart', 'Oh good, a passenger. Where are we going? Never mind. The well.')] },
      { id: 'core', label: 'The gold eye', clock: 'objective', call: 'core', objectives: [{ id: 'well', kind: 'core', label: 'Take the Wellfire', target: 1, orElse: 'dusk' }] },
      night('Second night', [dawn()], { say: [say('tamsin', 'The second night, they learned that we shoot.')] }),
    ],
  }),
  M('c04_blood_moon', 'Blood Moon', 'Day 3 and Night 3. The well brings up a black stone, and the moon comes up red.', {
    hero: 1, wave: 2, level: 3, kit: 1, scrap: 190, shrine: 'blood_altar', eclipse: { id: 'blood_moon', night: 3 }, salvage: 45, place: 'greenstep', records: ['rec_04_field_bestiary'], relics: ['vampiric'], chapter: 'lore/chapters/04-blood-moon.md',
    bonus: [hearth(50), falls(6), kills('crowned', 'Break a Crowned', 1, { elite: true })],
    phases: [
      { id: 'altar', label: 'The black stone', clock: 'objective', objectives: [{ id: 'kneel', kind: 'shrine', label: 'Kneel at the Blood Altar', target: 1, orElse: 'dusk' }],
        say: [say('dart', 'If one of us kneels, the fire pays. A tenth of what it has. You will hear it.')] },
      prep('Ember-brass', [build(6)], { say: [say('cog', 'Wall is Azure. Turret is Amber. Spikes are Jade. Three peoples, one hold.')] }),
      night('The red moon', [dawn()], { say: [say('tamsin', 'Red tonight. They run faster, and they smell the Five from much further off.')] }),
    ],
  }),
];

const ACT_2 = [
  M('c05_wellfire', 'The Wellfire', 'Day 4 and Night 4. Three calls on the horn, and all five answer.', {
    hero: 1, wave: 3, level: 3.5, kit: 2, scrap: 220, rivals: [TEAM_AZURE], salvage: 50, place: 'greenstep', records: ['rec_05_assay_of_tears'], relics: ['rapidbolt'], film: { start: 'hearthwell' }, chapter: 'lore/chapters/05-the-wellfire.md',
    bonus: [hearth(50), falls(8), { id: 'horn', kind: 'horn', label: 'Sound the horn twice', target: 2 }],
    phases: [
      { id: 'well', label: 'Five to three', clock: 'objective', call: 'core', objectives: [{ id: 'well', kind: 'core', label: 'Take the Wellfire from Azure', target: 1, orElse: 'dusk' }],
        say: [say('tamsin', 'A falling note is the Well. Two short is the Hearth. One long and rising is the Raid.')] },
      night('Blessed', [dawn()], { say: [say('anvil', 'It is a little of what it was like when the fire was whole. A very little.')] }),
    ],
  }),
  M('c06_the_anvil', 'The Anvil', 'Day 5. Wren wears the old smith, and does not let her walk in alone.', {
    hero: 4, wave: 4, level: 4, kit: 2, scrap: 200, shrine: 'relic_forge', salvage: 50, place: 'greenstep', records: ['rec_06_holts_forge_book'], relics: ['fortifier'], chapter: 'lore/chapters/06-the-anvil.md',
    bonus: [hearth(80), falls(4), { id: 'raise', kind: 'upgrade', label: 'Have 2 raised works', target: 2 }],
    phases: [
      { id: 'walk', label: 'At Forge\'s pace', clock: 'held', objectives: [{ id: 'reach', kind: 'hold', label: 'Walk with Maren to the well', target: 5, at: 'well', r: 170 }],
        say: [say('forge', 'I have walked in alone a hundred and fifty times. I would like, once, to be kept.')] },
      { id: 'forge', label: 'The Cursed Forge', clock: 'objective', objectives: [{ id: 'offer', kind: 'shrine', label: 'Offer at the anvil', target: 1, orElse: 'dusk' }] },
      { id: 'answer', label: 'The ground objects', clock: 'held', objectives: [kills('guards', 'Break what comes for the anvil', 6)], waves: [{ at: 1, types: { breaker: 2, skitter: 4 }, near: 'well' }],
        say: [say('anvil', 'Good morning, Maren.')] },
    ],
  }),
  M('c07_colossus', 'The Colossus', 'Night 5. The first answer the ash ever gave to a wall.', {
    hero: 0, wave: 4, level: 4, kit: 2, scrap: 260, salvage: 60, place: 'greenstep', records: ['rec_07_tyrant_night_orders'], relics: ['thorns'], chapter: 'lore/chapters/07-the-colossus.md',
    bonus: [hearth(45), falls(8), build(8, 'Have 8 works standing', { id: 'works' })],
    phases: [
      prep('Read the orders', [build(6)], { say: [say('patch', 'The ground tells you. When the red reaches the rim, be somewhere else.')] }),
      night('The fifth night', [dawn(), kills('tyrant', 'Break the Colossus', 1, { type: 'colossus' })]),
    ],
  }),
  M('c08_the_raid', 'The Raid', 'Day 9 and Night 9. Four miles north, to pull down somebody else\'s Walls.', {
    hero: 1, wave: 8, level: 4, kit: 3, scrap: 240, rivals: [TEAM_AMBER], eclipse: { id: 'volatile', night: 9 }, dayLength: 110, salvage: 60, place: 'rise', records: ['rec_08_captains_letters'], relics: ['hollowpoint'], chapter: 'lore/chapters/08-the-raid.md',
    bonus: [hearth(40), falls(10), { id: 'rout', kind: 'rout', label: 'Put down 4 rival heroes', target: 4 }],
    phases: [
      { id: 'raid', label: 'One long and rising', call: 'raid', objectives: [{ id: 'breach', kind: 'raid', label: 'Take a tenth of Brazier Rise\'s Ember', target: 10, team: TEAM_AMBER, orElse: 'dusk' }],
        say: [say('dart', 'She is me. The one up there. She will be where I would be.')] },
      night('The moon with one word', [dawn()], { say: [say('cog', 'Volatile! Back off when they glow, back off, back off.')] }),
    ],
  }),
];

const ACT_3 = [
  M('c09_matriarch', 'The Matriarch', 'Night 10. She does not come alone, and somebody in blue comes to help.', {
    hero: 2, wave: 9, level: 4.5, kit: 3, scrap: 280, rivals: [TEAM_AZURE], pvp: false, salvage: 65, place: 'greenstep', records: ['rec_09_kit_list'], relics: ['pierce'], chapter: 'lore/chapters/09-the-matriarch.md',
    bonus: [hearth(40), falls(10), kills('brood', 'Break 40 of the brood', 40, { type: 'skitter' })],
    phases: [
      prep('Before the tenth dusk', [build(7)], { say: [say('patch', 'Kill what hatches before you kill her, or I will be busy all night.')] }),
      night('Volleys, plural', [dawn(), kills('tyrant', 'Break the Hive Matriarch', 1, { type: 'matriarch' })]),
    ],
  }),
  M('c10_the_stakes', 'The Stakes', 'Nights 11 and 12. Corin Marrow comes with six chairs, a truce lamp and a story about a Citadel.', {
    hero: 3, wave: 10, level: 4.25, climb: 0.25, kit: 3, scrap: 280, minStake: 1, eclipse: { id: 'ash_storm', night: 12 }, salvage: 70, place: 'greenstep', records: ['rec_10_almanac_and_stakes'], relics: ['capacitor'], chapter: 'lore/chapters/10-the-stakes.md',
    bonus: [hearth(35), falls(12), { id: 'raise', kind: 'upgrade', label: 'Have 3 raised works', target: 3 }],
    phases: [
      prep('Drive the stake', [build(7)], { say: [say('corin', 'We sit and watch people who cannot die do our fighting. A stake is the only way to put anything of our own on the table.')] }),
      night('The eleventh night', [dawn()]),
      prep('The box under the hearth-seat', [build(8, 'Have 8 works standing')], { say: [say('tamsin', 'All three boxes have the same hammer in them. Do not ask me how.')] }),
      night('Ash falling out of a clear sky', [dawn()], { say: [say('corin', 'That is an Ash Storm. I am fond of them. They are quiet.')] }),
    ],
  }),
  M('c11_sovereign', 'The Sovereign', 'Night 15. The only thing out there with a mind steps out of its own ash.', {
    hero: 1, wave: 14, level: 4.5, kit: 4, scrap: 320, eclipse: { id: 'blood_moon', night: 15 }, salvage: 80, place: 'greenstep', records: ['rec_11_sovereign_said'], relics: ['overcharge'], chapter: 'lore/chapters/11-the-sovereign.md',
    bonus: [hearth(30), falls(12), kills('crowned', 'Break 2 Crowned', 2, { elite: true })],
    phases: [
      prep('Two lamps left', [build(8)], { say: [say('tamsin', 'One of us will not see the sixteenth morning. I do not know which.')] }),
      night('Come home', [dawn(), kills('tyrant', 'Break the Ash Sovereign', 1, { type: 'sovereign' })], { triggers: [{ on: 'spawn', type: 'sovereign', say: say('dart', 'It does not hit where it stands. It steps. Do not be the nearest.') }] }),
    ],
  }),
];

const ACT_4 = [
  M('c12_citadel', 'The Sixteenth Citadel', 'Day 16. The winner\'s morning ends at noon, and the youngest Keeper is sixteen.', {
    team: TEAM_AMBER, citadel: true, hero: 1, wave: 15, level: 4, climb: 0.25, kit: 4, scrap: 340, salvage: 120, place: 'rise', records: ['rec_12_citadel_roll'], relics: ['arc_coil', 'executioner'], horns: ['hearth', 'well', 'raid', 'level'], film: { end: 'citadel' }, chapter: 'lore/chapters/12-the-hammer.md',
    bonus: [hearth(30), falls(15), { id: 'fourth', kind: 'horn', label: 'Sound the level call', target: 1, call: 'level' }],
    phases: [
      { id: 'carry', label: 'Ninety-four pairs', clock: 'held', rally: 'greenstep', cradle: { from: 'greenstep', via: ['well'], to: 'rise', hp: 2200, speed: 27 }, objectives: [{ id: 'carry', kind: 'escort', label: 'Carry the whole fire to the first hearthstone', target: 100 }],
        waves: [{ at: 16, every: 14, types: { skitter: 5, spitter: 1 }, near: 'cradle' }],
        say: [say('wren', 'I am asking for one vigil where it is held by the people it is supposed to be for.')],
        triggers: [{ on: 'progress', at: 48, say: say('dart', 'Look at the well. It is bowing. There is nobody left to pull against.') }] },
      prep('Three gaps', [build(8)], { say: [say('cog', 'A whole fire, ninety-four people, and it is still sixty. They will come three ways.')] }),
      night('The Citadel stands', [dawn(2, 'Stand two nights')], { say: [say('wren', 'Hold the lamp and count.')] }),
    ],
  }),
];

// Book II, 263 D. (lore/canon.md, section 18). One whole fire on Brazier Rise, so every mission is a Citadel's: Amber's hold and no rivals.
const B = (id, title, summary, more) => M(id, title, summary, { team: TEAM_AMBER, citadel: true, level: 4.25, climb: 0.25, kit: 5, scrap: 360, place: 'rise', horns: ['hearth', 'well', 'raid', 'level'], ...more });

const ACT_5 = [
  B('c13_pear_whip', 'The Pear Whip', 'Night 28. No Citadel has ever stood this long, and a stick in the hearthstone is about to flower.', {
    hero: 2, wave: 27, salvage: 120, records: ['rec_13_flight_log'], relics: ['graft_sap'], chapter: 'lore/chapters/13-the-pear-whip.md',
    bonus: [hearth(50), falls(10), kills('ash', 'Break 80 of the Tide', 80)],
    phases: [
      prep('The board says twenty-seven', [build(8)], { say: [say('corin', 'Twenty-seven is as far as I can take you.')] }),
      night('The twenty-eighth night', [dawn()], { say: [say('wren', 'It is warm. The stone is warm.')] }),
    ],
  }),
  B('c14_mooring', 'The Provident\'s Mooring', 'Day 29. The barge comes down through an ash squall with nothing to tie to, and Cog is running.', {
    hero: 3, wave: 28, risen: ['obelisk_bearer'], salvage: 125, records: ['rec_14_manifest'], relics: ['barge_anchor'], chapter: 'lore/chapters/14-the-providents-mooring.md',
    bonus: [hearth(45), falls(12), kills('spires', 'Break 4 Cinder-Spires', 4, { type: 'obelisk_bearer' })],
    phases: [
      { id: 'pylons', label: 'Three posts', clock: 'held', rally: 'well', beacons: [
        { id: 'pylon_north', x: 1800, y: 1540, label: 'North pylon', kind: 'pylon' }, { id: 'pylon_east', x: 2040, y: 1950, label: 'East pylon', kind: 'pylon' }, { id: 'pylon_west', x: 1560, y: 1950, label: 'West pylon', kind: 'pylon' }],
        objectives: [{ id: 'pylons', kind: 'beacon', label: 'Raise the Anchor Pylons', target: 3 }], waves: [{ at: 10, every: 14, types: { skitter: 4, obelisk_bearer: 1 }, near: 'team' }],
        say: [say('cog', 'I set three posts. The second day we were here. There was never an evening.')] },
      night('Tied to the well', [dawn()]),
    ],
  }),
  B('c15_the_eighty_six', 'The Unremembered', 'Night 30. Ninety-one lockers, five of them answered for. The rest have heard the barge\'s horn too.', {
    hero: 0, wave: 29, boss: 'chorus', salvage: 135, records: ['rec_15_cold_halls'], relics: ['echo_chime'], chapter: 'lore/chapters/15-the-unremembered.md',
    bonus: [hearth(40), falls(12), kills('ash', 'Break 90 of the Tide', 90)],
    phases: [
      { id: 'lockers', label: 'Ninety-one lockers', clock: 'held', objectives: [{ id: 'hold', kind: 'hold', label: 'Search the barge\'s hold', target: 15, at: 'well', r: 170 }], say: [say('anvil', 'I have been wondering for seventy-five years what I was in the middle of.')] },
      night('The Chorus', [dawn(), kills('chorus', 'Quiet the Chorus', 1, { type: 'chorus' })]),
    ],
  }),
  B('c16_three_weights', 'Three Captains\' Weight', 'Day 32. Three captains, three answers, and three lamps that have to be lit in one breath.', {
    hero: 4, wave: 31, works: ['lamp'], risen: ['tetherer'], thawKit: true, salvage: 140, records: ['rec_16_notes_on_a_pear'], relics: ['hearth_compass'], chapter: 'lore/chapters/16-three-captains-weight.md',
    bonus: [hearth(40), falls(12), { id: 'level', kind: 'horn', label: 'Sound the level call', target: 1, call: 'level' }],
    phases: [
      { id: 'lamps', label: 'One lamp to a hold', clock: 'held', beacons: [
        { id: 'lamp_rise', x: 1800, y: 1010, label: 'The Rise', kind: 'lamp' }, { id: 'lamp_point', x: 2560, y: 2230, label: 'Breakwater Point', kind: 'lamp' }, { id: 'lamp_step', x: 1040, y: 2230, label: 'The Greenstep', kind: 'lamp' }],
        objectives: [{ id: 'lamps', kind: 'beacon', label: 'Light the three Hearth Lamps', target: 3 }], say: [say('dessa', 'I should be very grateful if you would all hear me to the end.')] },
      night('In one breath', [dawn()]),
    ],
  }),
];

const ACT_6 = [
  B('c17_sunk_marches', 'The Sunk Marches', 'Day 39. Sixty miles east by air, four ballast coils on a reef, and the tide is already turning.', {
    map: 'marches', hero: 4, wave: 38, level: 4.5, works: ['lamp'], risen: ['obelisk_bearer', 'tetherer'], thawKit: true, eclipse: { id: 'blood_moon', night: 39 }, salvage: 145, place: 'marches', records: ['rec_17_fourth_call', 'rec_18_candle_quay'], relics: ['tidestone'], chapter: 'lore/chapters/17-the-sunk-marches.md',
    bonus: [hearth(40), falls(12), { id: 'gather', kind: 'scrap', label: 'Gather 150 Scrap', target: 150 }],
    phases: [
      { id: 'coils', label: 'Low water', clock: 'held', beacons: [
        { id: 'coil_1', x: 1500, y: 1500, label: 'First coil', kind: 'coil' }, { id: 'coil_2', x: 2100, y: 1500, label: 'Second coil', kind: 'coil' }, { id: 'coil_3', x: 2100, y: 2120, label: 'Third coil', kind: 'coil' }, { id: 'coil_4', x: 1500, y: 2120, label: 'Fourth coil', kind: 'coil' }],
        objectives: [{ id: 'coils', kind: 'beacon', label: 'Take four coils off the reef', target: 4 }], waves: [{ at: 12, every: 14, types: { skitter: 4, tetherer: 1 }, near: 'team' }],
        say: [say('forge', 'That was the church. We kept the top two floors dry until I was nineteen.')] },
      night('High water', [dawn()]),
    ],
  }),
  B('c18_unburnt_band', 'The Unburnt Band', 'Night 44. The barge climbs with a living fire on its deck, and the sky comes down in pieces to meet it.', {
    map: 'barge', hero: 1, wave: 43, level: 4.5, works: ['lamp'], risen: ['tetherer'], thawKit: true, eclipse: { id: 'shroud_fall', night: 44 }, salvage: 155, place: 'barge', records: ['rec_19_sun_cradle'], relics: ['slag_capacitor'], chapter: 'lore/chapters/18-the-unburnt-band.md',
    bonus: [hearth(35), falls(14), kills('draggers', 'Break 8 Mire-Draggers', 8, { type: 'tetherer' })],
    phases: [
      prep('Make the deck fast', [build(8)], { say: [say('joss', 'I said I was never going up in this thing again. I want it remembered that I said so.')] }),
      night('The climb', [dawn()]),
    ],
  }),
  B('c19_ilkas_voice', 'Ilka\'s Voice', 'Night 45. It has one voice left, and it does not want to fight.', {
    map: 'hearthvein', hero: 0, wave: 44, level: 4.75, works: ['lamp'], risen: ['obelisk_bearer', 'tetherer'], boss: 'hollow_star', thawKit: true, salvage: 165, place: 'rift', records: ['rec_20_deckhands_letter', 'rec_21_what_it_asked'], relics: ['shatter_lens'], chapter: 'lore/chapters/19-ilkas-voice.md',
    bonus: [hearth(35), falls(14), { id: 'horns', kind: 'horn', label: 'Sound the level call three times', target: 3, call: 'level' }],
    phases: [
      { id: 'asked', label: 'What it asks', clock: 'held', objectives: [{ id: 'hear', kind: 'hold', label: 'Stand and hear it', target: 10, at: 'well', r: 170 }], say: [say('sovereign', 'Ilka.'), say('ilka', 'I am here. I am listening. Say it.')] },
      night('The Hollow Star', [dawn(), kills('hollow', 'Break the Hollow Star', 1, { type: 'hollow_star' })]),
    ],
  }),
  B('c20_first_thaw', 'First Thaw', 'Night 48. The rooted fire below and the cutting above, and one old Keeper who rigged seven crates for eight people.', {
    hero: 1, wave: 47, level: 5, kit: 6, scrap: 400, works: ['lamp'], risen: ['obelisk_bearer', 'tetherer'], thawKit: true, salvage: 200, records: ['rec_22_the_roll'], relics: ['pyre_brand'], chapter: 'lore/chapters/20-first-thaw.md',
    bonus: [hearth(30), falls(16), { id: 'line', kind: 'cradle', label: 'Keep the mooring above 50%', target: 50 }],
    phases: [
      prep('Seven crates', [build(8)], { say: [say('corin', 'I have made the arrangements. There is no need to go over them.')] }),
      { id: 'mooring', label: 'Hold the line and the fire', begin: 'night', surges: { count: 2, every: 20 }, cradle: { from: 'well', to: 'well', hp: 2400, speed: 0 }, emberSafe: false, objectives: [dawn(1, 'Hold until the band comes over')], waves: [{ at: 8, every: 16, types: { skitter: 5, tetherer: 1 }, near: 'cradle' }] },
    ],
  }),
];

const TALES = [
  M('t01_sunken_causeway', 'The Sunken Causeway', 'A boat crew hears knocking under the Ringwater, and a stranger with a rail-gun answers it.', {
    team: TEAM_AMBER, map: 'ruin', hero: 1, wave: 2, level: 3, kit: 1, scrap: 200, after: 'c03_the_mantle', salvage: 50, place: 'rise', records: ['journal_t01'], relics: ['swiftstep'], pack: ['prism', 'jumppad'],
    bonus: [hearth(50), falls(6), { id: 'gather', kind: 'scrap', label: 'Gather 100 Scrap', target: 100 }],
    phases: [
      { id: 'causeway', label: 'The drowned road', clock: 'held', beacons: [{ id: 'bell_a', x: 1560, y: 980, label: 'First bell', kind: 'bell' }, { id: 'bell_b', x: 2040, y: 980, label: 'Second bell', kind: 'bell' }], objectives: [{ id: 'bells', kind: 'beacon', label: 'Ring the drowned bells', target: 2 }],
        waves: [{ at: 8, every: 14, types: { skitter: 4 }, near: 'team' }], say: [say('boatman', 'It knocks at low water. Three, then two. We do not land there.')] },
      night('What was knocking', [dawn()]),
    ],
  }),
  M('t02_caldera_vents', 'The Caldera Vents', 'South of the Slagfields the ground still burns, and somebody has been feeding it.', {
    team: TEAM_AMBER, map: 'caldera', hero: 0, wave: 3, level: 3.5, kit: 2, scrap: 220, after: 'c05_wellfire', salvage: 55, place: 'rise', records: ['journal_t02'], relics: ['vampiric'], pack: ['cinder', 'mortar'],
    bonus: [hearth(50), falls(8), kills('ash', 'Break 50 of the Tide', 50)],
    phases: [
      prep('Bank the vents', [build(6)], { say: [say('boatman', 'Somebody lives down there. We leave oil on the rocks. In the morning it is gone.')] }),
      night('The ground breathes', [dawn()]),
    ],
  }),
  M('t03_overgrown_terraces', 'The Overgrown Terraces', 'A garden older than the Greenstep has gone wild, and it remembers who planted it.', {
    team: TEAM_AMBER, map: 'spire', hero: 2, wave: 6, level: 4, kit: 2, scrap: 240, after: 'c08_the_raid', salvage: 60, place: 'rise', records: ['journal_t03'], relics: ['thorns'], pack: ['bramble'],
    bonus: [hearth(45), falls(8), { id: 'raise', kind: 'upgrade', label: 'Have 2 raised works', target: 2 }],
    phases: [
      { id: 'seeds', label: 'The grove', clock: 'held', objectives: [{ id: 'vault', kind: 'hold', label: 'Hold the grove', target: 20, at: { x: 1800, y: 1180 }, r: 150 }], waves: [{ at: 4, every: 9, types: { skitter: 4, burrower: 1 }, near: 'team' }],
        say: [say('boatman', 'The song says somebody brought cuttings out of there. They grew the wrong way.')] },
      night('Thorns in the dark', [dawn()]),
    ],
  }),
  M('t04_iron_and_void', 'Iron and Void', 'Two Tyrants no hold has a page for. The boats have watched them walk the shore for years.', {
    team: TEAM_AMBER, hero: 0, wave: 12, level: 4.25, climb: 0.25, kit: 4, scrap: 360, after: 'c11_sovereign', salvage: 90, place: 'rise', records: ['journal_t04'], relics: ['executioner'], pack: ['relay'],
    bonus: [hearth(30), falls(14), kills('ash', 'Break 80 of the Tide', 80)],
    phases: [
      prep('Orders nobody wrote', [build(8)], { say: [say('boatman', 'One is iron and it walks. The other one, you do not look at.')] }),
      night('The Iron Leviathan', [dawn(), kills('leviathan', 'Break the Iron Leviathan', 1, { type: 'leviathan' })], { waves: [{ at: 6, types: { leviathan: 1 }, near: 'hold' }] }),
      prep('A second page', [build(8, 'Have 8 works standing')]),
      night('The Void Weaver', [dawn(), kills('weaver', 'Break the Void Weaver', 1, { type: 'void_weaver' })], { waves: [{ at: 6, types: { void_weaver: 1 }, near: 'hold' }] }),
    ],
  }),
  M('t05_barge_ghost', 'The Captain Who Never Landed', 'The Provident has a captain, the crews say. Born on the high rail, and never once on the ground.', {
    team: TEAM_AMBER, map: 'barge', hero: 1, wave: 13, level: 4.5, climb: 0.25, kit: 4, scrap: 360, after: 'c18_unburnt_band', works: ['arc_beacon', 'lamp', 'press'], thawKit: true, salvage: 100, place: 'barge', records: ['journal_t05'], relics: ['barge_anchor'], pack: ['kestrel', 'arc_beacon'],
    eclipse: { id: 'twin_moon', night: 14 }, bonus: [hearth(30), falls(14), { id: 'gather', kind: 'scrap', label: 'Gather 150 Scrap', target: 150 }],
    phases: [
      prep('Cargo nobody ordered', [build(6)], { say: [say('traveler', 'If you look up at the right moment you can see a lamp.')] }),
      night('Two moons over the deck', [dawn()]),
    ],
  }),
  M('t06_drowned_bell', 'The Bell Beneath the Quay', 'It rings at low water with nobody near it. If it stops, one of them has fallen asleep, and you should row.', {
    team: TEAM_AMBER, map: 'marches', hero: 2, wave: 14, level: 4.5, climb: 0.25, kit: 4, scrap: 360, after: 'c17_sunk_marches', works: ['arc_beacon', 'lamp', 'press'], thawKit: true, salvage: 100, place: 'marches', records: ['journal_t06'], relics: ['tidestone'], pack: ['loom', 'vesper', 'lamp', 'press'],
    eclipse: { id: 'tide_surge', night: 15 }, boss: 'leviathan', bonus: [hearth(30), falls(14), kills('ash', 'Break 80 of the Tide', 80)],
    phases: [
      { id: 'bell', label: 'Low water', clock: 'held', objectives: [{ id: 'ring', kind: 'hold', label: 'Stand by the bell', target: 15, at: 'well', r: 150 }], waves: [{ at: 6, every: 12, types: { skitter: 4 }, near: 'team' }], say: [say('traveler', 'There is a bell under Candle Quay. Two people keep it.')] },
      night('King Tide', [dawn(), kills('leviathan', 'Break the Iron Leviathan', 1, { type: 'leviathan' })]),
    ],
  }),
];

const act = (id, number, title, era, trophy, missions, book = 1) => ({ id, number, title, era, trophy, missions, book });
const ACT_TABLE = [
  act('act0_prologue', 0, 'The Sundering', '187D', 'campaign_prologue', PROLOGUE),
  act('act1_landfall', 1, 'Spark on the Road', '262D', 'campaign_act1', ACT_1),
  act('act2_hearthwell', 2, 'Warden of the Well', '262D', 'campaign_act2', ACT_2),
  act('act3_thirds', 3, 'Through the Thirds', '262D', 'campaign_act3', ACT_3),
  act('act4_citadel', 4, 'The Sixteenth Citadel', '262D', 'campaign_complete', ACT_4),
  act('act5_thaw', 5, 'The Twenty-Eighth Night', '263D', 'campaign_act5', ACT_5, 2),
  act('act6_skyward', 6, 'The Skyward Crossing', '263D', undefined, ACT_6, 2),
  act('tales', 7, 'Travelers\' Tales', 'tales', 'campaign_tales', TALES),
];
const freezeMission = m => freeze({ ...m, phases: freeze([...m.phases]) });
const built = ACT_TABLE.map(a => a.missions.map((m, index) => freezeMission({ ...m, act: a.id, era: a.era, index })));

/** The acts in order, each with the ids of its missions. */
export const CAMPAIGN_ACTS = freeze(ACT_TABLE.map(a => freeze({ ...a, missions: freeze(a.missions.map(m => m.id)) })));
/** The 23 main missions in order: 15 of Book I, 8 of Book II. The array's entries are replaced when a pack registers. */
export const CAMPAIGN_MISSIONS = built.slice(0, -1).flat();
/** The 6 side expeditions. They need the Traveler's Pack and each opens after a main mission (`after`). */
export const TRAVELER_TALES = built.at(-1);
export const MISSION_BY_ID = Object.fromEntries([...CAMPAIGN_MISSIONS, ...TRAVELER_TALES].map(m => [m.id, m]));
export const MISSION_IDS = freeze(CAMPAIGN_MISSIONS.map(m => m.id));
export const TALE_IDS = freeze(TRAVELER_TALES.map(m => m.id));

export const getMission = id => (typeof id === 'string' && Object.hasOwn(MISSION_BY_ID, id) ? MISSION_BY_ID[id] : null);
/**
 * Who may be played in a mission: the five of the chronicle; with the Traveler's Pack its three; and in Book II and its two
 * tales the Thaw's three as well. That a tale must have given one of those first is the save's own matter.
 */
export const missionHeroes = (mission, travelerPack) => (!travelerPack ? CLASSIC_HEROES
  : [...CLASSIC_HEROES, ...TRAVELER_HEROES, ...(mission?.era === '263D' || usesDoctrine(mission) ? THAW_HEROES : [])]);
export const listActMissions = actId => (CAMPAIGN_ACTS.find(a => a.id === actId)?.missions ?? []).map(id => MISSION_BY_ID[id]);
/** The mission after this one in its own run (main story or tales), or null at the end. */
export function nextMissionId(id) {
  const run = TALE_IDS.includes(id) ? TALE_IDS : MISSION_IDS, at = run.indexOf(id);
  return at < 0 ? null : run[at + 1] ?? null;
}

const done = missions => p => missions.filter(id => p.missions.includes(id)).length;
/** The 13 campaign trophies: all fed by recordExternal('campaign_progress', store.progress()). value(progress) counts to target. */
export const CAMPAIGN_ACHIEVEMENT_EVENTS = freeze([
  ...ACT_TABLE.filter(a => a.id !== 'tales' && a.trophy).map(a => ({ id: a.trophy, target: 1, value: p => +(done(a.missions.map(m => m.id))(p) === a.missions.length) })),
  { id: 'campaign_records', target: 12, value: p => RECORD_IDS.slice(0, 12).filter(id => p.records.includes(id)).length }, // Book I's, as they were earned before there was a second
  { id: 'campaign_iron_vow', target: 1, value: p => +p.ironVow.includes('c12_citadel') },
  { id: 'campaign_tales', target: 4, value: done(TALE_IDS.slice(0, 4)) },
  { id: 'campaign_first_thaw', target: 1, value: done(['c20_first_thaw']) }, // the mission, not its act: a friend's crew may play it alone
  { id: 'campaign_thaw_vow', target: 1, value: p => +p.ironVow.includes('c20_first_thaw') },
  { id: 'campaign_thaw_records', target: 10, value: p => RECORD_IDS.slice(12).filter(id => p.records.includes(id)).length },
  { id: 'campaign_thaw_tales', target: 2, value: done(TALE_IDS.slice(4)) },
].map(e => freeze({ ...e, event: 'campaign_progress' })));

// ---------------------------------------------------------------- mission packs

/** The files later waves add beside this one. Each calls registerMissionPack as it loads. */
export const MISSION_PACK_FILES = freeze(['campaign-prologue.js', 'campaign-act1.js', 'campaign-act2.js', 'campaign-act3.js', 'campaign-act4.js', 'campaign-act5.js', 'campaign-act6.js', 'campaign-tales.js', 'campaign-tales2.js']);
const IDENTITY = ['id', 'act', 'index', 'era'];
const HOOKS = ['onStart', 'onPhase', 'onStep', 'onEvent', 'onOutcome', 'directive', 'medal'];

function check(ok, where, what) {
  if (!ok) throw new TypeError(`Campaign pack: ${where} ${what}`);
}

function checkMission(m) {
  check(Array.isArray(m.phases) && m.phases.length > 0, m.id, 'needs at least one phase');
  const phases = new Set(), ids = new Set();
  const objective = (o, where) => {
    check(isRecord(o) && typeof o.id === 'string' && line(o.label, 200), where, 'has an objective without an id or a label');
    check(Object.hasOwn(MEASURE, o.kind), where, `has an objective of unknown kind "${o.kind}"`);
    check(Number.isFinite(o.target) && o.target >= 0, where, `objective "${o.id}" needs a target`);
    if (['hold'].includes(o.kind)) check(place(o.at), where, `objective "${o.id}" needs a place (at)`);
  };
  for (const o of m.bonus) {
    objective(o, `${m.id} bonus`);
    check(!ids.has(o.id), m.id, `has two bonus objectives called "${o.id}"`);
    ids.add(o.id);
  }
  for (const p of m.phases) {
    const where = `${m.id}/${p?.id}`;
    check(isRecord(p) && typeof p.id === 'string' && line(p.label, 200), where, 'needs an id and a label');
    phases.add(p.id);
    const here = new Set(ids);
    for (const o of p.objectives ?? []) {
      objective(o, where);
      check(!here.has(o.id), where, `uses the objective id "${o.id}" twice (bonus ids count too)`);
      here.add(o.id);
    }
    if (isRecord(p.cradle)) check(place(p.cradle.from) && place(p.cradle.to), where, 'has a cradle without from and to');
  }
  for (const o of [...m.bonus, ...m.phases.flatMap(p => p.objectives ?? [])]) check(o.from === undefined || phases.has(o.from), m.id, `objective "${o.id}" starts from an unknown phase "${o.from}"`);
  for (const k of Object.keys(m.hooks)) check(HOOKS.includes(k) && typeof m.hooks[k] === 'function', m.id, `has an unknown hook "${k}"`);
}

/**
 * missions: [{ id, ...any mission field but act, index and era }]. Each is laid over what is registered for that id, its
 * hooks one by one. The whole pack is checked first, so a bad one throws and changes nothing. Returns the ids.
 */
export function registerMissionPack(missions) {
  check(Array.isArray(missions), 'registerMissionPack', 'takes a list of missions');
  const next = missions.map(def => {
    const base = getMission(def?.id);
    check(base, String(def?.id), 'is not a mission of the campaign');
    const m = { ...base, ...def, hooks: { ...base.hooks, ...def.hooks } };
    for (const k of IDENTITY) m[k] = base[k];
    checkMission(m);
    return freezeMission(m);
  });
  for (const m of next) {
    MISSION_BY_ID[m.id] = m;
    const list = m.act === 'tales' ? TRAVELER_TALES : CAMPAIGN_MISSIONS;
    list[list.findIndex(o => o.id === m.id)] = m;
  }
  return next.map(m => m.id);
}

/**
 * Loads every pack that exists. A pack not written yet is listed in `missing`; one that is there and broken throws.
 * The server, the client and a replay must all have run it before a campaign match is made, or they play different missions.
 */
export async function loadMissionPacks(load = file => import(`./${file}`)) {
  const loaded = [], missing = [];
  for (const file of MISSION_PACK_FILES) {
    try {
      await load(file);
      loaded.push(file);
    } catch (err) {
      const gone = err?.code === 'ERR_MODULE_NOT_FOUND' ? String(err.message).split(' imported from')[0].includes(file)
        : err instanceof TypeError && /dynamically imported module|importing a module/i.test(err.message);
      if (!gone) throw err;
      missing.push(file);
    }
  }
  return { loaded, missing };
}

// ---------------------------------------------------------------- the running mission

const COMMS_MAX = 180;      // letters of one line of speech
const COMMS_QUEUE = 12;     // lines that may wait
const CRADLE_REACH = 130;   // how near a hero carries from
const CRADLE_THREAT = 110;  // how near a foe slows it
const CRADLE_PACE = [0, 0.5, 0.7, 0.85, 0.95, 1];
const BEACON_R = 95;
const HORN_CD = 10;
const HORN_CALLS = freeze({ hearth: 'defend', well: 'core', raid: 'raid', level: 'defend' });
const contexts = new WeakMap();    // state -> ctx, rebuilt at need
const checkpoints = new WeakMap(); // state -> { phaseIndex, json }: never in the state, so never on the wire

function place(at) {
  if (typeof at === 'string') return Object.hasOwn(PLACES, at) ? PLACES[at] : null;
  return Number.isFinite(at?.x) && Number.isFinite(at?.y) ? { x: at.x, y: at.y } : null;
}

const crew = s => s.heroes.filter(h => h.team === s.campaign.team);
const standing = s => crew(s).filter(h => h.alive);
const near = (list, at, r) => list.filter(o => gap(o, at) <= r);
const phaseOf = c => getMission(c.missionId)?.phases[c.phaseIndex] ?? null;

/**
 * What each kind of objective counts. A function of (ctx, objective spec, its public row) giving the number now.
 * Kinds in EVENTS count what happens; `guard` ones may be lost again, so they are only settled at the end.
 */
const MEASURE = {
  kill: tally, night: tally, core: tally, shrine: tally, horn: tally, rout: tally,
  manual: (ctx, o, row) => row.cur,
  timer: ctx => ctx.rt.clock,
  beacon: ctx => (ctx.c.beacons ?? []).filter(b => b.done).length,
  escort: ctx => (ctx.c.cradle ? ctx.c.cradle.progress * 100 : 0),
  build: ({ s, c }, o) => s.structs.filter(st => st.team === c.team && !(st.ttl > 0) && !(st.wait > 0) && (!o.type || st.type === o.type)).length,
  upgrade: ({ s, c }, o) => s.structs.filter(st => st.team === c.team && (st.tier ?? 1) >= (o.tier ?? 2)).length,
  scrap: ({ s, rt }) => crew(s).reduce((n, h) => n + h.stats.scrap, 0) - rt.scrap0,
  raid: ({ s }, o) => {
    const em = s.teams[o.team].ember;
    return s.teams[o.team].alive ? 100 * (1 - em.hp / em.max) : 100;
  },
  hold(ctx, o, row) {
    const at = place(o.at), r = o.r ?? 130, rivals = ctx.s.heroes.some(h => h.alive && h.team !== ctx.c.team && gap(h, at) <= r);
    return row.cur + (near(standing(ctx.s), at, r).length && !rivals ? ctx.dt : 0);
  },
  ember: ({ s, c }) => 100 * s.teams[c.team].ember.hp / s.teams[c.team].ember.max,
  cradle: ({ c, rt }) => (c.cradle ? 100 * c.cradle.hp / c.cradle.max : rt.cradleEnd ?? 100),
  deaths: ({ s }) => crew(s).reduce((n, h) => n + h.stats.deaths, 0),
};
const GUARDS = freeze({ ember: (cur, target) => cur >= target, cradle: (cur, target) => cur >= target, deaths: (cur, target) => cur <= target });
export const OBJECTIVE_KINDS = freeze(Object.keys(MEASURE));

function tally(ctx, o, row) {
  return row.cur + ctx.rt.events.filter(e => counts(ctx, o, e)).length;
}

/** Whether event e is one that objective o counts. */
function counts({ c }, o, e) {
  switch (o.kind) {
    case 'kill': return e.on === 'kill' && (!o.type || e.type === o.type) && (!o.elite || !!e.elite) && (!o.boss || !!sim.ENEMIES[e.type]?.boss);
    case 'night': return e.on === 'dawn';
    case 'core': return e.on === 'capture' && e.team === c.team;
    case 'shrine': return e.on === 'shrine' && e.team === c.team;
    case 'horn': return e.on === 'horn' && (!o.call || e.call === o.call);
    case 'rout': return e.on === 'down' && e.team !== c.team;
    default: return false;
  }
}

const row = o => ({ id: o.id, label: line(o.label, 80), cur: 0, target: o.target, done: false, optional: false });

/** What hooks are given: the match, the mission and everything a hook may do to them. One per state, `dt` and `helpers` renewed each tick. */
function contextFor(s, helpers, dt = 0) {
  let ctx = contexts.get(s);
  if (!ctx) contexts.set(s, ctx = makeContext(s));
  ctx.dt = dt;
  ctx.helpers = helpers ?? sim.campaignHelpers;
  return ctx;
}

function makeContext(s) {
  const ctx = {
    s, dt: 0, helpers: null,
    get c() { return s.campaign; },
    get rt() { return s.campaign.rt; },
    get vars() { return s.campaign.rt.vars; },
    get mission() { return getMission(s.campaign.missionId); },
    get phase() { return phaseOf(s.campaign); },
    get clock() { return s.campaign.rt.clock; },
    get team() { return s.campaign.team; },
    get difficulty() { return difficultyOf(s.campaign); },
    get ember() { return s.teams[s.campaign.team].ember; },
    /** Book II's choice: 'alloy', 'seawall' or 'graft', or undefined. */
    get doctrine() { return s.campaign.doctrine; },
    /** This crew's living heroes. */
    heroes: () => standing(s),
    place,
    random: () => ctx.helpers.rand(s),
    /** Queue one line of speech or several, as campaign-lore.js's getDialogue gives them: { speaker (a key of its SPEAKERS), text, id?, portrait?, tone?, ttl? }. */
    say(lines) {
      const { rt } = ctx;
      for (const l of asList(lines)) {
        const text = line(l?.text, COMMS_MAX);
        if (!text || rt.queue.length >= COMMS_QUEUE) continue;
        const speaker = line(l.speaker, 32) || 'narrator', ttl = clamp(finite(l.ttl, 2.5 + text.length * 0.05), 1, 15);
        rt.queue.push({ id: line(l.id, 48) || `line_${++rt.lines}`, speaker, portrait: line(l.portrait, 32) || speaker, tone: line(l.tone, 16) || 'calm', text, ttl, maxTtl: ttl });
      }
    },
    /** Show a cutscene: { id, at | camX, camY, title?, subtitle?, speaker?, ttl?, skippable? }. The match stands still while it plays. */
    cutscene(def) {
      const at = place(def.at) ?? { x: finite(def.camX, ctx.ember.x), y: finite(def.camY, ctx.ember.y) }, ttl = clamp(finite(def.ttl, 5), 0.5, 30);
      ctx.c.cutscene = { id: line(def.id, 48) || 'cutscene', camX: at.x, camY: at.y, title: line(def.title, 60), subtitle: line(def.subtitle, COMMS_MAX), speaker: line(def.speaker, 32), ttl, maxTtl: ttl, skippable: def.skippable !== false };
    },
    /** Name a film for the client to play. It stays named until the next phase. */
    film(id) { if (Object.hasOwn(CAMPAIGN_FILMS, id)) ctx.c.film = id; },
    /** End this phase now, or go to a named one. Takes effect at the end of the tick. */
    next(phaseId) {
      const i = phaseId === undefined ? ctx.c.phaseIndex + 1 : ctx.mission.phases.findIndex(p => p.id === phaseId);
      if (i >= 0) ctx.rt.go = i;
    },
    win() { ctx.rt.go = ctx.mission.phases.length; },
    fail(reason = 'The hold fell') { ctx.rt.failed ??= line(reason, 80) || 'The hold fell'; },
    /** Change an objective's row: { cur, target, label, done }. The way a `manual` one moves. */
    objective(id, change) {
      const o = ctx.c.objectives.find(v => v.id === id);
      if (!o) return null;
      for (const k of ['cur', 'target']) if (Number.isFinite(change?.[k])) o[k] = change[k];
      if (change?.label) o.label = line(change.label, 80);
      if (typeof change?.done === 'boolean') o.done = change.done;
      else if (o.cur >= o.target) o.done = true;
      return o;
    },
    /** Spawn AI enemies: { types: { skitter: 4 } | ['skitter'], near: 'cradle' | 'team' | 'hold' | place, radius?, elite?, team? }. */
    spawnWave: def => spawnWave(ctx, def),
    startCradle: def => startCradle(ctx, def),
    hurtCradle: n => campaignHurtCradle(s, n),
    healCradle(n) { const k = ctx.c.cradle; if (k) k.hp = Math.min(k.max, k.hp + finite(n)); },
    unlockRecord(id) { if (ALL_RECORDS.includes(id) && !ctx.c.unlockedRecords.includes(id)) ctx.c.unlockedRecords.push(id); },
    checkpoint: () => createCheckpoint(s),
    /** Put this crew's heroes round a place. */
    rally(at) {
      const to = place(at);
      if (to) crew(s).forEach((h, k) => { const a = k * 2 * Math.PI / TEAM_SIZE; Object.assign(h, { x: to.x + Math.cos(a) * 70, y: to.y + Math.sin(a) * 70 }); h.drift = undefined; });
    },
    scrap(n) { const T = s.teams[ctx.team]; T.scrap = Math.max(0, T.scrap + Math.round(finite(n))); },
    /** Give a Relic to one hero, or to the whole crew. */
    relic(id, hero) { for (const h of hero ? [hero] : crew(s)) if (sim.RELIC_IDS.includes(id) && !h.relics.includes(id)) ctx.helpers.grantRelic(h, id); },
  };
  return ctx;
}

function spawnWave(ctx, def) {
  const { s, c, helpers } = ctx, types = Array.isArray(def.types) ? def.types : Object.entries(def.types ?? {}).flatMap(([type, n]) => Array(n).fill(type));
  const cradle = c.cradle ?? null, lead = standing(s)[0];
  const at = def.near === 'cradle' ? cradle ?? ctx.ember : def.near === 'team' ? lead ?? ctx.ember : place(def.near) ?? ctx.ember;
  const bearing = ctx.random() * Math.PI * 2, radius = finite(def.radius, 430), out = [];
  for (const [i, type] of types.entries()) {
    if (!Object.hasOwn(sim.ENEMIES, type) || s.enemies.length >= 120) continue;
    const a = bearing + (i - (types.length - 1) / 2) * 0.16;
    out.push(helpers.spawnEnemy(s, type, def.team ?? c.team, at.x + Math.cos(a) * radius, at.y + Math.sin(a) * radius, def.elite ?? null));
  }
  return out;
}

function startCradle(ctx, def) {
  const { c, rt } = ctx, fx = holdEffects(c.upgrades);
  const path = [def.from, ...asList(def.via), def.to].map(place);
  if (path.some(p => !p)) return;
  const max = Math.round(finite(def.hp, 1200) * ctx.difficulty.cradleHp * (1 + (fx.cradleHp ?? 0)));
  c.cradle = { x: path[0].x, y: path[0].y, hp: max, max, progress: 0, carriers: 0 };
  Object.assign(rt, { path, pace: finite(def.speed, 42) * (1 + (fx.cradleSpeed ?? 0)), travelled: 0 });
}

function moveCradle(ctx) {
  const { s, c, rt, dt } = ctx, k = c.cradle;
  if (!k || k.hp <= 0) return;
  const hands = near(standing(s), k, CRADLE_REACH).length, foes = near(s.enemies, k, CRADLE_THREAT).length;
  k.carriers = hands;
  if (!foes && hands) k.hp = Math.min(k.max, k.hp + 4 * dt);
  const legs = rt.path.slice(1).map((p, i) => gap(rt.path[i], p)), length = legs.reduce((n, v) => n + v, 0);
  if (k.progress >= 1 || !length) return;
  rt.travelled = Math.min(length, rt.travelled + rt.pace * CRADLE_PACE[Math.min(hands, 5)] * (foes ? 0.5 : 1) * dt);
  let left = rt.travelled, i = 0;
  while (i < legs.length - 1 && left > legs[i]) left -= legs[i++];
  const t = legs[i] ? left / legs[i] : 1, a = rt.path[i], b = rt.path[i + 1];
  Object.assign(k, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, progress: rt.travelled / length });
}

function lightBeacons(ctx) {
  const { s, c, rt, dt } = ctx, specs = ctx.phase.beacons ?? [];
  for (const b of c.beacons ?? []) {
    if (b.done) continue;
    const spec = specs.find(o => o.id === b.id);
    if (!near(standing(s), b, spec?.r ?? BEACON_R).length) continue;
    b.prog = Math.min(1, (b.prog ?? 0) + dt / (spec?.hold ?? 3));
    if (b.prog < 1) continue;
    b.done = true;
    b.prog = undefined;
    rt.events.push({ on: 'beacon', id: b.id });
  }
}

/** Repeat tonight's pack, less its Tyrant, later in the night. It goes in the sim's own spawn queue, so dawn waits for it. */
function queueSurges({ s, rt, phase }) {
  if (!phase.surges || s.phase !== 'night' || rt.surged === s.wave) return;
  rt.surged = s.wave;
  const first = s.spawn.filter(sp => !sim.ENEMIES[sp.type].boss);
  for (let n = 1; n <= phase.surges.count; n++) s.spawn.push(...first.map(sp => ({ ...sp, at: sp.at + n * phase.surges.every })));
  s.spawn.sort((a, b) => a.at - b.at);
}

function runWaves(ctx) {
  const { rt } = ctx;
  for (const [i, w] of (ctx.phase.waves ?? []).entries()) {
    const sent = rt.waves[i] ?? 0, most = w.count ?? (w.every ? Infinity : 1);
    if (sent >= most || rt.clock < (w.at ?? 0) + sent * (w.every ?? 0)) continue;
    rt.waves[i] = sent + 1;
    spawnWave(ctx, w);
  }
}

/** Runs the triggers of the phase and of the mission that this tick's events set off. Each goes off once. */
function runTriggers(ctx) {
  const { c, rt, mission, phase } = ctx;
  for (const [scope, list] of [[phase.id, phase.triggers ?? []], ['*', mission.triggers]]) {
    for (const [i, t] of list.entries()) {
      const key = `${scope}:${i}`;
      if (rt.fired.includes(key)) continue;
      let hit;
      if (t.on === 'time') hit = rt.clock >= t.at;
      else if (t.on === 'progress') hit = !!c.cradle && c.cradle.progress * 100 >= t.at;
      else if (t.on === 'ember') hit = 100 * ctx.ember.hp / ctx.ember.max <= t.at;
      else {
        const seen = rt.events.filter(e => e.on === t.on && (!t.type || e.type === t.type) && (!t.id || e.id === t.id) && (!t.side || (e.team === c.team) === (t.side === 'own'))).length;
        if (seen) rt.seen[key] = (rt.seen[key] ?? 0) + seen;
        hit = seen && rt.seen[key] >= (t.count ?? 1);
      }
      if (!hit) continue;
      rt.fired.push(key);
      if (t.say) ctx.say(t.say);
      if (t.cutscene) ctx.cutscene(t.cutscene);
      if (t.film) ctx.film(t.film);
      if (t.record) ctx.unlockRecord(t.record);
      if (t.spawn) ctx.spawnWave(t.spawn);
      if (t.next) ctx.next(t.next === true ? undefined : t.next);
    }
  }
}

function measure(ctx) {
  const { s, c, rt, phase, mission } = ctx;
  for (const o of [...(phase.objectives ?? []), ...mission.bonus]) {
    const v = c.objectives.find(x => x.id === o.id), guard = GUARDS[o.kind];
    if (!v || (v.done && !guard)) continue;
    const cur = MEASURE[o.kind](ctx, o, v);
    if (guard) { // from: the phase a guard starts to count in. Until then it holds, whatever its number says.
      const pending = o.from ? mission.phases.findIndex(p => p.id === o.from) > c.phaseIndex : false;
      Object.assign(v, { cur, done: pending || guard(cur, v.target) });
    }
    else {
      v.cur = clamp(cur, 0, v.target);
      // orElse: 'dusk': an errand of the day. Night comes whether it was done or not; a missed one is only a missed one. A phase may also begin after dusk.
      if (v.cur >= v.target - 1e-6) v.done = true;
      else if (o.orElse === 'dusk' && s.phase === 'night') rt.missed[o.id] = true;
    }
  }
}

function runComms(c, rt, dt) {
  if (c.comms && (c.comms.ttl -= dt) <= 0) c.comms = undefined;
  if (!c.comms && rt.queue.length) c.comms = rt.queue.shift();
}

/** Whether the day waits for the phase. */
const holdsDay = (s, phase) => s.phase === 'day' && (phase.clock === 'held' || (phase.clock === 'objective' && !!(s.core || s.shrine)));

/** Keep what the phase left behind: its optional objectives, and how the cradle came in. */
function leavePhase(ctx) {
  const { c, rt, phase } = ctx;
  for (const o of phase.objectives ?? []) {
    const v = c.objectives.find(x => x.id === o.id);
    if (v.done) v.label = line(o.label, 80); // a count that ran in the label is over
    rt.results.push({ id: o.id, label: v.label, cur: v.cur, target: v.target, done: v.done, optional: o.optional === true || !!o.orElse });
  }
  if (c.cradle) rt.cradleEnd = 100 * c.cradle.hp / c.cradle.max;
  ctx.mission.hooks.onPhase?.(ctx, { phase, entering: false });
}

function enterPhase(ctx, index) {
  const { s, c, rt, mission } = ctx, phase = mission.phases[index];
  const kept = c.objectives.filter(v => mission.bonus.some(o => o.id === v.id));
  Object.assign(c, { phaseIndex: index, phaseLabel: line(phase.label, 60) });
  Object.assign(rt, { clock: 0, waves: [], missed: {}, go: null, emberHp: ctx.ember.hp });
  c.objectives = [...(phase.objectives ?? []).map(o => ({ ...row(o), optional: o.optional === true })), ...kept];
  c.film = undefined;
  c.beacons = undefined;
  if (phase.beacons) c.beacons = phase.beacons.map(b => ({ id: b.id, ...(place(b.at) ?? { x: b.x, y: b.y }), label: line(b.label, 40), kind: b.kind ?? 'beacon', done: false, prog: undefined }));
  if (phase.cradle !== 'keep') c.cradle = undefined;
  if (isRecord(phase.cradle)) startCradle(ctx, phase.cradle);
  if (phase.rally) ctx.rally(phase.rally);
  if (phase.begin === 'night' && s.phase === 'day') ctx.helpers.startNight(s);
  if (phase.begin === 'day' && s.phase === 'night') {
    s.enemies = [];
    s.spawn = [];
    ctx.helpers.startDay(s);
  }
  queueSurges(ctx);
  if (phase.film) ctx.film(phase.film);
  if (phase.cutscene) ctx.cutscene(phase.cutscene);
  ctx.say(phase.say);
  mission.hooks.onPhase?.(ctx, { phase, entering: true });
  c.clock = holdsDay(s, phase) ? 'held' : undefined; // now, not at the next tick: an opening cutscene would leave the day open to a skip
  if (phase.checkpoint !== false) createCheckpoint(s);
}

/** Whether this phase has nothing left to ask. With nothing asked at all, it ends when nothing is being said or shown. */
function phaseDone({ c, rt, phase }) {
  const asked = (phase.objectives ?? []).filter(o => o.optional !== true && !GUARDS[o.kind]);
  if (!asked.length) return !phase.wait && !c.comms && !rt.queue.length && !c.cutscene;
  return asked.every(o => rt.missed[o.id] || c.objectives.find(v => v.id === o.id)?.done);
}

function finish(ctx, outcome, reason) {
  const { s, c, rt, mission } = ctx;
  c.outcome = outcome;
  if (outcome === 'victory') {
    for (const id of mission.records) ctx.unlockRecord(id);
    c.medal = medalFor(s);
    if (mission.film?.end) ctx.film(mission.film.end);
  } else {
    rt.failed = reason;
    c.failure = reason;
  }
  c.cutscene = undefined;
  mission.hooks.onOutcome?.(ctx, outcome);
  s.phase = 'over';
  s.winner = outcome === 'victory' ? c.team : -1;
}

/** Gold: every optional objective, and no checkpoint used. Silver: half of them. Bronze: the mission. */
function medalFor(s) {
  const { rt } = s.campaign, optional = resultsOf(s.campaign).filter(o => o.optional), won = optional.filter(o => o.done).length;
  const own = getMission(s.campaign.missionId).hooks.medal?.(contextFor(s));
  if (MEDALS.includes(own)) return own;
  if (won === optional.length && !rt.retries) return 'gold';
  return won * 2 >= optional.length ? 'silver' : 'bronze';
}

/** Every objective the mission has asked so far: the phases left behind, then the rows on show. */
const resultsOf = c => [...(c.rt?.results ?? []), ...c.objectives.filter(v => !c.rt?.results.some(r => r.id === v.id && r.label === v.label)).map(v => ({ ...v }))];

/**
 * One tick of the mission, at the end of step(): the sim has moved everything and dawn has been decided, but no Ember
 * has been struck off yet. helpers: sim.js's campaignHelpers (the default).
 */
export function campaignStepHook(s, dt = 1 / 60, helpers) {
  const c = s?.campaign;
  if (!c || c.outcome || !getMission(c.missionId)) return;
  const ctx = contextFor(s, helpers, dt), { rt, mission } = ctx;
  if (c.cutscene) { // the match stands still: campaignBegin has already stopped the sim this tick
    if ((c.cutscene.ttl -= dt) <= 0) c.cutscene = undefined;
    return;
  }
  const phase = ctx.phase;
  rt.clock += dt;
  rt.time += dt;
  rt.hornCd = Math.max(0, rt.hornCd - dt);

  if (s.phase !== rt.sky) {
    rt.sky = s.phase;
    rt.events.push({ on: s.phase === 'night' ? 'dusk' : 'dawn', wave: s.wave });
    if (s.phase === 'night') queueSurges(ctx);
    if (s.phase === 'night') s.eclipse = mission.eclipse?.night === s.wave ? mission.eclipse.id : null; // the story's moons, not the draw's
    else c.level += mission.climb;
  }
  if (c.canonLock) s.convoySpawned = true; // the convoys are the travelers' story
  if (s.shrine && !s.shrine.prog) s.shrine.kind = mission.shrine ?? (c.canonLock && s.shrine.kind === 'merchant_anvil' ? 'blood_altar' : s.shrine.kind);
  const held = holdsDay(s, phase);
  if (held) s.timer += dt; // put back what step() took
  if (held) c.clock = 'held';
  else c.clock = undefined;

  const safe = phase.emberSafe ?? !!c.cradle;
  if (safe) ctx.ember.hp = Math.max(ctx.ember.hp, rt.emberHp);
  moveCradle(ctx);
  lightBeacons(ctx);
  runWaves(ctx);
  mission.hooks.onStep?.(ctx, dt);
  phase.onStep?.(ctx, dt);
  for (const e of [...rt.events]) mission.hooks.onEvent?.(ctx, e);
  runTriggers(ctx);
  measure(ctx);
  rt.events = [];
  runComms(c, rt, dt);

  if (ctx.ember.hp <= 0) ctx.fail('The Ember went out');
  else if (c.cradle && c.cradle.hp <= 0) ctx.fail('The cradle fell');
  else if (phase.limit && rt.clock >= phase.limit) ctx.fail('Too late');
  if (rt.failed) return finish(ctx, 'defeat', rt.failed);
  const to = rt.go ?? (phaseDone(ctx) ? c.phaseIndex + 1 : null);
  if (to === null) return;
  leavePhase(ctx);
  if (to < mission.phases.length) enterPhase(ctx, to);
  else finish(ctx, 'victory');
}

// ---------------------------------------------------------------- what sim.js calls (each only while s.campaign is set)

/** A checkpoint keeps a bad start as it was, so each retry takes a tenth off the Tide, down to half. A snapshot has no `rt`. */
const ease = s => Math.max(0.5, 1 - 0.1 * (s.campaign.rt?.retries ?? 0));
/** How hard tonight is, in place of the night's number. */
export const campaignLevel = s => s.campaign.level;
/** The mission's own Thaw creatures, for a night's pack. */
export const campaignRisen = s => getMission(s.campaign.missionId)?.risen ?? [];
/** The Tyrant of this fifth night: undefined leaves it to the sim, null is none. */
export const campaignBoss = s => getMission(s.campaign.missionId)?.boss;
/** True while only the kit of the first book is about: the canon lock is on and the mission does not open the Thaw's. */
export const classicKit = s => !!s?.campaign?.canonLock && !getMission(s.campaign.missionId)?.thawKit;
export const campaignEnemyDmg = s => difficultyOf(s.campaign).enemyDmg * ease(s);
export const campaignScrap = (s, T) => (s.teams[s.campaign.team] === T ? difficultyOf(s.campaign).scrap : 1);

/** The sim says something happened. Kept until the end of the tick. Events: see the spec. */
export function campaignEvent(s, on, data) {
  s.campaign.rt.events.push({ on, ...data });
}
const FX_EVENTS = ['power', 'capture', 'shrine', 'down', 'convoy', 'goldrush', 'unity'];
export function campaignFx(s, on, team, owner) {
  if (FX_EVENTS.includes(on)) campaignEvent(s, on, { team, ...(owner !== undefined && { owner }) });
}

/** The difficulty's share of an AI enemy's health; def is its row of ENEMIES. */
export const campaignEnemyHp = (s, def) => difficultyOf(s.campaign)[def.boss ? 'bossHp' : 'enemyHp'] * ease(s);

/** The cradle, when it is what this AI enemy goes for: always, but for a hero right beside it. */
export function campaignPrey(s, e) {
  const k = s.campaign.cradle;
  if (!k || e.team !== s.campaign.team || s.heroes.some(h => h.alive && gap(h, e) < 75)) return null;
  return { kind: 'cradle', x: k.x, y: k.y };
}

export function campaignHurtCradle(s, dmg) {
  const k = s.campaign.cradle;
  if (k) k.hp = Math.max(0, k.hp - finite(dmg));
}

const ORDER = 'campaign_';
const ORDER_WORDS = freeze({ advance_comms: { type: 'advanceComms' }, skip_cutscene: { type: 'skipCutscene' }, retry_checkpoint: { type: 'retryCheckpoint' }, toggle_pack: { type: 'toggleTravelerPack' },
  ...Object.fromEntries(Object.keys(HORN_CALLS).map(call => [`horn_${call}`, { type: 'triggerHorn', call }])) });
/**
 * An action as a word for an input's `ping`. The server gives it to the sim that way, so it happens inside step() and a
 * replay, which keeps each input's ping, repeats it on the same tick. A client cannot send one: readInput takes only PINGS.
 */
export function campaignOrderWord(action) {
  const a = readAction(action), found = Object.entries(ORDER_WORDS).find(([, o]) => o.type === a?.type && (o.call ?? null) === (a.call ?? null));
  return found ? ORDER + found[0] : null;
}

/** The start of step(): does the orders in the inputs. True while a cutscene plays, when the rest of the step is skipped. */
export function campaignBegin(s, inputs, dt) {
  for (const h of s.heroes) {
    const word = inputs?.[h.i]?.ping;
    if (typeof word !== 'string' || !word.startsWith(ORDER)) continue;
    const action = own(ORDER_WORDS, word.slice(ORDER.length));
    if (action) applyCampaignAction(s, h.i, action, true); // the server checked who may before it wrote the word
  }
  if (!s.campaign.cutscene) return false;
  campaignStepHook(s, dt);
  return true;
}

/** s.campaign as the clients get it: rounded, no `rt`, nothing that is not in use. */
export function campaignSnapshot(s) {
  const c = s.campaign, { cradle: k, cutscene: x } = c;
  return {
    missionId: c.missionId, act: c.act, era: c.era, team: c.team, difficulty: c.difficulty, level: c.level, phaseIndex: c.phaseIndex, phaseLabel: c.phaseLabel,
    objectives: c.objectives.map(o => ({ id: o.id, label: o.label, cur: Math.floor(o.cur + 1e-6), target: o.target, done: o.done, optional: o.optional })),
    cradle: k && { x: r2(k.x), y: r2(k.y), hp: Math.ceil(k.hp), max: k.max, progress: Math.round(k.progress * 1000) / 1000, carriers: k.carriers },
    beacons: c.beacons?.map(b => ({ id: b.id, x: b.x, y: b.y, label: b.label, kind: b.kind, done: b.done, prog: b.prog && r2(b.prog) })),
    comms: c.comms && { ...c.comms, ttl: r2(c.comms.ttl), maxTtl: r2(c.comms.maxTtl) },
    cutscene: x && { ...x, ttl: r2(x.ttl) }, film: c.film, clock: c.clock,
    checkpointPhase: c.checkpointPhase, checkpointReady: c.checkpointReady, outcome: c.outcome, failure: c.failure, medal: c.medal,
    unlockedRecords: c.unlockedRecords, travelerPack: c.travelerPack, upgrades: c.upgrades, canonLock: c.canonLock, doctrine: c.doctrine, levelBy: c.levelBy,
  };
}

// ---------------------------------------------------------------- making a match

function closeTeam(s, k) {
  Object.assign(s.teams[k], { alive: false });
  s.teams[k].ember.hp = 0;
  for (const h of s.heroes) if (h.team === k) Object.assign(h, { hp: 0, alive: false, out: true });
}

/** Up to n Walls on the side of the Ember that faces mid-map, where nothing stands yet. */
function raiseWalls(s, team, n) {
  const em = s.teams[team].ember, facing = Math.atan2(PLACES.well.y - em.y, PLACES.well.x - em.x);
  for (let i = 0; i < n; i++) {
    const a = facing + (i - (n - 1) / 2) * 0.45, cx = sim.cellOf(em.x + Math.cos(a) * 190), cy = sim.cellOf(em.y + Math.sin(a) * 190);
    if (!sim.structAt(s, cx, cy) && sim.inArena(cx * sim.CELL + 20, cy * sim.CELL + 20, 20)) sim.addStruct(s, 'wall', team, cx, cy);
  }
}

/**
 * A new match of a mission. opts is a launch (sanitizeCampaignLaunch's shape) and heroChoices, as createGame takes them,
 * keyed by hero slot. createGame(seed, { campaign: launch, heroChoices }) comes here, so a replay's opts bring it back.
 */
export function createCampaignGame(seed = 1, opts = {}) {
  const launch = sanitizeCampaignLaunch(opts);
  if (!launch) throw new Error('unknown_mission');
  const mission = getMission(launch.missionId), d = DIFFICULTIES[launch.difficulty], fx = holdEffects(launch.upgrades);
  const kinds = missionHeroes(mission, launch.travelerPack);
  const choices = { [launch.slot]: launch.heroKind && { kind: launch.heroKind, aspect: launch.aspect }, ...opts.heroChoices }, heroChoices = {};
  for (let k = 0; k < TEAM_SIZE; k++) {
    const slot = mission.team * TEAM_SIZE + k, pick = own(choices, slot);
    if (kinds.includes(pick?.kind)) heroChoices[slot] = { kind: pick.kind, aspect: aspectIn(mission, pick.kind, pick.aspect) };
  }
  const s = sim.createGame(seed, {
    map: mission.map, stake: Math.max(d.stake, mission.minStake ?? 0), citadel: mission.citadel, heroChoices,
    mutators: { dayLength: mission.dayLength, startScrap: clamp(Math.round(mission.scrap * d.scrap + (fx.scrap ?? 0)), 0, 500), pvp: mission.pvp, waveScale: mission.waveScale },
  });
  const { team } = mission;
  for (let k = 0; k < s.teams.length; k++) if (k !== team && !mission.rivals.includes(k) && s.teams[k].alive) closeTeam(s, k);
  s.wave = mission.wave;
  s.onlyEclipse = mission.eclipse?.id ?? 'blood_moon'; // no draw may bring one that changes the pack; campaignStepHook says which nights have one
  if (!launch.travelerPack) s.disabledStructs = [...TRAVELER_STRUCTS, ...THAW_STRUCTS].filter(id => !mission.works.includes(id));

  s.campaign = {
    missionId: mission.id, act: mission.act, era: mission.era, team, difficulty: d.id, level: mission.level, phaseIndex: 0, phaseLabel: '',
    objectives: mission.bonus.map(o => ({ ...row(o), optional: true })),
    cradle: undefined, beacons: undefined, comms: undefined, cutscene: undefined, film: undefined, clock: undefined, // undefined while off, never deleted (sim.js)
    checkpointPhase: 0, checkpointReady: false, outcome: null, failure: undefined, medal: 'none', unlockedRecords: [],
    travelerPack: launch.travelerPack, upgrades: launch.upgrades, canonLock: !launch.travelerPack, doctrine: launch.doctrine, levelBy: undefined,
    rt: { vars: {}, clock: 0, time: 0, sky: 'day', events: [], queue: [], lines: 0, waves: [], fired: [], seen: {}, missed: {}, results: [], retries: 0, hornCd: 0, scrap0: 0, go: null, emberHp: 0 },
  };
  const ctx = contextFor(s), em = ctx.ember;
  em.max += fx.emberHp ?? 0;
  em.hp = em.max;
  for (const h of crew(s)) {
    h.hp = h.max = Math.round(h.max * (1 + (fx.heroHp ?? 0)));
    h.ult = fx.ult ?? 0;
    if (fx.damage) h.damageDealtMult = 1 + fx.damage;
    if (fx.taken) h.damageTakenMult = 1 + fx.taken;
    if (fx.works) h.buildMult = 1 + fx.works;
  }
  for (const h of s.heroes) {
    if (h.out) continue;
    const pool = (mission.thawKit ? [...CLASSIC_RELICS, ...THAW_RELICS] : CLASSIC_RELICS).filter(id => !h.relics.includes(id));
    for (let n = 0; n < mission.kit; n++) ctx.helpers.grantRelic(h, pool.splice(Math.floor(ctx.random() * pool.length), 1)[0]);
  }
  for (const id of launch.relicVault) ctx.relic(id, s.heroes[launch.slot]);
  // The Graft's: the last Relic each carries, so a hero's own from the Vault before one of the kit. No draw, so the seed's match is as it was.
  if (doctrineEffect(s, team, 'empower')) for (const h of crew(s)) if (h.relics.length) ctx.helpers.grantRelic(h, h.relics.at(-1), true);
  mission.hooks.onStart?.(ctx);
  if (!s.disabledStructs?.includes('wall')) raiseWalls(s, team, fx.walls ?? 0);
  enterPhase(ctx, 0);
  if (mission.film?.start) {
    ctx.film(mission.film.start);
    createCheckpoint(s);
  }
  return s;
}

// ---------------------------------------------------------------- checkpoints

/** Keeps the match as it stands, outside the state. One a match: the newest. */
export function createCheckpoint(s) {
  const c = s?.campaign;
  if (!c || c.outcome) return false;
  Object.assign(c, { checkpointPhase: c.phaseIndex, checkpointReady: true });
  checkpoints.set(s, { phaseIndex: c.phaseIndex, json: JSON.stringify(s) });
  return true;
}

/** The checkpoint behind a state, or with `kept` sets it: for a replay's copy of that state, which JSON leaves without one. */
export const checkpointOf = (s, kept) => (kept ? void checkpoints.set(s, kept) : checkpoints.get(s));

/**
 * Puts the match back to its checkpoint, in the same object. Ids and s.sv go on from where they are, never back: a
 * client tells things apart by id, and sim.js's caches by s.sv. The hero relics, Scrap and clock are the checkpoint's; the
 * cradle, or with none the Ember, comes back whole.
 */
export function restoreCheckpoint(s) {
  const kept = checkpoints.get(s);
  if (!kept || !s.campaign) return false;
  const { sv, nextId } = s, retries = s.campaign.rt.retries + 1, c = s.campaign, back = sim.reshape(JSON.parse(kept.json));
  for (const k of Object.keys(s)) if (!(k in back)) s[k] = undefined; // not deleted: sim.js keeps one layout for the state
  Object.assign(s, back, { sv: Math.max(sv, back.sv) + 1, nextId: Math.max(nextId, back.nextId) });
  for (const k of Object.keys(c)) c[k] = back.campaign[k]; // the same record, so its layout stays too
  for (const k of Object.keys(back.campaign)) c[k] = back.campaign[k];
  c.beacons = c.beacons?.map(b => ({ ...b, prog: b.prog })); // JSON left prog out
  s.campaign = c;
  c.rt.retries = retries;
  const fire = s.campaign.cradle ?? s.teams[s.campaign.team].ember;
  fire.hp = fire.max;
  return true;
}

// ---------------------------------------------------------------- bots

/**
 * Where the mission wants bot `i`, or null for its own judgement. { x, y, stopAt, transit } is a place to be (transit:
 * go straight there, shooting but not stopping to duel); { call } acts as that ping would, unless a player has called.
 * Reads only the state. A bot that is hurt ignores the place and looks after itself.
 */
export function campaignBotDirective(s, i) {
  const c = s.campaign, h = s.heroes[i], mission = c && getMission(c.missionId);
  if (!mission || c.outcome || !h) return null;
  const own = mission.hooks.directive?.(contextFor(s), h);
  if (own !== undefined) return own;
  if (h.team !== c.team) return null;
  const phase = mission.phases[c.phaseIndex], k = i % TEAM_SIZE, a = k * 2 * Math.PI / TEAM_SIZE;
  if (!phase) return null; // a browser asks this too, and without its mission pack it knows no later phase
  const go = (at, stopAt, transit = true) => ({ x: at.x, y: at.y, stopAt, transit });
  for (const o of phase.objectives ?? []) {
    const v = c.objectives.find(x => x.id === o.id);
    if (!v || v.done || c.rt?.missed?.[o.id]) continue;
    if (o.kind === 'escort' && c.cradle) return go({ x: c.cradle.x + Math.cos(a) * 60, y: c.cradle.y + Math.sin(a) * 60 }, 25);
    if (o.kind === 'hold') {
      const at = place(o.at);
      return go({ x: at.x + Math.cos(a) * 45, y: at.y + Math.sin(a) * 45 }, 25);
    }
    if (o.kind === 'beacon') {
      const dark = (c.beacons ?? []).filter(b => !b.done);
      if (dark.length) return go(dark[k % dark.length], 40);
    }
    if (s.phase !== 'day') continue;
    if (o.kind === 'shrine' && s.shrine && k !== 3) return go(s.shrine, 60);
    if (o.kind === 'core') return s.core ? { call: 'core' } : null;
    if (o.kind === 'raid' && s.teams[o.team].alive) return { call: 'raid' };
  }
  return phase.call && s.phase === 'day' ? { call: phase.call } : null;
}

// ---------------------------------------------------------------- what players may ask for

/** The host's alone, but for the horn: anyone seated may blow it. */
export const HOST_ACTIONS = freeze(['advanceComms', 'skipCutscene', 'retryCheckpoint', 'requestNext', 'toggleTravelerPack']);

/** An action from the wire, rebuilt: { type, call? }, or null. A bare type is understood too. */
export function readAction(raw) {
  const type = typeof raw === 'string' ? raw : own(raw, 'type');
  if (type === 'triggerHorn') {
    const call = own(raw, 'call') ?? 'hearth';
    return typeof call === 'string' && Object.hasOwn(HORN_CALLS, call) ? { type, call } : null;
  }
  return HOST_ACTIONS.includes(type) ? { type } : null;
}

/** Why this player may not do this now, or null if they may. Changes nothing. */
export function campaignActionError(s, slot, raw, isHost = false) {
  const c = s?.campaign, action = readAction(raw), h = s?.heroes[slot];
  if (!c) return 'no_campaign';
  if (!action) return 'bad';
  if (!h || h.team !== c.team) return 'not_seated';
  if (HOST_ACTIONS.includes(action.type) && !isHost) return 'not_host';
  switch (action.type) {
    case 'advanceComms': return c.comms ? null : 'nothing_said';
    case 'skipCutscene': return !c.cutscene ? 'no_cutscene' : c.cutscene.skippable ? null : 'not_skippable';
    case 'retryCheckpoint': return c.outcome === 'victory' ? 'won' : checkpoints.has(s) ? null : 'no_checkpoint';
    case 'requestNext': {
      const next = getMission(nextMissionId(c.missionId));
      return c.outcome !== 'victory' ? 'not_won' : !next ? 'last_mission' : usesDoctrine(next) && !c.doctrine ? 'doctrine' : null; // only a save can say which
    }
    case 'triggerHorn': return c.outcome ? 'over' : !getMission(c.missionId).horns.includes(action.call) ? 'no_such_call' : c.rt.hornCd > 0 ? 'cooling' : null;
    default: return c.act === 'tales' ? 'tales_need_it' : null; // toggleTravelerPack
  }
}

/** Does it. Returns { ok: true, type, ... } or { ok: false, error }. requestNext only names the mission: starting it is the server's. */
export function applyCampaignAction(s, slot, raw, isHost = false) {
  const error = campaignActionError(s, slot, raw, isHost);
  if (error) return { ok: false, error };
  const action = readAction(raw), c = s.campaign, result = { ok: true, type: action.type };
  switch (action.type) {
    case 'advanceComms':
      c.comms = undefined;
      runComms(c, c.rt, 0);
      break;
    case 'skipCutscene':
      c.cutscene = undefined;
      break;
    case 'retryCheckpoint':
      // The second press of a double click finds the phase only just begun again: nothing to put back, and no retry to count.
      if (c.outcome || !c.rt.retries || c.rt.clock >= 1 || c.phaseIndex !== c.checkpointPhase) restoreCheckpoint(s);
      result.phaseIndex = s.campaign.phaseIndex;
      break;
    case 'requestNext':
      result.missionId = nextMissionId(c.missionId);
      break;
    case 'triggerHorn': {
      const fx = holdEffects(c.upgrades);
      s.teams[c.team].ping = { kind: HORN_CALLS[action.call], ttl: sim.PING_TTL + (fx.hornTtl ?? 0), by: slot };
      if (action.call === 'level') c.levelBy = slot;
      c.rt.hornCd = HORN_CD + (fx.hornCd ?? 0);
      campaignEvent(s, 'horn', { call: action.call, by: slot });
      result.call = action.call;
      break;
    }
    default: // the pack's own missions and heroes: it changes what the next mission may use, never this one's structures or heroes
      c.travelerPack = !c.travelerPack;
      result.travelerPack = c.travelerPack;
  }
  return result;
}

// ---------------------------------------------------------------- the outcome

const MEDAL_PAY = { none: 0, bronze: 1, silver: 1.25, gold: 1.5 };

/** What the mission came to. Works on a state or on a snapshot (which knows only the last phase's objectives). */
export function evaluateCampaignOutcome(s) {
  const c = s?.campaign, mission = c && getMission(c.missionId);
  if (!mission) return null;
  const won = c.outcome === 'victory', heroes = crew(s), sum = k => Math.round(heroes.reduce((n, h) => n + h.stats[k], 0)), em = s.teams[c.team].ember;
  return {
    missionId: mission.id, act: mission.act, difficulty: c.difficulty, outcome: c.outcome, medal: won ? c.medal : 'none',
    objectives: resultsOf(c).map(o => ({ id: o.id, label: o.label, cur: Math.floor(o.cur + 1e-6), target: o.target, done: o.done, optional: o.optional })),
    recordsUnlocked: won ? [...c.unlockedRecords] : [],
    upgradesEarned: won ? HOLD_UPGRADES.filter(u => u.needs.mission === mission.id).map(u => u.id) : [],
    relicRewards: won && c.medal !== 'bronze' ? [...mission.relics] : [],
    packUnlocks: won ? [...mission.pack] : [],
    salvage: won ? Math.round(mission.salvage * difficultyOf(c).salvage * MEDAL_PAY[c.medal]) : 0,
    failure: c.failure ?? null,
    stats: { seconds: Math.round(c.rt?.time ?? s.t), kills: sum('kills'), rivals: sum('pvp'), deaths: sum('deaths'), scrap: sum('scrap'), damage: sum('dmg'), healing: sum('heal'), ember: Math.round(100 * em.hp / em.max), nights: s.wave - mission.wave, retries: c.rt?.retries ?? 0 },
  };
}

// ---------------------------------------------------------------- launches

/** The third Aspect belongs to the classic five, and to the missions that open the Thaw's kit. */
const aspectIn = (mission, kind, aspect) => (aspect === 1 || (aspect === 2 && mission.thawKit && CLASSIC_HEROES.includes(kind)) ? aspect : 0);

/**
 * A startCampaign message (or a launch already clean), rebuilt from scratch, or null when it names no mission. What a
 * player has bought or unlocked is kept in the browser, so it is taken on trust as an Ember Stake is, but only known ids,
 * each once, and no more Relics than the upgrades have shelves for.
 */
export function sanitizeCampaignLaunch(raw) {
  const read = k => own(raw, k), mission = getMission(read('missionId'));
  if (!mission) return null;
  const travelerPack = mission.act === 'tales' || read('travelerPack') === true;
  const upgrades = known(read('upgrades'), HOLD_UPGRADE_IDS, HOLD_UPGRADE_IDS.length), kind = read('heroKind');
  const maxPlayers = whole(read('maxPlayers'), 1, TEAM_SIZE), first = mission.team * TEAM_SIZE;
  const slot = Number.isInteger(read('slot')) && read('slot') >= 0 && read('slot') < 3 * TEAM_SIZE ? first + read('slot') % TEAM_SIZE : first + mission.hero;
  const allowed = missionHeroes(mission, travelerPack).includes(kind);
  return {
    missionId: mission.id, difficulty: difficultyId(read('difficulty')), slotIndex: whole(read('slotIndex'), 0, 2),
    upgrades, relicVault: known(read('relicVault'), travelerPack ? sim.RELIC_IDS : mission.thawKit ? [...CLASSIC_RELICS, ...THAW_RELICS] : CLASSIC_RELICS, vaultSize(upgrades)), travelerPack,
    doctrine: usesDoctrine(mission) && DOCTRINE_IDS.includes(read('doctrine')) ? read('doctrine') : undefined,
    slot, heroKind: allowed ? kind : null, aspect: allowed ? aspectIn(mission, kind, read('aspect')) : 0, maxPlayers, public: maxPlayers > 1 && read('public') === true,
  };
}

// ---------------------------------------------------------------- save slots

export const CAMPAIGN_KEY = 'emberhold-campaign-v1';
export const SAVE_SLOTS = 3;
const SAVE_VERSION = 1;
const SAVE_MAX = 65536;
const RECEIPTS_KEPT = 12;
const PACK_IDS = freeze([...TRAVELER_HEROES, ...TRAVELER_STRUCTS, ...THAW_HEROES, ...THAW_STRUCTS]);
const better = (a, b) => (MEDALS.indexOf(a) >= MEDALS.indexOf(b) ? a : b);
const count = v => whole(v, 0, 1e9);

/** A slot rebuilt from anything: what is missing takes its default, what is unknown goes. null stays an empty slot. */
function cleanSlot(raw) {
  if (!isRecord(raw)) return null;
  const missions = {};
  for (const id of [...MISSION_IDS, ...TALE_IDS]) {
    const m = own(raw.missions, id);
    if (!isRecord(m) || !MEDALS.includes(m.medal) || m.medal === 'none') continue;
    missions[id] = { medal: m.medal, clears: Math.max(1, count(m.clears)), best: count(m.best), ironVow: m.ironVow === true, paid: count(m.paid) };
  }
  const upgrades = known(raw.upgrades, HOLD_UPGRADE_IDS), vault = known(raw.vault, sim.RELIC_IDS);
  return {
    name: line(raw.name, 24) || 'Keeper', born: whole(raw.born, 0, 2 ** 32), difficulty: difficultyId(raw.difficulty),
    travelerPack: raw.travelerPack === true, salvage: count(raw.salvage), missions, records: known(raw.records, ALL_RECORDS), upgrades, vault,
    equipped: known(raw.equipped, vault, vaultSize(upgrades)), pack: known(raw.pack, PACK_IDS),
    doctrine: missions[DOCTRINE_FROM] && DOCTRINE_IDS.includes(raw.doctrine) ? raw.doctrine : null,
  };
}

/** The wins already in the saves, latest last: the match, the save (its `born`) and what it gained, so the server telling us again counts nothing twice. */
const cleanReceipts = list => asList(list).filter(r => isRecord(r) && typeof r.match === 'string' && r.match.length <= 80 && r.born > 0 && isRecord(r.gains)).slice(-RECEIPTS_KEPT).map(({ match, born, gains: g }) => ({ match, born, gains: {
  first: g.first === true, medal: MEDALS.includes(g.medal) ? g.medal : 'none', salvage: count(g.salvage), records: known(g.records, ALL_RECORDS), relics: known(g.relics, sim.RELIC_IDS), pack: known(g.pack, PACK_IDS),
} }));

function cleanSave(raw) {
  // Before slots there was one bare save: it becomes the first slot.
  const slots = Array.isArray(raw?.slots) ? raw.slots : isRecord(raw?.missions) ? [raw] : [];
  return { version: SAVE_VERSION, active: whole(raw?.active, 0, SAVE_SLOTS - 1), slots: Array.from({ length: SAVE_SLOTS }, (_, i) => cleanSlot(slots[i])), receipts: cleanReceipts(raw?.receipts) };
}

/** A name for a campaign that has just begun in a slot: see `born` in createCampaignStore. */
const newborn = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0] + 1;
/** The same for a save from before they had one. Worked out from the save itself, so that every tab that reads it gives it the same. */
const bornOf = (slot, index) => [...`${index}${JSON.stringify(slot)}`].reduce((h, ch) => Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0, 2166136261) + 1;

function mergeSlots(a, b) {
  if (!a || !b) return a ?? b;
  const missions = { ...a.missions };
  for (const [id, m] of Object.entries(b.missions)) {
    const mine = missions[id];
    missions[id] = !mine ? m : { medal: better(mine.medal, m.medal), clears: Math.max(mine.clears, m.clears), best: Math.min(mine.best || m.best, m.best || mine.best), ironVow: mine.ironVow || m.ironVow, paid: Math.max(mine.paid, m.paid) };
  }
  return cleanSlot({ ...a, missions, salvage: Math.max(a.salvage, b.salvage), travelerPack: a.travelerPack || b.travelerPack, doctrine: a.doctrine ?? b.doctrine,
    ...Object.fromEntries(['records', 'upgrades', 'vault', 'pack'].map(k => [k, [...a[k], ...b[k]]])) });
}

/**
 * The player's campaign saves. storage: something with localStorage's getItem and setItem; without one it still works and
 * forgets. Every method that changes something does it on what the storage holds by then (change), then saves at once. `slot`
 * below is the active one; null when it is empty. Which slot is active is each tab's own.
 * `born` names the campaign in a slot, and { index, born } (a "place") one save for good: a campaign begun there since is another.
 */
export function createCampaignStore(storage) {
  if (storage === undefined) try { storage = globalThis.localStorage; } catch { /* not allowed to look: do without */ }
  let data;
  /** A page from before they had a name writes a save without it: still the campaign we know, unless another was begun there. */
  const same = (was, o) => was?.name === o.name && Object.keys(was.missions).every(id => o.missions[id]);
  const read = () => {
    try {
      const text = storage.getItem(CAMPAIGN_KEY);
      if (typeof text !== 'string' || text.length > SAVE_MAX) return null;
      const disk = cleanSave(JSON.parse(text));
      disk.slots.forEach((o, i) => { if (o && !o.born) o.born = same(data?.slots[i], o) ? data.slots[i].born : bornOf(o, i); });
      return disk;
    } catch { return null; }
  };
  data = read() ?? cleanSave(null);
  let unsaved = []; // the changes the storage would not take, in order
  const at = index => ({ index, born: data.slots[index]?.born });
  /** One change, with the slot it is for as the active one meanwhile. Null if that slot no longer holds the campaign it was meant for (erased, or another begun there). */
  function run({ place, edit }) {
    if (!place) return edit();
    if (data.slots[place.index]?.born !== place.born) return null;
    const { active } = data;
    data.active = place.index;
    const out = edit();
    data.active = active;
    return out;
  }
  /**
   * Takes in what other tabs have saved, makes our own unsaved changes again on top of it, then this one, and saves. edit
   * changes `data` and returns its answer, or null for no change; it may run again later, so it must not count on what it saw.
   * shortcut: two tabs that do this within the same few milliseconds can still lose one of the two changes, as localStorage has no lock that does not wait; make the store async under a Web Lock if that matters
   */
  function change(place, edit) {
    const disk = read(), one = { place, edit };
    if (disk) {
      data = { ...disk, active: data.active };
      unsaved.forEach(run);
    }
    const out = run(one);
    if (out === null) return null;
    unsaved.push(one);
    try {
      storage.setItem(CAMPAIGN_KEY, JSON.stringify(data));
      unsaved = [];
    } catch { /* tried again with the next change */ }
    return out;
  }
  const slot = () => data.slots[data.active];
  const copy = v => structuredClone(v);
  const points = o => Object.values(o.missions).reduce((n, m) => n + MEDALS.indexOf(m.medal), 0);
  const isDone = id => !!slot()?.missions[id];

  /** The first mission is always open, each main one opens the next, and a tale opens after its own main mission with the pack on. Act VI and its tales want a doctrine too. */
  function isUnlocked(id) {
    const m = getMission(id);
    if (!m || !slot() || (usesDoctrine(m) && !slot().doctrine)) return false;
    if (m.act === 'tales') return slot().travelerPack && isDone(m.after);
    const at = MISSION_IDS.indexOf(id);
    return at === 0 || isDone(MISSION_IDS[at - 1]);
  }
  /** Why this upgrade cannot be bought, or null if it can: 'empty', 'unknown', 'owned', 'mission', 'medals' or 'salvage'. */
  function upgradeError(id) {
    const o = slot(), u = HOLD_UPGRADES.find(v => v.id === id);
    if (!o) return 'empty';
    if (!u) return 'unknown';
    if (o.upgrades.includes(id)) return 'owned';
    if (!isDone(u.needs.mission)) return 'mission';
    if (points(o) < u.needs.medals) return 'medals';
    return o.salvage < u.cost ? 'salvage' : null;
  }
  /** Why this doctrine cannot be chosen, or null if it can: 'empty', 'unknown', 'mission' (too early) or 'stands' (another one does, until the story is told). */
  function doctrineError(id) {
    const o = slot();
    if (!o) return 'empty';
    if (!DOCTRINE_IDS.includes(id)) return 'unknown';
    if (!isDone(DOCTRINE_FROM)) return 'mission';
    return o.doctrine && o.doctrine !== id && !isDone(DOCTRINE_UNTIL) ? 'stands' : null;
  }
  /** All slots together, as the trophies count them. */
  function progress() {
    const live = data.slots.filter(Boolean), any = ids => ids.filter(id => live.some(o => o.missions[id]));
    return { missions: any([...MISSION_IDS, ...TALE_IDS]), records: RECORD_IDS.filter(id => live.some(o => o.records.includes(id))), ironVow: MISSION_IDS.filter(id => live.some(o => o.missions[id]?.ironVow)) };
  }

  return {
    get activeIndex() { return data.active; },
    active: () => copy(slot()),
    list: () => data.slots.map((o, index) => (o ? { index, empty: false, name: o.name, difficulty: o.difficulty, done: Object.keys(o.missions).length, medals: points(o), records: o.records.length, active: index === data.active } : { index, empty: true, active: index === data.active })),
    select(index) {
      if (!Number.isInteger(index) || index < 0 || index >= SAVE_SLOTS) return false;
      data.active = index;
      change(null, () => true);
      return true;
    },
    /** Starts a save in a slot, over whatever this tab knew to be there, and makes it active. */
    create(index, { name, difficulty, travelerPack } = {}) {
      if (!Number.isInteger(index) || index < 0 || index >= SAVE_SLOTS) return null;
      const made = cleanSlot({ name, difficulty, travelerPack, born: newborn() }), was = data.active, place = at(index);
      data.active = index;
      if (change(place, () => (data.slots[index] = copy(made)))) return copy(slot());
      data.active = was;
      return null;
    },
    erase(index) {
      return change(at(index), () => {
        if (!data.slots[index]) return null;
        data.slots[index] = null;
        return true;
      }) === true;
    },
    /** Change the active slot's settings: { name, difficulty, travelerPack }. */
    configure(patch = {}) {
      const kept = Object.fromEntries(['name', 'difficulty', 'travelerPack'].filter(k => own(patch, k) !== undefined).map(k => [k, patch[k]]));
      return change(at(data.active), () => slot() && (data.slots[data.active] = cleanSlot({ ...slot(), ...kept }))) !== null;
    },
    /** The active save's place, for recordResult once a mission begun from it is won. With none, a look at what another tab may have begun since. */
    place() {
      if (!slot() && !unsaved.length) data = read() ?? data;
      return at(data.active);
    },
    /** Back to the save a mission was started from, after a reload: another tab may have made another one active. */
    resume(place) {
      if (data.slots[place?.index] && data.slots[place.index].born === place.born) data.active = place.index;
    },
    isUnlocked,
    /** The first main mission not done yet, or null when the story is told. */
    nextMission: () => (slot() ? MISSION_IDS.find(id => !isDone(id)) ?? null : null),
    upgradeError,
    buyUpgrade(id) {
      let error = 'empty';
      return change(at(data.active), () => {
        error = upgradeError(id);
        if (error) return null;
        slot().salvage -= HOLD_UPGRADES.find(u => u.id === id).cost;
        slot().upgrades = known([...slot().upgrades, id], HOLD_UPGRADE_IDS);
        return { ok: true, salvage: slot().salvage };
      }) ?? { ok: false, error };
    },
    doctrineError,
    /** Whether the story waits for the choice: the captains have been heard, and none of them is chosen. */
    needsDoctrine: () => !!slot() && isDone(DOCTRINE_FROM) && !slot().doctrine,
    chooseDoctrine(id) {
      let error = 'empty';
      return change(at(data.active), () => {
        error = doctrineError(id);
        if (error) return null;
        slot().doctrine = id;
        return { ok: true };
      }) ?? { ok: false, error };
    },
    /** The Relics of the Vault to carry, as many as there are shelves. Returns what was taken. */
    equip(ids) {
      return change(at(data.active), () => slot() && [...(slot().equipped = known(ids, slot().vault, vaultSize(slot().upgrades)))]) ?? [];
    },
    /**
     * Writes a won mission (evaluateCampaignOutcome's answer) into the save in `place`, the active one if not said. Salvage is paid
     * for the best result only, so playing a mission again pays the difference. Returns what is new, or null. result.match is the
     * server's name for the match: told of the same win again, the save stays as it is and the answer is the first one.
     */
    recordResult(result, place = at(data.active)) {
      if (result?.outcome !== 'victory' || !getMission(result.missionId) || !MEDALS.includes(result.medal) || result.medal === 'none') return null;
      return change(place, () => {
        const o = slot(), { match } = result;
        if (!o) return null;
        const told = match && data.receipts.find(r => r.match === match && r.born === o.born);
        if (told) return copy(told.gains);
        const was = o.missions[result.missionId], paid = Math.max(was?.paid ?? 0, count(result.salvage)), seconds = count(result.stats?.seconds);
        const fresh = (list, held, allowed) => known(list, allowed).filter(id => !held.includes(id));
        const gains = {
          first: !was, medal: better(result.medal, was?.medal ?? 'none'), salvage: paid - (was?.paid ?? 0),
          records: fresh(result.recordsUnlocked, o.records, ALL_RECORDS), relics: fresh(result.relicRewards, o.vault, sim.RELIC_IDS), pack: fresh(result.packUnlocks, o.pack, PACK_IDS),
        };
        o.missions[result.missionId] = { medal: gains.medal, clears: (was?.clears ?? 0) + 1, best: Math.min(was?.best || seconds, seconds), ironVow: !!was?.ironVow || result.difficulty === 'iron_vow', paid };
        Object.assign(o, { salvage: o.salvage + gains.salvage, records: [...o.records, ...gains.records], vault: [...o.vault, ...gains.relics], pack: [...o.pack, ...gains.pack] });
        if (match) data.receipts = cleanReceipts([...data.receipts, { match, born: o.born, gains }]);
        return gains;
      });
    },
    progress,
    /** The startCampaign message for a mission, from the active slot. choice: { slot, heroKind, aspect, maxPlayers, public }. null if it is not open. */
    launch(missionId, choice = {}) {
      const o = slot();
      if (!isUnlocked(missionId)) return null;
      return { t: 'startCampaign', ...sanitizeCampaignLaunch({ ...choice, missionId, difficulty: o.difficulty, slotIndex: data.active, upgrades: o.upgrades, relicVault: o.equipped, travelerPack: o.travelerPack, doctrine: o.doctrine }) };
    },
    /** The `campaign` block of an EHP1 profile, or null with nothing to carry. */
    exportCampaignBlock() {
      const { receipts, ...block } = data; // the receipts are of matches played in this browser
      return block.slots.some(Boolean) ? copy(block) : null;
    },
    /** Joins a profile's block to these saves, slot by slot: nothing is lost, and doing it twice changes nothing. */
    importCampaignBlock(block) {
      if (!isRecord(block)) return false;
      const theirs = cleanSave(block);
      if (!theirs.slots.some(Boolean)) return false;
      for (const o of theirs.slots) if (o) o.born = newborn(); // in an empty slot it is a campaign of its own, not the one that may have been there before
      return change(null, () => {
        const fresh = !data.slots.some(Boolean);
        data.slots = data.slots.map((o, i) => mergeSlots(o, copy(theirs.slots[i])));
        if (fresh) data.active = theirs.active;
        return true;
      });
    },
  };
}
