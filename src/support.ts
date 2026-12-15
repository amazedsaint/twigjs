import { compileRegret, validate, verifyRegret } from './regret.js'
import type { RegretRow, RegretProof } from './regret.js'

type Domain = readonly [number, number]

/** At this row and fee, deleting this scenario strictly lowers maximum regret. */
export interface SupportWitness {
  scenario: number
  row: number
  fee: number
  regret: number
  nextBest: number | null
}

export interface RegretSupport {
  /** Original column indices in increasing order. */
  scenarios: number[]
  /** One strict maximum per forced column. Their count bounds support size from below. */
  necessary: SupportWitness[]
  /** True only when every retained column has evidence of necessity. */
  minimum: boolean
  /** Certificate for the full input, using only retained scenario indices. */
  proof: RegretProof[]
}

const price = (r: RegretRow, s: number, x: number) =>
  r.losses[s] + (typeof r.slope === 'number' ? r.slope : r.slope[s]) * x

function budget(rows: readonly RegretRow[], count: number) {
  return rows.length * rows[0].losses.length * count <= 2_000_000
}

/** Verify that every action retains its entire regret curve, and independently
 * reprice each claimed strict maximum. Does not run the subset selection code. */
export function verifyRegretSupport(rows: readonly RegretRow[], domain: Domain, result: RegretSupport): boolean {
  validate(rows, domain)
  const m = rows[0].losses.length
  if (!result || !Array.isArray(result.scenarios) || !result.scenarios.length ||
      result.scenarios.length > m || !Array.isArray(result.necessary) ||
      result.necessary.length > result.scenarios.length || !Array.isArray(result.proof) ||
      !budget(rows, result.proof.length) || !budget(rows, result.necessary.length)) return false

  const selected = new Set<number>()
  let last = -1
  for (const s of result.scenarios) {
    if (!Number.isInteger(s) || s <= last || s >= m) return false
    selected.add(s)
    last = s
  }
  // A maximum over a subset cannot exceed the full maximum. A full-book
  // proof attained inside the subset gives the reverse inequality.
  if (!verifyRegret(rows, domain, result.proof)) return false
  for (const span of result.proof) {
    for (const w of span.witnesses) if (!selected.has(w.scenario)) return false
  }

  const forced = new Set<number>()
  for (const w of result.necessary) {
    if (!w || !selected.has(w.scenario) || forced.has(w.scenario) ||
        !Number.isInteger(w.row) || w.row < 0 || w.row >= rows.length ||
        !Number.isInteger(w.fee) || w.fee < domain[0] || w.fee > domain[1]) return false
    let other = -Infinity
    for (let s = 0; s < m; s++) {
      let gap = 0
      const cost = price(rows[w.row], s, w.fee)
      for (const rival of rows) gap = Math.max(gap, cost - price(rival, s, w.fee))
      if (s === w.scenario) {
        if (gap !== w.regret) return false
      } else other = Math.max(other, gap)
    }
    if (other >= w.regret || w.nextBest !== (m === 1 ? null : other)) return false
    forced.add(w.scenario)
  }
  return result.minimum === (forced.size === selected.size)
}

/** An optional audit after discovery. No probabilities or caps are preserved.
 * For each row, keep an attaining scenario at one interior tick per affine
 * span. An affine gap bounded above by an affine regret cannot touch at an
 * interior point without coinciding on the span. For one or two ticks,
 * check all of them. The extra probe at the domain start simplifies reports. */
export function auditRegretSupport(rows: readonly RegretRow[], domain: Domain): RegretSupport {
  const spans = compileRegret(rows, domain).certificate()
  const probes = new Set([domain[0]])
  for (const { lo, hi } of spans) {
    if (hi - lo >= 2) probes.add(lo + 1)
    else { probes.add(lo); probes.add(hi) }
  }
  if (!budget(rows, probes.size)) throw RangeError('Support audit exceeds 2,000,000 row-scenario probes')

  const m = rows[0].losses.length
  const low = new Float64Array(m)
  const forced = new Map<number, SupportWitness>()
  const selected = new Set<number>()

  // First collect all unique maxima. Then cover any remaining ties in
  // row order. Doing two passes avoids storing a dense table of ties.
  for (const uniqueOnly of [true, false]) for (const fee of probes) {
    low.fill(Infinity)
    for (const r of rows) for (let s = 0; s < m; s++) low[s] = Math.min(low[s], price(r, s, fee))
    for (let i = 0; i < rows.length; i++) {
      let top = -Infinity, second = -Infinity, scenario = -1, covered = false
      for (let s = 0; s < m; s++) {
        const gap = price(rows[i], s, fee) - low[s]
        if (gap > top) {
          second = top
          top = gap
          scenario = s
          covered = selected.has(s)
        } else {
          second = Math.max(second, gap)
          if (gap === top && selected.has(s)) covered = true
        }
      }
      if (!uniqueOnly) {
        if (!covered) selected.add(scenario)
      } else if (top > second) {
        const prior = forced.get(scenario)
        if (!prior || top - second > prior.regret - (prior.nextBest ?? -Infinity)) {
          forced.set(scenario, { scenario, row: i, fee, regret: top, nextBest: m === 1 ? null : second })
        }
        selected.add(scenario)
      }
    }
  }

  const scenarios = [...selected].sort((a, b) => a - b)
  const necessary = [...forced.values()].sort((a, b) => a.scenario - b.scenario)
  const reduced = rows.map(({ name, losses, slope }) => ({
    name, losses: scenarios.map(s => losses[s]),
    slope: typeof slope === 'number' ? slope : scenarios.map(s => slope[s])
  }))
  const proof = compileRegret(reduced, domain).certificate()
  for (const span of proof) for (const w of span.witnesses) w.scenario = scenarios[w.scenario]
  if (!budget(rows, proof.length) || !budget(rows, necessary.length)) {
    throw RangeError('Support verification exceeds 2,000,000 row-scenario probes')
  }
  const result = { scenarios, necessary, proof, minimum: necessary.length === scenarios.length }
  if (!verifyRegretSupport(rows, domain, result)) throw Error('Invalid scenario support certificate')
  return result
}
