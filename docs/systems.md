# How long can we afford to spend in gzip?

**About 0.34 ms** for this batch of 1,024 pressure readings on a 1 Gb/s link. That's the time saved by sending fewer bytes. Both compression and decompression have to fit.

After [setup](../README.md#quick-start), run the [gateway example](../examples/compression.mjs) on the sample or a local file up to 1 MiB. The file stays on your machine.

```sh
node examples/compression.mjs
node examples/compression.mjs README.md
```

## Counting nanoseconds per byte

In [run 4](../results/v0.2/compression.csv), gzip reduced 48,319 bytes to 6,208. A link delivering 1 Gb/s of payload takes 8 ns per byte. Saving 42,111 bytes saves **336,888 ns**.

The median round trip through gzip took 216,604 ns. Divide by 42,111 to get 5.14 ns per byte saved. We try whole nanoseconds, so gzip first wins at 6.

```ts
import { compileScore } from '@twigjs/decision'

type Transfer = { codecNs: number, bytes: number }
const raw = { codecNs: 0, bytes: 48319 }
const gzip = { codecNs: 216604, bytes: 6208 }
const elapsed = (r: Transfer, nsPerByte: number) => r.codecNs + r.bytes * nsPerByte

const upload = compileScore(elapsed, [[raw, gzip]], 8, { domain: [1, 8000] })
console.log(upload.winner(0))     // 1, gzip at 8 ns/byte
console.log(upload.explain(0).lo) // 6
```

### A slow sample changed the answer

Keep the link speed fixed. Replace the median with the same run's 90th percentile.

```ts
upload.replace(0, [raw, { ...gzip, codecNs: 336997 }])
console.log(upload.winner(0))        // 0, raw
console.log(upload.explain(0).above) // { rate: 9, winner: 1 }
```

Raw wins by just 109 ns. That's too close to pick a default from one run.

### Twelve runs on the same input

We ran [12 fresh Node processes](../results/v0.2/compression.csv) on Linux x64 with Node 24.24.0. Each warmed up five times and timed 41 pairs of gzip level 1 and gunzip, including buffer allocation. We checked the decoded bytes after timing. The 37th fastest pair gives the 90th percentile.

| Payload rate | Transmission time saved | Gzip wins using median | Gzip wins using 90th percentile |
| --- | ---: | ---: | ---: |
| 1 Gb/s | 0.337 ms | 8 of 12 | 0 of 12 |
| 100 Mb/s | 3.369 ms | 12 of 12 | 10 of 12 |
| 10 Mb/s | 33.689 ms | 12 of 12 | 12 of 12 |

We measured both codec calls on one machine and calculated transmission time assuming no overlap. For streaming, time the transfer through to the receiver. For precompressed files, leave compression out of the per-request cost.

See [payload sizes](dashboard.md) for a byte-only comparison and [benchmarks](../BENCHMARKS.md) for the cost of running TwigJS.

## Picking a mirror for a software update

Run [`node examples/download-mirror.ts`](../examples/download-mirror.ts). For a file of $m$ decimal MB, the nearby mirror takes $8 + 20m$ ms and the distant one takes $68 + 5m$ ms. At 4 MB both take 88 ms. At 5 MB the distant mirror saves 15 ms.

When that mirror slows from 200 to 100 MB/s, the script calls `replace` with $68 + 10m$. It now needs a 7 MB file to win. If your updater reuses connections, measure startup time on a warm connection too.

## Fixed-size radio frames

Run [`node examples/packet-batching.ts`](../examples/packet-batching.ts). A 450 µs slot fits eight raw readings or twelve packed ones. Packing costs 180 µs upfront.

| Readings | Raw | Packed | Faster |
| --- | ---: | ---: | --- |
| 8 | 450 µs | 630 µs | Raw |
| 9 | 900 µs | 630 µs | Packed |
| 13 | 900 µs | 1,080 µs | Raw |

Checking only 8 and 13 misses the entire range where packing saves a slot. With `Math.ceil` in the score, `compileScore` runs the original calculation and returns null bounds. [`compileDiscrete`](discrete.md) tries counts 1 through 24. With a 1,000 µs deadline, neither format works above 16.

## A sensor that wakes too late

Run [`node examples/sensor-sleep.ts`](../examples/sensor-sleep.ts). Over a 250 ms gap, deep sleep uses 28 µJ including transitions. Standby uses 55 µJ. But waking from deep sleep takes 800 µs.

For a 200 µs interrupt deadline, exclude deep sleep before comparing energy. With 1 ms to wake, both modes qualify. They tie at 100 ms of idle time and deep sleep wins from 101 ms.

The mirror speeds and device settings are illustrative. For another example of which costs to count, see [timing GPU work](processors.md).

[All guides](README.md) · [Measure an inventory update](dashboard.md)
