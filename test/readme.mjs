import test from 'node:test'
import assert from 'node:assert/strict'
import { runGuide } from './support/run-guide.mjs'

test('the processor guide reproduces the CPU and GPU boundaries', () => {
  assert.deepEqual(runGuide('docs/processors.md'), [
    [{ winner: 0, lo: 1, hi: 16 }, { winner: 1, lo: 17, hi: 128 }],
    ['GPU', 4050], 0, { rate: 37, winner: 1 }, 0,
    true, { inputs: { network: 29, queue: 11 }, winner: 1 }
  ])
})

test('the README timings come from the default shuttle run', () => {
  const checks = `
    const { readFileSync } = await import('node:fs')
    const { readShuttle, aggregate } = await import('./examples/playground/shuttle-model.js')
    const data = readShuttle(readFileSync('examples/data/shuttle.csv', 'utf8'))
    assert.deepEqual(rows, aggregate(data, 240, 0))
    assert.equal(shift.stats().referenceCalls, 0)
    for (let h = 0; h <= 100; h++) {
      shift.setRate(h)
      assert.equal(shift.winner(0), fastest(rows, h))
      assert.equal(rows[shift.winner(0)].kd === 90, h === 47 || h === 48)
    }
    assert.equal(rows[fastest(rows, 45)].kd, 70)
    assert.equal(rows[fastest(rows, 50)].kd, 100)
  `
  assert.deepEqual(runGuide('README.md', checks), [
    90, [0, 46, 70], [47, 48, 90], [49, 54, 100], [55, 100, 120], 90, [49, 100]
  ])
})

test('the robotics guide uses the recorded peaks to limit overshoot', () => {
  const checks = `
    assert.deepEqual(rows.map(r => r.kd), [110, 120, 130, 140])
    assert.deepEqual(shortlist.map(r => r.kd), [130, 140])
    assert.equal(profiles.find(r => r.kd === 90).peakUm, 34607)
    assert.equal(time(rows[1], 40) - time(rows[0], 40), 60)
    assert.equal(time(rows[1], 41) - time(rows[0], 41), -86)
  `
  assert.deepEqual(runGuide('docs/robotics.md', checks), [
    120, [{ winner: 0, lo: 0, hi: 40 }, { winner: 1, lo: 41, hi: 100 }], 130
  ])
})
