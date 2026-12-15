// Which single damping gain minimizes the time spent settling across 100 sets?
// Each set contains three moves from rest, one at each travel distance.
import { readFileSync } from 'node:fs'
import { compileScore } from '../dist/index.js'
import { aggregate, readShuttle, score } from './playground/shuttle-model.js'

const load = name => readShuttle(readFileSync(new URL('./data/' + name + '.csv', import.meta.url), 'utf8'))
const engines = [load('shuttle'), load('mujoco')]
let checked = 0, agreed = 0, protectedCount = 0
const differences = []

for (const hz of [240, 480]) for (const offset of [0, 50]) {
  const [physx, mujoco] = engines.map(data => aggregate(data, hz, offset))
  const shift = compileScore(score, [physx, mujoco], 47, { domain: [0, 100] })
  const schedules = [shift.intervals(0), shift.intervals(1)]
  if (!schedules.every(Boolean)) throw Error('Expected integer settling times')
  const bands = schedules[0].map(({ lo, hi, winner }) => lo + '–' + hi + ' → ' + physx[winner].kd)
  console.log(hz + ' Hz, first move ' + (200 + offset) + ' mm. Heavy sets → gain:', bands.join(', '))

  // Stress each possible winner. Allow one extra tick for each of its moves
  // and one fewer tick per move for all rivals. Each set contains three moves.
  const stressed = physx.map((_, i) => physx.map((r, j) => {
    const change = i === j ? 3 : -3
    return { light: r.light + change, heavy: r.heavy + change }
  }))
  const worst = compileScore(score, stressed, 0, { domain: [0, 100] })

  // Independent replay. Pick the gain by adding the 300 individual durations
  // from the CSV. Keep the lower gain on ties by visiting it first.
  const durations = engines.map(data => physx.map(({ kd }) => {
    const moves = data.filter(r => r.hz === hz && r.kd === kd && r.mm % 200 === offset)
    return [2, 6].map(kg => moves.filter(r => r.kg === kg).map(r => r.settle))
  }))
  for (let h = 0; h <= 100; h++) {
    shift.setRate(h)
    const [a, b] = shift.winners()
    for (let engine = 0; engine < engines.length; engine++) {
      const times = durations[engine].map(([light, heavy]) => {
        let total = 0
        for (let set = 0; set < 100; set++) {
          for (const tick of set < h ? heavy : light) total += tick
        }
        return total
      })
      const expected = times.indexOf(Math.min(...times))
      const range = schedules[engine].find(r => r.lo <= h && h <= r.hi)
      if (expected !== shift.winner(engine) || expected !== range?.winner) throw Error('Replay mismatch')
    }

    checked++
    if (a === b) agreed++
    else differences.push({ hz, offset, h, physx: physx[a].kd, mujoco: mujoco[b].kd })
    worst.setRate(h)
    if (worst.winner(a) === a) {
      protectedCount++
      if (a !== b) throw Error('Check the one-tick assumption against the new data')
    }
  }
}
console.log('Both engines agree on', agreed, 'of', checked, 'choices.')
console.log(protectedCount, 'PhysX choices hold for every ±1 tick change per move.')
for (const d of differences) console.log('Different gains:', d)
