/** Index of the starting score in the ordered preimage of a final score.
 * Interpret with the same compiled block. This carries no authentication. */
export interface SwitchReceipt {
  score: number
  index: number
}

export interface SwitchReceiptPlan {
  run(initial: number): SwitchReceipt
  restore(receipt: SwitchReceipt): number
  /** Number of integer starting scores that lead to this output. */
  count(score: number): number
  /** Minimum fixed-width side information in bits given a reachable output. */
  bits(score: number): number
}

// Count significant bits of count-1. Floating log2 can round 2^48+1
// down to a power of two, understating the required width by a bit.
function width(count: number) {
  let bits = 0
  while (2 ** bits < count) bits++
  return bits
}

/**
 * Compose x <- clamp(x + delta, -penalty, penalty) and keep just enough
 * information to identify an arbitrary initial integer score afterward.
 * The compiled map is clamp(x + sum, low, high). Only its endpoint
 * outputs can have more than one preimage.
 */
export function compileSwitchReceipt(deltas: readonly number[], penalty: number): SwitchReceiptPlan {
  const limit = 2 ** 48
  if (!Number.isSafeInteger(penalty) || penalty < 1 || penalty > limit) {
    throw RangeError('Expected an integer switching penalty in [1, 2^48]')
  }
  if (!Array.isArray(deltas) || deltas.length > 2_000_000) {
    throw RangeError('Expected at most 2,000,000 integer changes')
  }
  let sum = 0, low = -penalty, high = penalty, remaining = limit
  for (const delta of deltas) {
    if (!Number.isSafeInteger(delta) || Math.abs(delta) > remaining) {
      throw RangeError('Expected integer changes with absolute sum at most 2^48')
    }
    remaining -= Math.abs(delta)
    sum += delta
    low = Math.min(penalty, Math.max(-penalty, low + delta))
    high = Math.min(penalty, Math.max(-penalty, high + delta))
  }

  const lowerCount = low === high ? 2 * penalty + 1 : low - sum + penalty + 1
  const upperCount = low === high ? lowerCount : penalty - high + sum + 1
  const lowerBits = width(lowerCount), upperBits = width(upperCount)

  function validate(score: number) {
    if (!Number.isSafeInteger(score) || Math.abs(score) > penalty) {
      throw RangeError('Score outside the integer penalty range')
    }
  }
  // For a collapsed interval the low branch must win, even if the
  // translated upper threshold falls outside the starting range.
  const first = (score: number) => score === low ? -penalty : score - sum
  function count(score: number) {
    validate(score)
    if (score < low || score > high) return 0
    return score === low ? lowerCount : score === high ? upperCount : 1
  }
  return {
    run(initial) {
      validate(initial)
      const score = Math.min(high, Math.max(low, initial + sum))
      return { score, index: initial - first(score) || 0 }
    },
    restore(receipt) {
      if (!receipt || typeof receipt !== 'object') throw RangeError('Invalid switch receipt')
      const { score, index } = receipt
      if (!Number.isSafeInteger(index) || index < 0 || index >= count(score)) {
        throw RangeError('Invalid switch receipt')
      }
      return first(score) + index || 0
    },
    count,
    bits(score) {
      if (!count(score)) throw RangeError('Unreachable score')
      return score === low ? lowerBits : score === high ? upperBits : 0
    }
  }
}
