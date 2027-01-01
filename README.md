# Emberhold

![Emberhold key art](public/assets/art-desktop-banner.png)

**[Play now](https://emberhold-n0ej.onrender.com)** in your browser. The server sleeps when nobody is playing, so the first load can take a minute.

Three teams (Amber, Azure, Jade) each guard an Ember. AI enemies attack every Ember each
night; rival heroes can attack at any time. The last Ember standing wins. Bots play every
hero nobody picks, and bot teammates build a base with your team's Scrap, as you can too.
Each dawn your hero drafts a Relic, so no two matches play the same. A match is played on one
of seven maps, in the open match every server has or in a room of your own. Emberhold can also be installed as a web app on mobile and desktop (with adaptive icons, splash art, and a manifest).

The story behind it all (where the Ember came from, who the five heroes are and why three
teams fight over one fire) is in [the lore](lore/README.md). You can play it in the
[Story Campaign](#story-campaign).

## Heroes

Every team has five places. Bots play the five classic heroes below, one in each place. A player
takes any of eleven heroes for their place (the five classic ones, Cinder, Prism, Bramble, Loom,
Vesper and Kestrel), each in one of two or three **Aspects**, chosen on the hero select screen. **Play** on the chosen hero's card takes an open seat on the team with the fewest players; in a match already under way, one whose bot plays that hero.

| Hero | Role | Passive | Q | R |
|---|---|---|---|---|
| Anvil | Vanguard | A 100-point shield that refills after 4 s unhurt | **Shockwave**: lunges 95 units, then knocks back and stuns hostiles round it, and slows and taunts AI enemies | **Fortify**: 6 s of 75% less damage, drawing and slowing nearby AI enemies |
| Dart | Striker | Scavenges 2x faster; 15% more damage to Spitters, elites, bosses and rivals | **Dash**, then **Tempo**: 25% more gun damage and 15% more speed for 2.5 s | **Overdrive**: 6 s of double fire rate |
| Patch | Medic | **Triage**: 20% faster towards an injured teammate | **Mend**: heals 75 round it, clears stun and chill, and gives **Haste**, 20% more speed for 2.5 s | **Second Wind**: revives downed teammates and fully heals the team |
| Cog | Engineer | **Tinker Aura**: nearby Turrets, Flame Mortars, Arc Beacons, Pylons and Generators run 15% faster; builds for 25% less, in 30% less time | **Sentry**: a free Turret for 20 s | **Overclock**: repairs your structures and runs them at 2x for 8 s |
| Forge | Support | A 50-point shield field for itself and teammates beside it | **Reforge**: repairs structures by 110, **tempers** them (20% less damage for 5 s, a cyan rim) and gives allies 25 shield | **Aegis**: 6 s of half damage for your team and 35% less for your structures |
| Cinder | Pyromancer | **Flamethrower** (235 range) sets foes burning, 8 a second for 2 s, renewed by every hit | **Flame Wall**: a 240-wide line of fire for 4 s that burns whatever crosses it | **Supernova**: a ring that sweeps out 420 units and detonates every burning foe it reaches for 65, with 28 to those beside it |
| Prism | Marksman | **Railgun** (44 a shot, 640 range) pierces two more targets | **Decoy Blink**: blinks 160 forward and leaves a decoy for 3 s | **Orbital Beam**: marks a lane 760 long and 96 wide, which is struck for 155 after 0.7 s |
| Bramble | Controller | **Chakram** bounces to two more foes nearby | **Snare Mine**: a trap that roots foes within 105 units for 1.8 s, and for 4 s they take 20% more damage | **Thorn Dome**: for 6 s, a dome 175 units round that turns hostile shots back at its edge for 70% of their damage |
| Loom | Controller | **Undertow**: casting Q makes teammates nearby 18% faster for 2 s. Its lance pushes foes back and **soaks** them: 15% more damage from Frost and Arc for 3 s | **Breakwater Surge**: a wide wave that knocks foes back for 18, clears enemy ground zones and gives allies 20 shield | **Maelstrom Well**: for 5 s, a vortex 190 units round drags foes in and deals 14 a second |
| Vesper | Bio-Alchemist | **Symbiosis**: structures and Rootlings within 180 units mend 4 a second. Three hits of pollen burst for 20 and heal teammates there by 8 | **Seedling Pod**: grows a Rootling (two at most, 18 s) that chases foes and bursts into healing mist | **Canopy Bloom**: for 7 s, a field 200 units round heals allies 12 a second, roots foes that enter and stops Breakers tearing structures |
| Kestrel | Aerial Skirmisher | **High Ground**: no sliding on ice, sees 50% further into brush, and 12% more damage for 3 s after a Jump Pad or a Tether | **Harpoon Tether**: pulls Kestrel to a friendly structure that blocks the way (not Spikes or a Jump Pad), a pillar or a foe up to 340 units off. A foe takes 22 and is marked for 4 s: 20% more damage | **Provident Salvo**: three shells along your aim, 90 each. The last leaves a 20 Scrap crate |

An Ultimate's own hits never charge the next one: Supernova, Orbital Beam, Thorn Dome, Maelstrom Well and
Provident Salvo can hit a whole pack without paying for themselves.

Each hero has two Aspects, and the five classic heroes a third. The first is the hero as above; the
second trades some numbers for others:

| Hero | First Aspect | Second Aspect |
|---|---|---|
| Anvil | Bulwark | **Battering Ram**: lunges 40% further, 15% more gun damage at 85% range; Fortify 25% shorter; 10% less health, 10% faster |
| Dart | Runner | **Outrider**: 20% more range and 10% more damage at 85% fire rate; Dash 20% sooner; Overdrive 20% shorter; 5% faster |
| Patch | Triage | **Field Medic**: Mend reaches 25% further and comes 20% sooner but heals 20% less; 10% less gun damage; 10% more health |
| Cog | Tinker | **Machinist**: Sentries have 40% more health and last 25% longer, but come 25% later; Overclock 25% shorter; 10% faster fire; 5% slower |
| Forge | Armorer | **Siege Smith**: Reforge repairs 40% more over 80% the reach; Aegis 25% longer; 20% more health; 10% less gun range; 10% slower |
| Cinder | Kindler | **Firebreak**: a 30% wider flame and a 40% wider, 25% longer Flame Wall; 15% less damage; Supernova 20% less, splashing 30% wider; 5% slower |
| Prism | Lancer | **Parallax**: 40% faster fire at 75% range and 80% damage; blinks 25% further, but the decoy lasts 30% less; a 25% narrower Orbital Beam that lands sooner; 5% faster |
| Bramble | Briar | **Hedge Warden**: roots 30% longer, Thorn Dome 25% wider and 15% longer; chakrams bounce 15% further for 15% less damage; Snare Mine back 10% later; 5% slower |
| Loom | Tidebreaker | **Riptide**: a 25% narrower Surge that pushes 20% further and comes 20% sooner; a 20% wider, 20% shorter Well; 10% more range at 90% damage; 5% faster |
| Vesper | Grafter | **Blightwarden**: 15% more gun damage at 90% range; Rootlings have 30% more health and hit 40% harder, but come 10% later; Canopy Bloom heals 25% less and roots 40% longer; 10% more health |
| Kestrel | Skyhand | **Spotter**: a Tether 20% longer and 15% sooner; a 20% wider Salvo for 15% less; 15% more range at 85% damage; 5% less health |

The third Aspect adds something new:

| Hero | Third Aspect |
|---|---|
| Anvil | **Gatekeeper**: Shockwave lunges half as far, sweeps a wide cone in front of you, and raises a 60-point barrier for 3 s; 12 damage back at whatever strikes you in melee; a 10% slower sprint |
| Dart | **Harpoonist**: 25% more range at 85% fire rate, and shots pierce one foe; a kill adds 1.5 s to Tempo |
| Patch | **Botanist**: Mend leaves a blossom that heals 10 a second for 3 s; Triage answers a teammate under 70% health |
| Cog | **Bargewright**: Sentries make structure links; Overclock also drives the Scrap Relays near that Cog, 35% faster, and its Flame Mortars 35% faster on top of the 2x |
| Forge | **Ringmaster**: Reforge passes half its repair to the structures beside each one it mends; Aegis gives the Ember 60 health |

## Maps

The arena is round, ringed by water. Each match is played on one of seven maps; pick one on the hero
select screen (Random lets the server choose; a Cradle March then plays Glacier Basin).

| Map | What is different |
|---|---|
| Glacier Basin | Frozen pools: a hero on ice keeps its speed through turns and slides before it stops |
| Sunken Ruin | Stone pillars block movement and sight, with bridges across the causeways |
| Cinder Caldera | At night the vents in the outer lanes glow for 2 seconds and then erupt, every 12 seconds: 28 damage to heroes and 48 to AI enemies within 96 units |
| Overgrown Spire | Tall brush hides a hero from rivals more than 112 units off and shortens how far AI enemies notice it; three groves heal 8 health a second while one team alone holds them |
| The Sunk Marches | Low flats flood at night and slow whoever wades in them by 30%. The stone viaducts stay dry |
| The Provident Deck | Belts carry whoever stands on them. At night cranes drop crates on the marked pads, with a 1.5 second warning: 45 damage within 80 units, and a small wreck to scavenge |
| The Hearthvein Rift | Every 8 seconds at night, a crystal with one of your finished structures within 120 units heals your heroes near it by 10 and gives them 15 shield. Living fissures mend 3 health a second |

## Run

```bash
npm install
npm start
```

Open http://localhost:3000 and pick a team and hero. To let others on your network join,
use `npm run lan` and give them the address it prints.

### On a phone or tablet

Turn it sideways and drag anywhere to move. Your hero aims, fires and scavenges wrecks by
itself, choosing targets the way the bots do, so your thumbs are free to move and build. Tap
Q and R for your ability and ultimate, and the Shift button beside your health bar to sprint.
A faint ring shows how far your gun reaches.

Settings offers two ways to build on a touch screen:
- **Drag to place:** drag any of the eleven pieces onto the ground and let go (Remove switches to
  removing). A long press of the building finger stamps the Blueprint you have chosen there; with none chosen
  it builds as a tap does.
- **Auto-build:** one button builds the next piece of a ready-made base around your Ember.

Rest a finger (not the move thumb) for about half a second to open the ping wheel, slide it to a
call and let go. Rest a finger on your own hero for the build wheel: slide to a structure, let go,
then build as above. Three fingers down show the scoreboard.

## Play over the internet

The game is built to play over the internet: each player uses about 40 KB/s, your own hero
answers your keys at once whatever the lag, your shots, the structures you place or remove, Cog's
Sentry and Dart's Dash happen on screen at once too, with Auto-fire on your gun keeps firing in a hidden tab, and a dropped connection reconnects by itself and gives you your hero back (an empty
match is kept for 60 seconds). If your match ended while your line was down, its result still counts when you
are back within those 60 seconds, even if the others have begun the next one. A shot at a rival hero is judged by where you saw them when you aimed,
up to a sixth of a second back, so on a slow line you aim at what you see. It never reaches past
cover, a rival who has dashed away is safe, and Ultimates and shots at anything else land when the
server hears them. A room's host can turn this off (lag compensation).

The server has to run somewhere the other players can reach. Start it with `npm run lan`,
which listens on every network interface, on the port in the `PORT` environment variable or
3000. Served over HTTPS, the page switches to a secure WebSocket by itself.

Players reach the server by its IP address or the computer's own name. On a host they reach by
a domain name, start it with `npm run lan -- --any-host` (on Render this is automatic).

Anyone who has the address can join the open match. For a game of your own, make a room (below).

To feel what a slow connection is like before you put it online:

```bash
npm start -- --lag=150 --jitter=40
```

`--lag` is the round trip in milliseconds; `--jitter` adds up to that many more each way.

## Rooms

Every server has the open match, and up to 31 rooms beside it, each running its own match. The
room browser on the hero select screen lists the public ones. **Create** a room with a name, an
optional passcode, public or unlisted, and a map; it gets a four-letter code. Others join from the
list (a locked room asks for its passcode). **Copy link** copies the page's address with
`?room=CODE` on the end: opening it joins that room, asking for a name if you have not set one, and for the passcode if it has one. Whoever
makes a room is asked for a name too. Names show in the scores, on the end screen, in the squad panel and in the kill feed. An
unlisted room is reached only by its link.

The player who made the room is its host and sets its rules for the next match (mutators): one, two
or three teams (one is a Citadel), starting Scrap (0 to 500), day length (15 to 120 seconds), rival
heroes on or off, bot skill (Casual, Standard or Veteran), the map, Endless, the Cradle March, the
Stake, a fixed seed,
lag compensation, and how many players fit (up to 15). The host can remove a player. When the match
ends, Play again is a vote: more than half the room starts the next match with the same heroes and
seats. A host who went to **Main menu** to change the rules comes along in the old seat; if only the host's
vote is missing, the match starts after 60 seconds. A player whose team the host has removed goes back to hero select when the next match
starts. When the host leaves, another member becomes host; a host whose line only dropped is the
host again on coming back within 60 seconds. A dropped player's seat is kept for those 60 seconds, unless
the host removes them: then they are told so, and may join again. **Leave** goes back to the open match.

With **Draft** on (off at first), the match does not start when the first player sits down. Everyone
takes a seat, then the host presses **Start draft**:

1. A vote between three of the maps (20 seconds; the match's seed breaks a tie).
2. With two or three teams, each team that has a player bans one hero for everybody.
3. Picks, in seat order that snakes between the teams, 20 seconds each. No team has a hero twice.
   Out of time, you get the hero you were pointing at if it is free, else the first free one.

Bots take the other seats at the end. Someone who joins during a draft watches, and gets a bot's
seat when the match starts. A player who drops or reloads is not waited for, but keeps their seat. A rematch drafts again.

## Loadouts

Save up to 8 named picks under the hero cards: hero, Aspect, a blueprint and the title you wear.
Click one, on hero select or in a draft, to use it. If part of it cannot be had (the hero is banned
or taken, the blueprint is gone), it says so and uses the rest. Loadouts are kept in your browser
and travel in your profile string.

## Story Campaign

**Campaign** on the hero select screen opens **The War Table**, an island map of the story. It is told
in two books of 23 chapters. **Book I** is the Prologue (187 D., the Crossing and the Sundering) and
*Spark's Road* (262 D.), twelve chapters that end at the sixteenth Citadel. **Book II: The Long Thaw**
(263 D.) goes on from the Citadel's twenty-eighth night, and opens when The Sixteenth Citadel is done.
Each chapter opens the next.

| Part | Chapters |
|---|---|
| Prologue: The Sundering | The Cradle, The First Night, The Sundering |
| Act I: Spark on the Road | Landfall, The Count, The Mantle, Blood Moon |
| Act II: Warden of the Well | The Wellfire, The Anvil, The Colossus, The Raid |
| Act III: Through the Thirds | The Matriarch, The Stakes, The Sovereign |
| Act IV: The Sixteenth Citadel | The Sixteenth Citadel |
| Act V: The Twenty-Eighth Night | The Pear Whip, The Provident's Mooring, The Unremembered, Three Captains' Weight |
| Act VI: The Skyward Crossing | The Sunk Marches, The Unburnt Band, Ilka's Voice, First Thaw |

**The three doctrines.** After Three Captains' Weight three captains ask what to do with the fire, and
Act VI opens once you have answered one of them. The choice acts in every mission of Act VI and in the
last two Tales. It stands until First Thaw is done; after that you can change it at will. In co-op the
host's choice counts.

| Doctrine | Captain | What it does |
|---|---|---|
| Hearthwright Alloy | Dessa Cael | Your works take 12% less damage, and burn an enemy that strikes them up close |
| Tidewarden Seawall | Corin Marrow | A Generator's shield stays on you 4 seconds longer; Hearth Lamps let you build and see further |
| Seedkeeper Graft | Tamsin Lir | Works near the Ember mend by themselves, and each hero starts with one Relic empowered |

**Travelers' Tales** are an optional Expansion Pack of six side expeditions, outside the story's
canon: The Sunken Causeway, The Caldera Vents, The Overgrown Terraces, Iron and Void, The Captain Who
Never Landed, and The Bell Beneath the Quay. They open with the **Traveler's Pack** on, after The
Mantle, The Wellfire, The Raid, The Sovereign, The Unburnt Band and The Sunk Marches. The pack
also lets the story use Cinder, Prism and Bramble, the Flame Mortar, Scrap Relay and Jump Pad, and
the later Relics and AI enemies. In Book II it lets in Kestrel, Loom and Vesper too, each once a Tale
has given them. With it off, a mission keeps to the chronicle. From Three Captains' Weight on, the
five heroes may also take their third Aspect.

**Play it alone or in co-op** (1 to 5 players; bots take the empty places). **Drop-in Co-op** makes
a room with 5 seats, or fewer if you choose so: friends join by its link (`?room=CODE`), before or during a mission. A friend
with no campaign save gets a **Start a save** button in the mission, and again on its result. The host alone moves
dialogue on, skips cutscenes, retries the checkpoint, starts the next mission and switches the
Traveler's Pack (for the next mission). After a mission **War Table** opens over the result and the crew stays
together: a mission the host picks there takes everyone along in the same room, with the **Seats for players** chosen there (never fewer
than the players in it). **Leave room** leaves it. Anyone seated can blow a **horn call** to the bots, one call
for the crew every 10 seconds: **Hearth** (come home), **Well** (the Wellfire), **Raid**, and from
chapter 12 on, **Level**.

**Difficulty** belongs to the save:

| Difficulty | Ember Stake | Enemy health / damage | Boss health | Scrap | Cradle health | Salvage |
|---|---|---|---|---|---|---|
| Keeper | 0 | 0.75 / 0.7 | 0.65 | 1.25 | 1.35 | 1 |
| Veteran | I | 1 / 1 | 1 | 1 | 1 | 1.25 |
| Iron Vow | IV | 1.2 / 1.15 | 1.2 | 0.85 | 0.8 | 1.5 |

A won mission gives a medal: gold for every optional objective with no retry, silver for half of
them, else bronze. It also pays **Salvage**, which buys 20 **Hold Upgrades** (each once a save).
Silver or better puts the mission's Relics in the **Relic Vault**; you carry one into a mission, or
up to four with upgrades. The **Salvage Record** Codex holds 22 documents, the Remembrances (whose
each Relic was) and the Traveler's Journal.

After a defeat, **Retry Checkpoint** starts the lost part again with the Ember (or the cradle) at full
health. Each retry also takes a tenth off the health and damage of the Tide, down to half.

There are 3 save slots, kept in your browser. **Export profile** in the trophy Codex carries them in
its `EHP2.` line, and **Import profile** merges them in (an older `EHP1.` line still imports). An
import adds loadouts and never replaces one of yours.

## Leaderboards

A Daily Run and each challenge scenario have a board on the server, kept across restarts. The server
ranks what it played itself: a medal first (challenges), then the night reached, then the score
(kills, rival kills, Scrap, damage and healing, raised 10% for each Stake; in a challenge, the count
its medals go by), then the time. A Daily
Run is ranked only within a day and a half of its date, and not when it was played in a room whose
teams, starting Scrap, day length, rival heroes, map or bot skill were changed, nor as a Citadel, which has
one team. **Leaderboards** on the hero select screen shows them.

## Endless mode

Tick **Endless mode** on the hero select screen before you start a match. The match then does
not stop when one Ember is left: the nights keep coming until every Ember has fallen, and the
team that fell last held out longest. Each night is harder than the one before, but the climb
is half as steep as in a normal match. The first player in picks the mode; Play again keeps it.

## Citadel, the Daily Run and Ember Stakes

The bar over the teams on the hero select screen has more choices. Like Endless mode they
belong to whoever starts the match, show (greyed) what a match in progress was started with, and
are kept by Play again.

**Citadel** is co-op against the AI alone: only Team Amber is played, by up to five players and
bots for the rest, and there are no rival heroes. Every night's wave is 30% larger and comes at
the one Ember from three sides, the nights climb as they do in Endless mode, and the match ends
when the Ember falls. Citadel and Endless are one or the other.

**Daily Run** plays today's match: the same map, wrecks, Relic offers and Eclipses for everyone
who ticks it that day, so **Map** cannot be changed while it is ticked. The day turns at midnight UTC, and the date is shown beside the box with
the furthest night you have reached in it on that computer.

**Ember Stakes** make a match harder, each on top of the ones below it:

| Stake | What it adds |
|---|---|
| I · Kindled | Elites arrive on night 2, and from then on every wave has one more of them |
| II · Cinder Tide | Days last 40 seconds, not 50, and dawn mends structures by half, not fully |
| III · Eclipse Rising | Eclipses begin on night 2 and come every second night |
| IV · Iron Tyrants | Bosses have 35% more health and an armour shield worth a quarter of it, and AI enemies hit 10% harder |
| V · Ember's Edge | AI enemies are 10% faster, and each team starts with 45 Scrap, not 60 |

Stake I is open from the start. The rest open with trophies (2, 5, 10 and 15 of them) or by
clearing the Stake below: win a match on it (an official Challenge on that Stake counts, all but Hollow Eclipse), or reach
night 10 of an Endless or Citadel
match with your Ember standing. A locked Stake says in the list what opens it. The match's
Stake, Citadel and Daily Run show as a short tag beside the clock (S3, CITADEL, DAILY; CIT when it
stands beside another).

## Cradle March

Tick **Cradle March** on the hero select screen (or in a room's rules) and there is only one Ember. It
burns in a chain cradle in the middle of the arena, and each team wants it on its own Hearthstone.

- **By day** the team with the most living heroes in the Cradle's ring hauls it towards home. On a rival's
  leg of the track it goes back to the middle first. Three heroes haul as fast as five; a tie holds it.
- **Mooring Anchors** stand along each leg. Once the Cradle has passed one on your leg, your team can
  build round it from anywhere. Near the Cradle anyone may build, a rival's Hearthstone or not.
- **At dusk** the Cradle drops its chains, and every AI enemy goes for it. The Hearthstones are cold and
  cannot be attacked. If the Cradle breaks, it is thrown back to the middle at half health. Dawn mends
  part of it.
- **You win** by hauling it home. After night 8 the team whose leg it stands on wins; in the very middle
  it is a draw.

There is no Core and there are no shrines. The top panel shows the Cradle's health and how far it is along
whose leg. With **Citadel** ticked too it is a co-op escort: haul it home against the Ash, who also contest
the ring by day, and a broken Cradle ends the run. The March is never Endless or the Daily Run.

## Expedition

**Expedition** on the hero select screen, beside Campaign, starts a run of three stages. Each stage is three
nights on another map, with all of you on Team Amber around one Ember against the AI alone, as in a
Citadel. A different Tyrant comes on the last night of each stage, and the stage is cleared at the dawn
after it. Lose the Ember and the run is over. Play it alone with four bots, or with up to four friends,
who come and go as they do in a room: a bot plays whoever leaves, and whoever joins takes a bot's hero
with everything it carries. Stage 2 goes on where stage 1 stopped, so its first night is the run's fourth.

Your hero, its Relics (empowered ones too) and the Ember's wounds go with you. Structures and Scrap
stay behind. A quarter of the Scrap you leave, up to 60, becomes **Salvage**, on top of 60 for the stage.
Stage 2 starts with 200 more Scrap, and stage 3 with 400, to raise a new base with.

Between stages you rest at a **Waystation**. The clock stands still until every player has pressed
**Set out**; one whose line drops, there or just before the stage ended, is waited for up to 60 seconds, and the host can **Kick** one who never
presses it. When only the host is not ready, the run goes on after 60 seconds; the host can press **More time**. Each player reforges their own hero. The host does the rest, for everybody:

- **Relic Reforge**: swap one of your Relics for one of three on offer. Free, once for each hero at each stop.
- **Kindling**: 25 Salvage mends the Ember by 300.
- **Barge Blessings**: three on offer, and each lasts for the rest of the run.
- **Shroud Vows**: two on offer, and you may swear one. It is a curse for the rest of the run, but every
  hero can hold one more Relic, and the score is multiplied by 1.4.

| Barge Blessing | Salvage | What it does |
|---|---|---|
| Moored Guns | 45 | Every stage starts with two Tier 2 Turrets |
| Tarred Timbers | 35 | +15% health for everything you build |
| Ferryman's Coin | 30 | Each hero's first death in a stage costs no respawn wait |
| Barge Stores | 40 | Every stage starts with 60 more Scrap |
| Winter Rations | 40 | +15% health for every hero |
| Black Whetstone | 45 | +10% damage for every hero |
| Spare Lanterns | 30 | Days last 12 s longer |
| Dry Tinder | 35 | Every dawn mends the Ember by 100 |

| Shroud Vow | The curse |
|---|---|
| Ashen Sky | Every night is an Ash Storm |
| Bare Ground | Nobody can build Walls |
| Marked | Two more elites every night, from the first |
| Early Dusk | Days last 15 s less |
| Heavy Crown | Tyrants have 40% more health |

The **score** is 200 for each night held, 500 for each Tyrant, half the Ember's health at the end, and
what the party did (counted as on the leaderboards), times the Vows. The last sheet shows how it adds up.

The **Weekly Expedition** has the same maps, Tyrants and offers for everybody. The week turns on Monday at
midnight UTC. Its runs are ranked on that week's board, which the server keeps for five weeks. A
**Free run** is a new one every time and is not ranked.

## Dawn Relic Draft and Duo Synergies

Day 1 has no draft. From the second day on, every dawn offers your hero three Relics in a tray
above your health: click one to keep it for the rest of the match, up to six. **Reroll** deals
three new ones, once a dawn. **B** (or Hide) puts the tray away and brings it back, by day or by
night. A draft you have not chosen from is never lost: it stays open, and one that comes while
another is open waits behind it (up to four; the tray and its pill show **+1 queued**). The tray
ignores clicks for the first third of a second after it opens, so a shot you were firing does
not pick a card. Bots draft too.

Once your hero carries six Relics, a draft is a **Mastery Draft** instead, with no reroll:
**Empower Relic** (a random Relic of yours grows by a quarter), **Salvage Cache** (45 Scrap for
your team and 30% Ultimate) or **Ember Kindling** (150 health back on your Ember and 25% Ultimate).

| Relic | What it does |
|---|---|
| Hollow Point | +16% gun damage |
| Rapid Bolt | +15% fire rate and +12% shot speed |
| Pierce | Shots hit a second hostile for 65% damage |
| Vampiric | Heal 4 health for each AI enemy you kill, 24 for a rival hero |
| Overcharge | 18% shorter Q cooldown, and 20% more Ultimate charge from damage and healing |
| Thorns | +35 health, and 12 damage back at whatever strikes you in melee |
| Swiftstep | +14% speed, and gems come to you from half as far again |
| Salvager | Scavenge 40% faster, and 25% more Scrap from wrecks and kills |
| Fortifier | Build and upgrade for 15% less Scrap, and your structures have 20% more health |
| Executioner | +28% damage to elites, bosses and anything under 35% health |
| Capacitor | A 35-point shield that refills |
| Arc Coil | Every fourth volley arcs to a nearby foe for 55% of your gun's damage |
| Cryo Core | Gun hits chill what they hit for 0.6 s |
| Ember Heart | Recover 5 health a second within 220 units of your Ember |
| Ricochet | Shots bounce once to a foe within 135 units for 45% damage |
| Aegis Weave | 25 shield for 3 s after using Q |
| Bounty Hunter | 6 more Scrap for each elite kill and 15 for each boss |
| Adrenaline | 20% faster for 2 s after a kill |
| Siege Breaker | 35% more gun damage to rival structures |
| Phase Cloak | 40% less damage for the first 0.8 s of a sprint |
| Tesla Pylon | Your team's Frost Pylons arc to a foe within 180 units for 14 damage every second |
| Scrap Magnet | Collect Scrap from 80 units further away |
| Berserker | 25% faster fire below half health |
| Chrono Shard | Each kill takes 0.4 s off what is left of your Q's cooldown |
| Pyre Brand | Your abilities burn foes for 10 damage a second for 2.5 s |
| Graft Sap | Recover 6 health a second within 190 units of a friendly structure |
| Tidestone | Gun hits soak foes for 2.2 s and slow them by 15% |
| Barge Anchor | 20% less damage while you stand still |
| Shatter Lens | 30% more damage to stunned, rooted and chilled foes |
| Echo Chime | A Q that reaches a target gives back 20% of its cooldown |
| Slag Capacitor | Scavenging a wreck gives 18 shield and 6% Ultimate |
| Hearth Compass | 15% faster outside your own build range |

Two Relics that belong together make a **Duo Synergy**, a third power on top of both. A card
that would complete one says so in gold, and the Synergy shows as a gold badge beside your Relics.

| Duo Synergy | Relics | What it adds |
|---|---|---|
| Stormfire | Hollow Point + Arc Coil | Arcs hit two foes, for 25% more damage |
| Bloodforged | Vampiric + Thorns | You are healed by the damage Thorns sends back |
| Gatling | Rapid Bolt + Pierce | +10% fire rate, and pierced shots do 80% damage |
| Architect | Fortifier + Salvager | Your team's Turrets and Flame Mortars within 220 units fire 15% faster |
| Shatter Storm | Cryo Core + Ricochet | Chilled foes burst when they die, for 24 damage within 85 units |
| Phoenix Protocol | Ember Heart + Aegis Weave | Back 2 seconds sooner after going down, with 50 shield |
| Chain Lightning | Tesla Pylon + Arc Coil | Arcs jump to one more foe for 60% damage |
| Iron Fortress | Fortifier + Siege Breaker | Your team's Walls within 200 units take 20% less damage |
| Greed Engine | Scrap Magnet + Bounty Hunter | Scrap drops are worth 30% more |
| Time Warp | Chrono Shard + Overcharge | Your Ultimate also clears your Q's cooldown and gives 3 s of haste |
| Living Bastion | Graft Sap + Fortifier | Friendly structures within 190 units of you mend 3 a second |
| Tempest Surge | Tidestone + Arc Coil | Arcs do 30% more damage to soaked foes and renew the soak |
| Apex Hunter | Shatter Lens + Executioner | Executioner starts below 50% health, and killing a stunned, rooted or chilled foe gives 3% Ultimate |
| Skyline Raider | Hearth Compass + Swiftstep | Jump Pads throw you 25% further, and you take 15% less damage for 2 s after landing |

### Trio Resonance

Every Relic belongs to one of four kinds. Three different Relics of one kind wake its **Trio
Resonance**, shown as a crest beside your Relics.

| Resonance | Its Relics | What it adds |
|---|---|---|
| Pyre | Hollow Point, Overcharge, Arc Coil, Ricochet, Tesla Pylon, Berserker, Pyre Brand, Slag Capacitor | Abilities and burns do 15% more damage |
| Bastion | Thorns, Salvager, Fortifier, Ember Heart, Siege Breaker, Scrap Magnet, Graft Sap, Barge Anchor | Your Tier 3 structures have 15% more health and take 20% less damage |
| Hunter | Rapid Bolt, Pierce, Swiftstep, Executioner, Bounty Hunter, Adrenaline, Shatter Lens, Hearth Compass | 15% more damage to elites, bosses and rival heroes |
| Tide | Vampiric, Capacitor, Cryo Core, Aegis Weave, Phase Cloak, Chrono Shard, Tidestone, Echo Chime | Q comes back 15% sooner. Your heals and the shields you raise are 15% stronger, but not the one you always carry (Anvil's own, or a Capacitor) |

## Elites, specialists, kill streaks and the seven bosses

From night 3 some AI enemies in each wave are **elites** (one a wave, two from night 6, three from
night 10), marked by a crown: **Plated** has 75% more health and always drops a gem, **Frenzied**
is 25% faster and hits 20% harder, **Frost** has 20% more health and its hits chill you, 20%
slower for 1.5 seconds. Each pays 5 or 6 more Scrap. The first of a wave is announced.

From night 2 a few light AI enemies in each wave are specialists instead: a **Leech** (night 2 on)
drains shields and heals itself on them, a **Sapper** (night 3 on) runs at your Walls and blows up
beside them, a **Hexer** (night 3 on) shields and speeds up the AI enemies round it, and a
**Burrower** (night 4 on) tunnels 120 units under your Walls towards the Ember and hurts the heroes
where it comes up. Three more join later: an **Aegis-Husk** (night 4 on) takes 60% less damage from the
front, so shoot it from behind; a **Cinder-Spire** (night 5 on) plants an Obelisk that makes the AI
enemies round it 25% faster until you break it; and a **Mire-Dragger** (night 6 on) hooks a hero within
190 units, reels it in for 2 seconds and stops its sprint.

Kills in quick succession are a streak: every fifth (every tenth past 20) is called out over your
hero and gives 6% Ultimate charge.

Every fifth night brings a boss, one for each Ember still standing, and the seven take turns:
the **Colossus** on night 5, the **Hive Matriarch** on night 10, the **Ash Sovereign** on night
15, the **Iron Leviathan** on night 20, the **Void Weaver** on night 25, the **Chorus** on night
30, the **Hollow Star** on night 35, then round again. Its name
and health are shown under the top panel, it is announced as it walks in, each has a tune of its
own, and a ring fills on the ground for a second before each of the first three's blows: be outside
it when it closes.

| Boss | Its blow | The ring |
|---|---|---|
| Colossus | A slam every 4 seconds that hurts heroes and structures within 130 units | Red |
| Hive Matriarch | Every 5.5 seconds 3 Skitters hatch beside it and it spits 5 shots at the nearest hero | Green |
| Ash Sovereign | Every 5 seconds it steps up to 160 units towards the nearest hero and bursts 145 units out, taking 40 points of shield before it hurts | Violet |
| Iron Leviathan | Two turrets ride on it (260 health each) and fire at whatever is near; each one standing cuts the damage the Leviathan takes by 20% | — |
| Void Weaver | A beam winds up for 1.1 s and sweeps 360 units out for 2 s, and the next starts 7 seconds after it ends. At half health it splits off two mirages that hit half as hard and fade after 12 seconds | — |
| The Chorus | Every 8 seconds it copies another hero: as Anvil it takes 55% less damage and slows down, as Dart it is faster and strikes more often, as Patch it heals itself and those round it | None |
| The Hollow Star | Three rings (220 health each, and more by the night, as for every enemy) turn round it and stop shots: shoot through the gaps or break them. A beam winds up for 1.1 s and sweeps 380 units out for 2 s, and the next starts 7 seconds after it ends | None |

## Power-ups

AI enemies sometimes drop a glowing gem that lasts 45 seconds. Any hero can grab one, rivals
included, and a gem slides to a hero who comes within 95 units of it: **Rush** (blue, 30 s of
40% more speed), **Fury** (red, 30 s of 50% more gun damage), **Mend** (green, heals half your
health), **Surge** (violet, 35% Ultimate charge and half of what is left on your Q's cooldown)
or **Goldrush** (gold, 30 s of 50% more Scrap from kills and wrecks for the whole team, up to
45 s). A second Rush or Fury adds its 30 s to what is left of the first, up to 45 s. Bigger
enemies drop them more often; a boss always does. A gem is now and then the rare **Ember Unity**
(one in twelve, one in five from an elite, half of a boss's): for 15 s your whole team takes 20% less damage, carries 40 more shield, moves and fires 20% faster, mends
8 health a second and shakes off chill, while your structures work 30% faster and mend 12 a
second. Goldrush and Unity timers show in gold under your health.

## Eclipses

Every third night falls under an Eclipse, named in the banner at dusk and at the top of the
screen. It lasts until dawn, and no two in a row are the same. In endless mode they also come
every second night from night 12. A Solar Flare is the one Eclipse that comes by day: it falls on the
day before its night.

| Eclipse | What it does |
|---|---|
| Blood Moon | AI enemies move 25% faster and notice heroes from 60% further off |
| Iron Tide | Twice the Breakers, and AI enemies do 25% more damage to structures (not to Embers) |
| Ash Storm | Turrets and Sentries see three quarters as far, and AI enemies arrive with a shield that goes before their health: 34 points on night 3, 46 on night 6, and more each night |
| Volatile | An AI enemy bursts when it dies, hurting heroes and structures within 75 units (not Embers): 24 damage on night 3, 28 on night 6, and a little more each night. Other AI enemies in reach take 45% of that, so packs still go off in chains but a wave does not clear itself. An AI enemy your team kills pays 1 more Scrap; one that dies to a burst pays the usual |
| Solar Flare | By day, every 6 seconds a strike marks the hero of each team nearest mid-map and lands 1.5 s later for 32 damage within 105 units; all Scrap from kills and wrecks that day is worth 30% more |
| Phantom Fog | Heroes, Turrets and AI enemies see half as far, and the minimap shows only what is near |
| Twin Moon | Two smaller Colossi (40% of the health, 65% of the damage) march on each Ember besides the wave |
| Shroud Fall | Every 5 seconds a piece of the Shroud falls near a hero of each team, 1.4 s after its mark shows: 34 damage within 95 units. It leaves 10 Scrap, and now and then a gem |
| King Tide | The tide covers the outer 140 units of the arena and slows heroes who wade in it by 25%. Scrap is worth 20% more |

## The Core

On every other day from the second (days 2, 4, 6 and so on), a Core appears in the middle of
the map 12 seconds into the day. Stand a hero in its ring with no rival there and it fills in
6 seconds. With rivals in the ring too, numbers decide: the team with the most heroes there
still fills it, at under half the pace, and equal numbers hold it where it is. A team that takes
the ring over must first run down what a rival put in. The team that takes the Core gets 45
Scrap, 120 health back on its Ember, and 35% Ultimate charge and 6 seconds of Rush for each
of its living heroes. It also gives the whole team the **Core Blessing** until the next dawn,
so for the rest of that day and all of the night: 15% more gun damage, 15% faster fire and 12%
more speed. A blessed hero wears gold motes and a gold diamond beside its health bar, and a gold
**Blessed** badge shows under your own health. The Core goes at dusk if nobody has taken it; a
team that is leading the ring then, with its own progress at least half way, is paid half (no
Rush and no Blessing). The days between have no Core: they are for raiding, and from the third
day for the shrine.

## Sprint

Shift (or the Shift button beside your health bar) is a burst of speed: 55% faster for 1.4
seconds, ready again 6 seconds after it began. The button shows Ready, Active or the seconds
left. It does not work while your hero is stunned or down. Every hero has it, and the bots use
it to get clear of a boss's blow and to get away when hurt.

## Scrap drops

Besides the wrecks each dawn brings, a gold crate comes down under a beacon somewhere on the
map every 10 seconds by day and every 18 by night, never within 340 units of a living Ember and
never more than 6 lying at once: a seventh replaces the oldest one nobody is scavenging.
Scavenge it as you would a wreck. It holds 14 to 32 Scrap: the
further from the nearest Ember, the more, so the richest land mid-map where rivals can reach
them too. Drops are the larger gold dots on the minimap.

## Where the Tide rises

Just before night, the minimap draws a violet arc along the shore near your Ember, where the Tide
can come ashore. The rest rise inland, from any side, and no one knows which until they do. In the
first seconds of night the arcs move to the sides they are coming from.

## Shrines

On the days between Cores, from day 3 (days 3, 5, 7 and so on), a shrine appears where the Core
would, 12 seconds into the day: a **Blood Altar**, a **Cursed Forge**, a **Merchant's Anvil**, a **Pear Sapling** or a **Provident Beacon**. Stand a hero in its ring
with no rival there for 3 seconds to make the offering; rivals in the ring stop it. It is gone
at dusk. What it gives, it gives for a fight:

| Shrine | The price | The reward |
|---|---|---|
| Blood Altar | Your Ember loses a tenth of its full health (never its last point), and 5 Skitters, one of them an elite, rise round the shrine | 35 Scrap, 25% Ultimate charge for each of your living heroes, and a second Relic Draft for the hero who made the offering (a hero carries 8 Relics at most) |
| Cursed Forge | 3 Breakers, one of them an elite, rise round the shrine | One Relic of the hero who made the offering is **empowered**: what it does grows by a quarter, and it wears a gold rim. Two of your team's finished structures are raised a tier for nothing (those not yet upgraded first) |
| Merchant's Anvil | Your team's Scrap: 40 to empower, 55 for a draft, 25 for a repair | The first of these your team can afford and that would do something: **Temper** (one of the offering hero's Relics is empowered), **Mystery Chest** (a Relic Draft, up to 8 Relics) or **Rekindle** (up to 200 health back on your Ember). Until one does, it waits, full |
| The Pear Sapling | 30 Scrap. Until your team has it, it waits, full | A grove round your Ember heals your heroes 8 health a second until the next dawn, and one of the offering hero's Relics is empowered |
| The Provident Beacon | 5 Skitters, one of them an elite, hear the foghorn and rise round it | Three full Scrap drops and a gem, all round the shrine |

In a Citadel the Core and the shrines stand in front of the Ember, not mid-map.

## The Armored Convoy

On day 4, and every third day after it (days 4, 7, 10 and so on), an **Armored Convoy** rolls out 6
seconds into the day and circles the middle of the map for 30 seconds, escorted by a Breaker, two
Spitters and three Skitters. It has 720 health. The team that destroys it gets 60 Scrap, and the hero
who landed the last hit (or, for a structure's, the team's nearest hero) a Relic Draft (up to 8 Relics). If nobody does, it leaves with its escort.

## Calling your bots

Six calls go to the bots on your team: **Defend** (Z) brings them home, **Core** (X) sends them to the
Core, **Raid** (C) to the Ember your team would raid, **Build** (V) brings your Cog to the spot, **Need
Heal** (G) brings your Patch, and **Boss** (H) sends them at the nearest boss. Build, Need Heal and Boss
mark the point under your cursor, when it is on the arena. Hold Alt (or drag with the middle mouse
button) for the ping wheel: move towards a call and let go. A call stands for 8 seconds, shows as a
badge and as a beacon on the map to everyone on your team, and moves every bot that is free to roam,
the Cog and the Forge too; press again to keep it up. A bot that is hurt or already defending
finishes that first. A controller opens the wheel with the right stick's click, a touch screen with
a resting finger.

The **build wheel** is the same wheel with the eleven structures on it: hold `` ` `` (left of 1),
point, and let go (or click); right-click or Esc drops it. It does what the number key does. On a
controller, hold the right stick's click while in build mode. On touch, rest a finger on your hero.

## Kill feed and spectating

The kill feed lists what just happened: your AI kills (one line that counts up), rivals downed, bosses, fallen Embers, Cores, shrines,
convoys, Eclipses, streaks and calls. Once your Ember is lost, a strip at the bottom follows the
Embers and heroes still in the match: Prev, Next, Free Cam (W A S D flies the camera) and Exit.

## Base alarm

When your own Ember is hit, its bar at the top of the screen is outlined in red for a moment.
If the Ember is off your screen, a red arrow at the edge of the view points the way home. The
same named arrows point to whatever else is worth going to and is out of sight: the Core (gold),
a shrine (crimson for a Blood Altar, gold for a Cursed Forge) and the boss coming for your Ember
(violet). Two that point the same way sit side by side, never on top of each other.

What the game says in sound it also says in a short badge under the banner: "Ember under attack",
"Core active", "Shrine active" and "Boss" with their names, "Eclipse dusk" with the Eclipse's
name, and "Elite AI enemies in this wave".

## Films

Seven short films tell the story. Three play by themselves once in a normal game: **The Sundering**
on your first visit, **Nightfall** before your first match (the match waits for it) and **The Last
Ember** after your first win. The **Films** row on the hero select screen plays them again. The
campaign adds four: **The Crossing** (opens The Cradle), **The Greenstep** (opens Landfall), **The
Hearthwell** (opens The Wellfire) and **The Sixteenth Citadel** (ends Book I). It also shows
**The Sundering** and **Nightfall** in its own story; **The Last Ember** is the classic skirmish
ending. The War Table's **Films** tab plays them again. Escape or **Skip**
ends a film. None starts by itself if your system asks for reduced motion, and The Sundering does not
when a shared link takes you to a room. Their sources are in [`cinematics/`](cinematics/README.md).

## Music and feedback

A chiptune score follows the match: one tune on hero select, others for day, night, an Eclipse and
a boss. Like every sound it is made in code, and it starts with your first click.

Hits show: whoever is hit flashes white, damage rises off AI enemies and rivals as a number (big
and gold for a heavy blow), healing rises green off your team, and your team's new Scrap rises
gold off your hero. Your crosshair opens while your gun cools and ticks when a shot lands. An
Eclipse has weather of its own. The hero select screen keeps your career on that computer
(matches, wins, most AI kills, longest streak, longest endless match), and the end screen names
the match's MVP, the Relics you carried and any record of yours it broke.

The end screen also draws the run. A chart goes wave by wave (0 is the first day): a bar for
your team's damage a second with yours in front of it, a gold line for the Scrap your team
earned, a red line for your Ember's health, and a mark under any wave that had a boss or an
Eclipse. Beside it, where your team's damage to AI enemies and rivals came from: your gun and
Relics, your abilities and arcs, your team's structures (Turrets, Spikes, Frost Pylons) and your
teammates, with your and your team's best five seconds as Peak DPS. It counts what your browser
saw: join late, or lose the connection for a while, and that part of the chart is missing. Where
your team's damage came from is the server's own count.

Under the Overview's chart stand your milestones, each at the moment it came: every Relic, every Relic
empowered, each Duo and Trio, your team's first Tier 2 and Tier 3 structure, and your downs. The same
milestones follow as a list with their times. An Expedition's Waystation and a mission's debrief show them too.

The end screen's tabs add a heatmap of where heroes went down (yours and rivals', each on or off),
the damage by source, and an export: **Export Replay** downloads the match as a `.ehrep` file,
**Leave and watch the replay** gives up your seat and plays the match in the Replay Theater, and
the wave-by-wave table copies as CSV, or the match as a short summary to share. The Overview tab
opens with your grade for the match (S, A, B or C, measured against what your hero's role is for),
the match's awards (Siegebreaker, Guardian Angel, Scrap Baron, Team MVP and the rest, yours in
gold), a few lines on what happened, and a chart of the Scrap earned and the Ember's health wave by
wave.

## Trophies, titles and the Codex

There are 124 trophies, kept on that computer, in seven categories: First Steps, Combat, World +
Siege, Heroes, Maps + Mastery (the maps, the new structures, Challenge medals, the Expedition,
drafts, loadouts, Blueprints and replays, and 14 for the campaign: Book I's five parts, its 12
Salvage Records, its last chapter on Iron Vow and the first four Tales; Book II's Act V, First Thaw,
First Thaw on Iron Vow, its 10 Salvage Records and its two Tales; and a mission won after you blow
Level), Chronicles (the lore you have read), and Endless + Secrets. Ten of them are secret and show
only a hint until they are unlocked. Emberlord, for every other trophy, needs the other 123. One
unlocked slides in at the side of the screen, and the end screen lists the ones that match unlocked
(a mission's debrief and an Expedition's Waystation and score do the same).
**Trophies** (top right, or U, on hero select too) opens the Codex: how far along you are, the three
trophies nearest to done, every trophy by category with its progress, and the Ember Stakes you have
opened.

Trophies open titles, at 0, 1, 5, 10, 15, 20, 30, 48, 64, 92, 95, 110 and all 124: Spark, Kindled, Ember Guard,
Siegebreaker, Eclipse Walker, Warden of Ash, Ashen Sovereign, Flame Architect, Chronicler, Grand Emberlord,
Thawbearer, Barge Captain, Hearthstar Sovereign. Pick any that is open in the
Codex; it shows on hero select and beside your hero's name in a match (in full in its tooltip).
**Reset progress** erases every trophy and Chronicle entry, on a second click within four seconds. Your medals and your
campaign saves stay, so their trophies can come back with the next medal or mission. **Export profile**
writes your progress (trophies, Chronicles, title and Daily Run best) as one line of text to copy; **Import
profile** on another browser merges it in, keeping the earlier unlock and the higher count of each.
An import cannot be undone.

Only what your own hero does while you are in its seat counts: not what a bot did there before
you joined, and nothing while the connection is down. Trophies for your team ("Be on the team
that ...", or structures of your team standing) also count what your teammates do while you are in the
match. Works of your team that already stand when you take your seat count too, and a night trophy still comes if your line dropped as that night fell and you return to your seat. A win counts if you
held your seat from day 1 or saw a night fall from it, and it still does after a dropped line or a reload.
Duelist and Called It need the seat from day 1.
Official Challenges give trophies, but a win in Hollow Eclipse clears no Stake and gives neither Stake Climber
nor Unscathed Hearth: inside, it is a Citadel match. In a mission, what the story itself raises, captures or
bursts counts for nobody, and a won mission gives no trophy for winning a match, for a Stake or for reaching a night. A Challenge a player made gives none, and neither does the sandbox.

### Lore Fragments and the Chronicles

A glowing scroll (or a rune tablet, from the Phantom Fog or a Core) on the ground is a **Lore Fragment**:
walk over it to read it. One lies somewhere on the map from 16 seconds into each day; more are left
by wrecks and Scrap drops you scavenge, a Convoy destroyed, a boss killed, a shrine's offering, a
whole Core capture and a Phantom Fog night. Each lies for 75 seconds, at most four at once, and
shows as a violet dot on the minimap. Other entries are found just by playing: a Relic or Duo
Synergy taken, and the hero, the Eclipse, the bosses and the specialists of a night you survive. Five pages of the Long
Thaw come from a Hearth Lamp you build, a Mooring Anchor your team opens, an Expedition stage cleared,
a Trio Resonance and a match won.
Each find shows a badge (`Lore: <title>`). The 104 entries, one of them secret, are kept with your
trophies; switch the Codex to **Chronicles** to read them by shelf (World + Shrines, Heroes,
Relics + Synergies, Bestiary, Eclipses, Field Notes + Origins). An entry not yet found says where to look.
The [Story Campaign](#story-campaign) has no Lore Fragments and opens no entries: its pages are the Salvage Records.

## Blueprints

K (or **Blueprints** in Settings) opens the blueprint library: ten ready-made bases (Citadel Box,
Turret Corner, Frost Killbox, Mortar Battery, Relay Outpost, Field Station, First Watch, Spike Gate,
Storm Bastion, Foundry Loop) and any you save. Save the pieces your team has round a point as a blueprint, turn it a quarter at a
time or mirror it, then stamp it: a ghost shows where every piece will go and what it costs, and the
pieces are ordered one a tick, each paid for and checked like a piece you place yourself. Blueprints
are kept on that computer.

## Scenarios, the tutorial and the sandbox

**Scenarios** on the hero select screen starts a match of your own, alone:

- **Tutorial**: five steps (get moving, scrap to shelter, a Relic at dawn, hold the Core, first
  light) in a Citadel, with a panel that says what to do next. Until you have finished a match,
  **New here? Play the tutorial** beside **Campaign** and **Expedition** starts it too.
- **Challenges**, each with a bronze, silver and gold medal kept on that computer and ranked on its
  leaderboard: Boss Rush, Zero Turrets, Last Medic, Glass Cannon, Core Blitz, Iron Siege, Volatile
  Gauntlet, Relic Rush and six more:
  - **Tidal Siege**: every night the King Tide floods the Sunk Marches and wears down what stands in it.
  - **Chorus Choir**: the Chorus from night 2, every night. Each one you fell fills your Ultimates.
  - **Forward Outpost**: keep a Hearth Lamp burning far from home. A night counts only if it lasts.
  - **Barge Blitz**: chase a Core that never stops, round the Provident Deck, against two rival teams.
  - **No-Wall Bastion**: no Walls or Spikes. Your Ember flares at night instead.
  - **Hollow Eclipse**: a new Eclipse every night, and the Hollow Star on night 8.
- **Make your own** (a tab in Challenges): pick the map, Stake, Eclipse, hero, banned structures,
  starting Scrap, day length, wave size and one goal. **Copy code** gives a short `EHSC1.` code. A
  friend pastes it in the same tab, or opens your server with `?challenge=<code>` on the address.
  Your best medal for each code is kept in your browser (50 codes). A challenge you made is never
  ranked and gives no trophies.
- **Sandbox**: any map and heroes, with a drawer of commands: endless Scrap, spawn any AI enemy or
  boss, clear them, jump to a wave, grant a Relic, heal everyone, swap day and night, set an Eclipse,
  call a Core, shrine or convoy, a training dummy, god mode and cooldown resets. The commands work
  only in a sandbox, with one player in it.

## Replay Theater

Every match but a sandbox's is recorded on the server as its inputs, so a replay is small and plays
back exactly, skipped days included. **Replay Theater** keeps replays in your browser (twelve at most, within about 1.5 MB) and imports and
exports `.ehrep` files. A file plays as soon as you import it, even one too big to keep, as a whole match often is. Play, pause, seek, change speed (half, 1, 2 or 4 times) or step a tick at a
time, with markers for waves, bosses, fallen Embers, captures and Eclipses, and a camera that
directs itself, follows one hero, or flies free. Watching plays the match in your browser; nothing
is sent to the server meanwhile.

The theater also looks through the match for its best moments, up to twelve: an Ember saved when nearly
out, a Core taken from a rival's progress, three or more kills in four seconds, a Tyrant's fall, an
Ember's fall, and a hero left alone at night who lives. They are marked under the timeline and listed.
**Next highlight** (N) jumps to the next one, and **Watch highlights** (H) plays them one after another,
each from five seconds before to three after.

A replay plays from the hero select screen (leave a match first).
While one plays, Space plays and pauses, the left and right arrows skip five seconds (one tick with
Shift), comma and full stop step a tick, WASD flies the free camera, and Escape closes the theater.

## Pausing

Alone in a match, **P** (or Pause, top right, or Start on a gamepad) stops it: nothing moves, the
music stops, and Resume or P plays on. It works only while you are the one player in the match;
when a second joins, a paused match goes on.

## Gamepad

A standard controller works beside the keyboard and mouse, which take over again a few seconds
after it was last touched.

| Control | Action |
|---|---|
| Left stick | Move |
| Right stick | Aim (at rest, your hero faces the way it walks) |
| Right trigger | Fire |
| X (hold) | Scavenge a wreck |
| Left / right bumper | Q ability / R ultimate (once your Ember is lost: the previous / next to follow) |
| Left trigger or left stick click | Sprint |
| Right stick click (hold) | Ping wheel: the right stick picks a call, letting go sends it. In build mode: the build wheel |
| Guide (hold) | Scoreboard |
| Left trigger + D-pad up | Blueprints |
| Left trigger + D-pad down | Settings |
| Start | Pause, playing alone |
| Back or Y | Show or hide the Dawn Relic Draft tray; with no draft waiting, go to the buttons of the tutorial panel or the sandbox drawer |
| D-pad up | Build mode on or off, with the piece you last built |
| D-pad left / right | The piece before / the next (or pick a Relic card while the tray is open) |
| A | Build, or upgrade, the cell 100 units ahead of your hero, where the ghost shows (or take the focused Relic card) |
| D-pad down | Remove what stands in that cell (while in build mode) |
| X (tap, tray open) | Reroll the Dawn Relic Draft cards |
| B | Hide the Relic tray, close an open sheet, leave the tutorial panel or the sandbox drawer, or stop building |
| A or B, in a mission scene | Skip it (the host) |

While the Dawn Relic Draft tray is open, D-pad left and right move the focus ring, A picks the card, X rerolls and B hides the tray.
In an open sheet (the Codex, Settings, Quick help, Blueprints, hero select) the D-pad moves the focus,
A takes the focused item and B closes the sheet. Left and right change a slider, a number or a list,
A goes on from it to the next item, and up and down scroll the sheet when there is no button that way.

## Settings

The Settings button has, besides the touch build style: **Master volume**, **Music volume**,
**Field of view** (Low, Medium or High; all three snap to whole device pixels per art pixel so movement stays crisp, with Low zooming closer and High pulling back wider),
**Sound** (also M), **Music**, **Screen shake** (the camera's jolts and Eclipse weather),
**Damage numbers**, **High contrast** (team colours people who cannot tell red from green can
tell apart, and a shape for each team on its heroes, structures and Ember: ▲ Amber, ■ Azure,
● Jade), **Auto-fire** (your gun fires automatically when an enemy is in range; also T), **Build range
rings** (the circles drawn while building: how far you can build, where rival Embers forbid it,
and what the piece will reach) and **Quick help** (also ?), a reference to the heroes, Relics,
Duo Synergies, elites, bosses, shrines, the Frost Pylon, Ember Stakes, power-ups, upgrades,
the Core, Scrap drops, Eclipses, keys and the gamepad, and **Blueprints** (also K). They are remembered on that computer. Escape closes Settings,
Quick help and the Trophy Codex, and while one of them is open the game's keys do nothing.

## Upgrades

Build the same structure again on one of your team's own finished ones and it goes up a tier,
twice at most. Each time it is mended, and its health and what it does grow: a Turret's damage,
Spikes' damage, a Shield Generator's barrier, a Frost Pylon's damage, a Flame Mortar's damage,
a Scrap Relay's Scrap and an Arc Beacon's damage.

| Tier | Costs | Health and output | Shows as | Also |
|---|---|---|---|---|
| 2 | The structure's price again | 1.5 times (a 75-point barrier, 12 Frost damage a second) | Gold corners | A Frost Pylon makes AI enemies Brittle |
| 3 | 1.5 times its price | 2.2 times what it was at first (a 110-point barrier, 17.6 Frost damage a second) | Red corners with a white glint going round them | A power of its own, below |

What Tier 3 adds: a **Wall** hurts an AI enemy for 8 each time it strikes the Wall; a **Turret**
reaches 40 units further (320); **Spikes** slow the AI enemies on them by 45%, as a Frost Pylon
does; a **Shield Generator**'s barrier lingers 6 seconds, not 4, after you leave its ring; a
**Frost Pylon** makes AI enemies **Deep Brittle**: 65% slower, and hurt 25% more by everything; a
**Flame Mortar**'s shells leave embers that burn for 12 a second for 3 seconds within 75 units; an
**Arc Beacon** stuns for 0.4 seconds with every fourth volley (not bosses); a **Hearth Lamp** heals your
heroes within 180 units by 6 a second; a **Scrap Press** mends your worst hurt structure within 240
units by 35 every 3.5 seconds.

Click the structure to upgrade it; dragging a line of Walls across it does not. While building,
the hint under the banner gives the next tier and its price, and the cell shows gold (with the
red corners, when the step is to Tier 3). Bots upgrade their base once it is complete,
and on a team with a human they leave 35 Scrap in the pool for the humans to spend.
Recycling (right-clicking your own structure in build mode) refunds 100% of what you paid
within 3 seconds, then 75% tapering to 60% over 60 seconds, scaled by remaining health.

## Spikes

**Spikes** (15 Scrap) lie flat, so heroes and AI enemies walk over them. An AI enemy on rival
Spikes loses 30 health a second plus 2% of its full health (a boss at most 0.5%), and is
**Shredded**: everything hurts it 15% more for a moment after. Spikes wear down by only 0.4 of
the harm they do, and are re-armed at dawn (half mended, as other structures are fully) and by a
Forge's Reforge. Rival heroes on them are hurt too.

## Frost Pylon

A **Frost Pylon** (30 Scrap, key 5) starts working 1.5 seconds after you place it. AI enemies
within 150 units of it move 45% slower and lose 8 health a second. Upgraded, it does 12 a second
and makes them **Brittle** too: 60% slower, and hurt 15% more by everything. At Tier 3 it does
17.6 a second and they are **Deep Brittle**: 65% slower, and hurt 25% more. Rival heroes in its
reach take the same damage and are chilled, 20% slower.

## Flame Mortar, Scrap Relay and Jump Pad

A **Flame Mortar** (55 Scrap, key 6) starts working 2.5 seconds after you place it. It lobs a shell
at a hostile between 120 and 520 units off, about every 1.5 seconds: 46 damage to every foe within
85 units where it lands, 0.85 s later, so a target that keeps moving can step out of it.

A **Scrap Relay** (45 Scrap, key 7) starts working 2 seconds after you place it, and by day makes
your team 0.4 Scrap a second. A rival team that destroys one is paid 18 Scrap.

A **Jump Pad** (25 Scrap, key 8) lies flat and starts working a second after you place it. A
teammate who steps onto it is thrown 240 units the way they are aiming (a rival Wall stops the throw, your own does not),
and can use a pad again 4 seconds later.

## Arc Beacon, Hearth Lamp and Scrap Press

An **Arc Beacon** (50 Scrap, key 9) starts working 2 seconds after you place it. Its bolt jumps
through the three nearest foes within 210 units for 24 damage each, and does 35% more to one that is
shielded or soaked.

A **Hearth Lamp** (30 Scrap, key 0) starts working 1.5 seconds after you place it. It lets your team
build within 160 units of it, away from your Ember, and shows what comes within 200. A team can have
three at most.

A **Scrap Press** (65 Scrap, key -) starts working 2.5 seconds after you place it. Your team's kills
within 240 units of it pay 25% more Scrap, and it mends the pieces touching it by 8 a second.

## Structure links

Some pieces work better side by side, each touching the other (diagonals count). The game draws a
conduit between the two.

| Link | Pieces | What it does |
|---|---|---|
| Shatter Rounds | Frost Pylon + Turret | The Turret does 25% more damage to chilled targets |
| Reinforced Plating | Shield Generator + Wall | The Wall takes 20% less damage |
| Overcharged Relay | Scrap Relay + Turret or Flame Mortar | The gun reaches 15% further |
| Ember Conduit | Frost Pylon + Flame Mortar, or Shield Generator + Scrap Relay | The Mortar fires 15% faster, or the Relay makes 15% more Scrap |
| Storm Grid | Frost Pylon + Arc Beacon | The Beacon's bolt jumps to one more foe and does 30% more damage to Brittle ones |
| Forward Bastion | Hearth Lamp + Wall or Turret | The Turret fires 15% faster, and the Lamp shows 60 units further |
| Foundry Loop | Scrap Press + Scrap Relay | The Relay makes 25% more Scrap, and the Press mends 40% faster |
| Catapult Battery | Jump Pad + Flame Mortar | The Mortar's shells land 25% sooner |

A piece gets each kind of link once, however many partners it touches.

## Shield Generator and Forge

A **Shield Generator** (35 Scrap) starts working 2 seconds after you place it. Friendly heroes
within its ring carry a 50-point barrier that takes damage before their health does; it
refills after 4 seconds without being hit and lingers for 4 seconds after walking out of the ring
(6 seconds from a Tier 3 generator, whose barrier is 110 points).

**Patch**, the medic, has **Triage**: it walks 20% faster towards an injured teammate.

**Forge** is the fifth hero on each team, a slow support. It carries the same
shield field for itself and teammates beside it. **Reforge** (Q) repairs your structures around
it by 110 and tempers them (20% less damage for 5 seconds), and gives teammates there 25 shield; **Aegis** (R) halves the damage your whole team
takes and cuts damage to your structures by 35% for 6 seconds. **Cog**'s **Overclock** (R) repairs your structures and
runs Turrets, Flame Mortars, Arc Beacons, Frost Pylons, Spikes and Shield Generators at 2x speed for 8 seconds.

## Controls

| Key | Action |
|---|---|
| W A S D | Move |
| Mouse / left-click | Aim / fire |
| Shift | Sprint: a short burst of speed |
| Q | Ability |
| R | Ultimate (when charged) |
| F (or stand near wreck) | Auto-scavenge a wreck for Scrap (holding F also works) |
| N | Skip the remaining day timer and start nightfall (in multiplayer every player still in the match must vote) |
| 1 to 9, 0 and - | Build Wall / Turret / Spikes / Shield Generator / Frost Pylon / Flame Mortar / Scrap Relay / Jump Pad / Arc Beacon / Hearth Lamp / Scrap Press: left-click places (drag to paint), left-click on your own structure upgrades it (to Tier 2, then Tier 3), right-click removes, Esc stops |
| K | Blueprint library: save, turn, mirror and stamp whole bases |
| B | Show or hide the Dawn Relic Draft tray |
| Enter | Go to the Relic cards in the tray, or with none there to the buttons of the tutorial panel or the sandbox drawer: Tab moves, Enter takes one, Esc leaves the panel |
| Enter, Space or Esc, in a mission scene | Skip it (the host) |
| O | Settings |
| Tab (hold) | Scoreboard |
| Q / E, Space or left-click (once your Ember is lost) | Follow the previous / next Ember or hero still in the match; W A S D flies the camera freely again |
| M | Sound on or off |
| T | Auto-fire on or off |
| Z / X / C / V / G / H | Call your bots: defend / Core / raid / build / heal / boss |
| Alt (hold), or middle mouse drag | Ping wheel |
| ` (hold) | Build wheel |
| U | Trophy Codex |
| P | Pause, playing alone |
| ? | Quick help |

## Test

```bash
npm test
npm run balance
npm run balance:endless
npm run balance:march
```

`npm run balance` plays 60 bot-only matches and reports each hero's damage, kills and deaths
beside the lineup's average, failing if a hero strays too far from it.
`npm run balance:endless` plays 12 endless matches and reports how many nights they last, how long
the last Ember stands alone, and the numbers of the team that was last standing.
`npm run balance:march` plays 30 bot-only Cradle Marches and checks their length and who wins.

`public/sim.js` holds every rule and runs headless, with the expansions' tables in `public/content.js`
and `public/content-thaw.js`
and the maps in `public/maps.js`; `public/bots.js` plays the bot heroes; `server.js` runs one
authoritative match a room (`public/rooms.js` holds the room rules, profiles and leaderboards);
`public/client.js` only sends input and draws, with its sheets in `public/hud.js` and
`public/theater.js`;
`public/net.js` keeps the picture smooth and your own hero responsive over a slow connection;
`public/art.js` draws the in-game pixel art and `public/sound.js` makes the sound effects and the music,
both in code with no in-game sprite or audio files (the seven films, app icons, manifest, social preview, and desktop/mobile key art live in `public/` and `public/assets/`); `public/achievements.js` keeps the trophies and `public/lore.js` the Chronicles,
`public/gamepad.js` reads a controller and `public/telemetry.js` gathers the end screen's chart;
`public/pings.js`, `public/blueprints.js`, `public/replay.js` and `public/scenarios.js` hold the ping
wheel and kill feed, the blueprints, the replay format and the scenarios; `public/campaign.js` runs the
Story Campaign, with its missions, screens, art and sound in the other `public/campaign-*.js` files; `public/expedition.js` holds the Expedition's rules and
`public/expedition-ui.js` its screens. Each match wears one of three colour moods (Frostfall, Thaw, Dusk).
Big moments (an Ember falling, a boss going down) throw sparks and shake the screen. Settings has
"Screen shake: off" to keep the camera still; it starts off if your system asks for reduced motion.
