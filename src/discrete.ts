/** Exhaustive decisions for small integer domains, including infeasible inputs. */
export interface DiscreteInterval {
  lo: number
  hi: number
  winner: number | null
}

export interface DiscreteDecision<R> {
  /** A null result means that every row declined this input. */
  winner(input: number): number | null
  /** Snapshot indexed by input minus domain minimum. -1 denotes no feasible row. */
  copyTable(): Int8Array | Int16Array | Int32Array
  /** Fresh inclusive ranges, including runs with no feasible option. */
  intervals(): DiscreteInterval[]
  /** Rebuild the whole table. A failed build leaves the previous table usable. */
  replace(rows: readonly R[]): void
  /** Score calls in successful builds, including replacements. */
  readonly evaluations: number
}

/**
 * Evaluate a pure score once per (input, row). Return null to exclude a row.
 * Ties stay with the earliest row. No interpolation or function parsing.
 */
export function compileDiscrete<R>(
  score: (row: R, input: number) => number | null,
  rows: readonly R[],
  domain: readonly [number, number],
  options: {kind?: 'min' | 'max'} = {}
): DiscreteDecision<R> {
  const { kind = 'min' } = options
  if (kind !== 'min' && kind !== 'max') throw RangeError('invalid direction')
  if (!Array.isArray(domain) || domain.length !== 2) throw RangeError('expected [lo, hi]')
  const [lo, hi] = domain
  const size = hi - lo + 1
  if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) ||
      lo < -2147483648 || hi > 2147483647 || size < 1 || size > 1_000_000) {
    throw RangeError('expected 1 to 1,000,000 signed 32-bit inputs')
  }
  let evaluations = 0
  function build(data: readonly R[]) {
    if (!Array.isArray(data) || !data.length) throw RangeError('expected a nonempty array')
    const count = data.length
    if (size * count > 2_000_000) throw RangeError('more than 2,000,000 score calls per build')
    for (let j = 0; j < count; j++) {
      if (!Object.hasOwn(data, j)) throw TypeError('sparse row array')
    }
    // Signed tables use -1 for a gap. 128 candidates still fit in a byte.
    const next = count <= 128 ? new Int8Array(size)
      : count <= 32768 ? new Int16Array(size) : new Int32Array(size)
    for (let i = 0; i < size; i++) {
      let best = -1, value = 0
      for (let j = 0; j < count; j++) {
        const v = score(data[j], lo + i)
        if (v === null) continue
        if (!Number.isSafeInteger(v)) throw RangeError('expected a safe integer score or null')
        if (best < 0 || (kind === 'min' ? v < value : v > value)) {
          best = j
          value = v
        }
      }
      next[i] = best
    }
    evaluations += size * count
    return next
  }
  let table = build(rows)
  return {
    winner(input) {
      if (!Number.isInteger(input) || input < lo || input > hi) {
        throw RangeError('input outside integer domain')
      }
      const row = table[input - lo]
      return row < 0 ? null : row
    },
    copyTable() { return table.slice() },
    intervals() {
      const runs: DiscreteInterval[] = []
      let start = 0
      for (let i = 1; i <= size; i++) {
        if (i < size && table[i] === table[start]) continue
        const row = table[start]
        runs.push({ lo: lo + start, hi: lo + i - 1, winner: row < 0 ? null : row })
        start = i
      }
      return runs
    },
    replace(data) { table = build(data) },
    get evaluations() { return evaluations }
  }
}
