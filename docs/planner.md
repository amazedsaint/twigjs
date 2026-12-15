# Updating a table of quotes

A customer wants 60 flyers and 60 posters. The press wins the flyer order and the local shop wins the posters. Give each product its own group so you can update one quote at a time.

After [setup](../README.md#quick-start), run `node examples/print-shops.ts`. The [example](../examples/print-shops.ts) uses cents and puts the local shop first in each group.

```ts
import { compileScore } from '@twigjs/decision'

type Quote = { setup: number; perCopy: number }
const flyers = [{ setup: 0, perCopy: 18 }, { setup: 600, perCopy: 6 }]
const posters = [{ setup: 0, perCopy: 30 }, { setup: 1800, perCopy: 10 }]
const price = (q: Quote, copies: number) => q.setup + q.perCopy * copies
const jobs = compileScore(price, [flyers, posters], 60, { domain: [1, 500] })

const at60 = jobs.winners()
console.log([...at60])                   // [1, 0]
console.log(price(flyers[at60[0]], 60))  // 960
```

**Recalculate the price even when the shop stays the same.** TwigJS remembers which row won. The press charges 960 cents for 60 flyers and 966 for 61.

## The customer moves the quantity slider

Use `jobs.winner(0)` for a flyer detail view. To redraw the whole table, reuse an `Int32Array` with at least one slot per group.

```ts
const screen = new Int32Array(2)
function redraw(copies: number) {
  jobs.setRate(copies)
  jobs.winners(screen)
  return price(posters[screen[1]], copies)
}

console.log(redraw(90), screen[1])  // 2700, 0
console.log(redraw(91), screen[1])  // 2710, 1
console.log([...at60])              // [1, 0]
```

At 90 posters the local shop keeps the tie. At 91 the press saves 20 cents. `winners(screen)` overwrites the same slots each time. `winners()` gave us an independent snapshot at 60.

## The press raises its setup fee

Make a fresh array and a new object for each changed row. Passing the same array to `replace` does nothing. Editing it in place can leave a stale answer.

```ts
const revised = [flyers[0], { ...flyers[1], setup: 960 }]
jobs.replace(0, revised)
jobs.setRate(60)
console.log(price(revised[jobs.winner(0)], 60))  // 1080, local shop
console.log(jobs.explain(0).above)               // { rate: 81, winner: 1 }
console.log(jobs.explain(1).above)               // { rate: 91, winner: 1 }
```

The press now quotes `960 + 6 × 60 = 1,320` cents. It needs 81 flyers to beat the local shop. Posters still switch at 91.

## Watch the planner change modes

Run `node examples/activity.ts`. This [second example](../examples/activity.ts) starts with 80 products on screen. At quantity 13 the customer opens one product.

| Quantity | Products read | `stats().mode` | What changed |
| ---: | ---: | --- | --- |
| 1 | 80 | `demand` | First lookup for each product |
| 6 | 80 | `demand` | All 80 groups now have interval tables |
| 7 | 80 | `events` | One index tracks switches across groups |
| 13 | 1 | `events` | First read on the detail page |
| 21 | 1 | `demand` | TwigJS drops the index and keeps all 80 tables |

In `demand` mode each product gets a lookup when you read it. In `events` mode a small move updates only the products whose prices cross along the way. Copying all winners still takes time proportional to the number of products.

### What if someone types a new quantity?

With 80 products, a jump from 1 to 100,000 would visit 99,999 steps. Instead, TwigJS looks up the destination in each product’s table. It can skip the steps because only the final choice is visible. For each table, the distance between the old and new interval indices tells the planner how many boundaries it crossed.

The shortcut applies to moves larger than `max(256, 8 × group count)`. For a wide range with few groups, TwigJS stores buckets only at switch points. These thresholds affect cost, never the tie rule. Run [the comparison](../bench/jumps.mjs) with `node bench/jumps.mjs` after building.

## Tuning auto mode

### When does a group get a table?

By default, the [planner](../src/index.ts) tries to build a table on the sixth cache miss. Reading the same quantity repeatedly counts once. `promoteAfter` accepts 1 through 254. Calling `intervals(i)` or `explain(i)` requests a build immediately.

If `built` climbs while `retained` stays low, check `repairs`. Frequent edits make the planner wait longer. Count the rate changes between replacements of the same group. If there are fewer than twice the current threshold, that group's threshold doubles. Otherwise it resets. The cap is four times the starting value or 254, whichever is lower.

### When do groups share an index?

Each rate change ends a round. Reading at least 75% of groups makes it dense. After `promoteAfter` consecutive dense rounds with low update costs, TwigJS can build an index. At least half the groups must have tables, with at most four boundaries per group on average.

Eight consecutive sparse rounds drop the index. Repeated costly jumps or edits can also drop it, triggering a cooldown of 32 consecutive quiet updates.

If `switches` keeps climbing, replay your workload with `pages` and `events`. Both build eligible tables up front. Time from before `compileScore` through the last edit and read. Include a plain loop for comparison. If `referenceCalls` stays high, [check recognition](recognition.md) first.

[All guides](README.md) · [Compare the strategies](../BENCHMARKS.md#shorter-sessions)
