import { compileDiscrete } from './discrete.js'

export interface Icm42688pOptions {
  /** Same integer output data rate for the accelerometer and gyro. */
  odrHz: number
  /** Actual SPI clock, at most 24 MHz. */
  spiHz: number
  /** Fixed time per burst outside the SPI clocks, in whole microseconds. */
  overheadUs: number
  /** FIFO packet 3 (16 bytes) or packet 4 (20 bytes). */
  packetBytes: 16 | 20
  /** Inclusive budgets for the oldest frame, in whole microseconds. */
  domainUs: readonly [number, number]
  /** Optional host limit, e.g. number of complete frames in a DMA buffer. */
  maxFrames?: number
}

export interface Icm42688pBurst {
  frames: number
  bytesOnWire: number
  /** Time from the last frame arriving to completion, rounded up. */
  serviceUs: number
  /** Age of the first frame at completion, rounded up. */
  oldestUs: number
}

// DS-000347 §5.6, whole-Hz rates common to both sensors in low-noise mode.
const rates = [25, 50, 100, 200, 500, 1000, 2000, 4000, 8000, 16000, 32000]
const ceil = (n: bigint, d: bigint) => Number((n + d - 1n) / d)

/**
 * Plan a fixed-size SPI burst that starts servicing the FIFO as soon as the
 * requested number of complete packets is present. This models FIFO timing,
 * not the sensor's filter delay. See docs/imu.md for the assumptions.
 */
export function compileIcm42688p(options: Icm42688pOptions) {
  const { odrHz, spiHz, overheadUs, packetBytes, domainUs, maxFrames = 127 } = options
  if (!rates.includes(odrHz)) throw RangeError('Unsupported integer ICM-42688-P odrHz')
  if (!Number.isInteger(spiHz) || spiHz < 1 || spiHz > 24_000_000) throw RangeError('Invalid SPI clock')
  if (!Number.isSafeInteger(overheadUs) || overheadUs < 0) throw RangeError('Invalid overheadUs')
  if (packetBytes !== 16 && packetBytes !== 20) throw RangeError('Expected 16 or 20 bytes per packet')
  if (!Number.isSafeInteger(maxFrames) || maxFrames < 1) throw RangeError('Invalid maxFrames')
  if (!Array.isArray(domainUs) || domainUs.length !== 2 ||
      !Number.isSafeInteger(domainUs[0]) || !Number.isSafeInteger(domainUs[1]) ||
      domainUs[0] < 0 || domainUs[0] > domainUs[1] || domainUs[1] > 2_147_483_647) throw RangeError('Invalid age domainUs')

  const [lo, hi] = domainUs
  // DS-000347 §6.3 reserves a packet during writes. Don't count the read cache.
  const capacity = Math.floor(2048 / packetBytes) - 1
  const spi = BigInt(spiHz), rate = BigInt(odrHz)
  const denominator = spi * rate
  const period = 1_000_000n * spi // microseconds times denominator
  const rows: (Icm42688pBurst | null)[] = []
  const starts = [lo]
  for (let n = 1; n <= Math.min(capacity, maxFrames); n++) {
    const bytesOnWire = 1 + n * packetBytes
    const service = (BigInt(overheadUs) * spi + 8_000_000n * BigInt(bytesOnWire)) * rate
    const arrivals = service / period
    // Assume all n old frames still occupy slots until the burst completes.
    // Charge a new arrival at the completion instant before freeing those slots.
    if (service > BigInt(n) * period || arrivals + BigInt(n) > BigInt(capacity)) {
      rows.push(null)
      continue
    }
    const oldestUs = ceil(BigInt(n - 1) * period + service, denominator)
    rows.push({ frames: n, bytesOnWire, serviceUs: ceil(service, denominator), oldestUs })
    if (oldestUs > starts[starts.length - 1] && oldestUs <= hi) starts.push(oldestUs)
  }

  // Larger bursts amortize the fixed overhead and the address byte. The
  // feasible set changes only when an age threshold is crossed.
  const choice = compileDiscrete((row, i) => row && row.oldestUs <= starts[i] ? row.frames : null,
    rows, [0, starts.length - 1], { kind: 'max' })

  return {
    evaluations: choice.evaluations,
    /** Largest feasible burst or null if even the best option misses a limit. */
    plan(ageUs: number): Icm42688pBurst | null {
      if (!Number.isSafeInteger(ageUs) || ageUs < lo || ageUs > hi) throw RangeError('Age outside domainUs')
      let left = 0, right = starts.length
      while (left + 1 < right) {
        const mid = (left + right) >>> 1
        if (starts[mid] <= ageUs) left = mid
        else right = mid
      }
      const i = choice.winner(left)
      return i === null ? null : { ...rows[i]! }
    },
    /** Winner indices start at zero. Use frames for the actual read length. */
    intervals() {
      return choice.intervals().map(({ lo: a, hi: b, winner }) => ({
        lo: starts[a], hi: b + 1 < starts.length ? starts[b + 1] - 1 : hi,
        winner, frames: winner === null ? null : winner + 1
      }))
    }
  }
}
