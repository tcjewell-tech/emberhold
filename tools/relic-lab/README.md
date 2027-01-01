# Relic Lab

A small desktop app that answers one question: which of Emberhold's Relics and Duos are too strong, and which are too weak?

Bots play whole matches in the background. The app ranks every Relic by what it does to a team's chance to win. The ranges settle as more matches come in, and the verdicts appear when the run is done.

**These are bots that take Relics at random, not human players.** Read the answer as a hint about the numbers in the game, not about how people play. The lab reports. It never changes a Relic.

## Run it

In PowerShell, in this folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\run.ps1
```

`run.ps1` builds the app the first time, then opens it. Press **Start**. 1,500 matches give a first answer. 3,000 give a good one. The line under the progress bar shows how long is left.

You need:

- **Node.js**, the program that runs the game's rules. The game needs it too.
- **Blood 0.0.29** (`#1d5852f2`), the language the app is written in. It is only needed to build the app. Blood is pre-alpha and its Windows version is experimental, so another version may not build this. Get it from [its releases page](https://github.com/anomalyco/blood/releases).

Each run uses half of the PC's processor cores, at low priority.

## How it works

### The fair test

The easy way would be to compare the win rate of teams that own a Relic with teams that do not. That is misleading. A team that lives longer gets more drafts, so it owns more Relics because it is winning.

So the lab runs an experiment instead:

1. The game offers a bot three Relics, as it always does.
2. The lab makes the bot take one of the three at random. The choice goes in as a normal `pick` input. Nothing else changes.
3. For each Relic, the lab looks only at the drafts that offered it. It compares the bots that **took it** with the bots that **were offered it and took something else**.

Both groups were offered the same Relic, at the same kinds of moments, by teams in the same kinds of positions. Only luck decided who took it. So late picks, long matches and winning teams cannot tilt the answer.

The result is written as **wins in 100**. "+4" means that taking the Relic wins about 4 more matches in 100 than taking one of the other two on offer.

Two more things keep luck down. All three teams field the same five heroes in a match, so no team wins by its lineup. The seed also steps through four lineups (all 11 heroes) and all 7 maps.

### The range

Every Relic has a best guess and a range. The true effect should be inside the range. More matches make it narrower.

- Five heroes share one result, and so do all the picks in one match. So the lab treats each match as one block when it works out the range. Counting each pick as new evidence would make the ranges too narrow.
- There are 32 Relics. Look at 32 things and luck will make one look special. So each range is made wider (the Bonferroni rule): the chance that luck puts even one wrong label on the whole list is at most about 5 in 100. The 14 Duos are a list of their own.

### The verdicts

Verdicts appear only when a run is finished. If you could watch the labels come and go during a run, about 3 runs in 4 would show a wrong one at some moment, by luck alone. Judged once, at the end, it is at most about 1 run in 20. These rules were fixed before the first real run.

| Verdict | Rule |
|---|---|
| too strong | the whole range is above zero, and the best guess is at least 1 win in 100 |
| too weak | the whole range is below zero, and the best guess is at least 1 win in 100 |
| looks fine | the whole range is within 3 wins in 100 of zero |
| not enough data | anything else, or fewer than 100 picks or 100 passes |

### Duos

A Duo needs two Relics. The lab looks at drafts where a bot already holds one half and is offered the other. It compares the bots that finished the Duo with the ones that took something else. The number holds the second Relic's own strength too, not only the Duo's bonus.

### By day and by hero

Click a Relic to see these. They are hints. They hold less data, and they get no verdict.

## What it cannot tell you

- **How people play.** People build around a Relic. Bots do not. A Relic that needs a plan will look worse here than it is.
- **Strength on its own.** A Relic is compared with the other Relics, so the list always balances around zero. "Too strong" means stronger than the rest.
- **A Relic passed over can come back.** A bot may take it in a later draft. That makes every effect look a little smaller than it is.
- **Other setups.** It plays the standard match, default Aspects, and no rerolls. Mastery drafts are left to the bots.
- **Trying again until you like it.** Choose the match count first. If you run again and again until something stands out, that label is weaker than it looks.
- **Matches nobody wins.** A draw, or a match longer than an hour, counts as a loss for all three teams. The saved table says how many there were.
- **Bugs count too.** If a Relic has a bug, its result includes the bug. `STATUS.md` lists the known ones.

## The same run twice

A run is fixed by its match count, its first seed and the game's files. It gives exactly the same answer again, whichever processor core finishes first. Matches are handed over in seed order, and the sums are whole numbers. A stopped run equals the first part of the full one.

A saved table carries an 8 letter fingerprint of the files in `public/` in its name. If two tables differ there, they measured different versions of the game. The fingerprint does not cover the lab itself, so if you change `runner.mjs` or `stats.blood`, rename the old tables.

## Files

| File | What it does |
|---|---|
| `runner.mjs` | Node. Plays the matches with the game's own `public/sim.js` and `public/bots.js`. Writes one line of JSON per match. |
| `player.blood` | Starts, reads and stops `runner.mjs`. |
| `record.blood` | Checks every line before anything uses it. |
| `stats.blood` | The sums, ranges and verdicts. |
| `run.blood` | One run from Start to its end, and the saved table. |
| `look.blood`, `main.blood` | Colours and the window. |
| `fake.blood` | Made-up matches with a known answer, for the tests. |
| `shoot.ps1` | Draws the app to a picture without opening a window. |

## Without the window

```powershell
New-Item -ItemType Directory -Force results
node runner.mjs 3000 1 > results\run.jsonl
.\relic-lab.exe --open results\run.jsonl
.\relic-lab.exe --open results\run.jsonl --table > results\run.csv
```

Use PowerShell 7 for the second line. Windows PowerShell 5.1 saves text in a form the app cannot read.

## Tests

```powershell
blood test --release
node --test runner.test.mjs
```

The first takes a few seconds. It plants strong and weak Relics in made-up matches and checks that the lab finds them and leaves the neutral ones alone. The second plays real matches and takes under a minute. Neither is part of `npm test`.

## Later ideas

- Change a Relic's number in the app and measure the new version.
- Compare two versions of the game side by side.
- Suggest new numbers automatically.
- Aspects, other modes, and bots that pick with a plan.
