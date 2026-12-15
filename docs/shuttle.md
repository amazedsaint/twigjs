# Pick a damping gain for a warehouse shuttle

We need one damping setting for 100 sets of moves. With 45 heavy sets, gain 70 was fastest. With 50, gain 100 won. A sweep in steps of five misses **gain 90**, which wins only at 47 and 48.

[Build TwigJS](../README.md#quick-start), then run `node examples/robot-shuttle.mjs`. It reads [recorded Isaac Lab timings](../examples/data/shuttle.csv). You don't need a simulator.

## One shift

Damping opposes the carriage's motion along the rail. Too little and it oscillates around the target. Too much and it creeps up to the stop.

Each set covers 200, 400 and 600 mm in separate moves from rest. The carriage weighs 2 kg for a light set or 6 kg for a heavy one.

Each row pairs a gain (`kd`, in N·s/m) with both settling times in ticks at 240 Hz.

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

Gain 90 takes 417 ticks per light set and 604 per heavy set. That's `53 × 417 + 47 × 604 = 50,489` ticks, or 210.371 seconds. We count only settling time, excluding loading and return trips.

## When should we switch?

For the winning index alone, [the loop was faster](../BENCHMARKS.md). To see where the answer changes, pass the same function to `compile`.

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

Each heavy set replaces a light one. For gain 90 that adds 187 ticks, so its total is `41700 + 187 * heavySets`. This line drops below gain 70's between 46 and 47. Gain 100 beats it at 49.

TwigJS reads the loop and computes the crossings without calling `fastest` for each mix. The strict `<` keeps the earlier row on ties. The `0` in `intervals(0)` selects the first list in `[rows]`.

Use `explain(0).above` for the next change.

```ts
shift.setRate(48)
console.log(rows[shift.winner(0)].kd) // 90
const next = shift.explain(0).above
if (next) console.log(next.rate, rows[next.winner].kd) // 49, 100
```

## Try it

Run `npm run play` and open the [shuttle demo](http://127.0.0.1:8080/examples/playground/shuttle.html). Change 47 to 49, then click **Show the disagreement** to see [why PhysX and MuJoCo picked different gains](robotics.md).

At 47, gain 90 took the heavy carriage 34.607 mm past the target. [Limit overshoot to 10 mm](robotics.md#overshoot) and the winner becomes 120.

[All guides](README.md) · [How the two simulators differed](robotics.md)
