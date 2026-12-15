import test from 'node:test'
import assert from 'node:assert/strict'
import { compileVector } from '../dist/index.js'

test('a delay budget can include a tie and still favor the remote worker', () => {
  const workers = [{ fixed: 9, remote: 1 }, { fixed: 48, remote: 0 }]
  const time = (w, p) => w.fixed + w.remote * (p.network + p.queue)
  const job = compileVector(time, workers, { network: 24, queue: 8 },
    { domain: { network: [0, 100], queue: [0, 50] } })
  const before = job.explain()
  const safe = { network: [20, 29], queue: [7, 10] }
  assert.deepEqual(job.stability(safe), { winner: 0, stable: true, counterexample: null })
  // Only one point in this box makes local processing faster.
  const risk = { network: [24, 28], queue: [8, 12] }
  assert.deepEqual(job.stability(risk), {
    winner: 0, stable: false, counterexample: { inputs: { network: 28, queue: 12 }, winner: 1 }
  })
  assert.deepEqual(job.explain(), before)
  job.replace([workers[0], { ...workers[1], fixed: 50 }])
  assert.deepEqual(job.stability(risk), { winner: 0, stable: true, counterexample: null })
})

const score = (r, p) => r.a * p.x + r.b * p.y
const rows = [{ a: 0, b: 0 }, { a: 2, b: -1 }, { a: -1, b: 2 }, { a: -2, b: -1 }]
const domain = { x: [-2, 2], y: [-1, 1] }
const start = { x: 1, y: 0 }

test('every sub-box agrees with enumeration, even when it excludes the current input', () => {
  function* intervals([lo, hi]) {
    for (let a = lo; a <= hi; a++) for (let b = a; b <= hi; b++) yield [a, b]
  }
  for (const kind of ['min', 'max']) {
    const q = compileVector(score, rows, start, { domain, kind })
    const points = []
    for (let x = -2; x <= 2; x++) for (let y = -1; y <= 1; y++) {
      const inputs = { x, y }
      const values = rows.map(r => score(r, inputs))
      points.push({ inputs, winner: values.indexOf(Math[kind](...values)) })
    }
    for (const { inputs, winner } of points) {
      q.setInputs(inputs)
      for (const x of intervals(domain.x)) for (const y of intervals(domain.y)) {
        const result = q.stability({ y, x })
        const changes = points.filter(p => p.winner !== winner &&
          x[0] <= p.inputs.x && p.inputs.x <= x[1] && y[0] <= p.inputs.y && p.inputs.y <= y[1])
        assert.equal(result.winner, winner)
        assert.equal(result.stable, changes.length === 0)
        if (changes.length === 0) assert.equal(result.counterexample, null)
        else assert.ok(changes.some(p => p.winner === result.counterexample.winner &&
          p.inputs.x === result.counterexample.inputs.x && p.inputs.y === result.counterexample.inputs.y))
      }
      assert.equal(q.winner(), winner)
    }
  }
})

test('unsupported scores and fractional coefficients keep the current choice without a guarantee', () => {
  const nonlinear = (r, p) => r.a * p.x * p.x + r.b * p.y
  const unknown = { winner: 3, stable: null, counterexample: null }
  assert.deepEqual(compileVector(nonlinear, rows, start, { domain }).stability(domain), unknown)
  const q = compileVector(score, rows, start, { domain })
  q.replace([...rows, { a: 0.5, b: 0 }])
  assert.deepEqual(q.stability(domain), unknown)
  q.replace(rows)
  assert.equal(q.stability(domain).stable, false)
})

test('malformed or out-of-domain boxes throw without moving the current point', () => {
  const q = compileVector(score, rows, start, { domain })
  const before = q.explain()
  for (const y of [[-2, 0], [0, 2], [1, 0], [0.5, 1], [0, NaN], [0], [-1, 0, 1], null]) {
    assert.throws(() => q.stability({ x: domain.x, y }))
  }
  for (const box of [{ x: domain.x }, { ...domain, z: [0, 0] }, { x: domain.x, z: [0, 0] }]) {
    assert.throws(() => q.stability(box))
  }
  assert.deepEqual(q.explain(), before)
})

test('a verified box extends reuse, is copied and expires on replacement', () => {
  const cost = (w, p) => w.base + w.network * p.delay + w.queue * p.wait
  const remote = { base: 9, network: 1, queue: 1 }
  const local = { base: 48, network: 0, queue: 0 }
  const q = compileVector(cost, [remote, local], { delay: 24, wait: 8 },
    { domain: { delay: [0, 100], wait: [0, 50] } })
  const budget = { delay: [20, 29], wait: [7, 10] }
  assert.equal(q.stability(budget).stable, true)
  budget.delay[1] = 99
  const before = q.stats()
  q.setInputs({ delay: 29, wait: 10 }) // Outside the original radius of 3.
  assert.equal(q.winner(), 0)
  assert.equal(q.stats().scans, before.scans)
  assert.equal(q.stats().reuses, before.reuses + 1)
  q.setInputs({ delay: 30, wait: 10 })
  assert.equal(q.winner(), 1)
  q.setInputs({ delay: 29, wait: 10 })
  q.replace([remote, { ...local, base: 47 }])
  assert.equal(q.winner(), 1)
})
