import test from 'node:test'
import assert from 'node:assert/strict'
import { compileIcm42688p } from '../dist/imu.js'

const wrist = { odrHz: 4000, spiHz: 8_000_000, overheadUs: 20, packetBytes: 16, domainUs: [0, 1000] }

test('ICM-42688-P FIFO reads include one command and the wait for the last frame', () => {
  const fifo = compileIcm42688p(wrist)
  assert.deepEqual(fifo.intervals(), [
    { lo: 0, hi: 36, winner: null, frames: null },
    { lo: 37, hi: 302, winner: 0, frames: 1 },
    { lo: 303, hi: 568, winner: 1, frames: 2 },
    { lo: 569, hi: 834, winner: 2, frames: 3 },
    { lo: 835, hi: 1000, winner: 3, frames: 4 }
  ])
  assert.equal(fifo.evaluations, 5 * 127)
  assert.equal(fifo.plan(36), null)
  assert.deepEqual(fifo.plan(840), { frames: 4, bytesOnWire: 65, serviceUs: 85, oldestUs: 835 })
  const hires = compileIcm42688p({ ...wrist, packetBytes: 20 })
  assert.equal(hires.plan(840).frames, 3)
  assert.equal(hires.plan(851).frames, 4)
  assert.equal(compileIcm42688p({ ...wrist, maxFrames: 2 }).plan(840).frames, 2)
})

test('fractional periods and SPI bytes are rounded only after adding the times', () => {
  const fast = compileIcm42688p({ ...wrist, odrHz: 32000, spiHz: 24_000_000, overheadUs: 0 })
  // 62.5 µs waiting + 49/3 µs clocking the burst fits in 79, not 78 µs.
  assert.equal(fast.plan(78).frames, 2)
  assert.deepEqual(fast.plan(79), { frames: 3, bytesOnWire: 49, serviceUs: 17, oldestUs: 79 })
})

test('sustained reads must finish within a batch period and leave room for arrivals', () => {
  const slow = compileIcm42688p({ ...wrist, overheadUs: 260 })
  assert.equal(slow.plan(542), null) // One frame by itself cannot keep up.
  assert.equal(slow.plan(543).frames, 2)
  const blocked = compileIcm42688p({ ...wrist, odrHz: 8000, spiHz: 1_000_000 })
  assert.deepEqual(blocked.intervals(), [{ lo: 0, hi: 1000, winner: null, frames: null }])

  const late = { ...wrist, odrHz: 1000, domainUs: [150_000, 150_000] }
  assert.equal(compileIcm42688p(late).plan(150_000).frames, 125)
  assert.equal(compileIcm42688p({ ...late, spiHz: 24_000_000 }).plan(150_000).frames, 127)
  // A 125-frame read takes 2,001 µs on the wire. At 3,000 µs,
  // count the third new arrival before freeing the original 125 packets.
  assert.equal(compileIcm42688p({ ...late, overheadUs: 998 }).plan(150_000).frames, 125)
  assert.equal(compileIcm42688p({ ...late, overheadUs: 999 }).plan(150_000).frames, 124)
  const hires = compileIcm42688p({ ...late, spiHz: 24_000_000, packetBytes: 20 })
  assert.equal(hires.plan(150_000).frames, 101)
})

// Replay packet arrivals and clock the command separately from each data byte.
// Common integer clock ticks keep both the sensor and SPI clocks exact.
function replay(cfg) {
  const { odrHz, spiHz, overheadUs, packetBytes, maxFrames } = cfg
  const ticksUs = BigInt(odrHz) * BigInt(spiHz)
  const period = ticksUs * 1_000_000n / BigInt(odrHz)
  const byte = ticksUs * 8_000_000n / BigInt(spiHz)
  const results = []
  let lastArrival = 0n
  for (let n = 1; n <= maxFrames && (n + 1) * packetBytes <= 2048; n++, lastArrival += period) {
    let finish = lastArrival + BigInt(overheadUs) * ticksUs + byte
    for (let i = 0; i < n * packetBytes; i++) finish += byte
    let queued = n, overflow = false
    for (let next = lastArrival + period; next <= finish; next += period) {
      queued++
      if ((queued + 1) * packetBytes > 2048 || queued > 2 * n) { overflow = true; break }
      if (queued === 2 * n && next < finish) { overflow = true; break }
    }
    if (!overflow) results.push({ frames: n, finish })
  }
  return budget => results.findLast(r => r.finish <= ticksUs * BigInt(budget))?.frames ?? null
}

test('burst schedule agrees with a replay across rates, payloads and clipped domains', () => {
  for (const odrHz of [25, 1000, 4000, 32000]) {
    for (const spiHz of [1_000_000, 3_700_001, 24_000_000]) {
      for (const packetBytes of [16, 20]) {
        const cfg = { odrHz, spiHz, packetBytes, overheadUs: 41, domainUs: [19, 4096], maxFrames: 127 }
        const fifo = compileIcm42688p(cfg), expected = replay(cfg)
        let budget = 19
        for (const { lo, hi, winner, frames } of fifo.intervals()) {
          assert.equal(lo, budget)
          assert.equal(winner, frames === null ? null : frames - 1)
          for (; budget <= hi; budget++) {
            assert.equal(expected(budget), frames)
            assert.equal(fifo.plan(budget)?.frames ?? null, frames)
          }
        }
        assert.equal(budget, 4097)
      }
    }
  }
})

test('invalid configs fail, and callers cannot mutate a compiled ICM schedule', () => {
  for (const overrides of [
    { spiHz: 0 }, { spiHz: 24_000_001 }, { spiHz: 12.1 }, { overheadUs: -1 }, { overheadUs: NaN },
    { odrHz: 1100 }, { packetBytes: 17 }, { maxFrames: 0 }, { maxFrames: 3.5 },
    { domainUs: [1, 0] }, { domainUs: [-1, 20] }, { domainUs: [0, 1.1] }, { domainUs: [0, 2 ** 31] }
  ]) assert.throws(() => compileIcm42688p({ ...wrist, ...overrides }), RangeError)
  const cfg = { ...wrist, domainUs: [0, 2 ** 31 - 1] }
  const fifo = compileIcm42688p(cfg)
  assert.ok(fifo.evaluations <= 127 * 128)
  cfg.domainUs[1] = 20
  fifo.intervals()[0].frames = 3
  fifo.plan(840).frames = 8
  assert.equal(fifo.plan(840).frames, 4)
  assert.equal(fifo.intervals()[0].frames, null)
  for (const us of [-1, 22.2, Infinity, 2 ** 31]) assert.throws(() => fifo.plan(us), RangeError)
})
