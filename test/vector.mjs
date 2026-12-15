import test from 'node:test'
import assert from 'node:assert/strict'
import { compileVector } from '../dist/index.js'

const bid = (base, a, b) => ({ base, a, b })
const cost = (row, p) => row.base + row.a * p.x + row.b * p.y
const origin = { x: 0, y: 0 }
const box = { x: [-3, 3], y: [-4, 4] }

function direct(rows, score, kind, point) {
  const values = rows.map(row => score(row, point))
  return values.indexOf((kind === 'min' ? Math.min : Math.max)(...values))
}

function grid(domain) {
  let points = [{}]
  for (const [key, [lo, hi]] of Object.entries(domain)) {
    points = points.flatMap(p => Array.from({ length: hi - lo + 1 }, (_, i) =>
      ({ ...p, [key]: lo + i })))
  }
  return points
}

// Compute every answer first. No coefficients, bounds or candidate sets from
// the optimizer enter this reference calculation.
function checkBox(q, rows, score, kind, domain) {
  const keys = Object.keys(domain)
  const answers = grid(domain).map(point =>
    ({ point, index: direct(rows, score, kind, point) }))

  for (const { point, index } of answers) {
    q.setInputs(point)
    assert.equal(q.winner(), index)
    const e = q.explain()
    assert.equal(e.winner, index)
    const distance = p => Math.max(...keys.map(k => Math.abs(p[k] - point[k])))
    let nearest = Infinity
    for (const other of answers) {
      if (other.index !== index) nearest = Math.min(nearest, distance(other.point))
    }
    assert.equal(e.radius, nearest - 1)
    if (nearest === Infinity) {
      assert.equal(e.counterexample, null)
    } else {
      const { inputs, winner } = e.counterexample
      for (const k of keys) {
        const [lo, hi] = domain[k]
        assert.ok(Number.isInteger(inputs[k]) && lo <= inputs[k] && inputs[k] <= hi)
      }
      assert.equal(distance(inputs), nearest)
      assert.notEqual(winner, index)
      assert.equal(winner, direct(rows, score, kind, inputs))
    }

    for (const k of keys) {
      // Hold the other inputs fixed and walk to the first losing value.
      const same = value => direct(rows, score, kind, { ...point, [k]: value }) === index
      let low = point[k], high = point[k]
      while (low > domain[k][0] && same(low - 1)) low--
      while (high < domain[k][1] && same(high + 1)) high++
      const [a, b] = e.ranges[k]
      assert.ok(a === low && b === high, `${k} expected [${low}, ${high}], got [${a}, ${b}]`)
    }
    assert.equal(q.winner(), index, 'asking for a witness must leave the original point intact')
  }
}

test('two individually safe changes can flip the answer together', () => {
  const rows = [bid(0, 1, 1), bid(2, 0, 0)]
  const q = compileVector(cost, rows, origin, { domain: box, kind: 'min' })
  const e = q.explain()
  assert.equal(e.radius, 1)
  assert.deepEqual(e.ranges.x, [-3, 2])
  assert.deepEqual(e.ranges.y, [-4, 2])
  for (const [x, y, expected] of [[2, 0, 0], [0, 2, 0], [2, 2, 1], [1, 1, 0]]) {
    q.setInputs({ x, y })
    assert.equal(q.winner(), expected)
  }
  checkBox(q, rows, cost, 'min', box)
})

test('a tie at one isolated point, then repeated replacements and uniform answers', () => {
  const rows = [bid(0, 0, 0), bid(0, 1, 0), bid(0, -1, 0), bid(0, 0, 1), bid(0, 0, -1)]
  const q = compileVector(cost, rows, origin, { domain: box, kind: 'max' })
  assert.equal(q.winner(), 0)
  assert.equal(q.explain().radius, 0)
  checkBox(q, rows, cost, 'max', box)
  for (const version of [[bid(3, 1, -1)], [bid(0, 1, 2), bid(0, 1, 2)], rows.slice(1)]) {
    q.replace(version)
    checkBox(q, version, cost, 'max', box)
  }
})

test('small integer boxes agree with complete enumeration after random edits', () => {
  let state = 17051
  function draw(n) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return Math.floor(state * n / 2 ** 32)
  }
  const sample = () => Array.from({ length: 1 + draw(7) },
    () => bid(draw(25) - 12, draw(11) - 5, draw(11) - 5))

  for (const kind of ['min', 'max']) {
    for (let n = 0; n < 24; n++) {
      const domain = { x: [-draw(5), 1 + draw(4)], y: [-1 - draw(4), draw(5)] }
      const rows = sample()
      const q = compileVector(cost, rows, origin, { domain, kind })
      checkBox(q, rows, cost, kind, domain)
      const next = sample()
      q.replace(next)
      checkBox(q, next, cost, kind, domain)
    }
  }
})

test('a fixed coordinate and positive lower bounds clip the nearest witness', () => {
  const domain = { seats: [1, 5], trips: [2, 6], tax: [3, 3] }
  const score = (r, p) => r.base + r.a * p.seats + r.b * p.trips + r.a * p.tax
  const rows = [bid(10, 1, 1), bid(12, -1, 3), bid(24, 0, -1)]
  const q = compileVector(score, rows, { seats: 1, trips: 2, tax: 3 }, { domain, kind: 'min' })
  checkBox(q, rows, score, 'min', domain)
})

test('invalid updates leave the current point and candidate set usable', () => {
  const rows = [bid(0, 1, 0), bid(0, 0, 1)]
  const options = { domain: box, kind: 'max' }
  const q = compileVector(cost, rows, origin, options)
  const original = q.explain()
  assert.throws(() => compileVector(cost, [], origin, options))
  assert.throws(() => q.replace([]))
  for (const p of [{ x: 4, y: 0 }, { x: 0, y: -5 }, { x: 1.1, y: 0 }, { x: 1 }, { x: NaN, y: 2 }]) {
    assert.throws(() => q.setInputs(p))
  }
  assert.deepEqual(q.explain(), original)
  checkBox(q, rows, cost, 'max', box)
})

test('native scoring survives a rejected formula, unsafe values and later recovery', () => {
  const options = { domain: box, kind: 'min' }
  const rows = [bid(8, 2, -4), bid(19, -4, 7)]
  const nonlinear = (r, p) => r.base + r.a * p.x * p.y
  function checkFallback(q, data, score) {
    for (const point of grid(box)) {
      q.setInputs(point)
      assert.equal(q.winner(), direct(data, score, 'min', point))
      const e = q.explain()
      assert.equal(e.radius, null)
      assert.equal(e.ranges, null)
      assert.equal(e.counterexample, null)
    }
  }
  checkFallback(compileVector(nonlinear, rows, origin, options), rows, nonlinear)
  const q = compileVector(cost, rows, origin, options)
  for (const edited of [[bid(0.75, 1, 1), rows[1]], [bid(2 ** 53, -2, 0), bid(2 ** 53, 0, 1)]]) {
    q.replace(edited)
    checkFallback(q, edited, cost)
  }
  q.replace(rows)
  checkBox(q, rows, cost, 'min', box)
})
