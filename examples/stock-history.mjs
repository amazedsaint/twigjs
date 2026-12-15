// How much older history can still affect the current score?
import assert from 'node:assert/strict'
import { compileSwitchHistory, historyBounds, compileSwitchReceipt } from '@twigjs/decision/quant'
import { readStocks, logTicks } from './data/stock-lab.mjs'

const data = readStocks()
const prices = data.prices[data.symbols.indexOf('MSFT')]
const deltas = logTicks(prices)
const penalties = [100,400,1000]
const windows = [20,60,252]
const history = compileSwitchHistory(deltas, penalties, windows)

let independent = 0
for (let end=252; end<=deltas.length; end++) {
  const scores = history.scores(end)
  const last = deltas.slice(end-60,end)
  const bound = historyBounds(last,400)
  const receipt = compileSwitchReceipt(last,400)
  const saved = receipt.run(0)
  assert.equal(saved.score,scores[4])
  assert.equal(receipt.restore(saved),0)
  if (bound.low === bound.high) independent++
}
console.log('MSFT windows where 60 observations erase the earlier score:', independent, 'of', deltas.length-251)
console.log('Index levels after the replay:', history.stats().levels)

// Checking just the endpoints would give the wrong direction.
const check = compileSwitchHistory([15,-7,2], [1,3,8], [3])
assert.deepEqual([...check.scores(3)], [1,-1,3])
assert.equal(check.consensus(3,3).direction,0)
console.log('Penalty 1 and 8 favor A. Penalty 3 favors B.')
