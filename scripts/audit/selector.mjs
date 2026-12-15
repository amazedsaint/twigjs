// Enumerate cached-score loop forms, including stale reads that must fall back.
import { compile, discover } from '@twigjs/decision'
import assert from 'node:assert/strict'
const lines = []
for (let fixed = -1; fixed <= 1; fixed++) for (let units = -1; units <= 1; units++) lines.push({ fixed, units })
const groups = lines.flatMap(a => lines.flatMap(b => lines.map(c => [a, b, c])))
const totals = { accepted: 0, refused: 0, wrongIfOptimized: 0, acceptedInputs: 0, rejectedInputs: 0 }
for (const lhs of ['best', 'i', 'previous'])
for (const rhs of ['best', 'i', 'previous'])
for (const after of [true, false])
for (const maximize of [true, false])
for (const reversed of [true, false])
for (const helper of [true, false])
for (const escaped of [true, false]) {
  const fields = (which, key) => which === 'previous' ? 'previous' + key : 'rows[' + (which === 'best' && escaped ? 'b\\u0065st' : which) + '].' + key
  const read = (a, b) => helper && a === b && a !== 'previous' ? 'cost(rows[' + a + '])' : fields(a, 'fixed') + '+' + fields(b, 'units') + '*x'
  const candidate = read('i', 'i')
  const op = (maximize !== reversed) ? '>' : '<'
  const change = 'v=' + read(lhs, rhs) + ';'
  const loop = (helper ? 'const cost=r=>r.fixed+r.units*x;' : '')
    + 'let best=0;let v=' + read('best', 'best') + ';'
    + 'for(let i=1;i<rows.length;i++){'
    + (lhs === 'previous' ? 'const previousfixed=rows[best].fixed;' : '')
    + (rhs === 'previous' ? 'const previousunits=rows[best].units;' : '')
    + 'if(' + (reversed ? 'v' + op + candidate : candidate + op + 'v') + '){'
    + (after ? 'best=i;' + change : change + 'best=i;') + '}}return best;'
  const fn = Function('rows', 'x', loop)
  const accepted = [lhs, rhs].every(r => r === 'i' || (after && r === 'best'))
  const discovery = discover(fn)
  assert.equal(discovery.kind, accepted ? (maximize ? 'max' : 'min') : 'unsupported', JSON.stringify({ loop, discovery }))
  if (accepted) totals.accepted++; else totals.refused++
  const q = compile(fn, groups, 0, { strategy: 'pages', domain: [-3, 3] })
  assert.equal(q.stats().retained, accepted ? groups.length : 0)
  let mismatch = false
  for (let x = -3; x <= 3; x++) {
    q.setRate(x)
    for (let i = 0; i < groups.length; i++) {
      const rows = groups[i]
      const values = rows.map(r => r.fixed + r.units * x)
      const expected = values.indexOf((maximize ? Math.max : Math.min)(...values))
      const native = fn(rows, x)
      if (expected !== native) mismatch = true
      assert.equal(q.winner(i), native)
      if (accepted) totals.acceptedInputs++; else totals.rejectedInputs++
    }
  }
  if (mismatch) totals.wrongIfOptimized++
  assert.equal(mismatch, !accepted, loop)
}
export default totals
