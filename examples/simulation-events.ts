import { compileVector } from '../dist/index.js'

// Which event should a parcel-room simulator process first? Two stations run
// independently. One uses a label every 2 s. The other fills one tote slot every
// 3 s. Both clocks start at zero. Row order breaks simultaneous events.
type Stock = { labels: number; slots: number }
const events = [
  { name: 'Cart arrives', delay: 24, perLabel: 0, perSlot: 0 },
  { name: 'Labels run out', delay: 0, perLabel: 2, perSlot: 0 },
  { name: 'Tote fills', delay: 0, perLabel: 0, perSlot: 3 }
]
const time = (e: typeof events[number], s: Stock) =>
  e.delay + e.perLabel * s.labels + e.perSlot * s.slots
const start = { labels: 13, slots: 9 }
const room = compileVector(time, events, start, {
  domain: { labels: [1, 20], slots: [1, 15] }
})

// A second implementation advances the clock by one second at a time.
// Record the first event only. A full simulation would reschedule after it.
function tick({ labels, slots }: Stock, cart: number) {
  for (let second = 1; ; second++) {
    if (second % 2 === 0) labels--
    if (second % 3 === 0) slots--
    if (second === cart) return { winner: 0, second }
    if (!labels) return { winner: 1, second }
    if (!slots) return { winner: 2, second }
  }
}

const usual = room.stability({ labels: [12, 14], slots: [8, 10] })
const low = room.stability({ labels: [12, 14], slots: [7, 10] })
if (usual.stable !== true || usual.winner !== 0 || low.stable !== false || low.winner !== 0) {
  throw Error('Unexpected decision under uncertain stock counts')
}
const { inputs, winner } = low.counterexample
const witness = tick(inputs, 24)
if (inputs.labels < 12 || inputs.labels > 14 || inputs.slots !== 7 ||
    winner !== 2 || witness.winner !== winner || witness.second !== 21) {
  throw Error('Expected a full tote before replenishment')
}

function check(rows: typeof events) {
  const cart = rows[0].delay
  for (let labels = 1; labels <= 20; labels++) {
    for (let slots = 1; slots <= 15; slots++) {
      const stock = { labels, slots }
      const expected = tick(stock, cart)
      room.setInputs(stock)
      const first = room.winner()
      if (first !== expected.winner || time(rows[first], stock) !== expected.second) {
        throw Error(`Wrong event at ${labels} labels and ${slots} slots`)
      }
      if (cart === 24 && labels >= 12 && labels <= 14 && slots >= 8 && slots <= 10 &&
          expected.winner !== usual.winner) throw Error('Incorrect stock guarantee')
    }
  }
  room.setInputs(start)
  const first = room.winner()
  if (first !== tick(start, cart).winner) throw Error('Wrong event on return to starting stock')
  const event = rows[first]
  return `Cart due at ${cart} s. ${event.name} at ${time(event, start)} s.`
}

const onTime = check(events)
const delayed = [{ ...events[0], delay: 27 }, ...events.slice(1)]
room.replace(delayed)
const late = check(delayed)
console.log('13 labels and 9 empty tote slots.')
console.log(onTime)
console.log(late)
console.log('With', inputs.labels, 'labels and 7 slots the tote fills at', witness.second, 's.')
