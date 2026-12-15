import { compile } from '../dist/index.js'

type Device = { name: string; setup: number; perPhoto: number }
const cpu = { name: 'CPU', setup: 0, perPhoto: 200 }
const gpu = { name: 'GPU', setup: 2400, perPhoto: 50 }

function fastest(devices: readonly Device[], photos: number) {
  const time = (d: Device) => d.setup + d.perPhoto * photos
  let best = 0
  for (let i = 1; i < devices.length; i++) {
    if (time(devices[i]) < time(devices[best])) best = i
  }
  return best
}

const batch = compile(fastest, [[cpu, gpu]], 32, { domain: [1, 128] })
const schedule = batch.intervals(0)
if (schedule?.length !== 2 || schedule[1].lo !== 17) throw Error('Expected the GPU to win from 17')
console.log('Idle GPU', schedule)

// Illustrative microseconds. The GPU's 50 µs per photo includes both transfers.
// Starting with decoded pixels, assume copying and resizing happen in sequence.
function check(wait: number) {
  for (let n = 1; n <= 128; n++) {
    batch.setRate(n)
    const gpuWins = wait + 2400 + 50 * n < 200 * n
    if (batch.winner(0) !== Number(gpuWins)) throw Error('Wrong worker at batch size ' + n)
  }
  batch.setRate(33)
  const choice = [cpu, gpu][batch.winner(0)]
  console.log('At 33 photos with a GPU queue of', wait, 'µs, use the', choice.name)
}

check(0)
if (batch.stats().referenceCalls !== 0) throw Error('Expected the schedule to answer every read')
batch.replace(0, [cpu, { ...gpu, setup: gpu.setup + 3000 }])
const busy = batch.explain(0)
if (busy.winner !== 0 || busy.above?.rate !== 37) throw Error('Expected the GPU to win from 37')
console.log('Busy GPU', batch.intervals(0))
check(3000)
