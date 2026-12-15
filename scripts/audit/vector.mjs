// Enumerate points in small boxes and compare cached decisions with exact prices.
import { compileVector } from '@twigjs/decision'
import assert from 'node:assert/strict'
let seed = 0x15ad66aa

function draw(n) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed * n / 2 ** 32) }
const counts = { books: 0, points: 0, queries: 0, explanations: 0, boxes: 0, stable: 0, unstable: 0, cornerWitnesses: 0 }
for (const dim of [1, 2, 3, 4, 5, 6, 64]) {
  const axes = Array.from({ length: dim }, (_, i) => 'u' + i)
  const score = Function('r', 'p', 'return r.base+' + axes.map(k => 'p.' + k + '*r.' + k).join('+'))
  for (let n = 0; n < (dim === 64 ? 12 : 100); n++) {
    const domain = {}, origin = {}
    let points = [{}]
    for (const [i, k] of axes.entries()) {
      const width = i < 6 ? draw(3) : 0
      const lo = [-1e9, -2, 0, 1e9 - width][draw(4)]
      const hi = lo + width
      domain[k] = [lo, hi]
      origin[k] = lo + draw(width + 1)
      points = points.flatMap(p => Array.from({ length: width + 1 }, (_, j) => ({ ...p, [k]: lo + j })))
    }
    const book = () => Array.from({ length: 2 + draw(11) }, () => {
      const row = { base: 0 }
      for (const k of axes) {
        const scale = Math.max(1, ...domain[k].map(Math.abs))
        const b = Math.floor((2 ** 49) / (2.05 * dim * scale))
        row[k] = draw(2 * b) - b
        row.base -= row[k] * origin[k]
      }
      row.base += draw(6) === 0 ? draw(100) - 50 : 0
      return row
    })
    const kind = n % 2 === 0 ? 'min' : 'max'
    let current = book()
    const q = compileVector(score, current, origin, { domain, kind })
    for (let step = 0; step < 5; step++) {
      if (step === 1 || step === 3) current = current.toReversed()
      if (step === 2 || step === 4) current = book()
      if (step) q.replace(current)
      assert.equal(q.stats().optimized, true)
      ++counts.books
      const lifted = current.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, BigInt(v)])))
      const grid = points.map(p => {
        const prices = lifted.map(r => axes.reduce((x, k) => x + r[k] * BigInt(p[k]), r.base))
        const top = prices.reduce((a, b) => (kind === 'min' ? a <= b : a >= b) ? a : b)
        return { p, winner: prices.indexOf(top) }
      })
      counts.points += grid.length
      for (const { p, winner } of grid) {
        ++counts.queries
        q.setInputs(p)
        assert.equal(q.winner(), winner)
      }
      for (let j = 0; j < Math.min(10, grid.length); j++) {
        ++counts.queries
        const { p, winner } = grid[draw(grid.length)]
        q.setInputs(p)
        const e = q.explain()
        ++counts.explanations
        assert.equal(e.winner, winner)
        const changes = grid.filter(t => t.winner !== winner)
        const dist = a => Math.max(...axes.map(k => Math.abs(a[k] - p[k])))
        const nearest = Math.min(...changes.map(t => dist(t.p)))
        assert.equal(e.radius, nearest - 1)
        if (nearest === Infinity) assert.equal(e.counterexample, null)
        else {
          const c = e.counterexample
          assert.equal(dist(c.inputs), nearest)
          assert.ok(changes.some(t => t.winner === c.winner && axes.every(k => t.p[k] === c.inputs[k])))
        }
        for (const k of axes) {
          const same = grid.filter(t => t.winner === winner && axes.every(i => i === k || t.p[i] === p[i]))
          assert.deepEqual(e.ranges[k], [same[0].p[k], same.at(-1).p[k]])
        }
        const box = {}
        for (const [k, [lo, hi]]of Object.entries(domain)) {
          const l = lo + draw(hi - lo + 1)
          box[k] = [l, l + draw(hi - l + 1)]
        }
        const inside = t => axes.every(k => box[k][0] <= t[k] && t[k] <= box[k][1])
        const stable = !changes.some(t => inside(t.p))
        const actual = q.stability(box)
        ++counts.boxes
        assert.equal(actual.winner, winner)
        assert.equal(actual.stable, stable)
        if (stable) {
          ++counts.stable
          assert.equal(actual.counterexample, null)
        } else {
          ++counts.unstable
          const c = actual.counterexample
          assert.ok(inside(c.inputs))
          assert.ok(changes.some(t => t.winner === c.winner && axes.every(k => t.p[k] === c.inputs[k])))
          ++counts.cornerWitnesses
        }
      }
    }
  }
}
export default counts
