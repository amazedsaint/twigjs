# Waiting for a GPU

A photo editor has 32 thumbnails to make. On an idle GPU we'd send the whole batch there. If there's a job with 3 ms left in front of us, it's quicker to finish on the CPU.

The [worker](../examples/gpu-batch.ts) starts with decoded images. We use illustrative timings of 200 µs per image on the CPU and 50 µs on the GPU including copies. The GPU also takes 2,400 µs to set up the batch.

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

Sixteen images save exactly enough time to pay for setup. The CPU comes first and keeps the tie. For 17 or more we use the GPU.

For a comparison using real device timings, see [the depth filter on a DGX Spark](gb10.md).

## A job enters the queue

Adding a photo takes the GPU estimate from 4 ms to 4.05 ms. That calls for `setRate`. A new job ahead of us changes the cost of using the GPU at *every* batch size. That calls for `replace`.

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

At 33 photos the CPU now finishes in 6.6 ms and the GPU in 7.05 ms. The next batch worth sending to the GPU has 37 photos.

Keep the returned handle around. Use `setRate` when the input changes and `replace` with a fresh array when a row changes. Editing the old array in place can leave a stale answer.

By default, `winner` starts out calling your function. TwigJS waits for repeated use before building a table of intervals. In this example we asked for `intervals` up front, which is why the call count is zero.

## Sending a frame from a warehouse scanner

The [warehouse scanner](../examples/edge-inference.ts) takes 48 ms to classify a part locally in this model. The remote GPU takes 9 ms plus the network round trip and queue time. At 24 ms on the network and 8 ms in the queue, remote wins by 7 ms.

Suppose the network varies from 20 to 29 ms. The queue varies from 7 to 10 ms. We want to know whether the same worker wins for **every combination** of those delays.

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

At the first limit, `9 + 29 + 10 = 48`. Remote comes first in the list and keeps the tie. Allow one more millisecond in the queue and the device wins at the corner shown above.

Use `stability` when you have limits to check. Use `explain()` when you want TwigJS to find the nearest change. [How the bounds work](geometry.md)
