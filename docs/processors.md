# Is it worth waiting for the GPU?

For **33 thumbnails**, an idle GPU takes 4.05 ms in this example. Add 3 ms in the queue and the CPU finishes first at 6.6 ms.

After [setup](../README.md#quick-start), run `node examples/gpu-batch.ts`. The [worker](../examples/gpu-batch.ts) checks both wait times for every batch size from 1 to 128. These are illustrative times. For measured results see the [GB10 depth filter](gb10.md).

## Find the smallest batch worth sending

Start with decoded pixels. The GPU takes 2,400 µs to set up and 50 µs per photo including transfers. The CPU takes 200 µs per photo. Each photo saves 150 µs on the GPU, so setup breaks even at `2400 / 150 = 16`. The CPU wins ties because it's first in the list.

```ts
import { compile } from '@twigjs/decision'

type Device = { name: string; setup: number; perPhoto: number }
const cpu = { name: 'CPU', setup: 0, perPhoto: 200 }
const gpu = { name: 'GPU', setup: 2400, perPhoto: 50 }

function fastest(devices: readonly Device[], photos: number) {
  const time = (d: Device) => d.setup + d.perPhoto * photos
  let best = 0
  for (let i = 1; i < devices.length; i++) {
    if (time(devices[i]) < time(devices[best])) best = i
  }
  return best
}

const devices = [cpu, gpu]
const batch = compile(fastest, [devices], 32, { domain: [1, 128] })
console.log(batch.intervals(0))
// [{ winner: 0, lo: 1, hi: 16 }, { winner: 1, lo: 17, hi: 128 }]
```

## What changed since the last request?

Use `setRate` for a new photo count. A queue changes the cost of **every** batch size, so use `replace` with a fresh array. Editing the original array in place can leave a stale result.

```ts
batch.setRate(33)                         // rate is the photo count here
const selected = devices[batch.winner(0)]
console.log(selected.name, selected.setup + selected.perPhoto * 33) // GPU, 4050 µs
console.log(batch.stats().referenceCalls) // 0 calls to fastest so far

const queued = { ...gpu, setup: gpu.setup + 3000 }
batch.replace(0, [cpu, queued])
console.log(batch.explain(0).above)       // { rate: 37, winner: 1 }
console.log(batch.winner(0))              // 0, CPU
```

The queue moves the tie to `(2400 + 3000) / 150 = 36` photos. At 37 the GPU wins again. The call count is zero because `intervals(0)` built the schedule up front. Normally `winner(0)` starts by calling `fastest` directly.

## What if the GPU is across the network?

A [warehouse scanner](../examples/edge-inference.ts) can classify a part locally in 48 ms. A remote worker takes 9 ms plus a round trip and time in the queue. At the current delays that adds up to `9 + 24 + 8 = 41` ms.

Can you keep sending frames to the remote worker if both delays vary?

```ts
import { compileVector } from '@twigjs/decision'

type Delay = { network: number; queue: number }
type Site = { compute: number; remote: number }
const sites = [{ compute: 9, remote: 1 }, { compute: 48, remote: 0 }]

const job = compileVector(
  (s: Site, d: Delay) => s.compute + s.remote * (d.network + d.queue),
  sites,
  { network: 24, queue: 8 },
  { domain: { network: [0, 100], queue: [0, 50] } }
)

console.log(job.stability({ network: [20, 29], queue: [7, 10] }).stable)
// true

console.log(job.stability({ network: [20, 29], queue: [7, 11] }).counterexample)
// { inputs: { network: 29, queue: 11 }, winner: 1 }
```

With the first limits the worst case is `9 + 29 + 10 = 48` ms. The remote worker comes first and keeps the tie. Allow one extra millisecond in the queue and local wins at the reported corner.

Use `stability` to check known limits. [Use `explain()`](geometry.md) to find the nearest change.

[All guides](README.md) · [Replay measurements from a GB10](gb10.md)
