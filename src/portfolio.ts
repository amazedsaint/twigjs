import { locate, maker } from './regions.js'

export interface PortfolioAsset {
  name: string
  /** Count of equal-value lots held before trading. */
  current: number
  /** Signed loss of one lot in each scenario, before trading costs. */
  losses: readonly number[]
  min?: number
  max?: number
}

export interface PortfolioBand {
  lo: number
  hi: number
  /** Counts in input asset order. */
  lots: number[]
  /** Lots moved, counting a sale and corresponding purchase once. */
  turnover: number
  /** Largest signed loss before fees and its first attaining scenario. */
  worstLoss: number
  scenario: number
}

export interface PortfolioDecision {
  allocation(fee: number): number[] | null
  intervals(): PortfolioBand[]
  explain(fee: number): (PortfolioBand & { tradingCost: number; totalLoss: number }) | null
  stats(): { budget: number; visited: number; scored: number; boundCuts: number; turnoverClasses: number }
}

type Candidate = Omit<PortfolioBand, 'lo' | 'hi'>
const limit = 10_000
function count(x: number) {
  if (!Number.isInteger(x) || x < 0 || x > limit) throw RangeError('Expected an integer lot count in [0, 10000]')
  return x
}

/**
 * Minimize the worst supplied scenario loss plus a nonnegative fee per
 * lot moved. Ties prefer less turnover, then lexicographically smaller
 * lot counts. The sum of the initial counts is conserved. Fees are
 * charged to the result, not deducted from the capital available to invest.
 */
export function compilePortfolio(assets: readonly PortfolioAsset[],
    fees: readonly [number, number], options: { maxTurnover?: number } = {}): PortfolioDecision {
  if (!Array.isArray(assets) || !assets.length || assets.length > 64) throw RangeError('Expected 1 to 64 assets')
  if (!Array.isArray(fees) || fees.length !== 2 || !Number.isInteger(fees[0]) ||
      !Number.isInteger(fees[1]) || fees[0] < 0 || fees[0] > fees[1] || fees[1] >= 2 ** 31) {
    throw RangeError('Expected a nonnegative int32 fee range')
  }
  const [lo, hi] = fees
  const n = assets.length, m = assets[0]?.losses?.length
  if (!Number.isInteger(m) || m < 1 || m > 4096) throw RangeError('Expected 1 to 4096 scenarios')
  let budget = 0, magnitude = 0
  const low: number[] = [], high: number[] = []
  for (const asset of assets) {
    if (typeof asset?.name !== 'string' || !Array.isArray(asset.losses) || asset.losses.length !== m) {
      throw RangeError('Expected named assets with the same ordered scenarios')
    }
    budget += count(asset.current)
    const a = asset.min === undefined ? 0 : count(asset.min)
    const b = asset.max === undefined ? limit : count(asset.max)
    if (a > b) throw RangeError('Minimum exceeds maximum')
    low.push(a)
    high.push(b)
    for (const loss of asset.losses) {
      if (!Number.isSafeInteger(loss)) throw RangeError('Expected integer losses per lot')
      magnitude = Math.max(magnitude, Math.abs(loss))
    }
  }
  if (!budget || budget > limit) throw RangeError('Expected a total of 1 to 10000 lots')
  if (budget * (magnitude + Math.max(1, hi)) > 2 ** 49) throw RangeError('Portfolio exceeds the integer budget')
  const cap = options.maxTurnover === undefined ? budget : Math.min(budget, count(options.maxTurnover))

  // Start with every mandatory lot. Branch only on the remaining lots.
  // A suffix owes some purchases or sales just to satisfy its constraints.
  const capacity = new Int32Array(n + 1)
  const buys = new Int32Array(n + 1), sells = new Int32Array(n + 1)
  const available = budget - low.reduce((a, b) => a + b, 0)
  const cheapest: Float64Array[] = new Array(n + 1)
  cheapest[n] = new Float64Array(m)
  const totals = new Float64Array(m)
  for (let i = n - 1; i >= 0; i--) {
    const { current, losses } = assets[i]
    capacity[i] = capacity[i+1] + high[i] - low[i]
    buys[i] = buys[i+1] + Math.max(0, low[i] - current)
    sells[i] = sells[i+1] + Math.max(0, current - high[i])
    cheapest[i] = cheapest[i+1].slice()
    for (let s = 0; s < m; s++) {
      if (available >= 0) totals[s] += low[i] * losses[s]
      if (high[i] > low[i] && (!capacity[i+1] || losses[s] < cheapest[i][s])) cheapest[i][s] = losses[s]
    }
  }

  let visited = 0, scored = 0, boundCuts = 0
  const lots = low.slice(), byTurnover = new Array<Candidate | undefined>(cap + 1)
  // Fenwick tree of prefix minima at the lowest requested fee. Each entry
  // comes from a complete feasible allocation encountered earlier in DFS.
  const prefix = new Float64Array(cap + 2).fill(Infinity)
  function visit(i: number, left: number, bought: number, sold: number) {
    if (++visited > 1_000_000 || visited * m > 20_000_000) {
      throw RangeError('Portfolio search limit exceeded. Narrow the bounds or use fewer lots.')
    }
    const moves = Math.max(bought + buys[i], sold + sells[i])
    if (moves > cap) return
    let worst = -Infinity, scenario = 0
    // Relax the upper bounds and allow a different cheapest asset in
    // each scenario. This only understates a completion's true worst loss.
    for (let s = 0; s < m; s++) {
      const value = totals[s] + left * cheapest[i][s]
      if (value > worst) { worst = value; scenario = s }
    }
    const floor = worst + lo * moves
    if (i === n) {
      scored++
      const prior = byTurnover[moves]
      if (prior && prior.worstLoss <= worst) return
      byTurnover[moves] = { lots: lots.slice(), turnover: moves, worstLoss: worst, scenario }
      for (let k = moves + 1; k < prefix.length; k += k & -k) prefix[k] = Math.min(prefix[k], floor)
      return
    }

    // If an earlier allocation wins at lo with no more turnover than any
    // completion, it still wins at every higher fee, including exact ties.
    for (let k = moves + 1; k; k -= k & -k) {
      if (prefix[k] <= floor) { boundCuts++; return }
    }
    const { current, losses } = assets[i]
    const from = Math.max(low[i] + Math.max(0, left - capacity[i+1]), current - (cap - sold - sells[i+1]))
    const to = Math.min(high[i], low[i] + left, current + (cap - bought - buys[i+1]))
    for (let x = from; x <= to; x++) {
      lots[i] = x
      const extra = x - low[i]
      for (let s = 0; s < m; s++) totals[s] += extra * losses[s]
      visit(i+1, left - extra, bought + Math.max(0, x - current), sold + Math.max(0, current - x))
      for (let s = 0; s < m; s++) totals[s] -= extra * losses[s]
    }
  }
  if (available >= 0 && available <= capacity[0]) visit(0, available, 0, 0)

  // Equal turnover gives parallel lines. Only the least costly one can win.
  // Ascending turnover puts the preferred tie winner first in the SDK.
  const rows = byTurnover.filter((r): r is Candidate => r !== undefined)
  const build = maker<Candidate>({
    op: '+', left: { op: 'field', name: 'worstLoss' },
    right: { op: '*', left: { op: 'field', name: 'turnover' }, right: { op: 'rate' } }
  }, 1, { lo, hi })
  const table = rows.length ? build(rows) : null
  if (rows.length && !table) throw Error('Failed to compile bounded portfolio costs')
  const bands = table ? table.starts.map((start, j) => ({
    ...rows[table.winners[j]], lo: start, hi: (table.starts[j+1] ?? hi + 1) - 1
  })) : []
  function find(fee: number) {
    if (!Number.isInteger(fee) || fee < lo || fee > hi) throw RangeError('Fee outside integer domain')
    return table ? bands[locate(table, fee)] : null
  }
  const copy = (band: PortfolioBand) => ({ ...band, lots: band.lots.slice() })
  return {
    allocation(fee) { return find(fee)?.lots.slice() ?? null },
    intervals: () => bands.map(copy),
    explain(fee) {
      const band = find(fee)
      if (!band) return null
      const tradingCost = fee * band.turnover
      return { ...copy(band), tradingCost, totalLoss: band.worstLoss + tradingCost }
    },
    stats: () => ({ budget, visited, scored, boundCuts, turnoverClasses: rows.length })
  }
}
