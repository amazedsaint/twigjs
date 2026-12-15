# TwigJS

TwigJS is a TypeScript library that tells you **when a different option wins**.

A customer orders 50 flyers. The local shop charges 18¢ a copy. The press charges $6 up front and 6¢ a copy. Both quote $9.

What should your order form say if the customer wants a few more?

**“Switch to the press at 51 copies.”** TwigJS works that out from your pricing function. You don’t have to maintain a separate rule for the cutoff.

[Getting started](docs/README.md) · [Examples](examples/README.md) · [API](docs/api.md) · [Benchmarks](BENCHMARKS.md)

<a id="run-the-example"></a>

## Quick start

Use Node 22.18+ or 24. TwigJS runs from this checkout and hasn't been published to npm.

```sh
git clone https://github.com/amazedsaint/twigjs.git
cd twigjs
npm ci
npm run build
node examples/flyers.ts
```

Here's [the entire example](examples/flyers.ts). Prices are in cents.

```ts
import { compileScore } from '@twigjs/decision'

const shops = [
  { name: 'Local', setup: 0, perCopy: 18 },
  { name: 'Press', setup: 600, perCopy: 6 }
]
const price = (shop: typeof shops[number], copies: number) =>
  shop.setup + shop.perCopy * copies

const order = compileScore(price, [shops], 50, { domain: [1, 100] })
console.log(shops[order.winner(0)].name) // Local
const next = order.explain(0).above
if (next) {
  const shop = shops[next.winner]
  console.log('Switch at', next.rate, 'copies') // Switch at 51 copies
  console.log(shop.name, price(shop, next.rate)) // Press 906
}
```

`winner(0)` asks about the first list of shops. Local wins the tie because it comes first. `above` gives the next switch, or `null` if there isn’t one. At 51 copies the press charges $9.06 and saves the customer 12¢.

Call `order.intervals(0)` for the whole range.

| Copies | Cheaper shop |
| --- | --- |
| 1–50 | Local, including the tie at 50 |
| 51–100 | Press |

Change the setup fee to `960` and run the file again. The press now wins at **81 copies**. See [how to update a quote](docs/planner.md) while the form is open.

## When to use it

For one quote, a loop is usually cheaper. Use TwigJS when you need the cutoff or expect to compare the same options repeatedly.

For whole-number costs like `setup + perCopy * copies`, TwigJS finds where the lines cross and handles ties. It can also read an [existing loop](docs/shuttle.md). If it [can’t read the formula](docs/recognition.md), your function still picks the winner and `intervals` returns `null`.

| Question | Start here |
| --- | --- |
| Can adding a $4 item lower the bill? | [Free delivery](docs/README.md#what-happens-when-theres-a-jump-in-the-price) |
| How much can a hedge fee rise before I'd switch? | [An invoice and a year of Treasury rates](docs/quant.md) |
| What if every estimate is a little wrong? | [Find the first error that changes the hedge](docs/quant.md#how-wrong-can-the-quotes-be) |
| Does the fastest robot setting overshoot the stop? | [Shuttle replay](docs/shuttle.md) and [the 10 mm limit](docs/robotics.md#overshoot) |
| When is a depth frame big enough for the GPU? | [GB10 measurements](docs/gb10.md) |

Run `npm run play` to try the [hedge calculator](http://127.0.0.1:8080/examples/playground/quant.html) or [shuttle replay](http://127.0.0.1:8080/examples/playground/shuttle.html) in your browser. Both use local data.

## Use it in another project

Run `npm pack` here, then `npm install /path/to/the-file.tgz` in your project. Run `npm run check` in this repo to build the SDK and test the examples.

TwigJS is experimental. No open-source license has been selected. [Third-party notices](NOTICE.md)
