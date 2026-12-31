---
paths:
  - "public/sim.js"
  - "public/content.js"
  - "public/lore.js"
  - "public/march.js"
  - "public/expedition.js"
---

# Match events

## Eclipses
- `startNight` picks with the seeded RNG, never the one in `s.lastEclipse`. `s.onlyEclipse` forces one kind: the balance harness (`--eclipse=<id>`), a scenario or a campaign mission sets it.
- Read a multiplier with `eclipsed(s, key)`. Anything that is not a multiplier goes in `ECLIPSE_HOOKS` by the moment it happens.
- Volatile bursts hurt other AI enemies only partly and no Ember: chains happen only through enemies already hurt, so a wave does not clear itself. A chain is a queue drained in the first burst's call, so length costs no stack.
- A death inside a chain pays plain bounty: `hurtEnemy` adds Eclipse extra Scrap only while `chain` is empty. `owner` cannot tell them apart (Turret and Spikes kills are also `owner: -1`).
- Ash shield grows faster per level than the Volatile blast, because it is measured against enemy health (which grows) and the blast against hero health (which does not). Table values are first-night values.
- Any new AI damage to a structure must multiply by `eclipsed(s, 'structDmg')`.
- `upcomingEclipse` draws from `s.mapSeed` and the wave, not the match RNG, so `startDay` can ask about the coming night (for the Solar Flare day before it, `s.solar`).

## The Core
- Appears on every other day from the second, mid-arena (in front of the Ember in a Citadel), one a day; `startNight` removes it.
- `coreContestants(s)` is the one test of who is in the ring. Both `updateCore` and the client's ring colour use it.
- A team alone fills it, after running down a rival's progress. Contested, the team with more heroes still has it, more slowly. A tie holds it. Empty drains it.
- At dusk a team that leads with its own progress half way or more gets half the reward; never for leading over a rival's progress.
- Bots turn for home before dusk, so the dusk half is for players. The ring is wide so a gun hero has room to move inside it.

## Relics, drafts, elites
- No draft on day 1. Under the Relic cap a draft; at the cap a Mastery Draft.
- A draft is never taken for a hero. It stays open, and one dealt meanwhile is queued (`h.pendingDrafts`; `h.pendingCaps` stays off the wire).
- A rule reads a Relic through `hasRelic`, `relicBonus` (multiplier) or `relicFlat` (amount), a Duo through `hasDuo`. New-table Relic numbers sit in `stats`, read with `stat()`. That way empowerment (Cursed Forge) scales them.
- `relicMult` in `client.js` repeats some of these sums for prediction and must agree (a test checks).

## Shrines
- Days without a Core, from the third. Fills only while one team is in the ring.
- Merchant's Anvil takes the first `ok` quote of `evaluateMerchantOffer`; with none it holds progress full and asks again.

## Bosses
- Every fifth night, one of `BOSS_IDS` in order, per standing team. `ENEMIES[type].boss` is the one test of a boss.
- Each carries its countdown in the snapshot; the client's `WINDUP` table draws the warning.
- Twin Moon's small Colossi carry `e.mini` and do not count as a boss for trophies or lore.

## Endless and Citadel
- Endless ends only when no Ember is left, and difficulty climbs at half pace.
- Modes come from `join`; `begin` in `server.js` cleans them. Citadel: only team 0, the server refuses other seats. Daily: seed is the client's UTC day. Stakes: rules read `s.stake >= n`, so each includes those below. Which Stakes a player may pick is checked only in the client.

## The Cradle March
- `s.march` is the Cradle, `undefined` when the mode is off. The track and Anchors are derived (`trackPoint`, `openAnchors`), never state.
- **Ask `emberOf(s, team)` for the Ember a team keeps or an AI enemy wants.** `T.ember` in a March is a cold Hearthstone that nothing may hurt.
- `march.js` and `sim.js` import each other, so `march.js` may read `sim.js` only inside functions.
- `opts.march` is not in the server's `mode`: `begin` lays `mode` over the state, which would replace the Cradle with `true`.
- In a March every team shares one flow field, made again when the Cradle changes cell.
- A leg counts as 1100 long for every team, although Amber's is 1% shorter, so nobody pays for the map.
- Draws come from a break on the last night. The Tide's `power` and the Cradle's `hp` set how many; hauling speed sets how many are won at the Hearthstone.
- Bots leave rival heroes alone at night while the Tide is in sight, and go back to the Cradle in threes. Without both, each died about 33 times a match (about 18 with them).

## Expedition
- A run is a plain record in `expedition.js`; each step returns a new one, and `loreHash` of the run's seed makes every choice. `opts.expedition` alone makes a stage, so a stage's replay needs nothing else.
- `s.wave` counts the nights of the whole run (stage 2 starts at 3), so the Core, Shrine and Eclipse calendars go on by themselves. `stageLabel` gives the words.
- Rules read a Blessing or a Vow through `runMult`, `runSum`, `hasBlessing` or `hasVow`, which are neutral in any other match.
- Difficulty is the `LEVELS` table, not `level`'s own climb: each stage starts on bare ground, and a steady climb ended nearly every bot run on night 7. `SUPPLIES` is there for the same reason.
- A cleared stage ends with `winner` 0. It is not a won match: trophies and the last film leave it out.
- A draft still open at a stage's end is owed (`kit.drafts`) and dealt on the next stage's first day.

## Lore Fragments
- `s.lore` is `undefined` when there are none. A campaign mission lays none.
- `lore/canon.md` wins over any entry. What its section 18 names of the expansion is canon. The rest is outside it, so those entries are written as hearsay from the boats.
- Every place and chance is `loreHash(s.mapSeed, salt)`, never `rand(s)`, so fragments take nothing from the match RNG and a seeded match plays as it did without them.
- A pickup's `lore` effect carries the taker's slot and a `tag` `<src>` or `<src>:<ref>`; the achievement store reads that tag.
