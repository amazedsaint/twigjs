import { compileRegret, verifyRegret, checkRegretBox } from '@twigjs/decision/quant'

// A small position with two stress scenarios. Negative loss is a gain.
// Quote one fee per unit traded. The benchmark pays the same fees as us.
const book = [
  { name: 'Hold',   losses: [  0,  0], slope: 0 },
  { name: 'Reduce', losses: [-10,  3], slope: 1 },
  { name: 'Exit',   losses: [ 20, -8], slope: 3 }
]

const plan = compileRegret(book, [0, 15])
if (!verifyRegret(book, [0, 15], plan.certificate())) throw Error('Invalid fee schedule')
for (const { lo, hi, winner } of plan.intervals()) {
  console.log('Fee', lo, 'through', hi, '→', book[winner].name)
}

const fee = 2
const why = plan.explain(fee)
console.log('Worst gap at $2:', why.regret, 'against', book[why.oracle].name)

// Allow every individual loss after fees to be wrong by up to a dollar.
const uncertain = book.map(row => row.losses.map(loss => {
  const net = loss + row.slope * fee
  return [net - 1, net + 1] as const
}))
const check = checkRegretBox(why.winner, uncertain)
if (!check.stable) {
  console.log('A $1 change in each estimate can alter the decision.', check.counterexample)
}
