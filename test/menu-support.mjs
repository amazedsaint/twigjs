import test from 'node:test'
import assert from 'node:assert/strict'
import { auditMenuSupport, verifyMenuSupport, hedgeRows } from '@twigjs/decision/quant'
import { dates, moves, hedges, fees } from '../examples/data/rates-book.mjs'

function* subsets(n) {
  const indices = Array.from({ length: n }, (_, i) => i)
  for (let mask = 1; mask < 2 ** n; mask++) yield indices.filter(i => mask & (1 << i))
}

// Reprice each menu from scratch. Each entry is one eligible action's worst
// regret at one fee. A reduction that only preserves the winner can fail here.
function regrets(rows, ticks, scenarios) {
  const result = []
  for (const fee of ticks) {
    const prices = rows.map(row => scenarios.map(s => row.losses[s] + fee * row.slope))
    for (const menu of subsets(rows.length)) {
      const worst = menu.map(() => 0)
      for (let s = 0; s < scenarios.length; s++) {
        let best = Infinity
        for (const i of menu) best = Math.min(best, prices[i][s])
        for (let k = 0; k < menu.length; k++) {
          worst[k] = Math.max(worst[k], prices[menu[k]][s] - best)
        }
      }
      result.push(...worst)
    }
  }
  return result
}

test('six dates preserve the regrets of all 511 nonempty Treasury hedge menus', () => {
  const rows = hedgeRows(hedges, moves)
  assert.equal(rows.length, 9)
  const report = auditMenuSupport(rows, fees)
  assert.equal(verifyMenuSupport(rows, fees, report), true)
  assert.equal(report.minimum, true)
  assert.equal(report.lowerBound, 6)
  const kept = report.scenarios.map(s => dates[s])
  assert.ok(['2025-02-03', '2025-02-13'].includes(kept[1]))
  assert.deepEqual(kept, ['2025-01-15', kept[1], '2025-04-07', '2025-04-08', '2025-04-09', '2025-08-01'])
  const ticks = [0, 40, 41, 269, 270, 343, 344, 1500]
  assert.deepEqual(regrets(rows, ticks, report.scenarios), regrets(rows, ticks, [...moves.keys()]))
})

test('every menu and fee agrees with brute force, including the bound on minimum size', () => {
  let seed = 0x7b2d19
  const draw = n => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 8) % n
  for (let trial = 0; trial < 100; trial++) {
    const m = 1 + draw(5)
    const rows = Array.from({ length: 1 + draw(4) }, (_, i) => ({
      name: String(i), slope: draw(5) - 2, losses: Array.from({ length: m }, () => draw(7) - 3)
    }))
    const lo = draw(7) - 4, hi = lo + draw(6)
    const ticks = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
    const report = auditMenuSupport(rows, [lo, hi])
    const full = regrets(rows, ticks, [...rows[0].losses.keys()])
    let optimum = m
    for (const subset of subsets(m)) {
      const reduced = regrets(rows, ticks, subset)
      if (reduced.every((v, i) => v === full[i])) optimum = Math.min(optimum, subset.length)
    }
    assert.deepEqual(regrets(rows, ticks, report.scenarios), full)
    assert.equal(verifyMenuSupport(rows, [lo, hi], report), true)
    assert.equal(report.lowerBound, Math.max(1, report.witnesses.length))
    assert.ok(report.lowerBound <= optimum && optimum <= report.scenarios.length)
    assert.equal(report.minimum, report.lowerBound === report.scenarios.length)
  }
})

test('one scenario suffices for a lone action or a menu of exact ties', () => {
  const flat = { name: 'flat', slope: 0, losses: [0, 0, 0] }
  for (const rows of [[flat, { ...flat, name: 'copy' }], [{ ...flat, losses: [-5, 1, 8] }]]) {
    const report = auditMenuSupport(rows, [-2, 3])
    assert.equal(report.scenarios.length, 1)
    assert.deepEqual(report.witnesses, [])
    assert.equal(report.lowerBound, 1)
    assert.equal(report.minimum, true)
    assert.equal(verifyMenuSupport(rows, [-2, 3], report), true)
    assert.equal(verifyMenuSupport(rows, [-2, 3], { ...report, scenarios: [] }), false)
  }
})

test('a pair that only reaches zero at the fee boundary needs no witness', () => {
  const rows = [{ name: 'a', slope: 0, losses: [2, 0] }, { name: 'b', slope: 1, losses: [0, 0] }]
  const report = auditMenuSupport(rows, [2, 4])
  assert.deepEqual(report.scenarios, [1])
  assert.equal(verifyMenuSupport(rows, [1, 4], report), false)
  assert.deepEqual(auditMenuSupport(rows, [1, 4]).scenarios, [0, 1])
  const variable = [rows[0], { ...rows[1], slope: [1, 2] }]
  assert.throws(() => auditMenuSupport(variable, [2, 4]), RangeError)
  assert.throws(() => verifyMenuSupport(variable, [2, 4], report), RangeError)
})

test('either tied maximum works, but both directions must be covered', () => {
  const rows = [{ name: 'a', slope: 0, losses: [5, 5, -5, -5] }, { name: 'b', slope: 0, losses: [0, 0, 0, 0] }]
  const report = auditMenuSupport(rows, [0, 0])
  const check = changes => verifyMenuSupport(rows, [0, 0], { ...report, ...changes })
  assert.equal(report.lowerBound, 2)
  for (const scenarios of [[0, 2], [1, 3]]) assert.equal(check({ scenarios }), true)
  for (const scenarios of [[0, 1], [2, 2], [-1, 2], [0, 4]]) assert.equal(check({ scenarios }), false)
  assert.equal(check({ lowerBound: 1, minimum: false }), false)
  assert.equal(check({ minimum: false }), false)
  assert.equal(check({ witnesses: [report.witnesses[0], report.witnesses[0]] }), false)
})

test('witnesses that overlap only on a discarded scenario still invalidate the lower bound', () => {
  const rows = [
    { name: 'a', slope: 0, losses: [2, 0, 2] },
    { name: 'b', slope: 0, losses: [0, 2, 2] },
    { name: 'c', slope: 0, losses: [0, 0, 0] }
  ]
  const report = auditMenuSupport(rows, [0, 0])
  assert.deepEqual(report.scenarios, [0, 1])
  const witnesses = [{ row: 0, rival: 2 }, { row: 1, rival: 2 }]
  assert.equal(verifyMenuSupport(rows, [0, 0], { ...report, witnesses }), false)
})

test('a valid reduction may keep more scenarios than necessary', () => {
  const rows = [
    { name: 'a', slope: 0, losses: [0, 1, 1, 0] },
    { name: 'b', slope: 0, losses: [0, 0, 0, 2] },
    { name: 'c', slope: 0, losses: [2, 1, 2, 2] }
  ]
  const full = regrets(rows, [0], [0, 1, 2, 3])
  // The peaks for a vs b are tied. Taking scenario 2 also covers c vs b.
  const witnesses = [{ row: 0, rival: 1 }, { row: 1, rival: 0 }]
  const loose = { scenarios: [0, 1, 3], witnesses, lowerBound: 2, minimum: false }
  const tight = { ...loose, scenarios: [2, 3], minimum: true }
  for (const report of [loose, tight, auditMenuSupport(rows, [0, 0])]) {
    assert.deepEqual(regrets(rows, [0], report.scenarios), full)
    assert.equal(verifyMenuSupport(rows, [0, 0], report), true)
    assert.equal(report.minimum, report.scenarios.length === 2)
  }
  assert.equal(verifyMenuSupport(rows, [0, 0], { ...loose, minimum: true }), false)
})
