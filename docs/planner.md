# Reading one winner or a whole screen

A catalog might hold 8,000 products while a shopper can see 30. Call `q.winner(i)` for those 30. A different screen, say an export preview, might need the whole catalog. For that, reuse one buffer.

```ts
import { compileScore } from '@twigjs/decision'

type Plan = { setup: number; monthly: number }
const groups = [
  [{ setup: 0, monthly: 20 }, { setup: 90, monthly: 10 }],
  [{ setup: 0, monthly: 30 }, { setup: 50, monthly: 20 }]
]
const q = compileScore((p: Plan, months: number) => p.setup + p.monthly * months, groups, 1)

const out = new Int32Array(groups.length)
q.winners(out)              // [0, 0]
q.setRate(7)
q.winners(out)              // [0, 1]
const snapshot = q.winners()
q.setRate(10)
q.winners(out)              // [1, 1]. The snapshot still holds [0, 1].
```

`winners(out)` returns the supplied array. It fills the first slot for each group in order and leaves any extra slots untouched. It rejects a buffer that is too small or has the wrong element type. With no argument it allocates a fresh array. A full event index lets the runtime copy a vector of current winners. Otherwise it resolves each group using the same rules as a single read. Copying all results still takes time proportional to the number of groups.

## When a plan earns its keep

The default strategy starts by calling your function. After six misses on one group, TwigJS tries to work out where its winner changes. You can adjust the initial threshold with `promoteAfter`. An explicit `explain(i)` requests that work immediately. Calling `replace(i, newGroup)` discards the old boundaries for that group.

Groups that change again within twice their promotion threshold in rate updates get a higher threshold on the next version. It doubles up to four times the initial setting, capped at 254. A longer-lived version resets that group's threshold on replacement. The tradeoff is more calls to the original function while the runtime waits.

When reads cover at least three quarters of the groups for several consecutive rate updates, TwigJS considers a shared index of crossings. At least half the groups must have compiled, the rate span must fit 65,536 steps and the total number of crossings must be at most four times the group count. TwigJS tracks that total as groups change.

The index is useful when most rows are visible and small rate changes leave most winners alone. Eight consecutive sparse updates switch it off. The planner also watches long jumps, crossed boundaries and replacement volume. If those make updates expensive often enough, it drops the index and waits for 32 consecutive quiet updates before it starts counting dense reads toward another promotion. Each group's intervals survive that switch.

## Reading the counters

Use `q.stats()` after replaying an actual session. A large gap between `built` and `retained` means the runtime has discarded many versions. A high `switches` count means the workload changed phases or the planner kept guessing wrong. Both can cost more than they save.

Compare elapsed time against your original function. Include initialization and the same edits in every run. If the workload is predictable, try `pages` or `events` explicitly. A page lookup only checks the result you request. An event index visits the crossed boundaries at every rate change, even when nobody reads the result.
