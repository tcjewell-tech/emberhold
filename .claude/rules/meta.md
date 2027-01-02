---
paths:
  - "public/achievements.js"
  - "public/lore.js"
  - "public/replay.js"
  - "public/theater.js"
  - "public/blueprints.js"
  - "public/scenarios.js"
  - "public/challenge-forge.js"
  - "public/forge-ui.js"
  - "public/rooms.js"
---

# Trophies, lore, replays, blueprints

## Trophies and Chronicles
- All progress lives in `localStorage` and the server is never told. It is checked nowhere: an imported profile (`EHP2.`, or the older `EHP1.`) is merged on trust (earlier unlock, higher count; a loadout is only ever added) or refused whole, and the server starts any Stake for anyone.
- So a bot's work never counts as the player's, `client.js` calls `observe` only when the seat is `confirmed`, has a `trophySnap` (null after join, close, refusal, new match) and uses `localPinged` (this player's own call). A structure is ours when it is new, or of a new tier, with our slot in `by`, the hero whose order its present tier was.
- Tabs share the one save. A save adds what this tab gained since its last write (`base`) to what is stored, so never write a count as it stands. The saves take turns under a browser lock held a moment past the write: without the hold, the next tab still read the old text.
- The first night seen from a seat is kept by match id and slot (`seats`), so a "reach night N" trophy outlives a dropped line and a newcomer gets none. The same record, also in `localStorage` for a reload, settles a win: ours only from a seat held since day 1 or through a dusk. It also holds the whole `run` (this match's own counts), taken back for the same match, slot and stage. `restoreRun` checks what it reads: a new field of `run` that is not a plain number or true/false needs a line there.
- Fortress Architect and Red Citadel are about what the team has standing, so a late player earns them at once. That is the owner's choice: leave it.
- A seat left on purpose, or lost to a kick, is forgotten (`leaveSeat`): the bot plays on, and its nights are not ours. A dropped line or a reload is not a leave.
- A count that other tabs brought to its target opens its trophy when the save adds them up, so the store tells the page through `onPooled`.
- A night is survived when the day follows, or when the match ends in the step of that dawn (a March, an Expedition's stage, Hollow Eclipse): the only sign of the second is `timer`, nothing at night and wound up by `startDay`.
- Things earned outside a match come through `recordExternal`.
- A campaign match gives no win, Stake or "reach night N" trophy (living to dawn counts). See `campaign.md`.
- A mission's script raises works, and draws the bursts of a Core, a Boss or Ember Unity for show. None of that is a player's: `observe` leaves out works with no `by`, and a script that upgrades a piece must clear its `by`.
- A made challenge and the sandbox give nothing at all: `observe` returns early for them. A trophy recorded from outside a match needs its own check (`blueprint_stamp`).
- `scenarioGolds` counts Gold runs, repeats too. The Gold trophies read `goldScenarios`, the list of which challenges, which `client.js` sends whole each time so older Golds count.
- `drafted` is the server's word on this match (`lobby.drafted`), never the room's rule: a host can change that for the next match. A call to Level counts when the team's fresh call has our slot (`levelAsk`): the server says yes before the sim picks one of two. `levelIn` holds the mission's `mapSeed`, so a call to Level lives through a checkpoint retry and does not carry to the next mission.
- First Thaw has its own row, not Act VI's: a friend in co-op can finish it without the rest of the act.
- A lore entry is found once, ever, and is kept in the profile string. `consumeLore` gives new ones after `award`.

## Replays
- Every non-sandbox match records inputs after the server builds them, before `step`, up to half an hour.
- The file keeps inputs rounded, so `tick` steps the live match with those same rounded inputs (`getLastInputs`). Without that a replay is not exact.
- The recorder keeps its deltas as JSON text to save memory. End one with `seal` on the server; `finalize` and `toObject` parse the whole file back into arrays, so leave them to the browser and tests.
- **Rules number.** Raise `RULES_VERSION` in `sim.js` with every change that makes the same seed and inputs play out differently. The Theater warns about a replay with another number or none.
- `createReplayPlayer` seeks from checkpoints and puts each through `reshape`.
- `parseReplay` refuses a bad file whole. Export of a live match is rate limited.
- Playback reruns `createGame` and `step`, so it is exact only while the match went through `step` alone. Anything the server adds to a match must be an input, and in the recorder's `FIELDS`: `tick` steps with what was recorded, so a field left out never reaches the sim.
- **Versions.** A bit's place in `FIELDS` is the format, so add at the end. A file is written as version 2 only if it uses a version 2 bit, so older browsers can still play the rest.
- **Highlights.** `findHighlights` is a generator, run a few milliseconds a frame. The player's own version fills its seek checkpoints on the way, which is what makes a jump to a highlight quick. Rival heroes score far above small fry, or streaks of skitters fill the list.
- `openReplay` refuses while the player is seated (the theater draws where the match would draw).

## Blueprints
- A stamp queues pieces that hand out one build order a tick, so each goes through `readInput`, the build predictor and `canBuild` like a hand-placed piece.

## Made challenges (`challenge-forge.js`)
- The definition travels in the `EHSC1.` code. The server decodes and cleans it itself and takes no client seed.
- Never ranked, no trophies: a player sets their own bar. `scenarioFor('forge')` needs a state, so the official medal store never takes it for a challenge.
- The code stores banned structures as bits in `STRUCTS` order, so add new structures at the end only.
- The Tide's direction is rolled as each enemy rises, so the minimap cannot show it sooner. Rolling it early would change every match's spawns, Book I included.
