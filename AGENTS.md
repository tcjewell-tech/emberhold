# AGENTS.md

Guidelines for how coding agents and specialized subagents should work in Emberhold.

## Purpose & Reading Order

1. **`AGENTS.md` (this file)** — agent/subagent routing, wave-based parallel orchestration, exclusive file ownership, codebase invariants, git/server safety, and verification rules.
2. **`CLAUDE.md`** — engineering reference: commands, architecture, the rules that apply everywhere, and known limits.
   - **`.claude/rules/*.md`** — detailed notes for each area (sim, events, bots, netcode, client, campaign, meta, testing). Claude Code loads the matching ones by itself; every other agent must open them.
3. **`README.md`** — player-facing rules, controls, and modes.

Read `CLAUDE.md` and the matching file in `.claude/rules/` before changing simulation rules, netcode, HUD layout, or bot behavior. Keep this repository build-free and single-dependency (`ws`, Node v26).

## Specialized Subagents & Model Routing

Follow `~/.agents/AGENTS.md` (and `~/.agents/ROLES.md` on demand) for global routing, thinking/effort levels, tiered reviews, and cost controls. Handle small edits (`<= 2 to 3` files, `< ~2` minutes) directly without spawning a subagent.

| Agent / Model | Provider / Target | Primary Ownership |
| --- | --- | --- |
| **Claude Opus 5.6 (default) or Claude Fable 5.2** | `claudeAgent` / `claude-opus-5-6` or `claude-fable-5-2` (`effort`: `medium` to `high`; `xhigh` only for hardest architecture or root-cause bugs) | Features, UI/UX, 16-bit procedural pixel art (`public/art*.js`), browser client/HUD/CSS/UX (`public/client.js`, `public/hud.js`, `public/theater.js`, `public/index.html`, `public/touch.js`), trophy/progression and campaign UX (`public/achievements.js`, `public/campaign*.js`). Prefer `claude-opus-5-6` by default for speed and cost; use `claude-fable-5-2` only for features/UI/UX, never for code reviews. |
| **Claude Opus 5.6** | `claudeAgent` / `claude-opus-5-6` (`effort`: `medium` read-only for reviews; `medium` to `high` for architecture/debugging) | Primary code reviewer, architecture, and hard root-cause bug hunting. |
| **GPT-6.3-Astra** | `codex` / `gpt-6.3-astra` (`reasoningEffort`: `medium` to `xhigh`; `high` for reviews; always set explicitly since Codex defaults to `low`) | Core simulation (`public/sim.js`), stateless bot AI & balance (`public/bots.js`, `test/balance.test.js`), authoritative server (`server.js`), pure headless modules (`public/net.js`, `public/interp.js`, `public/gamepad.js`, `public/telemetry.js`), synthesized Web Audio (`public/sound*.js`), and cross-provider second reviewer. |
| **Claude Sonnet 5.6 / GPT-6.2-Sol / Gemini Helium** | `claudeAgent` / `claude-sonnet-5-6` (`medium` to `high`), `codex` / `gpt-6.2-sol` (`medium` to `high`), or `antigravity` / `gemini-helium` (`thought_level`: `high` or `xhigh` only; never `low` or `medium` for coding) | Cheap-first for non-UI chores: docs (`README.md`, `CLAUDE.md`, `.claude/rules/`), unit tests, integration wiring, simplification, fact-checking, and small diff sanity reviews (`sonnet` `medium`). Escalate once to `claude-opus-5-6` or `gpt-6.3-astra` if cross-cutting or after 2 failed attempts. |
| **Gemini 4 Neon** | `antigravity` / `gemini-4-neon` (`thought_level`: `high` or `xhigh`) | Read-only cross-model code reviews, bug/desync/security audits, post-wave invariant checks, and cross-provider second reviewer. |

Rules for subagents:
- **No silent model fallbacks.** If a requested provider or model is unavailable, stop and report it rather than substituting another. Avoid superseded `claude-opus-5-5`, `claude-sonnet-5-5`, `gemini-4-carbon`, and `gemini-4-hydrogen`.
- **Always set thinking/effort explicitly** and state which model and level ran.
- **Flat waves by default & soft concurrency cap.** The coordinator spawns Wave 1 workers directly (aim for 3 to 5 concurrent editors). Do not spawn nested children unless explicitly allowed in the brief for a large standalone subsystem.
- **Cost controls.** Stop and report after 2 to 3 failed attempts on the same error; keep child reports under ~200 to 250 words (result, proof, blockers/unchecked).
- **Exact briefs.** Give every delegate its owned file list, do-not-touch files, exact exported names, snapshot fields, FX kinds, SFX names, whether nested children are allowed (default: no), and the targeted test command to run.

## Wave-Based Parallel Orchestration & File Ownership

Run multi-domain changes in waves so concurrent agents never edit the same file:

1. **Wave 1: Parallel Foundations**
   - Assign strictly disjoint files across domains (for example: sim/bots/server, `public/art*.js`, `public/sound*.js`, and standalone pure modules with their matching `test/*.test.js`).
   - Lock down all cross-file contracts in the Wave 1 briefs upfront (export names, optional snapshot properties, FX event names, SFX identifiers).
2. **Wave 2: Client Integration & Docs**
   - Start only after all Wave 1 tasks complete and their exports are confirmed.
   - Assign `public/client.js`, `public/index.html`, `test/client.test.js`, `README.md`, `CLAUDE.md`, and `.claude/rules/` to one owner (one Integrator at a time) so HUD budget, static checks, and docs stay coherent.
3. **Wave 3: Tiered Review & Verification**
   - Match review tier to risk (never use `claude-fable-5-2` for code reviews):
     - Small / routine diffs (< ~150 lines, no nested children): single `claude-sonnet-5-6` (`medium`) sanity check, or skip if automated tests cover it.
     - Normal multi-file PRs / flat waves: single `claude-opus-5-6` (`medium`, read-only) reviewer.
     - High-risk diffs (sim/netcode/server architecture) or nested-child waves: cross-provider pair in parallel, `claude-opus-5-6` (`medium`, read-only) plus `gpt-6.3-astra` (`high`, read-only) or `gemini-4-neon` (`high`, read-only).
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
