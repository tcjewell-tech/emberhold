# Emberhold campaign: locked contract (Wave 1)

This file is for the builders of Waves 2 to 4. It says what each module gives and takes. The code wins if the two differ; tell the coordinator.

**Status words.** *Built*: it is in the repository and tested. *To build*: the names are locked, the code is a later wave's.

## 1. Rules for everyone

1. No `Math.random`, `Date.now`, `performance.now` or `new Date` in a mission pack or in anything `step()` calls. Use `ctx.random()`.
2. Everything a mission remembers goes in `ctx.vars` and is plain JSON: no functions, classes, Maps, `Infinity` or `undefined` in lists. Never keep it in a module variable: a checkpoint and a second room would share it.
3. Add and remove structures only with `helpers.addStruct` and `helpers.removeStruct`. They bump `s.sv`.
4. Never put lore text in the state. `comms.text` is one line, 180 letters at most.
5. No new dependency, no build step. No `innerHTML`, `eval` or colour outside `:root` in client files (tests check).
6. A pack may read any field of the match. It changes the match only through `ctx` and `helpers`, or by setting a field of a hero, team or enemy it holds.
7. The snapshot stays under 80 KB. The largest seen with the base missions is about 27 KB.

## 2. Who owns what

| File | State | What it is |
| --- | --- | --- |
| `public/campaign.js` | Built | Tables, the engine, bot directives, actions, outcome, save slots |
| `public/campaign-lore.js` | Built | `SPEAKERS`, `MISSION_SCRIPTS`, `SALVAGE_RECORDS`, `REMEMBRANCE_LORE`, `TRAVELER_JOURNAL`, `ISLAND_REGIONS`, `CANON_TIMELINE`, `getDialogue`, `getRecord`, `listRecordsForMission` |
| `public/campaign-prologue.js`, `-act1.js`, `-act2.js`, `-act3.js`, `-act4.js`, `-tales.js` | To build | Mission packs (section 5) |
| `public/campaign-art.js`, `-cutscene.js`, `-sound.js`, `-ui.js` | To build | The client's side (section 12) |

All 19 missions already play from start to end without a pack. A pack makes them richer; it does not have to make them work.

**Import rule.** `sim.js` and `campaign.js` import each other. A pack may import both, but may use what it gets from `sim.js` only inside functions, never while the file loads.

## 3. Exports of `public/campaign.js`

| Export | What it is |
| --- | --- |
| `CAMPAIGN_ACTS` | 6 rows `{ id, number, title, era, trophy, missions: [ids] }` |
| `CAMPAIGN_MISSIONS`, `TRAVELER_TALES` | 15 and 4 mission records, in order |
| `MISSION_BY_ID`, `MISSION_IDS`, `TALE_IDS` | Lookups |
| `getMission(id)` | The record, or `null`. Safe with any input |
| `listActMissions(actId)` | Records of an act, `[]` for an unknown one |
| `nextMissionId(id)` | The next in its own run (story or tales), `null` at the end |
| `DIFFICULTIES` | `keeper`, `veteran`, `iron_vow` (section 9) |
| `HOLD_UPGRADES`, `HOLD_UPGRADE_IDS`, `holdEffects(ids)`, `vaultSize(ids)` | The War Table (section 10) |
| `CAMPAIGN_FILMS` | `{ [id]: { id, title, src, kind: 'canon'|'campaign', mission, when: 'start'|'end' } }` |
| `CAMPAIGN_ACHIEVEMENT_EVENTS` | 8 rows `{ id, target, value(progress), event: 'campaign_progress' }` |
| `RECORD_IDS` (12), `TALE_RECORD_IDS` (4) | The ids of `SALVAGE_RECORDS` and `TRAVELER_JOURNAL` in the lore file |
| `PLACES` | `rise` (1800, 720), `point` (2760, 2360), `greenstep` (840, 2360), `well` (1800, 1813) |
| `MEDALS`, `OBJECTIVE_KINDS`, `HOST_ACTIONS`, `TEAM_AMBER/AZURE/JADE`, `CAMPAIGN_KEY`, `SAVE_SLOTS`, `MISSION_PACK_FILES` | Constants |
| `registerMissionPack(missions)` | Section 5. Returns the ids. Throws `TypeError` |
| `loadMissionPacks()` | Imports every pack that exists. Returns `{ loaded, missing }`. A broken pack throws |
| `sanitizeCampaignLaunch(raw)` | A clean launch, or `null` (section 8) |
| `createCampaignGame(seed, opts)` | A match. The normal way is `createGame(seed, { campaign: launch, heroChoices })` |
| `campaignStepHook(s, dt, helpers)`, `campaignBegin(s, inputs, dt)` | Called by `step()` only |
| `campaignSnapshot(s)` | Called by `snapshot()` only |
| `campaignBotDirective(s, heroIndex)` | Section 7 |
| `readAction(raw)`, `campaignActionError(s, slot, action, isHost)`, `applyCampaignAction(s, slot, action, isHost)`, `campaignOrderWord(action)` | Section 8 |
| `createCheckpoint(s)`, `restoreCheckpoint(s)` | Return true or false. Kept in a WeakMap, never in the state |
| `evaluateCampaignOutcome(s)` | Section 9 |
| `createCampaignStore(storage)` | Section 10 |

`campaignLevel`, `campaignEnemyDmg`, `campaignEnemyHp`, `campaignScrap`, `campaignEvent`, `campaignFx`, `campaignPrey` and `campaignHurtCradle` are for `sim.js` alone.

**The server, the browser and a replay must each run `await loadMissionPacks()` before they make a campaign match.** The server does it in `startServer()`. The client does it once, before it opens the War Table or a campaign replay. Without it a replay plays another mission.

## 4. `s.campaign` in the snapshot

The key is absent in every match that is not a campaign one. Test `if (s.campaign)`. A field marked `?` is absent while it is not in use.

```js
{
  missionId: 'c02_the_count', act: 'act1_landfall', era: '262D', // '187D' | '262D' | 'tales'
  team: 2,                  // the players' team
  difficulty: 'veteran',
  level: 1.5,               // how strong the Tide is; not the number of the night
  phaseIndex: 0, phaseLabel: 'Before the lamp',
  objectives: [{ id: 'build', label: 'Raise 5 works at the hold', cur: 2, target: 5, done: false, optional: false }],
  cradle?: { x, y, hp, max, progress: 0.412, carriers: 3 },          // progress 0 to 1
  beacons?: [{ id, x, y, label, kind, done, prog? }],                // prog 0 to 1 while someone lights it
  comms?: { id, speaker: 'tamsin', portrait: 'tamsin', tone: 'stern', text, ttl, maxTtl },
  cutscene?: { id, camX, camY, title, subtitle, speaker, ttl, maxTtl, skippable },
  film?: 'crossing',        // a key of CAMPAIGN_FILMS; stays until the next phase
  clock?: 'held',           // the day does not run out: hide the countdown
  checkpointPhase: 0, checkpointReady: true,
  outcome: null,            // null | 'victory' | 'defeat'
  failure?: 'The Ember went out',
  medal: 'none',            // 'none' | 'bronze' | 'silver' | 'gold'
  unlockedRecords: [], travelerPack: false, upgrades: ['seed_oil'], canonLock: true,
}
```

- The phase's objectives come first, then the mission's bonus ones (`optional: true`).
- `ember`, `cradle` and `deaths` objectives are guards. `done` means "true so far" and may go back to false. Draw them that way.
- `s.campaign.rt` is the engine's own. It never goes on the wire. Do not read it in client code.
- Rival and closed teams: a team that is not in the mission has `alive: false` from the start and its heroes have `out: true`.

## 5. Mission packs

```js
// public/campaign-act1.js
import { registerMissionPack } from './campaign.js';
import { getDialogue } from './campaign-lore.js';

registerMissionPack([
  { id: 'c01_landfall', phases: [ /* ... */ ], triggers: [ /* ... */ ], hooks: { onStep(ctx, dt) { /* ... */ } } },
]);
```

- Export nothing the engine needs. Loading the file is enough.
- Each entry is laid over the registered mission. A field you give replaces the old one **whole** (`phases`, `bonus`, `triggers`). `hooks` are laid over one by one.
- `id`, `act`, `index` and `era` cannot be changed.
- The whole pack is checked first. One bad mission throws and changes nothing.
- An objective id must be unique inside its phase and must not equal a bonus id.

### 5.1 Mission fields

| Field | Default | Meaning |
| --- | --- | --- |
| `title`, `summary`, `chapter`, `place` | | Text for the War Table; `place` is a key of `PLACES` |
| `map` | `glacier` | `glacier`, `ruin`, `caldera`, `spire` |
| `team` | 2 (Jade) | Whose hold the players keep |
| `rivals` | `[]` | Other teams that have an Ember and five bot heroes |
| `pvp`, `citadel` | `true`, `false` | As the mutators. `citadel: true` needs `team: 0` |
| `wave` | 0 | Nights already stood. The first night is `wave + 1` |
| `level`, `climb` | 1, 0.5 | The Tide's strength, and how much it grows each dawn. Set apart from the night's number on purpose |
| `kit` | 0 | Classic Relics each hero starts with (seeded draw) |
| `scrap`, `dayLength`, `waveScale` | 120, 60, 1 | `scrap` at most 500 after difficulty |
| `hero` | 1 | Place in the crew the War Table offers: 0 Anvil, 1 Dart, 2 Patch, 3 Cog, 4 Forge |
| `eclipse` | `null` | `{ id, night }`. No other night of the mission has one |
| `shrine` | `null` | The kind a day's shrine will be |
| `minStake` | | Lowest Ember Stake the match runs on |
| `records`, `relics`, `pack`, `salvage` | | Rewards (section 9) |
| `horns` | `hearth, well, raid` | Calls allowed. `level` is the fourth, in `c12_citadel` |
| `film` | `null` | `{ start?, end? }`, keys of `CAMPAIGN_FILMS` |
| `after` | | Tales only: the main mission that opens it |
| `phases` | | At least one |
| `bonus` | `[]` | Optional objectives of the whole mission |
| `triggers` | `[]` | Live in every phase |
| `hooks` | `{}` | Section 5.6 |

### 5.2 Phase fields

| Field | Meaning |
| --- | --- |
| `id`, `label` | Needed. `label` is cut at 60 letters |
| `clock` | `'held'`: the day never runs out. `'objective'`: it stands still only while a Core or a shrine is up. Absent: it runs |
| `begin` | `'night'` or `'day'`: start that as the phase starts. `'day'` clears the field of enemies |
| `objectives` | The phase ends when every one is done (optional ones and guards do not count) |
| `say`, `cutscene`, `film` | Shown as the phase starts |
| `cradle` | `{ from, via?: [], to, hp, speed }`, or `'keep'` to carry the last phase's on. Absent: there is none |
| `beacons` | `[{ id, x, y | at, label, kind?, r? (95), hold? (3 s) }]` |
| `rally` | A place the crew is put round as the phase starts |
| `waves` | `[{ at (s), every?, count?, types: { skitter: 4 }, near: 'cradle'|'team'|'hold'|place, radius? (430), elite?, team? }]` |
| `surges` | `{ count, every }`: tonight's pack comes again, less its Tyrant. Dawn waits for all of it. Use `{ count: 2, every: 20 }`; without it bots clear a night in about 7 seconds |
| `emberSafe` | The Ember cannot lose health. By default true while a cradle is up |
| `call` | `'core'`, `'raid'` or `'defend'`: what bots do by day with no objective of their own |
| `limit` | Seconds until the mission fails with "Too late" |
| `wait` | With no objectives: do not end by itself. Without it such a phase ends when nothing is being said or shown |
| `checkpoint` | `false`: take none here |
| `triggers`, `onStep(ctx, dt)` | For this phase only |

### 5.3 Objectives

`{ id, kind, label, target, optional?, orElse?: 'dusk', ... }`. `orElse: 'dusk'` makes it an errand of the day: if night comes first it is missed, counts as an optional one not done, and the mission goes on.

| Kind | Counts | Extra fields |
| --- | --- | --- |
| `kill` | AI enemies killed by anyone | `type`, `elite`, `boss` |
| `night` | Dawns seen | |
| `core`, `shrine` | Captures by the crew's team | |
| `horn` | Horn calls | `call` |
| `rout` | Rival heroes put down | |
| `timer` | Seconds in the phase | |
| `hold` | Seconds a hero stands in the ring with no rival in it | `at` (needed), `r` (130) |
| `beacon` | Beacons lit | |
| `escort` | The cradle's way, 0 to 100 | |
| `build` | Finished works standing now | `type` |
| `upgrade` | Works standing at a tier | `tier` (2) |
| `scrap` | Scrap the crew has gathered | |
| `raid` | Percent of a rival Ember's health gone | `team` (needed) |
| `manual` | Only what `ctx.objective()` says | |
| `ember`, `cradle` | Guard: health percent at least `target` | |
| `deaths` | Guard: falls of the crew at most `target` | |

### 5.4 Triggers

`{ on, ..., say?, cutscene?, film?, record?, spawn?, next? }`. Each goes off once. `spawn` is a wave without `at`. `next` is `true` (next phase) or a phase id.

| `on` | Goes off | Filters |
| --- | --- | --- |
| `time` | `at` seconds into the phase | `at` |
| `progress` | The cradle passes `at` percent | `at` |
| `ember` | Our Ember is at or under `at` percent | `at` |
| `kill`, `spawn` | An AI enemy dies or rises | `type`, `count` |
| `dawn`, `dusk` | The sky turns | `count` |
| `capture`, `shrine`, `down`, `convoy`, `goldrush`, `unity` | The sim's effect of that name | `side: 'own'` or any other word for rivals, `count` |
| `beacon` | One is lit | `id`, `count` |
| `horn` | A call is blown | `count` |

### 5.5 Speech from the lore file

`say` takes what `getDialogue(missionId, trigger)` returns, as it is. Use this mapping:

| Lore trigger | Where it goes |
| --- | --- |
| `start` | `say` of the first phase |
| `phase_1`, `phase_2`, `phase_3` | `say` of those phases |
| `first_blood` | `{ on: 'kill' }` |
| `hero_down` | `{ on: 'down', side: 'own' }` |
| `ember_low` | `{ on: 'ember', at: 35 }` |
| `boss_arrival` | `{ on: 'spawn', type: <the Tyrant> }` |
| `secondary_done` | `onStep`: when a bonus objective that is not a guard is first done |
| Any other key | A trigger or a hook of that mission |
| `victory`, `defeat` | **Not in the engine.** Speech stops at the outcome. The debrief sheet reads them |

`briefing` and `debriefing` belong to `campaign-ui.js`. They never go in the state. At most 12 lines wait at once; more are dropped.

### 5.6 Hooks

| Hook | When |
| --- | --- |
| `onStart(ctx)` | The match is made, before the first phase. Set `ctx.vars` here |
| `onPhase(ctx, { phase, entering })` | `entering: true` after the phase is set up and before its checkpoint; `false` as it is left |
| `onStep(ctx, dt)` | Each tick, 60 a second, not during a cutscene. Keep it cheap |
| `onEvent(ctx, event)` | Each event of the tick: `{ on, ... }` |
| `onOutcome(ctx, outcome)` | Once, at the end. `ctx.say` does nothing by then |
| `directive(ctx, hero)` | Section 7 |
| `medal(ctx)` | `'bronze'`, `'silver'` or `'gold'` in place of the usual sum |

Events: `kill { type, elite, id, team, owner }`, `spawn { type, elite, id, team }`, `dusk` and `dawn { wave }`, `beacon { id }`, `horn { call, by }`, and `capture`, `shrine`, `down`, `convoy`, `goldrush`, `unity { team, owner? }`.

### 5.7 `ctx`

Data: `s` (match), `c` (`s.campaign`), `rt` (engine, read only), `vars`, `mission`, `phase`, `clock` (seconds in the phase), `team`, `difficulty` (its row), `ember`, `dt`, `helpers`.

| Call | Does |
| --- | --- |
| `heroes()` | The crew's living heroes |
| `place(at)` | `{ x, y }` of a name or a point, or `null` |
| `random()` | 0 to 1, seeded |
| `say(lines)` | One line or a list `{ speaker, text, id?, portrait?, tone?, ttl? }` |
| `cutscene(def)` | `{ id, at | camX, camY, title?, subtitle?, speaker?, ttl? (5, 0.5 to 30), skippable? (true) }` |
| `film(id)` | Names a film |
| `next(phaseId?)`, `win()`, `fail(reason)` | Takes effect at the end of the tick |
| `objective(id, { cur?, target?, label?, done? })` | Changes a row and returns it |
| `spawnWave(def)` | Returns the enemies. Stops at 120 on the field |
| `startCradle(def)`, `hurtCradle(n)`, `healCradle(n)` | |
| `unlockRecord(id)`, `checkpoint()`, `rally(at)`, `scrap(n)` | |
| `relic(id, hero?)` | One hero, or the crew |

### 5.8 `campaignHelpers` (from `sim.js`, as `ctx.helpers`)

| Helper | Signature |
| --- | --- |
| `rand` | `(s)` |
| `nearest` | `(list, x, y, range, ok?)` |
| `visible` | `(s, observer, target, range)` |
| `spawnEnemy` | `(s, type, team, x, y, elite = null)` returns the enemy. `team` is whose Ember it wants |
| `spawnRing` | `(s, center, team, type, count, radius, eliteLast, avoidWalls)` |
| `addStruct` | `(s, type, team, cx, cy, ttl = 0)`: cells, not points |
| `removeStruct` | `(s, struct)` |
| `addFx` | `(s, kind, x, y, r, team, owner?)` |
| `dealDraft` | `(s, hero, cap = 6)` |
| `grantRelic` | `(hero, id, empower?)`: no `s` |
| `startDay`, `startNight` | `(s)` |
| `hurtEnemy` | `(s, enemy, dmg, team, owner, source?)` |
| `hurtHero` | `(s, hero, dmg, team, owner, chill = 0, source?)` |
| `hurtStruct` | `(s, struct, dmg, owner, team?, source?)` |
| `hurtEmber` | `(s, teamIndex, dmg, team, owner, source?)` |
| `heal` | `(s, src, hero, amount, charges)` |
| `revive` | `(s, hero, atEmber)` |

`owner` is a hero slot, or -1 for nobody. Heroes: slot = `team * 5 + k`.

## 6. Order of a tick

1. `campaignBegin`: campaign words in the inputs are done. If a cutscene plays, its time runs and the tick ends here: the match stands still.
2. The normal `step()`.
3. `campaignStepHook`: sky events, held clock, Ember safety, cradle, beacons, waves, `hooks.onStep`, `phase.onStep`, `hooks.onEvent`, triggers, objectives, speech.
4. Defeat is checked first, then the next phase, then victory.

**The cradle** rolls while a hero is within 130 of it: 0.5 of `speed` for one, 0.7, 0.85, 0.95, 1 for five, and half of that with an AI enemy within 110. It mends 4 health a second while carried and clear. The Tide goes for it, unless a hero is within 75 of that enemy.

**Defeat**: the Ember out ("The Ember went out"), the cradle broken ("The cradle fell"), `limit` passed ("Too late"), or `ctx.fail(reason)`. Then `s.phase` is `'over'` and `s.winner` is -1.

## 7. Bot directives

`campaignBotDirective(s, i)` returns one of:

- `{ x, y, stopAt = 40, transit = true }`: go there. `transit` goes straight there, shooting on the way.
- `{ call: 'defend'|'core'|'raid'|'heal'|'build'|'boss' }`: act as that ping. A player's own ping comes first.
- `null`: the bot's own judgement.

By default bots walk with the cradle, stand in `hold` rings, share out dark beacons, and go to the day's shrine, Core or raid. A hurt bot ignores the place. A mission's `directive(ctx, hero)` may answer for any hero, rivals too. `undefined` keeps the default; `null` means the bot's own judgement.

## 8. The server

### Messages from a client

`startCampaign`: every field but `t`, `missionId` and `key` is optional.

```js
{ t: 'startCampaign', key, playerName, passcode, missionId, difficulty, slotIndex, upgrades: [], relicVault: [],
  travelerPack, slot, heroKind, aspect, maxPlayers /* 1 to 5 */, public }
```

`store.launch(missionId, choice)` makes all but `key`, `playerName` and `passcode`. The largest one is under 2048 bytes (tested).

`campaignAction`: `{ t: 'campaignAction', action: 'triggerHorn', call: 'well' }`, or `action: { type, call }`.

| Action | Who | Does |
| --- | --- | --- |
| `advanceComms` | host | Next line |
| `skipCutscene` | host | Ends it, if `skippable` |
| `retryCheckpoint` | host | Back to the checkpoint, during play or after a defeat |
| `requestNext` | host | After a victory: the next mission, same room, same crew |
| `toggleTravelerPack` | host | For the **next** mission |
| `triggerHorn` | anyone seated | `hearth`, `well`, `raid`, or `level` where allowed. 10 seconds apart |

### Messages to a client

| Message | Fields |
| --- | --- |
| `roomJoined` | As for any room, plus `campaign: missionId` for the host |
| `joined` | `{ slot }`. **It comes again at each new mission**, and the slot may be on another team |
| `lobby` | As always. `out` marks the two teams that are not the mission's; `info.campaign` is the tag below |
| `campaignResult` | `{ action, ok, error?, call?, missionId?, phaseIndex?, travelerPack? }`. While the match runs, `ok` means "taken": the sim does it on the next tick |
| `campaignOutcome` | `evaluateCampaignOutcome`'s answer, to everyone in the room, each time a mission ends |
| `denied` | `why`: `bad` (no such mission), `key`, `full`, `not_host`, `campaign` (its mutators are fixed), `canon` (that hero needs the pack), `out` (that team is not in the mission) |

Errors of `campaignResult`: `no_campaign`, `bad`, `not_seated`, `not_host`, `paused`, `busy`, `nothing_said`, `no_cutscene`, `not_skippable`, `won`, `no_checkpoint`, `not_won`, `last_mission`, `over`, `no_such_call`, `cooling`, `tales_need_it`.

A room's tag in `rooms` and `info`: `campaign: { missionId, act, title, difficulty, travelerPack }`.

Co-op is an ordinary room. Friends join by its code (`?room=CODE`) and `join` with any slot of the mission's team, before or during a mission. If the host leaves, the host's role passes on. `skipDay` is refused while `clock` is `'held'`.

### Safety

The server rebuilds every field. Unknown ids go, and lists cannot repeat. What a player says they have bought or unlocked is taken on trust, as an Ember Stake is. The campaign has no leaderboard for that reason.

An action goes to the sim as a word in that hero's `ping` (`campaign_horn_well`), so a replay has it. A client cannot send such a word: `readInput` takes only `PINGS`.

## 9. Difficulty and outcome

| | Stake | Enemy health | Enemy damage | Tyrant health | Scrap | Cradle health | Salvage |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `keeper` | 0 | 0.75 | 0.7 | 0.65 | 1.25 | 1.35 | 1 |
| `veteran` | 1 | 1 | 1 | 1 | 1 | 1 | 1.25 |
| `iron_vow` | 4 | 1.2 | 1.15 | 1.2 | 0.85 | 0.8 | 1.5 |

The Stake's own rules come on top (Stake 4 armours Tyrants and adds 10% damage).

```js
evaluateCampaignOutcome(s) // null when it is no campaign
{ missionId, act, difficulty, outcome, medal, objectives, // of every phase played
  recordsUnlocked, upgradesEarned /* ids this mission opens for sale */, relicRewards /* not for bronze */,
  packUnlocks, salvage, failure, // null or a sentence
  stats: { seconds, kills, rivals, deaths, scrap, damage, healing, ember, nights, retries } }
```

Medal: gold for every optional objective and no retry; silver for half of them; else bronze. Salvage is `mission.salvage` x difficulty x 1, 1.25 or 1.5.

## 10. The saves

`createCampaignStore(storage)`: 3 slots under `emberhold-campaign-v1` in `localStorage`. Broken data becomes empty slots. An old bare save becomes slot 0.

| Method | Returns |
| --- | --- |
| `activeIndex`, `active()` | The index; a copy of the active slot, or `null` |
| `list()` | 3 rows `{ index, empty, name, difficulty, done, medals, records, active }` |
| `create(i, { name, difficulty, travelerPack })` | The slot. **Overwrites**: ask the player first |
| `select(i)`, `erase(i)`, `configure({ name?, difficulty?, travelerPack? })` | true or false |
| `isUnlocked(id)`, `nextMission()` | |
| `upgradeError(id)` | `null`, `empty`, `unknown`, `owned`, `mission`, `medals`, `salvage` |
| `buyUpgrade(id)` | `{ ok, salvage }` or `{ ok: false, error }` |
| `equip(ids)` | The Vault Relics taken |
| `recordResult(outcome, index?)` | `{ first, medal, salvage, records, relics, pack }` (what is new), or `null` |
| `launch(missionId, choice)` | The `startCampaign` message, or `null` if locked |
| `progress()` | `{ missions, records, ironVow }` over all slots |
| `exportCampaignBlock()`, `importCampaignBlock(block)` | The profile block or `null`; true or false. Importing merges, and twice is the same as once |

A slot: `{ name, difficulty, travelerPack, salvage, missions: { [id]: { medal, clears, best, ironVow, paid } }, records, upgrades, vault, equipped, pack }`.

**Profile.** Export: `trophies.exportProfile({ campaign: store.exportCampaignBlock() })`. Import: `const r = trophies.importProfile(text); if (r.campaign) store.importCampaignBlock(r.campaign)`. A profile without the block reads and writes as before.

**Guests.** `campaignOutcome` goes to everyone. A guest who has no active slot gets `null` from `recordResult`. That is right: show the debrief and save nothing.

## 11. Trophies

After `recordResult` and after an import, call `trophies.recordExternal('campaign_progress', store.progress())`. It returns the ids that unlocked. Sending it again is harmless.

| Id | Needs |
| --- | --- |
| `campaign_prologue`, `campaign_act1`, `campaign_act2`, `campaign_act3`, `campaign_complete` | Every mission of that act |
| `campaign_records` | The 12 records |
| `campaign_iron_vow` | `c12_citadel` won on `iron_vow` |
| `campaign_tales` | The 4 tales |

`observe()` gives no win, Stake or night trophy for a campaign match. There are 72 trophies now; `emberlord` needs 71 and the last title 72.

## 12. The client's modules (to build)

Names and shapes are locked so that `client.js` can be wired once. Each builder returns an object with `root`, `update(...)` and `destroy()`, as those in `hud.js` do.

**`campaign-ui.js`**

- `createWarTableUI({ container, store, art, callbacks })`: save slots, acts and missions, briefing, difficulty, crew size, upgrades, Vault, records. Callbacks: `onLaunch(message)` (add `key` and `playerName`, then send), `onFilm(id)`, `onClose()`.
- `createCampaignHudUI({ container, callbacks })`, `update(campaign, { isHost, slot })`: phase label, objectives, comms box, horn buttons. Callback: `onAction(action, call?)`.
- `createDebriefUI({ container, callbacks })`, `update(outcome, gains, { isHost })`: medal, objectives, rewards, the `victory` or `defeat` lines and `debriefing`. Callbacks: `onAction('requestNext' | 'retryCheckpoint')`, `onLeave()`.

**`campaign-cutscene.js`**

- `createCutscenePlayer({ container, callbacks })`, `update(cutscene, { isHost })`: letterbox, title, subtitle. `cutscene` is `undefined` when none plays. Callback: `onSkip()`.
- `cutsceneCamera(cutscene, from, dtMs)` returns `{ x, y }`. Pure. The client uses it in place of its own camera while one plays.
- The match stands still during a cutscene (`s.t` does not move). Do not predict movement, shots or builds then.

**`campaign-art.js`**: painters merged into `createArt`'s kit: `cradle(c, t)`, `beacon(b, t)`, `portrait(speakerId, x, y, size)`, `warTable(...)`. An unknown portrait must draw a plain one, not throw.

**`campaign-sound.js`**: `CAMPAIGN_SOUNDS`, `CAMPAIGN_THEMES`, and `campaignCues(prev, next)`, which is pure and returns sound names from two `s.campaign` values: phase change, objective done, new `comms.id`, beacon lit, cradle hurt, checkpoint, outcome.

**Films.** The four of kind `campaign` (`crossing`, `greenstep`, `hearthwell`, `citadel`) are not in `public/` yet. A film that does not load must be skipped at once.

**Speakers.** `comms.speaker` is a key of `SPEAKERS`. Take the name, title and colour from there. For an unknown key show the key itself.

## 13. Known limits

- A stretch played again after a defeat is not recorded. The replay ends at the defeat.
- In the Replay Theater, seeking back into the middle of a phase loses that match's checkpoint. If the player retried later in that phase, the replay drifts from there. Playing from the start is exact.
- `skipDay` is not recorded, in the campaign as anywhere else.
- A campaign action given in the same tick as a defeat is dropped. Send it again.
- What a slot has unlocked is checked in the browser only.
- `c01_landfall` is short as it stands (about 9 seconds for bots). Its pack should give it more.
- On `iron_vow`, bots alone lose some of `c07` to `c10`, `t03` and `t04`. That was without upgrades, Vault Relics or a player.
