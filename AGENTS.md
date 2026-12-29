# AGENTS.md

Guidelines for how coding agents and specialized subagents should work in Emberhold.

## Purpose & Reading Order

1. **`AGENTS.md` (this file)** — agent/subagent routing, wave-based parallel orchestration, exclusive file ownership, codebase invariants, git/server safety, and verification rules.
2. **`CLAUDE.md`** — engineering reference: commands, architecture, the rules that apply everywhere, and known limits.
   - **`.claude/rules/*.md`** — detailed notes for each area (sim, events, bots, netcode, client, campaign, meta, testing). Claude Code loads the matching ones by itself; every other agent must open them.
3. **`README.md`** — player-facing rules, controls, and modes.

Read `CLAUDE.md` and the matching file in `.claude/rules/` before changing simulation rules, netcode, HUD layout, or bot behavior. Keep this repository build-free and single-dependency (`ws`, Node v26).

## Specialized Subagents & Model Routing

Delegate when work spans independent modules or benefits from model specialization. Handle small, localized edits and minor review fixes directly without spawning a subagent.

| Agent / Model | Provider / Target | Primary Ownership |
| --- | --- | --- |
| **GPT-6.3-Astra** | `codex` / `gpt-6.3-astra` (reasoning: medium to xhigh, scaled to task complexity) | Core simulation (`public/sim.js`), stateless bot AI & balance (`public/bots.js`, `test/balance.test.js`), authoritative server (`server.js`), pure headless modules (`public/net.js`, `public/interp.js`, `public/gamepad.js`, `public/telemetry.js`), and synthesized Web Audio (`public/sound.js`). |
| **Claude Opus 5.5** | `claudeAgent` / `claude-opus-5-5` (effort: medium to xhigh, scaled to task complexity) | Standard Claude agent for 16-bit procedural pixel art (`public/art.js`), browser client/HUD/CSS/UX (`public/client.js`, `public/index.html`, `public/touch.js`), trophy/progression UX (`public/achievements.js`), docs (`README.md`, `CLAUDE.md`, `.claude/rules/`), and required `medium`-effort read-only review for any subagent that spawns child agents. |
| **Claude Fable 5.2** | `claudeAgent` / `claude-fable-5-2` (effort: medium to xhigh, scaled to task complexity) | Reserved **only** for the hardest, most challenging tasks requiring deep thought and analysis (to conserve Fable usage). |
| **Gemini 4 Neon** | `antigravity` / `gemini-4-neon` (high thought) | Read-only cross-model code reviews, bug/desync/security audits, and post-wave invariant checks. |

Rules for subagents:
- **No silent model fallbacks.** If a requested provider or model is unavailable, stop and report it rather than substituting another.
- **Nested subagents & mandatory review.** Subagents may spawn their own children when necessary, but if a subagent spawns another child, its work **must** be reviewed by a **Claude Opus 5.5 (Medium)** (`claudeAgent` / `claude-opus-5-5`, `effort: "medium"`) reviewer agent. Keep disjoint file ownership across any nested children as well.
- **Exact briefs.** Give every delegate its owned file list, exact exported names, snapshot fields, FX kinds, SFX names, and the targeted test command to run.

## Wave-Based Parallel Orchestration & File Ownership

Run multi-domain changes in waves so concurrent agents never edit the same file:

1. **Wave 1 — Parallel Foundations**
   - Assign strictly disjoint files across domains (for example: sim/bots/server, `public/art.js`, `public/sound.js`, and standalone pure modules with their matching `test/*.test.js`).
   - Lock down all cross-file contracts in the Wave 1 briefs upfront (export names, optional snapshot properties, FX event names, SFX identifiers).
2. **Wave 2 — Client Integration & Docs**
   - Start only after all Wave 1 tasks complete and their exports are confirmed.
   - Assign `public/client.js`, `public/index.html`, `test/client.test.js`, `README.md`, `CLAUDE.md`, and `.claude/rules/` to one owner so HUD budget, static checks, and docs stay coherent.
3. **Wave 3 — Review & Verification**
   - Run an optional read-only cross-model review (e.g. Gemini 4 Neon) for flat waves, and a **mandatory Claude Opus 5.5 (Medium) review** whenever any subagent spawned child agents, checking the combined diff and invariants.
   - Fix small findings directly; run full automated verification and balance checks after the last edit.

Coordination hygiene:
- **Wait reactively.** Do not poll running delegates with status calls, sleeps, or timers; act on completion notifications.
- **Isolate parallel checkouts when needed.** Use worktree isolation when concurrent tasks require separate branches or PRs; never create a child's worktree manually in the shell.
- **Do not duplicate work.** Never edit a file currently owned by a running delegate.

## Core Codebase Invariants

Every agent must preserve these invariants (enforced by tests and runtime contracts):

- **Determinism (`public/sim.js`, `public/bots.js`):** Use only the seeded RNG. Never call `Math.random` or read wall-clock time. Keep `botInput` stateless between calls.
- **Plain-JSON snapshots & `s.sv`:** Everything in game state must serialize cleanly with `JSON.stringify(state)`. Keep an inactive optional field `undefined` (JSON leaves it out); never `delete` it or add it late. Always add or remove structures through `addStruct` and the existing removal path so `s.sv` bumps and derived caches rebuild.
- **Authoritative server & client prediction:** The server is always authoritative (`readInput` rebuilds every client input). Prediction in `public/client.js` / `public/net.js` is visual and feedback only — damage, kills, healing, and Scrap change only from server snapshots.
  - Keep every `buildCost(..., h)` call in `public/client.js` ending in `, h`.
  - Keep `use = keys.has('KeyF')` in `public/client.js` and `<kbd>F</kbd>` in `public/index.html`.
  - Keep client prediction helpers (such as `relicMult`) matching `public/sim.js` (covered by `test/client.test.js`).
- **Browser UI, CSS & security (`test/client.test.js`):**
  - Do not build UI with dynamic `innerHTML`.
  - Zero raw hex/rgba color literals outside `:root` in `public/index.html`.
  - Use only spacing tokens from `{0, 2, 4, 8, 12, 16, 24}px` for paddings and gaps.
  - Keep exactly one `!important` (`[hidden]`).
  - Stay at or under **12% HUD coverage** at `1366×768`; re-check the `1292px` desktop breakpoint whenever widening the player panel or build bar.
  - Every `STRUCTS` entry must have a build button; every `$('id')` used in `public/client.js` must exist in `public/index.html`; every SFX played must exist in `public/sound.js`; every imported symbol must be exported.
- **Balance & tie-breaking:** Break ties geometrically (distance to mid-map or caller), never by hero slot or team index. Never silently relax `test/balance.test.js` bounds to hide a regression — report any intentional bound change and justify it.

## Git, Multi-Session & Server Hygiene

Multiple agents or sessions may share this working tree:

- **Stage explicitly by path:** `git add path/to/file`.
- **Never run** `git add -A`, `git add .`, `git commit -a`, `git reset`, or `git checkout -- .`.
- **Respect untouched work:** Leave unrelated dirty files, untracked review bundles, and other branches untouched, and mention them in your report. Do not commit unless the user asks.
- **No lingering local server:** Do not start or leave `node server.js` running unasked. If a task requires starting a temporary server, stop it before finishing and verify the port is closed.

## Verification & Honest Reporting

- **Subagents** run targeted Node tests for their owned files (for example `node --test test/sound.test.js`, `node --test test/art.test.js`, `node --test test/sim.test.js test/bots.test.js test/server.test.js`).
- **Coordinator** runs full verification after Wave 2 integration and any final fixes:
  - `npm test` (all unit tests plus quick classic and endless balance)
  - `node test/balance.test.js 60 1001` (tight 60-match classic balance check)
  - `npm run balance:endless` (endless mode balance check)
- **Report honestly:** Always separate what passed automatically (with exact test/balance output) from what was *not* verified on real hardware or in a live session (live speaker listening, physical gamepad input, live browser visuals, touch devices).
