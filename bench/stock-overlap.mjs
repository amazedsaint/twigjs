// Compare two complete adjusted close panels in the stocks.csv format.
// Returns span consecutive *common* dates. No forward fill or splicing.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { decisions } from '../examples/data/stock-lab.mjs'

function load(file) {
  const [header,...rows] = readFileSync(file, 'utf8').trimEnd().split(/\r?\n/)
  const prices = new Map(rows.map(line => {
    const [date,...values] = line.split(',')
    assert.equal(values.length, header.split(',').length - 1)
    const p = values.map(Number)
    assert.ok(p.every(x => Number.isFinite(x) && x > 0))
    return [date,p]
  }))
  assert.equal(prices.size, rows.length)
  return { header, prices }
}

const { header, prices: left } = load(process.argv[2])
const { header: other, prices: right } = load(process.argv[3])
assert.equal(header, other)
const dates = [...left.keys()].filter(d => right.has(d)).sort()
assert.ok(dates.length > 1)
const names = header.split(',').slice(1)
const gaps = []
let peak = { bps: -1 }
for (let j = 1; j < dates.length; j++) {
  const prev = dates[j-1], date = dates[j]
  for (const [i,name] of names.entries()) {
    const gross = p => p.get(date)[i] / p.get(prev)[i]
    const bps = Math.abs(gross(left) - gross(right)) * 10000
    gaps.push(bps)
    if (bps > peak.bps) peak = { name, date, bps }
  }
}
gaps.sort((a,b) => a-b)
const median = (gaps[Math.floor((gaps.length-1)/2)] + gaps[Math.floor(gaps.length/2)]) / 2
// Align the calendars before calculating either return stream. No
// external prices are written, only counts of changed decisions.
const changed = { sma200:0, p1600:0, L0slow:0, L3slow:0, guard:0 }
for (let i = 0; i < names.length; i++) {
  const [x,y] = [left,right].map(panel=>decisions(dates.map(d=>panel.get(d)[i]),10,1))
  for (const k of Object.keys(changed)) for (let t = 0; t < x[k].length; t++) {
    if (x[k][t] !== y[k][t]) changed[k]++
  }
}
console.log(JSON.stringify({ changed,
  start: dates[0], end: dates.at(-1), commonDates: dates.length, compared: gaps.length,
  medianAbsoluteBasisPoints: median, over100BasisPoints: gaps.filter(v => v > 100).length, peak
}, null, 2))
