# How wrong could the probabilities be?

You own a share bought for $100. A [protective put](https://www.optionseducation.org/strategies/all-strategies/protective-put-married-put) gives you the right to sell it for $100. Would you pay $1.20 for that right?

Here we'll compare **expected profit at expiration**. If your goal is to limit the largest possible loss, this is the wrong question. See [the loss cap](quant.md) instead.

## 1. Price both positions

[Build once](../README.md#quick-start) and run `node examples/protective-put.ts`. Or run `npm run play` and open [the calculator](http://127.0.0.1:8080/examples/playground/protect.html).

Suppose the possible closing prices and probabilities are as follows. All numbers are hypothetical. We ignore financing and early exercise.

| Close | Chance | Profit on shares | Profit with put at $1.20 |
| ---: | ---: | ---: | ---: |
| $90 | 10% | −$10 | −$1.20 |
| $100 | 60% | $0 | −$1.20 |
| $110 | 30% | $10 | $8.80 |
| Average | | **$2** | $1.80 |

The put pays $10 in the first case and zero otherwise. Its expected payout is $1. At a premium of $1.20, shares alone lead by 20¢.

Give TwigJS **losses** in cents before the premium. A gain has a minus sign. The second row pays the premium once, so its slope is 1.

```ts
import { compileExpectedLoss, verifyExpectedLoss } from '@twigjs/decision/quant'

const rows = [
  { name: 'Shares', losses: [1000, 0, -1000], slope: 0 },
  { name: 'Shares + put', losses: [0, 0, -1000], slope: 1 }
]
const weights = [1000, 6000, 3000]
const plan = compileExpectedLoss(rows, weights, [0, 200])
const at120 = plan.explain(120)
console.log(rows[at120.winner].name, at120.numerator / at120.total) // Shares, -200
console.log(at120.radius, at120.counterexample?.moves) // 200, 201
```

Each of the 10,000 units is 0.01 percentage point. Move 200 units from the middle to the first outcome. Now there's a 12% chance of a $10 payout. At $1.20, the two positions tie. The first row wins. **One more unit** tips the decision. This radius holds the payoff estimates fixed.

## 2. Change two assumptions together

Allow 150 units to move between outcomes. Also let each estimated loss be wrong by up to 2¢ independently. This is a conservative model for position-specific costs. If two errors must be identical, giving them opposite signs overstates the risk of a reversal.

```ts
const budget = { moves: 150, error: 2 }
console.log(plan.intervals(budget))
const test = [118, 118] as const
console.log(plan.certify(test, { moves: 150 }).stable) // true
console.log(plan.certify(test, { error: 2 }).stable) // true
const both = plan.certify(test, budget)
if (!both.stable) console.log(both.counterexample.weights) // [1150, 5850, 3000]
```

| Premium per share | Result for every allowed change |
| --- | --- |
| 0–80¢ | Shares with the put win |
| 81–118¢ | `null` means the estimates can change the winner |
| 119–200¢ | Shares alone win |

At $1.18, shares lead by 18¢. Moving 1.50 percentage points into the down state eats 15¢ of that. If the put does 2¢ better than expected and the shares do 2¢ worse, that's another 4¢. The protected position is now ahead by 1¢. The counterexample includes the changed loss table **before** the premium.

## 3. Check a range independently

```ts
const span = [119, 200] as const
const result = plan.certify(span, budget)
console.log(result.stable && verifyExpectedLoss(rows, weights, span, budget, result.proof)) // true
```

You can save the proof as JSON. A reviewer needs the same rows in the same order, plus the original counts, fee range and error budget. A failed range check returns an input where the winner differs from the unperturbed winner at the left edge.

[Full script](../examples/protective-put.ts) · [Try a parcel or a robot](jev.md) · [API and limits](api.md#weighted-outcomes)

## Why the certificate works

Fix candidate $i$ and rival $j$. Let $d_s$ be the rival's loss minus the candidate's loss in outcome $s$, before fees. Their fee slopes $b_j,b_i$ are constant across outcomes. Let $p_s$ be integer counts with sum $W$. We allow a new count vector $q$ of the same sum with $\sum_s |p_s-q_s| \le 2K$.

To hurt the candidate most, send weight to an outcome with the smallest $d_s$, even if it began with zero weight. A unit from $s$ reduces the gap by at most $g_s=d_s-\min_t d_t$. Use the largest gains first. The order works at every fee because the fee adds the same constant to all $d_s$.

For any threshold $\lambda\ge 0$, the total reduction is at most

$$
K\lambda+\sum_s p_s\max(0,g_s-\lambda).
$$

Each moved unit gets at most the threshold plus its excess. At most $K$ units move and at most $p_s$ come from $s$. Taking the last donor's gain as the threshold attains this bound. Use zero if all positive gains are exhausted. For $K=0$ take the largest available gain, or zero with no donors. Call the exact reduction $G(K)$.

Each cell can move by $E$ independently. Raising the candidate by $E$ and lowering the rival by $E$ in every outcome costs another $2WE$ of margin under **any** permitted weights. The smallest weighted gap at fee $f$ is therefore

$$
\sum_s p_s d_s + W(b_j-b_i)f - G(K) - 2WE.
$$

This must be at least 1 for rivals earlier in the list and at least 0 for later rivals. It is affine in the fee. Check the less favorable endpoint for each rival. The verifier reads one threshold per rival and checks the bound in one pass over the table, without sorting. A single violating rival is enough to displace the candidate. Repricing the constructed example identifies the actual winner.

Moving mass this way is an established [total variation optimization](https://arxiv.org/abs/1301.4763). TwigJS combines it with whole-unit ties and fees so a single check covers the requested range. The guarantee is conditional on the supplied outcomes and uncertainty model. It cannot cover a missing crash scenario.

[Finance examples](finance.md) · [Exhaustive checks](../test/expected-exhaustive.mjs) · [Larger audit](../results/v0.7/expected.json)
