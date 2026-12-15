# TwigJS

TwigJS takes a TypeScript function that compares options. It tells you which one wins now and **how far the input can change before a different option wins**.

If several outcomes are possible, [TwigJS Quant](docs/quant.md) can tell you what you'd give up by choosing now. We used it to compare nine hedges across a year of Treasury data. [See the results](#what-would-you-pay-for-a-hedge) or start with a much smaller example.

Say you're printing flyers for the school fair. The local shop charges 18¢ a copy. The press charges $6 to set up the job and 6¢ a copy.

| Flyers | Local | Press | Where to print |
| ---: | ---: | ---: | --- |
| 49 | $8.82 | $8.94 | Local |
| 50 | $9.00 | $9.00 | Local, first in the list |
| 51 | $9.18 | $9.06 | Press |

If you're building an order form, you can tell someone ordering 40 flyers, “Switch to the press at 51.” You don't have to put the number 51 anywhere in your code.

## Run the example

Use Node 22.18+ or Node 24. TwigJS hasn't been published to npm.

```sh
git clone https://github.com/amazedsaint/twigjs.git
cd twigjs
npm ci
npm run build
node examples/flyers.ts
```

Here's [the whole program](examples/flyers.ts). Prices are in cents.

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

`[shops]` means we have one list of quotes. The `0` in `winner(0)` picks that list. The result is the position of the cheapest shop in it. We start at 50 copies and ask about orders from 1 to 100.

`above` tells us the first larger order where another shop wins. Here `next.rate` is 51 copies and `next.winner` is 1, the press. Its quote is 906 cents, or $9.06. If the same shop wins all the way to 100, `above` is `null`.

Try changing `setup: 600` to `setup: 960` and run it again. The press now wins at **81**. In a running app you can [replace the quotes](docs/planner.md) without restarting.

## Where does 51 come from?

The press saves 12¢ per flyer. It takes 50 copies to pay for the $6 setup fee. The first shop keeps a tie, so the press needs one more copy to win.

TwigJS reads the arithmetic in `price` and finds where the costs cross. For this formula it can work out the whole range without trying every quantity. Call `order.intervals(0)` to get the two ranges, 1–50 and 51–100. The **shop** stays the same inside each range. You still calculate the price for the exact order.

If you only need today's quote, a loop over the shops is simpler and often faster. [We timed the trade-off](BENCHMARKS.md) on workloads where the options change.

Want a smaller example? Try `node examples/walk-or-bus.ts`. For a choice that changes twice, see [how adding a $4 jar of coffee can lower a grocery bill](docs/README.md#what-happens-when-theres-a-jump-in-the-price).

## What would you pay for a hedge?

You're paying a supplier €100,000 next month. A three-cent rise in the euro adds $3,000 to the bill. A two-cent fall saves $2,000. You can lock half the invoice now, but the bank charges a fee.

In [this example](examples/fx-invoice.ts), locking half keeps you closest to the best deal you could have made in hindsight. At $667 per €50,000 block, leaving the invoice open wins instead. That answer depends on both exchange-rate scenarios. It changes if your priority is to put a hard limit on the bill.

Run `npm run cases -- quant` for all six examples. They use `@twigjs/decision/quant` from this checkout.

### Try it on a year of Treasury rates

Start `npm run play` and open [the hedge calculator](http://127.0.0.1:8080/examples/playground/quant.html). Move the fee from $40 to $41. The preferred hedge changes maturity. The chart shows which day made the decision close.

We checked all 1,501 fees against [248 actual moves in the Treasury curve](examples/data/treasury.md). Only nine points were needed to compute the choices for the linear model. The [option example](examples/option-stress.ts) shows why that shortcut fails with a different payoff.

There's a catch. A proof about last year's moves won't tell you what happens tomorrow. When we used only the preceding 60 moves, a fixed half hedge beat the rolling rule on worst regret. [Read the replay and the dollar amounts](docs/quant.md#what-held-up-the-next-day).

## A warehouse shuttle

A warehouse shuttle has to stop at the right shelf. Too little damping and the carriage sails past its target. Too much and it takes a long time to get there. Which setting gets the day's work done fastest?

We timed how long the carriage took to settle with a light load and a heavy one at each damping setting. Suppose the shift has 100 jobs. We multiply each time by the number of jobs of that kind and add them up. The number of heavy jobs plays the same role as the number of flyers.

In our 240 Hz Isaac Lab run, gain 70 was fastest with 46 heavy jobs. Gain 100 won at 49. **At 47 and 48, gain 90 beat both.** Testing every fifth job count would miss it. There's a reason to pass on 90, though. On the long move the heavy carriage overshot the target by almost 35 mm.

Run `npm run play` and open [the shuttle](http://127.0.0.1:8080/examples/playground/shuttle.html). Change 47 to 49. The simulation data ships with the repo, so you can do this without a GPU. The [worked example](docs/shuttle.md) starts with a plain TypeScript loop. The [second pass](docs/robotics.md#overshoot) adds a 10 mm limit.

We also asked what to do when the simulations disagree. With that 10 mm limit, [the same calculation we used for hedges](examples/robot-regret.mjs) switches the damping gain at 44 heavy jobs. [See what happens when we leave out each run](docs/robotics.md#choosing-a-setting-when-the-runs-disagree).

## Try it with hardware data

Run `npm run cases -- hardware`. The examples run offline. The adapters plan the work and leave device I/O to your code.

| Question | What we used |
| --- | --- |
| [Should the CPU or GPU filter a depth frame?](docs/gb10.md) | Two measured runs on an NVIDIA GB10 with synthetic frames |
| [Can a wrist sensor wait for four readings?](docs/imu.md) | ICM-42688-P packet sizes and an assumed driver delay |
| [How should an arm send ten joint readings?](docs/can.md) | MCP2518FD frame sizes and example bus timings |
| [Can the microcontroller use the answer directly?](docs/firmware.md) | A generated C function, tested on the host and cross-compiled for Arm |

## Using your own code

Already have a loop that returns the winning index? Try [`compile`](docs/shuttle.md). With one cost per option, use [`compileScore`](docs/api.md). Both recognize a limited set of integer formulas. If the comparison is [outside that set](docs/recognition.md), the original code still runs and `intervals` returns `null`.

For a small range with rounding or hard deadlines, [`compileDiscrete`](docs/discrete.md) tries every input. If several inputs change together, [`compileVector`](examples/robot-picking.ts) can check whether a whole range of waits changes a robot's route.

To use TwigJS in another project, run `npm pack` here and install the resulting `.tgz` there with `npm install /path/to/the-file.tgz`. Run `npm run check` in this checkout to build and test the SDK and run the examples.

[Guide index](docs/README.md) · [Examples by topic](examples/README.md) · [API reference](docs/api.md) · [Benchmarks](BENCHMARKS.md)

TwigJS is experimental. No open-source license has been selected. [Third-party notices](NOTICE.md)
