// One timed session starts with per-lot losses, builds from scratch and
// returns a fresh allocation for each fee. Compare every lot after timing.
import assert from 'node:assert/strict'
import { compilePortfolio } from '@twigjs/decision/quant'
import { moves } from '../examples/data/rates-book.mjs'

const warmup = 4, trials = 15

// Independent bounded compositions. Every portfolio is priced once,
// reusing partial scenario sums. Keep one champion per turnover level
// and scan that short list at each fee. All inputs here fit int32.
function exhaustive(assets, upper) {
  const n = assets.length, m = assets[0].losses.length
  const budget = assets.reduce((sum, r) => sum + r.current, 0)
  const risk = new Float64Array(budget + 1).fill(Infinity)
  const portfolios = new Array(budget + 1), lots = new Array(n)
  const partial = Array.from({ length: n }, () => new Int32Array(m))
  const capacity = new Int32Array(n + 1)
  for (let i = n - 1; i >= 0; i--) capacity[i] = capacity[i+1] + (assets[i].max ?? budget)
  let scored = 0

  function visit(i, left, distance) {
    const { current, losses, max = budget } = assets[i], sums = partial[i]
    for (let x = Math.max(0, left - capacity[i+1]); x <= Math.min(left, max); x++) {
      lots[i] = x
      const d = distance + Math.abs(x - current)
      if (i + 1 < n) {
        const next = partial[i+1]
        for (let s = 0; s < m; s++) next[s] = sums[s] + x * losses[s]
        visit(i+1, left - x, d)
      } else {
        scored++
        let worst = -Infinity
        for (let s = 0; s < m; s++) worst = Math.max(worst, sums[s] + x * losses[s])
        const t = d / 2
        if (worst < risk[t]) {
          risk[t] = worst
          portfolios[t] = lots.slice()
        }
      }
    }
  }
  visit(0, budget, 0)
  const output = []
  for (let f = 0; f <= upper; f++) {
    let best = 0
    for (let t = 1; t <= budget; t++) if (risk[t] + t*f < risk[best] + best*f) best = t
    output.push(portfolios[best].slice())
  }
  return { output, scored }
}

function twig(assets, upper) {
  const plan = compilePortfolio(assets, [0, upper])
  const output = []
  for (let f = 0; f <= upper; f++) output.push(plan.allocation(f))
  return { output, ...plan.stats() }
}

function benchmark(label, assets, upper) {
  const reference = exhaustive(assets, upper)
  const { output, ...stats } = twig(assets, upper)
  assert.deepEqual(output, reference.output)
  const methods = { exhaustive, twig }
  const samplesMs = { exhaustive: [], twig: [] }
  for (let t = -warmup; t < trials; t++) {
    for (const name of (t % 2 ? ['twig', 'exhaustive'] : ['exhaustive', 'twig'])) {
      const start = performance.now()
      const result = methods[name](assets, upper)
      const elapsed = performance.now() - start
      assert.deepEqual(result.output, reference.output)
      if (t >= 0) samplesMs[name].push(elapsed)
    }
  }
  const medianMs = Object.fromEntries(Object.entries(samplesMs).map(([name, times]) =>
    [name, times.toSorted((a, b) => a - b)[trials >> 1]]))
  return { label, assets: assets.length, scenarios: assets[0].losses.length, fees: upper + 1,
    feasible: reference.scored, stats, medianMs, samplesMs }
}

const treasury = [
  { name: 'Short', current: 2, max: 5, losses: moves.map(([x]) => 2*x) },
  { name: 'Long', current: 7, losses: moves.map(([, y]) => 9*y) },
  { name: 'Cash', current: 1, max: 2, losses: moves.map(() => 0) }
]
// Reverse the same menu to expose the cost of encountering good
// allocations late. Equal starting positions keep the budget fixed.
const ordered = Array.from({ length: 6 }, (_, i) => ({
  name: String(i), current: 4, losses: [2*i, 5*i - 11, 3*i + 1, i - 2]
}))
const mixed = ordered.map((a, i) => ({ ...a, losses: [3*i, 15 - 4*i, (i*7) % 12, i - 2] }))
console.log(JSON.stringify({ node: process.version, arch: process.arch, warmup, trials, workloads: [
  benchmark('Treasury', treasury, 500), benchmark('mixed', mixed, 50),
  benchmark('cheap asset first', ordered, 50), benchmark('cheap asset last', ordered.toReversed(), 50)
] }, null, 2))
