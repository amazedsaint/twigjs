import { compileScore } from '../dist/index.js'

// A sensor samples every 250 ms. A switch can interrupt it between readings.
// Illustrative board data. Each mode can enter and exit within the shortest gap.
type Mode = { name: string; wakeUs: number; transitionNj: number; powerUw: number }
const modes = [
  { name: 'Idle', wakeUs: 0, transitionNj: 0, powerUw: 1200 },
  { name: 'Standby', wakeUs: 100, transitionNj: 5000, powerUw: 200 },
  { name: 'Deep sleep', wakeUs: 800, transitionNj: 23000, powerUw: 20 }
]

// One microwatt for one millisecond uses one nanojoule. Transition energy is
// the extra cost of entering and leaving the mode above that steady draw.
const energy = (m: Mode, gapMs: number) => m.transitionNj + m.powerUw * gapMs

// Discard modes that miss the interrupt deadline before comparing energy.
const deadlines = [1000, 200]
const eligible = deadlines.map(limit => modes.filter(m => m.wakeUs <= limit))
const sensor = compileScore(energy, eligible, 250, { domain: [1, 1000] })

for (const [i, limit] of deadlines.entries()) {
  const mode = eligible[i][sensor.winner(i)]
  console.log(`Wake within ${limit} µs. ${mode.name} uses ${energy(mode, 250) / 1000} µJ per 250 ms gap.`)
}

// Ties favor the faster wake. At 100 ms, standby and deep sleep both use 25 µJ.
sensor.setRate(100)
const relaxed = sensor.explain(0)
const strict = sensor.explain(1)
if (relaxed.lo !== 6 || relaxed.hi !== 100 || relaxed.above?.rate !== 101 ||
    strict.lo !== 6 || strict.hi !== 1000) throw Error('Unexpected standby window')

// Check the original, unfiltered list against both groups for every gap.
for (let gap = 1; gap <= 1000; gap++) {
  sensor.setRate(gap)
  for (const [i, limit] of deadlines.entries()) {
    const costs = modes.map(m => m.wakeUs <= limit ? energy(m, gap) : Infinity)
    const best = modes[costs.indexOf(Math.min(...costs))]
    if (eligible[i][sensor.winner(i)] !== best) throw Error('Wrong mode at ' + gap + ' ms')
  }
}
