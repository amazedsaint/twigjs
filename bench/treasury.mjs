// Start each session with the unpriced hedge menu and observed shocks.
// Charge the certificate path for the full repricing it needs to verify.
import assert from 'node:assert/strict'
import { compileHedge, compileRegret, hedgeRows, verifyRegret } from '@twigjs/decision/quant'
import { moves, hedges, fees } from '../examples/data/rates-book.mjs'

const probes = Int32Array.from({ length: 1501 }, (_, i) => i)
const out = new Int32Array(probes.length)
function fit(name) {
  if (name === 'all') return compileRegret(hedgeRows(hedges, moves), fees)
  const plan = compileHedge(hedges, moves, fees)
  if (name === 'checked') {
    const proof = plan.certificate()
    assert.ok(verifyRegret(hedgeRows(hedges, moves), fees, proof))
  }
  return plan
}

const expected = new Int32Array(probes.length)
for (const f of probes) {
  const risk = hedges.map(() => 0)
  for (const [x,y] of moves) {
    const costs = hedges.map(r => r.exposure[0] * x + r.exposure[1] * y + f * r.turnover)
    const best = Math.min(...costs)
    costs.forEach((c,i) => { risk[i] = Math.max(risk[i], c - best) })
  }
  expected[f] = risk.indexOf(Math.min(...risk))
}
const warmup = 6, trials = 15, sessions = 12
const samplesUs = { all: [], hull: [], checked: [] }
const methods = Object.keys(samplesUs)
for (let t = -warmup; t < trials; t++) {
  methods.push(methods.shift())
  for (const method of methods) {
    const start = performance.now()
    for (let i = 0; i < sessions; i++) {
      const plan = fit(method)
      for (const x of probes) out[x] = plan.winner(x)
    }
    const us = (performance.now() - start) * 1000 / sessions
    assert.deepEqual(out, expected)
    if (t >= 0) samplesUs[method].push(us)
  }
}
const medianUs = Object.fromEntries(methods.map(k => [k, samplesUs[k].toSorted((a,b) => a-b)[7]]))
console.log(JSON.stringify({ node: process.version, arch: process.arch, warmup, trials, sessions,
  fees: probes.length, retained: fit('hull').vertices().length, proofSpans: fit('hull').certificate().length,
  medianUs, samplesUs }, null, 2))
