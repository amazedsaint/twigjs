// A hedge can become unavailable after we choose which stress days to retain.
import assert from 'node:assert/strict'
import { auditRegretSupport, auditMenuSupport, verifyMenuSupport, hedgeRows } from '@twigjs/decision/quant'
import { dates, moves, hedges, fees, realized } from './data/rates-book.mjs'

const rows = hedgeRows(hedges, moves)
const fixed = auditRegretSupport(rows, fees)
const flexible = auditMenuSupport(rows, fees)
assert.equal(fixed.scenarios.length, 3)
assert.ok(verifyMenuSupport(rows, fees, flexible))
assert.equal(flexible.minimum, true)
assert.equal(flexible.lowerBound, 6)
assert.equal(flexible.scenarios.length, 6)

const ids = hedges.map((_, i) => i)
const menus = Array.from({ length: 2 ** ids.length - 1 }, (_, k) =>
  ids.filter(i => (k + 1) & (1 << i)))

// Reprice every day at each actual fee. Cache just the worst gap between
// each pair of choices at this fee so overlapping menus can share the scan.
function gaps(prices, scenarios) {
  const table = hedges.map(() => new Float64Array(ids.length))
  for (const s of scenarios) {
    const cost = prices[s]
    for (const i of ids) for (const j of ids) {
      table[i][j] = Math.max(table[i][j], cost[i] - cost[j])
    }
  }
  return table
}
function regret(table, menu, i) {
  let worst = 0
  for (const j of menu) worst = Math.max(worst, table[i][j])
  return worst
}

// Suppose the desk requires at least one lot, ruling out row 0. At $200
// per lot, rows 2 and 4 tie at $1,200 on the three fixed-menu dates.
// On Jan 15, row 2 trails row 3 by more than that.
const jan15 = dates.indexOf('2025-01-15')
const losses = realized(moves[jan15], 200)
assert.equal(Math.min(...losses.slice(1)), losses[3])
assert.equal(losses[2] - losses[3], 1240)
console.log('At $200 without row 0, three dates pick row 2 on a tie.',
  'Its gap on Jan 15 is $1,240. Row 4 limits the worst gap to $1,200.')

const days = moves.map((_, i) => i)
const changedCurves = new Set(), changedWinners = new Set()
let switches = 0
for (let fee = fees[0]; fee <= fees[1]; fee++) {
  const prices = moves.map(move => realized(move, fee))
  const all = gaps(prices, days)
  const three = gaps(prices, fixed.scenarios)
  const six = gaps(prices, flexible.scenarios)
  for (const menu of menus) {
    let best = Infinity, reduced = Infinity, winner = -1, pick = -1
    // Keep the first row on an exact tie.
    for (const i of menu) {
      const exact = regret(all, menu, i)
      const short = regret(three, menu, i)
      assert.equal(regret(six, menu, i), exact)
      if (short !== exact) changedCurves.add(menu)
      if (exact < best) { best = exact; winner = i }
      if (short < reduced) { reduced = short; pick = i }
    }
    if (winner !== pick) {
      changedWinners.add(menu)
      switches++
    }
    if (fee === 200 && menu.length === 8 && menu[0] === 1) {
      assert.deepEqual([winner, best, pick, reduced], [4, 1200, 2, 1200])
      assert.equal(regret(three, menu, winner), reduced)
      assert.equal(regret(all, menu, pick), 1240)
    }
  }
}
assert.deepEqual([changedCurves.size, changedWinners.size, switches], [150, 99, 21609])
console.log('Keep', flexible.scenarios.map(i => dates[i]).join(', '))
console.log('6 dates preserved all', menus.length, 'menus at', fees[1] - fees[0] + 1, 'fees.')
console.log('With 3 dates,', changedCurves.size, 'menus had different regret curves.',
  'Winners changed in', changedWinners.size, 'menus across', switches, 'menu and fee combinations.')
