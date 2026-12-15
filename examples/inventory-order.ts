import { compileScore } from '../dist/index.js'

// A café orders up to seven trays of 12 sandwiches. Each costs $2, sells for
// $5 and expires tonight. Demand is 43 on a quiet day or 68 on a busy day.
// How likely must a busy day be before you order another tray?

// Against meeting demand exactly, a leftover loses $2 and a missed sale loses $3.
function loss(stock: number, demand: number) {
  return stock > demand ? 2 * (stock - demand) : 3 * (demand - stock)
}
const trays = Array.from({ length: 8 }, (_, n) => {
  const stock = 12 * n
  return { stock, quiet: loss(stock, 43), busy: loss(stock, 68) }
})

// Scale expected loss by 100 to keep each comparison exact. Smaller orders win ties.
const order = compileScore(
  (row: typeof trays[number], p: number) => (100 - p) * row.quiet + p * row.busy,
  [trays], 40, { domain: [0, 100] }
)
const guide = order.intervals(0)
if (!guide || guide.map(g => g.lo).join(',') !== '0,41,61' || guide.at(-1)?.hi !== 100) {
  throw Error('Unexpected busy-day cutoffs')
}

// Independently maximize actual sales minus the cost of all sandwiches ordered.
// At p percent, replay p busy days and 100 - p quiet days. No sampling.
for (let p = 0; p <= 100; p++) {
  const profits = trays.map(({ stock }) => {
    let sold = 0
    for (let day = 0; day < 100; day++) sold += Math.min(stock, day < p ? 68 : 43)
    return 5 * sold - 100 * 2 * stock
  })
  const best = profits.indexOf(Math.max(...profits))
  order.setRate(p)
  const matches = guide.filter(g => g.lo <= p && p <= g.hi)
  if (matches.length !== 1 || matches[0].winner !== best || order.winner(0) !== best) {
    throw Error('Unexpected order at ' + p + '%')
  }
}
for (const { lo, hi, winner } of guide) {
  console.log(`Busy-day chance ${lo}–${hi}%: order ${trays[winner].stock} sandwiches.`)
}
