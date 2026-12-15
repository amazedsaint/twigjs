// Rebuild a daily panel from Boris Marjanovic's Huge Stock Market Dataset.
// node scripts/rebuild-stocks.mjs /path/to/Stocks > stocks.csv
// Optional second argument: the CitrusQuant sample.json used for cross-checking.
// Network access is never needed once the source files are available.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const [directory, comparison] = process.argv.slice(2)
if (!directory) throw Error('Pass the directory containing aapl.us.txt etc.')
const hashes = {
  AAPL: '28ea6bff6cc5de7b7c9bde7ccf75544ce9e2ae66be32d9057d7cc32525f798e3',
  AMZN: 'e3821245c19c63eab70f5424b44dae872cfa2705f5de7cdb4e0e031e78e27bbe',
  MSFT: '46e6ea467ee59cddb86bf213c396866030cbd386d99b76dd66d1b56d7ae718d8',
  JPM: '5560eb649046379bed42d855660123496579dd0d5a618804f81c79d4ff3b6588',
  JNJ: '1f1562d0b107e06188c5a5d69c706b8a20a93f96ec7d488144c58c51b5b79a1a',
  KO: '99532e1d800e3412a3b8ffed5c9e211285b6931f6aa60c4db8b628b7cdd00fc8',
  CVX: 'fa7f333a01c54d368ae65b957bfe4190f0c40ba68923a7b182ce7900b3a8c1d7',
  CAT: '1422d6ff54091d7d5026241f6bf8c0ab5029f749c29857493a0beab8d5552554'
}
const sha = data => createHash('sha256').update(data).digest('hex')
const symbols = Object.keys(hashes)
const all = new Set()
const prices = symbols.map(symbol => {
  const path = join(directory, symbol.toLowerCase() + '.us.txt')
  const original = readFileSync(path, 'utf8')
  // The archive has CRLF endings. Some Git checkouts normalize to LF.
  assert.equal(sha(original.replace(/\r?\n/g, '\r\n')), hashes[symbol], symbol + ' checksum')
  const [header, ...rows] = original.trimEnd().split(/\r?\n/)
  assert.equal(header, 'Date,Open,High,Low,Close,Volume,OpenInt')
  const series = new Map()
  for (const line of rows) {
    const [date, , , , close] = line.split(',')
    if (date < '2000-01-01') continue
    assert.ok(/^\d{4}-\d\d-\d\d$/.test(date) && !series.has(date))
    assert.ok(/^\d+(?:\.\d+)?$/.test(close) && Number(close) > 0)
    all.add(date)
    series.set(date, close)
  }
  return series
})

const dates = [...all].sort().filter(d => prices.every(series => series.has(d)))
assert.equal(all.size, 4495)
assert.equal(dates.length, 4487)
const out = [['date', ...symbols], ...dates.map(d => [d, ...prices.map(series => series.get(d))])]
const csv = out.map(row => row.join(',')).join('\n') + '\n'
assert.equal(sha(csv), 'a6fe5c393d318434814a489c9f1780a5ad852f89ae031cf1aa37a341c92cbbe2')

if (comparison) {
  const source = JSON.parse(readFileSync(comparison, 'utf8'))
  let checked = 0
  for (const [i, ticker] of source.symbols.entries()) {
    const series = prices[symbols.indexOf(ticker)]
    if (!series) continue
    for (const [t, ymd] of source.dates.entries()) {
      const date = String(ymd).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3')
      assert.equal(Math.round(Number(series.get(date)) * 100), Math.round(source.panels.close[t][i] * 100))
      checked++
    }
  }
  assert.equal(checked, 3815)
}
process.stdout.write(csv)
