# Is a $1 fee change enough to cancel a trade?

For the first 70 moves in our Treasury replay, a $30 fee and a $31 fee give exactly the same holdings. Then they disagree. At $30 the rule switches hedges for the move ending July 14. At $31 it sits tight.

After [setup](../README.md#quick-start), run `node examples/rebalance.mjs`. The [script](../examples/rebalance.mjs) reads the [2025 Treasury observations](../examples/data/treasury.md) from disk. All transactions and positions are simulated.

## 1. Start with two days of history

Each row gives the target number of lots per instrument and the signed loss we would have seen each day before trading fees. Negative losses are gains. Use whole units throughout.

```ts
import { compileRebalance } from '@twigjs/decision/quant'

const rows = [
  { name: 'Open',  lots: [0], losses: [9, 9, -6, 7] },
  { name: 'Hedge', lots: [1], losses: [0, 0,  0, 0] }
]
const plan = compileRebalance(rows, 2, [0, 10])
const replay = plan.explain(3)
console.log(replay.trades.map(t => t.row)) // [1, 1]
console.log(replay.feesPaid, replay.totalLoss) // 6, 6
console.log(replay.lo, replay.hi) // 0, 8
```

The first two days provide history. On day 3, replaying either past move would cost $9 open or $3 to buy the hedge. We buy it. Only then do we see that staying open would have earned $6.

On day 4 the hedge is already on the book. Keeping it costs nothing. Selling it costs $3. In the two prior scenarios, selling would cost $12 or earn $3. The worst [regret](quant.md) from keeping the hedge is $3. Selling risks $12 of regret. We keep it, then pay $3 to close at the end.

Fees from $0 through $8 produce the same sequence. At $9 the first decision ties and the first row wins.

## 2. Track what actually changes hands

The Treasury example offers [nine hedges](quant.md#nine-hedges-and-a-year-of-rates). Each day we score all nine against the previous 60 moves. A trade from two short-end lots and no long-end lots to one long-end lot changes **three lots**. At $25 per lot that costs $75.

The charge is one-way. The [fresh daily book](quant.md#what-held-up-the-next-day) uses a round-trip fee instead. Here every rule starts flat, carries inventory and pays once more to close. The daily choice minimizes the worst gap to the cheapest alternative from the same inventory. It ignores future trades, including the final close.

| Rule, 188 moves | Lots traded | Fees | Total loss including close | Worst daily loss |
| --- | ---: | ---: | ---: | ---: |
| Leave open | 0 | $0 | −$3,960 | $2,560 |
| Hold half cover | 4 | $100 | −$1,880 | $1,280 |
| Hold full cover | 8 | $200 | $200 | $100 |
| Rebalance | 12 | $300 | −$840 | $2,080 |

The separate closing trade counts toward total loss. The daily column includes only trades made before that move. Fixed half cover had a better total and a smaller worst day than rebalancing.

## 3. Find the first split

At $25 the entire trading path holds from $7 to $30. For the July 14 move the book held one lot of each maturity. The two closest choices had these worst gaps over the prior 60 moves.

| Fee per lot | Switch to two long-end lots | Stay put |
| --- | ---: | ---: |
| $30 | $1,080 | $1,080 |
| $31 | $1,080 | $1,078 |

At $30 the switch wins by row order. The higher fee changes the cheapest alternative in a past scenario, so even the regret of staying put changes.

There were **19 paths for 1,501 fees**. Why can we skip individual fees? Every fee in a path interval has led to the same holdings so far. For each possible next row, turnover is therefore fixed on that interval. Its cost in each past scenario is a straight line in the fee. Intersect the [rolling decision ranges](quant-math.md#when-can-we-reuse-yesterdays-schedule) with the path interval. Each resulting piece has the same next row. Repeat after each move. Two histories that later return to the same holdings can still have different bills, so we keep them separate.

## 4. Check timing assumptions

The fourth argument, `lag`, skips recent observations. At index `t`, a lookback of 60 with lag 0 uses observations `t - 60` through `t - 1`. Lag 1 uses `t - 61` through `t - 2`.

For the same 187 moves ending April 2 through December 31, both runs started flat. With the previous move available, the rule gained $120 after fees. With one extra move withheld it lost $560. Both paid $300.

The Treasury publishes par yields. Actual trades would need executable quotes. The assumed exposures ignore carry and nonlinear pricing. The example has no market impact or fill model. A single historical replay establishes no trading edge. For a broader treatment of turnover costs, see [Boyd et al.](https://web.stanford.edu/~boyd/papers/cvx_portfolio.html).

## Can two identical windows lead to different trades?

Yes. The first trade changes your starting inventory. With a fixed table of worst pairwise gaps, each move strictly lowers the rank of the holding, including the tie rule. A menu of `n` positions can require exactly `n − 1` changes. [See the example and what changes when new prices arrive](convergence.md).

## API details

- `intervals()` returns inclusive fee ranges. Each gives the loss before fees and total lots traded including the final close. Multiply `turnover` by the fee and add `marketLoss` to get total loss.
- `explain(fee)` adds the ledger. `trades` contains one entry per decision including holds. Both `time` and `row` are zero-based. `feesPaid` on the result includes `closingFee`.
- Use nonnegative signed 32-bit integer fees and aligned arrays of safe integers. Absolute daily loss plus the maximum turnover charge must fit within 2^49, counting at least one fee unit for this bound. Unsafe cumulative totals throw.
- For n rows, w past moves and k instruments, the limits are 2 million each for n³w, n(n+1)k, input loss cells and path prefixes created across all days. Many distinct histories can make this expensive.

[Check every fee and day](../test/rebalance.mjs) · [All guides](README.md)
