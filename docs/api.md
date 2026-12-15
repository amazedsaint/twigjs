# TwigJS API

New here? Start with [walking or taking the bus](README.md) for the terminology. Run `npm ci` and `npm run build` from the checkout before trying the snippets. The TypeScript blocks on this page run in order in one file.

Import from `@twigjs/decision`. The first three calls return an object with its own current input. Keep the handle for as long as you need the comparison. If two downloads can change size independently, give them separate handles. For a table of all answers, `compileDiscrete` takes the input at lookup time.

| Entry point | Function you supply | Result |
| --- | --- | --- |
| `compile(selector, groups, rate, options?)` | `(rows, rate) => index` | `Decision<R>` |
| `compileScore(score, groups, rate, options?)` | `(row, rate) => number` | `Decision<R>` |
| `compileVector(score, rows, inputs, options)` | `(row, inputs) => number` | `VectorDecision<R, P>` |
| [`compileDiscrete(score, rows, domain, options?)`](#small-integer-tables) | `(row, input) => number` or `null` | `DiscreteDecision<R>` |

Use `compile` if you already have a loop or reduction that picks a row. It must return a valid zero-based index. See [the thumbnail worker](../examples/gpu-batch.ts). For the scoring APIs, the lowest score wins by default. Pass `kind: 'max'` to pick the highest score. The first row wins a tie.

`winner` returns an array index, or `null` for a discrete input with no eligible rows. After `replace`, look up that index in the new array. In the [inspection planner](../examples/robot-inspection.ts) the winning index is 2 before and after a booking. The dock moves from 80 m to 120 m.

## One input shared by several lists

In the [download example](../examples/download-mirror.ts), the nearby mirror responds first and the distant mirror transfers more bytes per second. The input we call `rate` is the update size in whole decimal MB. The score is time in milliseconds.

```ts
import { compileScore } from '@twigjs/decision'

type Mirror = { name: string; startup: number; msPerMB: number }
const nearby = { name: 'Nearby', startup: 8, msPerMB: 20 }
const distant = { name: 'Distant', startup: 68, msPerMB: 5 }
const mirrors = [nearby, distant]
const elapsed = (m: Mirror, mb: number) => m.startup + m.msPerMB * mb
const update = compileScore(elapsed, [mirrors], 5, { domain: [1, 64] })

console.log(update.explain(0))
// { winner: 1, rate: 5, lo: 5, hi: 64, below: { rate: 4, winner: 0 }, above: null }
```

`[mirrors]` contains one group. For separate lists of eligible mirrors in two regions, pass `[eastMirrors, westMirrors]`. Both groups use the same download size. `winner(1)` would select a row from the west list.

At 5 MB the distant mirror takes 93 ms and the nearby one takes 108 ms. At 4 MB both take 88 ms. The nearby mirror wins the tie.

### Read or update a decision

| Method | Contract |
| --- | --- |
| `setRate(x)` | Set the input for all groups. An invalid rate throws before changing the input. |
| `winner(i)` | Return the winning index in group `i`. |
| `winners(out?)` | Return all indices in group order. An optional `Int32Array` must have at least one slot per group. The same buffer comes back, with extra slots untouched. |
| `explain(i)` | Return the current index and rate, the inclusive interval `[lo, hi]` and the decisions at the adjacent integers. |
| `intervals(i)` | Return a fresh `Interval[]` snapshot of the whole domain in ascending order, or `null` if unavailable. The input stays where it was. |
| `replace(i, rows)` | Replace one group with a fresh nonempty list. Its length can change. Passing the existing array again does nothing. |
| `stats()` | Return counters and the current execution mode. See [planner diagnostics](planner.md). |

A new file size changes the input. A new throughput measurement changes a row.

```ts
update.setRate(4)
console.log(mirrors[update.winner(0)].name) // Nearby

const revised = [nearby, { ...distant, msPerMB: 10 }]
update.replace(0, revised)
update.setRate(5)
console.log(update.intervals(0))
// [{ winner: 0, lo: 1, hi: 6 }, { winner: 1, lo: 7, hi: 64 }]

const chosen = revised[update.winner(0)]
console.log(chosen.name, elapsed(chosen, 5)) // Nearby, 108
```

When the distant link slows down, its first win moves to 7 MB. Keep the new list for subsequent price or time calculations. A saved `intervals` result still describes the old list.

### Bounds and missing results

`explain` and `intervals` request an interval table immediately. If the table exists, it covers the declared domain with no gaps. A row that never wins won't appear. Copying all intervals takes time proportional to the number of winners, so use `winner` for ordinary reads.

| What you see | Meaning |
| --- | --- |
| `above: null` with a numeric `hi` | The current winner holds through the top of your domain. The SDK says nothing about the next integer outside it. |
| `below: null` with a numeric `lo` | The interval starts at the bottom of your domain. |
| `lo: null, hi: null` | TwigJS has a choice for this input but no interval. `intervals(i)` returns `null` without calling the selector. |

For example, a patch sender can use the current choice even when it has no cutoff to display. [Debug a missing range](recognition.md).

### Options for one input

`domain` defaults to `[0, 4096]`. Its inclusive integer endpoints must lie between −1 billion and 1 billion and be at most one million apart. `promoteAfter` defaults to 6 and accepts integers from 1 through 254.

| `strategy` | Behavior |
| --- | --- |
| `auto` | Default. Start with the original function and build tables for groups that see repeated misses. |
| `pages` | Build eligible tables up front. Look up an interval when a group is read. |
| `events` | Build tables up front and track changes across groups as the input moves. Large jumps can be expensive. |
| `direct` | Call the original function on each read. Useful for comparison tests. |

## Several inputs for one list

A warehouse has two variable waits. East takes a lift once. West crosses an aisle twice. We count the same wait at each crossing. The bypass takes a fixed 65 seconds.

```ts
import { compileVector } from '@twigjs/decision'

type Route = { travel: number; lifts: number; crossings: number }
type Waits = { lift: number; crossing: number }
const routes = [
  { travel: 39, lifts: 1, crossings: 0 }, // East
  { travel: 42, lifts: 0, crossings: 2 }, // West
  { travel: 65, lifts: 0, crossings: 0 }  // Bypass
]
const seconds = (r: Route, w: Waits) =>
  r.travel + r.lifts * w.lift + r.crossings * w.crossing

const pick = compileVector(seconds, routes, { lift: 10, crossing: 6 }, {
  domain: { lift: [0, 40], crossing: [0, 20] }
})

console.log(pick.explain())
// { winner: 0, radius: 1, ranges: { lift: [0, 15], crossing: [4, 20] },
//   counterexample: { inputs: { lift: 12, crossing: 4 }, winner: 1 } }
```

`ranges.lift` holds the crossing wait fixed at 6. `ranges.crossing` holds the lift wait fixed at 10. You can't combine those ranges. At a 12-second lift wait and a 4-second crossing wait, East takes 51 seconds and West takes 50.

`radius: 1` means both waits can move by a second in either direction without changing the result. For unequal tolerances use `stability`.

```ts
const usual = pick.stability({ lift: [8, 11], crossing: [4, 8] })
console.log(usual.stable) // true

const longer = pick.stability({ lift: [8, 12], crossing: [4, 8] })
if (longer.stable === false) {
  console.log(longer.counterexample.inputs) // { lift: 12, crossing: 4 }
}
console.log(pick.winner()) // 0, the check didn't move the live input

pick.setInputs({ lift: 12, crossing: 4 })
console.log(pick.winner()) // 1
```

The [route example](../examples/robot-picking.ts) checks all 861 pairs by adding up the individual legs of each route.

### Vector methods and options

| Method | Contract |
| --- | --- |
| `setInputs(point)` | Supply every named coordinate. Invalid input throws before the current point changes. |
| `winner()` | Return the current row index. A previously checked region may answer the read. |
| `explain()` | Return the winner, single-axis ranges, joint radius and a nearest change when one exists. Can run more than one scan. |
| `stability(box)` | Check whether the current winner holds at every integer point in the box. Return `winner`, `stable` and `counterexample`. |
| `replace(rows)` | Recompute coefficients for the new list and clear the cached radius and the last successful box. |
| `stats()` | Report `recognized`, `optimized` and `reason` along with counts of scans, reuses and replacements (`repairs`). |

`domain` is required. Use 1 to 64 named integer inputs, with inclusive endpoints between −1 billion and 1 billion. A box supplies exactly one pair per coordinate, inside its declared domain. It can exclude the current point. A missing coordinate or reversed pair throws.

`stable: true` allows reuse inside the checked box. TwigJS remembers the last successful box. `stable: false` includes a point inside the box and the actual winner there. Use `explain()` for the *nearest* change. `stable: null` means TwigJS couldn't establish a guarantee. In both the true and null cases the counterexample is null.

A radius of `Infinity` means the winner holds throughout the declared domain. A null radius means bounds are unavailable. Check before serializing an explanation because `JSON.stringify` writes both values as `null`. [How we compute the bounds](geometry.md)

## Small integer tables

Use `compileDiscrete(score, rows, [lo, hi])` when a [rounded cost](discrete.md) can switch back to an earlier winner. Every pair of row and integer input is evaluated up front. Use a pure function that returns a safe integer, or `null` if that row can't serve that input. An invalid score throws. Pass `{ kind: 'max' }` as a fourth argument to maximize. The first row keeps a tie.

| Method or field | What it gives you |
| --- | --- |
| `winner(input)` | Row index or `null` if no row qualifies. An input outside the range or a fractional input throws. |
| `intervals()` | Fresh inclusive ranges in order, including ranges whose `winner` is `null`. |
| `copyTable()` | Independent signed array indexed by `input - lo`, with `-1` for no winner. Uses 8 bits per input for up to 128 rows, 16 bits up to 32,768 and 32 bits after that. |
| `replace(rows)` | Rebuild the whole table with the same score and range. If a build throws, the previous table still works. |
| `evaluations` | Total number of score calls in successful builds, including replacements. |

The domain endpoints must fit in signed 32-bit integers. The range can contain 1 to 1,000,000 inputs, and each build can make up to 2,000,000 score calls. Copies taken before a replacement keep their old contents.

## Quant

Import from `@twigjs/decision/quant`. The root package also exports `compileRegret` and `verifyRegret` so a [robotics application](../examples/robot-regret.mjs) can use the same calculation. [Start with a supplier invoice](quant.md) or see [the derivation](quant-math.md).

### One fee, several scenarios

`compileRegret(rows, [lo, hi])` takes a nonempty list. Each row has a string `name` and a `losses` array in the same scenario order. Its `slope` can be one number for the entire row or an array with one number per scenario. In a given scenario the cost is the supplied loss plus the slope times the input. Negative losses are gains.

The winning row minimizes the largest gap to the cheapest row within each scenario. All rows face the same fee input, including the hindsight comparison. On a tie, the earlier row wins.

| Method | Result |
| --- | --- |
| `winner(x)` | Zero-based row index at this input. Throws outside the integer domain. |
| `winners(inputs, out?)` | Batched reads using `Int32Array`. Supply enough output space. An invalid input can leave earlier output slots written. |
| `intervals()` | Snapshot of all inclusive runs of the same winning index. |
| `explain(x)` | The containing run plus `regret`, an attaining `scenario` and the earliest best row in that scenario (`oracle`). Both indices start at zero. |
| `certificate()` | A schedule split into spans with one worst-gap witness per row. May have more spans than `intervals()`. |
| `replace(rows)` | Snapshot a fresh book and rebuild. Unchanged scalar-slope pairs can reuse the indices of their largest intercept differences. A failed edit leaves the previous plan usable. |

Use `verifyRegret(rows, domain, proof)` to check a full certificate independently. It returns a boolean for a well-formed book. Invalid books throw. The verifier checks the supplied data and tie order. Row names are labels only.

Use signed 32-bit integer domain endpoints and integer coefficients. For each loss `a` and its slope `b`, the sum `abs(a) + max(1, abs(lo), abs(hi)) * abs(b)` must fit within `2^49`. Builds and verification allow up to 2,000,000 action pairs times scenario count. Proof generation allows at most 2,000,000 span/row combinations. These limits apply to `compileRegret`, independent of the small table limits above.

### Two linear factors

`compileHedge(book, shocks, fees)` takes a nonempty array of `{ name, exposure: [u, v], turnover, fixed? }` records and integer shocks `[x, y]`. Cost is `fixed + u*x + v*y + turnover*fee`. Fixed cost defaults to zero. Use safe integers, nonnegative turnover and nonnegative integer fees. The ordinary coefficient limit applies after pricing.

Use `winner` and `intervals` as above. `vertices()` returns the original indices retained by `stressHull(shocks)`. `explain` and `certificate` also refer to the original input indices. To verify without pruning, use `verifyRegret(hedgeRows(book, shocks), fees, plan.certificate())`. A full verification can hit the pair-count limit even when the smaller hull fits. Recompile to change the book.

`compileCappedHedge(book, shocks, fees, maxLoss)` checks the largest dollar loss including fees before comparing the survivors. Here loss is signed, so a gain never violates a positive cap. `eligible(fee)` gives original row indices. `winner(fee)` and the winner in `intervals()` can be `null`. This variant limits the product of the cubed menu size and vertex count to 2,000,000. The integer cap must be within ±2^49.

### Quote uncertainty

`checkRegretBox(winner, bounds)` takes an action index and a rectangular array of independent inclusive `[low, high]` bounds, one per action and scenario, **after** including the fee. Endpoints must be integers within ±2^49. The result has `stable` and `counterexample`. On failure, the latter contains one possible `losses` matrix and its actual `winner`. Supply every scenario. Independent errors can make a previously interior observation decisive.

## Hardware

Import these functions from `@twigjs/decision/hardware`. They perform offline calculations. The caller supplies any measurements.

| Function | Result |
| --- | --- |
| [`compileIcm42688p(options)`](imu.md) | `plan(ageUs)` returns the largest burst that fits or `null`. |
| [`compileMcp2518Fd(config)`](can.md) | `plan(count)` returns a layout and its frame split or `null`. |
| [`compileGb10Depth(samples, percentile?)`](gb10.md) | `plan(wait?)` returns a path and time in ns. `stability(wait, box)` checks a range of waits. |
| [`emitC(intervals, name)`](firmware.md) | A C99/C++ header with an integer function. |

## Data contract

Use dense, nonempty candidate arrays and plain records. TwigJS borrows your rows. Allocate a new object for every changed row and a fresh array for each affected group. In-place edits can leave a stale winner.

Use trusted, synchronous functions with no side effects. A cache hit can skip a call entirely. Avoid getters, proxies, custom array methods and mutable values captured from the surrounding scope. Exceptions from your function reach the caller.

For `compile`, `compileScore` and `compileVector`, given a score with fixed part $a$ and weights $b_j$, we check this bound at every intermediate step. The limits $L_j$ and $U_j$ come from the declared domain.

$$|a| + \sum_j |b_j|\max(1, |L_j|, |U_j|) \le 2^{49}.$$

The bound leaves room for exact differences and the one-unit tie adjustment. If a score reads a fractional field from a row or an intermediate exceeds the bound, TwigJS falls back to your function. A fractional rate or coordinate is an invalid input and throws. The single-input builder also declines groups with more than 65,536 rows. For currency, decide where to round before choosing units. See [dollars and cents](../examples/exact-money.ts).
