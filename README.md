# TwigJS

TwigJS reads a TypeScript function that picks the best row in a list and finds **where the choice changes**.

Say the GPU is faster for a batch of 32 photos. You add one more. The time estimate is already stale, but do you need to compare the two processors again?

In the example below, TwigJS works out that the GPU wins for **every batch from 17 through 128**. Even if the app has never seen a batch of 33, it can look up the winner and calculate just the GPU time.

This works for integer scores like `setup + costPerPhoto * photos`. You can also use a fixed cost plus a weighted sum of several integer inputs.

[Run the examples](examples/README.md) · [API reference](docs/api.md) · [Integration guide](docs/dashboard.md) · [Benchmarks](BENCHMARKS.md)

## Run it locally

Use Node 22.18+ or Node 24. The checkout includes the SDK and its examples.

```sh
git clone https://github.com/amazedsaint/twigjs.git
cd twigjs
npm ci
npm run build
node examples/gpu-batch.ts
```

To use TwigJS in another project, run `npm pack` here, then `npm install /path/to/twigjs-decision-0.3.0.tgz` in your app. The package ships ES modules and TypeScript declarations. We haven't published it to npm.

## Start with the loop you already have

In [the thumbnail worker](examples/gpu-batch.ts), we start with decoded images. The CPU takes 200 µs per photo. The GPU takes 50 µs per photo including copies, plus 2,400 µs to set up the batch. These are example timings.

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

The `0` in `intervals(0)` picks the first list. Inside that list, `winner: 0` means CPU and `winner: 1` means GPU. Both ends of an interval are inclusive.

TwigJS reads the comparison in `fastest`. The GPU saves 150 µs per photo, so 16 photos pay for setup exactly. The strict `<` keeps the CPU on a tie. **The GPU first wins at 17.** TwigJS gets that boundary from the arithmetic without calling `fastest` for every batch size.

### Reuse the choice, recalculate the time

Going from 32 photos to 33 changes the GPU estimate from 4 ms to 4.05 ms. The same device still wins. A 3 ms job ahead of us in the GPU queue changes the calculation itself.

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

## Check a whole range of operating conditions

The [warehouse scanner](examples/edge-inference.ts) takes 48 ms to classify a part locally in this model. The remote GPU takes 9 ms plus the network round trip and queue time. At 24 ms on the network and 8 ms in the queue, remote wins by 7 ms.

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

Use `stability` when you have limits to check. Use `explain()` when you want TwigJS to find the nearest change. [How the bounds work](docs/geometry.md)

## Examples by domain

Run `npm run cases` for the ten worked examples or pick one domain. Each program checks the result against a second calculation before printing it.

| Command | A decision in the application | Related example |
| --- | --- | --- |
| `npm run cases -- web` | [Update an inventory dashboard](examples/dashboard-refresh.ts). A patch ties the full snapshot at 37 edits. | [Index a product catalog](examples/search-index.ts) |
| `npm run cases -- robotics` | [Choose a warehouse route](examples/robot-picking.ts). Only one of 25 delay pairs sends the robot down the west aisle. | [Reassign a booked dock](examples/robot-inspection.ts) |
| `npm run cases -- simulations` | [Place replay checkpoints](examples/simulation-checkpoints.ts). At 41 jumps, saving every 30 frames beats saving every 60. | [Schedule the next event](examples/simulation-events.ts) |
| `npm run cases -- business` | [Split ten orders](examples/order-fulfillment.ts). A one-cent surcharge change can send all ten to the depot. | [Order perishable stock](examples/inventory-order.ts) |
| `npm run cases -- biology` | [Review penguin measurements](examples/penguin-review.mjs). One record changes its closest profile at just one of 121 points. | [Plan a bird survey](examples/bird-survey.ts) |

The [worked calculations](docs/applications.md) spell out the assumptions behind each result. The penguin audit uses published field data. The other nine examples use constructed inputs.

For [hardware and networking](docs/systems.md), try `node examples/compression.mjs README.md`. It times gzip and decompression on your machine and calculates the link speed at which they pay off. It never uploads the file. [Browse all 32 examples](examples/README.md).

The [dashboard integration guide](docs/dashboard.md) adds a second wire format. Encoding each edit as a pair moves the cutoff to 74. Run `node --test test/dashboard-guide.mjs` to check both formats.

Run `npm run play` to start the local server. Open [shipping quotes](http://127.0.0.1:8080/) to try a discount or [edge inference](http://127.0.0.1:8080/examples/playground/edge.html) to move both delays at once.

The [penguin viewer](http://127.0.0.1:8080/examples/playground/birds.html) is a good place to see the limit of a guarantee. Select **#112**. The nearest profile is Chinstrap at every point on the grid. The field record says Adélie. Across the 119 held-out records, 11 of the 101 stable matches disagreed with the recorded species.

## Before you put it in a hot loop

- **Check the function you ship.** TwigJS inspects the JavaScript left after TypeScript removes the types. Supported selectors include strict comparisons in loops and reductions. If you already have a per-row score, use [`compileScore`](docs/api.md). Keep the function pure.
- **Handle missing bounds.** The [radio example](examples/packet-batching.ts) rounds up to whole frames with `Math.ceil`. TwigJS runs that calculation directly. `intervals(0)` returns `null`. For several inputs, `stable: null` means no guarantee was available. [Diagnose a fallback](docs/recognition.md).
- **Time a real session.** Include the cost of building and replacing the rows. Our [4,096-winner stress test](BENCHMARKS.md) covers discovery, 8,192 reads and a full replacement. TwigJS took 4.90 ms against 58.50 ms for the original loop. A handwritten lookup that knew the structure of the data took 0.137 ms. For a single comparison between two devices, we'd keep the loop unless the UI needs to explain the cutoff.
- **Match the update pattern.** A slider moving across 80 quotes and a product page reading one quote exercise different paths. The [planner guide](docs/planner.md) shows what changes in `stats()` as you switch views.

Run `npm run check` to build the SDK, type-check the examples and run the tests. TwigJS is experimental. No open-source license has been selected. [Third-party notices](NOTICE.md)
