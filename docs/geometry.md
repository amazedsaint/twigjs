# How far can the inputs move?

Two people are planning a five-day trip. A round trip to the airport by train costs $20 each. Driving costs $10 plus $12 per parking day. A friend might join them. They might also come home a day early.

| People | Days | Train | Drive | Cheaper |
| ---: | ---: | ---: | ---: | --- |
| 2 | 5 | $40 | $70 | Train |
| 3 | 5 | $60 | $70 | Train |
| 2 | 4 | $40 | $58 | Train |
| 3 | 4 | $60 | $58 | Drive |

Either change alone leaves the train cheaper. Together they erase a $30 lead and put the car ahead by $2.

After [setup](../README.md#quick-start), run `node examples/airport.ts`. The [example](../examples/airport.ts) allows one to five passengers and one to fourteen parking days. Train is row 0 and car is row 1. Here's `trip.explain()` for the original plan.

```js
{
  winner: 0,
  radius: 0,
  ranges: { people: [1, 3], days: [3, 14] },
  counterexample: { inputs: { people: 3, days: 4 }, winner: 1 }
}
```

**Read each range separately.** With five days fixed, the train wins for one to three people. With two passengers fixed, it wins for three to fourteen days.

**Use the radius when both inputs can move.** Distance is the largest change on any one input. Both inputs moved by one, so the `counterexample` is one step away. The largest safe radius is zero. Measuring parking in hours can change which trip counts as nearest.

A radius of `Infinity` means the winner holds everywhere in the domain. A `null` radius means TwigJS couldn't compute bounds. Check before serializing because JSON writes both as `null`.

## Finding the nearest reversal

An extra passenger adds $20 to the train fare. One fewer parking day saves $12. Together they close a gap of up to `20 + 12 = 32` dollars. For larger moves, stop each input at its domain limit.

For minimum costs $f_i(p)=a_i+b_i^T p$, let $w$ be the current winner. Negate scores for a maximum. A rival $j$ overtakes $w$ after a move $u$ exactly when

$$d^T u > s_j, \qquad d=b_w-b_j, \qquad s_j=f_j(p)-f_w(p)-[j<w].$$

The bracket is 1 when $j$ comes first in the array, 0 otherwise. Because scores are integers, subtracting one lets the earlier row win a tie.

For input $k$, let $m_k$ be the distance to the upper limit if $d_k>0$ or the lower limit otherwise. Each input can move independently, so the largest gain within radius $r$ is

$$G_j(r)=\sum_k |d_k|\min(r,m_k).$$

This gain never decreases. Binary search finds the first integer $r$ with $G_j(r)>s_j$. At the smallest such distance across rivals, TwigJS checks every row at the new point to find the actual winner. The safe radius is one less than this distance.

`winner()` can use a smaller safe radius for reuse. It keeps the center fixed. Moving it on every cache hit could let a series of small steps cross the boundary.

## Checking an asymmetric box

Use `stability(box)` when you already know the limits. In the [scanner example](processors.md), the network takes 20 to 29 ms and the queue adds 7 to 10 ms. With 9 ms of processing the worst remote time is `9 + 29 + 10 = 48` ms. Remote comes first and keeps the tie with the device. Allow 11 ms in the queue and the device wins at `(29, 11)`.

For each rival, maximize $f_w-f_j$ by taking the upper endpoint where $d_k>0$ and the lower endpoint elsewhere. A positive difference, or zero with an earlier rival, disproves stability. Each rival may need a different corner. Checking $n$ rows on $D$ axes costs $O(nD)$, regardless of how many integers lie between endpoints.

A successful check caches a copy of the bounds. A `stable: false` result gives a point where the winner changes. For the nearest such point use `explain()`.

## The one-input case

For a single rate $x$, the winning row must satisfy one inequality per rival.

$$(b_w-b_j)x \leq a_j-a_w-[j<w].$$

Their intersection with the domain is one interval. Moving right, only a smaller slope can take over. The [builder](../src/regions.ts) scans for the first winning integer and breaks simultaneous challenges by cost, then row order.

For $n$ rows and $h$ winning intervals, scanning takes $O(nh)$ work. After $\max(8,\lceil\log_2 n\rceil)$ scans the builder keeps the confirmed intervals and sorts remaining eligible rows by decreasing slope. Equal slopes keep the lowest intercept, then the earliest row.

If a new row wins by the start of the last provisional interval, that interval is empty. Discard it and compare again. Each entry can be added and removed at most once. Even a one-integer tie survives if it wins by row order. With sorting, the worst case is $O(n\log n)$ time and $O(n)$ space. [Stress test results](../BENCHMARKS.md) · `npm run bench:intervals`

[All guides](README.md) · [Use the vector API](api.md#several-inputs-for-one-list)
