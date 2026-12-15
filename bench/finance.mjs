// Run from the checkout after npm run build. All methods start with the
// same parsed moves and hedge menu. Include every build and output write.
import assert from 'node:assert/strict'
import { compileRegret, verifyRegret, auditRegretSupport, auditMenuSupport, hedgeRows,
  compileExpiry, verifyExpiry, compileRebalance } from '@twigjs/decision/quant'
import { fees, hedges, moves } from '../examples/data/rates-book.mjs'

const warmup = 5, trials = 15
function compare(methods) {
  const names = Object.keys(methods)
  const samplesMs = Object.fromEntries(names.map(k => [k, []]))
  const reference = methods[names[0]]()
  for (let t = -warmup; t < trials; t++) {
    for (let j = 0; j < names.length; j++) {
      const k = names[(t + warmup + j) % names.length]
      const start = performance.now()
      const output = methods[k]()
      const elapsed = performance.now() - start
      assert.deepEqual(output, reference, k)
      if (t >= 0) samplesMs[k].push(elapsed)
    }
  }
  const medianMs = Object.fromEntries(names.map(k => [k, samplesMs[k].toSorted((a,b) => a-b)[trials >> 1]]))
  return { cells: reference.length, medianMs, samplesMs }
}

const n = hedges.length
const count = fees[1] + 1 // fees start at zero in this fixture
const price = (data = moves) => hedges.map(({ exposure: [x,y] }) => data.map(([a,b]) => a*x + b*y))

// Strong fixed-slope baseline. A pair only needs one maximum before fees.
function pairGaps(cost, start, end) {
  const gaps = new Int32Array(n*n)
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    let max = -Infinity, min = Infinity
    for (let t = start; t < end; t++) {
      const d = cost[i][t] - cost[j][t]
      if (d > max) max = d
      if (d < min) min = d
    }
    gaps[i*n+j] = max
    gaps[j*n+i] = -min
  }
  return gaps
}
function allRegrets(data = moves) {
  const gaps = pairGaps(price(data), 0, data.length)
  const result = new Int32Array(n * count)
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const slope = hedges[i].turnover - hedges[j].turnover
    for (let x = 0; x < count; x++) {
      const k = i*count+x
      result[k] = Math.max(result[k], gaps[i*n+j] + x*slope)
    }
  }
  return result
}
function viaProof(audit) {
  const rows = hedgeRows(hedges, moves)
  // The audit includes its own full proof verification.
  const proof = audit ? auditRegretSupport(rows, fees).proof : compileRegret(rows, fees).certificate()
  if (!audit) assert.ok(verifyRegret(rows, fees, proof))
  const result = new Int32Array(n * count)
  for (const span of proof) {
    for (let i = 0; i < n; i++) {
      const { scenario: s, oracle: j } = span.witnesses[i]
      const a = rows[i].losses[s] - rows[j].losses[s]
      const b = rows[i].slope - rows[j].slope
      for (let x = span.lo; x <= span.hi; x++) result[i*count+x] = a + b*x
    }
  }
  return result
}

// Pay for all six dates and their minimality proof before narrowing the
// data. The same proof covers all subsets. Measure just one output grid.
function viaMenuAudit() {
  const report = auditMenuSupport(hedgeRows(hedges, moves), fees)
  return allRegrets(report.scenarios.map(s => moves[s]))
}

// A charge applies each time a lot changes hands. Include the final close.
const lookback = 60
function daily() {
  const cost = price()
  const lots = hedges.map(h => [(80-h.exposure[0])/40, (120-h.exposure[1])/60])
  const dist = lots.map(([a,b]) => lots.map(([x,y]) => Math.abs(x-a)+Math.abs(y-b)))
  const prior = new Int32Array(count) // row 0 is flat
  const net = new Int32Array(count)
  for (let t = lookback; t < moves.length; t++) {
    const gaps = pairGaps(cost, t-lookback, t)
    for (let f = 0; f < count; f++) {
      const d = dist[prior[f]]
      let best = Infinity, row = 0
      for (let i = 0; i < n; i++) {
        let risk = 0
        for (let j = 0; j < n && risk < best; j++) {
          risk = Math.max(risk, gaps[i*n+j] + (d[i]-d[j])*f)
        }
        if (risk < best) { best = risk; row = i }
      }
      net[f] += cost[row][t] + d[row]*f
      prior[f] = row
    }
  }
  for (let f = 0; f < count; f++) net[f] += dist[0][prior[f]]*f
  return net
}
function paths() {
  const rows = hedgeRows(hedges, moves).map((r, i) => ({ ...r,
    lots: [(80-hedges[i].exposure[0])/40, (120-hedges[i].exposure[1])/60] }))
  const net = new Int32Array(count)
  for (const b of compileRebalance(rows, lookback, fees).intervals()) {
    for (let f = b.lo; f <= b.hi; f++) net[f] = b.marketLoss + b.turnover*f
  }
  return net
}

const book = [{ name: 'Cash', netCost: 0, feeUnits: 0 }, {
  name: 'Spread', netCost: 49800, feeUnits: 4,
  legs: [9000, 10000, 11000].map((strike, i) => ({
    kind: 'call', strike, contracts: i === 1 ? -2 : 1, multiplier: 100
  }))
}]
const spots = [8000, 12000], commissions = [0, 200]
function spread(grid) {
  const out = new Int32Array(201)
  for (let f = 0; f <= 200; f++) {
    const debit = 49800 + 4*f
    let peak = 0
    if (grid) {
      for (let s = 8000; s <= 12000; s++) peak = Math.max(peak, 100 * (1000 - Math.abs(s - 10000)))
    } else peak = 100000
    out[f] = Number(peak - debit > debit)
  }
  return out
}
function viaStrikes() {
  const plan = compileExpiry(book, spots, commissions)
  assert.ok(verifyExpiry(book, spots, commissions, plan.certificate()))
  const out = new Int32Array(201)
  for (const b of plan.intervals()) out.fill(b.winner, b.lo, b.hi+1)
  return out
}

console.log(JSON.stringify({ node: process.version, arch: process.arch, warmup, trials,
  regrets: compare({ pairs: allRegrets, verified: () => viaProof(false), audited: () => viaProof(true), menu: viaMenuAudit }),
  netLoss: compare({ daily, paths }),
  butterfly: compare({ formula: () => spread(false), grid: () => spread(true), verified: viaStrikes })
}, null, 2))
