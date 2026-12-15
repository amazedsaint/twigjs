import { compile } from '../dist/index.js'

type Offer = { blockGB: number, centsPerBlock: number }
const offers = [
  { blockGB: 10, centsPerBlock: 80 },
  { blockGB: 100, centsPerBlock: 450 }
]

// Each vendor bills for whole blocks. This is a staircase. It can
// switch away from one vendor and then come back to it later.
function cheapest(offers: readonly Offer[], gb: number) {
  const totals = offers.map((plan, index) => ({
    index,
    cents: Math.ceil(gb / plan.blockGB) * plan.centsPerBlock
  }))
  totals.sort((a, b) => a.cents - b.cents)
  return totals[0].index
}

const storage = compile(cheapest, [offers], 50)
if (storage.stats().recognized || storage.explain(0).lo !== null) {
  throw Error('Expected this selector to use the original code')
}

console.log('Rounded block billing uses the original selector.')
for (const gb of [50, 51, 100, 101]) {
  storage.setRate(gb)
  const i = storage.winner(0)
  if (i !== cheapest(offers, gb)) throw Error('Wrong storage offer')
  console.log(gb, 'GB used → buy', offers[i].blockGB, 'GB blocks')
}
