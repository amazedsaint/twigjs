// A robot sends one batch of readings before a deadline. First try two formats
// on one radio link. Then let the scheduler also choose among six link profiles.
// Illustrative tuples: payload bytes, µs per slot, µs to start a burst.
import { deepStrictEqual, equal } from 'node:assert/strict'
import { compileDiscrete } from '@twigjs/decision'

const links = [[96, 450, 0], [24, 146, 0], [56, 245, 32],
  [80, 300, 120], [120, 376, 450], [160, 438, 780]]
const deadlineUs = 2950, limit = 96
function versionsFor(linkCount) {
  // Packing removes four padding bytes per reading. CPU load changes packing time.
  return [180, 520, 120, 900].map(pack => links.slice(0, linkCount).flatMap(([bytes, slot, setup]) =>
    [{ capacity: Math.floor(bytes / 12), slot, setup },
      { capacity: Math.floor(bytes / 8), slot, setup: setup + pack }]))
}

function score(row, n) {
  const us = row.setup + row.slot * Math.ceil(n / row.capacity)
  return us <= deadlineUs ? us : null
}

function scan(rows, n) {
  // The two-row case has a known 8/12 split and a single 450 µs slot time.
  if (rows.length === 2) {
    const raw = 450 * ((n + 7) >> 3)
    const packed = rows[1].setup + 450 * Math.floor((n + 11) / 12)
    return Math.min(raw, packed) > deadlineUs ? -1 : Number(packed < raw)
  }
  let winner = -1, best = deadlineUs + 1
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const cost = row.setup + row.slot * Math.ceil(n / row.capacity)
    if (cost < best) { best = cost; winner = i }
  }
  return winner
}

function direct(versions, inputs, out, at) {
  for (const rows of versions) {
    for (let i = 0; i < inputs.length; i++) out[at++] = scan(rows, inputs[i])
  }
}

function precompute(versions, inputs, out, at, name) {
  const plan = name === 'lookup' ? null : compileDiscrete(score, versions[0], [1, limit])
  let table = plan ? null : new Int8Array(limit)
  for (let v = 0; v < versions.length; v++) {
    if (plan) {
      if (v) plan.replace(versions[v])
      if (name === 'copyTable') table = plan.copyTable()
    } else {
      for (let n = 1; n <= limit; n++) table[n - 1] = scan(versions[v], n)
    }
    if (table) {
      for (let i = 0; i < inputs.length; i++) out[at++] = table[inputs[i] - 1]
    } else {
      for (let i = 0; i < inputs.length; i++) out[at++] = plan.winner(inputs[i]) ?? -1
    }
  }
  return plan?.evaluations
}

const warmup = 4, trials = 13
function run(linkCount, readsPerVersion, sessions) {
  const versions = versionsFor(linkCount)
  const rows = versions[0].length
  const evaluations = versions.length * limit * rows
  // All methods see the same inputs. Time the initial build and three edits.
  let state = 157
  const inputs = Uint8Array.from({ length: readsPerVersion }, () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return 1 + Math.floor(state * limit / 2 ** 32)
  })
  const reads = inputs.length * versions.length
  const out = new Int8Array(reads * sessions)
  const expected = new Int8Array(out.length)
  direct(versions, inputs, expected, 0)
  for (let i = 1; i < sessions; i++) expected.copyWithin(i * reads, 0, reads)
  const samplesUs = { direct: [], lookup: [], winner: [], copyTable: [] }
  const methods = Object.keys(samplesUs)
  for (let trial = -warmup; trial < trials; trial++) {
    methods.push(methods.shift())
    for (const name of methods) {
      const method = name === 'direct' ? direct : precompute
      out.fill(-2)
      let calls
      const start = performance.now()
      for (let i = 0; i < sessions; i++) calls = method(versions, inputs, out, i * reads, name)
      const elapsed = performance.now() - start
      if (name === 'winner' || name === 'copyTable') equal(calls, evaluations)
      deepStrictEqual(out, expected)
      if (trial >= 0) samplesUs[name].push(1000 * elapsed / sessions)
    }
  }
  const medianUs = Object.fromEntries(Object.entries(samplesUs).map(([name, values]) =>
    [name, [...values].sort((a, b) => a - b)[Math.floor(trials / 2)]]))
  return { rows, evaluations, readsPerVersion, sessions, medianUs, samplesUs }
}

console.log(JSON.stringify({
  node: process.version, arch: process.arch, limit, deadlineUs, warmup, trials,
  replacements: 3, workloads: [1, 6].flatMap(count =>
    [run(count, 20, 128), run(count, 200, 96), run(count, 10000, 12)])
}, null, 2))
