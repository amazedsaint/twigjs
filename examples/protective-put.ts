import { compileExpectedLoss, verifyExpectedLoss } from '@twigjs/decision/quant'

// Loss per share, in cents, if a $100 stock closes at $90, $100 or $110.
// One put per share at a $100 strike. The changing input is its premium.
const rows = [
  { name: 'Shares', losses: [1000, 0, -1000], slope: 0 },
  { name: 'Shares + put', losses: [0, 0, -1000], slope: 1 }
]
const weights = [1000, 6000, 3000]
const plan = compileExpectedLoss(rows, weights, [0, 200])
const budget = { moves: 150, error: 2 }
console.log(plan.explain(120))
console.table(plan.intervals(budget))

const span = [119, 200] as const
const result = plan.certify(span, budget)
if (!result.stable || !verifyExpectedLoss(rows, weights, span, budget, result.proof)) {
  throw Error('Expected verified shares range')
}

for (const shift of [{ moves: 150 }, { error: 2 }, budget]) {
  console.log(shift, plan.certify([118, 118], shift))
}

// The put pays 1000 cents in the down state. Its expected payout ranges
// from 85 to 115 cents. Each of the two alternatives can be off by 2 cents.
const bands = plan.intervals(budget)
for (let fee = 0; fee <= 200; fee++) {
  const safe = fee < 85 - 4 ? 1 : fee >= 115 + 4 ? 0 : null
  const band = bands.find(b => b.lo <= fee && fee <= b.hi)
  if (plan.winner(fee) !== Number(fee < 100) || band?.winner !== safe) {
    throw Error('Incorrect cutoff at ' + fee)
  }
}
console.log('Shares hold from 119 cents. Both errors together can flip the choice at 118.')
