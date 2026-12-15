// Fresh process per plan and seed. Keep each prefix on the same instance.
import {performance} from 'node:perf_hooks'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {workload,select,raw,replay,oracle,rng} from './workload.mjs'
const checkpoints=[16,64,128,256,512,1024,2048,4096]
const spec=['horizon',1024,64,4096,1,1024,'jump']
if(process.argv[2]){
  const key=process.argv[2], seed=Number(process.argv[3])
  const data=workload(spec,seed)
  const out=new Int32Array(data.trace.length*data.m)
  const elapsed=[]
  let last=0
  const t0=performance.now()
  let q
  if(key==='raw')q=raw(data.groups,1500)
  else if(key==='auto'||key==='events')q=(await import('../dist/index.js')).compile(select,data.groups,1500,{strategy:key})
  else q=(await import('./manual.mjs')).manual(key,data.groups,1500)
  for(const n of checkpoints){
    replay(q,{m:data.m,trace:data.trace.slice(last,n)},out.subarray(last*data.m,n*data.m))
    elapsed.push(+(performance.now()-t0).toFixed(4))
    last=n
  }
  const expected=oracle(data)
  for(let j=0;j<out.length;j++)if(out[j]!==expected[j])throw Error('mismatch at '+j)
  console.log(JSON.stringify(elapsed))
  process.exit(0)
}
const engines=['raw','auto','kinetic','hull','lookup','events']
const seeds=[872346,612721,181817,911967,65435]
const trials=Object.fromEntries(engines.map(k=>[k,[]]))
for(const seed of seeds){
  const order=[...engines], rand=rng(seed)
  for(let i=order.length-1;i>0;i--){const j=rand(i+1);[order[i],order[j]]=[order[j],order[i]]}
  for(const key of order){
    const q=spawnSync(process.execPath,[fileURLToPath(import.meta.url),key,String(seed)],{encoding:'utf8'})
    if(q.status!==0)throw Error(q.stderr)
    trials[key].push(JSON.parse(q.stdout))
  }
}
const median=Object.fromEntries(engines.map(key=>[key,checkpoints.map((_,i)=>trials[key].map(r=>r[i]).sort((a,b)=>a-b)[2])]))
console.log(JSON.stringify({spec,node:process.version,arch:process.arch,seeds,checkpoints,median,trials},null,2))
