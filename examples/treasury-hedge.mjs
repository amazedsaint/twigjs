// The CSV contains par yields. This is a stress test of assumed linear
// exposures. It does not reconstruct bond prices or return a trading signal.
import assert from 'node:assert/strict'
import { compileHedge, hedgeRows, verifyRegret } from '@twigjs/decision/quant'
import { dates, moves, hedges, fees, realized } from './data/rates-book.mjs'

const policy = compileHedge(hedges, moves, fees)
console.log(moves.length, 'observed moves,', policy.vertices().length, 'hull vertices.')
for (const { lo, hi, winner } of policy.intervals()) {
  console.log('Fee', lo, 'through', hi, '→', hedges[winner].name)
}
const query = policy.explain(25)
console.log('Worst gap at $25 per lot:', query.regret, 'dollars on', dates[query.scenario])

// The proof must hold against ALL moves, even the ones we threw away.
assert.ok(verifyRegret(hedgeRows(hedges, moves), fees, policy.certificate()))
for (let fee = fees[0]; fee <= fees[1]; fee++) {
  const worst = hedges.map(() => 0)
  for (const move of moves) {
    const costs = realized(move, fee)
    const best = Math.min(...costs)
    for (let i = 0; i < worst.length; i++) worst[i] = Math.max(worst[i], costs[i] - best)
  }
  const why = policy.explain(fee)
  assert.equal(why.regret, Math.min(...worst))
  assert.equal(why.winner, worst.indexOf(why.regret))
  const row = realized(moves[why.scenario], fee)
  assert.equal(row[why.winner] - row[why.oracle], why.regret)
}
console.log('Every fee matched a scan of all 248 shocks.')
