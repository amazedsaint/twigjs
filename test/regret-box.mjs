import assert from 'node:assert/strict'
import test from 'node:test'
import { checkRegretBox } from '../dist/regret-box.js'

// Direct definition. For each action try every alternative in every scenario.
function choose(losses) {
  const regrets = losses.map(row => Math.max(...row.map((loss, s) =>
    Math.max(...losses.map(alt => loss - alt[s])))))
  return regrets.indexOf(Math.min(...regrets))
}

test('the same scenario benchmark must apply to both sides of a comparison', () => {
  // The third action can make the first regret as high as 5, or the second
  // regret as low as 1. Those two events cannot occur in the same matrix.
  const bounds = [[[5, 5], [0, 0]], [[6, 6], [0, 0]], [[0, 5], [10, 10]]]
  assert.deepEqual(checkRegretBox(0, bounds), { stable: true, counterexample: null })

  // Both the all-low and all-high matrices pick action zero. A mixed corner flips it.
  const mixed = [[[0, 2]], [[0, 2]]]
  const result = checkRegretBox(0, mixed)
  assert.equal(result.stable, false)
  assert.deepEqual(result.counterexample, { losses: [[2], [0]], winner: 1 })

  // Action one can defeat action zero, but action two beats both.
  assert.equal(checkRegretBox(0, [[[10, 10]], [[5, 5]], [[1, 1]]]).counterexample.winner, 2)
})

test('all integer matrices in small boxes agree, including interior points and ties', () => {
  const full = [[-1, -1], [-1, 0], [-1, 1], [0, 0], [0, 1], [1, 1]]
  const short = [[-1, -1], [-1, 1], [1, 1]]
  let boxes = 0, matrices = 0
  for (const [height, width, pairs] of [[2, 2, full], [3, 2, short], [2, 3, short]]) {
    for (let code = 0; code < pairs.length ** (height * width); code++) {
      let q = code
      const bounds = Array.from({ length: height }, () => Array.from({ length: width }, () => {
        const pair = pairs[q % pairs.length]
        q = Math.floor(q / pairs.length)
        return pair
      }))
      const possible = new Set()
      const losses = bounds.map(row => row.map(() => 0))
      function visit(pos) {
        if (pos === height * width) {
          possible.add(choose(losses))
          matrices++
          return
        }
        const i = Math.floor(pos / width), s = pos % width
        const [lo, hi] = bounds[i][s]
        for (let n = lo; n <= hi; n++) {
          losses[i][s] = n
          visit(pos + 1)
        }
      }
      visit(0)
      boxes++
      for (let i = 0; i < height; i++) {
        const { stable, counterexample } = checkRegretBox(i, bounds)
        assert.equal(stable, possible.size === 1 && possible.has(i))
        if (stable) assert.equal(counterexample, null)
        else {
          assert.notEqual(counterexample.winner, i)
          assert.equal(choose(counterexample.losses), counterexample.winner)
          for (let a = 0; a < height; a++) for (let s = 0; s < width; s++) {
            assert.ok(bounds[a][s].includes(counterexample.losses[a][s]))
          }
        }
      }
    }
  }
  assert.equal(boxes, 2754)
  assert.equal(matrices, 41250)
})

test('one action, large signed costs and earlier ties', () => {
  const n = 2 ** 49
  assert.equal(checkRegretBox(0, [[[-n, n]]]).stable, true)
  const same = [[[-n, -n], [n, n]], [[-n, -n], [n, n]]]
  assert.equal(checkRegretBox(0, same).stable, true)
  assert.equal(checkRegretBox(1, same).counterexample.winner, 0)
  const close = [[[-n, -n], [n, n]], [[n - 1, n - 1], [-n, -n]]]
  assert.equal(checkRegretBox(1, close).stable, true)
})

test('reject malformed bounds before searching for a counterexample', () => {
  for (const i of [-1, 1, 0.1, '0', NaN, Infinity]) {
    assert.throws(() => checkRegretBox(i, [[[0, 0]]]), RangeError)
  }
  for (const input of [null, {}, [], [[]], [null], [[null]], [[[]]], [[[0]]], [[[2, 1]]],
    new Array(1), [new Array(1)], [[[0, 0, 0]]], [[[0, 0]], []], [[[0, 0]], [[0, 0]], [[0, NaN]]],
    [[[null, 0]]], [[[0, '1']]], [[[0, Infinity]]], [[[-0.5, 1]]],
    [[[-(2 ** 49) - 1, 0]]], [[[0, 2 ** 49 + 1]]]]) {
    assert.throws(() => checkRegretBox(0, input), RangeError)
  }
})
