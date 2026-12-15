# TwigJS

**What would change the recommendation?** TwigJS reads the TypeScript function your app uses to compare options and finds the smallest change that would put a different option first.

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

Give TwigJS the cost calculation and the range of trips you're considering.

```ts
import { compileVector } from '@twigjs/decision'

type Trip = { people: number; days: number }
type Fare = { flat: number; perPerson: number; perDay: number }

const fares = [
  { flat: 0,  perPerson: 20, perDay: 0 },  // train
  { flat: 10, perPerson: 0,  perDay: 12 }  // car
]

const trip = compileVector(
  (fare: Fare, t: Trip) => fare.flat + fare.perPerson * t.people + fare.perDay * t.days,
  fares,
  { people: 2, days: 5 },
  { domain: { people: [1, 5], days: [1, 14] } }
)

console.log(trip.winner())                  // 0, the train
console.log(trip.explain().counterexample)  // { inputs: { people: 3, days: 4 }, winner: 1 }
```

The only trip you gave TwigJS was two people for five days. It found the four-day trip with a friend by comparing the fares. [Run the example](examples/airport.ts) or see [what “nearest” means](docs/geometry.md).

## Try it

Use Node 22.18+ or Node 24. The examples use illustrative prices and run locally.

```sh
git clone https://github.com/amazedsaint/twigjs.git
cd twigjs
npm ci
npm run build
node examples/airport.ts
```

For an interactive example, run `npm run play` and open [the shipping calculator](http://127.0.0.1:8080/). Drag the freight rate until the lighter box wins. Now apply the discount. The chart shows how far you can move the slider before the recommendation changes again.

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

[Browse all 16 examples](examples/README.md) or run them with `npm run examples`.

## When to use it

A plain comparison is enough to price one trip. TwigJS helps when you want to explain a recommendation, or when a changing input would make your app repeat the same search across many lists.

The compiler recognizes a subset of ordinary loops and reductions. Each eligible score is a fixed amount plus a weighted sum of integer inputs. Use whole cents for money. Keep the inputs immutable and send new offers through `replace`.

Free delivery is a good example of the limit. The price jumps at checkout, so the grocery example runs your original function and reports no interval. [How to tell which path ran](docs/recognition.md).

On a [long pricing replay](BENCHMARKS.md), TwigJS took 129 ms against 581 ms for the original loop. A handwritten lookup took 60 ms. The two-input version was slower than a plain scan in both tests. For the airport example, the reason to use it is the explanation.

## Using TwigJS in your project

The package hasn't been published to npm. In the checkout, run `npm pack`. In your app, run `npm install /path/to/twigjs-decision-0.2.0.tgz`. The package includes ES modules and TypeScript declarations.

- [API reference](docs/api.md) covers the input contract and how to update a decision.
- [One quote or the whole table?](docs/planner.md) explains when TwigJS builds an index and when it drops it.
- [Benchmarks](BENCHMARKS.md) include the workloads and raw timings.

Run `npm run check` to build the SDK, type-check the examples and run the full test suite and examples.

TwigJS is experimental. No open-source license has been selected. See [third-party notices](NOTICE.md).
