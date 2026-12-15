import assert from 'node:assert/strict'
import test from 'node:test'
import { compileSwitchHistory, historyBounds } from '@twigjs/decision/quant'

const engines = ['scan', 'tree', 'lift', 'adaptive']

// Try every sequence of holdings. Before the first observation, holding A
// starts with a credit of x and B starts at zero. After the last observation
// we may pay once more to land in the requested terminal position.
function enumerate(deltas, penalty) {
  const toA = [-Infinity, -Infinity], toB = [-Infinity, -Infinity]
  for (let path = 0; path < 2 ** deltas.length; path++) {
    const start = path & 1
    let prior = start, profit = 0
    for (let t = 0; t < deltas.length; t++) {
      const held = (path >> t) & 1
      if (held !== prior) profit -= penalty
      if (held) profit += deltas[t]
      prior = held
    }
    toA[start] = Math.max(toA[start], profit - (prior ? 0 : penalty))
    toB[start] = Math.max(toB[start], profit - (prior ? penalty : 0))
  }
  return x => Math.max(toA[0], toA[1] + x) - Math.max(toB[0], toB[1] + x)
}

// The prefix range equals the largest absolute sum over a contiguous span.
function maxSwing(deltas) {
  let largest = 0
  for (let a = 0; a < deltas.length; a++) {
    let sum = 0
    for (let b = a; b < deltas.length; b++) {
      sum += deltas[b]
      largest = Math.max(largest, Math.abs(sum))
    }
  }
  return largest
}

test('all five-tick streams over −2…2 agree with exhaustive paths and every initial score', () => {
  const penalties = [1, 2, 3, 5, 8], windows = [1, 2, 3, 4, 5]
  for (let code = 0; code < 5 ** 5; code++) {
    const deltas = windows.map((_, t) => Math.floor(code / (5 ** t)) % 5 - 2)
    const expected = []
    for (const w of windows) for (const p of penalties) {
      const score = enumerate(deltas.slice(-w), p)
      expected.push(score(0))
      if (w !== deltas.length) continue
      const spread = maxSwing(deltas)
      const { low, high, spread: measured } = historyBounds(deltas, p)
      assert.equal(measured, spread)
      assert.equal(low, score(-p))
      assert.equal(high, score(p))
      assert.equal(high - low, Math.max(0, 2*p - spread))
      const outputs = new Set()
      for (let x = -p; x <= p; x++) outputs.add(score(x))
      assert.equal(outputs.size, high - low + 1)
      assert.equal(outputs.size === 1, spread >= 2*p)
    }
    for (const engine of engines) {
      const plan = compileSwitchHistory(deltas, penalties, windows, { engine })
      assert.deepEqual(plan.scores(5), Float64Array.from(expected))
    }
  }
})

test('identical total and spread determine the surviving width but can hide opposite decisions', () => {
  const a = historyBounds([2, -4, 2], 1), b = historyBounds([-2, 4, -2], 1)
  assert.equal(a.spread, 4)
  assert.equal(b.spread, 4)
  assert.deepEqual([a.low, a.high, b.low, b.high], [1, 1, -1, -1])
})

// A two-state wealth ledger for streams too long to enumerate. Keep both
// account balances and reprice each lookback from scratch.
function ledger(deltas, end, windows, penalties) {
  const out = new Float64Array(windows.length * penalties.length)
  let i = 0
  for (const w of windows) for (const p of penalties) {
    let a = 0, b = 0
    for (let t = Math.max(0, end - w); t < end; t++) {
      const invested = a + deltas[t]
      a = Math.max(invested, b - p)
      b = Math.max(b, invested - p)
    }
    out[i++] = a - b
  }
  return out
}

test('every endpoint and non-power-of-two lookback agrees after reversals and flat periods', () => {
  const windows = [1, 2, 7, 15, 16, 17, 31, 32, 33, 63, 64, 65, 127, 128, 129, 255, 256, 257, 512, 513]
  const penalties = [1, 2, 9, 10, 31, 100, 999, 1000, 100000]
  let state = 57371
  const draw = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) >>> 8) % 201 - 100
  const streams = [
    Array.from({ length: 513 }, draw),
    Array.from({ length: 513 }, (_, i) => i % 64 === 0 ? draw()*10 : 0),
    Array.from({ length: 513 }, (_, i) => i < 256 ? 1 : -1),
    Array.from({ length: 513 }, (_, i) => i % 2 ? -10 : 10)
  ]
  for (const deltas of streams) {
    const plans = engines.map(engine => compileSwitchHistory(deltas, penalties, windows, { engine }))
    for (let end = 0; end <= deltas.length; end++) {
      const expected = ledger(deltas, end, windows, penalties)
      for (const plan of plans) assert.deepEqual(plan.scores(end), expected)
    }
  }
})

test('plans own their inputs and results, and later queries cannot alter the past', () => {
  for (const engine of engines) {
    const deltas = [5, -3, 3, -8, 6, -17, 2, 13], windows = [1, 4, 8], penalties = [1, 2, 10]
    const plan = compileSwitchHistory(deltas, penalties, windows, { engine })
    const ends = [8, 0, 6, 2, 8, 3, 1, 2]
    const expected = ends.map(t => ledger(deltas, t, windows, penalties))
    deltas.fill(0)
    penalties.fill(1)
    windows.fill(1)
    for (let k = 0; k < ends.length; k++) {
      const scores = plan.scores(ends[k])
      assert.deepEqual(scores, expected[k])
      scores.fill(777)
    }
  }
})
