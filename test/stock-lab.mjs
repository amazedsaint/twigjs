import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { account, decisions, logTicks, readStocks, replay } from '../examples/data/stock-lab.mjs'

test('a price shock affects a rule only when the close becomes available', () => {
  const t = 260
  const up = Array(300).fill(100), down = up.slice()
  up.fill(150, t)
  down.fill(50, t)
  for (const lag of [0, 1, 2, 16]) {
    const a = decisions(up, 10, lag), b = decisions(down, 10, lag)
    for (const name of Object.keys(a)) {
      const first = t + lag
      assert.deepEqual(a[name].slice(0, first), b[name].slice(0, first), name)
      if (name === 'cash' || name === 'stock') continue
      assert.equal(a[name][first], 1, name)
      assert.equal(b[name][first], 0, name)
    }
  }
})

test('momentum needs a return, the moving average needs 200 closes, then both wait for execution', () => {
  const prices = Array.from({ length: 240 }, (_, i) => 100 + i)
  for (const lag of [0, 1, 2, 16]) {
    const actions = decisions(prices, 10, lag)
    assert.equal(actions.p100.indexOf(1), 1 + lag)
    assert.equal(actions.L0slow.indexOf(1), 1 + lag)
    assert.equal(actions.sma200.indexOf(1), 199 + lag)
    assert.ok(actions.cash.every(v => v === 0))
    assert.ok(actions.stock.every(v => v === 1))
  }
})

test('a flat decimal quote exactly ties its own moving average', () => {
  for (const price of [0.3, 3.515]) {
    const prices = Array(440).fill(price)
    prices[220] += 0.0001
    const actions = decisions(prices, 10, 1)
    // The one uptick must trigger one interval. After it leaves the
    // window, any rounding residue must not resurrect that trade.
    assert.equal(actions.sma200.indexOf(1), 221)
    assert.equal(actions.sma200.lastIndexOf(1), 221)
  }
})

test('start in cash, charge both sides of each trade and close the last holding', () => {
  const prices = [777, 100, 90, 120, 60, 75, 150]
  const positions = [1, 1, 1, 0, 1, 1]
  const book = account(prices, positions, 1, 6, 100)
  // Buy at 100 and sell at 120. Buy at 60 and sell at 150.
  const c = 0.99
  const expected = [1, 0.9*c, 1.2*c, 1.2*c**2, 1.5*c**3, 3*c**4]
  assert.equal(book.invested, 4)
  assert.equal(book.changes, 4)
  assert.equal(book.curve.length, expected.length)
  book.curve.forEach((v, t) => assert.ok(Math.abs(v - expected[t]) < 1e-14))
  assert.equal(account(prices, positions, 1, 6, 0).curve.at(-1), 3)

  // Returns rounded to signal ticks never enter the wealth calculation.
  const tiny = [1, 1.00001, 1.00002]
  assert.deepEqual(logTicks(tiny), [0, 0])
  assert.ok(Math.abs(account(tiny, [1, 1], 0, 2, 0).curve.at(-1) - 1.00002) < 1e-14)
})

test('a one-close leak would change both frozen selections on this panel', () => {
  const dates = Array.from({ length: 300 }, (_, i) =>
    new Date(Date.UTC(2020, 0, i + 1)).toISOString().slice(0, 10))
  for (const open of [1, 150]) {
    const prices = Array(300).fill(100)
    prices[267] = 80
    prices[268] = prices[269] = 82
    prices[270] = open
    const run = replay({ dates, prices: [prices] }, dates[270], 10, 1)
    assert.equal(run.trainingEnd, dates[269])
    assert.equal(run.first, dates[270])
    assert.equal(run.frozen, 'p25')
    assert.equal(run.frozenChild, 'L0fast')

    // In training, all strategies tie in cash. The faster rules enter
    // for interval 269. Admitting that interval breaks the tie.
    const paths = decisions(prices, 10, 1)
    const leaked = name => account(prices, paths[name], 201, 270, 10).curve.at(-1)
    assert.equal(leaked('p25') > leaked('p400'), open === 150)
    assert.equal(leaked('L0fast') > leaked('L0slow'), open === 150)
  }
})

test('the archived stock replay reproduces the benchmark and deepest learner', () => {
  const saved = JSON.parse(readFileSync(new URL('../results/v0.8/stocks.json', import.meta.url), 'utf8'))
  const panel = readStocks()
  assert.equal(panel.sha, saved.sha256)
  assert.deepEqual(panel.symbols, saved.names)
  assert.equal(panel.dates.length, 4487)
  const run = replay(panel, '2012-01-01', 10, 1)
  assert.deepEqual([run.trainingEnd, run.first, run.last, run.intervals],
    ['2011-12-30', '2012-01-03', '2017-11-10', 1475])
  assert.equal(run.frozen, saved.main.frozen)
  assert.equal(run.frozenChild, saved.main.frozenChild)
  assert.deepEqual(run.disagreements, saved.main.disagreements)
  for (const name of ['stock', 'L3slow']) assert.deepEqual(run.results[name], saved.main.results[name])

  // Separate check from just the first and last prices. One entry and
  // one exit per sleeve. No rebalancing transfers between stocks.
  const start = panel.dates.indexOf(run.first)
  const final = panel.prices.map(series => (series.at(-1) / series[start]) * 0.999**2)
  const round = x => Math.round(x * 10000) / 10000
  assert.deepEqual(run.results.stock.sleeveFinal, final.map(round))
  assert.equal(run.results.stock.growth, round(final.reduce((a,b) => a+b, 0) / final.length))
  assert.equal(run.results.stock.trades, 2*final.length)
  assert.equal(run.results.stock.investedPct, 100)
})
