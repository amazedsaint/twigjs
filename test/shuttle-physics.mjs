import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compileScore } from '../dist/index.js'
import { aggregate, readShuttle, score } from '../examples/playground/shuttle-model.js'

const csv = name => readFileSync(new URL('../examples/data/' + name + '.csv', import.meta.url), 'utf8')
const runs = ['shuttle', 'mujoco', 'shuttle-2', 'shuttle-4'].map(name => readShuttle(csv(name)))
const [physx, mujoco] = runs

// Add individual move durations directly, without using aggregate() or score().
function replay(records, hz, offset, heavy) {
  const totals = Array(11).fill(0)
  for (const move of records) {
    if (move.hz !== hz || move.mm % 200 !== offset) continue
    const sets = move.kg === 6 ? heavy : 100 - heavy
    for (let n = 0; n < sets; n++) totals[(move.kd - 40) / 10] += move.settle
  }
  return totals
}

test('all four simulation sweeps agree with direct replay, including every interval', () => {
  const changes = [0, 0, 0, 0]
  let checked = 0, robust = 0, outsideModel = 0, finerChanges = 0
  for (const hz of [240, 480]) for (const offset of [0, 50]) {
    const rows = runs.map(data => aggregate(data, hz, offset))
    const plan = compileScore(score, rows, 0, { domain: [0, 100] })
    const bands = rows.map((_, i) => plan.intervals(i))
    for (let heavy = 0; heavy <= 100; heavy++) {
      plan.setRate(heavy)
      const times = runs.map(data => replay(data, hz, offset, heavy))
      const best = times.map(t => t.indexOf(Math.min(...t)))
      for (const [i, winner] of best.entries()) {
        assert.equal(rows[i][plan.winner(i)].kd, 40 + 10 * winner)
        assert.equal(bands[i].find(b => b.lo <= heavy && heavy <= b.hi)?.winner, winner)
        if (winner !== best[0]) changes[i]++
      }
      // Each of the 300 moves can cost the incumbent one more tick and
      // each rival one less. A 600-tick lead suffices only against later rows.
      const w = best[0]
      const worstTie = times[0][w] + 600
      if (times[0].every((t, i) => i === w || t > worstTie || (t === worstTie && i > w))) {
        robust++
        if (best[3] !== w) outsideModel++
      }
      if (best[2] !== best[3]) finerChanges++
      checked++
    }
  }
  assert.equal(checked, 404)
  assert.deepEqual(changes, [0, 1, 20, 29])
  assert.equal(robust, 367)
  assert.equal(outsideModel, 15)
  assert.equal(finerChanges, 9)
  const key = m => [m.hz, m.kd, m.kg, m.mm].join('/')
  const base = new Map(physx.map(m => [key(m), m.settle]))
  for (const [index, count, peak] of [[2, 232, 35], [3, 244, 48]]) {
    const errors = runs[index].map(m => Math.abs(m.settle - base.get(key(m))))
    assert.equal(errors.filter(e => e > 0).length, count)
    assert.equal(Math.max(...errors), peak)
  }
})

test('one tick on the 600 mm light move reverses the decision at 46 heavy sets', () => {
  const key = r => [r.hz, r.kd, r.kg, r.mm].join('/')
  const other = new Map(mujoco.map(r => [key(r), r.settle]))
  const changed = physx.filter(r => other.get(key(r)) !== r.settle)
  assert.equal(changed.length, 10)
  for (const r of changed) assert.equal(Math.abs(r.settle - other.get(key(r))), 1)

  const move = changed.find(r => key(r) === '480/80/2/600')
  assert.equal(move.settle, 254)
  assert.equal(other.get(key(move)), 253)
  // Substitute just this observation. The shift has 54 light sets.
  const patched = physx.map(r => r === move ? { ...r, settle: 253 } : r)
  for (const [data, gap] of [[physx, 2], [patched, -52], [mujoco, -52]]) {
    const t = replay(data, 480, 0, 46)
    assert.equal(t[4] - t[3], gap)
    assert.equal(t.indexOf(Math.min(...t)), gap > 0 ? 3 : 4)
  }
})

test('missing or duplicate shuttle moves cannot silently bias the selected gain', () => {
  const lines = csv('shuttle').trim().split(/\r?\n/)
  lines.pop()
  assert.throws(() => readShuttle(lines.join('\n')), /Incomplete/)
  lines.push(lines[1])
  assert.throws(() => readShuttle(lines.join('\n')), /duplicate/)
})
