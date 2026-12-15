# One quote or the whole table?

You're ordering 60 flyers for a school fundraiser. The copy shop charges 18 cents a sheet. A print shop charges $6 to set up the job, then 6 cents a sheet. For the small flyers, the print shop saves $1.20. For larger posters, its setup fee is high enough that the copy shop still wins.

If a parent asks about just the flyers, call `jobs.winner(0)`. If you're updating the entire price comparison as the quantity changes, call `jobs.winners()`.

```ts
import { compileScore } from '@twigjs/decision'

type Quote = { setup: number, perCopy: number }
const flyers = [{ setup: 0, perCopy: 18 }, { setup: 600, perCopy: 6 }]
const posters = [{ setup: 0, perCopy: 30 }, { setup: 1800, perCopy: 10 }]
const jobs = compileScore(
  (q: Quote, copies: number) => q.setup + q.perCopy * copies,
  [flyers, posters], 60, { domain: [1, 500] }
)

const at60 = jobs.winners()          // [1, 0]
const screen = new Int32Array(2)
jobs.setRate(90)
jobs.winners(screen)                // [1, 0]
jobs.setRate(91)
jobs.winners(screen)                // [1, 1]
```

At 90 posters either shop charges $27. The copy shop comes first, so the recommendation changes at 91. Both bills still change with each copy. Use the winning index to look up the quote and calculate the price at the new quantity.

`at60` is a snapshot. The next call to `winners(screen)` overwrites the same buffer and returns it. The buffer must be an `Int32Array` with at least one slot per group. Extra slots keep their values. If every group has an event index, TwigJS copies the current winners. Otherwise it resolves each group individually. Even the copy takes time proportional to the number of groups.

## When the shop changes its price

The print shop raises the flyer setup fee to $9.60. At 60 copies the new total is $13.20. The copy shop still charges $10.80.

```ts
jobs.replace(0, [flyers[0], { ...flyers[1], setup: 960 }])
jobs.setRate(60)
jobs.winners(screen)                // [0, 0]
console.log(jobs.explain(0).above)  // { rate: 81, winner: 1 }
```

Only the flyer quotes changed. TwigJS drops that group's old boundaries and keeps the poster calculation. Always pass a fresh array with new records for the changed offers. Mutating an existing record can leave the old answer in the cache.

Try [the print shop example](../examples/print-shops.ts) to see how a replacement works with an event index.

## What auto mode watches

By default, TwigJS starts with your function. It remembers the last requested quantity for each recognized group. Reading the same quantity repeatedly won't push the group toward compilation. On the sixth miss it tries to find every quantity where the choice changes. Set `promoteAfter` to adjust the initial threshold, or call `explain(i)` or `intervals(i)` to request the intervals immediately.

If you replace a group again in fewer than twice its current threshold of rate changes, TwigJS doubles the threshold for that group. It stops at four times the initial setting or 254, whichever is smaller. A longer interval between replacements resets the threshold. This trades extra calls to your original function for fewer discarded interval tables.

When you read at least 75% of the groups for several consecutive updates, TwigJS considers indexing all the points where a winner changes. At least half the groups must have compiled. The domain span must be at most 65,536, and the total number of crossings must be at most four times the group count.

With the index, a step from 90 to 91 only updates the groups whose winner changes there. Eight consecutive updates with less than 75% coverage switch the index off. Frequent edits or costly jumps can also switch it off. In that case the planner waits for 32 quiet updates before it starts counting dense reads again. Each group's intervals survive the switch.

## What to look for in your app

Run `node examples/activity.ts` after building. The [example](../examples/activity.ts) switches from a table of 80 products to one detail page. Watch `mode` change as the number of visible products falls.

| Signal in `jobs.stats()` | A useful next experiment |
| --- | --- |
| `built` keeps climbing while `retained` stays low | Check how often your app sends replacements. If quotes expire quickly, try a higher `promoteAfter`. |
| `switches` grows every few updates | Replay the session with `strategy: 'pages'` and then `'events'`. Pages do the lookup when you read. Events do work as the input changes, including when nobody reads. |
| `referenceCalls` is high | Look at `recognized` and `declined` before tuning anything. [Check why a range is missing](recognition.md). |

Time the original function too. Replay the same edits and reads, starting the clock before you build the controller. For a one-off order of 60 flyers, a plain comparison is probably all you need.
