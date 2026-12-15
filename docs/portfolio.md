# Is a rebalance worth the fee?

A $100,000 account holds seven $10,000 lots of stocks, two of bonds and one of cash. The mandate allows at most two lots of cash. Our goal is to minimize the largest dollar loss in either of two hypothetical stress scenarios, including the cost of trading.

After [setup](../README.md#quick-start), run `node examples/allocation.ts`. The [example](../examples/allocation.ts) checks all 51 fees by trying every permitted allocation.

## 1. Enter losses per lot

In the first scenario stocks lose $30 per lot and bonds gain $7. In the second, stocks gain $15 and bonds lose $20. Use the same scenario order in each row.

```ts
import { compilePortfolio } from '@twigjs/decision/quant'

const assets = [
  { name: 'Stocks', current: 7, losses: [30, -15] },
  { name: 'Bonds', current: 2, losses: [-7, 20] },
  { name: 'Cash', current: 1, losses: [0, 0], max: 2 }
]
const plan = compilePortfolio(assets, [0, 50])
```

Each move sells one lot and buys another. Quote a single fee covering both sides. We charge it to the result and keep the account fully allocated. For this example the fees come from outside the invested balance.

## 2. Find the switch points

```ts
console.log(plan.allocation(29)) // [3, 5, 2]
console.log(plan.allocation(30)) // [4, 5, 1]
console.log(plan.allocation(37)) // [7, 2, 1]
```

`plan.intervals()` gives the full schedule. Each row below uses the original holdings as its starting point.

| Fee per move | Stocks | Bonds | Cash | Lots moved | Worst loss before fees |
| ---: | ---: | ---: | ---: | ---: | ---: |
| $0–29 | 3 | 5 | 2 | 4 | $55 |
| $30–36 | 4 | 5 | 1 | 3 | $85 |
| $37–50 | 7 | 2 | 1 | 0 | $196 |

At $30 a move, `55 + 4 × 30` and `85 + 3 × 30` both give $175. The smaller trade wins. At $37, staying put ties the smaller trade and wins. If both loss and turnover tie, TwigJS picks the lexicographically smallest lot counts in asset order.

Try `plan.explain(30)`. The first scenario costs `4 × 30 − 5 × 7 = 85` dollars before the $90 fee. The second costs $40 before fees. Adding each asset's individual worst loss would give $220 before fees, even though no scenario in the table has that outcome.

## 3. Limit turnover

```ts
const limited = compilePortfolio(assets, [0, 50], { maxTurnover: 3 })
console.log(limited.allocation(0)) // [4, 5, 1]
```

The four-lot trade is now off the table even when trading is free. You can also set `min` and `max` lots on each asset. If no allocation meets the limits, `allocation` and `explain` return `null` and `intervals` returns an empty list.

## Try 248 historical moves

Run `node --test test/portfolio.mjs`. The [test](../test/portfolio.mjs) uses the [2025 Treasury data](../examples/data/treasury.md) with **assumed** losses per basis point of $2 per short-maturity lot and $9 per long-maturity lot. Cash has no modeled loss. We cap the short position at five lots and cash at two.

Starting from `[2, 7, 1]`, the optimizer moves to `[5, 3, 2]` through $115 per move. From $116 through $125 it moves just one long-maturity lot into cash. At $126 it stays put. Scanning fees in $50 steps would miss that middle choice.

The test checks every whole-dollar fee through $500. This is an in-sample stress calculation. It ignores carry and convexity. Yield changes alone don't provide realized bond returns.

## How much work does the search do?

For each partial allocation, let the remaining lots all go to the cheapest available asset in each scenario, ignoring its capacity. The largest of those optimistic losses is a lower bound. The minimum moves must cover both required sales and required purchases. If an earlier allocation beats or ties that bound at the lowest fee and uses no more moves, it stays ahead across the whole range. We can skip that branch.

Among complete allocations with the same turnover, only the lowest worst loss can win. TwigJS passes these candidates to the same interval builder used for [print quotes](../README.md). `plan.stats()` reports search nodes visited, complete portfolios scored, branches skipped by the bound and turnover classes retained.

The search can still grow exponentially. Use 1–64 assets, 1–10,000 total lots and 1–4,096 scenarios. Counts and bounds must be whole numbers from 0 to 10,000. Fees are nonnegative signed 32-bit integers. For integer arithmetic we require `total lots × (largest absolute loss per lot + max(1, highest fee)) ≤ 2^49`. The search throws after a million nodes or 20 million node-scenario pairs. A failed search never returns a partial answer.

For background see [Young’s minimax portfolio rule](https://doi.org/10.1287/mnsc.44.5.673) and [MOSEK on trading costs](https://docs.mosek.com/portfolio-cookbook/transaction.html). This model has no expected-return constraint. For the gap to the best choice in hindsight, see the [regret guide](quant.md).

[All guides](README.md) · [Source](../src/portfolio.ts)
