import test from 'node:test'
import assert from 'node:assert/strict'
import { runGuide } from './support/run-guide.mjs'

test('the README examples produce the published schedules and counterexample', () => {
  assert.deepEqual(runGuide('README.md'), [
    [{ winner: 0, lo: 1, hi: 16 }, { winner: 1, lo: 17, hi: 128 }],
    ['GPU', 4050], 0, { rate: 37, winner: 1 }, 0,
    true, { inputs: { network: 29, queue: 11 }, winner: 1 }
  ])
})
