# Getting started with TwigJS

You have some options and a number that changes. TwigJS tells you which option wins and where you'd switch.

From a fresh terminal with Node 22.18+ or Node 24 installed, run

```sh
git clone https://github.com/amazedsaint/twigjs.git
cd twigjs
npm ci
npm run build
node examples/walk-or-bus.ts
```

You should see `Wait up to 7 minutes for the bus. At 8, walk.`

## How the bus example works

The walk home takes 23 minutes. Walking to the stop takes four minutes, riding the bus takes eight and walking home from the last stop takes another three. That's 15 minutes plus however long you wait at the stop.

With a six-minute wait, you'd get home in 21 minutes. At eight, both routes take 23. We listed walking first, so it wins the tie.

In [the program](../examples/walk-or-bus.ts), `fastest` is an ordinary loop. It returns 0 for walking or 1 for taking the bus. TwigJS reads the comparison in that loop. These are the words you'll see in the API.

| Term | In this example |
| --- | --- |
| Row | One route, with its fixed travel time and whether it involves waiting |
| Group | The list of routes home. If there's just one list, its index is 0. |
| Rate | The number that changes. Here it's minutes until the bus arrives. |
| Domain | The wait times you want to consider, from 0 to 60 whole minutes |
| Winner | The index of the quickest route at the current wait time |
| Interval | A run of inputs with the same winner. The bus wins from 0 through 7. |

For a cost function you can pass directly, see [two shops quoting a print job](../README.md). To read more than one quote at a time, try [flyers and posters](planner.md).

## What happens when there's a jump in the price?

You have $46 of groceries in your cart. Delivery costs $6.99 unless you spend $50. A jar of coffee costs $4. Adding it takes the total from $52.99 down to $50.

Try `node examples/groceries.ts`. You'll see exactly when adding the coffee saves money.

```ts
import { compileDiscrete } from '@twigjs/decision'

const cart = compileDiscrete((extra, subtotal) => {
  const items = subtotal + extra
  return items < 5000 ? items + 699 : items
}, [0, 400], [0, 10000])

console.log(cart.intervals())
```

We used cents so every possible input is an integer. The two options are to leave the order alone (0¢ extra) or add the coffee (400¢ extra).

| Subtotal | Winning index | Why |
| --- | ---: | --- |
| $0 to $45.99 | 0 | You'd still pay for delivery. |
| $46 to $49.99 | 1 | The $4 jar gets you free delivery. |
| $50 to $100 | 0 | Delivery is already free. |

The delivery fee disappears in one jump. Here we asked `compileDiscrete` to try both options at all 10,001 subtotals. That's 20,002 calls before we get our first answer. For a single checkout, just compare the two totals. For a store that wants to show the entire promotion range, the [lookup table](discrete.md) gives you both endpoints.

## Where to go next

| What you're trying to do | Start here |
| --- | --- |
| Compare hedges at different fees | [A euro invoice](quant.md) or [a year of Treasury moves](quant.md#nine-hedges-and-a-year-of-rates) |
| Inspect the mathematics | [How to verify an entire schedule](quant-math.md) |
| Pick a robot setting from simulation results | [The shuttle loop](shuttle.md), then [the overshoot limit](robotics.md#overshoot) |
| Fit a sensor read into a control cycle | [Wrist IMU](imu.md) and [C firmware](firmware.md) |
| Fit a batch into a fixed-size packet | [Radio slots](discrete.md) or [CAN FD](can.md) |
| Decide when to use the GPU | [Thumbnail arithmetic](processors.md) or [measurements on a GB10](gb10.md) |
| Choose a smaller network message | [Inventory changes](dashboard.md) or [gzip](systems.md) |
| Check a change in several inputs at once | [Driving to the airport](geometry.md) |
| Find out why an interval is missing | [What TwigJS recognizes](recognition.md) |

[API reference](api.md) · [All examples](../examples/README.md) · [Worked calculations](applications.md) · [When a loop is faster](../BENCHMARKS.md)
