import { compileVector } from '../dist/index.js'

// A warehouse robot has picked a tote. Which route gets it to packing first?
// These are illustrative trip logs in seconds. West crosses the same aisle
// twice. Assume the same wait at each crossing and no overlapping legs.
type Waits = { lift: number; crossing: number }
type Leg = number | keyof Waits
const trips: { name: string; legs: Leg[] }[] = [
  { name: 'East', legs: [18, 'lift', 21] },
  { name: 'West', legs: [14, 'crossing', 10, 'crossing', 18] },
  { name: 'Bypass', legs: [25, 22, 18] }
]

const routes = trips.map(({ name, legs }) => {
  const row = { name, travel: 0, lift: 0, crossing: 0 }
  for (const leg of legs) {
    if (typeof leg === 'number') row.travel += leg
    else row[leg]++
  }
  return row
})
const seconds = (r: typeof routes[number], w: Waits) =>
  r.travel + r.lift * w.lift + r.crossing * w.crossing

const now = { lift: 10, crossing: 6 }
const pick = compileVector(seconds, routes, now, {
  domain: { lift: [0, 40], crossing: [0, 20] }
})
const usual = pick.stability({ lift: [8, 11], crossing: [4, 8] })
const longer = pick.stability({ lift: [8, 12], crossing: [4, 8] })
if (!usual.stable || usual.winner !== 0 || longer.stable !== false || longer.winner !== 0) {
  throw Error('Unexpected route guarantee')
}
const change = longer.counterexample

// Replay every trip leg by leg. The first trip keeps an exact tie.
// Check both boxes and the returned witness against this independent replay.
let reversals = 0
for (let lift = 0; lift <= 40; lift++) {
  for (let crossing = 0; crossing <= 20; crossing++) {
    const waits = { lift, crossing }
    const times = trips.map(({ legs }) =>
      legs.reduce<number>((t, leg) => t + (typeof leg === 'number' ? leg : waits[leg]), 0))
    const best = times.indexOf(Math.min(...times))
    pick.setInputs(waits)
    if (pick.winner() !== best || times.some((t, i) => t !== seconds(routes[i], waits))) {
      throw Error('Trip mismatch at ' + JSON.stringify(waits))
    }
    if (lift < 8 || lift > 12 || crossing < 4 || crossing > 8 || best === 0) continue
    reversals++
    if (lift <= 11 || lift !== change.inputs.lift || crossing !== change.inputs.crossing ||
        best !== change.winner) throw Error('Wrong counterexample')
  }
}
if (reversals !== 1) throw Error('Expected a single reversal in the wider box')

console.log('East wins for all 20 combinations of an 8–11 s lift wait and a 4–8 s crossing wait.')
console.log('Allow 12 s for the lift and only one combination changes the route:', change.inputs)
for (const route of routes) console.log(route.name, seconds(route, change.inputs), 's')
