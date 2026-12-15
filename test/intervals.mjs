import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, compileScore } from '../dist/index.js'

const line = (base, slope) => ({ base, slope })
const score = (row, x) => row.base + row.slope * x

test('interval snapshots preserve the live rate and survive edits to one group', () => {
  const rows = [line(0, 0), line(2, 1), line(-2, -1)]
  const expected = [
    { winner: 1, lo: -5, hi: -3 },
    { winner: 0, lo: -2, hi: -2 },
    { winner: 2, lo: -1, hi: 4 }
  ]
  for (const strategy of ['auto', 'events', 'pages']) {
    const q = compileScore(score, [rows, rows], -3, { domain: [-5, 4], strategy })
    const snapshot = q.intervals(0)
    assert.deepEqual(snapshot, expected)
    assert.equal(q.stats().rate, -3)
    assert.equal(q.stats().referenceCalls, 0)
    const copy = q.intervals(0)
    assert.notEqual(copy, snapshot)
    assert.notEqual(copy[0], snapshot[0])
    assert.throws(() => q.intervals(-1), RangeError)
    assert.throws(() => q.intervals(2), RangeError)

    q.replace(0, [line(1.5, 0)])
    assert.equal(q.intervals(0), null)
    assert.equal(q.stats().referenceCalls, 0)
    q.replace(0, [line(8, 0), line(1, 0)])
    assert.deepEqual(q.intervals(0), [{ winner: 1, lo: -5, hi: 4 }])
    assert.deepEqual(snapshot, expected)
    assert.deepEqual(q.intervals(1), expected)
    q.setRate(4)
    assert.deepEqual([...q.winners()], [1, 2])
    q.setRate(-2)
    assert.deepEqual([...q.winners()], [1, 0])
  }
})

test('requesting unavailable intervals never calls the original function', () => {
  const rows = [[line(0, 1)]]
  const unsupported = compile(() => { throw Error('unexpected selector call') }, rows, 0)
  const direct = compileScore(score, rows, 0, { strategy: 'direct' })
  for (const q of [unsupported, direct]) {
    assert.equal(q.intervals(0), null)
    assert.equal(q.stats().referenceCalls, 0)
  }
})

test('many winners agree with a full scan at every tick for min and max', () => {
  // Subtract x² + 1 from (x - c)². Every center wins, with close calls
  // between centers. Keep the largest intermediate just inside the guard.
  const scale = Math.floor((2 ** 49 - 1) / (127 ** 2 - 1 + 2 * 127 * 128))
  let seed = 715
  const random = n => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n
  const lines = []
  for (let c = -127; c <= 127; c += 2) {
    const base = (c * c - 1) * scale
    const slope = -2 * c * scale
    const jitter = Math.abs(c) === 1 ? 0 : random(3) - 1
    lines.push(line(base + jitter, slope), line(base + jitter, slope), line(base + 1, slope))
  }
  // This slope fits between c = 1 and c = 3 but never beats both.
  lines.push(line(6 * scale, -4 * scale))
  for (let i = lines.length - 1; i > 0; i--) {
    const j = random(i + 1)
    ;[lines[i], lines[j]] = [lines[j], lines[i]]
  }
  lines.unshift(line(0, 0)) // Wins only the tie at zero between c = -1 and c = 1.

  for (const kind of ['min', 'max']) {
    const rows = kind === 'min' ? lines : lines.map(r => line(-r.base, -r.slope))
    const q = compileScore(score, [rows], 0, { domain: [-128, 128], kind })
    const expected = []
    for (let x = -128; x <= 128; x++) {
      const scores = rows.map(r => score(r, x))
      const winner = scores.indexOf(Math[kind](...scores))
      const previous = expected.at(-1)
      if (previous?.winner === winner) previous.hi = x
      else expected.push({ winner, lo: x, hi: x })
    }
    assert.equal(expected.length, 129)
    assert.deepEqual(q.intervals(0), expected)
    for (const { hi, winner } of expected.reverse()) {
      q.setRate(hi)
      assert.equal(q.winner(0), winner)
    }
  }
})

test('the scalar row cap includes 65,536 and falls back immediately above it', () => {
  const rows = Array(65_536).fill(line(0, 0))
  rows[65_535] = line(0, -1)
  const q = compileScore(score, [rows], 1, { domain: [0, 1] })
  assert.deepEqual(q.intervals(0), [
    { winner: 0, lo: 0, hi: 0 },
    { winner: 65_535, lo: 1, hi: 1 }
  ])
  q.replace(0, [...rows, line(-2, 0)])
  assert.equal(q.intervals(0), null)
  assert.equal(q.winner(0), 65_536)
})
