import {compileVector} from '../dist/index.js'

type Route = {base: number, km: number, minutes: number}
type Rates = {perKm: number, perMinute: number}

const routes = [
  {base: 0, km: 4, minutes: 6},
  {base: 32, km: 2, minutes: 4}
]
const fares = compileVector(
  (r: Route, p: Rates) => r.base + r.km * p.perKm + r.minutes * p.perMinute,
  routes,
  {perKm: 6, perMinute: 6},
  {domain: {perKm: [0, 20], perMinute: [0, 20]}}
)

// At (6, 6) route 0 wins. Either rate can increase to 10 alone.
// Move both to 9 and route 1 wins. A tie still goes to the first route.
const why = fares.explain()
console.log(why)
if (why.radius !== 2 || !why.counterexample) throw Error('Expected a switch at distance 3')
fares.setInputs({perKm: 8, perMinute: 8})
if (fares.winner() !== 0) throw Error('First route should win the tie')
fares.setInputs(why.counterexample.inputs)
if (fares.winner() !== 1) throw Error('Expected the second route')
console.log('At the counterexample', fares.winner())
