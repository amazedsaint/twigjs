// Direct synchronous adapter to TanStack DB's incremental engine.
// A row contains every bid for one group. No ordering or per-bid relation
// is necessary because the API only allows whole-group replacement.
import { D2, MultiSet, join, output } from '@tanstack/db-ivm'

export function dataflow(groups, initialRate) {
  const graph = new D2()
  const catalog = graph.newInput()
  const price = graph.newInput()
  const rows = groups.map((bids, id) => ({ id, bids }))
  const winners = new Int32Array(groups.length).fill(-1)
  let rate = initialRate

  // All records share one key. D2 incrementally maintains the join of the
  // current catalog with a one-row rate relation. Fuse the argmin into the
  // output callback to avoid a second batch of intermediate objects.
  catalog.pipe(
    join(price),
    output(batch => {
      const delta = batch.getInner()
      for (let n = 0; n < delta.length; n++) {
        // Every retraction in this workload has a replacement. The positive
        // record overwrites the old result regardless of emission order.
        if (delta[n][1] <= 0) continue
        const pair = delta[n][0][1]
        const row = pair[0]
        const x = pair[1]
        const bids = row.bids
        let chosen = 0
        let value = bids[0].fixed + x * bids[0].units
        for (let j = 1; j < bids.length; j++) {
          const score = bids[j].fixed + x * bids[j].units
          if (score < value) {
            chosen = j
            value = score
          }
        }
        winners[row.id] = chosen
      }
    })
  )
  graph.finalize()
  catalog.sendData(new MultiSet(rows.map(row => [[0, row], 1])))
  price.sendData(new MultiSet([[[0, rate], 1]]))
  graph.run()

  return {
    setRate(x) {
      if (x === rate) return
      price.sendData(new MultiSet([[[0, rate], -1], [[0, x], 1]]))
      rate = x
      graph.run()
    },
    replace(i, bids) {
      const next = { id: i, bids }
      catalog.sendData(new MultiSet([[[0, rows[i]], -1], [[0, next], 1]]))
      rows[i] = next
      graph.run()
    },
    winner(i) { return winners[i] }
  }
}
