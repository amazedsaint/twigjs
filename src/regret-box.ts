type Box = readonly (readonly (readonly [number, number])[])[]
type Matrix = readonly (readonly number[])[]
type Counterexample = { losses: number[][], winner: number }
type Result =
  | { stable: true, counterexample: null }
  | { stable: false, counterexample: Counterexample }

// The rival proves that the proposed winner fails. A third action may beat both,
// so replay the actual corner and return the true first minimizer there.
function failure(bounds: Box, rival: number, lowRow = -1, lowColumn = -1): Result {
  const losses = bounds.map((row, i) => row.map(([lo, hi], s) =>
    i === rival || (i === lowRow && s === lowColumn) ? lo : hi))
  return { stable: false, counterexample: { losses, winner: rank(losses).winner } }
}

function rank(losses: Matrix) {
  const regrets = new Array<number>(losses.length)
  const low = losses[0].slice()
  for (let i = 1; i < losses.length; i++) {
    const row = losses[i]
    for (let s = 0; s < row.length; s++) if (row[s] < low[s]) low[s] = row[s]
  }
  let winner = 0
  for (let i = 0; i < losses.length; i++) {
    const row = losses[i]
    let worst = 0
    for (let s = 0; s < row.length; s++) worst = Math.max(worst, row[s] - low[s])
    regrets[i] = worst
    if (worst < regrets[winner]) winner = i
  }
  return { winner, regrets }
}

function validateLosses(losses: Matrix) {
  if (!Array.isArray(losses) || !losses.length || !Array.isArray(losses[0]) || !losses[0].length) {
    throw RangeError('Expected a nonempty loss matrix')
  }
  for (const row of losses) {
    if (!Array.isArray(row) || row.length !== losses[0].length) throw RangeError('Expected equal scenario counts')
    for (const cost of row) {
      if (!Number.isSafeInteger(cost) || Math.abs(cost) > 2 ** 49) throw RangeError('Invalid loss')
    }
  }
}

/**
 * Largest integer e for which the same first minimax-regret row wins when
 * each cell varies independently by up to e. Charges must already be included.
 * A finite radius comes with a counterexample at radius + 1.
 */
export function regretRadius(losses: Matrix): {
  winner: number; radius: number; counterexample: Counterexample | null
} {
  validateLosses(losses)
  const { winner, regrets } = rank(losses)
  if (losses.length === 1) return { winner, radius: Infinity, counterexample: null }

  let fourTimes = Infinity, rival = -1, column = -1, competitor = -1
  for (let s = 0; s < losses[0].length; s++) {
    let j = winner === 0 ? 1 : 0
    for (let i = 0; i < losses.length; i++) {
      if (i !== winner && losses[i][s] < losses[j][s]) j = i
    }
    const price = losses[winner][s]
    const gap = price - losses[j][s]
    for (let k = 0; k < losses.length; k++) {
      if (k === winner) continue
      const unit = k < winner ? 0 : 1
      // For k to displace the current winner, its price must be no higher
      // at the winner's new worst scenario (2e of slack). Its regret can
      // fall by 2e while the winner's gap grows by 2e. Later rows need a unit.
      // Express both lower bounds in quarter ticks. Ceil is monotone,
      // so round once after taking the minimum across all rivals.
      const need = Math.max(2 * (losses[k][s] - price + unit), regrets[k] - gap + unit)
      if (need < fourTimes) {
        fourTimes = need
        rival = k
        column = s
        competitor = j
      }
    }
  }
  // Put the rival low throughout and the cheapest non-winner low at s.
  // The rival regret is at most max(original regret - 2e, rival price - competitor
  // price) while the proposed gap reaches gap + 2e. Reprice the corner since
  // a third row may win. Input magnitudes <= 2^49 imply first <= 2^49+1,
  // so even the displaced costs and their differences are exact integers.
  const first = Math.ceil(fourTimes / 4)
  const moved = losses.map((row, i) => {
    const result = row.slice()
    const offset = i === rival ? -first : first
    for (let s = 0; s < row.length; s++) result[s] += offset
    return result
  })
  moved[competitor][column] = losses[competitor][column] - first
  return { winner, radius: first - 1, counterexample: { losses: moved, winner: rank(moved).winner } }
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
