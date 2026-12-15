import { validate } from './regret.js'
import type { RegretRow } from './regret.js'

export interface MenuSupport {
  /** Indices into the original scenario list. */
  scenarios: number[]
  /** Each pair must retain a maximizer. Their maximizing sets are disjoint. */
  witnesses: { row: number; rival: number }[]
  lowerBound: number
  minimum: boolean
}
type Fees = readonly [number, number]
type ScalarRow = RegretRow & { slope: number }

function check(rows: readonly RegretRow[], fees: Fees): asserts rows is readonly ScalarRow[] {
  validate(rows, fees)
  if (rows.some(r => typeof r.slope !== 'number')) {
    throw RangeError('Menu support requires one fee slope per action')
  }
}

/**
 * Preserve all regrets after any deletion of actions, keeping original
 * prices and fees. In a two-row menu the regret of i is the positive
 * part of its largest gap to j. Larger menus just maximize these terms.
 */
export function auditMenuSupport(rows: readonly RegretRow[], fees: Fees): MenuSupport {
  check(rows, fees)
  const n = rows.length, m = rows[0].losses.length
  const peaks = new Float64Array(n*n)
  const counts = new Int32Array(n*n)
  const order: number[] = []
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (i === j) continue
    const k = i*n+j
    let best = -Infinity, ties = 0
    for (let s = 0; s < m; s++) {
      const gap = rows[i].losses[s] - rows[j].losses[s]
      if (gap > best) { best = gap; ties = 1 }
      else if (gap === best) ties++
    }
    const b = rows[i].slope - rows[j].slope
    // The maximizing set is independent of the fee. If the gap is never
    // positive, the self comparison already covers this rival.
    if (best + b * (b > 0 ? fees[1] : fees[0]) <= 0) continue
    peaks[k] = best
    counts[k] = ties
    order.push(k)
  }

  // Rare maxima first. Only issue a minimality claim if a matching
  // lower bound can be verified independently of this greedy order.
  order.sort((a,b) => counts[a] - counts[b])
  const taken = new Set<number>(), reserved = new Uint8Array(m)
  const witnesses: MenuSupport['witnesses'] = []
  for (const k of order) {
    const row = Math.floor(k/n), rival = k % n
    const a = rows[row].losses, b = rows[rival].losses
    let first = -1, covered = false, disjoint = true
    for (let s = 0; s < m; s++) if (a[s] - b[s] === peaks[k]) {
      if (first < 0) first = s
      if (taken.has(s)) covered = true
      if (reserved[s]) disjoint = false
    }
    if (!covered) taken.add(first)
    if (disjoint) {
      witnesses.push({ row, rival })
      for (let s = 0; s < m; s++) if (a[s] - b[s] === peaks[k]) reserved[s] = 1
    }
  }
  if (!taken.size) taken.add(0)
  const scenarios = [...taken].sort((a,b) => a-b)
  const lowerBound = Math.max(1, witnesses.length)
  const report = { scenarios, witnesses, lowerBound, minimum: scenarios.length === lowerBound }
  if (!verifyMenuSupport(rows, fees, report)) throw Error('Invalid menu support certificate')
  return report
}

/** Reprice the pair at both endpoints. A positive peak must be attained
 * in the subset. Check the entire set of maximizing scenarios for each
 * lower-bound witness, including any omitted scenarios tied for first. */
export function verifyMenuSupport(rows: readonly RegretRow[], fees: Fees, report: MenuSupport): boolean {
  check(rows, fees)
  const n = rows.length, m = rows[0].losses.length
  if (!report || !Array.isArray(report.scenarios) || !report.scenarios.length ||
      report.scenarios.length > m || !Array.isArray(report.witnesses) ||
      report.witnesses.length > report.scenarios.length ||
      report.lowerBound !== Math.max(1, report.witnesses.length) ||
      report.minimum !== (report.lowerBound === report.scenarios.length)) return false
  const kept = new Uint8Array(m), used = new Uint8Array(m)
  let last = -1
  for (const s of report.scenarios) {
    if (!Number.isInteger(s) || s <= last || s >= m) return false
    kept[s] = 1
    last = s
  }
  const pairs = new Set<number>()
  for (const w of report.witnesses) {
    if (!w || !Number.isInteger(w.row) || !Number.isInteger(w.rival) || w.row < 0 ||
        w.rival < 0 || w.row >= n || w.rival >= n || w.row === w.rival) return false
    pairs.add(w.row*n+w.rival)
  }
  if (pairs.size !== report.witnesses.length) return false
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (i === j) continue
    const a = rows[i], b = rows[j]
    let proved = false
    for (const fee of fees) {
      const gap = (s: number) => (a.losses[s] + fee*a.slope) - (b.losses[s] + fee*b.slope)
      let full = 0, subset = 0
      for (let s = 0; s < m; s++) {
        const v = gap(s)
        full = Math.max(full, v)
        if (kept[s]) subset = Math.max(subset, v)
      }
      if (full !== subset) return false
      if (!proved && full > 0 && pairs.has(i*n+j)) {
        for (let s = 0; s < m; s++) if (gap(s) === full) {
          if (used[s]) return false
          used[s] = 1
        }
        proved = true
      }
    }
    if (pairs.has(i*n+j) && !proved) return false
  }
  return true
}
