# Relic Lab: status

Last change: 2027-01-01. Branch `feat/relic-lab-blood`. Not pushed.

## Works

- Start, Stop, match count, first seed, live progress with time left, ranked Relics and Duos, details for each Relic by day and by hero, Save table.
- Clear messages when Node is missing, when it crashes, and when its output cannot be read.
- No Node process is left after a finished run, a stopped run, a crash, or a forced end of the app.
- The same seed and count give the same matches: seeds 1 to 6 came out identical from 6 workers and from 10.

## Real runs

Two runs of 3,000 bot-only matches each, game files `c3fd86a1`. Run 1 used seeds 1 to 3000. Run 2 used seeds 3001 to 6000. Effects are wins in 100 matches.

Run 2 was there to test the six that run 1 called too strong. The rule was set before its results were read: at least +1 in run 2 alone, with a range (widened for six checks) clear of zero.

| Too strong in run 1 | Run 1 | Run 2 | Run 2 range, six checks | Answer |
|---|---|---|---|---|
| Time Warp (Duo) | +9.9 | +11.3 | +7.3 to +15.4 | confirmed |
| Overcharge | +3.8 | +2.6 | +1.0 to +4.2 | confirmed |
| Fortifier | +2.2 | +2.0 | +0.4 to +3.6 | confirmed |
| Pierce | +2.4 | +1.6 | -0.1 to +3.2 | still unsure |
| Cryo Core | +2.2 | +1.2 | -0.4 to +2.8 | still unsure |
| Gatling (Duo) | +5.9 | +2.2 | -1.8 to +6.2 | still unsure |

All 6,000 matches together, with every range widened again because this is a second look at the first 3,000:

- Too strong: the six above, Chrono Shard (+1.8), Architect (Duo, +5.5), Iron Fortress (Duo, +3.7).
- Too weak: Ember Heart (-1.9), Scrap Magnet (-1.6).
- On the line: Ricochet (+1.4) and Thorns (-1.4). The app labels them, but the wider range touches zero.
- Every other Relic looks fine. The other ten Duos need more data.

The app does not know about the second look, so its labels for the 6,000 match file are slightly too sure.

By hero (hints only): Fortifier helps Cog (+10.4) and nobody else clearly. Overcharge helps Anvil (+8.4), Forge (+6.6) and Cog (+5.0).

Run 2 was played in two parts, because the first part hit a time limit after 2,803 matches. Five matches were played in both parts and came out identical.

## Known game bugs that touch these results

These belong to another task. They are not fixed here.

- Echo Chime often does nothing for Cinder, Bramble and Vesper.
- Pyre Brand adds nothing to Cinder's Flame Wall.
- The Apex Hunter and Shatter Storm Duos skip kills on rival heroes.

## Half done

Nothing. The owner has opened the real window and clicked in it.

## Next step

Decide on Time Warp, Overcharge and Fortifier. After a number changes, run the same seeds again and compare. In this folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\run.ps1 --matches 3000 --seed 1 --go
```

## Waiting on the owner

- Say whether to push the branch.
- Decide what to do about Time Warp, Overcharge and Fortifier.
