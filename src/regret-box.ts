type Box = readonly (readonly (readonly [number, number])[])[]
type Result =
  | { stable: true, counterexample: null }
  | { stable: false, counterexample: { losses: number[][], winner: number } }

// The rival proves that the proposed winner fails. A third action may beat both,
// so replay the actual corner and return the true first minimizer there.
function failure(bounds: Box, rival: number, lowRow = -1, lowColumn = -1): Result {
  const losses = bounds.map((row, i) => row.map(([lo, hi], s) =>
    i === rival || (i === lowRow && s === lowColumn) ? lo : hi))
  const regrets = new Array<number>(losses.length).fill(0)
  for (let s = 0; s < losses[0].length; s++) {
    let best = Infinity
    for (const row of losses) best = Math.min(best, row[s])
    for (let i = 0; i < losses.length; i++) {
      regrets[i] = Math.max(regrets[i], losses[i][s] - best)
    }
  }
  let winner = 0
  for (let i = 1; i < losses.length; i++) if (regrets[i] < regrets[winner]) winner = i
  return { stable: false, counterexample: { losses, winner } }
}

/**
 * Does this action minimize maximum regret for every loss matrix in the box?
 * Rows are actions, columns are scenarios. Each inclusive pair may vary
 * independently. The first action wins a tie. Time is linear in cell count.
 */
export function checkRegretBox(winner: number, bounds: Box): Result {
  if (!Array.isArray(bounds) || !bounds.length || !Array.isArray(bounds[0]) ||
      !bounds[0].length) throw RangeError('Expected a nonempty loss matrix')
  if (!Number.isInteger(winner) || winner < 0 || winner >= bounds.length) {
    throw RangeError('Invalid winner index')
  }
  const width = bounds[0].length
  const upper: number[] = [], other: number[] = []
  for (let i = 0; i < bounds.length; i++) {
    const row = bounds[i]
    if (!Array.isArray(row) || row.length !== width) throw RangeError('Expected equal scenario counts')
    for (let s = 0; s < width; s++) {
      const pair = row[s]
      if (!Array.isArray(pair) || pair.length !== 2) throw RangeError('Expected a pair of loss bounds')
      const [lo, hi] = pair
      if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) ||
          lo > hi || lo < -(2 ** 49) || hi > 2 ** 49) throw RangeError('Invalid loss bounds')
      if (i === 0 || hi < upper[s]) upper[s] = hi
      if (i !== winner && (other[s] === undefined || lo < bounds[other[s]][s][0])) other[s] = i
    }
  }

  for (let k = 0; k < bounds.length; k++) {
    if (k === winner) continue
    // Smallest attainable regret for k. Set its losses low, all others high.
    let floor = 0
    for (let s = 0; s < width; s++) floor = Math.max(floor, bounds[k][s][0] - upper[s])
    if (floor === 0 && k < winner) return failure(bounds, k)

    // Expose the proposed winner's regret in each scenario in turn. Dropping
    // a single competing loss by d can raise k's regret by at most d.
    for (let s = 0; s < width; s++) {
      const j = other[s], low = bounds[j][s][0]
      const gap = bounds[winner][s][1] - low
      const rival = Math.max(floor, bounds[k][s][0] - low)
      if (gap > rival || (gap === rival && k < winner)) return failure(bounds, k, j, s)
    }
  }
  return { stable: true, counterexample: null }
}
