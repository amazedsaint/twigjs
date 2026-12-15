// Every engine sees the same immutable records and ordered trace within a trial.
// The benchmark requests winner indices only. Inputs are synthesized before timing.
export function select(rows, x) {
  let best = 0
  let cost = rows[0].fixed + rows[0].units*x
  for(let i=1;i<rows.length;i++) {
    const candidate = rows[i].fixed + rows[i].units*x
    if(candidate < cost) {
      best=i
      cost=candidate
    }
  }
  return best
}

export const suite = [
  // name, groups, width, updates, edits per update, requested groups per update, rate pattern
  ['short', 4096,8,4,0,4096,'walk'],
  ['local', 4096,8,192,0,4096,'walk'],
  ['jumps', 4096,8,192,0,4096,'jump'],
  ['edits', 4096,8,192,20,4096,'walk'],
  ['churn', 4096,8,96,205,4096,'jump'],
  ['viewport', 8192,8,256,16,48,'walk'],
  ['hotset', 12288,32,384,8,384,'walk'],
  ['wide', 1024,64,256,1,1024,'jump'],
  ['all-cross',1024,32,192,0,1024,'jump'],
  ['ivm-local', 512,8,64,2,512,'walk'],
  ['ivm-jumps', 512,8,64,0,512,'jump']
]
export function rng(seed){
  return n=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)%n}
}
export function workload(spec,seed){
  const [name,n,k,ticks,edits,m,pattern]=spec
  const data=rng(seed),change=rng(seed+94001),move=rng(seed+7000)
  const row=()=>Array.from({length:k},(_,j)=>name==='all-cross'
     ? {fixed:64*j*j,units:k-j} : {fixed:data(200001),units:data(100)+1})
  const groups=Array.from({length:n},row)
  let x=1500
  const trace=Array.from({length:ticks},(_,t)=>{
    const y=x+(move(2)?1:-1)*(1+move(12))
    x=pattern==='jump'?move(4097):Math.max(0,Math.min(4096,y))
    const start=m===n||name==='hotset'?0:Math.floor(t/8)*24%(n-m+1)
    return {x,start,patches:Array.from({length:edits},()=>[change(n),row()])}
  })
  return {groups,trace,m}
}

export function raw(data,x) {
  const groups=data.slice()
  return {winner(i){ return select(groups[i],x) },
          setRate(y){ x=y }, replace(i,row){groups[i]=row}}
}
export function replay(q,{m,trace},out){
  let p=0
  for(const {x,start,patches} of trace){
    q.setRate(x)
    for(let j=0;j<patches.length;++j)q.replace(patches[j][0],patches[j][1])
    for(let i=start;i<start+m;++i)out[p++]=q.winner(i)
  }
}
export function oracle({groups,trace,m}){
  const rows=groups.slice(), expected=new Int32Array(trace.length*m)
  let ptr=0
  for(const {x,start,patches} of trace){
    for(const [i,row] of patches)rows[i]=row
    for(let i=start;i<start+m;i++){
      const bids=rows[i]
      let w=0,v=Infinity
      for(let j=bids.length-1;j>=0;j--){
        const t=bids[j].units*x+bids[j].fixed
        if(t<=v){w=j;v=t}
      }
      expected[ptr++]=w
    }
  }
  return expected
}
