# How far can the inputs move?

A dispatcher has two quotes. Route A travels four kilometres in six minutes. Route B charges a 32 cent fee and takes a shorter route, two kilometres in four minutes. Call the rates in cents per kilometre and cents per minute `x` and `y`.

| Route | Price in cents | At (6, 6) | At (8, 8) | At (9, 9) |
| --- | --- | ---: | ---: | ---: |
| A | 4x + 6y | 60 | 80 | 90 |
| B | 32 + 2x + 4y | 68 | 80 | 86 |

A wins ties because it appears first. Subtract the costs and the decision comes down to one inequality.

$$x + y \leq 16$$

With one rate held at 6, the other can rise to 10. With both moving together, 8 is the limit. Combining two individual ranges into a rectangle would give the wrong answer.

Run `node examples/dispatch.ts` after building. [The code](../examples/dispatch.ts) gives TwigJS an ordinary score function. The SDK works out the slopes from the expression.

## What the radius means

`explain()` gives the largest integer radius for which *every* point inside the cube around the current inputs, clipped to the declared domain, keeps the same winner. It measures the largest absolute change along any axis. Choose meaningful integer units. One tick on each axis has equal weight, even when one represents a cent and the other a minute.

- `ranges` changes one coordinate while fixing all the others.
- `counterexample` is a closest point with a different winner. More than one can be equally close.
- A radius of `Infinity` means the same candidate wins everywhere in the box. Unsupported scores report null for both the radius and the ranges. JSON encodes Infinity as null, so check the value before serializing it.

## Why a corner is enough

Negate scores for a maximum. For minimum costs of the form $a_i + b_i^T p$, let $w$ be the current winner. Challenger $j$ beats it if a displacement $u$ satisfies

$$(b_w-b_j)^T u > s_j, \qquad s_j = f_j(p)-f_w(p)-[j<w].$$

The last unit accounts for a challenger that wins a tie. Call the slope difference $d$. For coordinate $k$, let $m_k$ be the remaining room to the upper bound when $d_k$ is positive, or to the lower bound when it is negative. The greatest possible left side within radius $r$ is

$$G_j(r)=\sum_k |d_k|\min(r,m_k).$$

Each coordinate can move independently toward its favorable face. The maximum is attained on the integer grid. The function is monotone, so a binary search finds the first radius that lets this challenger win. Use the smallest such radius across challengers, then subtract one for the safe radius. The SDK evaluates all candidates at the witness because some other candidate might beat the challenger there.

A normal `winner()` call can use a cheaper inner cube. It never treats separate single-axis ranges as a joint guarantee. `explain()` computes the exact clipped result. The cache stays centered on the point that was analyzed. Moving the center on every hit would eventually allow a series of small changes to cross a boundary unnoticed.

## The one-input case

For integer rate $x$, each rival imposes a half-line

$$(b_w-b_j)x \leq a_j-a_w-[j<w].$$

Intersect the half-lines with the domain. A winner can appear on only one contiguous interval. Starting at the left endpoint, find the first integer at which any smaller slope beats the incumbent. Resolve all simultaneous challengers by cost, then index. Repeat until reaching the right endpoint's winner. This takes $O(kh)$ for $k$ bids and $h$ winning intervals. No sampling is involved.

These are familiar ideas from [kinetic data structures](https://jeffe.cs.illinois.edu/teaching/datastructures/2006/notes/11-kineticds.pdf). The engineering question here is when it pays to find those intervals by reading ordinary code.
