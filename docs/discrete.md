# When should a radio pack its readings?

A frame takes 450 µs in this example. It holds eight raw readings or twelve packed ones. Packing costs 180 µs per batch.

At nine readings, packing saves a whole frame. At thirteen, both formats need two frames and packing wastes 180 µs. A single cutoff would miss that second switch.

## Give each batch 1,000 µs

Use `compileDiscrete` to try every batch size. Return a time in microseconds for each format, or `null` if it misses the deadline. The fastest eligible format wins. The first row keeps a tie.

```ts
import { compileDiscrete } from '@twigjs/decision'

const formats = [
  { name: 'raw', perFrame: 8, setup: 0 },
  { name: 'packed', perFrame: 12, setup: 180 }
]
const batch = compileDiscrete((format, count) => {
  const frames = Math.ceil(count / format.perFrame)
  const us = format.setup + 450 * frames
  return us <= 1000 ? us : null
}, formats, [1, 24])

for (const { lo, hi, winner } of batch.intervals()) {
  console.log(lo, hi, winner === null ? 'too late' : formats[winner].name)
}
```

```text
1 8 raw
9 12 packed
13 16 raw
17 24 too late
```

At 17 readings even the packed batch takes `180 + 2 × 450 = 1,080` µs. `batch.winner(17)` returns `null`. Asking for 25 throws because the table ends at 24.

## What it costs

Trying two formats at 24 batch sizes takes 48 score calls up front. Lower the packing cost to 100 µs and 17 readings fit exactly. Replacing the rows runs all 48 calls again.

```ts
const quicker = [formats[0], { ...formats[1], setup: 100 }]
batch.replace(quicker)
console.log(batch.winner(17)) // 1
console.log(batch.evaluations) // 96
```

[Each build](api.md#small-integer-tables) allows up to 1,000,000 signed 32-bit inputs and 2,000,000 calls. Scores must be safe integers or `null`. For a tight loop, `copyTable()` gives a snapshot. Read slot `count - 1` here because the domain starts at 1. A gap is `-1`. Refresh the copy after `replace`.

After [setup](../README.md#quick-start), run `node examples/packet-batching.ts`. The [script](../examples/packet-batching.ts) also checks `compileScore`, which runs `Math.ceil` on demand and returns no bounds. For occasional reads, calculate the time directly. In [our radio benchmark](../BENCHMARKS.md#radio-batches) that beat building a table for 20 reads. For a real frame format, see [CAN FD](can.md).

[All guides](README.md) · [Table limits and return values](api.md#small-integer-tables)
