import { compileScore } from '../dist/index.js'

// A gallery needs 32 thumbnails. Which worker will return the whole batch first?
// Illustrative microseconds for one image size. Both workers start with decoded pixels.
type Worker = { name: string; queueUs: number; setupUs: number; copyUs: number; resizeUs: number }
const cpu = { name: 'CPU', queueUs: 0, setupUs: 0, copyUs: 0, resizeUs: 200 }
const gpu = { name: 'GPU', queueUs: 0, setupUs: 2400, copyUs: 30, resizeUs: 20 }

// Charge for both directions of the GPU transfer. Assume no overlap with resizing.
const finish = (w: Worker, images: number) =>
  w.queueUs + w.setupUs + (w.copyUs + w.resizeUs) * images

const batch = compileScore(finish, [[cpu, gpu]], 32, { domain: [1, 128] })
report(gpu, 17)

// Another job gets to the GPU first. The images haven't changed.
const busy = { ...gpu, queueUs: 3000 }
batch.replace(0, [cpu, busy])
report(busy, 37)

function report(device: Worker, expectedFirst: number) {
  batch.setRate(32)
  const choice = batch.explain(0)
  // CPU comes first, so it keeps an exact tie.
  const firstGPU = choice.winner === 1 ? choice.lo : choice.above?.rate
  if (firstGPU !== expectedFirst) throw Error('Unexpected GPU crossover')

  const winner = [cpu, device][choice.winner]
  console.log(`GPU wait ${device.queueUs / 1000} ms. At 32 images, use the ${winner.name} ` +
    `(${finish(winner, 32) / 1000} ms). The GPU wins from ${firstGPU} images.`)

  // Check every batch size, including the tie and the first strict win.
  for (let n = 1; n <= 128; n++) {
    batch.setRate(n)
    const gpuWins = device.queueUs + 2400 + 50 * n < 200 * n
    if (batch.winner(0) !== Number(gpuWins)) throw Error('Wrong worker at batch size ' + n)
  }
}
