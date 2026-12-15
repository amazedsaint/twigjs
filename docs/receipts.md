# How much does a backtest have to remember?

Suppose you save the final score of a [switching model](history.md) and want to try a different ending tomorrow. Can you recover the score where that last block began?

Take a penalty of 4. Each step adds a change to the score and clips it to the range from −4 to 4. Try changes of −1 and then +5.

| Final score | Possible starting scores | Extra bits needed |
| ---: | --- | ---: |
| 1 | −4, −3 | 1 |
| 2 | −2 | 0 |
| 3 | −1 | 0 |
| 4 | 0 through 4 | 3 |

A final score of 4 leaves five possibilities. Two bits can distinguish only four of them. We keep an index into the sorted list of possible starts.

## Save a branch and replay it

```ts
import { compileSwitchReceipt } from '@twigjs/decision/quant'

const original = compileSwitchReceipt([-1, 5], 4)
const saved = original.run(2)
console.log(saved) // { score: 4, index: 2 }
console.log(original.count(4), original.bits(4)) // 5, 3

const before = original.restore(saved)
const alternative = compileSwitchReceipt([-1, -3], 4)
console.log(before, alternative.run(before).score) // 2, -2
```

Use the original plan to restore the score before running the alternative. A different valid index can select a different start. The receipt doesn't authenticate the history or recover the individual trades. If the score always starts at a known zero, there's no need to store that initial score.

## Why the index is enough

Let $p$ be the penalty, $D$ the sum of the changes and $L,H$ the outputs when we start at $-p$ and $p$. The block acts on a starting score $x$ as

$$
F(x)=\min(H,\max(L,x+D)).
$$

The empty block is the identity. Adding another change translates both endpoints and the interior by the same amount. Clipping the translated endpoints to the allowed range gives the new bounds. This proves the formula by induction.

If $L=H$, every one of the $2p+1$ starts lands there. Otherwise the possible starts form consecutive integers.

| Output | Starts |
| --- | --- |
| $L$ | $-p$ through $L-D$ |
| $y$ strictly between the endpoints | $y-D$ only |
| $H$ | $H-D$ through $p$ |

For a given score with $c$ possible starts, any fixed-width index needs at least $\lceil\log_2 c\rceil$ bits. Subtracting the first possible start gives an index from zero to $c-1$, attaining that bound. This is the information needed **given the output and the plan**. JavaScript stores ordinary numbers here. The API doesn't pack them into a bitstream.

## How much of the starting range was lost?

Take the running sums, including zero, and call their minimum and maximum $m$ and $M$. While $M-m<2p$, the output endpoints satisfy

$$
L=-p+D-m,\qquad H=p+D-M.
$$

Indeed, the lower endpoint follows the sum until a new minimum clips it back to $-p$. It cannot hit $p$ because the full swing is below $2p$. The upper endpoint behaves symmetrically at a new maximum. Substituting in the table gives $1-m$ possible starts at the bottom and $1+M$ at the top. The largest receipt therefore needs $\lceil\log_2(1+\max(-m,M))\rceil$ bits.

The width $H-L$ by itself misses which side did the clipping. With penalty 4, changes `[4]` and `[-2, 4]` both leave an output range four units wide. The first can require three bits and the second needs at most two.

### What happens after the model forgets everything?

When the swing first reaches or passes $2p$, either a new minimum clips both endpoints to $-p$ or a new maximum clips both to $p$. Once they coincide, all subsequent steps act on one possible score. Restoring the start now needs $\lceil\log_2(2p+1)\rceil$ bits.

With penalty 4, eight changes of +1 bring every possible starting score to 4. The output tells us nothing about the start. Restoring it requires four bits for nine possibilities. Another thousand changes cannot increase that requirement. The same collapse that makes the [earlier history unnecessary for computing the score](history.md) makes it maximally ambiguous when running backward.

A plan accepts up to two million integer changes with the sum of absolute values at most $2^{48}$. The penalty is an integer from 1 through $2^{48}$. Building the plan takes one pass and constant extra space. Each method then takes constant time. For an unreachable score inside the penalty range, `count` returns zero and `bits` throws. Invalid scores and out-of-range indices throw.

[Exhaustive checks](../test/switch-receipt.mjs) · [Bennett on logical reversibility](https://www.cs.princeton.edu/courses/archive/fall04/cos576/papers/bennett73.html)
