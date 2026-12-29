---
paths:
  - "public/campaign*.js"
  - "test/campaign*.js"
---

# Story Campaign

A story mode over the same sim: 15 main missions (`p1` to `p3`, `c01` to `c12`) and 4 Travelers' Tales (`t01` to `t04`), solo or co-op for 1 to 5 players.

## Files
- `campaign.js`: tables, engine (objectives, triggers, cradle, checkpoints, bot directives, outcome) and `createCampaignStore` (3 save slots in `localStorage`). It and `sim.js` import each other, so neither may read the other while loading.
- `campaign-prologue.js`, `-act1.js` to `-act4.js`, `-tales.js`: mission packs. Each calls `registerMissionPack` as it loads.
- `campaign-lore.js`: speakers, dialogue, Salvage Records. Lore text never goes in the state.
- Client only: `campaign-ui.js` (War Table, mission strip, debrief), `campaign-art.js`, `campaign-cutscene.js`, `campaign-sound.js`.

## Mission packs
- The server, the client and any test must `await loadMissionPacks()` before using a mission.
- Packs run inside `step`: no `Math.random` or clock (use `ctx.random()`), and everything remembered goes in `ctx.vars` as plain JSON.

## Hooks in other files
- `sim.js`: `createGame` with `opts.campaign`; `step` calls `campaignBegin` and `campaignStepHook`.
- `bots.js`: `campaignBotDirective`. A player's ping comes before the mission's call.
- `server.js`: the messages below. A campaign room's rules are fixed.
- `rooms.js`: the room's `campaign` tag and the profile's `campaign` block.
- `achievements.js`: progress comes through `recordExternal('campaign_progress', store.progress())`. A campaign match gives no win, Stake or night trophy, no lore fragments and no Chronicles entries.
- `client.js`: nothing is predicted during a cutscene.

## Messages
- `startCampaign` is rebuilt by `sanitizeCampaignLaunch` and makes a room. From a campaign room's host it starts the next mission in that same room, which the per-address room limit does not count.
- Next Mission sends `startCampaign` from the host's save, so new upgrades and Relics come along. With no save it falls back to `requestNext`.
- `joined` comes again at each mission, and the player's team may change.
- `campaignAction` is answered by `campaignResult`. All are host only, except `triggerHorn`, which anyone seated may send. During play it reaches the sim as a `campaign_*` word in that hero's `ping`, so replays have it.
- `campaignOutcome` goes to the room when a mission ends, and again to a player who sits down after that. Each browser saves its own.
- A page that comes back after a dropped line sends `join` twice. The second is answered `denied` `seated`, which the client ignores.
- Unlocks are taken on trust. There is no campaign leaderboard.

## State
- `s.campaign` is set only in a campaign match. `s.campaign.rt` belongs to the engine and never goes on the wire.
- It follows the one-layout rule in `CLAUDE.md`, and so do its beacons.
- `clock: 'held'` means the day does not run out.
- **Canon lock** (`canonLock`, on unless the Traveler's Pack is): only the classic five heroes and 12 classic Relics, no specialist enemies, no convoy, the three later structures disabled, and a Merchant's Anvil becomes a Blood Altar unless the mission names a shrine. Separately, 187 D. has no Frost elites.

## Retries
- `restoreCheckpoint` puts the match back as the phase began, but with the cradle (or with none, the Ember) whole. Ids and `s.sv` never go back, because the client and the caches go by them.
- `ease` takes a tenth off AI enemy health and damage for each retry, down to half. The first try is not changed. Keep both: without them a checkpoint taken with a hurt cradle was lost again and again on Iron Vow.
- The stretch replayed after a defeat is not recorded: the replay ends at the defeat. Seeking back into a phase in the Theater loses its checkpoint.

## Screen
- A cutscene has the screen: `body.scene` hides `#hud`, `#corner`, `#campaignHud` and `#killFeed`.
- A Tyrant's name card is drawn on the canvas and moves under any panel it would meet (`panels`, `panelBox`). On touch the build bar stands at its height.
- A trophy's toast comes in on the left during a mission, because the strip has the right edge.
- Film buttons carry `data-campaign-film`, not `data-film`: the page wires every `[data-film]` to `playFilm`, but these need `playCampaignFilm`.

## Tests
`campaign.test.js` covers the tables, engine, saves and server rooms. `campaign-playtest.test.js` plays every mission with bots, headless and over the server; its server runs are in real time, so a busy computer can fail their time limits. Some checks in `campaign-films.test.js` need `ffprobe`.
