import { compileScore } from '../dist/index.js'

// A rail inspection robot returns to the same service dock after each job.
// Pick one dock for the shift to minimize travel. All positions are meters
// along a straight rail. Jobs have identical service times at every dock.
const scheduled = [1, 2, 3, 4, 5, 38, 42, 81]
const extraSite = 117
const docks = [0, 40, 80, 120].map(position => ({
  position,
  booked: 2 * scheduled.reduce((sum, site) => sum + Math.abs(position - site), 0),
  perExtra: 2 * Math.abs(position - extraSite)
}))

const distance = (d: typeof docks[number], extra: number) => d.booked + d.perExtra * extra
const shift = compileScore(distance, [docks], 8, { domain: [0, 24] })

function check(available: typeof docks) {
  const ranges = shift.intervals(0)
  if (!ranges) throw Error('Expected an exact dock schedule')

  // Build a literal itinerary for every workload. Sum each outbound and return
  // leg, then compare all docks. The lower-numbered dock wins a tie.
  const expected: typeof ranges = []
  for (let extra = 0; extra <= 24; extra++) {
    const sites = [...scheduled, ...Array<number>(extra).fill(extraSite)]
    const totals = available.map(({ position }) => {
      let travel = 0
      for (const site of sites) {
        travel += Math.abs(site - position)
        travel += Math.abs(position - site)
      }
      return travel
    })
    const winner = totals.indexOf(Math.min(...totals))
    shift.setRate(extra)
    if (shift.winner(0) !== winner || totals.some((t, i) => t !== distance(available[i], extra))) {
      throw Error('Travel mismatch at ' + extra + ' extra jobs')
    }
    const last = expected.at(-1)
    if (last?.winner === winner) last.hi = extra
    else expected.push({ winner, lo: extra, hi: extra })
  }
  if (ranges.length !== expected.length || ranges.some(({ winner, lo, hi }, i) =>
    winner !== expected[i].winner || lo !== expected[i].lo || hi !== expected[i].hi)) {
    throw Error('Wrong dock schedule')
  }

  shift.setRate(8)
  const chosen = available[shift.winner(0)]
  return {
    dock: chosen.position,
    meters: distance(chosen, 8),
    schedule: ranges.map(r => `${r.lo}–${r.hi} extra jobs → dock at ${available[r.winner].position} m`)
  }
}

const original = check(docks)
// Another team books the 80 m dock. Rebuild only this shift's options.
const remaining = docks.filter(d => d.position !== 80)
shift.replace(0, remaining)
const revised = check(remaining)

console.log('Eight extra jobs, all docks available', original)
console.log('Eight extra jobs, 80 m dock booked', revised)
console.log('Extra travel for the shift:', revised.meters - original.meters, 'm')
