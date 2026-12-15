# When do earlier observations stop mattering?

Suppose jumping from one option to the other costs four points. You track the best score of any history ending in A and the best ending in B. If A were ahead by more than four, you could copy its history and pay four to finish in B. So the gap can never exceed four either way.

Start with the two options tied. Add each day's advantage of A over B, then clip the result to the range from −4 to 4. This is the whole calculation.

## 1. Try it on paper

For changes `[3, 2, -1]` the successive scores are 3, 4 and 3. What if you didn't know the starting score? Starting at −4 gives 0 at the end. Starting at 4 gives 3. There’s still room for earlier observations to matter.

```ts
import { historyBounds, compileSwitchHistory } from '@twigjs/decision/quant'

console.log(historyBounds([3, 2, -1], 4)) // low 0, high 3, spread 5
console.log(historyBounds([3, 5, -1], 4)) // low 3, high 3, spread 8
```

In the second example, even starting from −4 we reach 4 after the first two changes. Every earlier history now gives exactly the same answer. To undo that block you have to [save which start you had](receipts.md).

## 2. Ask two questions at once

```ts
const plan = compileSwitchHistory([3, 5, -1], [2, 4], [1, 3])
console.log([...plan.scores(3)]) // [-1, -1, 1, 3]
```

The end index is exclusive. With just the last observation both penalties give −1 from a neutral start. With all three observations the results are 1 and 3. Run `node examples/stock-history.mjs`. In the bundled Microsoft series, 60 observations were enough to erase any earlier score in 3,966 of 4,235 windows at penalty 400.

## 3. Check every penalty

Suppose you're prepared to choose A only if every allowed starting score and penalty favors A. Can you just check the smallest and largest penalties?

```ts
const trial = compileSwitchHistory([15, -7, 2], [1, 8], [3])
console.log([...trial.scores(3)])       // [1, 3]
console.log(trial.consensus(3, 3))     // direction 0, inspected 2
console.log(historyBounds([15, -7, 2], 3)) // low -1, high -1
```

At 1 and 8, A wins even from the least favorable start. **At 3, B wins from every start.** The consensus check includes penalties between the supplied values. It returns +1 for strict agreement on A, −1 for B and 0 otherwise. In the [stock example](stocks.md) we choose to keep the current holding on 0. Other applications could ask for a review.

## The calculation

For penalty $p$ and advantage $d_t$, the best scores for the two endings obey

$$
A'=\max(A+d_t,B-p),\qquad B'=\max(B,A+d_t-p).
$$

You may switch at the end of a step. Subtract the two equations to get $s'=\operatorname{clip}(s+d_t,-p,p)$ with $s=A-B$. This compresses exponentially many paths to one number for the question about the terminal gap. It cannot recover which trades produced the best path.

Let $C_i$ be the cumulative change through step $i$, including $C_0=0$. Shift coordinates by subtracting $C_i$ from the score. Each update now projects onto the interval $[-p-C_i,p-C_i]$. As long as they overlap, successive projections give projection onto their intersection. If the next interval lies entirely to one side, all remaining scores land on its nearest endpoint. From there on they stay together.

Writing $m=\min_i C_i$ and $M=\max_i C_i$, the **exact width of possible final scores** is

$$
\max\{0,2p-(M-m)\}.
$$

Equal widths don't imply equal answers. At penalty 1 both `[2,-4,2]` and `[-2,4,-2]` have zero total and spread 4. They finish at +1 and −1 respectively.

### A shortcut for strict agreement

Read changes backward. For a positive final score and a fixed penalty, a backward sum strictly greater than $p$ forces success. A sum at most $-p$ rules it out. Stop at whichever boundary is reached first. This follows by undoing one clip at a time in the inequality “final score > 0.” If neither boundary is reached, starting at $-p$ can still defeat the claim. Negating all changes gives the test for a negative score.

For a range $[a,b]$, start the unresolved penalties at $q=a$. The first backward sum of magnitude at least $q$ rules out one direction. A larger sum of the same sign resolves all penalties below its magnitude. Move $q$ up to that magnitude. Equality stays unresolved because a tie isn't a strict win. Touching the opposite boundary at $q$ defeats consensus. Reaching strictly past $b$ in the original direction proves it. The test takes at most one backward pass, independent of the number of penalties.

### How the search changes its own work

For one end, scan backward from its cumulative value $E$. Track the least and greatest prefix values $m,M$ in the growing suffix. Before collapse, a neutral start at prefix $S$ gives

$$
\operatorname{clip}(E-S,\ E-m-p,\ E-M+p).
$$

At the first crossing $M-m\ge2p$, a new minimum fixes the answer at $E-M+p$. A new maximum fixes it at $E-m-p$. All longer suffixes share that result for this penalty. This is why the order of the extrema matters.

1. `scan` uses these facts for all requested lookbacks at once.
2. `tree` stores the previous strictly smaller and strictly larger prefix at each index. Each link can be found by following links already built. Both tables take linear time with the same amortization as a monotone stack.
3. `lift` composes each link with itself repeatedly. A jump can cross many lower records while the upper record stays fixed. Every penalty resolved there uses the same upper anchor. The mirror rule holds for higher records. Never jump over an opposing record or a requested window boundary. Walk single links for the remainder.
4. `adaptive` starts with the scan. It builds the first table when accumulated evidence reaches eight times the input length. A query contributes visits minus four times the number of directional runs, with accumulated evidence floored at zero. Further builds require twice the input length in pairs of repeated steps or jumps of the current size. Each build resets the counter.

Those thresholds are engineering guesses. The index uses the supplied history, including later rows in an offline batch. Every link points backward. A query uses only prefix values through its own end. `freeze()` stops refinement while preserving the current index. [Timed comparisons](../BENCHMARKS.md#switching-histories) include preprocessing and the first quarter of queries for the frozen control.

Use strictly increasing positive integer lists. Each lookback clips to the available prefix. The maximum penalty and lookback are $2^{48}$. Limit the sum of absolute integer changes to $2^{48}$, and each of the observation count and output grid size to two million. `levels` defaults to 6 and accepts 1–16. Index storage is capped at eight million pairs of links. `examined` counts records evaluated after jumping, excluding link probes. It isn't a measure of elapsed time.

## Where the ideas came from

Composing saturated additions is established work. See [Pipelining Saturated Accumulation](https://nachiket.github.io/publications/sat-accum_trcomp-2009.pdf#page=5), [memory loss in max-plus systems](https://arxiv.org/abs/math/0405452) and [level ancestor queries](https://www3.cs.stonybrook.edu/~bender/newpub/2004-level.pdf). The specific experiment here is deciding when to index the search over many windows and switching penalties. The distribution assumptions in [self-improving algorithms](https://arxiv.org/abs/0907.0884) don't follow from historical stock returns.

OpenAI's [arithmetic tensor geometry paper](https://github.com/openai/math/blob/d8a83e95f2784780115951f4e26343f0de305676/preprints/Arithmetic-tensor-geometry-December-11-2026/build/main.tex#L3876-L3895) asks that a compression step leave a description usable by the next step. Its [iteration argument](https://github.com/openai/math/blob/d8a83e95f2784780115951f4e26343f0de305676/preprints/Arithmetic-tensor-geometry-December-11-2026/build/main.tex#L4778-L4815) keeps the original comparison fixed. Our link tables have that reusable shape. We compare every output cell against independent implementations. The [later paper on directional support](quant-math.md#sources-and-scope) prompted a related question about which observations affect the answer.

The [min-plus specification in Anthropic's formal math project](https://github.com/anthropics/formal-math/blob/6bb031d7ecd6f25331359cd20e5d4333f389da9b/3sum-apsp/EndStatement.lean#L98-L104) pairs an attaining index with a bound. The [selector ceiling](stocks.md#when-to-stop) likewise returns an attaining path. These are design connections. The papers don't prove the SDK, and no Lean proof is claimed.

For a second interpretation, run `node examples/ising-chain.mjs`. In a classical Ising chain, a change of spin costs energy. With spin $s=2a-1$ the cost of a change is proportional to $(1-s_t s_{t+1})/2$. The switching score is half the difference between the minimum energies at the two terminal spin settings. The [example](../examples/ising-chain.mjs) enumerates one million configurations.

[API](api.md#switching-between-two-alternatives) · [History tests](../test/switch-history.mjs) · [Consensus tests](../test/consensus.mjs)
