import { readdirSync } from 'node:fs'

const cases = new Map([
  ['quant', ['fx-invoice.ts', 'hedge-fees.ts', 'treasury-hedge.mjs', 'risk-cap.mjs', 'rolling-hedge.mjs', 'option-stress.ts',
    'protective-put.ts', 'expiration.ts', 'allocation.ts', 'rebalance.mjs', 'treasury-support.mjs', 'treasury-menus.mjs',
    'stock-history.mjs', 'stock-learning.mjs']],
  ['robotics', ['robot-shuttle.mjs', 'robot-overshoot.mjs', 'robot-regret.mjs', 'robot-picking.ts', 'robot-inspection.ts', 'shuttle-mixture.mjs']],
  ['hardware', ['imu-fifo.ts', 'can-telemetry.ts', 'gb10-depth.mjs', 'firmware-header.mjs']],
  ['biology', ['penguin-review.mjs', 'bird-survey.ts']],
  ['simulations', ['simulation-checkpoints.ts', 'simulation-events.ts', 'ising-chain.mjs']],
  ['web', ['search-index.ts', 'dashboard-refresh.ts']],
  ['business', ['inventory-order.ts', 'order-fulfillment.ts', 'jev-choice.mjs']]
])

const files = readdirSync(new URL('../examples/', import.meta.url))
  .filter(name => name.endsWith('.ts') || name.endsWith('.mjs')).sort()
const [mode, topic] = process.argv.slice(2)
if (mode === '--cases' && topic && !cases.has(topic)) {
  throw Error('Choose one of ' + [...cases.keys()].join(', '))
}

async function run(file) {
  console.log('\n' + file)
  await import('../examples/' + file)
}

if (mode === '--cases') {
  for (const [domain, examples] of cases) {
    if (topic && topic !== domain) continue
    console.log('\n' + domain.toUpperCase())
    for (const file of examples) await run(file)
  }
} else {
  for (const file of files) await run(file)
}
