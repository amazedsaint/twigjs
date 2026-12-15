// Being close to the best hedge doesn't tell us whether we can afford the loss.
import assert from 'node:assert/strict'
import { compileCappedHedge } from '@twigjs/decision/quant'
import { moves, hedges, fees, realized } from './data/rates-book.mjs'

const cap = 1000
const policy = compileCappedHedge(hedges, moves, fees, cap)
for (const r of policy.intervals()) {
  console.log(r.lo, r.hi, r.winner === null ? 'No eligible hedge' : hedges[r.winner].name)
}

// Price all actions first. Both the benchmark and the chosen position
// must stay within the same budget at every observed shock.
for (let fee = fees[0]; fee <= fees[1]; fee++) {
  const costs = moves.map(move => realized(move, fee))
  const eligible = hedges.map((_, i) => i).filter(i => costs.every(c => c[i] <= cap))
  assert.deepEqual(policy.eligible(fee), eligible)
  const best = costs.map(c => Math.min(...eligible.map(i => c[i])))
  const gaps = eligible.map(i => Math.max(...costs.map((c, s) => c[i] - best[s])))
  assert.equal(policy.winner(fee), eligible[gaps.indexOf(Math.min(...gaps))] ?? null)
}
console.log('Checked the $1,000 loss cap at every fee.')
