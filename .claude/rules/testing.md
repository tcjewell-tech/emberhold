---
paths:
  - "test/**"
---

# Tests

Node's built-in runner, no test dependencies. Most modules have `test/<name>.test.js`. `test/server.test.js` starts a real server on a random port with WebSocket clients (`newGame` is injectable to start from a prepared match).

Bot tests build a state by hand (place heroes, set `g.wave`, clear `g.wrecks`) and assert one `botInput` result, using `quiet()` and `heading()` in `test/bots.test.js`.

`assertSane` in `test/bots.test.js` fails when one kind of object has more than one layout (see `CLAUDE.md`). The campaign's tests are in `campaign.md`.

**Balance harness** (`test/balance.test.js`): bot-only matches on worker threads. It fails when a hero's damage per minute or deaths stray from the five's average, a team wins far from a third, or matches run too short, too long or never end. `npm test` runs a short fixed-seed set against wide bounds (`QUICK`) and an endless set (`ENDLESS`). A match count on the command line uses tight bounds (`FULL`) and prints a per-hero table. `--eclipse=<id>` keeps the normal bounds, so read a failure there as a measurement. Endless matches are most of its run time.

Change a bound in `FULL` or `QUICK` only on purpose, and say why in the commit.

**Browser client:** nothing automated runs it. `test/client.test.js` only checks its files against each other (parses, ids, sounds, build buttons, predictors reset on room change, `relicMult`, upgrade health, no `innerHTML`, style tokens). `test/art.test.js` only shows every painter runs without throwing, not that it looks right.
