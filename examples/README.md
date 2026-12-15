# Pick a question

Each file runs on its own. The prices are made up so you can change a number and check the answer by hand.

From the repository root, run `npm ci` and `npm run build` once with Node 22.18+ or Node 24. Then try `node examples/walk-or-bus.ts`, or use `npm run examples` to run everything. Some scripts deliberately fail if you change the inputs without updating the expected answer.

## Start with your commute

| Example | Something to try |
| --- | --- |
| [Walk or wait for the bus?](walk-or-bus.ts) | The display changes from a 7-minute wait to 8. Both routes now take 23 minutes. Reverse the route order to give the bus the tie. |
| [Train or airport parking?](airport.ts) | Change the parking quote from $12 to $13 a day. Does a third traveler still make driving cheaper on a four-day trip? |
| [Which rail pass?](rail-pass.ts) | A discount card makes sense from the 13th ride through the 32nd. Follow `above.rate` to build a fare guide without checking every ride count. |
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
