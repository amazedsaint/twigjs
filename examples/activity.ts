import { compileScore } from '../dist/index.js'

// A comparison table has a full-grid view and a detail view. In the latter
// only one product needs a quote, even when the quantity slider keeps moving.
const products = Array.from({ length: 80 }, (_, i) => [
  { setup: 0, unit: 5 },
  { setup: 20 + i, unit: 2 }
])

const quotes = compileScore(
  (offer: typeof products[number][number], quantity: number) => offer.setup + offer.unit * quantity,
  products, 1, { domain: [1, 100] }
)

let lastState = ''
function render(quantity: number, visible: number) {
  quotes.setRate(quantity)
  for (let i = 0; i < visible; i++) {
    // Check the result with an independent break-even calculation.
    const expected = 3 * quantity > 20 + i ? 1 : 0
    if (quotes.winner(i) !== expected) throw Error('Wrong quote for product ' + i)
  }
  const { mode, switches, retained } = quotes.stats()
  const state = [visible, mode, switches, retained].join(' ')
  if (state !== lastState) console.log({ quantity, visible, mode, switches, retained })
  lastState = state
}

for (let n = 1; n <= 12; n++) render(n, products.length)
for (let n = 13; n <= 24; n++) render(n, 1)
