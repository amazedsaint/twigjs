// Run with "node examples/compression.mjs" or pass a local file up to 1 MiB.
// No network requests. Time the codec here and supply a link speed to the model.
import { readFileSync, statSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { compileScore } from '../dist/index.js'

function readPayload(file) {
  if (!file) {
    const readings = Array.from({ length: 1024 }, (_, i) => ({
      device: i % 16, time: 1700000000 + i, pressure: 990 + (i * 37) % 53
    }))
    return Buffer.from(JSON.stringify(readings))
  }
  const info = statSync(file)
  if (!info.isFile() || info.size > 1024 * 1024) throw Error('Choose a regular file up to 1 MiB')
  return readFileSync(file)
}

const input = readPayload(process.argv[2])
const samples = []
let compressedBytes = 0
for (let i = -5; i < 41; i++) {
  const start = process.hrtime.bigint()
  const compressed = gzipSync(input, { level: 1 })
  const output = gunzipSync(compressed)
  const elapsed = Number(process.hrtime.bigint() - start)
  if (!output.equals(input)) throw Error('gzip round trip failed')
  compressedBytes = compressed.length
  if (i >= 0) samples.push(elapsed)
}
samples.sort((a, b) => a - b)

// Model a buffered transfer. Both endpoints have the same CPU as this machine.
// Link speed enters as time per byte, so 1 Gb/s is 8 ns/byte and 100 Mb/s is 80.
const raw = { name: 'Raw', codecNs: 0, bytes: input.length }
const gzip = { name: 'gzip', codecNs: samples[20], bytes: compressedBytes }
const elapsed = (row, nsPerByte) => row.codecNs + row.bytes * nsPerByte
const link = compileScore(elapsed, [[raw, gzip]], 8, { domain: [1, 8000] })

console.log('Bytes before and after gzip:', raw.bytes, gzip.bytes)
report('Median', gzip)

// Reprice the same transfer with a slower observed round trip.
const slower = { ...gzip, codecNs: samples[36] } // nearest-rank 90th percentile
link.replace(0, [raw, slower])
report('90th percentile', slower)

function report(label, zip) {
  link.setRate(1)
  const { winner, lo, above } = link.explain(0)
  if (lo === null) throw Error('Expected an integer interval')
  const first = winner === 1 ? lo : above?.rate
  const saved = raw.bytes - zip.bytes
  // A tie stays raw. Check the reported crossover independently.
  const threshold = saved > 0 ? Math.floor(zip.codecNs / saved) + 1 : Infinity
  if (first !== (threshold <= 8000 ? threshold : undefined)) throw Error('Unexpected crossover')

  console.log(label + ' encode + decode:', zip.codecNs, 'ns')
  console.log(first ? '  gzip wins from ' + first + ' ns/byte through 8000 ns/byte.'
                    : '  Raw wins across the tested range.')
  for (const nsPerByte of [8, 80, 800]) {
    link.setRate(nsPerByte)
    const chosen = [raw, zip][link.winner(0)]
    const time = elapsed(chosen, nsPerByte)
    if (time !== Math.min(elapsed(raw, nsPerByte), elapsed(zip, nsPerByte))) {
      throw Error('Wrong encoding at ' + nsPerByte + ' ns/byte')
    }
    console.log('  ' + 8000 / nsPerByte + ' Mb/s: ' + chosen.name + ' in ' +
      (time / 1e6).toFixed(3) + ' ms (modeled)')
  }
}
