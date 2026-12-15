import { compile, discover } from '../dist/index.js'

type Bid = { fixed: number, units: number }

function cheapest(bids: readonly Bid[], freightRate: number) {
  let best = 0
  for (let i=1; i<bids.length; i++) {
    if (bids[i].fixed + bids[i].units * freightRate <
        bids[best].fixed + bids[best].units * freightRate) best = i
  }
  return best
}

const offers = [[{fixed: 1000, units: 4}, {fixed: 1600, units: 2}]]
const quotes = compile(cheapest, offers, 250)
console.log('Detected', discover(cheapest))
console.log('At 250', quotes.explain(0))
quotes.setRate(301)
console.log('At 301', quotes.winner(0))
quotes.replace(0, [{fixed: 700, units: 4}, {fixed: 1600, units: 2}])
console.log('After revised terms', quotes.explain(0))
console.log(quotes.stats())
