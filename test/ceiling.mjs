import test from 'node:test'
import assert from 'node:assert/strict'
import { createSwitchLearner, switchCeiling } from '@twigjs/decision/quant'

function direct(path, ds, fee) {
  let gain = 0n, state = 0
  for (const [t, choice] of path.entries()) {
    if (choice !== state) gain -= BigInt(fee)
    if (choice) gain += BigInt(ds[t])
    state = choice
  }
  return gain - BigInt(fee*state)
}

test('the retrospective bound is attained and no admissible path earns more', () => {
  const d = [-5,3,7,-9,2,3]
  // At each date: forced cash, forced stock or either. Test all restrictions.
  for (let k = 0; k < 3**d.length; k++) {
    const allowed = d.map((_,i)=>Math.floor(k/3**i)%3)
    const left = allowed.map(x=>Number(x===1)), right = allowed.map(x=>Number(x>0))
    for (const fee of [0,1,6]) {
      const result = switchCeiling(d,left,right,fee)
      const valid = path => path.every((x,t)=>x === left[t] || x === right[t])
      assert.ok(valid(result.path))
      assert.equal(BigInt(result.gain),direct(result.path,d,fee))
      assert.equal(result.disagreements,allowed.filter(x=>x===2).length)
      for (let mask = 0; mask < 64; mask++) {
        const path = d.map((_,i)=>(mask >> i) & 1)
        if (valid(path)) assert.ok(direct(path,d,fee) <= BigInt(result.gain))
      }
    }
  }
})

test('descendant ceilings never increase, including fees and a queued order', () => {
  for (const lag of [0,1,3]) {
    const ds = Array.from({length:501},(_,i)=>((i*i+17*i)%47)-22)
    const learner = createSwitchLearner({fast:6,slow:30,depth:8,fee:3,lag})
    const played = ds.map(d=>{const a = learner.choices(); learner.observe(d); return a})
    let cap = Infinity
    for (let k=0; k<16; k+=2) {
      const a = played.map(r=>r[k]), b = played.map(r=>r[k+1])
      const {gain} = switchCeiling(ds,a,b,3)
      assert.ok(gain <= cap)
      assert.ok(BigInt(gain) >= direct(a,ds,3) && BigInt(gain) >= direct(b,ds,3))
      cap = gain
    }
  }
})

test('ceiling validates alignments and limits, and charges entry and exit', () => {
  assert.equal(switchCeiling([1],[1],[1],5).gain,-9)
  assert.equal(switchCeiling([],[],[],0).gain,0)
  for (const args of [[[1],[1],[],1],[[1],[1],[-1],1],[[1],[1],[1],-1],
    [[1.5],[1],[0],0],[[2**48,1],[0,0],[1,1],0],[[1],[1],[1],2**48]]) {
    assert.throws(()=>switchCeiling(...args), RangeError)
  }
})
