# When is TwigJS faster?

If you just need a winner, time a loop first. On the [shuttle](#robot-shuttle-replay) it beat TwigJS even over 404 reads. With [1,024 orders](#starting-from-a-fresh-process) sharing a rate, TwigJS pulled ahead of the loop after enough updates. A handwritten index still won.

These are recorded runs. Compare methods **within a table**. Machines and workloads differ. After [setup](README.md#quick-start), use the command in each section to rerun it with your checkout.

[Stock histories](#switching-histories) · [Finance](#finance) · [Rolling fees](#rolling-fees) · [Error radius](#how-much-error-changes-a-decision) · [Large jumps](#jumping-over-empty-ranges) · [Hedges](#hedging-a-rate-move) · [GB10](#depth-frames-on-the-gb10) · [Radio](#radio-batches) · [Shuttle](#robot-shuttle-replay) · [Earlier versions](#interval-construction-in-03)

## Switching histories

Can the search make its own next search cheaper? We let it build links after observing repeated work. Each further level composes the last link table with itself. [How the query works](docs/history.md#how-the-search-changes-its-own-work)

The control called **Frozen** uses the identical adaptive search for the first quarter of the queries, then refuses further builds. The timer includes that first quarter. Two independent implementations use a fixed jump of eight records or a sparse range table plus one forward pass per penalty. Those specialists know the inputs are valid. A scalar replay serves as an extra control on occasional queries.

| Eight stocks, 2000–2017, ms | Scan | Links | Six levels | Adaptive | Frozen | Stride 8 | Sparse |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Every 64th close | 4.11 | 3.58 | 4.52 | 2.55 | 2.40 | 3.02 | 8.56 |
| Small penalties | 13.40 | 12.91 | 13.50 | 15.42 | 15.94 | 19.67 | 28.20 |
| Daily, 8 penalties × 9 windows | 127.92 | 51.67 | 56.05 | 53.51 | 49.90 | 55.31 | 58.64 |
| Long windows, 6 penalties × 4 windows | 287.74 | 51.97 | 25.91 | 27.60 | 26.86 | 22.88 | 19.98 |

The scalar replay took 46.45 ms on the occasional queries. Neither adaptive version built an index there. Small timing differences between them reflect noise. The daily grid had 2,583,936 outputs. The adaptive engine evaluated 690,185 extrema or raw points, compared with 1,310,300 for Frozen. That count excludes pointer probes. Frozen still ran faster.

We repeated the timing on the entire second source, November 2004 through December 2025. It overlaps the first. Unlike the [trading evaluation](docs/stocks.md), these timings include every end index.

| Second source, ms | Scan | Links | Six levels | Adaptive | Frozen | Stride 8 | Sparse |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Daily | 132.54 | 53.68 | 53.84 | 64.50 | 57.47 | 61.43 | 54.98 |
| Long windows | 460.26 | 90.23 | 44.34 | 39.02 | 40.18 | 42.22 | 32.55 |

Repeated indexing helps some searches. We found no reliable advantage over the fastest fixed method. Keep the engine choice explicit when performance matters.

All timings start with the rounded changes in memory. Each fresh session pays for preprocessing, every refinement and any single-step search left after the jumps. Every method writes the entire grid. We compare output bytes after timing. File I/O and trading simulation are separate. Node 24.24 on x64, three warmups, 11 timed sessions per method with rotating order. The JSON includes individual samples plus a synthetic monotone control.

`npm run bench:history` · [Code](bench/history.mjs) · [Baselines](bench/lib/history-baselines.mjs) · [Samples](results/v0.8/history.json) · [Second source](results/v0.8/history-recent.json)

## Finance

Start with parsed data. Each trial includes constructing the plan and writing all requested answers. The Treasury runs include pricing the historical moves. We rotate method order, check every output after timing and report medians of 15 trials on Node 24.24, x64. The process is warm. These are small local workloads.

| Work per trial | Comparison | TwigJS |
| --- | ---: | ---: |
| All 13,509 hedge regrets | 0.825 ms, pair maxima | 1.377 ms, verified proof |
| Same, plus a [minimal set of dates](docs/support.md) | | 6.102 ms including selection and verification |
| Same grid with a [proof for every smaller menu](docs/menus.md) | | 2.692 ms including the six-date audit and repricing |
| [Net result at all 1,501 fees](docs/rebalance.md) | 37.92 ms, daily loop | 9.04 ms, 19 trading paths |
| [Butterfly](docs/expiry.md), 201 choices | 1.425 ms, price grid | 0.068 ms, verified strikes |
| [18 feasible allocations](docs/portfolio.md#try-248-historical-moves), 501 fees | 0.211 ms, exhaustive | 0.290 ms, branch and bound |
| 118,755 synthetic allocations, 51 fees | 6.52 ms, exhaustive | 1.94 ms, branch and bound |

"Proof" and "verified" in this table mean the [check that runs in JavaScript](docs/quant-math.md#what-the-certificate-proves), not a formal proof.

The dates explain a decision. Finding them costs more than computing the regrets directly. The fixed-menu audit supports different fee slopes in different scenarios. The all-menu audit uses the cheaper pairwise check available when each action has a single slope. It checks all pairs, then prices the original menu on six dates. Both direct Treasury loops take pairwise maxima before applying fees. The trading loop shares those maxima across all fees each day, tracks holdings separately for each fee and stops checking a candidate once it cannot win. Both methods pay the final exit.

For this exact butterfly a handwritten formula wins at **0.0020 ms**. It already knows the maximum payout and the endpoints. Use it if that's your entire book.

The allocation baseline reuses running scenario sums and keeps only the best portfolio for each turnover. Both implementations return copies of the lot counts. TwigJS scored 701 complete allocations in the mixed synthetic case. Order matters. On a separate synthetic menu, reversing the assets changed that count from 1,136 to 21. No commercial solver comparison was run.

`npm run bench:finance` · [Source](bench/finance.mjs) · [Samples](results/v0.7/finance.json)
`npm run bench:allocation` · [Source](bench/allocation.mjs) · [Samples](results/v0.7/allocation.json)

## Rolling fees

[The 2025 Treasury replay](docs/quant.md#what-held-up-the-next-day) uses nine hedges and the last 60 moves. Each session starts empty. It prices the initial window, makes 187 updates and writes every answer. For a single fee the fastest method just tracks each row’s worst gap at $25.

| Work for 188 windows | Rebuild each time | Rolling SDK | Rolling SDK with proof checks | Handwritten sweep | Fixed fee specialist |
| --- | ---: | ---: | ---: | ---: | ---: |
| Treasury, one fee | 10.26 ms | 1.42 ms | n/a | 0.34 ms | **0.10 ms** |
| Treasury, 1,501 fees | 9.86 ms | 1.48 ms | 7.91 ms | **0.42 ms** | n/a |
| Synthetic trend, 1,501 fees | 6.90 ms | 3.35 ms | 9.57 ms | **2.28 ms** | n/a |

On historical moves the rolling SDK built 21 schedules instead of 188. On the trend every update set a new extreme and forced a build. Full verification then cost more than rebuilding. Each proof check reads the complete window.

The sweep stores a maximum per action pair, rescans on expiration and copies the previous answers when all maxima hold. Both specialists know the costs fit in signed 32 bits. The SDK checks bounds and retains witnesses. The rebuild column uses a fresh `compileRegret` on a rolling loss table. All methods pay for pricing. We exclude CSV loading and the separate direct comparison of all 282,188 answers per full grid replay.

`npm run bench:rolling` · [Source](bench/rolling.mjs) · [Samples](results/v0.6/rolling.json)

## How much error changes a decision?

Median µs to find the [exact integer radius](docs/quant-math.md#the-first-error-that-can-change-the-decision) and return a matrix that breaks the decision one tick later. Lower is better.

| Matrix | Bisect with `checkRegretBox` | Specialized bisection | `regretRadius` |
| --- | ---: | ---: | ---: |
| Invoice, 3 × 2 | 4.91 | 1.30 | **0.51** |
| Treasury, 9 × 248 | 1,661.15 | 228.34 | **163.75** |
| Synthetic, 64 × 128 | 10,102.53 | 1,577.26 | **651.10** |

The specialized search uses the same inequalities as the formula and avoids allocating boxes. The direct method takes the minimum across rivals in one pass. These are costs per matrix after pricing. The benchmark checks returned winners and replays the counterexamples.

`npm run bench:radius` · [Source](bench/radius.mjs) · [Samples](results/v0.6/radius.json)

## Jumping over empty ranges

A slider moves one tick at a time. Typing a quantity into a form can cross thousands of empty ticks. [The planner](docs/planner.md) can now jump straight to the destination in event mode and use sparse buckets on wide domains.

| Trace | Plain scan | Shared interval | Old auto | New auto | Old events | New events |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 24 jumps, width 1,000,000 | 0.06 | 0.11 | 1.03 | 0.84 | 77.91 | 1.22 |
| 256 jumps, width 32,768 | 0.63 | 2.20 | 1.72 | 1.24 | 27.09 | 2.33 |
| 2,048 steps, width 4,096 | 14.00 | 11.49 | 15.48 | 15.02 | 5.47 | 5.48 |
| 4,096 steps, width 1,000,000 | 10.42 | 0.18 | 12.02 | 3.57 | 13.78 | 2.68 |
| 256 jumps, 512 rows per group | 2.02 | 12.75 | 6.64 | 7.64 | 34.53 | 10.73 |

Median ms for each synthetic session including discovery, three bid-list replacements and all writes. The handwritten method finds one interval shared by every group. It wins on the wide walk. `auto` was slower than the previous release on the 512-row jump trace. Large jumps alone are a poor reason to use TwigJS.

`npm run bench:jumps` · [Source](bench/jumps.mjs) · [Samples including forced modes](results/v0.6/jumps.json)

To compare against [the previous revision](https://github.com/amazedsaint/twigjs/commit/b4a7d2f213d222ffab5a78e4179d1a80621c9eca), run

```sh
git worktree add --detach ../twigjs-05 b4a7d2f213d222ffab5a78e4179d1a80621c9eca
(cd ../twigjs-05 && npm ci && npm run build)
npm run bench:jumps -- ../twigjs-05/dist/index.js
```

### Reproducing the 0.6 checks

We ran the comparisons above with Node 24.24.0 on shared Linux x64, using type stripping. We rotated or shuffled method order and kept 15 timed trials after five warmups (six for the radius). Each method starts with the same inputs. Imports and test data generation are outside the timer. Small differences can vary across runs.

Run `npm run audit:math` after building to repeat the [larger checks](scripts/audit.mjs). These include all 65,535 nonempty subsets of a 4 × 4 shock grid, a BigInt comparison for 5,000 hedge menus and 1,069,443 perturbations of small loss matrices. The [counts](results/v0.6/audit.json) include parser and vector checks. These are finite test cases. See the [derivations](docs/quant-math.md) for the general claims.

## Hedging a rate move

Can we price nine positions against fewer than [248 historical moves](docs/quant.md)? Yes. Verifying the reduced result against every move cost more than we saved.

| Calculation | Median per session |
| --- | ---: |
| Price all 248 moves, compile the policy and read 1,501 answers | 331.92 µs |
| Find the hull, use nine moves and read the same answers | 143.26 µs |
| Same hull method plus full certificate verification | 913.08 µs |

The timer starts with integer shocks in memory. It includes pricing and building a schedule from scratch. The last method also builds a nine-span certificate and reprices all 248 moves. We checked each output against a direct scan outside the timer. Both builders use TwigJS.

`node bench/treasury.mjs` · [Source](bench/treasury.mjs) · [Results](results/v0.5/treasury.json)

Linux x64, Node 24.24.0 with types stripped. Six warmups, then 15 trials of 12 sessions with rotating order.

## Repricing a changing hedge menu

Each synthetic session includes the first build and three single-row edits. Each version gets the same number of reads. Times are **median µs per session**. No method generates a certificate here.

| Actions × scenarios | Possible fees | Reads per version | Direct scan | Pairwise | Handwritten sweep | Table | TwigJS single | TwigJS batch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4 × 16 | 101 | 16 | 5.50 | 1.80 | 2.22 | 8.00 | 10.32 | 10.91 |
| 4 × 16 | 101 | 4,096 | 1,392.78 | 440.04 | 116.72 | 18.03 | 265.44 | 147.16 |
| 12 × 128 | 101 | 16 | 99.22 | 15.20 | 37.08 | 50.49 | 70.77 | 71.14 |
| 12 × 128 | 101 | 4,096 | 24,774.91 | 2,012.70 | 178.20 | 61.94 | 396.57 | 319.36 |
| 12 × 128 | 1,000,001 | 4,096 | 24,775.55 | 2,020.39 | 181.67 | unmeasured | 418.11 | 332.04 |

For 16 reads per version, updating just the affected pairs was fastest. For 4,096 reads on a small grid, a handwritten table won. We skipped the million-entry table. On that grid the handwritten sweep took about half the batch API’s time.

- **Direct** finds each scenario’s best price before computing regret.
- **Pairwise** stores the worst gap for each action pair and repairs affected entries.
- **Table** precomputes every answer from those gaps.
- **Sweep** jumps to the next change in the winner or its active comparisons.

The handwritten methods know each action’s fee slope is constant and the generated costs fit 32 bits. TwigJS validates inputs and retains the information needed to explain a choice.

`npm run bench:regret` · [Source](bench/regret.mjs) · [Results](results/v0.5/regret-arm64.json)

DGX Spark, Linux arm64, Node 22.23.4. Four warmups, 12 rotating trials. We excluded imports and seeded input generation. We timed output writes and checked them afterward.

## Depth frames on the GB10

For [this filter](docs/gb10.md), use one Cortex-X925 core. Choosing a path per resolution saved just **26.369 µs** across 704 frames. Even the faster of our two dispatchers cost 330.02 µs.

| Choice | Total time on the second run |
| --- | ---: |
| Always use one Cortex-A725 | 78.470 ms |
| Always use one Cortex-X925 | 18.257 ms |
| Always use mapped host memory on the GPU | 40.549 ms |
| Always copy to the GPU and back | 67.263 ms |
| Pick by the first run's median at each resolution | 18.231 ms |

The table sums [second-run filter times](examples/data/gb10-holdout.csv) before dispatch. Given grouped samples, building 11 profiles, answering 704 queries and refreshing and reading every profile once cost TwigJS 683.64 µs. The handwritten version sorted the times and kept the median winner. Both chose the same paths.

<details>
<summary>Collection costs and replay method</summary>

All four paths together took 207.295 ms in [calibration](examples/data/gb10-calibration.csv) and 204.539 ms in the second run, including transfers. The second total already includes the selected frames. We excluded setup, warmups, pixel generation and output checks.

We timed TypeScript separately on the Spark with Node 22.23.4. Five warmups, then 15 alternating trials of eight sessions. Medians exclude parsing, grouping and output checks.

</details>

`node bench/gb10.mjs` · [Results](results/v0.4/gb10.json) · [Collect new samples](docs/gb10.md#collect-another-trace)

## Radio batches

At 20 reads per version, calculate the [packet format](docs/discrete.md) directly. At 10,000 reads, copy the table once per version. A handwritten table was still faster.

| Options | Reads per version | Direct calculation | Handwritten table | `winner` | `copyTable` |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 20 | 0.45 | 2.37 | 9.93 | 10.92 |
| 2 | 200 | 4.51 | 3.56 | 19.52 | 12.43 |
| 2 | 10,000 | 536.11 | 80.30 | 855.56 | 97.56 |
| 12 | 20 | 4.46 | 23.73 | 46.16 | 45.29 |
| 12 | 200 | 54.80 | 23.27 | 50.59 | 45.66 |
| 12 | 10,000 | 3,896.31 | 84.25 | 681.73 | 106.28 |

These are median µs to choose a format, with simulated radio parameters. The deadline is 2,950 µs. Each of four versions has 96 possible reading counts. We change the packing time between versions. Timing includes construction, all replacements and output writes. `copyTable` pays for four copies. Both tables use the same read loop.

`node bench/discrete.mjs` · [Source](bench/discrete.mjs) · [Results](results/v0.4/discrete.json)

Linux x64, Node 24.24.0 with types stripped. Four warmups, 13 rotating trials. We prepared inputs before timing and checked answers afterward.

## Robot shuttle replay

Each [shuttle](docs/robotics.md) workload mix gets one read before the next set of timings. A table has little chance to pay for itself.

| Method | Median time per 404 reads |
| --- | ---: |
| Scan eleven gains on each read | 6.35 µs |
| Build and read a 101-entry lookup table for each set of timings | 6.57 µs |
| TwigJS 0.3 with the default planner | 21.63 µs |

We start with four sets of summed Isaac Lab timings. Each session visits 101 mixes per set in order. The timer includes discovery, three replacements and output writes. We exclude simulation, CSV processing and buffer comparisons. This measures winners only.

`node bench/shuttle.mjs` · [Source](bench/shuttle.mjs) · [Results](results/v0.3/shuttle.json)

Shared DGX Spark, Linux arm64, Node 22.23.4. Six warmups, 15 rotating trials of 512 sessions.

## Interval construction in 0.3

When almost every row wins somewhere, rescanning all rows at every switch gets expensive. The [0.3 builder](src/regions.ts) switches to a sorted lower hull as the winner count grows.

| Distinct winners per table | Plain loop | TwigJS 0.2 | TwigJS 0.3 | Handwritten for this data |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 68.84 ms | 1.52 ms | 1.93 ms | 0.051 ms |
| 4,096 | 58.50 ms | 208.48 ms | 4.90 ms | 0.137 ms |

Each test reads all 4,096 integer inputs, replaces 4,096 rows and reads every input again. The two-winner runs overlap in timing. With 4,096 winners, 0.3 cut the median from 208.48 to 4.90 ms.

The specialists know the data. One keeps the cheapest flat quote and the only rising line. The other uses `center² - 2 × center × x` with one center per integer. It can look up the nearest center directly.

`npm run bench:intervals` · [Source](bench/intervals.mjs) · [Results](results/v0.3/intervals.json)

<details>
<summary>Include the 0.2 builder in the comparison</summary>

```sh
git worktree add --detach ../twigjs-old a405fa7f4050c512aff75b127b6891aaa2871c1f
(cd ../twigjs-old && npm ci && npm run build)
node bench/intervals.mjs ../twigjs-old/dist/index.js
```

Both SDKs use `pages`. We timed discovery, both builds and 8,192 reads with output writes. Imports, input generation and checks against the scan were separate. Linux x64, Node 24.24.0 with types stripped. Two warmups and nine rotating trials in one process. Values are medians.

</details>

## Earlier tests on 0.2

The following tables use [this revision](https://github.com/amazedsaint/twigjs/tree/41167938e4921c1b5ae06f9579be131d39bcb87c) on ARM64 Linux with Node 22.23.4. All workloads are synthetic.

## Starting from a fresh process

We changed the rate for 1,024 orders with 64 bids each, replaced one order’s bids and read every winner. The first checkpoint where `auto` beat the loop on all five seeds was 1,024 updates.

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

Cumulative median milliseconds include the first import and parsing, plan changes, replacements and writes. Each engine stayed alive between checkpoints. [Raw results](results/v0.2/horizon.json)

## Shorter sessions

`auto` beat the loop in six of eleven warm traces. The fastest handwritten method for each trace beat `auto` in all eleven. That specialist was chosen **after** measuring seven alternatives. On four short traces repeated cold, the loop won every median comparison against `auto`.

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

Median ms over seven seeds. Each engine starts afresh in a running process. On the last two joins the [TanStack DB IVM adapter](docs/dataflow.md) took 20.42 and 17.21 ms. Both change a global rate. [Raw results](results/v0.2/scalars.json)

## Two inputs

Even 1,998 cached reads didn’t cover the cost of preparing coefficients and checking bounds.

| Rate changes | Plain loop | Vector SDK | Median cached reads |
| --- | ---: | ---: | ---: |
| Small steps | 0.46 ms | 1.94 ms | 1,998 / 2,048 |
| Random jumps | 0.50 ms | 7.04 ms | 404 / 2,048 |

Seven seeds, 256 candidates, 2,048 changes to fuel and labor rates and eight replacements. We alternate method order. These medians cover `winner()` only. Finding a nearest counterexample with `explain()` costs extra. [Raw results](results/v0.2/vector.json)

## Repeat the earlier workloads

```sh
npm ci
npm run build
npm test
node bench/run.mjs > scalar.json
node bench/horizon.mjs > horizon.json
node bench/vector.mjs > vector.json
```

The [harness](bench/workload.mjs) uses matching inputs and read order. The [specialists](bench/manual.mjs) pay for building and editing their indexes. All methods read individual winners. Initialization is already included. Data generation, Node launch and verification are excluded. CPUs were shared.

Scalar outputs matched a separate reverse scan with explicit tie handling. Vector outputs matched the original loop.
