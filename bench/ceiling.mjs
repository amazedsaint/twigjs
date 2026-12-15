// Retrospective stopping test only. The upper bound gets to see the future.
import assert from 'node:assert/strict'
import { createSwitchLearner, switchCeiling } from '@twigjs/decision/quant'
import { readStocks, parameters, logTicks, account } from '../examples/data/stock-lab.mjs'

const { prices, dates, sha } = readStocks(process.argv[2])
const start = dates.findIndex(d=>d >= (process.argv[3] ?? '2012-01-01'))
const end = dates.length-1, depth = 8, { fee } = parameters
assert.ok(start > 0 && end > start)
const years = (Date.parse(dates[end]) - Date.parse(dates[start])) / 31556952000
const rows = Array.from({length:depth}, (_,layer)=>({ layer, splits:0, fast:0, slow:0, ceiling:0 }))
let hold = 0
const scale = 1e9
for (const p of prices) {
  const learner = createSwitchLearner({ ...parameters, depth })
  const positions = Array.from({length:2*depth}, ()=>new Uint8Array(end))
  const d = logTicks(p)
  for (let t = 0; t < end; t++) {
    learner.choices().forEach((choice,i)=>{positions[i][t] = choice})
    learner.observe(d[t])
  }
  const gross = actions => account(p,actions,start,end,fee).curve.at(-1)
  hold += gross(new Uint8Array(end).fill(1))
  // Round rewards up, charges down. The ceiling is deliberately generous.
  const ticks = p.slice(start+1).map((v,i)=>Math.ceil(scale*Math.log(v / p[start+i])))
  const cost = Math.floor(-scale*Math.log1p(-fee/10000))
  let prior = Infinity
  for (let j = 0; j < depth; j++) {
    const fast = positions[2*j], slow = positions[2*j+1]
    const oracle = switchCeiling(ticks,fast.subarray(start),slow.subarray(start),cost)
    assert.ok(oracle.gain <= prior)
    prior = oracle.gain
    const bound = Math.exp(prior / scale)
    const x = gross(fast), y = gross(slow)
    assert.ok(bound + 1e-10 >= Math.max(x,y))
    rows[j].splits += oracle.disagreements
    rows[j].ceiling += bound
    rows[j].fast += x
    rows[j].slow += y
  }
}
const annualPct = sum => Number((100*((sum/prices.length)**(1/years)-1)).toFixed(4))
console.log(JSON.stringify({ sha, first:dates[start], last:dates[end], fee, lag:parameters.lag,
  annualHold:annualPct(hold), annualPct:rows.map(({layer,splits,fast,slow,ceiling})=>
    ({layer, splits, fast:annualPct(fast), slow:annualPct(slow), upper:annualPct(ceiling)})) }, null, 2))
