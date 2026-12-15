# Should we pack the sensor readings?

A radio gets 450 microseconds per frame. It fits eight readings. If we spend 180 microseconds removing the padding from each batch, we can squeeze twelve readings into a frame.

Imagine a 1,000 µs deadline. These are example numbers, so you can work out what happens on a scrap of paper.

| Readings | Send as is | Pack first | What to do |
| ---: | ---: | ---: | --- |
| 8 | 450 µs | 630 µs | Send as is |
| 9 | 900 µs | 630 µs | Pack first |
| 13 | 900 µs | 1,080 µs | Send as is |
| 17 | 1,350 µs | 1,080 µs | Neither fits |

One more reading can cost an entire frame. The raw format loses at nine and comes back at thirteen. That's why a single cutoff won't work here.

## Try it

After [building TwigJS](../README.md#run-the-example), run `node examples/packet-batching.ts`. Here is the part that calculates the ranges. Each call to the score function describes just one format at one batch size. Return `null` to rule it out.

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

Try changing `1000` to `1100`. Packing gets the 17–24 range back because two frames plus setup take 1,080 µs.

## What it costs

Here the entire table costs 48 calls to the scoring function. That's two formats at each of 24 batch sizes, including sizes where neither works. `batch.winner(9)` returns row 1. `batch.winner(17)` returns `null`. Asking for 25 throws because we only built the table through 24.

```ts
const quicker = [formats[0], { ...formats[1], setup: 100 }]
batch.replace(quicker)
console.log(batch.winner(17)) // 1
console.log(batch.evaluations) // 96
```

`replace` evaluates the whole table again. That can easily cost more than a loop if the radio settings change frequently. [We timed both](../BENCHMARKS.md#radio-batches).

## When to use it

`compileDiscrete` works with rounding and conditionals because it runs your function on every input in the range. You have to opt in. With the same `Math.ceil`, [`compileScore`](recognition.md) just runs the function when asked and reports no bounds.

For a small table that you'll read repeatedly, `copyTable()` gives you a typed array. Subtract the lower endpoint from your input before indexing it. In this example nine readings use slot eight. A missing choice is stored as `-1`. Take a new copy after replacing the formats.

See the [input limits](api.md#small-integer-tables) or follow a real frame format in [the CAN FD guide](can.md).
