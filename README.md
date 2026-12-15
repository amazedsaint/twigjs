# TwigJS

**What would change the recommendation?** TwigJS is a TypeScript SDK that reads your scoring function and finds the smallest input change that would put a different option first. It handles scores built from a fixed cost plus a weighted sum of integer inputs.

## Should 32 thumbnails go to the GPU?

Your gallery needs to resize 32 photos. With an empty queue the GPU takes 4 ms, including the time to move the pixels. The CPU takes 6.4 ms.

Then another job grabs the GPU for 3 ms.

| Time in the GPU queue | CPU finishes in | GPU finishes in | First batch size where the GPU wins |
| --- | ---: | ---: | ---: |
| None | 6.4 ms | **4 ms** | 17 images |
| 3 ms | **6.4 ms** | 7 ms | 37 images |

A scheduler that always sends batches of 32 to the GPU would now make the user wait longer. Where did 17 and 37 come from?

```ts
import { compileScore } from '@twigjs/decision'

type Worker = { waitUs: number; setupUs: number; perImageUs: number }
const cpu = { waitUs: 0, setupUs: 0, perImageUs: 200 }
const gpu = { waitUs: 0, setupUs: 2400, perImageUs: 50 } // includes copies

const finish = (w: Worker, images: number) =>
  w.waitUs + w.setupUs + w.perImageUs * images

const batch = compileScore(finish, [[cpu, gpu]], 32, { domain: [1, 128] })
console.log(batch.explain(0).lo)     // 17, the first batch the idle GPU wins

batch.replace(0, [cpu, { ...gpu, waitUs: 3000 }])
console.log(batch.winner(0))         // 0, the CPU now wins at 32
console.log(batch.explain(0).above)  // { rate: 37, winner: 1 }
```

The GPU saves 150 µs per image once setup is done. Sixteen images pay for setup exactly. The CPU comes first in the list, so it keeps that tie. The extra 3 ms in the queue eats up another 20 images' worth of savings.

[Run the full example](examples/gpu-batch.ts). The timings are illustrative. TwigJS works out the cutoff from your formula. You supply the measurements.

## Try it

Use Node 22.18+ or Node 24.

```sh
git clone https://github.com/amazedsaint/twigjs.git
cd twigjs
npm ci
npm run build
node examples/gpu-batch.ts
node examples/compression.mjs
```

Want to move the inputs yourself? Run `npm run play` and open the [edge inference map](http://127.0.0.1:8080/examples/playground/edge.html) or the [shipping calculator](http://127.0.0.1:8080/).

## How much network delay can you afford?

Suppose a warehouse scanner can identify a part locally in **48 ms**. Sending the photo to a remote GPU and getting the answer back takes **41 ms**. That's 24 ms on the network, 8 ms in the queue and 9 ms to run the model.

Try adding 4 ms to the network trip. Remote still wins. Reset and add 4 ms to the queue instead. Same answer.

**Now add both.** The remote job takes 49 ms. The scanner wins by a millisecond. We assume both workers return the same result.

[The example](examples/edge-inference.ts) asks `compileVector` how far both delays can move together. The answer is 3 ms each. A tie goes to the remote GPU because it comes first in the list. `explain()` also gives a nearby pair that reverses the decision.

```ts
import { compileVector } from '@twigjs/decision'

type Delay = { networkMs: number; queueMs: number }
type Site = { computeMs: number; remote: number }
const sites = [{ computeMs: 9, remote: 1 }, { computeMs: 48, remote: 0 }]
const job = compileVector(
  (s: Site, d: Delay) => s.computeMs + s.remote * (d.networkMs + d.queueMs),
  sites,
  { networkMs: 24, queueMs: 8 },
  { domain: { networkMs: [0, 100], queueMs: [0, 50] } }
)

console.log(job.explain().radius)           // 3
console.log(job.explain().counterexample)   // { inputs: { networkMs: 28, queueMs: 12 }, winner: 1 }
```

## When is it worth compressing an upload?

[Try it on your own file](examples/compression.mjs) with `node examples/compression.mjs README.md`. It times gzip and decompression locally, then estimates transfer time at different link speeds. No data leaves your machine.

With the built-in sensor data, gzip saved 42,111 bytes. On a 1 Gb/s link that's worth about **0.337 ms**. In [12 local runs](docs/systems.md), the median time to compress and decompress came in under budget eight times. The 90th percentile missed the budget in every run. The link speed is an assumption. The byte counts and codec timings are measured.

## More hardware and networking examples

These use illustrative timings.

| Question | What changes the answer? |
| --- | --- |
| [Should an updater use the nearest mirror?](examples/download-mirror.ts) | The distant mirror delivers a 5 MB release 15 ms sooner. Halve its throughput and it loses by 10 ms. |
| [Can a sensor afford deep sleep?](examples/sensor-sleep.ts) | Deep sleep uses 28 µJ in a 250 ms gap, but waking takes 800 µs. A 200 µs response deadline rules it out. |
| [Should a radio pack its readings?](examples/packet-batching.ts) | Packing nine readings saves a transmission slot. At thirteen, both formats take two slots and packing wastes 180 µs. |

[See the calculations and how to substitute your own measurements](docs/systems.md).

## Should we drive to the airport?

Two of you are flying out for five days. The train costs $20 per person round trip. Driving costs $10 in gas and tolls, plus $12 a day to park. You can all fit in one car.

The train saves you $30. Then a friend decides to come along, and you find a flight that gets you home a day earlier.

| Trip | Train | Drive | Cheaper option |
| --- | ---: | ---: | --- |
| Original plan · 2 people, 5 days | $40 | $70 | Train |
| Bring a friend · 3 people, 5 days | $60 | $70 | Train |
| Come back early · 2 people, 4 days | $40 | $58 | Train |
| Do both · 3 people, 4 days | $60 | $58 | **Drive** |

Either change on its own leaves the train cheaper. **Together they flip the answer.** A travel app could show that possibility while you're still picking flights.

[The airport example](examples/airport.ts) uses the same calculation as the scanner. [How TwigJS finds the nearest change](docs/geometry.md).

## How long should I wait for the bus?

You can walk home in 23 minutes. Taking the bus means a 4-minute walk to the stop, 8 minutes on board and another 3 minutes on foot. Your transit app predicts a 6-minute wait at the stop. That puts you home in 21 minutes.

You're still at work, deciding which way to go. How late can the bus be before you'd be better off walking?

> Take the bus if the wait is 7 minutes or less. At 8 minutes you'd get home just as fast on foot.

Here's how to get that cutoff from an ordinary loop.

```ts
import { compile } from '@twigjs/decision'

type Route = { minutes: number; waitsForBus: number }

function fastest(routes: readonly Route[], wait: number) {
  const time = (r: Route) => r.minutes + r.waitsForBus * wait
  let best = 0
  for (let i = 1; i < routes.length; i++) {
    if (time(routes[i]) < time(routes[best])) best = i
  }
  return best
}

const walk = { minutes: 23, waitsForBus: 0 }
const bus = { minutes: 15, waitsForBus: 1 }
const home = compile(fastest, [[walk, bus]], 6, { domain: [0, 60] })

console.log(home.explain(0).hi)  // 7, the last wait where the bus wins
home.setRate(8)                  // the app just updated the wait
console.log(home.winner(0))      // 0, walking wins the tie
```

The strict `<` keeps the first route on a tie. A delay from 6 to 7 minutes changes your arrival time even though you'd still take the bus. TwigJS reuses the **choice**. Your app still calculates the ETA.

## A few more decisions you can put in an app

| Question | What the example shows |
| --- | --- |
| [Should I pay for after-school care by the day?](examples/after-school.ts) | At $22 a day, 12 afternoons cost exactly as much as the $264 monthly plan. The pass starts saving money on day 13. Raise the fee to $300 and the cutoff moves to day 14. |
| [Can adding coffee make my grocery order cheaper?](examples/groceries.ts) | Delivery costs $6.99 under $50. Add a $4 jar to a $46 basket and you pay $2.99 less. Start at $45.99 and the same jar costs you $4 extra. |
| [When should a photo gallery add another column?](examples/gallery.ts) | For these layouts, three columns fit best from 701 through 1,020 pixels. The example checks every width against the original calculation. |
| [Who should print the school flyers?](examples/print-shops.ts) | A higher setup fee changes where you order 60 flyers. The poster quote stays put. Update just the group that changed. |

[Browse all 22 examples](examples/README.md) or run them with `npm run examples`.

## When to use it

A plain comparison is enough to price one trip. TwigJS helps when you want to explain a recommendation, or when a changing input would make your app repeat the same search across many lists.

The compiler recognizes a subset of ordinary loops and reductions. Each eligible score is a fixed amount plus a weighted sum of integer inputs. Use whole cents for money. Keep the inputs immutable and send new offers through `replace`.

Free delivery is a good example of the limit. The price jumps at checkout, so the grocery example runs your original function and reports no interval. [How to tell which path ran](docs/recognition.md).

On a [long pricing replay](BENCHMARKS.md), TwigJS took 129 ms against 581 ms for the original loop. A handwritten lookup took 60 ms. The two-input version was slower than a plain scan in both tests. Use the two-input examples when you need to explain a decision. Measure your own workload before using them for speed.

## Using TwigJS in your project

The package hasn't been published to npm. In the checkout, run `npm pack`. In your app, run `npm install /path/to/twigjs-decision-0.2.0.tgz`. The package includes ES modules and TypeScript declarations.

- [API reference](docs/api.md) covers the input contract and how to update a decision.
- [One quote or the whole table?](docs/planner.md) explains when TwigJS builds an index and when it drops it.
- [Benchmarks](BENCHMARKS.md) include the workloads and raw timings.

Run `npm run check` to build the SDK and type-check the TypeScript examples. It also runs the test suite and every example.

TwigJS is experimental. No open-source license has been selected. See [third-party notices](NOTICE.md).
