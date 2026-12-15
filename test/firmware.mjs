import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { emitC } from '../dist/firmware.js'
import { compileScore } from '../dist/index.js'
import { compileIcm42688p } from '../dist/imu.js'

const run = (lo, hi, winner) => ({ lo, hi, winner })
const min = -2147483648, max = 2147483647

test('a missing schedule differs from a known interval with no eligible row', () => {
  assert.throws(() => emitC(null, 'plan'), TypeError)
  assert.throws(() => emitC([], 'plan'), TypeError)
  assert.match(emitC([run(0, 3, null)], 'plan'), /return -1;/)
  for (const schedule of [
    [run(2, 1, 0)], [run(0, 2, 0), run(2, 3, 1)], [run(0, 0, 0), run(2, 2, 1)],
    [run(min - 1, 0, 0)], [run(0, max + 1, 0)], [run(0.5, 1, 0)], [run(0, NaN, 0)],
    [run(0, 1, -1)], [run(0, 1, 0.1)], [run(0, 1, max + 1)], [run(0, 1, '7;')],
    [run(0, 1, undefined)]
  ]) assert.throws(() => emitC(schedule, 'plan'), RangeError)
})

test('function names cannot insert directives or use C and C++ keywords', () => {
  for (const name of ['', '_reserved', '9x', 'plan__x', 'pick()', 'x\n#define Y', 'while',
    'class', 'int32_t', 'INT32_MIN', 'and', 'main', { toString: () => 'x' }]) {
    assert.throws(() => emitC([run(0, 1, 2)], name), TypeError)
  }
})

function fixture() {
  // Sensor sleep modes. The earlier mode holds ties at 5 and 100 ms.
  const modes = [{ entry: 0, power: 1200 }, { entry: 5000, power: 200 }, { entry: 23000, power: 20 }]
  const energy = (m, ms) => m.entry + ms * m.power
  const plan = compileScore(energy, [modes], 1, { domain: [1, 1000] })
  const modesC = emitC(plan.intervals(0), 'sleep_mode')
  const points = Array.from({ length: 129 }, (_, i) => i - 64)
  const nearest = points.map(x => ({ entry: x * x, power: -2 * x }))
  const calibration = compileScore(energy, [nearest], 0, { domain: [-64, 64] })
  const fifo = compileIcm42688p({
    odrHz: 4000, spiHz: 8_000_000, overheadUs: 20, packetBytes: 16, domainUs: [0, 1000]
  })
  const header = [
    modesC,
    emitC(calibration.intervals(0), 'calibration_index'),
    emitC(fifo.intervals(), 'fifo_row'),
    emitC([run(-1, -1, 65535), run(0, 0, null), run(1, 1, 65535)], 'signed_tick'),
    emitC([run(min, min, 0), run(min + 1, max - 1, 1), run(max, max, max)], 'edges'),
    emitC([run(min, max, null)], 'unavailable')
  ].join('\n')
  const source = `#include "plan.h"
#include "plan.h"
#include "wrist.h"
#include <stdio.h>
int main(void) {
  if (sleep_mode(0) != -1 || sleep_mode(1001) != -1) return 1;
  if (signed_tick(-1) != 65535 || signed_tick(0) != -1 || signed_tick(1) != 65535) return 2;
  if (edges(INT32_MIN) != 0 || edges(INT32_MAX) != INT32_MAX || edges(0) != 1) return 3;
  if (edges(INT32_MIN + 1) != 1 || edges(INT32_MAX - 1) != 1 || unavailable(0) != -1) return 4;
  if (wrist_frames(-1) != -1 || wrist_frames(1001) != -1) return 5;
  for (int ms = 1; ms <= 1000; ms++) printf("%ld\\n", (long)sleep_mode(ms));
  for (int x = -64; x <= 64; x++) printf("%ld\\n", (long)calibration_index(x));
  for (int us = 0; us <= 1000; us++)
    printf("%ld %ld\\n", (long)fifo_row(us), (long)wrist_frames(us));
  return 0;
}\n`
  const expected = []
  for (let ms = 1; ms <= 1000; ms++) {
    let best = 0
    for (let i = 1; i < modes.length; i++) {
      if (energy(modes[i], ms) < energy(modes[best], ms)) best = i
    }
    expected.push(best)
  }
  for (const x of points) expected.push(x + 64)
  // Each frame takes 16 µs on the wire after a one-byte command and 20 µs setup.
  // At 4 kHz, the fifth frame alone would take the whole 1,000 µs age budget.
  for (let us = 0; us <= 1000; us++) {
    let frames = -1
    for (let n = 1; n <= 4; n++) if ((n - 1) * 250 + 21 + 16 * n <= us) frames = n
    // The CLI emits a count. The unmodified adapter schedule emits a row index.
    expected.push(frames < 0 ? -1 : frames - 1, frames)
  }
  return { header, source, expected }
}

for (const [compiler, standard, file] of [['cc', 'c99', 'test.c'], ['c++', 'c++11', 'test.cpp']]) {
  test('generated ' + standard + ' agrees with the direct loop and handles int32_t edges', t => {
    const { header, source, expected } = fixture()
    const cwd = mkdtempSync(join(tmpdir(), 'twigjs-'))
    t.after(() => rmSync(cwd, { recursive: true, force: true }))
    const cli = spawnSync(process.execPath, ['examples/firmware-header.mjs', '--header'], {
      cwd: new URL('../', import.meta.url), encoding: 'utf8'
    })
    assert.equal(cli.status, 0, cli.stderr)
    writeFileSync(join(cwd, 'wrist.h'), cli.stdout)
    writeFileSync(join(cwd, 'plan.h'), header)
    writeFileSync(join(cwd, file), source)
    const build = spawnSync(compiler, ['-std=' + standard, '-Os', '-pedantic-errors',
      '-Wall', '-Wextra', '-Werror', file, '-o', 'check'], { cwd, encoding: 'utf8' })
    if (build.error?.code === 'ENOENT') return t.skip(compiler + ' is unavailable')
    assert.equal(build.status, 0, build.stderr)
    const result = spawnSync(join(cwd, 'check'), [], { cwd, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.stdout.trim().split(/\s+/).map(Number), expected)
  })
}

test('Clang can build a freestanding Cortex-M0+ object', t => {
  const targets = spawnSync('clang', ['--print-targets'], { encoding: 'utf8' })
  if (targets.error?.code === 'ENOENT') return t.skip('Clang is unavailable')
  assert.equal(targets.status, 0, targets.stderr)
  if (!/^\s*thumb\s+-/m.test(targets.stdout)) return t.skip('Clang lacks the Thumb target')
  const cwd = mkdtempSync(join(tmpdir(), 'twigjs-arm-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  writeFileSync(join(cwd, 'plan.h'), fixture().header)
  writeFileSync(join(cwd, 'axis.c'), `#include "plan.h"
int32_t choose_mode(int32_t ms) { return sleep_mode(ms); }
int32_t calibrate(int32_t x) { return calibration_index(x); }
int32_t frame_count(int32_t us) { return fifo_row(us) + 1; }
`)
  const build = spawnSync('clang', ['--target=arm-none-eabi', '-mcpu=cortex-m0plus', '-mthumb',
    '-Os', '-ffreestanding', '-std=c99', '-c', 'axis.c', '-o', 'axis.o'], { cwd, encoding: 'utf8' })
  assert.equal(build.status, 0, build.stderr)
  const object = readFileSync(join(cwd, 'axis.o'))
  assert.equal(object.toString('ascii', 0, 4), '\x7fELF')
  assert.equal(object.readUInt16LE(18), 40) // ELF e_machine = EM_ARM
})
