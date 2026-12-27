# Why PhysX picked 70 and MuJoCo picked 80

The two simulators picked the same damping gain for 403 of 404 [shuttle shifts](shuttle.md). One velocity sample explains the exception.

After [building TwigJS](../README.md#quick-start), run `npm run cases -- robotics` to replay the data. Or run `npm run play`, open the [shuttle demo](http://127.0.0.1:8080/examples/playground/shuttle.html) and click **Show the disagreement**.

## One tick, repeated 54 times

The exception was a 480 Hz shift with 46 heavy sets and 54 light ones. The longest move was 600 mm. Lower totals win.

| Damping (N·s/m) | PhysX ticks | MuJoCo ticks |
| ---: | ---: | ---: |
| 70 | **100,538** | 100,538 |
| 80 | 100,540 | **100,486** |

At gain 80 MuJoCo saved 54 ticks, exactly one per light set. We checked the 600 mm move with the 2 kg carriage. It settled at tick 254 in [PhysX](../examples/data/shuttle.csv) and 253 in [MuJoCo](../examples/data/mujoco.csv).

| Tick | PhysX (mm/s) | MuJoCo (mm/s) |
| ---: | ---: | ---: |
| 252 | 10.381020 | 10.346130 |
| 253 | 10.033005 | 9.997760 |
| 254 | 9.696508 | 9.661064 |
| 255 | 9.370567 | 9.335653 |

The velocities come from the simulators' own output. The CSV files store only settling ticks and peak overshoot. [Rerun the simulators](../examples/isaac/README.md) to see the velocity samples.

At tick 253 both carriages were within 1 mm of the target. Only MuJoCo was under the 10 mm/s speed limit. [Changing that one duration](../test/shuttle-physics.mjs) from 254 to 253 in a copy of the PhysX data turned a 2-tick loss into a 52-tick win.

## How we measured settling time

A carriage slides along a fixed horizontal rail. We omitted friction, contacts and end stops. Each move starts from rest at zero. The controller applies this force in newtons, with position in meters and velocity in m/s.

$$F=\operatorname{clip}\big(800(x_{\rm target}-x)-k_d v, -80,80\big).$$

The position gain stays at 800 N/m. Damping $k_d$ runs from 40 to 140 N·s/m in steps of 10.

We work backward through three seconds of samples. Settling time is the tick after the last position error above 1 mm or speed above 10 mm/s. We require another 100 ms in tolerance to rule out a brief pass through the target.

Each shift uses one gain for 100 sets of independent moves. A set covers 200, 400 and 600 mm, either all light (2 kg) or all heavy (6 kg). The longer version adds 50 mm to each move. We sum settling times only.

Each [simulation sweep](../examples/isaac/README.md) records 264 moves across 11 gains, both masses, six distances and two rates (240 and 480 Hz). That gives 404 decisions per sweep, one for each of 101 mixes at each rate and distance set. The [demo and CLI share a score](../examples/playground/shuttle-model.js). [Summing all 300 moves separately](../test/shuttle-physics.mjs) gave the same winners as TwigJS in all 1,616 cases across four sweeps.

## How much does one tick matter?

Of 264 settling times, 254 matched between engines. Ten differed by one tick each. What if *any* recorded duration could be off by one tick, independently?

The worst case adds a tick to every move for the winner and subtracts one from every rival's moves. All counts are nonnegative, so no allowed change can do worse. Over 300 moves that costs 600 ticks of margin. An exact tie goes to the earlier row.

[Replay those edits](../examples/robot-shuttle.mjs) and 367 of 404 PhysX choices hold. Of the 37 that could change, only one changed in MuJoCo.

## A smaller physics step

The demo changes the controller and physics rates together. We also ran PhysX with two and four solver steps per command, keeping the controller and measurement rates fixed.

| Compared with one PhysX step per update | Settling times that changed, out of 264 | Gains that changed, out of 404 |
| --- | ---: | ---: |
| [MuJoCo, one step](../examples/data/mujoco.csv) | 10 | 1 |
| [PhysX, two steps](../examples/data/shuttle-2.csv) | 232 | 20 |
| [PhysX, four steps](../examples/data/shuttle-4.csv) | 244 | 29 |

The four-step run differed by up to 48 ticks. Fifteen of its 29 changes passed the one-tick test on the original data. Even the two finer runs disagreed on nine choices. Those are the first nine we'd measure on a machine.

## Overshoot

At 240 Hz with the original distances and 47 heavy sets, gain 90 wins on time. The 6 kg carriage reached 634.607 mm on a 600 mm move.

For a **10 mm limit**, [filter before ranking](../examples/robot-overshoot.mjs). Check all six moves per gain so a change in load tomorrow won't invalidate the shortlist. Run this example from the checkout root.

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

Gains 110 through 140 qualify. Moving from 110 to 120 costs 59 ticks per light set and saves 87 per heavy set. At 41 heavy sets the savings outweigh the cost.

Tighten the limit to 1 mm with `replace`. The winner now indexes the new list.

```ts
const shortlist = profiles.filter(r => r.peakUm <= 1_000)
shift.replace(0, shortlist)
console.log(shortlist[shift.winner(0)].kd) // 130
```

We sample only at controller ticks and round peaks to micrometers. Peaks between samples can be higher. These numbers can't establish hardware clearance.

## Choosing a setting when the runs disagree

Keep the 10 mm limit at 240 Hz. Both one-step runs switch from 110 to 120 at 41 heavy sets. Two-step PhysX switches at 47 and four-step at 48.

We borrowed a question from [the hedging example](quant.md). How much longer might we wait than someone who knew which run to expect?

Discard gains that exceed the limit in any run. For each remaining gain, subtract the fastest eligible time in each run and keep the largest gap. Pick the smallest of those worst cases. That's [minimax regret](../examples/robot-regret.mjs).

| Heavy sets | Worst extra ticks at 110 | Worst extra ticks at 120 |
| ---: | ---: | ---: |
| 43 | **378** | 582 |
| 44 | 524 | **456** |

So we switch at **44 heavy sets**.

| Policy | Worst extra settling time over all 101 mixes and four runs |
| --- | ---: |
| Keep gain 120, the best single fixed gain | 25.42 s |
| Switch at 41, following the original PhysX run | 3.475 s |
| Switch at 44 | 1.90 s |

Switching at 44 cost at most 456 extra ticks (1.90 s). Run `node examples/robot-regret.mjs` to leave out each sweep in turn. The cutoff stayed at 44 every time. All four sweeps share the same idealized mechanics.

[All guides](README.md) · [Reproduce the simulations](../examples/isaac/README.md)
