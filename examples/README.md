# Pick a question

Each file runs on its own. Prices and hardware timings are illustrative. The penguin example uses published observations, and the compression script measures your machine.

From the repository root, run `npm ci` and `npm run build` once with Node 22.18+ or Node 24. Then try `node examples/walk-or-bus.ts`, or use `npm run examples` to run everything. Some scripts deliberately fail if you change the inputs without updating the expected answer.

## Ten worked examples with independent checks

Run `npm run cases` for all ten. To see one pair, use the command in the first column. Each file also runs directly with Node. The [worked calculations](../docs/applications.md) explain exactly what was checked.

| Run | First example | Second example |
| --- | --- | --- |
| `npm run cases -- biology` | [Penguin records](penguin-review.mjs). Inspect the one pair that changes record 110, then see why 112 is different. | [Bird surveys](bird-survey.ts). Compare checklists without counting shared species twice. |
| `npm run cases -- robotics` | [Warehouse trip](robot-picking.ts). Replay the two aisle crossings instead of trusting the combined time. | [Inspection rail](robot-inspection.ts). Booking the preferred dock adds 92 m to a shift. |
| `npm run cases -- simulations` | [Replay checkpoints](simulation-checkpoints.ts). The 41st jump makes more frequent saves worthwhile. | [Next event](simulation-events.ts). Compare the event calculation with a clock that advances one second at a time. |
| `npm run cases -- web` | [Product search](search-index.ts). Build an index, then compare both matching IDs and operation counts. | [Live dashboard](dashboard-refresh.ts). Serialize both messages and reconstruct all 90 inventory states. |
| `npm run cases -- business` | [Café inventory](inventory-order.ts). Compare every tray count at each busy-day probability. | [Fulfillment](order-fulfillment.ts). Compare nine plans with every assignment of ten orders. |

For a hands-on example, run `npm run play` and open the [penguin viewer](http://127.0.0.1:8080/examples/playground/birds.html). Every cell in the grid is checked against the original distance formula.

## Hardware and networking

| Example | Something to try |
| --- | --- |
| [CPU or GPU for thumbnails?](gpu-batch.ts) | For a batch of 32, put 3 ms of work ahead of the GPU. Look at the next batch size worth sending to it. |
| [When can the sensor sleep?](sensor-sleep.ts) | The switch needs a response within 200 µs. Remove modes that wake too slowly, then compare energy for each gap between readings. |
| [Should the scanner send the photo?](edge-inference.ts) | Run `npm run play` and open [the map](http://127.0.0.1:8080/examples/playground/edge.html). Click “Jump to the switch” to see the smallest joint delay that makes the device win. |
| [Where should the updater fetch a release?](download-mirror.ts) | Look at 5 MB before and after congestion. The nearer mirror gets the first byte to you sooner in both cases. |
| [Is gzip worth it?](compression.mjs) | Pass a local file to `node examples/compression.mjs`. Compare a text file with a ZIP. The script measures local codec time. It never uploads either file. |
| [Should the radio pack this batch?](packet-batching.ts) | Compare 8 readings with 9, then try 13. The radio sends fixed-duration frames, so fewer bytes can still cost more time. |

[See the assumptions and the recorded gzip runs](../docs/systems.md). The other hardware and network examples use illustrative data and run without special equipment.

## Start with your commute

| Example | Something to try |
| --- | --- |
| [Walk or wait for the bus?](walk-or-bus.ts) | The display changes from a 7-minute wait to 8. Both routes now take 23 minutes. Reverse the route order to give the bus the tie. |
| [Train or airport parking?](airport.ts) | Change the parking quote from $12 to $13 a day. Does a third traveler still make driving cheaper on a four-day trip? |
| [Which rail pass?](rail-pass.ts) | A discount card makes sense from the 13th ride through the 32nd. Use `intervals(0)` to print the entire fare guide without moving the live quote from 18 rides. |
| [Which delivery route?](dispatch.ts) | Move both rates together. A change of two in each direction keeps the same route, while a change of three can reverse it. |

## Before you pay

| Example | What to look for |
| --- | --- |
| [After-school care](after-school.ts) | You booked 13 afternoons and a grandparent can cover one. Check how much the monthly plan saves now. Then try next term's price. |
| [Grocery delivery](groceries.ts) | At $45.99, adding the $4 jar still leaves you a penny short of free delivery. Check what happens at $46 and again at $50. The original checkout function handles this rule. |
| [School fundraiser](print-shops.ts) | The press raises its setup fee for flyers. Update the flyers while keeping the poster quotes. |
| [Postage](shipping-tiers.ts) | Add a book to a 5 kg box. At 6 kg the courier charges a handling fee, so the script uses a separate set of quotes for heavier parcels. |
| [Freight discount](demo.ts) | Run `npm run play` and open [the calculator](http://127.0.0.1:8080/) to see why a $3 discount moves the switch from $3.01 to $4.51 per kilogram. |
| [Cloud hosting](cloud-hours.ts) | At 400 hours, both servers cost $72. Lower the monthly reservation fee and predict the first hour at which the reservation wins. |

## Building a screen that responds to changes

| Example | What it teaches |
| --- | --- |
| [Photo gallery](gallery.ts) | Choose the layout closest to the window width. The script removes a squared term common to all layouts before passing the score to TwigJS. |
| [Video previews](video-quality.ts) | On a slow connection, how much quality would you trade for a smaller download? Try the example's maximum-score rule with a higher cost per MB. |
| [Comparison table](activity.ts) | A shopper moves from a full product list to a single detail page. Watch the planner stop maintaining a shared index when few rows are visible. |
| [Render queue](bulk.ts) | Reuse the same output buffer for 120 clips. Save a separate snapshot before changing the frame count. |

## Two useful surprises

[Storage billing](storage.ts) rounds usage up to whole blocks. The same vendor wins at 50 GB and 101 GB but loses at 51 GB. You can't infer the middle of that range from the endpoints. The SDK runs the supplied function.

[Dollars and cents](exact-money.ts) shows why a recognizable formula can still yield no interval. In JavaScript, `0.10 + 0.20` is slightly larger than `0.30`. Whole cents produce a tie. Decide on your rounding policy before converting the data.
