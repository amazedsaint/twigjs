import { compileRollingRegret } from './rolling.js'

/** One target inventory. Losses are aligned, signed, pre-trade costs per period. */
export interface RebalanceRow {
  name: string
  lots: readonly number[]
  losses: readonly number[]
}

type Step = { prior: Step | null; row: number; lotsTraded: number; marketLoss: number }
type Path = { lo: number; hi: number; marketLoss: number; turnover: number; tail: Step | null }

function safe(value: number) {
  if (!Number.isSafeInteger(value)) throw RangeError('Rebalance accounting exceeds safe integers')
  return value
}

/**
 * Backtest a greedy minimax-regret rule over a range of constant one-way fees.
 * Start flat. At t use [t - lag - lookback, t - lag) and charge for the move
 * from the previous inventory. Flatten after the last observation for accounting.
 */
export function compileRebalance(rows: readonly RebalanceRow[], lookback: number,
    fees: readonly [number, number], lag = 0) {
  if (!Array.isArray(rows) || !rows.length || !Array.isArray(rows[0]?.lots) ||
      !Array.isArray(rows[0]?.losses)) throw RangeError('Expected positions and dated losses')
  const n = rows.length, axes = rows[0].lots.length, periods = rows[0].losses.length
  if (!Number.isInteger(lookback) || lookback < 1 || lookback >= periods) {
    throw RangeError('Expected a positive lookback and at least one later period')
  }
  if (!Number.isInteger(lag) || lag < 0 || lag + lookback >= periods) {
    throw RangeError('Expected a nonnegative lag leaving at least one later period')
  }
  if (!Array.isArray(fees) || fees.length !== 2 || !Number.isInteger(fees[0]) ||
      !Number.isInteger(fees[1]) ||
      fees[0] < 0 || fees[0] > fees[1] || fees[1] >= 2 ** 31) {
    throw RangeError('Expected nonnegative int32 fees')
  }
  const [low, high] = fees
  if (!axes || Math.max(n ** 3 * lookback, n * periods, n * (n + 1) * axes) > 2_000_000) {
    throw RangeError('Rebalance dimensions outside work limits')
  }
  for (const r of rows) {
    if (typeof r?.name !== 'string' || !Array.isArray(r.lots) || r.lots.length !== axes ||
        !Array.isArray(r.losses) || r.losses.length !== periods) {
      throw RangeError('Rows must share instruments and dates')
    }
    for (const v of r.lots) if (!Number.isSafeInteger(v)) throw RangeError('Expected integer lots')
  }

  // State n is flat, even if the menu does not include zero holdings.
  const distance = Array.from({ length: n + 1 }, (_, from) => rows.map(r => {
    let lots = 0
    for (let j = 0; j < axes; j++) {
      lots += Math.abs(r.lots[j] - (from === n ? 0 : rows[from].lots[j]))
    }
    return safe(lots)
  }))
  for (let i = 0; i < n; i++) {
    let max = 0
    for (const from of distance) max = Math.max(max, from[i])
    for (const loss of rows[i].losses) {
      if (!Number.isSafeInteger(loss) || Math.abs(loss) + Math.max(1, high) * max > 2 ** 49) {
        throw RangeError('Expected whole losses and fees within the 2^49 bound')
      }
    }
  }

  let paths: Path[] = [{ lo: low, hi: high, marketLoss: 0, turnover: 0, tail: null }]
  const plans = new Map<number, ReturnType<typeof compileRollingRegret>>()
  let nodes = 0
  for (let t = lookback + lag; t < periods; t++) {
    const next: Path[] = []
    for (const path of paths) {
      const from = path.tail?.row ?? n
      let plan = plans.get(from)
      if (!plan) {
        plan = compileRollingRegret(rows.map((r, i) => ({
          name: r.name, losses: r.losses.slice(t - lag - lookback, t - lag), slope: distance[from][i]
        })), [low, high])
        plans.set(from, plan)
      }
      // Intersect the fees that produced this exact prefix with today's
      // constant choices. Rejoining later does not erase different trades.
      for (let lo = path.lo; lo <= path.hi;) {
        const choice = plan.explain(lo)
        const hi = Math.min(path.hi, choice.hi)
        const row = choice.winner, lotsTraded = distance[from][row]
        const marketLoss = rows[row].losses[t]
        if (++nodes > 2_000_000) throw RangeError('Too many trading path prefixes')
        next.push({
          lo, hi, marketLoss: safe(path.marketLoss + marketLoss),
          turnover: safe(path.turnover + lotsTraded),
          tail: { prior: path.tail, row, lotsTraded, marketLoss }
        })
        lo = hi + 1
      }
    }
    paths = next
    plans.delete(n)
    if (t + 1 < periods) {
      const observed = rows.map(r => r.losses[t - lag])
      for (const plan of plans.values()) plan.push(observed)
    }
  }

  const bands = paths.map(p => {
    const closingLots = distance[n][p.tail!.row]
    const turnover = safe(p.turnover + closingLots)
    safe(p.marketLoss + safe(turnover * p.hi))
    return { lo: p.lo, hi: p.hi, marketLoss: p.marketLoss, turnover, closingLots }
  })
  return {
    intervals: () => bands.map(b => ({ ...b })),
    explain(fee: number) {
      if (!Number.isInteger(fee) || fee < low || fee > high) throw RangeError('Fee outside domain')
      let l = 0, r = bands.length - 1
      while (l < r) {
        const mid = (l + r) >>> 1
        if (fee > bands[mid].hi) l = mid + 1
        else r = mid
      }
      const band = bands[l]
      const trades = []
      let time = periods
      for (let step = paths[l].tail; step; step = step.prior) {
        trades.push({ time: --time, row: step.row, lotsTraded: step.lotsTraded,
          marketLoss: step.marketLoss, feesPaid: step.lotsTraded * fee })
      }
      const feesPaid = fee * band.turnover
      return { ...band, fee, closingFee: band.closingLots * fee, feesPaid,
        totalLoss: band.marketLoss + feesPaid, trades: trades.reverse() }
    }
  }
}
