import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compileGb10Depth } from '@twigjs/decision/hardware'

const idle = { a725: 0, x925: 0, gpu: 0 }
const sample = { width: 64, height: 48, a725: 6, x925: 3, mapped: 2, copy: 5 }

function load(run) {
  const lines = readFileSync(new URL('../examples/data/gb10-' + run + '.csv', import.meta.url), 'utf8')
  return lines.trim().split(/\r?\n/).slice(1).map(line => {
    const [, width, height, a725, x925, mapped, copy] = line.split(',').map(Number)
    return { width, height, a725, x925, mapped, copy }
  })
}

test('1080p flips on a 38,016 ns GPU wait or a change in percentile', () => {
  for (const run of ['calibration', 'holdout']) {
    const rows = load(run)
    assert.equal(rows.length, 704)
    assert.equal(rows.reduce((n, r) => n + r.width * r.height, 0), 304586752)
    assert.equal(rows.filter(r => r.width === 1920).length, 64)
  }
  const frames = load('calibration').filter(r => r.width === 1920)
  const profile = compileGb10Depth(frames)
  assert.deepEqual(profile.plan(), { path: 'mapped', timeNs: 86305 })
  assert.deepEqual(profile.plan({ ...idle, gpu: 38015 }), { path: 'mapped', timeNs: 124320 })
  assert.deepEqual(profile.plan({ ...idle, gpu: 38016 }), { path: 'x925', timeNs: 124321 })
  const box = { a725: [0, 0], x925: [0, 0] }
  assert.equal(profile.stability(idle, { ...box, gpu: [0, 38015] }).stable, true)
  assert.deepEqual(profile.stability(idle, { ...box, gpu: [0, 38016] }), {
    stable: false, path: 'mapped', counterexample: { wait: { ...idle, gpu: 38016 }, path: 'x925' }
  })
  assert.deepEqual(compileGb10Depth(frames, 90).plan(), { path: 'x925', timeNs: 132288 })
  profile.replace(load('holdout').filter(r => r.width === 1920))
  assert.deepEqual(profile.plan(), { path: 'mapped', timeNs: 89072 })
})

function direct(row, q) {
  const times = [row.a725 + q.a725, row.x925 + q.x925, row.mapped + q.gpu, row.copy + q.gpu]
  const timeNs = Math.min(...times)
  return { path: ['a725', 'x925', 'mapped', 'copy'][times.indexOf(timeNs)], timeNs }
}

test('queue boxes agree with all the decisions inside them, including ties and edits', () => {
  const profile = compileGb10Depth([sample])
  for (const row of [sample, { ...sample, copy: 1 }, { ...sample, mapped: 3, copy: 3, a725: 3 }]) {
    profile.replace([row])
    for (let a = 0; a <= 4; a++) for (let x = 0; x <= 4; x++) for (let g = 0; g <= 4; g++) {
      const q = { a725: a, x925: x, gpu: g }
      const expected = direct(row, q)
      assert.deepEqual(profile.plan(q), expected)
      const box = { a725: [a, a+2], x925: [x, x+2], gpu: [g, g+2] }
      const { path, stable, counterexample } = profile.stability(q, box)
      assert.equal(path, expected.path)
      let same = true
      for (let i = a; i <= a+2; i++) for (let j = x; j <= x+2; j++) for (let k = g; k <= g+2; k++) {
        if (direct(row, { a725: i, x925: j, gpu: k }).path !== path) same = false
      }
      assert.equal(stable, same)
      if (same) assert.equal(counterexample, null)
      else {
        assert.notEqual(counterexample.path, path)
        assert.equal(direct(row, counterexample.wait).path, counterexample.path)
        for (const [key, [lo, hi]] of Object.entries(box)) {
          assert.ok(counterexample.wait[key] >= lo && counterexample.wait[key] <= hi)
        }
      }
    }
  }
})

test('a profile requires a single frame shape and positive timings', () => {
  assert.throws(() => compileGb10Depth([]), RangeError)
  for (const p of [0, 101, 33.5, NaN]) assert.throws(() => compileGb10Depth([sample], p), RangeError)
  const profile = compileGb10Depth([sample])
  for (const edit of [{ width: 0 }, { width: 48, height: 64 }, { mapped: 0 }, { x925: 0.2 },
    { a725: -1 }, { copy: 2 ** 48 + 1 }, { height: 40 }]) {
    assert.throws(() => profile.replace([{ ...sample, ...edit }]), RangeError)
    assert.deepEqual(profile.plan(), direct(sample, idle))
  }
  for (const gpu of [-1, 0.5, 1e9 + 1]) assert.throws(() => profile.plan({ ...idle, gpu }), RangeError)
})
