import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, discover } from '../dist/index.js'

function cheapest(rows, x) {
  const cost = row => row.fixed + row.units * x
  let best = 0
  let value = cost(rows[best])
  for (let i = 1; i < rows.length; i++) {
    if (cost(rows[i]) < value) {
      best = i
      value = cost(rows[best])
    }
  }
  return best
}

function highest(rows, x) {
  let best = 0
  let value = rows[0].fixed + rows[0].units * x
  for (let i = 1; i < rows.length; i++) {
    const next = rows[i].fixed + rows[i].units * x
    if (value < next) {
      best = i
      value = rows[best].fixed + rows[best].units * x
    }
  }
  return best
}

test('a fresh read through the updated index picks the same row as the original loop', () => {
  const bids = [{ fixed: 6, units: 0 }, { fixed: 1, units: 1 }, { fixed: 3, units: 0 }]
  assert.deepEqual(compile(cheapest, [bids], 0, { domain: [0, 10] }).intervals(0), [
    { lo: 0, hi: 2, winner: 1 }, { lo: 3, hi: 10, winner: 2 }
  ])

  const lines = []
  for (let fixed = -1; fixed <= 1; fixed++) {
    for (let units = -1; units <= 1; units++) lines.push({ fixed, units })
  }
  // Three rows expose a stale cache on the comparison after the first switch.
  const groups = lines.flatMap(a => lines.flatMap(b => lines.map(c => [a, b, c])))
  for (const [fn, kind] of [[cheapest, 'min'], [highest, 'max']]) {
    assert.equal(discover(fn).kind, kind)
    const q = compile(fn, groups, 0, { strategy: 'pages', domain: [-3, 3] })
    assert.equal(q.stats().retained, groups.length)
    for (let x = -3; x <= 3; x++) {
      q.setRate(x)
      groups.forEach((rows, i) => assert.equal(q.winner(i), fn(rows, x)))
    }
    assert.equal(q.stats().referenceCalls, 0)
  }
})

test('reading the old index or a saved value still falls back to the supplied loop', () => {
  function wrongOrder(rows, x) {
    const cost = row => row.fixed + row.units * x
    let best = 0
    let value = cost(rows[best])
    for (let i = 1; i < rows.length; i++) {
      if (cost(rows[i]) < value) {
        value = cost(rows[best])
        best = i
      }
    }
    return best
  }
  function staleAlias(rows, x) {
    const cost = row => row.fixed + row.units * x
    let best = 0
    let value = cost(rows[best])
    for (let i = 1; i < rows.length; i++) {
      const previous = cost(rows[best])
      if (cost(rows[i]) < value) {
        best = i
        value = previous
      }
    }
    return best
  }

  const rows = [6, 1, 3].map(fixed => ({ fixed, units: 0 }))
  assert.equal(cheapest(rows, 0), 1)
  // A custom string representation must not change which code gets parsed.
  wrongOrder.toString = () => cheapest.toString()
  for (const fn of [wrongOrder, staleAlias]) {
    assert.equal(fn(rows, 0), 2)
    const q = compile(fn, [rows], 0, { strategy: 'pages' })
    assert.equal(q.stats().recognized, false)
    assert.equal(q.intervals(0), null)
    assert.equal(q.winner(0), 2)
  }
})

test('a shadowed rate must not be substituted with the outer input', () => {
  function differentRate(rows, x) {
    let best = 0
    let value = rows[0].fixed + rows[0].units * x
    for (let i = 1; i < rows.length; i++) {
      const x = 0
      if (rows[i].fixed + rows[i].units * x < value) {
        best = i
        value = rows[best].fixed + rows[best].units * x
      }
    }
    return best
  }
  const rows = [{ fixed: 2, units: 0 }, { fixed: 1, units: 2 }]
  assert.equal(cheapest(rows, 1), 0)
  const q = compile(differentRate, [rows], 1, { strategy: 'pages' })
  assert.equal(q.stats().recognized, false)
  assert.equal(q.winner(0), 1)
})
