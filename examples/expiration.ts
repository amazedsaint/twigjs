// One hypothetical 90/100/110 call butterfly against cash.
// Spot and strike are cents per share. The $498 debit is for the whole trade.
// Each contract pays the same fee, including both short contracts.
import { compileExpiry, verifyExpiry } from '@twigjs/decision/quant'

const call = (strike: number, contracts: number) =>
  ({ kind: 'call' as const, strike, contracts, multiplier: 100 })

const book = [
  { name: 'Cash', netCost: 0, feeUnits: 0 },
  {
    name: 'Butterfly', netCost: 49_800, feeUnits: 4,
    legs: [call(9000, 1), call(10000, -2), call(11000, 1)]
  }
]
const spots = [8000, 12000] as const
const fees = [0, 200] as const
const plan = compileExpiry(book, spots, fees)
console.log(plan.spots())
console.log(plan.intervals())
console.log(plan.explain(65))
console.log(plan.worstLoss(1, 65))
const verified = verifyExpiry(book, spots, fees, plan.certificate())
if (!verified) throw Error('Invalid expiration schedule')

// Independently evaluate the triangular payout at every cent, without
// using the compiler's option legs or strike selection.
let checked = 0
for (let fee = fees[0]; fee <= fees[1]; fee++) {
  let cashRegret = 0, spreadRegret = 0
  for (let spot = spots[0]; spot <= spots[1]; spot++) {
    const gross = 100 * Math.max(0, 1000 - Math.abs(spot - 10000))
    const profit = gross - 49_800 - 4 * fee
    cashRegret = Math.max(cashRegret, profit)
    spreadRegret = Math.max(spreadRegret, -profit)
    checked++
  }
  const actual = plan.explain(fee)
  if (actual.winner !== Number(spreadRegret < cashRegret) ||
      actual.regret !== Math.min(cashRegret, spreadRegret)) {
    throw Error('Incorrect choice or regret at fee ' + fee)
  }
}
console.log('Checked', checked, 'spot and fee combinations.')
