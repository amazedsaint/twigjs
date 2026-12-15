import { compileScore } from '../dist/index.js'

type Quote = { fee: number, each: number }
const cost = (q: Quote, units: number) => q.fee + q.each * units
const dollars = [{ fee: 0.10, each: 0.20 }, { fee: 0.30, each: 0 }]
const cents = [{ fee: 10, each: 20 }, { fee: 30, each: 0 }]

const floating = compileScore(cost, [dollars], 1, { strategy: 'pages' })
const integer = compileScore(cost, [cents], 1, { strategy: 'pages' })

// In JavaScript, 0.1 + 0.2 is slightly greater than 0.3. TwigJS preserves
// this result when given fractions. It cannot silently change the units.
if (!floating.stats().recognized || floating.explain(0).hi !== null) {
  throw Error('Expected the formula to match and the numeric guard to decline')
}
if (floating.winner(0) !== 1 || integer.winner(0) !== 0) throw Error('Unexpected tie')

console.log('Dollars', dollars.map(q => cost(q, 1)), 'winner', floating.winner(0))
console.log('Cents', cents.map(q => cost(q, 1)), 'winner', integer.winner(0))
