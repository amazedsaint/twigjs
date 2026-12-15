// After building, redirect the header to a file in your firmware project.
// node examples/firmware-header.mjs --header > wrist.h
import { compileIcm42688p, emitC } from '@twigjs/decision/hardware'

const wrist = compileIcm42688p({
  odrHz: 4000, spiHz: 8_000_000, packetBytes: 16,
  overheadUs: 20, domainUs: [0, 1000]
})

// Give the firmware actual frame counts. Leaving the original winner field
// here would give a zero-based index, one less than the number to read.
const schedule = wrist.intervals().map(({ lo, hi, frames }) => ({ lo, hi, winner: frames }))
const header = emitC(schedule, 'wrist_frames')
if (process.argv[2] === '--header') process.stdout.write(header)
else console.log(header)
