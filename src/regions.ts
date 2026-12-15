import type { Expr } from './discover.js';

/** Every intermediate p + q*x must be exact, even if later arithmetic cancels it.
 * The bound is stricter than Number.MAX_SAFE_INTEGER so differences and a
 * tie-breaking unit remain exact. Only multiply safe integers, checking each
 * result before reuse. The product of integral inputs outside the permitted
 * range cannot round back inside this bound. */
const LIMIT = 2 ** 49;
type Linear = [number, number];
type Reads = Record<string,unknown>;
const safe = (v:unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= LIMIT;

function lower(e:Expr, r:Reads, scale:number):Linear|null {
  if (e.op === 'axis') return null;
  if (e.op === 'rate') return [0,1];
  if (e.op === 'const') return safe(e.value) ? [e.value,0] : null;
  if (e.op === 'field') {
    const v = r[e.name];
    return Object.hasOwn(r,e.name) && safe(v) ? [v,0] : null;
  }
  const u=lower(e.left,r,scale), v=lower(e.right,r,scale);
  if (!u || !v) return null;
  let a:number,b:number;
  if (e.op === '*') {
    if (u[1] && v[1]) return null;
    a=u[0]*v[0]; b=u[1]*v[0]+u[0]*v[1];
  } else if (e.op === '+') { a=u[0]+v[0]; b=u[1]+v[1]; }
  else { a=u[0]-v[0]; b=u[1]-v[1]; }
  return Math.abs(a)+scale*Math.abs(b)<=LIMIT ? [a,b] : null;
}

export type Envelope = { starts:number[], winners:number[] };
export type Limits = { lo:number, hi:number };
export type Maker<R> = (rows:readonly R[])=>Envelope|null;

/** Only specialize A + B*x if the multiplication and the addition satisfy
 * the same bound as the generic lowering. No user code is generated. */
function simple(e:Expr) {
  if(e.op!=='+') return null;
  const a=e.left.op==='field'?e.left:e.right;
  const p=e.left.op==='*'?e.left:e.right;
  if(a.op!=='field'||p.op!=='*')return null;
  const b=p.left.op==='field'?p.left:p.right;
  const t=p.left.op==='rate'?p.left:p.right;
  return b.op==='field'&&t.op==='rate' ? [a.name,b.name] : null;
}

// Integer division with explicit correction. Inputs |n| <= 2^50+1, d > 0.
// Truncation at a rounded-up quotient can miss the lower integer by one.
function floorRatio(n:number,d:number):number{
  const q=Math.floor(n/d);
  return q*d>n ? q-1 : q;
}

/** Reuse the evaluation scratch space. The resulting segments never alias it. */
export function maker<R>(expr:Expr, sign:1|-1,{lo,hi}:Limits):Maker<R> {
  const scale=Math.max(1, Math.abs(lo),Math.abs(hi));
  const fields=simple(expr);
  let a=new Float64Array(16), b=new Float64Array(16);
  return (rows)=>{
    const k=rows.length;
    // Bound the quadratic gift-wrapping pass. Larger groups stay on reference.
    if(k>4096) return null;
    if(k>a.length){a=new Float64Array(k);b=new Float64Array(k)}
    let w=0, last=0, left=Infinity,right=Infinity;
    for(let j=0;j<k;++j){
      const r=rows[j] as Reads;
      let base:number, slope:number;
      if(fields){
        const v=r[fields[0]], u=r[fields[1]];
        if(!safe(v)||!safe(u)||!Object.hasOwn(r,fields[0])||!Object.hasOwn(r,fields[1])||
           Math.abs(v)+scale*Math.abs(u)>LIMIT)return null;
        base=v; slope=u;
      }else{
        const pair=lower(expr,r,scale);
        if(!pair)return null;
        base=pair[0];slope=pair[1];
      }
      a[j]=sign*base; b[j]=sign*slope;
      const l=a[j]+lo*b[j], h=a[j]+hi*b[j];
      if(l<left){left=l; w=j}
      if(h<right){right=h; last=j}
    }
    const starts=[lo],winners=[w];
    while(w!==last){
      let first=hi+1, next=-1, min=Infinity;
      for(let j=0;j<k;++j){
        const d=b[w]-b[j];
        if(d<=0) continue;
        const t=floorRatio(a[j]-a[w]-(j<w?1:0),d)+1;
        if(t>hi || t>first)continue;
        const c=a[j]+b[j]*t;
        if(t<first||c<min){first=t;next=j;min=c}
      }
      if(next<0||first<=starts[starts.length-1]||winners.length>=k)return null;
      starts.push(first);winners.push(next);w=next;
    }
    return {starts,winners};
  }
}

export function locate(e:Envelope,x:number) {
  const s=e.starts;
  let l=0,h=s.length;
  if(h<6){while(l+1<h && s[l+1]<=x) ++l;return l}
  while(l+1<h){const m=(l+h)>>>1;if(s[m]<=x)l=m;else h=m}
  return l;
}
