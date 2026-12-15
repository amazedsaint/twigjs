# How to check a hedge schedule

A schedule answers a narrow question. Given a finite set of actions and the supplied losses, does each integer fee get the action with the smallest maximum regret? A verifier can answer that without trusting the code that found the boundaries.

## What we borrowed

The [December 14 OpenAI release](https://github.com/openai/math/blob/d8a83e95f2784780115951f4e26343f0de305676/history.md#december-14-2026) concerns arithmetic tensor geometry and number theory. The part that suggested a useful experiment was the planar support function in [Simultaneous adelic comparison](https://github.com/openai/math/blob/d8a83e95f2784780115951f4e26343f0de305676/preprints/Simultaneous-adelic-comparison-and-arithmetic-tensor-geometry-December-14-2026/build/main.tex). The earlier [December 11 manuscript](https://github.com/openai/math/blob/d8a83e95f2784780115951f4e26343f0de305676/preprints/Arithmetic-tensor-geometry-December-11-2026/README.md) uses a convex hull perimeter. For the hedge problem we only need the support in the directions given by pairs of positions. A perimeter would lose that information.

[Anthropic's Lean specification](https://github.com/anthropics/formal-math/blob/6bb031d7ecd6f25331359cd20e5d4333f389da9b/3sum-apsp/EndStatement.lean#L99-L107) for the min-plus product asks for an index that attains the proposed minimum and a bound against every competing index. The same check with signs reversed works for a worst gap. The implementation below uses direct comparisons. It makes no use of the asymptotic speed bound from the [Alman and Vassilevska Williams paper](https://arxiv.org/abs/2610.06783).

The [December Alpöge–Anonymous–Claude projects](https://math.mit.edu/~drew/alpoge-anon-claude/) have a separate verification record at MIT. There is no Lean verification of this SDK. Our checks run in TypeScript and JavaScript.

Pairwise regret is established work. See [Boutilier et al., definitions 1–3](https://cs.uwaterloo.ca/~ppoupart/publications/elicConstraints/sdarticle.pdf#page=8) and [Hauser et al. on relative robust portfolios](https://arxiv.org/abs/1305.0144). We restrict the portfolio to a menu. We don't solve for arbitrary continuous weights. None of the math releases supplies a market forecast.

## The pairwise calculation

Let $i$ denote an action, $s$ a scenario and $x$ the integer input. A positive number is a loss. Write

$$L_{is}(x) = a_{is} + b_{is}x.$$

Measure the gap to the cheapest choice available in the same scenario. Take the largest such gap for each action.

$$R_i(x) = \max_s (L_{is}(x) - \min_j L_{js}(x))
= \max_{s,j} (L_{is}(x)-L_{js}(x)).$$

Choose the smallest $R_i$, taking the earliest row in a tie. Adding the same loss to every row of a scenario cancels out. This explains why an absolute loss cap must be applied separately.

If $b_{is}=q_i$ is the number of lots, every scenario for a pair has the same slope. We can keep one maximum per pair.

$$D_{ij}=\max_s(a_{is}-a_{js}),\qquad
R_i(x)=\max_j(D_{ij}+(q_i-q_j)x).$$

This is the max-plus product of $A$ and $-A^T$. It costs $O(n^2m)$ comparisons for $n$ actions and $m$ scenarios. A change to one row affects only its row and column in $D$. We keep the attaining indices for pairs whose losses are unchanged and rebuild the intervals. A change to the scalar fee slope alone leaves all those indices valid.

When slopes vary by scenario, as in the [shuttle](../examples/robot-regret.mjs), we keep separate gap lines. The [builder](../src/regret.ts) sorts by slope and removes lines that never win the maximum on the integer domain. It then merges the resulting piecewise functions in pairs, keeping the lower value. A winner can leave and return. On an overlap of two affine pieces a sign change happens at most once. Integer bisection takes at most 32 steps on the supported domain.

## Why nine shocks can replace 248

Write the two yield changes as a point $z$. Each hedge has exposures $e_i$, fixed cost $c_i$ and turnover $q_i$. Define $h_S(v)=\max_{z\in S}v^T z$. Then

$$D_{ij}=c_i-c_j+h_S(e_i-e_j).$$

If a point is a convex combination of others, its dot product with $v$ is the same combination of their dot products. At least one is as large. That proves the reduction simultaneously for every fee, including cases where several dates tie. The actual historic date chosen as a witness can differ. The same argument works for worst absolute loss before screening a fixed menu.

The hull routine uses exact integer determinants. See [the tests](../test/quant.mjs) for a triangle with determinant one whose coordinates are around $2^{40}$.

A simple counterexample is a butterfly spread with strikes 90, 100 and 110 bought for $4. In the model it loses $4 at either wing and gains $6 in the middle. A comparison with cash at the two extremes picks cash. Include 100 and buying the spread wins on regret before fees. The exposure changes at the middle strike. Use the complete payoff table in [the option example](../examples/option-stress.ts).

## What the certificate proves

The displayed winner can stay the same while its worst day changes. We split the proof at every change of an active gap for any row and at every change of the chosen row.

On each closed span the proof supplies a pair $(s,j)$ for every row $i$. At both endpoints the checker directly prices the scenarios, finds each row's worst gap and checks that the claimed pair attains it. Every other gap minus this witnessed gap is affine and nonpositive at both ends. It is nonpositive throughout. All witnessed regrets are therefore affine on this span. The same endpoint argument proves the chosen row stays best, with strict inequalities against earlier rows.

Finally the checker verifies that the spans cover the exact requested domain with no overlap or missing input. The proof covers the supplied numbers. It cannot detect a missing market scenario.

## What if the quotes are wrong?

Suppose each loss lies in its own interval $[L_{is},U_{is}]$ at a fixed fee. All cells may vary independently. Can any such matrix overturn candidate $i$?

For a rival $k$, its smallest possible regret is

$$b_k=\max(0,\max_s (L_{ks}-\min_j U_{js})).$$

Set $k$ low and other rows high. If $b_k=0$ and $k$ comes earlier, that already overturns the candidate. Otherwise a reversal needs a positive gap for $i$ against some other row $j$.

Fix that witness and scenario. Raise $i$ to its upper bound and lower $k$ throughout. Raise the other entries except the witness competitor. Lowering that competitor by $d$ increases the witness by $d$ and can raise the rival's regret by at most $d$. Thus it suffices to lower the single competitor with smallest lower bound $m_s=\min_{j\ne i}L_{js}$. The best attainable difference for this witness is

$$U_{is}-m_s-\max(b_k,L_{ks}-m_s).$$

A positive difference overturns $i$. Zero suffices when $k$ comes first. The [box checker](../src/regret-box.ts) replays the resulting corner to give the actual winning row, which can be a third alternative. It takes time proportional to the number of cells. A single action is stable automatically.

The [exhaustive test](../test/regret-box.mjs) tries 41,250 small integer matrices inside 2,754 boxes. Real errors can be correlated. An independent box can include combinations your market model rules out. Don't discard interior shocks before applying independent errors to each loss.
