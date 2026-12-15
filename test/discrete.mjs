import test from 'node:test'
import assert from 'node:assert/strict'
import { compileDiscrete } from '../dist/index.js'

test('each input agrees with an exhaustive min or max, including ties and gaps', () => {
  let seed = 714
  const random = n => Math.floor(((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32) * n)
  for (let trial = 0; trial < 100; trial++) {
    const lo = -1 - random(64), size = 2 + random(64)
    // Every candidate declines the first input and ties on the second.
    const rows = Array.from({ length: 2 + random(12) }, () =>
      [null, -1, ...Array.from({ length: size - 2 }, () => random(4) ? random(7) - 3 : null)])
    for (const kind of ['min', 'max']) {
      const plan = compileDiscrete((row, x) => row[x - lo], rows, [lo, lo + size - 1], { kind })
      const table = plan.copyTable()
      const ranges = []
      for (let i = 0; i < size; i++) {
        const x = lo + i
        const scores = rows.map(row => row[i])
        const valid = scores.filter(score => score !== null)
        const winner = valid.length ? scores.indexOf(Math[kind](...valid)) : null
        assert.equal(plan.winner(x), winner)
        assert.equal(table[i], winner ?? -1)
        if (ranges.at(-1)?.winner === winner) ranges.at(-1).hi = x
        else ranges.push({ lo: x, hi: x, winner })
      }
      assert.deepEqual(plan.intervals(), ranges)
    }
  }
})

test('only successful builds count, and saved tables survive replacements', () => {
  let calls = 0
  const score = (row, x) => {
    calls++
    if (row === 'broken' && x === 1) throw Error('missing reading')
    return row === 'broken' ? -10 : row * x
  }
  const plan = compileDiscrete(score, [1, -1], [-1, 1])
  const saved = plan.copyTable()
  const ranges = plan.intervals()
  plan.copyTable().fill(-1)
  plan.intervals()[0].winner = 42
  assert.equal(plan.winner(-1), 0)
  assert.equal(plan.intervals()[0].winner, 0)
  assert.equal(calls, 6)
  assert.equal(plan.evaluations, calls)

  plan.replace([2])
  assert.equal(calls, 9)
  assert.equal(plan.evaluations, calls)
  assert.deepEqual([...saved], [0, 0, 1])
  assert.deepEqual(ranges, [{ lo: -1, hi: 0, winner: 0 }, { lo: 1, hi: 1, winner: 1 }])
  assert.throws(() => plan.replace([2, 'broken']), /missing reading/)
  assert.equal(calls, 15)
  assert.equal(plan.evaluations, 9)
  assert.deepEqual([...plan.copyTable()], [0, 0, 0])
  assert.equal(plan.winner(-1), 0)
  plan.replace([-1, 1])
  assert.equal(plan.evaluations, 15)
  assert.deepEqual([...plan.copyTable()], [1, 0, 0])
})

test('the last row and the gap sentinel fit across signed table width changes', () => {
  const plan = compileDiscrete((r, x) => x === -2 ? null : -r, [0], [-2, -1])
  for (const [count, Type] of [[128, Int8Array], [129, Int16Array],
    [32768, Int16Array], [32769, Int32Array], [1, Int8Array]]) {
    plan.replace(Array.from({ length: count }, (_, i) => i))
    assert.deepEqual(plan.copyTable(), new Type([-1, count - 1]))
    assert.equal(plan.winner(-2), null)
    assert.equal(plan.winner(-1), count - 1)
  }
})

test('singleton domains include either signed 32-bit endpoint', () => {
  for (const x of [-2147483648, 2147483647]) {
    const plan = compileDiscrete(() => null, [0], [x, x])
    assert.deepEqual(plan.intervals(), [{ lo: x, hi: x, winner: null }])
    assert.equal(plan.winner(x), null)
    assert.throws(() => plan.winner(x - 1), RangeError)
    assert.throws(() => plan.winner(x + 1), RangeError)
  }
})

test('reject invalid domains, rows, scores and queries', () => {
  const score = r => r
  for (const domain of [null, [1], [1, 2, 3], [1, 0], [0.5, 1], [0, NaN],
    [-2147483649, -2147483648], [2147483647, 2147483648], [0, 1_000_000]]) {
    assert.throws(() => compileDiscrete(score, [1], domain), RangeError)
  }
  assert.throws(() => compileDiscrete(score, [1], [0, 1], { kind: 'sum' }), RangeError)
  assert.throws(() => compileDiscrete(score, [1, 2, 3], [1, 1_000_000]), RangeError)
  const plan = compileDiscrete(score, [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER], [0, 1])
  assert.throws(() => plan.replace([]), RangeError)
  assert.throws(() => plan.replace(new Array(2)), TypeError)
  for (const bad of [NaN, Infinity, 0.5, '1', undefined, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => plan.replace([bad]), RangeError)
    assert.throws(() => plan.winner(bad), RangeError)
  }
  assert.equal(plan.evaluations, 4)
  assert.deepEqual([...plan.copyTable()], [0, 0])
})
