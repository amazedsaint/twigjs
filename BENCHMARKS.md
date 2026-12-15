# Measuring TwigJS

Run each command from the checkout after `npm ci` and `npm run build`.

```sh
node bench/run.mjs > scalar.json
node bench/horizon.mjs > horizon.json
node bench/vector.mjs > vector.json
```

The scalar harness replays the same updates and reads for each implementation. It checks every requested winner against a reverse scan with independent tie handling. Timings include initialization, discovery, automatic plan changes, replacements and the reads themselves. The warm suite starts a fresh controller in an already running process. The separate cold cases include dynamic import and initial JIT. Both exclude Node process launch, generating the data and auditing the answers.

The baselines in [manual.mjs](bench/manual.mjs) include a packed scan, indexed crossing events, intervals that watch the current winner and several ways to look up precomputed winning segments. They know the exact formula and data bounds ahead of time. The [TanStack adapter](docs/dataflow.md) uses a real global join. Its timings only describe that query shape.

The vector comparison changes fuel and labor rates for 256 candidates. Each of seven seeds has 2,048 updates with eight replacements of the full candidate list. The harness alternates the order of the original scan and the compiled implementation. The latter pays for deriving coefficients and maintaining a joint validity bound. It requests the winning index only. Calling `explain()` adds the cost of finding a nearest counterexample.

Before trusting a benchmark on your own workload, try fewer reads and more frequent edits. A fast lookup is worth very little when the underlying terms expire before anyone uses it.
