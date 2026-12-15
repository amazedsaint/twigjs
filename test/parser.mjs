import test from 'node:test';
import assert from 'node:assert/strict';
import { discover, discoverScore } from '../dist/discover.js';

function plain(rows, x) {
  let best=0;
  for (let i=1; i<rows.length; i++) {
    if (rows[i].fee + rows[i].units*x < rows[best].fee + rows[best].units*x) best=i;
  }
  return best;
}
function cached(items, k) {
  const cost = p => { const extra = p.units*k; return p.fee + extra; };
  let arg = 0;
  let best = cost(items[0]);
  for (let j=1; j<items.length; ++j) {
    const now = cost(items[j]);
    if (best > now) { best = now; arg = j; }
  }
  return arg;
}
const maximum = (a,x) => {
  const f = t => t.fee+t.units*x;
  let w = 0;
  for (let j=1; j<a.length; j+=1) if (f(a[w]) < f(a[j])) { w=j; }
  return w;
};
const reduce = (a,x) => a.reduce((w,r,i) => r.fee + r.units*x < a[w].fee + a[w].units*x ? i : w, 0);
const reduceMax = (a,k) => {
  const cost = p => p.fee + p.units*k;
  return a.reduce((w,r,i) => {
    const current = cost(r);
    return current > cost(a[w]) ? i : w;
  }, 0);
};
const expected = {
  kind:'min', fields:['fee','units'],
  expr:{op:'+',left:{op:'field',name:'fee'},right:{op:'*',left:{op:'field',name:'units'},right:{op:'rate'}}}
};
test('ordinary loops, reducers and score arrows normalize to identical arithmetic', () => {
  for (const f of [plain, cached, reduce]) assert.deepEqual(discover(f), expected);
  for (const f of [maximum, reduceMax]) assert.deepEqual(discover(f), {...expected, kind:'max'});
  assert.deepEqual(discoverScore((bid, x) => bid.fee + bid.units*x, 'min'), expected);
  const nested = (row,k) => { const fee=row.tax*row.fee; return fee - (row.units + 1) * (-k); };
  assert.deepEqual(discoverScore(nested,'min').fields, ['tax','fee','units']);
});
test('first-index winners agree for all ordered pairs of small signed lines with ties', () => {
  const lines=[];
  for(let f=-2;f<=2;++f) for(let u=-2;u<=2;++u) lines.push({fee:f,units:u});
  for(const a of lines) for(const b of lines) for(let x=-3;x<=3;++x) {
    const rows=[a,b,b], ca=a.fee+a.units*x, cb=b.fee+b.units*x;
    for(const fn of [plain,cached,reduce]) assert.equal(fn(rows,x), +(cb<ca));
    for(const fn of [maximum,reduceMax]) assert.equal(fn(rows,x), +(cb>ca));
  }
});
test('refuses changes to ties, control flow, cached updates and row provenance', () => {
  for (const f of [
    (a,t)=>a.reduce((w,r,i)=>r.x<=a[w].x?i:w,0),
    (a,t)=>a.reduce((w,r,i)=>r.x<a[w].x?w:i,0),
    (a,t)=>a.reduce((w,r,i)=>r.x<a[w].x?i:w,1),
    (a,t)=>a.reduce((w,r,i)=>r.x+a[w].y<a[w].x+a[w].y?i:w,0),
    (a,t)=>a.reduce((w,r,i)=>r.x<a[w].y?i:w,0),
    (a,t)=>a.reduce((w,r,i)=>r.x<a[i].x?i:w,0),
    (a,t)=>a.reduce((w,t,i)=>t.x<a[w].x?i:w,0),
    (a,t)=>{let w=0;for(let i=1;i<a.length;i+=2)if(a[i].x<a[w].x)w=i;return w},
    (a,t)=>{let w=0;for(let i=1;i<a.length;i++)if(a[i].x<a[w].x)w=i;return a[w]},
    (a,t)=>{let w=0;let b=a[0].x;for(let i=1;i<a.length;i++)if(a[i].x<b){w=i;b=a[i].y}return w},
    (a,t)=>{let w=0;let b=a[0].x;for(let i=1;i<a.length;i++)if(a[i].x<b){w=i}return w},
    (a,t)=>{let w=0;let b=a[0].y;for(let i=1;i<a.length;i++)if(a[i].x<b){w=i;b=a[i].x}return w},
    (a,t)=>{const cost = t => t.x+t.y*t;let w=0;for(let i=1;i<a.length;i++)if(cost(a[i])<cost(a[w]))w=i;return w},
  ]) assert.equal(discover(f).kind,'unsupported', f.toString());
});
test('never executes the supplied program and never accepts a closure as an affine score', () => {
  let counter = 0;
  for (const f of [
    (r,x)=>{counter++;return r.b*x},
    (r,x)=>r.q*x*x,
    (r,x)=>r.q*(x-1)*(x+1),
    (r,x)=>r.q+counter,
    (r,x)=>r[x],
    (r,x)=>r.q/2,
    (r,x)=>r?.q,
    (r,x)=>Math.abs(r.q),
    (r,x)=>r.q+0.1,
    (r,x)=>{const dead=r.bad+1;return r.q*x},
    (r,x=0)=>r.q+x,
    async (r,x)=>r.q+x,
    function* (r,x) { yield r.q*x },
    plain.bind(null),
    Math.max
  ]) assert.equal(discoverScore(f,'min').kind,'unsupported',f.toString());
  assert.equal(counter, 0);
  assert.equal(discoverScore((r,x)=>r.q*x,'lowest').kind,'unsupported');
});
