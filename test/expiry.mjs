import test from 'node:test'
import assert from 'node:assert/strict'
import { compileExpiry, verifyExpiry } from '@twigjs/decision/quant'
import { runGuide } from './support/run-guide.mjs'

const cash = { name: 'Cash', netCost: 0, feeUnits: 0 }
const call = (strike, contracts, multiplier = 1) => ({ kind: 'call', strike, contracts, multiplier })
const put = (strike, contracts, multiplier = 1) => ({ kind: 'put', strike, contracts, multiplier })

test('the guide keeps the middle strike and distinguishes missed profit from loss', () => {
  const checks = `
    assert.equal(verified, true)
    assert.equal(plan.worstLoss(0, 65).loss, 0)
    assert.equal(plan.explain(50).regret, 50000)
    assert.equal(plan.explain(49).regret, 49996)
  `
  assert.deepEqual(runGuide('docs/expiry.md', checks), [
    [8000, 9000, 10000, 11000, 12000],
    [{ lo: 0, hi: 49, winner: 1 }, { lo: 50, hi: 200, winner: 0 }],
    { lo: 50, hi: 200, winner: 0, scenario: 2, oracle: 1, regret: 49940,
      spot: 10000, loss: 0, oracleLoss: -49940 },
    { loss: 50060, spot: 8000 }
  ])
})

// Directly settle every contract at every spot, even between strikes.
// Keep prices as BigInt throughout, including short units and fees.
function settle(row, spot, fee) {
  let loss = BigInt(row.netCost) - BigInt(row.shares ?? 0) * BigInt(spot)
  for (const leg of row.legs ?? []) {
    const delta = BigInt(spot) - BigInt(leg.strike)
    const amount = leg.kind === 'call' ? delta : -delta
    if (amount > 0n) loss -= amount * BigInt(leg.contracts) * BigInt(leg.multiplier)
  }
  return loss + BigInt(fee) * BigInt(row.feeUnits)
}

const firstMin = values => values.indexOf(values.reduce((a, b) => a <= b ? a : b))
const max = values => values.reduce((a, b) => a >= b ? a : b)

function audit(book, spots, fees) {
  const plan = compileExpiry(book, spots, fees)
  const grid = Array.from({ length: spots[1] - spots[0] + 1 }, (_, i) => spots[0] + i)
  const inputs = Int32Array.from({ length: fees[1] - fees[0] + 1 }, (_, i) => fees[0] + i)
  const batch = plan.winners(inputs)
  const runs = []
  for (const [k, fee] of inputs.entries()) {
    const matrix = grid.map(spot => book.map(row => settle(row, spot, fee)))
    const oracles = matrix.map(firstMin)
    const regrets = book.map((_, i) => max(matrix.map((r, s) => r[i] - r[oracles[s]])))
    const winner = firstMin(regrets)
    assert.equal(plan.winner(fee), winner)
    assert.equal(batch[k], winner)
    if (runs.at(-1)?.winner === winner) runs.at(-1).hi = fee
    else runs.push({ lo: fee, hi: fee, winner })
    const why = plan.explain(fee)
    const s = why.spot - spots[0]
    assert.equal(why.winner, winner)
    assert.equal(why.spot, plan.spots()[why.scenario])
    assert.equal(why.oracle, oracles[s])
    assert.equal(BigInt(why.loss), matrix[s][winner])
    assert.equal(BigInt(why.oracleLoss), matrix[s][why.oracle])
    assert.equal(BigInt(why.regret), regrets[winner])
    assert.equal(why.loss - why.oracleLoss, why.regret)
    for (const i of book.keys()) {
      const losses = matrix.map(row => row[i]), peak = max(losses)
      assert.deepEqual(plan.worstLoss(i, fee), { spot: grid[losses.indexOf(peak)], loss: Number(peak) })
    }
  }
  assert.deepEqual(plan.intervals(), runs)
  assert.ok(verifyExpiry(book, spots, fees, plan.certificate()))
}

test('mixed signed shares and contracts match enumeration, including strikes outside the range', () => {
  let seed = 20261215
  const pick = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor(seed * n / 2 ** 32)
  }
  for (let trial = 0; trial < 160; trial++) {
    const start = pick(10), end = start + pick(32)
    const book = Array.from({ length: 1 + pick(6) }, (_, i) => ({
      name: String(i), netCost: pick(201) - 100, feeUnits: pick(7), shares: pick(21) - 10,
      legs: Array.from({ length: pick(8) }, () => {
        const strike = [start, end, pick(48)][pick(3)]
        return (pick(2) ? call : put)(strike, pick(7) - 3, [1, 10, 100][pick(3)])
      })
    }))
    if (trial % 6 === 0) book.push({ ...book[0] })
    audit(book, [start, end], [trial % 4, 12])
  }
})

test('huge opposing legs and stock cancel before the integer-budget check', () => {
  const n = Number.MAX_SAFE_INTEGER, k = n - 8
  const book = [
    { name: 'Parity', shares: -1, netCost: -k, feeUnits: 0, legs: [call(k, 1), put(k, -1)] },
    { name: 'Net long', netCost: 2, feeUnits: 1, legs: [
      call(1, n, n), call(k, 1), call(1, -n, n), put(k, 2), put(k, -1)
    ] }
  ]
  audit(book, [k - 8, n], [0, 4])
  audit(book, [k, k], [2, 2])
  const wide = compileExpiry([cash, book[0]], [0, n], [0, 2 ** 31 - 1])
  assert.deepEqual(wide.spots(), [0, k, n])
  assert.deepEqual(wide.intervals(), [{ lo: 0, hi: 2 ** 31 - 1, winner: 0 }])
})

test('proof verification rejects altered winners, stale data and invalid indices', () => {
  const spots = [50, 150], fees = [0, 10]
  const book = [cash, { name: 'Put', netCost: 20, feeUnits: 1, legs: [put(100, 1)] }]
  const plan = compileExpiry(book, spots, fees)
  const original = plan.certificate()
  for (const tamper of [
    p => { p[0].winner ^= 1 },
    p => { p[0].witnesses[0].scenario = 3 },
    p => { p.shift() }
  ]) {
    const proof = plan.certificate()
    tamper(proof)
    assert.equal(verifyExpiry(book, spots, fees, proof), false)
    assert.deepEqual(plan.certificate(), original)
  }
  plan.spots().fill(30)
  book[1].legs[0].strike = 0
  assert.equal(verifyExpiry(book, spots, fees, original), false)
  spots[0] = 1
  fees[1] = 0
  assert.deepEqual(plan.spots(), [50, 100, 150])
  assert.equal(plan.winner(0), 1)
  assert.deepEqual(plan.worstLoss(1, 10), { loss: 30, spot: 100 })
})

test('reject fractional inputs, unsupported legs and inputs exceeding the exact work limits', () => {
  const valid = call(2, 1)
  for (const bad of [
    { shares: null }, { shares: 1.5 }, { feeUnits: -1 }, { netCost: 2 ** 49 + 1 },
    { legs: null }, { legs: [null] }, { legs: [{ ...valid, kind: 'digital' }] },
    { legs: [put(-1, 1)] }, { legs: [call(2, 1, 0)] }, { legs: [put(2, 0.5)] },
    { legs: [call(2, 2 ** 30, 2 ** 30)] }
  ]) {
    assert.throws(() => compileExpiry([{ ...cash, ...bad }], [0, 3], [0, 3]), RangeError)
    assert.throws(() => verifyExpiry([{ ...cash, ...bad }], [0, 3], [0, 3], []), RangeError)
  }
  for (const bad of [[-1, 3], [3, 2], [0, 1, 2], [0, 1.5], null]) {
    assert.throws(() => compileExpiry([cash], bad, [1, 1]), RangeError)
    assert.throws(() => compileExpiry([cash], [1, 1], bad), RangeError)
  }
  assert.throws(() => compileExpiry([cash], [1, 1], [0, 2 ** 31]), RangeError)
  assert.throws(() => compileExpiry([], [0, 0], [0, 0]), RangeError)
  assert.throws(() => compileExpiry(Array(1415).fill(cash), [0, 0], [0, 0]), RangeError)
  const p = compileExpiry([cash], [0, 1], [1, 3])
  assert.throws(() => p.worstLoss(-1, 1), RangeError)
  assert.throws(() => p.worstLoss(0, 4), RangeError)
  assert.throws(() => p.explain(0), RangeError)
})
