import test from 'node:test'
import assert from 'node:assert/strict'
import { compileScore } from '../dist/index.js'

const score = (row, x) => row.a + row.b * x
const pair = t => [{ a: -t, b: 1 }, { a: 0, b: 0 }]

function check(plan, groups, rate, kind) {
  plan.setRate(rate)
  const all = plan.winners()
  for (let i = 0; i < groups.length; i++) {
    const costs = groups[i].map(row => score(row, rate))
    const expected = costs.indexOf(kind === 'min' ? Math.min(...costs) : Math.max(...costs))
    assert.equal(all[i], expected)
    assert.equal(plan.winner(i), expected)
    assert.equal(plan.explain(i).winner, expected)
  }
}

test('large jumps and single steps agree at shared boundaries after edits', () => {
  for (const kind of ['min', 'max']) {
    for (const low of [-1_000_000_000, 999_000_000]) {
      const t = low + 500_000, high = low + 1_000_000
      const groups = [pair(t), pair(t), pair(t), pair(t + 0.5), [{ a: 2, b: 0 }]]
      const plan = compileScore(score, groups, low, { strategy: 'events', domain: [low, high], kind })
      for (const revision of [pair(t - 1), pair(t + 0.5), pair(t), pair(high - 1)]) {
        groups[1] = revision
        plan.replace(1, revision)
        for (const rate of [high, low, t, t + 1, high, t - 1, t, t - 1, low, high - 1, high]) {
          check(plan, groups, rate, kind)
        }
      }
      assert.equal(plan.stats().repairs, 4)
      assert.equal(plan.stats().retained, 4)
      assert.equal(plan.intervals(3), null)
    }
  }
})

test('jumping across many switches lands on the exact interval in both directions', () => {
  const rows = Array.from({ length: 513 }, (_, c) => ({ a: c*c, b: -2*c }))
  const groups = [rows, rows.toReversed()]
  const plan = compileScore(score, groups, -400, { domain: [-4096, 4096], strategy: 'events' })
  for (const rate of [0, 256, 513, 512, 0, 4000, 257, -200, 512, 255, 254, 253]) {
    check(plan, groups, rate, 'min')
  }
  assert.equal(plan.stats().referenceCalls, 0)
})

test('auto uses sparse events on a wide domain and charges for every crossed boundary', () => {
  const groups = Array.from({ length: 64 }, () =>
    [0, 1000, 2000, 3000].map(c => ({ a: c*c, b: -2*c })))
  const plan = compileScore(score, groups, 0, { domain: [0, 1_000_000], promoteAfter: 2 })
  const read = x => check(plan, groups, x, 'min')
  for (const x of [0, 1, 2, 3]) read(x)
  assert.equal(plan.stats().mode, 'events')
  // Each jump crosses 192 boundaries. The following single step must count
  // as a costly round too, even though the jump skipped the event buckets.
  for (const x of [1_000_000, 999_999, 0]) read(x)
  assert.equal(plan.stats().mode, 'events')
  read(1)
  assert.equal(plan.stats().mode, 'demand')
  assert.equal(plan.stats().switches, 2)
})
