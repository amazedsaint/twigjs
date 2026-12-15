import assert from 'node:assert/strict'
import test from 'node:test'
import { compileSwitchHistory, createSwitchLearner, historyBounds } from '@twigjs/decision/quant'

test('agreement at both penalties can hide an opposite decision between them', () => {
  const d = [15,-7,2]
  const box = compileSwitchHistory(d, [1,8], [3])
  assert.deepEqual(Array.from(box.scores(3)), [1,3])
  assert.equal(historyBounds(d, 1).low, 1)
  assert.equal(historyBounds(d, 8).low, 2)
  assert.equal(historyBounds(d, 3).high, -1)
  assert.deepEqual(box.consensus(3, 3), { direction: 0, inspected: 2 })
})

test('the interval decision matches every penalty and initial score, including exact ties', () => {
  let checked = 0
  for (let code = 0; code < 5 ** 5; code++) {
    const d = Array.from({length:5}, (_,i)=>Math.floor(code/5**i)%5 - 2)
    for (const range of [[1],[2,3],[1,4],[3,5]]) {
      const book = compileSwitchHistory(d, range, [5])
      for (let end = 0; end <= 5; end++) {
        let max = -Infinity, min = Infinity
        for (let p = range[0]; p <= range.at(-1); p++) for (let x = -p; x <= p; x++) {
          let s = x
          for (let i = Math.max(0,end-4); i < end; i++) s = Math.max(-p,Math.min(p,s+d[i]))
          min = Math.min(min,s)
          max = Math.max(max,s)
          checked++
        }
        const a = book.consensus(end,4)
        assert.equal(a.direction, min > 0 ? 1 : max < 0 ? -1 : 0)
        assert.ok(a.inspected <= Math.min(4,end))
      }
    }
  }
  assert.equal(checked, 18750 * (3+12+24+27))
})

test('recursive refinements and frozen controls preserve every output after a regime change', () => {
  const input = Array.from({length:1024}, (_,i) => i < 600 ? 1 : i%2 ? 21 : -23)
  const grid = [[5,17,46,127,500,2000],[2,7,60,511,1024]]
  const adapt = compileSwitchHistory(input,...grid)
  const frozen = compileSwitchHistory(input,...grid)
  const ref = compileSwitchHistory(input,...grid,{engine:'scan'})
  const out = new Float64Array(30)
  for (let i = 1; i <= input.length; i++) {
    if (i === 200) frozen.freeze()
    const expected = ref.scores(i)
    assert.equal(adapt.scores(i,out),out)
    assert.deepEqual(out, expected)
    assert.deepEqual(frozen.scores(i), expected)
  }
  assert.ok(adapt.stats().levels >= 3)
  assert.ok(adapt.stats().levels > frozen.stats().levels)
  assert.ok(frozen.stats().builtAt.every(x=>x < 200))
  adapt.stats().builtAt.fill(-1)
  assert.ok(adapt.stats().builtAt[0] >= 0)
})

test('malformed scores, costs and learner settings are rejected before updating', () => {
  const top = 2**48
  for (const d of [[NaN], [1.2], [top,-1], ['0']]) {
    assert.throws(()=>compileSwitchHistory(d,[1],[1]), RangeError)
    assert.throws(()=>historyBounds(d,1), RangeError)
  }
  for (const v of [[], [0], [-1], [1,1], [2,1], [top+1]]) {
    assert.throws(()=>compileSwitchHistory([],v,[1]),RangeError)
    assert.throws(()=>compileSwitchHistory([],[1],v),RangeError)
  }
  for (const opt of [{engine:'guess'}, {levels:0}, {levels:17}]) {
    assert.throws(()=>compileSwitchHistory([],[1],[1],opt),RangeError)
  }
  const empty = compileSwitchHistory([],[top],[1])
  assert.deepEqual(empty.scores(0), new Float64Array(1))
  assert.throws(()=>empty.scores(0,new Float64Array(0)),RangeError)
  assert.throws(()=>empty.scores(1),RangeError)
  assert.throws(()=>empty.consensus(1,1),RangeError)
  assert.throws(()=>empty.consensus(0,0),RangeError)
  const config = { fast: 1, slow: 3 }
  for (const opt of [{fast:3}, {fee:-1}, {slow:top+1}, {lag:17}, {depth:9}, {depth:0}]) {
    assert.throws(()=>createSwitchLearner({...config,...opt}), RangeError)
  }
  const learner = createSwitchLearner(config)
  learner.observe(1)
  const before = learner.scores()
  assert.throws(()=>learner.observe(top+1),RangeError)
  assert.deepEqual(learner.scores(),before)
})
