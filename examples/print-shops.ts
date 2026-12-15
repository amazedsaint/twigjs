import { compileScore, compileRegret } from '../dist/index.js'

// A4 flyers and A3 posters for a school fundraiser. All prices are in cents.
const a4 = [
  { shop: 'Local', setup: 0, perCopy: 18 },
  { shop: 'Press', setup: 600, perCopy: 6 }
]
const a3 = [
  { shop: 'Local', setup: 0, perCopy: 30 },
  { shop: 'Press', setup: 1800, perCopy: 10 }
]

const jobs = compileScore(
  (quote: typeof a4[number], copies: number) => quote.setup + quote.perCopy * copies,
  [a4, a3], 60, { strategy: 'events', domain: [1, 500] }
)

console.log('60 copies of A4 go to', a4[jobs.winner(0)].shop)
const previous = jobs.explain(1)

// The press raised its setup charge for A4. Keep the original records
// untouched and submit only the group whose terms changed.
const nextA4 = [a4[0], { ...a4[1], setup: 960 }]
jobs.replace(0, nextA4)

if (jobs.winner(0) !== 0 || jobs.explain(1).hi !== previous.hi) {
  throw Error('Expected only A4 to change shops')
}
console.log('After the change they go to', nextA4[jobs.winner(0)].shop)

jobs.setRate(81)
if (jobs.winner(0) !== 1 || jobs.winner(1) !== 0) throw Error('Unexpected shop')
console.log('At 81 copies', { A4: nextA4[jobs.winner(0)].shop, A3: a3[jobs.winner(1)].shop })

// Suppose the organizer has to book before the press confirms the setup fee.
// Compare both possible invoices with the cheapest shop in that scenario.
const reserve = compileRegret(a4.map((shop, i) => ({
  name: shop.shop, losses: [shop.setup, nextA4[i].setup], slope: shop.perCopy
})), [1, 500])

for (let n = 1; n <= 500; n++) {
  const local = 18 * n
  const overpayLocal = Math.max(0, local - (600 + 6*n))
  const overpayPress = Math.max(0, 960 + 6*n - local)
  if (reserve.winner(n) !== Number(overpayPress < overpayLocal)) throw Error('Wrong reservation')
}
console.log('With the fee unresolved, switch to the press at', reserve.explain(60).hi + 1, 'copies.')
