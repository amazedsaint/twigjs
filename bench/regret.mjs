// Time construction, all replacements, winner reads and output writes. Every
// trial uses the same pre-generated inputs. Rotate order and check after timing.
// The million-step grid uses a 10,000× finer unit for both fees and losses.
// Fee sensitivity for a finite menu of synthetic hedges. All methods start
// empty, answer queries, then see three edits. Only the winner is requested.
import { deepStrictEqual } from 'node:assert/strict'
import { compileRegret } from '@twigjs/decision'
import { rng } from './workload.mjs'

const warmup = 4, trials = 12
function books(actions, scenarios, scale) {
  const random = rng(71475)
  const shocks = Array.from({ length: scenarios }, () => random(151) - 30)
  function hedge(i, change = 0) {
    const units = 5 * i + change
    const unhedged = 5 * (actions - 1) - units
    const losses = shocks.map(move => scale * (unhedged * move + random(101) - 50))
    return { name: 'hedge-' + i, losses, slope: units }
  }
  let rows = Array.from({ length: actions }, (_, i) => hedge(i))
  const versions = [rows]
  for (const [i, delta] of [[actions >> 1, -2], [1, 1], [actions - 1, -1]]) {
    rows = rows.slice()
    rows[i] = hedge(i, delta)
    versions.push(rows)
  }
  return versions
}

// Reuse the scratch vector across the session. First find the cheapest action
// in each scenario, then check regret, breaking ties in menu order.
function direct({ versions, fees, reads }, out, at) {
  const scenarios = versions[0][0].losses.length
  const low = new Int32Array(scenarios)
  for (const rows of versions) {
    const end = at + reads
    for (; at < end; at++) {
      const x = fees[at]
      const firstFee = x * rows[0].slope, first = rows[0].losses
      for (let s = 0; s < scenarios; s++) low[s] = first[s] + firstFee
      for (let i = 1; i < rows.length; i++) {
        const { losses, slope } = rows[i], fee = x * slope
        for (let s = 0; s < scenarios; s++) low[s] = Math.min(low[s], losses[s] + fee)
      }
      let pick = 0, best = Infinity
      for (let i = 0; i < rows.length && best; i++) {
        const { losses, slope } = rows[i], fee = x * slope
        let risk = 0
        for (let s = 0; s < scenarios && risk < best; s++) {
          risk = Math.max(risk, losses[s] + fee - low[s])
        }
        if (risk < best) { pick = i; best = risk }
      }
      out[at] = pick
    }
  }
}

// D[i,j] = max_s(loss[i,s] - loss[j,s]). The same pass gives D[j,i].
// Detect unchanged pairs by row identity. All costs in this trace fit int32.
function repair(d, rows, prev) {
  const n = rows.length
  for (let i = 1; i < n; i++) for (let j = 0; j < i; j++) {
    if (prev && rows[i] === prev[i] && rows[j] === prev[j]) continue
    const a = rows[i].losses, b = rows[j].losses
    let high = -Infinity, low = Infinity
    for (let s = 0; s < a.length; s++) {
      const gap = a[s] - b[s]
      high = Math.max(gap, high)
      low = Math.min(gap, low)
    }
    d[i * n + j] = high
    d[j * n + i] = -low
  }
}

function scan(d, rows, x) {
  let pick = 0, best = Infinity
  for (let i = 0; i < rows.length && best; i++) {
    let risk = 0
    const base = i * rows.length, q = rows[i].slope
    for (let j = 0; j < rows.length && risk < best; j++) {
      risk = Math.max(risk, d[base + j] + (q - rows[j].slope) * x)
    }
    if (risk < best) { pick = i; best = risk }
  }
  return pick
}

function pairs({ versions, fees, reads, limit }, out, at, lookup) {
  const d = new Int32Array(versions[0].length ** 2)
  const table = lookup ? new Uint8Array(limit + 1) : null
  for (let v = 0; v < versions.length; v++) {
    const rows = versions[v]
    repair(d, rows, versions[v - 1])
    const end = at + reads
    if (table) {
      for (let x = 0; x <= limit; x++) table[x] = scan(d, rows, x)
      for (; at < end; at++) out[at] = table[fees[at]]
    } else {
      for (; at < end; at++) out[at] = scan(d, rows, fees[at])
    }
  }
}

// Specialist for fee-invariant shocks. Jump to the first integer at
// which the active worst rival of any action, or the winner, changes.
// Here all integer numerators and products fit in signed 32 bits.
function sweep({ versions, fees, reads, limit }, out, at) {
  const n = versions[0].length, d = new Int32Array(n*n)
  const slopes = new Int32Array(n), regret = new Int32Array(n)
  for (let v = 0; v < versions.length; v++) {
    const rows = versions[v]
    repair(d, rows, versions[v-1])
    const cuts = [], picks = []
    for (let x = 0; x <= limit;) {
      let pick = 0, next = limit+1
      for (let i = 0; i < n; i++) {
        let active = 0, worst = -Infinity
        for (let j = 0; j < n; j++) {
          const gap = d[i*n+j] + (rows[i].slope - rows[j].slope)*x
          if (gap > worst) { worst = gap; active = j }
        }
        regret[i] = worst
        slopes[i] = rows[i].slope - rows[active].slope
        for (let j = 0; j < n; j++) {
          const delta = rows[active].slope - rows[j].slope
          if (delta <= 0) continue
          const margin = worst - (d[i*n+j] + (rows[i].slope - rows[j].slope)*x)
          next = Math.min(next, x + 1 + Math.floor(margin / delta))
        }
        if (regret[i] < regret[pick]) pick = i
      }
      for (let i = 0; i < n; i++) {
        const delta = slopes[pick] - slopes[i]
        if (delta <= 0) continue
        const margin = regret[i] - regret[pick] - Number(i < pick)
        next = Math.min(next, x + 1 + Math.floor(margin / delta))
      }
      if (picks[picks.length-1] !== pick) { cuts.push(x); picks.push(pick) }
      x = next
    }
    const end = at + reads
    for (; at < end; at++) {
      let i = 0
      while (i+1 < cuts.length && fees[at] >= cuts[i+1]) i++
      out[at] = picks[i]
    }
  }
}

function twig({ versions, fees, reads, limit }, out, at) {
  const plan = compileRegret(versions[0], [0, limit])
  for (let v = 0; v < versions.length; v++) {
    if (v) plan.replace(versions[v])
    const end = at + reads
    for (; at < end; at++) out[at] = plan.winner(fees[at])
  }
}

function batch({ versions, fees, reads, limit }, out, at) {
  const plan = compileRegret(versions[0], [0, limit])
  for (let v = 0; v < versions.length; v++) {
    if (v) plan.replace(versions[v])
    plan.winners(fees.subarray(at, at + reads), out.subarray(at, at + reads))
    at += reads
  }
}

function run(actions, scenarios, reads, sessions, scale = 1) {
  const versions = books(actions, scenarios, scale)
  const limit = 100 * scale, count = reads * versions.length
  const random = rng(2039)
  const fees = Int32Array.from({ length: sessions * count }, () => random(limit + 1))
  const trace = { versions, fees, reads, limit }
  const out = new Int32Array(fees.length), expected = new Int32Array(fees.length)
  for (let at = 0; at < fees.length; at += count) direct(trace, expected, at)
  const samplesUs = { direct: [], pairwise: [], sweep: [], twig: [], batch: [] }
  if (scale === 1) samplesUs.table = []
  const order = Object.keys(samplesUs)
  for (let t = -warmup; t < trials; t++) {
    order.push(order.shift())
    for (const name of order) {
      const method = name === 'direct' ? direct : name === 'twig' ? twig : name === 'sweep' ? sweep :
        name === 'batch' ? batch : pairs
      out.fill(255)
      const start = performance.now()
      for (let at = 0; at < fees.length; at += count) method(trace, out, at, name === 'table')
      const elapsed = performance.now() - start
      deepStrictEqual(out, expected)
      if (t >= 0) samplesUs[name].push(1000 * elapsed / sessions)
    }
  }
  const medianUs = Object.fromEntries(Object.entries(samplesUs).map(([k, times]) => {
    const sorted = times.slice().sort((a, b) => a - b)
    return [k, (sorted[trials / 2 - 1] + sorted[trials / 2]) / 2]
  }))
  return { actions, scenarios, limit, readsPerVersion: reads, sessions, medianUs, samplesUs }
}

console.log(JSON.stringify({
  node: process.version, arch: process.arch, warmup, trials, replacements: 3,
  workloads: [
    run(4, 16, 16, 64), run(4, 16, 4096, 4),
    run(12, 128, 16, 16), run(12, 128, 4096, 1),
    run(12, 128, 4096, 1, 10000)
  ]
}, null, 2))
