// See docs/stocks.md for costs, dates and the frozen comparison.
import assert from 'node:assert/strict'
import { readStocks, replay } from './data/stock-lab.mjs'

const data = readStocks()
assert.equal(data.sha, 'a6fe5c393d318434814a489c9f1780a5ad852f89ae031cf1aa37a341c92cbbe2')
const { first, last, frozen, disagreements, results } = replay(data, '2012-01-01')
console.log('Frozen before', first, '→', frozen, '· last date', last)
console.table(Object.fromEntries(['stock','sma200',frozen,'L0slow','L1slow','L2slow','L3slow','guard']
  .map(k=>[k, { annualPct:results[k].annualPct, drawdownPct:results[k].drawdownPct, trades:results[k].trades }])))
console.log('Disagreements by layer:', disagreements.join(', '))
assert.equal(frozen, 'p1600')
assert.deepEqual(disagreements, [4402,1800,774,304])
assert.ok(results.stock.growth > results[frozen].growth)
assert.ok(results.guard.trades < results.L3slow.trades)
