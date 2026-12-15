import { envelope, readSchedule, schedule, validate } from './regret.js'
import type { Line, RegretDecision, RegretRow } from './regret.js'

export interface RollingRegretDecision extends Omit<RegretDecision, 'replace'> {
  /** Drop the oldest scenario and append one pre-fee loss per action. */
  push(losses: readonly number[]): void
  stats(): { updates: number; peakChanges: number; invalidations: number; builds: number; slopeGroups: number }
}

// Is a new gap a + b*x ever strictly above a cached convex regret?
// Along pieces of slope < b the difference decreases, then increases.
// At an integer switch the minimum may be on either side of the cut.
function breaksEnvelope(h: ReturnType<typeof envelope>, a: number, b: number, hi: number) {
  let l = 0, r = h.length
  while (l < r) {
    const mid = (l + r) >>> 1
    if (h[mid].line.b < b) l = mid + 1
    else r = mid
  }
  if (l < h.length) {
    const { lo, line } = h[l]
    if (a + b * lo > line.a + line.b * lo) return true
  }
  if (!l) return false
  const x = l === h.length ? hi : h[l].lo - 1
  const { line } = h[l-1]
  return a + b * x > line.a + line.b * x
}

/** Exact sliding-window minimax regret. Scenarios start in oldest-first
 * order. Each action has a fixed scalar fee slope across all scenarios. */
export function compileRollingRegret(rows: readonly RegretRow[],
    domain: readonly [number, number]): RollingRegretDecision {
  validate(rows, domain)
  const [lo, hi] = domain
  const scale = Math.max(1, Math.abs(lo), Math.abs(hi))
  const n = rows.length, width = rows[0].losses.length
  const slopes = rows.map(row => {
    if (typeof row.slope !== 'number') throw RangeError('Rolling regret needs scalar slopes')
    return row.slope
  })

  // Rivals with the same fee slope can share a minimum in each scenario.
  // For each action i and slope c, keep the maximum over the live window
  // of loss[i] - min(loss[j] where slope[j] == c).
  const classes = [...new Set(slopes)]
  const g = classes.length, pairs = n * g
  const group = slopes.map(b => classes.indexOf(b))
  const history = new Float64Array(width * n)
  const cheapest = new Int32Array(width * g)
  const minima = new Float64Array(g)
  const incoming = new Float64Array(n)

  // One decreasing deque per action and rival slope. Slots are physical
  // ring offsets, so a slide never renumbers the surviving entries.
  const slots = new Int32Array(pairs * width)
  const gaps = new Float64Array(slots.length)
  const head = new Int32Array(pairs), length = new Int32Array(pairs)
  const active = new Uint8Array(pairs)
  let oldest = 0
  let cached: ReturnType<typeof schedule> | undefined
  let updates = 0, peakChanges = 0, invalidations = 0, builds = 0

  function advance(expire: boolean) {
    minima.fill(Infinity)
    for (let i = 0; i < n; i++) {
      const c = group[i]
      history[oldest * n + i] = incoming[i]
      if (incoming[i] < minima[c]) {
        minima[c] = incoming[i]
        cheapest[oldest * g + c] = i
      }
    }

    let changed = false
    for (let i = 0; i < n; i++) for (let c = 0; c < g; c++) {
      const k = i * g + c, base = k * width
      const gap = incoming[i] - minima[c]
      let h = head[k], size = length[k]
      const oldMax = gaps[base + h]
      if (expire && slots[base + h] === oldest) {
        h = h + 1 === width ? 0 : h + 1
        size--
      }
      while (size) {
        const tail = h + size - 1
        if (gaps[base + (tail >= width ? tail - width : tail)] > gap) break
        size--
      }
      const at = base + (h + size >= width ? h + size - width : h + size)
      gaps[at] = gap
      slots[at] = oldest
      head[k] = h
      length[k] = size + 1

      const peak = gaps[base + h]
      if (peak === oldMax) continue
      changed = true
      // An inactive gap can shrink freely. A rising one only matters if
      // it crosses the old regret. Any changed active witness is rebuilt.
      if (cached && (active[k] || (peak > oldMax &&
          breaksEnvelope(cached.hulls[i], peak, slopes[i] - classes[c], hi)))) {
        cached = undefined
        invalidations++
      }
    }
    if (expire && changed) peakChanges++
    oldest = oldest + 1 === width ? 0 : oldest + 1
  }

  for (let s = 0; s < width; s++) {
    for (let i = 0; i < n; i++) incoming[i] = rows[i].losses[s]
    advance(false)
  }

  function current() {
    if (cached) return cached
    active.fill(0)
    const hulls = slopes.map((slope, i) => {
      // Inside the cache, oracle denotes a slope class. Resolve the
      // actual rival and date from the current window at read time.
      const lines = classes.map((c, j) => {
        const k = i * g + j
        return { a: gaps[k * width + head[k]], b: slope - c, row: i, oracle: j, scenario: -1 }
      })
      const h = envelope(lines, lo, hi)
      for (const { line } of h) active[i * g + line.oracle] = 1
      return h
    })
    builds++
    cached = schedule(hulls, hi)
    return cached
  }

  function witness(line: Line) {
    const k = line.row * g + line.oracle
    const slot = slots[k * width + head[k]]
    const scenario = slot - oldest + (slot < oldest ? width : 0)
    return { scenario, oracle: cheapest[slot * g + line.oracle] }
  }

  return {
    ...readSchedule(lo, hi, current, witness,
      (i, s, x) => history[((oldest + s) % width) * n + i] + slopes[i] * x),
    push(losses) {
      if (!Array.isArray(losses) || losses.length !== n) throw RangeError('Expected one loss per action')
      // Validate the entire column before evicting any data.
      for (let i = 0; i < n; i++) {
        const a = losses[i]
        if (!Number.isSafeInteger(a) || Math.abs(a) + scale * Math.abs(slopes[i]) > 2 ** 49) {
          throw RangeError('Expected integer losses within the 2^49 bound')
        }
        incoming[i] = a
      }
      advance(true)
      updates++
    },
    stats: () => ({ updates, peakChanges, invalidations, builds, slopeGroups: g })
  }
}
