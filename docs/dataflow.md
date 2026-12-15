# Updating shipping quotes with TanStack DB IVM

Edit one product's shipping options and our [adapter](../bench/dataflow.mjs) checks eight bids. Move the fuel surcharge slider and it checks eight bids for each of 512 products. That's 4,096 quotes per rate change.

## What the benchmark does

All product rows join to one rate row. An edit removes the old row and inserts its replacement in one batch. The adapter finishes the update before returning, saving the cheapest bid's index for each new pair.

The replacement overwrites the previous result. If your catalog allows deletions, clear the old result explicitly.

Both [workloads](../bench/workload.mjs) read all 512 winners on each of 64 updates, or 32,768 reads per trial.

| Trace | Rate changes | Bid lists replaced per update |
| --- | --- | ---: |
| `ivm-local` | Small steps | 2 |
| `ivm-jumps` | Random jumps | 0 |

A plain loop beat TwigJS and this join on [both traces](../BENCHMARKS.md#shorter-sessions). If most edits touch just one product, rerun the comparison with your own mix.

## Run the comparison

After [setup](../README.md#quick-start), run `npm run bench`. The harness checks [`@tanstack/db-ivm`](https://github.com/TanStack/db/tree/main/packages/db-ivm) results against a separate scan. Timings exclude React rendering and network sync.

[All guides](README.md) · [Update one list of quotes](planner.md)
