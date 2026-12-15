import { compileRegret, verifyRegret } from './regret.js'
import type { RegretRow } from './regret.js'
import { checkRegretBox, regretRadius } from './regret-box.js'

export { compileRegret, verifyRegret, checkRegretBox, regretRadius }
export { compileRollingRegret } from './rolling.js'
export type { RollingRegretDecision } from './rolling.js'
export type { RegretRow, RegretDecision, RegretWitness, RegretProof } from './regret.js'

/** Observed moves in two factors, expressed in integer ticks. */
export type Shock = readonly [number, number]
/** All losses must use the same currency unit. Positive exposure means
 * a positive shock increases the loss. Fees are per unit turned over. */
export interface Hedge {
  name: string
  exposure: readonly [number, number]
  turnover: number
  fixed?: number
}

function pair(p: Shock) {
  if (!Array.isArray(p) || p.length !== 2 ||
      !Number.isSafeInteger(p[0]) || !Number.isSafeInteger(p[1])) throw RangeError('Expected two integer coordinates')
}

// Andrew's monotone chain. Use integer predicates even when a determinant
// formed by subtracting two nearly equal products would round to zero.
export function stressHull(shocks: readonly Shock[]): number[] {
  if (!Array.isArray(shocks) || !shocks.length) throw RangeError('Expected at least one shock')
  const points = Array.from(shocks, (p, i) => {
    pair(p)
    return { x: BigInt(p[0]), y: BigInt(p[1]), i }
  })
  points.sort((a, b) => a.x < b.x ? -1 : a.x > b.x ? 1 : a.y < b.y ? -1 : a.y > b.y ? 1 : a.i - b.i)
  const unique = points.filter((p, i) => !i || p.x !== points[i-1].x || p.y !== points[i-1].y)
  if (unique.length <= 2) return unique.map(p => p.i)
  function chain(data: typeof points) {
    const stack: typeof points = []
    for (const p of data) {
      while (stack.length > 1) {
        const a = stack[stack.length-2], b = stack[stack.length-1]
        if ((b.x-a.x)*(p.y-a.y) > (b.y-a.y)*(p.x-a.x)) break
        stack.pop()
      }
      stack.push(p)
    }
    return stack.slice(0, -1)
  }
  return [...chain(unique), ...chain(unique.reverse())].map(p => p.i)
}

/** Price the full linear book without any geometric pruning. */
export function hedgeRows(book: readonly Hedge[], shocks: readonly Shock[]): RegretRow[] {
  if (!book.length || !shocks.length) throw RangeError('Expected hedges and shocks')
  for (const p of shocks) pair(p)
  return Array.from(book, h => {
    if (typeof h?.name !== 'string') throw RangeError('Expected a named hedge')
    pair(h.exposure)
    const fixed = h.fixed === undefined ? 0 : h.fixed
    if (!Number.isSafeInteger(fixed) || !Number.isSafeInteger(h.turnover) || h.turnover < 0) {
      throw RangeError('Expected an integer fixed cost and nonnegative integer turnover')
    }
    const u = BigInt(h.exposure[0]), v = BigInt(h.exposure[1])
    const losses = shocks.map(([x, y]) => {
      const total = Number(BigInt(fixed) + u * BigInt(x) + v * BigInt(y))
      if (!Number.isSafeInteger(total)) throw RangeError('Loss is too large')
      return total
    })
    return { name: h.name, losses, slope: h.turnover }
  })
}

/** Build a two-factor stress policy. A proof refers to original scenario
 * indices, so verifyRegret(hedgeRows(book, shocks), fees, proof) can check it. */
export function compileHedge(book: readonly Hedge[], shocks: readonly Shock[], fees: readonly [number, number]) {
  if (fees[0] < 0) throw RangeError('Expected nonnegative fees')
  const vertices = stressHull(shocks)
  const reduced = hedgeRows(book, vertices.map(i => shocks[i]))
  const plan = compileRegret(reduced, fees)
  return {
    vertices: () => vertices.slice(),
    winner: plan.winner,
    intervals: plan.intervals,
    explain(fee: number) {
      const why = plan.explain(fee)
      return { ...why, scenario: vertices[why.scenario] }
    },
    certificate() {
      return plan.certificate().map(part => ({
        ...part, witnesses: part.witnesses.map(w => ({ ...w, scenario: vertices[w.scenario] }))
      }))
    }
  }
}

/** Screen each action by its largest signed loss, including the fee. The oracle
 * uses the very same eligible set. A null winner means nothing fits. */
export function compileCappedHedge(book: readonly Hedge[], shocks: readonly Shock[],
                                    fees: readonly [number, number], maxLoss: number) {
  if (!Number.isSafeInteger(maxLoss) || Math.abs(maxLoss) > 2 ** 49) {
    throw RangeError('Expected an integer stress loss cap within ±2^49')
  }
  const [lo, hi] = fees
  if (lo < 0 || lo > hi || !Number.isInteger(lo) || !Number.isInteger(hi) || hi >= 2 ** 31 || fees.length !== 2) {
    throw RangeError('Expected a nonnegative int32 fee range')
  }
  const vertices = stressHull(shocks)
  if (!book.length || book.length ** 3 * vertices.length > 2_000_000) {
    throw RangeError('Expected 1 to 2,000,000 action triples times hull size')
  }
  const rows = hedgeRows(book, vertices.map(i => shocks[i]))
  const last = rows.map((row, i) => {
    const cost = book[i].turnover
    let peak = -Infinity
    for (const x of row.losses) {
      if (Math.abs(x) + cost * Math.max(1, hi) > 2 ** 49) throw RangeError('Loss exceeds integer budget')
      peak = Math.max(peak, x)
    }
    if (peak > maxLoss) return -1
    if (!cost) return hi
    return Math.min(hi, Number(BigInt(maxLoss - peak) / BigInt(cost)))
  })
  const starts = [...new Set([lo, ...last.filter(x => x >= lo && x < hi).map(x => x + 1)])].sort((a,b) => a-b)
  const bands: { lo: number; hi: number; winner: number | null }[] = []
  const spans = starts.map((start, k) => {
    const end = (starts[k+1] ?? hi+1) - 1
    const eligible = rows.map((_, i) => i).filter(i => last[i] >= start)
    const fit = eligible.length ? compileRegret(eligible.map(i => rows[i]), [start, end]) : null
    const runs = fit ? fit.intervals().map(r => ({ ...r, winner: eligible[r.winner] })) :
      [{ lo: start, hi: end, winner: null }]
    for (const run of runs) {
      const prior = bands[bands.length - 1]
      if (prior && prior.winner === run.winner) prior.hi = run.hi
      else bands.push(run)
    }
    // The translated bands already contain every decision. Release the
    // subplan's pairwise cache and witnesses before building the next one.
    return { hi: end, eligible }
  })
  function at<T extends { hi: number }>(ranges: T[], fee: number): T {
    if (!Number.isInteger(fee) || fee < lo || fee > hi) throw RangeError('Fee outside integer domain')
    let l = 0, r = ranges.length - 1
    while (l < r) {
      const mid = (l + r) >>> 1
      if (fee > ranges[mid].hi) l = mid + 1
      else r = mid
    }
    return ranges[l]
  }
  return {
    winner(fee: number) { return at(bands, fee).winner },
    eligible(fee: number) { return at(spans, fee).eligible.slice() },
    intervals: () => bands.map(b => ({ ...b }))
  }
}

export { compileExpectedLoss, verifyExpectedLoss } from './expected.js'
export type { ExpectedRow, ExpectedDecision, ExpectedBand, ExpectedProof, ExpectedFailure, ErrorBudget } from './expected.js'
export { compileExpiry, verifyExpiry } from './expiry.js'
export type { ExpiryLeg, ExpiryPosition } from './expiry.js'
export { compileRebalance } from './rebalance.js'
export type { RebalanceRow } from './rebalance.js'
export { compilePortfolio } from './portfolio.js'
export type { PortfolioAsset, PortfolioDecision, PortfolioBand } from './portfolio.js'
export { auditRegretSupport, verifyRegretSupport } from './support.js'
export type { RegretSupport, SupportWitness } from './support.js'
export { auditMenuSupport, verifyMenuSupport } from './menu-support.js'
export type { MenuSupport } from './menu-support.js'
export { compileSwitchHistory, historyBounds } from './switch-history.js'
export type { SwitchEngine } from './switch-history.js'
export { compileSwitchReceipt } from './switch-receipt.js'
export type { SwitchReceipt, SwitchReceiptPlan } from './switch-receipt.js'
export { createSwitchLearner, switchCeiling } from './switch-learner.js'
export type { SwitchLearnerOptions } from './switch-learner.js'
