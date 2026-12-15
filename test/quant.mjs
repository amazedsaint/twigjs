import test from 'node:test'
import { runGuide } from './support/run-guide.mjs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { compileRegret, compileHedge, compileCappedHedge, hedgeRows, stressHull, verifyRegret }
  from '@twigjs/decision/quant'
import { dates, fees, moves, hedges } from '../examples/data/rates-book.mjs'

test('the 2025 Treasury book certifies all observations, with indices into the original data', () => {
  const csv = readFileSync('examples/data/treasury-2025.csv')
  assert.equal(createHash('sha256').update(csv).digest('hex'),
    '6782168d9eecd7baf438924c2adb9cd8083811d39aa1eff831c9bb714c8d5db0')
  assert.equal(moves.length, 248)
  assert.equal(new Set(dates).size, 248)
  assert.deepEqual(dates, dates.toSorted())
  const policy = compileHedge(hedges, moves, fees)
  assert.equal(policy.vertices().length, 9)
  assert.deepEqual(policy.intervals(), [
    { lo: 0, hi: 40, winner: 2 }, { lo: 41, hi: 269, winner: 3 },
    { lo: 270, hi: 343, winner: 1 }, { lo: 344, hi: 1500, winner: 0 }
  ])
  const full = hedgeRows(hedges, moves)
  assert.ok(verifyRegret(full, fees, policy.certificate()))
  assert.deepEqual(compileRegret(full, fees).intervals(), policy.intervals())
  const why = policy.explain(25)
  assert.equal(dates[why.scenario], '2025-08-01')
  assert.deepEqual(moves[why.scenario], [-25, -14])
  assert.equal(why.regret, 1730)
  assert.equal(why.oracle, 0)
  assert.deepEqual(compileCappedHedge(hedges, moves, fees, 1000).intervals(), [
    { lo: 0, hi: 66, winner: 5 }, { lo: 67, hi: 250, winner: 8 }, { lo: 251, hi: 1500, winner: null }
  ])
})

test('extreme shocks preserve the full certificate, even with duplicates and collinear points', () => {
  assert.deepEqual(stressHull([[3, 4], [3, 4]]), [0])
  assert.deepEqual(stressHull([[1, 0], [2, 0], [0, 0], [2, 0]]), [2, 1])
  const k = 2 ** 40
  assert.equal(stressHull([[0, 0], [k, k-1], [k+1, k]]).length, 3)
  let state = 59
  function pick(n) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return Math.floor(state / 2 ** 32 * n)
  }
  for (let t = 0; t < 150; t++) {
    const shocks = Array.from({ length: 1 + pick(20) }, () => [pick(9)-4, pick(9)-4])
    const book = Array.from({ length: 1 + pick(6) }, (_, i) => ({
      name: String(i), turnover: pick(5), fixed: pick(11) - 5, exposure: [pick(13)-6, pick(13)-6]
    }))
    const cap = pick(40)-2
    const plan = compileHedge(book, shocks, [0, 20])
    const limited = compileCappedHedge(book, shocks, [0, 20], cap)
    const full = hedgeRows(book, shocks)
    assert.ok(verifyRegret(full, [0, 20], plan.certificate()))
    for (let fee = 0; fee <= 20; fee++) {
      const matrix = book.map(h => shocks.map(([x, y]) =>
        h.exposure[0]*x + h.exposure[1]*y + h.fixed + fee*h.turnover))
      const all = book.map((_, i) => i)
      const ok = all.filter(i => Math.max(...matrix[i]) <= cap)
      assert.deepEqual(limited.eligible(fee), ok)
      for (const [method, indices] of [[plan, all], [limited, ok]]) {
        const worst = indices.map(i => Math.max(...shocks.map((_, s) =>
          matrix[i][s] - Math.min(...indices.map(j => matrix[j][s])))))
        const choice = indices[worst.indexOf(Math.min(...worst))] ?? null
        assert.equal(method.winner(fee), choice)
        assert.equal(method.intervals().find(b => fee >= b.lo && fee <= b.hi).winner, choice)
      }
    }
  }
})

test('a shared scenario loss cancels from regret but can break a loss limit', () => {
  const book = [{ name: 'A', exposure: [1, 0], turnover: 0 }, { name: 'B', exposure: [0, 1], turnover: 1 }]
  const shifted = book.map(h => ({ ...h, fixed: 100 }))
  const run = rows => compileHedge(rows, [[0, 0], [1, 2]], [0, 10]).intervals()
  assert.deepEqual(run(book), run(shifted))
  assert.equal(compileCappedHedge(shifted, [[0, 0], [1, 2]], [0, 10], 99).winner(1), null)
  assert.throws(() => compileCappedHedge(book, [[1, 2]], [0, 2], 1).winner(3))
  assert.throws(() => compileHedge(book, [[0.1, 0]], [0, 2]))
  assert.throws(() => compileHedge(book, [[0, 0]], [-1, 2]))
  assert.throws(() => stressHull([]))
  assert.throws(() => stressHull([[0, 1], [0, NaN]]))
  assert.throws(() => hedgeRows([{ ...book[0], turnover: -1 }], [[0, 0]]))
})

test('cache repairs agree with fresh fits after in-place loss changes and slope changes', () => {
  const book = Array.from({ length: 17 }, (_, i) =>
    ({ name: String(i), slope: -2*i, losses: [i*i, i*i] }))
  const plan = compileRegret(book, [0, 16])
  const xs = Int32Array.from(book, (_, i) => i)
  assert.deepEqual(plan.winners(xs), xs)
  const original = plan.intervals()
  book[1].losses[0] -= 15
  assert.deepEqual(plan.intervals(), original)
  for (let n = 0; n < 24; n++) {
    const row = book[n % 17]
    row.slope = n % 2 ? 3 - n : [1, -n]
    row.losses[1] -= n
    plan.replace(book)
    assert.deepEqual(plan.intervals(), compileRegret(book, [0, 16]).intervals())
    assert.ok(verifyRegret(book, [0, 16], plan.certificate()))
    const buffer = new Int32Array(18)
    buffer.set(xs)
    const written = plan.winners(buffer.subarray(0, 17), buffer.subarray(1))
    assert.deepEqual(written, xs.map(x => plan.winner(x)))
  }
  assert.throws(() => plan.winners(xs, new Int32Array(0)))
  assert.throws(() => plan.winners(Int32Array.of(17)))
})

test('the quant guide and recorded rolling replay are reproducible', () => {
  assert.deepEqual(runGuide('docs/quant.md'), [
    [0, 666, 'Lock half'], [667, 1500, 'Leave open'], true, ['Lock half', 200],
    [[3201, -1799], [1801, -699], [-1, -1]]
  ])
  const replay = execFileSync(process.execPath, ['examples/rolling-hedge.mjs', '--json'], {encoding:'utf8'})
  assert.deepEqual(JSON.parse(replay), JSON.parse(readFileSync('results/v0.5/rolling.json', 'utf8')))
})
