import { compileVector } from '../dist/index.js'

type Trip = { people: number; days: number }
type Option = { name: string; flat: number; perPerson: number; perDay: number }

// One car fits everyone. Count the days the garage actually bills.
// The train fare includes the return trip. All prices are whole dollars.
const options = [
  { name: 'Train', flat: 0, perPerson: 20, perDay: 0 },
  { name: 'Drive', flat: 10, perPerson: 0, perDay: 12 }
]

const cost = (o: Option, t: Trip) =>
  o.flat + o.perPerson * t.people + o.perDay * t.days

const trip = compileVector(cost, options, { people: 2, days: 5 }, {
  domain: { people: [1, 5], days: [1, 14] }
})

const why = trip.explain()
const change = why.counterexample
if (why.radius !== 0 || !change || change.inputs.people !== 3 || change.inputs.days !== 4) {
  throw Error('Expected the nearest reversal to be three people parking for four days')
}

function compare(people: number, days: number) {
  trip.setInputs({ people, days })
  const train = people * 20
  const drive = 10 + days * 12
  const winner = trip.winner()
  if (winner !== (train <= drive ? 0 : 1)) throw Error('Wrong travel recommendation')
  console.log(`${people} people, ${days} days: train $${train}, drive $${drive}. ${options[winner].name}.`)
}

compare(2, 5)
compare(3, 5) // One more passenger
compare(2, 4) // One fewer day
compare(change.inputs.people, change.inputs.days) // Both changes together
