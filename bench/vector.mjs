import { performance } from 'node:perf_hooks'
import { compileVector } from '../dist/index.js'
import { rng } from './workload.mjs'

const trials = []
const score = (r,p) => r.fee + r.km * p.fuel + r.minutes * p.labor
const domain = {fuel:[0,1000],labor:[0,1000]}

function trace(seed, jumps) {
  const random = rng(seed)
  const rows = () => Array.from({length: 256}, () => ({
    fee: random(300000), km: random(200), minutes: random(400)
  }))
  const start = {fuel:500,labor:500}
  const initial = rows()
  const next = v => jumps ? random(1001) : Math.max(0, Math.min(1000, v + random(7) - 3))
  let p = start
  const steps = Array.from({length:2048}, (_, i) => {
    p = {fuel:next(p.fuel), labor:next(p.labor)}
    return {p, edit: i%256===255 ? rows() : null}
  })
  return {initial,start,steps}
}

function scan({initial,steps}, out) {
  let rows = initial
  for (let t=0;t<steps.length;t++) {
    const {p,edit}=steps[t]
    if (edit) rows=edit
    let best=0, value=score(rows[0],p)
    for (let i=1;i<rows.length;i++) {
      const v=score(rows[i],p)
      if(v<value){ best=i; value=v }
    }
    out[t]=best
  }
}
function compiled({initial,start,steps},out) {
  const q=compileVector(score,initial,start,{domain})
  for (let t=0;t<steps.length;t++) {
    const {p,edit}=steps[t]
    if(edit) q.replace(edit)
    q.setInputs(p)
    out[t]=q.winner()
  }
  return q
}
for (const jumps of [false,true]) {
  for (let i=-2;i<7;i++) {
    const seed=40035+641*i
    const inputs=trace(seed,jumps)
    const native=new Int32Array(inputs.steps.length)
    const sdk=new Int32Array(native.length)
    const run={jumps,seed}
    for (const fn of (i%2 ? [compiled,scan] : [scan,compiled])) {
      const t=performance.now()
      const q=fn(inputs,fn===compiled?sdk:native)
      run[fn.name]=performance.now()-t
      if(q) run.stats=q.stats()
    }
    if(!run.stats.optimized) throw Error('unexpected fallback')
    for (let t=0;t<native.length;t++) if(native[t]!==sdk[t]) throw Error('incorrect result at '+t)
    if(i>=0)trials.push(run)
  }
}
console.log(JSON.stringify({node:process.version,arch:process.arch,groups:1,rows:256,
  updates:2048,edits:8,method:'milliseconds, fresh controller, warm process, all winner reads',trials},null,2))
