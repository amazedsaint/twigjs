// What if the simulators disagree about how long a move takes?
// Regret counts the extra ticks compared with the best gain in that same run.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileRegret } from '@twigjs/decision'
import { aggregate, readShuttle } from './playground/shuttle-model.js'

const files = ['shuttle', 'shuttle-2', 'shuttle-4', 'mujoco']
const sweeps = files.map(name =>
  readShuttle(readFileSync(new URL('./data/' + name + '.csv', import.meta.url), 'utf8')))

function fit(runs, hz, offset) {
  // Drop a gain if any of its six moves exceeds 10 mm in a training run.
  const times = runs.map(run => aggregate(run, hz, offset))
  const rows = []
  for (const [i, { kd }] of times[0].entries()) {
    if (runs.some(run => run.some(m => m.kd === kd && m.overshootUm > 10_000))) continue
    // Each heavy set replaces a light set in a shift of 100 sets.
    rows.push({
      name: String(kd),
      losses: times.map(t => 100 * t[i].light),
      slope: times.map(t => t[i].heavy - t[i].light)
    })
  }
  return { rows, plan: compileRegret(rows, [0, 100]) }
}

// Check against the CSV moves without using the fitted lines.
function replay(run, rows, heavy) {
  const ticks = rows.map(row => {
    const moves = run.filter(m => m.kd === Number(row.name))
    return moves.reduce((total, m) => total + m.settle * (m.kg === 6 ? heavy : 100 - heavy), 0)
  })
  const best = Math.min(...ticks)
  return ticks.map(t => t - best)
}

let checked = 0, disagreements = 0
for (const hz of [240, 480]) for (const offset of [0, 50]) {
  const runs = sweeps.map(data => data.filter(m => m.hz === hz && m.mm % 200 === offset))
  const { rows, plan } = fit(runs, hz, offset)
  const bands = plan.intervals()
  const fixed = rows.map(() => 0)
  let worst = 0
  for (let h = 0; h <= 100; h++) {
    const gaps = runs.map(run => replay(run, rows, h))
    const risk = rows.map((_, i) => Math.max(...gaps.map(g => g[i])))
    const best = Math.min(...risk)
    const pick = risk.indexOf(best)
    assert.equal(plan.winner(h), pick)
    assert.equal(bands.find(b => b.lo <= h && h <= b.hi)?.winner, pick)
    const why = plan.explain(h)
    assert.equal(why.regret, best)
    assert.equal(gaps[why.scenario][pick], best)
    assert.equal(gaps[why.scenario][why.oracle], 0)
    for (const [i, r] of risk.entries()) fixed[i] = Math.max(fixed[i], r)
    worst = Math.max(worst, best)
    if (best > 0) disagreements++
    checked++
  }

  const seconds = (ticks, digits = 2) => (ticks / hz).toFixed(digits) + ' s'
  const fixedMin = Math.min(...fixed)
  const gain = rows[fixed.indexOf(fixedMin)].name
  const ranges = bands.map(b => b.lo + '–' + b.hi + ' → ' + rows[b.winner].name)
  console.log(hz, 'Hz, first move', 200 + offset, 'mm:', ranges.join(', '))
  console.log('Worst regret with gain ' + gain + ' fixed at every workload is ' + seconds(fixedMin) +
    '. Switching by workload brings it to ' + seconds(worst) + '.')

  if (hz !== 240 || offset !== 0) continue
  assert.deepEqual(ranges, ['0–43 → 110', '44–100 → 120'])
  assert.equal(fixedMin, 6100)
  assert.equal(worst, 456)

  // Leave out each simulation sweep in turn. The runs share the same
  // model, so this tests sensitivity to the solver, not real-world motion.
  for (const [s, unseen] of runs.entries()) {
    const trial = fit(runs.filter((_, i) => i !== s), hz, offset)
    assert.deepEqual(trial.rows.map(r => r.name), rows.map(r => r.name))
    assert.deepEqual(trial.plan.intervals(), bands)
    const eligible = trial.rows.map(r => Number(r.name))
    assert.ok(unseen.every(m => !eligible.includes(m.kd) || m.overshootUm <= 10_000))
    let peak = 0
    for (let h = 0; h <= 100; h++) {
      const chosen = trial.plan.winner(h)
      peak = Math.max(peak, replay(unseen, rows, h)[chosen])
    }
    console.log('Held out', files[s], '→ same cutoffs, worst regret', seconds(peak, 3))
  }
}
console.log(checked, 'workloads checked.', disagreements, 'had no gain that won in every run.')
