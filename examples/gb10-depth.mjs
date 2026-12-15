// Replay the two GB10 runs. The first chooses a path for each resolution.
// Only after making that choice do we look at the second set of frames.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { compileRegret, verifyRegret } from '@twigjs/decision'
import { compileGb10Depth } from '@twigjs/decision/hardware'

const paths = ['a725', 'x925', 'mapped', 'copy']
function readRun(name) {
  const file = new URL('./data/gb10-' + name + '.csv', import.meta.url)
  const [header, ...lines] = readFileSync(file, 'utf8').trim().split(/\r?\n/)
  assert.equal(header, 'round,width,height,a725,x925,mapped,copy')
  const groups = new Map()
  for (const line of lines) {
    const [round, width, height, a725, x925, mapped, copy] = line.split(',').map(Number)
    const key = width + 'x' + height
    if (!groups.has(key)) groups.set(key, [])
    const group = groups.get(key)
    assert.equal(round, group.length)
    group.push({ width, height, a725, x925, mapped, copy })
  }
  return groups
}

// Sort one column at a time and compare the four rank values directly.
function fastest(rows, p) {
  const rank = Math.ceil(p * rows.length / 100)
  const timings = paths.map(path => ({
    path, timeNs: rows.map(row => row[path]).sort((a, b) => a - b)[rank - 1]
  }))
  return timings.sort((a, b) => a.timeNs - b.timeNs)[0]
}

const calibration = readRun('calibration')
const heldOut = readRun('holdout')
assert.deepEqual(new Set(calibration.keys()), new Set(heldOut.keys()))

for (const p of [50, 90]) {
  let matches = 0, frames = 0, fastestFrames = 0, x925Frames = 0
  for (const [shape, samples] of calibration) {
    const profile = compileGb10Depth(samples, p)
    const pick = profile.plan()
    assert.deepEqual(pick, fastest(samples, p))

    const later = heldOut.get(shape)
    const best = fastest(later, p)
    if (pick.path === best.path) matches++
    else console.log(shape, 'changed from', pick.path, 'to', best.path)
    if (shape === '1920x1080') {
      console.log('1080p at p' + p, pick.path, pick.timeNs, 'ns in calibration')
    }
    for (const row of later) {
      const shortest = Math.min(...paths.map(path => row[path]))
      if (row[pick.path] === shortest) fastestFrames++
      if (row.x925 === shortest) x925Frames++
      frames++
    }
    profile.replace(later)
    assert.deepEqual(profile.plan(), best)
  }
  console.log('p' + p, matches + '/' + calibration.size, 'resolutions kept the same winner')
  console.log('Fastest on', fastestFrames + '/' + frames, 'individual frames. Always X925:', x925Frames)
}

// Retrospective question, separate from the holdout above. How long would
// you queue at 1080p if either run's median timings could recur?
const rows = paths.map(name => ({
  name, slope: Number(name === 'mapped' || name === 'copy'),
  losses: [calibration, heldOut].map(run => {
    const ns = run.get('1920x1080').map(s => s[name]).sort((a, b) => a - b)
    return ns[Math.ceil(ns.length / 2) - 1]
  })
}))
const route = compileRegret(rows, [0, 100000])
assert.ok(verifyRegret(rows, [0, 100000], route.certificate()))
for (const { lo, hi, winner } of route.intervals()) {
  console.log('1080p across both profiles:', lo, 'through', hi, 'ns queued →', paths[winner])
}
