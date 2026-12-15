import {performance as clock} from 'node:perf_hooks'
import os from 'node:os'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {suite,workload,replay,oracle,select,raw,rng} from './workload.mjs'

const args=process.argv.slice(2), local=args.includes('--local'), pilot=args.includes('--pilot')
const sdk=['auto','events','pages']
const base=['raw','packed','lazy','interval','kinetic','hull','lookup','deferred']
const med=a=>a.slice().sort((x,y)=>x-y)[a.length>>1]
async function load(name){
  if(name==='raw')return raw
  if(sdk.includes(name)){
    const {compile}=await import('../dist/index.js')
    return (rows,x)=>compile(select,rows,x,{strategy:name})
  }
  if(name==='tanstack')return (await import('./dataflow.mjs')).dataflow
  const {manual}=await import('./manual.mjs')
  return (rows,x)=>manual(name,rows,x)
}
function check(actual,expected){
  for(let i=0;i<actual.length;i++)if(actual[i]!==expected[i])
    throw Error('wrong winner at '+i+' got '+actual[i]+' expected '+expected[i])
}
function execute(make,data,buf,expected,t0=clock.now()){
  const q=make(data.groups,1500)
  const init=clock.now()
  replay(q,data,buf)
  const end=clock.now()
  check(buf,expected)
  const stats=q.stats?.()
  if(stats&&!stats.recognized)throw Error('failed discovery: '+stats.reason)
  return {total:end-t0,init:init-t0,stats}
}
if(args[0]==='--child'){
  const spec=suite.find(s=>s[0]===args[2]),data=workload(spec,Number(args[3]))
  const expected=oracle(data),buf=new Int32Array(expected.length)
  const t=clock.now(),make=await load(args[1])
  console.log(JSON.stringify(execute(make,data,buf,expected,t)))
  process.exit(0)
}
const seed0=pilot?1214:2991233
const cases=suite.filter(s=>!local||!s[0].startsWith('ivm'))
const plans=s=>[...base,...sdk,...(s[0].startsWith('ivm')?['tanstack']:[])]
const output={node:process.version,platform:process.platform,cpu:os.cpus()[0].model,arch:os.arch(),
  generated:new Date().toISOString(),files:{},seed0,method:'All group reads written to shared preallocated output; initialization + replay; Elapsed milliseconds, measured with performance.now(). Child includes dynamic import.',cases:[],cold:[]}
for(const p of ['src/index.ts','src/discover.ts','src/regions.ts','src/vector.ts','bench/manual.mjs','bench/run.mjs','bench/dataflow.mjs','bench/workload.mjs'])
  output.files[p]=createHash('sha256').update(readFileSync(new URL('../'+p,import.meta.url))).digest('hex')
const warm=workload(['warm',192,8,14,2,192,'walk'],611), we=oracle(warm)
const makers={}
for(const name of [...base,...sdk,...(local?[]:['tanstack'])]){
  const f=makers[name]=await load(name)
  for(let i=0;i<3;i++)execute(f,warm,new Int32Array(we.length),we)
}
function shuffled(a,seed){
  const random=rng(seed)
  for(let j=a.length-1;j>0;j--){const i=random(j+1);[a[i],a[j]]=[a[j],a[i]]}
  return a
}
function summarize(spec,samples,records){
  const ms={},init={},trials={}
  for(const [name,a] of Object.entries(samples)){
    ms[name]=+med(a.map(v=>v.total)).toFixed(4)
    init[name]=+med(a.map(v=>v.init)).toFixed(4)
    trials[name]=a.map(v=>[+v.total.toFixed(5),+v.init.toFixed(5)])
  }
  const reads=spec[3]*spec[5]
  records.push({spec,ms,init,trials,reads,auto:samples.auto[0].stats})
  console.error(spec[0],JSON.stringify(ms))
}
for(const spec of cases){
  const p=plans(spec),samples=Object.fromEntries(p.map(k=>[k,[]]))
  for(let r=0;r<(pilot?3:7);r++){
    const data=workload(spec,seed0+9137*r)
    const expected=oracle(data),buf=new Int32Array(expected.length)
    for(const name of shuffled([...p],923981+837*r)){
      buf.fill(-1)
      samples[name].push(execute(makers[name],data,buf,expected))
    }
  }
  summarize(spec,samples,output.cases)
}
// Independent fresh processes. Module import, parsing, first JIT and trace are
// included. Node process startup, data generation and correctness audit are common.
if(!pilot&&!args.includes('--no-cold'))for(const spec of cases.filter(s=>['short','local','wide','ivm-local'].includes(s[0]))){
  const p=plans(spec),samples=Object.fromEntries(p.map(k=>[k,[]]))
  for(let r=0;r<3;r++)for(const name of shuffled([...p],923981+837*r)){
    const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--child',name,spec[0],String(seed0+9137*r)],{encoding:'utf8'})
    if(child.status!==0)throw Error(child.stderr)
    samples[name].push(JSON.parse(child.stdout))
  }
  summarize(spec,samples,output.cold)
}
console.log(JSON.stringify(output,null,2))
