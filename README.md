# TwigJS

TwigJS finds **the smallest change that makes a different choice win**. Give it a TypeScript scoring function or a table of possible outcomes. You can ask for the full range where a choice holds, or for an example that breaks it.

A customer orders 50 flyers. The local shop charges 18¢ a copy. The press charges $6 up front and 6¢ a copy. Both quote $9.

What should your order form say if the customer wants a few more?

**“Switch to the press at 51 copies.”** TwigJS works that out from your pricing function. You don’t have to maintain a separate rule for the cutoff.

[Stock experiments](docs/stocks.md) · [Options and portfolios](docs/finance.md) · [Getting started](docs/README.md) · [Examples](examples/README.md) · [API](docs/api.md) · [Benchmarks](BENCHMARKS.md)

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

## How much price history do you actually need?

We asked whether a fast trading rule or a slower one should decide when to own a stock. Then we let another pair of rules learn which one to follow.

The interesting result came when we gave the next layer **perfect hindsight**. Once the two rules agreed, every selector above them had to make the same trade. In our 2018–2025 replay, by layer 3 even a perfect selector choosing between those positions could earn at most 13.50% annualized. Holding the eight stocks earned 18.10% under the same cost assumptions.

[Read the backtest](docs/stocks.md) for the limits of that result. These are simulated trades in a surviving set of companies. The example below runs on the earlier price archive included here.

```sh
node examples/stock-learning.mjs
node examples/stock-history.mjs
```

We also found a useful shortcut. For this particular score we can tell exactly when older prices have stopped affecting the answer. [Try a three-step example](docs/history.md) or see [what you need to save to undo it](docs/receipts.md).

## Would you pay $1.18 for a put?

Suppose the put pays $10 if a stock falls to $90 and nothing in the other outcomes. You put the chance of that drop at 10%. The expected payout is $1. By expected profit alone, skipping the put saves you 18¢ per share.

Now suppose your probability could be off by 1.5 percentage points. That can change the payout by 15¢. Each position's costs could also be off by 2¢, enough to move the comparison by another 4¢.

**Either error alone leaves the decision intact. Together they can flip it.** Change the premium from $1.18 to $1.19 and the original choice holds again, including a tie. [See the calculation](docs/expected.md).

```sh
node examples/protective-put.ts
npm run cases -- quant
npm run play
```

Open the [put calculator](http://127.0.0.1:8080/examples/playground/protect.html) and click **Try $1.18 with both changes**. The second table shows the actual probabilities and payoffs that reverse the choice.

## What else can you check?

| Question | Worked example |
| --- | --- |
| How much commission changes the trade? | [A call butterfly](docs/expiry.md) wins at 49¢ per contract. At 50¢ cash wins the tie on worst regret. |
| When should I leave the portfolio alone? | [Ten equal lots](docs/portfolio.md). At $30 per move the trade shrinks. At $37 it disappears. |
| What if I pay only when my position changes? | [A Treasury replay](docs/rebalance.md). At $25 per lot the daily rule lost to holding half cover. |
| Can I explain the hedge without printing a year of data? | [Three dates](docs/support.md) preserve the worst regret of all nine hedges at every fee we tested. Each date is necessary. |
| What if the desk can’t trade one of those hedges? | Reusing the same dates fails on 99 of 511 possible menus. [Six dates cover them all](docs/menus.md). |
| Can I use a model's confidence as a cutoff? | [Jev and TwigJS](docs/jev.md). Two forecasts with identical confidence call for different actions. |

The [finance guide](docs/finance.md) walks through the assumptions. The Treasury yields are historical. All trades and option quotes are hypothetical.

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

For scenarios, you supply the outcomes and the rule you care about. TwigJS doesn't infer your objective from market data. [Compare the different rules](docs/finance.md#choose-the-right-calculation).

Run `npm run play` to try the [hedge calculator](http://127.0.0.1:8080/examples/playground/quant.html) or [shuttle replay](http://127.0.0.1:8080/examples/playground/shuttle.html) in your browser. Both use local data.

## Use it in another project

Run `npm pack` here, then `npm install /path/to/the-file.tgz` in your project. Run `npm run check` in this repo to build the SDK and test the examples.

TwigJS is experimental. No open-source license has been selected. [Third-party notices](NOTICE.md)
