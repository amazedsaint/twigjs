// No live orders. Report every depth and the complete fixed grid.
import { readStocks, replay, parameters, grid } from '../examples/data/stock-lab.mjs'
const panel = readStocks(process.argv[2])
const start = process.argv[3] ?? '2012-01-01'
const main = replay(panel, start)
const stress = [[0,1],[25,1],[50,1],[10,0],[10,2]].map(([fee,lag]) => {
  const { results, frozen, frozenChild } = replay(panel, start, fee, lag)
  return { fee, lag, frozen, frozenChild, annualPct: Object.fromEntries(
    Object.entries(results).map(([k,v]) => [k,v.annualPct])) }
})
console.log(JSON.stringify({ parameters, grid, sha256: panel.sha, names: panel.symbols, main, stress }, null, 2))
