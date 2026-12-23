# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Emberhold: a top-down browser game. Three teams of five heroes each guard an Ember; the last Ember standing wins. Bots play every hero no human picks. Matches run on the server, in the open match (`MAIN`) or in rooms. `README.md` has the player-facing rules and controls.

## Commands

```bash
npm install
npm start          # http://localhost:3000, this computer only (PORT env overrides the port)
npm run lan        # same, bound to 0.0.0.0: for a LAN, or as the start command on an internet host
npm start -- --lag=150 --jitter=40   # simulate a slow line (round-trip ms, extra ms each way)
npm test           # node --test "test/*.test.js"
npm run balance    # 60 bot-only matches from a random seed, every hero checked against bounds (under a minute)
node test/balance.test.js 100 4242   # the same for any match count and first seed; a seed repeats a run exactly
npm run balance:endless   # 12 bot-only endless matches from a random seed (about half a minute); `node test/balance.test.js endless 30 7` for any count and seed
node test/balance.test.js 30 1001 --eclipse=volatile   # any balance run with every Eclipse night under one Eclipse (blood_moon, iron_tide, ash_storm, volatile)
node --test test/bots.test.js                                     # one file
node --test --test-name-pattern="Anvil bot raids" test/bots.test.js   # one test
```

There is no build step, linter or bundler. The only dependency is `ws`. The code uses `import.meta.main` and `import.meta.dirname`, so it needs a recent Node (developed on v26). `.claude/launch.json` defines the preview servers `emberhold` and `emberhold-slow` (simulated lag), both on port 3000.

## Committing

More than one Claude session may be working in this folder at once. Stage only the files you changed, by name (`git add path/to/file`). Never `git add -A`, `git add .` or `git commit -a`: they sweep up another session's unfinished edits. A changed file you did not touch belongs to someone else: leave it alone and say so.

## Architecture

One code path: the server is always authoritative, solo play included. Humans and bots produce the same input object, and `step` takes one per hero slot.

| File | What it is |
|---|---|
| `public/sim.js` | Every rule. Pure and headless (`createGame`, `step`). The browser also imports it. |
| `public/bots.js` | `botInput`: bot decisions. |
| `server.js` | Serves `public/`, runs one match per room, sends state snapshots. |
| `public/client.js` | Only sends input and draws. |
| `public/net.js`, `interp.js` | Netcode and prediction, free of the DOM. |
| `public/content.js`, `maps.js` | Expansion tables; map layouts and terrain. |
| `public/rooms.js` | Rooms, mutators, profile string, leaderboard. |
| `public/scenarios.js`, `replay.js`, `blueprints.js`, `pings.js` | Tutorial and challenges, replays, blueprints, ping wheel. |
| `public/achievements.js`, `lore.js` | Trophies; Chronicles and lore fragments. |
| `public/hud.js`, `theater.js` | Client sheets (DOM builders). |
| `public/art*.js`, `sound*.js` | Procedural painting and sound. |
| `public/touch.js`, `gamepad.js` | Touch and controller input. |
| `public/telemetry.js`, `analytics.js` | End screen numbers. |

## Rules that apply everywhere

- **State is plain JSON.** The snapshot is `JSON.stringify(state)`. Derived data lives in a `WeakMap` in `sim.js`, rebuilt when `s.sv` changes.
- **Structures:** add with `addStruct`, remove through the existing path, and bump `s.sv`. Never touch `s.structs` directly.
- **Determinism:** the sim has its own seeded RNG. No `Math.random` or clock in `sim.js` or `bots.js`.
- **Heroes:** read numbers with `heroDef(h)`, never `HEROES[h.kind]`. Branch on `h.kind`, never the slot.
- **Hostility:** every hero, shot and structure has a `team`. AI enemies are hostile to all. No friendly fire; a team walks and shoots through its own Walls.
- **Client files** use no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval` or `new Function`.
- **Client prediction** repeats some sim sums. When you change a sim rule, check `client.js` for a twin.
- **`trustProxy`** stays off on a server reached directly.
- **Ties:** break them by map position, never hero slot (slot order favours a team).
- **Browser client has no automated tests.** Check it by playing.

## Area notes

Detailed notes are in `.claude/rules/`. They load when you read a matching file. Read them yourself if you plan work before opening code.

- `sim.md`: heroes, structures, maps, balance changes
- `events.md`: Eclipses, Core, Relics, shrines, bosses, modes, lore
- `netcode.md`: protocol, prediction, connections, rooms, server
- `client.md`: art, sound, touch, gamepad, HUD
- `bots.md`: bot behaviour and pings
- `meta.md`: trophies, replays, blueprints
- `testing.md`: test layout and balance harness

## Known limits

- Rooms have no accounts or ban list. A passcode is the only lock, and the room code limit only slows a search.
- Lag compensation is recorded but not used: hits land where heroes are when the server hears the shot.
- A predicted shot can differ from the server's, and on a line slower than a second may draw twice.
- A pause works for a solo player only.
- Leaderboards are in memory unless the server has `leaderboardPath`. Other progress is browser storage only.

The `architectural-review` skill (in the user's skills folder, not this repo) writes `*_codebase_context.md` bundles in the project root. Do not commit them.
