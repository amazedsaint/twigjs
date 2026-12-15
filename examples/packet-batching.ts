import { compileScore } from '../dist/index.js'

// A sensor can strip four padding bytes from each reading without losing data.
// In this example, each 450 µs slot carries up to 96 payload bytes. Packing
// finishes before the first slot. Slots follow immediately with no other costs.
type Format = { name: string; bytes: number; setupUs: number }
const formats = [
  { name: 'raw', bytes: 12, setupUs: 0 },
  { name: 'packed', bytes: 8, setupUs: 180 }
]
const duration = (f: Format, n: number) => f.setupUs + 450 * Math.ceil(f.bytes * n / 96)
const batch = compileScore(duration, [formats], 8, { domain: [1, 48] })

// A ninth reading saves a slot if packed. At thirteen, both need two slots.
const why = batch.explain(0)
if (why.lo !== null || why.hi !== null) throw Error('Expected the original slot calculation')

for (let n = 1; n <= 48; n++) {
  batch.setRate(n)
  const winner = batch.winner(0)
  // Check independently by counting readings per slot.
  const raw = 450 * (1 + Math.floor((n - 1) / 8))
  const packed = 180 + 450 * (1 + Math.floor((n - 1) / 12))
  if (winner !== (raw <= packed ? 0 : 1)) throw Error('Wrong format for ' + n + ' readings')
  if ([8, 9, 12, 13].includes(n)) {
    console.log(`${n} readings: raw ${raw} µs, packed ${packed} µs. Send ${formats[winner].name}.`)
  }
}
