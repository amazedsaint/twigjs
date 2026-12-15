// Replaying the profile manager is a separate measurement from the CUDA job.
// Time fitting every shape, one pass over the later frames, then re-fitting.
// The held-out measurements can influence the next run only.
import { readFileSync } from 'node:fs'
import { deepStrictEqual } from 'node:assert/strict'
import { compileGb10Depth } from '@twigjs/decision/hardware'

const paths = ['a725', 'x925', 'mapped', 'copy']
function read(name) {
  const csv = new URL('../examples/data/gb10-' + name + '.csv', import.meta.url)
  return readFileSync(csv, 'utf8').trim().split(/\r?\n/).slice(1).map(line => {
    const [, width, height, a725, x925, mapped, copy] = line.split(',').map(Number)
    return { width, height, a725, x925, mapped, copy, key: width + 'x' + height }
  })
}

const train = read('calibration'), later = read('holdout')
const groups = Object.entries(Object.groupBy(train, r => r.key))
const refresh = Object.groupBy(later, r => r.key)
function fit(frames) {
  const rank = Math.ceil(frames.length / 2) - 1
  const ns = paths.map(p => frames.map(f => f[p]).sort((a, b) => a - b)[rank])
  return paths[ns.indexOf(Math.min(...ns))]
}

function replay(sdk, out) {
  const profiles = new Map()
  for (const [shape, rows] of groups) profiles.set(shape, sdk ? compileGb10Depth(rows) : fit(rows))
  let i = 0
  for (const frame of later) {
    const profile = profiles.get(frame.key)
    out[i++] = sdk ? profile.plan().path : profile
  }
  for (const [shape] of groups) {
    if (sdk) {
      const profile = profiles.get(shape)
      profile.replace(refresh[shape])
      out[i++] = profile.plan().path
    } else out[i++] = fit(refresh[shape])
  }
}

const correct = [], out = []
replay(false, correct)
const sessionUs = { fixedMedianTable: [], twig: [] }
const warmup = 5, trials = 15, sessions = 8
for (let t = -warmup; t < trials; t++) {
  for (const sdk of t % 2 ? [true, false] : [false, true]) {
    const start = performance.now()
    for (let i = 0; i < sessions; i++) replay(sdk, out)
    const us = (performance.now() - start) * 1000 / sessions
    deepStrictEqual(out, correct)
    if (t >= 0) sessionUs[sdk ? 'twig' : 'fixedMedianTable'].push(us)
  }
}
function total(data, pick) {
  return data.reduce((sum, row, i) => sum + row[pick(i)], 0)
}
function allPaths(data) {
  return paths.reduce((sum, key) => sum + total(data, () => key), 0)
}
const medianUs = Object.fromEntries(Object.entries(sessionUs).map(([key, us]) =>
  [key, us.slice().sort((a, b) => a - b)[Math.floor(trials / 2)]]))
console.log(JSON.stringify({
  node: process.version, arch: process.arch, warmup, trials, sessions,
  shapes: groups.length, frames: later.length,
  kernelAndTransferNs: { allCalibration: allPaths(train), allRefresh: allPaths(later),
    selected: total(later, i => correct[i]), fixed: Object.fromEntries(paths.map(p => [p, total(later, () => p)])) },
  medianUs, sessionUs
}, null, 2))
