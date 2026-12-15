import { compileDiscrete } from './discrete.js'

// Microchip DS20005678E, Table 1-1. The DLC indexes this table, not the FIFO's PLSIZE field.
const payloadByDlc = [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 16, 20, 24, 32, 48, 64]

export interface Mcp2518FdLayout {
  name: string
  /** Per-frame application bytes, including any timestamp sent on the wire. */
  headerBytes: number
  readingBytes: number
  /** CPU time per reading, in addition to the per-frame cost. Defaults to zero. */
  packUsPerReading?: number
}

export interface Mcp2518FdConfig {
  /** Payload capacity of a TX FIFO object in bytes. */
  payloadBytes: 8 | 12 | 16 | 20 | 24 | 32 | 48 | 64
  /** One positive integer service time in microseconds for each DLC 0 through 15. */
  frameUsByDlc: readonly number[]
  deadlineUs: number
  maxReadings: number
  layouts: readonly Mcp2518FdLayout[]
}

export interface CanFdFrame {
  readings: number
  dlc: number
  payloadBytes: number
  paddingBytes: number
}

export interface Mcp2518FdBurst {
  layout: string
  elapsedUs: number
  frames: CanFdFrame[]
}

function integer(n: number, min: number, field: string) {
  if (!Number.isSafeInteger(n) || n < min) throw RangeError('Invalid ' + field)
}

// For each encoded length, compare all legal data fields that fit in the
// configured FIFO. Measurements can be noisy, so a longer frame may cost less.
function cheapestDlc(cfg: Mcp2518FdConfig) {
  const limit = payloadByDlc.indexOf(cfg.payloadBytes)
  return Array.from({ length: cfg.payloadBytes + 1 }, (_, used) => {
    let best = limit
    for (let d = limit - 1; d >= 0 && payloadByDlc[d] >= used; d--) {
      if (cfg.frameUsByDlc[d] <= cfg.frameUsByDlc[best]) best = d
    }
    return best
  })
}

function split(layout: Mcp2518FdLayout, cfg: Mcp2518FdConfig, codes: number[]) {
  const { name, headerBytes, readingBytes, packUsPerReading = 0 } = layout
  if (typeof name !== 'string' || !name.trim()) throw TypeError('Expected a layout name')
  integer(headerBytes, 0, 'headerBytes')
  integer(readingBytes, 1, 'readingBytes')
  integer(packUsPerReading, 0, 'packUsPerReading')

  const frames: CanFdFrame[] = []
  const capacity = Math.min(cfg.maxReadings, Math.floor((cfg.payloadBytes - headerBytes) / readingBytes))
  for (let k = 1; k <= capacity; k++) {
    const used = headerBytes + k * readingBytes
    const dlc = codes[used]
    const payloadBytes = payloadByDlc[dlc]
    frames[k] = { readings: k, dlc, payloadBytes, paddingBytes: payloadBytes - used }
  }

  // For every possible first frame, append the cheapest known suffix.
  // On a tie take more readings first. An impossible count stays at Infinity.
  const best = new Float64Array(cfg.maxReadings + 1).fill(Infinity)
  const first = new Uint8Array(best.length)
  best[0] = 0
  for (let n = 1; n < best.length; n++) {
    for (let k = Math.min(capacity, n); k > 0; k--) {
      const cost = cfg.frameUsByDlc[frames[k].dlc] + k * packUsPerReading + best[n - k]
      // All terms are nonnegative. Any sum outside the safe integer range is
      // already above the validated deadline and cannot be part of a solution.
      if (cost <= cfg.deadlineUs && cost < best[n]) {
        best[n] = cost
        first[n] = k
      }
    }
  }
  return { name, best, first, frames }
}

/** Plan a ready-to-send burst. Pick one layout, preserving reading order across frames. */
export function compileMcp2518Fd(cfg: Mcp2518FdConfig) {
  const { payloadBytes, frameUsByDlc, deadlineUs, maxReadings, layouts } = cfg
  if (!payloadByDlc.slice(8).includes(payloadBytes)) throw RangeError('Invalid TX FIFO payloadBytes')
  if (frameUsByDlc.length !== 16) throw RangeError('Expected frame costs for all 16 DLCs')
  for (const us of frameUsByDlc) integer(us, 1, 'frameUsByDlc entry')
  integer(deadlineUs, 0, 'deadlineUs')
  integer(maxReadings, 1, 'maxReadings')
  if (!Array.isArray(layouts) || !layouts.length || maxReadings * layouts.length > 30_000) {
    throw RangeError('Expected 1 to 30000 layout and reading-count combinations')
  }

  if (new Set(layouts.map(layout => layout.name)).size !== layouts.length) {
    throw RangeError('Expected unique layout names')
  }
  const codes = cheapestDlc(cfg)
  const rows = Array.from(layouts, layout => split(layout, cfg, codes))
  const choice = compileDiscrete((row, n) => Number.isFinite(row.best[n]) ? row.best[n] : null,
    rows, [1, maxReadings])

  function plan(count: number): Mcp2518FdBurst | null {
    const i = choice.winner(count)
    if (i === null) return null
    const row = rows[i]
    const frames: CanFdFrame[] = []
    for (let left = count; left > 0; left -= row.first[left]) {
      frames.push({ ...row.frames[row.first[left]] })
    }
    return { layout: row.name, elapsedUs: row.best[count], frames }
  }

  return { plan, intervals: () => choice.intervals(), evaluations: choice.evaluations }
}
