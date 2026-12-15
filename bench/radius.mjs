import { regretRadius, checkRegretBox } from '@twigjs/decision/quant'
import { moves, hedges, realized } from '../examples/data/rates-book.mjs'
import assert from 'node:assert/strict'
// Compare against searching independent boxes and a specialized integer
// feasibility predicate. Every method must also build a failing matrix.
const workloads = []

function rank(a) {
  const n = a.length, m = a[0].length
  const low = new Float64Array(m).fill(Infinity), regret = new Float64Array(n)
  for (let i = 0; i < n; i++) for (let s = 0; s < m; s++) if (a[i][s] < low[s]) low[s] = a[i][s]
  let w = 0
  for (let i = 0; i < n; i++) {
    for (let s = 0; s < m; s++) if (a[i][s] - low[s] > regret[i]) regret[i] = a[i][s] - low[s]
    if (regret[i] < regret[w]) w = i
  }
  return { winner: w, regret }
}

function search(a, specialized) {
  const { winner: w, regret } = rank(a), n = a.length, m = a[0].length
  const other = new Float64Array(m).fill(Infinity), ids = new Int32Array(m)
  let high = Infinity, low = Infinity
  for (let i = 0; i < n; i++) {
    if (i === w) continue
    let spread = 0
    for (let s = 0; s < m; s++) {
      spread = Math.max(spread, a[i][s] - a[w][s])
      if (a[i][s] < other[s]) { other[s] = a[i][s]; ids[s] = i }
    }
    high = Math.min(high, Math.floor(spread / 2) + 1)
    low = Math.min(low, Math.max(0, Math.floor((regret[i] - regret[w] - 1) / 4)))
  }
  const box = specialized ? null : a.map(row => row.map(v => [v, v]))
  function check(e, proof) {
    if (!specialized) {
      for (let i = 0; i < n; i++) for (let s = 0; s < m; s++) {
        box[i][s][0] = a[i][s] - e
        box[i][s][1] = a[i][s] + e
      }
      return checkRegretBox(w, box).counterexample
    }
    for (let i = 0; i < n; i++) {
      if (i === w) continue
      const unit = i < w ? 0 : 1
      for (let s = 0; s < m; s++) {
        if (a[i][s] - a[w][s] + unit > 2 * e) continue
        if (regret[i] + other[s] - a[w][s] + unit > 4 * e) continue
        if (!proof) return true
        const losses = a.map((row, k) => {
          const shifted = row.slice(), delta = k === i ? -e : e
          for (let t = 0; t < m; t++) shifted[t] += delta
          return shifted
        })
        losses[ids[s]][s] = a[ids[s]][s] - e
        return { winner: rank(losses).winner, losses }
      }
    }
    return null
  }
  while (high - low > 1) {
    let mid = Math.floor((high + low) / 2)
    if (check(mid, false)) high = mid
    else low = mid
  }
  return { winner: w, radius: low, counterexample: check(high, true) }
}
const methods = { publicBox: a => search(a, false), specialized: a => search(a, true), direct: regretRadius }
let seed = 952241, sink = 0

function pick(n) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed * n / 2 ** 32) }
const menu = Array.from({ length: 8 }, (_, j) => {
  const prices = moves.map(m => realized(m, 25 + j))
  return hedges.map((_, i) => prices.map(row => row[i]))
})
const cases = [['invoice', [[[3000, -2000], [1600, -900], [200, 200]]], 3000], ['treasury', menu, 40], ['synthetic', Array.from({ length: 5 }, () => Array.from({ length: 64 }, () => Array.from({ length: 128 }, () => pick(200001) - 100000))), 15]]
for (const [label, mats, repeats] of cases) {
  const times = {}, names = Object.keys(methods)
  for (const name of names) {
    times[name] = []
    for (const mat of mats) {
      const { winner, radius, counterexample: c } = methods[name](mat)
      assert.equal(winner, regretRadius(mat).winner); assert.equal(radius, regretRadius(mat).radius)
      assert.equal(rank(c.losses).winner, c.winner)
      assert.notEqual(c.winner, winner)
      for (let i = 0; i < mat.length; i++) for (let s = 0; s < mat[i].length; s++) {
        assert.ok(Math.abs(c.losses[i][s] - mat[i][s]) <= radius + 1)
      }
    }
  }
  for (let trial = -6; trial < 15; trial++) {
    for (let j = 0; j < names.length; j++) {
      const name = names[(j + trial + 6) % 3], fn = methods[name]
      let total = 0
      const start = performance.now()
      for (let i = 0; i < repeats; i++) {
        const r = fn(mats[i % mats.length])
        total += r.winner + r.radius + r.counterexample.winner
      }
      const ms = performance.now() - start
      if (trial >= 0) times[name].push(ms * 1000 / repeats)
      sink += total
    }
  }
  const medians = Object.fromEntries(names.map(n => [n, times[n].slice().sort((a, b) => a - b)[7]]))
  workloads.push({ label, repeats, medianUs: medians, samplesUs: times })
}
console.log(JSON.stringify({ node: process.version, arch: process.arch, warmup: 6, trials: 15, sink, workloads }, null, 2))
