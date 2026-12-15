// A separate one-day exposure on each date. No position is carried overnight
// into the next decision. A lot costs $25 total including the unwind.
import assert from 'node:assert/strict'
import { compileRollingRegret, hedgeRows, verifyRegret } from '@twigjs/decision/quant'
import { moves, hedges, fees, realized } from './data/rates-book.mjs'

const fee = 25, lookback = 60
const first = xs => xs.indexOf(Math.min(...xs))
const records = { open: [], half: [], neutral: [], tail: [], robust: [] }
const fixedWorst = hedges.map(() => 0)
// The 60 columns are oldest first. Keep the same actions and fee slopes.
const window = compileRollingRegret(hedgeRows(hedges, moves.slice(0, lookback)), fees)
let breaches = 0
for (let t = lookback; t < moves.length; t++) {
  const past = moves.slice(t - lookback, t)
  if (t > lookback) window.push(realized(moves[t - 1], 0))
  const fit = window.explain(fee)
  // Optional, independent check across all 1,501 fees in this window.
  assert.ok(verifyRegret(hedgeRows(hedges, past), fees, window.certificate()))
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
  console.log('Schedule reuse over', moves.length - lookback, 'decisions', window.stats())
  console.log('Best fixed choice in hindsight by worst regret:', hindsight)
  console.log('Next-day regret exceeded the training maximum on', breaches, 'days.')
}
