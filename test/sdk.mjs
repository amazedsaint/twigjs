// Independent oracle tests. The oracle never uses the optimizer's coefficients,
// crossing points, event lists or page layout.
import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, compileScore } from '../dist/index.js'

const strategies = ['direct', 'events', 'pages', 'auto']
const bid = (fixed, units) => ({fixed, units})
const score = (r, x) => r.fixed + r.units * x

function cheapest(rows, rate) {
  let best = 0
  for (let i = 1; i < rows.length; ++i) {
    if (rows[i].fixed + rows[i].units * rate < rows[best].fixed + rows[best].units * rate) best = i
  }
  return best
}
function highest(rows, rate) {
  const f = r => r.fixed + rate * r.units
  let best = 0
  for (let i = 1; i < rows.length; i++) {
    if (f(rows[i]) > f(rows[best])) best = i
  }
  return best
}
function oracle(rows, x, kind = 'min', evaluate = score) {
  const numbers = rows.map(row => evaluate(row, x))
  const extreme = kind === 'min' ? Math.min(...numbers) : Math.max(...numbers)
  return numbers.indexOf(extreme)
}

function randomSource(seed) {
  let state = seed >>> 0
  return function random(n) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor(state * n / 4294967296)
  }
}
function smallGroup(random) {
  return Array.from({length: 1 + random(10)}, () => bid(random(801) - 400, random(31) - 15))
}

test('strict inequalities preserve first-index ties, even at singleton winning points', () => {
  const groups = [
    [bid(0, 0), bid(-42, 1), bid(42, -1)], // index zero wins only at 42
    [bid(4, -1), bid(4, -1), bid(4, -1)],
    [bid(0, 0), bid(0, -1)],
    [bid(4096, -1), bid(0, 0)],
    [bid(7, 3)],
    [bid(-4, 1), bid(12, -2), bid(8, -1), bid(0, 0)]
  ]
  for (const strategy of strategies) {
    const q = compile(cheapest, groups, 42, {strategy})
    if (strategy !== 'direct') {
      assert.equal(q.stats().recognized, true)
      const {winner, lo, hi} = q.explain(0)
      assert.deepEqual([winner, lo, hi], [0, 42, 42])
    }
    for (const x of [42, 41, 43, 0, 1, 4096, 4095, 0, 4096, 41, 42, 42]) {
      q.setRate(x)
      groups.forEach((rows, i) => assert.equal(q.winner(i), oracle(rows, x)))
    }
  }
})

test('explained bounds equal maximal contiguous winner intervals by enumeration', () => {
  const random = randomSource(591)
  const domain = [17, 79]
  const [a, b] = domain
  const groups = Array.from({length: 35}, () => smallGroup(random))
  for (const [kind, fn] of [['min', cheapest], ['max', highest]]) {
    const answers = groups.map(rows => Array.from(
      {length:b - a + 1}, (_, i) => oracle(rows, a + i, kind)))
    for (const strategy of ['events', 'pages', 'auto']) {
      const q = compile(fn, groups, 44, {strategy, domain})
      assert.equal(q.stats().recognized, true)
      for (let x = a; x <= b; x++) {
        q.setRate(x)
        answers.forEach((result, i) => {
          const expected = result[x - a]
          let left = x, right = x
          while (left > a && result[left - a - 1] === expected) left--
          while (right < b && result[right - a + 1] === expected) right++
          const {winner, lo, hi} = q.explain(i)
          assert.equal(q.winner(i), expected)
          assert.deepEqual([winner, lo, hi], [expected, left, right])
        })
      }
    }
  }
})

for (const [kind, fn] of [['min', cheapest], ['max', highest]]) {
  test(kind + ' random updates plus repeated replacements across group boundaries', () => {
    const random = randomSource(0x412031)
    const groups = Array.from({length: 271}, () => smallGroup(random))
    // Pass a shallow copy to each engine to avoid shared outer-array mutations.
    const jobs = strategies.map(strategy => compile(fn, groups.slice(), 0, {strategy}))
    let x = 0
    for (let t = 0; t < 360; t++) {
      // Smooth motion, large jumps, and oscillation around old crossings.
      if (t % 90 < 30) x = Math.min(4096, x + 1)
      else if (t % 90 < 60) x = random(4097)
      else x = t % 2 ? 0 : 4096
      for (const q of jobs) q.setRate(x)
      for (let j = 0; j < t % 8; j++) {
        const i = j < 2 ? t % groups.length : random(groups.length)
        const rows = smallGroup(random)
        groups[i] = rows
        const value = oracle(rows, x, kind)
        for (const q of jobs) {
          q.replace(i, rows)
          assert.equal(q.winner(i), value)
        }
      }
      groups.forEach((rows, i) => {
        const value = oracle(rows, x, kind)
        jobs.forEach(q => assert.equal(q.winner(i), value))
      })
    }
  })
}

test('compileScore lowers affine arithmetic including row products and constants', () => {
  const f = (r, x) => {
    const intercept = r.fixed * r.units - 7
    const slope = 3 - r.units
    return intercept - slope * (x + 15)
  }
  const groups = [[bid(4, 3), bid(0, 1), bid(10, 0)], [bid(-407, 2), bid(-40, -1)]]
  for (const kind of ['min', 'max']) {
    const q = compileScore(f, groups, 0, {kind})
    assert.equal(q.stats().recognized, true)
    for (let x = 0; x <= 4096; ++x) {
      q.setRate(x)
      groups.forEach((rows, i) => assert.equal(q.winner(i), oracle(rows, x, kind, f)))
    }
  }
})

test('non-affine score and alternate tie rules execute the original function', () => {
  const nonlinear = (r, x) => r.fixed + r.units * x * x
  const last = (rows, x) => {
    let best = 0
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].fixed + rows[i].units*x <= rows[best].fixed + rows[best].units*x) best = i
    }
    return best
  }
  const groups = [[bid(4, 0), bid(0, 1), bid(0, 1)], [bid(37, -2), bid(0, 0)]]
  for (const strategy of strategies) {
    const tq = compile(last, groups, 4, {strategy})
    const nq = compileScore(nonlinear, groups, 0, {strategy, kind: 'min'})
    for (const q of [tq, nq]) {
      assert.equal(q.stats().recognized, false)
      const {lo, hi} = q.explain(0)
      assert.deepEqual([lo, hi], [null, null])
    }
    for (const x of [2, 4, 0, 1, 4, 5, 8, 4096]) {
      tq.setRate(x)
      nq.setRate(x)
      groups.forEach((rows, i) => {
        assert.equal(tq.winner(i), last(rows, x))
        assert.equal(nq.winner(i), oracle(rows, x, 'min', nonlinear))
      })
    }
  }
})

test('unsafe inputs on replacement preserve native comparisons and do not poison neighbors', () => {
  const groups = [[bid(0, 3), bid(10, 1)], [bid(-78, 3), bid(0, 1)]]
  const edits = [
    [bid(1.75, -0.25), bid(-2.5, 0.125)],
    [bid(2 ** 53, 3), bid(2 ** 53 + 2, 0)],
    [bid(Number.MAX_SAFE_INTEGER, 1), bid(Number.MAX_SAFE_INTEGER, 0)],
    [bid(0, 0)],
    [bid(465, 2), bid(9, 14), bid(-38, 5), bid(3, 4)]
  ]
  for (const strategy of strategies) {
    const q = compile(cheapest, groups.slice(), 1, {strategy})
    for (const rows of edits) {
      q.replace(0, rows)
      for (const x of [0, 4096, 37, 12, 1, 39, 40, 0]) {
        q.setRate(x)
        assert.equal(q.winner(0), cheapest(rows, x))
        assert.equal(q.winner(1), cheapest(groups[1], x))
      }
    }
  }
})

test('unsafe intermediates invalidate exact rewrites even when final numbers are small', () => {
  // Every field is a small enough integer. At rate 1 both native scores
  // are 0 because 2^53+1 rounds to 2^53. Simplifying to r.units*x instead
  // picks index 1 and loses the tie.
  const f = (r, x) => (r.fixed * 256 + r.units * x) - r.fixed * 256
  const groups = [[bid(2 ** 45, 1), bid(0, 0)]]
  assert.equal(f(groups[0][0], 1), 0)
  for (const strategy of strategies) {
    const q = compileScore(f, groups, 1, {strategy, kind: 'min'})
    for (const x of [1, 0, 2, 3, 1, 4096]) {
      q.setRate(x)
      assert.equal(q.winner(0), oracle(groups[0], x, 'min', f))
    }
  }
})

test('failed edits and invalid rates leave committed winners and future updates intact', () => {
  const groups = [[bid(0, 1), bid(11, 0)], [bid(3, 1), bid(0, 2)]]
  for (const strategy of strategies) {
    assert.throws(() => compile(cheapest, [[]], 4, {strategy}))
    const q = compile(cheapest, groups.slice(), 5, {strategy})
    for (const x of [1.25, NaN, Infinity, -1, 4097]) assert.throws(() => q.setRate(x))
    assert.throws(() => q.replace(0, []))
    for (const i of [-1, 2, 0.5, NaN]) {
      assert.throws(() => q.replace(i, [bid(0, 0)]))
      assert.throws(() => q.winner(i))
    }
    groups.forEach((rows, i) => assert.equal(q.winner(i), cheapest(rows, 5)))
    for (const x of [12, 0, 4096, 5]) {
      q.setRate(x)
      groups.forEach((rows, i) => assert.equal(q.winner(i), cheapest(rows, x)))
    }
  }
})

test('large coefficients, near-ties and many distinct runs preserve the exact index', () => {
  const slope = 2 ** 36
  const groups = [
    ...[-1, 0, 1].flatMap(delta => {
      const pair = [bid(3000 * slope + delta, 0), bid(0, slope)]
      return [pair, [...pair].reverse()]
    }),
    // Minimize i² - 2*i*x, with every index optimal for some integral x.
    Array.from({length: 131}, (_, i) => bid(i * i, -2 * i))
  ]
  for (const strategy of ['events', 'pages', 'auto']) {
    const q = compile(cheapest, groups, 0, {strategy})
    for (const x of [4096, 3000, 3001, 2999, 0, 2999, 3000, 4096,
                     ...Array.from({length: 131}, (_, i) => 130 - i)]) {
      q.setRate(x)
      groups.forEach((row, i) => assert.equal(q.winner(i), oracle(row, x)))
    }
  }
})

test('automatic promotion, repair and demotion preserve reads through regime changes', () => {
  const groups = Array.from({length:32}, (_,i)=>[bid(i,1),bid(55,0)])
  const q = compile(cheapest,groups,0)
  for(let x=1;x<=20;x++){
    q.setRate(x)
    groups.forEach((r,i)=>assert.equal(q.winner(i), cheapest(r,x)))
  }
  assert.equal(q.stats().mode,'events')
  for(let x=21;x<65;x++){
    q.setRate(x)
    const row=[bid(x*2,1),bid(90,0)]
    q.replace(x%32,row);groups[x%32]=row
    assert.equal(q.winner(0),cheapest(groups[0],x))
  }
  assert.equal(q.stats().mode,'demand')
  for(let x=65;x>=0;x--){
    q.setRate(x)
    groups.forEach((r,i)=>assert.equal(q.winner(i),cheapest(r,x)))
  }
  assert.ok(q.stats().switches>=3)
})

test('excessive expansion of a pure unary expression is rejected',()=>{
  // Generated test input only. The SDK itself never calls Function or eval.
  const code=Array.from({length:60},(_,i)=>'const v'+(i+1)+'='+'- '.repeat(30)+'v'+i+';').join('')
  const fn=Function('r','x','const v0=r.fixed;'+code+'return v60;')
  const q=compileScore(fn,[[bid(4,0),bid(3,0)]],1,{strategy:'pages'})
  assert.equal(q.stats().recognized,false)
  assert.equal(q.winner(0),1)
})
