import { locate, maker } from './regions.js'

/** Signed cost per outcome plus slope × fee. Lower costs are better. */
export interface ExpectedRow {
  name: string
  losses: readonly number[]
  slope: number
}
export interface ErrorBudget {
  /** Units of probability weight transferable between outcomes (half L1). */
  moves?: number
  /** Independent absolute error allowed in each loss cell, before fees. */
  error?: number
}
export interface ExpectedProof { winner: number; thresholds: number[] }
export interface ExpectedBand { lo: number; hi: number; winner: number | null }
export interface ExpectedFailure { fee: number; weights: number[]; losses: number[][]; winner: number }
type Fees = readonly [number, number]
export interface ExpectedDecision {
  winner(fee: number): number
  intervals(budget?: ErrorBudget): ExpectedBand[]
  explain(fee: number): {
    winner: number; numerator: number; total: number; radius: number
    counterexample: { weights: number[]; moves: number; winner: number } | null
  }
  certify(fees: Fees, budget?: ErrorBudget):
    { stable: true; proof: ExpectedProof } | { stable: false; counterexample: ExpectedFailure }
}

// Reserve room for differences, dual bounds, tie units and cell errors.
const limit = 2 ** 48
function range(fees: Fees, lo = -(2 ** 31), hi = 2 ** 31 - 1) {
  if (!Array.isArray(fees) || fees.length !== 2 || !Number.isInteger(fees[0]) ||
      !Number.isInteger(fees[1]) || fees[0] < lo || fees[1] > hi || fees[0] > fees[1]) {
    throw RangeError('Expected an inclusive signed 32-bit fee range inside the domain')
  }
}

function validate(rows: readonly ExpectedRow[], weights: readonly number[], fees: Fees) {
  range(fees)
  if (!Array.isArray(rows) || !rows.length || !Array.isArray(weights) || !weights.length ||
      rows.length ** 2 * weights.length > 2_000_000) throw RangeError('Invalid expected loss table size')
  let total = 0
  for (const w of weights) {
    if (!Number.isSafeInteger(w) || w < 0) throw RangeError('Expected nonnegative integer weights')
    total += w
  }
  if (total < 1 || total > 1_000_000_000) throw RangeError('Weight total must be between 1 and 1 billion')
  const scale = Math.max(1, Math.abs(fees[0]), Math.abs(fees[1]))
  for (const row of rows) {
    if (typeof row?.name !== 'string' || !Array.isArray(row.losses) ||
        row.losses.length !== weights.length || !Number.isSafeInteger(row.slope)) {
      throw RangeError('Expected a name, one loss per outcome and an integer slope')
    }
    for (const a of row.losses) {
      if (!Number.isSafeInteger(a) || (Math.abs(a) + scale * Math.abs(row.slope)) * total > limit) {
        throw RangeError('Weighted cost exceeds integer budget')
      }
    }
  }
  return total
}

function limits(budget: ErrorBudget, total: number) {
  if (!budget || typeof budget !== 'object' || Array.isArray(budget) ||
      Object.keys(budget).some(k => k !== 'moves' && k !== 'error')) throw RangeError('Invalid error budget')
  const { moves = 0, error = 0 } = budget
  if (!Number.isInteger(moves) || moves < 0 || moves > total ||
      !Number.isSafeInteger(error) || error < 0 || error * total > limit) {
    throw RangeError('Invalid probability or loss error')
  }
  return { moves, error }
}

function dot(a: readonly number[], b: readonly number[]) {
  let sum = 0
  for (let s = 0; s < a.length; s++) sum += a[s] * b[s]
  return sum
}

// d = rival cost - candidate cost. Move weight to a minimum of d,
// taking it first from the outcomes with the largest d. This ordering
// works at every fee, since adding a shared constant to d cancels.
function direction(candidate: ExpectedRow, rival: ExpectedRow, weights: number[]) {
  const d = rival.losses.map((value, s) => value - candidate.losses[s])
  let target = 0
  for (let s = 1; s < d.length; s++) if (d[s] < d[target]) target = s
  const donors: number[] = []
  for (let s = 0; s < d.length; s++) if (weights[s] && d[s] > d[target]) donors.push(s)
  donors.sort((a, b) => d[b] - d[a])
  const mass: number[] = [], gains: number[] = []
  let used = 0, gain = 0
  for (const s of donors) {
    used += weights[s]
    gain += weights[s] * (d[s] - d[target])
    mass.push(used)
    gains.push(gain)
  }
  return { target, donors, d, mass, gains }
}

type Direction = ReturnType<typeof direction>
function atLeast(xs: number[], value: number) {
  let l = 0, r = xs.length
  while (l < r) {
    const m = (l + r) >>> 1
    if (xs[m] < value) l = m + 1
    else r = m
  }
  return l
}

// The marginal gain at the final donor is also a dual certificate.
function support(p: Direction, moves: number) {
  const k = atLeast(p.mass, moves)
  if (k === p.mass.length) return { gain: p.gains[k-1] ?? 0, threshold: 0 }
  const threshold = p.d[p.donors[k]] - p.d[p.target]
  return { gain: p.gains[k] - threshold * (p.mass[k] - moves), threshold }
}

function transfer(weights: number[], p: Direction, moves: number) {
  const changed = weights.slice()
  for (const s of p.donors) {
    const take = Math.min(moves, weights[s])
    changed[s] -= take
    changed[p.target] += take
    moves -= take
    if (!moves) break
  }
  return changed
}

// Products remain exact throughout the validated domain.
function floor(a: number, b: number) {
  const q = Math.floor(a / b)
  return q * b > a ? q - 1 : q
}

export function compileExpectedLoss(input: readonly ExpectedRow[], initial: readonly number[],
    fees: Fees): ExpectedDecision {
  const total = validate(input, initial, fees)
  const [lo, hi] = fees, weights = initial.slice()
  const rows = input.map(row => ({ ...row, losses: row.losses.slice() }))
  const n = rows.length
  const base = rows.map(row => dot(row.losses, weights))
  const slope = rows.map(row => total * row.slope)
  // The nominal distribution is feasible under every budget. A row
  // that never wins nominally cannot have a guaranteed winning range.
  const build = maker<{ base: number; slope: number }>({
    op: '+', left: { op: 'field', name: 'base' },
    right: { op: '*', left: { op: 'field', name: 'slope' }, right: { op: 'rate' } }
  }, 1, { lo, hi })
  const nominal = build(base.map((v, i) => ({ base: v, slope: slope[i] })))
  if (!nominal) throw Error('Unable to build bounded expected loss envelope')
  const table = nominal
  // Keep the cache bounded even for a large menu with very few outcomes.
  const capacity = Math.min(8192, Math.floor(131072 / weights.length))
  const memo = new Map<number, Direction>()
  function pair(i: number, j: number) {
    const key = i * n + j
    let p = memo.get(key)
    if (!p) {
      p = direction(rows[i], rows[j], weights)
      if (memo.size < capacity) memo.set(key, p)
    }
    return p
  }
  function pick(x: number, w?: number[], costs?: number[][]) {
    if (!Number.isInteger(x) || x < lo || x > hi) throw RangeError('Fee outside domain')
    if (!w) return table.winners[locate(table, x)]
    let best = Infinity, winner = 0
    for (let i = 0; i < n; i++) {
      const cost = dot(costs ? costs[i] : rows[i].losses, w) + slope[i] * x
      if (cost < best) { best = cost; winner = i }
    }
    return winner
  }
  function intervals(budget: ErrorBudget = {}) {
    const { moves, error } = limits(budget, total)
    const stable: ExpectedBand[] = []
    for (let k = 0; k < table.winners.length; k++) {
      const i = table.winners[k]
      let left = table.starts[k], right = (table.starts[k+1] ?? hi + 1) - 1
      for (let j = 0; (moves || error) && j < n && left <= right; j++) {
        if (i === j) continue
        const risk = moves ? support(pair(i, j), moves).gain : 0
        // A tie with any earlier rival disqualifies i.
        const a = base[j] - base[i] - risk - 2 * total * error - Number(j < i)
        const b = slope[j] - slope[i]
        if (b > 0) left = Math.max(left, -floor(a, b))
        else if (b < 0) right = Math.min(right, floor(a, -b))
        else if (a < 0) left = right + 1
      }
      if (left <= right) stable.push({ lo: left || 0, hi: right || 0, winner: i })
    }
    const result: ExpectedBand[] = []
    let next = lo || 0
    for (const band of stable) {
      if (next < band.lo) result.push({ lo: next, hi: band.lo - 1, winner: null })
      result.push(band)
      next = band.hi + 1
    }
    if (next <= hi) result.push({ lo: next, hi: hi || 0, winner: null })
    return result
  }
  return {
    winner: fee => pick(fee),
    intervals,
    explain(fee) {
      const i = pick(fee)
      const numerator = base[i] + slope[i] * fee
      let first = total + 1, failed: Direction | undefined
      for (let j = 0; j < n; j++) {
        if (j === i) continue
        const p = pair(i, j)
        const need = base[j] + slope[j] * fee - numerator + Number(j > i)
        const k = atLeast(p.gains, need)
        if (k === p.gains.length) continue
        const perUnit = p.d[p.donors[k]] - p.d[p.target]
        const count = p.mass[k] - floor(p.gains[k] - need, perUnit)
        if (count < first) { first = count; failed = p }
      }
      const result = { winner: i, numerator, total, radius: first - 1 }
      if (!failed) return { ...result, counterexample: null }
      const w = transfer(weights, failed, first)
      return { ...result, counterexample: { weights: w, moves: first, winner: pick(fee, w) } }
    },
    certify(span, budget = {}) {
      range(span, lo, hi)
      const { moves, error } = limits(budget, total)
      const i = pick(span[0]), thresholds = new Array<number>(n).fill(0)
      for (let j = 0; j < n; j++) {
        if (j === i) continue
        const p = pair(i, j)
        const { gain, threshold } = support(p, moves)
        thresholds[j] = threshold
        const fee = slope[j] >= slope[i] ? span[0] : span[1]
        const gap = base[j] - base[i] + (slope[j] - slope[i]) * fee - gain - 2 * total * error
        if (gap >= Number(j < i)) continue
        const w = transfer(weights, p, moves)
        const losses = rows.map((r, k) => r.losses.map(v => v + (k === i ? error : k === j ? -error : 0)))
        return { stable: false, counterexample: { fee, weights: w, losses, winner: pick(fee, w, losses) } }
      }
      return { stable: true, proof: { winner: i, thresholds } }
    }
  }
}

/** Check an entire uncertainty region in one pass per rival. No sorting
 * or trust in the planner's directions or stored maxima is required. */
export function verifyExpectedLoss(rows: readonly ExpectedRow[], weights: readonly number[],
    fees: Fees, budget: ErrorBudget, proof: ExpectedProof): boolean {
  const total = validate(rows, weights, fees)
  const { moves, error } = limits(budget, total)
  if (!proof || !Number.isInteger(proof.winner) || proof.winner < 0 || proof.winner >= rows.length ||
      !Array.isArray(proof.thresholds) || proof.thresholds.length !== rows.length) return false
  const i = proof.winner
  if (proof.thresholds[i] !== 0) return false
  for (let j = 0; j < rows.length; j++) {
    if (i === j) continue
    const t = proof.thresholds[j]
    if (!Number.isSafeInteger(t) || t < 0 || t * total > 4 * limit) return false
    let min = Infinity
    for (let s = 0; s < weights.length; s++) min = Math.min(min, rows[j].losses[s] - rows[i].losses[s])
    // Any legal move can take at most t per unit plus every donor's
    // positive excess above t, even if all donated units go to the minimum.
    let lower = -moves * t - 2 * total * error
    for (let s = 0; s < weights.length; s++) {
      const d = rows[j].losses[s] - rows[i].losses[s]
      lower += weights[s] * (d - Math.max(0, d - min - t))
    }
    const b = rows[j].slope - rows[i].slope
    lower += total * b * (b < 0 ? fees[1] : fees[0])
    if (lower < Number(j < i)) return false
  }
  return true
}
