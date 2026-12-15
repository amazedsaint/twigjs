// Replay one new shock per update. The clock starts before pricing and ends
// after the last output write. No previous session's columns or caches survive.
import assert from 'node:assert/strict'
import { compileRegret, compileRollingRegret, verifyRegret } from '@twigjs/decision/quant'
import { moves, hedges, fees, realized } from '../examples/data/rates-book.mjs'

const width = 60, n = hedges.length, warmup = 5, trials = 15
const price = z => realized(z, 0)
const q = hedges.map(r => r.turnover)
function initial(data) {
  const rows = hedges.map(r => ({ name: r.name, slope: r.turnover, losses: [] }))
  for (let t = 0; t < width; t++) price(data[t]).forEach((v, i) => rows[i].losses.push(v))
  return rows
}
function shift(rows, values) {
  for (let i = 0; i < n; i++) {
    rows[i].losses.shift()
    rows[i].losses.push(values[i])
  }
}

function sdk(data, out, count, rolling, check) {
  const rows = initial(data)
  let plan = rolling ? compileRollingRegret(rows, fees) : compileRegret(rows, fees)
  let at = 0
  for (let t = width; t < data.length; t++) {
    if (t > width) {
      const col = price(data[t-1])
      if (rolling) plan.push(col)
      if (!rolling || check) shift(rows, col)
      if (!rolling) plan = compileRegret(rows, fees)
    }
    if (check && !verifyRegret(rows, fees, plan.certificate())) throw Error('Invalid certificate')
    if (count === 1) out[at] = plan.winner(25)
    else for (const r of plan.intervals()) out.fill(r.winner, at + r.lo, at + r.hi + 1)
    at += count
  }
  return rolling ? plan.stats() : null
}

// Specialist for one known fee. Compute gaps once per observation and
// rescan a row only if its previous maximum expires.
function fixed(data, out) {
  const gaps = new Int32Array(width * n)
  const peak = new Int32Array(n).fill(-1), when = new Int32Array(n)
  for (let t = 0; t < data.length-1; t++) {
    const costs = realized(data[t], 25), low = Math.min(...costs)
    const slot = t % width
    let best = 0
    for (let i = 0; i < n; i++) {
      const gap = costs[i] - low
      gaps[i * width + slot] = gap
      if (gap >= peak[i]) { peak[i] = gap; when[i] = slot }
      else if (when[i] === slot) {
        peak[i] = gap
        for (let k = 0; k < width; k++) {
          const candidate = gaps[i * width + k]
          if (candidate > peak[i]) { peak[i] = candidate; when[i] = k }
        }
      }
      if (peak[i] < peak[best]) best = i
    }
    if (t >= width-1) out[t-width+1] = best
  }
}

// Independent rolling pair maxima with a hand-coded integer sweep. These
// two traces fit int32. Reuse completed output if the pair table is identical.
function sweep(data, out, count) {
  const history = new Int32Array(n * width)
  const d = new Int32Array(n*n).fill(-2147483648)
  const when = new Int32Array(n*n)
  const risks = new Int32Array(n), slopes = new Int32Array(n)
  for (let t = 0; t < data.length - 1; t++) {
    const col = price(data[t]), slot = t % width
    history.set(col, slot * n)
    let changed = false
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = i*n+j, prior = d[k]
      let gap = col[i] - col[j]
      if (gap >= prior) when[k] = slot
      else if (when[k] !== slot) continue
      else {
        for (let s = 0; s < width; s++) {
          const g = history[s*n+i] - history[s*n+j]
          if (g > gap) { gap = g; when[k] = s }
        }
      }
      if (prior !== gap) changed = true
      d[k] = gap
    }
    if (t < width-1) continue
    const at = (t-width+1) * count
    if (!changed && at) {
      out.copyWithin(at, at-count, at)
      continue
    }
    for (let x = count === 1 ? 25 : 0; x <= fees[1];) {
      let next = fees[1] + 1, pick = 0
      for (let i = 0; i < n; i++) {
        let rival = 0, risk = -Infinity
        for (let j = 0; j < n; j++) {
          const gap = d[i*n+j] + (q[i] - q[j])*x
          if (gap > risk) { risk = gap; rival = j }
        }
        if (risk < risks[pick] || !i) pick = i
        risks[i] = risk
        if (count === 1) continue
        slopes[i] = q[i] - q[rival]
        for (let j = 0; j < n; j++) {
          const step = q[rival] - q[j]
          if (step <= 0) continue
          const margin = risk - d[i*n+j] - (q[i] - q[j])*x
          next = Math.min(next, x + 1 + Math.floor(margin / step))
        }
      }
      if (count === 1) { out[at] = pick; break }
      for (let i = 0; i < n; i++) {
        const step = slopes[pick] - slopes[i]
        if (step <= 0) continue
        const margin = risks[i] - risks[pick] - Number(i < pick)
        next = Math.min(next, x + 1 + Math.floor(margin / step))
      }
      out.fill(pick, at+x, at+next)
      x = next
    }
  }
}

// Untimed oracle. Directly price every action for each requested fee.
// No envelopes, rolling summaries or use of the previous answer.
function direct(data, count) {
  const out = new Int32Array((data.length-width)*count)
  const rows = data.map(price), worst = new Int32Array(n)
  let at = 0
  for (let t = width; t < data.length; t++) for (let k = 0; k < count; k++) {
    const fee = count === 1 ? 25 : k
    worst.fill(0)
    for (let s = t-width; s < t; s++) {
      let low = Infinity
      for (let i = 0; i < n; i++) low = Math.min(low, rows[s][i] + fee*q[i])
      for (let i = 0; i < n; i++) worst[i] = Math.max(worst[i], rows[s][i] + fee*q[i] - low)
    }
    let best = 0
    for (let i = 1; i < n; i++) if (worst[i] < worst[best]) best = i
    out[at++] = best
  }
  return out
}

function time(label, data, count) {
  const expected = direct(data, count), out = new Int32Array(expected.length)
  const methods = {
    rebuild: () => sdk(data, out, count, false, false),
    sweep: () => sweep(data, out, count),
    rolling: () => sdk(data, out, count, true, false)
  }
  if (count === 1) methods.fixed = () => fixed(data, out)
  else methods.checked = () => sdk(data, out, count, true, true)
  const order = Object.keys(methods)
  const samplesMs = Object.fromEntries(order.map(k => [k, []]))
  let stats
  for (let trial = -warmup; trial < trials; trial++) {
    order.push(order.shift())
    for (const k of order) {
      out.fill(-1)
      const start = performance.now()
      const meta = methods[k]()
      const ms = performance.now() - start
      if (k === 'rolling') stats = meta
      assert.deepEqual(out, expected, k)
      if (trial >= 0) samplesMs[k].push(ms)
    }
  }
  const medianMs = Object.fromEntries(order.map(k => [k, samplesMs[k].toSorted((a,b) => a-b)[trials >> 1]]))
  return { label, feesPerDay: count, checksPerSession: out.length, stats, medianMs, samplesMs }
}

// The synthetic ramp creates fresh extremes on every update.
const ramp = moves.map((_, i) => [i, -2*i])
console.log(JSON.stringify({ node: process.version, arch: process.arch, width, warmup, trials,
  workloads: [time('Treasury', moves, 1), time('Treasury', moves, 1501), time('ramp', ramp, 1501)]
}, null, 2))
