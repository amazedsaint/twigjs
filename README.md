# TwigJS

TwigJS reads the TypeScript function you use to pick a winner and tells you **how far the inputs can change before you need a different choice**.

We tried it on a warehouse shuttle. Its carriage moves either 2 kg or 6 kg. The controller has one damping setting for the whole shift. When tomorrow's orders come in, how many heavy jobs would make us change that setting?

We ran a sliding joint in Isaac Lab with PhysX and repeated the experiment in MuJoCo. **The two simulators picked the same setting for 403 of 404 workloads.** The interesting case was the one they disagreed on. A single move settled one tick earlier in MuJoCo. The shift called for that move 54 times.

[Run the robotics examples](examples/README.md) · [Inspect the experiment](docs/robotics.md) · [API](docs/api.md) · [Benchmarks](BENCHMARKS.md)

## Try the disagreement

You need Node 22.18+ or Node 24. The simulation results are in the repository, so you can replay them without installing a simulator.

```sh
git clone https://github.com/amazedsaint/twigjs.git
cd twigjs
npm ci
npm run build
npm run cases -- robotics
npm run play
```

Open the [shuttle playground](http://127.0.0.1:8080/examples/playground/shuttle.html) and click **Show the disagreement**. At 46 heavy sets, PhysX favors a damping gain of 70 N·s/m by two ticks. MuJoCo favors 80 by 52 ticks. Add one more heavy set and both pick 100.

The bars show the full range of workloads where each gain wins. Dragging the slider changes the order mix. Switching the travel distances loads a different set of measurements.

## Put a limit on overshoot

A fast move can travel well past its target before settling. At the playground's starting point, the quickest setting overshot by **34.607 mm** on one move. Suppose we want to compare only settings that stayed within 10 mm of overshoot across all six test moves.

That leaves four of the eleven gains we tested. Each light or heavy set contains one move apiece of 200, 400 and 600 mm, each starting from rest. These are their [recorded settling times](examples/data/shuttle.csv), summed in 240 Hz ticks.

```ts
import { compile } from '@twigjs/decision'

type Timing = { kd: number; light: number; heavy: number }
const rows = [
  { kd: 110, light: 534, heavy: 532 },
  { kd: 120, light: 593, heavy: 445 },
  { kd: 130, light: 652, heavy: 495 },
  { kd: 140, light: 709, heavy: 571 }
]

function fastest(options: readonly Timing[], heavySets: number) {
  const ticks = (r: Timing) => (100 - heavySets) * r.light + heavySets * r.heavy
  let best = 0
  for (let i = 1; i < options.length; i++) {
    if (ticks(options[i]) < ticks(options[best])) best = i
  }
  return best
}

const shift = compile(fastest, [rows], 40, { domain: [0, 100] })
console.log(shift.intervals(0))
// [{ winner: 0, lo: 0, hi: 40 }, { winner: 1, lo: 41, hi: 100 }]
```

**One extra heavy set changes the answer.** At 40 heavy sets, gain 110 wins by 60 ticks. At 41, gain 120 wins by 86. You can check the crossover by hand. Going from 110 to 120 costs 59 ticks per light set and saves 87 per heavy set. The switch happens when `87 * heavySets > 59 * (100 - heavySets)`.

TwigJS finds the comparison in the loop and works out the winning intervals from the arithmetic. The strict `<` keeps the earlier row on ties. `intervals(0)` asks about the first list of options. Each `winner` indexes a row in that list.

```ts
shift.setRate(41)
console.log(rows[shift.winner(0)].kd) // 120

// A tighter 1 mm screen leaves only the last two settings.
const shortlist = rows.slice(2)
shift.replace(0, shortlist)
console.log(shortlist[shift.winner(0)].kd) // 130
```

Use `setRate` for a new input. Use `replace` with a fresh array when the options change. The [overshoot example](examples/robot-overshoot.mjs) builds each shortlist from the CSV and checks every mix against the individual moves.

## What the answer covers

The simulator supplies the measurements. TwigJS works on the **decision you make with them**. Here the controller can saturate and the carriage can oscillate. Once we've timed each move, its contribution to a shift is just its measured duration times the number of repetitions.

We verified all **1,616 decisions** across four simulation sweeps by adding up the 300 moves in each workload. We also tried a finer physics step while keeping the controller rate fixed. Four physics steps per update changed 29 of the original 404 choices. These are simulated results for an idealized axis. Sampled overshoot doesn't bound motion between samples.

[See the runs and the one-tick sensitivity proof](docs/robotics.md) · [Reproduce the simulations](examples/isaac/README.md)

For a one-off choice among eleven gains, we'd use a loop. On our DGX Spark, a direct scan took 6.35 µs for 404 decisions. TwigJS took 21.63 µs including discovery and three replacements. We use TwigJS here because the operator can see the entire schedule and the next switch. [Timing method and raw samples](BENCHMARKS.md)

## Other decisions you can run

| In your application | Start here |
| --- | --- |
| A tote has to get to packing. Can the lift and aisle waits change together? | [Check a whole rectangle of delays](examples/robot-picking.ts) with `compileVector`. |
| An inspection robot loses its usual dock to another team. | [Reassign the remaining jobs](examples/robot-inspection.ts). The winning index stays the same but points to a different dock. |
| A scanner can run inference locally or send an image to a remote GPU. | [Move both delays](http://127.0.0.1:8080/examples/playground/edge.html) or [read the code](docs/processors.md). |
| A replay viewer needs to choose how often to save checkpoints. | [Price the writes and every possible seek](examples/simulation-checkpoints.ts). |
| An inventory screen needs to catch up after a lost update. | [Check the client revision before comparing bytes](docs/dashboard.md). |
| A café orders sandwiches before the lunch rush. | [Find the forecast that justifies another tray](examples/inventory-order.ts). |
| A field notebook suggests a species from bill measurements. | [Review a stable but incorrect match](docs/applications.md#biology) on published penguin data. |

[All 34 examples](examples/README.md) · [Worked calculations](docs/applications.md) · [Hardware and networking](docs/systems.md)

## Using TwigJS in your app

Use `compile` for a selector that returns an index. If you already have a function that scores one row, use `compileScore`. For several changing inputs, `compileVector` can check whether one option wins over a whole box of integer values.

The supported scores have a fixed term plus a weighted sum of integer inputs. Keep functions pure and rows immutable. For unsupported code such as [rounding up to radio frames](examples/packet-batching.ts), TwigJS calls your original function. Missing bounds are reported as `null`. [Debug a fallback](docs/recognition.md) or [inspect the planner](docs/planner.md).

Run `npm run check` for the full build and test suite. To use the SDK in another project, run `npm pack` here and `npm install /path/to/twigjs-decision-0.3.0.tgz` there. The package ships ES modules and TypeScript declarations. We haven't published it to npm.

TwigJS is experimental. No open-source license has been selected. [Third-party notices](NOTICE.md)
