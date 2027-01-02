---
paths:
  - "public/bots.js"
  - "public/pings.js"
  - "test/bots.test.js"
---

# Bot rules

- `botInput(state, heroIndex, spend, difficulty, reserve)` returns a human-shaped input and keeps no memory between calls. A number in fourth place is read as `reserve`, as the server sends it. The server lets bots build for every team but passes `reserve` for a team with a human, so it never drains the pool.
- The blueprint ends with every piece again marked `up: true` (guns first), then Relay, Mortar, Jump Pad. Pieces go up nearest mid-map first (a slot-order tie once biased teams).
- Judge a bot change with `node test/balance.test.js 60 1001` before and after. For one rule, give the new `botInput` to one team only, play each seed three times with the seat rotating, and compare its wins with a third.
- **Escape first.** `escapeHazard` overrides every other move.
- A Mortar's shell is dodged towards home, not away from its centre: that walked raiders into the base, Jade's most, whose raid route Amber's Mortar covers furthest.
- Bots back out of Volatile bursts they cannot afford (`BOMB_HP`).
- **Core.** In the tutorial bots leave it to the player unless pinged to it: a step there is taking it. Elsewhere Dart and Anvil go instead of raiding; Patch follows once a teammate is there. Anvil walks in and holds (`hold`); Dart and Patch fight from range as usual. A Patch tips into the ring (`tip`) only when its presence changes who leads and it is healthy enough; two thresholds stop it stepping in and out. Anvil gives the ring up when outnumbered and alone, broken-shielded or under half health (`lost`, `roam`).
- `transit` and `hold` send a bot straight past the firing band; `transit` also passes power-ups by.
- Guard posts (`post`) face mid-map per team: before that Amber took 43% of Cores.
- Until Anvil held the ring, two bot teams were never in it together and neither contest rule fired.
- **Targets.** `weakestHostile` breaks equal-health ties by distance, and `urgency` weights the rest: specialists count as more urgent, and a foe that shrugs shots off (an Aegis-Husk from the front, the Chorus in its Anvil stance) as less. Iron Leviathan turrets are shot first, and an Obelisk before the pack it hastens unless a foe is close.
- **Relic picks.** The Thaw's Relics sit at every third place of each list, so the older picks keep their order. A duo's bonus is counted in places: lengthen the lists and it must grow with them.
- **Kestrel's hook** is a finisher for a healthy bot, because it lands beside what it hits.
- **Pings.** `defend` counts as Ember under attack for every bot. `core` and `raid` send every roaming bot including Cog and Forge, and Cog stops building. `heal` and `build` send an unhurt Patch or Cog to the point; `boss` rallies unhurt bots. A hurt, exposed or defending bot finishes that first. Bots never send pings.
- **Pings in the sim.** `readInput` drops unknown words, and a bad `pingPos` drops only the spot. `T.ping` expires, and a team nobody called carries no `ping` in the snapshot.
- In a campaign mission `campaignBotDirective` may name a place or a call. A player's ping comes first, and a hurt bot looks after itself.
- Difficulty comes from `BOT_DIFFICULTIES[s.botDifficulty]`. Cinder counts as a front-liner, and Prism and Kestrel as strikers, for role logic.
