import { compileRegret, stressHull } from '@twigjs/decision/quant'

// Buying a 10-point-wide call butterfly for $4 per share. All values
// are at expiry, ignoring funding. Compare with leaving cash alone.
// The spread pays $10 at 100 and nothing at either wing.
const spots = [90, 100, 110]
const flat = { name: 'Cash', losses: [0, 0, 0], slope: 0 }
const bought = {
  name: 'Butterfly', slope: 1,
  losses: spots.map(spot => {
    const call = (strike: number) => Math.max(0, spot - strike)
    return 4 - (call(90) - 2 * call(100) + call(110))
  })
}
const exact = compileRegret([flat, bought], [0, 6])
const ends = stressHull(spots.map(s => [s, 0]))
// Deliberate mistake. A piecewise payoff needs the middle spot too.
const pruned = compileRegret([flat, bought].map(row =>
  ({ ...row, losses: ends.map(s => row.losses[s]) })), [0, 6])
if (pruned.winner(0) !== 0 || exact.winner(0) !== 1 || exact.winner(1) !== 0) {
  throw Error('Expected a reversal at the middle strike')
}
console.log('Wing prices alone select cash. Including 100 selects the butterfly at zero fees.')
console.log('At a $1 fee the maximum regrets tie and cash wins by row order.')
