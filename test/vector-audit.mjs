import test from 'node:test'
import assert from 'node:assert/strict'
import { compileVector } from '../dist/index.js'

test('fallback preserves the supplied point order across updates', () => {
  const score = (r, p) => Object.values(p).reduce((sum, n, i) => sum + n * r[i], 0)
  const rows = [[1, 0], [0, 1]]
  const domain = { y: [0, 5], x: [0, 5] }
  const initial = { x: 1, y: 3 }
  const q = compileVector(score, rows, initial, { domain })
  initial.x = 5
  assert.deepEqual(q.explain(), { winner: 0, radius: null, ranges: null, counterexample: null })
  q.setInputs({ y: 3, x: 1 })
  assert.equal(q.winner(), 1)
  const next = { x: 1, y: 3 }
  q.setInputs(next)
  next.y = 0
  assert.throws(() => q.setInputs({ y: 3, x: 6 }))
  assert.deepEqual(q.stability(domain), { winner: 0, stable: null, counterexample: null })
  q.replace(rows.toReversed())
  assert.equal(q.winner(), 1)
})

test('a domain requires exactly two bounds per axis, just like a stability query', () => {
  for (const x of [[0, 1, 2], [0], [], null]) {
    assert.throws(() => compileVector((r, p) => r.a * p.x, [{ a: 1 }], { x: 0 },
      { domain: { x } }), RangeError)
  }
})

test('a zero-score tie has a canonical radius of zero', () => {
  const q = compileVector((r, p) => r.a * p.x, [{ a: -1 }, { a: 1 }], { x: 0 },
    { domain: { x: [0, 1] }, kind: 'max' })
  assert.equal(q.explain().radius, 0)
})

test('vector certificates match BigInt pricing near the coefficient and coordinate limits', () => {
  const edge = 1_000_000_000
  const domain = { x: [edge - 3, edge], y: [-edge, 3 - edge], z: [-1, 1] }
  const start = { x: edge - 1, y: 1 - edge, z: 0 }
  const score = (r, p) => r.base + r.a * p.x + r.b * p.y + r.c * p.z
  // Every row ties at start. The first two hit the exact arithmetic limit.
  const row = (a, b, c) => ({ base: -(a * start.x + b * start.y), a, b, c })
  const rows = [row(0, 0, 2 ** 49), row(0, 0, -(2 ** 49)),
    row(281474, 0, 0), row(0, 281474, 0), row(-170000, -195000, 17)]
  const points = []
  for (let x = domain.x[0]; x <= domain.x[1]; x++) {
    for (let y = domain.y[0]; y <= domain.y[1]; y++) {
      for (let z = -1; z <= 1; z++) points.push({ x, y, z })
    }
  }
  const axes = Object.keys(domain)
  for (const kind of ['min', 'max']) {
    const q = compileVector(score, rows, start, { domain, kind })
    for (const book of [rows, rows.toReversed(), rows.slice(2)]) {
      if (book !== rows) q.replace(book)
      assert.ok(q.stats().optimized)
      // Derive all bounds from exact winners on the grid. No slope or slack formulas.
      const answers = points.map(p => {
        const costs = book.map(r => BigInt(r.base) + BigInt(r.a) * BigInt(p.x) +
          BigInt(r.b) * BigInt(p.y) + BigInt(r.c) * BigInt(p.z))
        const best = costs.reduce((a, b) => (kind === 'min' ? b < a : b > a) ? b : a)
        return { p, winner: costs.indexOf(best) }
      })
      for (const { p, winner } of answers) {
        q.setInputs(p)
        assert.equal(q.winner(), winner)
        const e = q.explain()
        const distance = t => Math.max(...axes.map(k => Math.abs(t[k] - p[k])))
        const other = answers.filter(t => t.winner !== winner)
        const nearest = Math.min(...other.map(t => distance(t.p)))
        assert.equal(e.radius, nearest - 1)
        if (nearest !== Infinity) {
          const c = e.counterexample
          assert.equal(distance(c.inputs), nearest)
          assert.ok(other.some(t => t.winner === c.winner && axes.every(k => t.p[k] === c.inputs[k])))
        }
        for (const axis of axes) {
          const fixed = axes.filter(k => k !== axis)
          const same = answers.filter(t => t.winner === winner && fixed.every(k => t.p[k] === p[k]))
          assert.deepEqual(e.ranges[axis], [same[0].p[axis], same.at(-1).p[axis]])
        }
        const box = Object.fromEntries(axes.map(k => [k, [p[k], domain[k][1]]]))
        const changed = other.some(t => axes.every(k => t.p[k] >= p[k]))
        assert.equal(q.stability(box).stable, !changed)
      }
    }
  }
})
