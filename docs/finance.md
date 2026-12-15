# Start with the trade

You own a share worth $100. Someone offers you a put for $1.18. Would you buy it?

First decide what matters. A put can reduce the loss in a bad month and still reduce average profit. TwigJS can calculate the effect either way. You supply the scenarios and what each position would cost.

## Try it in five minutes

1. [Build TwigJS](../README.md#quick-start). Run `npm run play` and open the [put calculator](http://127.0.0.1:8080/examples/playground/protect.html). The put costs $1.20. At the starting probabilities it pays $1 on average.
2. Click **Try $1.18 with both changes**. The two checks on the right pass individually. The table below gives one set of changes that makes the put worth buying under the expected-profit rule.
3. Raise the premium by a cent. At $1.19 shares alone win even at the most unfavorable estimates allowed here. A tie goes to shares.
4. Run `node examples/protective-put.ts`. Change the counts in `weights` to reflect a different view of the downside. Update the checks at the end too. [Follow the calculation](expected.md).

## Choose the right calculation

| What are you trying to answer? | Use | Run with `node examples/…` |
| --- | --- | --- |
| Can a rule learn when to switch between two other rules? | [Eight stocks and a frozen baseline](stocks.md) | [stock-learning.mjs](../examples/stock-learning.mjs) |
| How far back do we need to look? | [When old history stops affecting the answer](history.md) | [stock-history.mjs](../examples/stock-history.mjs) |
| Which position has the best average outcome? | [Expected loss with uncertain probabilities](expected.md) | [protective-put.ts](../examples/protective-put.ts) |
| Which hedge leaves me least behind the best deal in hindsight? | [Worst regret](quant.md) | [fx-invoice.ts](../examples/fx-invoice.ts) |
| Does any hedge stay within a loss cap? | [Eligibility before ranking](quant.md#put-a-dollar-limit-on-the-loss) | [risk-cap.mjs](../examples/risk-cap.mjs) |
| Where does a spread's worst regret occur at expiration? | [Calls and puts at one expiry](expiry.md) | [expiration.ts](../examples/expiration.ts) |
| How many lots should move under account limits? | [Smallest worst loss after fees](portfolio.md) | [allocation.ts](../examples/allocation.ts) |
| When does a fee change a sequence of trades? | [Backtest with carried holdings](rebalance.md) | [rebalance.mjs](../examples/rebalance.mjs) |
| What if some trades become unavailable? | [Protect every smaller menu](menus.md) | [treasury-menus.mjs](../examples/treasury-menus.mjs) |
| Which stress days are essential to my report? | [Audit the scenario set](support.md) | [treasury-support.mjs](../examples/treasury-support.mjs) |

Run `npm run cases -- quant` for all fourteen examples. The [API](api.md#quant) uses integer inputs. Keep units consistent within one calculation. Our put uses cents **per share**. The butterfly uses cents **for the whole trade** and charges commission per contract.

## What the Treasury replay taught us

Start with [249 published yield observations](../examples/data/treasury.md) from 2025. Subtract consecutive readings to get 248 paired changes. We used fixed dollar sensitivities to turn each move into a hypothetical loss for each hedge. Negative losses are gains.

**For a risk report**, April 7, April 9 and August 1 preserve every hedge's worst regret at all 1,501 fees. Drop any of those dates and at least one figure is wrong. [See which figure changes](support.md). The proof depends on the nine positions. If any position can become unavailable, [six dates cover all 511 possible menus](menus.md).

**For trading**, keep the dates in order. A 60-move lookback produced 19 paths across the same fee range. At $25 per lot the rolling rule gained $840 after closing. Holding half cover gained $1,880 and had a smaller worst day. On a shortened replay, delaying the data by one observation changed a gain into a loss. [Inspect the trades and fees](rebalance.md).

The positions are fictional. We have yields, with no executable prices or fills. We haven't modeled financing or market impact. Use these scripts to check decision rules. A clean replay establishes no return forecast.

## Check the work

- `npm run check` builds the package, checks TypeScript and runs the tests and examples. The guide snippets run as part of the suite.
- `npm run audit:expected` compares the weighted decisions to independent BigInt arithmetic. `npm run audit:math` also checks the earlier regret and ranking code.
- `npm run bench:finance` and `npm run bench:allocation` time fresh plans and their outputs. [See where a loop wins](../BENCHMARKS.md#finance).
- [Where the math came from](quant-math.md#sources-and-scope) · [Using a forecast from a model](jev.md) · [Beyond finance](applications.md)
