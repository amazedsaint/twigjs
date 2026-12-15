# Updating shipping quotes with TanStack DB IVM

Here's the expensive edit in this benchmark. A customer drags the fuel surcharge slider, and every product on the page needs a new shipping quote. Editing the carrier list on a single product would be a much cheaper change.

[The benchmark adapter](../bench/dataflow.mjs) represents the catalog as one row per product. Each row contains the full set of bids for that product. A second table holds the current rate. The two tables share a join key, so replacing the rate updates every pair in the join.

Each edit sends a deletion and its replacement together. The adapter drains the D2 graph before returning. The output callback scans the bids on each inserted pair and records the index of the cheapest one. The insert overwrites the previous result, so the adapter can skip the negative rows. This works because the benchmark always replaces an old record with a new one.

The adapter imports [@tanstack/db-ivm](https://github.com/TanStack/db/tree/main/packages/db-ivm) directly. It doesn't mount React or synchronize collections over the network. If the package is missing, the comparison fails.

If most edits in your app touch one product, change the mix of edits before drawing conclusions from [these timings](../BENCHMARKS.md).
