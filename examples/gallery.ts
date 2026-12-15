import { compileScore } from '../dist/index.js'

// The art director supplied four layouts. Use the one whose ideal width
// is closest to the available space, breaking ties toward fewer columns.
const layouts = [
  { columns: 2, ideal: 540 },
  { columns: 3, ideal: 860 },
  { columns: 4, ideal: 1180 },
  { columns: 5, ideal: 1500 }
]

// Squared distance is width² - 2 * width * ideal + ideal².
// Every layout pays the same width². We can drop it when comparing them.
const gallery = compileScore(
  (layout: typeof layouts[number], width: number) => layout.ideal * layout.ideal - 2 * width * layout.ideal,
  [layouts], 950, { domain: [320, 1800] }
)

const { winner, lo, hi } = gallery.explain(0)
if (lo !== 701 || hi !== 1020) throw Error('Unexpected resize boundaries')
console.log(layouts[winner].columns, 'columns from', lo, 'through', hi, 'pixels')

// Check the rewrite against the original distance at every supported width.
for (let width = 320; width <= 1800; width++) {
  gallery.setRate(width)
  const errors = layouts.map(layout => Math.abs(width - layout.ideal))
  const expected = errors.indexOf(Math.min(...errors))
  if (gallery.winner(0) !== expected) throw Error('Wrong layout at width ' + width)
}
