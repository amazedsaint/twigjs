import assert from 'node:assert/strict'
import test from 'node:test'
import { runGuide } from './support/run-guide.mjs'
import { compileMcp2518Fd } from '../dist/can.js'

const bytes = [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 16, 20, 24, 32, 48, 64]
const sample = {
  payloadBytes: 64, maxReadings: 12, deadlineUs: 480,
  frameUsByDlc: bytes.map(b => 65 + 4 * b + (b > 16 ? 3 : 0)),
  layouts: [
    { name: 'raw', headerBytes: 6, readingBytes: 8 },
    { name: 'packed', headerBytes: 6, readingBytes: 6, packUsPerReading: 5 }
  ]
}

// A bit represents a cut between two readings. Scanning masks in ascending
// order favors a later first cut on a tie, if the first cut is the high bit.
function enumerate(cfg, n) {
  let best = null
  for (const layout of cfg.layouts) {
    splits: for (let mask = 0; mask < 2 ** (n - 1); mask++) {
      let cost = BigInt(n) * BigInt(layout.packUsPerReading ?? 0)
      const frames = []
      let readings = 0
      for (let i = 1; i <= n; i++) {
        readings++
        if (i !== n && !(mask & 1 << (n - 1 - i))) continue
        const used = layout.headerBytes + readings * layout.readingBytes
        let dlc = -1
        for (const [code, size] of bytes.entries()) {
          if (size < used || size > cfg.payloadBytes) continue
          if (dlc < 0 || cfg.frameUsByDlc[code] < cfg.frameUsByDlc[dlc]) dlc = code
        }
        if (dlc < 0) continue splits
        const payloadBytes = bytes[dlc]
        frames.push({ readings, dlc, payloadBytes, paddingBytes: payloadBytes - used })
        cost += BigInt(cfg.frameUsByDlc[dlc])
        if (cost > BigInt(cfg.deadlineUs)) continue splits
        readings = 0
      }
      if (best === null || cost < best.elapsedUs) best = { layout: layout.name, elapsedUs: Number(cost), frames }
    }
  }
  return best
}

test('MCP2518FD plans beat filling the largest frame first', () => {
  const bus = compileMcp2518Fd(sample)
  assert.deepEqual(bus.plan(10), {
    layout: 'packed', elapsedUs: 474,
    frames: [
      { readings: 7, dlc: 14, payloadBytes: 48, paddingBytes: 0 },
      { readings: 3, dlc: 12, payloadBytes: 24, paddingBytes: 0 }
    ]
  })
  assert.equal(bus.plan(5).frames[0].paddingBytes, 2)
  assert.deepEqual(bus.intervals(), [
    { lo: 1, hi: 4, winner: 1 }, { lo: 5, hi: 5, winner: 0 },
    { lo: 6, hi: 10, winner: 1 }, { lo: 11, hi: 12, winner: null }
  ])
  assert.equal(bus.evaluations, 24)
  for (let n = 1; n <= 12; n++) assert.deepEqual(bus.plan(n), enumerate(sample, n))
})

test('plans match all cuts across all eight FIFO capacities, including cost ties and padding', () => {
  for (const payloadBytes of bytes.slice(8)) for (const stride of [1, 2, 5, 8, 12, 20]) {
    const cfg = {
      payloadBytes, maxReadings: 9, deadlineUs: 125,
      frameUsByDlc: bytes.map((_, d) => 20 + ((d + stride) * 11 % 7) * 3),
      layouts: [
        { name: 'a', headerBytes: 4, readingBytes: stride },
        { name: 'b', headerBytes: 1, readingBytes: stride + 2, packUsPerReading: 1 }
      ]
    }
    const bus = compileMcp2518Fd(cfg)
    for (let n = 1; n <= 9; n++) {
      const expected = enumerate(cfg, n)
      assert.deepEqual(bus.plan(n), expected)
      const band = bus.intervals().find(b => b.lo <= n && n <= b.hi)
      assert.equal(band.winner, expected && cfg.layouts.findIndex(l => l.name === expected.layout))
    }
  }
})

test('a longer payload can win, with the shortest preferred on a tie', () => {
  const cfg = { ...sample, frameUsByDlc: [...sample.frameUsByDlc] }
  cfg.frameUsByDlc[11] = cfg.frameUsByDlc[12] = 90
  const one = compileMcp2518Fd(cfg).plan(1)
  assert.deepEqual(one, {
    layout: 'raw', elapsedUs: 90, frames: [{ readings: 1, dlc: 11, payloadBytes: 20, paddingBytes: 6 }]
  })
  assert.deepEqual(one, enumerate(cfg, 1))
})

test('costs are exact through the deadline, outputs and original inputs cannot mutate a plan', () => {
  const max = Number.MAX_SAFE_INTEGER
  const cfg = { ...structuredClone(sample), payloadBytes: 16, deadlineUs: max, frameUsByDlc: bytes.map(() => max) }
  const bus = compileMcp2518Fd(cfg)
  const expected = enumerate(cfg, 1)
  cfg.frameUsByDlc.fill(1)
  cfg.layouts[0].name = 'edited'
  bus.plan(1).frames[0].readings = 9
  assert.equal(bus.plan(1).elapsedUs, max)
  assert.deepEqual(bus.plan(1), expected)
  assert.equal(bus.plan(2), null)
  assert.equal(compileMcp2518Fd({ ...sample, deadlineUs: 474 }).plan(10).elapsedUs, 474)
  assert.equal(compileMcp2518Fd({ ...sample, deadlineUs: 473 }).plan(10), null)
})

test('invalid costs, dimensions and reading counts are rejected', () => {
  for (const bad of [
    { payloadBytes: 10 }, { maxReadings: 0 }, { maxReadings: 15001 }, { layouts: [] },
    { layouts: [sample.layouts[0], sample.layouts[0]] },
    { frameUsByDlc: bytes.slice(1) }, { frameUsByDlc: bytes }, { deadlineUs: -1 },
    { frameUsByDlc: Array(16).fill(NaN) }, { frameUsByDlc: Array(16).fill(1.5) }
  ]) assert.throws(() => compileMcp2518Fd({ ...sample, ...bad }), RangeError)
  for (const bad of [{ readingBytes: 0 }, { packUsPerReading: -1 }, { headerBytes: 0.1 }]) {
    assert.throws(() => compileMcp2518Fd({ ...sample, layouts: [{ ...sample.layouts[0], ...bad }] }), RangeError)
  }
  const bus = compileMcp2518Fd(sample)
  for (const n of [0, 13, 1.5, NaN]) assert.throws(() => bus.plan(n), RangeError)
})

test('the CAN FD guide uses the public hardware adapter and the stated deadlines', () => {
  assert.deepEqual(runGuide('docs/can.md', `
    assert.equal(bus.plan(5).elapsedUs, 260)
    assert.equal(bus.plan(5).layout, 'raw')
    assert.equal(bus.plan(5).frames[0].payloadBytes, 48)
    assert.deepEqual(batch.frames.map(f => f.payloadBytes), [48, 24])
  `), [['packed', 474], [7, 3], null])
})
