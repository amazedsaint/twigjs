import { compileScore } from '../dist/index.js'

type Plan = { name: string; monthly: number; perDay: number }
const plans = [
  { name: 'Daily', monthly: 0, perDay: 22 },
  { name: 'Monthly', monthly: 264, perDay: 0 }
]
const cost = (plan: Plan, days: number) => plan.monthly + plan.perDay * days

// You have to pick a plan before the month begins. There are 20 school days.
const care = compileScore(cost, [plans], 13, { domain: [0, 20] })
const why = care.explain(0)
if (why.lo !== 13 || why.below?.rate !== 12) throw Error('Expected 13 days')

for (const days of [13, 12, 11]) {
  care.setRate(days)
  const plan = plans[care.winner(0)]
  console.log(`${days} afternoons: ${plan.name} at $${cost(plan, days)}`)
}

// Next term, only the monthly price goes up. Always use a fresh array.
const nextTerm = [plans[0], { ...plans[1], monthly: 300 }]
care.replace(0, nextTerm)
care.setRate(13)
const next = care.explain(0)
if (next.winner !== 0 || next.above?.rate !== 14) throw Error('Expected 14 days')
console.log(`At $300, the monthly plan first saves money at ${next.above.rate} afternoons.`)
