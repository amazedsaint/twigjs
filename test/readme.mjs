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

test('the README shuttle loop uses the measured shortlists and switches at 41', () => {
  const checks = `
    const { readFileSync } = await import('node:fs')
    const samples = readFileSync('examples/data/shuttle.csv', 'utf8').trim().split('\\n')
      .slice(1).map(line => line.split(',').map(Number))
    function eligible(um) {
      const controls = []
      for (let kd = 40; kd <= 140; kd += 10) {
        const moves = samples.filter(([hz, k, , mm]) =>
          hz === 240 && k === kd && [200, 400, 600].includes(mm))
        if (moves.some(m => m[5] > um)) continue
        const sum = kg => moves.reduce((t, m) => t + (m[2] === kg ? m[4] : 0), 0)
        controls.push({kd, light: sum(2), heavy: sum(6)})
      }
      return controls
    }
    assert.deepEqual(rows, eligible(10000))
    assert.deepEqual(shortlist, eligible(1000))
    const delta = h => rows.slice(0, 2).map(r => r.light * (100 - h) + r.heavy * h)
      .reduce((a, b) => b - a)
    assert.equal(delta(40), 60)
    assert.equal(delta(41), -86)
    assert.equal(shift.stats().referenceCalls, 1)
  `
  assert.deepEqual(runGuide('README.md', checks), [
    [{ winner: 0, lo: 0, hi: 40 }, { winner: 1, lo: 41, hi: 100 }],
    120, 130
  ])
})
