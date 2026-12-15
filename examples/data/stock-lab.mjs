import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createSwitchLearner, compileSwitchHistory } from '@twigjs/decision/quant'

export const publicPanel = new URL('./stocks.csv', import.meta.url)
export function readStocks(path = publicPanel) {
  const csv = readFileSync(path, 'utf8')
  const sha = createHash('sha256').update(csv).digest('hex')
  const [header, ...lines] = csv.trimEnd().split(/\r?\n/)
  assert.equal(header, 'date,AAPL,AMZN,MSFT,JPM,JNJ,KO,CVX,CAT')
  const symbols = header.split(',').slice(1)
  const dates = [], prices = symbols.map(() => [])
  for (const line of lines) {
    const [date, ...quotes] = line.split(',')
    assert.ok(/^\d{4}-\d\d-\d\d$/.test(date) && date > (dates.at(-1) ?? ''))
    dates.push(date)
    assert.equal(quotes.length, symbols.length)
    for (const [i, v] of quotes.entries()) {
      assert.ok(Number.isFinite(+v) && +v > 0)
      prices[i].push(+v)
    }
  }
  return { dates, prices, symbols, sha }
}

export const parameters = { fast: 100, slow: 1000, depth: 4, fee: 10, lag: 1 }
export const grid = [25, 50, 100, 200, 400, 800, 1000, 1600, 3200]
export const levels = Array.from({ length: parameters.depth*2 }, (_, i) =>
  'L' + Math.floor(i / 2) + (i % 2 ? 'slow' : 'fast'))

export const logTicks = prices => prices.slice(1).map((v,i) => Math.round(10000 * Math.log(v / prices[i])))
const round = x => Math.round(10000*x) / 10000

// Row t is the holding over close t -> t+1. A lag of 1 means the decision
// uses at most close t-1. A virtual switching penalty controls responsiveness.
// The actual execution charge is separate and applies when holdings change.
export function decisions(prices, fee, lag) {
  const policy = createSwitchLearner({ ...parameters, fee, lag })
  const deltas = logTicks(prices)
  const check = compileSwitchHistory(deltas, [parameters.fast, parameters.slow], [252], {engine:'scan'})
  const rules = Object.fromEntries(['cash','stock','sma200','guard','endpointVote', ...levels, ...grid.map(p => 'p'+p)]
    .map(k => [k, new Uint8Array(deltas.length)]))
  const fixed = grid.map(() => 0)
  // A flat series must tie its moving average exactly. Both source panels
  // have at most four decimals. Use six places only for the SMA comparison.
  const micros = prices.map(p => {
    const x = Math.round(p*1e6)
    assert.ok(Number.isSafeInteger(x) && x > 0 && 201*x <= Number.MAX_SAFE_INTEGER)
    return x
  })
  let sum = 0
  for (let t = 0; t < deltas.length; t++) {
    const s = t-lag
    rules.stock[t] = 1
    if (s >= 0) {
      sum += micros[s]
      if (s >= 200) sum -= micros[s-200]
      rules.sma200[t] = Number(s >= 199 && 200*micros[s] > sum)
      for (let k = 0; k < grid.length; k++) {
        const p = grid[k]
        if (s) fixed[k] = Math.min(p, Math.max(-p, fixed[k] + deltas[s-1]))
        rules['p'+p][t] = Number(fixed[k] > 0)
      }
    }
    const direction = check.consensus(Math.max(0,s), 252).direction
    rules.guard[t] = direction ? Number(direction > 0) : rules.guard[t-1] ?? 0
    const played = policy.choices()
    rules.endpointVote[t] = played[0] === played[1] ? played[0] : rules.endpointVote[t-1] ?? 0
    for (let i = 0; i < played.length; i++) rules[levels[i]][t] = played[i]
    assert.equal(rules.L0fast[t], rules.p100[t])
    assert.equal(rules.L0slow[t], rules.p1000[t])
    policy.observe(deltas[t])
  }
  return rules
}

// Each sleeve starts with one dollar in cash. No transfers between stocks.
// Use full adjusted-price ratios for wealth. Charge entry and the final exit.
export function account(prices, actions, start, end, fee) {
  const curve = [1]
  let held = 0, changes = 0, invested = 0, wealth = 1
  for (let t = start; t < end; t++) {
    const next = actions[t]
    if (next !== held) { wealth *= 1-fee/10000; changes++ }
    if (next) { wealth *= prices[t+1]/prices[t]; invested++ }
    held = next
    if (held && t === end-1) { wealth *= 1-fee/10000; changes++ }
    curve.push(wealth)
  }
  return { curve, changes, invested }
}

function combine(accounts, years) {
  let peak = 1, maxDrawdown = 0, total = 0
  const length = accounts[0].curve.length
  for (let t = 0; t < length; t++) {
    total = accounts.reduce((s,a) => s + a.curve[t], 0) / accounts.length
    peak = Math.max(peak, total)
    maxDrawdown = Math.max(maxDrawdown, 1 - total/peak)
  }
  return { growth: round(total), annualPct: round(100*(total ** (1/years)-1)),
    drawdownPct: round(100*maxDrawdown), trades: accounts.reduce((s,a) => s+a.changes, 0),
    investedPct: round(100*accounts.reduce((s,a) => s+a.invested, 0) / ((length-1)*accounts.length)),
    sleeveFinal: accounts.map(a => round(a.curve.at(-1))) }
}

export function replay(panel, startDate, fee = 10, lag = 1) {
  const { prices, dates } = panel
  const start = dates.findIndex(d => d >= startDate)
  const end = dates.length - 1
  assert.ok(start > 250 && end > start)
  const years = (Date.parse(dates[end])-Date.parse(dates[start])) / (365.2425*86400000)
  const positions = prices.map(p => decisions(p, fee, lag))
  const results = {}
  const fixed = grid.map(p => 'p'+p)
  const names = ['cash','stock','sma200','guard','endpointVote', ...levels, ...fixed]
  // Select a pooled champion by total log wealth in the training sample.
  // Training positions settle at close start-1, before the first trade.
  const train = Object.fromEntries(names.map(key => [key, prices.reduce((s,p,i) =>
    s + Math.log(account(p,positions[i][key], 200+lag, start-1,fee).curve.at(-1)), 0)]))
  function best(keys) { return keys.reduce((a,b) => train[b] > train[a] ? b : a) }
  const frozen = best(fixed), frozenChild = best(levels.slice(0,2))
  for (const key of names) {
    results[key] = combine(prices.map((p,i) => account(p, positions[i][key], start, end, fee)), years)
  }
  const disagreements = []
  for (let k = 0; k < levels.length; k += 2) {
    let count = 0
    for (const pos of positions) for (let t = start; t < end; t++) {
      count += Number(pos[levels[k]][t] !== pos[levels[k+1]][t])
    }
    disagreements.push(count)
  }
  return { first: dates[start], last: dates[end], trainingEnd: dates[start-1], intervals: end-start,
    fee, lag, frozen, frozenChild, disagreements, results }
}
