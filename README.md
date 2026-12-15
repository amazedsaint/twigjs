# TwigJS

**How much can the input change before a different answer wins?**

A server costs 18 cents an hour. You can also reserve it for $64 a month and pay 2 cents an hour. At 380 hours, on demand is cheaper. Now drag the slider. At what point should the app recommend a reservation?

TwigJS can work that out from the loop you already wrote.

```ts
import { compile } from '@twigjs/decision'

type Plan = { monthly: number; hourly: number }

function cheapest(plans: readonly Plan[], hours: number) {
  const cost = (p: Plan) => p.monthly + p.hourly * hours
  let best = 0
  for (let i = 1; i < plans.length; i++) {
    if (cost(plans[i]) < cost(plans[best])) best = i
  }
  return best
}

const plans = [
  { monthly: 0, hourly: 18 },
  { monthly: 6400, hourly: 2 }
]
const bill = compile(cheapest, [plans], 380, { domain: [0, 744] })
console.log(bill.explain(0))
```

```js
{
  winner: 0, rate: 380,
  lo: 0, hi: 400,
  below: null, above: { rate: 401, winner: 1 }
}
```

At 400 hours both cost $72. The strict comparison keeps the first plan. One hour later the reservation wins. Swap the rows and the boundary moves by an hour.

The interval covers the **winning index**. You still need to calculate the bill at the current rate.

## Try it locally

Use Node 22.18+ or Node 24. Start from a checkout. This package hasn't been published to npm.

```sh
git clone https://github.com/amazedsaint/twigjs.git
cd twigjs
npm ci
npm run build
node examples/cloud-hours.ts
npm run play
```

Open [the shipping playground](http://127.0.0.1:8080/) while the server is running. Find the first rate where the lighter box wins. Apply the discount and see if you can predict the new crossing. The page calls the SDK locally.

To install in another project, run `npm pack` here and then `npm install /path/to/twigjs-decision-0.2.0.tgz` there. The archive contains ESM and TypeScript declarations. The parser ships inside the package, so it needs no additional runtime downloads.

## When two inputs change together

Consider [two delivery routes](examples/dispatch.ts). With the rate per minute held at 6, the rate per kilometre can reach 10 before the first route loses. The same holds in reverse. Raise both to 9 and the other route wins.

```ts
import { compileVector } from '@twigjs/decision'

type Route = { base: number; km: number; minutes: number }
type Rates = { perKm: number; perMinute: number }

const fares = compileVector(
  (r: Route, p: Rates) => r.base + r.km * p.perKm + r.minutes * p.perMinute,
  [{ base: 0, km: 4, minutes: 6 }, { base: 32, km: 2, minutes: 4 }],
  { perKm: 6, perMinute: 6 },
  { domain: { perKm: [0, 20], perMinute: [0, 20] } }
)

const why = fares.explain()
console.log(why.radius)          // 2
console.log(why.counterexample)  // { inputs: { perKm: 9, perMinute: 9 }, winner: 1 }
```

Each input can move two ticks in either direction, even if both change together. Three ticks is enough to flip the decision. [Here is why the search is exact](docs/geometry.md).

## What the compiler understands

TwigJS parses the JavaScript left after TypeScript erases the types. It recognizes a limited set of first-minimum and first-maximum loops, including some reductions. Each candidate's score must reduce to a constant plus a weighted sum of the moving integer inputs. For multiple inputs, give it a scoring function and a domain as above.

If it sees an unfamiliar loop or an unsafe intermediate, it keeps using the original function. You can tell which path it took from `stats()` and the presence of bounds in `explain()`. A minifier can change which expressions the parser recognizes. Test the code you actually ship.

Use pure functions and immutable plain data. Pass a new group to `replace` when your data changes. Don't mutate records behind the cache. See [API and input contract](docs/api.md) for the exact limits.

## Where to look next

| If you want to… | Start here |
| --- | --- |
| Compare monthly plans or choose an image layout | [Twelve runnable examples](examples/README.md) |
| Read a whole table into a reusable buffer | [Bulk reads and the adaptive planner](docs/planner.md) |
| Understand a rejected selector | [Supported syntax](docs/recognition.md) |
| See a case where decimal arithmetic matters | [Dollars versus cents](examples/exact-money.ts) |
| Decide whether this would save time | [What we measured](BENCHMARKS.md) |

On the long pricing simulation, automatic discovery cut 581 ms to 129 ms. A handwritten lookup took 60 ms. The two-input version lost both of its timing comparisons, even when it served most reads from cache.

The biggest reason to use TwigJS today is the explanation. If your loop runs once, keep the loop. For frequent queries, measure setup and edits along with reads. A hand-tuned index is a strong competitor when you already know the formula.

## Working on the SDK

`npm run check` builds the package, type-checks the examples and runs the tests followed by every example. The tests compare interval boundaries and joint counterexamples with exhaustive searches on small integer domains. `npm run bench` runs the longer scalar comparisons. `npm run bench:vector` replays the two-input workload.

This is an experimental public source release. No open-source license has been selected for the project. See [third-party notices](NOTICE.md).
