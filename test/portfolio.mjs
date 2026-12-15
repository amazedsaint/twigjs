import test from 'node:test'
import assert from 'node:assert/strict'
import { compilePortfolio } from '@twigjs/decision/quant'
import { dates, moves } from '../examples/data/rates-book.mjs'
import { runGuide } from './support/run-guide.mjs'

// Flat stars-and-bars enumeration. Filter constraints only at complete
// allocations. No optimizer bounds, slope buckets or fee intervals.
function oracle(assets, cap) {
  const budget = assets.reduce((sum, row) => sum + row.current, 0)
  const portfolios = []
  function enumerate(lots, left) {
    if (lots.length + 1 < assets.length) {
      for (let n = 0; n <= left; n++) enumerate([...lots, n], left - n)
      return
    }
    lots.push(left)
    if (assets.some((r, i) => lots[i] < (r.min ?? 0) || lots[i] > (r.max ?? budget))) return
    const turnover = assets.reduce((sum, r, i) => sum + Math.abs(r.current - lots[i]), 0) / 2
    if (turnover > cap) return
    const losses = assets[0].losses.map((_, s) =>
      assets.reduce((sum, r, i) => sum + BigInt(lots[i]) * BigInt(r.losses[s]), 0n))
    const worst = losses.reduce((a, b) => a > b ? a : b)
    portfolios.push({ lots, turnover, worst, scenario: losses.indexOf(worst) })
  }
  enumerate([], budget)
  return fee => {
    let result = null, lowest
    for (const p of portfolios) {
      const net = p.worst + BigInt(fee) * BigInt(p.turnover)
      if (!result || net < lowest || (net === lowest && p.turnover < result.turnover)) {
        lowest = net
        result = { lots: p.lots, turnover: p.turnover, worstLoss: Number(p.worst), scenario: p.scenario }
      }
    }
    return result
  }
}

function check(assets, [lo, hi], maxTurnover) {
  const plan = compilePortfolio(assets, [lo, hi], { maxTurnover })
  const direct = oracle(assets, maxTurnover ?? Infinity)
  const expected = []
  for (let x = lo; x <= hi; x++) {
    const a = direct(x)
    assert.deepEqual(plan.allocation(x), a?.lots ?? null)
    if (!a) {
      assert.equal(plan.explain(x), null)
      continue
    }
    const last = expected.at(-1)
    if (last && a.lots.join() === last.lots.join()) last.hi = x
    else expected.push({ ...a, lo: x, hi: x })
  }
  assert.deepEqual(plan.intervals(), expected)
  for (const band of expected) {
    for (let x = band.lo; x <= band.hi; x++) {
      const tradingCost = band.turnover * x
      assert.deepEqual(plan.explain(x), { ...band, tradingCost, totalLoss: band.worstLoss + tradingCost })
    }
  }
  return plan
}

test('portfolio bounds, turnover and all fees match independent integer enumeration', () => {
  let seed = 1584
  function draw(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor(n * seed / 2 ** 32)
  }
  for (let t = 0; t < 400; t++) {
    const n = 1 + draw(5), budget = 1 + draw(8), m = 1 + draw(6)
    const assets = Array.from({ length: n }, (_, i) => {
      const min = draw(3) ? 0 : draw(3)
      const max = min + draw(budget + 1)
      return { name: String(i), current: 0, min, max: t % 3 ? max : undefined,
        losses: Array.from({ length: m }, () => draw(21) - 10) }
    })
    for (let j = 0; j < budget; j++) assets[draw(n)].current++
    const lo = draw(5)
    check(assets, [lo, lo + draw(15)], t % 4 ? draw(budget + 1) : undefined)
  }
})

test('summing individual worst losses misses diversification and a switch at a tie', () => {
  const rows = [
    { name: 'A', current: 4, losses: [10, -10] },
    { name: 'B', current: 0, losses: [-10, 10] }
  ]
  const plan = check(rows, [0, 25])
  assert.equal(plan.explain(0).worstLoss, 0)
  assert.deepEqual(plan.allocation(19), [2, 2])
  assert.deepEqual(plan.allocation(20), [4, 0])
  assert.deepEqual(check(rows, [0, 25], 1).allocation(19), [3, 1])
})

test('a forced trade can pick a lexicographic tie when all losses are negative', () => {
  const assets = [0, 0, 3].map((current, i) => ({
    name: String(i), current, losses: [-3, -1], max: i === 2 ? 1 : 3
  }))
  const p = check(assets, [0, 5])
  assert.deepEqual(p.allocation(0), [0, 2, 1])
  assert.equal(p.explain(0).worstLoss, -3)
  assert.equal(check(assets, [0, 5], 1).allocation(0), null)
  assert.equal(check(assets.map(a => ({ ...a, max: 0 })), [0, 5]).explain(0), null)
  assert.deepEqual(check(assets.map(a => ({ ...a, min: a.max })), [0, 5]).intervals(), [])
})

test('Treasury scenario replay checks every dollar, including a 10-dollar intermediate band', () => {
  const rows = [
    { name: 'Two years', current: 2, max: 5, losses: moves.map(([x]) => 2*x) },
    { name: 'Ten years', current: 7, losses: moves.map(([, y]) => 9*y) },
    { name: 'Cash', current: 1, max: 2, losses: moves.map(() => 0) }
  ]
  const p = check(rows, [0, 500])
  assert.equal(moves.length, 248)
  assert.deepEqual(p.intervals().map(r => [r.lo, r.hi, r.lots]), [
    [0, 115, [5, 3, 2]], [116, 125, [2, 6, 2]], [126, 500, [2, 7, 1]]
  ])
  assert.equal(dates[p.explain(116).scenario], '2025-04-07')
  assert.ok(p.stats().boundCuts > 0)
})

test('constraints and outputs are snapshots, including wide exact fee ranges', () => {
  const hi = 2 ** 31 - 1
  const b = 2 ** 48 - hi
  const rows = [{ name: 'A', current: 2, losses: [b] }, { name: 'B', current: 0, losses: [b-hi] }]
  const p = compilePortfolio(rows, [0, hi])
  assert.deepEqual(p.allocation(hi - 1), [0, 2])
  p.intervals()[0].lots[0] = 5
  p.explain(0).lots[1] = 5
  p.allocation(hi)[0] = 5
  rows[0].current = 0
  rows[1].losses[0] = -1
  assert.deepEqual(p.allocation(0), [0, 2])
  assert.deepEqual(p.allocation(hi), [2, 0])
  assert.equal(p.explain(hi).totalLoss, 2*b)
  for (const x of [-1, 0.5, hi + 1, NaN]) assert.throws(() => p.allocation(x), RangeError)
})

test('invalid inputs and search overruns never return a partial allocation', () => {
  const row = { name: 'A', current: 1, losses: [10] }
  for (const patch of [{ losses: [] }, { current: 0 }, { current: -1 }, { current: 10_001 },
    { current: 0.5 }, { losses: [Infinity] }, { losses: [1.2] }, { min: 2, max: 1 },
    { min: -1 }, { max: null }, { losses: [2 ** 49] }, { name: 1 }]) {
    assert.throws(() => compilePortfolio([{ ...row, ...patch }], [0, 1]), RangeError)
  }
  for (const fees of [[-1, 1], [1, 0], [0, 2 ** 31], [3], [1, 1, 1]]) {
    assert.throws(() => compilePortfolio([row], fees), RangeError)
  }
  assert.throws(() => compilePortfolio([row], [1, 2], { maxTurnover: -1 }), RangeError)
  assert.throws(() => compilePortfolio([row, { ...row, losses: [1, 2] }], [0, 0]), RangeError)
  const large = [row, { ...row, current: 9999 }].map((r, i) => ({ ...r, losses: Array(4096).fill(-i) }))
  assert.throws(() => compilePortfolio(large, [0, 1]), /search limit/)
})

test('the portfolio guide reproduces both fee cutoffs', () => {
  assert.deepEqual(runGuide('docs/portfolio.md'), [
    [3, 5, 2], [4, 5, 1], [7, 2, 1], [4, 5, 1]
  ])
})
