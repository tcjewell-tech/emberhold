// Emberhold browser client: sends this player's input and draws the snapshots the server
// sends back. No rules live here: canBuild, moveHero and shotHit are the sim's own, imported
// to colour the build ghost and to predict this player's own steps, shots and builds.
import { WORLD, CELL, TEAMS, HEROES, HERO_IDS, HERO_R, EMBER_R, STRUCTS, structBaseHp, ENEMIES, BOSS_IDS, BUILD_RANGE, NO_BUILD_NEAR_RIVAL, SCAV_TIME, scavRange, visible, enemyShieldMax, canBuild, buildCost, refundAmount, structAt, TIER2, TIER3, upgradeCost, lampBuildRadius, SPRINT, CORE_BUFF, SCRAP_DROP, PICKUP_TTL, ECLIPSES, CORE_DEF, LORE_FRAGMENT_DEF, SHRINES, SHRINE_DEF, STAKES, coreContestants, sovereignStep, moveHero, dash, shotHit, heroFireMult, heroSpeed, canCast, harpoonReach, nearestHostile, inArena, ARENA, POWERUPS, RELICS, SYNERGIES, MASTERY_CHOICES, UNITY_BUFF, vanguardLunge, ELITES, heroSynergies, hasRelic, isEmpowered, TEAM_SIZE, teamOf, clamp, dist2, cellOf, ALL_HERO_IDS, heroDef, PINGS, MAP_IDS, MAPS, ECLIPSE_IDS, RELIC_IDS, SHRINE_IDS, HERO_ASPECTS, aspectExtra, computeAdjacencies, ADJACENCY_SYNERGIES, computeTrioResonances, TRIO_RESONANCES, createGame, step, tideArcs, MUTATOR_DEFAULTS, bargeBoost } from './sim.js';
import { interpolate } from './interp.js';
import { createTimeline, createPredictor, createGunPredictor, createBuildPredictor, createFxPredictor, createRemovePredictor, createHiddenFireClock, createUnpacker, storeSeat, takeStoredSeat, firstSight } from './net.js';
import { PX, TILE, MOODS, GOLD, ALARM, PIPS, setPalette, ground, heroSprite, relicIcon, trioCrestIcon, achievementIcon, createArt } from './art.js';
import { createSound, panFromWorld } from './sound.js';
import { createTouch } from './touch.js';
import { botInput, nextPiece } from './bots.js';
import { ACHIEVEMENTS, ACHIEVEMENT_CATEGORIES, CATEGORY_LABELS, LORE_CATEGORIES, LORE_CATEGORY_LABELS, STAKE_THRESHOLDS, unlockedStakes, selectedTitle, createAchievementStore } from './achievements.js';
import { createGamepad, menuStep } from './gamepad.js';
import { createRunTelemetry, nightsHeld } from './telemetry.js';
import { buildMatchInsights } from './analytics.js';
import { PING_WHEEL, BUILD_WHEEL, sliceById, sliceFromVector, createPingTracker, createKillFeed } from './pings.js';
import { generateMap, groveStatus, terrainBlockingCells } from './maps.js';
import { MARCH, emberOf, marchEnd, openAnchors, trackPoint } from './march.js';
import { captureBlueprint, previewBlueprint, stampCoverage, createBlueprintQueue, createBlueprintStore } from './blueprints.js';
import { parseReplay, createReplayPlayer, createHighlightReel, createReplayLibrary } from './replay.js';
import { SCENARIO_IDS, SCENARIOS, evaluateTutorial, evaluateScenarioMedal, createScenarioStore } from './scenarios.js';
import { createForgeStore, encodeForge } from './challenge-forge.js';
import { createForgeUI } from './forge-ui.js';
import { createRoomLobbyUI, createLeaderboardUI, createRosterUI, bestSeat, createBlueprintUI, createKillFeedUI, createSpectatorUI, createPostMatchUI, createProfileTransferUI, createTimelineUI, abilityText } from './hud.js';
import { replayDownload, replayOverview, createReplayTheaterUI, createTutorialUI, createScenariosUI, createSandboxUI } from './theater.js';
import { CAMPAIGN_FILMS, classicKit, createCampaignStore, doctrineEffect, getMission, loadMissionPacks, nextMissionId } from './campaign.js';
import { campaignNote, createCampaignHudUI, createDebriefUI, createWarTableUI } from './campaign-ui.js';
import { createCampaignArt, drawCampaignWorldOverlay } from './campaign-art.js';
import { createCutscenePlayer, cutsceneCamera } from './campaign-cutscene.js';
import { campaignCues, campaignThemeFor, hornSound } from './campaign-sound.js';
import { createDraftUI } from './draft-ui.js';
import { createLoadoutStore, createLoadoutUI, planLoadout } from './loadouts.js';
import { isoWeek, stageLabel } from './expedition.js';
import { createExpeditionCamp, createExpeditionSheet, expeditionNote } from './expedition-ui.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls = '', text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text });
const labeled = (tag, lead, text) => { const row = el(tag); row.append(el('b', '', lead), ` ${text}`); return row; };
const nearWreck = (s, h) => h.alive && s.wrecks.some((w) => dist2(w.x, w.y, h.x, h.y) < scavRange(h) ** 2); // the sim's own reach, a Scrap Magnet's included
const canvas = $('game'), ctx = canvas.getContext('2d'), art = createArt(ctx), sound = createSound();
const trophies = createAchievementStore(undefined, (list) => award(list, slot >= 0)); // this player's achievements, kept in this browser (see the trophies section)
const telemetry = createRunTelemetry(); // what the snapshots showed of this run, for the end screen's chart
const gamepad = createGamepad();
const chart = createArt($('endChart').getContext('2d')); // the end screen's chart is drawn in the game's own letters
const shadeCanvas = document.createElement('canvas'), shade = shadeCanvas.getContext('2d');
const mini = $('minimap').getContext('2d');
const buildBtns = [...$('build').querySelectorAll('button[data-type]')];
// Pre-rendered radial alpha mask for nightfall pools of light, avoiding 50-100 gradient allocations per frame.
const lightMask = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
{
  const lc = lightMask.getContext('2d'), g = lc.createRadialGradient(128, 128, 32, 128, 128, 128);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  lc.fillStyle = g; lc.fillRect(0, 0, 256, 256);
}

const VIEW = { w: 704, h: 440 }; // the most art pixels any screen shows, so a big monitor is no advantage
const FX_SOUND = { ring: 'Shockwave', dash: 'Dash', heal: 'Mend', down: 'Hero down', scrap: 'Scavenge', ult: 'Ultimate', pop: 'Hit', blast: 'Hit', power: 'Power-up', capture: 'Power-up', fix: 'Build', arc: 'Arc', relic: 'Relic', streak: 'Streak', shrine: 'Shrine', blink: 'Blink', sprint: 'Sprint', scrapdrop: 'ScrapDrop', goldrush: 'Goldrush', unity: 'Unity', flame: 'Flame', nova: 'Nova', orbital: 'Orbital', snare: 'Snare', reflect: 'Reflect', shatter: 'Shatter', mortar: 'Mortar', jump: 'JumpPad', eruption: 'Eruption', ventTelegraph: 'Telegraph', hex: 'Hex', burrow: 'Burrow', leech: 'Leech', beam: 'Beam', split: 'Split', convoy: 'Convoy', lore: 'Lore', breakwater: 'SurgeWave', maelstrom: 'Vortex', rootling: 'Rootling', canopy: 'Bloom', harpoon: 'Harpoon', salvo: 'Salvo', arc_chain: 'ArcBeacon', repair_spark: 'ScrapPress', foghorn: 'Foghorn', tether: 'Tether', obelisk: 'Obelisk', stance_shift: 'StanceShift', ring_break: 'RingBreak', shroud_meteor: 'ShroudMeteor', tide_surge: 'TideSurge', crystal_pulse: 'Resonance', grove_bloom: 'GroveBloom', craneTelegraph: 'Telegraph', craneDrop: 'Mortar', anchor: 'Tier3', cradle_lock: 'Harpoon', cradle_break: 'Ember lost' };
const SPARING = new Set(['pop', 'blast', 'arc_chain']); // effects that come in bunches (a hit a pellet, an arc a link): two sounds a snapshot is all of them
// What each boss winds up to: the countdown its enemy carries, how far the blow reaches (world units; 90 is the brood's burst, as sim.js draws it), and the colour of the warning on the ground.
// The Leviathan's guns fire without a wind-up (no field); the Void Weaver's and the Hollow Star's beam carries its charge as a negative `age`, and has no ring (reach 0). The Chorus changes stance on a clock that is not on the wire (no field): its aura shows which.
const WINDUP = { colossus: ['slam', ENEMIES.colossus.slam.r, ALARM], matriarch: ['brood', 90, '#b9f27c'], sovereign: ['blink', ENEMIES.sovereign.blink.r, '#c47dff'], leviathan: [null, 0, ALARM], void_weaver: ['beam', 0, '#c47dff'], chorus: [null, 0, GOLD], hollow_star: ['beam', 0, '#c47dff'] };
/** Seconds until a boss's blow lands, or undefined while it is not winding up (a number countdown, or a beam still charging). */
const windLeft = (e) => { const f = WINDUP[e.type]?.[0], v = f && e[f]; return typeof v === 'number' ? v : v && v.age < 0 ? -v.age : undefined; };
const BOSS_POP = Math.min(...BOSS_IDS.map((id) => ENEMIES[id].r)) * 2; // a dying boss bursts at twice its radius: nothing else bursts as wide as the smallest of them
/** A Relic's multiplier as sim.js works it out (its relicBonus): `base` with the Relic, a quarter further from 1 once a Cursed Forge has empowered it. */
const relicMult = (h, id, base) => (hasRelic(h, id) ? 1 + (base - 1) * (isEmpowered(h, id) ? 1.25 : 1) : 1);
const trioOf = (h) => computeTrioResonances(classicKit(latest) ? [] : h); // Book I's missions have no Trio Resonances, as the sim's own trio has it
const WHY = {
  down: 'You are down', range: 'Too far away', occupied: 'Occupied', ember: 'Too close to an Ember',
  rival: 'Too close to a rival Ember', unit: 'Something is standing there', scrap: 'Not enough Scrap', bounds: 'Out over the water',
  terrain: 'The ground there is blocked', type: 'That structure is off in this match',
  limit: 'Max 3 Hearth Lamps per team',
};
// The build bar's keys, in the order of STRUCTS: the label on each and the code it sends.
const BUILD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-'], BUILD_CODES = BUILD_KEYS.map((k) => (k === '-' ? 'Minus' : `Digit${k}`));
// A call to the bots on our team: the key that makes it, and what the badge says while it stands.
const CALL_KEYS = { KeyZ: 'defend', KeyX: 'core', KeyC: 'raid', KeyV: 'build', KeyG: 'heal', KeyH: 'boss' };
const CALLS = { defend: 'Bots called home to defend', core: 'Bots called to the Core', raid: 'Bots called to raid', build: 'Bots called to build here', heal: 'Bots called to heal here', boss: 'Bots called to the boss' };
const PLACED_CALLS = ['build', 'heal', 'boss']; // calls that carry the point they were made at (pingPos)
const WHEEL_R = 44, BUILD_WHEEL_R = 64; // the radius of the ping wheel and of the build wheel, in art pixels
const HERO_HOLD = 30; // how near our hero a thumb must rest to open the build wheel, in screen pixels

// The browser's storage, or null where site data is blocked and a look at it or in it throws: the game then plays, and remembers nothing.
const [localStorage, sessionStorage] = ['localStorage', 'sessionStorage'].map((k) => { try { window[k].getItem(k); return window[k]; } catch { return null; } });

let ws, slot = -1, lobby = null, latest = null, humans = [], seq = 0, timeline = createTimeline();
// Our seat in a room ({ key, slot, match, room, menu }), for the page that comes after this one: see storeSeat. Null in the open match, where the seat is simply picked again.
// Until the server has answered for it, it is the one the page before this left. menu: the button that starts such a match.
let kept = takeStoredSeat(localStorage, sessionStorage, { room: new URLSearchParams(location.search).get('room') || '' }); // a link to another room is where we want to be now
// A seat to leave behind all the same, which this page does not ask for itself: the one we wait or draft in, which has no match yet, or ours in a locked room whose passcode was not given.
let spare = null;
const key = kept?.key ?? crypto.getRandomValues(new Uint32Array(4)).join('-'); // proves a reconnecting player is the one who held the seat
addEventListener('pagehide', () => storeSeat(localStorage, sessionStorage, (kept ?? spare) && { ...(kept ?? spare), save: campSave, playedIn, tutorial: tutorialProgress, unlocks: runUnlocks.map((a) => a.id), toasts: toasts.map((a) => a.id) }));
addEventListener('pageshow', (ev) => { // the browser kept this very page and shows it again: its seat is its own unless another tab has taken it over since
  if (!ev.persisted || !(kept ?? spare) || takeStoredSeat(localStorage, sessionStorage, { key })) return;
  kept = spare = null; // not ours to leave behind again: the two tabs would push each other out without end
  location.reload();
});
const snaps = []; // recent snapshots, each with the server time (ms) it shows
const cam = { x: WORLD.w / 2, y: WORLD.h / 2, scale: 1 };
let watch = -1; // once our Ember is lost: the hero slot the camera follows, 100 + team for that team's Ember, or -1 to fly free
let me = createPredictor(); // this player's hero, predicted locally
let gun = createGunPredictor(), builder = createBuildPredictor(); // and its shots and the structures it orders (and a Cog's Sentry)
let remover = createRemovePredictor(); // the structures we ordered removed, hidden until the server agrees or refuses
let firing = false; // is the trigger held (and the line up): our gun fires while it is
let spells = createFxPredictor(); // the bursts of our own Q and R
const hiddenFire = createHiddenFireClock(); // orders volleys while the page is hidden, or drawing too few frames to keep the gun's rate
let fireMult = 1, hiddenAt = performance.now(); // the gun's rate multiplier as the last frame worked it out, and when the hidden clock last ran
// Calls to the bots: the markers drawn where they were made, the kill feed, and the ping wheel while it is open
// ({ x, y } its centre in world units, slice the call under the pointer, via what opened it).
const pingTracker = createPingTracker(), killFeed = createKillFeed();
let wheel = null;
// Blueprints: the library (kept in this browser), the build orders a stamp queued (one a tick), and the blueprint the cursor is stamping.
const blueprints = createBlueprintStore(localStorage), bpQueue = createBlueprintQueue();
let bpStamp = null;
// The Replay Theater: saved replays, and the one playing ({ id, player, camera, follow, replay }) or null.
const replays = createReplayLibrary(localStorage);
let theater = null;
let watching = null; // the replay of our last match, on its way to the theater: 'asked', then { replay, slot } until we are out of the seat
// Scenarios: the medals won (kept in this browser), and the tutorial's progress.
const scenarioStore = createScenarioStore(localStorage);
const forgeStore = createForgeStore(localStorage);
let tutorialProgress = kept?.tutorial ?? {}, tutorialSig = '';
// The passcode of the room we are in (roomTried until the server lets us in), kept only to get back in after a dropped line; and the heroes picked on the open match's roster, which its lobby does not know until the join.
let roomPass = '', roomTried = '', myPicks = {};
let matchId = null, matchRoom; // the server's name for the match we hold a seat in and the code of its room (none for the open match), to ask for that same one after a dropped line
// Rooms: the room we are in (the server's roomView) or null for the open match, the heroes picked for each slot, and the seat the roster is choosing for.
let room = null, heroChoices = {}, rosterSlot = 0, roomAsked = false, tutorialShut = false, roomParam = new URLSearchParams(location.search).get('room') || '';
// The campaign: the saves (kept in this browser); the mission snapshot last heard, the outcome on the debrief and what it added to the save;
// the horn call asked for; whether a friend's mission was asked for a place; whether the War Table opens once we are out of the room;
// the mission a film is playing for; the mission packs, loaded once; and the camera a cutscene is easing.
const campaignStore = createCampaignStore(localStorage);
let campSave = kept?.save ?? null; // the save the mission of our room was started from ({ room, index, born }): its win goes there, whatever another tab has made active
let campHeard = null, campOutcome = null, campGains = null, hornAsked = '', campAsked = false, hubNext = false, filmFor = null, packs = null, sceneCam = null;
let padScores = false; // the scores sheet is held open by a controller's button
let menuAt = -1, menuSheet = null; // where a controller's D-pad stands among the open sheet's buttons
let qAt = -1e9, rAt = -1e9, qSeq = 0, rSeq = 0; // when we last showed our own Q and R ahead of the server (ms), and the inputs that carried them
let sprintAt = -1e9, sprintSeq = 0; // and our own Sprint, the same way
const fresh = (at) => performance.now() - at < 1000; // still waiting for the server's word on it (a second at most, if the line has died)
const keys = new Set();
const mouse = { x: innerWidth / 2, y: innerHeight / 2, wx: 0, wy: 0, left: false, right: false };
const seen = { phase: '', wave: -1, alive: [true, true, true], core: false };
let buildType = null, ghostWhy = null, lastOrder = '', dark = 0, lastFrame = performance.now(), zoom = 2, mood = -1, bannerUntil = 0;
let lastBuild = Object.keys(STRUCTS)[0]; // the piece a controller's build button brings back
let padLast = false; // a controller was used last, not the keys: for the tutorial's words
let pad = null; // this frame's controller reading while one is in use, else null (see frame)
let paused = false, frozen = false; // paused: our own match stands still (a player alone may stop it); frozen: the match the server is sending does
let skipCount = 0, skipNeed = 0; // how many seated players voted to skip the rest of the day, and how many are needed
// Trophies: the last snapshot the store was shown, whether we called the bots since, those unlocked in this match, and the toasts waiting their turn.
// The page before this one may have left some of both with its seat.
const trophiesNamed = (ids) => ACHIEVEMENTS.filter((a) => Array.isArray(ids) && ids.includes(a.id));
const runUnlocks = trophiesNamed(kept?.unlocks), toasts = trophiesNamed(kept?.toasts);
let runSeat = kept ? `${kept.match} ${kept.slot}` : ''; // the match and seat runUnlocks is of
let playedIn = kept?.playedIn ?? ''; // the last match (and stage) we saw being played from our seat: one that ended while we were away is ours too
let trophySnap = null, localPinged = false, localLevel = false, codexTab = 'all', codexView = 'trophies', loreTab = 'all', toasting = false, eraseUntil = 0, eraseTimer = 0, toastHideTimer = 0, toastNextTimer = 0;
const heard = { id: 0, phase: '', hp: 0, hitAt: 0, aegis: [] }, strides = new Map();
// The big moments throw sparks and jolt the camera. Both are for show only: they live here, not in the match.
// n sparks start `spread` world units out from the point (lifted `lift`), fly at up to `speed`, rise at `up` and last `life` s;
// `size` is their width in art pixels and `jolt` how far the camera is knocked when it happens mid-screen.
const BOOM = {
  fall: { n: 110, speed: 600, life: 1.6, jolt: 8, size: 3, spread: 12, lift: 20, up: 70, cols: ['#ffffff', '#55505a'] }, // an Ember goes out; its team's colour is added
  colossus: { n: 70, speed: 400, life: 1.2, jolt: 5, size: 3, spread: 24, lift: 0, up: 50, cols: ['#e58cff', '#b79cff', '#ffffff'] },
  slam: { n: 16, speed: 220, life: 0.6, jolt: 2.5, size: 2, spread: 50, lift: 0, up: 0, cols: ['#e58cff', '#d9cdb8'] },
  down: { n: 12, speed: 160, life: 0.6, jolt: 0, size: 2, spread: 0, lift: 14, up: 30, cols: [ALARM, '#ffffff'] },
  aegis: { n: 14, speed: 30, life: 0.9, jolt: 1.5, size: 2, spread: 44, lift: 20, up: 90, cols: ['#bfe9ff', '#ffffff'] }, // motes shed by the ring Aegis draws round a hero
  scrapdrop: { n: 10, speed: 110, life: 0.5, jolt: 0, size: 2, spread: 8, lift: 4, up: 60, cols: [GOLD, '#ffffff'] }, // a Scrap drop landing: a few chips of gold, and no jolt
  goldrush: { n: 16, speed: 140, life: 0.7, jolt: 0, size: 2, spread: 10, lift: 8, up: 70, cols: [GOLD, '#fff2a8'] }, // a Goldrush gem taken: a shower of gold, no jolt
  unity: { n: 18, speed: 60, life: 0.9, jolt: 0, size: 2, spread: 40, lift: 16, up: 80, cols: ['#ffb347', '#ffffff'] }, // Ember Unity: embers rise round whoever took it
  salvo: { n: 10, speed: 170, life: 0.5, jolt: 0.8, size: 2, spread: 10, lift: 4, up: 60, cols: ['#ff9a4d', GOLD] }, // one bomb of a Kestrel's salvo
  shroud_meteor: { n: 22, speed: 240, life: 0.8, jolt: 2.5, size: 3, spread: 16, lift: 4, up: 70, cols: ['#ff5f3a', '#ffb347', '#55505a'] }, // a piece of the Shroud coming down
  ring_break: { n: 26, speed: 300, life: 0.9, jolt: 3, size: 2, spread: 40, lift: 10, up: 30, cols: ['#c47dff', '#ffffff', '#55505a'] }, // a ring of the Hollow Star giving way
  foghorn: { n: 16, speed: 90, life: 1, jolt: 0, size: 2, spread: 30, lift: 30, up: 40, cols: [GOLD, '#dfe6f0'] }, // the Provident Beacon's horn: brass motes, no jolt
  lore: { n: 14, speed: 120, life: 0.7, jolt: 0, size: 2, spread: 10, lift: 8, up: 75, cols: [GOLD, '#c47dff', '#ffffff'] }, // a Lore Fragment read: gold and violet motes, no jolt
};
const sparks = [];
let shake = 0;
let alarmUntil = 0; // our Ember was hurt a moment ago: until this time (ms), mark its bar and point the way home if it is off screen
// Combat juice, all of it for show and none of it in the match: numbers that rise off whoever is hit or healed, a white
// flash on whoever was hit, the flash at a gun's mouth, and the tick on the crosshair when a shot of ours lands.
const popTexts = [], muzzles = [], hitFlash = new Map(), slamWarned = new Set();
const tiered = new Map(), dropBorn = new Map(); // the highest tier each structure has been seen at, and the time (ms) each new Scrap drop is first seen, for its fall
let prevEnemies = new Map(), prevScrap = null, prevT = Infinity, reconnected = false, eliteWave = -1, bossWave = -1, hitConfirmUntil = 0, critAt = 0;
const prevHeroes = new Map();
// The Dawn Relic Draft tray: hidden by B, and deaf to clicks for a moment after it opens under the cursor.
let draftHidden = false, draftOpenedAt = 0, draftSig = '', draftFocus = 0, padUseWas = false, pickAt = -1e9, pickSeq = 0, rerollAt = -1e9, rerollSeq = 0, relicSig = null;
let runStreak = 0; // our longest kill streak this match
// Career bests, kept on this computer.
const career = { runs: 0, wins: 0, bestEndless: 0, bestKills: 0, bestStreak: 0 };
function readCareer() { // what another tab has added since, too
  try {
    const kept = JSON.parse(localStorage.getItem('emberhold-career') || '{}');
    for (const k of Object.keys(career)) if (Number.isFinite(kept?.[k])) career[k] = Math.max(career[k], Math.floor(kept[k]));
  } catch { /* starts from nothing */ }
}
readCareer();

// ---------------------------------------------------------------- connection

const send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
// What the server says when it turns down a room request; a refusal not listed here is about a seat.
const ROOM_DENIALS = {
  missing: 'No room has that code.', passcode: 'Wrong passcode.', full: 'That room is full. A place may be kept for a player who dropped: try again in a minute.', slow_down: 'Too many tries: wait a moment.',
  rooms: 'Too many rooms are open on your network. Join one, or try again soon.',
  key: 'Could not join: reload the page.', not_host: 'Only the host can do that.', scenario: 'A scenario room cannot be changed.',
  self: 'You cannot kick yourself.', member: 'Join the room first.', not_over: 'The match is not over yet.', no_room: 'Not in a room.',
  crowd: 'There are too many players in the room for that.',
  draft: 'A draft is running: you get a seat when it ends.', turn: 'The draft refused that: it is not your turn, or the hero is gone.',
  expedition: 'The Expedition sets the rules of this room.',
};
const LAUNCH_DENIALS = ['bad', 'key', 'full', 'not_host', 'slow_down', 'rooms']; // what a startCampaign may be turned down with: the War Table says why

// Why a player back from a dropped line cannot have their match back.
const MATCH_GONE = {
  restarted: 'The server restarted and your match is gone. Pick a hero to play again.',
  ended: 'Your match ended while you were disconnected. Pick a hero to play again.',
};

/**
 * A new room is a new match with a clock of its own (its tick n starts again from 0): forget what the old one
 * taught the timeline and every predictor, and start the trophies and the Scrap drops' fall afresh.
 */
function resetNet() {
  timeline = createTimeline();
  snaps.length = 0;
  me = createPredictor();
  gun = createGunPredictor();
  builder = createBuildPredictor();
  remover = createRemovePredictor();
  spells = createFxPredictor();
  trophySnap = null;
  localPinged = false;
  dropBorn.clear();
  tiered.clear();
  killFeed.clear();
  pingTracker.clear();
  bpQueue.clear();
  hiddenFire.reset();
  tutorialProgress = {};
  tutorialSig = '';
  tutorialShut = false; // a new room's tutorial opens its panel afresh, whatever the last one's Close did
  linkMemo = { key: '', list: [] }; // the new room's structures share ids and sv with nothing we have drawn
  latest = null;
  prevT = Infinity;
  reconnected = true;
  newRun();
  telemetry.reset();
}

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  timeline = createTimeline(); // a new connection may be a new server, with its clock back at zero
  snaps.length = 0;
  reconnected = true; // nothing we remember of the old connection is to be compared with what the new one sends (see juice)
  frozen = false;
  let seated = false, confirmed = false; // confirmed: the server has said this connection holds our seat, so what our hero does in its snapshots is our doing
  ws.onclose = (ev) => {
    showDraft(null);
    confirmed = false;
    trophySnap = null;
    localPinged = false;
    skipCount = skipNeed = 0;
    $('offline').textContent = ev.code === 1013 ? 'The server is full. Trying again…' : 'Connection lost. Reconnecting…';
    $('offline').hidden = false;
    setTimeout(connect, 1500);
  };
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => send({ t: 'listRooms' }); // the room browser is filled at once, on the first connection and after every reconnect
  /** Out of our seat (left, kicked or moved to another room): back to the hero select screen. */
  const unseat = () => {
    if (confirmed && slot >= 0) { // on purpose, or sent out: not a dropped line, which keeps all this for our return
      trophies.leaveSeat(matchId, slot);
      runSeat = playedIn = '';
      campSave = null;
      $('campaignHub').hidden = true; // it was open over the debrief
    }
    slot = -1;
    kept = spare = null;
    seated = confirmed = false;
    trophySnap = null;
    localPinged = false;
    reconnected = true;
    setBuild(null);
    bpStamp = null;
    wheel = null;
    firing = false;
    mouse.left = mouse.right = false;
    keys.clear();
    pickAt = rerollAt = qAt = rAt = sprintAt = -1e9;
    me.known = false;
    skipCount = skipNeed = 0;
    setPaused(false, true);
    for (const id of ['hud', 'end', 'scores', 'settings', 'help', 'achievements', 'tutorialPanel', 'sandboxDrawer', 'spectatorBar', 'campaignHud', 'campaignDebrief', 'expeditionCamp']) $(id).hidden = true;
    campHeard = campOutcome = campGains = null;
    $('select').hidden = Boolean(theater); // a replay playing keeps the screen: closing it brings hero select back
    $('note').textContent = '';
    if (lobby) renderSelect();
    if (watching?.replay) setTimeout((w) => { openTheater(); openReplay(null, w.replay, w.slot); }, 0, watching); // once whatever put us out is through
    watching = null;
  };
  /** Into another room (or back to the open match): its match is not the one our timeline and predictors know. */
  const moved = (next) => {
    room = next;
    showDraft(null);
    unseat();
    resetNet();
    roomUI.update(room, Boolean(room?.host));
  };
  const feed = createUnpacker((m) => {
    if (m.t === 'state') {
      if (slot >= 0 && !confirmed) return; // the open match's, until the room answers
      const first = slot < 0 && latest?.mapSeed !== m.s.mapSeed; // nothing shown yet, or the last match's
      latest = m.s;
      if (first && lobby) renderSelect(); // now it is known who plays what
      humans = m.humans;
      if (Array.isArray(m.skip)) [skipCount, skipNeed] = m.skip;
      const at = (m.n * 1000) / 60, now = performance.now(), stood = frozen;
      frozen = Boolean(m.paused);
      if (stood && !frozen) timeline = createTimeline(); // the server's clock stood still while ours ran on: line the two up afresh
      if (!stood || !frozen) { // a paused match sends the same moment over and over: one copy of it is enough
        timeline.arrive(at, now);
        snaps.push({ at, s: m.s });
        if (snaps.length > 30) snaps.shift();
      }
      if (slot < 0 && lobby?.running && !lobby.over) $('mapPick').value = m.s.map;
      setPaused(slot >= 0 && frozen); // only a match we are in: the hero select screen is not paused by someone else's
      if (slot >= 0 && m.s.heroes[slot].alive) me.heard(m.acks[slot], m.s.heroes[slot]);
      if (slot >= 0) gun.heard(m.s.shots, slot, m.s.nextId - 1, now); // not while watching: Turret and AI shots have owner -1
      builder.heard(m.s.structs, now, m.done[slot] ?? -1); // done: the last of our inputs whose orders the server has tried
      remover.heard(m.s.structs, now, m.done[slot] ?? -1); // a removal refused comes back into view
      if (m.acks[slot] >= qSeq) qAt = -1e9; // its word on our Q is in this snapshot, spent or refused: stop standing in for it
      if (m.acks[slot] >= rSeq) rAt = -1e9;
      if (m.acks[slot] >= sprintSeq) sprintAt = -1e9;
      if (m.acks[slot] >= pickSeq) pickAt = -1e9;
      if (m.acks[slot] >= rerollSeq) rerollAt = -1e9;
      spells.heard(m.s.fx, heard.id, now);
      if (slot >= 0 && confirmed) { // what we did since the last snapshot, for the trophies and the end screen's chart: before onState, so a win's are on the end screen it puts up
        if (trophySnap && m.s.t < trophySnap.t) { // the clock went back: another match, with a medal and a tutorial of its own
          newRun();
          tutorialProgress = {};
        }
        telemetry.observe(trophySnap, m.s, slot);
        award(trophies.observe(trophySnap, m.s, slot, { pinged: localPinged, level: localLevel, drafted: lobby?.drafted, weekly: Boolean(lobby?.expedition?.week), match: matchId ?? undefined }));
        const discovered = showLore(); // Chronicles entries this snapshot opened: and the Codex rewritten if it is open
        if (discovered.length) {
          const hadLoreFx = (m.s.fx ?? []).some((f) => f.id > heard.id && f.kind === 'lore' && f.owner === slot); // hear() sounds a fragment we picked up
          if (!hadLoreFx) sound.play('Lore', 0.75); // an entry found by watching, not by a fragment
          if (!$('achievements').hidden) showCodex(true);
        }
        localPinged = localLevel = false; // the store remembers a call for the rest of the match
        trophySnap = m.s;
      }
      hear(m.s);
      if (slot >= 0 && !(stood && frozen)) killFeed.observe(snaps.at(-2)?.s ?? null, m.s, teamOf(slot), { ...lobby?.names, [slot]: '' }, slot); // our own match only, and not a paused one's repeats: those would replay the last change
      for (const p of pingTracker.ingestTeamPings(m.s.teams)) if (slot >= 0 && p.team === teamOf(slot) && p.by !== slot) sound.play(sliceById(p.kind)?.urgent ? 'PingUrgent' : 'Ping', 0.7);
      if (slot >= 0 && m.s.scenario === 'tutorial') {
        const r = evaluateTutorial(m.s, slot, tutorialProgress, builder.list(), document.body.classList.contains('touch') ? 'touch' : padLast ? 'pad' : 'keys');
        tutorialProgress = r.nextProgress;
        const sig = JSON.stringify(r);
        if (sig !== tutorialSig) tutorialUI.update(r); // 30 snapshots a second, and nearly all of them say the same
        tutorialSig = sig;
        tutorialNext.hidden = !r.done;
      }
      onState(m.s);
    } else if (m.t === 'draft') {
      showDraft(m.view);
    } else if (m.t === 'lobby') {
      $('offline').hidden = true;
      lobby = m;
      if (m.seat >= 0) rosterSlot = m.seat; // waiting for a draft: the roster chooses for the seat we wait in
      else if (slot < 0) { // somebody has the seat we were choosing for: our hero goes with us to the next open one
        const players = m.humans.map((h, i) => h || m.away.includes(i)), at = rosterSlot;
        const to = players[at] ? bestSeat(players.map((h, i) => !h && !m.out[teamOf(i)]), players, at) : -1;
        if (to >= 0) {
          if (myPicks[at]) myPicks = { ...myPicks, [to]: myPicks[at] };
          else if (heroChoices[at] && m.info?.host) send({ t: 'selectHero', slot: to, ...heroChoices[at] }); // a room keeps the host's
          rosterSlot = to;
        }
      }
      if (confirmed) {
        [matchId, matchRoom] = [m.match, m.info?.code];
        listRun(matchId);
        kept = m.info ? { key, slot, match: matchId, room: matchRoom, menu: m.info.campaign ? 'Campaign' : m.info.expedition ? 'Expedition' : m.info.scenario ? 'Scenarios' : '' } : null;
        spare = null;
      } else if (m.info) spare = m.seat >= 0 ? { key, slot: m.seat, match: '', room: m.room, menu: '' } : null;
      humans = m.humans;
      const was = room?.code; // a new connection starts in the open match: remember the room it dropped out of
      if (m.info) room = m.info;
      else if (m.room !== room?.code) room = null; // the open match: no room panel
      heroChoices = { ...m.heroChoices, ...Object.fromEntries(Object.entries(myPicks).filter(([i]) => !m.humans[i])) }; // our own picks stand until someone sits there (myPicks is emptied on entering a room)
      roomUI.update(room, Boolean(room?.host));
      const vote = room?.rematch; // in a room with company Play again is a vote: say how it stands, and that ours is in
      $('again').textContent = vote?.needed > 1 ? `${vote.voted ? 'Voted' : 'Play again'} (${Math.min(vote.votes, vote.needed)}/${vote.needed})` : 'Play again';
      $('voteNote').hidden = !(vote?.needed > 1 && vote.voted);
      $('voteNote').textContent = vote?.held ? 'You voted. The host lost their connection: the next match waits for them, a minute at most.' : `You voted. The next match starts at ${vote?.needed} votes, or a minute after everybody still on this screen has voted.`;
      if (!m.running || (m.over && slot < 0)) { // over: the open match has ended, and its end screen is only for those who played it
        latest = null;
        prevT = Infinity;
        snaps.length = 0;
        newRun();
        trophies.resetRun();
        telemetry.reset();
        seen.phase = '';
        seen.wave = -1;
        skipCount = skipNeed = 0;
        setPaused(false, true);
      }
      if (slot >= 0 && !seated) {
        seated = true; // reconnected: ask for our hero back, once (a new connection starts in the open match, so name the room and show its passcode)
        send({ t: 'join', slot, key, match: matchId, playerName: playerName(), ...(matchRoom && { code: matchRoom, passcode: roomTried = roomPass }) });
      } else if (slot < 0 && was && !room) send({ ...(spare?.room === was ? { t: 'join', slot: spare.slot, match: '' } : { t: 'joinRoom' }), code: was, key, passcode: roomTried = roomPass, playerName: playerName() }); // dropped while still choosing a seat, or in one that waits for a draft: back into the room all the same
      else if (kept && slot < 0 && !seated) { // the page before this one held a seat: back into it, the same way
        seated = roomAsked = true; // its address may name that same room
        campaignPacks().then(() => { // as for a friend's mission below
          if (ws.readyState === 1 && kept && slot < 0) send({ t: 'join', slot: kept.slot, key, match: kept.match, code: kept.room, playerName: playerName() });
        });
      }
      renderSelect();
      showCamp();
      if (campOutcome) showDebrief(campOutcome, campGains); // its buttons are the host's, and the crown may have passed on
      if (!$('campaignHub').hidden) warTableUI.update({ room: campaignRoom(), guest: !hosting() });
      if (roomParam && !room && slot < 0 && !roomAsked) { // a shared link (?room=CODE): into its room, once
        roomAsked = true;
        askName(); // a friend's run or mission seats them at once, past the Name box
        send({ t: 'joinRoom', code: roomParam, key, passcode: '', playerName: playerName() });
      }
      if (room?.campaign && slot < 0 && m.running && !campAsked) { // a friend's mission (a shared link, or its row in the browser): straight into the first free place of its crew, once
        const { code } = room;
        campAsked = true;
        campaignPacks().then(() => { // the mission's own pack first: a touch player's aim asks it where to go (campaignBotDirective)
          if (ws.readyState !== 1 || !room?.campaign || room.code !== code || slot >= 0) return; // gone elsewhere, or seated by hand, meanwhile
          const i = freePlace(); // as the places are now
          if (i >= 0) send({ t: 'join', slot: i, key, playerName: playerName() }); // no hero named: the place keeps the mantle the story gives it
        });
      }
      if (room?.expedition && slot < 0 && m.running && !campAsked) { // a friend's Expedition, the same way: the place comes with the hero and kit the run has there
        campAsked = true;
        const i = freePlace();
        if (i >= 0) send({ t: 'join', slot: i, key, playerName: playerName() });
      }
    } else if (m.t === 'joined') {
      if (room?.campaign) { // a mission is a match of its own, and the next one may seat us on another team: forget the last one's clock, predictions and camera
        resetNet();
        campHeard = campOutcome = campGains = sceneCam = null;
        $('campaignDebrief').hidden = $('campaignHub').hidden = true;
        if (campSave?.room !== room.code || !campSave.born) campSave = { room: room.code, ...campaignStore.place() }; // or a friend with no save has begun one since
      }
      campAsked = true; // seated: leaving the seat later is not undone for us
      seated = confirmed = true;
      slot = m.slot;
      seen.phase = '';
      seen.wave = -1;
      trophySnap = null; // the trophies count from here: not what a bot did in this seat before us
      localPinged = localLevel = false;
      pickAt = rerollAt = sprintAt = -1e9;
      me.known = false;
      if (theater) closeTheater(); // the next match takes the screen from a replay
      if (!$('select').hidden) for (const id of SHEETS) $(id).hidden = true; // a host at the room's rules is taken along by the others' vote
      $('select').hidden = true;
      $('hud').hidden = false;
      placeBadges(); // one may have come just before the seat (countMissed)
      setupHud();
      if (campSave && !campSave.born) badge('No campaign save yet: press Start a save to keep what you earn', 12000);
    } else if (m.t === 'left') {
      unseat();
    } else if (m.t === 'roomJoined') {
      const back = seated && !confirmed; // we asked for the seat we had: the answer to that comes next, and if it is no, another seat is ours to choose
      const ticks = tutorialProgress;
      moved(m.room);
      if (back) tutorialProgress = ticks;
      if (back && campSave?.room === m.room.code) campaignStore.resume(campSave);
      roomPass = m.room.locked ? roomTried : ''; // an open room has none, whatever was last tried elsewhere
      myPicks = {};
      roomParam = ''; // in: a later wrong passcode is not taken for the shared link's
      tutorialShut = false;
      roomUI.setStatus(m.room.scenario ? '' : `Joined ${m.room.name || m.room.code}.`, 'good'); // a scenario starts at once, over this panel
      if (m.scenario) sound.play('ScenarioStart');
      history.replaceState(null, '', m.room.maxPlayers > 1 && m.room.code !== 'MAIN' ? `?room=${encodeURIComponent(m.room.code)}` : location.pathname);
      campAsked = back;
      if (m.expedition) { // our own run: its sheet steps aside. Friends need the room's code
        $('expeditionSheet').hidden = true;
        if (room.maxPlayers > 1) badge(`Room ${room.code}: this page's address invites friends`, 12000);
      }
      if (m.campaign) { // our own mission's room: the War Table steps aside
        room.campaign ??= { missionId: m.campaign };
        $('campaignHub').hidden = true;
      }
    } else if (m.t === 'leftRoom') {
      moved(null);
      roomPass = '';
      roomUI.setStatus('');
      history.replaceState(null, '', location.pathname);
      if (hubNext) openCampaign(); // the debrief's War Table button
    } else if (m.t === 'missed') {
      countMissed(m);
    } else if (m.t === 'kicked') {
      if (kept) [matchId, slot, confirmed] = [kept.match, kept.slot, true]; // also while our line was down: out of that seat for good
      moved(null);
      roomPass = '';
      history.replaceState(null, '', location.pathname);
      roomUI.setStatus('The host removed you from the room.', 'bad');
      $('note').textContent = 'The host removed you from the room.'; // the room's panel is far down the page
      $('note').scrollIntoView({ block: 'center' });
      hubNext = false;
    } else if (m.t === 'denied' && (MATCH_GONE[m.why] || (m.why === 'missing' && (slot >= 0 || kept) && !confirmed))) { // back from a dropped line, but our match (or its whole room) is gone
      const menu = kept?.menu;
      moved(room);
      roomUI.setStatus(''); // no "Joined" under that
      if (!room) history.replaceState(null, '', location.pathname); // its share link leads nowhere now
      $('note').textContent = (MATCH_GONE[m.why] ?? MATCH_GONE.ended).replace('Pick a hero', menu ? `Open ${menu}` : 'Pick a hero');
      $('note').scrollIntoView({ block: 'center' }); // hero select is longer than a screen
    } else if (m.t === 'rooms') {
      roomUI.renderRooms(m.rooms);
    } else if (m.t === 'expeditionResult') {
      if (!m.ok) badge(expeditionNote(m.error), 4000, 'bad');
    } else if (m.t === 'leaderboard') {
      if (m.board === weekBoard()) expeditionUI.board(m.entries);
      if (Array.isArray(m.boards)) lbUI.setBoards(m.boards);
      lbUI.setEntries(m.entries ?? [], m.board);
    } else if (m.t === 'replay') {
      gotReplay(m);
    } else if (m.t === 'sandboxResult') {
      sandboxUI.setStatus(m);
    } else if (m.t === 'error') {
      if (m.error === 'sandbox_forbidden') sandboxUI.setStatus({ ok: false, error: m.error }, 'Sandbox commands work only in your own sandbox.');
      else if (watching === 'asked' && ['rate_limited', 'slow_down'].includes(m.error)) setTimeout(() => watching === 'asked' && send({ t: 'getReplay' }), 1100); // an export just before it: the server sends one a second
      else badge(m.error === 'rate_limited' ? 'Slow down: one replay a second' : 'The server refused that');
    } else if (m.t === 'campaignResult') {
      const horn = m.ok && m.action === 'triggerHorn' ? hornSound(m.call ?? hornAsked) : null;
      if (m.ok && m.action === 'triggerHorn' && (m.call ?? hornAsked) === 'level') localLevel = true; // our own call: the server answers only whoever blew it
      if (!m.ok) badge(campaignNote(m.error));
      else if (horn) sound.play(horn, 0.8);
      else if (m.action === 'retryCheckpoint') showDebrief(null); // back at the checkpoint: the mission goes on
    } else if (m.t === 'campaignOutcome') {
      if (slot >= 0) { // a won mission goes into the save it was started from; with no save it is shown and not kept
        listRun(m.match); // we may hear of it before the lobby names the match
        keepOutcome(m);
      }
    } else if (m.t === 'denied' && (m.why === 'campaign' || (LAUNCH_DENIALS.includes(m.why) && !($('campaignHub').hidden && $('campaignDebrief').hidden)))) {
      if ($('campaignHub').hidden) badge(campaignNote(m.why)); // a mission sets its room's rules; or the debrief's Next Mission was turned down
      else warTableUI.update({ status: campaignNote(m.why), kind: 'bad' }); // what the War Table asked for, it answers for
    } else if (m.t === 'denied' && LAUNCH_DENIALS.includes(m.why) && !$('expeditionSheet').hidden) {
      expeditionUI.status(expeditionNote(m.why));
    } else if (m.t === 'denied' && m.why === 'seated') {
      // We hold a seat already (a second press, say), so there is nothing to do.
    } else if (m.t === 'denied' && m.why === 'passcode' && !confirmed && (kept || roomParam)) { // a shared link to a locked room, or our own seat in one
      const ours = kept;
      if (!offerRoom(kept?.room ?? roomParam)) {
        unseat();
        spare = ours; // not given now: the seat is still kept for us, and the next page may ask again
      }
    } else if (m.t === 'denied' && ROOM_DENIALS[m.why]) {
      if (confirmed) badge(ROOM_DENIALS[m.why], 6000, 'bad'); // in a match, where the room panel is out of sight
      else {
        roomUI.setStatus(ROOM_DENIALS[m.why], 'bad');
        $('roomLobby').querySelector('.status')?.scrollIntoView({ block: 'nearest' }); // far down hero select, where a shared link that fails is not looked for
      }
      if (room) roomUI.update(room, Boolean(room.host)); // a setting the server refused goes back to what it was
      if ((slot >= 0 || kept) && !confirmed) unseat(); // the room would not have us back after a dropped line: choose again, rather than wait at a HUD nothing reaches
    } else if (m.t === 'denied') {
      if ((slot >= 0 || kept) && !confirmed) unseat(); // our hero was not there to take back: choose again, with the last match's sheets out of the way
      $('note').textContent =
        m.why === 'taken' ? 'Someone just took that hero. Pick another.' : m.why === 'out' ? 'That team is not playing in this match any more. Pick another.' : m.why === 'canon' ? campaignNote(m.why) : 'Could not join that slot.';
    }
  });
  ws.onmessage = (ev) => feed(ev.data);
}

/** Who plays a slot. A name is another player's own text: it goes on the page as text only. */
const who = (i) => (i === slot ? 'You' : humans[i] ? lobby?.names?.[i] || 'Player' : 'Bot');
const whoIn = (i) => (i !== slot && humans[i] ? who(i) : who(i).toLowerCase()); // inside a sentence: a name keeps its capitals
/** A team's name, led in high contrast by the shape that marks what is its own on the map. */
const teamName = (k) => (prefs.contrast ? `${PIPS[k]} ` : '') + TEAMS[k].name;
/** A rival this match never had: it has not lost. */
const absent = (s, k) => (s.campaign ? k !== s.campaign.team && !getMission(s.campaign.missionId).rivals.includes(k) : s.citadel && k > 0);

/** Is there a rival left to raid? Not in a mission of our own team alone, nor in a Citadel, nor with rivals at peace. */
const canRaid = (s, team) => s.pvp !== false && s.teams.some((T, k) => k !== team && T.alive && !absent(s, k));

// ---------------------------------------------------------------- screens

/**
 * Hero select is one grid: each hero described once along the top, then a row of join buttons for each team.
 * Its cells go in row by row, so Tab reads Amber's five, Azure's five, Jade's five. One click still joins.
 */
function renderSelect() {
  renderModes();
  const citadel = $('citadel').checked; // only Team Amber is played in a Citadel
  const open = [];
  const cells = [el('span')]; // the corner over the team names
  for (let k = 0; k < TEAM_SIZE; k++) cells.push(el('div', 'hero', `Seat ${k + 1}`)); // which hero a seat plays is its own choice (the roster above)
  TEAMS.forEach((T, team) => {
    const gone = room?.campaign || team >= (room?.mutators?.teams ?? TEAMS.length) ? 'Closed' : 'Fallen'; // a team the match never had has not fallen
    const head = el('h3', 'row', `Team ${teamName(team)}`);
    head.style.setProperty('--team', T.color);
    cells.push(head);
    for (let k = 0; k < TEAM_SIZE; k++) {
      const i = team * TEAM_SIZE + k, { kind, aspect } = choiceOf(i), state = citadel && team ? 'Closed' : lobby.out[team] ? gone : lobby.seat === i ? 'Yours' : lobby.humans[i] ? 'Taken' : lobby.away.includes(i) ? 'Away' : 'Open';
      open[i] = state === 'Open';
      const join = el('button', 'panel join');
      join.style.setProperty('--team', T.color);
      join.disabled = state !== 'Open';
      join.setAttribute('aria-label', `${HEROES[kind].name}, Team ${T.name}, ${state.toLowerCase()}`);
      join.append(portrait(kind, team, 0, aspect), el('em', '', state));
      join.onclick = () => joinSeat(i, choiceOf(i));
      cells.push(join);
    }
  });
  $('teams').replaceChildren(...cells);
  const players = lobby.humans.map((h, i) => h || lobby.away.includes(i));
  const play = lobby.seat >= 0 ? -1 : bestSeat(open.map((free, i) => free && playsHere(i, choiceOf(rosterSlot))), players, rosterSlot);
  rosterUI.update({ heroChoices, slot: rosterSlot, mutators: room?.mutators ?? (citadel ? { citadel: true, march: $('march').checked } : null), taken: players.map((h, i) => h && i !== lobby.seat), play, note: lobby.seat >= 0 ? (room?.host ? 'You have this seat. Press Start draft in the room panel below.' : 'You have this seat. The host starts the draft.') : open.includes(true) ? 'Not in this match: it has already begun. Take an open seat above, or wait for the next one.' : 'Every seat is taken. Make a room below, or wait.' });
  showCareer();
}
/** Does seat i give that hero? A match under way keeps the heroes it began with. */
const playsHere = (i, { kind, aspect }) => !lobby.running || lobby.over || room?.status === 'over' || (latest?.heroes[i].kind === kind && (latest.heroes[i].aspect ?? 0) === aspect);
/** Join at seat i as that hero, in the modes the page shows. */
const joinSeat = (i, { kind, aspect }) => takeSeat({ t: 'join', slot: i, key, endless: $('endless').checked, citadel: $('citadel').checked, march: $('march').checked, stake: Number($('stake').value) || 0, daily: $('daily').checked ? today() : '', kind, aspect, map: $('mapPick').value, playerName: playerName() });
/** The first seat of this room's match that is open: neither taken nor kept for a player whose line dropped. -1 for none. */
const freePlace = () => lobby.humans.findIndex((taken, i) => !taken && !lobby.away.includes(i) && !lobby.out[teamOf(i)]);
/** The hero a slot will play: the one picked for it on the roster (the server's lobby echoes every pick), else the slot's own. */
const choiceOf = (i) => heroChoices[i] ?? { kind: HERO_IDS[i % TEAM_SIZE], aspect: 0 };
/** A copy of a hero's cached sprite, so one sprite can stand in several places on the page. */
function portrait(kind, team, f = 0, aspect = 0) {
  const src = heroSprite(kind, team, f, aspect), c = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height });
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}
const playerName = () => $('playerName').value.trim().slice(0, 24);
/** On the way into company with no name given yet: ask for one. */
function askName() {
  if (playerName()) return;
  $('playerName').value = prompt('Your name, for the others in the room:') ?? '';
  $('playerName').onchange();
}

/** Today's date as the Daily Run counts it: UTC, so everyone's day turns at the same moment and plays the same match. */
const today = () => new Date().toISOString().slice(0, 10);
/** The furthest night this computer has reached in that day's Daily Run (kept as { date, best }: one day's, the latest played). */
function dailyBest(date) {
  try {
    const kept = JSON.parse(localStorage.getItem('emberhold-daily') || '{}');
    return kept?.date === date && Number.isFinite(kept.best) ? kept.best : 0;
  } catch { return 0; }
}
/** Keeps how far this Daily Run went, if that is further than before. Returns whether it was. */
function keepDaily(s) {
  if (s.wave <= dailyBest(s.daily)) return false;
  try { localStorage.setItem('emberhold-daily', JSON.stringify({ date: s.daily, best: s.wave })); } catch { /* not remembered */ }
  return true;
}
/** What opens Ember Stake k, for one who has not opened it. */
const stakeLock = (k) => `${STAKE_THRESHOLDS[k]} trophies, or clear ${STAKES[k - 1].name.split(' · ')[0]}`;

let mapWanted = ''; // the map picked for the next match, while the box shows the one being played
$('mapPick').onchange = () => { mapWanted = $('mapPick').value; };
let ownModes = null; // the modes this player had chosen, while the boxes show a running match's
/**
 * The mode bar over the teams: Endless, Citadel, the Daily Run and the Ember Stake. While a match is running they show
 * what it was started with and cannot be changed; before one, whoever joins first starts it with what they show.
 */
function renderModes() {
  const run = lobby.running && !lobby.over, open = unlockedStakes(trophies), date = run && lobby.daily ? lobby.daily : today(), best = dailyBest(date);
  const boxes = ['endless', 'citadel', 'march', 'daily'];
  if (run) {
    ownModes ??= [...boxes.map((id) => $(id).checked), $('stake').value];
    for (const id of boxes) $(id).checked = Boolean(lobby[id]);
  } else if (ownModes) {
    boxes.forEach((id, i) => { $(id).checked = ownModes[i]; });
    $('stake').value = ownModes.at(-1);
    ownModes = null;
  }
  const stake = run ? lobby.stake : Math.min(Number($('stake').value) || 0, open);
  $('stake').replaceChildren(...STAKES.map((S, k) => Object.assign(new Option(k > open ? `${S.name} (locked: ${stakeLock(k)})` : S.name, k), { disabled: k > open && k !== stake })));
  $('stake').value = stake;
  $('stake').title = STAKES[stake].text;
  for (const id of [...boxes, 'stake', 'mapPick']) $(id).disabled = run;
  if ($('daily').checked) $('mapPick').disabled = true; // the day's match has a map of its own
  $('mapPick').value = run ? latest?.map ?? '' : $('daily').checked ? MUTATOR_DEFAULTS.map : mapWanted; // the lobby does not name the map: the match's own snapshots do
  $('dailyInfo').textContent = `${date}${best ? ` · best night ${best}` : ''}`;
  $('modeText').textContent = [
    run && (room?.status === 'over' ? 'The match is over: take a seat to see how it ended and to vote for another.' : 'A match is in progress: join it as it was started.'),
    $('daily').checked && 'Daily Run: today\'s match, on the same map for everyone.',
    $('endless').checked && 'Endless: play on until every Ember has fallen; each night is harder than the last.',
    $('march').checked && ($('citadel').checked ? 'Cradle March, as a Citadel: co-op against the AI alone. Haul the one Ember home to Team Amber\'s Hearthstone; if its Cradle breaks, the run is over.'
      : 'Cradle March: there is one Ember, in a chain cradle. Stand by it to haul it to your Hearthstone by day, and guard it at night.'),
    $('citadel').checked && !$('march').checked && 'Citadel: co-op against the AI alone. Everyone defends Team Amber\'s Ember for as many nights as it lasts.',
    stake > 0 && `${STAKES[stake].name}: ${STAKES[stake].text}${stake > 1 ? ', on top of every Stake below it' : ''}.`,
  ].filter(Boolean).join(' ');
}
// Endless and Citadel are one or the other: a Citadel already plays on until its Ember falls. A March has its own end, and is never the Daily Run.
for (const [id, ...others] of [['endless', 'citadel', 'march'], ['citadel', 'endless'], ['march', 'endless', 'daily'], ['stake'], ['daily', 'march']]) $(id).onchange = () => {
  if ($(id).checked) for (const other of others) $(other).checked = false;
  if (lobby) renderSelect();
};

/** What this computer remembers of the matches played on it, in a line on hero select once there is one to remember. */
function showCareer() {
  $('career').hidden = !career.runs;
  $('tutorialBtn').hidden = career.runs > 0 || campaignStore.progress().missions.length > 0; // only for someone who has played nothing here yet
  const parts = [`${career.runs} ${career.runs === 1 ? 'match' : 'matches'}`, `${career.wins} won`, `most AI kills ${career.bestKills}`, `longest streak ${career.bestStreak}`];
  if (career.bestEndless) parts.push(`longest endless match ${career.bestEndless} ${career.bestEndless === 1 ? 'night' : 'nights'}`);
  $('career').replaceChildren(el('b', '', 'Career'), ` ${parts.join(' · ')}`);
}

/** The match is over: count it, keep whatever records of ours it broke, and return a line for each of those. */
function recordRun(s, slot) {
  if (s.sandbox || s.scenario === 'tutorial') return []; // practice is not a match of ours, and a sandbox's kills would be a record for ever
  readCareer();
  const h = s.heroes[slot], bests = [];
  const beat = (k, v, text) => {
    if (v <= career[k]) return;
    if (career.runs) bests.push(text); // on a first match everything is a record, which is no news
    career[k] = v;
  };
  beat('bestKills', h.stats.kills, `Personal best: ${h.stats.kills} AI kills`);
  beat('bestStreak', runStreak, `Personal best: a streak of ${runStreak}`);
  const held = nightsHeld(s);
  if (s.endless && !s.scenario) beat('bestEndless', held, `Personal best: an endless match of ${held} ${held === 1 ? 'night' : 'nights'}`);
  career.runs++;
  if (s.winner === h.team) career.wins++;
  try { localStorage.setItem('emberhold-career', JSON.stringify(career)); } catch { /* not remembered */ }
  return bests;
}

/** The slots of our four teammates, in hero order: the squad panel lists them and not us, whose health is in a panel of its own. */
const mates = () => HERO_IDS.map((_, k) => teamOf(slot) * TEAM_SIZE + k).filter((i) => i !== slot);
/** The table row of the hero in slot i as the match has it (its kind, and its Aspect's Q and R), else as it was picked. */
const defAt = (i) => (latest?.heroes[i] ? heroDef(latest.heroes[i]) : HEROES[choiceOf(i).kind]);
let hudKind = ''; // the hero (kind and Aspect) and mode the HUD was last set up for
const hudKey = (s) => `${s.heroes[slot].kind}:${s.heroes[slot].aspect ?? 0}:${s.march !== undefined}`;

/**
 * A Relic's icon on a canvas of its own (the cached sprite can be in only one place on the page), named in its tooltip.
 * h: the hero who carries it; one a Cursed Forge has empowered for that hero wears a gold rim and says so.
 */
function relicBadge(id, h = null) {
  const src = relicIcon(id), R = RELICS[id], emp = isEmpowered(h, id);
  const c = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height, className: emp ? 'emp' : '' });
  c.getContext('2d').drawImage(src, 0, 0);
  c.title = R ? `${R.name}${emp ? ' (Empowered +25%)' : ''}: ${R.text}` : id;
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', c.title);
  return c;
}
/** A Trio Resonance's crest, as a Relic's badge is made, in a gold-rimmed well. */
function trioBadge(id) {
  const src = trioCrestIcon(id), R = TRIO_RESONANCES[id], c = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height, className: 'trioCrest' });
  c.getContext('2d').drawImage(src, 0, 0);
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', R.name);
  const box = Object.assign(el('span', 'trio'), { title: `Trio ${R.name}: ${R.text}` });
  box.append(c);
  return box;
}
/** A Duo Synergy's badge: its name, or only its first letter where there is no room, and what it does in the tooltip. */
const synergyBadge = (id, short) => Object.assign(el('b', 'syn', short ? SYNERGIES[id].name[0] : SYNERGIES[id].name), { title: `Duo Synergy ${SYNERGIES[id].name}: ${SYNERGIES[id].text}` });

/** A milestone's picture on the end screen's timeline: a Relic's icon or a Trio's crest. The rest are letters. */
const milestoneBadge = (m) => (m.kind === 'trio' ? trioBadge(m.id).firstChild : m.kind === 'relic' ? relicBadge(m.id) : m.kind === 'empowered' ? relicBadge(m.id, { empowered: [m.id] }) : null);

function setupHud() {
  const team = teamOf(slot), d = defAt(slot), plain = HEROES[latest?.heroes[slot]?.kind ?? choiceOf(slot).kind];
  hudKind = latest?.heroes[slot] ? hudKey(latest) : '';
  $('embers').replaceChildren(
    ...(latest?.march ? [0, 1] : TEAMS).map((T, k) => { // a March has one Ember: its Cradle's health, then how far along whose leg it is (filled in by hud)
      const box = el('div', k === team ? 'ember mine' : 'ember'), top = el('span'), bar = el('div', 'bar');
      if (latest?.march) box.className = 'ember wide';
      box.style.setProperty('--team', latest?.march ? 'var(--good)' : T.color);
      box.title = latest?.march ? (k ? 'How far the Cradle is along a team\'s leg of the track: at 100% that team wins' : 'The Cradle\'s health') : k === team ? `Team ${T.name}: your Ember` : `Team ${T.name}'s Ember`;
      top.append(el('b', '', T.name ?? 'Cradle'), el('em', 'num'));
      bar.append(el('i'));
      box.append(top, ...(prefs.contrast ? [el('small', '', latest?.march ? '' : PIPS[k])] : []), bar); // in high contrast the team's shape sits at the head of its bar: the name's line has no room for it
      return box;
    }),
  );
  $('squad').style.setProperty('--team', TEAMS[team].color);
  $('squad').replaceChildren(
    ...mates().map((i) => {
      const row = el('div', 'mate'), bar = el('div', 'bar');
      bar.append(el('i'));
      row.append(el('b', '', defAt(i).name), el('em', 'num'), bar);
      return row;
    }),
  );
  $('me').style.setProperty('--team', TEAMS[team].color);
  nameMe();
  $('meHp').title = 'Health, and after the plus your shield';
  $('q').children[1].textContent = d.q.name;
  $('r').children[1].textContent = d.r.name;
  $('q').title = abilityText(plain.q, d.q);
  $('r').title = abilityText(plain.r, d.r);
  relicSig = null; // the bar is redrawn for this hero
}

function scoreTable(s) {
  const table = el('table'), head = el('tr'), body = el('tbody');
  for (const t of ['Hero', 'Played by', 'Damage', 'Healed or repaired', 'Scrap found', 'AI kills', 'Hero kills', 'Deaths']) head.append(el('th', '', t));
  s.teams.forEach((T, k) => {
    if (absent(s, k)) return;
    const title = el('tr', 'teamrow'), cell = el('td', '', `Team ${teamName(k)}${T.alive ? '' : ' (fallen)'}`);
    title.style.setProperty('--team', TEAMS[k].color);
    cell.colSpan = 8;
    title.append(cell);
    body.append(title);
    for (const h of s.heroes.filter((o) => o.team === k)) {
      const row = el('tr', h.i === slot ? 'you' : ''), st = h.stats;
      for (const v of [HEROES[h.kind].name, who(h.i), Math.round(st.dmg), Math.round(st.heal), st.scrap, st.kills, st.pvp, st.deaths]) row.append(el('td', 'num', String(v)));
      body.append(row);
    }
  });
  const thead = el('thead');
  thead.append(head);
  table.append(thead, body);
  return table;
}

/** How close to the middle of the screen something is: 1 there, 0 from 900 world units away. */
const near = (o) => clamp(1 - Math.hypot(o.x - cam.x, o.y - cam.y) / 900, 0, 1);

/** Sparks flying out from a world point, and a camera jolt that is weaker the further off it is (but never under `least` of it). */
function boom(kind, o, extra = [], least = 0) {
  const B = BOOM[kind], cols = [...extra, ...B.cols];
  for (let k = 0; k < B.n; k++) {
    const a = Math.random() * Math.PI * 2, d = B.spread * (0.6 + 0.4 * Math.random()), v = B.speed * (0.25 + 0.75 * Math.random());
    sparks.push({
      x: o.x + Math.cos(a) * d, y: o.y + Math.sin(a) * d * 0.7 - B.lift, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - B.up,
      life: B.life, t: B.life * (0.5 + 0.5 * Math.random()), col: cols[k % cols.length], size: B.size + (k % 3 === 0),
    });
  }
  if (sparks.length > 400) sparks.splice(0, sparks.length - 400);
  if (prefs.shake) shake = Math.max(shake, B.jolt * Math.max(least, near(o)));
}
/** The picture runs a little behind the news (see the timeline), so a boom waits that long and goes off when it is seen to happen. */
const later = (fn) => setTimeout(fn, Math.max(0, snaps.at(-1).at - timeline.at(performance.now())));

/** Play what changed since the last snapshot: new shots and effects near the camera, the turn of day, our Ember being hit. */
function hear(s) {
  const team = teamOf(slot), mine = slot >= 0 ? s.teams[team] : null, ember = mine && emberOf(s, team), now = performance.now();
  if (heard.id && mine) { // not on the first snapshot, when everything is new
    const guns = new Map();
    for (const sh of s.shots) {
      if (sh.id <= heard.id || gun.hides(sh.id)) continue; // a shot we predicted was heard when we fired it
      const name = sh.owner >= 0 ? HEROES[s.heroes[sh.owner].kind].gun.name : sh.team < 0 ? 'Spit' : 'Turret', k = name + sh.owner;
      // One flash at the gun's mouth for each shooter, as there is one sound: a hero's is drawn at its gun, any other where the shot is.
      if (!guns.has(k) && onScreen(sh) && muzzles.length < 24) muzzles.push({ slot: sh.owner, x: sh.x, y: sh.y, aim: Math.atan2(sh.vy, sh.vx), until: now + 90 });
      guns.set(k, [name, Math.max(guns.get(k)?.[1] ?? 0, near(sh) * (sh.owner === slot ? 1 : 0.6)), sh.owner === slot ? 0 : pan(sh)]); // one sound per shooter, not per pellet
    }
    [...guns.values()].sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([name, vol, p]) => sound.play(name, vol, p));
    const bunched = {};
    for (const f of s.fx) {
      if (f.id <= heard.id || spells.hides(f.id)) continue; // our own Q or R was heard when we pressed it
      const ours = (f.kind === 'relic' || f.kind === 'scrap' || f.kind === 'heal') && f.owner === slot && fresh(pickAt); // our own pick (a Relic or a Mastery card) was heard when we clicked its card
      if (f.kind === 'fall') sound.play('Ember lost', 0.7);
      else if (!ours && FX_SOUND[f.kind] && (!SPARING.has(f.kind) || (bunched[f.kind] = (bunched[f.kind] ?? 0) + 1) <= 2)) sound.play(FX_SOUND[f.kind], f.kind === 'cradle_break' ? 0.7 : near(f) * (f.kind === 'pop' ? 0.5 : 1), pan(f));
      if (f.kind === 'streak') { // a kill streak's milestone, called out over whoever is on it
        const on = s.heroes.filter((o) => o.team === f.team && o.alive && o.streak > 0 && o.streak % 5 === 0).sort((a, b) => dist2(a.x, a.y, f.x, f.y) - dist2(b.x, b.y, f.x, f.y))[0];
        const n = on?.streak ?? 5;
        popText(f.x, f.y - 60, `${n}X ${n >= 15 ? 'GODLIKE' : n >= 10 ? 'RAMPAGE' : 'STREAK'}!`, GOLD, true, 1100);
      }
      if (f.kind === 'capture') say(`Team ${TEAMS[f.team].name} took the Core${s.teams[f.team].coreBuff > 0 ? ': Core Blessing until dawn' : ''}`); // a capture cut short by the dusk brings no Blessing
      if (f.kind === 'cradle_break') {
        if (!s.citadel) say('The Cradle broke: it is back in the middle, at half health');
        later(() => boom('fall', f, [], 0.35));
      }
      if (f.kind === 'anchor') badge(`Team ${TEAMS[f.team].name} can build at a new Anchor`);
      if (f.kind === 'fall') later(() => boom('fall', f, [TEAMS[f.team].color, TEAMS[f.team].color], 0.35)); // felt, a little, wherever you are
      else if (f.kind === 'pop' && f.r >= BOSS_POP) later(() => boom('colossus', f)); // any boss going down
      else if ((f.kind === 'ring' && f.team < 0) || f.kind === 'blink') later(() => boom('slam', f)); // a Colossus's ground-slam, an Ash Sovereign's step
      else if (f.kind === 'down') later(() => boom('down', f, [TEAMS[f.team].color]));
      else if (f.kind === 'scrapdrop') later(() => boom('scrapdrop', f));
      else if (f.kind === 'goldrush' || f.kind === 'unity') later(() => boom(f.kind, f));
      else if (f.kind === 'lore') later(() => boom('lore', f));
      else if (f.kind === 'salvo' || f.kind === 'shroud_meteor' || f.kind === 'ring_break' || f.kind === 'foghorn') later(() => boom(f.kind, f));
      if (f.kind === 'lore' && f.owner === slot) popText(f.x, f.y - 44, 'LORE', GOLD, true, 1000);
      if (f.kind === 'goldrush' && f.team === team) badge(`Goldrush: +${Math.round((POWERUPS.goldrush.mult - 1) * 100)}% Scrap!`, 4000);
      if (f.kind === 'unity' && f.team === team) badge('Ember Unity active!', 4000);
    }
    s.teams.forEach((T, k) => { // Aegis going up: motes rise off every hero it covers
      if (T.aegis > (heard.aegis[k] ?? 0)) for (const h of s.heroes) if (h.team === k && h.alive) later(() => boom('aegis', h.i === slot && me.known ? me : h));
      heard.aegis[k] = T.aegis;
    });
    if (s.phase !== heard.phase) {
      if (s.phase === 'night') sound.play('Night falls');
      else if (s.phase === 'day') sound.play('Dawn');
      else if (s.phase === 'over' && !s.campaign) sound.stinger(s.winner === team); // Victory or Defeat (a mission has its own, among its cues)
    }
    // On a mission's held day a fire may burn low by itself: with nothing near it, nobody is attacking.
    // And the health of a match or a connection that is over says nothing about this one's (juice, below, notes the change).
    const attacked = s.t >= prevT && !reconnected && ember.hp < heard.hp && !(s.campaign?.clock === 'held' && !s.enemies.some((e) => Math.hypot(e.x - ember.x, e.y - ember.y) < 600));
    if (attacked && now > heard.hitAt + 900) {
      heard.hitAt = now;
      sound.play('Ember hit', 0.8);
    }
    if (attacked) {
      alarmUntil = now + 1500;
      badge(s.march ? 'Cradle under attack' : 'Ember under attack', 1500, 'bad');
    }
    // A teammate's new structure. Our own was heard when we ordered it (see place).
    if (s.structs.some((st) => st.id > heard.id && st.team === team && st.ttl === 0 && !builder.has(st.cx, st.cy))) sound.play('Build', 0.7);
    // A boss drawing itself up (a slam, a brood, a step): the warning sounds once as the ring appears on the ground (see draw).
    for (const e of s.enemies) {
      const left = windLeft(e);
      if (left === undefined || left > 1.2) slamWarned.delete(e.id); // a beam that has fired has no countdown until it charges again
      else if (left <= 1.1 && !slamWarned.has(e.id)) {
        slamWarned.add(e.id);
        sound.play('Telegraph', near(e));
      }
    }
    // A boss is announced as the first of its wave walks in, once, in sound and in a badge.
    const boss = s.enemies.find((e) => ENEMIES[e.type].boss && e.id > heard.id);
    if (boss && bossWave !== s.wave) {
      bossWave = s.wave;
      sound.play('BossSpawn', Math.max(0.5, near(boss)));
      badge(`Boss: ${ENEMIES[boss.type].name}`, 4000, 'bad');
    }
    // The first elite of a wave is announced, once, in sound and in a badge.
    const elite = s.enemies.find((e) => e.elite && e.id > heard.id);
    if (elite && eliteWave !== s.wave) {
      eliteWave = s.wave;
      sound.play('Elite', Math.max(0.4, near(elite)));
      badge('Elite AI enemies in this wave');
    }
  }
  // A structure raised a tier, and a Scrap drop that has just come down. Our own upgrade was heard when we ordered it (see
  // place). On the first snapshot of a match or of a connection everything is new, so nothing sounds and nothing falls.
  const anew = s.t < prevT || reconnected; // as juice is about to find
  if (anew) { tiered.clear(); dropBorn.clear(); }
  for (const st of s.structs) {
    if (!(st.tier > (tiered.get(st.id) ?? 1))) continue;
    tiered.set(st.id, st.tier);
    if (!anew && heard.id && mine && st.team === team && !builder.has(st.cx, st.cy)) sound.play(st.tier === 3 ? 'Tier3' : 'Upgrade', 0.7 * Math.max(0.3, near(st)));
  }
  for (const id of dropBorn.keys()) if (!s.wrecks.some((w) => w.id === id)) dropBorn.delete(id); // scavenged
  if (!anew && heard.id) for (const w of s.wrecks) if (w.drop && w.id > heard.id) dropBorn.set(w.id, now + Math.max(0, snaps.at(-1).at - timeline.at(now))); // the picture runs behind the news: it falls when it is seen
  if (mine) juice(s, now);
  if (slot >= 0) {
    for (const name of campaignCues(campHeard, s.campaign)) sound.play(name); // a mission's own chimes: its opening, a phase, an objective, a line of speech, its end
    if (campHeard?.cutscene && !s.campaign?.cutscene) sendInput(); // nothing was sent under the cutscene: say which keys are held now
  }
  campHeard = s.campaign ?? null;
  Object.assign(heard, { id: s.nextId - 1, phase: s.phase, hp: mine ? ember.hp : 0 });
}

/** Where a world point sits left to right across the view, -1 to 1, for the stereo of what it sounds. */
const pan = (o) => panFromWorld(o.x, cam.x, innerWidth / cam.scale);
/** Is this world point on the screen (or within `pad` world units of it)? */
const onScreen = (o, pad = 60) => Math.abs(o.x - cam.x) < innerWidth / 2 / cam.scale + pad && Math.abs(o.y - cam.y) < innerHeight / 2 / cam.scale + pad;

/**
 * A number or a word that rises off a world point and fades, in the art's own letters (drawn by draw). With a key, a
 * second one for the same thing within a third of a second adds to the first rather than piling up over it.
 */
function popText(x, y, text, col = '#ffffff', big = false, life = 650, key = null) {
  if (!prefs.numbers || !onScreen({ x, y })) return;
  const now = performance.now(), old = key === null ? null : popTexts.find((p) => p.key === key && now - p.born < 330);
  if (old) return void Object.assign(old, { val: old.val + text, big: old.big || big, col: old.big || big ? GOLD : col });
  popTexts.push({ key, x: x + (key === null ? 0 : (Math.random() - 0.5) * 14), y, born: now, life, col, big, ...(typeof text === 'number' ? { val: text } : { text }) });
  if (popTexts.length > 60) popTexts.shift();
}

/**
 * What the last snapshot changed in health and Scrap, shown where it happened: a white flash on whoever was hit, the
 * damage as a number over an AI enemy or a rival, a teammate's healing in green, our team's new Scrap in gold.
 * Nothing here is known to the match; it only compares one snapshot with the one before.
 */
function juice(s, now) {
  const team = teamOf(slot), my = s.heroes[slot], at = me.known ? me : cam;
  if (s.t < prevT || reconnected) { // a new match, or a new connection: nothing of the last one is to be compared with this
    prevEnemies.clear(); prevHeroes.clear(); hitFlash.clear(); slamWarned.clear(); // tiered and dropBorn: hear has emptied them, which saw this first
    popTexts.length = 0;
    prevScrap = null;
    eliteWave = bossWave = -1;
    if (s.t < prevT) runStreak = 0; // a fresh match resets the run's best streak; reconnecting keeps it
    reconnected = false;
  }
  prevT = s.t;
  runStreak = Math.max(runStreak, my.streak ?? 0);
  // A hit worth the big gold number: a heavy one, or one our Executioner Relic made heavier.
  const heavy = (o, d, elite) => d >= 25 || (hasRelic(my, 'executioner') && (elite || o.hp < o.max * 0.35));
  const struck = (key, o, d, r, big) => {
    hitFlash.set(key, now + 90);
    popText(o.x, o.y - r * 2 - 22, Math.round(d) || 1, big ? GOLD : '#ffffff', big, 650, key);
    // Our own shot landing, as far as can be told: we are firing, and it was hit where we aim.
    if ((firing || gun.shots.length) && dist2(o.x, o.y, mouse.wx, mouse.wy) < (r + 60) ** 2) {
      hitConfirmUntil = now + 110;
      if (big && d < 25 && now > critAt + 250) { critAt = now; sound.play('Crit', 0.6); } // the Executioner's blow
    }
  };
  const next = new Map();
  for (const e of s.enemies) {
    next.set(e.id, e);
    const was = prevEnemies.get(e.id), d = was ? was.hp + (was.shield ?? 0) - e.hp - (e.shield ?? 0) : 0;
    if (d > 0.5) struck(e.id, e, d, ENEMIES[e.type].r, heavy(e, d, e.elite || ENEMIES[e.type].boss));
  }
  // One that is gone was killed: its last health is the blow that did it.
  for (const [id, was] of prevEnemies) {
    if (next.has(id) || was.hp <= 0.5) continue;
    const d = Math.round(was.hp + (was.shield ?? 0)) || 1, big = heavy(was, d, true);
    popText(was.x, was.y - ENEMIES[was.type].r * 2 - 22, d, big ? GOLD : '#ffffff', big, 650, id);
  }
  prevEnemies = next;
  if (hitFlash.size > 300) for (const [k, until] of hitFlash) if (until < now) hitFlash.delete(k);

  for (const o of s.heroes) {
    const was = prevHeroes.get(o.i), p = o.i === slot ? at : o;
    prevHeroes.set(o.i, o);
    if (!was || !was.alive) continue; // back from being down is not healing
    // A shield that went because its field was left behind is not damage: only count it while it is the same shield.
    const lost = was.hp - o.hp + (o.shieldMax === was.shieldMax ? Math.max(0, was.shield - o.shield) : 0);
    if (lost > 0.5) {
      if (o.team !== team) struck(`h${o.i}`, o, lost, HERO_R, heavy(o, lost, false));
      else hitFlash.set(`h${o.i}`, now + 90);
    } else if (o.alive && o.team === team && o.hp - was.hp >= 3) popText(p.x, p.y - 62, `+${Math.round(o.hp - was.hp)}`, '#7dffa8');
  }
  const scrap = s.teams[team].scrap;
  if (prevScrap !== null && scrap - prevScrap >= 2) popText(at.x, at.y - 78, `+${scrap - prevScrap}`, GOLD);
  prevScrap = scrap;
}

function say(text) {
  $('banner').textContent = text;
  $('banner').style.opacity = 1;
  bannerUntil = performance.now() + 3500;
}

/** Where the badges stand: under the banner, or over the page while the HUD is out of sight. */
function placeBadges() {
  const box = $('badges'), out = $('hud').hidden;
  if (out !== (box.parentNode === document.body)) { // the HUD is out of sight at hero select, in the Theater and on its sheets: there the badges stand over the page
    box.style.cssText = out ? 'position: fixed; inset: var(--s8) 0 auto; z-index: 2; pointer-events: none;' : '';
    if (out) document.body.append(box);
    else $('banner').after(box);
  }
  return box;
}

/**
 * A short badge under the banner for something that is otherwise only heard, so that it reaches a player with the sound
 * off or who cannot hear it. The same badge again keeps the one that is up for `ms` more, rather than adding another.
 */
function badge(text, ms = 4000, cls = '') {
  const box = placeBadges();
  const b = [...box.children].find((o) => o.textContent === text) || box.appendChild(el('b', cls, text));
  clearTimeout(b.timer);
  b.timer = setTimeout(() => b.remove(), ms);
}

/** How a March was won or lost, for the end screen: its headline and the line under it. nights: how long it lasted; held: without the night it was lost in. */
function marchResult(s, nights, held) {
  const M = s.march, how = marchEnd(s)?.how, name = TEAMS[s.winner]?.name;
  if (s.citadel) return how === 'home' ? ['The Ember is home', `Cradle March: hauled home after ${nights}`] : ['The Cradle is broken', `Cradle March: it held for ${held}`];
  if (how === 'home') return [`Team ${name} wins`, `They hauled the Cradle home after ${nights}`];
  if (s.winner < 0) return ['Nobody takes the Ember home', `The Cradle stood in the middle after ${nights}: a draw`];
  return [`Team ${name} wins`, `After ${nights} the Cradle stood on their leg, ${Math.round((M.along / MARCH.leg) * 100)}% of the way home`];
}

const UNDRIVEN = new Set(['wall', 'relay', 'jumppad', 'lamp', 'press']); // what Overclock mends and does not speed up
/** The Eclipse that lies on this night, if any: a Solar Flare keeps its name until dawn, but it was over at dusk. */
const nightEclipse = (s) => (s.phase === 'night' && s.eclipse !== 'solar_flare' ? s.eclipse : null);

/** React to changes between snapshots: phase banners, fallen teams, the end screen. */
function onState(s) {
  if (slot < 0) return;
  const team = teamOf(slot), first = !seen.phase;
  if (hudKey(s) !== hudKind) setupHud(); // a new match may give this seat another hero, or be a March
  if (s.phase !== seen.phase || s.wave !== seen.wave) {
    const eclipse = ECLIPSES[s.solar ? 'solar_flare' : nightEclipse(s)]; // a Solar Flare is told on its day, any other at its dusk
    if (s.expedition && s.phase !== 'over') say(`${stageLabel(s)}: ${eclipse ? eclipse.text : s.phase === 'day' ? 'scavenge and build' : 'defend your Ember'}`);
    else if (eclipse && s.phase !== 'over') say(`${s.phase === 'night' ? `Night ${s.wave}` : `Day ${s.wave + 1}`}, ${eclipse.name}: ${eclipse.text}`);
    else if (s.phase === 'night') say(`Night ${s.wave}: defend ${s.march ? 'the Cradle' : 'your Ember'}`);
    else if (s.phase === 'day') say(s.march ? `Day ${s.wave + 1}: haul the Cradle home` : `Day ${s.wave + 1}: ${canRaid(s, team) ? 'scavenge, build, raid' : 'scavenge and build'}`);
    if (s.phase === 'night' && eclipse) badge(`Eclipse dusk: ${eclipse.name}`);
  }
  const call = s.teams[team].ping; // a teammate's call shows here as our own does
  if (call && call.ttl > (seen.call ?? 0)) badge(CALLS[call.kind], call.ttl * 1000); // its clock has gone up, not down: made, or made again
  seen.call = call?.ttl;
  s.teams.forEach((T, k) => {
    if (!first && !T.alive && seen.alive[k]) say(k !== team ? `Team ${TEAMS[k].name} has fallen` : touch.used ? 'Your Ember is lost. Tap Q or R to follow the survivors.' : 'Your Ember is lost. Q and E follow the survivors, WASD flies the camera.');
    seen.alive[k] = T.alive;
  });
  if (s.core && !seen.core) badge('Core active');
  seen.core = s.core !== null;
  if (s.shrine && !seen.shrine) badge(`Shrine active: ${SHRINES[s.shrine.kind].name}`);
  seen.shrine = s.shrine !== null;
  if (s.solar && !seen.solar) badge(`Eclipse: ${ECLIPSES.solar_flare.name}`, 3000, 'bad'); // the one Eclipse that comes by day
  seen.solar = Boolean(s.solar);
  if (s.convoy && !seen.convoy) badge('A Scrap convoy is crossing the map');
  seen.convoy = Boolean(s.convoy);
  const left = s.teams.filter((T) => T.alive).length;
  if (s.endless && left === 1 && seen.left > 1 && s.teams[team].alive) say('Yours is the last Ember. Hold out as long as you can.');
  seen.left = left;
  const here = `${matchId} ${slot} ${s.expedition?.stage ?? ''}`;
  if (s.phase !== 'over') playedIn = here;
  if (s.phase === 'over' && seen.phase !== 'over') {
    const count = (n) => `${n} ${n === 1 ? 'night' : 'nights'}`, nights = count(s.wave), held = count(nightsHeld(s));
    const played = Boolean(seen.phase) || playedIn === here; // only a match we saw being played counts
    const counts = played && firstSight(localStorage, `${here} ${s.t}`); // and once: a reload comes back to the same end
    $('result').textContent = s.citadel ? (s.winner === team ? 'The Citadel stands' : 'The Citadel has fallen') : s.winner < 0 ? 'No Ember survives' : `Team ${TEAMS[s.winner].name} ${s.endless ? 'held out longest' : 'wins'}`;
    const sub = [s.citadel ? `Citadel: your Ember held for ${held}` : s.endless ? `Endless mode: the last Ember held for ${held}` : s.winner === team ? 'Your Ember holds' : 'Your Ember is lost'];
    if (s.march) [$('result').textContent, sub[0]] = marchResult(s, nights, held);
    if (s.stake > 0) sub.push(STAKES[s.stake].name);
    if (s.daily) { // the Daily Run: the furthest night this computer reached in that day's match
      const best = dailyBest(s.daily), beaten = played && keepDaily(s);
      sub.push(`Daily Run ${s.daily}: night ${s.wave}${beaten ? (best ? `, a new best (it was ${best})` : ', your first today') : best ? `, best ${best}` : ''}`);
    }
    if (played && SCENARIO_IDS.includes(s.scenario)) sub.unshift(scenarioMedal(s, counts));
    if (played && s.scenario === 'forge') sub.unshift(forgeMedal(s, counts));
    $('resultSub').textContent = sub.join(' · ');
    // The match's MVP, the same one the Overview's awards name; then what we carried, and any record of ours this match broke.
    const h = s.heroes[slot], report = telemetry.buildReport(), insights = buildMatchInsights(s, report, slot), mvp = s.heroes[insights.mvp?.slot];
    $('mvp').replaceChildren(...(mvp ? [el('b', '', 'MVP'), ` ${TEAMS[mvp.team].name} ${HEROES[mvp.kind].name} (${whoIn(mvp.i)}): ${insights.mvp.label}, ${Math.round(mvp.stats.dmg)} damage, ${Math.round(mvp.stats.heal)} healed or repaired`] : []));
    $('bests').replaceChildren(...(counts ? recordRun(s, slot) : []).map((text) => el('b', '', text)));
    $('endRelics').replaceChildren(
      ...h.relics.map((id) => { const one = el('span'); one.append(relicBadge(id, h), RELICS[id]?.name ?? id); return one; }),
      ...heroSynergies(h).map((id) => synergyBadge(id, false)),
    );
    showRun();
    showBreakdown();
    postUI.update(report, { team, slot, won: s.winner === team, hero: latest.heroes[slot]?.kind, insights: { ...insights, awards: insights.awards.map((a) => ({ ...a, who: humans[a.slot] ? who(a.slot) : '' })) } }); // the grade, the awards and what happened, at the head of the Overview
    if (s.expedition) stageTimeline.update(report); // these two end on sheets of their own
    if (s.campaign) missionTimeline.update(report);
    $('endBreakdown').hidden = true; // the Overview draws the waves and the damage by source: the older chart stays only as a fallback
    if (counts && s.winner === team && !s.campaign && !s.expedition) setTimeout(() => slot >= 0 && latest?.phase === 'over' && firstFilm('last-ember'), 2500); // once the fanfare has rung out
    $('endScores').replaceChildren(scoreTable(s));
    setBuild(null);
    showCareer();
  }
  $('end').hidden = s.phase !== 'over' || Boolean(s.campaign || s.expedition); // a mission ends on its debrief, a run's stage on its Waystation or the run's score
  if (s.phase !== 'over' && filmFor !== s.campaign?.missionId) $('film').close(); // a rematch has begun under the film (a mission's own film plays on)
  if (s.campaign) {
    if (campOutcome && !s.campaign.outcome) showDebrief(null), $('campaignHub').hidden = true; // the host took the checkpoint: the mission goes on
    const film = s.campaign.film ?? ''; // named at a mission's opening, or at its end: there it waits for the fanfare
    if (film && film !== seen.film) setTimeout(() => slot >= 0 && latest?.campaign?.film === film && playCampaignFilm(film, null, true), s.campaign.outcome ? 2500 : 0);
    seen.film = film;
  }
  seen.phase = s.phase;
  seen.wave = s.wave;
}

function hud() {
  const s = latest, h = s.heroes[slot], T = s.teams[h.team], d = heroDef(h), now = performance.now();
  const width = (node, frac) => (node.querySelector('i').style.width = `${clamp(frac, 0, 1) * 100}%`);
  $('phaseName').textContent = s.expedition && s.phase !== 'over' ? stageLabel(s) : s.phase === 'night' ? `Night ${s.wave}` : s.phase === 'day' ? `Day ${s.wave + 1}` : 'Match over';
  const left = s.enemies.length + s.pending;
  // Under an Eclipse its name leads the line, and the count is cut short to keep it on one. A match that is not the
  // standard one says so in a short tag at the line's end (its Ember Stake, Citadel, the Daily Run), spelled out in the tooltip.
  const tags = [s.stake > 0 && `S${s.stake}`, s.citadel && !s.expedition && 'CIT', s.march && 'MARCH', s.daily && 'DAILY'].filter(Boolean).join(' ').replace(/^CIT$/, 'CITADEL'), tag = tags && ` · ${tags}`;
  $('phase').title = [s.stake > 0 && STAKES[s.stake].name, s.expedition ? 'Expedition' : s.citadel && 'Citadel', s.march && 'Cradle March', s.daily && `Daily Run ${s.daily}`].filter(Boolean).join(' · ');
  $('phaseInfo').textContent = s.phase === 'night' ? (nightEclipse(s) ? `${ECLIPSES[s.eclipse].name} · ${left} left` : tags ? `${left} left${tag}` : `${left} AI ${left === 1 ? 'enemy' : 'enemies'} left`)
    : s.phase === 'day' ? (s.campaign?.clock === 'held' ? (tags ? `Day held${tag}` : 'The day holds') : tags ? `${tags.length > 6 ? 'Dusk' : 'Night in'} ${Math.ceil(s.timer)}s${tag}` : `Night falls in ${Math.ceil(s.timer)}s`) : ''; // with all three tags the line is cut to 23 letters: the top panel stays inside the HUD's 12%

  if (s.march) {
    const M = s.march, [health, way] = $('embers').children, L = TEAMS[M.leg];
    health.classList.toggle('hit', now < alarmUntil);
    health.querySelector('em').textContent = `${Math.ceil((M.hp / M.max) * 100)}%`; // the number itself is too wide for the box
    width(health, M.hp / M.max);
    way.classList.toggle('mine', M.leg === h.team);
    way.style.setProperty('--team', L?.color ?? GOLD);
    way.querySelector('b').textContent = L?.name ?? 'Middle';
    way.querySelector('em').textContent = `${Math.floor((M.along / MARCH.leg) * 100)}%`;
    width(way, M.along / MARCH.leg);
    if (way.querySelector('small')) way.querySelector('small').textContent = PIPS[M.leg] ?? '';
  } else [...$('embers').children].forEach((box, k) => {
    const E = s.teams[k];
    box.classList.toggle('fallen', !E.alive);
    box.classList.toggle('hit', k === h.team && now < alarmUntil);
    box.hidden = absent(s, k);
    box.querySelector('em').textContent = E.alive ? Math.ceil(E.ember.hp) : 'Lost';
    width(box, E.ember.hp / E.ember.max);
  });
  mates().forEach((i, k) => { // the same four, in the same order, as setupHud made rows for
    const row = $('squad').children[k], o = s.heroes[i];
    row.classList.toggle('down', !o.alive);
    row.title = `${defAt(i).name}, played by ${humans[i] ? who(i) : 'a bot'}`;
    const name = humans[i] ? who(i) : defAt(i).name; // no room for both
    if (row.firstChild.textContent !== name) row.firstChild.textContent = name;
    row.children[1].textContent = o.out ? 'out' : o.alive ? `R ${Math.floor(o.ult)}%` : o.respawn > 99 ? 'down' : `down ${Math.ceil(o.respawn)}s`; // a mission's story can keep a hero down for good
    width(row, o.hp / o.max);
  });

  $('meHp').textContent = h.out ? 'Out' : h.alive ? `${Math.ceil(h.hp)}/${Math.ceil(h.max)}${h.shieldMax ? ` +${Math.ceil(h.shield)}` : ''}` : h.respawn > 99 ? 'Down' : `Back in ${Math.ceil(h.respawn)}s`;
  width($('hp'), h.hp / h.max);
  // Under the health bar: the Relics we carry, the Duo Synergies they make, and what is on us for a few seconds.
  const worn = [...['rush', 'fury'].filter((k) => h[k] > 0).map((k) => `${POWERUPS[k].name} ${Math.ceil(h[k])}s`), ...(h.chill > 0 ? ['Chilled'] : []), ...(h.burn > 0 ? ['Burning'] : []), ...(h.root > 0 || h.snared > 0 ? ['Rooted'] : []), ...(h.streak >= 3 ? [`Streak ${h.streak}`] : [])];
  // And what lies on the whole team for a while, in gold: a Goldrush gem's extra Scrap and an Ember Unity.
  const shared = [T.goldrush > 0 && `Goldrush ${Math.ceil(T.goldrush)}s`, T.unity > 0 && `Unity ${Math.ceil(T.unity)}s`].filter(Boolean);
  const blessed = T.coreBuff > 0, carried = `${h.relics}|${h.empowered}|${worn}|${shared}|${blessed}`;
  if (carried !== relicSig) {
    relicSig = carried;
    nameMe(blessed);
    $('relicBar').replaceChildren(...h.relics.map((id) => relicBadge(id, h)), ...heroSynergies(h).map((id) => synergyBadge(id, true)), ...trioOf(h).active.map(trioBadge), ...worn.map((text) => el('em', '', text)), ...shared.map((text) => el('em', 'gold', text)));
  }
  // Sprint, as Q is shown: one we have just asked for reads as under way at once.
  const ran = (now - sprintAt) / 1000, sprinting = h.sprint > 0 || fresh(sprintAt), sprintCd = h.sprintCd > 0 ? h.sprintCd : fresh(sprintAt) ? SPRINT.cd - ran : 0;
  $('sprint').classList.toggle('on', h.alive && sprinting);
  $('sprint').classList.toggle('ready', h.alive && !sprinting && sprintCd <= 0);
  $('sprint').lastChild.textContent = !h.alive ? 'Down' : sprinting ? 'Active' : sprintCd > 0 ? `${sprintCd.toFixed(1)}s` : 'Ready';
  // A Q or R we have just pressed reads as used at once, for the second it takes the server to say so (or not).
  const qCd = h.qCd > 0 ? h.qCd : fresh(qAt) ? d.q.cd * relicMult(h, 'overcharge', 0.82) * (trioOf(h).effects.qHasteMult ?? 1) - (now - qAt) / 1000 : 0, ult = fresh(rAt) && h.ult >= 100 ? 0 : h.ult;
  const noQ = h.kind === 'cog' && s.disabledStructs?.includes('turret'); // a Sentry is a Turret, and the sim refuses it where those are off
  $('q').classList.toggle('ready', h.alive && qCd <= 0 && !noQ);
  $('q').lastChild.textContent = !h.alive ? 'Down' : noQ ? 'Off' : qCd > 0 ? `${qCd.toFixed(1)}s` : 'Ready';
  $('r').classList.toggle('ready', h.alive && ult >= 100);
  $('r').lastChild.textContent = !h.alive ? 'Down' : ult >= 100 ? 'Ready' : `${Math.floor(ult)}%`;

  const scrap = Math.max(0, T.scrap - builder.cost()); // what we have just ordered is already spent
  $('scrap').lastChild.textContent = scrap;
  for (const b of buildBtns) {
    const cost = buildCost(h.kind, b.dataset.type, h); // with the hero, so a Fortifier's discount shows as the sim will charge it
    b.disabled = Boolean(s.disabledStructs?.includes(b.dataset.type)); // off in this match: a challenge's ban, a vow
    b.title = b.disabled ? WHY.type : '';
    b.lastChild.textContent = b.disabled ? 'Off' : cost;
    b.classList.toggle('poor', !b.disabled && scrap < cost);
    b.classList.toggle('on', buildType === b.dataset.type);
  }

  // A boss on the field has its name and health across the top: the one coming for our Ember, if there is more than one.
  const bosses = s.enemies.filter((e) => ENEMIES[e.type]?.boss && !e.mini), boss = bosses.find((e) => e.team === h.team) ?? bosses[0]; // a Twin Moon's mini-Colossi are not the boss
  $('bossBar').hidden = !boss;
  if (boss) {
    const n = bosses.filter((e) => e.type === boss.type).length; // one for each Ember still standing
    $('bossBar').firstChild.textContent = `${ENEMIES[boss.type].name.toUpperCase()}${n > 1 ? ` x${n}` : ''}`;
    $('bossHp').textContent = `${Math.ceil(boss.hp)} / ${Math.round(boss.max)}${boss.shield > 0 ? ` +${Math.ceil(boss.shield)}` : ''}`;
    width($('bossBar'), boss.hp / boss.max);
    $('bossShield').style.width = boss.shield > 0 ? `${clamp(boss.shield / enemyShieldMax(s, boss), 0, 1) * 100}%` : '0%';
  }
  drafting();
  $('skipDay').hidden = !(s.phase === 'day' && s.campaign?.clock !== 'held' && !paused && !h.out);
  $('skipLabel').textContent = skipNeed > 1 ? `Start night (${skipCount}/${skipNeed})` : 'Start night';

  const over = buildType ? structAt(s, cellOf(mouse.wx), cellOf(mouse.wy)) : null;
  const own = over && over.team === h.team && !(over.ttl > 0), next = (over?.tier ?? 1) + 1;
  const maxed = own && over.type === buildType && over.tier >= 3;
  const placeTip = own && over.type === buildType && !(over.wait > 0) && next <= 3 ? `Left-click upgrades to Tier ${next} for ${upgradeCost(h.kind, buildType, next, h)} Scrap` : 'Left-click places';
  const recycleTip = own ? `right-click recycles for +${refundAmount(over, s.t)} Scrap` : 'right-click removes';
  $('hint').textContent = buildType
    ? `${maxed && !touch.used && !pad ? `Max tier (Tier 3). Right-click recycles for +${refundAmount(over, s.t)} Scrap, Esc stops building` : `${ghostWhy ? `${WHY[ghostWhy]}. ` : ''}${touch.used ? 'Drag onto the ground and let go to build' : pad ? 'A builds the cell ahead, D-pad down removes, B stops building' : `${placeTip}, ${recycleTip}, Esc stops building`}`}`
    : !touch.used && h.scav > 0 ? 'Scavenging wreck…' : '';
  if (now > bannerUntil) $('banner').style.opacity = 0;
  if (now > bannerUntil + 500) $('banner').textContent = ''; // faded out: give its room back to what is under it
  if (!$('scores').hidden) $('scores').firstElementChild.replaceChildren(scoreTable(s));
}

/**
 * The Dawn Relic Draft: three cards over the player panel while our hero has a choice to make and is up to make it,
 * or the pill that reopens the tray once B has hidden it. A card that would complete a Duo Synergy says which.
 */
function showDraftFocus() {
  const cards = [...$('draftCards').children];
  if (!cards.length) return;
  draftFocus = clamp(draftFocus, 0, cards.length - 1);
  cards.forEach((c, i) => c.classList.toggle('focus', Boolean(pad) && i === draftFocus));
}

function drafting() {
  const h = latest?.heroes[slot], d = h?.draft ?? null;
  if (!d) draftHidden = false; // the next draft opens by itself
  const rerolling = fresh(rerollAt);
  const open = d !== null && h.alive && !draftHidden && !fresh(pickAt); // a card just clicked: closed until the server takes the choice away, or a second passes
  // A missed draft waits in a queue (pendingDrafts) rather than being lost; past the Relic cap a draft is a Mastery one.
  const queued = h?.pendingDrafts > 0 ? h.pendingDrafts : 0, kind = d?.mastery ? 'Mastery' : 'Relic';
  // Which draft is up: its kind, its cards and how many wait behind it, so the next of two alike still counts as new.
  const which = open ? `${kind}:${d.choices}:${queued}` : '', sig = open ? `${which}|${d.rerolls}|${h.relics}|${rerolling ? 1 : 0}` : '';
  if (open && which !== draftSig.split('|')[0]) { // just opened, or new cards have come up under the cursor
    draftOpenedAt = performance.now();
    draftFocus = 0;
  }
  $('draftToggle').hidden = !(d && draftHidden);
  if (d) $('draftToggle').firstChild.textContent = `${kind} draft${queued ? ` (+${queued})` : ''}`;
  $('draft').hidden = !open;
  if (open) showDraftFocus();
  if (sig === draftSig) return;
  draftSig = sig;
  if (!open) return;
  $('draftTitle').textContent = `${d.mastery ? 'Mastery Draft' : 'Dawn Relic Draft'}${queued ? ` (+${queued} queued)` : ''}`;
  $('rerollBtn').hidden = Boolean(d.mastery);
  $('rerollBtn').textContent = `Reroll (${d.rerolls})`;
  $('rerollBtn').disabled = d.mastery || d.rerolls < 1 || rerolling;
  const MASTERY_LOOK = { empower: ['relic', 'Relic'], scrap: ['coin', 'Scavenge'], mend_ember: ['heart', 'Mend'] }; // its icon and its sound
  $('draftCards').replaceChildren(
    ...d.choices.map((id, idx) => {
      const card = el('button', 'panel draftCard');
      card.disabled = rerolling;
      if (d.mastery) {
        const M = MASTERY_CHOICES[id] ?? { name: id, text: '' }, [icon, heard] = MASTERY_LOOK[id] ?? ['relic', 'Relic'];
        card.append(trophyIcon(icon), el('b', '', M.name), el('small', '', M.text));
        card.onclick = () => {
          if (performance.now() - draftOpenedAt < 350) return; // not a click meant for the tray that has just opened
          pickAt = performance.now();
          pickSeq = seq + 1;
          sendInput({ pick: idx });
          sound.play(heard);
          drafting();
        };
        return card;
      }
      const R = RELICS[id] ?? { name: id, text: '' };
      const duo = Object.values(SYNERGIES).find((S) => S.req.includes(id) && S.req.every((r) => r === id || hasRelic(h, r)));
      card.append(relicBadge(id), el('b', '', R.name), el('small', '', R.text));
      if (duo) {
        card.append(el('strong', '', `SYNERGY: ${duo.name}!`));
        card.title = `Duo Synergy ${duo.name}: ${duo.text}`;
      }
      card.onclick = () => {
        if (performance.now() - draftOpenedAt < 350 || fresh(rerollAt)) return; // guard against opening or in-flight rerolls
        pickAt = performance.now();
        pickSeq = seq + 1;
        sendInput({ pick: idx });
        sound.play(duo ? 'Synergy' : 'Relic');
        drafting();
      };
      return card;
    }),
  );
  showDraftFocus();
}

/** B, the tray's Hide button and the pill: put the draft away, or bring it back. It can be opened at any time of day. */
function toggleDraft() {
  if (!latest?.heroes[slot]?.draft) return;
  draftHidden = !draftHidden;
  sound.play('Click', 0.6);
  drafting();
}

// What our side can see while we play: on the Spire (brush) and the Ruin (pillars), and under a Phantom Fog, a rival
// hero shows only to an ally's eyes by the sim's own visible(), and in the Fog an AI enemy too; the minimap then shows
// only the threats near us (ECLIPSES.phantom_fog.minimap of the arena's radius). Spectating, a replay and the end screen see all.
const VISION = { hero: 720, ember: 360 }; // how far our heroes (maps.js's HERO_VISION) and our Ember look before brush, pillars and fog cut it
let sightMemo = { s: null, see: null };
/** How far a Hearth Lamp shows its team what is hidden (the sim's lamplit): further beside its Forward Bastion partner. */
const lampSight = (s, st) => STRUCTS.lamp.revealRadius + doctrineEffect(s, st.team, 'lampReach') + (links(s).byId[st.id]?.counts.forward_bastion ? ADJACENCY_SYNERGIES.forward_bastion.effect.lampRevealBonus : 0);
/** Our team's finished Lamps: each lets us build round it, wherever we stand. */
const ourLamps = (s) => s.structs.filter((st) => st.type === 'lamp' && st.team === teamOf(slot) && !(st.wait > 0));
/** Where our team may build from anywhere, as [centre, radius]: round our Lamps and, in a March, our open Anchors. */
const buildSpots = (s) => [...ourLamps(s).map((st) => [st, lampBuildRadius(s, st.team)]), ...openAnchors(s, teamOf(slot)).map((p) => [p, MARCH.anchorReach])];
/** null while everything shows; else { hero(i), enemy(id), radar(o) }, worked out once for each snapshot (s: latest). */
function sightOf(s) {
  const own = slot >= 0 ? s?.heroes[slot] : null;
  if (!own || own.out || theater || s.phase === 'over') return null;
  const fog = s.eclipse === 'phantom_fog';
  if (!fog && s.map !== 'spire' && s.map !== 'ruin') return null;
  if (sightMemo.s === s) return sightMemo.see;
  const team = teamOf(slot), T = s.teams[team], eyes = [];
  for (const h of s.heroes) if (h.alive && h.team === team) eyes.push([h, VISION.hero]);
  if (T.alive) eyes.push([{ x: emberOf(s, team).x, y: emberOf(s, team).y, team }, VISION.ember]);
  const near = [...eyes]; // the minimap's radar is round our heroes and our Ember, not our structures
  for (const st of s.structs) if (st.team === team && !(st.wait > 0)) eyes.push([st, st.type === 'lamp' ? lampSight(s, st) : STRUCTS[st.type]?.range ?? CELL * 3]);
  const seen = (o) => eyes.some(([eye, r]) => dist2(eye.x, eye.y, o.x, o.y) <= r * r && visible(s, eye, o, r));
  const heroes = new Set(), enemies = new Set();
  for (const h of s.heroes) if (h.alive && h.team !== team && seen(h)) heroes.add(h.i);
  if (fog) for (const e of s.enemies) if (seen(e)) enemies.add(e.id);
  const reach = (ECLIPSES.phantom_fog.minimap ?? 1) * ARENA.r;
  const see = {
    hero: (i) => teamOf(i) === team || heroes.has(i),
    enemy: (id) => !fog || enemies.has(id),
    radar: (o) => !fog || near.some(([eye]) => dist2(eye.x, eye.y, o.x, o.y) <= reach * reach),
  };
  sightMemo = { s, see };
  return see;
}

const TIDE_WARN = 8, TIDE_SHOW = 10; // seconds of the Tide's marks before the night falls, and after
let tideFrom = { night: '', t: 0 };
/** Arcs on the minimap's shore where the Tide rises for our Ember (the sim's tideArcs). */
function tideMarks(s, see, k) {
  if (slot < 0 || !s.teams[teamOf(slot)].alive) return;
  const night = `${s.mapSeed}:${s.wave}`;
  if (s.phase === 'night' && tideFrom.night !== night) tideFrom = { night, t: s.t };
  if (s.phase === 'day' ? s.timer > TIDE_WARN : s.phase !== 'night' || s.t - tideFrom.t > TIDE_SHOW) return;
  mini.save();
  mini.strokeStyle = '#b79cff';
  mini.lineWidth = 4;
  for (const [from, to] of tideArcs(s, teamOf(slot), see?.radar)) {
    mini.beginPath();
    mini.arc(ARENA.x * k, ARENA.y * k, ARENA.r * k, from, to);
    mini.stroke();
  }
  mini.restore();
}

function minimap() {
  const s = latest, see = sightOf(s), w = mini.canvas.width, k = w / WORLD.w; // the map is drawn to whatever size the page gave its canvas
  const dot = (o, size, color) => {
    mini.fillStyle = color;
    mini.fillRect(o.x * k - size / 2, o.y * k - size / 2, size, size);
  };
  mini.clearRect(0, 0, w, mini.canvas.height);
  mini.strokeStyle = 'rgba(255,255,255,0.25)';
  mini.beginPath();
  mini.arc(ARENA.x * k, ARENA.y * k, ARENA.r * k, 0, 7);
  mini.stroke();
  tideMarks(s, see, k);
  if (s.march) TEAMS.forEach((T, i) => { // the three legs of the Cradle's track, and their Anchors
    if (!s.teams[i].alive) return;
    mini.strokeStyle = `${T.color}66`;
    mini.beginPath();
    mini.moveTo(ARENA.x * k, ARENA.y * k);
    mini.lineTo(T.x * k, T.y * k);
    mini.stroke();
    for (const a of MARCH.anchors) dot(trackPoint(i, a), 3, s.march.leg === i && a <= s.march.along ? T.color : `${T.color}66`);
  });
  for (const st of s.structs) dot(st, 2, `${TEAMS[st.team].color}99`);
  for (const w of s.wrecks) dot(w, w.drop ? 3 : 2, w.drop ? GOLD : '#a8744f'); // a Scrap drop shows larger, in gold
  for (const p of s.pickups) dot(p, 3, '#ffffff');
  for (const p of s.lore ?? []) dot(p, 4, '#c89bff'); // Lore Fragments, in violet
  if (buildType && slot >= 0) for (const [st, r] of buildSpots(s)) { // while we build: where our Lamps and open Anchors let us
    mini.strokeStyle = 'rgba(255,213,122,0.6)';
    mini.beginPath();
    mini.arc(st.x * k, st.y * k, r * k, 0, 7);
    mini.stroke();
  }
  if (s.core) dot(s.core, 6, GOLD);
  if (s.shrine) dot(s.shrine, 6, '#e8718f');
  if (s.convoy) dot(s.convoy, 5, '#d9cdb8');
  for (const e of s.enemies) if (!see || see.radar(e)) dot(e, ENEMIES[e.type].boss ? 4 : 2, '#b79cff'); // in a Phantom Fog, only the threats near us
  if (slot >= 0) for (const p of pingTracker.active(teamOf(slot))) dot(p, 4, sliceById(p.kind)?.color ?? '#ffffff'); // our team's calls, where they were made
  s.teams.forEach((T, i) => {
    if (!T.alive) return;
    mini.fillStyle = TEAMS[i].color;
    mini.beginPath();
    mini.arc(T.ember.x * k, T.ember.y * k, 5, 0, 7);
    mini.fill();
  });
  for (const h of s.heroes) if (h.alive && (!see || see.hero(h.i))) dot(h, h.i === slot ? 5 : 3, h.i === slot ? '#ffffff' : TEAMS[h.team].color); // a rival hidden in brush, behind a pillar or in the Fog is not on the map either
  if (s.march) { dot(s.march, 9, '#10131f'); dot(s.march, 7, '#ff9a3a'); }
  const hw = innerWidth / 2 / cam.scale, hh = innerHeight / 2 / cam.scale;
  mini.strokeStyle = 'rgba(255,255,255,0.5)';
  mini.strokeRect((cam.x - hw) * k, (cam.y - hh) * k, hw * 2 * k, hh * 2 * k);
}

// ---------------------------------------------------------------- input

function moveVec() {
  if (touch.move.mag) return [touch.move.x, touch.move.y];
  if (pad && (pad.mx || pad.my)) return [pad.mx, pad.my]; // a controller's left stick; at rest it leaves the keys to steer
  const mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const my = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
  const len = Math.hypot(mx, my) || 1;
  return [mx / len, my / len];
}

/** Is any hostile unit, structure or rival Ember within our hero's gun range? Gates Auto-fire (T). */
function targetInRange(s, h) {
  const px = me.known ? me.x : h.x, py = me.known ? me.y : h.y, range = heroDef(h).gun.range;
  if (nearestHostile(s, h.team, px, py, range, null, null, h.kind)) return true;
  if (s.pvp === false) return false; // rivals' structures and Embers take no shots with PvP off
  const r2 = range * range;
  if (s.structs.some((st) => st.team !== h.team && dist2(px, py, st.x, st.y) <= r2)) return true;
  return !s.march && s.teams.some((T, k) => k !== h.team && T.alive && dist2(px, py, T.ember.x, T.ember.y) <= (range + EMBER_R) ** 2);
}

/** Held state goes out 30 times a second; one-shot orders (q, r, shoot, build, remove) ride along at once. */
function sendInput(extra) {
  if (slot < 0 || paused || theater) return; // a paused server reads no input: an order sent now would be shown and never happen; a replay playing takes the keys
  if (latest?.campaign?.cutscene) return; // a cutscene holds the match still: an order sent under it would be drawn and not happen
  const [mx, my] = moveVec();
  // On touch the hero aims, fires and scavenges by itself, picking targets as the bots do, so thumbs are free to move and build.
  const auto = touch.used && latest ? botInput(latest, slot, false) : null;
  if (auto?.fire) me.aim = auto.aim; // before the cast: it is drawn down the aim that goes out
  else if (auto && (mx || my)) me.aim = Math.atan2(my, mx); // nothing to shoot: face the way we walk
  if (extra?.q || extra?.r) cast(extra, mx, my); // before me.sent: a predicted Dash is part of where we say we were
  me.sent(++seq);
  const autoFire = prefs.autofire && latest && targetInRange(latest, latest.heroes[slot]);
  let fire = (mouse.left || autoFire || Boolean(pad?.fire)) && !buildType && !wheel?.build, use = keys.has('KeyF') || (Boolean(pad?.use) && $('draft').hidden); // auto-fire: fires only when a target is in range
  if (latest) {
    const h = latest.heroes[slot], at = me.known ? { ...h, x: me.x, y: me.y } : h;
    if (nearWreck(latest, at) || nearWreck(latest, h)) use = true; // auto-scavenge on both web and touch
  }
  if (auto) {
    fire = auto.fire;
    use = nearWreck(latest, latest.heroes[slot]);
  }
  firing = fire && ws.readyState === 1; // nothing fires on screen while the connection is down
  send({ t: 'input', seq, mx, my, aim: me.aim, use, aimTick: timeline.aimTick(), ...extra }); // aimTick: the tick we were drawing as we aimed, for the server's lag compensation
}

/**
 * Our own Q or R, shown the moment it is pressed: its sound and burst, the HUD's cooldown and, for Dart, the Dash
 * itself by the sim's own rule. The server still decides whether it happened; if not, a Dash is put back when it answers.
 */
function cast({ q, r }, mx, my) {
  const h = latest?.heroes[slot], now = performance.now();
  if (!h || !me.known || ws.readyState !== 1 || latest.phase === 'over') return;
  const d = heroDef(h), at = { x: me.x, y: me.y, team: h.team, owner: slot };
  Object.assign(me, { team: h.team, kind: h.kind, aspect: h.aspect }); // what the sim's own lunge reads off a hero
  if (r && canCast(latest, h, 'r') && !fresh(rAt)) {
    rAt = now;
    rSeq = seq + 1; // the input about to go out
    spells.cast({ kind: 'ult', r: 70, ...at }, now);
    sound.play(FX_SOUND.ult);
  }
  if (q && h.kind === 'cog' && !fresh(qAt) && canCast(latest, { ...h, ...at }, 'q')) { // Cog's Sentry (a Machinist's too, with its own health and time): a timed Turret on our own cell, drawn until the server's shows (or a second passes)
    qAt = now;
    qSeq = seq + 1;
    builder.orderSentry(qSeq, cellOf(me.x) * CELL + CELL / 2, cellOf(me.y) * CELL + CELL / 2, h.team, d.q.ttl, d.q.hp * relicMult(h, 'fortifier', 1.2), now);
    sound.play('Build', 0.7);
    return;
  }
  const kind = { anvil: 'ring', dart: 'dash', patch: 'heal', forge: 'fix', prism: 'blink', loom: 'breakwater', vesper: 'rootling', kestrel: 'harpoon' }[h.kind]; // the heroes whose Q bursts as the sim draws it; the rest wait for the server's
  if (!q || !kind || fresh(qAt) || !canCast(latest, { ...h, ...at }, 'q')) return; // asked of where we stand now, not where the server last saw us
  if (MOVING_Q.has(h.kind) && h.root > 0) return; // rooted: the sim refuses a Q that moves the hero (canCast says so too)
  const foe = h.kind === 'vesper' ? firstInLane(latest, at, d.q.range) : null;
  const hook = h.kind === 'kestrel' ? harpoonReach(latest, { ...h, ...at, aim: me.aim }, d.q.range) : null;
  const gap = hook ? hook.reach : foe ? Math.hypot(foe.x - me.x, foe.y - me.y) : d.q.range;
  if (hook && !hook.reach) return; // nothing to hook down our aim (foe, pillar or friendly Wall)
  const px = me.x + Math.cos(me.aim) * gap, py = me.y + Math.sin(me.aim) * gap; // where a pod would land: never in one of the Ruin's pillars
  if (h.kind === 'vesper' && latest.map === 'ruin' && terrainBlockingCells(mapOf(latest)).some((c) => c.cx === cellOf(px) && c.cy === cellOf(py))) return;
  qAt = now;
  qSeq = seq + 1;
  if (h.kind === 'prism') { // Decoy Blink: the decoy stays where we stood, and we hop d.q.dist the way we move (or aim), by the sim's own small steps
    spells.cast({ kind: 'blink', r: 22, ...at }, now);
    blink(latest, me, mx, my, d.q.dist);
    sound.play(FX_SOUND.blink);
    return;
  }
  if (h.kind === 'loom' || h.kind === 'kestrel') { // both go out along the aim; the hook then pulls Kestrel up beside what it caught
    spells.cast({ kind, r: h.kind === 'loom' ? d.q.range : gap, ...at, aim: me.aim }, now);
    if (h.kind === 'kestrel') blink(latest, me, 0, 0, Math.max(0, hook.reach - (hook.hooked ? HERO_R + 16 : 0)));
    sound.play(FX_SOUND[kind]);
    return;
  }
  if (h.kind === 'vesper') { // the pod sprouts where it lands. No owner: the sim sends no burst for it, and must not have an older pod's hidden as this one's copy
    spells.cast({ kind, r: 22, x: px, y: py, team: h.team }, now);
    sound.play(FX_SOUND[kind]);
    return;
  }
  if (h.kind === 'anvil') { // the sim lunges first and sends the Shockwave out from where the lunge ends
    vanguardLunge(latest, me, mx, my);
    spells.cast({ kind: 'ring', r: d.q.r, x: me.x, y: me.y, team: h.team, owner: slot, aim: aspectExtra(h).barrierCone && me.aim, cone: aspectExtra(h).barrierCone }, now);
  } else spells.cast({ kind, r: d.q.r ?? 22, ...at }, now);
  sound.play(FX_SOUND[kind]);
  if (h.kind === 'dart') dash(latest, me, mx, my);
}

const MOVING_Q = new Set(['anvil', 'dart', 'prism', 'kestrel']); // the Qs that move their hero, which a root holds (sim.js canCast)
/** The nearest foe down our aim, in a lane 90 wide: what the sim's aimedTarget sends a pod or a harpoon to. */
function firstInLane(s, from, range) {
  const c = Math.cos(me.aim), t = Math.sin(me.aim), foes = [...s.enemies.filter((e) => !e.dead), ...(s.pvp === false ? [] : s.heroes.filter((o) => o.alive && o.team !== from.team))];
  let best = null, d = range * range;
  for (const o of foes) {
    const x = o.x - from.x, y = o.y - from.y, far = x * x + y * y;
    if (far <= d && x * c + y * t >= 0 && Math.abs(y * c - x * t) <= 45) [best, d] = [o, far];
  }
  return best;
}
/** Prism's Decoy Blink as sim.js lunges it: an angle (not mx / length), ten small hops so a rival Wall stops it, no momentum. */
function blink(s, h, mx, my, distance) {
  const a = mx || my ? Math.atan2(my, mx) : h.aim, hop = distance / 10;
  for (let k = 0; k < 10; k++) moveHero(s, h, Math.cos(a) * hop, Math.sin(a) * hop, 0);
}

/**
 * Shift, or the Sprint button: a burst of speed, shown the moment it is asked for (its sound, its burst, the faster
 * steps in follow, the HUD's cooldown). The server still decides whether it happened, as it does for a Q.
 */
function sprint() {
  const h = latest?.heroes[slot], now = performance.now();
  if (!h || !h.alive || h.stun > 0 || h.tethered > 0 || paused || latest.campaign?.cutscene || modalOpen() || !me.known || ws.readyState !== 1 || latest.phase === 'over' || h.sprintCd > 0 || fresh(sprintAt)) return;
  sprintAt = now;
  sprintSeq = seq + 1; // the input about to go out
  spells.cast({ kind: 'sprint', r: 26, x: me.x, y: me.y, team: h.team, owner: slot }, now);
  sound.play('Sprint');
  sendInput({ sprint: true });
}

/** canBuild, counting what we have ordered and not yet heard back about: those cells are taken and their Scrap is spent. */
function mayBuild(type, cx, cy) {
  if (builder.has(cx, cy)) return 'occupied';
  const h = latest.heroes[slot], why = canBuild(latest, slot, type, cx, cy), up = structAt(latest, cx, cy);
  const cost = up ? upgradeCost(h.kind, type, (up.tier ?? 1) + 1, h) : buildCost(h.kind, type, h); // a third tier costs half as much again
  const cap = up ? undefined : STRUCTS[type].maxPerTeam, onTheWay = cap && builder.list().filter((o) => o.type === type && !o.tier && !o.paid).length;
  if (why === null && onTheWay && latest.structs.filter((st) => st.type === type && st.team === h.team).length + onTheWay >= cap) return 'limit';
  return why === null && latest.teams[h.team].scrap - builder.cost() < cost ? 'scrap' : why;
}

/** Order a structure and show it at once. The server's answer, a round trip later, confirms it or takes it away again. */
function place(type, cx, cy) {
  if (paused) return;
  if (latest.campaign?.cutscene) return;
  const h = latest.heroes[slot], up = structAt(latest, cx, cy), base = structBaseHp(latest, type);
  // tryBuild's own sum: the health it had before any tier, or a fortified build's if that is more (so the bonus is kept through an upgrade and cannot be earned twice), times the new tier's.
  const prevMult = up?.tier === 2 ? TIER2 : 1, nextTier = up ? (up.tier ?? 1) + 1 : 1, nextMult = nextTier === 3 ? TIER3 : nextTier === 2 ? TIER2 : 1;
  const hp = Math.max(up ? up.max / prevMult : base, base * relicMult(h, 'fortifier', 1.2)) * nextMult;
  const full = nextTier === 3 ? hp * (trioOf(h).effects.tier3HpMult ?? 1) : hp; // a Bastion Resonance's third tier
  const cost = up ? upgradeCost(h.kind, type, nextTier, h) : buildCost(h.kind, type, h);
  sendInput({ build: { type, cx, cy } });
  builder.place({ type, team: h.team, cx, cy, seq, x: cx * CELL + CELL / 2, y: cy * CELL + CELL / 2, hp: full, max: full, aim: up ? up.aim : 0, ttl: 0, wait: up ? 0 : (STRUCTS[type].buildTime ?? 0) * (h.kind === 'cog' ? 0.7 : 1), cost, ...(up && { tier: nextTier }) }, performance.now());
  sound.play(nextTier === 3 ? 'Tier3' : up ? 'Upgrade' : type === 'frost' ? 'Frost' : 'Build', 0.7);
}

/** Is the match one we may stop: ours, still being played, and nobody's but ours (the server pauses for a player alone)? */
const canPause = () => slot >= 0 && humans.filter(Boolean).length === 1 && Boolean(latest) && latest.phase !== 'over';
/** P, the Pause and Resume buttons, a controller's Start: ask the server to stop the match, or to go on with it. */
function togglePause() {
  if (canPause()) send({ t: 'pause' });
}
/** Leave the current match and return to hero/mode select. */
function leaveMatch() {
  if (slot >= 0 && (room?.expedition || room?.maxPlayers === 1)) send({ t: 'leaveRoom' }); // a run's room is nothing without the run, and the next match in a room of one is the same mission or scenario again
  else if (slot >= 0) send({ t: 'leave' });
}
/** N or the Start night button: skip the rest of the day timer (solo starts immediately; multiplayer votes). */
function skipDay() {
  if (slot < 0 || paused || !latest || latest.phase !== 'day' || latest.campaign?.clock === 'held' || latest.heroes[slot]?.out) return;
  send({ t: 'skipDay' });
  sound.play('Click', 0.7);
}
/** The server's word on whether our match stands still: the PAUSED sheet, the music, and (unless quiet) the sound of it changing. */
function setPaused(on, quiet = false) {
  if (on === paused) return;
  paused = on;
  $('pauseOverlay').hidden = !on;
  $('pauseBtn').textContent = on ? 'Resume' : 'Pause';
  sound.pauseMusic(on);
  if (!quiet) sound.play('Pause');
  if (!on && slot >= 0) sendInput();
}

/** Our Ember is lost: send the camera to the next (dir 1) or the one before (-1) of the Embers and heroes still in the match. */
function spectate(dir) {
  if (!latest?.heroes[slot]?.out || latest.phase === 'over') return false;
  const list = latest.teams.flatMap((T, t) => (T.alive ? [100 + t, ...latest.heroes.filter((o) => o.team === t).map((o) => o.i)] : []));
  if (!list.length) return false;
  const k = list.indexOf(watch);
  watch = list[k < 0 ? (dir > 0 ? 0 : list.length - 1) : (k + dir + list.length) % list.length];
  say(watch >= 100 ? `Watching Team ${TEAMS[watch - 100].name}'s Ember` : `Watching ${TEAMS[teamOf(watch)].name} ${HEROES[latest.heroes[watch].kind].name} (${whoIn(watch)})`);
  return true;
}

function setBuild(type) {
  buildType = type;
  if (type) lastBuild = type;
  ghostWhy = null;
  canvas.style.cursor = type ? 'cell' : 'crosshair';
}

/** In build mode, place (left button) or remove (right button) at the cell under the cursor; dragging paints. */
function order() {
  if (!buildType || !latest || slot < 0) return;
  const at = toWorld(mouse.x, mouse.y);
  const cx = cellOf(at.x), cy = cellOf(at.y);
  const key = `${mouse.left}${buildType}${cx},${cy}`;
  if (key === lastOrder) return;
  // Only a press upgrades, never a drag: painting a line of Walls must not spend Scrap on the Walls it crosses.
  if (mouse.left && (lastOrder === '' || !structAt(latest, cx, cy)) && mayBuild(buildType, cx, cy) === null) place(buildType, cx, cy);
  else if (mouse.right) removeAt(cx, cy);
  else return;
  lastOrder = key;
}

/** Remove (or recycle) what stands at a cell: one of ours is hidden at once, and comes back if the server refuses. */
function removeAt(cx, cy) {
  if (!latest || slot < 0) return;
  const st = structAt(latest, cx, cy), before = seq;
  sendInput({ remove: { cx, cy } });
  if (seq !== before && st && st.team === teamOf(slot)) remover.order(seq, cx, cy, performance.now(), st);
}

/** The cells a blueprint would fill with its anchor at (cx, cy), as previewBlueprint prices them with the sim's own rules. */
const stampPlan = (bp, cx, cy) => previewBlueprint(latest, slot, bp, cx, cy, { canBuild: (s, i, type, x, y) => mayBuild(type, x, y), buildCost, upgradeCost });
/** Stamp the chosen blueprint at a cell: its pieces queue as build orders, one a tick (see stampNext). */
function stamp(cx, cy) {
  if (!bpStamp || !latest || slot < 0 || paused) return;
  const plan = stampPlan(bpStamp, cx, cy), { covered, wanted } = stampCoverage(plan, latest.teams[teamOf(slot)].scrap - builder.cost()), n = bpQueue.enqueue(plan.orders);
  if (!n) return void badge(wanted ? 'Not enough Scrap for any piece' : 'Nothing to build there');
  if (latest.scenario !== 'forge' && !latest.sandbox) award(trophies.recordExternal('blueprint_stamp')); // where a match gives no trophies (see observe)
  sound.play('Blueprint');
  badge(covered < wanted ? `${bpStamp.name}: Scrap for only ${covered} of ${wanted} pieces` : `${bpStamp.name}: ${n} ${n === 1 ? 'piece' : 'pieces'} queued`);
  bpStamp = null;
}
/** One queued blueprint piece a tick, each placed as a click would place it (and skipped if it no longer fits). */
function stampNext() {
  if (bpQueue.isEmpty() || !latest || slot < 0 || paused || theater) return;
  const o = bpQueue.next();
  if (o && mayBuild(o.type, o.cx, o.cy) === null) place(o.type, o.cx, o.cy);
}
setInterval(stampNext, 33);
/** Choose a blueprint to stamp, or stop stamping (null): the ghost follows the cursor until a click or Escape. */
function armStamp(bp) {
  bpStamp = bp ?? null;
  if (bpStamp) {
    setBuild(null);
    $('bpSheet').hidden = true;
    badge(touch.used ? `Long-press the ground to stamp ${bpStamp.name}` : `Click to stamp ${bpStamp.name}, Esc to stop`, 3000);
  }
}

/**
 * A call to the bots on our team: Z X C V G H, the ping wheel, a controller's or a thumb's. The badge for it comes back
 * with the snapshot, as a teammate's does. Build, heal and boss carry the point they were made at, if it is in the arena.
 */
function callBots(ping, at = toWorld(mouse.x, mouse.y)) {
  if (slot < 0 || paused || !PINGS.includes(ping)) return;
  localPinged = true; // for the trophies: this call was ours, not a teammate's
  const pingPos = PLACED_CALLS.includes(ping) && inArena(at.x, at.y) ? { x: Math.round(at.x), y: Math.round(at.y) } : null;
  sound.play(sliceById(ping)?.urgent ? 'PingUrgent' : 'Ping');
  sendInput({ ping, ...(pingPos && { pingPos }) });
}
/** A Surge in the width it hits: its area, and our own predicted burst, come without one, so its owner's Aspect supplies it. */
function shaped(f, s) {
  const h = s.heroes[f.owner];
  return f.kind === 'breakwater' && f.cone === undefined && h ? { ...f, cone: heroDef(h).q.arc, aim: f.aim ?? h.aim } : f;
}
/** The build wheel at (x, y) on the art canvas: each piece as it stands in the world, the one pointed at named with its price. */
function drawBuildWheel(x, y, now) {
  const team = teamOf(slot), h = latest?.heroes[slot], active = wheel.slice?.index ?? -1, off = (type) => latest?.disabledStructs?.includes(type);
  art.buildWheel(x, y, wheel.r, (i, cx, cy) => {
    const type = BUILD_WHEEL[i].id;
    art[type]({ type, team, hp: 1, max: 1, cx: 0, cy: 0, x: 0, y: 0, cd: 0, aim: -Math.PI / 2, ttl: 0, wait: 0, tier: undefined }, Math.round(cx) - TILE / 2, Math.round(cy) - TILE / 2, now);
    if (!off(type)) return;
    ctx.globalAlpha = 0.75; // off in this match: in the dark, as the build bar greys it
    art.S.R(cx - TILE / 2 - 2, cy - TILE / 2 - 4, TILE + 4, TILE + 6, '#14101c');
    ctx.globalAlpha = 1;
  }, active, now);
  if (active >= 0 && h) art.popText(x, y + wheel.r + 6, `${STRUCTS[wheel.slice.id].name} ${off(wheel.slice.id) ? 'off' : buildCost(h.kind, wheel.slice.id, h)}`, off(wheel.slice.id) ? ALARM : GOLD);
}
/**
 * Open a wheel round a world point. The ping wheel: held Alt or the middle button, a controller's R3, a thumb held still.
 * The build wheel: held ` (left of 1), R3 in build mode, a thumb held on our own hero.
 */
function openWheel(via, at, build = false) {
  if (slot < 0 || paused || wheel || !latest || latest.campaign?.cutscene) return; // a cutscene has the screen, and drops every order
  wheel = { via, x: at.x, y: at.y, build, r: build ? BUILD_WHEEL_R : WHEEL_R, slice: null };
  if (build) mouse.left = mouse.right = false; // choosing a piece neither fires nor paints
}
/** Point into the wheel: (dx, dy) measured in wheel radii from its centre. */
function aimWheel(dx, dy) {
  if (wheel) wheel.slice = sliceFromVector(dx, dy, 0.25, wheel.build ? BUILD_WHEEL : PING_WHEEL);
}
/** Let the wheel go: the slice pointed at is the call (made where the wheel stood) or the piece. Nothing if the pointer is still in the middle. */
function closeWheel(cancel = false) {
  const w = wheel;
  wheel = null;
  if (!w?.slice || cancel) return;
  if (w.build && latest.disabledStructs?.includes(w.slice.id)) badge(WHY.type);
  else if (w.build) pickBuild(w.slice.id);
  else callBots(w.slice.id, w);
}
/** The pointer's offset from the wheel's centre, in wheel radii. */
const wheelVec = (at) => [(at.x - wheel.x) * PX / wheel.r, (at.y - wheel.y) * PX / wheel.r];
/** What a number key does, and the build wheel: take the piece up, or put it down if it is already in hand. */
function pickBuild(type) {
  setBuild(buildType === type ? null : type);
  bpStamp = null;
}

/** Is a sheet open over the game: the Trophy Codex, Settings or Quick help? */
const SHEETS = ['lbSheet', 'bpSheet', 'scenarioSheet', 'campaignHub', 'expeditionSheet']; // the sheets the new menus open in, over everything but the corner
const modalOpen = () => !$('achievements').hidden || !$('settings').hidden || !$('help').hidden || !$('expeditionCamp').hidden || SHEETS.some((id) => !$(id).hidden) || !$('draftSheet').hidden;
/** The tutorial's panel or the sandbox's drawer. They stand beside live play, so they never take the focus: the player goes in with Enter, or Back or Y, and out with Escape or B. */
const sidePanel = () => ['tutorialPanel', 'sandboxDrawer'].map($).find((n) => !n.hidden);
/** The sheet a controller's D-pad walks through: the one on top, or under them all the side panel the player went into (not one only clicked with the mouse). */
const openSheet = () => ['achievements', ...SHEETS, 'help', 'settings', 'expeditionCamp', 'draftSheet', 'theater', 'campaignDebrief', 'end', 'pauseOverlay', ...(slot < 0 ? ['select'] : [])].map($).find((n) => !n.hidden) // the draft after the sheets that open over it, hero select under everything
  ?? (inSide && sidePanel()?.contains(document.activeElement) ? sidePanel() : null);
/** What can be pressed in a sheet, in page order. Hero select has the corner's buttons too. */
const sheetItems = (sheet) => [...sheet.querySelectorAll('button, input, select'), ...(sheet.id === 'select' ? $('corner').children : [])].filter((n) => !n.disabled && n.offsetParent !== null);
let inSide = false; // the player is in the side panel by its key: the mouse ends that
const enterSidePanel = () => {
  const items = sidePanel() ? sheetItems(sidePanel()) : [];
  inSide = items.length > 0;
  items[0]?.focus({ focusVisible: true });
};
addEventListener('pointerdown', () => { inSide = false; }, true);
/** Skip a mission's scene, if it is ours to skip. Not in its first half second: that press was meant for the match. */
const skipScene = () => {
  const scene = latest?.campaign?.cutscene;
  return Boolean(scene) && scene.maxTtl - scene.ttl > 0.5 && cutsceneUI.skip();
};
// A sheet that opens takes the focus, so Tab starts inside it and not in the page behind. The sheet itself takes it, not a button: a key still held from play must not press one.
// Closed, it gives the focus back to the button it was opened from, or if that sat on a sheet that has gone too, to the one that opened that. Not in play, where Enter and Space are the game's.
const openedFrom = new Map();
const sheetOpened = new MutationObserver((list) => {
  for (const { target } of list) {
    if (!target.hidden) {
      if (target.contains(document.activeElement)) continue;
      openedFrom.set(target, document.activeElement);
      target.firstElementChild.focus({ preventScroll: true });
    } else if (openedFrom.has(target)) {
      let from = openedFrom.get(target);
      openedFrom.delete(target);
      while (from && !from.checkVisibility()) from = openedFrom.get(from.closest('section.overlay'));
      const on = document.activeElement;
      if (from && (on === document.body || !on.checkVisibility()) && (slot < 0 || openSheet())) from.focus({ preventScroll: true });
    }
  }
});
for (const sheet of document.querySelectorAll('section.overlay:not(#select), #theater')) {
  sheet.firstElementChild.tabIndex = -1;
  sheetOpened.observe(sheet, { attributes: true, attributeFilter: ['hidden'] });
}
/** Escape, and a controller's B: close whatever sheet is open, which leaves build mode alone; with none open, stop stamping, or building. */
function back() {
  if (wheel) return void closeWheel(true);
  if (modalOpen()) {
    for (const id of SHEETS) $(id).hidden = true;
    $('settings').hidden = true;
    showHelp(false);
    showCodex(false);
  } else if (wheel) closeWheel(true);
  else if (bpStamp) bpStamp = null;
  else if (theater || !$('theater').hidden) closeTheater();
  else if (sidePanel()?.contains(document.activeElement)) document.activeElement.blur();
  else if (slot >= 0) setBuild(null);
}
/** K, Blueprints in Settings and on the hero select screen: the blueprint library, or (while stamping) stop stamping. */
function toggleBlueprints(open = $('bpSheet').hidden) {
  if (bpStamp) return void (bpStamp = null);
  $('bpSheet').hidden = !open;
  if (open) {
    const h = latest?.heroes[slot];
    bpUI.update({ heroKind: h?.kind ?? null, hero: h ?? null, live: Boolean(h) });
    sound.play('Click', 0.6);
  }
}

addEventListener('keydown', (e) => {
  if ($('film').open) return; // the dialog has its own keys: Escape, Tab, Enter
  const modal = modalOpen(), on = e.target;
  padLast = false;
  if (/^(Escape|Enter|Space)$/.test(e.code) && !e.repeat && !openSheet() && skipScene()) return void e.preventDefault();
  if (e.code === 'Escape') return void back();
  // Typing a name, a passcode, a wave number or a search is not playing: the keys are the field's (a tick box or a slider keeps the game's).
  if (on?.isContentEditable || on?.tagName === 'TEXTAREA' || on?.tagName === 'SELECT' || (on?.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit)$/.test(on.type))) return;
  // The Codex opens from the hero select screen too, where the keys below do nothing yet. U and ? each still work over their own sheet, to close it.
  if (e.code === 'KeyU' && !e.repeat && $('settings').hidden && $('help').hidden) return void showCodex($('achievements').hidden);
  if (theater) return void theaterKey(e); // a replay playing has the keys: space, the arrows, WASD for the free camera
  if (e.code === 'KeyK' && !e.repeat && (slot >= 0 || !$('bpSheet').hidden) && !(modal && $('bpSheet').hidden)) return void toggleBlueprints();
  if (e.code === 'KeyO' && !e.repeat && (!$('settings').hidden || (!modal && $('gear').checkVisibility()))) return void $('gear').click();
  if (slot < 0) return;
  if (e.key === '?' && !e.repeat && $('settings').hidden && $('achievements').hidden) return void showHelp($('help').hidden);
  if (modal) return; // keep Tab and gameplay keys out of an open Codex, Settings or Help sheet
  if (e.code === 'KeyP' && !e.repeat) return void togglePause();
  if (e.code === 'KeyN' && !e.repeat) return void skipDay();
  // Enter goes to the Relic cards, or with none to the side panel, where Tab walks the buttons and Enter takes one. Held down it must not take the first.
  const box = $('draft').hidden ? sidePanel() : $('draft');
  if (e.key === 'Enter' && box && [null, box].includes(openSheet()) && (e.repeat || !box.contains(document.activeElement))) {
    e.preventDefault();
    if (!e.repeat) box === $('draft') ? $('draftCards').firstElementChild?.focus() : enterSidePanel();
    return;
  }
  if (e.code === 'Tab') {
    if (openSheet() || $('draft').contains(document.activeElement)) return; // the end, pause and debrief screens have buttons to walk, and no use for the scores; so have the Relic cards
    e.preventDefault();
    if ($('scores').hidden && latest) $('scores').firstElementChild.replaceChildren(scoreTable(latest));
    $('scores').hidden = !latest;
  }
  if (e.code === 'AltLeft' || e.code === 'AltRight') { // held Alt: the ping wheel round the cursor (and not the browser's menu bar)
    e.preventDefault();
    if (!e.repeat) openWheel('alt', toWorld(mouse.x, mouse.y));
    return;
  }
  if (e.code === 'Backquote') { // held: the build wheel round the cursor
    e.preventDefault();
    if (!e.repeat) openWheel('key', toWorld(mouse.x, mouse.y), true);
    return;
  }
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyM') say(sound.toggle() ? 'Sound off' : 'Sound on'), showSettings();
  if (e.code === 'KeyT') say(flip('autofire') ? 'Auto-fire on' : 'Auto-fire off'); // F is taken: it scavenges
  if (e.code === 'KeyB') toggleDraft();
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') return void sprint(); // it sends its own input, or none
  if (e.code === 'KeyQ') spectate(-1);
  else if ((e.code === 'KeyE' || e.code === 'Space') && spectate(1)) e.preventDefault();
  if (BUILD_CODES.includes(e.code)) {
    const type = Object.keys(STRUCTS)[BUILD_CODES.indexOf(e.code)]; // the build bar's order: 1 Wall to 8 Jump Pad, 9 Arc Beacon, 0 Hearth Lamp, - Scrap Press
    if (type) pickBuild(type);
  }
  const ping = CALL_KEYS[e.code];
  if (ping) return void callBots(ping); // Z X C V G H
  sendInput({ q: e.code === 'KeyQ', r: e.code === 'KeyR' }); // changes go out at once, not on the next 33 ms beat
});
addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if ((e.code === 'AltLeft' || e.code === 'AltRight') && wheel?.via === 'alt') e.preventDefault(), closeWheel();
  if (e.code === 'Backquote' && wheel?.via === 'key') closeWheel();
  if (e.code === 'Tab') $('scores').hidden = true;
  sendInput();
});
addEventListener('blur', () => {
  keys.clear();
  mouse.left = mouse.right = false;
  $('scores').hidden = true;
  closeWheel(true);
});
addEventListener('mousemove', (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  if (wheel && (wheel.via === 'alt' || wheel.via === 'mouse' || wheel.via === 'key')) aimWheel(...wheelVec(toWorld(mouse.x, mouse.y)));
  if (mouse.left || mouse.right) order(); // paint while dragging
});
addEventListener('mouseup', (e) => {
  if (e.button === 0) mouse.left = false;
  if (e.button === 2) mouse.right = false;
  if (e.button === 1 && wheel?.via === 'mouse') closeWheel();
  sendInput();
});
canvas.addEventListener('mousedown', (e) => {
  mouse.x = e.clientX; // a press can arrive without a move before it (touchpads, automation)
  mouse.y = e.clientY;
  if (wheel?.build) { // a click picks, a right click drops it: never a shot
    if (e.button === 0 || e.button === 2) closeWheel(e.button === 2);
    return;
  }
  if (e.button === 1) return void (e.preventDefault(), openWheel('mouse', toWorld(mouse.x, mouse.y))); // the middle button: the ping wheel, dragged
  if (bpStamp && slot >= 0) { // stamping: a left click puts the blueprint down, a right click puts it away
    const at = toWorld(mouse.x, mouse.y);
    if (e.button === 0) stamp(cellOf(at.x), cellOf(at.y));
    else bpStamp = null;
    return;
  }
  if (e.button === 0) mouse.left = true;
  if (e.button === 2) mouse.right = true;
  lastOrder = '';
  order();
  if (e.button === 0 && !touch.used) spectate(1);
  sendInput();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

/**
 * A controller's presses, each acted on in the frame that reads it, by the paths the keys take. Its sticks and held
 * buttons are read where the keys' are: moveVec (left stick), follow (right stick aims) and sendInput (trigger fires, X scavenges).
 * Building takes the cell 100 units ahead of the hero, the way it aims: follow puts the cursor there, so the ghost shows it.
 */
function padPress(gp, padReroll = false) {
  if ($('film').open) return void ((gp.confirm || gp.back || gp.pause) && $('film').close()); // A, B or Start skips a film
  const draftOpen = slot >= 0 && !modalOpen() && !$('draft').hidden;
  if (openSheet()) { // the D-pad walks the open sheet's buttons, A presses, B closes
    if (gp.pause && !modalOpen()) togglePause(); // Start lifts the pause it made
    return void padMenu(gp);
  }
  if ((gp.confirm || gp.cancel) && skipScene()) return; // A or B skips a scene, as it does a film
  if (gp.cancel) return void (draftOpen ? toggleDraft() : back()); // B
  if (slot < 0) return; // as for the keys: nothing happens before a hero is chosen
  if (gp.pause) togglePause(); // Start
  if (gp.settings) return void $('gear').click(); // LT with D-pad down
  if (gp.draft) latest?.heroes[slot]?.draft ? toggleDraft() : enterSidePanel(); // Back or Y
  if (gp.q || gp.r) spectate(gp.r ? 1 : -1) || sendInput({ q: gp.q, r: gp.r }); // the bumpers
  if (draftOpen) {
    const cards = [...$('draftCards').children];
    if (gp.buildDelta && cards.length) {
      draftFocus = (draftFocus + gp.buildDelta + cards.length) % cards.length;
      showDraftFocus();
      sound.play('Click', 0.5);
    }
    if (gp.place && cards[draftFocus]) cards[draftFocus].click();
    if (padReroll && !$('rerollBtn').disabled) $('rerollBtn').click();
    return;
  }
  const types = Object.keys(STRUCTS);
  if (gp.buildToggle) setBuild(buildType ? null : lastBuild); // D-pad up: build mode, with the piece last built
  if (gp.buildDelta) setBuild(types[(types.indexOf(buildType ?? lastBuild) + (buildType ? gp.buildDelta : 0) + types.length) % types.length]); // D-pad left and right: the piece before, the next
  if (!latest) return;
  const cx = cellOf(mouse.wx), cy = cellOf(mouse.wy);
  if (gp.place && buildType && mayBuild(buildType, cx, cy) === null) place(buildType, cx, cy); // A: build, or upgrade what stands there
  if (gp.remove && buildType) removeAt(cx, cy); // D-pad down
  if (gp.sprint) sprint(); // L3, or LT
  if (gp.blueprint) bpStamp ? stamp(cx, cy) : toggleBlueprints(); // stamp at the cell ahead, or open the library
}

// Touch: a stick for moving; aim, fire and scavenge are automatic (see sendInput).
// Building on touch takes one of two styles, picked under Settings:
//   drag: drag from Wall, Turret or Spikes onto the ground; a ghost follows the thumb and it is placed on release.
//   auto: one Auto-build button places the next piece of the base layout the bot Cog builds.
let removing = false, dragging = null;
// shake starts off for anyone whose system asks for less motion. contrast: colourblind-safe team colours and a shape for each team.
// autofire: the gun fires without the mouse button held. rings: the range circles drawn while building.
// numbers: the damage, healing and Scrap numbers that rise off the fight.
const FOV_MODES = [
  { id: 'low', label: 'Low', scale: 0.8 },
  { id: 'medium', label: 'Medium', scale: 1 },
  { id: 'high', label: 'High', scale: 1.35 },
];
const prefs = { build: 'drag', shake: !matchMedia('(prefers-reduced-motion: reduce)').matches, contrast: false, autofire: false, rings: true, numbers: true, fov: 'medium' };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('emberhold-prefs') || '{}')); } catch { /* defaults */ }
/** Field of view preset (low, medium or high); migrates old numeric values cleanly. */
const fovOf = (v) => {
  if (typeof v === 'string' && FOV_MODES.some((m) => m.id === v)) return v;
  const n = +v;
  if (!Number.isFinite(n)) return 'medium';
  if (n >= 0 && n <= 2) return FOV_MODES[Math.round(n)].id;
  return n <= 90 ? 'low' : n >= 115 ? 'high' : 'medium';
};
const fovMode = () => FOV_MODES.find((m) => m.id === prefs.fov) ?? FOV_MODES[1];
prefs.fov = fovOf(prefs.fov);
setPalette(prefs.contrast);
const touch = createTouch(canvas, {
  building: () => (buildType !== null || bpStamp !== null) && !dragging,
  point(x, y, down) {
    Object.assign(mouse, { x, y, left: down && !removing, right: down && removing });
    if (down) order();
    else lastOrder = '';
  },
  // A thumb held still on the ground opens the ping wheel there; sliding it picks the call and lifting it makes it.
  pingWheelActive: () => slot >= 0 && !paused && !buildType && !bpStamp,
  onPingStart: (x, y) => openWheel('touch', toWorld(x, y)),
  onPingMove: ({ dx, dy }) => { if (wheel?.via === 'touch') aimWheel(dx / (wheel.r / PX * cam.scale), dy / (wheel.r / PX * cam.scale)); },
  buildAt: (x, y) => {
    if (slot < 0 || paused || bpStamp || !me.known || !latest?.heroes[slot].alive) return false;
    const at = toWorld(x, y);
    return dist2(at.x, at.y, me.x, me.y) < (HERO_HOLD / cam.scale) ** 2;
  },
  onBuildStart: (x, y) => openWheel('touch', toWorld(x, y), true),
  onPingEnd: ({ cancelled }) => { if (wheel?.via === 'touch') closeWheel(cancelled); },
  // A long press of the building finger stamps the chosen blueprint there; three fingers show the scores.
  onBlueprintStamp: (x, y) => { // a long press stamps only while a blueprint is armed; otherwise it is an ordinary build press
    if (!bpStamp) return false;
    const at = toWorld(x, y);
    stamp(cellOf(at.x), cellOf(at.y));
  },
  onScoreboard: () => {
    if (!latest || slot < 0) return;
    if ($('scores').hidden) $('scores').firstElementChild.replaceChildren(scoreTable(latest));
    $('scores').hidden = !$('scores').hidden;
  },
});
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
// These answer the press itself, not a click: a phone makes no click from a second finger while a thumb is steering.
$('q').onpointerdown = () => spectate(1) || sendInput({ q: true });
$('r').onpointerdown = () => spectate(-1) || sendInput({ r: true });
$('sprint').onpointerdown = sprint;
$('rm').onpointerdown = () => $('rm').classList.toggle('on', (removing = !removing));
for (const b of buildBtns) {
  b.onclick = () => setBuild(buildType === b.dataset.type ? null : b.dataset.type);
  b.addEventListener('touchstart', (e) => {
    e.preventDefault();
    dragging = { id: e.changedTouches[0].identifier };
    setBuild(b.dataset.type);
    mouse.x = -1e4; // no ghost until the thumb is over the ground
  }, { passive: false });
}
addEventListener('touchmove', (e) => {
  const t = dragging && [...e.changedTouches].find((t) => t.identifier === dragging.id);
  if (!t) return;
  e.preventDefault();
  Object.assign(mouse, { x: t.clientX, y: t.clientY - 40 }); // the ghost sits just above the thumb, where it can be seen
}, { passive: false });
const drop = (e, cancel = false) => {
  const t = dragging && [...e.changedTouches].find((t) => t.identifier === dragging.id);
  if (!t) return;
  dragging = null;
  if (!cancel) {
    const onGround = document.elementFromPoint(t.clientX, t.clientY) === canvas;
    if (onGround && latest && slot >= 0) {
      Object.assign(mouse, { x: t.clientX, y: t.clientY - 40, left: !removing, right: removing });
      follow(0); // world position of the release point
      lastOrder = '';
      order();
      if (ghostWhy && !removing) say(WHY[ghostWhy]);
    }
  }
  mouse.left = mouse.right = false;
  setBuild(null);
};
addEventListener('touchend', (e) => drop(e, false));
addEventListener('touchcancel', (e) => drop(e, true));
$('auto').onpointerdown = () => {
  if (!latest || slot < 0) return;
  const h = latest.heroes[slot], piece = h.alive ? nextPiece(latest, h) : null;
  if (!h.alive) say('You are down');
  else if (!piece) say('Nothing to build: save up more Scrap');
  else if (!piece.ready) say('Go closer to your Ember to build');
  else if (mayBuild(piece.type, piece.cx, piece.cy) === null) place(piece.type, piece.cx, piece.cy); // else it is already on its way
};

function showSettings() {
  for (const b of $('settings').querySelectorAll('[data-build]')) b.classList.toggle('on', b.dataset.build === prefs.build);
  const onOff = (id, label, on, note) => {
    $(id).textContent = `${label}: ${on ? 'on' : 'off'}`;
    if (note) $(id).append(el('small', '', note));
  };
  onOff('soundSet', 'Sound', !sound.muted());
  onOff('musicSet', 'Music', !sound.musicMuted());
  onOff('shakeSet', 'Screen shake', prefs.shake, 'The camera jolts at big moments, and Eclipse weather blows across the view');
  onOff('numSet', 'Damage numbers', prefs.numbers, 'Numbers rise off whoever is hit or healed, and off your team\'s Scrap as it comes in');
  onOff('contrastSet', 'High contrast', prefs.contrast, `Colourblind-safe team colours, and a shape for each team: ${TEAMS.map((T, k) => `${PIPS[k]} ${T.name}`).join(', ')}`);
  onOff('fireSet', 'Auto-fire', prefs.autofire, 'Your gun fires automatically when an enemy is in range (T)');
  onOff('ringsSet', 'Build range rings', prefs.rings, 'While building: how far you can build, where rival Embers forbid it, and what the piece will reach');
  $('volume').value = Math.round(sound.volume() * 100);
  $('volText').textContent = `${$('volume').value}%`;
  $('musicVol').value = Math.round(sound.musicVolume() * 100);
  $('musicVolText').textContent = `${$('musicVol').value}%`;
  const mode = fovMode();
  $('fov').value = FOV_MODES.indexOf(mode);
  $('fovText').textContent = mode.label;
  $('leaveBtn').hidden = slot < 0;
  document.body.classList.toggle('autobuild', prefs.build === 'auto');
}
$('gear').onclick = () => { $('settings').hidden = !$('settings').hidden; showSettings(); };
$('settingsDone').onclick = () => ($('settings').hidden = true);
$('soundSet').onclick = () => { sound.toggle(); showSettings(); };
$('volume').oninput = () => { sound.volume($('volume').value / 100); showSettings(); };
$('volume').onchange = () => sound.play('Build'); // let go of the slider: hear how loud that is
$('musicSet').onclick = () => { sound.toggleMusic(); showSettings(); };
$('musicVol').oninput = () => { sound.musicVolume($('musicVol').value / 100); showSettings(); };
const keep = () => {
  try { localStorage.setItem('emberhold-prefs', JSON.stringify(prefs)); } catch { /* not remembered */ }
  showSettings();
};
/** Turn one on-or-off setting over, remember it, and say what it now is. */
const flip = (k) => {
  prefs[k] = !prefs[k];
  keep();
  return prefs[k];
};
$('shakeSet').onclick = () => {
  shake = 0; // stop one that is under way
  flip('shake');
};
$('fireSet').onclick = () => flip('autofire');
$('numSet').onclick = () => flip('numbers');
$('ringsSet').onclick = () => flip('rings');
$('fov').oninput = () => {
  prefs.fov = FOV_MODES[clamp(Math.round(+$('fov').value) || 0, 0, FOV_MODES.length - 1)].id;
  keep();
  fit();
};
$('contrastSet').onclick = () => {
  setPalette(flip('contrast'));
  if (lobby) renderSelect(); // both carry team colours and names
  if (slot >= 0) setupHud();
};

/**
 * Quick help: the heroes, Relics, Duo Synergies, elites, the Core, Scrap drops, power-ups, upgrades, Eclipses and keys on
 * one sheet, written from the sim's own tables so it cannot fall behind them.
 */
function showHelp(open) {
  $('help').hidden = !open;
  if (!open) return;
  const line = (lead, text) => labeled('p', lead, text);
  const cols = (...rows) => { const box = el('div', 'cols'); box.append(...rows); return box; };
  const more = (mult) => Math.round((mult - 1) * 100);
  const third = upgradeCost('anvil', 'turret', 3) / upgradeCost('anvil', 'turret', 2); // what the sim charges for a third tier, in prices
  const head = el('header'), done = el('button', 'btn primary', 'Close');
  done.id = 'helpDone';
  done.onclick = () => showHelp(false);
  head.append(Object.assign(el('h2', '', 'Quick help'), { id: 'helpTitle' }), done);
  // What an elite's row in ELITES comes to, in words.
  const elite = (E) => [
    E.hpMult > 1 && `${more(E.hpMult)}% more health`, E.speedMult > 1 && `${more(E.speedMult)}% faster`, E.dmgMult > 1 && `${more(E.dmgMult)}% more damage`,
    E.chill && `its hits chill a hero for ${E.chill} s, slowing it`, `worth ${E.scrapBonus} more Scrap`,
  ].filter(Boolean).join(', ');
  $('help').firstElementChild.replaceChildren(
    head,
    el('h3', '', `Heroes: ${ALL_HERO_IDS.length}, with 2–3 Aspects each`),
    ...ALL_HERO_IDS.map((k) => HEROES[k]).map((d) => line(`${d.name} (${d.role}).`, `Q ${d.q.name}: ${d.q.text}. R ${d.r.name}: ${d.r.text}.${d.passive && d.passive !== 'None' ? ` Passive: ${d.passive}.` : ''}`)),
    cols(...ALL_HERO_IDS.map((k) => line(`${HEROES[k].name} Aspects.`, `${HERO_ASPECTS[k].map((a) => `${a.name} (${a.roleTag}): ${a.desc}`).join(' ')}`))),
    el('h3', '', `Structures: keys 1 to 9, 0 and -`),
    cols(...Object.values(STRUCTS).map((S, k) => line(`${BUILD_KEYS[k]} ${S.name}.`, `${S.cost} Scrap, ${S.hp} health${S.maxPerTeam ? `, at most ${S.maxPerTeam} a team` : ''}${S.range ? `, reach ${S.range}` : S.radius ? `, radius ${S.radius}` : ''}${S.blocks === false ? ', walked over' : ''}.`))),
    el('h3', '', 'Dawn Relic Draft'),
    line('Each dawn from the second', 'your hero is offered Relics (Day 1 has none: the first comes after Night 1). Click one to keep it for the match; Reroll deals new ones. B hides the tray and brings it back by day or night. A draft you have not chosen from is never lost: it waits, and one that comes while another is open queues behind it (shown as +1 queued). Your Relics show under your health.'),
    line('Mastery Draft.', `Once your hero carries six Relics, a draft offers a Mastery card instead, with no reroll: ${Object.values(MASTERY_CHOICES).map((M) => `${M.name} (${M.text})`).join('; ')}.`),
    cols(...Object.values(RELICS).map((R) => line(`${R.name}.`, `${R.text}.`))),
    el('h3', '', 'Duo Synergies: two Relics that make a third power'),
    cols(...Object.values(SYNERGIES).map((S) => line(`${S.name} (${S.req.map((id) => RELICS[id].name).join(' + ')}).`, `${S.text}.`))),
    el('h3', '', 'Trio Resonances: three Relics of one kind'),
    cols(...Object.values(TRIO_RESONANCES).map((R) => line(`${R.name}.`, `${R.text}.`))),
    el('h3', '', `Elite AI enemies and the ${BOSS_IDS.length} bosses`),
    ...Object.values(ELITES).map((E) => line(`${E.name}.`, `${elite(E)}.`)),
    line('Every fifth night brings a boss,', `each of the ${BOSS_IDS.length} in turn: ${BOSS_IDS.map((id) => ENEMIES[id].name).join(', ')}. Its name and health are shown at the top of the screen, and a ring fills on the ground for a second before each blow that has one.`),
    line(`${ENEMIES.colossus.name}.`, `A red ring warns of its slam, which lands ${ENEMIES.colossus.slam.r} units out.`),
    line(`${ENEMIES.matriarch.name}.`, `A green ring warns of its brood: ${ENEMIES.matriarch.brood.count} Skitters hatch beside it and it spits ${ENEMIES.matriarch.brood.volley} shots at the nearest hero.`),
    line(`${ENEMIES.sovereign.name}.`, `A violet ring warns of its step: it crosses up to 160 units towards the nearest hero and bursts ${ENEMIES.sovereign.blink.r} units out, taking ${ENEMIES.sovereign.blink.drain} points of shield first.`),
    line(`${ENEMIES.leviathan.name}.`, `A walking fortress of ${ENEMIES.leviathan.hp} health whose guns fire on their own; it hurts structures ${ENEMIES.leviathan.structMult} times as hard.`),
    line(`${ENEMIES.void_weaver.name}.`, `It charges a beam (the warning sounds as it does), and at ${Math.round(ENEMIES.void_weaver.split.at * 100)}% health splits off ${ENEMIES.void_weaver.split.count} smaller copies of itself for ${ENEMIES.void_weaver.split.ttl} s.`),
    line(`${ENEMIES.chorus.name}.`, 'It takes the Anvil\'s, the Dart\'s and the Patch\'s stance in turn, and its aura shows which: gold while hits do little to it, red and cyan while it is fast, green while it mends.'),
    line(`${ENEMIES.hollow_star.name}.`, 'Shroud rings turn round it and stop shots: fire through the gaps. It charges a beam as the Void Weaver does.'),
    el('h3', '', `Maps: ${MAP_IDS.length}`),
    cols(...MAP_IDS.map((id) => line(`${MAPS[id].name}.`, `${MAPS[id].tagline}.`))),
    el('h3', '', 'The Core, on every other day from the second'),
    line('Hold its ring', `with more heroes than any rival for ${CORE_DEF.captureTime} seconds to take it: ${CORE_DEF.scrapReward} Scrap, your Ember mended by ${CORE_DEF.emberHeal}, and ${CORE_DEF.ultGrant}% Ultimate and ${CORE_DEF.rush} s of Rush for each of your living heroes.`),
    line('Core Blessing.', `Taking it whole also blesses your team until the next dawn, the night included: ${more(CORE_BUFF.dmg)}% more gun damage, ${more(CORE_BUFF.rate)}% faster fire and ${more(CORE_BUFF.speed)}% more speed. A capture cut short by the dusk pays half, with no Rush and no Blessing.`),
    el('h3', '', 'The Cradle March, a mode of its own'),
    line('One Ember,', `in a chain cradle of ${MARCH.hp} health. By day the team with the most heroes within ${MARCH.ring} units hauls it towards its own Hearthstone, off a rival's leg of the track first. Three haulers are as fast as five; a tie holds it.`),
    line('Mooring Anchors.', `Each one the Cradle has passed on your leg lets your team build within ${MARCH.anchorReach} units of it. Within ${MARCH.fortify} units of the Cradle nobody's Hearthstone forbids building.`),
    line('At dusk', `it drops its chains, and every AI enemy goes for it. If it breaks it is thrown back to the middle at ${Math.round(MARCH.broken * 100)}% health. Dawn mends ${Math.round(MARCH.mend * 100)}%.`),
    line('It is won', `by hauling the Cradle home, or, when night ${MARCH.lastNight} ends, by the team whose leg it stands on. With Citadel ticked too it is co-op: haul it home against the Ash, and a broken Cradle ends the run.`),
    el('h3', '', 'Scrap drops'),
    line('A gold crate under a beacon', `lands somewhere on the map every ${SCRAP_DROP.dayEvery} s by day and every ${SCRAP_DROP.nightEvery} s by night, never within ${SCRAP_DROP.minEmberDist} units of a living Ember. At most ${SCRAP_DROP.maxActive} lie at once: a new one then replaces the oldest nobody is scavenging. Scavenge it as you would a wreck, for ${SCRAP_DROP.minScrap} to ${SCRAP_DROP.maxScrap} Scrap: the further from the nearest Ember, the more. Drops are the gold dots on the map.`),
    el('h3', '', `Shrines (${SHRINE_IDS.length}), on the days between Cores`),
    line('Stand a hero in its ring', `with no rival there for ${SHRINE_DEF.channelTime} seconds to make the offering. It is gone at dusk.`),
    ...Object.values(SHRINES).map((S) => line(`${S.name}.`, `${S.text}.`)),
    el('h3', '', 'Spikes'),
    line(`${STRUCTS.spikes.cost} Scrap.`, `AI enemies on them lose ${STRUCTS.spikes.dps} health a second plus ${Math.round(STRUCTS.spikes.pctDps * 100)}% of their full health (bosses at most 0.5%), and are Shredded: everything hurts them ${Math.round(STRUCTS.spikes.shred * 100)}% more for a moment after. Spikes wear down by only ${STRUCTS.spikes.wearMult} of the harm they do, and are re-armed (mended) at dawn and by a Forge's Reforge.`),
    el('h3', '', 'Frost Pylon'),
    line(`${STRUCTS.frost.cost} Scrap.`, `AI enemies within ${STRUCTS.frost.radius} units of it are ${Math.round(STRUCTS.frost.slow * 100)}% slower and lose ${STRUCTS.frost.dps} health a second. Upgraded, it makes them Brittle too: slower still, and hurt 15% more by everything. At Tier 3 they are Deep Brittle: 65% slower, and hurt 25% more.`),
    el('h3', '', 'Ember Stakes: harder matches, each on top of the one before'),
    cols(...STAKES.slice(1).map((S) => line(`${S.name}.`, `${S.text}.`))),
    el('h3', '', 'Power-ups: gems that AI enemies drop'),
    cols(...Object.values(POWERUPS).map((P) => line(`${P.name}.`, `${P.text}.`))),
    line('A gem lies', `for ${PICKUP_TTL} s before it fades. Rush and Fury last ${POWERUPS.rush.time} s, and another of the same adds to what is left, up to 45 s. Goldrush and Ember Unity are for the whole team of whoever takes them: their timers show in gold under your health.`),
    line('Ember Unity in numbers:', `every hero of the team takes ${Math.round((1 - UNITY_BUFF.taken) * 100)}% less damage, carries ${UNITY_BUFF.shield} more shield, moves ${more(UNITY_BUFF.speed)}% and fires ${more(UNITY_BUFF.rate)}% faster, mends ${UNITY_BUFF.regen} health a second and shakes off chill; its structures work ${more(UNITY_BUFF.structRate)}% faster and mend ${UNITY_BUFF.structRepair} a second.`),
    el('h3', '', 'Upgrades (Tier 2, Tier 3) and recycling'),
    line('Build the same structure again on your own finished one', `to raise it a tier, twice at most. It is mended, and wears gold corners at Tier 2 and red ones at Tier 3. What grows is its health and what it does: a Turret's damage, Spikes' damage, a Shield Generator's shield (lingers ${STRUCTS.shield.linger} s after leaving), a Frost Pylon's, a Flame Mortar's and an Arc Beacon's damage, a Scrap Relay's Scrap.`),
    line('Tier 2', `costs its price again, for ${TIER2} times both. A Frost Pylon's cold then makes AI enemies Brittle.`),
    line('Tier 3', `costs ${third} times its price, for ${TIER3} times what it was at first, and a power of its own: a Wall hurts an AI enemy that strikes it for ${STRUCTS.wall.thorns}; a Turret reaches 40 further; Spikes slow the AI enemies on them as a Frost Pylon does; a Shield Generator's shield lingers 2 s longer; a Frost Pylon's cold makes AI enemies Deep Brittle; a Flame Mortar's shells leave embers that burn for ${STRUCTS.mortar.burn.dps} a second for ${STRUCTS.mortar.burn.time} s; an Arc Beacon stuns for ${STRUCTS.arc_beacon.stunTime} s with every ${STRUCTS.arc_beacon.stunEvery}th volley (not bosses); a Hearth Lamp heals your heroes within ${STRUCTS.lamp.warmthRadius} by ${STRUCTS.lamp.tier3WarmthHps} a second; a Scrap Press mends your worst hurt structure within ${STRUCTS.press.radius} by ${STRUCTS.press.sparkHeal} every ${STRUCTS.press.sparkEvery} s.`),
    line('Right-click recycles', 'a structure for 100% of its Scrap within 3 s, then 75% tapering to 60% over 60 s (scaled by health).'),
    el('h3', '', 'Lore Fragments & Chronicles'),
    line('A glowing scroll or rune tablet', `is a Lore Fragment: walk over it to read it. One lies somewhere on the map from ${LORE_FRAGMENT_DEF.spawnDelay} s into each day, and others are left by wrecks and Scrap drops, Convoys, bosses, Shrines, Core captures and the Phantom Fog. Each lies for ${LORE_FRAGMENT_DEF.ttl} s, at most ${LORE_FRAGMENT_DEF.maxActive} at once, and shows as a violet dot on the map.`),
    line('Chronicles.', 'Every fragment read, and every entry found just by playing (a Relic or Duo Synergy taken; the hero, Eclipse, bosses and specialists of a night survived), is kept in the Codex (U) under Chronicles, by shelf.'),
    el('h3', '', `Eclipses (${ECLIPSE_IDS.length}), every third night; the Solar Flare comes by day`),
    cols(...Object.values(ECLIPSES).map((E) => line(`${E.name}.`, `${E.text}.`))),
    el('h3', '', 'Keys'),
    cols(
      line('Shift', `sprint: ${more(SPRINT.mult)}% faster for ${SPRINT.dur} s, once every ${SPRINT.cd} s. The Shift button beside your health bar does the same.`), line('1 to 9, 0 and -', 'pick a structure to build; the same again on your own upgrades it.'),
      line('B', 'the Dawn Relic Draft tray, shown or hidden. Enter goes to its cards, Tab to the next one, and Enter takes it.'), line('T', 'auto-fire on or off.'),
      line('Z, X, C, V, G, H', `call your bots, for a few seconds: ${PINGS.map((id) => CALLS[id].replace(/^Bots called /, '')).join('; ')}. Build, heal and boss are made where the cursor points.`), line('M', 'sound effects on or off.'),
      line('Alt (held)', 'the ping wheel round the cursor: point at a call and let go (or drag with the middle mouse button).'),
      line('` (held, left of 1)', 'the build wheel round the cursor: point at a structure and let go, or click it. Right-click or Esc drops it.'), line('K', 'the blueprint library: capture, turn, mirror and stamp a layout.'),
      line('Tab', 'the scores.'),
      line('F', 'scavenge the wreck beside you. Standing near one does it too.'), line('N', 'skip the rest of the day and start nightfall.'),
      line('Enter', 'the Relic cards, or the buttons of the tutorial or the sandbox: Tab moves, Enter presses, Esc leaves. Enter, Space or Esc skips a mission scene.'), line('?', 'this sheet.'), line('O', 'Settings. Field of view: Low, Medium or High.'),
      line('U', 'your trophies.'), line('P', 'pause, while you are the one player in the match.'),
    ),
    el('h3', '', 'Gamepad'),
    line('Left stick', 'moves, the right stick aims, the right trigger fires and X scavenges. The bumpers are Q and R, Start pauses, Back or Y is the Relic tray, or with none waiting the buttons of the tutorial or the sandbox (B comes back). While the Relic tray is open, D-pad left and right pick a card, A takes it, X rerolls and B hides it. D-pad up starts building, left and right change the piece, A builds or upgrades the cell ahead of your hero, D-pad down removes it, B stops.'),
    line('L3 or the left trigger', 'sprints. Hold R3 and point the right stick for the ping wheel; let go to call. In build mode the same R3 hold opens the build wheel. The Guide button holds the scores open, and LT with D-pad up opens the blueprints (or stamps the one chosen). LT with D-pad down opens Settings. On hero select and in a menu sheet the D-pad moves between the buttons (left and right move a slider or change a list, and A goes on from one, and up and down scroll when there is no button that way), A presses one and B closes the sheet. A or B skips a mission scene.'),
  );
}
$('helpOpen').onclick = () => showHelp(true);
$('draftHide').onclick = $('draftToggle').onclick = toggleDraft;
$('rerollBtn').onclick = () => {
  if (performance.now() - draftOpenedAt < 350 || fresh(rerollAt)) return; // as for the cards: not a click meant for the tray
  rerollAt = performance.now();
  rerollSeq = seq + 1;
  sendInput({ reroll: true });
  sound.play('Click');
  drafting();
};
// Every other button clicks. Q, R and Sprint have their own sounds, and the draft tray its own above.
addEventListener('click', (e) => e.target.closest?.('button') && !e.target.closest('.key, #draft, #draftToggle, #sprint') && sound.play('Click', 0.6));
for (const b of $('settings').querySelectorAll('[data-build]')) b.onclick = () => {
  prefs.build = b.dataset.build;
  keep();
};
showSettings();
$('pauseBtn').onclick = $('resumeBtn').onclick = togglePause;
$('leaveBtn').onclick = $('pauseLeaveBtn').onclick = $('endMenuBtn').onclick = leaveMatch;
$('skipDay').onclick = skipDay;

// ---------------------------------------------------------------- trophies
// The rules are in achievements.js, which is shown every snapshot of a match we are seated in (see connect). Here: the
// Codex sheet, the button that opens it, the toast for a trophy just unlocked, and the strip of this run's on the end screen.

/** A trophy's icon on a canvas of its own: the painted one is kept by art.js, and a page shows the same icon in several places. */
function trophyIcon(id) {
  const c = Object.assign(document.createElement('canvas'), { width: 16, height: 16 });
  c.getContext('2d').drawImage(achievementIcon(id), 0, 0);
  return c;
}
/**
 * Our hero's name in its panel, with the title the player wears: cut short there where it does not fit, and whole in the tooltip.
 * The Core Blessing's badge takes the title's place while it lasts: with the Relics it would wrap them onto a second line.
 */
function nameMe(blessed = latest?.teams[teamOf(slot)].coreBuff > 0) {
  const d = defAt(slot), title = selectedTitle(trophies).name, more = (mult) => Math.round((mult - 1) * 100);
  $('meName').replaceChildren(el('span', blessed ? 'blessed' : '', d.name), ' ', blessed ? el('b', 'buff', 'Blessed') : el('em', '', title));
  $('meName').title = `${d.name} the ${title} · ${d.role}${blessed ? `. Core Blessing, until dawn: ${more(CORE_BUFF.dmg)}% more gun damage, ${more(CORE_BUFF.rate)}% faster fire, ${more(CORE_BUFF.speed)}% faster on foot` : ''}`;
}

/** Everything outside the Codex that shows the count, the title or what the trophies have opened. */
function showTrophies() {
  const t = trophies.snapshot();
  $('achBtn').textContent = `Trophies ${t.unlockedCount}/${t.total}`;
  $('rank').replaceChildren(el('b', '', 'Your title:'), ` ${t.titleName}`);
  if (slot >= 0) nameMe();
  else if (lobby) renderModes(); // a trophy may have opened an Ember Stake
  if (!$('achievements').hidden) showCodex(true);
}
/** The trophies this match unlocked (or this mission, or Expedition), as a strip on the sheet it ends on: the end screen, the debrief, the Waystation. */
const missionUnlocks = el('div', 'unlocks'), stageUnlocks = el('div', 'unlocks');
function showRun() {
  const chip = (a) => {
    const box = el('span');
    box.title = a.desc;
    box.append(trophyIcon(a.icon), a.name);
    return box;
  };
  for (const strip of [$('endUnlocks'), missionUnlocks, stageUnlocks]) strip.replaceChildren(...(runUnlocks.length ? [el('b', '', 'Unlocked this run'), ...runUnlocks.map(chip)] : []));
}
/** A badge for each Chronicles entry just found. Returns them. */
function showLore() {
  const found = trophies.consumeLore();
  for (const entry of found) badge(`Lore: ${entry.title}`, 4000);
  return found;
}
/**
 * Our match ended and the others began the next one while our line was down: what the end screen would have counted is counted here, once,
 * and we say so. slot: our seat in that match, which the next one may have moved. The server sends it each time we come back, so most are old news.
 */
function countMissed({ match, slot: at, s, drafted, weekly, outcome }) {
  const here = `${match} ${at} ${s.expedition?.stage ?? ''}`;
  if (playedIn !== here || !firstSight(localStorage, `${here} ${s.t}`)) return;
  const gains = outcome && campaignStore.recordResult(outcome, campSave ?? undefined);
  if (gains) award(trophies.recordExternal('campaign_progress', campaignStore.progress()));
  award(trophies.observe(null, s, at, { pinged: false, drafted, weekly, match }));
  showLore();
  trophies.resetRun(); // the next match is another run, even one that is further on by now than this one ever was
  recordRun(s, at);
  if (s.daily) keepDaily(s);
  badge(gains ? 'Won while you were away: the mission is in your save' : 'Counted: the match that ended while you were away', 12000);
}
/** Another match, or none: nothing of the last one is compared with what comes next. */
function newRun() {
  trophySnap = null;
  localPinged = false;
  if (!room?.campaign) trophies.resetRun(); // a mission rejoined keeps its counts
}
/** The match we are seated in: what we unlocked in another, from another seat or at hero select is not this run's. A dropped line, a reload, a checkpoint and a run's next stage are all the same match. */
function listRun(match) {
  const now = `${match} ${slot}`;
  if (now === runSeat) return;
  runSeat = now;
  runUnlocks.length = 0;
  showRun();
}

/** list: what observe says this snapshot unlocked, nearly always nothing; or the ids recordExternal gives. ours: whether this match unlocked it, not an import. */
function award(list, ours = true) {
  if (!list.length) return;
  list = list.map((a) => ACHIEVEMENTS.find((t) => t.id === (a.id ?? a)));
  if (ours) runUnlocks.push(...list);
  toasts.push(...list);
  showTrophies();
  showRun();
  if (!toasting) toast();
}
/** One toast at a time: several trophies unlocked together take their turns. It takes no clicks, so nothing under it is blocked. */
function toast() {
  clearTimeout(toastHideTimer);
  clearTimeout(toastNextTimer);
  const a = toasts.shift(), box = $('achToast'), text = el('div');
  toasting = a !== undefined;
  if (!a) return;
  text.append(el('em', '', 'Trophy unlocked'), el('b', '', a.name), el('small', '', a.desc));
  box.replaceChildren(trophyIcon(a.icon), text);
  box.classList.add('show');
  toastHideTimer = setTimeout(() => {
    box.classList.remove('show');
    toastNextTimer = setTimeout(toast, 400); // once it has slid away
  }, 3600);
  sound.play('Achievement'); // last: a browser with no sound to play must still take the toast away
}

/**
 * The Trophy Codex: how far along, the title worn, the Ember Stakes opened, the nearest goals, and every trophy by
 * category. Written afresh from the store each time. Closing it disarms the reset button.
 */
const LORE_HOW = {
  maps: 'Finish a match or read a map fragment on this arena',
  shrines: 'Activate this shrine or collect its fragment',
  convoy: 'Destroy an Armored Convoy or collect its fragment',
  heroes: 'Survive a night or finish a match as this hero',
  relics: 'Draft this Relic during a match',
  synergies: 'Awaken this Duo Synergy during a match',
  bosses: 'Survive a Boss night against it or collect its fragment',
  specialists: 'Survive a night in which this enemy appears',
  eclipses: 'Survive this Eclipse night',
  field_notes: 'Recover Lore Fragments from wrecks, Scrap drops or the arena',
  lore_thaw_hearth_lamp: 'Build a Hearth Lamp',
  lore_thaw_sun_cradle: 'Open a Mooring Anchor in a Cradle March',
  lore_thaw_lockers: 'Clear a stage of an Expedition',
  lore_thaw_graft: 'Complete a Trio Resonance during a match',
  lore_thaw_vigil: 'Win a match',
};

function showCodex(open) {
  $('achievements').hidden = !open;
  if (!open) { eraseUntil = 0; clearTimeout(eraseTimer); }
  if (!open) return;
  const t = trophies.snapshot();
  const bar = (frac) => {
    const b = el('div', 'bar');
    b.append(el('i'));
    b.firstChild.style.width = `${clamp(frac, 0, 1) * 100}%`;
    return b;
  };
  const button = (text, cls, click) => Object.assign(el('button', `btn ${cls}`, text), { onclick: click });
  const row = (cls, ...parts) => {
    const r = el('div', cls);
    r.append(...parts);
    return r;
  };
  const card = (c, cls = '') => { // c.icon is the padlock, and c.desc only the hint, for a secret not yet unlocked
    const box = el('div', `ach ${c.unlockedAt ? 'done' : cls}`);
    box.append(trophyIcon(c.icon), el('b', '', c.name), el('small', '', c.desc));
    if (c.unlockedAt) box.append(el('em', '', `Unlocked ${new Date(c.unlockedAt).toLocaleDateString()}`));
    else if (c.hidden) box.append(el('em', '', 'Secret'));
    else box.append(bar(c.progress / c.target), el('em', 'num', `${c.progress} / ${c.target}`));
    return box;
  };
  const tab = (id, label, cards) => button(`${label} ${cards.filter((c) => c.unlockedAt).length}/${cards.length}`, codexTab === id ? 'on' : '', () => {
    codexTab = id;
    showCodex(true);
  });
  // Erasing takes two clicks within four seconds: the first only arms the button, which then says what the second will do.
  const armed = performance.now() < eraseUntil;
  const erase = button(armed ? 'Click again to erase trophies and lore' : 'Reset progress', armed ? 'warn' : '', () => {
    if (armed && performance.now() < eraseUntil) {
      trophies.reset();
      runUnlocks.length = 0;
      toasts.length = 0; // and the toasts still waiting: they are for trophies no longer held
      clearTimeout(toastHideTimer);
      clearTimeout(toastNextTimer);
      toasting = false;
      $('achToast').classList.remove('show');
      showRun();
    }
    clearTimeout(eraseTimer);
    eraseUntil = armed ? 0 : performance.now() + 4000;
    showTrophies();
    if (!armed) eraseTimer = setTimeout(() => !$('achievements').hidden && codexView === 'trophies' && showCodex(true), 4100); // not clicked again: the button goes back to what it said
  });
  const title = (T) => Object.assign(button(T.unlocked ? T.name : `${T.name} (${T.at})`, T.id === t.titleId ? 'on' : '', () => trophies.selectTitle(T.id) && showTrophies()), { disabled: !T.unlocked, title: T.unlocked ? 'Wear this title' : `Opens at ${T.at} trophies` });
  const stake = (S, k) => Object.assign(el('b', k <= t.unlockedStake ? 'open' : '', S.name.split(' · ')[0]), { title: k <= t.unlockedStake ? `${S.name}: ${S.text}` : `${S.name}: opens at ${stakeLock(k)}` });
  // The Codex has two books: the trophies, and the Chronicles (the lore read in matches and found by playing).
  const view = (id, text) => button(text, codexView === id ? 'on' : '', () => {
    codexView = id;
    eraseUntil = 0;
    clearTimeout(eraseTimer);
    showCodex(true);
  });
  const head = [
    row('row ends', el('h2', '', 'Trophy Codex'), el('b', 'num', `${t.unlockedCount} / ${t.total} Unlocked · ${Math.round((t.unlockedCount / t.total) * 100)}%`), button('Close', 'primary', () => showCodex(false))), // Close up here: on a phone the foot of the sheet is a long scroll away
    row('row', view('trophies', `Trophies ${t.unlockedCount}/${t.total}`), view('lore', `Chronicles ${t.loreCount}/${t.loreTotal}`)),
  ];
  $('profileBox').hidden = codexView === 'lore'; // the reader takes the whole sheet: on a phone the box would leave it half
  if (codexView === 'lore') {
    // An entry read shows its text and attribution; a secret not yet found only its hint; any other, how to uncover it.
    const loreCard = (e) => {
      const box = el('div', `loreCard${e.unlocked ? ' done' : e.hidden ? ' secret' : ''}`);
      box.append(trophyIcon(e.icon), el('b', '', e.title));
      if (e.unlocked) box.append(el('p', 'loreBody', e.body), el('em', '', e.source));
      else if (e.hidden) box.append(el('small', '', e.body), el('em', '', 'Secret'));
      else box.append(el('em', '', LORE_HOW[e.id] ?? LORE_HOW[e.group] ?? 'Explore matches to uncover'));
      return box;
    };
    const shelf = (id, label, entries) => button(`${label} ${entries.filter((e) => e.unlocked).length}/${entries.length}`, loreTab === id ? 'on' : '', () => {
      loreTab = id;
      showCodex(true);
    });
    $('achievements').firstElementChild.replaceChildren(
      ...head,
      bar(t.loreCount / t.loreTotal),
      el('b', 'num', `${t.loreCount} / ${t.loreTotal} Lore Collected · ${Math.round((t.loreCount / t.loreTotal) * 100)}%`),
      el('p', 'note', 'Entries count outside the campaign, which keeps its own Salvage Record.'),
      row('row', shelf('all', 'All', t.lore), ...LORE_CATEGORIES.map((id) => shelf(id, LORE_CATEGORY_LABELS[id], t.lore.filter((e) => e.category === id)))),
      row('loreGrid', ...t.lore.filter((e) => loreTab === 'all' || e.category === loreTab).map(loreCard)),
    );
    return;
  }
  $('achievements').firstElementChild.replaceChildren(
    ...head,
    bar(t.unlockedCount / t.total),
    row('row', el('h3', '', 'Title'), ...t.titles.map(title)),
    row('row stakes', el('h3', '', 'Ember Stakes'), ...STAKES.map(stake)),
    ...(t.nextUp.length ? [el('h3', '', 'Next up'), row('achs', ...t.nextUp.map((c) => card(c, 'next')))] : []),
    row('row', tab('all', 'All', t.cards), ...ACHIEVEMENT_CATEGORIES.map((id) => tab(id, CATEGORY_LABELS[id], t.cards.filter((c) => c.category === id)))),
    row('achs', ...t.cards.filter((c) => codexTab === 'all' || c.category === codexTab).map((c) => card(c))),
    row('row', erase),
  );
}
$('achBtn').onclick = () => showCodex($('achievements').hidden);
showTrophies();

// ---------------------------------------------------------------- the end screen's breakdown
// telemetry.js has watched the run, snapshot by snapshot (see connect). Here it is drawn: the chart wave by wave, in the
// game's own pixels and letters, and beside it where the damage came from.

function showBreakdown() {
  const t = telemetry.summary(), g = $('endChart').getContext('2d'), mine = TEAMS[teamOf(slot)].color;
  const SQUAD = '#5b6b93', BOSS = '#c47dff', MOON = '#fff6cf', W = 360, H = 120, L = 6, R = 354, T = 29, B = 96; // the plot is L to R across and T to B down
  const box = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), w, h); };
  g.clearRect(0, 0, W, H);
  let x = 4; // the legend, along the top
  for (const [text, col] of [['MY DPS', mine], ['TEAM', SQUAD], ['SCRAP', GOLD], ['EMBER', ALARM], ['BOSS', BOSS], ['ECLIPSE', MOON]]) {
    box(x, 3, 6, 8, col);
    chart.popText(x + 8 + text.length * 4, 2, text, '#ffffff', true);
    x += text.length * 8 + 14;
  }
  const rows = t.waves, n = rows.length;
  if (!n) chart.popText(W / 2, 54, 'NO DATA', '#c6d0e4', true);
  const slotW = Math.min(40, (R - L) / Math.max(1, n)), top = Math.max(1, ...rows.map((r) => r.teamDps)), most = Math.max(1, ...rows.map((r) => r.scrapEarned));
  const mid = (i) => L + (i + 0.5) * slotW, up = (frac) => B - Math.round(clamp(frac, 0, 1) * (B - T));
  if (n) { // what the tallest bar and the highest point of the Scrap line stand for
    const topText = `${Math.round(top)} DPS`, mostText = `${Math.round(most)} SCRAP`;
    chart.popText(L + topText.length * 4, 16, topText, '#c6d0e4', true);
    chart.popText(R - mostText.length * 4, 16, mostText, GOLD, true);
  }
  box(L, B, R - L, 1, SQUAD);
  const wide = Math.max(2, Math.floor(slotW * 0.6)), slim = Math.max(1, Math.floor(wide / 2)), every = Math.ceil(20 / slotW);
  rows.forEach((r, i) => { // our damage a second, in front of the whole team's (ours is part of it)
    const cx = mid(i);
    box(cx - wide / 2, up(r.teamDps / top), wide, B - up(r.teamDps / top), SQUAD);
    box(cx - slim / 2, up(r.myDps / top), slim, B - up(r.myDps / top), mine);
    if (r.boss) box(cx - 4, B + 2, 3, 3, BOSS);
    if (r.eclipse) box(cx + 1, B + 2, 3, 3, MOON);
    if (i % every === 0) chart.popText(cx, 106, r.wave, '#ffffff', true); // the night's number; 0 is the first day
  });
  const line = (frac, col) => rows.forEach((r, i) => { // a line from wave to wave, a dot at each
    const px = mid(i), py = up(frac(r));
    box(px - 1, py - 1, 3, 3, col);
    if (!i) return;
    const qx = mid(i - 1), qy = up(frac(rows[i - 1])), steps = Math.max(1, Math.round(Math.max(px - qx, Math.abs(py - qy))));
    for (let k = 1; k < steps; k++) box(qx + ((px - qx) * k) / steps, qy + ((py - qy) * k) / steps, 1, 1, col);
  });
  line((r) => r.scrapEarned / most, GOLD);
  line((r) => r.emberHpPct, ALARM);

  const sum = Object.values(t.sources).reduce((a, b) => a + b, 0) || 1;
  const src = (label, v, col, tip = '') => {
    const row = el('div', 'src'), bar = el('div', 'bar');
    if (tip) row.title = tip;
    bar.append(el('i'));
    bar.style.setProperty('--team', col);
    bar.firstChild.style.width = `${(v / sum) * 100}%`;
    row.append(el('b', '', label), bar, el('em', 'num', `${Math.round(v)} · ${Math.round((v / sum) * 100)}%`));
    return row;
  };
  const peaks = el('div', 'peaks');
  peaks.append(labeled('span', 'My Peak DPS', Math.round(t.myPeakDps)), labeled('span', 'Team Peak DPS', Math.round(t.teamPeakDps)));
  $('endSources').replaceChildren(
    src('Gun + Relics', t.sources.myGun, mine), src('Abilities + Arcs', t.sources.myAbilities, '#7ee8ff'),
    src('Structures', t.sources.structures, GOLD, 'Turrets, Spikes and Frost Pylons'), src('Teammates', t.sources.teammates, SQUAD), peaks,
  );
}

$('again').onclick = () => send({ t: 'restart' });

// ---------------------------------------------------------------- films
// Each plays by itself once, where its story belongs: the Sundering on the first visit, Nightfall before the first
// match (the seat is taken after it, so it costs no match time), the Last Ember over the first win's end screen.

const filmsSeen = new Set();
try { for (const id of JSON.parse(localStorage.getItem('emberhold-films') || '[]')) filmsSeen.add(id); } catch { /* none seen */ }
let filmDone = null;
/** Play a film over everything, then call done, however it ended: watched, skipped or failed to load. */
function playFilm(id, done = null) {
  const v = $('filmVideo');
  filmDone = done;
  filmsSeen.add(id);
  try { localStorage.setItem('emberhold-films', JSON.stringify([...filmsSeen])); } catch { /* not remembered */ }
  v.src = `${id}.mp4`;
  v.volume = sound.volume();
  v.muted = sound.muted();
  $('filmPlay').hidden = true;
  $('film').showModal();
  sound.pauseMusic(true);
  v.play().catch((err) => { // a browser plays no sound before the first click on the page: ask for one
    if (err.name !== 'NotAllowedError') return;
    $('filmPlay').hidden = false;
    $('filmPlay').focus();
  });
}
/** Play a film nobody has seen in this browser, else go straight on. Nor does one start by itself where the system asks for less motion. */
function firstFilm(id, done = null) {
  if (filmsSeen.has(id) || matchMedia('(prefers-reduced-motion: reduce)').matches) done?.();
  else playFilm(id, done);
}
/** Join the match; the first one ever is opened by Nightfall, unless it is already running or friends are waiting in a room. */
function takeSeat(join) {
  if (room || lobby.running) send(join);
  else firstFilm('nightfall', () => send(join));
}
$('filmVideo').onended = $('filmVideo').onerror = $('filmSkip').onclick = () => $('film').close();
$('filmPlay').onclick = () => {
  $('filmPlay').hidden = true;
  $('filmVideo').play();
};
$('film').onclose = () => {
  $('filmVideo').removeAttribute('src');
  $('filmVideo').load(); // stops the sound and the download
  filmFor = null;
  sound.pauseMusic(false);
  const done = filmDone;
  filmDone = null;
  done?.();
};
for (const b of document.querySelectorAll('[data-film]')) b.onclick = () => playFilm(b.dataset.film);
/**
 * A campaign film: from the War Table's gallery, or named by a mission (first: only one this browser has not seen, and
 * never by itself where the system asks for less motion). Its file is asked for out of sight before the dialog opens:
 * the films of the later waves are not in public/ yet, and one that does not load is passed over with nothing shown.
 */
function playCampaignFilm(id, done = null, first = false) {
  const film = Object.hasOwn(CAMPAIGN_FILMS, id) ? CAMPAIGN_FILMS[id] : null;
  if (!film || $('film').open || (first && (filmsSeen.has(id) || matchMedia('(prefers-reduced-motion: reduce)').matches))) return void done?.();
  const probe = document.createElement('video');
  probe.preload = 'metadata';
  probe.onloadedmetadata = () => {
    if ($('film').open) return void done?.();
    filmFor = slot >= 0 ? latest?.campaign?.missionId ?? null : null;
    playFilm(id, done);
  };
  probe.onerror = () => {
    if (!first) warTableUI.update({ status: `${film.title} is not in this build yet.`, kind: 'bad' });
    done?.();
  };
  probe.src = film.src;
}

// ---------------------------------------------------------------- the expansion's menus: rooms, leaderboards, blueprints, replays, scenarios

/** Leave the open match for a room of one: the tutorial, the sandbox or a challenge. The server seats us at once. */
function startScenario(id, extra = {}) {
  for (const s of SHEETS) $(s).hidden = true;
  $('settings').hidden = true;
  send({ t: 'startScenario', id, key, slot: 0, playerName: playerName(), ...extra });
}
/** A shared link to a locked room, or our own seat in one: ask for its passcode (an unlisted room has no row in the browser to ask from). False if it was not given. */
function offerRoom(code) {
  const why = roomTried ? 'Wrong passcode.' : `Room ${code} is locked.`, passcode = prompt(`${why} Passcode:`); // asked until it is right or Cancel
  if (!passcode) {
    roomParam = '';
    roomUI.setStatus(why, 'bad');
    return false;
  }
  send({ ...(kept ? { t: 'join', slot: kept.slot, match: kept.match } : { t: 'joinRoom' }), code, key, passcode: roomTried = passcode, playerName: playerName() });
  return true;
}
/** Hand the browser a file to save. */
function download({ filename, text, mime }) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** The server's replay of this match: kept in the Theater's library and downloaded as an .ehrep file. */
function gotReplay(m) {
  const parsed = m.replay ? parseReplay(m.replay) : { ok: false };
  const watch = watching === 'asked';
  watching = null;
  if (!parsed.ok) return void badge('No replay of this match yet');
  if (watch) {
    if (slot < 0 || latest?.phase !== 'over') return void badge('The next match has begun'); // too late: nobody is taken out of a live one
    watching = { replay: parsed.replay, slot };
    return leaveMatch();
  }
  const name = `${latest?.map ? MAPS[latest.map]?.name ?? 'Match' : 'Match'}, night ${(latest?.wave ?? 0) + Number(latest?.phase === 'day')}`;
  const kept = replays.save(parsed.replay, { name, ...(slot >= 0 && { slot }) });
  download(replayDownload(parsed.replay, `emberhold-${new Date().toISOString().slice(0, 10)}`));
  badge(kept.ok ? 'Replay downloaded and saved in the Replay Theater' : 'Replay downloaded');
}
/** A challenge is over: its medal, kept in this browser and counted for the trophies if this end `counts`. Returns the end screen's line for it: a badge would lie under that sheet. */
function scenarioMedal(s, counts) {
  const r = evaluateScenarioMedal(s.scenario, s);
  if (counts) scenarioStore.record(s.scenario, r);
  scenarioUI.refresh(scenarioStore);
  const won = r.medal && r.medal !== 'none'; // a failed run's medal is the word 'none'
  if (won && counts) {
    award(trophies.recordExternal('scenario_medal', { medal: r.medal, golds: scenarioStore.list().filter((o) => o.bestMedal === 'gold').map((o) => o.id) }));
    sound.play('Medal');
  }
  return `${SCENARIOS[s.scenario].name}: ${r.summary}`;
}
/** A player's own challenge is over: the best on its code, kept here. No trophy, since anyone can write an easy one. Returns its line, as scenarioMedal does. */
function forgeMedal(s, counts) {
  const r = evaluateScenarioMedal('forge', s);
  if (counts) forgeStore.record(encodeForge(s.scenarioProgress.forge), r.value);
  forgeUI.refresh();
  if (counts && r.medal !== 'none') sound.play('Medal');
  return `${s.scenarioProgress.forge.title || 'Your challenge'}: ${r.summary}`;
}

/** The leaderboards: open the sheet and ask the server for a board. */
function openLeaderboard(board = lbUI.board) {
  for (const id of SHEETS) $(id).hidden = true;
  $('settings').hidden = true;
  $('lbSheet').hidden = false;
  lbUI.setLoading?.();
  send({ t: 'getLeaderboard', board, limit: 50 });
}
function openScenarios() {
  $('settings').hidden = true;
  scenarioUI.refresh(scenarioStore);
  $('scenarioSheet').hidden = false;
}

// The Replay Theater: a library of saved replays, and one replayed here through the sim's own createGame and step.
function openTheater() {
  for (const id of SHEETS) $(id).hidden = true;
  $('settings').hidden = true;
  theaterUI.renderLibrary(replays.list());
  $('theater').hidden = false;
}
async function openReplay(id, replay = replays.get(id), at = replays.list().find((r) => r.id === id)?.meta?.slot ?? 0) {
  if (slot >= 0) return void badge('Leave the match to watch a replay');
  if (replay?.opts?.campaign) await campaignPacks(); // a mission is replayed through its own pack
  let player = null;
  try { player = replay && createReplayPlayer(replay, { createGameFn: createGame, stepFn: step }); } catch { player = null; }
  if (!player) return void badge('That replay cannot be played');
  theater = {
    id, replay, player, camera: 'director', follow: 0, overview: null,
    reel: createHighlightReel(player, replay.tickRate), search: player.findHighlights(), finding: 0, highlights: [],
  };
  followHero(at); // our own hero, in a replay saved from our match
  $('select').hidden = true;
  player.play();
  award(trophies.recordExternal('replay_watch'));
  theaterView();
}
/** Follow the hero in slot i: the theater's numbers are that hero's. */
function followHero(i) {
  const heroes = theater.player.getState().heroes, h = heroes[i] ?? heroes[0];
  theater.follow = heroes.indexOf(h);
  theater.overview = replayOverview(theater.replay, { slot: theater.follow, hero: `${TEAMS[h.team].name} ${heroDef(h).name}` });
}
function closeTheater() {
  theater = null;
  theaterUI.clear();
  $('theater').hidden = true;
  $('select').hidden = slot >= 0;
}
/** Look for the replay's highlights a few milliseconds a frame, so a long match does not hold up the picture. */
function findSome() {
  const until = performance.now() + 6;
  try {
    while (theater.search && performance.now() < until) {
      const { done, value } = theater.search.next();
      if (!done) theater.finding = value;
      else {
        Object.assign(theater, { search: null, finding: null, highlights: value });
        theater.reel.load(value);
      }
    }
  } catch { Object.assign(theater, { search: null, finding: null }); } // a file whose match cannot be played to the end has none
}
/** Going somewhere by hand ends the highlights being watched. */
function theaterSeek(tick) {
  if (!theater) return;
  theater.reel.stop();
  theater.player.seek(tick);
}
/** The theater's controls, from what is playing. */
function theaterView() {
  if (!theater) return;
  const p = theater.player, h = p.getState()?.heroes?.[theater.follow];
  theaterUI.update({
    playing: p.isPlaying(), speed: p.getSpeed(), tick: p.getTick(), totalTicks: p.getTotalTicks(), tickRate: theater.replay.tickRate,
    cameraMode: theater.camera, followLabel: h ? `${TEAMS[h.team].name} ${heroDef(h).name}` : '',
    markers: theater.overview.markers, highlights: theater.highlights, finding: theater.finding, watching: theater.reel.watching(), stats: theater.overview.stats, rulesNote: theater.overview.rulesNote,
  });
}
/** A replay playing has the keys: space plays and pauses, the arrows step and skip, N and H go through the highlights, Escape closes, WASD flies the free camera. */
function theaterKey(e) {
  const p = theater.player, rate = theater.replay.tickRate;
  if (e.code === 'Escape') closeTheater();
  else if (e.code === 'Space') p.toggle();
  else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') theaterSeek(p.getTick() + (e.code === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 1 : 5 * rate));
  else if (e.code === 'KeyN') theater.reel.next();
  else if (e.code === 'KeyH') theater.reel.watch(!theater.reel.watching());
  else if (e.code === 'Period' || e.code === 'Comma') p.stepFrame(e.code === 'Period' ? 1 : -1);
  else return void keys.add(e.code);
  e.preventDefault();
  theaterView();
}

/** A controller in an open sheet: the D-pad walks its buttons and fields (left and right move a slider or a number, or change a list, and A goes on from it; up and down past the last one scroll), A presses, B closes it. */
function padMenu(gp) {
  if (gp.back || gp.cancel) return void back();
  const sheet = openSheet(), items = sheet ? sheetItems(sheet) : [];
  if (!items.length || !(gp.navX || gp.navY || gp.confirm)) return; // an idle pad must not pull focus out of a field being typed in
  const on = document.activeElement, at = items.indexOf(on), steps = on.type === 'range' || on.type === 'number';
  if (gp.navX && at >= 0 && steps) {
    on[gp.navX > 0 ? 'stepUp' : 'stepDown']();
    for (const type of ['input', 'change']) on.dispatchEvent(new Event(type, { bubbles: true }));
    return;
  }
  if (gp.navX && at >= 0 && on.tagName === 'SELECT') {
    let k = on.selectedIndex + gp.navX;
    while (on.options[k]?.disabled) k += gp.navX;
    if (!on.options[k]) return;
    on.selectedIndex = k;
    for (const type of ['input', 'change']) on.dispatchEvent(new Event(type, { bubbles: true }));
    return;
  }
  if (at >= 0) menuAt = at;
  else if (sheet !== menuSheet || on !== document.body) menuAt = -1; // a sheet just opened: start at its first button. Otherwise the button last pressed was redrawn: go on from its place
  menuSheet = sheet;
  if (gp.navX || gp.navY) {
    const parts = [sheet, sheet.firstElementChild], from = menuAt; // either may be the one that scrolls
    const scrolled = parts.reduce((sum, n) => sum + n.scrollTop, 0);
    menuAt = menuStep(items.map((n) => { // the corner stays on the screen, but counts as the top of the page: a walk up must not jump to it halfway
      const { left, top, width, height } = n.getBoundingClientRect();
      return { left, top: top - (sheet.contains(n) ? 0 : scrolled), width, height };
    }), menuAt, gp.navX, gp.navY);
    if (gp.navY && at >= 0 && menuAt === from) return void parts.forEach((n) => n.scrollBy(0, gp.navY * n.clientHeight / 2)); // no button that way: read on
  }
  if (gp.confirm && at >= 0) {
    if (!steps && on.tagName !== 'SELECT') return void on.click();
    menuAt++; // nothing to press, and left and right are its own: A goes on to what stands beside it
  }
  items[clamp(menuAt, 0, items.length - 1)].focus({ focusVisible: true }); // A with nothing in focus only shows where it is: the press may have been meant for the match
}

const roomUI = createRoomLobbyUI({
  container: $('roomLobby'),
  callbacks: {
    onListRooms: () => send({ t: 'listRooms' }),
    onCreateRoom: ({ name, passcode, public: listed, map }) => {
      askName();
      send({ t: 'createRoom', key, name, passcode: roomTried = passcode ?? '', public: listed, mutators: map ? { map } : undefined, playerName: playerName() });
    },
    onJoinRoom: (code, passcode) => {
      if (code !== 'MAIN') askName();
      send({ t: 'joinRoom', code, passcode: roomTried = passcode ?? '', key, playerName: playerName() });
    },
    onLeaveRoom: () => send({ t: 'leaveRoom' }),
    onKick: (target) => send(Number.isInteger(target) ? { t: 'kick', slot: target } : { t: 'kick', targetId: target?.targetId }), // a seated member by slot, one still choosing by the room's id for them
    onUpdateConfig: (patch) => send({ t: 'roomConfig', mutators: patch }), // only what changed: the server lays it over the room's set (so turning on Endless or changing the teams can clear a Citadel), cleans it and sends the room back
    onOpenLeaderboard: () => openLeaderboard(),
    onOpenTheater: () => openTheater(),
    onOpenScenarios: () => openScenarios(),
    onOpenBlueprints: () => toggleBlueprints(true),
    onStartDraft: () => send({ t: 'startDraft' }),
  },
});
const lbUI = createLeaderboardUI({
  container: $('lbBox'),
  callbacks: {
    onSelectBoard: (board) => send({ t: 'getLeaderboard', board, limit: 50 }),
    onRefresh: (board) => send({ t: 'getLeaderboard', board, limit: 50 }),
    onClose: () => { $('lbSheet').hidden = true; },
  },
});
const rosterUI = createRosterUI({
  container: $('roster'),
  art: { heroSprite: portrait },
  callbacks: {
    onSelectHero: (i, kind, aspect) => rosterPick(i, kind, aspect),
    onSelectSeat: (i) => { rosterSlot = i; renderSelect(); },
    onPlay: (i, kind, aspect) => joinSeat(i, { kind, aspect }),
  },
});
const bpUI = createBlueprintUI({
  container: $('bpBox'),
  store: blueprints,
  art: (c) => createArt(c.getContext('2d')),
  callbacks: {
    onCapture: (name) => (latest && slot >= 0 ? captureBlueprint(latest.structs, teamOf(slot), cellOf(me.x), cellOf(me.y), 6, { name }) : null), // our team's pieces round where we stand
    onStamp: (bp) => armStamp(bp),
    onClose: () => { $('bpSheet').hidden = true; },
  },
});
const killFeedUI = createKillFeedUI({ container: $('killFeed') });
const specUI = createSpectatorUI({
  container: $('spectatorBar'),
  callbacks: { onPrev: () => spectate(-1), onNext: () => spectate(1), onFreeCam: () => { watch = -1; }, onExit: () => leaveMatch() },
});
function rosterPick(i, kind, aspect) {
  heroChoices = { ...heroChoices, [i]: { kind, aspect } };
  // A room keeps the host's choices, and a member's for their own seat, for its next match. Anyone else (the open
  // match, or a guest not yet seated) keeps the pick here, so lobby messages that know nothing of it do not undo it, and the join carries it.
  if (room && (room.host || slot === i || lobby?.seat === i)) send({ t: 'selectHero', slot: i, kind, aspect });
  else myPicks = { ...myPicks, [i]: { kind, aspect } };
  renderSelect();
}

// The draft (draft-ui.js, over hero select while the room drafts) and the loadouts, whose one row moves between the two.
let draft = null; // the server's view of the draft running, or null
const loadouts = createLoadoutStore(localStorage);
const loadoutUI = createLoadoutUI({
  store: { ...loadouts, save(preset) {
    const res = loadouts.save(preset);
    if (res.ok) award(trophies.recordExternal('loadout_save'));
    return res;
  } },
  blueprints: () => blueprints.list(),
  current: () => {
    const pick = (draft && (draft.picks[draft.you] ?? draft.choice)) || choiceOf(rosterUI.slot);
    return { hero: pick.kind, aspect: pick.aspect, title: selectedTitle(trophies).id };
  },
  apply: applyLoadout,
});
$('loadoutBox').append(loadoutUI.root);
const draftSlot = document.createElement('div');
const draftUI = createDraftUI({
  container: $('draftBox'),
  portrait: (kind, team, aspect) => portrait(kind, team, 0, aspect),
  extra: draftSlot,
  callbacks: {
    onVote: (map) => send({ t: 'draft', action: 'vote', map }),
    onChoose: (kind, aspect) => send({ t: 'draft', action: 'choose', kind, aspect }),
    onLock: (kind, aspect) => send({ t: 'draft', action: 'lock', kind, aspect }),
    onLeave: () => send({ t: 'leaveRoom' }),
  },
});

function showDraft(view) {
  const opened = Boolean(view) !== Boolean(draft);
  draft = view;
  $('draftSheet').hidden = !view;
  if (opened) {
    (view ? draftSlot : $('loadoutBox')).append(loadoutUI.root);
    loadoutUI.render();
  }
  if (view) draftUI.update(view);
}

/** Why a hero cannot be had in the draft now, or ''. */
function draftRefusal(kind) {
  if (draft.bans.includes(kind)) return `${HEROES[kind].name} is banned.`;
  const taken = Object.entries(draft.picks).some(([i, p]) => Number(i) !== draft.you && teamOf(Number(i)) === teamOf(draft.you) && p.kind === kind);
  return taken ? `${HEROES[kind].name} is already taken.` : '';
}

/** Does what a loadout preset can do here, and returns a line for each part it could not. */
function applyLoadout(preset) {
  const { pick, blueprint, problems } = planLoadout(preset, { blueprints: blueprints.list(), refuse: (kind) => (draft?.you >= 0 ? draftRefusal(kind) : '') });
  if (pick && !draft) rosterPick(rosterUI.slot, pick.kind, pick.aspect);
  else if (pick) {
    if (draft.you < 0 || draft.picks[draft.you]) problems.push('Your hero is already settled.');
    else if (draft.turn?.ban && draft.turn.slot === draft.you) problems.push('It is your ban now: apply it again for your pick.');
    else send({ t: 'draft', action: 'choose', kind: pick.kind, aspect: pick.aspect });
  }
  if (blueprint) bpUI.select(blueprint.id);
  if (preset.title) {
    if (trophies.selectTitle(preset.title)) showTrophies();
    else problems.push('That title is not open here yet.');
  }
  return problems;
}

// The profile string carries the campaign's saves too: they go out beside the trophies, and are merged back in the same way.
const profile = {
  exportProfile: (extra = {}) => trophies.exportProfile({ ...extra, campaign: campaignStore.exportCampaignBlock(), loadouts: loadouts.list() }),
  importProfile(text) {
    const res = trophies.importProfile(text);
    if (res.earned) award(res.earned, false);
    if (res.campaign && campaignStore.importCampaignBlock(res.campaign)) {
      const more = trophies.recordExternal('campaign_progress', campaignStore.progress());
      award(more, false);
      res.unlocked = [...(res.unlocked ?? []), ...more]; // the merged save can open trophies of its own: the count says all that are new
      warTableUI.update({ refresh: true });
    }
    if (res.loadouts) {
      res.loadoutsAdded = loadouts.merge(res.loadouts);
      loadoutUI.render();
    }
    return res;
  },
};
const canvasArt = (c) => createArt(c.getContext('2d'));
const stageTimeline = createTimelineUI({ container: $('stageTimeline'), art: canvasArt, badge: milestoneBadge });
const missionTimeline = createTimelineUI({ container: $('missionTimeline'), art: canvasArt, badge: milestoneBadge });
const postUI = createPostMatchUI({
  container: $('postMatch'),
  art: canvasArt,
  badge: milestoneBadge,
  profileStore: profile,
  callbacks: {
    onExportReplay: () => { watching = null; send({ t: 'getReplay' }); },
    onWatchReplay: () => { watching = 'asked'; send({ t: 'getReplay' }); },
  },
});
createProfileTransferUI({ container: $('profileBox'), store: profile, onImported: () => showTrophies() });
// The campaign: the War Table (the saves, the island, the briefing), a mission's strip over the match, its debrief, and its cutscenes.
const makeCampaignArt = (c) => createCampaignArt(c.getContext('2d'));
const campaignRoom = () => (room?.campaign && room.maxPlayers > 1 ? room : null); // a crew's room has a code to share; a mission played alone shows none
const hosting = () => Boolean(room?.host);
const hasCrew = () => room?.members?.length > 1; // someone else is in the room, or may be back
const campaignAct = (action, call) => send({ t: 'campaignAction', action, ...(call && { call }) });
const warTableUI = createWarTableUI({
  container: $('campaignBox'),
  store: campaignStore,
  art: makeCampaignArt,
  callbacks: {
    onLaunch: (message) => { // the save's own startCampaign message: ours to sign and send
      const sent = ws.readyState === 1;
      roomTried = message.passcode;
      if (sent && slot >= 0) campSave = { room: room.code, ...campaignStore.place() }; // from the debrief: the same room's next mission, and maybe another save
      if (sent && message.maxPlayers > 1) askName();
      if (sent) send({ ...message, key, playerName: playerName() });
      warTableUI.update(sent ? { status: 'Starting the mission…', kind: 'good' } : { status: 'No line to the server yet. Try again in a moment.', kind: 'bad' });
    },
    onFilm: (id) => playCampaignFilm(id),
    onClose: () => { $('campaignHub').hidden = true; },
    onCreate: () => { if (campOutcome && campSave && !campSave.born) startSave(); }, // from the debrief of a mission played with no save: it counts for this one
  },
});
const campaignHudUI = createCampaignHudUI({
  container: $('campaignHud'),
  callbacks: {
    onAction: (action, call) => {
      if (action === 'triggerHorn') hornAsked = call; // sounded when the server says it was blown
      campaignAct(action, call);
    },
    onSave: startSave,
  },
});
const debriefUI = createDebriefUI({
  unlocks: missionUnlocks,
  charts: $('missionTimeline'),
  container: $('debriefBox'),
  store: campaignStore, // the host's save: after chapter 16 the debrief asks it for a doctrine
  callbacks: {
    onAction: (action) => { // the host's: the next mission, or the checkpoint again
      // The next mission starts from our save as it stands now, with what this one earned; the server's own requestNext repeats the old launch.
      const launch = action === 'requestNext' && room?.campaign ? campaignStore.launch(nextMissionId(campOutcome?.missionId), { maxPlayers: room.maxPlayers }) : null; // as many seats as the room has
      if (launch && ws.readyState === 1) campSave = { room: room.code, ...campaignStore.place() };
      if (launch) send({ ...launch, key, playerName: playerName() });
      else campaignAct(action); // no save here, or the mission is not open in it
    },
    onExportReplay: () => send({ t: 'getReplay' }),
    onSave: startSave,
    onTable: () => openCampaign(), // with friends in the room the War Table opens over the debrief, and the next mission takes them along
    onLeave: () => { hubNext = !hasCrew(); send({ t: 'leaveRoom' }); }, // alone: out of the mission's room, then the War Table
  },
});
const cutsceneUI = createCutscenePlayer({ container: document.body, callbacks: { onSkip: () => campaignAct('skipCutscene') } });
/** A mission's end, into the save it was started from and onto the debrief. */
function keepOutcome(m) {
  const gains = campaignStore.recordResult(m, campSave ?? undefined);
  if (gains) award(trophies.recordExternal('campaign_progress', campaignStore.progress()));
  showDebrief(m, gains);
}
/** For a friend who came to a mission with no save: one begun here, and the mission counts for it, won already or not. */
function startSave() {
  if (!campaignStore.active()) campaignStore.create(campaignStore.activeIndex, { name: playerName() });
  campSave = { room: room.code, ...campaignStore.place() };
  badge(campSave.born ? 'Save started: what you earn is kept' : 'That save could not be started');
  if (campOutcome) keepOutcome(campOutcome);
}
/** The debrief over a finished mission: what campaignOutcome said and what it added to the save; null takes it away. */
function showDebrief(outcome, gains = null) {
  campOutcome = outcome;
  campGains = outcome ? gains : null;
  debriefUI.update(campOutcome, campGains, { isHost: hosting(), crew: hasCrew(), doctrine: latest?.campaign?.doctrine });
  $('campaignDebrief').hidden = !campOutcome;
}
/** Every mission pack, loaded once: before the War Table opens, and before a mission is replayed. */
const campaignPacks = () => (packs ??= loadMissionPacks().catch(() => null));
/** The Campaign button: the War Table. */
async function openCampaign() {
  hubNext = false;
  await campaignPacks();
  if (slot >= 0 && !campOutcome) return; // seated while the packs came
  for (const id of SHEETS) $(id).hidden = true;
  $('settings').hidden = true;
  warTableUI.update({ refresh: true, room: campaignRoom(), guest: !hosting(), now: performance.now(), baseUrl: location.href, status: '' });
  $('campaignHub').hidden = false;
  sound.play('Click', 0.6);
}
$('campaignBtn').onclick = () => openCampaign();
// The Expedition: the sheet that starts a run, and the one between its stages (a Waystation, or the run's score).
const weekBoard = () => `expedition:${isoWeek(Date.now())}`;
const expeditionUI = createExpeditionSheet({
  container: $('expeditionBox'),
  art: { portrait },
  callbacks: {
    onLaunch: (run) => {
      if (ws.readyState !== 1) return expeditionUI.status('No line to the server yet. Try again in a moment.');
      roomTried = run.passcode;
      if (run.maxPlayers > 1) askName();
      send({ t: 'startExpedition', key, playerName: playerName(), ...run, ...choiceOf(run.slot) });
    },
    onClose: () => { $('expeditionSheet').hidden = true; },
  },
});
const expeditionCampUI = createExpeditionCamp({
  container: $('expeditionCampBox'),
  unlocks: stageUnlocks,
  art: { portrait, relicBadge },
  callbacks: {
    onAction: (action) => send({ t: 'expeditionAction', action }),
    onNewRun: () => send({ t: 'rematchVote' }),
    onLeave: leaveMatch,
    onKick: (i) => send({ t: 'kick', slot: i }),
  },
});
setInterval(() => expeditionCampUI.tick(), 500);
/** The Waystation or the run's end, while the run of the room we are seated in stands between two matches. */
function showCamp() {
  const run = lobby?.expedition, on = Boolean(run && slot >= 0 && run.status !== 'stage');
  $('expeditionCamp').hidden = !on;
  if (!on) return;
  const names = run.kit.map((_, i) => (i === slot ? 'You' : lobby.humans[i] ? room?.seats?.find((seat) => seat.slot === i)?.playerName || 'Player' : run.away?.includes(i) ? 'Away' : ''));
  expeditionCampUI.update(run, { slot, host: hosting(), names, invite: room?.maxPlayers > 1 ? room.code : '', baseUrl: location.href, rematch: room?.rematch });
}
function openExpedition() {
  for (const id of SHEETS) $(id).hidden = true;
  expeditionUI.update({ week: isoWeek(Date.now()), slot: rosterSlot < TEAM_SIZE ? rosterSlot : 0, choices: Array.from({ length: TEAM_SIZE }, (_, i) => choiceOf(i)) });
  send({ t: 'getLeaderboard', board: weekBoard(), limit: 10 });
  $('expeditionSheet').hidden = false;
}
$('expeditionBtn').onclick = openExpedition;
$('tutorialBtn').onclick = () => startScenario('tutorial');
const theaterUI = createReplayTheaterUI({
  container: $('theaterBox'),
  callbacks: {
    onPlayPause: (play) => theater && (play ? theater.player.play() : theater.player.pause()),
    onSeek: (tick) => theaterSeek(tick),
    onNextHighlight: () => theater?.reel.next(),
    onWatchHighlights: (on) => theater?.reel.watch(on),
    onStepFrame: (d) => theater?.player.stepFrame(d),
    onSetSpeed: (v) => theater?.player.setSpeed(v),
    onSetCamera: (mode) => theater && (theater.camera = mode),
    onFollowDelta: (d) => {
      const n = theater?.player.getState()?.heroes?.length ?? 0;
      if (n) followHero((theater.follow + d + n) % n);
    },
    onClose: () => closeTheater(),
    onImportReplay: (replay) => {
      const r = replays.save(replay);
      theaterUI.renderLibrary(replays.list());
      // A whole match is often more than the browser's storage takes: it is played all the same, and not kept.
      if (r.error === 'too_large' || r.error === 'storage_full') {
        badge('Too big to keep in the library, so it plays from the file', 5000);
        openReplay(null, replay);
      } else if (r.ok) openReplay(r.id); // kept, and shown at once like the big one
      else theaterUI.showImportError(r.error);
    },
    onExportReplay: (id) => {
      const replay = id ? replays.get(id) : theater?.replay;
      if (replay) download(replayDownload(replay, replays.list().find((r) => r.id === id)?.name ?? 'replay'));
    },
    onOpenReplay: (id) => openReplay(id),
    onRenameReplay: (id, name) => { replays.rename(id, name); theaterUI.renderLibrary(replays.list()); },
    onDeleteReplay: (id) => { replays.remove(id); theaterUI.renderLibrary(replays.list()); },
  },
});
const tutorialUI = createTutorialUI({
  container: $('tutorialPanel'),
  callbacks: { onSkip: () => send({ t: 'leaveRoom' }), onRestart: () => startScenario('tutorial'), onClose: () => { tutorialShut = true; } }, // the 100 ms clock keeps it hidden until the next scenario
});
const tutorialNext = Object.assign(el('button', 'primary', 'Open Scenarios'), { title: 'Leaves this match' }); // the finished panel says to try a challenge
tutorialNext.hidden = true;
tutorialNext.onclick = () => { send({ t: 'leaveRoom' }); openScenarios(); };
tutorialUI.root.append(tutorialNext);
const scenarioUI = createScenariosUI({
  container: $('scenarioBox'),
  store: scenarioStore,
  callbacks: {
    onLaunchTutorial: () => startScenario('tutorial'),
    onLaunchSandbox: ({ map, hero }) => startScenario('sandbox', { map, heroChoices: { 0: { kind: hero, aspect: 0 } } }),
    onLaunch: (id) => startScenario(id),
    onClose: () => { $('scenarioSheet').hidden = true; },
  },
});
const forgeUI = createForgeUI({
  container: scenarioUI.forgeBox,
  store: forgeStore,
  callbacks: { onPlay: (code, pick) => startScenario('forge', { code, ...(pick && { pick }) }) },
});
const sharedChallenge = new URLSearchParams(location.search).get('challenge'); // a shared link: its challenge, ready to play
if (sharedChallenge) {
  openScenarios();
  scenarioUI.showTab('forge');
  forgeUI.load(sharedChallenge);
}
const sandboxUI = createSandboxUI({
  container: $('sandboxDrawer'),
  callbacks: {
    onCommand: (cmd) => send({ t: 'sandboxCmd', cmd }),
    onResetArena: () => { // the same map and the same hero again
      const h = latest?.heroes[slot];
      startScenario('sandbox', { map: latest?.map, ...(h && { heroChoices: { 0: { kind: h.kind, aspect: h.aspect ?? 0 } } }) });
    },
    onExit: () => send({ t: 'leaveRoom' }),
  },
});
$('openBlueprints').onclick = () => { $('settings').hidden = true; toggleBlueprints(true); };
$('openTheater').onclick = () => openTheater();
$('openScenarios').onclick = () => openScenarios();
$('openLeaderboard').onclick = () => openLeaderboard();
$('mapPick').replaceChildren(new Option('Random', ''), ...MAP_IDS.map((id) => new Option(MAPS[id].name, id)));
$('playerName').value = localStorage?.getItem('emberhold-name') ?? '';
$('playerName').onchange = () => { try { localStorage.setItem('emberhold-name', playerName()); } catch { /* not remembered */ } };
setInterval(sendInput, 33);

// ---------------------------------------------------------------- camera and prediction

const toWorld = (px, py) => ({ x: cam.x + (px - innerWidth / 2) / cam.scale, y: cam.y + (py - innerHeight / 2) / cam.scale });

/** s: the state being drawn, where anything the camera follows is found. */
function follow(dt, s) {
  const h = slot >= 0 ? latest.heroes[slot] : null;
  const [mx, my] = moveVec();
  if (h && h.alive) {
    watch = -1;
    if (!me.known) me.place(h);
    else {
      // Walk by the sim's own rule, so rival Walls stop the prediction just as they stop the server.
      // A Sprint we have just asked for is run at once, for the second it takes the server to say so (or not).
      const sprint = h.sprint > 0 ? h.sprint : fresh(sprintAt) ? Math.max(0, SPRINT.dur - (performance.now() - sprintAt) / 1000) : 0;
      const v = h.stun > 0 || h.root > 0 ? 0 : heroSpeed({ ...h, x: me.x, y: me.y, sprint }, latest, mx, my) * dt; // from where we predict ourselves, as Triage asks which way we walk; a Bramble's root holds us as the sim does
      me.team = h.team;
      me.kind = h.kind; // a Kestrel keeps its footing on ice
      if (!(h.stun > 0 || h.root > 0)) moveHero(latest, me, mx * v, my * v, dt); // with the frame's dt, so Glacier ice carries the same drift at any refresh rate
      me.settle(dt);
    }
    cam.x = me.x;
    cam.y = me.y;
  } else {
    me.known = false;
    if (!h || h.out) {
      // Spectating: the camera follows what spectate() chose until WASD takes it back, or that team falls too.
      const o = watch < 0 || mx || my ? null : watch >= 100 ? s.teams[watch - 100].alive && s.teams[watch - 100].ember : !s.heroes[watch].out && s.heroes[watch];
      if (!o) watch = -1;
      cam.x = o ? o.x : cam.x + mx * 900 * dt;
      cam.y = o ? o.y : cam.y + my * 900 * dt;
    }
  }
  cam.scale = zoom * PX;
  const hw = innerWidth / 2 / cam.scale, hh = innerHeight / 2 / cam.scale;
  cam.x = clamp(cam.x, Math.min(hw, WORLD.w / 2), Math.max(WORLD.w - hw, WORLD.w / 2));
  cam.y = clamp(cam.y, Math.min(hh, WORLD.h / 2), Math.max(WORLD.h - hh, WORLD.h / 2));
  if (pad && !touch.used) {
    // A controller in use: its right stick aims; with that at rest the hero faces the way it walks. The cursor is the
    // point 100 units ahead of the hero, which is where the crosshair is drawn and the cell a build order takes.
    if (pad.aim !== null) me.aim = pad.aim;
    else if (mx || my) me.aim = Math.atan2(my, mx);
    mouse.wx = me.x + Math.cos(me.aim) * 100;
    mouse.wy = me.y + Math.sin(me.aim) * 100;
    return;
  }
  const w = toWorld(mouse.x, mouse.y);
  mouse.wx = w.x;
  mouse.wy = w.y;
  if (!touch.used) me.aim = Math.atan2(mouse.wy - me.y, mouse.wx - me.x); // on touch, sendInput aims
}

// ---------------------------------------------------------------- drawing

function fit() {
  // A whole number of screen pixels to each art pixel, so the art stays crisp.
  // On a phone that means whole device pixels: its CSS pixels are several device pixels wide.
  // All three presets snap to whole device pixels per art pixel so scrolling never shimmers or judders.
  const dpr = devicePixelRatio || 1, mode = fovMode();
  const basePx = Math.max(1, Math.ceil(Math.max((innerWidth * dpr) / VIEW.w, (innerHeight * dpr) / VIEW.h)));
  const px = mode.id === 'medium' ? basePx
    : mode.id === 'low' ? Math.max(basePx + 1, Math.round(basePx / mode.scale))
    : Math.max(1, Math.min(basePx - 1, Math.round(basePx / mode.scale)));
  zoom = px / dpr;
  const w = Math.ceil(innerWidth / zoom), h = Math.ceil(innerHeight / zoom);
  canvas.style.width = `${w * zoom}px`; // first: another window size or browser zoom can have as many art pixels
  canvas.style.height = `${h * zoom}px`;
  if (canvas.width === w && canvas.height === h) return;
  canvas.width = shadeCanvas.width = w;
  canvas.height = shadeCanvas.height = h;
}

/** Each match wears the mood its seed picked (s.mood); the HUD panels take its colours too. */
function wear(k) {
  if (k === mood) return;
  mood = k;
  for (const v of ['panel', 'panel2', 'edge']) document.documentElement.style.setProperty(`--${v}`, MOODS[k][v]);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', MOODS[k].panel);
}

/** The Embers still burning: one on each living team's Hearthstone, or the one in the Cradle, each with its colour. */
const burning = (s) => (s.march ? [[s.march, '#ff9a3a']] : s.teams.flatMap((T, k) => (T.alive ? [[T.ember, TEAMS[k].color]] : [])));

/** Night: darken the screen, with pools of light round Embers, heroes, Turrets and shots. */
function nightfall(s, X, Y, shots) {
  dark += ((s.phase === 'night' ? 1 : 0) - dark) * 0.04;
  if (dark < 0.02) return;
  shade.globalCompositeOperation = 'source-over';
  shade.clearRect(0, 0, shadeCanvas.width, shadeCanvas.height);
  shade.fillStyle = `rgba(${MOODS[mood].night},${0.76 * dark})`;
  shade.fillRect(0, 0, shadeCanvas.width, shadeCanvas.height);
  shade.globalCompositeOperation = 'destination-out';
  const light = (x, y, r) => {
    if (x < -r || y < -r || x > shadeCanvas.width + r || y > shadeCanvas.height + r) return;
    shade.drawImage(lightMask, x - r, y - r, r * 2, r * 2);
  };
  for (const [E] of burning(s)) light(X(E.x), Y(E.y) - 6, 230);
  for (const h of s.heroes) if (h.alive) h.i === slot && me.known ? light(X(me.x), Y(me.y) - 6, 150) : light(X(h.x), Y(h.y) - 6, 95);
  for (const st of s.structs) if (st.type === 'turret' || st.type === 'shield' || st.type === 'frost' || st.type === 'arc_beacon' || st.type === 'press') light(X(st.x), Y(st.y), 65);
    else if (st.type === 'lamp') light(X(st.x), Y(st.y), st.wait > 0 ? 65 : 130 + doctrineEffect(s, st.team, 'lampReach') * PX);
  for (const sh of shots) light(X(sh.x), Y(sh.y), 16);
  ctx.drawImage(shadeCanvas, 0, 0);
}

/** Build mode: the cell under the cursor, green if it can be built on, and the build range. */
function drawGhost(X, Y, now) {
  const h = latest.heroes[slot];
  if (!h.alive) return;
  const cx = cellOf(mouse.wx), cy = cellOf(mouse.wy), x = X(cx * CELL), y = Y(cy * CELL);
  ghostWhy = mayBuild(buildType, cx, cy);
  const up = structAt(latest, cx, cy), col = ghostWhy ? ALARM : up ? GOLD : '#7dffa8'; // gold: this press would upgrade what stands here
  // With nothing against it (so it is ours, finished and this piece), a second-tier structure here would go to the third.
  const third = !ghostWhy && up?.tier === 2 && up.team === h.team && up.type === buildType && !(up.ttl > 0) && !(up.wait > 0);
  ctx.globalAlpha = 0.3;
  art.S.R(x, y, TILE, TILE, col);
  ctx.globalAlpha = 1;
  art.S.R(x, y, TILE, 1, col); art.S.R(x, y + TILE - 1, TILE, 1, col); art.S.R(x, y, 1, TILE, col); art.S.R(x + TILE - 1, y, 1, TILE, col);
  if (third) art.tier3(x, y, now); // the red brackets it would wear, on a gold cell: not the plain red of a cell that cannot be built on
  if (!prefs.rings) return;
  art.ring(X(me.x), Y(me.y), BUILD_RANGE * PX, 'rgba(255,255,255,0.4)', { gap: 5 });
  for (const [o, r] of buildSpots(latest)) art.ring(X(o.x), Y(o.y), r * PX, 'rgba(255,213,122,0.45)', { gap: 5 }); // and round each of our Lamps and open Anchors, from anywhere
  if (latest.march) art.ring(X(latest.march.x), Y(latest.march.y), MARCH.clear * PX, 'rgba(255,93,93,0.5)', { gap: 3 }); // no building against the Cradle
  latest.teams.forEach((T, k) => T.alive && k !== h.team && art.ring(X(T.ember.x), Y(T.ember.y), NO_BUILD_NEAR_RIVAL * PX, 'rgba(255,93,93,0.5)', { gap: 5 })); // no building inside a rival's ring
  const far = buildType === 'turret' && up?.type === 'turret' && (third || up.tier === 3) ? 40 : 0; // a third-tier Turret reaches 40 further
  const lamp = buildType === 'lamp' && STRUCTS.lamp;
  if (lamp) art.ring(x + TILE / 2, y + TILE / 2, lampBuildRadius(latest, h.team) * PX, 'rgba(255,213,122,0.7)', { gap: 3 }); // what we could build round it, inside what it would show us
  const reach = (lamp ? lamp.revealRadius + doctrineEffect(latest, h.team, 'lampReach') : STRUCTS[buildType].range ?? STRUCTS[buildType].radius) + far; // a Turret's or an Arc Beacon's reach, a Shield Generator's field, what a Press mends
  if (reach) art.ring(x + TILE / 2, y + TILE / 2, reach * PX, 'rgba(125,255,168,0.6)', { gap: 3 });
}

/** The match's map as maps.js lays it out (never in the snapshot): generated once for each map and seed. */
let mapMemo = null;
function mapOf(s) {
  if (!s?.map) return null;
  const k = `${s.map}:${s.mapSeed}`;
  if (mapMemo?.k !== k) mapMemo = { k, map: generateMap(s.map, s.mapSeed) };
  return mapMemo.map;
}
/** A predicted shot has hit unit id: shotHit passes it by from now on (sh.hits, sh.hitId), as the sim's own shots do. */
const mark = (sh, id) => { (sh.hits ??= []).push(id); sh.hitId = id; };
/** The nearest hostile unit within range of `from` that the shot has not hit: where a bouncing shot turns (the sim's nextBounce, sight aside). */
function nextFoe(s, from, team, range, hits) {
  let best = null, d = range * range;
  const near = (o, key) => {
    const k = dist2(o.x, o.y, from.x, from.y);
    if (k <= d && !hits.includes(key)) [best, d] = [o, k];
  };
  for (const e of s.enemies) if (!e.dead) near(e, e.id);
  if (s.pvp !== false) for (const o of s.heroes) if (o.alive && o.team !== team) near(o, -1 - o.i);
  return best;
}
const FLAT_STRUCTS = new Set(['spikes', 'jumppad']); // pieces drawn on the ground pass, under whoever stands on them
/** The adjacency synergies between finished structures, as [a, b, kind]: worked out again only when the structures change. */
let linkMemo = { key: '', list: [], byId: {} };
function links(s) {
  const k = `${s.mapSeed}:${s.sv}:${s.structs.length}`;
  if (linkMemo.key !== k) {
    const byId = new Map(s.structs.map((st) => [st.id, st]));
    const all = computeAdjacencies(s.structs);
    linkMemo = { key: k, byId: all.byId, list: all.links.map((l) => [byId.get(l.a), byId.get(l.b), l.kind]).filter(([a, b]) => a && b) };
  }
  return linkMemo;
}

/** Where a panel of the page stands over the canvas, in art pixels: from the top of a to the foot of its part b. */
function panelBox(a, b = a) {
  const { left, right, top } = a.getBoundingClientRect(), { bottom } = b.getBoundingClientRect();
  return { left: left / zoom, right: right / zoom, top: top / zoom, bottom: bottom / zoom };
}

function draw(s, now) {
  const W = canvas.width, H = canvas.height;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#10131f';
  ctx.fillRect(0, 0, W, H);
  if (!s) return;
  wear(s.mood);
  // The camera moves a whole art pixel at a time, so nothing shimmers as it scrolls.
  const jolt = () => Math.round((Math.random() * 2 - 1) * shake);
  const ox = Math.round(cam.x * PX) - Math.floor(W / 2) + jolt(), oy = Math.round(cam.y * PX) - Math.floor(H / 2) + jolt();
  const X = (v) => Math.round(v * PX) - ox, Y = (v) => Math.round(v * PX) - oy;
  const inView = (o, pad = 40) => { const x = X(o.x), y = Y(o.y); return x > -pad && y > -pad && x < W + pad && y < H + pad; };
  const terrainMap = mapOf(s), see = sightOf(latest); // what our side can see (by the newest snapshot: the drawn one is a blend made each frame)
  ctx.drawImage(ground(mood, terrainMap), -ox, -oy); // the map's terrain, painted once over the mood's ground and kept
  ctx.save();
  ctx.translate(-ox, -oy); // what moves on the Thaw's ground: water, belts, warmth
  if (s.map === 'marches' && s.tideLevel > 0) art.tideOverlay(terrainMap, s.tideLevel, now);
  if (s.map === 'barge') art.conveyorOverlay(terrainMap, now);
  if (s.map === 'hearthvein') art.crystalOverlay(terrainMap, now);
  ctx.restore();
  for (const gr of terrainMap?.groves ?? []) { // the Spire's groves: ringed in the colour of the team alone in one (it heals them), red while contested
    if (!inView(gr, 140)) continue;
    const g = groveStatus(gr, s.heroes);
    art.grove(gr, X(gr.x), Y(gr.y), now, g.owner !== null ? TEAMS[g.owner].color : g.contested ? ALARM : undefined);
  }
  for (const hz of s.hazards ?? []) if (inView(hz, 140)) art.hazard(hz, X(hz.x), Y(hz.y), now); // a Caldera vent about to blow, or blowing: flat
  for (const z of s.zones ?? []) if (inView(z, 240)) art.zone(shaped(z, s), X(z.x), Y(z.y), now); // fire walls, mines, domes, shells and strikes: flat too

  // Everything that stands on the ground, drawn back to front so nearer things overlap farther ones.
  const standing = [];
  const stand = (y, paint) => standing.push([y, paint]);
  if (s.core && inView(s.core, 140)) { // gold while it is nobody's or tied, else the colour of the team whose progress is in it
    const c = s.core, { teams, lead } = coreContestants(s); // the sim's own test of who is in the ring
    const col = c.team >= 0 && (teams < 2 || lead >= 0) ? TEAMS[c.team].color : GOLD;
    art.coreRing(X(c.x), Y(c.y), c.prog / CORE_DEF.captureTime, col, now); // flat on the ground: under everything
    stand(c.y, () => art.core(X(c.x), Y(c.y), col, now));
  }
  if (s.shrine && inView(s.shrine, 100)) { // its own colour (a Blood Altar's is red, a Cursed Forge's gold) until a team is making the offering
    const sh = s.shrine, col = sh.team >= 0 ? TEAMS[sh.team].color : sh.kind === 'blood_altar' ? ALARM : GOLD;
    art.shrineRing(X(sh.x), Y(sh.y), sh.prog / SHRINE_DEF.channelTime, col, now); // flat on the ground, as the Core's ring is
    stand(sh.y, () => art.shrine(sh, X(sh.x), Y(sh.y), col, now));
  }
  if (s.march) {
    const M = s.march;
    s.teams.forEach((T, k) => {
      if (!T.alive) return;
      art.marchTrack(k, M.leg === k ? M.along : 0, X, Y, W, H, now);
      const len = Math.hypot(TEAMS[k].x - ARENA.x, TEAMS[k].y - ARENA.y), px = (ARENA.y - TEAMS[k].y) / len, py = (TEAMS[k].x - ARENA.x) / len;
      for (const a of MARCH.anchors) {
        const p = trackPoint(k, a);
        if (inView(p, 140)) stand(p.y, () => art.marchAnchor(k, X(p.x), Y(p.y), px, py, M.leg === k && a <= M.along, now));
      }
    });
    if (inView(M, 140)) {
      art.marchRing(M, X(M.x), Y(M.y), now); // flat, as the Core's ring is
      const haulers = M.haul < 0 ? [] : s.heroes.filter((h) => h.alive && h.team === M.haul && dist2(h.x, h.y, M.x, M.y) <= MARCH.ring ** 2).map((h) => (h.i === slot && me.known ? me : h));
      stand(M.y + 8, () => art.marchCradle(M, X(M.x), Y(M.y), haulers.map((h) => ({ x: X(h.x), y: Y(h.y) })), now));
    }
  }
  builder.shown(s.structs);
  remover.shown(s.structs);
  const paintStruct = (st) => {
    if (!inView(st)) return;
    const x = X(st.cx * CELL), y = Y(st.cy * CELL), flat = FLAT_STRUCTS.has(st.type);
    if (flat) art[st.type](st, x, y, now); // flat on the ground (Spikes, a Jump Pad): under everything, the heroes standing on it included
    else stand(st.y + CELL / 2, () => art[st.type](st, x, y, now)); // with the clock, for the pieces that move (a Relay's spin, a Mortar's recoil)
    if (st.tier === 3) stand(st.y + CELL / 2 + 0.1, () => art.tier3(x, y, now)); // over its own structure, under whatever stands in front
    else if (st.tier === 2) stand(st.y + CELL / 2 + 0.1, () => art.tier2(x, y));
    if (st.temper > 0) { // a Reforge's temper: over the piece and its tier corners
      if (flat) art.tempered(x, y, now);
      else stand(st.y + CELL / 2 + 0.15, () => art.tempered(x, y, now));
    }
    if (st.type === 'shield' && !(st.wait > 0)) art.field(st, x, y, now); // flat too, so it never tints whoever stands behind it
    if (st.type === 'frost' && !(st.wait > 0)) art.frostField(st, x, y, now); // and a Frost Pylon's, as flat
    if (s.teams[st.team].overclock > 0 && (!UNDRIVEN.has(st.type) || bargeBoost(s, st) > 1) && !(st.wait > 0)) {
      const oc = () => art.ring(x + TILE / 2, y + TILE / 2, 13, GOLD, { gap: 3, a0: now / 120 });
      if (flat) oc();
      else stand(st.y + CELL / 2 + 0.2, oc);
    }
    if (s.teams[st.team].aegis > 0) {
      const ag = () => art.ring(x + TILE / 2, y + TILE / 2, 14, '#bfe9ff', { gap: 2, a0: -now / 220 });
      if (flat) ag();
      else stand(st.y + CELL / 2 + 0.25, ag);
    }
  };
  const drawn = builder.overlay(s.structs).filter((st) => !remover.hides(st)); // with what we have ordered built, and without what we have ordered removed, until the server's word
  for (const st of drawn) paintStruct(st);
  for (const [a, b, kind] of links(s).list) if (inView(a, 60) || inView(b, 60)) art.conduit(X(a.cx * CELL) + TILE / 2, Y(a.cy * CELL) + TILE / 2, X(b.cx * CELL) + TILE / 2, Y(b.cy * CELL) + TILE / 2, kind, now); // adjacency synergies
  if (s.convoy && inView(s.convoy, 80)) stand(s.convoy.y, () => art.convoy(s.convoy, X(s.convoy.x), Y(s.convoy.y), now));
  for (const p of s.pickups) if (inView(p)) stand(p.y, () => art.pickup(p, X(p.x), Y(p.y), now));
  for (const p of s.lore ?? []) if (inView(p)) stand(p.y, () => art.lore(p, X(p.x), Y(p.y), now));
  let scavengers = null;
  for (const h of s.heroes) if (h.alive && h.scav > 0) (scavengers ??= new Map()).set(h.scavId, h);
  for (const w of s.wrecks) {
    if (!inView(w)) continue;
    // A Scrap drop new to us comes down out of the sky: 60 art pixels in 300 ms, faster as it falls. Only its picture: it can be scavenged where it lands at once.
    const fall = w.drop && dropBorn.has(w.id) ? Math.round(60 * (1 - clamp((now - dropBorn.get(w.id)) / 300, 0, 1) ** 2)) : 0;
    stand(w.y, () => art.wreck(X(w.x), Y(w.y) - fall, Boolean(w.drop), now));
    const picker = scavengers?.get(w.id);
    if (picker) stand(w.y + 1, () => art.ring(X(w.x), Y(w.y), 17, TEAMS[picker.team].color, { turn: picker.scav / SCAV_TIME, a0: -Math.PI / 2, thick: 2 }));
  }
  s.teams.forEach((T, k) => inView(T.ember, 120) && stand(T.ember.y + 12, () => art.ember(k, X(T.ember.x), Y(T.ember.y), T.ember.hp / T.ember.max, T.alive && !s.march, now))); // a March's Hearthstones are cold until the Ember comes home
  for (const e of s.enemies) {
    if (see && !see.enemy(e.id)) continue; // hidden in Phantom Fog: neither the enemy nor its telegraph shows
    // A boss about to strike (a Colossus's slam in red, a Matriarch's brood in green, a Sovereign's step in violet): the
    // ground the blow will reach fills with its colour over the last 1.1 s, flat under everything.
    const wind = WINDUP[e.type], left = wind && windLeft(e);
    if (left !== undefined && left <= 1.1 && wind[1] > 0) { // a Leviathan's turrets have no wind-up to show; a Void Weaver's beam draws its own
      const dest = e.type === 'sovereign' ? sovereignStep(s, e) : e;
      if (inView(dest, 160) || inView(e, 160)) {
        art.telegraph(X(dest.x), Y(dest.y), wind[1] * PX, 1 - left / 1.1, wind[2], now);
        if (e.type === 'sovereign') art.ring(X(e.x), Y(e.y), ENEMIES.sovereign.r * PX, wind[2], { gap: 3, a0: now / 120 });
      }
    }
    if (inView(e)) stand(e.y, () => art.enemy(e, X(e.x), Y(e.y) + ENEMIES[e.type].r * PX * 0.6, now, enemyShieldMax(s, e), { flash: now < (hitFlash.get(e.id) ?? 0) }));
  }
  for (const h of s.heroes) {
    if (!h.alive || (see && !see.hero(h.i))) continue; // a rival in brush, behind a pillar or in the Fog, out of our side's sight
    const mine = h.i === slot && me.known, p = mine ? me : h, aim = mine ? me.aim : h.aim;
    // A hero is mid-stride for a moment after it last moved, and that step is the way it is running.
    const was = strides.get(h.i);
    if (!was || Math.hypot(p.x - was.x, p.y - was.y) > 0.4) strides.set(h.i, { x: p.x, y: p.y, until: was ? now + 140 : 0, dir: was ? Math.atan2(p.y - was.y, p.x - was.x) : aim });
    const [mx, my] = mine ? moveVec() : [0, 0], dir = mx || my ? Math.atan2(my, mx) : mine ? aim : strides.get(h.i).dir; // our own by the keys held: it does not waver as the prediction settles
    if (inView(p)) stand(p.y, () => art.hero(h, X(p.x), Y(p.y) + 7, aim, { walking: now < strides.get(h.i).until, mine, t: now, aegis: s.teams[h.team].aegis > 0, flash: now < (hitFlash.get(`h${h.i}`) ?? 0), sprint: mine && fresh(sprintAt), coreBuff: s.teams[h.team].coreBuff > 0, unity: s.teams[h.team].unity > 0, goldrush: s.teams[h.team].goldrush > 0, tempo: h.tempo > 0, haste: h.haste > 0, dir }));
  }
  standing.sort((a, b) => a[0] - b[0]).forEach(([, paint]) => paint());

  for (const [E, col] of burning(s)) if (inView(E, 160)) art.glow(X(E.x), Y(E.y) - 8, 90 + 60 * dark, col, 0.2);
  const localShots = slot >= 0 && hasRelic(s.heroes[slot], 'pierce') ? gun.shots.map((sh) => (sh.pierced ? sh : { ...sh, pierce: 1 })) : gun.shots;
  const shots = [...s.shots.filter((sh) => !gun.hides(sh.id)), ...localShots]; // our own are drawn where we predict them, not where the server last saw them
  nightfall(s, X, Y, shots);
  if (dark > 0.3) for (const e of s.enemies) if (inView(e) && (!see || see.enemy(e.id))) art.eyes(e, X(e.x), Y(e.y) + ENEMIES[e.type].r * PX * 0.6); // a wave is seen coming
  for (const sh of shots) if (inView(sh)) art.shot(sh, X(sh.x), Y(sh.y));
  for (let k = muzzles.length - 1; k >= 0; k--) { // a flash at each gun that has just fired: a hero's at its gun's mouth, wherever the hero now is
    const m = muzzles[k], o = m.slot >= 0 ? s.heroes[m.slot] : null, p = o && m.slot === slot && me.known ? me : o;
    if (now >= m.until || (o && !o.alive)) { muzzles.splice(k, 1); continue; }
    const len = !o ? 0 : o.kind === 'prism' ? 17 : o.kind === 'dart' ? 15 : o.kind === 'anvil' ? 10 : 9; // the length art.js draws that hero's gun
    const x = p ? X(p.x) + Math.cos(m.aim) * len : X(m.x), y = p ? Y(p.y) - 4 + Math.sin(m.aim) * len : Y(m.y);
    if (x > -20 && y > -20 && x < W + 20 && y < H + 20) art.muzzle(x, y, m.aim, undefined, now);
  }
  for (const f of s.fx) if (!spells.hides(f.id) && inView(f, Math.max(200, f.r * PX))) art.fx(shaped(f, s), X(f.x), Y(f.y), f.r * PX);
  for (const f of spells.list()) if (inView(f, Math.max(200, f.r * PX))) art.fx(shaped(f, s), X(f.x), Y(f.y), f.r * PX);
  for (const p of sparks) if (inView(p)) art.spark(p, X(p.x), Y(p.y));
  if (buildType && slot >= 0) drawGhost(X, Y, now);
  if (bpStamp && slot >= 0) { // a blueprint being stamped: each cell it would fill, green to build, gold to upgrade, red where it cannot go
    for (const it of stampPlan(bpStamp, cellOf(mouse.wx), cellOf(mouse.wy)).items) {
      if (it.action === 'same') continue;
      const x = X(it.cx * CELL), y = Y(it.cy * CELL), col = it.action === 'blocked' ? ALARM : it.action === 'upgrade' ? GOLD : '#7dffa8';
      ctx.globalAlpha = 0.3;
      art.S.R(x, y, TILE, TILE, col);
      ctx.globalAlpha = 1;
    }
  }
  if (slot >= 0) for (const p of pingTracker.active(teamOf(slot))) if (inView(p, 60)) art.pingBeacon(p, X(p.x), Y(p.y), now); // our team's calls with a place
  if (wheel?.build) drawBuildWheel(X(wheel.x), Y(wheel.y), now);
  else if (wheel) art.pingWheel(X(wheel.x), Y(wheel.y), WHEEL_R, wheel.slice?.index ?? -1, now);
  // What is worth going to and is out of sight has a named arrow at the edge of the open view: our Ember while it is
  // being hurt (red), a March's Cradle at any time, the Core (gold), a shrine (crimson for a Blood Altar, gold for a Cursed Forge), the boss coming for us (violet).
  if (slot >= 0 && s.teams[teamOf(slot)].alive) {
    const team = teamOf(slot), boss = s.enemies.find((e) => ENEMIES[e.type].boss && e.team === team), placed = [];
    const marks = [s.march ? [s.march, now < alarmUntil ? ALARM : GOLD, 'CRADLE'] : [now < alarmUntil && s.teams[team].ember, ALARM, 'EMBER'], [s.core, GOLD, 'CORE'], [s.shrine, s.shrine?.kind === 'blood_altar' ? '#e8718f' : GOLD, 'SHRINE'], [boss, '#c47dff', 'BOSS']];
    for (const [o, col, label] of marks) {
      if (!o || inView(o, 0)) continue;
      const dx = o.x - cam.x, dy = o.y - cam.y, a = Math.atan2(dy, dx);
      // The edge is drawn in from the HUD's panels (their sizes are CSS pixels: left 180 for the squad and the map, right 40, top 170 with its banner and badges, bottom 170), so no panel covers the arrow.
      const rx = Math.max(30, W / 2 - (dx < 0 ? 180 : 40) / zoom), ry = Math.max(30, H / 2 - 170 / zoom);
      const kx = rx / Math.abs(dx || 1e-9), ky = ry / Math.abs(dy || 1e-9), k = Math.min(kx, ky);
      let x = W / 2 + dx * k, y = H / 2 + dy * k;
      // Two that point the same way (a boss at our Ember) are kept apart: the later one slides along its edge until its arrow and its name are clear of the others.
      while (placed.some((p) => Math.abs(p[0] - x) < 34 && Math.abs(p[1] - y) < 24)) kx < ky ? (y += 24) : (x += 34);
      placed.push([x, y]);
      art.pointer(x, y, a, col, now);
      art.popText(x - Math.cos(a) * 22, y - Math.sin(a) * 16 - 2, label, col); // its name, just inside the arrow
    }
  }
  if (s.campaign) drawCampaignWorldOverlay(art, s, { ox, oy, w: W, h: H, panels: () => [panelBox($('build')), panelBox(document.querySelector('.mid'), $('badges'))] }, now); // a mission's own marks: the chain cradle (art.cradle), its beacons (art.beacon), an arrow to whichever is out of sight
  if (touch.used && slot >= 0 && me.known) art.ring(X(me.x), Y(me.y), heroDef(s.heroes[slot]).gun.range * PX, 'rgba(255,255,255,0.4)', { gap: 4 }); // how far the automatic gun reaches
  // The numbers of the fight, each rising 14 art pixels over its life and fading over the last third of it.
  for (let k = popTexts.length - 1; k >= 0; k--) {
    const p = popTexts[k], age = (now - p.born) / p.life;
    if (age >= 1) { popTexts.splice(k, 1); continue; }
    ctx.globalAlpha = age > 0.7 ? (1 - age) / 0.3 : 1;
    art.popText(X(p.x), Y(p.y) - Math.round(age * 14), p.text ?? p.val, p.col, p.big);
  }
  ctx.globalAlpha = 1;
  if (prefs.shake) art.ambient(s.map, W, H, now); // the map's own air (crystals, dust, sparks, pollen): motion for its own sake too
  // An Eclipse's weather blows across the whole view (and a Solar Flare's the day before it). It is motion for its own sake, so it goes with screen shake.
  if ((s.solar || nightEclipse(s)) && prefs.shake) art.weather(s.solar ? 'solar_flare' : s.eclipse, W, H, now);
  // Our own crosshair, in art pixels like everything else: its brackets open while the gun cools, and it ticks when a shot of ours lands.
  const h = slot >= 0 ? latest.heroes[slot] : null, aimed = Boolean(h?.alive) && !touch.used && !buildType;
  if (aimed) art.reticle(pad ? X(mouse.wx) : mouse.x / zoom, pad ? Y(mouse.wy) : mouse.y / zoom, undefined, clamp(h.fireCd * heroDef(h).gun.rate * heroFireMult(h, latest), 0, 1), hitConfirmUntil > now); // a controller's is ahead of the hero, where it aims
  const cursor = buildType ? 'cell' : aimed ? 'none' : 'crosshair'; // the system's cursor steps aside for ours
  if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  fit();
  const gp = gamepad.poll(now); // a controller counts as in use for a few seconds after it was last touched; idle, it leaves the keys and mouse alone
  const padReroll = gp.use && !padUseWas;
  padUseWas = gp.use;
  pad = gp.active ? gp : null;
  if (pad) padLast = true;
  if (pad) padPress(pad, padReroll);
  if (pad?.pingWheel && slot >= 0 && me.known && !modalOpen()) { // R3 held: the ping wheel round our hero, the right stick picks, letting go calls
    if (!wheel) openWheel('pad', { x: me.x, y: me.y }, Boolean(buildType)); // in build mode it is the build wheel
    if (pad.pingVec) aimWheel(pad.pingVec.dx, pad.pingVec.dy);
  } else if (wheel?.via === 'pad') closeWheel();
  const scores = Boolean(pad?.scoreboard && latest && slot >= 0); // Guide held: the scores, as Tab
  if (scores !== padScores) {
    padScores = scores;
    if (scores) $('scores').firstElementChild.replaceChildren(scoreTable(latest));
    $('scores').hidden = !scores;
  }
  if (theater) { // a replay plays here through the sim itself: its own camera, nothing predicted
    theater.player.advance(dt);
    theater.reel.step();
    findSome();
    const s = theater.player.getState(), t = theater.player.cameraTarget(s, theater.camera, theater.follow);
    if (t) [cam.x, cam.y] = [t.x, t.y];
    else { const [mx, my] = moveVec(); cam.x += mx * 700 * dt; cam.y += my * 700 * dt; } // the free camera: WASD
    return draw(s, now);
  }
  if (!latest) return draw(null, now);
  if (!snaps.length) return; // reconnecting: the last picture stays up until the new connection's first snapshot
  // Draw a moment a little behind the newest snapshot: blend the two either side of it.
  const at = timeline.at(now);
  let k = snaps.length - 1;
  while (k > 0 && snaps[k].at > at) k--;
  const a = snaps[k], b = snaps[k + 1], shown = b ? interpolate(a.s, b.s, (at - a.at) / (b.at - a.at)) : a.s;
  const scene = slot >= 0 ? latest.campaign?.cutscene : null; // a cutscene holds the match still, as a pause does, and has the camera
  const pace = paused || scene ? 0 : dt; // a paused match stands still, and so does all we predict of it: our steps, our shots, our bursts
  follow(pace, shown);
  sceneCam = scene ? cutsceneCamera(scene, sceneCam ?? cam, dt * 1000) : null;
  if (sceneCam) [cam.x, cam.y] = [sceneCam.x, sceneCam.y];
  if (scene && wheel) closeWheel(true); // held as the scene began
  if (slot >= 0 && !paused && !scene) { // our own gun fires here, on screen at once, and orders each volley from the server, whose copies are hidden when they arrive
    const h = latest.heroes[slot], can = firing && h.alive && me.known && !(h.stun > 0) && latest.phase !== 'over';
    const from = can ? { x: me.x, y: me.y, aim: me.aim, team: h.team } : null, def = heroDef(h);
    const rail = def.gun.pierce ?? aspectExtra(h).pierce; // a Harpoonist's bolt goes through one
    const gunDef = hasRelic(h, 'rapidbolt') || rail ? { ...def.gun, pierce: rail, speed: def.gun.speed * relicMult(h, 'rapidbolt', 1.12) } : def.gun; // the sim's own shot speed, empowered or not
    // A shot goes on through a unit it hits while it has a pierce left (Prism's rail, the Pierce Relic), then turns to the
    // nearest unit it has not hit while it has a bounce left (Bramble's chakram, the Ricochet Relic), as the sim's continueShot does.
    const canPierce = hasRelic(h, 'pierce'), ricochet = hasRelic(h, 'ricochet');
    const blocked = (sh) => {
      if (!inArena(sh.x, sh.y)) return true;
      // The server judges our shot against rivals as we see them drawn. Once it has bounced, in a mission, and with the house rule off, against where they are.
      const hit = shotHit(latest, sh, latest.lagComp && !latest.campaign && !sh.bounced ? shown.heroes : latest.heroes);
      if (!hit) return false;
      const unit = hit.e || hit.h;
      if (!unit) return true;
      const id = hit.e ? hit.e.id : -1 - hit.h.i;
      if ((sh.pierced || 0) < (sh.pierce || 0) + (canPierce ? 1 : 0)) {
        mark(sh, id);
        sh.pierced = (sh.pierced || 0) + 1;
        return false;
      }
      if ((sh.bounced || 0) < (sh.bounces || 0) + (ricochet ? 1 : 0)) {
        const range = sh.bounces > (sh.bounced || 0) ? def.gun.bounceRange : RELICS.ricochet.stats.bounceRange * (isEmpowered(h, 'ricochet') ? 1.25 : 1);
        mark(sh, id);
        const next = nextFoe(latest, unit, h.team, range, sh.hits);
        if (!next) return true;
        const speed = Math.hypot(sh.vx, sh.vy), a = Math.atan2(next.y - sh.y, next.x - sh.x);
        sh.vx = speed * Math.cos(a);
        sh.vy = speed * Math.sin(a);
        sh.ttl = (range + 40) / speed;
        sh.bounced = (sh.bounced || 0) + 1;
        return false;
      }
      return true;
    };
    fireMult = heroFireMult(h, latest); // with the match: a Core Blessing fires faster (kept for a hidden tab's volleys)
    if (gun.step(dt, now, from, gunDef, fireMult, blocked)) {
      sound.play(def.gun.name);
      muzzles.push({ slot, aim: me.aim, until: now + 70 });
      sendInput({ shoot: true });
    }
  }
  spells.step(pace);
  for (let k = sparks.length - 1; k >= 0; k--) { // they slow as they fly and sink a little, like embers
    const p = sparks[k];
    p.x += p.vx * pace;
    p.y += p.vy * pace;
    p.vx *= 1 - 2.5 * pace;
    p.vy += (60 - 2.5 * p.vy) * pace;
    p.t -= pace;
    if (p.t <= 0) sparks.splice(k, 1);
  }
  shake = shake < 0.4 ? 0 : shake * 0.5 ** (dt / 0.12); // halves every 120 ms
  draw(shown, now);
  if (slot >= 0 && (mouse.left || mouse.right)) order(); // the hero may have walked a new cell under a held cursor
}

if (!roomParam) firstFilm('sundering'); // a shared link goes straight to the friends' room
showRun(); // what the page before this one left
if (toasts.length) toast();
connect();
requestAnimationFrame(frame);
/** The music follows the match: the menu's on hero select, then the day's, the night's, an Eclipse's or a boss's (any of the three), and none over the end's fanfare. */
function tune() {
  const s = slot >= 0 ? latest : null, boss = s?.enemies.find((e) => BOSS_IDS.includes(e.type));
  sound.music(
    !s ? ($('campaignHub').hidden ? 'menu' : campaignThemeFor(null))
    : s.phase === 'over' ? (s.winner === teamOf(slot) ? 'victory' : 'over')
    : boss ? (sound.themes.includes(`boss_${boss.type}`) ? `boss_${boss.type}` : 'boss') // each boss its own leitmotif
    : s.phase === 'night' ? (nightEclipse(s) ? 'eclipse' : 'night')
    : s.campaign ? campaignThemeFor(s.campaign) // the loop of the mission's place in the story
    : 'day',
  );
  sound.biome(s?.map ?? null); // the map's bed under the day's tune
  if (!s) return;
  // The stems come in as our Ember is hurt, and with a boss, an Eclipse and the night.
  const E = emberOf(s, teamOf(slot));
  sound.intensity(clamp((1 - E.hp / E.max) * 0.6 + (boss ? 0.3 : 0) + (nightEclipse(s) ? 0.2 : 0) + (s.phase === 'night' ? 0.1 : 0), 0, 1));
}

// The HUD and minimap refresh on a clock, not per frame, so they read the same at any frame rate.
setInterval(() => {
  tune();
  $('pauseBtn').hidden = !canPause(); // only a player alone in a match still being played may stop it
  killFeed.step(0.1);
  killFeedUI.update(killFeed.items());
  pingTracker.step(0.1);
  theaterView();
  const h = slot >= 0 ? latest?.heroes[slot] : null;
  $('sandboxDrawer').hidden = !(h && latest.sandbox === true); // only a literal true: the server's word that this is our sandbox
  if (h) sandboxUI.sync(latest, slot);
  $('tutorialPanel').hidden = !(h && latest.scenario === 'tutorial' && !tutorialShut);
  const out = Boolean(h?.out) && latest.phase !== 'over';
  $('build').hidden = out; // nothing to build any more, and the bar below may reach over it
  $('spectatorBar').hidden = !out; // our Ember is lost: Prev, Next, Free Cam, Exit
  if (out) specUI.update(latest, { slot, spectator: true, watch });
  const mission = h ? latest.campaign ?? null : null; // a mission's strip (hidden in any other match), and its cutscene over everything
  campaignHudUI.update(mission, { isHost: hosting(), slot, room: campaignRoom(), baseUrl: location.href, unsaved: Boolean(campSave && !campSave.born) });
  $('campaignHud').hidden = !mission || Boolean(mission.outcome);
  cutsceneUI.update(mission?.cutscene, { isHost: hosting(), now: performance.now() });
  document.body.classList.toggle('scene', Boolean(mission?.cutscene));
  if (!$('campaignHub').hidden) warTableUI.update({ now: performance.now() }); // the island's lights
  if (!latest || slot < 0) return;
  hud();
  minimap();
}, 100);

// A hidden tab draws no frames, so a held trigger (Auto-fire) orders its volleys here, by the sim's own cooldown and three at most at once.
setInterval(() => {
  const now = performance.now(), ms = now - hiddenAt, h = slot >= 0 ? latest?.heroes[slot] : null;
  hiddenAt = now;
  if (!document.hidden || !h) return void hiddenFire.reset();
  hiddenFire.setRate(heroDef(h).gun.rate);
  const held = firing && h.alive && !(h.stun > 0) && !paused && latest.phase !== 'over';
  for (let n = hiddenFire.tick(ms, held, fireMult); n > 0; n--) sendInput({ shoot: true });
}, 250);
