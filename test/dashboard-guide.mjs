import test from 'node:test'
import assert from 'node:assert/strict'
import { runGuide } from './support/run-guide.mjs'

test('the dashboard guide picks the smaller applicable body for both encodings', () => {
  const output = runGuide('docs/dashboard.md', `
    const edits = []
    const stock = { ...initial }
    for (let n = 1; n <= bins.length; n++) {
      const bin = bins[n - 1]
      stock[bin] = 200 + n
      edits.push({ bin, qty: stock[bin] })
      const snapshotBytes = Buffer.byteLength(JSON.stringify({ rev: 42, stock }))
      assert.equal(snapshotBytes, 920)
      for (const format of ['object', 'pair']) {
        const encoded = JSON.stringify(patch(format, edits))
        const delta = JSON.parse(encoded)
        assert.equal(delta.base, 41)
        assert.equal(delta.rev, 42)
        const restored = { ...initial }
        for (const item of delta.changes) {
          const [key, value] = format === 'pair' ? item : [item.bin, item.qty]
          restored[key] = value
        }
        assert.deepEqual(restored, stock)
        const deltaBytes = Buffer.byteLength(encoded)
        const group = format === 'object' ? 0 : 1
        assert.equal(deltaBytes, size(groups[group][1], n))
        const expected = deltaBytes < snapshotBytes ? 'patch' : 'snapshot'
        assert.equal(chooseUpdate(41, format, n), expected)
        assert.equal(chooseUpdate(40, format, n), 'snapshot')
        assert.equal(chooseUpdate(42, format, n), 'skip')
      }
    }
  `)
  assert.deepEqual(output, [
    [{ winner: 1, lo: 1, hi: 36 }, { winner: 0, lo: 37, hi: 90 }],
    [{ winner: 1, lo: 1, hi: 73 }, { winner: 0, lo: 74, hi: 90 }],
    'snapshot', 'snapshot', 'patch', 'skip'
  ])
})
