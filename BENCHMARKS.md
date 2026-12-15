# When does the index earn its keep?

If a parent asks which shop should print 60 flyers, a loop over the quotes is hard to beat. Now picture a print shop changing its delivery rate. How much work does it take to refresh the recommendations for a thousand open orders?

We simulated 1,024 orders with 64 bids each. At each step we changed the shared rate and replaced the bids for one order. Then we read the cheapest option for every order. At 512 updates the plain loop was still slightly ahead. At 4,096 updates it took 581 ms, compared with 129 ms for TwigJS. A programmer who knew the formula in advance got the same answers in 60 ms with a handwritten lookup table.

These are synthetic CPU measurements on ARM64 Linux with Node 22.23.4, using [this source revision](https://github.com/amazedsaint/twigjs/tree/41167938e4921c1b5ae06f9579be131d39bcb87c). The longer replay is a separate experiment from the shorter cases below. Small differences vary between runs.

## Starting from a fresh process

Cumulative milliseconds, median over five paired seeds. Times include the first import, parsing, all changes to the execution plan, replacements and the cost of writing every answer. Each engine stays alive across checkpoints.

| Updates | Original loop | Auto | Forced events | Handwritten lookup | Auto faster than original |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 16 | 5.57 | 54.68 | 60.52 | 18.55 | 0/5 |
| 64 | 11.89 | 57.75 | 62.68 | 20.05 | 0/5 |
| 128 | 18.89 | 59.99 | 64.51 | 21.39 | 0/5 |
| 256 | 33.82 | 63.88 | 66.14 | 29.92 | 0/5 |
| 512 | 67.05 | 68.11 | 69.15 | 32.35 | 2/5 |
| 1,024 | 137.02 | 76.47 | 74.84 | 36.09 | 5/5 |
| 2,048 | 286.39 | 94.12 | 86.35 | 44.02 | 5/5 |
| 4,096 | 580.53 | 128.95 | 112.90 | 60.08 | 5/5 |

The first median lead came at the 1,024-update checkpoint. This does not predict a universal break-even threshold. In particular, the handwritten implementation knows which fields change and which formula to index. The automatic one has to discover that.

## Shorter sessions

Each controller starts from scratch in an already running process. Numbers are median milliseconds over seven seeds. The specialist column takes the best median from seven handwritten alternatives for each trace, so that column has the benefit of hindsight. The automatic planner never sees the future.

| Trace | Plain loop | Auto | Best specialist | Original / auto |
| --- | ---: | ---: | --- | ---: |
| Four updates | 0.69 | 1.32 | 0.48 (interval) | 0.52× |
| Small rate steps | 21.53 | 14.75 | 7.07 (kinetic) | 1.46× |
| Random jumps | 30.18 | 16.56 | 7.75 (kinetic) | 1.82× |
| 20 edits per update | 30.72 | 19.28 | 7.61 (kinetic) | 1.59× |
| 205 edits per update | 29.69 | 35.90 | 7.37 (kinetic) | 0.83× |
| Moving window of 48 groups | 0.43 | 1.32 | 0.45 (deferred) | 0.33× |
| Fixed window of 384 groups | 7.48 | 4.58 | 2.67 (deferred) | 1.63× |
| 64 bids per group | 35.04 | 10.59 | 4.02 (kinetic) | 3.31× |
| Every line wins somewhere | 10.17 | 8.54 | 4.49 (hull) | 1.19× |
| Small join, local steps | 0.84 | 1.05 | 0.36 (interval) | 0.80× |
| Small join, random jumps | 1.01 | 1.20 | 0.41 (kinetic) | 0.84× |

Auto beat the original loop on six of eleven warm traces. The best specialist beat auto on all eleven. For the four shorter workloads repeated in a fresh process, the plain loop won every median comparison. The raw file includes those cold samples as well.

The last two rows also ran a [TanStack DB IVM adapter](docs/dataflow.md). That specific global join took 20.42 and 17.21 ms respectively. The plain loop beat TwigJS on both of those traces. A result about this join says little about an app that can update a small subset of its rows.

## Two inputs

The vector comparison changes fuel and labor rates for 256 candidates. Each of seven seeds has 2,048 updates and eight full candidate-list replacements. The order alternates between the original scan and the compiled implementation. This times `winner()`. Requesting the exact nearest counterexample with `explain()` costs additional work.

| Rate changes | Plain loop | Vector SDK | Median cached reads |
| --- | ---: | ---: | ---: |
| Small steps | 0.46 ms | 1.94 ms | 1,998 / 2,048 |
| Random jumps | 0.50 ms | 7.04 ms | 404 / 2,048 |

The vector engine lost both timing comparisons. Even with nearly all reads served from cache on the walk, preparing the coefficients and checking the bounds cost more than a tight loop over 256 records. Use it when you want to know which change would reverse a decision. Don't assume a high cache hit rate means lower latency.

## Reproduce the measurements

From a clean checkout with Node 22.18 or newer, run the following commands.

```sh
npm ci
npm run build
npm test
node bench/run.mjs > scalar.json
node bench/horizon.mjs > horizon.json
node bench/vector.mjs > vector.json
```

The [workloads](bench/workload.mjs) give each implementation matching input values, update order and requested reads. The scalar tests compare all outputs to an independent reverse scan with explicit tie handling. The vector test checks the compiled result against the native scan. No observed winner differed. Data generation, Node launch and post-run verification are excluded. There was no CPU isolation. Initialization is included in the total, so don't add the reported initialization column a second time.

The [specialists](bench/manual.mjs) range from a packed rescan to an index of every crossing. They pay for construction and edits, with no need for a parser or numeric guards. The harness calls individual reads for parity across engines. It doesn't measure bulk `winners()`.

Download the [scalar results](results/v0.2/scalars.json), [long replay](results/v0.2/horizon.json) or [two-input results](results/v0.2/vector.json) to inspect the individual runs.
