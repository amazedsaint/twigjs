import { compileRegret, verifyRegret } from './regret.js'
import type { RegretProof, RegretRow } from './regret.js'

export interface ExpiryLeg {
  kind: 'call' | 'put'
  strike: number
  /** Positive for long contracts, negative for short. */
  contracts: number
  /** Units of the underlying per contract. */
  multiplier: number
}

/** All positions share one underlying and one expiration. */
export interface ExpiryPosition {
  name: string
  /** Total debit (negative for a credit), including the stock basis and
   * all option premiums. Exclude the fee varied by the caller. */
  netCost: number
  /** The position pays feeUnits times the trial fee, regardless of spot. */
  feeUnits: number
  shares?: number
  legs?: readonly ExpiryLeg[]
}

type Range = readonly [number, number]

function grid(book: readonly ExpiryPosition[], spots: Range, fees: Range) {
  for (const pair of [spots, fees]) {
    if (!Array.isArray(pair) || pair.length !== 2 ||
        !Number.isSafeInteger(pair[0]) || !Number.isSafeInteger(pair[1]) ||
        pair[0] < 0 || pair[1] < pair[0]) throw RangeError('Expected nonnegative integer bounds')
  }
  if (fees[1] >= 2 ** 31) throw RangeError('Fees must fit in signed 32 bits')
  if (!Array.isArray(book) || !book.length) throw RangeError('Expected at least one position')
  const cuts = new Set(spots)
  for (const row of book) {
    if (typeof row?.name !== 'string' || !Number.isSafeInteger(row.netCost) ||
        !Number.isSafeInteger(row.feeUnits) || row.feeUnits < 0 ||
        (row.shares !== undefined && !Number.isSafeInteger(row.shares)) ||
        (row.legs !== undefined && !Array.isArray(row.legs))) {
      throw RangeError('Expected a named position with integer costs, shares and nonnegative fee units')
    }
    for (const leg of row.legs ?? []) {
      if ((leg?.kind !== 'call' && leg?.kind !== 'put') ||
          !Number.isSafeInteger(leg.strike) || leg.strike < 0 ||
          !Number.isSafeInteger(leg.contracts) || !Number.isSafeInteger(leg.multiplier) || leg.multiplier < 1) {
        throw RangeError('Invalid expiry leg')
      }
      if (leg.strike > spots[0] && leg.strike < spots[1]) cuts.add(leg.strike)
    }
  }
  if (book.length ** 2 * cuts.size > 2_000_000) throw RangeError('Too many position pairs times spots')
  return [...cuts].sort((a, b) => a - b)
}

function units(leg: ExpiryLeg) {
  return BigInt(leg.contracts) * BigInt(leg.multiplier)
}

// Loss is affine between strikes. Moving right, both a long put and a
// long call lower its slope by the number of underlying units at the strike.
function price(row: ExpiryPosition, spots: number[]) {
  const low = spots[0], high = spots[spots.length - 1]
  let slope = -BigInt(row.shares ?? 0)
  let loss = BigInt(row.netCost) + slope * BigInt(low)
  const change = new Map<number, bigint>()
  for (const leg of row.legs ?? []) {
    const q = units(leg), strike = leg.strike
    if (leg.kind === 'call' && strike <= low) {
      loss -= q * BigInt(low - strike)
      slope -= q
    }
    if (leg.kind === 'put' && strike > low) {
      loss -= q * BigInt(strike - low)
      slope += q
    }
    if (strike > low && strike < high) change.set(strike, (change.get(strike) ?? 0n) - q)
  }
  const losses = [Number(loss)]
  for (let i = 1; i < spots.length; i++) {
    loss += slope * BigInt(spots[i] - spots[i-1])
    losses.push(Number(loss))
    slope += change.get(spots[i]) ?? 0n
  }
  // compileRegret checks that final values fit the exact integer budget.
  return { name: row.name, losses, slope: row.feeUnits }
}

/** Compare expiration P&L over a closed interval of underlying prices.
 * Scenario indices in the certificate refer to the sorted spots() array. */
export function compileExpiry(book: readonly ExpiryPosition[], spotRange: Range, fees: Range) {
  const spots = grid(book, spotRange, fees)
  const rows = book.map(row => price(row, spots))
  const plan = compileRegret(rows, fees)
  const peaks = rows.map(({ losses }) => {
    let best = 0
    for (let i = 1; i < losses.length; i++) if (losses[i] > losses[best]) best = i
    return best
  })
  const cost = (row: number, scenario: number, fee: number) =>
    rows[row].losses[scenario] + rows[row].slope * fee
  return {
    spots: () => spots.slice(),
    winner: plan.winner,
    winners: plan.winners,
    intervals: plan.intervals,
    certificate: plan.certificate,
    explain(fee: number) {
      const why = plan.explain(fee)
      const { scenario, winner, oracle } = why
      return { ...why, spot: spots[scenario], loss: cost(winner, scenario, fee),
        oracleLoss: cost(oracle, scenario, fee) }
    },
    /** Largest signed loss for this row within the supplied range. */
    worstLoss(row: number, fee: number) {
      if (!Number.isInteger(row) || row < 0 || row >= rows.length) throw RangeError('Invalid position')
      plan.winner(fee) // Validate the fee against the original domain.
      return { loss: cost(row, peaks[row], fee), spot: spots[peaks[row]] }
    }
  }
}

// Rebuild intrinsic values without calling price(). For each option type,
// traverse from out-of-the-money to in-the-money, summing quantities and
// strike notionals. Even huge offsetting legs cancel exactly before conversion.
function reprice(row: ExpiryPosition, spots: number[]): RegretRow {
  const losses = spots.map(s => BigInt(row.netCost) - BigInt(row.shares ?? 0) * BigInt(s))
  for (const kind of ['call', 'put'] as const) {
    const d = kind === 'call' ? 1 : -1
    const legs = (row.legs ?? []).filter(l => l.kind === kind).sort((a, b) => d * (a.strike - b.strike))
    let qty = 0n, notional = 0n, j = 0
    for (let i = d === 1 ? 0 : spots.length - 1; i >= 0 && i < spots.length; i += d) {
      while (j < legs.length && d * (spots[i] - legs[j].strike) > 0) {
        const leg = legs[j++], q = units(leg)
        qty += q
        notional += q * BigInt(leg.strike)
      }
      losses[i] -= BigInt(d) * (BigInt(spots[i]) * qty - notional)
    }
  }
  return { name: row.name, losses: losses.map(Number), slope: row.feeUnits }
}

/** Verify every fee against the supplied book, spot interval and fee range. */
export function verifyExpiry(book: readonly ExpiryPosition[], spotRange: Range, fees: Range,
    proof: readonly RegretProof[]) {
  const spots = grid(book, spotRange, fees)
  return verifyRegret(book.map(row => reprice(row, spots)), fees, proof)
}
