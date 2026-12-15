# Why PhysX picked 70 and MuJoCo picked 80

Start `npm run play` after [building TwigJS](../README.md#run-the-example). The [shuttle walkthrough](shuttle.md) explains how a gain changes the time it takes the carriage to stop. You can also run `npm run cases -- robotics` to check the recorded runs from the terminal.

There's one order mix in the [shuttle demo](http://127.0.0.1:8080/examples/playground/shuttle.html) where the two simulators disagree. Click **Show the disagreement** and you'll land on it. The controller runs at 480 Hz, the longest move is 600 mm and 46 of the 100 sets are heavy.

Here's what we got when we added up the settling times for the two fastest settings. Smaller is better.

| Damping (N·s/m) | PhysX ticks | MuJoCo ticks |
| ---: | ---: | ---: |
| 70 | **100,538** | 100,538 |
| 80 | 100,540 | **100,486** |

The number that helped us track this down was 54. That's the difference between the two totals for gain 80. It's also the number of light sets in the shift.

Each light set includes a 600 mm move with the 2 kg carriage. In [the PhysX CSV](../examples/data/shuttle.csv) that move takes 254 ticks. In [MuJoCo](../examples/data/mujoco.csv) it takes 253. To see why, look at the speed just as the shuttle comes to rest.

| Tick | PhysX (mm/s) | MuJoCo (mm/s) |
| ---: | ---: | ---: |
| 252 | 10.381020 | 10.346130 |
| 253 | 10.033005 | 9.997760 |
| 254 | 9.696508 | 9.661064 |
| 255 | 9.370567 | 9.335653 |

We chose a cutoff of 10 mm/s. At tick 253 both simulations already have the carriage within 1 mm of the target. MuJoCo just makes the speed cutoff. PhysX takes another tick.

We [changed just that settling time](../test/shuttle-physics.mjs) in a copy of the PhysX data and ran the comparison again. Gain 80 went from losing by two ticks to winning by 52. You can reproduce the switch without touching the controller.

## The rig

We modeled a single horizontal axis of a shuttle. A base is fixed to the world and a prismatic joint lets the carriage move along X. There's no contact model, and we've left out friction and end stops. The commanded force in newtons is

$$F=\operatorname{clip}\big(800(x_{\rm target}-x)-k_d v, -80,80\big).$$

We use meters and seconds. The proportional gain stays at 800 N/m. The eleven values of $k_d$ run from 40 to 140 N·s/m in steps of 10.

Every move starts from rest at zero. We record three seconds, then work backwards to find the last time position error exceeded 1 mm or speed exceeded 10 mm/s. The next tick is the settling time. We insist on another 100 ms of samples in tolerance or the run fails. This matters with an oscillating carriage, which can pass through the target several times.

The [Isaac Lab script](../examples/isaac/shuttle.py) runs 132 slides side by side. That's eleven gains at two masses and six distances. We run the batch once at 240 Hz and again at 480 Hz. The [MuJoCo version](../examples/isaac/check_mujoco.py) steps one joint at a time. Both scripts print the samples in the table above. [Instructions for running them](../examples/isaac/README.md)

## What we counted as a shift

For each shift we added the times for 100 sets of independent moves. In the default set the carriage travels 200, 400 and 600 mm. The longer set adds 50 mm to each trip. A set is either all light (2 kg) or all heavy (6 kg). We pick one gain for the whole shift.

For example, at 240 Hz with gain 90, the light moves in the default set take 122, 141 and 154 ticks. That adds up to 417. The heavy set takes 604. With 47 heavy sets the total is

$$53\times417+47\times604=50{,}489\text{ ticks}.$$

That's the 210.371 seconds you see when the page loads. It's time spent settling. We didn't simulate a continuous shift or include the time to load the carriage and bring it back.

The [command-line replay](../examples/robot-shuttle.mjs) and the page share the [same scoring function](../examples/playground/shuttle-model.js). To check it, we also added up each of the 300 moves separately for every gain. There are 101 possible mixes at each rate for each set of distances. That gives us 404 comparisons per sweep, all using the same 264 measurements.

## Overshoot

Back on the default 240 Hz run, there's a good reason to be wary of gain 90. On the 600 mm heavy move the carriage reached 634.607 mm.

Suppose the job allows at most 10 mm of overshoot. We want the same setting available tomorrow even if the order mix changes, so we check every move with both masses. Here's the part of [robot-overshoot.mjs](../examples/robot-overshoot.mjs) worth borrowing. Filter the list before ranking it. The snippets below run from the root of the checkout.

```ts
import { readFileSync } from 'node:fs'
import { compileScore } from '@twigjs/decision'

const csv = readFileSync('examples/data/shuttle.csv', 'utf8')
const moves = csv.trim().split('\n').slice(1)
  .map(line => line.split(',').map(Number))
  .filter(([hz, , , mm]) => hz === 240 && [200, 400, 600].includes(mm))

const profiles = Array.from({ length: 11 }, (_, i) => {
  const kd = 40 + 10 * i
  const runs = moves.filter(m => m[1] === kd)
  if (runs.length !== 6) throw Error('Missing a move for gain ' + kd)
  const ticks = (kg: number) => runs.reduce((t, m) => t + (m[2] === kg ? m[4] : 0), 0)
  return { kd, light: ticks(2), heavy: ticks(6), peakUm: Math.max(...runs.map(m => m[5])) }
})

const rows = profiles.filter(r => r.peakUm <= 10_000)
const time = (r: typeof rows[number], h: number) => (100 - h) * r.light + h * r.heavy
const shift = compileScore(time, [rows], 47, { domain: [0, 100] })
console.log(rows[shift.winner(0)].kd) // 120
console.log(shift.intervals(0))
// [{ winner: 0, lo: 0, hi: 40 }, { winner: 1, lo: 41, hi: 100 }]
```

Only gains 110 through 140 make the cut. Going from 110 to 120 costs 59 ticks on each light set and saves 87 on each heavy one. That's why the switch happens at 41 heavy sets.

For a tighter limit the list itself changes. Keep the new array around. The index you get back refers to that array.

```ts
const shortlist = profiles.filter(r => r.peakUm <= 1_000)
shift.replace(0, shortlist)
console.log(shortlist[shift.winner(0)].kd) // 130
```

The CSV stores peaks sampled at the controller rate, rounded to micrometers. A peak between samples can be higher. We'd need more than these readings to specify clearance on a machine.

## How much does one tick matter?

We found ten settling times that differed between engines. Each differed by exactly one tick. The other 254 matched. So we asked what would happen if we let *every* recorded time be off by up to a tick, independently.

The worst case for today's winner is simple to construct. Add a tick to each of its moves and take one off every rival's moves. Each gain runs 300 moves, so this can erase a lead of 600 ticks. If the lead is exactly 600, the earlier row wins the tie.

This gives an exact check under that assumption. Each term in the sum has a nonnegative count, so no other choice of timing errors can hurt the winner more. And the errors we just picked are allowed. The replay makes those edits and asks TwigJS for the winners again. The [test](../test/shuttle-physics.mjs) checks the margins directly.

367 of 404 choices hold up. Of the 37 that could change, only the one at the top of this page actually changed in MuJoCo.

## A smaller physics step

The rate selector in the demo changes how often the controller wakes up. It also changes the physics step. To separate those effects we ran PhysX again, holding each command for two solver steps and then four. We kept reading the carriage at the original controller rate.

| Compared with one PhysX step per update | Settling times that changed, out of 264 | Gains that changed, out of 404 |
| --- | ---: | ---: |
| [MuJoCo, one step](../examples/data/mujoco.csv) | 10 | 1 |
| [PhysX, two steps](../examples/data/shuttle-2.csv) | 232 | 20 |
| [PhysX, four steps](../examples/data/shuttle-4.csv) | 244 | 29 |

Fifteen of the 29 changes in the last row happened on workloads that passed the one-tick check. The check assumed a one-tick error. Here we saw differences of up to 48 ticks. Even the two finer runs still disagree on nine choices.

We keep all four CSVs in the repo. TwigJS matches the direct sum in all 1,616 cases. If I were choosing a gain for hardware, the nine remaining disagreements are where I'd start measuring.

## Choosing a setting when the runs disagree

At 240 Hz with the original distances and a 10 mm overshoot limit, the first two simulators would change from 110 to 120 at 41 heavy sets. With two physics steps per update, PhysX changes at 47. With four it changes at 48.

We tried a question from [the hedging example](quant.md). If I choose a gain now, how much longer could I wait for the shuttle to settle than someone who knew which run we'd get?

[The script](../examples/robot-regret.mjs) subtracts the best eligible time in each run and takes the largest of those gaps. At 43 heavy sets, picking 110 could cost 378 extra ticks. Picking 120 could cost 582. At 44 the comparison flips to 524 versus 456. So we switch at **44**.

| Policy | Worst extra settling time over all 101 mixes and four runs |
| --- | ---: |
| Keep gain 120, the best single fixed gain | 25.42 s |
| Switch at 41, following the original PhysX run | 3.475 s |
| Switch at 44 | 1.90 s |

The last number is 456 ticks at 240 Hz. It measures the worst gap across those simulated shifts. It isn't time saved on every shift.

We removed each run in turn and recomputed the rule from the others. The cutoff stayed at 44. Run `node examples/robot-regret.mjs` to see the four held-out results. All runs share the same idealized mechanics.
