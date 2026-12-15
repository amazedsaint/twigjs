// Terminal advantage of two competing histories with a cost per switch.
// This model has no position-dependent return, tax basis or other hidden state.
export type SwitchEngine = 'scan' | 'tree' | 'lift' | 'adaptive'
const limit = 2 ** 48
function positive(v: number) {
  if (!Number.isInteger(v) || v < 1 || v > limit) throw RangeError('Expected integer in [1, 2^48]')
}
function check(deltas: readonly number[]) {
  if (!Array.isArray(deltas) || deltas.length > 2_000_000) throw RangeError('Too many observations')
  let volume = 0
  for (const x of deltas) {
    volume += Math.abs(x)
    if (!Number.isSafeInteger(x) || volume > limit) throw RangeError('Expected integer changes with absolute sum at most 2^48')
  }
}
function sorted(xs: readonly number[]) {
  if (!Array.isArray(xs) || !xs.length) throw RangeError('Expected a nonempty list')
  let last = 0
  for (const x of xs) {
    positive(x)
    if (x <= last) throw RangeError('Expected strictly increasing values')
    last = x
  }
  return Float64Array.from(xs)
}

export function historyBounds(deltas: readonly number[], penalty: number) {
  check(deltas)
  positive(penalty)
  let sum = 0, min = 0, max = 0, low = -penalty, high = penalty
  for (const x of deltas) {
    sum += x
    min = Math.min(min, sum)
    max = Math.max(max, sum)
    low = Math.max(-penalty, Math.min(penalty, low + x))
    high = Math.max(-penalty, Math.min(penalty, high + x))
  }
  return { low, high, spread: max - min }
}

// A backward record can discover the next record via an older record's
// own link. Each direction is a forest. An index bypassed on construction
// can never be visited again by the advancing tip of that same forest.
function records(prefix: Float64Array) {
  const down = new Int32Array(prefix.length), up = new Int32Array(prefix.length)
  down[0] = up[0] = -1
  for (let i = 1; i < prefix.length; i++) {
    let lo = i-1, hi = lo
    while (lo >= 0 && prefix[lo] >= prefix[i]) lo = down[lo]
    while (hi >= 0 && prefix[hi] <= prefix[i]) hi = up[hi]
    down[i] = lo
    up[i] = hi
  }
  return { down, up }
}

// One refinement composes the previous skip table with itself. The type
// never changes. Even a learned table can only skip a same-direction run.
function double(table: Int32Array) {
  const out = new Int32Array(table.length)
  for (let i = 0; i < table.length; i++) out[i] = table[i] < 0 ? -1 : table[table[i]]
  return out
}

/** Score all lookbacks and penalties at an exclusive end index.
 * Output is flat, lookback first then penalty. Each suffix starts neutral.
 * The optional adaptive index changes the work, never the answers. */
export function compileSwitchHistory(deltas: readonly number[], penalties: readonly number[],
    lookbacks: readonly number[], options: { engine?: SwitchEngine; levels?: number } = {}) {
  check(deltas)
  const engine = options.engine ?? 'adaptive'
  if (engine !== 'scan' && engine !== 'adaptive' && engine !== 'tree' && engine !== 'lift') throw RangeError('Unknown history engine')
  const ps = sorted(penalties), ws = sorted(lookbacks), width = ps.length
  const cells = width * ws.length
  if (cells > 2_000_000) throw RangeError('Too many lookback and penalty pairs')
  const n = deltas.length
  const prefix = new Float64Array(n+1)
  for (let i = 0; i < n; i++) prefix[i+1] = prefix[i] + deltas[i]
  const levels = options.levels ?? 6
  if (!Number.isInteger(levels) || levels < 1 || levels > 16) throw RangeError('Expected 1 to 16 levels')
  const cap = Math.min(levels, Math.floor(8_000_000 / (n+1)), 32 - Math.clz32(n+1))
  const tables: ReturnType<typeof records>[] = []
  const built: number[] = []
  let frozen = false
  let queries = 0, examined = 0, skipped = 0, saved = 0
  function refine() {
    const prev = tables[tables.length-1]
    tables.push(prev ? { down: double(prev.down), up: double(prev.up) } : records(prefix))
    built.push(queries)
    saved = 0
  }
  if (engine === 'tree') refine()
  if (engine === 'lift') while (tables.length < cap) refine()
  function scores(end: number, output?: Float64Array) {
    if (!Number.isInteger(end) || end < 0 || end > n) throw RangeError('Invalid exclusive end')
    const out = output ?? new Float64Array(cells)
    if (!(out instanceof Float64Array) || out.length !== cells) throw RangeError('Expected one output cell per pair')
    // The counter prices a build in units of repeated search work. It is
    // deliberately a heuristic. We time setup and all probes in the benchmark.
    if (!frozen && engine === 'adaptive' && n && tables.length < cap && saved >= (tables.length ? 2 : 8)*n) refine()
    const links = tables[0], top = tables[tables.length-1]
    const span = 2*ps[width-1]
    queries++
    let lo = links ? links.down[end] : -1, hi = links ? links.up[end] : -1
    let pos = links ? Math.max(lo, hi) : end-1
    let minimum = prefix[end], maximum = minimum, fixed = 0, offset = 0
    let visits = 0, runs = 0, side = 0, oldest = end, repeats = 0
    for (let w = 0; w < ws.length; w++) {
      const start = Math.max(0, end - ws[w])
      // The already fixed part of the previous row survives all longer lookbacks.
      if (offset && fixed >= 64) out.copyWithin(offset, offset-width, offset-width+fixed)
      else if (offset) for (let j = 0; j < fixed; j++) out[offset+j] = out[offset-width+j]
      let chain = 0
      while (fixed < width && pos >= start) {
        if (links && links !== top) {
          // Within a run of lower records the maximum stays fixed. Every
          // newly resolved score uses only that maximum. Stop before the
          // opposite record or horizon. Use single steps for the remainder.
          let leaps = 0
          if (pos === lo) {
            const stop = Math.max(start, hi+1)
            while (top.down[lo] >= stop && prefix[lo] > maximum-span) {
              lo = top.down[lo]
              leaps++
            }
            while (links.down[lo] >= stop && prefix[lo] > maximum-span) lo = links.down[lo]
            pos = lo
          } else {
            const stop = Math.max(start, lo+1)
            while (top.up[hi] >= stop && prefix[hi] < minimum+span) {
              hi = top.up[hi]
              leaps++
            }
            while (links.up[hi] >= stop && prefix[hi] < minimum+span) hi = links.up[hi]
            pos = hi
          }
          repeats += leaps >> 1
        }
        const v = prefix[pos]
        visits++
        oldest = pos
        if (v < minimum) {
          minimum = v
          if (side !== -1) { side = -1; runs++; chain = 0 }
          else if (links && tables.length === 1 && ++chain % 2) repeats++
          while (fixed < width && 2*ps[fixed] <= maximum-minimum) {
            out[offset+fixed] = prefix[end] - maximum + ps[fixed]
            fixed++
          }
        } else if (v > maximum) {
          maximum = v
          if (side !== 1) { side = 1; runs++; chain = 0 }
          else if (links && tables.length === 1 && ++chain % 2) repeats++
          while (fixed < width && 2*ps[fixed] <= maximum-minimum) {
            out[offset+fixed] = prefix[end] - minimum - ps[fixed]
            fixed++
          }
        }
        if (links) {
          if (pos === lo) lo = links.down[pos]
          else hi = links.up[pos]
          pos = Math.max(lo, hi)
        } else pos--
      }
      // Before the two bounds meet, the suffix map is a translation
      // clipped to [endSum - minimum - p, endSum - maximum + p].
      const endSum = prefix[end], z = endSum - prefix[start]
      for (let k = fixed; k < width; k++) {
        out[offset+k] = Math.max(endSum-minimum-ps[k], Math.min(z, endSum-maximum+ps[k]))
      }
      offset += width
    }
    examined += visits
    const extent = fixed === width ? end-oldest : Math.min(end, ws[ws.length-1])
    skipped += extent - visits
    if (engine === 'adaptive') saved = Math.max(0, saved + (links ? repeats : visits - 4*runs))
    return out
  }
  // Test the *entire* penalty interval, including values between grid points.
  // Unwind the last clamp first. For a positive result, a backward sum >p
  // forces success and a sum <=-p rules it out. Negate for a negative result.
  function consensus(end: number, lookback: number) {
    if (!Number.isInteger(end) || end < 0 || end > n) throw RangeError('Invalid exclusive end')
    positive(lookback)
    const stop = Math.max(0, end-lookback)
    let p = ps[0], direction = 0
    for (let s = end-1; s >= stop; s--) {
      const sum = prefix[end] - prefix[s]
      if (Math.abs(sum) < p) continue
      if (!direction) direction = Math.sign(sum)
      if (direction * sum <= -p) return { direction: 0, inspected: end-s }
      p = Math.abs(sum)
      if (p > ps[width-1]) return { direction, inspected: end-s }
    }
    return { direction: 0, inspected: end-stop }
  }
  return {
    scores, consensus,
    freeze() { frozen = true },
    stats: () => ({ queries, examined, skipped, frozen, builtAt: built.slice(), levels: tables.length,
      indexBytes: tables.length * 8 * (n+1) })
  }
}
