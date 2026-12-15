# The damping setting we almost skipped

You can run this example on a laptop. From the [checkout](../README.md#run-the-example) run `npm ci` and `npm run build`, then `node examples/robot-shuttle.mjs`. The script reads the recorded times. The code below shows how to get the same answer with your own loop.

We ran a warehouse shuttle simulation in Isaac Lab. With 45 heavy jobs out of 100, the fastest damping setting was 70. With 50 heavy jobs it was 100. Try every fifth job count and you'll never pick 90.

At 47 and 48, **90 is the fastest setting**.

## The loop

One job consists of a 200 mm move, a 400 mm move and a 600 mm move. Each starts from rest. We repeated the job at eleven damping gains (`kd`, in N·s/m) with a 2 kg carriage and a 6 kg carriage.

We have to pick one gain for the entire shift. This loop minimizes the time spent settling, using the [measurements from our 240 Hz run](../examples/data/shuttle.csv).

```ts
import { compile } from '@twigjs/decision'

type Timing = { kd: number; light: number; heavy: number }

const rows = [
  // damping gain, ticks per light set, ticks per heavy set
  [40, 475, 1392], [50, 380, 1115], [60, 327, 926],
  [70, 262, 782],  [80, 352, 684],  [90, 417, 604],
  [100, 473, 545], [110, 534, 532], [120, 593, 445],
  [130, 652, 495], [140, 709, 571]
].map(([kd, light, heavy]) => ({ kd, light, heavy }))

function fastest(options: readonly Timing[], heavySets: number) {
  const ticks = (r: Timing) => (100 - heavySets) * r.light + heavySets * r.heavy
  let best = 0
  for (let i = 1; i < options.length; i++) {
    if (ticks(options[i]) < ticks(options[best])) best = i
  }
  return best
}

console.log(rows[fastest(rows, 47)].kd) // 90
```

For a single answer I'd keep the loop. On this small table [it beat TwigJS](../BENCHMARKS.md).

The demo also shows the range of jobs each setting wins. To get both ends of each range, pass the same loop to `compile`.

```ts
const shift = compile(fastest, [rows], 47, { domain: [0, 100] })

for (const { lo, hi, winner } of shift.intervals(0) ?? []) {
  console.log(lo, hi, rows[winner].kd)
}
```

| Heavy sets out of 100 | Fastest gain (N·s/m) |
| ---: | ---: |
| 0–46 | 70 |
| 47–48 | 90 |
| 49–54 | 100 |
| 55–100 | 120 |

Here's where that narrow range comes from. Gain 90 costs `41700 + 187 * heavySets` ticks. It overtakes 70 between 46 and 47 heavy sets. Two jobs later, 100 overtakes it.

TwigJS reads the comparison in `fastest` and works out those crossings from the coefficients. It doesn't have to call `fastest` at every input. The strict `<` in the loop means the earlier row keeps a tie.

The `0` in `intervals(0)` means the first list. You can pass several lists if they share the same input.

```ts
shift.setRate(48)
console.log(rows[shift.winner(0)].kd) // 90
const next = shift.explain(0).above
if (next) console.log(next.rate, rows[next.winner].kd) // 49, 100
```

There's a catch with 90. On the long move with the heavy carriage it went almost 35 mm past the target. With 47 heavy sets and [a 10 mm overshoot limit](robotics.md#overshoot), the best remaining setting is 120.

## Try another shift

Start `npm run play` and open the [shuttle demo](http://127.0.0.1:8080/examples/playground/shuttle.html). It starts at 47. Try 49, then click **Show the disagreement** to see the one case where our MuJoCo run picked a different setting. [We traced it to a single velocity sample.](robotics.md)

The CSVs are in the repo. You only need the [simulators](../examples/isaac/README.md) to collect fresh measurements.
