# TwigJS examples

## Replay a shift on a warehouse shuttle

Start at the repository root with Node 22.18+ or Node 24. We've included the results of both simulators.

```sh
npm ci
npm run build
npm run cases -- robotics
```

The first two programs use measured simulation output. The next two use illustrative routes. All four check their decisions independently.

| Program | What to look for |
| --- | --- |
| [Shuttle controller](robot-shuttle.mjs) | At 480 Hz, 46 heavy sets out of 100 is the only mix on the shorter route where PhysX and MuJoCo disagree. Look for the one-tick stress test. |
| [Overshoot limit](robot-overshoot.mjs) | Screen all six test moves before ranking a controller. Tighten the limit from 10 mm to 2 mm and one gain wins at every mix. |
| [Warehouse routing](robot-picking.ts) | Replay the lift and aisle waits at all 861 pairs of delays. One combination in the enlarged 25-point box changes the route. |
| [Rail inspection](robot-inspection.ts) | Remove a booked dock with `replace`. The winner is still row 2. Check which dock it refers to now. |

[Compare the engines](../docs/robotics.md) · [Run Isaac Lab and MuJoCo](isaac/README.md) · [Read a simulation row](data/shuttle.csv)

To run one file, use `node examples/robot-shuttle.mjs`. Run `npm run examples` for all 34 programs. Many scripts check specific answers, so review the expected results if you edit the inputs.

## Local playgrounds

Run `npm run play` after building. Stop the server with Ctrl+C.

| Open | Try this |
| --- | --- |
| [Robot shuttle](http://127.0.0.1:8080/examples/playground/shuttle.html) | Click **Show the disagreement**. Compare the winning margins, then try one more heavy set. |
| [Shipping quotes](http://127.0.0.1:8080/) | Jump to $3.01 per kg, then apply the $3 discount. The lighter box now needs a rate of $4.51 per kg to win. |
| [Edge inference](http://127.0.0.1:8080/examples/playground/edge.html) | Click **Jump to the switch**. The network trip and queue each grow by 4 ms. Together they move the job back to the scanner. |
| [Penguin records](http://127.0.0.1:8080/examples/playground/birds.html) | On record 110, click **Show a different match**. Then try **#112**. Every point on that grid gives the same answer, and it disagrees with the field record. |

## Examples with an independent check

Run `npm run cases` for all twelve, including the four robotics cases above. Pick another domain below. The [worked calculations](../docs/applications.md) give the assumptions and the exact inputs each check covers.

| Command | Code to look at |
| --- | --- |
| `npm run cases -- biology` | The [penguin audit](penguin-review.mjs) checks `stability` against squared distances on published observations. The [survey planner](bird-survey.ts) counts each species once across overlapping site lists. |
| `npm run cases -- simulations` | [Checkpoint placement](simulation-checkpoints.ts) replays every possible seek target. [Parcel handling](simulation-events.ts) checks the next event against a clock advancing one second at a time. |
| `npm run cases -- web` | The [catalog filter](search-index.ts) checks the product IDs and counts lookup calls. [Dashboard refresh](dashboard-refresh.ts) measures UTF-8 bytes and applies each patch to verify the resulting inventory. The [integration guide](../docs/dashboard.md) adds a second encoding. |
| `npm run cases -- business` | [Café inventory](inventory-order.ts) checks the order size against profit at every whole percentage of busy days. [Fulfillment](order-fulfillment.ts) compares nine shipping plans with every assignment of ten orders. |

## Finding the cutoff for one input

| Example | Implementation detail |
| --- | --- |
| [Rail fares](rail-pass.ts) | The selector is an ordinary `reduce`. Reading the interval schedule reveals the switch to unlimited travel at 33 rides and leaves the current quote at 18. |
| [Freight quotes](demo.ts) | Inspect the expression returned by `discover`, then check how the boundary moves after a discount. |
| [Walk or take the bus](walk-or-bus.ts) | A strict `<` gives walking the tie at an eight-minute wait. Recalculate the arrival time even when the bus still wins. |
| [Cloud billing](cloud-hours.ts) | `explain(0).above` gives the first hour worth reserving. Both plans cost $72 at 400 hours. |
| [Thumbnail batches](gpu-batch.ts) | A 3 ms queue moves the first batch the GPU wins from 17 images to 37. |
| [Photo gallery](gallery.ts) | Drop the common width-squared term by hand. Compare each layout choice with the original distance formula at every width. |
| [Video previews](video-quality.ts) | Use `kind: 'max'` to maximize quality after subtracting a penalty per downloaded MB. |

## Updating a live screen

| Example | Implementation detail |
| --- | --- |
| [After-school care](after-school.ts) | Use `setRate` for a different attendance count. Use `replace` for next term's monthly fee. |
| [Print orders](print-shops.ts) | Replace only the flyer quotes. Check that the poster cutoff stays put. |
| [Comparison table](activity.ts) | Watch `stats().mode` as a shopper switches from 80 products to one detail page. |
| [Render queue](bulk.ts) | Reuse an `Int32Array` for 120 clips. Call `winners()` without the buffer to keep a separate snapshot. |

## Checking several inputs together

| Example | Implementation detail |
| --- | --- |
| [Airport parking](airport.ts) | Read the passenger count and parking days from `explain().counterexample`. Changing either alone by one leaves the train cheaper. |
| [Delivery routes](dispatch.ts) | Compare `ranges` with `radius`. Either rate can rise from 6 to 10 in isolation, yet raising both to 9 changes the route. |
| [Remote inference](edge-inference.ts) | Pass separate network and queue budgets to `stability`. Extend the queue limit by 1 ms to get a counterexample. |

## Planning around hardware limits

| Example | Implementation detail |
| --- | --- |
| [Sensor power](sensor-sleep.ts) | Filter out modes that miss the wake deadline before minimizing energy. |
| [Download mirrors](download-mirror.ts) | Reprice the same 5 MB update after the remote mirror's throughput halves. |
| [Compression](compression.mjs) | Run `node examples/compression.mjs README.md` to time gzip and decompression locally. The link speed is an input to the model. |

The [systems guide](../docs/systems.md) explains how to replace the example timings with your own measurements.

## Handling thresholds and rounding

| Example | What changes |
| --- | --- |
| [Postage](shipping-tiers.ts) | A handling fee starts at 6 kg. The application chooses between two compiled schedules with separate weight domains. |
| [Grocery delivery](groceries.ts) | One cent decides whether adding coffee qualifies for free delivery. TwigJS runs the original checkout logic. |
| [Radio frames](packet-batching.ts) | Packing saves a slot at nine readings. At thirteen, both formats need two slots. |
| [Storage billing](storage.ts) | The same vendor wins at 50 and 101 GB but loses at 51. `Math.ceil` keeps this calculation on the original path. |
| [Dollars and cents](exact-money.ts) | The formula matches, but fractional prices fail the integer check. Repeating the comparison in cents changes which row wins. |

If an interval is missing in your app, follow the [recognition guide](../docs/recognition.md).
