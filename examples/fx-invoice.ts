import { compileRegret } from '@twigjs/decision/quant'

// A US importer owes €100,000. Compared with today's budget, an increase
// of $0.03 per euro costs $3,000. A $0.02 drop saves $2,000.
// Locking half the invoice today removes half of either move.
// Illustrative flat forward points. The input is dollars per €50,000 locked.
const choices = [
  { name: 'Leave open', losses: [3000, -2000], slope: 0 },
  { name: 'Lock half',  losses: [1500, -1000], slope: 1 },
  { name: 'Lock all',   losses: [0, 0], slope: 2 }
]
const policy = compileRegret(choices, [0, 1500])
for (const band of policy.intervals()) console.log(band.lo, band.hi, choices[band.winner].name)

for (let fee = 0; fee <= 1500; fee++) {
  // Independent replay from the invoice amount.
  const costs = [3, -2].map(cents => [0, 1, 2].map(locked =>
    (100000 - 50000 * locked) * cents / 100 + locked * fee))
  const regrets = choices.map((_, i) => Math.max(...costs.map(c => c[i] - Math.min(...c))))
  const best = Math.min(...regrets)
  if (policy.winner(fee) !== regrets.indexOf(best) || policy.explain(fee).regret !== best) {
    throw Error('Mismatch at fee ' + fee)
  }
}
console.log('Checked all 1,501 invoice fees.')
