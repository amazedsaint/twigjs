# Hardware and networking decisions

A gateway has 1,024 pressure readings to send. Each batch is different, so we pay for compression every time. How slow does the link have to be for gzip to save time?

The [compression example](../examples/compression.mjs) measures a gzip round trip on your machine. Build TwigJS once, then try it on the sample readings and a file of your own.

```sh
node examples/compression.mjs
node examples/compression.mjs README.md
```

The first command generates the readings. The second uses a file of your choice, up to 1 MiB. Both run offline. Try a file you've already compressed. It may get bigger.

## Turning bytes saved into a time budget

In one set of runs, a 48,319-byte JSON batch shrank to 6,208 bytes. That's 42,111 bytes we can skip sending.

On a link delivering 1 Gb/s of payload, each byte takes 8 nanoseconds. Saving those bytes buys **336,888 ns**, about a third of a millisecond. Spend more than that compressing and decompressing the batch, and you finish sooner by sending the original.

At 100 Mb/s, you have ten times as long. The bytes didn't change. The value of saving a byte did.

Here's the whole score. The raw row has zero codec time. Each row's byte count comes from the actual payload.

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

Raw wins by **109 nanoseconds**. That's a reason to measure again before changing a production policy. TwigJS can tell you exactly where the formula flips. It can't promise that tomorrow's measurements will land on the same side.

### Comparing the median with the slow tail over 12 runs

We started a fresh Node process for each run on Linux x64 with Node 24.24.0. Each process warmed up five times, then timed 41 complete gzip level 1 and gunzip pairs. The timer includes buffer allocation inside those calls. We verified that each decoded buffer matched the input after stopping the timer.

The table counts how often gzip had the lower **modeled** time. Each row uses the same 12 sets of timings.

| Assumed payload rate | Time saved on the link | Using median codec time | Using 90th percentile codec time |
| --- | ---: | ---: | ---: |
| 1 Gb/s | 0.337 ms | 8 of 12 | 0 of 12 |
| 100 Mb/s | 3.369 ms | 12 of 12 | 10 of 12 |
| 10 Mb/s | 33.689 ms | 12 of 12 | 12 of 12 |

The [per-run measurements](../results/v0.2/compression.csv) include the median and the 37th ordered observation out of 41. To repeat the experiment in a shell, run `for i in {1..12}; do node examples/compression.mjs; done` in Bash.

We measured the codec and modeled transmission. We used elapsed time on one machine for both endpoints and assumed each stage finishes before the next one starts. No network traffic was timed. These numbers say nothing about how fast TwigJS runs. [The SDK benchmarks](../BENCHMARKS.md) measure that separately.

In a real deployment, measure compression on the gateway and decompression on the receiver. If they overlap with transmission, time the complete pipeline. A cached download may have paid the compression cost hours ago. Charging it on every request would give the wrong answer. If you only pay for bytes, the [dashboard guide](dashboard.md) shows how to price a message from its serializer.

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

The ninth reading pushes the raw batch into a second slot. At thirteen, both formats take two slots. [The packet example](../examples/packet-batching.ts) uses `Math.ceil` to count them. TwigJS keeps the original calculation and returns null bounds. Guessing a single switch from the results at 8 and 13 would miss every win in between.

## Using measurements from your own devices

The [processor guide](processors.md) walks through the code for the image worker and the warehouse scanner.

**An image worker.** In [the thumbnail example](../examples/gpu-batch.ts), an idle GPU saves 150 µs per image after transfers. Its 2,400 µs setup cancels those savings at 16 images. With 3,000 µs of work ahead of you, it takes 36 images just to tie. Measure the time until pixels are available to the caller. Stopping the timer when the GPU accepts the job leaves most of the work out.

**A battery-powered sensor.** [The sleep example](../examples/sensor-sleep.ts) first removes any mode that wakes too slowly for a switch interrupt. With a 1 ms deadline, deep sleep saves energy for gaps longer than 100 ms. With a 200 µs deadline its 800 µs wake time disqualifies it, however long you expect to sleep. During a 250 ms gap, standby uses 55 µJ. Deep sleep would use 28 µJ. Use the board's own wake measurements and include entry and exit energy.

**A warehouse scanner.** In [the inference example](../examples/edge-inference.ts), remote execution starts 7 ms ahead. Network delay and queue time can each rise by 7 ms if the other stays still. When both rise by 4 ms, the device finishes first. Run `npm run play` and open [the interactive map](http://127.0.0.1:8080/examples/playground/edge.html). The outlined area shows exactly how far both inputs may move together. [How the SDK finds that area](geometry.md).

These last examples use illustrative numbers. Treat the code as a way to ask a question of your measurements. If the two workers give different results, decide which results are acceptable before comparing their times.
