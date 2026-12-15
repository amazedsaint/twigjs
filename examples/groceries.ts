import { compile } from '../dist/index.js'

// You need a $4 jar of coffee eventually. Is it cheaper to add it now?
// Delivery is $6.99 below $50 and free from $50. No tax or other fees here.
const baskets = [0, 400]
function checkout(extra: number, subtotal: number) {
  const items = subtotal + extra
  return items + (items < 5000 ? 699 : 0)
}

function cheapest(extras: readonly number[], subtotal: number) {
  return checkout(extras[1], subtotal) < checkout(extras[0], subtotal) ? 1 : 0
}

const cart = compile(cheapest, [baskets], 4600, { domain: [0, 10000] })
const why = cart.explain(0)
if (why.lo !== null || why.hi !== null) throw Error('Expected the original pricing rule')

for (const subtotal of [4599, 4600, 4999, 5000]) {
  cart.setRate(subtotal)
  const chosen = cart.winner(0)
  const total = checkout(baskets[chosen], subtotal)
  const addCoffee = subtotal >= 4600 && subtotal < 5000
  if (chosen !== Number(addCoffee)) throw Error('Wrong basket at ' + subtotal)
  const action = chosen ? 'Add coffee' : 'Keep the basket'
  console.log(`$${(subtotal / 100).toFixed(2)}: ${action}. Pay $${(total / 100).toFixed(2)}.`)
}
