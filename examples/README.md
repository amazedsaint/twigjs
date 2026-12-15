# Examples

Run these from the root of the checkout with Node 22.18+ or Node 24.

```sh
npm ci
npm run build
node examples/flyers.ts
```

## Start small

| Run this | What to look for |
| --- | --- |
| [`node examples/flyers.ts`](flyers.ts) | Both shops charge $9 for 50 flyers. At 51, the press saves 12¢. |
| [`node examples/walk-or-bus.ts`](walk-or-bus.ts) | Wait seven minutes and the bus saves you a minute. At eight, you might as well walk. |
| [`node examples/groceries.ts`](groceries.ts) | Try the free delivery cutoff with $45.99 and $46 in the cart. |
| [`node examples/rail-pass.ts`](rail-pass.ts) | The discount card pays for itself after 12 rides. An unlimited pass first wins at 33. |

[The getting started guide](../docs/README.md) works through the bus and coffee examples.

## What does a hedge cost?

Run `npm run cases -- quant` after building. For the interactive version, start `npm run play` and open [the Treasury calculator](http://127.0.0.1:8080/examples/playground/quant.html).

| Program | What to try |
| --- | --- |
| [fx-invoice.ts](fx-invoice.ts) | Change the cost of covering a €100,000 bill. See why the choice changes at $667. |
| [hedge-fees.ts](hedge-fees.ts) | At $2 the best choice is to reduce. Raise the fee to $4 and holding wins again. |
| [treasury-hedge.mjs](treasury-hedge.mjs) | Check nine hedge choices against all 248 rate changes in [the Treasury data](data/treasury.md). |
| [risk-cap.mjs](risk-cap.mjs) | Put a $1,000 loss cap on that book and watch the last eligible hedge disappear. |
| [rolling-hedge.mjs](rolling-hedge.mjs) | Reveal each new move only after the hedge is chosen. Compare with always covering half. |
| [option-stress.ts](option-stress.ts) | Remove the middle price from the test set and see the wrong choice win. |

The [guide](../docs/quant.md) shows the arithmetic. The fees and positions are illustrative.

## The shuttle

Run `npm run cases -- robotics`.

[robot-shuttle.mjs](robot-shuttle.mjs) reads the times we got from Isaac Lab and MuJoCo. The line to look for in the output is `47–48 → 90`. If you tried the shuttle with 45 heavy jobs and again with 50, you'd miss that setting altogether.

[robot-overshoot.mjs](robot-overshoot.mjs) uses the same runs. This time there's a limit on how far the carriage can travel past the target. Try changing the list of limits at the bottom of the file.

[robot-regret.mjs](robot-regret.mjs) compares every eligible gain against the best one for each simulation. Run it to see why the switch moves from 41 heavy jobs to 44.

For the browser version, start `npm run play` and open [the shuttle](http://127.0.0.1:8080/examples/playground/shuttle.html). **Show the disagreement** takes you to the one workload where the two engines picked different settings. We kept [the four samples around the cutoff](../docs/robotics.md) and the [scripts to rerun the physics](isaac/README.md).

The robotics command also runs two short examples with made-up travel times and distances.

- [robot-picking.ts](robot-picking.ts) sends a tote to packing. Try extending the lift wait by a second. Whether the robot should switch aisles depends on how busy the crossing is.
- [robot-inspection.ts](robot-inspection.ts) books the robot's usual dock for another crew. The planner still returns row 2. Print the dock address before and after the booking.

## Sensor and camera data

Run `npm run cases -- hardware`. You don't need any of the devices to run these examples.

| File | What it checks |
| --- | --- |
| [imu-fifo.ts](imu-fifo.ts) | [How many packets fit](../docs/imu.md) when the oldest reading can be 840 µs old |
| [can-telemetry.ts](can-telemetry.ts) | [Why seven readings then three](../docs/can.md) beats filling the first CAN FD frame |
| [gb10-depth.mjs](gb10-depth.mjs) | [Which CPU and GPU choices held up](../docs/gb10.md) in a second run on a GB10 |
| [firmware-header.mjs](firmware-header.mjs) | [How to put the sensor schedule in firmware](../docs/firmware.md) |

## A few files worth opening

If you want a small example of `compile`, start with [rail-pass.ts](rail-pass.ts). It's a `reduce` over three fares. The rider entered 18 trips. The program can tell you when to buy an unlimited pass without changing the trip count on the quote.

For `compileVector`, try [airport.ts](airport.ts). Bringing a friend still leaves the train cheaper. So does coming home a day early. Do both and you'd save $2 by driving.

To see a fallback, run [storage.ts](storage.ts) with `node examples/storage.ts`. The same vendor wins at 50 GB and 101 GB. At 51 GB it loses. The code uses `Math.ceil`, so TwigJS leaves the comparison alone. See [the parser notes](../docs/recognition.md).

## Run a set of examples

`npm run cases` runs 23 programs. The [worked calculations](../docs/applications.md) include the assumptions and the checks.

| Command | Files |
| --- | --- |
| `npm run cases -- quant` | The six [hedge examples](#what-does-a-hedge-cost) |
| `npm run cases -- robotics` | The shuttle and warehouse programs |
| `npm run cases -- hardware` | Wrist sensor, CAN FD, GB10 and the C header |
| `npm run cases -- web` | [Indexing a catalog](search-index.ts) and [sending inventory changes](dashboard-refresh.ts) |
| `npm run cases -- biology` | [Reviewing penguin records](penguin-review.mjs) and [choosing two bird survey sites](bird-survey.ts) |
| `npm run cases -- simulations` | [Spacing checkpoints](simulation-checkpoints.ts) and [scheduling a parcel pickup](simulation-events.ts) |
| `npm run cases -- business` | [Ordering sandwiches](inventory-order.ts) and [splitting deliveries](order-fulfillment.ts) |

While `npm run play` is running you can also try [shipping quotes](http://127.0.0.1:8080/), [remote inference](http://127.0.0.1:8080/examples/playground/edge.html) or the [penguin records](http://127.0.0.1:8080/examples/playground/birds.html). On the last page compare records 110 and 112. One match changes at a single point on the grid. The other disagrees with the field record everywhere on it.

## More scripts

Run a file directly, for example `node examples/compression.mjs README.md`. That one measures a gzip round trip on your own machine. The file stays local.

| If you're working on… | Try |
| --- | --- |
| Controllers and devices | [Sensor sleep modes](sensor-sleep.ts), [batching radio frames](packet-batching.ts), [local or remote inference](edge-inference.ts) |
| Network transfers | [Choosing a mirror](download-mirror.ts), [compression](compression.mjs), [video quality](video-quality.ts) |
| Images and video | [CPU or GPU thumbnails](gpu-batch.ts), [gallery layout](gallery.ts), [a reusable buffer for 120 clips](bulk.ts) |
| Updating a price on screen | [Print orders](print-shops.ts), [after-school care](after-school.ts), [80 products shrinking to one detail view](activity.ts) |
| Shipping | [Freight quotes](demo.ts), [weight tiers](shipping-tiers.ts), [dispatch routes](dispatch.ts) |
| Prices near a cutoff | [Rounding a 30-cent bill](exact-money.ts), [free grocery delivery](groceries.ts), [reserved cloud hours](cloud-hours.ts) |
| A tie | [Walk or wait for the bus](walk-or-bus.ts) |

`npm run examples` runs all 46. Several scripts assert specific outcomes, so if you change the inputs, check the assertions too.
