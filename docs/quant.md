# What would you pay to hedge an invoice?

You owe a supplier €100,000 next month. If the euro rises three cents, you’ll need an extra $3,000. If it falls two cents, you’ll have $2,000 left over. The bank will lock in the budget rate in €50,000 blocks for a fee. Ignore interest.

With hindsight you’d lock everything before a rise and nothing before a fall. **Regret** is how much more you pay than that best deal in each scenario, fees included.

At $100 per block the numbers look like this. Negative costs mean you came in under budget.

| Choice | Euro rises | Euro falls | Worst regret |
| --- | ---: | ---: | ---: |
| Leave open | $3,000 | −$2,000 | $2,800 |
| Lock half | $1,600 | −$900 | **$1,400** |
| Lock all | $200 | $200 | $2,200 |

Locking half leaves you at most $1,400 behind the best deal. If you care about the biggest budget overrun instead, lock it all.

## Try the invoice

After [setup](../README.md#quick-start), run `node examples/fx-invoice.ts`. Each row gives costs before fees. `slope` counts the blocks you pay for.

```ts
import { compileRegret, verifyRegret } from '@twigjs/decision/quant'

const choices = [
  { name: 'Leave open', losses: [3000, -2000], slope: 0 },
  { name: 'Lock half',  losses: [1500, -1000], slope: 1 },
  { name: 'Lock all',   losses: [0, 0], slope: 2 }
]
const plan = compileRegret(choices, [0, 1500])
for (const band of plan.intervals()) {
  console.log(band.lo, band.hi, choices[band.winner].name)
}
// 0 666 Lock half
// 667 1500 Leave open

console.log(verifyRegret(choices, [0, 1500], plan.certificate())) // true
```

At $666 per block the worst gaps are $1,666 for half and $1,668 for open. Raise the fee one dollar and leaving the invoice open wins. [The script](../examples/fx-invoice.ts) checks all 1,501 fees.

## How wrong can the quotes be?

Keep the fee at $100. Suppose each entry in the cost table can be wrong by a different amount. How big can those errors get before you'd reconsider locking half?

```ts
import { regretRadius } from '@twigjs/decision/quant'

const net = choices.map(row => row.losses.map(v => v + 100 * row.slope))
const { winner, radius, counterexample } = regretRadius(net)
console.log(choices[winner].name, radius) // Lock half, 200
if (counterexample) console.log(counterexample.losses)
```

**At ±$200 per entry, half still wins for every combination.** At ±$201 the following costs are possible.

| Choice | Euro rises | Euro falls | Worst regret |
| --- | ---: | ---: | ---: |
| Leave open | $3,201 | −$1,799 | $3,202 |
| Lock half | $1,801 | −$699 | $1,802 |
| Lock all | −$1 | −$1 | **$1,798** |

Full cover now wins by $4. These are independent errors in estimated costs. If only the bank fee changes, use the $667 cutoff instead. [How the error bound works](quant-math.md#the-first-error-that-can-change-the-decision)

## Why the trade can disappear and come back

In [this trading example](../examples/hedge-fees.ts) you hold at $0–1, reduce at $2–3 and hold again at $4–15. Exiting never wins overall, yet it sets the cheapest price in one scenario at $2. Dropping it changes the answer. Even [a dollar of quote uncertainty](quant-math.md#what-if-the-quotes-are-wrong) can flip that decision.

## Nine hedges and a year of rates

Run `npm run cases -- quant` for all fourteen [finance examples](finance.md). Or run `npm run play`, open the [hedge calculator](http://127.0.0.1:8080/examples/playground/quant.html) and move the fee from $40 to $41.

We took the 248 changes between consecutive [2025 Treasury observations](../examples/data/treasury.md). The positions are hypothetical. A one-basis-point rise costs $80 at two years or $120 at ten years. Each hedge lot removes half the corresponding exposure. We allow zero to two lots of each maturity, trying fewer two-year lots first, then fewer ten-year lots.

| Fee per lot | Two-year lots | Ten-year lots |
| ---: | ---: | ---: |
| $0–40 | 0 | 2 |
| $41–269 | 1 | 0 |
| $270–343 | 0 | 1 |
| $344–1,500 | 0 | 0 |

At $25 per lot the worst day for regret was August 1. Yields fell 25 and 14 basis points respectively. The open book gained $3,680. The chosen hedge gained $1,950 after fees. **The $1,730 gap was a missed gain.**

[The script](../examples/treasury-hedge.mjs) uses [nine extreme moves](quant-math.md#why-nine-shocks-can-replace-248) and checks every fee against all 248 moves. This shortcut depends on linear exposures. [An option spread](../examples/option-stress.ts) gives the wrong answer if you discard the middle price.

Once you fix the nine positions, [three dates suffice](support.md) to preserve each hedge's worst regret. A different portfolio may need different dates. To see why a butterfly needs the price at its middle strike, [price the whole spread](expiry.md).

## Put a dollar limit on the loss

[Apply a $1,000 loss cap](../examples/risk-cap.mjs) to every historical move before comparing eligible hedges. Through $66 per lot the choice is one two-year lot and two ten-year lots. At $67–250 it’s two of each. At $251 the fees alone on four lots are $1,004. No hedge qualifies, so you get `null`.

## What held up the next day?

[The replay](../examples/rolling-hedge.mjs) picks a hedge from the previous 60 moves, then reveals the next one. Each of 188 days starts with a fresh position. The $25 fee per lot includes unwinding it.

| Rule | Worst regret | Worst loss | Total loss incl. fees | Fees |
| --- | ---: | ---: | ---: | ---: |
| Leave open | $2,460 | $2,560 | −$3,960 | $0 |
| Always hedge half of each | **$1,890** | $1,330 | $7,420 | $9,400 |
| Fully hedge | $3,780 | **$100** | $18,800 | $18,800 |
| Minimize average of worst 3 losses in 60 | $3,780 | **$100** | $18,800 | $18,800 |
| Minimize worst regret in 60 | $2,005 | $2,105 | $5,935 | $7,775 |

The fixed half hedge had $115 less worst-case regret. The rolling rule saved $1,625 in fees. On four days its gap exceeded the previous window’s maximum. Picking a fixed hedge *after* seeing all 188 moves gives $1,730 worst regret.

To replay the same decisions, run `node examples/rolling-hedge.mjs`. The script builds the first schedule, then replaces one day at a time. It needed **21 builds for 188 windows**. A different date can produce the same worst gap. The script checks each updated proof against all 60 current dates. [How to update a window](api.md#rolling-scenarios)

These windows overlap. One year of yield changes with assumed exposures says little about future returns. The model omits carry and actual bond pricing.

If you carry yesterday's holdings forward, [run the trading replay](rebalance.md). That example charges a one-way fee on each lot that changes hands.

[Replay output](../results/v0.5/rolling.json) · [API](api.md#quant) · [Proof](quant-math.md) · [Runtime costs](../BENCHMARKS.md#rolling-fees)
