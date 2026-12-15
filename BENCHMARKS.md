# TwigJS benchmarks

## Hedging a rate move

In the [Treasury example](docs/quant.md) we price nine positions against 248 observed yield changes. We want a decision at every whole-dollar fee from $0 through $1,500. How much work can we skip by keeping only the corners of the cloud?

| Calculation | Median per session |
| --- | ---: |
| Price all 248 moves, compile the policy and read 1,501 answers | 331.92 µs |
| Find the hull, use nine moves and read the same answers | 143.26 µs |
| Same hull method plus full certificate verification | 913.08 µs |

The [benchmark](bench/treasury.mjs) starts with integer shocks already loaded from CSV. Each session prices the positions from scratch, including the integer arithmetic used by `hedgeRows`. The last variant builds a nine-span proof and independently reprices every position against all 248 moves to check it. That extra assurance cost more than the time saved by pruning. We check the output of each batch against a direct scan outside the timer.

[Raw Treasury timings](results/v0.5/treasury.json) · `node bench/treasury.mjs`. Node 24.24.0 on Linux x64 with types stripped during build. Six warmups, 15 rotating trials with 12 sessions per trial. The full method uses the same SDK. Here's how a handwritten implementation did on a separate benchmark.

## Repricing a changing hedge menu

A synthetic session starts with four or twelve possible trades. We change one row at a time on three occasions. Each of the four versions gets the same number of queries. All numbers below are median **microseconds for the entire session**, including the first build and all repairs.

| Actions × scenarios | Possible fees | Reads per version | Direct scan | Pairwise | Handwritten sweep | Table | TwigJS single | TwigJS batch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4 × 16 | 101 | 16 | 5.50 | 1.80 | 2.22 | 8.00 | 10.32 | 10.91 |
| 4 × 16 | 101 | 4,096 | 1,392.78 | 440.04 | 116.72 | 18.03 | 265.44 | 147.16 |
| 12 × 128 | 101 | 16 | 99.22 | 15.20 | 37.08 | 50.49 | 70.77 | 71.14 |
| 12 × 128 | 101 | 4,096 | 24,774.91 | 2,012.70 | 178.20 | 61.94 | 396.57 | 319.36 |
| 12 × 128 | 1,000,001 | 4,096 | 24,775.55 | 2,020.39 | 181.67 | unmeasured | 418.11 | 332.04 |

The direct method scans every scenario for its best cost before checking regret. The pairwise method stores the worst differences between pairs of actions and updates only those touched by an edit. The table uses those differences to precompute every answer. We skipped the million-entry table in the last row. The handwritten sweep jumps directly to the next change in the active rival or the winning action.

All these books have a constant fee slope per action. The handwritten methods know that and use 32-bit integer arithmetic where the generated costs fit. The SDK checks the inputs and retains the witnesses needed for explanations. It also handles slopes that differ across scenarios. We timed only decisions here, leaving certificate creation out of all methods.

For long sessions on a small fee grid, use the table if speed is the only concern. For the wide grid TwigJS beat the scan and the pairwise implementation, but the handwritten sweep took about half the time of the batch API. None of these comparisons show a speed advantage over the fastest specialist.

[Raw Arm timings](results/v0.5/regret-arm64.json) · [Source](bench/regret.mjs) · `npm run bench:regret`. Node 22.23.4 on a DGX Spark, Linux arm64. We used four warmups and 12 timed trials with method order rotated. The input trace is seeded. We excluded imports and data generation. Every timed method wrote its choices to a buffer that we compared with direct pricing after timing.

## Depth frames on the GB10

For this [depth filter](docs/gb10.md), I'd run the whole batch on a Cortex-X925. Our fastest median at 1080p came from the GPU. The occasional slow frame almost wiped out the savings.

We used one run to pick the quickest median for each resolution. Then we added up the time each chosen path actually took on the next 704 frames. These sums come from [recorded timings](examples/data/gb10-holdout.csv), before paying for any decisions.

| Choice | Total time on the second run |
| --- | ---: |
| Always use one Cortex-A725 | 78.470 ms |
| Always use one Cortex-X925 | 18.257 ms |
| Always use mapped host memory on the GPU | 40.549 ms |
| Always copy to the GPU and back | 67.263 ms |
| Pick by the first run's median at each resolution | 18.231 ms |

That last row saves 26.369 µs over the X925. Now charge for making the decision. With samples already grouped by resolution, building eleven profiles, answering 704 queries and refreshing every profile once took **683.64 µs** with TwigJS. A handwritten table that sorts the timings and saves just the median winner for each shape took **330.02 µs**. Both versions made the same choices. Both cost more than they saved.

If you have to collect the timings, the four paths together took 207.295 ms in the first run and 204.539 ms in the second. Those totals include the filter and any transfers. The second run already contains the selected frames. Don't add their time a second time. The figures exclude process startup, buffer allocation, warmups, generating pixels, pinning threads and checking output. We measured the device work and the TypeScript replay separately.

[Raw replay times](results/v0.4/gb10.json) · [Calibration data](examples/data/gb10-calibration.csv) · [Hardware setup and commands](docs/gb10.md#collect-another-trace)

Run `node bench/gb10.mjs` after building. We used Node 22.23.4 on the Spark. We alternated method order, warmed up for five trials and took the median of 15 trials with eight sessions each. Both methods also read back all refreshed choices. The timer excludes CSV parsing, grouping and comparing outputs.

## Radio batches

[Should a sensor spend time packing its readings?](docs/discrete.md) We tried two formats on one link and then let the sender pick among six links as well. These are **times to choose a format** in microseconds per session on Linux x64. The radio parameters are invented.

| Options | Reads per version | Direct calculation | Handwritten table | `winner` | `copyTable` |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 20 | 0.45 | 2.37 | 9.93 | 10.92 |
| 2 | 200 | 4.51 | 3.56 | 19.52 | 12.43 |
| 2 | 10,000 | 536.11 | 80.30 | 855.56 | 97.56 |
| 12 | 20 | 4.46 | 23.73 | 46.16 | 45.29 |
| 12 | 200 | 54.80 | 23.27 | 50.59 | 45.66 |
| 12 | 10,000 | 3,896.31 | 84.25 | 681.73 | 106.28 |

For 20 reads I'd calculate it directly. At 10,000 reads per version with 12 options, copying the TwigJS table cost 106 µs for the session, including all four builds. The handwritten table was still quicker. For just two formats the direct calculation uses the known packet sizes, so it even beat `winner` at 10,000 reads.

A session starts with 96 possible reading counts and a 2,950 µs deadline. We change the packing time three times and replay the same sequence of counts after each edit. The timer covers the initial build, every replacement and all output writes. That's 768 or 4,608 score calls for TwigJS. `copyTable` also pays for four copies. Both table variants use the same read loop. We prepare inputs outside the timer and check every answer against the direct calculation afterward.

[Raw trials](results/v0.4/discrete.json) · [Run the benchmark](bench/discrete.mjs) with `node bench/discrete.mjs`. We ran Node 24.24.0 with type stripping for the SDK build, four warmups and 13 timed trials, rotating method order. The table shows medians.

## Robot shuttle replay

For the [shuttle](docs/robotics.md) I’d stick with a loop if the only thing the caller wants is the winning index. There are eleven rows and we read each mix once. Even a lookup table barely gets a chance to pay for itself.

| Method | Median time per 404 reads |
| --- | ---: |
| Scan eleven gains on each read | 6.35 µs |
| Build and read a 101-entry lookup table for each set of timings | 6.57 µs |
| TwigJS 0.3 with the default planner | 21.63 µs |

Run `node bench/shuttle.mjs` after building. Each session visits all 101 mixes in order on four sets of Isaac Lab timings. The lookup version rebuilds a 101-byte table on each edit. TwigJS starts each session with a fresh `compileScore` handle, so the clock includes discovery and all three replacements. Every method writes to a preallocated buffer. We compare the buffers after timing.

We start with the rows already summed. This leaves out simulation and CSV processing, which all methods share. The benchmark only reads winners. It doesn't draw the chart or find the runner-up.

[Raw timings](results/v0.3/shuttle.json) from Node 22.23.4 on a shared DGX Spark, Linux arm64. Each trial averages 512 sessions. We ran six warmup batches and took the median of 15 trials, rotating the [implementations](bench/shuttle.mjs) each time.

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
