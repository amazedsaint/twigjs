# How long can we afford to spend in gzip?

On one run the [gateway example](../examples/compression.mjs) saved 42,111 bytes on a batch of pressure readings. On a 1 Gb/s link that buys about a third of a millisecond. We timed a compression and decompression round trip to see whether it would fit.

```sh
node examples/compression.mjs
node examples/compression.mjs README.md
```

With no arguments the script generates 1,024 readings. Pass it any local file up to 1 MiB to measure your own payload. It never sends the file anywhere.

## Counting nanoseconds per byte

In one set of runs, a 48,319-byte JSON batch shrank to 6,208 bytes. That's 42,111 bytes we can skip sending.

On a link delivering 1 Gb/s of payload, each byte takes 8 nanoseconds. Saving those bytes buys **336,888 ns**, about a third of a millisecond. Spend more than that compressing and decompressing the batch, and you finish sooner by sending the original.

Drop the link to 100 Mb/s and the same work can take ten times as long.

We use nanoseconds per byte as the input, so transmission time is a multiplication.

```ts
import { compileScore } from '@twigjs/decision'

type Transfer = { codecNs: number; bytes: number }
const raw = { codecNs: 0, bytes: 48319 }
const gzip = { codecNs: 216604, bytes: 6208 }
const elapsed = (r: Transfer, nsPerByte: number) => r.codecNs + r.bytes * nsPerByte

const upload = compileScore(elapsed, [[raw, gzip]], 8, { domain: [1, 8000] })
console.log(upload.winner(0))        // 1, gzip
console.log(upload.explain(0).lo)    // 6, the first whole ns/byte where gzip wins
```

Higher values of `nsPerByte` mean a slower link. At 5 ns/byte, saving 42,111 bytes buys 210,555 ns. That's just short of the 216,604 ns gzip needs. At 6 ns/byte the savings cover it.

### A slow sample changed the answer

Those numbers are from [run 4](../results/v0.2/compression.csv). Now keep the link fixed at 1 Gb/s and use the 90th percentile of the same run's encode and decode times.

```ts
upload.replace(0, [raw, { ...gzip, codecNs: 336997 }])
console.log(upload.winner(0))           // 0, raw
console.log(upload.explain(0).above)    // { rate: 9, winner: 1 }
```

Sending the raw bytes wins by 109 ns. I wouldn’t change the default on that margin. We repeated the measurement in fresh processes.

### Twelve runs on the same input

We started a fresh Node process for each run on Linux x64 with Node 24.24.0. Each process warmed up five times, then timed 41 complete gzip level 1 and gunzip pairs. The timer includes buffer allocation inside those calls. We verified that each decoded buffer matched the input after stopping the timer.

The table counts how often gzip had the lower **modeled** time. Each row uses the same 12 sets of timings.

| Assumed payload rate | Time saved on the link | Using median codec time | Using 90th percentile codec time |
| --- | ---: | ---: | ---: |
| 1 Gb/s | 0.337 ms | 8 of 12 | 0 of 12 |
| 100 Mb/s | 3.369 ms | 12 of 12 | 10 of 12 |
| 10 Mb/s | 33.689 ms | 12 of 12 | 12 of 12 |

The [per-run measurements](../results/v0.2/compression.csv) include the median and the 37th ordered observation out of 41. To repeat the experiment in a shell, run `for i in {1..12}; do node examples/compression.mjs; done` in Bash.

Both halves of the codec ran on one machine. Transmission time is calculated, and we assume there's no overlap. If your gateway can start sending while it's still compressing, measure the elapsed time at the receiver. For a cached download, you may have paid for compression hours ago.

If you pay by the byte, the [dashboard example](dashboard.md) works directly with encoded lengths. For the cost of the SDK itself see [benchmarks](../BENCHMARKS.md).

## Picking a mirror for a software update

The [updater](../examples/download-mirror.ts) can fetch a release from either of two mirrors. The nearby one starts sending after 8 ms at 50 MB/s. The other takes 68 ms to get going and then delivers 200 MB/s. Here MB means a million bytes.

| Update | Nearby | Distant | Choice |
| --- | ---: | ---: | --- |
| 1 MB | 28 ms | 73 ms | Nearby |
| 4 MB | 88 ms | 88 ms | Nearby wins a tie |
| 5 MB | 108 ms | 93 ms | Distant |

After a slowdown to 100 MB/s, that 5 MB file now takes 118 ms from the distant mirror. The example uses `replace` to update the link estimate. The first whole size worth fetching there moves from 5 MB to 7 MB.

Try this with a trace from your updater. Group similar requests by connection state. An existing connection may have very little startup cost. Keep a later set of downloads aside to check how often the faster mirror in the model actually finishes first.

## Fixed-size radio frames

A radio on a fixed schedule gets one 450 µs slot per frame. It can fit eight ordinary readings in a frame, or twelve if it spends 180 µs packing the batch first. These are illustrative radio settings.

| Readings | Raw | Packed | Send |
| --- | ---: | ---: | --- |
| 8 | 450 µs | 630 µs | Raw |
| 9 | 900 µs | 630 µs | Packed |
| 13 | 900 µs | 1,080 µs | Raw |

The ninth reading pushes the raw batch into a second slot. At thirteen, both formats take two slots. [The packet example](../examples/packet-batching.ts) uses `Math.ceil` to count them. With `compileScore`, TwigJS keeps the original calculation and returns null bounds. Guessing a single switch from the results at 8 and 13 would miss every win in between. The second half of the script uses [`compileDiscrete`](discrete.md) to check every count against a deadline.

## A sensor that wakes too late

In [sensor-sleep.ts](../examples/sensor-sleep.ts) the board is idle for 250 ms. Standby uses 55 µJ. Deep sleep uses 28 µJ. Deep sleep also takes 800 µs to wake.

If the interrupt handler has to run within 200 µs, drop deep sleep from the list before comparing energy. Give it a millisecond and deep sleep becomes the better choice for gaps longer than 100 ms. These numbers are illustrative. Include the energy spent entering and leaving each mode when you measure your own board.

The same issue comes up when [queueing work on a GPU](processors.md). Time the job until the pixels are available to the caller. Stopping at the point where the GPU accepts the work leaves most of the wait out.
