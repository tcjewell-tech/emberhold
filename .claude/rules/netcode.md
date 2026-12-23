---
paths:
  - "server.js"
  - "public/net.js"
  - "public/interp.js"
  - "public/client.js"
  - "public/rooms.js"
  - "public/scenarios.js"
---

# Netcode and server

## Protocol
- Snapshots are whole-state JSON through one deflate stream per connection run by `server.js` and read by `createUnpacker`. Do not use the WebSocket's `perMessageDeflate`: Render's proxy strips it. Fields that change every tick on every entity cost more than their size suggests.
- `n` is the server tick and the client's clock (not arrival time). Each room counts from 0, so `n` jumps on a room change.
- `acks` is the last input `seq` heard per slot; a snapshot follows a tick, so held keys, Q and R of an acked input have run. `done` is the last input whose build and remove orders were tried (they queue one a tick).
- The client compares the server's position with its own predicted position at the time input `acks[slot]` went out, so lag is not read as error. It walks with the sim's `moveHero`.
- The server rebuilds every client input from scratch in `readInput`.
- A human sends `shoot` (one per volley drawn), not `fire`. `tick` holds `fire` until the sim's cooldown lets the volley go, so client and server count the same shots. Only a few orders wait, and they lapse while the hero is down or stunned. Bots return `fire`.

## Prediction
Only the picture is predicted, never an outcome. Damage, kills, healing and Scrap change only when the server says so.
- **Shots:** stand-ins drawn at once, stopped by the sim's `shotHit`. The server's copies are hidden, paired by count (a stand-in always exists first). A hidden copy stays hidden for a second after the server drops it, because the drawn world runs behind.
- **Builds:** drawn and Scrap counted at once (`mayBuild`, `place`); kept until the drawn world shows the real one; removed with its Scrap once `done` with no structure. The wait timer is only for a dead line. Upgrades: sent only on a press, matched on tier too, so the order is paid when the upgraded structure appears.
- **Q and R** (`cast`): sound, burst and cooldown at once; the stand-in cooldown ends at ack whatever the server decided; the server's copy is hidden (effects from a hero's Q or R carry `owner`; no other effect does). `canCast` is the sim's own gate.
- **Sprint** (`sprint()`, the twin of `cast`): refused locally when a sheet is open, paused, down, stunned, cooling or pending. `follow` walks at sprint speed at once. Prediction runs to the end of the server's `h.sprint`, seen a round trip late, so a slow line settles back at the end. On a controller, the left trigger or left stick click sprints.
- **Removes** (`createRemovePredictor`): hidden at once, back if `done` with it still standing. Cog's Sentry is predicted as a build.
- **Hidden tab:** `createHiddenFireClock` counts volleys earned by a held trigger, only while the tab is hidden.
- **Lag compensation:** `step` records hero positions, `rewindHitCheck` exists, the client sends `aimTick` and the server passes it on. Nothing calls `rewindHitCheck` yet: hits are judged where heroes are now.

## Client copies of sim rules (change both)
- `place` gives an upgrade stand-in the health `tryBuild` will, and Cog the same build wait (tested for health).
- `relicMult` repeats `relicBonus` for fire rate, shot speed, Q cooldown and build health (tested).
- Pass `latest` to `heroSpeed` and `heroFireMult`, or Core Blessing and Unity are missed.
- `follow` walks with `moveHero` and the predicted hero position, so Sprint, `tempo`, `haste`, Triage and ice match. `cast` runs `dash` and `vanguardLunge`.

## Connections and abuse limits
- A client makes a `key`; showing it again takes its seat back.
- Wrong passcodes and unknown room codes are limited per room and address, not per connection, so reconnecting does not reset the count.
- `addrOf(req)`: with `trustProxy` (Render) use only `cf-connecting-ip`, which the edge always writes itself. Read no other header: a client can write `true-client-ip` or the head of `x-forwarded-for`. **`trustProxy` must stay off on a server reached directly.**
- DNS rebinding: page and WebSocket are refused unless Host is an IP, `localhost` or `ownHost`. `anyHost` (Render, `--any-host`) lifts that.
- `tick` runs each room in a `try`: a room that throws ends alone.
- `maxPayload` caps a message; a flood is cut off.

## Rooms
- `MAIN` is hostless; a client that never names a room plays as before. A room's match starts on the first human and is dropped a while after the last leaves; a leaver's hero goes to a bot.
- A room view never holds the passcode or anyone's key.
- Mutators apply from the next match. `diffMutators` sends `createGame` only what differs from `MUTATOR_DEFAULTS`, so a Stake still sets day length.
- If the host cuts `teams` below a taken seat, `begin` unseats that player. A leaver re-counts the rematch vote, or the rest wait forever. Host passes on; empty rooms are dropped.
- On `roomJoined`, `leftRoom` and `kicked` the client resets its timeline, every predictor, `trophySnap` and `dropBorn`, since the new room's `n` is unrelated.
- A reconnect starts in `MAIN`, so the client names its old room (`was`) in `join`, with `roomPass` kept in memory only.
- In `MAIN` the roster picks are the client's own until `join` carries them, laid over lobby `heroChoices` for slots no human holds.

## Solo pause
- Allowed only with exactly one seat and a live match; a second join clears it. A paused server runs no ticks, drops inputs and repeats the same state with the same `n`.
- The client must send no input or `place` while paused (it would draw an order that never happens), and steps predictions by 0.
- `frozen` does not feed repeated snapshots to the timeline and makes a new one on resume. Without that the offset stays a pause behind and nothing interpolates for minutes.

## Leaderboards, scenarios, static files
- `finish` submits each seated human's run, `verified` because the server played it. A Daily Run ranks only near its date and without the house rules that make it easier (`HOUSE_RULES`).
- Boards are written to a temp file and renamed. An oversize file is set aside, not loaded or overwritten.
- `startScenario` makes an unlisted one-player room. A client `seed` is taken only for tutorial and sandbox: a challenge board ranks only server seeds.
- `sandboxCmd` works only in a sandbox match whose one seat is the sender's.
- The server serves only literal file names directly in `public/` with allowed extensions, plus images directly in `public/assets/`. A new asset type or folder needs that check changed.
