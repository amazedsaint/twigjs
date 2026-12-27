# Getting started

[Build TwigJS](../README.md#quick-start) once. Run the examples below from the repository root.

Looking for a particular document? Go to the [documentation map](#documentation-map).

## Wait for the bus or walk?

Run `node examples/walk-or-bus.ts`.

> Wait up to 7 minutes for the bus. At 8, walk.

Walking takes 23 minutes. The bus trip takes 15 minutes plus the wait. At eight minutes the routes tie. We put walking first, so it wins.

[The code](../examples/walk-or-bus.ts) passes an ordinary loop to `compile`. The loop picks the fastest route. TwigJS reads the comparison and finds the wait times where that choice holds.

| In the code | On the way home |
| --- | --- |
| `[routes]` | One **group** of choices. Each route is a **row**. |
| `domain: [0, 60]` | Try waits from 0 through 60 whole minutes, including both ends. |
| `home.setRate(6)` | Set the changing input, called the **rate**, to six minutes. |
| `home.winner(0)` | Ask about group 0. The bus is row 1. |
| `home.intervals(0)` | The bus wins at 0–7 minutes. Walking wins at 8–60. |

Already have a cost per row? Pass it to [`compileScore`](../README.md#quick-start) and TwigJS supplies the loop.

## What happens when there's a jump in the price?

You have $46 of groceries. Delivery costs $6.99 on orders under $50. Add a $4 jar of coffee and **the bill drops from $52.99 to $50**.

Run `node examples/groceries.ts`. Here we use `compileDiscrete` because the delivery charge drops out all at once.

```ts
import { compileDiscrete } from '@twigjs/decision'

const cart = compileDiscrete((extra, subtotal) => {
  const items = subtotal + extra
  return items < 5000 ? items + 699 : items
}, [0, 400], [0, 10000])

console.log(cart.intervals())
```

The options are to add nothing or spend 400¢. We compare the totals at every cent from $0 through $100.

| Subtotal | Cheaper choice | Why |
| --- | --- | --- |
| $0–45.99 | Leave the cart alone | You still pay for delivery either way. |
| $46–49.99 | Add coffee | You save $2.99. |
| $50–100 | Leave the cart alone | Delivery is already free. |

That took 20,002 calls up front. For one shopper, compare two totals. To show every shopper when the deal works, keep the [table](discrete.md).

## Use your own data

| What changes? | Guide |
| --- | --- |
| A stock signal depends on yesterday's position | [Replay eight stocks](stocks.md) or [recover a previous score](receipts.md) |
| A put gets more expensive | [Run the finance examples](finance.md) or [try two errors together](expected.md) |
| A portfolio drifts | [Move whole lots](portfolio.md) or [replay a trading rule](rebalance.md) |
| A model revises its probabilities | [Use a Jev-style forecast](jev.md) |
| A supplier sends a new quote | [Update the list of quotes](planner.md) |
| Several inputs move at once | [Check a range of travel times](geometry.md) |
| A hedge gets more expensive | [Compare scenarios](quant.md) and [verify the result](quant-math.md) |
| A robot carries more heavy loads | [Replay a shift](shuttle.md) and [limit overshoot](robotics.md) |
| A sensor fills its buffer | [Wrist IMU](imu.md), [CAN FD](can.md) or [C firmware](firmware.md) |
| A batch grows | [CPU or GPU](processors.md) and [GB10 measurements](gb10.md) |
| A server has more changes to send | [Inventory updates](dashboard.md), [compression](systems.md) or [incremental queries](dataflow.md) |

[More worked examples](applications.md) · [All scripts](../examples/README.md) · [API](api.md) · [Unsupported formulas](recognition.md) · [Benchmarks](../BENCHMARKS.md)

## Documentation map

Every document in this repository. Paths are relative to this folder.

### Start here

- [Front page](../README.md): what TwigJS does, its main results and its limits.
- This page: a bus, a jump in a price, and where to go with your own data.
- [Notes on the examples](applications.md): short worked problems with their inputs and answers.
- [Example index](../examples/README.md): one line for each runnable script.

### Results and evidence

- [Benchmarks](../BENCHMARKS.md): timings against simpler methods, including the ones that beat TwigJS.
- [Raw results](../results/): recorded measurements in one folder per version, v0.2 to v0.8.
- [Trading rules that learn from other rules](stocks.md): the stock backtest and the limit on adding layers.
- [Where the stock prices came from](stock-data.md): sources, hashes and how to rebuild the later panel.
- [Where the Treasury yields came from](../examples/data/treasury.md): source and conversion.
- [PhysX and MuJoCo](robotics.md): why two simulators picked different gains, and what one tick changes.
- [Rerun the simulators](../examples/isaac/README.md): how the shuttle data was recorded.
- [GB10 measurements](gb10.md): when a depth frame is large enough for the GPU.

### How the checks work

These are written arguments and tests that run in JavaScript. There are no formal proofs.

- [How to verify a hedge schedule](quant-math.md): what a regret certificate establishes, wrong quotes and reuse from one day to the next.
- [Which days explain a hedge decision](support.md): the three necessary Treasury dates.
- [What if a hedge becomes unavailable](menus.md): six dates that cover every menu, and why six is the minimum.
- [How wrong could the probabilities be](expected.md): errors in probabilities and costs, taken together.
- [When earlier observations stop mattering](history.md): the switching score as a clamp.
- [How much a backtest has to remember](receipts.md): the bits needed to undo a block of changes.

### Design and reference

- [API](api.md): every function, its options and its limits.
- [Why `intervals` returned `null`](recognition.md): which formulas TwigJS can read, and how to diagnose a refusal.
- [Tables for rounded values](discrete.md): what to use when a cost isn't a straight line.
- [Updating a table of quotes](planner.md): replace one group without rebuilding the rest.
- [Several inputs at once](geometry.md): how far inputs can move before the choice changes.
- [Incremental queries](dataflow.md): the TanStack DB IVM adapter.

### Guides by subject

- Finance: [overview](finance.md), [hedging an invoice](quant.md), [commissions and a butterfly](expiry.md), [rebalancing a portfolio](portfolio.md), [replaying a trading rule](rebalance.md), [why the same data can trigger another trade](convergence.md).
- Forecasts: [Jev and TwigJS](jev.md).
- Robots and devices: [warehouse shuttle](shuttle.md), [wrist IMU](imu.md), [CAN FD frames](can.md), [C firmware](firmware.md).
- Servers: [CPU or GPU](processors.md), [inventory updates](dashboard.md), [compression](systems.md).

### License

- [Third-party notices](../NOTICE.md). No open-source license has been selected for TwigJS itself.
