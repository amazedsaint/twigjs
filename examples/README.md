# Examples

[Build TwigJS](../README.md#quick-start) once. From the repository root, try a single file or a whole topic.

```sh
node examples/walk-or-bus.ts
npm run cases -- robotics
```

`npm run cases` runs the 34 programs grouped by topic below. `npm run examples` runs all 57. If you change the inputs, update the expected answers in the scripts too.

## Start small

| Run with `node examples/…` | Look for |
| --- | --- |
| [walk-or-bus.ts](walk-or-bus.ts) | At eight minutes the bus ties walking. Which wins? |
| [flyers.ts](flyers.ts) | Change the press setup fee from 600 to 960 cents. |
| [groceries.ts](groceries.ts) | Compare delivery at $45.99 and $46. |
| [rail-pass.ts](rail-pass.ts) | A discount card wins at 13 rides. At 33, buy the pass. |
| [airport.ts](airport.ts) | Add a passenger and park one fewer day. Driving now saves $2. |
| [storage.ts](storage.ts) | With rounded fees, one vendor wins at 50 and 101 GB but loses at 51. |

[Walk through the first examples](../docs/README.md) · [Why a range can be missing](../docs/recognition.md)

## Run by topic

### Options, portfolios and trading

`npm run cases -- quant` · [Finance guide](../docs/finance.md) · [Treasury data](data/treasury.md)

| File | Question |
| --- | --- |
| [stock-history.mjs](stock-history.mjs) | How often do 60 observations remove the influence of earlier prices? |
| [stock-learning.mjs](stock-learning.mjs) | Can a rule learn when to trust a second rule? [Replay](../docs/stocks.md) |
| [protective-put.ts](protective-put.ts) | Can two errors together change whether the put is worth $1.18? |
| [expiration.ts](expiration.ts) | Which closing prices matter for a call butterfly? |
| [allocation.ts](allocation.ts) | When is it cheaper to keep the current allocation? |
| [rebalance.mjs](rebalance.mjs) | Pay each time you change the holdings, then close the position. |
| [treasury-support.mjs](treasury-support.mjs) | Which dates must a risk report include? |
| [treasury-menus.mjs](treasury-menus.mjs) | Can I reuse the same stress dates after the desk rules out a trade? |
| [fx-invoice.ts](fx-invoice.ts) | Why does the choice change at a $667 fee or $201 of independent error? |
| [hedge-fees.ts](hedge-fees.ts) | Why reduce at $2 and hold again at $4? |
| [treasury-hedge.mjs](treasury-hedge.mjs) | Do nine extreme days give the same answer as all 248 moves? |
| [risk-cap.mjs](risk-cap.mjs) | When does a $1,000 loss cap rule out every hedge? |
| [rolling-hedge.mjs](rolling-hedge.mjs) | Which of 188 daily windows need a new schedule? Does the rule beat half cover? |
| [option-stress.ts](option-stress.ts) | What goes wrong when you drop the middle price? |

### The shuttle

`npm run cases -- robotics` · [Recorded simulations](../docs/robotics.md) · [Rerun the physics](isaac/README.md)

| File | What to try |
| --- | --- |
| [robot-shuttle.mjs](robot-shuttle.mjs) | Compare 45 and 50 heavy sets. Then try 47 to see the setting you missed. |
| [robot-overshoot.mjs](robot-overshoot.mjs) | Limit travel past the stop to 10 mm. |
| [robot-regret.mjs](robot-regret.mjs) | Compare runs to see why the switch moves from 41 to 44. |
| [shuttle-mixture.mjs](shuttle-mixture.mjs) | How many jobs can switch from heavy to light before the gain changes? |
| [robot-picking.ts](robot-picking.ts) | Add a second to the lift wait. Check both aisles. |
| [robot-inspection.ts](robot-inspection.ts) | Reserve the usual dock. Row 2 still wins, at a new address. |

### Sensor and camera data

`npm run cases -- hardware` runs offline.

| File | Guide |
| --- | --- |
| [imu-fifo.ts](imu-fifo.ts) | [Read a wrist sensor within 840 µs](../docs/imu.md) |
| [can-telemetry.ts](can-telemetry.ts) | [Split ten readings across two CAN FD frames](../docs/can.md) |
| [gb10-depth.mjs](gb10-depth.mjs) | [Replay two GB10 depth filter runs](../docs/gb10.md) |
| [firmware-header.mjs](firmware-header.mjs) | [Generate a C header](../docs/firmware.md) |

### More applications

| Command | Examples |
| --- | --- |
| `npm run cases -- web` | [Index a catalog](search-index.ts) or [send inventory changes](dashboard-refresh.ts) |
| `npm run cases -- biology` | [Review penguin records](penguin-review.mjs) or [choose bird survey sites](bird-survey.ts) |
| `npm run cases -- simulations` | [Space checkpoints](simulation-checkpoints.ts) or [schedule a parcel pickup](simulation-events.ts). [Check an Ising chain](ising-chain.mjs) |
| `npm run cases -- business` | [Order sandwiches](inventory-order.ts) or [split deliveries](order-fulfillment.ts). [Try two Jev-style forecasts](jev-choice.mjs) |

[Check the calculations](../docs/applications.md)

## In the browser

Run `npm run play` and open a local page.

- [Protective put](http://127.0.0.1:8080/examples/playground/protect.html) · Try $1.18 with both changes.
- [Hedges](http://127.0.0.1:8080/examples/playground/quant.html) · Move the fee from $40 to $41.
- [Shuttle](http://127.0.0.1:8080/examples/playground/shuttle.html) · Click **Show the disagreement**.
- [Penguins](http://127.0.0.1:8080/examples/playground/birds.html) · Compare records 110 and 112.
- [Shipping](http://127.0.0.1:8080/) · Change the delivery rate.
- [Remote inference](http://127.0.0.1:8080/examples/playground/edge.html) · Vary the network delay.

## More scripts

Run a file directly. For example, `node examples/compression.mjs README.md` times a gzip round trip on your machine.

| Topic | Files |
| --- | --- |
| Devices | [Sensor sleep](sensor-sleep.ts) · [Radio packets](packet-batching.ts) · [Edge inference](edge-inference.ts) |
| Transfers | [Mirror selection](download-mirror.ts) · [Compression](compression.mjs) · [Video quality](video-quality.ts) |
| Media | [Thumbnail batches](gpu-batch.ts) · [Gallery layout](gallery.ts) · [Buffer reuse for 120 clips](bulk.ts) |
| Price updates | [Print shops](print-shops.ts) · [After-school care](after-school.ts) · [80 products to one detail view](activity.ts) |
| Shipping | [Freight](demo.ts) · [Weight tiers](shipping-tiers.ts) · [Dispatch](dispatch.ts) |
| Billing | [Rounding 30 cents](exact-money.ts) · [Reserved cloud hours](cloud-hours.ts) |
