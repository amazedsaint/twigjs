# Can the same market data trigger another trade?

Yes. Yesterday's trade changed the starting position.

Suppose a desk can hold 0, 2 or 3 lots. Trading costs a dollar per lot. In the last two moves, one lot broke even once and gained three dollars once. Those moves keep alternating. Every two-day window gives the desk exactly the same scenarios.

We use the [rebalancing rule](rebalance.md). For each scenario we compare the cost of choosing a position with the cheapest alternative from our current holdings. We pick the smallest worst gap. Negative losses are gains.

| Lots already held | Worst gap if we choose 0 | Choose 2 | Choose 3 | Next holding |
| ---: | ---: | ---: | ---: | ---: |
| 0 | $6 | $2 | $3 | 2 |
| 2 | $10 | $2 | $1 | 3 |
| 3 | $12 | $4 | $0 | 3 |

From flat, buying three lots risks wasting three dollars if the price stays put. Once we own two, buying the last one costs just a dollar. Passing up that lot could leave us two dollars behind on a good day.

```ts
import { compileRebalance } from '@twigjs/decision/quant'

const rows = [0, 2, 3].map(q => ({
  name: String(q), lots: [q],
  losses: [0, -3, 0, -3, 0].map(loss => q * loss)
}))
const book = compileRebalance(rows, 2, [1, 1])
const result = book.explain(1)
console.log(result.trades.map(t => rows[t.row].lots[0])) // [2, 3, 3]
console.log(result.closingLots) // 3
```

## How long can this go on?

**With a fixed table of worst pairwise gaps and a fixed nonnegative fee, at most $n-1$ changes are possible among $n$ positions.** Keep the same menu and break ties by row order. If the initial flat position is outside the menu, count from the first selected row. The final liquidation is a separate accounting step.

Let $M_{ij}$ be the largest pre-fee loss of row $i$ minus row $j$ in the same scenario. Write $d(h,i)$ for the lots traded to get from holding $h$ to $i$. For fee $f$, row $i$ has worst regret

$$
R_h(i)=\max_j\left[M_{ij}+f\big(d(h,i)-d(h,j)\big)\right].
$$

Track one number per position, the regret of staying there, $W(h)=R_h(h)$. If the next choice is $k$, then

$$
W(k)\le R_h(k)\le W(h).
$$

The first inequality follows from $d(h,j)\le d(h,k)+d(k,j)$ for each rival $j$. The second holds because staying put was an available choice. If $W(k)=W(h)$ and we changed rows, the tie rule requires $k<h$.

So every change strictly decreases the pair $(W(h),h)$ in lexicographic order. No row can repeat before we settle. After we stay put once, that same decision holds as long as the inputs to this argument stay fixed.

### Can we reach the bound?

For any $n\ge2$, take $Q=3^{n-2}$ and permit holdings $Q-3^j$ for $j=n-2,\ldots,0$, plus $Q$. Keep the one-dollar fee and the same two moves. For $q\ge h$, worst regret is

$$
\max\{q-h,\;2(Q-q)\}.
$$

A smaller holding than $h$ only worsens the gap on the profitable day. Until one lot remains, the two terms meet at $q=Q-(Q-h)/3$, exactly the next allowed holding. From $Q-1$, buying the last lot costs one dollar and holding risks two. Every step is strict. Starting at zero takes all $n-1$ changes.

## What can a replay reuse?

Two histories with the same holding and fee can share the next decision if their gap tables agree. Their earlier profits can differ. Keep the ledgers separate and still charge every realized loss. A replay may skip repeated decisions **after** it has checked that holding wins and that the table stays fixed. The first trade alone is insufficient.

## What if the market changes?

The same $n-1$ limit still holds if the gaps change but the **order** of holding regrets stays fixed. More generally, rank the pairs $(W_t(h),h)$ at each step from zero to $n-1$. Call the resulting ranks $r_t(h)$. For $T$ decisions starting at a position in the menu,

$$
\#\text{changes}\;\le\;r_1(h_1)+
\sum_{t=1}^{T-1}\max_h\big[r_{t+1}(h)-r_t(h)\big].
$$

Each change spends at least one rank under today's ordering. Between decisions the new ordering can give the selected row back at most the largest rank increase. Add those inequalities and use that the final rank is nonnegative. A row at rank zero must keep winning from that holding while its rank stays zero.

**Stable ranks alone don't let us skip a decision.** Take zero or one lot and a one-dollar fee. At first the last two losses per lot are `[1, -2]`. Then they become `[-2, -2]`. The regrets of holding zero and holding one stay at `[1, 0]`. Yet from flat we first stay put, then buy. The worst regret of buying from flat dropped from two dollars to zero.

With a one-day lookback, alternating gains and losses of three dollars per lot reverse the ranks every day. Starting flat, the rule can trade every day and meet the changing-rank bound exactly. This is a bound on row changes. It predicts neither trading profits nor runtime.

[Run the checks](../test/convergence.mjs) · [Trading example](rebalance.md)
