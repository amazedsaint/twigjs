# Which function should I use?

| What you already have | Use | Example |
| --- | --- | --- |
| A loop that returns the index of the best option | `compile` | [Walk or wait for the bus](../examples/walk-or-bus.ts) |
| A function that prices one option at a time | `compileScore` | [After-school care](../examples/after-school.ts) |
| A score that depends on several inputs at once | `compileVector` | [Train fares and airport parking](../examples/airport.ts) |

Keep the returned handle as the user edits a form or a new measurement comes in. A winner is the zero-based index of a row in your array. If the screen also shows a bill or an arrival time, calculate that value using the current inputs. A bus can stay the fastest way home even after the wait goes up by a minute.

## One changing number

Suppose you're building a calendar for parents who can pay for after-school care by the day or by the month.

```ts
import { compileScore } from '@twigjs/decision'

type Plan = { monthly: number; daily: number }
const plans = [{ monthly: 0, daily: 22 }, { monthly: 264, daily: 0 }]
const price = (plan: Plan, days: number) => plan.monthly + plan.daily * days
const care = compileScore(price, [plans], 13, { domain: [0, 20] })

console.log(care.explain(0))
// { winner: 1, rate: 13, lo: 13, hi: 20, below: { rate: 12, winner: 0 }, above: null }
```

**Why the extra brackets around `plans`?** A group is one list of competing offers. If a school offers separate prices for two campuses, pass `[northPlans, southPlans]`. Both campuses will use the number of days selected on the calendar. `winner(0)` picks a plan at the north campus. `winner(1)` picks one at the south campus.

The one-input API calls the number that changes the **rate**. Here it means days. In the [GPU scheduler](../examples/gpu-batch.ts) it means images in a batch. A different batch size calls for `setRate`. A new queue estimate changes a worker’s score, so use `replace`. The domain sets the smallest and largest day counts the calendar accepts, including both endpoints.

```ts
care.setRate(12)
const chosen = care.winner(0)           // 0, the daily plan wins a tie
console.log(price(plans[chosen], 12))   // 264

const nextTerm = [plans[0], { monthly: 300, daily: 0 }]
care.replace(0, nextTerm)
console.log(care.explain(0).above)      // { rate: 14, winner: 1 }
```

Use `compile(selector, groups, rate, options?)` when your function already chooses an index from a whole group. With `compileScore(score, groups, rate, options?)`, your function scores one row. The latter defaults to the lowest score. For a score where larger is better, pass `kind: 'max'`. The first row wins an exact tie under these scoring rules. A selector with a different tie rule runs as written.

| Method | What it does |
| --- | --- |
| `setRate(x)` | Set the number shared by every group. An invalid value throws before the rate changes. |
| `winner(i)` | Return the winning row index in group i. |
| `winners(out?)` | Return the indices for all groups in order. Supply an `Int32Array` to reuse a buffer. |
| `explain(i)` | Give the winning range, inclusive, and the choices just outside it. This can build the interval table immediately. |
| `replace(i, rows)` | Give group i a fresh, nonempty list. It can have a different number of offers. |
| `stats()` | Show the current mode and counters, including how many times the original function ran. |

If `hi` is 20 and `above` is null, the offer wins through the last day you allowed. TwigJS makes no claim about day 21. If both `lo` and `hi` are null, it couldn't establish a range or you chose `direct`. See [why a range might be missing](recognition.md).

### Options

`domain` defaults to `[0,4096]`. Its endpoints must be integers between −1 billion and 1 billion, at most one million apart. `promoteAfter` is an integer from 1 to 254 and defaults to 6. The [planner guide](planner.md) explains what counts as a miss and how the threshold adapts.

| `strategy` | When to try it |
| --- | --- |
| `auto` | The default. Let the runtime observe which groups your users actually visit. |
| `pages` | Prepare all the intervals now, then look up individual groups as needed. |
| `events` | Keep the current choices handy for a screen that shows most rows after each small change. |
| `direct` | Run the original function on every read. Useful for checking results. |

## Several changing numbers

`compileVector(score, rows, inputs, { domain, kind? })` takes **one list** of candidates. In the [airport example](../examples/airport.ts), each trip has a passenger count and a number of parking days. Both matter to the same choice. The [scanner](../examples/edge-inference.ts) does the same thing with two delays measured in milliseconds.

```ts
import { compileVector } from '@twigjs/decision'

type Fare = { flat: number; ticket: number; parking: number }
type Trip = { people: number; days: number }
const fares = [
  { flat: 0, ticket: 20, parking: 0 },
  { flat: 10, ticket: 0, parking: 12 }
]
const trip = compileVector(
  (f: Fare, t: Trip) => f.flat + f.ticket * t.people + f.parking * t.days,
  fares,
  { people: 2, days: 5 },
  { domain: { people: [1, 5], days: [1, 14] } }
)

console.log(trip.explain().counterexample) // { inputs: { people: 3, days: 4 }, winner: 1 }
trip.setInputs({ people: 3, days: 4 })
console.log(trip.winner())                 // 1, drive
```

Supply every named input to `setInputs`. Use 1 to 64 integer coordinates with domain endpoints between −1 billion and 1 billion. With `kind: 'max'` the largest score wins.

`replace(newRows)` prepares coefficients for the new list. `stats()` distinguishes syntax recognition from successful numeric checks and counts cache hits. `explain()` can run additional scans to check the closest change. Read [how to interpret a radius](geometry.md) before using separate ranges together.

## Data contract

Use plain records in dense, nonempty arrays. TwigJS borrows the rows you pass it. If you change a price in place, old results may still be cached. Make a new record, put it in a new array and call `replace` for every group affected.

Keep functions synchronous and pure. The same arguments should always get the same answer. Avoid getters, proxies, custom array methods and changing values captured from the surrounding scope. Use trusted code only. TwigJS can execute your function, and its exceptions reach the caller.

For a score written as a constant $a$ plus a weighted sum of inputs, the SDK checks this bound at **each intermediate step**. The input limits for coordinate $j$ are $L_j$ and $U_j$.

$$|a| + \sum_j |b_j|\max(1, |L_j|, |U_j|) \le 2^{49}$$

That leaves room for exact differences and the one-unit adjustment needed to break ties. A fractional field or an intermediate outside the bound sends the group back to the original function. So does a single-input group with more than 4,096 rows. [The cents example](../examples/exact-money.ts) shows why the SDK leaves rounding to you.
