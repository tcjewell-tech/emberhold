---
paths:
  - "public/sim.js"
  - "public/content.js"
  - "public/content-thaw.js"
  - "public/maps.js"
---

# Sim rules

- **Tables.** `content.js` and `content-thaw.js` hold the expansions' tables and import nothing from `sim.js`. `sim.js` spreads them into its own (`HEROES`, `STRUCTS`, `ENEMIES` and so on), so a rule reads one table.
- **Object layouts.** The rule is in `CLAUDE.md`. Fields that only a scenario, the sandbox or a mission sets follow it too. `reshape(s)` gives a state back from JSON its layouts: a checkpoint retry and a replay seek use it. Zones, lore fragments and a team's `ping` have one layout for each of their own kinds.
- **Hero slots.** A slot is `team * TEAM_SIZE + k`, `k` a position in `HERO_IDS`; `teamOf(slot)` gives the team. `TEAM_SIZE` stays 5: all of `ALL_HERO_IDS` share those five places. `HERO_IDS[k]` is the slot's default kind, which bots play. `heroChoices` gives a slot another `kind` and `aspect`. Read numbers through `heroDef(h)` (the Aspect applied once, at load), never `HEROES[h.kind]`. Branch on `h.kind`, never the slot. Tests, server seats and client rely on this.
- **Shield field.** A Shield Generator (and a Forge) raises a nearby hero's `shieldMax`; it lingers after they leave but does not refill above their own max.
- **Arena.** Play is the circle `ARENA`; `WORLD` is still the rectangle the grid and ground image cover. `keepIn` and `LAND` keep units, shots, wrecks, building and pathing inside the circle.
- **Power-ups.** Gems come from the seeded RNG. A repeat adds time up to a cap. Goldrush and Ember Unity belong to the team (`T.goldrush`, `T.unity`), not the hero; `UNITY_BUFF` is read where each effect acts.
- **Upgrades.** A `build` of the same type on your own finished structure upgrades it: `canBuild` returns null until tier 3, `tryBuild` does it, price is `upgradeCost`. A structure that was never upgraded has `tier: undefined`, which keeps it out of the snapshot. No structure is added, so `s.sv` is not bumped. Each tier-3 power is read where it acts.
- The tier-3 Turret reach (+40) is also written in `client.js` for the build ghost ring. Change both.
- **Recycling.** Each structure keeps `cost` (Scrap paid) and `placedAt`; `refundAmount` is full for a few seconds, then decays, scaled by HP. An upgrade of a damaged structure keeps its old `placedAt`.
- **The client repeats upgrade sums.** `place` in `client.js` must give the health `tryBuild` will, a Bastion Resonance's third tier included; a test runs the two against each other. Change both.
- **Hearth Lamp.** It widens where a team may build and has a cap for each team. The client counts Lamps still on their way to the server, or a quick second click draws one the server refuses.
- **Aspects.** Index 2 exists only for the classic five. What a multiplier cannot say is in `extra`: read it with `aspectExtra(h)`.
- **Trio Resonance.** Read it from `computeTrioResonances`. It counts different Relics, so a repeated one adds nothing.
- **Core Blessing.** Only a whole capture sets `T.coreBuff` (not the dusk half). `heroSpeed` and `heroFireMult` read it from the match they are given, so the client must pass `latest` wherever it predicts; without it they give plain numbers.
- **Scrap drops** are wrecks with `drop: true`. A new one over the cap replaces the oldest drop no one is scavenging.
- **Role kits.** Speed timers `tempo` and `haste` go into `heroSpeed`, so the client's `follow` walks at them. Anvil's lunge (`vanguardLunge`) and Dart's `dash` are also run by the client, before the burst is drawn. Cog builds faster and `place` gives its stand-in the same wait.
- **Spikes** wear down at only part of what they deal, and dawn mends them half as much as other structures.
- **Triage.** `triage` is Patch's speed bonus toward a hurt teammate. It may read only the state and the move, because the client predicts with it. `heroSpeed(h)` alone gives plain speed.
- **Frost Pylon.** Slow and brittle are short timers on the enemy, renewed each tick. Pylons sit in the derived cache, rebuilt with `s.sv`. The number keys (then 0 and -) follow `Object.keys(STRUCTS)`, and a test wants a build button for each.
- **Maps.** The layout (`generateMap`) is derived from `s.map` and `s.mapSeed`, cached in the `WeakMap` as `mapTerrain(s)`, never in the state. Each feature is a trio turned a third round the arena so teams get the same. Ruin pillars go in the wall grid. `visible()` is the one sight test.
- **Ice** carries part of the last step over (`h.drift`); the client slides the same way because it walks with `moveHero`. Belts and flooded ground act there too, for the same reason.
- **Vents** recover the night clock from `s.dusk`, so a reloaded state agrees.
- **Convoy** opens on `convoyWindow` days; its escorts leave with it.
- **Ultimate rule.** Supernova and Orbital Beam save the caster's `h.ult` before their hits and restore it after. A shot sent back by Thorn Dome charges nothing. An Ultimate never charges the next one.
- **Zones.** New heroes' Q and R effects are timed records in `s.zones` with an `owner` slot.
- **Adjacency.** `structureAdjacencies(s)` is cached with derived data. A piece that finishes construction bumps `s.sv`, so links appear then. Rules read `structureAdjacencies(s).byId[st.id]?.effects`.
- **One-shot inputs** (`q`, `r`, `sprint`, `build`, `remove`, `ping`, `pick`, `reroll`) are read once; held fields are state.

## Balance changes

Numbers are the tables at the top of `sim.js`. Enemy growth with `level(s)` is `enemyScale` (steeper past level five, steeper again in Endless and Citadel).

Judge a balance or bot change with the harness: run `node test/balance.test.js 60 1001` before and after and compare the tables, then `npm run balance` for a fresh sample. Change a bound in `FULL` or `QUICK` only on purpose, and say why in the commit. Damage per minute settles in 12 matches; deaths need 60; team wins still swing by several.

To judge one bot rule, give one team the new `botInput` and the other two the old (keep a copy of the old `bots.js`), play every seed three times with the new seat rotating, and compare that team's wins with a third. A symmetric run says little.

A rule that takes the first of several equal candidates takes it by hero slot, so by team (this once gave Jade 95 of 215 Cores to Azure's 50). Break ties by something on the map. The harness's `Cores taken` line shows such bias quickest.
