// The same hedge stays on the book until we change it. Pay per lot traded
// in either direction, including the final move back to zero.
import assert from 'node:assert/strict'
import { compileRebalance } from '@twigjs/decision/quant'
import { dates, moves, hedges, fees, realized } from './data/rates-book.mjs'

const columns = moves.map(move => realized(move, 0))
const book = hedges.map(({ name, exposure: [two, ten] }, i) => ({
  name,
  lots: [(80 - two) / 40, (120 - ten) / 60],
  losses: columns.map(col => col[i])
}))
const lookback = 60, fee = 25
const plan = compileRebalance(book, lookback, fees)
const run = plan.explain(fee)
const summary = result => ({
  tradedLots: result.turnover,
  feesPaid: result.feesPaid,
  totalLoss: result.totalLoss,
  worstDay: Math.max(...result.trades.map(t => t.marketLoss + t.feesPaid))
})
const fixed = i => summary(compileRebalance([book[i]], lookback, fees).explain(fee))
const comparison = { open: fixed(0), half: fixed(4), full: fixed(8), rebalance: summary(run) }

assert.deepEqual([run.lo, run.hi, plan.intervals().length], [7, 30, 19])
assert.deepEqual(comparison.rebalance, { tradedLots: 12, feesPaid: 300, totalLoss: -840, worstDay: 2080 })
console.log('One-way fee per lot:', fee, 'Whole path unchanged from', run.lo, 'to', run.hi)
console.table(comparison)
console.table(run.trades.filter(t => t.lotsTraded).map(t => ({
  moveEnding: dates[t.time], target: book[t.row].lots.join(', '),
  lotsTraded: t.lotsTraded, feesPaid: t.feesPaid
})))
console.log('Final close:', run.closingLots, 'lots. Its fee of', run.closingFee, 'is included in totalLoss.')

// Withhold an extra move. For a fair comparison, start the other replay flat
// on the same date by dropping its first training observation.
const delayed = compileRebalance(book, lookback, fees, 1).explain(fee)
const aligned = book.map(r => ({ ...r, losses: r.losses.slice(1) }))
const current = compileRebalance(aligned, lookback, fees).explain(fee)
assert.deepEqual([current.totalLoss, delayed.totalLoss], [-120, 560])
console.log('Same', delayed.trades.length, 'moves from', dates[lookback + 1], 'through', dates.at(-1))
console.table({ previousMoveAvailable: summary(current), extraMoveWithheld: summary(delayed) })
