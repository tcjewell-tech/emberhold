---
paths:
  - "public/campaign*.js"
  - "test/campaign*.js"
---

# Story Campaign

A story mode over the same sim: 23 main missions in two books (Book I: `p1` to `p3`, `c01` to `c12`; Book II, 263 D.: `c13` to `c20`) and 6 Travelers' Tales (`t01` to `t06`), solo or co-op for 1 to 5 players.

## Files
- `campaign.js`: tables, engine (objectives, triggers, cradle, checkpoints, bot directives, outcome) and `createCampaignStore` (3 save slots in `localStorage`). It and `sim.js` import each other, so neither may read the other while loading.
- `campaign-prologue.js`, `-act1.js` to `-act6.js`, `-tales.js`, `-tales2.js`: mission packs. Each calls `registerMissionPack` as it loads.
- `campaign-lore.js` (Book II's part in `campaign-lore-act5.js`, `-act6.js`, `-tales2.js`): speakers, dialogue, Salvage Records. Lore text never goes in the state.
- Client only: `campaign-ui.js` (War Table, mission strip, debrief), `campaign-art.js`, `campaign-cutscene.js`, `campaign-sound.js`.

## Mission packs
- The server, the client and any test must `await loadMissionPacks()` before using a mission.
- Packs run inside `step`: no `Math.random` or clock (use `ctx.random()`), and everything remembered goes in `ctx.vars` as plain JSON.

## Hooks in other files
- `sim.js`: `createGame` with `opts.campaign`; `step` calls `campaignBegin` and `campaignStepHook`.
- `bots.js`: `campaignBotDirective`. A player's ping comes before the mission's call.
- `server.js`: the messages below. A campaign room's rules are fixed.
- `rooms.js`: the room's `campaign` tag and the profile's `campaign` block.
- `achievements.js`: progress comes through `recordExternal('campaign_progress', store.progress())`. A campaign match gives no win, Stake or "reach night N" trophy, no lore fragments and no Chronicles entries.
- `client.js`: nothing is predicted during a cutscene.

## Messages
- `startCampaign` is rebuilt by `sanitizeCampaignLaunch` and makes a room. From a campaign room's host it starts the next mission in that same room, which the per-address room limit does not count. Its `maxPlayers` is then the room's, so a launch without the War Table must send the room's own.
- Next Mission sends `startCampaign` from the host's save, so new upgrades and Relics come along. With no save it falls back to `requestNext`, which answers `doctrine` when the next mission needs one the room has not got. After `c16` the debrief itself asks for it, so a co-op crew stays in its room.
- **War Table on a debrief.** With others in the room (`hasCrew`) it opens over the debrief and nobody leaves: the host's Set out is the `startCampaign` above, and a friend may look and shop but not launch. Alone, it leaves the room as before.
- `joined` comes again at each mission, and the player's team may change.
- `campaignAction` is answered by `campaignResult`. All are host only, except `triggerHorn`, which anyone seated may send. During play it reaches the sim as a `campaign_*` word in that hero's `ping`, so replays have it.
- `campaignOutcome` goes to the room when a mission ends, and again to a player who sits down after that, so every reload on the debrief hears it. One who comes back only after the next mission began gets it inside `missed` (see `netcode.md`). Each browser saves its own, once for each `match` and save (`receipts`).
- A win goes to the save the mission was started from (`campSave`, a `place`), not to the active one: another tab may have changed that.
- A friend with no save has a `campSave` with no `born`. `startSave` begins one and records the mission in it, even one already won.
- A player coming back asks for the seat they had. If the answer is no, the client does not take another seat for them (`campAsked`): it may be another run or mission by now.
- A page that comes back after a dropped line sends `join` twice. The second is answered `denied` `seated`, which the client ignores.
- Unlocks are taken on trust. There is no campaign leaderboard.

## State
- `s.campaign` is set only in a campaign match. `s.campaign.rt` belongs to the engine and never goes on the wire.
- It follows the one-layout rule in `CLAUDE.md`, and so do its beacons.
- `clock: 'held'` means the day does not run out. Give it to every phase that can still be open after a dawn: without it the next night comes 60 seconds later, with its Tyrant.
- **Canon lock** (`canonLock`, on unless the Traveler's Pack is): only the classic five heroes and 12 classic Relics, no specialist enemies, no convoy, the three later structures disabled, and a Merchant's Anvil becomes a Blood Altar unless the mission names a shrine. A mission may let some of it back in with `works`, `risen` and `thawKit` (the Thaw's Relics and the five's third Aspect). Separately, 187 D. has no Frost elites.

## Doctrines and upgrades
- A doctrine (`DOCTRINES`) is asked for by, and acts in, Act VI, `t05` and `t06` only (`usesDoctrine`); `sanitizeCampaignLaunch` drops it anywhere else. The save keeps it, and `isUnlocked` keeps those missions shut without one.
- What acts while the match runs is read with `doctrineEffect(s, team, key)` or `holdEffect(s, team, key)`: 0 in any other match, and never a draw from `rand(s)`. The client asks `doctrineEffect` too, for the Hearth Lamp's rings and light.
- Cheaper works are the hero's own `buildMult`, on the wire, so `buildCost(kind, type, h)` agrees on both sides. Pass `h`.
- Rowers' Line runs the respawn clock faster and does not shorten the wait: some packs tell a fresh fall by `h.respawn` near `RESPAWN`.
- **Two tabs.** Every write of `createCampaignStore` goes through `change`: it reads the disk, makes the changes the storage refused before again, then the new one. An edit may run twice, so it must work from `data` and remember nothing. `born` names the campaign in a slot: a tab that knew another one there may not write to it, so a deleted or restarted save never comes back.
- A new field of a save slot goes in `cleanSlot`, `mergeSlots` and also `cleanCampaign` in `rooms.js`, or a profile string loses it.
- Who may be played is `missionHeroes(mission, travelerPack)`, for the launch, the server and the War Table alike. That a tale must give Kestrel, Loom or Vesper first is checked only in the War Table.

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
`campaign.test.js` covers the tables, engine, saves and server rooms. `campaign-playtest.test.js` plays every mission with bots (Act VI under the three doctrines in turn), headless and over the server; its server runs are in real time, so a busy computer can fail their time limits. Some checks in `campaign-films.test.js` need `ffprobe`.
