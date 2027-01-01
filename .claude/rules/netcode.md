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
- A client is skipped while its last snapshot still waits in its deflate stream (`ws.z.writableLength`, which `bufferedAmount` does not count) or too much waits in its socket. Without that, snapshots piled up until a small host ran out of memory.
- `n` is the server tick and the client's clock (not arrival time). Each room counts from 0, so `n` jumps on a room change.
- `acks` is the last input `seq` heard per slot; a snapshot follows a tick, so held keys, Q and R of an acked input have run. `done` is the last input whose build and remove orders were tried (they queue one a tick).
- The client compares the server's position with its own predicted position at the time input `acks[slot]` went out, so lag is not read as error. It walks with the sim's `moveHero`.
- The server rebuilds every client input from scratch in `readInput`.
- Skip day is an input (`skipDay`) the server sets once the votes are in. `readInput` must never copy it from a client.
- A human sends `shoot` (one per volley drawn), not `fire`. `tick` holds `fire` until the sim's cooldown lets the volley go, so client and server count the same shots. Only a few orders wait, and they lapse while the hero is down or stunned. Bots return `fire`.

## Prediction
Only the picture is predicted, never an outcome. Damage, kills, healing and Scrap change only when the server says so.
- **Shots:** stand-ins drawn at once, stopped by the sim's `shotHit`. The server's copies are hidden, paired by count (a stand-in always exists first). A hidden copy stays hidden for a second after the server drops it, because the drawn world runs behind.
- **Builds:** drawn and Scrap counted at once (`mayBuild`, `place`); kept until the drawn world shows the real one; removed with its Scrap once `done` with no structure. The wait timer is only for a dead line. Upgrades: sent only on a press, matched on tier too, so the order is paid when the upgraded structure appears.
- **Q and R** (`cast`): sound, burst and cooldown at once; the stand-in cooldown ends at ack whatever the server decided; the server's copy is hidden (matched by kind and `owner`; pickups, cards and lore carry an `owner` too, for the trophies). `canCast` is the sim's own gate.
- **Sprint** (`sprint()`, the twin of `cast`): refused locally when a sheet is open, paused, down, stunned, cooling or pending. `follow` walks at sprint speed at once. Prediction runs to the end of the server's `h.sprint`, seen a round trip late, so a slow line settles back at the end. On a controller, the left trigger or left stick click sprints.
- **Removes** (`createRemovePredictor`): hidden at once, back if `done` with it still standing. Cog's Sentry is predicted as a build.
- **Hidden tab:** `createHiddenFireClock` counts volleys earned by a held trigger, only while the tab is hidden.
- **Lag compensation:** every aim goes out with the tick it was aimed at (`aimTick`). The server turns that into ticks ago, and each shot keeps it as `rewind` for life: rival heroes are tested where they stood that long before (`seenAt`), everything else where it is now. The client twin is the `blocked` test in `client.js`, which gives `shotHit` the drawn heroes. Change both.
  - A rival who went further than legs can since then, or was down, is judged where it is now. Otherwise a Dash would not save it.
  - Cinder's cone is compensated: it is too narrow to hold a strafing rival at any lag. Prism's rail pierces in a straight line, so it stays compensated.
  - Bounces (Ricochet, Bramble's chakram) and a Thorn Dome's reflection are not: the sim picked that direction, from where heroes are now.
  - A mission is never compensated, so Book I plays as it did.
  - `s.trail` is in the state because a replay seek needs it, and off the wire because it is large.

## Client copies of sim rules (change both)
- `place` gives an upgrade stand-in the health `tryBuild` will, and Cog the same build wait (tested for health).
- `relicMult` repeats `relicBonus` for fire rate, shot speed, Q cooldown and build health (tested).
- Pass `latest` to `heroSpeed` and `heroFireMult`, or Core Blessing and Unity are missed.
- `follow` walks with `moveHero` and the predicted hero position, so Sprint, `tempo`, `haste`, Triage and ice match. `cast` runs `dash` and `vanguardLunge`.

## Connections and abuse limits
- A client makes a `key`; showing it again takes its seat back. One key holds one seat: a second connection that sits down with it puts the first one out. Every way into a seat goes through `sit`, which sees to that.
- **The next page.** A page in a room leaves its seat behind (`storeSeat`) for a reload, Back and Forward, or the tab opened again, and the next page asks for it as after a dropped line. Each seat has its own entry. A tab takes only its own; a tab new to the game takes the last one left (a tab with no seat notes that too, so a reload of it takes nobody's). With it go the campaign save, the tutorial's ticks, the trophies unlocked and the toasts still waiting. It is asked for long after the server has given the seat up, because the refusal is what tells the player. `spare` is a seat the page leaves behind but does not ask for itself: in a draft (no match yet), or in a locked room whose passcode was not given. It is written only on `pagehide` and taken out as it is read. Never write it while the page lives: a second tab would find the key and push the first out. A browser that crashes, or a phone that kills the tab, leaves nothing.
- A server restart ends every match and run. Nothing is kept on the server, so the client can only say so (`MATCH_GONE`).
- Each match has a name (`rt.match`). A client sends the one it had (`matchId`) with the `join` after a dropped line. If that match is gone, the server answers `denied` with `restarted` or `ended` and starts nothing, and the client shows the reason (`MATCH_GONE`) at hero select.
- Wrong passcodes and unknown room codes are limited per room and address, not per connection, so reconnecting does not reset the count. A join with no passcode only asks whether the room is locked, and is not counted.
- `addrOf(req)`: with `trustProxy` (Render) use only `cf-connecting-ip`, which the edge always writes itself. Read no other header: a client can write `true-client-ip` or the head of `x-forwarded-for`. **`trustProxy` must stay off on a server reached directly.**
- DNS rebinding: page and WebSocket are refused unless Host is an IP, `localhost` or `ownHost`. `anyHost` (Render, `--any-host`) lifts that.
- `tick` runs each room in a `try`: a room that throws ends alone.
- `maxPayload` caps a message; a flood is cut off. `maxClients` and `maxPerIp` cap connections.
- One address may hold `maxRoomsPerIp` rooms. At the limit `roomFor` drops the one that has stood empty longest, and refuses (`denied` `rooms`) only when somebody is in every one.

## Rooms
- `MAIN` is hostless; a client that never names a room plays as before. A room's match starts on the first human and is dropped a while after the last leaves; a leaver's hero goes to a bot. Once it is over (the lobby's `over`), a new player's `join` starts the next match with their modes, and takes those on the end screen along, as Play again does. A `join` that names its `match` goes back to the end screen.
- A room view never holds the passcode or anyone's key.
- Players' names go out in the lobby (`names`, by slot), never in a snapshot or a replay. They are other people's text: `textContent` only.
- Mutators apply from the next match. `diffMutators` sends `createGame` only what differs from `MUTATOR_DEFAULTS`. Start Scrap and day length are `null` there (not chosen), so a Stake sets them until the host does, and a blank box gives them back. Show them through `matchMutators`.
- If the host cuts `teams` below a taken seat, `begin` unseats that player. A leaver re-counts the rematch vote, or the rest wait forever. The host's crown passes on when the host leaves.
- A host who leaves the end screen for the rules (`ws.rules`) has no seat, yet `again` takes them along. Where the vote needs them (a room of two), `waitHost` ends the wait after `grace`.
- **A dropped player's place** (`rec.away`, `hold`): seat, room for one more and crown are kept until one deadline, `grace` after the drop, whoever else comes or goes. Newcomers get `taken` or `full`. It ends early when they sit down, leave on purpose, or the host uses Kick (`release`). Kick by a stand-in frees an away host's seat but never their crown. A player removed while away is told at their page's first try to come back (`rt.kicked`), and the next join is their own wish. One address keeps no more places than `maxPerIp`, less its live connections. The lobby's `away` names the seats kept for others. MAIN keeps none: there a reload is a new key, which would be shut out of its own seat. For the same reason a page closed (1001) without a seat keeps none. One seated for a draft does keep it.
- **The end they missed** (`keepEnd`, `rt.ends`): as the next match begins, the last one's end (final snapshot, mission outcome) is kept for each of its players, seated ones too, since a dead line is found out seconds later. `enterRoom` sends it as `missed`, before anything of the new match, each time they come back, and it goes with their place. The client counts it once (`countMissed`): only for the match `playedIn` names, by `firstSight` and the save's receipts. Call `keepEnd` before anything moves the seats. Only the first end after they left is kept for one place: a later one is of a match they never played. A new line gets the open match's snapshots until the room answers, so the client drops every snapshot while it has a seat that is not `confirmed`.
- **An empty room** goes at once when its last member left on purpose and nobody is away. Otherwise it goes at one deadline (`linger`), which only sitting down clears: a visitor who never sits neither moves it nor ends the room early.
- On `roomJoined`, `leftRoom` and `kicked` the client resets its timeline, every predictor, `trophySnap` and `dropBorn`, since the new room's `n` is unrelated.
- A reconnect starts in `MAIN`, so the client names its old room: `matchRoom` in `join` when it held a seat, `was` in `joinRoom` when it had not picked one. `roomPass` is kept in memory only.
- A room with Draft on (`draft.js`): `join` only takes a seat until the host sends `startDraft`, so such a client has no slot and learns its seat from the lobby's `seat`. `play` (not `begin`) starts every next match, so a rematch drafts again. A seated member is found again by their key; anyone else who enters mid-draft is seated when the match starts. The draft's chance comes from the match's seed, on its own stream.
- In `MAIN` the roster picks are the client's own until `join` carries them, laid over lobby `heroChoices` for slots no human holds.

## Expedition rooms
- The run lives in `rt.expedition`, and `lobby` carries it with the slots that are `ready`. The Waystation is the time between two matches: the last stage's match stays in `phase` over until all are ready.
- All stages of a run share one `rt.match`, so a dropped line finds its seat whichever stage the run has reached.
- `expeditionActionError` is the one judge of an order, on the server and for the buttons. Orders have their own limit for each heartbeat, because each that works is told to the whole room.
- Whoever leaves must be counted out (`resolveReady`), or the rest wait for ever. One whose line dropped at the Waystation before they were ready is still waited for (`waits` of their place) until `grace` after their first drop there (`rt.waits`), however often the line comes and goes. One whose line dropped before the stage was won is waited for too, until the deadline of that drop (`finish`). The host has Kick for them, and for one who is there and does nothing. Nobody can Kick the host, so `watchHost` (called by every `tellRoom`) sends the run on after `hostWait` once the host alone is not ready; any order of the host's starts that wait afresh, `ready` off too (More time).
- A run's week comes from the server's clock. The client's own clock only names the board its sheet asks for. `saveBoard` drops boards older than five weeks.

## Solo pause
- Allowed only with exactly one seat and a live match; a second join clears it. In a room of one it outlives a dropped line: nobody else can come in, so the match waits for its player until `grace` runs out. A paused server runs no ticks, drops inputs and repeats the same state with the same `n`.
- The client must send no input or `place` while paused (it would draw an order that never happens), and steps predictions by 0.
- `frozen` does not feed repeated snapshots to the timeline and makes a new one on resume. Without that the offset stays a pause behind and nothing interpolates for minutes.

## Leaderboards, scenarios, static files
- `finish` submits each seated human's run, `verified` because the server played it. A Daily Run ranks only near its date and without the house rules that make it easier (`HOUSE_RULES`), with every team in it and on the default map. The open match drops a map asked for with it.
- Boards are written to a temp file and renamed. An oversize file is set aside, not loaded or overwritten.
- `startScenario` makes an unlisted one-player room. A client `seed` is taken only for tutorial and sandbox: a challenge board ranks only server seeds.
- `sandboxCmd` works only in a sandbox match whose one seat is the sender's. All rooms share one process, so `tick` holds the rest of a late wave back (`SANDBOX_ENEMIES`).
- A challenge has one hero for its player: every way into a seat goes through `seatIn`.
- The server serves only literal file names directly in `public/` with allowed extensions, plus images directly in `public/assets/`. A new asset type or folder needs that check changed.
