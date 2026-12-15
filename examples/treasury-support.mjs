// How many historical moves reproduce every hedge's worst gap?
import assert from 'node:assert/strict'
import {
  auditRegretSupport, verifyRegretSupport, hedgeRows, stressHull
} from '@twigjs/decision/quant'
import { dates, moves, hedges, fees, realized } from './data/rates-book.mjs'

const rows = hedgeRows(hedges, moves)
const audit = auditRegretSupport(rows, fees)
assert.ok(verifyRegretSupport(rows, fees, audit))
console.log(moves.length, 'moves,', stressHull(moves).length, 'hull vertices,',
  audit.scenarios.length, 'dates retained. Minimum proved?', audit.minimum)

console.table(audit.necessary.map(w => ({
  date: dates[w.scenario],
  hedge: hedges[w.row].name,
  fee: w.fee,
  worstGap: w.regret,
  withoutThisDate: w.nextBest
})))

// Direct replay of all positions, not just the selected hedge.
const kept = audit.scenarios.map(i => moves[i])
function worstGaps(shocks, fee) {
  const worst = hedges.map(() => 0)
  for (const move of shocks) {
    const losses = realized(move, fee)
    const best = Math.min(...losses)
    for (let i = 0; i < losses.length; i++) worst[i] = Math.max(worst[i], losses[i] - best)
  }
  return worst
}
for (let x = fees[0]; x <= fees[1]; x++) {
  assert.deepEqual(worstGaps(kept, x), worstGaps(moves, x))
}
console.log('Checked', hedges.length * (fees[1] - fees[0] + 1), 'hedge and fee combinations.')
