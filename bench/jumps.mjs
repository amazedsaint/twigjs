// Compare full sessions of dense reads with occasional quote replacements.
// Optional argument: path to the old SDK's built dist/index.js.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compileScore } from '@twigjs/decision'
import { rng, select } from './workload.mjs'

const warmup = 5, trials = 15, seed = 9274
const score = (r, x) => r.fixed + r.units * x
function trace({ groups, rows, width, moves, pattern }, seed) {
  const random = rng(seed)
  // Squared distance up to a common x² term. Every distinct center wins
  // at its own coordinate, so sparse and crowded crossings are both tested.
  function menu() {
    return Array.from({ length: rows }, () => {
      const c = random(width + 1)
      return { fixed: c * c, units: -2 * c }
    })
  }
  const initial = Array.from({ length: groups }, menu)
  const start = width >> 1
  let rate = start
  const steps = Array.from({ length: moves }, (_, i) => {
    if (pattern === 'local') rate += random(2) ? 1 : -1
    else rate = random(width + 1)
    const change = i > 0 && i % (moves / 4) === 0
    return { rate, id: change ? random(groups) : -1, replacement: change ? menu() : null }
  })
  return { initial, start, steps, domain: [0, width] }
}

function scan({ initial, steps }, out) {
  const groups = initial.slice()
  let at = 0
  for (const { id, replacement, rate } of steps) {
    if (replacement) groups[id] = replacement
    for (const rows of groups) out[at++] = select(rows, rate)
  }
}

// Handwritten shortcut for local walks. Find the interval where every
// group keeps its current choice and bulk-copy until an edit or crossing.
// This workload keeps all integer differences below 2^41.
function sharedInterval({ initial, steps, domain }, out) {
  const groups = initial.slice(), winners = new Int32Array(groups.length)
  let at = 0, lo = 1, hi = 0
  for (const { id, replacement, rate } of steps) {
    if (replacement) groups[id] = replacement
    if (replacement || rate < lo || rate > hi) {
      lo = domain[0]
      hi = domain[1]
      for (let i = 0; i < groups.length; i++) {
        const rows = groups[i], w = select(rows, rate)
        winners[i] = w
        for (let j = 0; j < rows.length; j++) {
          const slope = rows[w].units - rows[j].units
          const gap = rows[j].fixed - rows[w].fixed - Number(j < w)
          if (slope > 0) hi = Math.min(hi, Math.floor(gap / slope))
          if (slope < 0) lo = Math.max(lo, Math.ceil(gap / slope))
        }
      }
    }
    out.set(winners, at)
    at += winners.length
  }
}

function session(compile, strategy) {
  return ({ initial, steps, start, domain }, out) => {
    const plan = compile(score, initial, start, { domain, strategy })
    let at = 0
    for (const { id, replacement, rate } of steps) {
      if (replacement) plan.replace(id, replacement)
      plan.setRate(rate)
      plan.winners(out.subarray(at, at + initial.length))
      at += initial.length
    }
  }
}

const methods = { scan, sharedInterval }
for (const strategy of ['direct', 'pages', 'auto', 'events']) methods[strategy] = session(compileScore, strategy)
if (process.argv[2]) {
  const old = await import(pathToFileURL(resolve(process.argv[2])))
  methods.previousEvents = session(old.compileScore, 'events')
  methods.previousAuto = session(old.compileScore, 'auto')
}

function benchmark(spec) {
  const order = Object.keys(methods)
  const shuffle = rng(9238)
  const samplesUs = Object.fromEntries(order.map(name => [name, []]))
  const out = new Int32Array(spec.groups * spec.moves)
  const expected = new Int32Array(out.length)
  for (let t = -warmup; t < trials; t++) {
    const input = trace(spec, seed + t)
    scan(input, expected)
    for (let i = order.length - 1; i > 0; i--) {
      const j = shuffle(i + 1)
      const temp = order[i]
      order[i] = order[j]
      order[j] = temp
    }
    for (const name of order) {
      out.fill(-1)
      const start = performance.now()
      methods[name](input, out)
      const us = 1000 * (performance.now() - start)
      assert.deepEqual(out, expected, name)
      if (t >= 0) samplesUs[name].push(us)
    }
  }
  const medianUs = Object.fromEntries(order.map(k => [k, samplesUs[k].toSorted((a, b) => a - b)[trials >> 1]]))
  return { ...spec, medianUs, samplesUs }
}

console.log(JSON.stringify({
  node: process.version, arch: process.arch, warmup, trials, seed, replacements: 3,
  workloads: [
    { groups: 32, rows: 8, width: 1_000_000, moves: 24, pattern: 'jump' },
    { groups: 64, rows: 8, width: 32_768, moves: 256, pattern: 'jump' },
    { groups: 256, rows: 8, width: 4096, moves: 2048, pattern: 'local' },
    { groups: 128, rows: 4, width: 1_000_000, moves: 4096, pattern: 'local' },
    { groups: 8, rows: 512, width: 16_384, moves: 256, pattern: 'jump' }
  ].map(benchmark)
}, null, 2))
