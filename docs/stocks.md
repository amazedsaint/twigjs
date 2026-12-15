# Can a trading rule learn when to trust another rule?

We tried a fast rule and a slower one on eight stocks. Each chooses between holding a stock and sitting in cash. We let a second pair of rules decide which one to follow, then repeated the experiment one level higher.

**The deeper rules traded too often.** On the later sample the slower base rule changed position 864 times. Its third-level counterpart traded 2,194 times. Annualized growth fell from 11.43% to 8.88%.

## 1. Run the earlier replay

After [setup](../README.md#quick-start), run these commands in the checkout.

```sh
node examples/stock-learning.mjs
npm run bench:stocks
npm run audit:ceiling
```

The first prints a short comparison. The second adds all the fixed penalties and stress runs. The last calculates a ceiling using future information. Keep that one out of any live signal.

## 2. Watch a decision change

A learner receives the advantage of holding A over B. Here A is stock and B is cash. A positive score favors the first alternative. A tie selects the second. [How we score switching histories](history.md)

```ts
import { createSwitchLearner, switchCeiling } from '@twigjs/decision/quant'

const desk = createSwitchLearner({ fast: 2, slow: 6, depth: 2, fee: 2, lag: 0 })
desk.observe(-6)
desk.observe(4)
console.log(desk.choices()) // [1, 0, 0, 0]
desk.observe(-1)
console.log(desk.scores())  // [1, -3, -2, -3]
```

After −6 the fast score sits at −2, the slow one at −6. A gain of four puts only the fast rule into stock. It loses one tick and pays two to enter. Cash breaks even. That three-tick difference is the next layer's input.

Read `choices()` **before** giving the learner the next return. The first pair reacts to the stock. Each further pair tracks the net results of the pair below and follows its chosen child's proposal. We charge a level for changes to its own actual holdings. We never add all the simulated fees of the children to the parent's bill.

## 3. Compare against rules chosen earlier

We used AAPL, AMZN, MSFT, JPM, JNJ, KO, CVX and CAT. The first replay uses an archive that ends in November 2017. The second uses a separate adjusted price panel through December 2025. Each has its own warmup and training period. [Price sources and reconstruction](stock-data.md)

| Rule | 2012–Nov 2017 annualized | 2018–2025 annualized | 2018–2025 maximum drawdown | 2018–2025 trades |
| --- | ---: | ---: | ---: | ---: |
| Buy and hold | 20.33% | 18.10% | 30.57% | 16 |
| Above 200-close moving average | 13.55% | 11.61% | 16.35% | 590 |
| Fixed penalty selected on training data | 16.64% | 10.60% | 22.00% | 496 |
| Fast base | 3.58% | 2.00% | 26.28% | 4,516 |
| Slow base | 10.39% | 11.43% | 19.44% | 864 |
| Layer 1 slow | 6.12% | 8.35% | 20.12% | 1,988 |
| Layer 2 slow | 3.70% | 10.02% | 20.86% | 2,184 |
| Layer 3 slow | 4.12% | 8.88% | 21.51% | 2,194 |
| Wait for full agreement, added afterward | 10.31% | 10.87% | 22.46% | 420 |

Each stock starts with the same dollar amount in its own account. No money moves between accounts. At each close the account holds the stock or cash earning zero. Fractional shares are assumed. Returns compound from unrounded price ratios in the supplied data. We deduct 0.10% of wealth each time the position changes, including entry and final liquidation. Drawdown uses the daily aggregate wealth curve. A trade is a change in one account.

Only the signal uses rounded log returns, in units of 0.0001. We set virtual switching penalties to 100 and 1,000 ticks. They are memory settings. The simulated charge is ten basis points per trade. The learner uses ten ticks for that charge in its internal comparison. For a holding from close $t$ to $t+1$ the rule uses prices only up to close $t-1$. This leaves one session to act. A gap in the archive can make the interval longer.

The fixed rule chooses one penalty from `[25,50,100,200,400,800,1000,1600,3200]` by the sum of log account wealth through the preceding close. Both training periods picked 1,600. Among the fast and slow children alone, both picked slow. We carry learned scores into each evaluation, start the measured accounts flat and use the first available close on or after January 1. No parameters were fitted to individual test stocks.

### Two checks that changed our interpretation

**Costs.** Without fees, layer 2 slow earned 13.08% annualized in the later replay. At 25 basis points it earned 5.42%. With a two-session delay at ten basis points it earned 4.95%. [All sensitivities](../results/v0.8/recent.json)

**Changing the price file.** We compared both feeds over the same 3,281 dates. The median absolute daily return difference was 0.20 basis points, but 31 differences exceeded 100 basis points. Of 26,240 decisions, the slow base disagreed 335 times across feeds and layer 3 slow disagreed 1,057 times. [Overlap check](../results/v0.8/overlap.json)

After seeing the turnover, we tried a rule that keeps its current position unless **all** penalties from 100 to 1,000 and all permitted starting scores agree over the last 252 observations. This rule can keep an action neither child currently recommends. It reduced turnover but lagged the moving average and buy-and-hold. Checking only the two base votes gave 11.17% in the later sample. Both variants are exploratory. They need fresh data.

## When to stop

If both children choose cash on a date, every selector above them has to choose cash too. This holds at every layer with the same execution delay. The set of dates on which a deeper pair can disagree can only shrink.

For a more demanding test, let a hypothetical selector see **all future prices** and choose whichever of the two offered positions it wants at each step. It must still pay for its own switches. How much could it possibly make?

```ts
const best = switchCeiling([5, -8, 4], [1, 0, 0], [1, 1, 0], 1)
console.log(best.gain, [...best.path]) // 3, [1, 0, 0]
```

This is a retrospective bound. Both rules force stock on day one. The best path earns five, pays one to enter and one to leave. Both rules force cash on day three, so even perfect hindsight can't capture the final gain of four.

Let $S,C$ be the best net gains so far ending in stock and cash. Start at $(-\infty,0)$. For today's gain $d$ and trading cost $c$, update simultaneously.

$$
S'=d+\max(S,C-c),\qquad C'=\max(C,S-c).
$$

Set the value of any position offered by neither child to $-\infty$. Finish at $\max(C,S-c)$. Any feasible path into a state came from one of these two predecessor states. Keeping the better predecessor is exact by induction, and tracing the stored choices gives a path attaining the bound. Since deeper layers can only remove feasible positions, their ceilings cannot increase.

| Starting pair | Disagreements in 2018–2025 | Hindsight ceiling, annualized |
| --- | ---: | ---: |
| Base | 6,143 | 93.16% |
| Layer 1 | 2,450 | 36.28% |
| Layer 2 | 1,018 | 19.67% |
| Layer 3 | 420 | 13.50% |
| Layer 4 | 175 | 10.61% |
| Layer 5 | 87 | 9.72% |
| Layer 6 | 23 | 8.90% |
| Layer 7 | 0 | 8.67% |

From layer 3 onward, even this advantage can't match the 18.10% buy-and-hold result. In the earlier sample that happens at layer 2. At layer 7 in the later sample both children agree on every date. Further selection cannot change a single holding. New signals or the ability to keep an alternative position change the problem.

The ceiling script rounds log returns up and log charges down at a scale of one billion. This favors the hypothetical selector. It sums independently optimized final wealth across the eight accounts before annualizing. The theorem concerns the supplied actions and integer costs. It doesn't bound a new strategy allowed to propose different actions. [Earlier ceilings](../results/v0.8/ceiling.json) · [Later ceilings](../results/v0.8/ceiling-recent.json) · [Exhaustive test](../test/ceiling.mjs)

## Reproduce the later study

Rebuild `recent.csv` from the [external snapshot](stock-data.md#rebuild-the-later-panel). We only distribute aggregate results from that panel.

```sh
node bench/stocks.mjs recent.csv 2018-01-01
node bench/ceiling.mjs recent.csv 2018-01-01
node bench/stock-overlap.mjs examples/data/stocks.csv recent.csv
```

These are historical simulations on companies we know survived. Adjustments can be revised. We assume execution at a closing price proxy and omit taxes, spread variation and market impact. The different rules spend different amounts of time in cash. The results can't establish predictive skill. See [switching portfolios](https://arxiv.org/abs/1301.7413) for a different approach to competing strategies and [Bailey et al.](https://www.davidhbailey.com/dhbpapers/backtest-prob.pdf) on backtest selection.

[Earlier run](../results/v0.8/stocks.json) · [Later run](../results/v0.8/recent.json) · [Actual accounting](../examples/data/stock-lab.mjs) · [Query timings](../BENCHMARKS.md#switching-histories)
