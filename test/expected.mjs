import test from 'node:test'
import assert from 'node:assert/strict'
import { compileExpectedLoss, verifyExpectedLoss } from '@twigjs/decision'
import { runGuide } from './support/run-guide.mjs'

const rows = [
  { name: 'Shares', losses: [1000, 0, -1000], slope: 0 },
  { name: 'Protected', losses: [0, 0, -1000], slope: 1 }
]
const weights = [1000, 6000, 3000], range = [0, 200]
const budget = { moves: 150, error: 2 }
const stable = [119, 200]
const bands = [{ lo: 0, hi: 80, winner: 1 }, { lo: 81, hi: 118, winner: null },
  { lo: 119, hi: 200, winner: 0 }]

test('put guide and parcel example are executable, including the altered review cost', () => {
  assert.deepEqual(runGuide('docs/expected.md'), [
    ['Shares', -200], [200, 201], bands, true, true, [1150, 5850, 3000], true
  ])
  assert.deepEqual(runGuide('docs/jev.md', `
    actions[1].losses[2] = 30
    assert.equal(compileExpectedLoss(actions, [6000,2000,2000], [0,100]).winner(15), 0)
  `), [['Ship', 501], ['Review', 500]])
})

test('change the mix and payoff errors jointly, then challenge the threshold certificate', () => {
  const p = compileExpectedLoss(rows, weights, range)
  const { proof } = p.certify(stable, budget)
  assert.deepEqual(proof, { winner: 0, thresholds: [0,1000] })
  const verify = v => verifyExpectedLoss(rows, weights, stable, budget, v)
  assert(verify(JSON.parse(JSON.stringify(proof))))
  for (const invalid of [null, {}, { ...proof, winner: 1 }, { ...proof, winner: 2 },
    ...[[], [1,1000], [0], [0,999], [0,1001], [0, -1], [0, 0.1], [0, Infinity], [0, 1e15]]
      .map(thresholds => ({ ...proof, thresholds }))]) {
    assert.equal(verify(invalid), false)
  }
  assert.equal(verifyExpectedLoss(rows, weights, [118, 200], budget, proof), false)
  assert.equal(verifyExpectedLoss(rows, weights, stable, { ...budget, moves: 151 }, proof), false)
  assert.deepEqual(p.certify([118, 118], budget), { stable: false, counterexample: {
    fee: 118, weights: [1150, 5850, 3000],
    losses: [[1002, 2, -998], [-2, -2, -1002]], winner: 1
  } })
})

test('plans snapshot data and return isolated results, including cached donor orders', () => {
  const book = structuredClone(rows), counts = weights.slice()
  const p = compileExpectedLoss(book, counts, range)
  book[0].losses[0] = 0
  book[1].slope = 0
  counts[0] = 0
  p.intervals(budget)[0].hi = 10
  p.explain(120).counterexample.weights.fill(0)
  p.certify([118,118], budget).counterexample.losses[0].fill(0)
  assert.deepEqual(p.intervals(budget), bands)
  assert.deepEqual(p.explain(120).counterexample.weights, [1201,5799,3000])
  assert.equal(p.certify([118,118], budget).counterexample.losses[0][0], 1002)
})

test('zero-weight destinations, a single choice and the full signed fee domain', () => {
  const p = compileExpectedLoss(rows, [0, 10, 0], [-(2 ** 31), 2 ** 31 - 1])
  assert.deepEqual(p.intervals({ moves: 1 }), [
    { lo: -(2 ** 31), hi: -1, winner: 1 }, { lo: 0, hi: 99, winner: null },
    { lo: 100, hi: 2 ** 31 - 1, winner: 0 }
  ])
  assert.deepEqual(p.explain(0).counterexample, { moves: 1, weights: [1,9,0], winner: 1 })
  assert.equal(p.explain(2 ** 31 - 1).counterexample, null)
  const single = compileExpectedLoss([rows[0]], weights, range)
  assert.equal(single.explain(0).radius, 10000)
  assert.equal(single.certify(range, { moves: 10000, error: 500 }).stable, true)
})

test('reject malformed inputs, ranges outside the plan and unsafe arithmetic', () => {
  for (const w of [[], null, [-1,1,1], [0,0,0], [1,NaN,0], [1,0.5,0], [1,1e9,0], [1,1]]) {
    assert.throws(() => compileExpectedLoss(rows, w, range), RangeError)
  }
  for (const input of [[], null, [null], [{ ...rows[0], slope: [1] }], [{ ...rows[0], name: 5 }],
    [{ ...rows[0], slope: 1e10 }], [{ ...rows[0], losses: [1e11,0,0] }], Array(900).fill(rows[0])]) {
    assert.throws(() => compileExpectedLoss(input, weights, range), RangeError)
  }
  const p = compileExpectedLoss(rows, weights, range)
  for (const b of [null, [], { move: 1 }, { error: 0.5 }, { moves: 10001 }, { moves: -1 },
    { error: 1e11 }, { error: -1 }, { moves: Infinity }]) {
    assert.throws(() => p.intervals(b), RangeError)
    assert.throws(() => p.certify(range, b), RangeError)
  }
  for (const f of [null, [3,2], [3], [-1,1], [0,201], [0,1.5], [0,2 ** 31]]) {
    assert.throws(() => p.certify(f), RangeError)
  }
  for (const x of [-1,201,NaN,1.2]) assert.throws(() => p.winner(x), RangeError)
})
