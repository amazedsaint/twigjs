import test from 'node:test'
import assert from 'node:assert/strict'
import { compileScore } from '../dist/index.js'

const score = (r, x) => r.fixed + r.units * x
const pair = i => [{fixed: i, units: 1}, {fixed: 50, units: 0}]
const expected = (groups, x) => groups.map(g => {
  const costs = g.map(r => score(r, x))
  return costs.indexOf(Math.min(...costs))
})

test('winners handles mixed plans, numeric fallback, buffer reuse and replacement', () => {
  for (const strategy of ['direct', 'pages', 'events', 'auto']) {
    const groups = Array.from({length: 32}, (_, i) => pair(i))
    const q = compileScore(score, groups, 0, {strategy})
    const buffer = new Int32Array(groups.length + 2).fill(-1)
    const snapshot = q.winners()
    const before = expected(groups, 0)
    for (let x = 1; x <= 96; x++) {
      q.setRate(x)
      if (x === 20 || x === 60) {
        const row = x === 20 ? [...pair(3), {fixed: 43.5, units: 0}] : pair(7)
        groups[3] = row
        q.replace(3, row)
      }
      assert.equal(q.winners(buffer), buffer)
      assert.deepEqual([...buffer], [...expected(groups, x), -1, -1])
      buffer.fill(-1)
      assert.equal(q.winner(0), expected(groups, x)[0])
    }
    assert.deepEqual([...snapshot], before)
    assert.throws(() => q.winners(new Int32Array(31)), RangeError)
    assert.throws(() => q.winners(new Uint32Array(32)), TypeError)
    if (strategy === 'auto') assert.equal(q.stats().mode, 'events')
  }
  assert.deepEqual(compileScore(score, [], 1).winners(), new Int32Array())
})

test('repeated edits back off only for the affected group and eventually promote', () => {
  const groups = Array.from({length: 64}, (_, i) => pair(i))
  const q = compileScore(score, groups, 0, {promoteAfter: 3})
  for (let x = 1; x <= 20; x++) {
    q.setRate(x)
    if (x % 4 === 1) {
      groups[1] = pair(x)
      q.replace(1, groups[1])
    }
    assert.deepEqual([...q.winners()], expected(groups, x))
  }
  // The first short-lived version compiled. Later versions ended too soon.
  assert.equal(q.stats().built, 64)
  assert.equal(q.stats().retained, 63)
  for (let x = 21; x <= 40; x++) {
    q.setRate(x)
    assert.deepEqual([...q.winners()], expected(groups, x))
  }
  assert.equal(q.stats().retained, 64)
})

test('isolated quiet windows between jumps do not keep rebuilding the event index', () => {
  const groups = Array.from({length: 50}, (_, i) => pair(i))
  const q = compileScore(score, groups, 0)
  function read(x) {
    q.setRate(x)
    assert.deepEqual([...q.winners()], expected(groups, x))
  }
  for (let x = 1; x < 20; x++) read(x)
  assert.equal(q.stats().mode, 'events')
  for (let round = 0; round < 5; round++) {
    for (let j = 0; j < 6; j++) read(j % 2 ? 0 : 4096)
    for (let x = 1; x <= 20; x++) read(x)
  }
  assert.equal(q.stats().switches, 2)
  for (let x = 21; x < 70; x++) read(x)
  assert.equal(q.stats().mode, 'events')
  assert.equal(q.stats().switches, 3)
})

test('a dense but unoptimizable workload stays off the event index', () => {
  const rows = [[{fixed: 0.25, units: 1}, {fixed: 7, units: 0}]]
  const q = compileScore(score, rows, 0)
  for(let x = 1; x < 20; x++) {
    q.setRate(x)
    assert.deepEqual([...q.winners()], expected(rows, x))
  }
  assert.equal(q.stats().switches, 0)
  assert.equal(q.stats().declined, 1)
})
