import { compileScore } from '../dist/index.js'

// Suppose the video editor has 120 clips. Choose a render worker for each.
// Workers charge a startup fee plus a per-frame rate, in integer credits.
type Worker = { start: number, perFrame: number }
const options = Array.from({ length: 120 }, (_, clip) => [
  { start: 0, perFrame: 5 },
  { start: 50 + clip, perFrame: 3 }
])

const jobs = compileScore(
  (worker: Worker, frames: number) => worker.start + worker.perFrame * frames,
  options, 20, { domain: [1, 1200] }
)

const buffer = new Int32Array(options.length)
for (let frames = 20; frames <= 100; frames++) {
  jobs.setRate(frames)
  jobs.winners(buffer)
  for (let clip = 0; clip < buffer.length; clip++) {
    const expected = 2 * frames > 50 + clip ? 1 : 0
    if (buffer[clip] !== expected) throw Error('Wrong worker for clip ' + clip)
  }
}

const at100 = jobs.winners()
jobs.setRate(20)
jobs.winners(buffer)
console.log('Clips on the lower per-frame rate at 100 frames:', at100.filter(i => i === 1).length)
console.log('At 20 frames:', buffer.filter(i => i === 1).length)
if (!at100.every(i => i === 1) || buffer.some(i => i !== 0)) throw Error('Expected separate snapshots')
