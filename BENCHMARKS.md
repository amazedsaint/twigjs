# TwigJS benchmarks

## Robot shuttle replay

For the [shuttle](docs/robotics.md), a plain scan is the fastest way to get a winner on this trace. Run `node bench/shuttle.mjs` after building.

| Method | Median time per 404 reads |
| --- | ---: |
| Scan eleven gains on each read | 6.35 µs |
| Build and read a 101-entry lookup table for each set of timings | 6.57 µs |
| TwigJS 0.3 with the default planner | 21.63 µs |

All methods start with the same four sets of rows from Isaac Lab. They read the 101 possible mixes once in order on each set. The direct scan visits every row each time. The lookup table fits into 101 bytes and gets rebuilt on every edit. TwigJS starts with a fresh `compileScore` handle in every session. The clock includes discovery, all three replacements and any interval construction. Each method writes every answer to a preallocated buffer. We compare all the outputs after timing.

These are decision costs only. Simulation and CSV aggregation are shared upstream work. This benchmark excludes rendering and the extra comparisons the playground uses to show a runner-up. A UI that needs the entire schedule can request it explicitly. This test measures ordinary winner reads.

We used Node 22.23.4 on Linux arm64 on a DGX Spark. Each trial averaged 512 sessions. The table gives the median of 15 trials after six warmup batches, rotating method order. The Spark was shared with other work.

[Benchmark code](bench/shuttle.mjs) · [Every timed sample](results/v0.3/shuttle.json)

## Interval construction in 0.3

The expensive case used to be a list where almost every row wins somewhere. The old builder could scan all the rows again for each new winner. The [new builder](src/regions.ts) starts with scans and switches to a sorted lower hull when the list of winners keeps growing.

We tried both extremes. Each table below has 4,096 rows. Read the winner at every integer from 0 to 4,095. Replace the entire table, then read all those inputs again.

| Distinct winners per table | Plain loop | TwigJS 0.2 | TwigJS 0.3 | Handwritten for this data |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 68.84 ms | 1.52 ms | 1.93 ms | 0.051 ms |
| 4,096 | 58.50 ms | 208.48 ms | 4.90 ms | 0.137 ms |

In the second case the previous SDK lost to a plain loop. The new builder finished about 43 times faster than the old one on that trace. In the first case the median went the other way. The individual timings overlap considerably. A few microbenchmarks can't tell you which strategy will pay for your workload.

The handwritten versions know how we made the data. One keeps the cheapest flat fee and the only rising line. The other indexes the row for each integer center directly. In that case the score is `center² - 2 × center × x`, equivalent to choosing the center closest to `x`. We deliberately supply exactly one center for each input. If you know that about your data, the direct index is an excellent choice.

[Raw samples](results/v0.3/intervals.json) · [Benchmark code](bench/intervals.mjs) · [Previous source](https://github.com/amazedsaint/twigjs/tree/a405fa7f4050c512aff75b127b6891aaa2871c1f)

These are medians of nine timed trials after two warmups, rotating method order in a single Node 24.24.0 process on Linux x64. Both SDKs use `strategy: 'pages'` so construction and replacement are eager. The timer covers discovery, index construction, a full repair and all 8,192 reads including output writes. It excludes imports, data generation and result verification. Every output was checked against the scan. For these local runs Node stripped the TypeScript types from both checkouts. The package build below uses `tsc`.

After building the current checkout, run `npm run bench:intervals` to compare it to the loop and handwritten versions. To include the old SDK, build a second checkout alongside this one.

```sh
git worktree add --detach ../twigjs-old a405fa7f4050c512aff75b127b6891aaa2871c1f
(cd ../twigjs-old && npm ci && npm run build)
node bench/intervals.mjs ../twigjs-old/dist/index.js
```

## Earlier tests on 0.2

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

## Repeat the earlier workloads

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
