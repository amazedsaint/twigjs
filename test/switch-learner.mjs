import test from 'node:test'
import assert from 'node:assert/strict'
import { createSwitchLearner } from '@twigjs/decision/quant'

// Independent batch ledger. Complete each layer's history before training
// the next. Keep both terminal wealths, pricing a switch after each return.
function ledger(deltas, { fast, slow, lag, fee, depth }) {
  const n = deltas.length
  let left = { gains: deltas.map(BigInt), proposed: Array(n + 1).fill(1) }
  let right = { gains: Array(n).fill(0n), proposed: Array(n + 1).fill(0) }
  const all = []
  function run(p) {
    const scores = [0], proposed = [0]
    let a = 0n, b = 0n
    for (let t = 0; t < n; t++) {
      const x = a + left.gains[t], y = b + right.gains[t]
      a = x > y - p ? x : y - p
      b = y > x - p ? y : x - p
      scores.push(Number(a - b))
      proposed.push((a > b ? left : right).proposed[t+1])
    }
    // An action earns the return of the following interval after delay.
    // Only changes in executed holdings incur an actual transaction fee.
    const held = proposed.map((_, t) => t < lag ? 0 : proposed[t-lag])
    const gains = deltas.map((d, t) => {
      const gross = held[t] ? BigInt(d) : 0n
      return held[t] === (held[t-1] ?? 0) ? gross : gross - BigInt(fee)
    })
    return { scores, proposed, held, gains }
  }
  for (let k = 0; k < depth; k++) {
    const pair = [run(BigInt(fast)), run(BigInt(slow))]
    all.push(...pair)
    left = pair[0]
    right = pair[1]
  }
  return all
}

test('a reversal and an entry fee reach the third layer through actual holdings', () => {
  const learner = createSwitchLearner({ fast: 2, slow: 6, depth: 3, fee: 2, lag: 0 })
  learner.observe(-6)
  learner.observe(4)
  assert.deepEqual([...learner.choices()], [1, 0, 0, 0, 0, 0])
  // Fast entered, lost one tick and paid two. Slow sat out.
  learner.observe(-1)
  assert.deepEqual([...learner.scores()], [1, -3, -2, -3, 0, 0])
  learner.observe(3)
  // Second-layer slow ties, selecting the first layer's slow choice.
  assert.deepEqual([...learner.choices()], [1, 0, 1, 0, 0, 0])
  for (const d of [6, -3, 1, -1]) learner.observe(d)
  assert.deepEqual([...learner.scores()], [-1, 3, 0, 4, -1, 3])
  assert.deepEqual([...learner.choices()], [0, 1, 1, 0, 0, 1])
})

test('delayed proposals cannot use an intervening observation', () => {
  const opts = { fast: 1, slow: 4, depth: 4, fee: 2, lag: 2 }
  for (const future of [100, -100]) {
    const learner = createSwitchLearner(opts)
    learner.observe(10)
    learner.observe(future)
    assert.deepEqual([...learner.choices()], Array(8).fill(0))
    learner.observe(future)
    assert.deepEqual([...learner.choices()], Array(8).fill(1))
    learner.observe(0)
    assert.deepEqual([...learner.choices()], Array(8).fill(Number(future > 0)))
  }
})

test('every depth and lag matches independent BigInt accounts through repeated changes', () => {
  let seed = 33953
  const draw = n => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n
  for (let depth = 1; depth <= 8; depth++) for (let lag = 0; lag <= 16; lag++) {
    const opts = { fast: 1 + draw(5), slow: 6 + draw(9), fee: draw(9), depth, lag }
    const ds = Array.from({ length: 97 }, (_, i) => i % 7 ? draw(19) - 9 : 0)
    const learner = createSwitchLearner(opts)
    const reference = ledger(ds, opts)
    for (let t = 0; t <= ds.length; t++) {
      assert.deepEqual([...learner.choices()], reference.map(r => r.held[t]))
      assert.deepEqual([...learner.scores()], reference.map(r => r.scores[t]))
      if (t < ds.length) learner.observe(ds[t])
    }
    const agreement = Array(depth).fill(0)
    let updates = ds.filter(d => d !== 0).length
    for (let k = 0; k < depth; k++) {
      const a = reference[2*k], b = reference[2*k+1]
      for (let t = 0; t < ds.length; t++) {
        if (a.held[t] === b.held[t]) agreement[k]++
        else {
          // The first unequal child gains give both accounts the same
          // score sign. A split needs a second tick, then execution lag.
          assert.ok(t >= (k+1) * (lag+2))
          if (k) assert.notEqual(reference[2*k-2].held[t], reference[2*k-1].held[t])
        }
        if (k+1 < depth && a.gains[t] !== b.gains[t]) updates++
      }
    }
    learner.stats().agreement.fill(777)
    const actual = learner.stats()
    assert.equal(actual.observations, ds.length)
    assert.equal(actual.updates, updates)
    assert.deepEqual(actual.agreement, agreement)
  }
})

test('large cumulative account balances still preserve single-tick decisions', () => {
  const cap = 2 ** 48
  const ds = [...Array(128).fill(cap), -cap, 1, -2, 1, cap, -cap, -1, cap, -1]
  const opts = { fast: 2, slow: cap, fee: cap - 1, lag: 1, depth: 8 }
  const learner = createSwitchLearner(opts)
  const reference = ledger(ds, opts)
  for (let t = 0; t < ds.length; t++) {
    learner.observe(ds[t])
    assert.deepEqual(learner.scores(), reference.map(r => r.scores[t+1]))
    assert.deepEqual(learner.choices(), reference.map(r => r.held[t+1]))
  }
})

test('agreement propagates immediately, but an earlier disagreement can still cost a fee', () => {
  const opts = { fast: 2, slow: 6, depth: 8, fee: 2, lag: 0 }
  const learner = createSwitchLearner(opts)
  learner.scores().fill(33)
  learner.choices().fill(1)
  let prior = Array(16).fill(0)
  let delayedFee = false
  for (const d of [-6, 4, -1, 3, 6, -3, 1, -1, 6, -6, 0, 3, 1, -5]) {
    const held = [...learner.choices()], before = [...learner.scores()]
    learner.observe(d)
    const after = learner.scores()
    for (let i = 0; i < held.length - 2; i += 2) {
      if (held[i] !== held[i+1]) continue
      assert.ok(held.slice(i+2).every(a => a === held[i]))
      if (prior[i] === prior[i+1]) {
        assert.equal(after[i+2], before[i+2])
        assert.equal(after[i+3], before[i+3])
      } else if (after[i+2] !== before[i+2] || after[i+3] !== before[i+3]) delayedFee = true
    }
    prior = held
  }
  assert.equal(delayedFee, true)
})
