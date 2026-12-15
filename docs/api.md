# TwigJS API

[Set up the checkout](../README.md#quick-start). The TypeScript blocks below run in order in one file. Import the main functions from `@twigjs/decision`.

| If you have… | Call | Your function returns |
| --- | --- | --- |
| A loop that already picks a row | [`compile(selector, groups, rate, options?)`](#one-input-shared-by-several-lists) | `(rows, rate) => index` |
| One score per row | [`compileScore(score, groups, rate, options?)`](#one-input-shared-by-several-lists) | `(row, rate) => number` |
| Several inputs that move together | [`compileVector(score, rows, inputs, options)`](#several-inputs-for-one-list) | `(row, inputs) => number` |
| A small range with jumps or rounding | [`compileDiscrete(score, rows, domain, options?)`](#small-integer-tables) | `(row, input) => number` or `null` |

Scoring functions minimize by default. Use `kind: 'max'` to maximize. Ties go to the first row. A selector supplies its own comparison and must return a valid zero-based index. Use [`discover` or `discoverScore`](recognition.md#reading-the-diagnostics) to check what TwigJS can read.

[Quant](#quant) · [Hardware](#hardware) · [Data contract](#data-contract)

## One input shared by several lists

Which [download mirror](../examples/download-mirror.ts) finishes first? The rate is the file size in MB. Each row gives startup time and transfer time per MB, both in milliseconds.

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

At 4 MB both take 88 ms. Nearby wins the tie. At 5 MB Distant takes 93 ms and Nearby takes 108 ms.

`[mirrors]` is one group. Pass `[eastMirrors, westMirrors]` to compare two lists at the same file size. `winner(1)` then indexes the west list. Use separate decisions for independent file sizes.

### Read or update a decision

| `Decision<R>` | Effect |
| --- | --- |
| `setRate(x)` | Change the input for all groups. Invalid inputs throw and leave the old value intact. |
| `winner(i)` | Return one index in group `i`. |
| `winners(out?)` | Return indices in group order. An optional `Int32Array` needs one slot per group. Extra slots stay untouched. |
| `explain(i)` | Return the winner and rate with the current inclusive range and adjacent decisions. |
| `intervals(i)` | Copy all ranges in ascending order, or return `null`. The rate stays put. |
| `replace(i, rows)` | Replace a group. Its size can change. Reusing the same array does nothing. |
| `stats()` | Show the current mode and [planner counters](planner.md). |

A new file size changes the rate. A slower link changes a row.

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

Distant now wins from 7 MB. Read the index against `revised`. A saved range still describes the old list. Even if the index stays the same, [the row can change](../examples/robot-inspection.ts).

### Bounds and missing results

`explain` and `intervals` request a table immediately. A table covers the whole declared domain. Copying it costs time per interval. Use `winner` for a single read.

| Result | Meaning |
| --- | --- |
| Numeric `hi` and `above: null` | No switch before the domain ends. |
| Numeric `lo` and `below: null` | No switch below this range in the domain. |
| `lo: null, hi: null` | You have a winner but [no proven range](recognition.md). `intervals(i)` returns `null`. |

### Options for one input

`domain` defaults to `[0, 4096]`. Integer endpoints are inclusive, within ±1 billion and at most 1 million apart. `promoteAfter` defaults to 6 and accepts 1–254.

| `strategy` | When it does the work |
| --- | --- |
| `auto` (default) | Start with your function. Build a table after repeated misses. |
| `pages` | Build eligible tables up front. Find the interval on read. |
| `events` | Build up front. Track switches as the rate moves. Large jumps can cost more. |
| `direct` | Call your function on each read. |

## Several inputs for one list

A robot can take a lift or cross a busy aisle twice. A bypass takes 65 seconds. How far can the waits move before the robot should change routes?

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

Each range holds the other input fixed. **Don’t combine the ranges.** At a 12-second lift wait and a 4-second crossing wait, East takes 51 seconds and West takes 50.

`radius: 1` means both waits can move by a second together in either direction. For unequal tolerances, check a box.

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

### Vector methods and options

Supply `domain` with 1–64 named integer inputs. Each inclusive endpoint must lie within ±1 billion. A box needs one ordered pair per coordinate inside the domain. It may exclude the live point.

| `VectorDecision<R, P>` | Effect |
| --- | --- |
| `setInputs(point)` | Set all coordinates. Invalid input throws before anything changes. |
| `winner()` | Read the current index. |
| `explain()` | Return the winner and single-axis ranges, plus the joint radius and a nearest change if known. |
| `stability(box)` | Check every integer point in the box against the current winner without moving the input. |
| `replace(rows)` | Refresh coefficients and clear cached bounds. |
| `stats()` | Report recognition and optimization status, the reason for fallback and counts including `repairs`. |

`stable: true` lets TwigJS reuse the winner in the last successful box. `false` includes a counterexample and its actual winner. `null` means no guarantee. Only `false` supplies a counterexample. Use `explain()` for the nearest change.

An infinite radius covers the domain. A null radius means unknown. `JSON.stringify` writes both as `null`. [Derivation](geometry.md) · [Check all 861 pairs](../examples/robot-picking.ts)

## Small integer tables

`compileDiscrete` calls your score for each row at every input. Return a safe integer or `null` to disqualify the row. Invalid scores throw. Use signed 32-bit endpoints, at most 1,000,000 inputs and at most 2,000,000 calls per build. [Radio example](discrete.md)

| `DiscreteDecision<R>` | Result |
| --- | --- |
| `winner(input)` | Index or `null` if nothing qualifies. Fractional or out-of-domain inputs throw. |
| `intervals()` | Fresh inclusive ranges, including any with no winner. |
| `copyTable()` | Independent signed array indexed by `input - lo`. `-1` means no winner. Uses 8 bits up to 128 rows, 16 up to 32,768 and 32 above that. |
| `replace(rows)` | Rebuild with the same score and domain. Failure preserves the old table. |
| `evaluations` | Score calls across all successful builds. |

## Quant

Import from `@twigjs/decision/quant`. [Pick a finance example](finance.md) by its objective. The root also exports `compileRegret`, `verifyRegret`, `compileExpectedLoss` and `verifyExpectedLoss` for uses such as [robot tuning](../examples/robot-regret.mjs).

### Switching between two alternatives

A positive score favors A. Each integer change is A's reward minus B's. The virtual penalty limits how quickly the score can reverse. [Derivation and limits](history.md) · [Trading protocol](stocks.md)

| Function | What it does |
| --- | --- |
| `compileSwitchHistory(deltas, penalties, lookbacks, options?)` | Score every pair at an exclusive end. Use `scores(end, output?)` for a flat `Float64Array` in lookback-major order. `consensus(end, lookback)` checks every penalty between the smallest and largest supplied and every permitted initial score. `stats()` reports work. `freeze()` stops further index construction. |
| `historyBounds(deltas, penalty)` | Final `low` and `high` scores over all starting scores, plus the prefix `spread`. |
| [`compileSwitchReceipt(deltas, penalty)`](receipts.md) | Run a block and restore its initial score using an index among possible starts. |
| `createSwitchLearner({ fast, slow, depth?, fee?, lag? })` | Read `choices()` before each `observe(delta)`. Choices are pairs of fast then slow actions starting at layer zero, 1 for A and 0 for B. `scores()` and `stats()` return snapshots. |
| `switchCeiling(deltas, left, right, fee)` | Retrospective maximum integer `gain` over all paths restricted to these binary proposals at each date. Returns an attaining `path` and the number of `disagreements`. Starts and ends in B. Never feed its hindsight path into a backtest. |

Use whole numbers. For the learner, `1 ≤ fast < slow ≤ 2^48`, depth 1–8 (default 2), lag 0–16 and fee 0–2^48 (both default 0). Limit each observed magnitude to 2^48. For the ceiling, allow at most two million steps with sum of absolute changes at most 2^48 and nonnegative `fee × (steps+1) ≤ 2^48`. Inputs are aligned by index.

### Weighted outcomes

`compileExpectedLoss(rows, weights, [lo, hi])` minimizes weighted mean loss. A row is `{ name, losses, slope }` with **one integer slope per action**. Use nonnegative integer weights with sum `W` between 1 and 1,000,000,000. Zero-weight outcomes can receive weight. Ties go to the earliest row. [Worked put](expected.md) · [Parcel review](jev.md)

| Call | What it returns |
| --- | --- |
| `winner(fee)` | Nominal winner index at this integer fee. |
| `explain(fee)` | Index, `numerator` and `total` for the winning mean loss, plus the largest safe weight transfer `radius` with costs fixed. If no transfer can flip the choice, the radius is `W`. Otherwise `counterexample` gives weights at the first reversal, the count moved and the actual winner. |
| `intervals(budget?)` | Inclusive ranges. `winner: null` means allowed changes can flip the choice. |
| `certify([a,b], budget?)` | One winner for the entire subrange with a threshold proof, or a counterexample relative to the unperturbed winner at `a`. Its `losses` exclude the fee. |
| `verifyExpectedLoss(rows, weights, [a,b], budget, proof)` | Boolean check against the original input. An invalid table or budget throws. |

The budget `{ moves, error }` defaults both fields to zero. Move up to `moves` units of weight between outcomes, preserving the total, and change each loss cell independently by at most `error` in either direction. Use integers with `0 ≤ moves ≤ W` and `0 ≤ W × error ≤ 2^48`. Slopes stay fixed.

Fees are signed 32-bit integers. Require `rows² × outcomes ≤ 2,000,000` and `W × (abs(loss) + max(1, abs(lo), abs(hi)) × abs(slope)) ≤ 2^48` per cell. [Derivation](expected.md#why-the-certificate-works)

### Finance tools

| Function | Inputs and outputs |
| --- | --- |
| [`compileExpiry(book, spots, fees)`](expiry.md) | Stock and vanilla option positions on one underlying at one expiration. Price the endpoints and interior strikes. Read `spots()`, `intervals()`, `explain(fee)` or `worstLoss(row, fee)`. Check `verifyExpiry(book, spots, fees, plan.certificate())`. |
| [`compilePortfolio(assets, fees, options?)`](portfolio.md) | Integer lots with bounds and optional `maxTurnover`. Read `allocation(fee)`, `explain(fee)`, `intervals()` or `stats()`. An infeasible allocation returns `null`. Exceeding the search limit throws. |
| [`compileRebalance(rows, lookback, fees, lag?)`](rebalance.md) | Dated pre-fee losses and target holdings. `intervals()` partitions the fees by entire trading path. `explain(fee)` gives the ledger including the final close. |
| [`auditMenuSupport(rows, fees)`](menus.md) | Preserve every regret after any deletion of actions. One slope per row. `lowerBound` counts disjoint sets of required maxima, with a minimum of one. Verify against the full input with `verifyMenuSupport(rows, fees, report)`. |
| [`auditRegretSupport(rows, fees)`](support.md) | Select a subset preserving every row’s worst regret. `minimum` requires a necessity witness per retained scenario. Check `verifyRegretSupport(rows, fees, audit)` against the full input. |

Pass inclusive integer pairs for `spots` and `fees`. Use nonnegative fees for trading, portfolio and expiry plans. Each linked guide lists its units and limits.

### One fee, several scenarios

`compileRegret(rows, [lo, hi])` takes a nonempty list of `{ name, losses, slope }`. Keep scenarios in the same order across rows. Use a string name and either one slope per row or one per scenario. Each loss is `losses[s] + slope * fee`. Negative values are gains.

Compare each action with the cheapest action in the same scenario, charging both the fee. Pick the earliest row with the smallest worst gap. [Worked invoice](quant.md)

| Method | Result |
| --- | --- |
| `winner(x)` | Index at an integer input in the domain. Invalid inputs throw. |
| `winners(inputs, out?)` | Batched `Int32Array` reads. Supply enough output space. Failure may leave earlier slots written. |
| `intervals()` | Snapshot of inclusive winning ranges. |
| `explain(x)` | Current range with `regret`, a worst `scenario` and the first cheapest row there (`oracle`). Indices start at zero. |
| `certificate()` | [Proof spans](quant-math.md#what-the-certificate-proves) with one worst gap per row. A range can need several spans. |
| `replace(rows)` | Snapshot new rows and rebuild. Unchanged pairs with scalar slopes can reuse worst scenarios. Failure preserves the old plan. |

`verifyRegret(rows, domain, proof)` returns a boolean. Invalid books throw. Names are labels only.

Use signed 32-bit endpoints and integer coefficients. Require `abs(loss) + max(1, abs(lo), abs(hi)) * abs(slope) ≤ 2^49` for every cell. Builds and verification require `rows² × scenarios ≤ 2,000,000`. Proof generation requires `spans × rows ≤ 2,000,000`.

### Rolling scenarios

`compileRollingRegret(rows, domain)` starts with the same loss table as `compileRegret`, ordered oldest first. Give each action one fixed numeric slope. The initial column count sets the window length.

```ts
import { compileRollingRegret } from '@twigjs/decision/quant'

const live = compileRollingRegret([
  { name: 'Open', losses: [3000, -2000], slope: 0 },
  { name: 'Lock', losses: [0, 0], slope: 2 }
], [0, 1500])

console.log(live.winner(100)) // 1
live.push([-500, 0])          // drops [3000, 0], appends a new day
console.log(live.winner(100)) // 0
```

`push(losses)` replaces the oldest scenario with one **pre-fee** loss per row. Invalid columns throw before eviction. Use the same read methods as `compileRegret`. In explanations and certificates, scenario 0 always refers to the oldest *current* column. Check proofs against the corresponding window. Recompile if the menu or slopes change.

`stats()` counts pushes (`updates`), updates that change any tracked maximum (`peakChanges`), discarded schedules (`invalidations`) and lazy schedule builds (`builds`). `slopeGroups` counts distinct fee slopes. [Worked replay](quant.md#what-held-up-the-next-day) · [Reuse rule](quant-math.md#when-can-we-reuse-yesterdays-schedule)

### Two linear factors

`compileHedge(book, shocks, fees)` takes rows `{ name, exposure: [u, v], turnover, fixed? }` and shocks `[x, y]`. Cost is `fixed + u*x + v*y + turnover*fee`. Fixed cost defaults to zero. Use safe integers and nonnegative turnover and fees. The coefficient bound applies after pricing.

Use `winner` and `intervals` as above. `vertices()` returns the original shock indices kept by `stressHull(shocks)`. `explain` and `certificate` use original indices too. Recompile after edits.

To check all shocks, call `verifyRegret(hedgeRows(book, shocks), fees, plan.certificate())`. The full set can exceed the work limit even if the hull fits.

`compileCappedHedge(book, shocks, fees, maxLoss)` screens signed losses including fees. Only survivors compete. `eligible(fee)` lists original row indices. `winner(fee)` and interval winners can be `null`. Use an integer cap within ±2^49 and `rows³ × vertices ≤ 2,000,000`.

### Quote uncertainty

[`regretRadius(losses)`](quant.md#how-wrong-can-the-quotes-be) takes the signed integer loss matrix **after fees**. It returns the first minimax `winner` and the largest safe integer error per cell (`radius`). `counterexample` supplies a loss matrix and a different winner at the next tick. With one row the radius is `Infinity` and there’s no counterexample. Inputs must lie within ±2^49. A returned counterexample can exceed that input limit.

`checkRegretBox(winner, bounds)` takes a row index and one independent `[low, high]` per action and scenario **after fees**. Use inclusive integers within ±2^49. When `stable` is false, `counterexample` gives a possible `losses` matrix and its actual `winner`. Keep every scenario. [Why interior points matter](quant-math.md#what-if-the-quotes-are-wrong)

## Hardware

Import from `@twigjs/decision/hardware`. Supply measurements yourself. These functions do no device I/O.

| Function | Result |
| --- | --- |
| [`compileIcm42688p(options)`](imu.md) | `plan(ageUs)` returns the largest burst that fits or `null`. |
| [`compileMcp2518Fd(config)`](can.md) | `plan(count)` returns a layout and frame split or `null`. |
| [`compileGb10Depth(samples, percentile?)`](gb10.md) | `plan(wait?)` returns a path and time in ns. `stability(wait, box)` checks waits. |
| [`emitC(intervals, name)`](firmware.md) | A C99/C++ header. |

## Data contract

Use nonempty dense arrays of plain records. TwigJS borrows candidate rows. Replace edited objects and their containing lists. In-place edits can leave stale winners.

Keep functions synchronous and pure. Cached reads may skip calls. Avoid getters and proxies, custom array methods or mutable captured values. Your exceptions propagate.

For `compile`, `compileScore` and `compileVector`, TwigJS checks each intermediate expression with fixed term $a$, weights $b_j$ and domain bounds $L_j,U_j$ against

$$
|a|+\sum_j |b_j|\max(1,|L_j|,|U_j|)\le 2^{49}.
$$

This leaves room for differences and tie adjustments. Fractional row fields used in a score or excessive intermediate values trigger fallback. Fractional inputs throw. The single-input builder declines groups over 65,536 rows. Decide where to [round money](../examples/exact-money.ts) before choosing units.

[All guides](README.md) · [Examples by topic](../examples/README.md)
