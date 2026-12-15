import test from 'node:test'
import { runGuide } from './support/run-guide.mjs'
import assert from 'node:assert/strict'
import { auditRegretSupport, verifyRegretSupport, verifyRegret, hedgeRows } from '@twigjs/decision/quant'
import { dates, moves, hedges, fees } from '../examples/data/rates-book.mjs'

// Directly price each original action in each retained scenario. No intervals.
function regrets(rows, fee, scenarios) {
  const worst = rows.map(() => 0n)
  for (const s of scenarios) {
    const costs = rows.map(r => BigInt(r.losses[s]) +
      BigInt(typeof r.slope === 'number' ? r.slope : r.slope[s]) * BigInt(fee))
    const best = costs.reduce((a, b) => a < b ? a : b)
    for (let i = 0; i < rows.length; i++) {
      if (costs[i] - best > worst[i]) worst[i] = costs[i] - best
    }
  }
  return worst
}

test('three dates are necessary and sufficient for every Treasury hedge regret', () => {
  const rows = hedgeRows(hedges, moves)
  const audit = auditRegretSupport(rows, fees)
  assert.deepEqual(audit.scenarios.map(i => dates[i]), ['2025-04-07', '2025-04-09', '2025-08-01'])
  assert.equal(audit.minimum, true)
  assert.deepEqual(audit.necessary, [
    { scenario: 64, row: 3, fee: 0, regret: 1880, nextBest: 1800 },
    { scenario: 66, row: 1, fee: 0, regret: 2080, nextBest: 1620 },
    { scenario: 144, row: 7, fee: 0, regret: 2840, nextBest: 2440 }
  ])
  assert.ok(verifyRegret(rows, fees, audit.proof))
  assert.ok(verifyRegretSupport(rows, fees, JSON.parse(JSON.stringify(audit))))
  const all = moves.map((_, i) => i)
  for (let fee = 0; fee <= 1500; fee++) {
    assert.deepEqual(regrets(rows, fee, all), regrets(rows, fee, audit.scenarios))
  }
  for (const w of audit.necessary) {
    const without = all.filter(i => i !== w.scenario)
    assert.equal(regrets(rows, w.fee, without)[w.row], BigInt(w.nextBest))
  }
})

test('checking just the ends can silently change the middle regret', () => {
  const rows = [
    { name: 'Trade', losses: [3, 1, 3], slope: [-1, 1, 0] },
    { name: 'Cash', losses: [0, 0, 0], slope: 0 }
  ]
  for (const fee of [0, 2]) {
    assert.deepEqual(regrets(rows, fee, [0, 1]), regrets(rows, fee, [0, 1, 2]))
  }
  assert.deepEqual(regrets(rows, 1, [0, 1]), [2n, 0n])
  assert.deepEqual(regrets(rows, 1, [0, 1, 2]), [3n, 0n])
  const audit = auditRegretSupport(rows, [0, 2])
  assert.deepEqual(audit.scenarios, [2])
  assert.equal(audit.minimum, true)
  assert.equal(audit.necessary[0].fee, 1)
})

test('one fee out of the full int32 range can make a third scenario indispensable', () => {
  const t = 2_000_000_000, k = 131071
  const rows = [
    { name: 'Trade', losses: [k * t, -k * t, 1], slope: [-k, k, 0] },
    { name: 'Cash', losses: [0, 0, 0], slope: 0 }
  ]
  const domain = [-(2 ** 31), 2 ** 31 - 1]
  const audit = auditRegretSupport(rows, domain)
  assert.deepEqual(audit.scenarios, [0, 1, 2])
  assert.equal(audit.minimum, true)
  assert.deepEqual(audit.necessary[2], { scenario: 2, row: 0, fee: t, regret: 1, nextBest: 0 })
  assert.deepEqual(audit.proof.map(({ winner }) => winner), [0, 1, 0])
  assert.deepEqual(regrets(rows, t, [0, 1]), [0n, 0n])
  assert.deepEqual(regrets(rows, t, [0, 1, 2]), [1n, 0n])
})

test('ties can leave the lower bound open even when a single scenario suffices', () => {
  const rows = [
    { name: 'A', losses: [5, 5], slope: 2 },
    { name: 'B', losses: [1, 1], slope: [-1, -1] }
  ]
  const domain = [-(2 ** 31), 2 ** 31 - 1]
  const audit = auditRegretSupport(rows, domain)
  assert.equal(audit.scenarios.length, 1)
  assert.deepEqual(audit.necessary, [])
  assert.equal(audit.minimum, false)
  assert.equal(verifyRegretSupport(rows, domain, { ...audit, minimum: true }), false)
  const single = auditRegretSupport([{ name: 'Only', losses: [5], slope: 0 }], [0, 0])
  assert.equal(single.minimum, true)
  assert.equal(single.necessary[0].nextBest, null)
})

test('changing the support, proof or a necessity claim invalidates the audit', () => {
  const rows = hedgeRows(hedges, moves)
  const saved = auditRegretSupport(rows, fees)
  for (const change of [
    p => { p.scenarios.shift() },
    p => { p.scenarios[0] = 0 },
    p => { p.scenarios[0] = p.scenarios[1] },
    p => { p.scenarios.push(moves.length) },
    p => { p.proof[0].winner = -1 },
    p => { p.proof[0].witnesses[0].scenario = 0 },
    p => { p.proof.pop() },
    p => { p.necessary[1] = p.necessary[0] },
    p => { p.necessary[0].regret++ },
    p => { p.necessary[0].nextBest-- },
    p => { p.necessary[0].fee = fees[1] + 1 },
    p => { p.necessary.pop() },
    p => { p.minimum = false }
  ]) {
    const copy = structuredClone(saved)
    change(copy)
    assert.equal(verifyRegretSupport(rows, fees, copy), false)
  }
  assert.equal(verifyRegretSupport(rows, fees, null), false)
})

test('all rows match exhaustive pricing across short spans, ties and mixed slopes', () => {
  let seed = 8317
  const draw = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor(n * seed / 2 ** 32)
  }
  for (let t = 0; t < 220; t++) {
    const width = 1 + draw(7)
    const all = Array.from({ length: width }, (_, i) => i)
    const domain = [-draw(4), draw(5)]
    const rows = Array.from({ length: 1 + draw(5) }, (_, i) => ({
      name: String(i),
      losses: all.map(s => draw(13) - 6 + (s % 2) * 2 ** 45),
      slope: t % 3 && i % 2 ? draw(5) - 2 : all.map(() => draw(5) - 2)
    }))
    const audit = auditRegretSupport(rows, domain)
    assert.ok(verifyRegretSupport(rows, domain, audit))
    const preserves = subset => {
      for (let x = domain[0]; x <= domain[1]; x++) {
        const direct = regrets(rows, x, all)
        if (regrets(rows, x, subset).some((v, i) => v !== direct[i])) return false
      }
      return true
    }
    assert.ok(preserves(audit.scenarios))
    if (audit.minimum) {
      for (let mask = 1; mask < 2 ** width; mask++) {
        const subset = all.filter(s => mask & (1 << s))
        if (subset.length < audit.scenarios.length) assert.equal(preserves(subset), false)
      }
    }
  }
})

test('work is limited even for a valid table with many distinct worst dates', () => {
  const width = 1024, dates = Array.from({ length: width }, (_, i) => i)
  // Each date is uniquely worst at the fee equal to its index.
  const rows = [
    { name: 'A', losses: dates.map(x => width ** 2 - x ** 2), slope: dates.map(x => 2 * x) },
    { name: 'B', losses: dates.map(() => 0), slope: 0 }
  ]
  assert.throws(() => auditRegretSupport(rows, [0, width - 1]), /2,000,000/)
  assert.throws(() => auditRegretSupport(rows, [1, 0]), RangeError)
})

test('the guide finds the interior witness from the original scenario indices', () => {
  assert.deepEqual(runGuide('docs/support.md'), [[2], true, true])
})
