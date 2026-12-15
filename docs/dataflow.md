# TanStack comparison

The optional benchmark adapter in [bench/dataflow.mjs](../bench/dataflow.mjs) imports the real [@tanstack/db-ivm](https://github.com/TanStack/db/tree/main/packages/db-ivm) incremental view engine used by TanStack DB. Missing dependencies cause import failure. There is no substitute implementation.

The two relations are a catalog of immutable group records and a single current rate. The shared join key makes a change to the rate affect every group. Replacing one group updates just its pair with the rate. Each operation sends a deletion and insertion together and drains the D2 graph synchronously before returning.

Each group carries its immutable array of bids. Since the interface replaces entire groups, separate rows per bid and a general sorting operator would impose unnecessary costs. The output callback directly scans each inserted pair for the first minimum and materializes its index. It skips negative records since no deletion can occur without replacement. No React rendering, transport, persistence, or collection synchronization is charged. The comparison measures one direct D2 plan on a global parameter change workload. It says little about selective joins or general TanStack application performance.
