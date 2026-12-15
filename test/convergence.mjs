import test from 'node:test'
import assert from 'node:assert/strict'
import { compileRebalance } from '@twigjs/decision/quant'
import { runGuide } from './support/run-guide.mjs'

// Reprice every action in every scenario. This oracle uses no pairwise
// maxima, cached intervals or SDK code.
function direct(rows, fee) {
  return rows.map(held => {
    const costs = rows.map(row => {
      const changes = row.lots.reduce((s, x, i) => s + Math.abs(x - held.lots[i]), 0)
      return row.losses.map(x => x + fee * changes)
    })
    const best = costs[0].map((_, s) => Math.min(...costs.map(c => c[s])))
    return costs.map(c => Math.max(...c.map((v, s) => v - best[s])))
  })
}

test('the unchanged gap table in the guide still calls for a second trade', () => {
  assert.deepEqual(runGuide('docs/convergence.md'), [[2, 3, 3], 3])
  const rows = [0, 2, 3].map(q => ({ lots: [q], losses: [0, -3*q] }))
  assert.deepEqual(direct(rows, 1), [[6, 2, 3], [10, 2, 1], [12, 4, 0]])
})

test('fixed gaps decrease holding regret or break ties toward earlier rows', () => {
  let seed = 438947, ties = 0, strict = 0
  function random(n) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return Math.floor(seed * n / 2 ** 32)
  }
  for (let trial = 0; trial < 250; trial++) {
    const n = 1 + random(8), axes = 1 + random(3), width = 1 + random(6)
    const rows = Array.from({ length: n }, (_, i) => ({
      name: String(i),
      lots: Array.from({ length: axes }, () => i ? random(7) - 3 : 0),
      losses: Array.from({ length: width }, () => random(31) - 15)
    }))
    // Cycle the history so every window is a permutation of the same moves.
    const repeat = rows.map(row => ({ ...row, losses: Array.from({ length: width+n+1 },
      (_, t) => row.losses[t % width]) }))
    const plan = compileRebalance(repeat, width, [0, 4])
    for (let fee = 0; fee <= 4; fee++) {
      const risk = direct(rows, fee)
      const next = risk.map(r => r.indexOf(Math.min(...r)))
      for (let h = 0; h < n; h++) {
        const k = next[h]
        assert.ok(risk[k][k] <= risk[h][k])
        assert.ok(risk[h][k] <= risk[h][h])
        if (k !== h) {
          if (risk[k][k] < risk[h][h]) strict++
          else { assert.ok(k < h); ties++ }
        }
        let position = h
        for (let i = 0; i < n-1; i++) position = next[position]
        assert.equal(next[position], position)
      }
      let position = 0
      for (const t of plan.explain(fee).trades) {
        position = next[position]
        assert.equal(t.row, position)
      }
    }
  }
  assert.ok(ties > 0 && strict > 0)
})

test('the fixed-gap bound is attained for every tested menu size', () => {
  for (let n = 2; n <= 24; n++) {
    const q = 3 ** (n-2)
    const rows = Array.from({ length: n }, (_, i) => {
      const held = i === n-1 ? q : q - 3 ** (n-2-i)
      return { name: String(held), lots: [held],
        losses: Array.from({ length: n+2 }, (_, t) => t % 2 ? -3*held : 0) }
    })
    const risk = direct(rows, 1)
    for (let h = 0; h < n; h++) {
      const k = Math.min(h+1, n-1)
      assert.ok(risk[h].every((x, i) => i === k || x > risk[h][k]))
    }
    const result = compileRebalance(rows, 2, [1, 1]).explain(1)
    assert.deepEqual(result.trades.map(t => t.row), rows.map((_, i) => Math.min(n-1, i+1)))
  }
})

function ranks(risk) {
  return risk.map((r, i) =>
    risk.reduce((n, row, j) => n + Number(row[j] < r[i] || (row[j] === r[i] && j < i)), 0))
}

function changing(rows, width, fee) {
  const trades = compileRebalance(rows, width, [fee, fee]).explain(fee).trades
  let position = 0, changes = 0, bound = 0, previous
  for (const { time, row } of trades) {
    const risk = direct(rows.map(r => ({ ...r, losses: r.losses.slice(time - width, time) })), fee)
    const rank = ranks(risk)
    bound += previous ? Math.max(...rank.map((v,i) => v - previous[i])) : rank[position]
    previous = rank
    assert.equal(row, risk[position].indexOf(Math.min(...risk[position])))
    if (row !== position) {
      changes++
      assert.ok(rank[row] < rank[position])
    }
    position = row
    assert.ok(changes + rank[position] <= bound)
  }
  return { changes, bound }
}

test('rank changes bound trades on every prefix of changing windows', () => {
  let seed = 71135
  const random = n => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return Math.floor(seed * n / 2 ** 32)
  }
  for (let trial = 0; trial < 100; trial++) {
    const rows = Array.from({ length: 2 + random(6) }, (_, i) => ({
      name: String(i), lots: [i, i ? random(5) - 2 : 0],
      losses: Array.from({ length: 24 }, () => random(31) - 15)
    }))
    changing(rows, 1 + random(10), random(5))
  }
})

test('even unchanged holding regrets cannot justify skipping the next decision', () => {
  const rows = [
    { name: 'Flat', lots: [0], losses: [0, 0, 0, 0] },
    { name: 'Long', lots: [1], losses: [1, -2, -2, 0] }
  ]
  for (const i of [0, 1]) {
    const risk = direct(rows.map(r => ({ ...r, losses: r.losses.slice(i, i+2) })), 1)
    assert.deepEqual(risk.map((r, j) => r[j]), [1, 0])
    assert.equal(risk[0][1], i === 0 ? 2 : 0)
  }
  const run = compileRebalance(rows, 2, [1, 1]).explain(1)
  assert.deepEqual(run.trades.map(t => t.row), [0, 1])
  assert.deepEqual(changing(rows, 2, 1), { changes: 1, bound: 1 })
})

test('alternating gaps attain the changing-rank bound on every day', () => {
  const rows = [
    { name: 'Flat', lots: [0], losses: Array(51).fill(0) },
    { name: 'Long', lots: [1], losses: Array.from({ length: 51 }, (_, t) => t % 2 ? 3 : -3) }
  ]
  assert.deepEqual(changing(rows, 1, 1), { changes: 50, bound: 50 })
})
