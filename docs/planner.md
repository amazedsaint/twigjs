# What gets rebuilt when a quote changes?

A customer types 60 into the quantity field. We need a quote for 60 flyers and another for 60 posters. Later the print shop raises its setup fee for flyers. There's no reason to redo the poster comparison.

We use separate groups for those two products. Each group lists the local copy shop first and the print shop second. Prices are in cents.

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

At 60 copies the print shop charges $9.60 for flyers and the local shop charges $10.80. A customer who changes the order to 61 still wants the print shop, but showing $9.60 would be wrong. Run `price` on the selected row with the current quantity.

## Read the rows on screen

For a flyer detail page, call `jobs.winner(0)`. For the full table, call `jobs.winners()`. If the user drags a slider, you can reuse the same output buffer for each redraw.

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

At 90 posters both shops charge 2,700 cents. The local shop keeps the tie. The next copy tips the order to the print shop.

`winners()` returns a fresh snapshot. `winners(screen)` writes into the supplied `Int32Array` and returns it. Give it at least one slot per group. Extra slots stay untouched. If you keep a history for undo, copy the buffer before the next redraw.

## Replace a quote without rebuilding the table

The print shop raises its flyer setup fee from 600 to 960 cents. Keep a reference to the new rows for rendering, then pass the same list to `replace`.

```ts
const revised = [flyers[0], { ...flyers[1], setup: 960 }]
jobs.replace(0, revised)
jobs.setRate(60)
console.log(price(revised[jobs.winner(0)], 60))  // 1080, local shop
console.log(jobs.explain(0).above)               // { rate: 81, winner: 1 }
console.log(jobs.explain(1).above)               // { rate: 91, winner: 1 }
```

The print shop now charges 1,320 cents for 60 flyers. It first saves money at 81. The poster switch stays at 91.

Passing the old array back to `replace` does nothing. Mutating a row in place can leave a stale winner in the cache. Allocate a fresh array and a new object for each changed row. The [print shop example](../examples/print-shops.ts) checks the same edit with `strategy: 'events'`.

## Booking before the price is confirmed

What if the press won't confirm the setup fee until tomorrow? At 60 copies the local shop might cost $1.20 more than the press. The press might cost $2.40 more than the local shop. If we want to limit the amount we could overpay, book locally.

The last part of [print-shops.ts](../examples/print-shops.ts) checks all 500 quantities. At 65 flyers either booking can cost an extra $1.80. At 66 the press has the smaller worst overpayment. This is [the same question](quant.md) as choosing a currency hedge before knowing the exchange rate.

## Watch the planner change modes

Run `node examples/activity.ts`. The [script](../examples/activity.ts) quotes all 80 products while the customer drags the slider, then shows just one product from quantity 13 on. Notice how long the shared index sticks around.

| Quantity | Visible groups | `mode` | `retained` | What happened |
| ---: | ---: | --- | ---: | --- |
| 1 | 80 | `demand` | 0 | First read of each group |
| 6 | 80 | `demand` | 80 | Each group now has a table of winning intervals |
| 7 | 80 | `events` | 80 | The planner indexed the boundaries across groups |
| 13 | 1 | `events` | 80 | The user opened a detail page |
| 21 | 1 | `demand` | 80 | The shared index is gone. The interval tables remain |

In `demand` mode TwigJS looks up a group's interval when you read it. With the shared event index, `setRate` walks the integer steps between the old and new quantities and updates winners at the boundaries it crosses. A jump from 1 to 500 still visits the intervening steps. If every group has an indexed answer, `winners(screen)` copies the current indices. That copy still takes time proportional to the group count.

## Tuning auto mode

The following details describe the [planner](../src/index.ts). The counters in `stats()` help distinguish expensive table construction from expensive updates.

**Per-group cost.** A recognized group remembers its last answer at the same quantity. By default, the sixth cache miss triggers an attempt to build all its intervals. Reading the same quantity six times doesn't count. Use `promoteAfter` to change the threshold. Both `explain(i)` and `intervals(i)` ask for a build immediately, so keep them out of the render loop unless the screen needs that information.

If `built` keeps increasing while `retained` stays low, look at `repairs`. TwigJS counts how many quantity changes separate two replacements of the same group. If that count is less than twice the current threshold, the planner doubles the threshold. It caps the result at four times the initial value or 254, whichever is lower. A longer gap resets it. Other groups keep their own thresholds.

**Shared index cost.** Each change of quantity closes the previous round of reads. Reading at least 75% of groups counts as a dense round. In a quiet workload, `promoteAfter` consecutive dense rounds can turn on the event index. At least half the groups must have tables. The domain span must be at most 65,536 and the total number of boundaries at most four times the group count.

Eight consecutive sparse rounds drop the index. Repeated costly changes can also drop it, for example when the slider jumps a long way or many groups get replaced. After that cost trigger, the planner requires 32 quiet updates to clear its cooldown.

If `switches` keeps climbing, replay the same reads and edits with `pages` and `events`. Both strategies build eligible tables up front. If `referenceCalls` stays high, [check the selector and its data](recognition.md) before tuning. Start timing before `compileScore` and include the cost of every replacement. For a screen that only quotes one order, time a direct loop too.
