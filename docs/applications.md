# Notes on the examples

After [setup](../README.md#quick-start), run `npm run cases` or pick a section below. See the [example index](../examples/README.md) to run one file at a time. The inputs are illustrative unless we link to measurements or records.

For the [finance examples](finance.md), run `npm run cases -- quant`. The Treasury yields are historical. The positions are fictional.

## Shipping

Run `node examples/jev-choice.mjs`. Increase the chance of losing a parcel from 10% to 20% and leave the most likely outcome unchanged. [See why the $15 review now pays for itself](jev.md).

## Hardware

`npm run cases -- hardware` replays [depth frames timed on a DGX Spark](gb10.md). The fastest path by median time stayed the same at 10 of 11 resolutions on a second run.

For a device with a deadline, see why [splitting ten readings 7 + 3](can.md) takes 474 µs, or follow the [wrist sensor schedule](imu.md) into a [C header](firmware.md).

## Robotics

`npm run cases -- robotics` replays the [shuttle simulations](robotics.md). Try the [10 mm overshoot limit](robotics.md#overshoot) or [choose one setting across runs](robotics.md#choosing-a-setting-when-the-runs-disagree). For a shift with 60 heavy sets, [change the job mix](jev.md#when-you-already-know-the-counts) and see why five swaps are safe for the ranking and six can change it. The two warehouse examples below use made-up trips.

### The lift or the west aisle?

The [picker](../examples/robot-picking.ts) takes $39 + L$ seconds via the east lift, $42 + 2C$ via the west aisle or 65 on the bypass. It waits $L$ seconds for the lift and $C$ at each crossing. Give the crossings separate inputs if the waits can differ.

For lift waits of 8–11 seconds and crossings of 4–8, east takes at most 50 seconds. West takes at least 50. East wins ties. Extend the lift wait to 12 and `stability` finds the one exception. With a 4-second crossing, west takes **50 seconds against 51**. The script replays all 861 pairs of whole-second waits, 0–40 for the lift and 0–20 for the crossing.

### Someone booked the 80 m dock

The [inspection robot](../examples/robot-inspection.ts) returns to its dock after each visit. It has eight jobs booked and $n$ extra stops at 117 m. Each extra round trip from dock $d$ adds $2|117-d|$ meters.

| Dock | Travel in meters | Extra jobs where it wins |
| ---: | ---: | ---: |
| 0 m | $352 + 234n$ | 0–1 |
| 40 m | $460 + 154n$ | 2–5 |
| 80 m | $932 + 74n$ | 6–9 |
| 120 m | $1568 + 6n$ | 10–24 |

At eight extra jobs, removing the 80 m dock raises travel from 1,524 to 1,616 m. **The winning index stays 2.** After `shift.replace(0, remaining)`, look up that index in `remaining` to get the 120 m dock.

## Biology

Run `npm run cases -- biology`. To explore the records, start `npm run play` and open the [field notebook](http://127.0.0.1:8080/examples/playground/birds.html).

### Two penguins worth looking at

The [audit](../examples/penguin-review.mjs) finds the closest species profile by bill length and depth. Vary each by ±0.5 mm in 0.1 mm steps. This gives 121 points per bird. Row numbers start at 1 after the [CSV header](../examples/data/penguins.csv).

- **Row 110** matches Adélie at 120 points. Move both measurements from 43.2 × 19.0 mm to 43.7 × 18.5 mm and Gentoo wins. Moving either measurement alone misses the change.
- **Row 112** matches Chinstrap at every point. The field record says Adélie. Reviewing only unstable matches would miss this disagreement and ten others.

The [model](../examples/playground/penguin-model.js) averages 223 complete records from 2007–08 and checks 119 from 2009. It skips two incomplete records. In integer tenths of a millimeter, the squared distance from $(x,y)$ to profile $(a,b)$ includes $x^2+y^2$ for every species. Drop that common term and `compileVector` can compare $a^2+b^2-2ax-2by$.

The script checks all 14,399 points against the full distances. We chose ±0.5 mm to test sensitivity. Use your instrument's tolerance in the field. [Data credits](../NOTICE.md)

### A bird survey cut short by an hour

The [survey planner](../examples/bird-survey.ts) counts each species once across two sites. Watch-list species earn $w$ points each. Others earn one.

With six hours, Grove + Lake score $11+w$ and Reeds + Fen score $5+4w$. At weight 2 they tie at 13. Grove + Lake come first. At 3, Reeds + Fen win with 17. With five hours neither trip fits. Lake + Hill win through weight 3, then Fen + Hill take over.

## Simulations

Run `npm run cases -- simulations`.

### The 41st jump in a replay

The [viewer](../examples/simulation-checkpoints.ts) has 600 frames. Saving every 30 frames instead of every 60 costs ten extra writes at 120 ms each. Frame zero is free either way.

Assume each target frame is equally likely. With a save every 60 frames, replay takes 0–59 steps. At 2 ms per step, that averages 59 ms. Saving every 30 frames cuts the average to 29 ms. The **1,200 ms** spent writing saves **30 ms per jump**. At 40 jumps the plans tie. At 41 the closer checkpoints pay off.

The viewer checks every target. If users mostly scrub the last few frames, weight the average by actual seeks.

### A cart arrives three seconds late

The [parcel room](../examples/simulation-events.ts) uses one label every two seconds and fills a tote slot every three. With 13 labels and nine slots left, labels run out at 26 seconds and the tote fills at 27. The cart arrives at 24 seconds. Delay it to 27 with `room.replace(delayed)` and labels run out first.

A second simulation ticks once a second and checks the first event across 300 starting states per arrival time. The cart wins ties, then labels take priority over the tote.

## Web apps

Run `npm run cases -- web`.

### How many filters before a catalog refresh?

For $q$ queries before the next refresh, [scanning six products](../examples/search-index.ts) takes $6q$ lookups. Building a tag index takes 18 lookups and seven inserts, then one lookup per query. Both plans take 30 calls at five queries. **The index wins at six.**

Add two products and the comparison becomes $8q$ against $31+q$. The index wins at five. This counts calls equally. Time the code on your device to find the actual crossover.

### An inventory patch bigger than the snapshot

The [inventory sender](../examples/dashboard-refresh.ts) compares a 920-byte snapshot with an object patch of $32 + 24n$ bytes for $n$ changed bins. At 37 edits the snapshot wins a tie. [Encode edits as pairs](dashboard.md) and the cutoff moves to 74.

## Business apps

Run `npm run cases -- business`.

### Another tray of sandwiches?

A [café](../examples/inventory-order.ts) pays two dollars per sandwich and sells each for five. Unsold sandwiches expire. Demand is 43 on a quiet day or 68 on a busy one.

Going from 48 to 60 sandwiches costs 24 dollars. On a busy day it brings in 60 dollars more, so the tray breaks even at a 40% chance of a busy day. The next tray can add only eight sales. Its break-even point is 24 divided by 40, or 60%.

| Busy-day forecast | Order |
| --- | ---: |
| 0–40% | 48 sandwiches |
| 41–60% | 60 sandwiches |
| 61–100% | 72 sandwiches |

Smaller orders win ties. The example checks every whole percentage by replaying 100 days of sales for each order size.

### Splitting orders between a store and a depot

[Ship ten identical parcels](../examples/order-fulfillment.ts) from a depot or a store with eight units left. The depot charges 600 cents per parcel plus surcharge $d$. The store charges 500 cents plus $s$, a single 240-cent pickup fee and 120 cents per parcel after the fourth.

At surcharges of 40 cents for the store and 30 for the depot, ship four from the store and six from the depot for **6,180 cents**. This saves $160-4(s-d)$ cents over the depot alone.

For store fees of 30–54 cents and depot fees of 15–45, the split saves at least four cents. A fifth store parcel costs at least five cents extra. Raise the store limit to 55 and `stability` finds a tie at $(55,15)$. Both plans cost 6,150 cents. The depot wins to preserve store stock.

Of 1,024 ways to assign ten parcels, 11 exceed the store's stock. Checking 1,013 valid assignments at 61 × 61 fee pairs gives 3,769,373 invoices to compare against the nine store counts. If parcels have different delivery zones, the count alone may no longer determine the price.

[All guides](README.md) · [Run an example](../examples/README.md)
