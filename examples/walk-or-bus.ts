import { compile } from '../dist/index.js'

type Route = { name: string; minutes: number; waitsForBus: number }
const routes = [
  { name: 'Walk', minutes: 23, waitsForBus: 0 },
  { name: 'Bus', minutes: 4 + 8 + 3, waitsForBus: 1 }
]

// The app predicts how long you’ll wait once you reach the stop.
// The bus takes 8 minutes. Walking to and from the stops takes 4 and 3.
function fastest(options: readonly Route[], wait: number) {
  const time = (r: Route) => r.minutes + r.waitsForBus * wait
  let best = 0
  for (let i = 1; i < options.length; i++) {
    if (time(options[i]) < time(options[best])) best = i
  }
  return best
}

const home = compile(fastest, [routes], 6, { domain: [0, 60] })
const bus = home.explain(0)
if (bus.winner !== 1 || bus.hi !== 7 || bus.above?.rate !== 8) {
  throw Error('Expected walking to win the tie at eight minutes')
}
console.log(`Wait up to ${bus.hi} minutes for the bus. At ${bus.above.rate}, walk.`)

for (const wait of [6, 7, 8, 9]) {
  home.setRate(wait)
  const route = routes[home.winner(0)]
  const minutes = route.minutes + route.waitsForBus * wait
  if (minutes !== Math.min(23, 15 + wait)) throw Error('Wrong journey time')
  console.log(`Wait ${wait} min: ${route.name}, ${minutes} min door to door.`)
}
