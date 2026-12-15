// A motion profile can settle quickly after travelling well past the target.
// Screen the entire six-move test set before optimizing for the shift mix.
import { readFileSync } from 'node:fs'
import { compile } from '../dist/index.js'
import { aggregate, readShuttle } from './playground/shuttle-model.js'

const data = readShuttle(readFileSync(new URL('./data/shuttle.csv', import.meta.url), 'utf8'))
const moves = data.filter(m => m.hz === 240 && [200, 400, 600].includes(m.mm))
const gains = aggregate(data, 240, 0).map(row => ({
  ...row,
  peak: Math.max(...moves.filter(m => m.kd === row.kd).map(m => m.overshootUm))
}))

function fastest(rows, heavy) {
  const ticks = r => (100 - heavy) * r.light + heavy * r.heavy
  let best = 0
  for (let i = 1; i < rows.length; i++) {
    if (ticks(rows[i]) < ticks(rows[best])) best = i
  }
  return best
}

const shift = compile(fastest, [gains], 47, { domain: [0, 100] })
const unconstrained = gains[shift.winner(0)]
console.log('At 47 heavy sets, gain', unconstrained.kd, 'wins on time alone.')
console.log('Its peak sampled overshoot is', unconstrained.peak / 1000, 'mm.')

for (const limitMm of [20, 10, 2, 1]) {
  const eligible = gains.filter(row => row.peak <= limitMm * 1000)
  if (!eligible.length) throw Error('No measured profile fits the requested limit')
  shift.replace(0, eligible)
  const bands = shift.intervals(0)
  if (!bands) throw Error('Expected a schedule for the new shortlist')
  for (let h = 0; h <= 100; h++) {
    // Check the original samples directly, disqualifying before ranking.
    const times = gains.map(({ kd }) => {
      let total = 0
      for (const m of moves) if (m.kd === kd) {
        if (m.overshootUm > limitMm * 1000) return Infinity
        total += m.settle * (m.kg === 2 ? 100 - h : h)
      }
      return total
    })
    shift.setRate(h)
    const expected = gains[times.indexOf(Math.min(...times))].kd
    const band = bands.find(b => b.lo <= h && h <= b.hi)
    if (eligible[shift.winner(0)].kd !== expected || eligible[band.winner].kd !== expected) {
      throw Error('Incorrect profile at ' + h + ' heavy sets')
    }
  }
  console.log(limitMm + ' mm limit:', bands.map(b =>
    b.lo + '–' + b.hi + ' heavy sets → ' + eligible[b.winner].kd).join(', '))
}
