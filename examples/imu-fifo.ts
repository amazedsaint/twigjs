// A wrist IMU produces a synchronized acceleration/gyro frame every 250 µs.
// The controller can spend at most 840 µs between FIFO insertion of the oldest
// frame and completion of the read. The 20 µs driver overhead is an assumption.
import { compileIcm42688p } from '../dist/imu.js'

const bus = { odrHz: 4000, spiHz: 8_000_000, overheadUs: 20, domainUs: [0, 1000] } as const
for (const packetBytes of [16, 20] as const) {
  const fifo = compileIcm42688p({ ...bus, packetBytes })

  // At this SPI clock each byte takes one microsecond. Count one command byte.
  // Five frames would wait 1,000 µs before the command even started.
  for (let budget = 0; budget <= 1000; budget++) {
    let expected = 0
    for (let n = 1; n <= 4; n++) {
      const lastArrival = (n - 1) * 250
      const done = lastArrival + 20 + 1 + n * packetBytes
      if (done <= budget) expected = n
    }
    if ((fifo.plan(budget)?.frames ?? 0) !== expected) throw Error('Wrong burst at ' + budget)
  }

  const read = fifo.plan(840)
  if (!read) throw Error('No burst at 840 µs')
  const four = fifo.intervals().find(r => r.frames === 4)
  console.log(packetBytes + '-byte packets at 840 µs:', read.frames, 'frames per burst.')
  console.log('Oldest frame:', read.oldestUs, 'µs. Four frames first fit at', four?.lo, 'µs.')
}
