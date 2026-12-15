// Decision cost only. All methods start from the same four sets of measured
// rows. Each session reads every possible mix once per set, in slider order.
import { deepStrictEqual, equal } from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileScore } from '../dist/index.js'
import { aggregate, readShuttle, score } from '../examples/playground/shuttle-model.js'

const csv = readFileSync(new URL('../examples/data/shuttle.csv', import.meta.url), 'utf8')
const records = readShuttle(csv)
const versions = [240, 480].flatMap(hz => [0, 50].map(mm => aggregate(records, hz, mm)))
const count = 101

function scan(rows, heavy) {
  let winner = 0, cost = score(rows[0], heavy)
  for (let i = 1; i < rows.length; i++) {
    const next = score(rows[i], heavy)
    if (next < cost) { winner = i; cost = next }
  }
  return winner
}

function direct(out, at) {
  for (const rows of versions) {
    for (let h = 0; h < count; h++) out[at++] = scan(rows, h)
  }
}

// This domain fits in 101 bytes. Reuse the storage and refill it on edits.
function lookup(out, at) {
  const table = new Uint8Array(count)
  for (const rows of versions) {
    for (let h = 0; h < count; h++) table[h] = scan(rows, h)
    for (let h = 0; h < count; h++) out[at++] = table[h]
  }
}

function twig(out, at) {
  const plan = compileScore(score, [versions[0]], 0, { domain: [0, count - 1] })
  for (let v = 0; v < versions.length; v++) {
    if (v) plan.replace(0, versions[v])
    for (let h = 0; h < count; h++) {
      plan.setRate(h)
      out[at++] = plan.winner(0)
    }
  }
  return plan
}

const reads = versions.length * count
const batch = 512, warmup = 6, trials = 15
const methods = [direct, lookup, twig]
const samples = Object.fromEntries(methods.map(fn => [fn.name, []]))
const buffers = Object.fromEntries(methods.map(fn => [fn.name, new Uint8Array(batch * reads)]))

// Rotate method order and check every output after stopping the clocks.
for (let trial = -warmup; trial < trials; trial++) {
  methods.push(methods.shift())
  for (const method of methods) {
    const out = buffers[method.name]
    out.fill(255)
    let last
    const start = performance.now()
    for (let i = 0; i < batch; i++) last = method(out, i * reads)
    const us = (performance.now() - start) * 1000 / batch
    if (method === twig) {
      equal(last.stats().built, versions.length)
      equal(last.stats().repairs, versions.length - 1)
    }
    if (trial >= 0) samples[method.name].push(us)
  }
  equal(buffers.direct.includes(255), false)
  deepStrictEqual(buffers.lookup, buffers.direct)
  deepStrictEqual(buffers.twig, buffers.direct)
}

const medianUs = Object.fromEntries(Object.entries(samples).map(([name, times]) =>
  [name, [...times].sort((a, b) => a - b)[Math.floor(trials / 2)]]
))
console.log(JSON.stringify({
  node: process.version, arch: process.arch, reads, replacements: versions.length - 1,
  sessionsPerTrial: batch, warmup, trials, medianUs, samplesUs: samples
}, null, 2))
