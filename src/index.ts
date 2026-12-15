import { discover,discoverScore } from './discover.js';
import type { Discovery } from './discover.js';
import { maker, locate } from './regions.js';
import type { Envelope } from './regions.js';
export { discover,discoverScore };
export type { Discovery, Expr } from './discover.js';

export type Strategy='auto'|'direct'|'events'|'pages';
export interface Options{
  strategy?:Strategy;
  /** Inclusive integer endpoints. Defaults to [0,4096]. */
  domain?:readonly [number,number];
  /** Initial promotion threshold in cache misses. Default 6. */
  promoteAfter?:number;
}
/** Maximal inclusive range of integer rates with one winning row. */
export interface Interval {
  winner: number;
  lo: number;
  hi: number;
}
export interface Explanation{
  winner:number; rate:number; lo:number|null; hi:number|null;
  below:{rate:number,winner:number}|null; above:{rate:number,winner:number}|null;
}
export interface Decision<R>{
  setRate(rate:number):void;
  replace(group:number,rows:readonly R[]):void;
  winner(group:number):number;
  /** Read all group indices. Supply a buffer for reuse across frames. */
  winners(out?:Int32Array):Int32Array;
  explain(group:number):Explanation;
  /** Snapshot the entire domain without changing the current rate. Null on fallback. */
  intervals(group: number): Interval[] | null;
  stats():{mode:string;switches:number;recognized:boolean;reason:string|null;strategy:Strategy;direction:string;
           built:number;retained:number;repairs:number;declined:number;referenceCalls:number;rate:number};
}
export type Selector<R>=(rows:readonly R[],rate:number)=>number;
type Data<R>=readonly (readonly R[])[];
type Event={slot:number,id:number,at:number,before:number,after:number};

function build<R>(fn:Selector<R>,groups:Data<R>,start:number,options:Options,d:Discovery):Decision<R>{
  const {strategy='auto',domain=[0,4096],promoteAfter=6}=options;
  const [lo,hi]=domain;
  if(!['auto','direct','pages','events'].includes(strategy)) throw RangeError('unknown strategy');
  if(!Number.isInteger(promoteAfter)||promoteAfter<1||promoteAfter>254)throw RangeError('invalid promoteAfter');
  if(!Number.isInteger(lo)||!Number.isInteger(hi)||lo>hi||hi-lo>1_000_000||
     Math.max(Math.abs(lo),Math.abs(hi))>1_000_000_000)throw RangeError('bad integer domain');
  function validRate(x:number){
    if(!Number.isInteger(x)||x<lo||x>hi) throw RangeError('rate outside integer domain');
  }
  validRate(start);
  const n=groups.length;
  function index(i:number){
    if(!Number.isInteger(i)||i<0||i>=n)throw RangeError('invalid group');
  }
  function valid(rows:readonly R[]){
    if(!Array.isArray(rows)||!rows.length)throw RangeError('expected nonempty array');
  }
  const rows=groups.slice();
  const make=d.kind==='unsupported'||strategy==='direct'?null:maker<R>(d.expr,d.kind==='min'?1:-1,{lo,hi});
  const adaptive=!!make && strategy==="auto";
  let events=!!make && strategy==='events';
  // A missing entry is cold. Null means this version failed the exactness guards.
  const plans=new Array<Envelope|null|undefined>(n);
  // Avoid reserving a million mostly empty slots for a handful of cutoffs.
  // Dense arrays still make the common, short slider walk cheap.
  const jumpLimit=Math.max(256,8*n);
  const sparse=hi-lo>Math.max(4096,jumpLimit);
  function buckets():Record<number,Event[]|undefined>{
    return sparse ? Object.create(null) : new Array(hi-lo+1);
  }
  let bucket:Record<number,Event[]|undefined> = events?buckets():[];
  let links=events?new Array<Event[]|undefined>(n):[];
  const current=new Int32Array(n), heat=new Uint8Array(n);
  const cachedAt=new Float64Array(n).fill(NaN);
  let x=start,built=0,retained=0,repairs=0,declined=0,referenceCalls=0;
  const seen=new Uint32Array(n);
  const changedAt=new Uint32Array(adaptive?n:0);
  const threshold=new Uint8Array(adaptive?n:0).fill(promoteAfter);
  let tick=1, coverage=0, streak=0, switches=0, costly=0, lastChanges=0;
  let crossings=0, cooldown=0, previousRepairs=0;
  function install(i:number,p:Envelope|null|undefined){
    const previous=plans[i];
    if(previous){
      --retained;
      crossings-=previous.starts.length-1;
    }
    if(events && links[i]){
      for(const e of links[i]!){
        const list=bucket[e.at-lo]!, tail=list.pop()!;
        if(tail!==e){list[e.slot]=tail;tail.slot=e.slot}
        if(sparse&&!list.length)delete bucket[e.at-lo];
      }
      links[i]=undefined;
    }
    plans[i]=p;
    if(p===null)++declined;
    if(!p) return;
    ++built;++retained;
    crossings+=p.starts.length-1;
    if(events)link(i,p);
  }
  function link(i:number,p:Envelope){
      current[i]=p.winners[locate(p,x)];
      if(p.starts.length===1)return;
      const list:Event[]=[];
      for(let j=1;j<p.starts.length;++j){
        const at=p.starts[j];
        const bin=bucket[at-lo]??=[];
        const e={slot:bin.length,id:i,at,before:p.winners[j-1],after:p.winners[j]};
        bin.push(e);
        list.push(e);
      }
      links[i]=list;
  }
  const eager=make && (strategy==='events'||strategy==='pages');
  for(let i=0;i<n;++i){
    valid(rows[i]);
    if(eager)install(i,make!(rows[i]));
  }
  // Use only observations through the previous read epoch. No lookahead or
  // oracle labels. Switching creates or discards the event index atomically
  // between calls. Per-group exact envelopes stay valid in both modes.
  function observe(rate:number){
    const dense=n>0 && coverage*4>=3*n;
    const edits=repairs-previousRepairs;
    previousRepairs=repairs;
    const expensive=lastChanges>n || Math.abs(rate-x)>Math.max(256,2*n) || edits*24>n;
    costly=expensive?Math.min(16,costly+2):Math.max(0,costly-1);
    // A brief pause between costly jumps is weak evidence for rebuilding.
    // Wait for a sustained quiet stretch before paying for the index again.
    if(cooldown)cooldown=expensive?32:cooldown-1;
    if(events){
      streak=dense?0:streak+1;
      if(streak>=8||costly>=8){
        if(costly>=8)cooldown=32;
        events=false;bucket=[];links=[];++switches;streak=0;
      }
    }else{
      streak=dense&&costly<4&&!cooldown?streak+1:0;
      if(streak>=promoteAfter && retained*2>=n && crossings<=4*n){
        bucket=buckets();links=new Array(n);events=true;++switches;
        for(let i=0;i<n;i++){const p=plans[i];if(p)link(i,p)}
        streak=0;
      }
    }
    coverage=0;
    tick=(tick+1)>>>0;
    if(!tick){seen.fill(0);changedAt.fill(0);tick=1}
  }
  // A jump only needs the final winner. Count crossed boundaries from the
  // difference of interval indices so auto sees exactly the same workload.
  function jump(rate:number){
    for(let i=0;i<n;i++){
      const p=plans[i];
      if(!p||p.starts.length===1)continue;
      const j=locate(p,rate);
      current[i]=p.winners[j];
      if(adaptive)lastChanges+=Math.abs(j-locate(p,x));
    }
  }
  function setRate(rate:number){
    validRate(rate);
    if(x===rate)return;
    if(adaptive)observe(rate);
    lastChanges=0;
    if(events&&Math.abs(rate-x)>jumpLimit){
      jump(rate);
    }else if(events){
      for(let t=x+1;t<=rate;++t){
        const b=bucket[t-lo]; if(!b)continue;
        lastChanges+=b.length;
        for(let j=0;j<b.length;++j)current[b[j].id]=b[j].after;
      }
      for(let t=x;t>rate;--t){
        const b=bucket[t-lo]; if(!b)continue;
        lastChanges+=b.length;
        for(let j=0;j<b.length;++j)current[b[j].id]=b[j].before;
      }
    }
    x=rate;
  }
  function replace(i:number,row:readonly R[]){
    index(i);valid(row);
    if(rows[i]===row)return; // records are borrowed immutable values
    const next=eager?make!(row):undefined;
    if(adaptive){
      // A version that disappeared soon after promotion probably didn't
      // repay its setup. Back off for this group alone, up to fourfold.
      const short=changedAt[i]!==0 && tick-changedAt[i]<2*threshold[i];
      threshold[i]=short?Math.min(254,4*promoteAfter,2*threshold[i]):promoteAfter;
      changedAt[i]=tick;
    }
    rows[i]=row;heat[i]=0;cachedAt[i]=NaN;
    install(i,next);++repairs;
  }
  function winner(i:number){
    index(i);
    if(adaptive&&coverage<n&&seen[i]!==tick){seen[i]=tick;++coverage}
    const p=plans[i];
    if(p)return events?current[i]:p.winners[locate(p,x)];
    return resolve(i);
  }
  function resolve(i:number){
    if(make&&cachedAt[i]===x)return current[i];
    if(make&&plans[i]===undefined&&++heat[i]>=threshold[i]){
      const p=make(rows[i]);install(i,p);
      if(p)return p.winners[locate(p,x)];
    }
    ++referenceCalls;
    const value=fn(rows[i],x);
    if(!Number.isInteger(value)||value<0||value>=rows[i].length)
      throw RangeError('selector must return a valid index');
    if(make&&value<=0x7fffffff){current[i]=value;cachedAt[i]=x}
    return value;
  }
  function winners(out:Int32Array=new Int32Array(n)){
    if(!(out instanceof Int32Array))throw TypeError('expected an Int32Array');
    if(out.length<n)throw RangeError('output buffer shorter than group count');
    if(events && retained===n){
      out.set(current);
    }else{
      for(let i=0;i<n;++i){
        const p=plans[i];
        const value=p?(events?current[i]:p.winners[locate(p,x)]):resolve(i);
        if(value>0x7fffffff)throw RangeError('winner exceeds Int32 range');
        out[i]=value;
      }
    }
    if(adaptive)coverage=n;
    return out;
  }
  function prepare(i:number){
    index(i);
    if(make&&plans[i]===undefined)install(i,make(rows[i]));
    return plans[i];
  }
  function intervals(i: number): Interval[] | null {
    const p = prepare(i);
    if (!p) return null;
    return p.starts.map((start, j) => ({
      winner: p.winners[j],
      lo: start,
      hi: j + 1 < p.starts.length ? p.starts[j + 1] - 1 : hi
    }));
  }
  function explain(i:number):Explanation{
    const p=prepare(i);
    if(!p)return {winner:winner(i),rate:x,lo:null,hi:null,below:null,above:null};
    const j=locate(p,x), a=p.starts[j], b=(p.starts[j+1]??hi+1)-1;
    return {winner:p.winners[j],rate:x,lo:a,hi:b,
       below:a>lo?{rate:a-1,winner:p.winners[j-1]}:null,
       above:b<hi?{rate:b+1,winner:p.winners[j+1]}:null};
  }
  function stats(){
    return {mode:!make?"reference":events?"events":adaptive?"demand":"pages",switches,recognized:d.kind!=='unsupported',direction:d.kind,strategy,
       reason:d.kind==='unsupported'?d.reason:null,built,retained,repairs,declined,referenceCalls,rate:x};
  }
  return {winner,winners,replace,setRate,explain,intervals,stats};
}

/** Borrow immutable plain data. Replace entire changed groups through the handle.
 * Functions must be pure, synchronous and deterministic, even on the fallback. */
export function compile<R>(fn:Selector<R>,groups:Data<R>,rate:number,options:Options={}):Decision<R>{
  return build(fn,groups,rate,options,discover(fn));
}

/** For applications that already have a single-candidate scoring function. */
export function compileScore<R>(score:(row:R,rate:number)=>number,groups:Data<R>,rate:number,
    options:Options&{kind?:'min'|'max'}={}):Decision<R>{
  const kind=options.kind??'min';
  if(kind!=='min'&&kind!=='max')throw RangeError('invalid direction');
  const original:Selector<R>=(rows,x)=>{
    let best=0, v=score(rows[0],x);
    for(let i=1;i<rows.length;++i){
      const a=score(rows[i],x);
      if(kind==='min'?a<v:a>v){v=a;best=i}
    }
    return best;
  };
  return build(original,groups,rate,options,discoverScore(score,kind));
}

export {compileVector} from './vector.js';
export type {VectorDecision, VectorExplanation, VectorStability} from './vector.js';

export { compileDiscrete } from './discrete.js';
export type { DiscreteInterval, DiscreteDecision } from './discrete.js';

export { compileRegret, verifyRegret } from './regret.js'
export type { RegretDecision, RegretRow, RegretProof, RegretWitness } from './regret.js'

export { compileExpectedLoss, verifyExpectedLoss } from './expected.js'
export type { ExpectedRow, ExpectedDecision, ExpectedBand, ExpectedProof, ExpectedFailure, ErrorBudget } from './expected.js'
