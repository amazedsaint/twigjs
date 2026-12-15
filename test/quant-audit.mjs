import assert from 'node:assert/strict'
import test from 'node:test'
import { compileHedge, compileCappedHedge, hedgeRows, stressHull, verifyRegret } from '@twigjs/decision/quant'

test('screening a row out must not hide a malformed hedge', () => {
  const missingName = [{ exposure: [1, 0], turnover: 1 }]
  for (const cap of [0, 10]) {
    assert.throws(() => compileCappedHedge(missingName, [[1, 0]], [0, 2], cap), RangeError)
  }
})

test('a loss deadline can change eligibility without changing the winning band', () => {
  const n = Number.MAX_SAFE_INTEGER
  const shocks = [[n-4, n-5], [n-6, n-5], [n-7, n-8], [n-9, n-8], [n-7, n-7], [n-4, n-5]]
  const k = 2 ** 40 + 17, start = 2 ** 31 - 10, base = 2 ** 48
  const fees = [start, start + 9]
  const book = [3, 2, 1].map((turnover, i) => ({
    name: String(i), exposure: [k, -k], turnover, fixed: base + 2*i*i - turnover*start
  }))

  // A common exposure contributes k*(x-y), even though each product on its
  // own exceeds safe integer precision. The remaining cost is 2*i² + t*feeDelta.
  const full = hedgeRows(book, shocks)
  for (const [i, row] of full.entries()) {
    assert.deepEqual(row.losses, shocks.map(([x,y]) => book[i].fixed + k*(x-y)))
  }
  const plan = compileHedge(book, shocks, fees)
  assert.ok(verifyRegret(full, fees, plan.certificate()))
  const capped = compileCappedHedge(book, shocks, fees, base + k + 16)
  assert.deepEqual(capped.intervals(), [
    { lo: start, hi: start+2, winner: 0 },
    { lo: start+3, hi: start+6, winner: 1 },
    { lo: start+7, hi: start+8, winner: 2 },
    { lo: start+9, hi: start+9, winner: null }
  ])
  capped.eligible(start).pop()
  capped.intervals()[0].winner = null
  for (let d = 0; d <= 9; d++) {
    const cost = [3*d, 2 + 2*d, 8 + d]
    const best = Math.min(...cost)
    const expected = cost.indexOf(best)
    assert.equal(plan.winner(start+d), expected)
    assert.equal(capped.winner(start+d), best > 16 ? null : expected)
    assert.deepEqual(capped.eligible(start+d), [0,1,2].filter(i => cost[i] <= 16))
  }
  for (const x of [start-1, start+0.5, start+10]) {
    assert.throws(() => capped.winner(x), RangeError)
    assert.throws(() => capped.eligible(x), RangeError)
  }
})

test('every subset of a small grid keeps exactly the exposed vertices', () => {
  // A sum of adjacent outward edge normals exposes their common vertex.
  // On this grid each normal has components at most two in magnitude.
  const grid = Array.from({ length: 9 }, (_, i) => [i % 3, Math.floor(i / 3)])
  for (let mask = 1; mask < 512; mask++) {
    const points = grid.filter((_, i) => mask & (1 << i))
    const exposed = new Set()
    for (let u = -4; u <= 4; u++) for (let v = -4; v <= 4; v++) {
      const scores = points.map(([x, y]) => u*x + v*y)
      const peak = Math.max(...scores)
      const i = scores.indexOf(peak)
      if (i === scores.lastIndexOf(peak)) exposed.add(i)
    }
    assert.deepEqual(new Set(stressHull([...points, ...points])), exposed)
  }
})
