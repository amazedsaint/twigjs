# Ten decisions you can check

Start with the one you find hardest to believe. Each program computes the answer a second way and stops on a mismatch. The checks cover every input in the stated finite ranges. Outside those ranges the example makes no promise.

From the root of a built checkout, run `npm run cases` for the full set. To run just one pair of examples, use `npm run cases -- web`, substituting `biology`, `robotics`, `simulations` or `business` as needed.

The penguin records are observations. The other examples use constructed inputs. Their costs are assumptions, except where we count actual operations or bytes. None of these checks measure a speedup from using TwigJS.

## Biology

### Which records deserve a second look?

[Run the audit](../examples/penguin-review.mjs) · [Read the model](../examples/playground/penguin-model.js) · [Data and credits](../NOTICE.md)

A field notebook shows the species profile closest to a bird's bill measurements. A reviewer wants to know whether a small transcription difference could change that suggestion.

We used the [Palmer penguins data](../examples/data/penguins.csv). Two of 344 rows lacked bill measurements. The remaining 223 birds from 2007 and 2008 gave us these means, rounded to 0.1 mm. We kept 2009 aside for the check.

| Species | Earlier records | Bill length | Bill depth |
| --- | ---: | ---: | ---: |
| Adélie | 99 | 38.7 mm | 18.5 mm |
| Chinstrap | 44 | 48.7 mm | 18.5 mm |
| Gentoo | 80 | 47.0 mm | 14.8 mm |

Let the observation be $(x,y)$ and the profile be $(a,b)$, all in tenths of a millimeter. Expanding the squared distance gives

$$(x-a)^2+(y-b)^2 = x^2+y^2 + a^2+b^2-2ax-2by.$$

The first two terms are identical for every profile. We remove them by hand and give TwigJS the remaining affine expression. The first profile in table order wins a tie. The independent check uses the original squared distances.

For each 2009 observation, we vary both coordinates by up to 0.5 mm in steps of 0.1 mm. This is a hypothetical sensitivity test. It gives 121 pairs per record, or **14,399 comparisons** against the original formula.

| Result on the grid | Matches the recorded species at the center | Disagrees at the center | Records |
| --- | ---: | ---: | ---: |
| Same profile throughout | 90 | 11 | 101 |
| At least one change | 4 | 14 | 18 |

Inspect the two records below with `npm run play` and the [penguin viewer](http://127.0.0.1:8080/examples/playground/birds.html). Row numbers start at one after the CSV header.

- **Row 110.** The bird measures 43.2 × 19.0 mm. Adélie wins at 120 of the 121 points. At 43.7 × 18.5 mm the squared distances in table order are 2,500, 2,500 and 2,458. Only this point selects Gentoo. Varying either coordinate alone would miss it.
- **Row 112.** The record says Adélie. Chinstrap is closest at every point. A reviewer looking only for unstable results would miss this disagreement and ten others.

A stable result tells you what this rule will do. It doesn't establish a bird's species or imply that a field record is wrong.

### Which two sites should we revisit?

[Survey planner](../examples/bird-survey.ts)

Suppose a team wants its visits to cover as many previously recorded bird species as possible. A species on both checklists counts once. Four watch-list species earn $w$ points each. Every other species earns one.

With six hours available, eight site pairs fit. Grove and Lake score $11+w$. Reeds and Fen score $5+4w$. At $w=2$ both score 13, and the first pair keeps the tie. At $w=3$ Reeds and Fen score 17 and win. With five hours, neither pair fits. Lake and Hill win through weight 3 and Fen and Hill take over at 4.

The verifier rescans every species against every feasible pair for weights 1 through 12 under both budgets. This maximizes coverage of the fictional checklists. It can't forecast which birds will turn up.

## Robotics

### Does one more second in the lift queue change the route?

[Warehouse trip planner](../examples/robot-picking.ts)

A robot has picked up a tote. East takes the lift. West crosses the same busy aisle twice. The bypass takes 65 seconds. With lift wait $L$ and equal wait $C$ at each crossing, the trip logs give

$$T_E=39+L,\qquad T_W=42+2C,\qquad T_B=65.$$

If the lift takes 8–11 seconds and each crossing takes 4–8, East takes at most 50 seconds. West takes at least 50. East wins ties. Allow one more second at the lift and only $(L,C)=(12,4)$ changes the answer. West takes 50 seconds and East takes 51.

The program replays every leg for all 861 wait pairs in $[0,40]\times[0,20]$. This is a comparison of elapsed times on given routes. It assumes the routes are already available.

### How much travel does a booked dock add?

[Rail inspection schedule](../examples/robot-inspection.ts)

An inspection robot returns to its dock after every job. Eight stops are already booked, with $n$ more at the 117 m mark. For a dock at $d$, each visit to $s$ adds $2|s-d|$ meters.

| Dock position | Total travel in meters | Wins with every dock available |
| --- | ---: | ---: |
| 0 m | $352+234n$ | 0–1 extra jobs |
| 40 m | $460+154n$ | 2–5 |
| 80 m | $932+74n$ | 6–9 |
| 120 m | $1568+6n$ | 10–24 |

At eight extra jobs the 80 m dock gives 1,524 m. If another team books it, `replace` removes that option. The best remaining dock is at 120 m, adding 92 m. The check reconstructs outbound and return legs for every workload with each dock list.

## Simulations

### How often should the viewer save a checkpoint?

[Checkpoint planner](../examples/simulation-checkpoints.ts)

An analyst jumps around a 600-frame simulation. The initial frame is free. Each additional save costs 120 ms. Replaying a frame costs 2 ms. For a spacing $h$ that divides 600, a uniformly chosen target needs between 0 and $h-1$ replay steps, each equally likely. For $n$ jumps the expected work in milliseconds is

$$120(600/h-1)+n(h-1).$$

At 40 jumps, spacings 60 and 30 tie at 3,440 ms. The viewer prefers fewer saves. At 41 jumps the costs are 3,499 and 3,469 ms. It now pays to save every 30 frames.

The verifier walks all 600 targets for each of five policies and checks the schedule for every jump count from 0 through 300. The formula assumes equal load costs and uniformly distributed targets. A viewer whose users mostly scrub the last few frames needs different weights.

### What event comes next?

[Parcel-room event simulator](../examples/simulation-events.ts)

One station consumes a label every two seconds. Another uses a tote slot every three seconds. With 13 labels and 9 slots left, depletion times are 26 and 27 seconds. A cart due in 24 seconds arrives first. Delay it by three seconds and labels run out first.

The second implementation ticks the clock once per second, checking the cart before labels and labels before the tote on ties. Both methods agree on the first event and its time for 300 starting states under each arrival time. After that event a simulator would need to update the state.

## Web apps

### When is it worth indexing the catalog?

[Product filters](../examples/search-index.ts)

Count one operation per `Set.has`, `Map.get` or `Map.set` call. The launch catalog has six products, 18 tag memberships and seven unique tags. Scanning costs $6q$ calls for $q$ filters. The index costs $18+7+q$. Five filters tie at 30 calls. On the sixth, the index wins.

Add two products and the comparison becomes $8q$ against $31+q$. Now the fifth query is enough. The script actually builds the posting lists and checks the matching IDs in order, including a query with no matches. It checks 0–24 queries on both catalogs. Counting these calls doesn't measure allocation cost or browser latency.

### Send a patch or the whole dashboard?

[Dashboard refresh](../examples/dashboard-refresh.ts)

The client holds revision 41 of a 90-bin inventory. All bin IDs and quantities here have fixed widths. A full revision 42 takes 920 bytes. A nonempty patch with $n$ edits takes $32+24n$ bytes, including the commas between edits.

With 36 changes the patch saves 24 bytes. At 37 the messages tie and the standalone snapshot wins. At 38 the patch costs 24 bytes more.

For every count from 1 through 90, the program measures both serialized UTF-8 bodies and applies the patch to check that it reconstructs the same state. A missing base revision rules out this patch. Compression or variable-width IDs would change the calculation.

## Business apps

### Should the café order another tray?

[Inventory order](../examples/inventory-order.ts)

A tray holds 12 sandwiches. The café pays two dollars apiece and sells them for five. Leftovers expire that evening. Assume demand is either 43 or 68. The café can order up to seven trays.

Ordering 60 instead of 48 costs an extra 24 dollars on a quiet day. On a busy day it earns an extra 36 dollars after costs. If the chance of a busy day is $p$, the expected gain is $60p-24$. At 40% it breaks even. The café favors the smaller order on a tie.

Going from 60 to 72 sandwiches adds only eight sales even on a busy day. The expected gain is $40p-24$. The second tie is at 60%.

| Busy-day chance in whole percent | Order |
| --- | ---: |
| 0–40% | 48 sandwiches |
| 41–60% | 60 sandwiches |
| 61–100% | 72 sandwiches |

The program replays 100 equally weighted days at each percentage for all eight order sizes. It checks revenue less purchases against the expected-loss calculation. It does not estimate demand.

### Can a one-cent change send all ten orders to the depot?

[Order fulfillment](../examples/order-fulfillment.ts)

A store has eight units and the depot can fill all ten orders. For each parcel, the store charges 500 cents plus surcharge $s$ and the depot charges 600 cents plus $d$. Using the store adds a single 240-cent pickup. Each store parcel beyond four adds another 120 cents in labor.

At $(s,d)=(40,30)$, shipping four from the store and six from the depot costs 6,180 cents. Compared with the depot alone, this split saves $160-4(s-d)$ cents. Store surcharges of 30–54 cents and depot surcharges of 15–45 leave at least a four-cent saving. A fifth store parcel costs $20+s-d$ cents more than a depot parcel, always positive in that range.

Now let the store surcharge reach 55 cents. At $(55,15)$, both plans cost 6,150 cents. The tie rule preserves store inventory. That's the only combination in the enlarged range where the split changes.

Identical parcels let us group assignments by the number shipped from the store. The verifier still tries all $2^{10}$ assignments at each of $61^2$ surcharge pairs, discarding the eleven assignments that need more than eight store units. This checks **3,769,373 feasible invoices** against the nine-plan model. Different shipping zones or delivery promises could invalidate that grouping.
