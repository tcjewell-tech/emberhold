// Emberhold's achievements: the trophies, the titles they earn, the Ember Stakes they open, and the store that keeps
// a player's progress. Nothing here touches the page or the match. The client shows the store each snapshot it draws
// (observe) and the store works out, from what changed between two of them, what this player did. It lives in the
// browser's localStorage and nowhere else: the server never hears of it.
import { ENEMIES, ECLIPSE_IDS, BOSS_IDS, MAP_IDS, SCENARIO_IDS, SCAV_RANGE, hasRelic, heroSynergies, computeAdjacencies, computeTrioResonances } from './sim.js';
import { encodeProfile, decodeProfile } from './rooms.js';
import { CAMPAIGN_ACHIEVEMENT_EVENTS, MISSION_IDS, TALE_IDS, RECORD_IDS, classicKit } from './campaign.js';
import { STAGES } from './expedition.js';
import { LORE_ENTRIES, LORE_IDS, LORE_CATEGORIES, LORE_CATEGORY_LABELS, LORE_GROUPS, LORE_BY_ID, loreIdFor, nextUnseenFieldNote } from './lore.js';

export { LORE_CATEGORIES, LORE_CATEGORY_LABELS }; // so the client takes the Codex's shelves from here, beside the trophies'

const SCRAP_CARD = 45; // what the Mastery card Salvage Cache pays: sim.js keeps it to itself
const NEW_STRUCTS = ['mortar', 'relay', 'jumppad', 'arc_beacon', 'lamp', 'press'];
const MEDALS = ['bronze', 'silver', 'gold'];
const SPECIALIST_IDS = ['leech', 'sapper', 'hexer', 'burrower', 'warden_husk', 'obelisk_bearer', 'tetherer']; // the AI enemies with a Bestiary entry of their own
const DAILY_KEY = 'emberhold-daily'; // the client's own record of the Daily Run, { date, best }
// A boss bursts wider than anything else, at twice its radius. 60 stands in for a boss this build's ENEMIES does not list; a Breaker bursts at 40.
const BOSS_POP = Math.min(60, ...BOSS_IDS.map((id) => (ENEMIES[id]?.r ?? Infinity) * 2));

export const ACHIEVEMENT_CATEGORIES = ['first_steps', 'combat', 'world', 'heroes', 'mastery_worlds', 'lore', 'endless_secret'];
export const CATEGORY_LABELS = { first_steps: 'First Steps', combat: 'Combat', world: 'World + Siege', heroes: 'Heroes', mastery_worlds: 'Maps + Mastery', lore: 'Chronicles', endless_secret: 'Endless + Secrets' };

/** Titles a player may wear, each opened by a number of trophies (`at`). In order: the last one open is the grandest. */
export const TITLES = [
  { id: 'spark', name: 'Spark', at: 0 },
  { id: 'kindled', name: 'Kindled', at: 1 },
  { id: 'ember_guard', name: 'Ember Guard', at: 5 },
  { id: 'siegebreaker', name: 'Siegebreaker', at: 10 },
  { id: 'eclipse_walker', name: 'Eclipse Walker', at: 15 },
  { id: 'warden_of_ash', name: 'Warden of Ash', at: 20 },
  { id: 'ashen_sovereign', name: 'Ashen Sovereign', at: 30 },
  { id: 'flame_architect', name: 'Flame Architect', at: 48 },
  { id: 'chronicler', name: 'Chronicler', at: 64 },
  { id: 'grand_emberlord', name: 'Grand Emberlord', at: 92 },
  { id: 'thawbearer', name: 'Thawbearer', at: 95 },
  { id: 'barge_captain', name: 'Barge Captain', at: 110 },
  { id: 'hearthstar_sovereign', name: 'Hearthstar Sovereign', at: 124 },
];

/** The trophies that open each Ember Stake, by its number (0 is the standard game, I is open from the start). */
export const STAKE_THRESHOLDS = [0, 0, 2, 5, 10, 15];
const MAX_STAKE = STAKE_THRESHOLDS.length - 1;

const A = (id, name, desc, category, icon, target, hint) => ({ id, name, desc, category, icon, target, ...(hint && { secret: true, hint }) });
/** target: the count that unlocks it. A secret one shows only its hint until it is unlocked. */
export const ACHIEVEMENTS = [
  A('first_blood', 'First Blood', 'Kill an AI enemy.', 'first_steps', 'sword', 1),
  A('builders_apprentice', 'Brick by Brick', 'Build 5 structures.', 'first_steps', 'wall', 5),
  A('master_tinkerer', 'Golden Corners', 'Upgrade a structure to Tier 2 or higher.', 'first_steps', 'star', 1),
  A('tier3_master', 'Crimson Bastion', 'Upgrade a structure to Tier 3.', 'first_steps', 'fort', 1),
  A('scrapper', 'Junkyard Scavenger', 'Scavenge 50 Scrap from wrecks.', 'first_steps', 'coin', 50),
  A('spark_of_power', 'Gem Hunter', 'Collect 3 power-ups.', 'first_steps', 'gem', 3),
  A('relic_collector', 'Relic Collector', 'Collect 3 Relics in a single match.', 'first_steps', 'relic', 3),
  A('crate_chaser', 'Sky Salvager', 'Scavenge 3 falling Scrap drops.', 'first_steps', 'coin', 3),

  A('sharpshooter', 'Sharpshooter', 'Kill 50 AI enemies in a single match.', 'combat', 'target', 50),
  A('colossus_bane', 'Colossus Bane', 'Survive a Boss night on which the Boss falls.', 'combat', 'skull', 1),
  A('rival_hunter', 'Rival Hunter', 'Take down 3 rival heroes in a single match.', 'combat', 'sword', 3),
  A('untouchable', 'Untouchable', 'Survive a whole night, the second or later, without going down.', 'combat', 'shield', 1),
  A('field_medic', 'Field Medic', 'Heal or repair 1,000 in a single match.', 'combat', 'heart', 1000),
  A('veteran_slayer', 'Century Slayer', 'Kill 250 AI enemies across all your matches.', 'combat', 'skull', 250),
  A('synergy_awakened', 'Synergy Awakened', 'Activate a Duo Synergy.', 'combat', 'star', 1),
  A('streak_master', 'Streak Master', 'Reach a 10x Kill Streak.', 'combat', 'fire', 10),
  A('sprint_runner', 'Flash Step', 'Use Sprint 5 times in a single match.', 'combat', 'fire', 5),
  A('boss_pentad', 'Seven Tyrants', 'Survive Boss nights against all seven Bosses.', 'combat', 'boss', BOSS_IDS.length),
  A('leviathan_bane', 'Leviathan Bane', 'Survive a night on which the Iron Leviathan falls.', 'combat', 'skull', 1),
  A('void_weaver_bane', 'Weaver Unwoven', 'Survive a night on which the Void Weaver falls.', 'combat', 'skull', 1),
  A('triple_synergy', 'Trinity of Relics', 'Hold 3 Duo Synergies at once in a single match.', 'combat', 'star', 3),
  A('trio_resonance', 'Three of a Kind', 'Complete a Trio Resonance: three Relics of one archetype.', 'combat', 'relic', 1),
  A('chorus_bane', 'Eighty-Six Names', 'Survive a night on which the Chorus falls.', 'combat', 'skull', 1),
  A('hollow_star_bane', 'Nobody Under It', 'Survive a night on which the Hollow Star falls.', 'combat', 'skull', 1),

  A('fortress_architect', 'Fortress Architect', 'Have 10 structures of your team at Tier 2 or higher standing at once.', 'world', 'fort', 10),
  A('core_claimer', 'Heart of the Arena', 'Be on the team that takes the Core (grants Core Blessing until dawn).', 'world', 'core', 1),
  A('eclipse_survivor', 'Under Dark Skies', 'Survive an Eclipse night.', 'world', 'moon', 1),
  A('eclipse_master', 'Eclipse Master', 'Survive all nine Eclipses.', 'world', 'moon', ECLIPSE_IDS.length),
  A('squad_commander', 'Tactician', 'Call your bots (a call key or the ping wheel) and win the match.', 'world', 'flag', 1),
  A('shrine_seeker', 'Shrine Seeker', 'Be on the team that activates a shrine of any kind.', 'world', 'shrine', 1),
  A('boss_trinity', 'Boss Trinity', 'Survive Boss nights against three different Bosses.', 'world', 'boss', 3),
  A('goldrush_tycoon', 'Goldrush', 'Be on the team that activates a Goldrush power-up.', 'world', 'coin', 1),
  A('ember_unity', 'One Flame', 'Be on the team that activates Ember Unity.', 'world', 'star', 1),
  A('fortress_titan', 'Red Citadel', 'Have 5 structures of your team at Tier 3 standing at once.', 'world', 'wall', 5),
  A('pear_keeper', 'Green Thumb', 'Be on the team that activates a Pear Sapling.', 'world', 'bramble', 1),
  A('beacon_keeper', 'Barge Ahoy', 'Be on the team that activates a Provident Beacon.', 'world', 'shrine', 1),
  A('shroud_fall_survivor', 'Falling Sky', 'Survive a Shroud Fall Eclipse.', 'world', 'moon', 1),
  A('king_tide_survivor', 'High-Water Mark', 'Survive a King Tide Eclipse.', 'world', 'moon', 1),
  A('march_victor', 'Haul Away', 'Win a Cradle March.', 'world', 'flame', 1),
  A('march_anchor', 'Made Fast', 'Be on the team that opens a Mooring Anchor in a Cradle March.', 'world', 'flag', 1),

  A('win_anvil', 'Iron Bulwark', 'Win a match as Anvil.', 'heroes', 'crown', 1),
  A('win_dart', 'Lightning Strike', 'Win a match as Dart.', 'heroes', 'crown', 1),
  A('win_patch', 'Guardian Angel', 'Win a match as Patch.', 'heroes', 'crown', 1),
  A('win_cog', 'Master Builder', 'Win a match as Cog.', 'heroes', 'crown', 1),
  A('win_forge', 'Living Anvil', 'Win a match as Forge.', 'heroes', 'crown', 1),
  A('win_cinder', 'Wildfire', 'Win a match as Cinder.', 'heroes', 'flame', 1),
  A('win_prism', 'Refraction', 'Win a match as Prism.', 'heroes', 'prism', 1),
  A('win_bramble', 'Thornwall', 'Win a match as Bramble.', 'heroes', 'bramble', 1),
  A('win_loom', 'Tidebreaker', 'Win a match as Loom.', 'heroes', 'crown', 1),
  A('win_vesper', 'Rootkeeper', 'Win a match as Vesper.', 'heroes', 'bramble', 1),
  A('win_kestrel', 'Skywatcher', 'Win a match as Kestrel.', 'heroes', 'prism', 1),
  A('aspect_victor', 'Other Face', 'Win a match with a hero\'s alternate Aspect.', 'heroes', 'star', 1),

  A('map_explorer', 'Cartographer', 'Finish a match on all seven maps.', 'mastery_worlds', 'map', MAP_IDS.length),
  A('caldera_survivor', 'Ash Walker', 'Win, or reach Night 5 with your Ember standing, on Cinder Caldera.', 'mastery_worlds', 'fire', 1),
  A('ruin_tactician', 'Ruin Tactician', 'Win a match on Sunken Ruin.', 'mastery_worlds', 'wall', 1),
  A('spire_stalker', 'Spire Stalker', 'Win a match on Overgrown Spire.', 'mastery_worlds', 'bramble', 1),
  A('marches_victor', 'Low Water', 'Win a match on the Sunk Marches.', 'mastery_worlds', 'map', 1),
  A('barge_victor', 'All Hands', 'Win a match on the Provident Deck.', 'mastery_worlds', 'fort', 1),
  A('rift_victor', 'Down the Crack', 'Win a match on the Hearthvein Rift.', 'mastery_worlds', 'gem', 1),
  A('convoy_raider', 'Convoy Raider', 'Be on the team that destroys an Armored Convoy.', 'mastery_worlds', 'convoy', 1),
  A('merchant_patron', 'Merchant Patron', 'Be on the team that activates a Merchant\'s Anvil.', 'mastery_worlds', 'shrine', 1),
  A('mortar_barrage', 'Barrage', 'Build a Flame Mortar.', 'mastery_worlds', 'fire', 1),
  A('relay_network', 'Relay Network', 'Build a Scrap Relay.', 'mastery_worlds', 'coin', 1),
  A('sky_hopper', 'Sky Hopper', 'Build a Jump Pad.', 'mastery_worlds', 'gem', 1),
  A('arc_beacon_built', 'Lightning Rod', 'Build an Arc Beacon.', 'mastery_worlds', 'star', 1),
  A('lamp_lit', 'Carried Light', 'Build a Hearth Lamp.', 'mastery_worlds', 'flame', 1),
  A('press_built', 'Scrap Iron', 'Build a Scrap Press.', 'mastery_worlds', 'coin', 1),
  A('adjacency_craft', 'Interlocked', 'Be on the team that links two finished structures in an adjacency synergy.', 'mastery_worlds', 'fort', 1),
  A('duel_champion', 'Duelist', 'Win a two-team Duel.', 'mastery_worlds', 'sword', 1),
  A('veteran_conqueror', 'Veteran Conqueror', 'Win a match against Veteran bots.', 'mastery_worlds', 'trophy', 1),
  A('scenario_clear', 'Challenger', 'Earn any medal in a Challenge scenario.', 'mastery_worlds', 'medal', 1),
  A('scenario_gold', 'Gold Standard', 'Earn a Gold medal in a Challenge scenario.', 'mastery_worlds', 'medal', 1),
  A('gold_quintet', 'Five Golds', 'Earn a Gold medal in 5 different official Challenges.', 'mastery_worlds', 'medal', 5),
  A('expedition_waystation', 'First Mooring', 'Clear a stage of an Expedition and reach its Waystation.', 'mastery_worlds', 'flag', 1),
  A('expedition_complete', 'Nine Nights Out', 'Finish an Expedition.', 'mastery_worlds', 'convoy', 1),
  A('expedition_vowed', 'Twice Sworn', 'Finish an Expedition with 2 or more Shroud Vows.', 'mastery_worlds', 'shield', 1),
  A('expedition_weekly', 'This Week\'s Crew', 'Finish a Weekly Expedition.', 'mastery_worlds', 'trophy', 1),
  A('draft_victor', 'Called It', 'Win a match that began with a draft.', 'mastery_worlds', 'crown', 1),
  A('loadout_packed', 'Packed Kit', 'Save a loadout.', 'mastery_worlds', 'blueprint', 1),
  A('blueprint_architect', 'Blueprint Architect', 'Stamp a saved or starter base Blueprint.', 'mastery_worlds', 'blueprint', 1),
  A('historian', 'Historian', 'Watch a match replay in Theater mode.', 'mastery_worlds', 'replay', 1),
  A('campaign_prologue', 'The Sundering', 'Finish the campaign prologue, 187 D.', 'mastery_worlds', 'flame', 1),
  A('campaign_act1', 'Spark on the Road', 'Finish Act I of the campaign.', 'mastery_worlds', 'moon', 1),
  A('campaign_act2', 'Warden of the Well', 'Finish Act II of the campaign.', 'mastery_worlds', 'core', 1),
  A('campaign_act3', 'Through the Thirds', 'Finish Act III of the campaign.', 'mastery_worlds', 'flag', 1),
  A('campaign_complete', 'Sixteenth Citadel', 'Finish The Sixteenth Citadel, the last mission of Book I.', 'mastery_worlds', 'crown', 1),
  A('campaign_records', 'Archivist of the Dusk', 'Recover the 12 Salvage Records of Book I.', 'mastery_worlds', 'relic', 12),
  A('campaign_iron_vow', 'Vow Keeper', 'Finish The Sixteenth Citadel on Iron Vow.', 'mastery_worlds', 'shield', 1),
  A('campaign_tales', 'Ringwater Listener', "Finish the first 4 Travelers' Tales.", 'mastery_worlds', 'map', 4),
  A('campaign_act5', 'The Twenty-Eighth Night', 'Finish Act V of the campaign.', 'mastery_worlds', 'bramble', 1),
  A('campaign_first_thaw', 'Blue Sky', 'Finish First Thaw, the last mission of Book II.', 'mastery_worlds', 'crown', 1),
  A('campaign_thaw_vow', 'Seven Crates', 'Finish First Thaw on Iron Vow.', 'mastery_worlds', 'shield', 1),
  A('campaign_thaw_records', 'Still Burning', 'Recover the 10 Salvage Records of Book II.', 'mastery_worlds', 'relic', 10),
  A('campaign_thaw_tales', 'Sworn to by Nobody', "Finish Book II's 2 Travelers' Tales.", 'mastery_worlds', 'map', 2),
  A('level_call', 'The Fourth Call', 'Blow the Level horn call in a campaign mission and win it.', 'mastery_worlds', 'flag', 1),

  A('first_chronicle', 'Torn Page', 'Discover your first lore entry.', 'lore', 'scroll', 1),
  A('lore_seeker', 'Ash Reader', 'Collect 10 lore entries in the Codex.', 'lore', 'scroll', 10),
  A('lore_scholar', 'Keeper of the Codex', 'Collect 25 lore entries in the Codex.', 'lore', 'book', 25),
  A('lore_complete', 'Living Chronicle', 'Collect every lore entry in the Codex.', 'lore', 'book', LORE_IDS.length),
  A('biome_chronicles', 'Atlas of Embers', 'Collect the arena lore for all seven maps.', 'lore', 'map', LORE_GROUPS.maps.length),
  A('wreck_logs', 'Field Notes', 'Recover 5 lore fragments from wrecks or falling Scrap drops.', 'lore', 'scroll', 5),
  A('convoy_manifest', "Smuggler's Manifest", 'Uncover the Armored Convoy lore entry.', 'lore', 'convoy', 1),
  A('shrine_apocrypha', 'Shrine Apocrypha', 'Uncover the lore of all five Shrines.', 'lore', 'shrine', LORE_GROUPS.shrines.length),
  A('relic_curator', 'Reliquary Curator', 'Unlock the lore entries for all 32 Dawn Relics.', 'lore', 'relic', LORE_GROUPS.relics.length),
  A('duo_inscriptions', 'Bound in Ash', 'Unlock the lore entries for all 14 Duo Synergies.', 'lore', 'star', LORE_GROUPS.synergies.length),
  A('bestiary_ash', 'Bestiary of Ash', 'Collect the lore for all seven Bosses and all seven specialist enemies.', 'lore', 'boss', LORE_GROUPS.bestiary.length),
  A('eclipse_almanac', 'Eclipse Almanac', 'Collect the chronicle entry for all nine Eclipses.', 'lore', 'moon', LORE_GROUPS.eclipses.length),
  A('hero_dossiers', 'Faces of the Flame', 'Unlock the lore dossiers for all eleven heroes.', 'lore', 'crown', LORE_GROUPS.heroes.length),
  A('field_expedition', 'Expedition Log', 'Collect 3 lore fragments in a single match and survive to dawn.', 'lore', 'flag', 3),

  A('night_owl', 'Night Owl', 'Reach Night 10 in Endless mode with your Ember standing.', 'endless_secret', 'star', 10),
  A('eternal_flame', 'Eternal Flame', 'Reach Night 15 in Endless mode with your Ember standing.', 'endless_secret', 'fire', 15),
  A('endless_twenty', 'Twentieth Night', 'Reach Night 20 in Endless mode with your Ember standing.', 'endless_secret', 'moon', 20),
  A('citadel_defender', 'Citadel Bastion', 'Reach Night 10 in Citadel mode with your Ember standing.', 'endless_secret', 'shield', 10),
  A('stake_climber', 'Stake Climber', 'On Ember Stake I or higher, win a match. In Endless or Citadel, reach Night 10. The Hollow Eclipse Challenge does not count.', 'endless_secret', 'fire', 1),
  A('unscathed_ember', 'Unscathed Hearth', 'Win a match with your Ember at three quarters of its health or more. The Hollow Eclipse Challenge does not count.', 'endless_secret', 'shield', 1, 'Win a match with at least three quarters of your Ember\'s health left. The Hollow Eclipse Challenge does not count.'),
  A('against_all_odds', 'From Dying Coals', 'Win a match after your Ember fell below a quarter of its health.', 'endless_secret', 'fire', 1, 'Win a match after your Ember burned below a quarter health.'),
  A('over_empowered', 'Masterwork', 'Empower a Relic during a match.', 'endless_secret', 'relic', 1, 'Empower a Relic during a match.'),
  A('whispers_in_fog', 'Whispers in the Fog', 'Recover a lore fragment during a Phantom Fog Eclipse.', 'endless_secret', 'moon', 1, 'Read what can only be found when sight fails.'),
  A('cinder_ledger', 'Scorched Ledger', 'Discover a lore entry while playing on Ember Stake III or higher.', 'endless_secret', 'fire', 1, 'Some pages only surface when the fire burns fierce.'),
  A('first_ember_echo', 'Echo of the First Ember', 'Uncover the hidden First Ember entry.', 'endless_secret', 'core', 1, 'Seek the oldest memory beneath the Core.'),
  A('bloom_in_winter', 'Bloom in Winter', 'Be on the team that activates a Pear Sapling on Glacier Basin.', 'endless_secret', 'bramble', 1, 'It flowered once, with snow on the ground.'),
  A('ninety_fourth_hand', 'Ninety-Fourth Hand', 'Be the last hero of your team on their feet at night, and stay up until dawn.', 'endless_secret', 'flame', 1, 'When everyone else is off the stone, somebody has to stay with the fire.'),
  A('silence_the_choir', 'Silence the Choir', 'Earn a Gold medal in the Chorus Choir Challenge.', 'endless_secret', 'boss', 1, 'Eighty-six voices, night after night. Quiet them until they stop.'),
  A('emberlord', 'Emberlord', 'Unlock every other trophy.', 'endless_secret', 'trophy', 123, 'Master every trial in the Codex.'),
];
const BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

const win = (kind) => (c) => +(c.won && c.kind === kind);
const groupCount = (seen, ids) => ids.filter((id) => seen.includes(id)).length;
const loreCount = (c) => c.stats.loreSeen.length;
/**
 * How far along each trophy is, read from `c`: the store's lifetime `stats`, this match's `run`, and what the
 * snapshot just seen showed (won, dawn and the rest: see observe). A trophy unlocks when its number reaches its target.
 */
const VALUE = {
  first_blood: (c) => c.stats.kills,
  builders_apprentice: (c) => c.stats.built,
  master_tinkerer: (c) => c.stats.upgraded,
  tier3_master: (c) => c.stats.tier3Built,
  crate_chaser: (c) => c.stats.dropsScavenged,
  sprint_runner: (c) => c.run.sprints,
  goldrush_tycoon: (c) => +c.goldrush,
  ember_unity: (c) => +c.unity,
  fortress_titan: (c) => c.tier3,
  citadel_defender: (c) => c.reached(10, c.citadelNight),
  over_empowered: (c) => +c.empowered,
  scrapper: (c) => c.stats.scrap,
  spark_of_power: (c) => c.stats.powerups,
  relic_collector: (c) => c.run.relics,
  sharpshooter: (c) => c.run.kills,
  colossus_bane: (c) => +(c.dawn && c.run.bossFell),
  rival_hunter: (c) => c.run.pvp,
  untouchable: (c) => +c.deathless,
  field_medic: (c) => Math.floor(c.run.heal),
  veteran_slayer: (c) => c.stats.kills,
  synergy_awakened: (c) => +c.awakened,
  streak_master: (c) => c.run.streak,
  fortress_architect: (c) => c.tier2,
  core_claimer: (c) => +c.captured,
  eclipse_survivor: (c) => c.stats.eclipsesSeen.length,
  eclipse_master: (c) => c.stats.eclipsesSeen.length,
  squad_commander: (c) => +(c.won && c.run.pinged),
  shrine_seeker: (c) => +c.shrined,
  boss_trinity: (c) => c.stats.bossesSeen.length,
  win_anvil: win('anvil'), win_dart: win('dart'), win_patch: win('patch'), win_cog: win('cog'), win_forge: win('forge'),
  win_cinder: win('cinder'), win_prism: win('prism'), win_bramble: win('bramble'),
  win_loom: win('loom'), win_vesper: win('vesper'), win_kestrel: win('kestrel'),
  aspect_victor: (c) => +(c.won && c.aspect >= 1),
  boss_pentad: (c) => c.stats.bossesSeen.length,
  leviathan_bane: (c) => +(c.dawn && c.run.fallen.includes('leviathan')),
  void_weaver_bane: (c) => +(c.dawn && c.run.fallen.includes('void_weaver')),
  triple_synergy: (c) => (c.awakened ? c.duos : 0), // the third must come while we play, not with the seat
  trio_resonance: (c) => +c.trio,
  chorus_bane: (c) => +(c.dawn && c.run.fallen.includes('chorus')),
  hollow_star_bane: (c) => +(c.dawn && c.run.fallen.includes('hollow_star')),
  pear_keeper: (c) => +(c.shrined && c.shrine === 'root_shrine'),
  beacon_keeper: (c) => +(c.shrined && c.shrine === 'barge_beacon'),
  shroud_fall_survivor: (c) => +c.stats.eclipsesSeen.includes('shroud_fall'),
  king_tide_survivor: (c) => +c.stats.eclipsesSeen.includes('tide_surge'),
  march_victor: (c) => +(c.won && c.march),
  march_anchor: (c) => +c.anchored,
  map_explorer: (c) => c.stats.mapsSeen.length,
  caldera_survivor: (c) => +(c.map === 'caldera' && (c.won || c.night5)),
  ruin_tactician: (c) => +(c.won && c.map === 'ruin'),
  spire_stalker: (c) => +(c.won && c.map === 'spire'),
  marches_victor: (c) => +(c.won && c.map === 'marches'),
  barge_victor: (c) => +(c.won && c.map === 'barge'),
  rift_victor: (c) => +(c.won && c.map === 'hearthvein'),
  convoy_raider: (c) => +c.convoy,
  merchant_patron: (c) => +(c.shrined && c.shrine === 'merchant_anvil'),
  mortar_barrage: (c) => +c.stats.newStructs.includes('mortar'),
  relay_network: (c) => +c.stats.newStructs.includes('relay'),
  sky_hopper: (c) => +c.stats.newStructs.includes('jumppad'),
  arc_beacon_built: (c) => +c.stats.newStructs.includes('arc_beacon'),
  lamp_lit: (c) => +c.stats.newStructs.includes('lamp'),
  press_built: (c) => +c.stats.newStructs.includes('press'),
  adjacency_craft: (c) => +c.linked,
  duel_champion: (c) => +(c.won && c.run.duel),
  veteran_conqueror: (c) => +(c.won && c.veteran),
  scenario_clear: (c) => c.stats.scenarioMedals,
  scenario_gold: (c) => c.stats.scenarioGolds,
  gold_quintet: (c) => c.stats.goldScenarios.length,
  expedition_waystation: (c) => +(c.cleared && c.stage < STAGES - 1),
  expedition_complete: (c) => +c.finished,
  expedition_vowed: (c) => +(c.finished && c.vows >= 2),
  expedition_weekly: (c) => +(c.finished && c.weekly),
  draft_victor: (c) => +(c.won && c.drafted),
  loadout_packed: (c) => c.stats.loadoutsSaved,
  blueprint_architect: (c) => c.stats.blueprintStamps,
  historian: (c) => c.stats.replaysWatched,
  ...Object.fromEntries(CAMPAIGN_ACHIEVEMENT_EVENTS.map((e) => [e.id, (c) => e.value({ missions: c.stats.campaignMissions, records: c.stats.campaignRecords, ironVow: c.stats.campaignIronVow })])),
  level_call: (c) => +c.levelWon,
  night_owl: (c) => c.reached(10, c.endlessNight),
  eternal_flame: (c) => c.reached(15, c.endlessNight),
  endless_twenty: (c) => c.reached(20, c.endlessNight),
  stake_climber: (c) => +(c.stats.maxStakeCleared >= 1),
  unscathed_ember: (c) => +(c.won && c.standing && !c.endless && c.ember >= 0.75),
  against_all_odds: (c) => +(c.won && c.standing && c.run.emberLow), // standing: in Endless the winner's Ember has always fallen, which would make this a gift
  first_chronicle: loreCount,
  lore_seeker: loreCount,
  lore_scholar: loreCount,
  lore_complete: loreCount,
  biome_chronicles: (c) => groupCount(c.stats.loreSeen, LORE_GROUPS.maps),
  wreck_logs: (c) => c.stats.wreckLore,
  convoy_manifest: (c) => +c.stats.loreSeen.includes('lore_convoy_manifest'),
  shrine_apocrypha: (c) => groupCount(c.stats.loreSeen, LORE_GROUPS.shrines),
  relic_curator: (c) => groupCount(c.stats.loreSeen, LORE_GROUPS.relics),
  duo_inscriptions: (c) => groupCount(c.stats.loreSeen, LORE_GROUPS.synergies),
  bestiary_ash: (c) => groupCount(c.stats.loreSeen, LORE_GROUPS.bestiary),
  eclipse_almanac: (c) => groupCount(c.stats.loreSeen, LORE_GROUPS.eclipses),
  hero_dossiers: (c) => groupCount(c.stats.loreSeen, LORE_GROUPS.heroes),
  field_expedition: (c) => (c.dawn ? c.run.fragments : Math.min(2, c.run.fragments)), // the third counts only once the night is survived
  whispers_in_fog: (c) => +c.fogLore,
  cinder_ledger: (c) => +c.stakeLore,
  first_ember_echo: (c) => +c.stats.loreSeen.includes('lore_origin_first_ember'),
  bloom_in_winter: (c) => +(c.shrined && c.shrine === 'root_shrine' && c.map === 'glacier'),
  ninety_fourth_hand: (c) => +(c.dawn && c.run.alone),
  silence_the_choir: (c) => +c.stats.goldScenarios.includes('chorus_choir'),
  emberlord: (c) => c.others(), // the last of the list, so it counts the ones unlocked by this same snapshot
};

/** The titles `count` trophies have opened, in order. */
export const unlockedTitles = (count) => TITLES.filter((t) => t.at <= count);
const countOf = (unlocked) => Object.keys(unlocked ?? {}).filter((id) => BY_ID.has(id)).length;
/** The title a player wears: the one they chose if it is open to them, else the grandest that is. `store`: a store, or its bare data. */
export function selectedTitle(store) {
  const d = store?.state ?? store ?? {}, open = unlockedTitles(countOf(d.unlocked));
  return open.find((t) => t.id === d.title) ?? open.at(-1);
}

const KEY = 'emberhold-achievements-v1';
const SEATS_KEY = 'emberhold-seats-v1', SEATS_KEPT = 8; // the seats this browser held lately, for a page that comes back to its match
const SAVE_EVERY = 2000; // ms between writes while only counts are moving: a medic's healing changes with every snapshot
const blank = () => ({ unlocked: {}, progress: {}, stats: { kills: 0, scrap: 0, built: 0, upgraded: 0, tier3Built: 0, dropsScavenged: 0, powerups: 0, relics: 0, synergies: 0, maxStakeCleared: 0, scenarioMedals: 0, scenarioGolds: 0, blueprintStamps: 0, replaysWatched: 0, loadoutsSaved: 0, wreckLore: 0, eclipsesSeen: [], bossesSeen: [], mapsSeen: [], newStructs: [], goldScenarios: [], campaignMissions: [], campaignRecords: [], campaignIronVow: [], loreSeen: [] }, title: null, resetAt: 0 });
const LISTS = { eclipsesSeen: ECLIPSE_IDS, bossesSeen: BOSS_IDS, mapsSeen: MAP_IDS, newStructs: NEW_STRUCTS, goldScenarios: SCENARIO_IDS, campaignMissions: [...MISSION_IDS, ...TALE_IDS], campaignRecords: RECORD_IDS, campaignIronVow: MISSION_IDS, loreSeen: LORE_IDS };
/** The lore trophies that read nothing but the lifetime stats, so an imported profile's lore can settle them. */
const LORE_STAT_TROPHIES = ['first_chronicle', 'lore_seeker', 'lore_scholar', 'lore_complete', 'biome_chronicles', 'wreck_logs', 'convoy_manifest', 'shrine_apocrypha', 'relic_curator', 'duo_inscriptions', 'bestiary_ash', 'eclipse_almanac', 'hero_dossiers', 'first_ember_echo'];
/** The same for the maps, Eclipses and Bosses seen. */
const SEEN_LIST_TROPHIES = ['map_explorer', 'eclipse_survivor', 'eclipse_master', 'shroud_fall_survivor', 'king_tide_survivor', 'boss_trinity', 'boss_pentad'];
const PEAKS = ['maxStakeCleared', 'relics', 'synergies']; // the counts that are a best, not a sum
/** The trophies won outside a match (recordExternal), by the event that counts towards them and the stat it adds to. */
const EXTERNAL = {
  scenario_medal: (p) => (MEDALS.includes(p?.medal) ? { scenarioMedals: 1, ...(p.medal === 'gold' && { scenarioGolds: 1 }), goldScenarios: p.golds ?? [] } : null),
  blueprint_stamp: () => ({ blueprintStamps: 1 }),
  replay_watch: () => ({ replaysWatched: 1 }),
  loadout_save: () => ({ loadoutsSaved: 1 }),
  campaign_progress: (p) => ({ campaignMissions: p?.missions ?? [], campaignRecords: p?.records ?? [], campaignIronVow: p?.ironVow ?? [] }),
}; // the stats that are lists, and what each may hold
const GOLD_LIST_TROPHIES = ['gold_quintet', 'silence_the_choir']; // read from goldScenarios alone, so an import can settle them too
const EXTERNAL_IDS = ['scenario_clear', 'scenario_gold', ...GOLD_LIST_TROPHIES, 'loadout_packed', 'blueprint_architect', 'historian', ...CAMPAIGN_ACHIEVEMENT_EVENTS.map((e) => e.id), 'emberlord'];
/** And those read from the other lifetime counts, which two tabs or an import can bring to their target together. */
const COUNT_TROPHIES = ['first_blood', 'builders_apprentice', 'master_tinkerer', 'tier3_master', 'crate_chaser', 'scrapper', 'spark_of_power', 'veteran_slayer', 'mortar_barrage', 'relay_network', 'sky_hopper', 'arc_beacon_built', 'lamp_lit', 'press_built', 'stake_climber'];
const LIFETIME_TROPHIES = [...COUNT_TROPHIES, ...LORE_STAT_TROPHIES, ...SEEN_LIST_TROPHIES, ...EXTERNAL_IDS];
const count = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
/** What a run has seen of the night at hand: nothing yet. */
const newNight = () => ({ night: null, bossFell: false, bosses: [], fallen: [], specialists: [], alone: false });
/** What a hero has done in the match at hand, from one seat: nothing yet. */
const newRun = (slot = -1) => ({ slot, t: 0, mood: null, wave: null, lastKills: 0, lastPvp: 0, lastHeal: 0, lastDeaths: 0, kills: 0, pvp: 0, heal: 0, relics: 0, sprints: 0, streak: 0, streakBase: 0, pinged: false, emberLow: false, duel: false, fragments: 0, levelAsk: -1, levelIn: null, ...newNight() });
/** A run as it was kept, each field of the kind it should be. */
function restoreRun(kept) {
  const run = newRun();
  for (const [k, v] of Object.entries(run)) {
    if (typeof v === 'number') run[k] = count(kept?.[k]);
    else if (typeof v === 'boolean') run[k] = kept?.[k] === true;
    else if (Array.isArray(v)) run[k] = (k === 'specialists' ? SPECIALIST_IDS : BOSS_IDS).filter((id) => Array.isArray(kept?.[k]) && kept[k].includes(id));
  }
  if (typeof kept?.mood === 'string') run.mood = kept.mood;
  for (const k of ['wave', 'levelAsk', 'levelIn']) if (Number.isFinite(kept?.[k])) run[k] = kept[k];
  if (kept?.night) run.night = { deaths: count(kept.night.deaths) };
  return run;
}
const size = (held) => (Array.isArray(held) ? held.length : 0);
const stakeOf = (v) => Math.min(MAX_STAKE, Math.floor(count(v)));

/**
 * The highest Ember Stake open to the player, 1 to 5: the one their trophies have opened (STAKE_THRESHOLDS), or the
 * one after the highest they have cleared, whichever is higher. `store`: a store, or its bare data.
 */
export function unlockedStakes(store) {
  const d = store?.state ?? store ?? {}, trophies = countOf(d.unlocked);
  const byTrophies = STAKE_THRESHOLDS.findLastIndex((at) => at <= trophies), byCleared = stakeOf(d.stats?.maxStakeCleared) + 1;
  return Math.min(MAX_STAKE, Math.max(byTrophies, byCleared));
}

/** What was kept, with anything that is not what we wrote dropped: a hand-edited or half-written entry must not break the game. */
function restore(text) {
  const d = blank();
  let kept;
  try { kept = JSON.parse(text); } catch { return d; }
  if (!kept || typeof kept !== 'object') return d;
  for (const a of ACHIEVEMENTS) {
    if (count(kept.unlocked?.[a.id])) d.unlocked[a.id] = kept.unlocked[a.id];
    if (count(kept.progress?.[a.id])) d.progress[a.id] = Math.min(a.target, kept.progress[a.id]);
  }
  for (const k of Object.keys(d.stats)) {
    const v = kept.stats?.[k];
    if (!LISTS[k]) d.stats[k] = count(v);
    else if (Array.isArray(v)) d.stats[k] = LISTS[k].filter((id) => v.includes(id));
  }
  d.stats.maxStakeCleared = stakeOf(d.stats.maxStakeCleared);
  if (TITLES.some((t) => t.id === kept.title)) d.title = kept.title;
  d.resetAt = count(kept.resetAt);
  return d;
}

/**
 * storage: something with localStorage's getItem, setItem and removeItem; left out, the browser's own. With none to be
 * had (a private window, Node) the store still works and simply forgets when the page closes.
 * onPooled: told of trophies unlocked by a save, when this tab's counts and another's reach a target only together. A list as observe's.
 */
export function createAchievementStore(storage, onPooled = () => {}) {
  const browser = storage === undefined;
  const locks = browser ? globalThis.navigator?.locks : undefined; // only on a secure page (https or localhost)
  if (storage === undefined) try { storage = globalThis.localStorage; } catch { /* not allowed to look: do without */ }
  const read = () => { try { return storage.getItem(KEY); } catch { return null; } };
  let unsaved = false, savedAt = -Infinity;
  let base, pick = null; // not written yet: what the counts have gained over `base`, and the title this tab chose
  // Each seat held in each match: the first night seen from it (since), the Expedition stage, whether we saw its end, and our run there. Neither a dropped line nor a reload may lose it; leaving on purpose does (leaveSeat).
  const readSeats = () => {
    try {
      return JSON.parse(storage.getItem(SEATS_KEY)).filter(([id, h]) => typeof id === 'string' && id.length <= 100 && Number.isFinite(h.since))
        .slice(-SEATS_KEPT).map(([id, h]) => [id, { since: h.since, stage: h.stage, over: h.over === true, run: restoreRun(h.run) }]);
    } catch { return []; }
  };
  const seats = new Map(readSeats());
  const seatOf = (match, slot) => `${match} ${slot}`;
  let seat = null; // the one we are in, by the last snapshot
  const keepSeat = (id = seat) => {
    const held = seats.get(id);
    try { storage.setItem(SEATS_KEY, JSON.stringify([...readSeats().filter(([other]) => other !== id), ...(held ? [[id, held]] : [])].slice(-SEATS_KEPT))); } catch { /* not remembered */ }
  };
  const foundAt = new Map(); // when this tab discovered each lore entry, so a cross-tab reset keeps only post-reset finds
  function mergeFromDisk(disk) {
    if (disk.resetAt > data.resetAt) {
      // Another tab reset more recently: drop pre-reset progress/stats, keeping only unlocks and lore earned strictly after that reset.
      const kept = {};
      for (const a of ACHIEVEMENTS) {
        const ts = data.unlocked[a.id];
        if (ts > disk.resetAt) kept[a.id] = ts;
      }
      const keptLore = data.stats.loreSeen.filter((id) => (foundAt.get(id) ?? 0) > disk.resetAt);
      data = disk;
      base = { ...data.stats };
      pick = null;
      run = newRun(); // this match's tally too, as reset does
      seats.clear();
      for (const id of keptLore) if (!data.stats.loreSeen.includes(id)) data.stats.loreSeen.push(id);
      for (const [id, ts] of foundAt) if (ts <= disk.resetAt) foundAt.delete(id);
      recentLore = recentLore.filter((e) => data.stats.loreSeen.includes(e.id));
      for (const a of ACHIEVEMENTS) {
        if (kept[a.id] && (!data.unlocked[a.id] || kept[a.id] < data.unlocked[a.id])) {
          data.unlocked[a.id] = kept[a.id];
          data.progress[a.id] = a.target;
        }
      }
      return;
    }
    const gained = { ...data.stats };
    join(disk);
    for (const k of Object.keys(base)) {
      if (LISTS[k] || PEAKS.includes(k)) continue;
      const from = Math.max(base[k], disk.stats[k]); // never below what we last knew, should another tab have written over it
      data.stats[k] = from + gained[k] - base[k];
      base[k] = from;
    }
    data.title = pick ?? disk.title;
  }
  /** Takes in another set of progress: the earlier unlock, and the higher of each count. */
  function join(other) {
    for (const a of ACHIEVEMENTS) {
      if (other.unlocked[a.id]) {
        data.unlocked[a.id] = data.unlocked[a.id] ? Math.min(data.unlocked[a.id], other.unlocked[a.id]) : other.unlocked[a.id];
      }
      const dp = other.progress[a.id] ?? 0;
      if (dp > (data.progress[a.id] ?? 0)) data.progress[a.id] = Math.min(a.target, dp);
    }
    for (const k of Object.keys(data.stats)) {
      data.stats[k] = LISTS[k] ? LISTS[k].filter((id) => data.stats[k].includes(id) || other.stats[k].includes(id)) : Math.max(data.stats[k], other.stats[k]);
    }
  }
  function save(now = savedAt) {
    unsaved = true; // until it is written
    savedAt = now;
    // Two tabs that save in the same instant would each read the counts without the other's: they take turns,
    // and each turn lasts until the browser has shown the write to the other tabs.
    // shortcut: without locks (a plain http address on a LAN) two saves in one instant can still lose one tab's last counts; keep a tally for each tab if that matters
    if (locks) locks.request(KEY, () => { write(); return new Promise((done) => setTimeout(done, 100)); }).catch(write);
    else write();
  }
  function write() {
    const raw = read();
    if (raw) mergeFromDisk(restore(raw));
    const { earned } = raw ? settleLifetime(Date.now()) : { earned: [] };
    try {
      storage.setItem(KEY, JSON.stringify(data));
      base = { ...data.stats };
      pick = null;
      unsaved = false;
    } catch { /* not remembered: still to be written */ }
    if (earned.length) onPooled(earned);
  }
  let data = restore(read()), run = newRun();
  base = { ...data.stats };
  const open = (title) => unlockedTitles(countOf(data.unlocked)).some((t) => t.id === title);
  let recentLore = []; // lore discovered since the client last asked (consumeLore), for its toasts
  if (browser) { // what is not written yet would be lost with the page
    globalThis.addEventListener?.('pagehide', () => {
      if (unsaved) write();
      if (seats.has(seat)) keepSeat();
    });
    globalThis.addEventListener?.('storage', (ev) => { // a reset in another tab is ours at once, not at our next save
      const disk = ev.key === KEY && ev.newValue ? restore(ev.newValue) : null;
      if (disk?.resetAt > data.resetAt) mergeFromDisk(disk);
    });
    globalThis.document?.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'hidden') return;
      if (unsaved) save();
      if (seats.has(seat)) keepSeat();
    });
  }
  const others = () => countOf(data.unlocked) - (data.unlocked.emberlord ? 1 : 0);

  /** Moves each trophy (of `only`, if given) up to value(id) and unlocks those at their target. Returns what unlocked and whether anything moved. */
  function settle(value, now, only) {
    const earned = [];
    let dirty = false;
    for (const a of ACHIEVEMENTS) {
      if (data.unlocked[a.id] || (only && !only.includes(a.id))) continue;
      const v = Math.min(a.target, count(value(a.id)));
      if (v > (data.progress[a.id] ?? 0)) {
        data.progress[a.id] = v;
        dirty = true;
      }
      if (v < a.target) continue;
      data.unlocked[a.id] = now;
      dirty = true;
      earned.push({ id: a.id, name: a.name, desc: a.desc, category: a.category, icon: a.icon, secret: a.secret === true });
    }
    return { earned, dirty };
  }
  const settleLifetime = (now) => settle((id) => VALUE[id]({ stats: data.stats, others }), now, LIFETIME_TROPHIES);
  const readDaily = () => {
    try {
      const d = JSON.parse(storage.getItem(DAILY_KEY));
      return d && /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? { date: d.date, best: count(d.best) } : null;
    } catch { return null; }
  };
  /** An imported Daily Run record: a newer day replaces ours, the same day keeps the better night. Accepts { date, best } or a history by day. */
  function mergeDaily(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const days = 'date' in raw ? [[raw.date, raw.best]] : Object.entries(raw);
    const [date, best] = days.filter(([d]) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort(([a], [b]) => (a < b ? 1 : -1))[0] ?? [];
    if (!date) return null;
    const mine = readDaily();
    if (mine && mine.date > date) return mine;
    const merged = { date, best: Math.max(count(best), mine?.date === date ? mine.best : 0) };
    try { storage.setItem(DAILY_KEY, JSON.stringify(merged)); } catch { /* not remembered */ }
    return merged;
  }

  /** One lore entry as the Codex shows it. A secret one not yet found gives away only its hint. */
  function loreCard(e) {
    const unlocked = data.stats.loreSeen.includes(e.id), hidden = e.secret === true && !unlocked;
    return {
      id: e.id, category: e.category, group: e.group, secret: e.secret === true, unlocked, hidden,
      title: hidden ? '???' : e.title,
      icon: hidden ? 'lock' : e.icon,
      source: hidden ? '' : e.source,
      body: unlocked ? e.body : (hidden ? e.hint : ''),
    };
  }
  /** One trophy as the Codex shows it. A secret one not yet unlocked gives away only its hint. */
  function card(a) {
    const at = data.unlocked[a.id] ?? 0, hidden = a.secret === true && !at;
    return {
      id: a.id, category: a.category, secret: a.secret === true, hidden, unlockedAt: at, target: a.target,
      name: hidden ? '???' : a.name, desc: hidden ? a.hint : a.desc, icon: hidden ? 'lock' : a.icon,
      progress: at ? a.target : hidden ? 0 : Math.min(a.target, data.progress[a.id] ?? 0),
    };
  }
  /** The locked trophies nearest to done, secrets left out; among equals, the earlier in the list (the first steps) first. */
  const nextUp = (limit = 3) => ACHIEVEMENTS.filter((a) => !a.secret && !data.unlocked[a.id]).map(card).sort((a, b) => b.progress / b.target - a.progress / a.target).slice(0, limit);

  return {
    get state() { return data; },
    nextUp,
    snapshot() {
      const cards = ACHIEVEMENTS.map(card), unlockedCount = countOf(data.unlocked), title = selectedTitle(data);
      return {
        unlocked: { ...data.unlocked }, progress: Object.fromEntries(cards.map((c) => [c.id, c.progress])), total: ACHIEVEMENTS.length, unlockedCount,
        titles: TITLES.map((t) => ({ ...t, unlocked: t.at <= unlockedCount })), titleId: title.id, titleName: title.name, nextUp: nextUp(), cards,
        unlockedStake: unlockedStakes(data),
        loreCount: data.stats.loreSeen.length, loreTotal: LORE_IDS.length, lore: LORE_ENTRIES.map(loreCard),
      };
    },
    resetRun() {
      run = newRun();
      recentLore = [];
    },
    /** We left this seat on purpose: whoever sits down there later, we too, is a newcomer. */
    leaveSeat(match, slot) {
      const id = seatOf(match, slot);
      if (!seats.delete(id)) return;
      keepSeat(id);
      run = newRun();
    },
    /** The lore entries discovered since the last call, as { id, title, category, icon, secret }, in the order found; the list is emptied. */
    consumeLore() {
      const out = recentLore;
      recentLore = [];
      return out;
    },
    /**
     * A trophy earned outside a match: 'scenario_medal' ({ medal: 'bronze' | 'silver' | 'gold', golds: the ids of every official
     * challenge whose best is Gold }), 'blueprint_stamp', 'replay_watch' or 'loadout_save', or 'campaign_progress' (the campaign store's progress(): { missions, records, ironVow }, lists of ids, so
     * sending the same again counts nothing twice). payload.now: the time (ms), in place of the clock. Returns the ids it unlocked, Emberlord included.
     */
    recordExternal(event, payload = {}) {
      const adds = Object.hasOwn(EXTERNAL, event) ? EXTERNAL[event](payload) : null;
      if (!adds) return [];
      const now = payload?.now ?? Date.now();
      for (const [k, n] of Object.entries(adds)) data.stats[k] = LISTS[k] ? LISTS[k].filter((id) => data.stats[k].includes(id) || Array.isArray(n) && n.includes(id)) : data.stats[k] + n;
      const c = { stats: data.stats, others };
      const { earned } = settle((id) => VALUE[id](c), now, EXTERNAL_IDS);
      save(now);
      return earned.map((a) => a.id);
    },
    /** The player's progress as a profile string (rooms.js's EHP2 format) to carry to another browser. extra: more profile fields, such as scenarios. */
    exportProfile(extra = {}) {
      if (unsaved) write(); // or a tab that imports it would have these counts, and then we would add them again
      const { unlocked, progress, stats, title } = data, dailyBest = extra.dailyBest ?? readDaily();
      return encodeProfile({ ...extra, achievements: { unlocked, progress, stats, title }, title, ...(dailyBest && { dailyBest }), exportedAt: extra.exportedAt ?? Date.now() });
    },
    /**
     * Merges a profile string into this store: unlocks and counts are joined (the earlier unlock, the higher count), the
     * title taken if none is worn, and the Daily Run's best kept. Anything malformed is refused whole and changes nothing.
     * Returns { ok: true, unlocked: [ids new to this store], earned: [those of them neither side had before], title, dailyBest } or { ok: false, error, unlocked: [] }.
     */
    importProfile(str, now = Date.now()) {
      const res = decodeProfile(str);
      if (!res.ok) return { ok: false, error: res.error, unlocked: [] };
      const a = res.data.achievements;
      const campaign = res.data.campaign; // for the campaign store's importCampaignBlock: this store only passes it on
      const loadouts = res.data.loadouts?.length ? res.data.loadouts : null; // passed on too, for the loadout store to merge
      if (a === undefined && res.data.dailyBest === undefined && !campaign && !loadouts) return { ok: false, error: 'empty', unlocked: [] };
      const kept = Array.isArray(a)
        ? { unlocked: Object.fromEntries(a.map((id) => [id, now])) }
        : a && typeof a === 'object' && !a.unlocked && !a.stats && !a.progress
          ? { unlocked: Object.fromEntries(Object.entries(a).filter(([k, v]) => BY_ID.has(k) && v).map(([k, v]) => [k, typeof v === 'number' ? v : now])) }
          : { ...a };
      if (kept.title === undefined) kept.title = res.data.title;
      const incoming = restore(JSON.stringify(kept));
      incoming.resetAt = 0; // a reset elsewhere must not wipe this store
      for (const id of Object.keys(incoming.unlocked)) incoming.unlocked[id] = Math.min(incoming.unlocked[id], now);
      const raw = read();
      if (raw) mergeFromDisk(restore(raw));
      const before = new Set(Object.keys(data.unlocked)), own = { ...data.stats };
      join(incoming);
      for (const k of Object.keys(base)) if (!LISTS[k]) base[k] += data.stats[k] - own[k]; // a higher count taken over is not a gain of ours: two tabs that import the same would add it twice
      const { earned } = settleLifetime(now);
      if (!data.title && open(incoming.title)) data.title = pick = incoming.title;
      const dailyBest = mergeDaily(res.data.dailyBest);
      save(now);
      return { ok: true, unlocked: Object.keys(data.unlocked).filter((id) => !before.has(id)), earned: earned.map((e) => e.id), title: selectedTitle(data).id, dailyBest, ...(campaign && { campaign }), ...(loadouts && { loadouts }) };
    },
    /** Wear a title that is open. Returns whether it was. */
    selectTitle(id) {
      const raw = read();
      if (raw) mergeFromDisk(restore(raw));
      if (!open(id)) return false;
      data.title = pick = id;
      save();
      return true;
    },
    reset(now = Date.now()) {
      const raw = read();
      const diskReset = raw ? restore(raw).resetAt : 0;
      const at = Math.max(count(now), data.resetAt + 1, diskReset + 1);
      data = { ...blank(), resetAt: at };
      base = { ...data.stats };
      pick = null;
      seats.clear();
      run = newRun();
      recentLore = [];
      foundAt.clear();
      unsaved = false;
      try { storage.setItem(KEY, JSON.stringify(data)); storage.removeItem(SEATS_KEY); } catch { /* nothing was kept */ }
    },
    /**
     * prev, next: two snapshots of the match in the order they came (prev null for the first one seen); slot: this player's hero.
     * meta.pinged: whether this player has
     * called the bots (left out, any call on the team is taken for theirs). meta.level: whether the server has just let their Level
     * call through; meta.drafted, meta.weekly: whether this match began with a draft, and whether the room's Expedition is the week's; meta.match: the server's name for the match. meta.now: the time (ms), in place of the clock.
     * An unlock is written to storage at once; counts on their way there, at most every two seconds. Returns the trophies this snapshot unlocked, as { id, name, desc, category, icon, secret }.
     */
    observe(prev, next, slot, meta = {}) {
      const me = next?.heroes?.[slot], T = next?.teams?.[me?.team];
      if (!me || !T || next.scenario === 'forge' || next.sandbox) return []; // a player's own challenge gives no trophies, for anyone can write an easy one, nor does the sandbox, where a command does it all
      const now = meta.now ?? Date.now();
      const st = me.stats;
      // Deltas count only between two snapshots of one match. Without the one before (just joined, reconnected), this
      // one is where counting starts: what the bot in our seat did before us is not ours.
      const was = prev?.heroes?.[slot], cont = !!was && prev.t <= next.t, stats = data.stats, stage = next.expedition?.stage;
      seat = seatOf(meta.match ?? next.mapSeed, slot);
      const last = seats.get(seat), held = last && last.run.t <= next.t && last.stage === stage ? last : null; // a clock gone back is another match
      if (slot !== run.slot || next.t < run.t || (run.mood !== null && next.mood !== run.mood) || (run.wave !== null && next.wave < run.wave) || st.kills < run.lastKills || st.pvp < run.lastPvp || st.heal < run.lastHeal || st.deaths < run.lastDeaths) {
        // The same seat, come back to: our run goes on. What we did of a night stands only while it is that night, and the streak is the bot's since.
        // Else another seat, or a different match. A mission taken back to its checkpoint looks like one, and the call to Level still stands.
        if (held) run = { ...held.run, ...(next.phase !== 'night' || next.wave !== held.run.wave ? newNight() : { alone: held.run.alone && st.deaths === held.run.lastDeaths }) };
        // A Duel is a match that began with two Embers: known only to a store that saw its first day.
        else run = { ...newRun(slot), levelIn: run.levelIn, duel: next.citadel !== true && next.wave === 0 && next.teams.filter((t) => t.alive).length === 2 };
        run.slot = slot;
      }
      if (!cont) run.streakBase = count(me.streak);
      const { pinged, emberLow, levelIn } = run;
      Object.assign(run, { t: next.t, mood: next.mood ?? run.mood, wave: next.wave ?? run.wave, lastKills: st.kills, lastPvp: st.pvp, lastHeal: st.heal, lastDeaths: st.deaths });
      const since = held ? held.since : cont ? prev.wave : next.wave;
      const passed = (n) => since < n && next.wave >= n; // night n fell after we took this seat, whether or not the line was up just then
      let dirty = false;
      const add = (o, k, n) => { if (n > 0) { o[k] += n; dirty = true; } };
      const gain = (k) => (cont ? Math.max(0, me.stats[k] - was.stats[k]) : 0);
      const fresh = cont ? (next.fx ?? []).filter((f) => f.id >= prev.nextId) : []; // effects new since the last snapshot
      // A trophy is for what players did, never for what a mission's script raised, captured or burst. What stands by nobody's order (`by`) is the script's.
      const story = !!next.campaign, ordered = (st) => !story || st.by !== undefined;
      const duos = heroSynergies(me).length;
      // Lore: an entry is found once, ever, and never in a campaign mission, which has its own Salvage Records. newLore is this snapshot's finds; recentLore waits for the client's toasts.
      const newLore = [];
      let fragPicked = 0, fogLore = false;
      const discover = (id) => {
        if (next.campaign || !id || !LORE_BY_ID.has(id) || stats.loreSeen.includes(id)) return;
        const e = LORE_BY_ID.get(id);
        stats.loreSeen.push(id);
        foundAt.set(id, now);
        dirty = true;
        newLore.push(id);
        recentLore.push({ id, title: e.title, category: e.category, icon: e.icon, secret: e.secret === true });
      };
      const fieldNote = () => nextUnseenFieldNote(stats.loreSeen);
      const unseenOr = (id) => (id && !stats.loreSeen.includes(id) ? id : fieldNote());

      add(stats, 'kills', gain('kills'));
      let cards = fresh.filter((f) => f.kind === 'scrap' && f.owner === slot).length; // only the card's burst has an owner
      // After a gap the burst may have come and gone: a Mastery draft with that card, settled meanwhile without an Empowered Relic, is taken for it.
      if (!cards && cont && next.t - prev.t > 0.4 && was.draft?.mastery && was.draft.choices.includes('scrap') && JSON.stringify(me.draft) !== JSON.stringify(was.draft) && size(me.empowered) === size(was.empowered)) cards = 1;
      const scavenged = Math.max(0, gain('scrap') - SCRAP_CARD * cards);
      add(stats, 'scrap', scavenged);
      add(run, 'kills', gain('kills'));
      add(run, 'pvp', gain('pvp'));
      add(run, 'heal', gain('heal'));
      if (cont) {
        // Ours by the sim's own word, not by our page's list of orders, which forgets one on a slow line.
        // shortcut: `by` names the last order only, so a piece we built that a teammate upgraded between two snapshots is not counted. Needs the sim to keep each tier's hand.
        const had = new Map(prev.structs.map((o) => [o.id, o.tier ?? 1]));
        for (const o of next.structs) {
          if (o.by !== slot || had.get(o.id) === (o.tier ?? 1)) continue;
          add(stats, (o.tier ?? 1) >= 2 ? 'upgraded' : 'built', 1);
          if (o.tier === 3) add(stats, 'tier3Built', 1);
          if ((o.tier ?? 1) === 1 && NEW_STRUCTS.includes(o.type) && !stats.newStructs.includes(o.type)) { stats.newStructs.push(o.type); dirty = true; }
          if (o.type === 'lamp') discover('lore_thaw_hearth_lamp');
        }
        // A Scrap drop is ours when it vanished within reach while our Scrap went up.
        if (me.alive && scavenged > 0) {
          const reach = hasRelic(me, 'scrap_magnet') ? 165 : SCAV_RANGE + 30;
          const near = (w) => Math.hypot(w.x - me.x, w.y - me.y) < reach;
          add(stats, 'dropsScavenged', (prev.wrecks ?? []).filter((w) => w.drop && near(w) && !(next.wrecks ?? []).some((n) => n.id === w.id)).length);
        }
        add(run, 'relics', size(me.relics) - size(was.relics)); // the ones a bot in this seat already held are not ours
        // Relics and Duos picked while we play open their entries; those the bot in this seat held before us do not.
        for (const id of me.relics ?? []) if (!(was.relics ?? []).includes(id)) discover(loreIdFor('relic', id));
        const hadDuos = heroSynergies(was);
        for (const id of heroSynergies(me)) if (!hadDuos.includes(id)) discover(loreIdFor('duo', id));
        const curStreak = count(me.streak), prevStreak = count(was.streak);
        if (curStreak < run.streakBase || curStreak < prevStreak) run.streakBase = 0;
        if (curStreak > prevStreak) run.streak = Math.max(run.streak, curStreak - run.streakBase);
      }
      add(run, 'sprints', fresh.filter((f) => f.kind === 'sprint' && f.owner === slot).length);
      // A lore fragment picked up by our own hero (its burst carries our slot as owner); its tag says where it lay.
      for (const f of fresh) {
        if (next.campaign || f.kind !== 'lore' || f.owner !== slot) continue;
        run.fragments++;
        fragPicked++;
        const [src, ref] = String(f.tag ?? '').split(':');
        if (src === 'wreck' || src === 'drop') {
          add(stats, 'wreckLore', 1);
          discover(fieldNote() ?? loreIdFor('map', next.map));
        } else if (src === 'convoy') discover(unseenOr('lore_convoy_manifest'));
        else if (src === 'boss') discover(unseenOr(loreIdFor('boss', ref)));
        else if (src === 'shrine') discover(unseenOr(loreIdFor('shrine', ref)));
        else if (src === 'map') discover(unseenOr(loreIdFor('map', ref || next.map)));
        else if (src === 'core') discover(unseenOr('lore_origin_first_ember'));
        else if (src === 'fog') discover(unseenOr('lore_eclipse_phantom_fog'));
        else discover(fieldNote());
        if (next.eclipse === 'phantom_fog') fogLore = true;
      }
      add(stats, 'powerups', fresh.filter((f) => ['power', 'goldrush', 'unity'].includes(f.kind) && f.owner === slot).length);
      if (meta.pinged !== undefined) {
        if (meta.pinged) run.pinged = true;
      } else if (T.ping) run.pinged = true; // bots never call, so a call on our team is a player's
      // Two may blow Level at once and the sim takes one: ours was the one if the team's fresh call, moments later, has our name.
      if (meta.level) run.levelAsk = next.t;
      if (run.levelAsk >= 0 && next.t - run.levelAsk <= 0.5 && next.campaign?.levelBy === slot) Object.assign(run, { levelIn: next.mapSeed, levelAsk: -1 });
      const ember = next.march ?? T.ember; // a March's one Ember rides its Cradle
      if (T.alive && ember.hp < ember.max * 0.25) run.emberLow = true;
      seats.set(seat, { since, stage, over: next.phase === 'over', run });
      if (!held || held.over !== (next.phase === 'over') || run.pinged !== pinged || run.emberLow !== emberLow || run.levelIn !== levelIn) keepSeat();
      if (cont && prev.phase !== 'night' && next.phase === 'night') Object.assign(run, newNight(), { night: { deaths: was.stats.deaths } }); // dusk: record deaths before night's first tick
      // A Twin Moon mini-Colossus (e.mini) is no Boss: it is neither seen nor felled as one.
      if (next.phase === 'night') for (const e of next.enemies ?? []) if (!e.mini && BOSS_IDS.includes(e.type) && !run.bosses.includes(e.type)) run.bosses.push(e.type);
      if (next.phase === 'night') for (const e of next.enemies ?? []) if (SPECIALIST_IDS.includes(e.type) && !run.specialists.includes(e.type)) run.specialists.push(e.type);
      // The last of the team still up, from then until dawn: falling after it undoes it.
      if (!me.alive) run.alone = false;
      else if (cont && next.phase === 'night' && next.heroes.some((h) => h !== me && h.team === me.team && !h.out) && // a hero on the bench did not fall
        next.heroes.every((h) => h === me || h.team !== me.team || !h.alive)) run.alone = true;
      const gone = cont && prev.phase === 'night' ? (prev.enemies ?? []).filter((e) => BOSS_IDS.includes(e.type) && !(next.enemies ?? []).some((n) => n.id === e.id)) : [];
      const at = (f, e) => Math.hypot(f.x - e.x, f.y - e.y) <= f.r;
      const bossPops = fresh.filter((f) => f.kind === 'pop' && f.r >= BOSS_POP && f.tag !== 'mini'); // only a boss bursts that wide, and a Twin Moon's mini-Colossus
      // After a gap the burst may have come and gone. Outside a mission a whole Boss leaves the field only by falling; a mini or a Void Weaver's mirage is none.
      const unseen = !story && cont && next.t - prev.t > 0.4 ? gone.filter((e) => !e.mini && e.mirage === undefined) : [];
      if (unseen.length || bossPops.length && (!story || run.bosses.length)) run.bossFell = true; // a script bursts as wide with no Boss about
      // Which boss fell: one gone from the field with a boss-wide burst where it stood.
      for (const e of gone) if (!e.mini && !run.fallen.includes(e.type) && (unseen.includes(e) || bossPops.some((f) => at(f, e)))) run.fallen.push(e.type);
      // A whole night completed to dawn with our Ember alive. A match can end in the very step of its last dawn
      // (a March, an Expedition's stage, Hollow Eclipse), won or not: the day's clock, at nothing all night, is then wound up.
      const dawn = cont && prev.phase === 'night' && T.alive && (next.phase === 'day' || (next.phase === 'over' && !next.campaign && next.wave === prev.wave && !(prev.timer > 0) && next.timer > 0));
      if (dawn) {
        for (const [k, id] of [['eclipsesSeen', prev.eclipse], ...run.bosses.map((b) => ['bossesSeen', b])]) {
          if (!LISTS[k].includes(id) || stats[k].includes(id)) continue;
          stats[k].push(id);
          dirty = true;
        }
        // A night survived opens the entries of what it threw at us, and of the hero who held.
        discover(loreIdFor('eclipse', prev.eclipse));
        for (const b of run.bosses) discover(loreIdFor('boss', b));
        for (const sp of run.specialists) discover(loreIdFor('enemy', sp));
        discover(loreIdFor('hero', me.kind));
      }
      // The most held at once, over every match: kept for trophies to come.
      add(stats, 'relics', size(me.relics) - stats.relics);
      add(stats, 'synergies', duos - stats.synergies);
      // A match that ended while our line was down is over at our first look at it. Taking a seat as a match ends wins nothing: we were in it from the first day, or saw a dusk from it. A Challenge has one player, there from its start.
      const stayed = since === 0 || next.wave > since || !!next.scenario;
      const over = next.phase === 'over' && (cont ? prev.phase !== 'over' : !!held && !held.over), won = over && !story && !next.expedition && next.winner === me.team && stayed; // a campaign mission is scripted, and an Expedition's stage is a third of a run: neither wins a match trophy nor clears a Stake
      if (over && MAP_IDS.includes(next.map) && !stats.mapsSeen.includes(next.map)) { stats.mapsSeen.push(next.map); dirty = true; }
      if (over) {
        discover(loreIdFor('map', next.map));
        discover(loreIdFor('hero', me.kind));
      }
      const mine = over && next.winner === me.team, cleared = mine && !!next.expedition && stayed;
      const finished = cleared && next.expedition.stage === STAGES - 1;
      const trio = cont && !classicKit(next) && computeTrioResonances(me).active.length > computeTrioResonances(was).active.length; // one a bot in this seat already had is not ours
      const anchored = fresh.some((f) => f.kind === 'anchor' && f.team === me.team);
      // What the Long Thaw left behind, each page by a cause of its own.
      if (anchored) discover('lore_thaw_sun_cradle');
      if (cleared) discover('lore_thaw_lockers');
      if (trio) discover('lore_thaw_graft');
      if (won) discover('lore_thaw_vigil');
      const newLink = () => {
        const links = (s) => computeAdjacencies(s.structs).links.filter((l) => l.team === me.team), had = new Set(links(prev).map((l) => `${l.a} ${l.b}`));
        return links(next).some((l) => !had.has(`${l.a} ${l.b}`) && next.structs.some((st) => (st.id === l.a || st.id === l.b) && ordered(st)));
      };
      const works = next.structs.filter((st) => st.team === me.team && ordered(st));
      // A Stake is cleared by a normal win, or by Night 10 of a match with no such end, reached from our seat with our
      // Ember standing: joining a match already past it clears nothing.
      const long = next.endless === true || (next.citadel === true && !next.march); // an escort has an end to win
      const night10 = !story && long && T.alive && passed(10);
      if (long ? night10 : won) add(stats, 'maxStakeCleared', stakeOf(next.stake) - stats.maxStakeCleared);
      const captured = fresh.some((f) => f.kind === 'capture' && f.team === me.team) && ((next.phase === 'day' && !story) || (T.coreBuff > 0 && !(prev.teams[me.team].coreBuff > 0))); // at dusk a half-paid Core bursts too, but gives no Blessing
      const shrined = fresh.some((f) => f.kind === 'shrine' && f.team === me.team);
      const convoy = fresh.some((f) => f.kind === 'convoy' && f.team === me.team); // the convoy's arrival carries team -1
      if (shrined && prev?.shrine?.kind) discover(loreIdFor('shrine', prev.shrine.kind));
      if (convoy) discover('lore_convoy_manifest');
      // The hidden origin: the whole Core taken while carrying an Empowered Relic, or Night 10 of a long match reached alive.
      if ((captured && size(me.empowered) > 0) || night10) discover('lore_origin_first_ember');
      const stakeLore = stakeOf(next.stake) >= 3 && (newLore.length > 0 || fragPicked > 0);

      const c = {
        stats, run, dawn, won, kind: me.kind, endless: next.endless === true, standing: T.alive, ember: ember.hp / ember.max,
        deathless: dawn && run.night !== null && next.wave >= 2 && me.stats.deaths === run.night.deaths,
        captured, shrined, shrine: prev?.shrine?.kind, trio, anchored, march: !!next.march,
        cleared, finished, stage: next.expedition?.stage, vows: size(next.expedition?.vows), weekly: meta.weekly === true,
        levelWon: mine && story && run.levelIn === next.mapSeed,
        awakened: cont && duos > heroSynergies(was).length, // one a bot in this seat already had is not ours
        tier2: works.filter((st) => (st.tier ?? 1) >= 2).length,
        endlessNight: !story && next.endless && !next.citadel && T.alive ? next.wave : 0,
        citadelNight: !story && next.citadel && T.alive ? next.wave : 0,
        tier3: works.filter((st) => st.tier === 3 && !(story && st.by < 0)).length,
        goldrush: fresh.some((f) => f.kind === 'goldrush' && f.team === me.team) || (cont && (T.goldrush ?? 0) > 0 && !((prev?.teams?.[me.team]?.goldrush ?? 0) > 0)),
        unity: fresh.some((f) => f.kind === 'unity' && f.team === me.team && (!story || f.owner !== undefined)) || (cont && (T.unity ?? 0) > 0 && !((prev?.teams?.[me.team]?.unity ?? 0) > 0)),
        empowered: cont && size(me.empowered) > size(was.empowered),
        duos, aspect: me.aspect, map: next.map, veteran: next.botDifficulty === 'veteran' && !next.citadel,
        drafted: meta.drafted === true && since === 0,
        reached: (n, night) => (passed(n) ? night : Math.min(n - 1, night)), // night n must not come with the seat
        night5: !story && T.alive && passed(5),
        convoy, fogLore, stakeLore,
        linked: !data.unlocked.adjacency_craft && cont && newLink(),
        others,
      };

      const { earned, dirty: moved } = settle((id) => VALUE[id](c), now);
      dirty ||= moved;
      if (cont && prev.phase === 'night' && next.phase === 'day') Object.assign(run, newNight()); // the night is over, after the trophies have read it
      unsaved ||= dirty;
      if (unsaved && (earned.length || newLore.length || over || now - savedAt >= SAVE_EVERY)) {
        save(now); // a lore find is written at once, as an unlock is
        keepSeat();
      }
      return earned;
    },
  };
}
