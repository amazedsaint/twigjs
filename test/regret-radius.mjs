import test from 'node:test'
import assert from 'node:assert/strict'
import { regretRadius, checkRegretBox } from '@twigjs/decision/quant'

// Direct definition, independent of the radius formula and box checker.
function choose(matrix) {
  const losses = matrix.map(row => row.map(BigInt))
  const regrets = losses.map(row => {
    let worst = 0n
    for (const other of losses) for (let s = 0; s < row.length; s++) {
      const gap = row[s] - other[s]
      if (gap > worst) worst = gap
    }
    return worst
  })
  return regrets.indexOf(regrets.reduce((a,b) => a < b ? a : b))
}

function check(matrix) {
  const { winner, radius, counterexample } = regretRadius(matrix)
  assert.equal(winner, choose(matrix))
  assert.ok(Number.isSafeInteger(radius) && radius >= 0)
  assert.notEqual(counterexample.winner, winner)
  assert.equal(choose(counterexample.losses), counterexample.winner)
  const deviations = matrix.flatMap((row,i) =>
    row.map((price,s) => Math.abs(counterexample.losses[i][s] - price)))
  assert.equal(Math.max(...deviations), radius + 1)
  return { winner, radius }
}

test('on the invoice, independent errors of 200 leave half cover best', () => {
  const matrix = [[3000, -2000], [1600, -900], [200, 200]]
  assert.deepEqual(check(matrix), { winner: 1, radius: 200 })
  assert.equal(regretRadius(matrix).counterexample.winner, 2)
  // Row order decides how much of the last unit is safe.
  assert.equal(check([[0], [4]]).radius, 2)
  assert.equal(check([[4], [0]]).radius, 1)
  assert.equal(check([[0], [0]]).radius, 0)
})

test('the integer radius matches every independent perturbation of 81 two-row matrices', () => {
  // Inputs are -1, 0, 1. Two ticks always suffice to put a rival strictly
  // below the winner in every column. Visit interior points as well.
  for (let t = 0; t < 81; t++) {
    const values = [1, 3, 9, 27].map(d => Math.floor(t / d) % 3 - 1)
    const matrix = [values.slice(0, 2), values.slice(2)]
    const { winner, radius } = check(matrix)
    let first = Infinity
    for (let z = 0; z < 625; z++) {
      const delta = [1, 5, 25, 125].map(d => Math.floor(z / d) % 5 - 2)
      const moved = values.map((v,i) => v + delta[i])
      if (choose([moved.slice(0, 2), moved.slice(2)]) !== winner) {
        first = Math.min(first, Math.max(...delta.map(Math.abs)))
      }
    }
    assert.equal(radius, first - 1)
  }
})

test('the box check changes exactly one tick beyond the radius for mixed menus', () => {
  let seed = 1729
  function pick(n) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return Math.floor(seed / 2 ** 32 * n)
  }
  for (let t = 0; t < 200; t++) {
    const n = 3 + pick(7), m = 2 + pick(6)
    const matrix = Array.from({ length: n }, () =>
      Array.from({ length: m }, () => pick(201) - 100))
    const { winner, radius } = check(matrix)
    for (const e of [radius, radius + 1]) {
      const box = matrix.map(row => row.map(v => [v-e, v+e]))
      assert.equal(checkRegretBox(winner, box).stable, e === radius)
    }
  }
})

test('a witness may extend beyond the input budget without losing integer precision', () => {
  const b = 2 ** 49
  assert.deepEqual(regretRadius([[-b, b]]), { winner: 0, radius: Infinity, counterexample: null })
  const matrix = [[-b], [b], [b]]
  assert.equal(check(matrix).radius, b)
  assert.equal(regretRadius(matrix).counterexample.losses[2][0], 2*b + 1)
  assert.equal(check([[b], [-b]]).radius, b - 1)
})

test('invalid loss matrices fail before ranking', () => {
  for (const invalid of [null, {}, [], [[]], [null], [[0], []], [[1], [2, 3]], [new Array(2)],
    [['1']], [[null]], [[1.5]], [[Infinity]], [[NaN]], [[2 ** 49 + 1]], [[-(2 ** 49) - 1]]]) {
    assert.throws(() => regretRadius(invalid), RangeError)
  }
})
