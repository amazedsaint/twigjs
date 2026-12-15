// Run node scripts/audit-expected.mjs after building. No market feed or network.
// All oracle prices use BigInt and the original row order, including at ties.
import assert from 'node:assert/strict'
import { compileExpectedLoss, verifyExpectedLoss } from '@twigjs/decision/quant'

function generator(seed) {
  return n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor(n * (seed / 2 ** 32))
  }
}

function simplex(total, columns) {
  if (columns === 1) return [[total]]
  const result = []
  for (let j = 0; j <= total; j++) {
    for (const rest of simplex(total - j, columns - 1)) result.push([j, ...rest])
  }
  return result
}

function distance(p, q) {
  assert.equal(q.length, p.length)
  assert.ok(q.every(x => Number.isInteger(x) && x >= 0))
  const sum = xs => xs.reduce((a, b) => a + b, 0)
  assert.equal(sum(p), sum(q))
  return p.reduce((d, x, i) => d + Math.abs(x - q[i]), 0) / 2
}

function prices(rows, losses, weights, fee) {
  return rows.map(({ slope }, i) => {
    const charge = BigInt(slope) * BigInt(fee)
    let sum = 0n
    for (let s = 0; s < weights.length; s++) {
      sum += BigInt(weights[s]) * (BigInt(losses[i][s]) + charge)
    }
    return sum
  })
}

// For a fixed distribution, raise every entry of the proposed winner and
// lower every other entry. This realizes the worst relative price against
// all rivals at once. The exhaustive CI test also visits interior errors.
function choose(costs, candidate = -1, errorCost = 0n) {
  let best = 0
  for (let i = 1; i < costs.length; i++) {
    const a = costs[i] + (i === candidate ? errorCost : -errorCost)
    const b = costs[best] + (best === candidate ? errorCost : -errorCost)
    if (a < b) best = i
  }
  return best
}

function replay(rows, p, [lo, hi], budget, winner, alt) {
  assert.ok(Number.isInteger(alt.fee) && lo <= alt.fee && alt.fee <= hi)
  assert.ok(distance(p, alt.weights) <= budget.moves)
  assert.equal(alt.losses.length, rows.length)
  alt.losses.forEach((row, i) => {
    assert.equal(row.length, p.length)
    row.forEach((v, s) => {
      assert.ok(Number.isSafeInteger(v) && Math.abs(v - rows[i].losses[s]) <= budget.error)
    })
  })
  assert.equal(choose(prices(rows, alt.losses, alt.weights, alt.fee)), alt.winner)
  assert.notEqual(alt.winner, winner)
}

function smallMenus(seed) {
  const pick = generator(seed)
  const stats = {
    seed, menus: 0, fees: 0, distributions: 0, bands: 0, witnesses: 0,
    certificates: 0, unstable: 0, forgeries: 0
  }
  const min = -(2 ** 31), max = 2 ** 31 - 1
  const domains = [[-3, 3], [min, max], [min, min + 10], [max - 11, max], [0, 0]]
  for (let trial = 0; trial < 5000; trial++) {
    const n = 1 + pick(5), m = 1 + pick(4), total = 1 + pick(8)
    const all = simplex(total, m), p = all[pick(all.length)]
    const domain = domains[trial % domains.length]
    const [lo, hi] = domain, scale = Math.max(Math.abs(lo), Math.abs(hi), 1)
    const limit = Math.floor(2 ** 48 / total), maxSlope = Math.floor(limit / scale)
    const mode = trial % 4
    const rows = Array.from({ length: n }, (_, i) => {
      const sign = pick(2) ? -1 : 1
      const slope = sign * (mode === 0 ? pick(4) : mode === 1 ? maxSlope - pick(4) : pick(maxSlope + 1))
      const maxLoss = limit - Math.abs(slope) * scale
      const losses = p.map(() =>
        (pick(2) ? -1 : 1) * (mode === 0 ? pick(9) : maxLoss - Math.min(pick(10), maxLoss)))
      return { name: String(i), slope, losses }
    })
    if (trial % 7 === 0 && n > 1) rows[1] = { ...rows[0], losses: rows[0].losses.slice() }
    const raw = rows.map(r => r.losses)
    const errors = [0, 1, limit - pick(10), pick(4)]
    const budget = { moves: pick(total + 1), error: errors[mode] }
    const errorCost = BigInt(total) * BigInt(budget.error)
    const plan = compileExpectedLoss(rows, p, domain)
    const bands = plan.intervals(budget)

    // Visit every fee on the small grids. On the full int32 grid include
    // both ends of every reported band, the midpoint and a seeded probe.
    const fees = new Set([lo, hi, Math.floor((hi + lo) / 2), lo + pick(hi - lo + 1)])
    let cursor = lo
    for (const band of bands) {
      assert.equal(band.lo, cursor)
      assert.ok(band.hi >= cursor)
      fees.add(band.lo)
      fees.add(band.hi)
      cursor = band.hi + 1
    }
    assert.equal(cursor, hi + 1)
    if (hi - lo <= 14) for (let x = lo; x <= hi; x++) fees.add(x)
    stats.bands += bands.length

    // At fixed weights and fixed errors every pairwise gap is affine in
    // the fee, so stability of one row at both endpoints covers the span.
    const fixed = choose(prices(rows, raw, p, lo))
    let holds = true
    for (const fee of fees) {
      const costs = prices(rows, raw, p, fee), winner = choose(costs)
      const why = plan.explain(fee)
      assert.equal(plan.winner(fee), winner)
      assert.equal(why.winner, winner)
      assert.equal(BigInt(why.numerator), costs[winner])
      assert.equal(why.total, total)
      let radius = total, stable = true
      for (const q of all) {
        const next = prices(rows, raw, q, fee), d = distance(p, q)
        if (choose(next) !== winner) radius = Math.min(radius, d - 1)
        if (d <= budget.moves && choose(next, winner, errorCost) !== winner) stable = false
        stats.distributions++
      }
      assert.equal(why.radius, radius)
      if (radius === total) assert.equal(why.counterexample, null)
      else {
        const alt = why.counterexample
        assert.equal(alt.moves, distance(p, alt.weights))
        assert.equal(alt.moves, radius + 1)
        assert.equal(choose(prices(rows, raw, alt.weights, fee)), alt.winner)
        assert.notEqual(winner, alt.winner)
        stats.witnesses++
      }
      const band = bands.find(b => b.lo <= fee && fee <= b.hi)
      assert.equal(band.winner, stable ? winner : null)
      if (!stable || fixed !== winner) holds = false
      stats.fees++
    }

    const result = plan.certify(domain, budget)
    assert.equal(result.stable, holds)
    if (holds) {
      assert.ok(verifyExpectedLoss(rows, p, domain, budget, result.proof))
      assert.equal(result.proof.winner, fixed)
      stats.certificates++
    } else {
      replay(rows, p, domain, budget, fixed, result.counterexample)
      stats.unstable++
    }
    // Try every wrong row, including all rows when no guarantee exists.
    for (let i = 0; i < n; i++) {
      if (holds && i === fixed) continue
      const thresholds = holds ? result.proof.thresholds.slice()
        : rows.map((_, j) => i === j ? 0 : pick(4) * limit)
      thresholds[i] = 0
      assert.equal(verifyExpectedLoss(rows, p, domain, budget, { winner: i, thresholds }), false)
      stats.forgeries++
    }
    stats.menus++
  }
  return stats
}

function billionUnits(seed) {
  const pick = generator(seed)
  const total = 1_000_000_000, p = [500_000_001, 499_999_999], domain = [-32, 32]
  // Up to a common term, each nominal cost is a squared distance from
  // the row's center plus a small shift. All 65 rows must win somewhere.
  const rows = Array.from({ length: 65 }, (_, i) => {
    const center = i - 32, shift = pick(150000) - 75000, base = 64 * center * center
    return { name: String(i), losses: [base + shift, base - shift], slope: -128 * center }
  })
  const raw = rows.map(r => r.losses)
  const plan = compileExpectedLoss(rows, p, domain)
  assert.equal(plan.intervals().length, rows.length)

  // Two outcomes leave one free weight. For any fixed fee, pairwise
  // differences are affine in that weight. Check the two feasible ends.
  function stable(fee, moves, error) {
    const winner = fee + 32
    const ends = [Math.max(0, p[0] - moves), Math.min(total, p[0] + moves)]
    for (const a of ends) {
      const costs = prices(rows, raw, [a, total - a], fee)
      if (choose(costs, winner, BigInt(total) * BigInt(error)) !== winner) return false
    }
    return true
  }

  const movement = new Set([0, 1, 10, total - 1, total])
  for (let fee = -32; fee <= 32; fee++) {
    const why = plan.explain(fee)
    const nominal = choose(prices(rows, raw, p, fee))
    assert.equal(nominal, fee + 32)
    assert.equal(why.winner, nominal)
    let lo = 0, hi = total + 1
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (stable(fee, mid, 0)) lo = mid
      else hi = mid
    }
    assert.equal(why.radius, lo)
    movement.add(lo)
    if (lo < total) movement.add(lo + 1)
  }
  const errors = [0, 1, 11, 100000]
  const stats = {
    seed, total, radii: rows.length, moveBudgets: movement.size, errorBudgets: errors.length,
    checks: 0, certificates: 0, unstable: 0
  }
  for (const moves of movement) for (const error of errors) {
    const budget = { moves, error }
    const bands = plan.intervals(budget)
    for (let fee = -32; fee <= 32; fee++) {
      const band = bands.find(b => b.lo <= fee && fee <= b.hi)
      const holds = stable(fee, moves, error), span = [fee, fee]
      assert.equal(band.winner, holds ? fee + 32 : null)
      const cert = plan.certify(span, budget)
      assert.equal(cert.stable, holds)
      if (holds) {
        assert.ok(verifyExpectedLoss(rows, p, span, budget, cert.proof))
        stats.certificates++
      } else {
        replay(rows, p, span, budget, fee + 32, cert.counterexample)
        stats.unstable++
      }
      stats.checks++
    }
  }
  return stats
}

console.log(JSON.stringify({
  node: process.version, arch: process.arch,
  small: smallMenus(30941771), billion: billionUnits(123)
}, null, 2))
