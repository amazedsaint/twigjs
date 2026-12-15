import { compileScore } from '@twigjs/decision'

const shops = [
  { name: 'Local', setup: 0, perCopy: 18 },
  { name: 'Press', setup: 600, perCopy: 6 }
]
const price = (shop: typeof shops[number], copies: number) =>
  shop.setup + shop.perCopy * copies

const order = compileScore(price, [shops], 50, { domain: [1, 100] })
console.log(shops[order.winner(0)].name) // Local
const next = order.explain(0).above
if (next) {
  const shop = shops[next.winner]
  console.log('Switch at', next.rate, 'copies') // Switch at 51 copies
  console.log(shop.name, price(shop, next.rate)) // Press 906
}
