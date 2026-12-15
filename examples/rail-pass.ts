import { compile } from '../dist/index.js'

type Fare = { name: string, fee: number, perRide: number }
const passes = [
  { name: 'Single tickets', fee: 0, perRide: 180 },
  { name: 'Discount card', fee: 1200, perRide: 80 },
  { name: 'Unlimited', fee: 3800, perRide: 0 }
]

// Prices are in cents. A strict comparison keeps the earlier pass at a tie.
function lowestFare(passes: readonly Fare[], rides: number) {
  return passes.reduce((best, pass, i) =>
    pass.fee + pass.perRide * rides < passes[best].fee + passes[best].perRide * rides
      ? i : best, 0)
}

const fares = compile(lowestFare, [passes], 18, { domain: [0, 120] })

// Show the entire guide without disturbing the commuter's current ride count.
const guide = fares.intervals(0)
if (!guide) throw Error('Expected exact fare ranges')
for (const { lo, hi, winner } of guide) {
  console.log(lo, 'through', hi, 'rides per month →', passes[winner].name)
}

if (guide.map(row => row.lo).join(',') !== '0,13,33') throw Error('Unexpected fare boundaries')
const current = fares.explain(0)
if (current.rate !== 18 || current.winner !== 1) throw Error('The live quote moved')
console.log('At', current.rate, 'rides, choose', passes[current.winner].name)
