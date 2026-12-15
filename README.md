# TwigJS

**TwigJS finds where a decision changes.** Give it a range of inputs and the TypeScript function you use to pick the best option. For the formulas it recognizes, it can tell you where each option wins, including at inputs your program has never tried.

The idea is simple. **Scores can change on every call while the winner stays the same.** With one changing input, TwigJS stores the boundaries between winners. With several, it can check a whole region of inputs by comparing the current winner with each alternative.

## One more photo

A user selects 32 photos to resize. Your app works out that the GPU will finish first. Then the user selects one more.

The previous time estimate is already wrong. **Is the choice of processor still right?**

| Photos | CPU | GPU | First to finish |
| ---: | ---: | ---: | --- |
| 16 | 3.2 ms | 3.2 ms | CPU wins the tie |
| 17 | 3.4 ms | 3.25 ms | GPU |
| 32 | 6.4 ms | 4 ms | GPU |
| 33 | 6.6 ms | 4.05 ms | GPU |

An ordinary cache can answer the next request for 32. TwigJS can establish that **the GPU wins for every batch from 17 through 128**. When the user selects 33 photos, the app can look up the choice and calculate only the GPU time.

Here's the loop the app already uses. These example times are in microseconds. The GPU pays a setup cost and its per-photo time includes copying the pixels.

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

const batch = compile(fastest, [[cpu, gpu]], 32, { domain: [1, 128] })
console.log(batch.intervals(0))
// [{ winner: 0, lo: 1, hi: 16 }, { winner: 1, lo: 17, hi: 128 }]
```

The outer brackets hold the lists you want to compare. We have one list, so `intervals(0)` asks for its entire schedule. Each `winner` is an index into that list.

### How did it find 17?

TwigJS reads the loop and extracts the comparison. For a batch of $n$ photos the GPU wins when

$$2400 + 50n < 200n.$$

That's $n > 16$. The strict `<` matters. At 16, the loop keeps the first device. TwigJS uses the same tie rule when it calculates the boundary. It doesn't need to run the loop at all 128 sizes.

### What makes it calculate again?

Changing the batch size moves you along the same schedule. Changing a device's timing can move the boundary itself.

```ts
batch.setRate(33)
console.log(batch.winner(0))              // 1, GPU
console.log(batch.stats().referenceCalls) // 0 calls to fastest so far

// Another job just put 3 ms of work ahead of us on the GPU.
batch.replace(0, [cpu, { ...gpu, setup: gpu.setup + 3000 }])
console.log(batch.explain(0).above)   // { rate: 37, winner: 1 }
console.log(batch.winner(0))          // 0, CPU
```

The GPU now needs **37 photos** to pull ahead. The API calls the changing input the *rate*. Here it means the number of photos. If the app manages hundreds of lists, only the one you replaced needs a new schedule.

You can call `winner(0)` without asking for a schedule. By default TwigJS runs your function on early reads and waits for repeated use before building an index. Calling `intervals(0)` or `explain(0)` asks for that work immediately.

## Try it locally

Use Node 22.18+ or Node 24. The package hasn't been published to npm.

```sh
git clone https://github.com/amazedsaint/twigjs.git
cd twigjs
npm ci
npm run build
node examples/gpu-batch.ts
npm run play
```

Open the [shipping calculator](http://127.0.0.1:8080/) to move one input, or the [edge inference map](http://127.0.0.1:8080/examples/playground/edge.html) to move two. Stop the local server with Ctrl+C.

To use the SDK in another project, run `npm pack` in the checkout. Then run `npm install /path/to/twigjs-decision-0.3.0.tgz` in your app. The package includes ES modules and TypeScript declarations.

## What if two things change together?

Suppose a warehouse scanner can identify a part from a photo in 48 ms. A remote GPU needs only 9 ms of compute, but you also have to send the photo and wait in line.

Right now the network trip takes 24 ms and the queue takes 8 ms. The remote job finishes in 41 ms. You have 7 ms to spare.

Imagine a monitoring dashboard that reports network delays from 20 to 29 ms and queue delays from 7 to 10 ms. **Can you send every job in that range to the remote GPU?**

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

Yes, even at the slowest corner. The remote job takes exactly 48 ms there and wins the tie. Give the queue one more millisecond and the scanner wins instead.

A successful check lets `winner()` reuse the choice anywhere in that box. If you don't know what ranges to ask about, `job.explain()` finds a nearest change. Here, adding 4 ms to **both** delays is enough. [How TwigJS checks the whole box](docs/geometry.md)

## Can a stable answer still be wrong?

Yes. In a [field notebook example](examples/penguin-review.mjs), we used bill measurements from 2007 and 2008 to build a profile for each penguin species. Then we checked 119 records from 2009. Would the same profile stay closest if both measurements could vary by half a millimeter in steps of 0.1 mm?

**Record 110** changes at just one of 121 measurement pairs. Changing either number alone misses it. **Record 112** selects Chinstrap at every pair. The field record says Adélie.

Across all 119 records, 101 matches stayed the same throughout their grids. **Eleven of those stable matches disagreed with the recorded species.** TwigJS can establish what the scoring rule will do. Whether that rule makes a good prediction is a separate question.

After `npm run play`, open the [penguin viewer](http://127.0.0.1:8080/examples/playground/birds.html). Click **Show a different match**, then **Try #112**. [See the data and the complete calculation](docs/applications.md#biology).

## Ten decisions you can check

Run `npm run cases` for all ten, or try `npm run cases -- robotics`. Each example checks its results against a second calculation before printing them.

| Domain | Try this | Another decision |
| --- | --- | --- |
| Biology | [Which penguin records need a closer look?](examples/penguin-review.mjs) | [Which two survey sites cover more priority species?](examples/bird-survey.ts) |
| Robotics | [Can a one-second lift delay change the best route?](examples/robot-picking.ts) | [How far does a robot travel when its usual dock is booked?](examples/robot-inspection.ts) |
| Simulations | [When should a viewer save more checkpoints?](examples/simulation-checkpoints.ts) | [Which event happens first if a delivery is late?](examples/simulation-events.ts) |
| Web apps | [How many filters justify building a search index?](examples/search-index.ts) | [When is a patch bigger than the entire dashboard?](examples/dashboard-refresh.ts) |
| Business apps | [Should the café order another tray?](examples/inventory-order.ts) | [Can one cent change how ten orders are split?](examples/order-fulfillment.ts) |

[Read the derivations](docs/applications.md). The penguin measurements come from published field observations. The other cases use constructed inputs. The checks establish the decisions within each stated model.

## What can TwigJS read?

| What your code does | Where to start |
| --- | --- |
| A loop or reduction picks the index of the best option | [`compile` with a transit fare selector](examples/rail-pass.ts) |
| A function scores one option at a time | [`compileScore` with after-school care prices](examples/after-school.ts) |
| Several inputs affect the same choice | [`compileVector` with train fares and airport parking](examples/airport.ts) |

The supported scores have a fixed part plus a weighted sum of integer inputs. The compiler inspects the JavaScript left after TypeScript removes the types. Use pure functions and immutable records. Pass changed rows through `replace`.

Some decisions don't fit. A [radio can fit eight readings in a frame](examples/packet-batching.ts). Packing nine readings saves a frame. At thirteen, both formats take two frames and packing wastes time. The formula uses `Math.ceil`, so TwigJS runs it as written. `intervals(0)` returns `null`. Similarly, `stable: null` means the SDK couldn't establish a guarantee. [Check why a function fell back](docs/recognition.md)

## More questions you can try

| Question | What to look for |
| --- | --- |
| [Should I compress this upload?](examples/compression.mjs) | Run `node examples/compression.mjs README.md`. It measures gzip and decompression on your machine, then models transfer time. Your file stays local. |
| [Should an updater use the nearest mirror?](examples/download-mirror.ts) | The more distant mirror delivers a 5 MB update 15 ms sooner. Halve its throughput and it loses by 10 ms. |
| [Can a sensor afford deep sleep?](examples/sensor-sleep.ts) | The lowest energy mode takes 800 µs to wake. A 200 µs deadline rules it out before you compare energy. |
| [Should we drive to the airport?](examples/airport.ts) | Bringing a friend or coming home a day early still leaves the train cheaper. Do both and driving saves $2. |
| [Walk home or wait for the bus?](examples/walk-or-bus.ts) | At 7 minutes, wait. At 8 minutes, walking gets you there just as fast. |
| [Can adding coffee make my order cheaper?](examples/groceries.ts) | Put a $4 jar in a $46 basket and save $2.99 on the order. Start at $45.99 and you miss free delivery by a penny. |

[Browse all 32 examples](examples/README.md) or run `npm run examples`. The [systems guide](docs/systems.md) separates illustrative numbers from the measurements you can repeat.

## Is it faster than my loop?

For a single choice between two devices, keep the loop. The reason to use TwigJS there is to tell someone **when the answer changes**. The speed question gets interesting when a dashboard repeats the same comparisons thousands of times.

In a [stress test](BENCHMARKS.md) with 4,096 rows and a different winner at every input, TwigJS 0.3 took 4.90 ms for 8,192 reads and a table replacement, including discovery. The original scan took 58.5 ms. A handwritten lookup that knew the structure of the data took 0.14 ms. With only two winners, the previous SDK took 1.52 ms and 0.3 took 1.93 ms.

[API reference](docs/api.md) · [How the planner works](docs/planner.md) · [Benchmarks and limitations](BENCHMARKS.md)

Run `npm run check` to build and test the SDK and run all examples. TwigJS is experimental. No open-source license has been selected. See [third-party notices](NOTICE.md).
