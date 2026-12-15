import test from 'node:test'
import assert from 'node:assert/strict'
import { runGuide } from './support/run-guide.mjs'

test('API examples use current rows and keep a box query separate from setInputs', () => {
  assert.deepEqual(runGuide('docs/api.md'), [
    { winner: 1, rate: 5, lo: 5, hi: 64, below: { rate: 4, winner: 0 }, above: null },
    'Nearby',
    [{ winner: 0, lo: 1, hi: 6 }, { winner: 1, lo: 7, hi: 64 }],
    ['Nearby', 108],
    {
      winner: 0, radius: 1, ranges: { lift: [0, 15], crossing: [4, 20] },
      counterexample: { inputs: { lift: 12, crossing: 4 }, winner: 1 }
    },
    true, { lift: 12, crossing: 4 }, 0, 1,
    1, 0
  ])
})

test('the planner guide keeps the original snapshot and the poster boundary', () => {
  assert.deepEqual(runGuide('docs/planner.md'), [
    [1, 0], 960, [2700, 0], [2710, 1], [1, 0], 1080,
    { rate: 81, winner: 1 }, { rate: 91, winner: 1 }
  ])
})

test('the fare guide distinguishes a selector mismatch from a numeric fallback', () => {
  assert.deepEqual(runGuide('docs/recognition.md'), [
    1, null, { kind: 'unsupported', reason: 'require strict < or >, with first-index ties' },
    'min', { rate: 13, winner: 1 }, true, null, 1, 1
  ])
})

test('the compression guide reproduces the recorded crossover after repricing', () => {
  assert.deepEqual(runGuide('docs/systems.md'), [1, 6, 0, { rate: 9, winner: 1 }])
})
