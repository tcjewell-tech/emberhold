---
paths:
  - "public/client.js"
  - "public/index.html"
  - "public/hud.js"
  - "public/art*.js"
  - "public/sound*.js"
  - "public/touch.js"
  - "public/gamepad.js"
  - "public/telemetry.js"
  - "public/analytics.js"
---

# Client, look and sound

- **Art.** Everything is painted in art pixels (`PX` per world unit) on a small canvas scaled up by a whole number. Sprites and audio are procedural: no sprite or audio files in the game. Icons and key art in `public/` and `public/assets/` are the exception, and so are the films.
- **Hearing.** `hear` plays sounds from what changed between snapshots, using ids on shots and effects; the same differences set off sparks and camera jolts (`BOOM`).
- **Local only.** Sparks, shake, alarm and Screen shake setting live in the client, never in the state. Shake is off by default under reduced motion.
- **Mood** is `s.mood`, fixed at `createGame` (`s.seed` is the RNG state and changes constantly).
- **Kill feed** empties on another match, told by `mapSeed`, wave or clock going back, never `s.seed`. Feed it only this seat's match, not paused repeats.
- **Films.** The `.mp4` files in `public/` play in the `#film` dialog, client only. `firstFilm(id, done)` plays one this browser has not seen (never under reduced motion) and calls `done` however it ends. `cinematics/README.md` says how they are encoded.
- **Quick help** (`showHelp`) is written from the sim's own tables, so it cannot fall behind them. Keep it that way.
- **Kill feed place.** Under the corner on desktop. It is on the left on touch and during a mission, because the build bar or the mission strip has the right edge.
- **Touch.** `touch.js` makes the same input as the keyboard, so the sim and server cannot tell. On touch, aim and fire come from `botInput` (with `spend` false). Gestures are DOM-free machines, tested in `test/touch.test.js`. A blueprint long-press with none armed is an ordinary build press, begun late.
- **Settings** live in the client and `localStorage`, never the state. High contrast (`setPalette`) changes `TEAMS` colours in `sim.js` (no rule reads them), empties the sprite cache and adds a team shape.
- **FOV** presets snap to whole device pixels and the camera rounds so scrolling stays crisp without odd-size jitter.
- **Wheels.** The ping and build wheels share `wheel` in `client.js`, `sliceFromVector`, `radialWheel` and touch.js's long press. While the build wheel is open nothing fires or paints. A finger on our hero is also the stick until the wheel opens, or dragging from the middle would not walk.
- **Gamepad.** `poll` returns held values and rising edges; `pad` is null when idle so keys and mouse are untouched. With a sheet open, presses stop at `padPress`, and Tab and the game's keys do nothing (`modalOpen`). `createMenuNavigator` steps sheet focus; the hero select screen is not covered.
- **End screen.** The snapshot's `matchStats` is authoritative; without it the structure share is an estimate. Only `client.js` calls `analytics.js` and hands results to `hud.js`.
- **Trophies and telemetry** are fed only for a `confirmed` seat with a `trophySnap` (null after join, close, refusal, new match), so a bot's work never counts as the player's.
- **DOM builders** (`hud.js`, `theater.js`) keep formatting in pure functions that tests call.
- **HUD grid.** `#hud` is one CSS grid so panels cannot overlap; only panels take the mouse. `#corner` sits outside the grid and after `#scores` and `#end` in the page (a sibling rule hides it under them).
- **HUD budget:** 12% of 1366x768 for panels plus corner. Measured just under it with eleven build buttons, a full Relic row and a Trio crest, so there is no room left: whatever you add must take the place of something. The desktop breakpoint comes from the same measurement (see the stylesheet comment). Measure both after adding to the player panel or build bar, with Silkscreen loaded.
- **Biome overlays** (tide, belts, crystals) are drawn straight after `ground`, inside the camera's translate and under every unit. Their motion runs on the frame clock, not the match clock, so it is looks only: what a rule needs comes from the state.
- **Bunched sounds.** An effect kind that can come many times in one snapshot goes in `SPARING`. A new `addFx` kind needs a line in `FX_SOUND` (tested).
- **Stylesheet rules** (tested): no colour outside `:root`, spacing from the scale, one `!important`.
- **Music** is queued ahead on the audio clock so a late timer does not bend tempo. All output goes through a soft limiter.
- **No `innerHTML`**, `outerHTML`, `insertAdjacentHTML`, `eval` or `new Function` in `client.js`, `hud.js` or `theater.js` (tested).
- **Not tested.** Nothing runs the browser client automatically. Check drawing, HUD, lobby, ping wheel, kill feed, theater, scenarios and post-match tabs by playing.
