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
- So a bot's work never counts as the player's, `client.js` calls `observe` only when the seat is `confirmed`, has a `trophySnap` (null after join, close, refusal, new match) and uses `localPinged` (this player's own call). A structure has no builder, so it is ours when it appears where we ordered it (`orders`).
- Things earned outside a match come through `recordExternal`.
- A campaign match gives no win, Stake or night trophy. See `campaign.md`.
- A lore entry is found once, ever, and is kept in the profile string. `consumeLore` gives new ones after `award`.

## Replays
- Every non-sandbox match records inputs after the server builds them, before `step`, up to half an hour.
- The file keeps inputs rounded, so `tick` steps the live match with those same rounded inputs (`getLastInputs`). Without that a replay is not exact.
- The recorder keeps its deltas as JSON text to save memory. End one with `seal` on the server; `finalize` and `toObject` parse the whole file back into arrays, so leave them to the browser and tests.
- `createReplayPlayer` seeks from checkpoints and puts each through `reshape`.
- `parseReplay` refuses a bad file whole. Export of a live match is rate limited.
- Playback reruns `createGame` and `step`, so it is exact only while the match went through `step` alone. Skip day and sandbox commands are not recorded, so a replay drifts after one.
- `openReplay` refuses while the player is seated (the theater draws where the match would draw).

## Blueprints
- A stamp queues pieces that hand out one build order a tick, so each goes through `readInput`, the build predictor and `canBuild` like a hand-placed piece.

## Made challenges (`challenge-forge.js`)
- The definition travels in the `EHSC1.` code. The server decodes and cleans it itself and takes no client seed.
- Never ranked, no trophies: a player sets their own bar. `scenarioFor('forge')` needs a state, so the official medal store never takes it for a challenge.
- The code stores banned structures as bits in `STRUCTS` order, so add new structures at the end only.
- The Tide's direction is rolled as each enemy rises, so the minimap cannot show it sooner. Rolling it early would change every match's spawns, Book I included.
