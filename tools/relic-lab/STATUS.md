# Relic Lab: status

Last change: 2026-12-31. Branch `feat/relic-lab-blood`. Not pushed.

## Works

- Start, Stop, match count, first seed, live progress with time left, ranked Relics and Duos, details for each Relic by day and by hero, Save table.
- Clear messages when Node is missing, when it crashes, and when its output cannot be read.
- No Node process is left after a finished run, a stopped run, a crash, or a forced end of the app.
- The same seed and count give the same matches: seeds 1 to 6 came out identical from 6 workers and from 10.

## First real run

3,000 bot-only matches from seed 1, game files `c3fd86a1`, 54 minutes (55 matches a minute). Effects are wins in 100 matches.

| Too strong | Effect | Range |
|---|---|---|
| Overcharge | +3.8 | +1.8 to +5.7 |
| Pierce | +2.4 | +0.4 to +4.3 |
| Fortifier | +2.2 | +0.3 to +4.2 |
| Cryo Core | +2.2 | +0.2 to +4.2 |
| Time Warp (Duo) | +9.9 | +5.4 to +14.5 |
| Gatling (Duo) | +5.9 | +1.3 to +10.5 |

No Relic or Duo is clearly too weak. Ember Heart is the lowest at -1.9 (-3.9 to 0.0). 17 Relics look fine. 11 Relics and 12 Duos need more data.

Overcharge and Time Warp are clear. The other four are close to the line, so a second run should confirm them before anyone changes a number.

## Known game bugs that touch these results

These belong to another task. They are not fixed here.

- Echo Chime often does nothing for Cinder, Bramble and Vesper.
- Pyre Brand adds nothing to Cinder's Flame Wall.
- The Apex Hunter and Shatter Storm Duos skip kills on rival heroes.

## Half done

- Nobody has clicked through the real window yet. Clicks and typing are tested against the same code without a window.

## Next step

Run 3,000 more matches from first seed 3001 and compare. In this folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\run.ps1 --matches 3000 --seed 3001 --go
```

## Waiting on the owner

- Try the app.
- Say whether to push the branch.
- Decide what to do about Overcharge and Time Warp.
