import { compileVector } from '../dist/index.js'

// Classify a fixed-size product thumbnail. The edge device is idle. For the
// remote worker, count the full network trip and time waiting for earlier jobs.
// All times are illustrative milliseconds. The two delays don't overlap.
type Worker = { name: string; computeMs: number; trips: number; queues: number }
type Delays = { networkMs: number; queueMs: number }
const workers = [
  { name: 'Remote', computeMs: 9, trips: 1, queues: 1 },
  { name: 'Edge', computeMs: 48, trips: 0, queues: 0 }
]
const finish = (w: Worker, d: Delays) =>
  w.computeMs + w.trips * d.networkMs + w.queues * d.queueMs

const now = { networkMs: 24, queueMs: 8 }
const job = compileVector(finish, workers, now, {
  domain: { networkMs: [0, 100], queueMs: [0, 50] }
})
const { radius, counterexample } = job.explain()
if (radius !== 3 || counterexample?.inputs.networkMs !== 28 || counterexample.inputs.queueMs !== 12) {
  throw Error('Expected a change when both delays rise by 4 ms')
}

// Monitoring gives a different budget for each delay. At 29 + 10 ms the
// remote GPU ties the device. One more millisecond in the queue changes that.
const safe = job.stability({ networkMs: [20, 29], queueMs: [7, 10] })
const wider = job.stability({ networkMs: [20, 29], queueMs: [7, 11] })
if (!safe.stable || wider.stable !== false) throw Error('Unexpected delay budget')
console.log('An extra millisecond can send the work back to the device at', wider.counterexample.inputs)

function compare(d: Delays) {
  job.setInputs(d)
  const winner = workers[job.winner()]
  console.log(`Network ${d.networkMs} ms, queue ${d.queueMs} ms. ${winner.name} wins in ${finish(winner, d)} ms.`)
}

compare(now)
compare({ ...now, networkMs: 28 })
compare({ ...now, queueMs: 12 })
compare(counterexample.inputs)

// Check every pair, keeping the remote worker on a tie because it's first.
for (let networkMs = 0; networkMs <= 100; networkMs++) {
  for (let queueMs = 0; queueMs <= 50; queueMs++) {
    job.setInputs({ networkMs, queueMs })
    const direct = 9 + networkMs + queueMs <= 48 ? 0 : 1
    if (job.winner() !== direct) throw Error(`Wrong worker at ${networkMs}, ${queueMs}`)
  }
}
