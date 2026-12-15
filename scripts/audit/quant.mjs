// Check extreme coordinates, historical loss limits, proof integrity and independent error boxes.
import assert from 'node:assert/strict'
import { compileHedge, stressHull, verifyRegret, hedgeRows, compileCappedHedge, checkRegretBox } from '@twigjs/decision/quant'
const stats = { books: 0, fees: 0, deadlines: 0, noEligible: 0, proofs: 0, spans: 0, tampered: 0, boxCandidateChecks: 0, boxes: 0, matrices: 0, hulls: 0 }
let seed = 2948172

function pick(n) { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return Math.floor((seed / 2 ** 32) * n) }

function worst(costs, eligible) {
  if (!eligible.length) return { winner: null }
  const oracles = costs[0].map((_, s) => eligible.reduce((a, b) => costs[a][s] <= costs[b][s] ? a : b))
  let regrets = new Map()
  for (const i of eligible) {
    let max = 0n
    for (let j = 0; j < oracles.length; j++) {
      const d = costs[i][j] - costs[oracles[j]][j]
      if (d > max) max = d
    }
    regrets.set(i, max)
  }
  const winner = eligible.reduce((i, j) => regrets.get(i) <= regrets.get(j) ? i : j)
  return { winner, oracles, regrets }
}

function verify(book, shocks, domain, cap) {
  const [lo, hi] = domain
  stats.books++
  let uncapped = compileHedge(book, shocks, domain)
  let limited = compileCappedHedge(book, shocks, domain, cap)
  let rows = hedgeRows(book, shocks)
  const base = book.map(r => shocks.map(([x, y]) => BigInt(r.fixed) + BigInt(x) * BigInt(r.exposure[0]) + BigInt(y) * BigInt(r.exposure[1])))
  for (let i = 0; i < rows.length; i++) assert.deepEqual(rows[i].losses.map(BigInt), base[i])
  const proof = uncapped.certificate()
  assert(verifyRegret(rows, domain, proof))
  stats.proofs++; stats.spans += proof.length
  for (const span of proof) {
    span.winner = (span.winner + 1) % book.length
    assert(!verifyRegret(rows, domain, proof))
    span.winner = (span.winner + book.length - 1) % book.length
    stats.tampered++
  }
  const fees = new Set([lo, hi])
  if (hi - lo <= 200) for (let x = lo; x <= hi; x++) fees.add(x)
  else for (let j = 0; j < 6; j++) fees.add(lo + pick(hi - lo + 1))
  for (const r of [uncapped.intervals(), limited.intervals(), proof]) {
    let next = lo
    for (const p of r) {
      assert.equal(p.lo, next)
      next = p.hi + 1
      fees.add(p.lo)
      fees.add(p.hi)
      fees.add(p.lo + Math.floor((p.hi - p.lo) / 2))
    }
    assert.equal(next, hi + 1)
  }
  for (let i = 0; i < book.length; i++) {
    let max = base[i].reduce((a, b) => a >= b ? a : b)
    if (max > BigInt(cap) || book[i].turnover === 0) continue
    const until = Number((BigInt(cap) - max) / BigInt(book[i].turnover))
    if (until >= lo && until < hi) { stats.deadlines++; fees.add(until); fees.add(until + 1) }
  }
  const all = book.map((_, i) => i)
  for (const x of fees) {
    stats.fees++
    const cost = base.map((r, i) => r.map(v => v + BigInt(x) * BigInt(book[i].turnover)))
    const subset = all.filter(i => cost[i].every(v => v <= BigInt(cap)))
    const direct = worst(cost, all)
    const screened = worst(cost, subset)
    const why = uncapped.explain(x)
    assert.equal(why.winner, direct.winner)
    assert.equal(why.oracle, direct.oracles[why.scenario])
    assert.equal(BigInt(why.regret), direct.regrets.get(why.winner))
    assert.equal(uncapped.winner(x), direct.winner)
    assert.equal(limited.winner(x), screened.winner)
    assert.deepEqual(limited.eligible(x), subset)
    assert.equal(limited.intervals().find(p => p.lo <= x && x <= p.hi).winner, screened.winner)
    if (!subset.length) stats.noEligible++
    let span = proof.find(p => p.lo <= x && x <= p.hi)
    assert.equal(span.winner, direct.winner)
    for (const i of all) {
      const { oracle, scenario } = span.witnesses[i]
      assert.equal(cost[i][scenario] - cost[oracle][scenario], direct.regrets.get(i))
    }
  }
}
const N = Number.MAX_SAFE_INTEGER
for (let t = 0; t < 5000; t++) {
  let n = 2 + pick(6), m = 1 + pick(16)
  let x = 2 ** 31 - 1
  let d = [[x - pick(50), x], [0, x], [1, 1], [1, 32], [0, 49]][t % 5]
  let shocks = Array.from({ length: m }, () => { let p = N - pick(100); return [p, p -(t % 4 === 0 ? 5 : pick(61))] })
  const book = Array.from({ length: n }, (_, i) => {
    const a = (pick(15) - 7) * 2 ** 39 + pick(100)
    return { name: String(i), exposure: [a, -a], fixed: (pick(31) - 15) * 2 ** 42 + pick(5), turnover: t % 3 === 0 ? pick(4) : pick(100000) }
  })
  if (t % 3 === 0) book[1] = { ...book[0] }
  let cap = (pick(81) - 40) * 2 ** 42
  if (t % 2 === 0) {
    const r = book[pick(n)]
    const max = shocks.map(([a, b]) => (a - b) * r.exposure[0] + r.fixed).reduce((a, b) => a > b ? a : b)
    cap = max + (d[0] + pick(d[1] - d[0] + 1)) * r.turnover
  }
  verify(book, shocks, d, cap)
}
const order = (a, b) => a - b

function bruteHull(shocks) {
  const ids = []
  for (let i = 0; i < shocks.length; i++) if (!ids.some(j => shocks[i][0] === shocks[j][0] && shocks[i][1] === shocks[j][1])) ids.push(i)
  if (ids.length < 3) return ids
  const q = shocks.map(p => p.map(BigInt))
  return ids.filter(i => ids.some(j => {
    if (i === j) return false
    const x = q[j][0] - q[i][0], y = q[j][1] - q[i][1], size = x * x + y * y
    return ids.every(k => {
      const u = q[k][0] - q[i][0], v = q[k][1] - q[i][1]
      const det = x * v - y * u
      if (det > 0n) return true
      if (det < 0n) return false
      const dot = u * x + v * y
      return dot >= 0n && dot <= size
    })
  }))
}
for (let bits = 1; bits < 2 ** 16; bits++) {
  const shifts = []
  for (let i = 0; i < 16; i++) if ((bits >> i) & 1) {
    const p = [N -(i & 3), -N + (i >> 2)]
    shifts.push(p)
    if (i % 3 === 1) shifts.push(p)
  }
  assert.deepEqual(stressHull(shifts).sort(order), bruteHull(shifts))
  stats.hulls++
}

function box(bounds) {
  const n = bounds.length, m = bounds[0].length, all = bounds.map((_, i) => i)
  const values = bounds.map(r => r.map(() => 0n))
  let wins = new Set()
  function visit(j) {
    if (j === n * m) { wins.add(worst(values, all).winner); stats.matrices++; return }
    const i = Math.floor(j / m), s = j % m, [lo, hi] = bounds[i][s]
    for (let v = lo; v <= hi; v++) { values[i][s] = BigInt(v); visit(j + 1) }
  }
  visit(0)
  stats.boxes++
  for (const i of all) {
    const r = checkRegretBox(i, bounds)
    assert.equal(r.stable, wins.size === 1 && wins.has(i))
    stats.boxCandidateChecks++
    if (r.stable) { assert.equal(r.counterexample, null); continue }
    const { winner, losses } = r.counterexample
    assert.notEqual(winner, i)
    assert.equal(worst(losses.map(r => r.map(BigInt)), all).winner, winner)
    for (const j of all) for (let s = 0; s < m; s++) assert(bounds[j][s].includes(losses[j][s]))
  }
}
const pairs = [[-1, -1], [-1, 0], [-1, 1], [0, 0], [0, 1], [1, 1]]
for (let t = 0; t < 6 ** 6; t++) {
  let k = t
  const bounds = Array.from({ length: 3 }, () => Array.from({ length: 2 }, () => { let j = k % 6; k = Math.trunc(k / 6); return pairs[j] }))
  box(bounds)
}
for (let t = 0; t < 500; t++) {
  const n = 2 + pick(5), m = 1 + pick(4), scale = 2 ** 49 - 10
  const points = Array.from({ length: m }, () => pick(2) ? -scale : scale)
  let remaining = 8
  box(Array.from({ length: n }, () => points.map(v => {
    const a = v + pick(8) - 4
    const width = remaining ? pick(3) : 0
    if (width > 0) remaining--
    return [a, a + width]
  })))
}
export default stats
