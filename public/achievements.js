// Emberhold's achievements: the trophies, the titles they earn, the Ember Stakes they open, and the store that keeps
// a player's progress. Nothing here touches the page or the match. The client shows the store each snapshot it draws
// (observe) and the store works out, from what changed between two of them, what this player did. It lives in the
// browser's localStorage and nowhere else: the server never hears of it.
import { ENEMIES, ECLIPSE_IDS, SCAV_RANGE, heroSynergies } from './sim.js';

const PICKUP_R = 26; // sim.js keeps its own to itself
const BOSS_IDS = ['colossus', 'matriarch', 'sovereign'];
// A boss bursts wider than anything else, at twice its radius. 60 stands in for a boss this build's ENEMIES does not list; a Breaker bursts at 40.
const BOSS_POP = Math.min(60, ...BOSS_IDS.map((id) => (ENEMIES[id]?.r ?? Infinity) * 2));

export const ACHIEVEMENT_CATEGORIES = ['first_steps', 'combat', 'world', 'heroes', 'endless_secret'];
export const CATEGORY_LABELS = { first_steps: 'First Steps', combat: 'Combat', world: 'World + Siege', heroes: 'Heroes', endless_secret: 'Endless + Secrets' };

/** Titles a player may wear, each opened by a number of trophies (`at`). In order: the last one open is the grandest. */
export const TITLES = [
  { id: 'spark', name: 'Spark', at: 0 },
  { id: 'kindled', name: 'Kindled', at: 1 },
  { id: 'ember_guard', name: 'Ember Guard', at: 5 },
  { id: 'siegebreaker', name: 'Siegebreaker', at: 10 },
  { id: 'eclipse_walker', name: 'Eclipse Walker', at: 15 },
  { id: 'warden_of_ash', name: 'Warden of Ash', at: 20 },
  { id: 'grand_emberlord', name: 'Grand Emberlord', at: 40 },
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

  A('fortress_architect', 'Fortress Architect', 'Have 10 structures of your team at Tier 2 or higher standing at once.', 'world', 'fort', 10),
  A('core_claimer', 'Heart of the Arena', 'Be on the team that takes the Core (grants Core Blessing until dawn).', 'world', 'core', 1),
  A('eclipse_survivor', 'Under Dark Skies', 'Survive an Eclipse night.', 'world', 'moon', 1),
  A('eclipse_master', 'Eclipse Master', 'Survive all four Eclipses: Blood Moon, Iron Tide, Ash Storm and Volatile.', 'world', 'moon', 4),
  A('squad_commander', 'Tactician', 'Call your bots (Z, X or C) and win the match.', 'world', 'flag', 1),
  A('shrine_seeker', 'Shrine Seeker', 'Be on the team that activates a Blood Altar or a Cursed Forge.', 'world', 'shrine', 1),
  A('boss_trinity', 'Boss Trinity', 'Survive Boss nights against all three Bosses: the Colossus, the Hive Matriarch and the Ash Sovereign.', 'world', 'boss', 3),
  A('goldrush_tycoon', 'Goldrush', 'Activate a Goldrush power-up for your team.', 'world', 'coin', 1),
  A('ember_unity', 'One Flame', 'Activate Ember Unity for your team.', 'world', 'star', 1),
  A('fortress_titan', 'Red Citadel', 'Have 5 structures of your team at Tier 3 standing at once.', 'world', 'wall', 5),

  A('win_anvil', 'Iron Bulwark', 'Win a match as Anvil.', 'heroes', 'crown', 1),
  A('win_dart', 'Lightning Strike', 'Win a match as Dart.', 'heroes', 'crown', 1),
  A('win_patch', 'Guardian Angel', 'Win a match as Patch.', 'heroes', 'crown', 1),
  A('win_cog', 'Master Builder', 'Win a match as Cog.', 'heroes', 'crown', 1),
  A('win_forge', 'Living Anvil', 'Win a match as Forge.', 'heroes', 'crown', 1),

  A('night_owl', 'Night Owl', 'Reach Night 10 in Endless mode with your Ember standing.', 'endless_secret', 'star', 10),
  A('eternal_flame', 'Eternal Flame', 'Reach Night 15 in Endless mode with your Ember standing.', 'endless_secret', 'fire', 15),
  A('citadel_defender', 'Citadel Bastion', 'Reach Night 10 in Citadel mode with your Ember standing.', 'endless_secret', 'shield', 10),
  A('stake_climber', 'Stake Climber', 'On Ember Stake I or higher, win a normal match or reach Night 10 in Endless or Citadel.', 'endless_secret', 'fire', 1),
  A('unscathed_ember', 'Unscathed Hearth', 'Win a normal match with your Ember at three quarters of its health or more.', 'endless_secret', 'shield', 1, 'Win a normal match without letting your Ember lose a quarter of its flame.'),
  A('against_all_odds', 'From Dying Coals', 'Win a match after your Ember fell below a quarter of its health.', 'endless_secret', 'fire', 1, 'Win a match after your Ember burned below a quarter health.'),
  A('over_empowered', 'Masterwork', 'Empower a Relic during a match.', 'endless_secret', 'relic', 1, 'Empower a Relic during a match.'),
  A('emberlord', 'Emberlord', 'Unlock every other trophy.', 'endless_secret', 'trophy', 39, 'Master every trial in the Codex.'),
];
const BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

const win = (kind) => (c) => +(c.won && c.kind === kind);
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
  citadel_defender: (c) => c.citadelNight,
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
  night_owl: (c) => c.endlessNight,
  eternal_flame: (c) => c.endlessNight,
  stake_climber: (c) => +(c.stats.maxStakeCleared >= 1),
  unscathed_ember: (c) => +(c.won && c.standing && !c.endless && c.ember >= 0.75),
  against_all_odds: (c) => +(c.won && c.standing && c.run.emberLow), // standing: in Endless the winner's Ember has always fallen, which would make this a gift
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
const SAVE_EVERY = 2000; // ms between writes while only counts are moving: a medic's healing changes with every snapshot
const blank = () => ({ unlocked: {}, progress: {}, stats: { kills: 0, scrap: 0, built: 0, upgraded: 0, tier3Built: 0, dropsScavenged: 0, powerups: 0, relics: 0, synergies: 0, maxStakeCleared: 0, eclipsesSeen: [], bossesSeen: [] }, title: null, resetAt: 0 });
const LISTS = { eclipsesSeen: ECLIPSE_IDS, bossesSeen: BOSS_IDS }; // the stats that are lists, and what each may hold
const count = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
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
 */
export function createAchievementStore(storage) {
  if (storage === undefined) try { storage = globalThis.localStorage; } catch { /* not allowed to look: do without */ }
  const read = () => { try { return storage.getItem(KEY); } catch { return null; } };
  let unsaved = false, savedAt = -Infinity;
  function mergeFromDisk(disk) {
    if (disk.resetAt > data.resetAt) {
      // Another tab reset more recently: drop pre-reset progress/stats, keeping only unlocks earned strictly after that reset.
      const kept = {};
      for (const a of ACHIEVEMENTS) {
        const ts = data.unlocked[a.id];
        if (ts > disk.resetAt) kept[a.id] = ts;
      }
      data = disk;
      for (const a of ACHIEVEMENTS) {
        if (kept[a.id] && (!data.unlocked[a.id] || kept[a.id] < data.unlocked[a.id])) {
          data.unlocked[a.id] = kept[a.id];
          data.progress[a.id] = a.target;
        }
      }
      return;
    }
    for (const a of ACHIEVEMENTS) {
      if (disk.unlocked[a.id]) {
        data.unlocked[a.id] = data.unlocked[a.id] ? Math.min(data.unlocked[a.id], disk.unlocked[a.id]) : disk.unlocked[a.id];
      }
      const dp = disk.progress[a.id] ?? 0;
      if (dp > (data.progress[a.id] ?? 0)) data.progress[a.id] = Math.min(a.target, dp);
    }
    for (const k of Object.keys(data.stats)) {
      data.stats[k] = LISTS[k] ? LISTS[k].filter((id) => data.stats[k].includes(id) || disk.stats[k].includes(id)) : Math.max(data.stats[k], disk.stats[k]);
    }
    if (!data.title && disk.title) data.title = disk.title;
    if (data.title && !unlockedTitles(countOf(data.unlocked)).some((t) => t.id === data.title)) data.title = null;
  }
  function save(now = savedAt) {
    const raw = read();
    if (raw) {
      const disk = restore(raw);
      mergeFromDisk(disk);
    }
    try { storage.setItem(KEY, JSON.stringify(data)); } catch { /* not remembered */ }
    unsaved = false;
    savedAt = now;
  }
  const newRun = (slot = -1) => ({ slot, t: 0, mood: null, wave: null, lastKills: 0, lastPvp: 0, lastHeal: 0, lastDeaths: 0, kills: 0, pvp: 0, heal: 0, relics: 0, sprints: 0, streak: 0, streakBase: 0, pinged: false, emberLow: false, bossFell: false, bosses: [], night: null });
  let data = restore(read()), run = newRun();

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
      };
    },
    resetRun() {
      run = newRun();
    },
    /** Wear a title that is open. Returns whether it was. */
    selectTitle(id) {
      const raw = read();
      if (raw) mergeFromDisk(restore(raw));
      if (!unlockedTitles(countOf(data.unlocked)).some((t) => t.id === id)) return false;
      data.title = id;
      save();
      return true;
    },
    reset(now = Date.now()) {
      const raw = read();
      const diskReset = raw ? restore(raw).resetAt : 0;
      const at = Math.max(count(now), data.resetAt + 1, diskReset + 1);
      data = { ...blank(), resetAt: at };
      run = newRun();
      unsaved = false;
      try { storage.setItem(KEY, JSON.stringify(data)); } catch { /* nothing was kept */ }
    },
    /**
     * prev, next: two snapshots of the match in the order they came (prev null for the first one seen); slot: this player's hero.
     * meta.orders: the structures this player has ordered and not yet seen drawn (the build predictor's list): a structure
     * carries no builder, so one counts as ours when it appears where we ordered it. meta.pinged: whether this player has
     * called the bots (left out, any call on the team is taken for theirs). meta.now: the time (ms), in place of the clock.
     * An unlock is written to storage at once; counts on their way there, at most every two seconds. Returns the trophies this snapshot unlocked, as { id, name, desc, category, icon, secret }.
     */
    observe(prev, next, slot, meta = {}) {
      const me = next?.heroes?.[slot], T = next?.teams?.[me?.team];
      if (!me || !T) return [];
      const now = meta.now ?? Date.now();
      const st = me.stats;
      let freshRun = false;
      if (slot !== run.slot || next.t < run.t || (run.mood !== null && next.mood !== run.mood) || (run.wave !== null && next.wave < run.wave) || st.kills < run.lastKills || st.pvp < run.lastPvp || st.heal < run.lastHeal || st.deaths < run.lastDeaths) {
        run = newRun(slot); // another seat, or a different match
        freshRun = true;
      }
      if (freshRun) run.streakBase = count(me.streak);
      Object.assign(run, { t: next.t, mood: next.mood ?? run.mood, wave: next.wave ?? run.wave, lastKills: st.kills, lastPvp: st.pvp, lastHeal: st.heal, lastDeaths: st.deaths });
      // Deltas count only between two snapshots of one match. Without the one before (just joined, reconnected), this
      // one is where counting starts: what the bot in our seat did before us is not ours.
      const was = prev?.heroes?.[slot], cont = !!was && prev.t <= next.t, stats = data.stats;
      let dirty = false;
      const add = (o, k, n) => { if (n > 0) { o[k] += n; dirty = true; } };
      const gain = (k) => (cont ? Math.max(0, me.stats[k] - was.stats[k]) : 0);
      const fresh = cont ? (next.fx ?? []).filter((f) => f.id >= prev.nextId) : []; // effects new since the last snapshot
      const built = (list, o) => list.some((st) => st.cx === o.cx && st.cy === o.cy && st.team === me.team && st.type === o.type && (st.tier ?? 1) === (o.tier ?? 1));
      const duos = heroSynergies(me).length;

      add(stats, 'kills', gain('kills'));
      add(stats, 'scrap', gain('scrap'));
      add(run, 'kills', gain('kills'));
      add(run, 'pvp', gain('pvp'));
      add(run, 'heal', gain('heal'));
      if (cont) {
        for (const o of meta.orders ?? []) {
          if (!built(next.structs, o) || built(prev.structs, o)) continue;
          add(stats, (o.tier ?? 1) >= 2 ? 'upgraded' : 'built', 1);
          if (o.tier === 3) add(stats, 'tier3Built', 1);
        }
        // A Scrap drop is ours when it vanished within reach while our Scrap went up.
        if (me.alive && me.stats.scrap > was.stats.scrap) {
          const near = (w) => Math.hypot(w.x - me.x, w.y - me.y) < SCAV_RANGE + 30;
          add(stats, 'dropsScavenged', (prev.wrecks ?? []).filter((w) => w.drop && near(w) && !(next.wrecks ?? []).some((n) => n.id === w.id)).length);
        }
        add(run, 'relics', size(me.relics) - size(was.relics)); // the ones a bot in this seat already held are not ours
        const curStreak = count(me.streak), prevStreak = count(was.streak);
        if (curStreak < run.streakBase || curStreak < prevStreak) run.streakBase = 0;
        if (curStreak > prevStreak) run.streak = Math.max(run.streak, curStreak - run.streakBase);
      }
      // A power-up's burst names the team that took it, not the hero: it is ours when it went off where we stand.
      add(run, 'sprints', fresh.filter((f) => f.kind === 'sprint' && f.owner === slot).length);
      add(stats, 'powerups', fresh.filter((f) => ['power', 'goldrush', 'unity'].includes(f.kind) && f.team === me.team && me.alive && Math.hypot(f.x - me.x, f.y - me.y) < PICKUP_R + 40).length);
      if (meta.pinged !== undefined) {
        if (meta.pinged) run.pinged = true;
      } else if (T.ping) run.pinged = true; // bots never call, so a call on our team is a player's
      if (T.alive && T.ember.hp < T.ember.max * 0.25) run.emberLow = true;
      if (cont && prev.phase !== 'night' && next.phase === 'night') Object.assign(run, { night: { deaths: was.stats.deaths }, bossFell: false, bosses: [] }); // dusk: record deaths before night's first tick
      if (next.phase === 'night') for (const e of next.enemies ?? []) if (BOSS_IDS.includes(e.type) && !run.bosses.includes(e.type)) run.bosses.push(e.type);
      if (fresh.some((f) => f.kind === 'pop' && f.r >= BOSS_POP)) run.bossFell = true; // only a boss bursts that wide
      const dawn = cont && prev.phase === 'night' && next.phase === 'day' && T.alive; // whole night completed to dawn with our Ember alive
      if (dawn) {
        for (const [k, id] of [['eclipsesSeen', prev.eclipse], ...run.bosses.map((b) => ['bossesSeen', b])]) {
          if (!LISTS[k].includes(id) || stats[k].includes(id)) continue;
          stats[k].push(id);
          dirty = true;
        }
      }
      // The most held at once, over every match: kept for trophies to come.
      add(stats, 'relics', size(me.relics) - stats.relics);
      add(stats, 'synergies', duos - stats.synergies);
      const won = cont && prev.phase !== 'over' && next.phase === 'over' && next.winner === me.team;
      // A Stake is cleared by a normal win, or by Night 10 of a match with no such end falling while we watch with our
      // Ember standing: joining a match already past it clears nothing.
      const long = next.endless === true || next.citadel === true;
      if (long ? cont && T.alive && prev.wave < 10 && next.wave >= 10 : won) add(stats, 'maxStakeCleared', stakeOf(next.stake) - stats.maxStakeCleared);

      const c = {
        stats, run, dawn, won, kind: me.kind, endless: next.endless === true, standing: T.alive, ember: T.ember.hp / T.ember.max,
        deathless: dawn && run.night !== null && next.wave >= 2 && me.stats.deaths === run.night.deaths,
        captured: next.phase === 'day' && fresh.some((f) => f.kind === 'capture' && f.team === me.team),
        shrined: fresh.some((f) => f.kind === 'shrine' && f.team === me.team),
        awakened: cont && duos > heroSynergies(was).length, // one a bot in this seat already had is not ours
        tier2: next.structs.filter((st) => st.team === me.team && (st.tier ?? 1) >= 2).length,
        endlessNight: next.endless && T.alive ? next.wave : 0,
        citadelNight: next.citadel && T.alive ? next.wave : 0,
        tier3: next.structs.filter((st) => st.team === me.team && st.tier === 3).length,
        goldrush: fresh.some((f) => f.kind === 'goldrush' && f.team === me.team) || (cont && (T.goldrush ?? 0) > 0 && !((prev?.teams?.[me.team]?.goldrush ?? 0) > 0)),
        unity: fresh.some((f) => f.kind === 'unity' && f.team === me.team) || (cont && (T.unity ?? 0) > 0 && !((prev?.teams?.[me.team]?.unity ?? 0) > 0)),
        empowered: cont && size(me.empowered) > size(was.empowered),
        others: () => countOf(data.unlocked) - (data.unlocked.emberlord ? 1 : 0),
      };

      const earned = [];
      for (const a of ACHIEVEMENTS) {
        if (data.unlocked[a.id]) continue;
        const v = Math.min(a.target, count(VALUE[a.id](c)));
        const prevProg = data.progress[a.id] ?? 0;
        if (v > prevProg) {
          data.progress[a.id] = v;
          dirty = true;
        }
        if (v < a.target) continue;
        data.progress[a.id] = a.target;
        data.unlocked[a.id] = now;
        dirty = true;
        earned.push({ id: a.id, name: a.name, desc: a.desc, category: a.category, icon: a.icon, secret: a.secret === true });
      }
      if (cont && prev.phase === 'night' && next.phase === 'day') Object.assign(run, { night: null, bossFell: false, bosses: [] }); // the night is over, after the trophies have read it
      unsaved ||= dirty;
      if (unsaved && (earned.length || now - savedAt >= SAVE_EVERY)) save(now);
      return earned;
    },
  };
}
