// Reproduce the later Yahoo Finance panel locally. The source prices are
// external to this package. Supply the directory containing AAPL.csv etc.
// Optional second argument is the independent reference directory.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const [directory, reference] = process.argv.slice(2)
if (!directory) throw Error('Expected a directory of daily adjusted price files')
const names = ['AAPL','AMZN','MSFT','JPM','JNJ','KO','CVX','CAT']

function load(folder, ticker) {
  const [header, ...lines] = readFileSync(join(folder, ticker + '.csv'), 'utf8').trim().split(/\r?\n/)
  const fields = header.split(',')
  const j = fields.indexOf('Adj Close')
  assert.equal(fields[0], 'Date')
  assert.ok(j > 0)
  const stock = new Map()
  for (const line of lines) {
    const row = line.split(',')
    const d = row[0]
    if (d > '2025-12-31') continue
    assert.ok(/^\d{4}-\d\d-\d\d$/.test(d) && !stock.has(d))
    const value = Number(row[j])
    assert.ok(Number.isFinite(value) && value > 0)
    stock.set(d, value)
  }
  return stock
}

const all = names.map(ticker => load(directory, ticker))
const dates = [...all[0].keys()].sort()
assert.equal(dates.length, 5326)
assert.equal(dates.filter(d => d >= '2018-01-01').length, 2011)
for (const prices of all) assert.ok(prices.size === dates.length && dates.every(d => prices.has(d)))
const table = [['date', ...names], ...dates.map(d => [d, ...all.map(prices => prices.get(d).toFixed(4))])]
const csv = table.map(row => row.join(',')).join('\n') + '\n'
const digest = createHash('sha256').update(csv).digest('hex')
assert.equal(digest, '47b5c7dc380f016c5325e5821c5973022a8916897d6495f7fb2de76122402446')

if (reference) {
  let comparisons = 0, maxBps = 0
  for (const [i, ticker] of names.entries()) {
    if (ticker === 'CVX') continue // missing from the reference archive
    const ref = load(reference, ticker)
    for (let j = 1; j < dates.length; j++) {
      const [d, t] = [dates[j-1], dates[j]]
      if (t < '2018-01-01') continue
      const observed = all[i].get(t) / all[i].get(d)
      const independent = ref.get(t) / ref.get(d)
      maxBps = Math.max(maxBps, Math.abs(observed - independent) * 10000)
      comparisons++
    }
  }
  assert.equal(comparisons, 14077)
  assert.ok(maxBps < 4.6)
  console.error({ comparisons, maxBps })
}
process.stdout.write(csv)
