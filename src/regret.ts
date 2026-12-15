import type { Interval } from './index.js'

/** Loss in scenario s is losses[s] + slope[s] * input. A scalar slope applies everywhere. */
export interface RegretRow {
  name: string
  losses: readonly number[]
  slope: number | readonly number[]
}
export interface RegretWitness { scenario: number; oracle: number }
export interface RegretProof extends Interval { witnesses: RegretWitness[] }
export interface RegretDecision {
  winner(input: number): number
  winners(inputs: Int32Array, out?: Int32Array): Int32Array
  intervals(): Interval[]
  explain(input: number): Interval & RegretWitness & { regret: number }
  certificate(): RegretProof[]
  replace(rows: readonly RegretRow[]): void
}

type Domain = readonly [number, number]
export type Line = RegretWitness & { a: number; b: number; row: number }
type Piece = { lo: number; line: Line }
const bound = 2 ** 49
const at = (line: Line, x: number) => line.a + line.b * x
const slopeAt = (r: RegretRow, s: number) => typeof r.slope === 'number' ? r.slope : r.slope[s]
const loss = (r: RegretRow, s: number, x: number) => r.losses[s] + slopeAt(r, s) * x

export function validate(rows: readonly RegretRow[], domain: Domain) {
  if (!Array.isArray(domain) || domain.length !== 2 ||
    !Number.isInteger(domain[0]) || !Number.isInteger(domain[1]) ||
    domain[0] < -(2 ** 31) || domain[1] >= 2 ** 31 || domain[0] > domain[1]) {
    throw RangeError('Expected an inclusive int32 domain')
  }
  if (!Array.isArray(rows) || !rows.length) throw RangeError('No alternatives')
  const m = rows[0].losses.length
  if (!m || rows.length ** 2 * m > 2_000_000) throw RangeError('Expected 1 to 2,000,000 action-pair scenarios')
  const scale = Math.max(1, Math.abs(domain[0]), Math.abs(domain[1]))
  for (const row of rows) {
    if (typeof row.name !== 'string' || !Array.isArray(row.losses) || row.losses.length !== m ||
        (typeof row.slope !== 'number' && (!Array.isArray(row.slope) || row.slope.length !== m))) {
      throw RangeError('Rows must share the same ordered scenarios')
    }
    for (let s = 0; s < m; s++) {
      const a = row.losses[s], b = slopeAt(row, s)
      if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || Math.abs(a) + scale * Math.abs(b) > bound) {
        throw RangeError('Expected integer losses and slopes within the 2^49 bound')
      }
    }
  }
}

// All pairwise gaps fit in ±2^50. A sign change on a span where both
// functions are affine has one boundary. Integer bisection keeps exact ties.
function firstChange(left: Line, right: Line, lo: number, hi: number, lower: boolean) {
  while (lo + 1 < hi) {
    const mid = lo + Math.floor((hi - lo) / 2)
    const delta = at(right, mid) - at(left, mid)
    const take = lower ? delta < 0 || (delta === 0 && right.row < left.row) : delta > 0
    if (take) hi = mid
    else lo = mid
  }
  return hi
}

// For action i, R_i = max_(j,s) (loss_i - loss_j). If slopes don't
// depend on the scenario, only the largest intercept per pair matters.
type Prior = { rows: readonly RegretRow[]; peaks: Int32Array }
function upper(rows: readonly RegretRow[], i: number, [lo, hi]: Domain,
               peaks: Int32Array, unchanged: boolean[], prior?: Prior) {
  const r = rows[i]
  const lines: Line[] = [{ a: 0, b: 0, row: i, scenario: 0, oracle: i }]
  for (let j = 0; j < rows.length; j++) {
    if (i === j) continue
    const other = rows[j]
    if (typeof r.slope === 'number' && typeof other.slope === 'number') {
      const offset = i * rows.length + j
      let a = -Infinity, scenario = 0
      if (prior && unchanged[i] && unchanged[j]) {
        // A new fee slope can move a boundary, but cannot change the
        // scenario attaining the largest intercept difference.
        scenario = prior.peaks[offset]
        a = r.losses[scenario] - other.losses[scenario]
      } else {
        for (let s = 0; s < r.losses.length; s++) {
          const gap = r.losses[s] - other.losses[s]
          if (gap > a) { a = gap; scenario = s }
        }
      }
      peaks[offset] = scenario
      lines.push({ a, b: r.slope - other.slope, row: i, scenario, oracle: j })
    } else {
      for (let s = 0; s < r.losses.length; s++) {
        lines.push({ a: r.losses[s] - other.losses[s], b: slopeAt(r, s) - slopeAt(other, s),
          row: i, scenario: s, oracle: j })
      }
    }
  }
  return envelope(lines, lo, hi)
}

// Shared by ordinary menus and sliding windows. Both supply the same gap lines.
export function envelope(lines: Line[], lo: number, hi: number) {
  lines.sort((u, v) => u.b - v.b || v.a - u.a)
  const hull: Piece[] = []
  for (const line of lines) {
    // A steeper line that already wins where the last piece starts
    // eliminates that entire piece, including its last possible integer.
    while (hull.length) {
      const tail = hull[hull.length - 1]
      if (at(line, tail.lo) <= at(tail.line, tail.lo)) break
      hull.pop()
    }
    const prev = hull[hull.length - 1]
    if (!prev) hull.push({ lo, line })
    else if (at(line, hi) > at(prev.line, hi)) {
      hull.push({ lo: firstChange(prev.line, line, prev.lo, hi, false), line })
    }
  }
  return hull
}

function lowerOf(left: Piece[], right: Piece[], end: number) {
  const out: Piece[] = []
  function append(lo: number, line: Line) {
    if (out[out.length - 1]?.line !== line) out.push({ lo, line })
  }
  // Every row on the left comes before every row on the right.
  let i = 0, j = 0
  while (i < left.length && j < right.length) {
    const l = left[i], r = right[j]
    const lo = Math.max(l.lo, r.lo)
    const nextL = left[i + 1]?.lo ?? end + 1, nextR = right[j + 1]?.lo ?? end + 1
    const hi = Math.min(nextL, nextR) - 1
    const first = at(l.line, lo) <= at(r.line, lo) ? l.line : r.line
    const last = at(l.line, hi) <= at(r.line, hi) ? l.line : r.line
    append(lo, first)
    if (first !== last) append(firstChange(first, last, lo, hi, true), last)
    if (hi + 1 === nextL) i++
    if (hi + 1 === nextR) j++
  }
  return out
}

function locate(runs: readonly {lo: number}[], x: number) {
  let a = 0, b = runs.length
  while (a + 1 < b) {
    const mid = (a + b) >>> 1
    if (runs[mid].lo <= x) a = mid
    else b = mid
  }
  return a
}

/** Compile exact integer minimax-regret intervals for a finite menu. */
export function compileRegret(initial: readonly RegretRow[], domain: Domain): RegretDecision {
  validate(initial, domain)
  const [lo, hi] = domain
  const build = (source: readonly RegretRow[], prior?: Prior) => {
    const rows = source.map(r => ({ name: r.name, losses: r.losses.slice(),
      slope: typeof r.slope === 'number' ? r.slope : r.slope.slice() }))
    const peaks = new Int32Array(rows.length ** 2)
    const unchanged = rows.map((row, i) => {
      if (!prior || prior.rows.length !== rows.length || typeof prior.rows[i].slope !== 'number') return false
      const old = prior.rows[i].losses
      if (old.length !== row.losses.length) return false
      for (let s = 0; s < old.length; s++) if (old[s] !== row.losses[s]) return false
      return true
    })
    const hulls = rows.map((_, i) => upper(rows, i, [lo, hi], peaks, unchanged, prior))
    return { rows, ...schedule(hulls, hi), peaks }
  }
  let state = build(initial)
  return {
    ...readSchedule(lo, hi, () => state,
      ({ scenario, oracle }) => ({ scenario, oracle }),
      (i, s, x) => loss(state.rows[i], s, x)),
    replace(rows) {
      validate(rows, [lo, hi])
      state = build(rows, state)
    }
  }
}

export function schedule(hulls: Piece[][], hi: number) {
  let layer = hulls
  while (layer.length > 1) {
    const next: Piece[][] = []
    for (let i = 0; i < layer.length; i += 2) {
      next.push(layer[i+1] ? lowerOf(layer[i], layer[i+1], hi) : layer[i])
    }
    layer = next
  }
  const best = layer[0], bands: Interval[] = []
  for (const piece of best) {
    const last = bands[bands.length - 1]
    if (last?.winner === piece.line.row) continue
    if (last) last.hi = piece.lo - 1
    bands.push({ lo: piece.lo, hi, winner: piece.line.row })
  }
  return { hulls, best, bands }
}

// A window can retain its schedule while the scenario attaining a maximum
// expires. Resolve witnesses against the live data only when requested.
export function readSchedule(lo: number, hi: number, current: () => ReturnType<typeof schedule>,
  resolve: (line: Line) => RegretWitness,
  price: (row: number, scenario: number, x: number) => number): Omit<RegretDecision, 'replace'> {
  function range(x: number) {
    if (!Number.isInteger(x) || x < lo || x > hi) throw RangeError('Input outside integer domain')
    const { bands } = current()
    return bands[locate(bands, x)]
  }
  return {
    winner: x => range(x).winner,
    winners(inputs, out = new Int32Array(inputs.length)) {
      if (!(inputs instanceof Int32Array) || !(out instanceof Int32Array) || out.length < inputs.length) {
        throw RangeError('Expected Int32Array input and sufficient output space')
      }
      if (inputs.buffer === out.buffer && inputs.byteOffset !== out.byteOffset) inputs = inputs.slice()
      const runs = current().bands
      for (let k = 0; k < inputs.length; k++) {
        const x = inputs[k]
        if (x < lo || x > hi) throw RangeError('Input outside integer domain')
        if (runs.length <= 8) {
          let j = 0
          while (runs[j].hi < x) j++
          out[k] = runs[j].winner
        } else out[k] = runs[locate(runs, x)].winner
      }
      return out
    },
    intervals: () => current().bands.map(r => ({ ...r })),
    explain(x) {
      const band = range(x)
      const { hulls, best } = current()
      const { line } = best[locate(best, x)]
      const { scenario } = resolve(line)
      let oracle = 0
      for (let j = 1; j < hulls.length; j++) {
        if (price(j, scenario, x) < price(oracle, scenario, x)) oracle = j
      }
      return { ...band, scenario, oracle, regret: at(line, x) }
    },
    certificate() {
      const { best, hulls } = current()
      const starts = new Set(best.map(p => p.lo))
      for (const h of hulls) for (const p of h) starts.add(p.lo)
      if (starts.size * hulls.length > 2_000_000) throw RangeError('Certificate too large')
      const cuts = [...starts].sort((a, b) => a - b)
      return cuts.map((start, k) => ({
        lo: start, hi: (cuts[k+1] ?? hi + 1) - 1, winner: range(start).winner,
        witnesses: hulls.map(h => resolve(h[locate(h, start)].line))
      }))
    }
  }
}

// Reprice all the original scenarios independently of the builder. With
// fixed slopes, an unordered pair needs just its two extreme differences.
// This verifier never uses the planner's slope groups, queues or hulls.
function checkPairs(rows: readonly RegretRow[]) {
  const n = rows.length
  const gaps = new Float64Array(n * n)
  for (let i = 1; i < n; i++) for (let j = 0; j < i; j++) {
    const a = rows[i].losses, b = rows[j].losses
    let top = -Infinity, bottom = Infinity
    for (let s = 0; s < a.length; s++) {
      const gap = a[s] - b[s]
      top = Math.max(top, gap)
      bottom = Math.min(bottom, gap)
    }
    gaps[i*n + j] = top
    gaps[j*n + i] = -bottom
  }
  return gaps
}

/** Independently check a complete schedule. Each witness must attain the
 * row's maximum gap at both endpoints, making it valid throughout the span. */
export function verifyRegret(rows: readonly RegretRow[], domain: Domain, proof: readonly RegretProof[]) {
  validate(rows, domain)
  const m = rows[0].losses.length
  if (!Array.isArray(proof) || !proof.length) return false
  const n = rows.length
  // For narrow matrices or short proofs, a direct endpoint scan costs less.
  const pairs = m >= n && proof.length * 2 >= n && rows.every(r => typeof r.slope === 'number')
    ? checkPairs(rows) : null
  const worst = new Float64Array(n)
  let next = domain[0]
  for (const part of proof) {
    if (!part || part.lo !== next || !Number.isInteger(part.hi) || part.hi < next || part.hi > domain[1] ||
        !Array.isArray(part.witnesses) || part.witnesses.length !== rows.length) return false
    for (const x of [part.lo, part.hi]) {
      worst.fill(0)
      if (pairs) {
        for (let i = 0; i < n; i++) {
          const slope = rows[i].slope as number
          for (let j = 0; j < n; j++) {
            const gap = pairs[i*n + j] + (slope - (rows[j].slope as number)) * x
            if (gap > worst[i]) worst[i] = gap
          }
        }
      } else {
        for (let s = 0; s < m; s++) {
          let low = Infinity
          for (const r of rows) low = Math.min(low, loss(r, s, x))
          for (let i = 0; i < n; i++) worst[i] = Math.max(worst[i], loss(rows[i], s, x) - low)
        }
      }
      let best = 0
      for (let i = 0; i < rows.length; i++) {
        const witness = part.witnesses[i]
        if (!witness) return false
        const { scenario: s, oracle: j } = witness
        if (!Number.isInteger(s) || s < 0 || s >= m || !Number.isInteger(j) || j < 0 || j >= rows.length ||
          loss(rows[i], s, x) - loss(rows[j], s, x) !== worst[i]) return false
        if (worst[i] < worst[best]) best = i
      }
      if (part.winner !== best) return false
    }
    next = part.hi + 1
  }
  return next === domain[1] + 1
}
