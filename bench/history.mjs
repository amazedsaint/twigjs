// A session starts with integer returns and includes all setup and reads.
// Materialize every score in one table. Compare after the timer stops.
import { compileSwitchHistory } from '@twigjs/decision/quant'
import { readStocks, logTicks } from '../examples/data/stock-lab.mjs'
import { makeBaseline } from './lib/history-baselines.mjs'
import assert from 'node:assert/strict'

const panel = readStocks(process.argv[2])
const series = panel.prices.map(logTicks)
const n = series[0].length
const warm = 3, trials = 11
const ends = Array.from({length:n}, (_,i) => i+1)
const ordinary = [5,10,20,40,80,160,320,640,1280]
const grid = [10,25,50,100,200,400,800,1600]
function session(data, times, ps, ws, method) {
  const size = ps.length*ws.length
  const out = new Float64Array(data.length * times.length * size)
  let k = 0
  const stats = []
  for (const ds of data) {
    const fixed = ['scalar','sparse','stride'].includes(method)
    const plan = fixed ? null : compileSwitchHistory(ds,ps,ws,{engine:method === 'frozen' ? 'adaptive' : method})
    const run = fixed ? makeBaseline(ds,ps,ws,method) : plan.scores
    let i = 0
    for (const end of times) {
      if (method === 'frozen' && i++ === Math.floor(times.length/4)) plan.freeze()
      run(end, out.subarray(k,k+size))
      k += size
    }
    if (plan) stats.push(plan.stats())
  }
  return { out, stats }
}

function compare(name, data, times, ps, ws, scalar=false) {
  const engines = ['scan','tree','lift','adaptive','frozen','sparse','stride']
  if (scalar) engines.push('scalar')
  const samples = Object.fromEntries(engines.map(k=>[k,[]]))
  const stats = {}
  const ref = session(data,times,ps,ws,scalar ? 'scalar' : 'sparse').out
  const bytes = Buffer.from(ref.buffer)
  for (let t = -warm; t < trials; t++) {
    for (let i = 0; i < engines.length; i++) {
      const method = engines[(i+t+warm)%engines.length]
      const start = performance.now()
      const { out, stats: info } = session(data,times,ps,ws,method)
      const ms = performance.now()-start
      assert(bytes.equals(Buffer.from(out.buffer)), method + ' failed on ' + name)
      if (t >= 0) samples[method].push(Math.round(ms*1000)/1000)
      if (t === 0 && info.length) stats[method] = {
        visits: info.reduce((s,a) => s + a.examined, 0),
        skipped: info.reduce((s,a) => s + a.skipped, 0),
        indexBytes: info.reduce((s,a) => s + a.indexBytes, 0),
        buildsAfterQueries: info.map(a => a.builtAt)
      }
    }
  }
  const medianMs = Object.fromEntries(engines.map(k => [k,samples[k].toSorted((a,b)=>a-b)[trials>>1]]))
  return { name, series: data.length, queries: times.length, scores:ref.length, penalties:ps,
    lookbacks:ws, medianMs, stats, samples }
}
const sparseQueries = ends.filter(t=>t%64 === 0)
const cases = [
  compare('occasional', series, sparseQueries, grid, ordinary, true),
  compare('small penalties', series, ends, [1,2,5,10], [5,20,80,320,1280]),
  compare('daily', series, ends, grid, ordinary),
  compare('deep', series, ends, [400,800,1600,3200,6400,12800], [64,256,1024,2048]),
  compare('monotone control', [ends.map(()=>1)], ends, [500,1000,2000,4000], [64,256,1024,2048])
]
console.log(JSON.stringify({ node:process.version, arch:process.arch, sha256:panel.sha, n, warm, trials, cases }, null, 2))
