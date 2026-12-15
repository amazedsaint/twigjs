import test from 'node:test'
import assert from 'node:assert/strict'
import { compileRollingRegret, compileRegret, hedgeRows, verifyRegret } from '@twigjs/decision/quant'
import { moves, hedges, fees, realized } from '../examples/data/rates-book.mjs'

function slide(rows, incoming) {
  for (const [i, row] of rows.entries()) {
    row.losses.shift()
    row.losses.push(incoming[i])
  }
}

// Deliberately use no pairwise summaries and no shared SDK code.
function exact(rows, x) {
  const costs = rows[0].losses.map((_, s) =>
    rows.map(r => BigInt(r.losses[s]) + BigInt(r.slope) * BigInt(x)))
  const firstMin = xs => xs.indexOf(xs.reduce((a, b) => a <= b ? a : b))
  const oracles = costs.map(firstMin)
  const gaps = rows.map((_, i) => costs.map((col, s) => col[i] - col[oracles[s]]))
  const worst = gaps.map(values => values.reduce((a, b) => a >= b ? a : b))
  const winner = firstMin(worst)
  return { winner, regret: worst[winner], gaps: gaps[winner], oracles }
}

function check(state, rows, domain, probes) {
  const proof = state.certificate()
  assert.ok(verifyRegret(rows, domain, proof))
  const choices = state.winners(Int32Array.from(probes))
  for (const [k, x] of probes.entries()) {
    const { winner, regret, gaps, oracles } = exact(rows, x)
    const read = state.explain(x)
    assert.equal(state.winner(x), winner)
    assert.equal(choices[k], winner)
    assert.equal(read.winner, winner)
    assert.equal(BigInt(read.regret), regret)
    assert.equal(gaps[read.scenario], regret)
    assert.equal(read.oracle, oracles[read.scenario])
  }
}

test('rolling schedules, explanations and witnesses match BigInt across wraparound and ties', () => {
  let seed = 308
  const random = n => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 8) % n
  const domain = [-5, 6]
  const probes = Array.from({ length: 12 }, (_, i) => i - 5)
  for (let t = 0; t < 90; t++) {
    const n = 1 + random(7), width = 1 + random(8)
    const price = () => random(17) - 8
    const rows = Array.from({ length: n }, (_, i) => ({
      name: String(i), slope: t % 5 ? random(5) - 2 : -1, losses: Array.from({ length: width }, price)
    }))
    const state = compileRollingRegret(rows, domain)
    for (let step = 0; step < 20; step++) {
      check(state, rows, domain, probes)
      const column = rows.map(() => price() + (step % 2 ? 2 ** 47 : 0))
      state.push(column)
      slide(rows, column)
      column.fill(1234)
    }
  }
})

test('the same worst gap can move to another date and competitor without rebuilding', () => {
  const rows = [
    { name: 'A', slope: 1, losses: [3, 2] },
    { name: 'B', slope: 1, losses: [0, 9] },
    { name: 'C', slope: 1, losses: [4, 7] }
  ]
  const plan = compileRollingRegret(rows, [0, 10])
  const saved = plan.certificate()
  assert.deepEqual(saved[0].witnesses[0], { scenario: 0, oracle: 1 })
  const values = [3, 4, 0]
  plan.push(values)
  slide(rows, values)
  assert.deepEqual(plan.certificate()[0].witnesses[0], { scenario: 1, oracle: 2 })
  assert.equal(plan.stats().builds, 1)
  assert.equal(verifyRegret(rows, [0, 10], saved), false)
  check(plan, rows, [0, 10], [0, 5, 10])
})

test('the regrets at both ends can stay unchanged while the winner flips inside', () => {
  // This new column raises only an inactive gap into the old envelope.
  const rows = [
    { name: 'A', slope: 0, losses: [9, 9, 24] },
    { name: 'B', slope: 1, losses: [6, 6, 8] },
    { name: 'C', slope: 2, losses: [0, 0, 0] }
  ]
  const domain = [0, 12], plan = compileRollingRegret(rows, domain)
  const regrets = x => rows.map(r => Math.max(...r.losses.map((v, s) =>
    v + x * r.slope - Math.min(...rows.map(a => a.losses[s] + x * a.slope)))))
  const ends = [regrets(0), regrets(12)]
  assert.deepEqual(regrets(5), [14, 3, 1])
  assert.equal(plan.winner(5), 2)
  const old = plan.certificate()
  plan.push([15, 1, 0])
  slide(rows, [15, 1, 0])
  assert.deepEqual([regrets(0), regrets(12)], ends)
  assert.deepEqual(regrets(5), [14, 3, 4])
  assert.equal(plan.winner(5), 1)
  assert.equal(verifyRegret(rows, domain, old), false)
  check(plan, rows, domain, [0, 4, 5, 6, 12])
})

test('expired witnesses and one-point ties on an int32-wide fee range', () => {
  const lo = -(2 ** 31), hi = 2 ** 31 - 1
  const domain = [lo, hi]
  const rows = [0, 131071, -131071].map((slope, i) => ({ name: String(i), slope, losses: [0] }))
  const p = compileRollingRegret(rows, domain)
  for (const t of [0, 2_000_000_000, -2_000_000_000]) {
    const column = rows.map(r => -t * r.slope)
    p.push(column)
    slide(rows, column)
    check(p, rows, domain, [lo, t-1, t, t+1, hi])
    assert.deepEqual(p.intervals()[1], { lo: t, hi: t, winner: 0 })
  }
})

test('a bad push does not evict anything and callers cannot mutate cached results', () => {
  const rows = [0, 1].map(slope => ({ name: String(slope), slope, losses: [2, 5] }))
  const original = structuredClone(rows)
  const p = compileRollingRegret(rows, [0, 2])
  rows[0].losses[0] = 2000
  rows[1].slope = -5
  const stats = p.stats()
  for (const bad of [[], [1], [1, NaN], [2, 1.5], [0, 2 ** 49], [3, 2, 1]]) {
    assert.throws(() => p.push(bad), RangeError)
  }
  assert.deepEqual(p.stats(), stats)
  p.certificate()[0].witnesses.length = 0
  p.intervals()[0].winner = 99
  check(p, original, [0, 2], [0, 1, 2])
  assert.throws(() => compileRollingRegret([{ ...rows[0], slope: [1, 2] }], [0, 2]), RangeError)
  assert.throws(() => p.winner(3), RangeError)
})

test('all 188 Treasury windows agree with rebuilding and certify the complete fee domain', () => {
  const width = 60, p = compileRollingRegret(hedgeRows(hedges, moves.slice(0, width)), fees)
  for (let day = width; day < moves.length; day++) {
    if (day > width) p.push(realized(moves[day-1], 0))
    const rows = hedgeRows(hedges, moves.slice(day - width, day))
    assert.deepEqual(p.intervals(), compileRegret(rows, fees).intervals())
    const proof = p.certificate()
    assert.ok(verifyRegret(rows, fees, proof))
    // Exercise the independent pair verifier as well as the direct path.
    const k = proof.findIndex(span => span.witnesses.some(w => w.scenario !== 0))
    if (k >= 0) {
      const span = proof[k]
      span.winner = (span.winner + 1) % rows.length
      assert.equal(verifyRegret(rows, fees, proof), false)
    }
  }
  assert.deepEqual(p.stats(), { slopeGroups: 5, updates: 187, peakChanges: 35, invalidations: 20, builds: 21 })
})
