import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileExpectedLoss } from '@twigjs/decision'
import { aggregate, readShuttle, score } from './playground/shuttle-model.js'

const records = readShuttle(readFileSync(new URL('./data/shuttle.csv', import.meta.url), 'utf8'))
const runs = aggregate(records, 240, 0)
const rows = runs.map(r => ({ name: String(r.kd), losses: [r.light, r.heavy], slope: 0 }))

// Each unit is a set of moves. Replacing a heavy set with a light one
// transfers one unit of weight. There is no price input.
const best = Array.from({ length: 101 }, (_, h) => {
  const times = runs.map(r => score(r, h))
  return times.indexOf(Math.min(...times))
})
for (let heavy = 0; heavy <= 100; heavy++) {
  const mix = compileExpectedLoss(rows, [100 - heavy, heavy], [0, 0]).explain(0)
  const nearest = Math.min(...best.map((kd, h) => kd === best[heavy] ? Infinity : Math.abs(h - heavy)))
  assert.equal(mix.winner, best[heavy])
  assert.equal(mix.radius, nearest - 1)
  const flip = mix.counterexample
  assert.equal(flip.moves, nearest)
  assert.equal(flip.winner, best[flip.weights[1]])
  if (heavy === 60 || heavy === 47) {
    console.log(heavy, 'heavy sets → gain', rows[mix.winner].name,
      '· survives', mix.radius, 'swaps · at', flip.weights[1], 'choose', rows[flip.winner].name)
  }
}
