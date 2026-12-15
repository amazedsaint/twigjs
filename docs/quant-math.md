# How to verify a hedge schedule

The [invoice example](quant.md) switches at $667. How can you check every fee without repeating the search? You need more detail than the winning row. You need to know **which scenario makes each choice look worst**.

## The pairwise calculation

Let $L_{is}(x)=a_{is}+b_{is}x$ be the loss on action $i$ in scenario $s$ at integer fee $x$. The regret of that action is its biggest gap to the cheapest action in the same scenario.

$$
R_i(x)=\max_s\left(L_{is}(x)-\min_j L_{js}(x)\right)
      =\max_{s,j}\left(L_{is}(x)-L_{js}(x)\right).
$$

Pick the smallest regret. Earlier rows win ties. A common loss added to every action in one scenario cancels out, which is why a dollar loss cap needs its own check.

When each row pays for $q_i$ lots in every scenario, the slope of each pairwise gap is fixed. Keep the largest starting gap per pair.

$$
D_{ij}=\max_s(a_{is}-a_{js}), \qquad
R_i(x)=\max_j\left(D_{ij}+(q_i-q_j)x\right).
$$

This max-plus product takes $O(n^2m)$ work for $n$ actions and $m$ scenarios. Changing one action’s losses affects only its row and column in $D$. Changing its lot count leaves $D$ intact. Either change can move the fee boundaries.

If slopes vary by scenario, as in the [shuttle](../examples/robot-regret.mjs), keep separate gap lines. The [builder](../src/regret.ts) finds the upper envelope for each action, then merges these envelopes in pairs to keep the lowest regret. Two linear pieces can cross at most once on their overlap. Integer bisection needs at most 32 steps there. Across pieces, a winner can leave and return.

## What the certificate proves

A winning hedge can keep its lead even when its worst day changes. A certificate splits the fee range whenever the winner or an active worst gap changes.

1. On each span, each row names a scenario and a competing row that attain its worst gap. The verifier checks this at both endpoints against all scenarios.
2. Subtract the named gap from any competing gap. The difference is affine and nonpositive at both endpoints, so it stays nonpositive throughout. Each named gap therefore gives that row’s regret across the span.
3. The same endpoint argument compares the winner with every rival. It must strictly beat earlier rows and may tie later ones.
4. Check that the spans cover every requested integer exactly once.

[`verifyRegret`](api.md#one-fee-several-scenarios) checks the supplied losses. It can’t tell you that an important scenario is missing.

## Why nine shocks can replace 248

For a two-factor shock $z$, write the starting loss as $c_i+e_i^Tz$. The largest gap depends on the support function of the set of shocks $S$.

$$
h_S(v)=\max_{z\in S}v^Tz,\qquad D_{ij}=c_i-c_j+h_S(e_i-e_j).
$$

A convex combination of shocks produces the same combination of their dot products. One of those points must do at least as well. The hull vertices therefore suffice for every pair and fee, including ties. The date reported for a tied maximum can change. The [Treasury example](../examples/treasury-hedge.mjs) verifies the reduced schedule against every original move.

This fails for a [butterfly spread](../examples/option-stress.ts). A spread bought for four dollars loses the premium at prices 90 and 110 and gains six dollars at 100. Using only the extremes picks cash. Including the middle price picks the spread at zero fees.

## What if the quotes are wrong?

At a fixed fee, let each loss vary independently in $[L_{is},U_{is}]$. Suppose $i$ is the proposed winner. A rival $k$ gets its smallest possible regret by taking its low prices and everyone else’s high prices.

$$
b_k=\max\left(0,\max_s(L_{ks}-\min_j U_{js})\right).
$$

An earlier rival with $b_k=0$ already wins or ties. Otherwise, to overturn $i$ we need a positive gap in some scenario $s$. Set $i$ high and $k$ low. Keep the remaining entries high except for the competitor setting that gap.

Lowering this competitor by $d$ increases the gap by $d$ and raises the rival’s regret by at most $d$. Use the lowest available competitor price $m_s=\min_{j\ne i} L_{js}$. The largest advantage for this gap is

$$
U_{is}-m_s-\max(b_k,L_{ks}-m_s).
$$

A positive value defeats $i$. Zero suffices for an earlier rival. The [checker](../src/regret-box.ts) tries every rival and scenario in time linear in the number of cells. It replays a failing matrix to return the actual winner, which may be a different row.

[Tests](../test/regret-box.mjs) enumerate 41,250 integer matrices in 2,754 boxes. Independent bounds can admit combinations a correlated model excludes. Keep interior shocks when adding independent errors.

## The first error that can change the decision

[`regretRadius`](quant.md#how-wrong-can-the-quotes-be) starts with an integer loss matrix $M$ including fees. Let $i$ be its first minimax winner and $R_k$ each row’s original regret. Suppose each entry can move independently by up to $e$ whole ticks.

For each scenario $s$, let $m_s=\min_{j\ne i}M_{js}$ and $d_s=M_{is}-m_s$. For rival $k$, set $\delta_k=1$ if $k>i$ and zero otherwise. A later rival must win outright.

The first error size that permits a reversal is

$$
e_*=\min_{k\ne i,s}\left\lceil
\frac{\max\{2(M_{ks}-M_{is}+\delta_k),\,R_k-d_s+\delta_k\}}{4}
\right\rceil .
$$

The safe radius is $e_*-1$. With one row it’s infinite.

**Why both bounds are necessary.** Suppose $k$ displaces $i$. Pick a scenario $s$ attaining the new worst regret of $i$. In that column $k$ must cost at least $\delta_k$ less than $i$. The two prices can close at most $2e$ of the original gap. Meanwhile $k$’s regret can drop by at most $2e$, and the new regret of $i$ is at most $d_s+2e$ at this witness. If both regrets are zero, both rows tie in every column and any column works.

**Why they suffice.** Lower row $k$ everywhere by $e$. Also lower one cheapest non-$i$ row in column $s$ by $e$ there. Raise all other entries by $e$. The proposed winner’s regret is now at least $d_s+2e$. The rival’s is at most $\max(R_k-2e,M_{ks}-m_s)$. The two bounds ensure it displaces $i$. Reprice this matrix to find the actual winner, since another row may win too.

Finding the minima and all regrets takes linear time in the number of cells. Each rival and column then needs one constant-time comparison. The returned matrix takes one more pass. This result assumes independent errors. A shared exchange-rate error is a different problem.

## When can we reuse yesterday’s schedule?

In [the rolling replay](../examples/rolling-hedge.mjs) each action has a fixed fee slope $q_i$. Group rivals by slope $c$. With $a_{is}$ the loss before fees, the regret on the current window $W$ is

$$
R_i(x)=\max_c\{D_{ic}+(q_i-c)x\},\qquad
D_{ic}=\max_{s\in W}\left(a_{is}-\min_{j:q_j=c}a_{js}\right).
$$

This follows by taking the maximum over rivals of the same slope first. Nine hedges in the example have only five distinct lot counts.

A decreasing queue retains the maximum for each action and slope group. A newer gap at least as large as an older one can replace it, since the newer one expires later. Each entry enters once and leaves at most once. For $n$ rows, $g$ slopes and window width $w$, maintaining the maxima takes $O(ng)$ amortized work per slide and $O(ngw)$ storage.

A changed maximum needn’t move the schedule. Keep the cached regret curves if every line used in their proof is unchanged and no rising line exceeds its old curve. A falling unused line is harmless. To check a rising line, subtract it from the old convex curve. The minimum occurs at a domain endpoint or around the first piece whose slope reaches the new slope. Check **both adjacent integers** there. Locating the piece costs $O(\log(g+1))$ per rising unused line.

Checking the ends of the fee range alone fails. In [a small counterexample](../test/rolling.mjs), three rows pay for 0, 1 and 2 lots. Start with daily cost columns `[9,6,0]` twice and `[24,8,0]` once. Replace the oldest day with `[15,1,0]`. Every row’s regret at fees 0 and 12 stays unchanged. At fee 5 the regrets move from `[14,3,1]` to `[14,3,4]`. The winner flips.

The reuse test is sufficient. Failing it can trigger a rebuild even if the final winning row stays put. [The implementation](../src/rolling.ts) rebuilds on demand. It resolves dates and rival indices from the current queues whenever you ask for a proof. Verification reprices the original scenarios independently.

## Sources and scope

[Sliding maxima](https://arxiv.org/abs/cs/0610046) are established. TwigJS uses one ordinary decreasing queue per maximum. [Pairwise regret](https://cs.uwaterloo.ca/~ppoupart/publications/elicConstraints/sdarticle.pdf#page=8) and [relative robust portfolios](https://arxiv.org/abs/1305.0144) predate TwigJS. We search a finite menu of positions.

OpenAI’s [December 14 release](https://github.com/openai/math/blob/d8a83e95f2784780115951f4e26343f0de305676/history.md#december-14-2026) suggested looking at [directional support](https://github.com/openai/math/blob/d8a83e95f2784780115951f4e26343f0de305676/preprints/Simultaneous-adelic-comparison-and-arithmetic-tensor-geometry-December-14-2026/build/main.tex#L2354-L2356). For our fixed set of hedges, we only need the largest differences between positions. That led to a [smaller set of stress dates](support.md) and a [pairwise test](menus.md#why-six-is-the-minimum) for the stronger guarantee when the available positions can change. A single [hull perimeter](https://github.com/openai/math/blob/d8a83e95f2784780115951f4e26343f0de305676/preprints/Arithmetic-tensor-geometry-December-11-2026/README.md) loses the direction each hedge pair needs. Anthropic’s [min-plus specification](https://github.com/anthropics/formal-math/blob/6bb031d7ecd6f25331359cd20e5d4333f389da9b/3sum-apsp/EndStatement.lean#L98-L104) uses an attaining index and a bound against every competitor. Here we reverse the signs to check a maximum directly.

These are sources of ideas. The [support proof](support.md#why-the-check-works) and [uncertain probability calculation](expected.md#why-the-certificate-works) are worked out here for finite integer tables. The SDK doesn’t use the [asymptotic algorithm](https://arxiv.org/abs/2610.06783) or claim a Lean proof. The [MIT projects](https://math.mit.edu/~drew/alpoge-anon-claude/) have their own verification record.

[All guides](README.md) · [Back to the invoice](quant.md)
