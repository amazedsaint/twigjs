/** A pair of fast/slow selectors at each depth. The next layer learns
 * which child to follow from their actual net rewards. Every level trades
 * the underlying A/B choice and pays for its own changes exactly once. */
export interface SwitchLearnerOptions {
  fast: number
  slow: number
  depth?: number
  fee?: number
  lag?: number
}

export function createSwitchLearner(options: SwitchLearnerOptions) {
  const { fast, slow, depth = 2, fee = 0, lag = 0 } = options
  const cap = 2 ** 48
  if (![fast, slow, fee, lag, depth].every(Number.isSafeInteger) ||
      fast < 1 || slow <= fast || slow > cap || fee < 0 || fee > cap ||
      depth < 1 || depth > 8 || lag < 0 || lag > 16) throw RangeError('Invalid switching settings')
  const n = 2 * depth, state = new Float64Array(n)
  const prior = new Uint8Array(n)
  const queue = Array.from({ length: lag+1 }, () => new Uint8Array(n))
  let slot = 0, observations = 0, updates = 0
  const agreement = Array<number>(depth).fill(0)

  function observe(delta: number) {
    if (!Number.isSafeInteger(delta) || Math.abs(delta) > cap) throw RangeError('Invalid reward difference')
    // Read every realized reward before overwriting an action. In particular
    // a parent cannot see tomorrow's success when choosing tomorrow's child.
    const played = queue[slot]
    let d = delta
    for (let i = 0; i < n; i += 2) {
      const a = played[i], b = played[i+1]
      if (a === b) agreement[i/2]++
      if (d !== 0) {
        state[i] = Math.min(fast, Math.max(-fast, state[i] + d))
        state[i+1] = Math.min(slow, Math.max(-slow, state[i+1] + d))
        updates++
      }
      d = (a-b)*delta - fee*(Math.abs(a-prior[i]) - Math.abs(b-prior[i+1]))
      prior[i] = a
      prior[i+1] = b
    }
    let left = 1, right = 0
    for (let i = 0; i < n; i += 2) {
      const a = state[i] > 0 ? left : right
      const b = state[i+1] > 0 ? left : right
      played[i] = a
      played[i+1] = b
      // When both children agree every ancestor must copy the same action.
      if (a === b) { played.fill(a, i+2); break }
      left = a
      right = b
    }
    slot = (slot + 1) % queue.length
    observations++
  }
  return {
    observe,
    choices: () => Array.from(queue[slot]),
    scores: () => Array.from(state),
    stats: () => ({ observations, updates, agreement: agreement.slice() })
  }
}

/** Ex-post upper bound for any descendant that must choose one of two
 * proposed positions at each step. Starts and ends in B, paying for both
 * entry and final exit. The reconstructed path can use future information. */
export function switchCeiling(deltas: readonly number[], left: readonly number[] | Uint8Array,
    right: readonly number[] | Uint8Array, fee: number) {
  if (!Array.isArray(deltas) || deltas.length > 2_000_000 ||
      left.length !== deltas.length || right.length !== deltas.length ||
      !Number.isSafeInteger(fee) || fee < 0 || (deltas.length+1)*fee > 2**48) {
    throw RangeError('Expected aligned actions and a bounded nonnegative fee')
  }
  let budget = 2**48, a = -Infinity, b = 0, disagreements = 0
  const parents = new Uint8Array(deltas.length)
  for (let t = 0; t < deltas.length; t++) {
    const d = deltas[t], l = left[t], r = right[t]
    if ((l !== 0 && l !== 1) || (r !== 0 && r !== 1) || !Number.isSafeInteger(d) || Math.abs(d) > budget) {
      throw RangeError('Expected binary positions and bounded integer rewards')
    }
    budget -= Math.abs(d)
    if (l !== r) disagreements++
    // Two predecessor bits per date, preferring to stay put at a tie.
    const toA = a >= b-fee, toB = a-fee > b
    parents[t] = (toA ? 2 : 0) | (toB ? 1 : 0)
    const nextA = l || r ? (toA ? a : b-fee) + d : -Infinity
    b = !l || !r ? (toB ? a-fee : b) : -Infinity
    a = nextA
  }
  const gain = Math.max(b, a-fee)
  let state = Number(a-fee > b)
  const path = new Uint8Array(deltas.length)
  for (let t = deltas.length-1; t >= 0; t--) {
    path[t] = state
    state = (parents[t] >> state) & 1
  }
  return { gain, path, disagreements }
}
