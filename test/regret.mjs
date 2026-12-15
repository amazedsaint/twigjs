import assert from 'node:assert/strict'
import test from 'node:test'
import { compileRegret, verifyRegret } from '@twigjs/decision'

// Price every action independently in each scenario using exact integers.
// Keep the whole regret matrix so any attaining witness can be checked.
function direct(rows, x) {
  const firstMin = a => a.indexOf(a.reduce((m, v) => v < m ? v : m))
  const costs = rows[0].losses.map((_, s) => rows.map(({ losses, slope }) =>
    BigInt(losses[s]) + BigInt(Array.isArray(slope) ? slope[s] : slope) * BigInt(x)))
  const oracles = costs.map(firstMin)
  const gaps = rows.map((_, i) => costs.map((c, s) => c[i] - c[oracles[s]]))
  const worst = gaps.map(g => g.reduce((m, v) => v > m ? v : m))
  const winner = firstMin(worst)
  return { winner, regret: Number(worst[winner]), gaps: gaps[winner], oracles }
}

function check(plan, rows, [lo, hi]) {
  const ranges = []
  for (let x = lo; x <= hi; x++) {
    const expected = direct(rows, x)
    const { winner, regret, scenario, oracle } = plan.explain(x)
    assert.equal(plan.winner(x), expected.winner)
    assert.equal(winner, expected.winner)
    assert.equal(regret, expected.regret)
    assert.equal(expected.gaps[scenario], BigInt(regret))
    assert.equal(oracle, expected.oracles[scenario])
    if (ranges.at(-1)?.winner === winner) ranges.at(-1).hi = x
    else ranges.push({ lo: x, hi: x, winner })
  }
  assert.deepEqual(plan.intervals(), ranges)
  assert.equal(verifyRegret(rows, [lo, hi], plan.certificate()), true)
  for (const band of ranges) {
    for (let x = band.lo; x <= band.hi; x++) {
      const { lo, hi, winner } = plan.explain(x)
      assert.deepEqual({ lo, hi, winner }, band)
    }
  }
}

test('the best action can leave and return as fees rise', () => {
  const rows = [
    { name: 'Hold', losses: [0, 0], slope: 0 },
    { name: 'Reduce', losses: [-10, 3], slope: 1 },
    { name: 'Exit', losses: [20, -8], slope: 3 }
  ]
  const plan = compileRegret(rows, [0, 15])
  assert.deepEqual(plan.intervals(), [
    { lo: 0, hi: 1, winner: 0 }, { lo: 2, hi: 3, winner: 1 }, { lo: 4, hi: 15, winner: 0 }
  ])
  check(plan, rows, [0, 15])
})

test('one winning interval can have different worst scenarios inside it', () => {
  const rows = [
    { name: 'Hold', losses: [0, 0], slope: 0 },
    { name: 'Hedge', losses: [0, 0], slope: [1, -1] }
  ]
  const plan = compileRegret(rows, [-5, 5])
  assert.deepEqual(plan.intervals(), [{ lo: -5, hi: 5, winner: 0 }])
  assert.equal(plan.explain(-1).scenario, 0)
  assert.equal(plan.explain(1).scenario, 1)
  const proof = plan.certificate()
  assert.ok(proof.length > 1)
  // The winner at both ends agrees, but the left witnesses fail on the right.
  assert.equal(verifyRegret(rows, [-5, 5], [{ ...proof[0], hi: 5 }]), false)
  check(plan, rows, [-5, 5])
})

test('verification rejects missing spans, false winners and bad witnesses', () => {
  const rows = [
    { name: 'Fixed', losses: [1], slope: 0 },
    { name: 'Floating', losses: [0], slope: 1 }
  ]
  const domain = [0, 3]
  const plan = compileRegret(rows, domain)
  const proof = plan.certificate()
  for (const bad of [null, [], [null], proof.slice(1), proof.slice(0, -1), proof.toReversed()]) {
    assert.equal(verifyRegret(rows, domain, bad), false)
  }
  const attacks = [
    p => { p[0].winner = 0 },
    p => { p[1].lo = p[0].hi },
    p => { p[0].hi = 0.5 },
    p => { p.at(-1).hi = 4 },
    p => { p[0].witnesses.pop() },
    p => { p[0].witnesses[0] = null },
    p => { p[0].witnesses[0].scenario = 1 },
    p => { p[0].witnesses[1].oracle = -1 },
    p => { p[0].witnesses[0].oracle = 0 } // In bounds, but fails on the losing row.
  ]
  for (const tamper of attacks) {
    const copy = plan.certificate()
    tamper(copy)
    assert.equal(verifyRegret(rows, domain, copy), false)
    assert.deepEqual(plan.certificate(), proof)
  }
})

test('random books match exhaustive pricing before and after common affine shifts', () => {
  let seed = 42
  function pick(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor(n * seed / 2 ** 32)
  }
  for (let trial = 0; trial < 120; trial++) {
    const domain = [0 - pick(17), pick(17)]
    const scenarios = 1 + pick(8)
    const vector = fn => Array.from({ length: scenarios }, fn)
    const rows = Array.from({ length: 1 + pick(7) }, (_, i) => ({
      name: String(i), losses: vector(() => pick(27) - 13),
      slope: trial % 3 === 0 || (trial % 3 === 1 && i % 2 === 0)
        ? pick(9) - 4 : vector(() => pick(9) - 4)
    }))
    const plan = compileRegret(rows, domain)
    check(plan, rows, domain)
    const original = plan.intervals()
    const shifted = rows.map(({ name, losses, slope }) => ({
      name, losses: losses.map((v, s) => v + (s - 4) * 2 ** 42),
      slope: vector((_, s) => (Array.isArray(slope) ? slope[s] : slope) + (s - 3) * 100)
    }))
    plan.replace(shifted)
    assert.deepEqual(plan.intervals(), original)
    check(plan, shifted, domain)
  }
})

test('a one-point tie survives across the full signed 32-bit domain', () => {
  const lo = -(2 ** 31), hi = 2 ** 31 - 1, tie = 2_000_000_000, k = 131071
  const rows = [
    { name: 'Flat', losses: [0], slope: 0 },
    { name: 'Rising', losses: [-k * tie], slope: k },
    { name: 'Falling', losses: [k * tie], slope: -k }
  ]
  const plan = compileRegret(rows, [lo, hi])
  assert.deepEqual(plan.intervals(), [
    { lo, hi: tie - 1, winner: 1 }, { lo: tie, hi: tie, winner: 0 },
    { lo: tie + 1, hi, winner: 2 }
  ])
  for (const x of [lo, -1, 0, tie - 1, tie, tie + 1, hi]) {
    assert.equal(plan.winner(x), direct(rows, x).winner)
  }
  assert.equal(plan.explain(tie).oracle, 0)
  assert.equal(verifyRegret(rows, [lo, hi], plan.certificate()), true)
})

test('invalid inputs and failed edits leave the last valid book intact', () => {
  const a = { name: 'A', losses: [0, 0], slope: 0 }
  const b = { name: 'B', losses: [2, -2], slope: 1 }
  const domain = [-4, 5]
  const plan = compileRegret([a, b], domain)
  const saved = plan.intervals()
  const copy = structuredClone(saved)
  assert.notEqual(plan.intervals()[0], saved[0])
  for (const x of [-5, 6, 0.5, NaN]) {
    assert.throws(() => plan.winner(x))
    assert.throws(() => plan.explain(x))
  }
  for (const bad of [[0, 2 ** 31], [0, -1], [0.5, 1]]) assert.throws(() => compileRegret([a], bad))
  for (const edit of [{ losses: [2] }, { slope: [1] }, { losses: [0, NaN] },
    { slope: 0.5 }, { slope: 2 ** 49 }, { losses: [2 ** 50, 1] }]) {
    assert.throws(() => plan.replace([b, { ...a, ...edit }]))
    check(plan, [a, b], domain)
  }
  plan.replace([b, a])
  check(plan, [b, a], domain)
  assert.deepEqual(saved, copy)
})
