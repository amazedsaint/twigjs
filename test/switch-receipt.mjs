import test from 'node:test'
import assert from 'node:assert/strict'
import { compileSwitchReceipt } from '@twigjs/decision/quant'
import { runGuide } from './support/run-guide.mjs'

test('the guide can restore a branch and try an alternative ending', () => {
  assert.deepEqual(runGuide('docs/receipts.md'), [{ score: 4, index: 2 }, [5, 3], [2, -2]])
})

// Explicitly run all possible starts, grouping them by observed score.
function check(deltas, p) {
  const plan = compileSwitchReceipt(deltas, p)
  const buckets = Array.from({ length: 2*p+1 }, () => [])
  for (let x = -p; x <= p; x++) {
    let score = x
    for (const d of deltas) score = Math.min(p, Math.max(-p, score+d))
    buckets[p+score].push(x)
  }
  const sums = [0]
  for (const d of deltas) sums.push(sums.at(-1) + d)
  const m = Math.min(...sums), M = Math.max(...sums)
  const nonempty = buckets.filter(b => b.length)
  if (M - m >= 2*p) {
    assert.equal(nonempty.length, 1)
    assert.equal(nonempty[0].length, 2*p+1)
  } else {
    assert.equal(nonempty[0].length, 1-m)
    assert.equal(nonempty.at(-1).length, 1+M)
    assert.equal(nonempty.length, 2*p+1-(M-m))
  }
  for (let y = -p; y <= p; y++) {
    const starts = buckets[p+y]
    assert.equal(plan.count(y), starts.length)
    if (starts.length === 0) continue
    const bits = plan.bits(y)
    assert.ok(Number.isInteger(bits) && bits >= 0)
    assert.ok(2 ** bits >= starts.length)
    if (bits) assert.ok(2 ** (bits-1) < starts.length)
    for (const [index, x] of starts.entries()) {
      const saved = plan.run(x)
      assert.equal(saved.score, y)
      assert.equal(saved.index, index)
      assert.equal(plan.restore(saved), x)
    }
  }
}

test('all changes from -2 to 2 through length five recover every start with minimum width', () => {
  for (let n = 0; n <= 5; n++) {
    for (let code = 0; code < 5 ** n; code++) {
      const deltas = Array.from({ length: n }, (_, t) => Math.floor(code / (5 ** t)) % 5 - 2)
      for (let p = 1; p <= 5; p++) check(deltas, p)
    }
  }
})

test('equal output widths can require different receipt widths', () => {
  function widths(deltas) {
    const plan = compileSwitchReceipt(deltas, 4)
    const outputs = Array.from({length: 9}, (_, i) => i - 4).filter(plan.count)
    return [outputs.at(-1) - outputs[0], Math.max(...outputs.map(plan.bits))]
  }
  assert.deepEqual(widths([4]), [4,3])
  assert.deepEqual(widths([-2,4]), [4,2])
})

test('an output independent of the start needs the largest receipt', () => {
  for (const length of [8, 1008]) {
    const plan = compileSwitchReceipt(Array(length).fill(1), 4)
    assert.equal(plan.count(4), 9)
    assert.equal(plan.bits(4), 4)
    assert.deepEqual(plan.run(-4), { score: 4, index: 0 })
    assert.deepEqual(plan.run(4), { score: 4, index: 8 })
  }
  const reversed = compileSwitchReceipt([8, -6], 4)
  assert.equal(reversed.count(-2), 9)
  assert.equal(reversed.restore({ score: -2, index: 6 }), 2)
})

test('counts just above powers of two have exact widths even at the arithmetic limit', () => {
  const limit = 2 ** 48
  for (const sign of [-1, 1]) {
    const p = sign * limit
    const plan = compileSwitchReceipt([p], limit)
    assert.equal(plan.count(p), limit+1)
    assert.equal(plan.bits(p), 49)
    assert.equal(plan.bits(0), 0)
    assert.equal(plan.restore(plan.run(p)), p)
    assert.equal(plan.restore(plan.run(-p)), -p)
    const exact = compileSwitchReceipt([sign * (limit-1)], limit)
    assert.equal(exact.count(p), limit)
    assert.equal(exact.bits(p), 48)
  }
})

test('scores snapshot the input and reject impossible receipts', () => {
  const source = [-1,5]
  const plan = compileSwitchReceipt(source, 4)
  source.fill(0)
  assert.equal(plan.count(4), 5)
  assert.equal(plan.count(0), 0)
  assert.throws(() => plan.bits(0), RangeError)
  assert.deepEqual(plan.run(-0), { score: 4, index: 0 })
  assert.equal(plan.restore(JSON.parse(JSON.stringify(plan.run(2)))), 2)
  for (const x of [-5, 5, NaN, 0.5, '1', null]) {
    for (const fn of [plan.count, plan.bits, plan.run]) assert.throws(() => fn(x), RangeError)
  }
  for (const r of [null, {}, { score: 0, index: 0 }, { score: 2, index: 1 },
    { score: 4, index: -1 }, { score: 4, index: 5 }, { score: 4, index: 2.1 },
    { score: 5, index: 0 }, { score: -0.5, index: 0 }]) {
    assert.throws(() => plan.restore(r), RangeError)
  }
  for (const penalty of [0, -1, 1.5, NaN, 2 ** 48 + 1]) {
    assert.throws(() => compileSwitchReceipt([], penalty), RangeError)
  }
  for (const bad of [null, '1', Array(2_000_001), [1.5], [Infinity], [NaN], [2 ** 48, -1]]) {
    assert.throws(() => compileSwitchReceipt(bad, 1), RangeError)
  }
})
