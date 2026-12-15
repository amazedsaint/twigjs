# What would make you change the hedge?

Your supplier wants €100,000 in a month. The budget is in dollars. You can lock in today's rate for half the invoice, cover all of it or wait. How much would you pay to lock in the rate?

To keep the arithmetic small, assume the euro can rise three cents or fall two cents. Leave the invoice open and you could be $3,000 over budget or $2,000 under. The bank charges a fee for each €50,000 you lock. Ignore interest and assume the forward rate equals the budget rate before fees.

## Try the invoice

Use Node 22.18+ or 24. From the [TwigJS checkout](../README.md#run-the-example) run

```sh
npm ci
npm run build
node examples/fx-invoice.ts
npm run cases -- quant
```

Here's the calculation in TypeScript. A negative loss means you came in under budget.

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

At a fee of $100 per block, look down each column for the cheapest choice. That's the deal you'd have taken if you'd known the exchange rate in advance.

| Choice | Euro rises | Euro falls | Largest gap to the cheapest choice |
| --- | ---: | ---: | ---: |
| Leave open | $3,000 | −$2,000 | $2,800 |
| Lock half | $1,600 | −$900 | $1,400 |
| Lock all | $200 | $200 | $2,200 |

The largest gap is called **maximum regret**. Locking half minimizes it. If your only goal is to limit the largest dollar overrun, locking all wins instead. Decide which question you're asking before choosing a method.

At a fee of $666 the open invoice is at worst $1,668 behind the best choice. Covering half is at worst $1,666 behind. At $667 those numbers swap order. We checked [every integer fee](../examples/fx-invoice.ts).

## Why the trade can disappear and come back

In [the fee example](../examples/hedge-fees.ts), holding costs nothing. Reducing costs one fee. Exiting costs three. The illustrative losses before fees are $0 and $0 for holding, −$10 and $3 for reducing, and $20 and −$8 for exiting.

| Fee | Regret of holding | Regret of reducing | Regret of exiting | Choice |
| ---: | ---: | ---: | ---: | --- |
| $0 | $10 | $11 | $30 | Hold |
| $2 | $8 | $7 | $34 | Reduce |
| $4 | $6 | $7 | $38 | Hold |

Exit never wins the overall decision. Removing it would still change the answer. At a $2 fee, exit is best in the second scenario. It sets the benchmark for everyone else.

At $2 the winning margin is just $1. Let each loss vary independently by a dollar. `checkRegretBox` produces an explicit set of prices where holding wins. [How the box check works](quant-math.md#what-if-the-quotes-are-wrong)

## Nine hedges and a year of rates

Run `npm run play` and open [the Treasury example](http://127.0.0.1:8080/examples/playground/quant.html). Start at $25, then move from $40 to $41. Watch which historical day makes the selected hedge look worst.

Our [data](../examples/data/treasury.md) are the 249 U.S. Treasury par yield observations published for 2025. A move is the change between adjacent observations in the two-year and ten-year rates. One basis point is 0.01 percentage point.

We invented the exposures. A one-basis-point increase costs the book $80 at two years and $120 at ten years. Each two-year hedge lot removes $40 of sensitivity, each ten-year lot $60. Use zero to two of each. Each lot incurs the same all-in dollar fee. We break ties by trying fewer two-year lots first, then fewer ten-year lots.

| Fee per lot | Two-year lots | Ten-year lots |
| ---: | ---: | ---: |
| $0–40 | 0 | 2 |
| $41–269 | 1 | 0 |
| $270–343 | 0 | 1 |
| $344–1,500 | 0 | 0 |

At $25 the worst gap occurs on August 1. Two-year yields fell 25 basis points. Ten-year yields fell 14. The open book gains $3,680. Hedging the ten-year exposure leaves a gain of $2,000 less $50 of fees. **The $1,730 regret is a missed gain.** Both choices made money in this model.

[The program](../examples/treasury-hedge.mjs) builds the schedule from nine corners of the observed point cloud. It checks the proof against all 248 moves, then prices every hedge at all 1,501 fees directly. The corners work because the difference in loss between two positions is linear in the rate changes. [A butterfly spread](../examples/option-stress.ts) shows how throwing away a middle price can reverse the decision for an option.

## Put a dollar limit on the loss

The risk desk might say that no hedge may lose more than $1,000 on any of those days, including fees. [Run the cap example](../examples/risk-cap.mjs) with `node examples/risk-cap.mjs`. It screens every hedge first and only compares the survivors.

| Fee per lot | Choice under a $1,000 historical loss cap |
| ---: | --- |
| $0–66 | One two-year lot and two ten-year lots |
| $67–250 | Two lots of each maturity |
| $251–1,500 | No eligible choice |

At $251 even the fully hedged position costs $1,004 in fees. The caller gets `null`. A limit fitted to past shocks gives no guarantee on tomorrow's move.

## What held up the next day?

The first table uses the whole year's data. For a separate [rolling replay](../examples/rolling-hedge.mjs) we took the prior 60 moves, made a decision and revealed the next move. Repeat for 188 decisions. Each starts with a fresh one-day exposure. We charge $25 per lot including the unwind. There is no carried inventory.

| Rule | Worst regret | Worst loss | Sum of modeled losses, fees included | Fees paid |
| --- | ---: | ---: | ---: | ---: |
| Leave open | $2,460 | $2,560 | −$3,960 | $0 |
| Always hedge half of each exposure | **$1,890** | $1,330 | $7,420 | $9,400 |
| Fully hedge | $3,780 | **$100** | $18,800 | $18,800 |
| Minimize the average of the worst 3 losses in 60 | $3,780 | **$100** | $18,800 | $18,800 |
| Minimize regret on the previous 60 moves | $2,005 | $2,105 | $5,935 | $7,775 |

The fixed half hedge beat the rolling rule on worst regret by $115. The rolling rule spent $1,625 less on fees. On four dates the next gap exceeded the worst gap in the training window. The best fixed choice picked *after* seeing all 188 moves had $1,730 worst regret. That last figure is a hindsight comparison.

These are overlapping windows from one year. We haven't priced real bonds or modeled carry, nonlinear price changes, margin requirements or market depth. The example measures sensitivity to the assumed exposures. It doesn't establish a source of trading profit.

[Replay output](../results/v0.5/rolling.json) · [API](api.md#quant) · [Mathematics and checks](quant-math.md) · [Runtime costs](../BENCHMARKS.md#hedging-a-rate-move)
