// Synthetic Choice distributions. No network, API key or live model.
import assert from 'node:assert/strict'
import { compileExpectedLoss } from '@twigjs/decision'

// Outcomes in order: on time, late, lost. Review costs $15 and in this
// deliberately simple example eliminates the $100 loss from a lost parcel.
const rows = [
  { name: 'Ship', losses: [0, 0, 100], slope: 0 },
  { name: 'Review', losses: [0, 0, 0], slope: 1 }
]
for (const weights of [[6000, 3000, 1000], [6000, 2000, 2000]]) {
  const n = weights.length
  const top = Math.max(...weights) / 10000
  // TypeSafe AI's Choice formula. See https://docs.typesafe.ai/confidence
  const confidence = (top - 1/n) / (1 - 1/n)
  const plan = compileExpectedLoss(rows, weights, [0, 100])
  const { winner, counterexample } = plan.explain(15)
  assert.equal(weights.indexOf(Math.max(...weights)), 0)
  assert.ok(Math.abs(confidence - 0.4) < 1e-12)
  assert.equal(counterexample.moves, weights[2] === 1000 ? 501 : 500)
  for (let fee = 0; fee <= 100; fee++) {
    assert.equal(plan.winner(fee), Number(100 * weights[2] > fee * 10000))
  }
  console.log('On time, confidence', confidence.toFixed(2), '→', rows[winner].name,
    '· first reversal at', counterexample.moves, 'units')
}
