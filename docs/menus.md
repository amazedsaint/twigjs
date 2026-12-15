# What if a hedge becomes unavailable?

A desk has nine possible positions. We found [three dates](support.md) that reproduce every position’s worst regret for a year. Then the desk ruled out leaving the exposure open.

**Reusing the three dates now gives the wrong trade.** At a $200 fee per lot, two long-end lots look just as good as holding one of each. They win the tie by row order. The full year puts them $40 behind.

| Position | Worst regret with the old dates | Worst regret with all 248 moves |
| --- | ---: | ---: |
| Two ten-year lots | $1,200 | $1,240 |
| One two-year and one ten-year lot | $1,200 | $1,200 |

## 1. Reproduce the problem with two days

A tiny example shows why it happens. Think of Open as a free alternative. All costs are in dollars and fees are zero.

| Action | Monday | Tuesday | Worst regret |
| --- | ---: | ---: | ---: |
| Open | 0 | 0 | 0 |
| A | 7 | 0 | 7 |
| B | 5 | 4 | 5 |

Monday alone explains every entry in the last column. Now remove Open. On Monday, B beats A by $2. On Tuesday, A beats B by $4. Looking only at Monday picks B. Checking both days picks A because its worst gap is just $2.

## 2. Say what can change

```ts
import {
  auditRegretSupport, auditMenuSupport, verifyMenuSupport
} from '@twigjs/decision/quant'

const rows = [
  { name: 'Open', losses: [0, 0], slope: 0 },
  { name: 'A', losses: [7, 0], slope: 0 },
  { name: 'B', losses: [5, 4], slope: 0 }
]
const fees = [0, 0] as const
console.log(auditRegretSupport(rows, fees).scenarios) // [0]
const report = auditMenuSupport(rows, fees)
console.log(report.scenarios, report.lowerBound) // [0, 1], 2
console.log(verifyMenuSupport(rows, fees, report)) // true
```

Use `auditMenuSupport` when the set of **available actions** may shrink. You can drop any combination of rows as long as one remains. Keep every row's original costs and fee slope. If the available scenarios themselves change, run the audit again.

## 3. Check every Treasury menu

After [setup](../README.md#quick-start), run `node examples/treasury-menus.mjs`. The [script](../examples/treasury-menus.mjs) checks 511 nonempty subsets of the nine positions. Each is priced at 1,501 whole-dollar fees from $0 to $1,500.

| Dates used | Menus with any incorrect regret | Menus with any incorrect winner |
| --- | ---: | ---: |
| Three dates for the original menu | 150 | 99 |
| Six dates for every menu | 0 | 0 |

The first shortcut changes the winning position in 21,609 of the 767,011 comparisons. Here's what the stronger guarantee costs.

| Keep these dates in 2025 | What the desk can change |
| --- | --- |
| April 7, April 9 and August 1 | The fee, with all nine positions available |
| Add January 15, April 8 and either February 3 or February 13 | The fee and the available positions |
| [Nine hull vertices](quant-math.md#why-nine-shocks-can-replace-248) | The linear exposures themselves, for worst gaps with spot-independent fees |

Keep all the data for average returns or a historical replay. Even the six dates miss how often moves occurred and in what order.

## Why six is the minimum

Consider one ordered pair of actions A and B. Subtract B's cost from A's in each scenario. The fee adds the same constant to every difference, so the scenarios attaining the largest difference stay the same. If that largest gap is positive anywhere in the fee range, **we must keep at least one maximizing scenario**. Otherwise we get the regret of A wrong when only A and B are available.

This condition is also sufficient. For any menu, A's worst regret is the largest of zero and the gaps to each available rival, each maximized over scenarios. A maximum over pairs and days can be taken in either order. We can check every menu by checking pairs. For this result each row needs one fee slope across all scenarios.

Here are six pairs at zero fees. The notation `(1, 2)` means one two-year lot and two ten-year lots.

| A | B | Maximum cost of A minus B | All dates attaining it |
| --- | --- | ---: | --- |
| (0, 0) | (0, 1) | $840 | April 7 |
| (0, 0) | (1, 0) | $800 | April 9 |
| (0, 2) | (1, 0) | $1,040 | January 15 |
| (1, 0) | (0, 0) | $1,000 | August 1 |
| (1, 0) | (0, 1) | $740 | April 8 |
| (0, 1) | (1, 0) | $400 | February 3 or 13 |

No date occurs in two rows of this table. Any valid subset therefore needs at least six dates. The verifier confirms that six suffice for **all** pairs. There are two equally small solutions.

Choosing dates that intersect all these sets of maxima is an instance of the [hitting set problem](https://doi.org/10.1137/1.9781611977042.17). TwigJS checks the pair condition directly. It doesn't enumerate all menus to construct the proof. We did that separately in the example to test it.

For other datasets the audit tries pairs with the fewest tied dates first. Its `witnesses` give disjoint sets of maxima, hence a lower bound. When `minimum` is false the returned dates still work, but a smaller set may exist. We require a nonempty scenario set even if all actions tie.

The distinction matters even on a tiny input. In the [last test](../test/menu-support.mjs), the greedy search can keep columns 0, 1 and 3. Keeping just 2 and 3 works too. The verifier accepts both answers and rejects a claim that the larger set is minimal.

[Finance guide](finance.md) · [Tests](../test/menu-support.mjs) · [Timings](../BENCHMARKS.md#finance)
