import { compileScore } from '../dist/index.js'

// A simulation viewer lets analysts jump to any frame from 0 through 599.
// Frame 0 is free. Saving another state costs 120 ms. A replay step costs 2 ms.
// Each seek starts at the preceding checkpoint, including the target if saved.
// Loading a checkpoint takes the same time for all policies, so we omit it.
const frames = 600
const plans = [600, 120, 60, 30, 10].map(spacing => ({
  spacing,
  saveMs: 120 * (frames / spacing - 1),
  // Each target is equally likely. Offsets 0 through spacing - 1 occur equally
  // often, so the mean number of steps is (spacing - 1) / 2.
  seekMs: spacing - 1
}))
const work = (p: typeof plans[number], seeks: number) => p.saveMs + p.seekMs * seeks
const viewer = compileScore(work, [plans], 40, { domain: [0, 300] })
const schedule = viewer.intervals(0)
if (!schedule) throw Error('Expected a checkpoint schedule')

// Verify by visiting every possible target, without using the mean formula.
// Count each save once, then replay one step at a time from the last save.
const enumerated = plans.map(({ spacing }) => {
  let lastSave = 0, writes = 0, replay = 0
  for (let frame = 0; frame < frames; frame++) {
    if (frame - lastSave === spacing) {
      lastSave = frame
      writes += 120
    }
    for (let step = lastSave; step < frame; step++) replay += 2
  }
  return { writes, replay }
})

let run = -1, previous = -1
for (let seeks = 0; seeks <= 300; seeks++) {
  const costs = enumerated.map(({ writes, replay }) => writes + seeks * (replay / frames))
  if (plans.some((p, i) => work(p, seeks) !== costs[i])) throw Error('Wrong replay cost')
  const best = costs.indexOf(Math.min(...costs)) // Fewer saves win ties.
  if (previous !== best) {
    if (run >= 0 && schedule[run].hi !== seeks - 1) throw Error('Wrong upper bound')
    run++
    if (schedule[run]?.lo !== seeks) throw Error('Wrong lower bound')
    previous = best
  }
  viewer.setRate(seeks)
  if (schedule[run].winner !== best || viewer.winner(0) !== best) {
    throw Error('Wrong checkpoint spacing at ' + seeks + ' seeks')
  }
}
if (run + 1 !== schedule.length || schedule[run].hi !== 300) throw Error('Incomplete schedule')

for (const { winner, lo, hi } of schedule) {
  const h = plans[winner].spacing
  console.log(`${lo}–${hi} seeks:`, h === frames ? 'Keep only frame 0.' : `Save every ${h} frames.`)
}
