# How TwigJS finds the boundaries of a decision

For a single input, `intervals(i)` gives the full schedule for group `i`. With several inputs, use `explain()` to find the closest change or `stability(box)` to check a set of limits you already have.

## Changing two inputs together

In [the airport example](../examples/airport.ts), the train costs $20 a person for the round trip. Driving costs $10 for gas and tolls plus $12 per day of parking. Two people traveling for five days would pay $40 to take the train or $70 to drive.

Try changing one thing at a time.

| Hold this fixed | The train still wins when… | Why |
| --- | --- | --- |
| Five parking days | Up to three people travel | Three tickets cost $60. Driving costs $70. |
| Two travelers | You park for at least three days | Three days of parking plus the drive cost $46. Two tickets cost $40. |

Can you use both limits at once? Try three people parking for three days. Tickets cost $60 and the car costs $46. **Each limit assumed the other number stayed put.**

## Read the result

Run `node examples/airport.ts` after building. At the starting point, `trip.explain()` gives these values.

```js
{
  winner: 0,
  radius: 0,
  ranges: { people: [1, 3], days: [3, 14] },
  counterexample: { inputs: { people: 3, days: 4 }, winner: 1 }
}
```

The closest reversal takes one extra passenger and one fewer day. Driving wins by $2. TwigJS measures the distance by **the largest change on any one input**. Both changed by one, so the distance is one. The largest radius guaranteed to keep the train cheaper is therefore zero.

Think of drawing a square on graph paper with the original trip at its center. The radius is how far you can stretch the square before it contains a point where another option wins. Ignore points outside the domain. With more inputs the same rule applies along each axis.

- `ranges` tells you where the answer holds when only one input moves.
- `counterexample` gives one of the nearest points that changes the answer. Several can be equally close.
- A radius of `Infinity` means the same candidate wins everywhere in the box. Unsupported scores report null for both the radius and the ranges. JSON converts Infinity to null, so check before serializing.

One tick on each axis counts equally. If a parking day becomes 24 hourly ticks, a different change may be nearest. Pick units that match what a person can actually adjust.

For a case with more room to move, [the delivery example](../examples/dispatch.ts) starts at rates of 6 and 6. Both can rise to 8. At 9 and 9 another route wins.

## Finding the nearest reversal

Negate scores for a maximum. For minimum costs of the form $a_i + b_i^T p$, let $w$ be the current winner. Challenger $j$ beats it if a displacement $u$ satisfies

$$(b_w-b_j)^T u > s_j, \qquad s_j = f_j(p)-f_w(p)-[j<w].$$

The bracket $[j<w]$ is 1 if the challenger comes first in the array and 0 otherwise. Scores are integers, so subtracting one gives that earlier row the tie. Call the slope difference $d$. For coordinate $k$, let $m_k$ be the remaining room to the upper bound when $d_k$ is positive, or to the lower bound when it is negative. The greatest possible left side within radius $r$ is

$$G_j(r)=\sum_k |d_k|\min(r,m_k).$$

Each coordinate can move independently toward its favorable face. The maximum is attained on the integer grid. The function is monotone, so a binary search finds the first radius that lets this challenger win. Use the smallest such radius across challengers, then subtract one for the safe radius. The SDK evaluates all candidates at the witness because some other candidate might beat the challenger there.

A normal `winner()` call can use a cheaper inner cube. It never treats separate single-axis ranges as a joint guarantee. `explain()` computes the exact clipped result. The cache stays centered on the point that was analyzed. Moving the center on every hit would eventually allow a series of small changes to cross a boundary unnoticed.

## Checking an asymmetric box

The [scanner in the README](../README.md) starts at 24 ms of network delay and 8 ms of queue time. Its operating limits are 20–29 ms on the network and 7–10 ms in the queue. At the slowest corner, remote processing takes $9+29+10=48$ ms. That ties the device, and the remote row comes first. Extend the queue limit by a millisecond and `stability` returns the corner $(29,11)$ where the device wins.

For each rival $j$, look at the difference between the current winner's cost and the rival's. It is affine, so its maximum over the box is

$$a_w-a_j + \sum_k \max\big((b_{wk}-b_{jk})L_k, (b_{wk}-b_{jk})U_k\big).$$

To reach that maximum, choose the endpoint giving the larger product on each axis. Different rivals can need different corners. If the maximum is positive, or zero with $j < w$, we have a counterexample. We check **all** rows at that corner because a third row could be the actual winner. This costs $O(kd)$ for $k$ options and $d$ inputs, even if the box contains billions of integer points.

For a successful check the SDK remembers a copy of those bounds. A subsequent `winner()` call inside the box can skip the score comparisons. An unsuccessful check gives one point that changes the answer. Use `explain()` when you specifically need the closest point.

## The one-input case

For integer rate $x$, each rival imposes a half-line

$$(b_w-b_j)x \leq a_j-a_w-[j<w].$$

Intersect the half-lines with the domain. A winner can occupy only one contiguous interval. Starting at the left endpoint, find the first integer at which a smaller slope beats the incumbent. Resolve simultaneous challengers by cost, then by original row index.

One scan per switch costs $O(kh)$ for $k$ bids and $h$ winning intervals. That works well when only a few bids win. If every bid wins somewhere, the work grows quadratically.

TwigJS 0.3 limits that first pass to $\max(8,\lceil\log_2 k\rceil)$ scans. Only smaller slopes can take over to the right, so the builder sorts the remaining eligible lines by decreasing slope. For equal slopes, keep the lowest intercept and break ties by row order. Compare each new line with the last one on the provisional schedule. If the new line wins by the time the last one would start, discard that last entry and try again. Each new entry can be pushed and popped at most once. The already verified prefix stays intact.

With an $O(k\log k)$ sort, the worst case is $O(k\log k)$ work and $O(k)$ memory. An option that wins a tie at just one integer still gets its own interval. [See the stress test](../BENCHMARKS.md).

These are familiar ideas from [kinetic data structures](https://jeffe.cs.illinois.edu/teaching/datastructures/2006/notes/11-kineticds.pdf). The engineering question here is when it pays to find those intervals by reading ordinary code.
