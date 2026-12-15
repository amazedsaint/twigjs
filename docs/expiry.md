# Is the commission big enough to change the trade?

Compare cash with a hypothetical [call butterfly](https://www.optionseducation.org/strategies/all-strategies/long-call-butterfly). We’ll buy one call at $90 and another at $110, then sell two at $100. All expire together. The whole spread costs $498 before commissions.

We’re minimizing **worst regret**. At each possible closing price, how much better could we have done with the other choice? Compare the largest gap for each choice. See [the invoice example](quant.md) for the same rule without options.

## 1. Price the trade in cents

After [setup](../README.md#quick-start), run `node examples/expiration.ts`. Each contract in this example covers 100 shares. Count both short contracts when calculating the commission.

```ts
import { compileExpiry, verifyExpiry } from '@twigjs/decision/quant'

const call = (strike: number, contracts: number) =>
  ({ kind: 'call' as const, strike, contracts, multiplier: 100 })

const book = [
  { name: 'Cash', netCost: 0, feeUnits: 0 },
  {
    name: 'Butterfly', netCost: 49_800, feeUnits: 4,
    legs: [call(9000, 1), call(10000, -2), call(11000, 1)]
  }
]
const spots = [8000, 12000] as const
const fees = [0, 200] as const
const plan = compileExpiry(book, spots, fees)
console.log(plan.spots())
console.log(plan.intervals())
console.log(plan.explain(65))
console.log(plan.worstLoss(1, 65))
const verified = verifyExpiry(book, spots, fees, plan.certificate())
if (!verified) throw Error('Invalid expiration schedule')
```

## 2. Read the cutoff

The spread pays $1,000 at a $100 close. It pays nothing at or outside the two outer strikes. If we only checked $80 and $120 we’d always pick cash, missing the entire reason to consider the spread.

| Fee per contract | Worst regret of cash | Worst regret of spread | Choice |
| ---: | ---: | ---: | --- |
| $0.49 | $500.04 | $499.96 | Butterfly |
| $0.50 | $500.00 | $500.00 | Cash wins the tie as row 0 |
| $0.65 | $499.40 | $500.60 | Cash |

At 65¢, `explain(65)` reports cash’s worst gap at a $100 close. The spread would have made $499.40 there. **Cash lost nothing.** For a dollar loss instead, `worstLoss(1, 65)` reports $500.60 on the spread at $80, the first price attaining that loss.

## 3. Check the result

The [script](../examples/expiration.ts) tests all 4,001 closing prices at all 201 fees using the triangular payout directly. TwigJS uses just five prices. `spots()` returns `[8000, 9000, 10000, 11000, 12000]`.

Between consecutive strikes, each position’s expiration loss is a straight line. So is the gap between any two positions at a fixed fee. A line reaches its maximum at an endpoint. Checking both bounds and every interior strike therefore covers the worst gap for every pair. It also covers each position’s largest loss.

The compiler accumulates slope changes at strikes. `verifyExpiry` separately adds up in-the-money calls and puts at the retained prices, then [checks the fee schedule](quant-math.md). Certificate scenario indices refer to `spots()`. A proof checks the resulting decisions for the supplied inputs. It doesn’t authenticate a quote.

## Adapt the example

- Use `shares` for signed stock holdings. Include the stock basis and all option premiums in `netCost`. A net credit is negative. Enter the **whole position** cost once.
- Use `kind: 'put'` for a put. Negative `contracts` means short. Give each leg a positive `multiplier`. Check the contract terms, especially after [corporate actions](https://www.theocc.com/clearance-and-settlement/clearing/equity-options-product-specifications).
- Supply a fixed count of `feeUnits` per position. Every trial fee applies to each unit regardless of spot. Keep all amounts in the same integer currency unit.
- Use nonnegative safe integer prices and strikes. Fees run from zero up to 2,147,483,647 inclusive. The [regret limits](api.md#quant) apply to the retained prices. To change the book, compile again.

This is a bounded [intrinsic value](https://www.optionseducation.org/optionsoverview/options-pricing) calculation for one underlying at one expiration. It assumes frictionless settlement at that price. It leaves out early assignment, financing, margin and execution risk. A short call can keep losing above your upper bound. No probabilities enter the calculation.

[All guides](README.md) · [Examples](../examples/README.md)
