# Updating shipping quotes with TanStack DB IVM

Our catalog benchmark uses one fuel surcharge for the whole page. Change one product’s shipping options and only that product needs a fresh quote. Move the surcharge slider, though, and every quote depends on the new rate.

[The benchmark adapter](../bench/dataflow.mjs) represents the catalog as one row per product. Each row contains the full set of bids for that product. A second table holds the current rate. The two tables share a join key, so replacing the rate updates every pair in the join.

Each edit sends a deletion and its replacement together. The adapter drains the D2 graph before returning. The output callback scans the bids on each inserted pair and records the index of the cheapest one. The insert overwrites the previous result, so the adapter can skip the negative rows. This works because the benchmark always replaces an old record with a new one.

The adapter imports [@tanstack/db-ivm](https://github.com/TanStack/db/tree/main/packages/db-ivm) directly. It doesn't mount React or synchronize collections over the network. If the package is missing, the comparison fails.

[The results](../BENCHMARKS.md) tell you the cost of that particular global update. If your app usually updates just one product, replay that pattern before choosing an implementation.
