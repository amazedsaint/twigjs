import { compileVector } from '../dist/index.js'

// Ten identical online orders can ship from a store or a depot. The store
// has eight units left. All prices in this example are cents per parcel,
// apart from a single 240-cent pickup fee if the store ships anything.
// Store labor costs 120 cents extra per parcel after the first four.
type Fees = { store: number; depot: number }
const plans = Array.from({ length: 9 }, (_, store) => {
  const depot = 10 - store
  const base = 500 * store + 600 * depot + (store ? 240 : 0) + 120 * Math.max(0, store - 4)
  return { store, depot, base }
})
const quote = (plan: typeof plans[number], f: Fees) =>
  plan.base + plan.store * f.store + plan.depot * f.depot

const now = { store: 40, depot: 30 }
const orders = compileVector(quote, plans, now, {
  domain: { store: [0, 60], depot: [0, 60] }
})
const selected = orders.winner()
const usual = orders.stability({ store: [30, 54], depot: [15, 45] })
const wider = orders.stability({ store: [30, 55], depot: [15, 45] })

// Verify the reduction to nine plans. Assign each order separately, charge
// each parcel once, and discard assignments that exceed the store's stock.
function checkInvoices(storeFee: number, depotFee: number) {
  let cheapest = Infinity, best = -1
  for (let mask = 0; mask < 2 ** 10; mask++) {
    let storeCount = 0, bill = 0
    for (let i = 0; i < 10; i++) {
      if (mask & (1 << i)) {
        storeCount++
        if (storeCount === 1) bill += 240
        bill += (storeCount <= 4 ? 500 : 620) + storeFee
      } else {
        bill += 600 + depotFee
      }
    }
    if (storeCount > 8) continue
    if (bill < cheapest || (bill === cheapest && storeCount < best)) {
      cheapest = bill
      best = storeCount // In a tie, preserve store inventory.
    }
  }
  return { cheapest, best }
}

const switches: Fees[] = []
for (let store = 0; store <= 60; store++) {
  for (let depot = 0; depot <= 60; depot++) {
    const { cheapest, best } = checkInvoices(store, depot)
    orders.setInputs({ store, depot })
    const plan = plans[orders.winner()]
    if (plan.store !== best || quote(plan, { store, depot }) !== cheapest) {
      throw Error('Wrong allocation at ' + store + ', ' + depot)
    }
    if (store >= 30 && store <= 55 && depot >= 15 && depot <= 45 && best !== selected) {
      switches.push({ store, depot })
    }
  }
}
if (selected !== 4 || quote(plans[selected], now) !== 6180 ||
    !usual.stable || wider.stable !== false ||
    switches.length !== 1 || switches[0].store !== 55 || switches[0].depot !== 15 ||
    wider.counterexample.inputs.store !== switches[0].store ||
    wider.counterexample.inputs.depot !== switches[0].depot ||
    wider.counterexample.winner !== 0) throw Error('Unexpected change in the fee window')

const change = wider.counterexample.inputs
if (quote(plans[0], change) !== quote(plans[4], change)) throw Error('Expected a tie')
console.log('Ship 4 from the store and 6 from the depot for $' + (quote(plans[selected], now) / 100).toFixed(2))
console.log('At these surcharges the depot alone ties the split and keeps the store stocked:', change)
