import { compile } from '../dist/index.js'

type Plan = { name: string, monthly: number, hourly: number }

// A 31-day billing cycle, with prices in cents and whole hours of use.
const plans = [
  { name: 'On demand', monthly: 0, hourly: 18 },
  { name: 'Reserved', monthly: 6400, hourly: 2 }
]

function cheapest(plans: readonly Plan[], hours: number) {
  const cost = (plan: Plan) => plan.monthly + plan.hourly * hours
  let best = 0
  for (let i = 1; i < plans.length; ++i) {
    if (cost(plans[i]) < cost(plans[best])) best = i
  }
  return best
}

const bill = compile(cheapest, [plans], 380, { domain: [0, 744] })
const { hi, above } = bill.explain(0)

// At 400 hours both plans cost $72. The first one wins ties.
if (hi !== 400 || above?.rate !== 401) throw Error('Unexpected break-even point')
console.log('On demand wins through hour', hi)

bill.setRate(above.rate)
console.log('At', above.rate, 'hours choose', plans[bill.winner(0)].name)
