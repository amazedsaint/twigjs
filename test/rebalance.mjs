import assert from 'node:assert/strict'
import test from 'node:test'
import { compileRebalance } from '@twigjs/decision/quant'
import { moves, hedges, dates, realized } from '../examples/data/rates-book.mjs'
import { runGuide } from './support/run-guide.mjs'

const book = hedges.map(({ name }, i) => ({
  name, lots: [Math.floor(i / 3), i % 3], losses: moves.map(move => realized(move, 0)[i])
}))

// Direct pricing. No rolling maxima, intervals or SDK score routines.
// For this fixture all losses and accumulated fees fit signed 32 bits.
test('all 282,188 fee/date choices match a direct carried-inventory replay', () => {
  const plan = compileRebalance(book, 60, [0, 1500])
  const costs = moves.map(([short, long]) => Array.from({ length: 9 }, (_, i) =>
    40 * (2 - Math.floor(i / 3)) * short + 60 * (2 - i % 3) * long))
  const distance = (a, b) => Math.abs(Math.floor(a / 3) - Math.floor(b / 3)) + Math.abs(a % 3 - b % 3)
  const penalty = new Int32Array(9), worst = new Int32Array(9)
  const cuts = []
  let previous
  for (let fee = 0; fee <= 1500; fee++) {
    const actual = plan.explain(fee)
    let held = 0, turnover = 0, loss = 0, changed = !previous
    assert.equal(actual.trades.length, 188)
    for (let t = 60; t < moves.length; t++) {
      worst.fill(0)
      for (let i = 0; i < 9; i++) penalty[i] = fee * distance(i, held)
      for (let s = t - 60; s < t; s++) {
        const row = costs[s]
        let low = Infinity
        for (let i = 0; i < 9; i++) low = Math.min(low, row[i] + penalty[i])
        for (let i = 0; i < 9; i++) worst[i] = Math.max(worst[i], row[i] + penalty[i] - low)
      }
      let winner = 0
      for (let i = 1; i < 9; i++) if (worst[i] < worst[winner]) winner = i
      const trade = actual.trades[t - 60]
      assert.equal(trade.row, winner)
      assert.equal(trade.lotsTraded, distance(held, winner))
      assert.equal(trade.feesPaid, penalty[winner])
      assert.equal(trade.marketLoss, costs[t][winner])
      assert.equal(trade.time, t)
      if (previous && previous[t - 60].row !== winner) changed = true
      turnover += distance(held, winner)
      loss += costs[t][winner]
      held = winner
    }
    if (changed) cuts.push(fee)
    assert.equal(actual.closingLots, distance(held, 0))
    assert.equal(actual.closingFee, fee * distance(held, 0))
    turnover += distance(held, 0)
    assert.equal(actual.turnover, turnover)
    assert.equal(actual.marketLoss, loss)
    assert.equal(actual.feesPaid, turnover * fee)
    assert.equal(actual.totalLoss, turnover * fee + loss)
    assert.equal(actual.lo, cuts.at(-1))
    previous = actual.trades
  }
  assert.deepEqual(plan.intervals().map(r => r.lo), cuts)
  assert.deepEqual(plan.intervals().map(r => r.hi), [...cuts.slice(1).map(x => x - 1), 1500])
  assert.equal(cuts.length, 19)
  const a = plan.explain(30), b = plan.explain(31)
  const split = a.trades.findIndex((t, i) => t.row !== b.trades[i].row)
  assert.equal(split, 70)
  assert.equal(dates[a.trades[split].time], '2025-07-14')
  assert.deepEqual([a.trades[split].row, b.trades[split].row], [2, 4])
})

test('future and withheld observations cannot affect a decision', () => {
  for (const lag of [0, 1, 3]) {
    const first = 60 + lag
    const long = compileRebalance(book, 60, [0, 40], lag)
    const end = 132
    const short = compileRebalance(book.map(r => ({ ...r, losses: r.losses.slice(0, end) })), 60, [0, 40], lag)
    const altered = compileRebalance(book.map((r, i) => ({
      ...r, losses: r.losses.map((x, s) => s < end - lag ? x : i * 100000)
    })), 60, [0, 40], lag)
    for (let f = 0; f <= 40; f++) {
      const baseline = long.explain(f).trades
      assert.deepEqual(short.explain(f).trades, baseline.slice(0, end - first))
      const changed = altered.explain(f).trades
      for (let j = 0; j <= end - first; j++) assert.equal(changed[j].row, baseline[j].row)
    }
  }
})

test('constant positions pay entry and exit only, including signed holdings on a wide domain', () => {
  const rows = [{ name: 'Spread', lots: [-2, 1], losses: [0, 3, -5, 1] }]
  const hi = 2 ** 31 - 1
  const plan = compileRebalance(rows, 1, [0, hi])
  rows[0].lots[0] = 123
  rows[0].losses[1] = 123
  plan.intervals()[0].lo = 12
  plan.explain(hi).trades[0].row = 123
  assert.deepEqual(plan.intervals(), [{ lo: 0, hi, marketLoss: -1, turnover: 6, closingLots: 3 }])
  const result = plan.explain(hi)
  assert.deepEqual(result.trades.map(t => t.row), [0, 0, 0])
  assert.deepEqual(result.trades.map(t => t.feesPaid), [3 * hi, 0, 0])
  assert.equal(result.closingFee, 3 * hi)
  assert.equal(result.totalLoss, 6 * hi - 1)
})

test('reject malformed menus, fractional fees and unsafe aggregate accounting', () => {
  const good = { name: 'A', lots: [1], losses: [1, 2, 3] }
  for (const bad of [[], [null], [{ ...good, lots: [] }], [{ ...good, lots: [1.5] }],
    [good, { ...good, losses: [1] }], [good, { ...good, lots: [0, 0] }],
    [{ ...good, losses: [0, 1, Infinity] }], [{ ...good, lots: [Number.MAX_SAFE_INTEGER] }],
    [{ ...good, lots: [0], losses: Array(18).fill(2 ** 49) }]]) {
    assert.throws(() => compileRebalance(bad, 1, [0, 10]), RangeError)
  }
  for (const domain of [[-1, 2], [0, 2 ** 31], [5, 4], [0, 2.3], [1, 2, 3]]) {
    assert.throws(() => compileRebalance([good], 1, domain), RangeError)
  }
  for (const [width, lag] of [[0, 0], [1.5, 0], [3, 0], [1, 2], [1, -1], [1, 0.5]]) {
    assert.throws(() => compileRebalance([good], width, [0, 10], lag), RangeError)
  }
  const plan = compileRebalance([good], 1, [2, 9])
  for (const x of [1, 10, 2.5, NaN]) assert.throws(() => plan.explain(x), RangeError)
})

test('the guide charges once to enter, once to close and nothing for holding', () => {
  assert.deepEqual(runGuide('docs/rebalance.md'), [[1, 1], [6, 6], [0, 8]])
})

test('the July fee threshold is a tie and the extra lag changes the result on matched dates', () => {
  for (const [fee, holdGap] of [[30, 1080], [31, 1078]]) {
    const costs = moves.slice(70, 130).map(z => realized(z, 0).map((v, i) =>
      v + fee * (Math.abs(1 - Math.floor(i / 3)) + Math.abs(1 - i % 3))))
    const regrets = book.map((_, i) => Math.max(...costs.map(row => row[i] - Math.min(...row))))
    assert.equal(regrets[2], 1080)
    assert.equal(regrets[4], holdGap)
    assert.equal(regrets.indexOf(Math.min(...regrets)), fee === 30 ? 2 : 4)
  }
  const lagged = compileRebalance(book, 60, [25, 25], 1).explain(25)
  const aligned = book.map(r => ({ ...r, losses: r.losses.slice(1) }))
  const fresh = compileRebalance(aligned, 60, [25, 25]).explain(25)
  assert.equal(fresh.trades.length, 187)
  assert.equal(lagged.trades.length, 187)
  assert.equal(fresh.feesPaid, 300)
  assert.equal(lagged.feesPaid, 300)
  assert.equal(fresh.totalLoss, -120)
  assert.equal(lagged.totalLoss, 560)
})
