import { compilePortfolio } from '@twigjs/decision/quant'

// Ten equal $10,000 lots. Costs are whole dollars per lot in each stress.
// A negative cost is a gain. The fee covers both sides of moving one lot.
const assets = [
  { name: 'Stocks', current: 7, losses: [30, -15] },
  { name: 'Bonds', current: 2, losses: [-7, 20] },
  { name: 'Cash', current: 1, losses: [0, 0], max: 2 }
]
const plan = compilePortfolio(assets, [0, 50])
console.table(plan.intervals())
console.log('At $30 per lot moved', plan.explain(30))

// Independent check. Try each permitted allocation at each fee.
// Loop in ascending stock and bond order to settle any remaining ties.
for (let fee = 0; fee <= 50; fee++) {
  let best = Infinity, moved = Infinity, expected: number[] = []
  for (let stocks = 0; stocks <= 10; stocks++) {
    for (let bonds = 0; bonds <= 10 - stocks; bonds++) {
      const cash = 10 - stocks - bonds
      if (cash > 2) continue
      const trades = (Math.abs(7 - stocks) + Math.abs(2 - bonds) + Math.abs(1 - cash)) / 2
      const risk = Math.max(30 * stocks - 7 * bonds, 20 * bonds - 15 * stocks) + fee * trades
      if (risk < best || (risk === best && trades < moved)) {
        best = risk
        moved = trades
        expected = [stocks, bonds, cash]
      }
    }
  }
  const quote = plan.explain(fee)
  if (!quote || quote.totalLoss !== best || quote.lots.join() !== expected.join()) {
    throw Error('Allocation mismatch at fee ' + fee)
  }
}
console.log('All 51 fees matched exhaustive pricing.')
