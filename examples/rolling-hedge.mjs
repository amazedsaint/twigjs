// A separate one-day exposure on each date. No position is carried overnight
// into the next decision. A lot costs $25 total including the unwind.
import assert from 'node:assert/strict'
import { compileHedge } from '@twigjs/decision/quant'
import { moves, hedges, fees, realized } from './data/rates-book.mjs'

const fee = 25, lookback = 60
const first = xs => xs.indexOf(Math.min(...xs))
const records = { open: [], half: [], neutral: [], tail: [], robust: [] }
const fixedWorst = hedges.map(() => 0)
let breaches = 0
for (let t = lookback; t < moves.length; t++) {
  const past = moves.slice(t - lookback, t)
  const fit = compileHedge(hedges, past, fees).explain(fee)
  const history = past.map(move => realized(move, fee))
  // A competitor minimizes the mean of its three largest in-window losses.
  const tail = hedges.map((_, i) => {
    const ranked = history.map(costs => costs[i]).sort((a, b) => b - a)
    return (ranked[0] + ranked[1] + ranked[2]) / 3
  })
  const gap = hedges.map((_, i) => Math.max(...history.map(costs => costs[i] - Math.min(...costs))))
  assert.equal(fit.winner, first(gap))
  assert.equal(fit.regret, Math.min(...gap))
  const picks = { open: 0, half: 4, neutral: hedges.length - 1, tail: first(tail), robust: fit.winner }

  // Reveal the next move only after the choices are fixed.
  const costs = realized(moves[t], fee)
  const best = Math.min(...costs)
  costs.forEach((value, i) => { fixedWorst[i] = Math.max(fixedWorst[i], value - best) })
  for (const [rule, i] of Object.entries(picks)) {
    records[rule].push({ loss: costs[i], regret: costs[i] - best, lots: hedges[i].turnover })
  }
  if (costs[picks.robust] - best > fit.regret) breaches++
}
const out = {}
for (const [rule, days] of Object.entries(records)) {
  out[rule] = {
    days: days.length, worstRegret: Math.max(...days.map(d => d.regret)),
    worstLoss: Math.max(...days.map(d => d.loss)),
    totalLoss: days.reduce((a, d) => a + d.loss, 0),
    feesPaid: days.reduce((a, d) => a + d.lots * fee, 0)
  }
}
const hindsight = { hedge: hedges[first(fixedWorst)].name, worstRegret: Math.min(...fixedWorst) }
if (process.argv.includes('--json')) console.log(JSON.stringify({ fee, lookback, breaches, hindsight, out }, null, 2))
else {
  console.table(out)
  console.log('Best fixed choice in hindsight by worst regret:', hindsight)
  console.log('Next-day regret exceeded the training maximum on', breaches, 'days.')
}
