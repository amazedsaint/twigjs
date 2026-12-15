// A robot logs six bytes per joint in eight-byte records. The two spare
// bytes can be omitted if both ends agree to the packed layout.
import { compileMcp2518Fd } from '../dist/can.js'

const lengths = [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 16, 20, 24, 32, 48, 64]
// Illustrative service times, not a CAN bit timing formula. Replace this
// array with elapsed microseconds measured for each DLC on your bus.
const frameUsByDlc = lengths.map(bytes => 65 + 4 * bytes + (bytes > 16 ? 3 : 0))
const layouts = [
  { name: 'raw', headerBytes: 6, readingBytes: 8, packUsPerReading: 0 },
  { name: 'packed', headerBytes: 6, readingBytes: 6, packUsPerReading: 5 }
]
// Each frame carries a 4-byte timestamp and one byte each for sequence and count.
const deadlineUs = 480
const bus = compileMcp2518Fd({ payloadBytes: 64, maxReadings: 12, frameUsByDlc, deadlineUs, layouts })

// Try every possible cut between adjacent readings. All readings are ready
// at the start of the burst, and one layout applies to the entire burst.
for (let n = 1; n <= 12; n++) {
  let best = Infinity, name = ''
  for (const layout of layouts) {
    for (let cuts = 0; cuts < 2 ** (n - 1); cuts++) {
      let elapsed = n * layout.packUsPerReading, count = 0
      for (let i = 0; i < n; i++) {
        count++
        if (i < n - 1 && !(cuts & (1 << i))) continue
        const used = 6 + layout.readingBytes * count
        let fastest = Infinity
        for (const [dlc, bytes] of lengths.entries()) {
          if (bytes >= used) fastest = Math.min(fastest, frameUsByDlc[dlc])
        }
        if (fastest === Infinity) { elapsed = Infinity; break }
        elapsed += fastest
        count = 0
      }
      if (elapsed < best) { best = elapsed; name = layout.name }
    }
  }

  const burst = bus.plan(n)
  if (best > deadlineUs) {
    if (burst) throw Error('Unexpectedly met the deadline at ' + n + ' readings')
  } else if (!burst || burst.elapsedUs !== best || burst.layout !== name) {
    throw Error('Unexpected plan at ' + n + ' readings')
  }
  if ([4, 5, 6, 10, 11].includes(n)) {
    if (!burst) console.log(n, 'readings miss the deadline')
    else console.log(n, 'readings:', burst.layout, burst.frames.map(f => f.readings).join('+'),
      'in', burst.elapsedUs, 'µs')
  }
}
