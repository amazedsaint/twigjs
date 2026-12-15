// Stress interval construction. An optional second build runs in the same process.
// Usage: node bench/intervals.mjs ../twigjs-old/dist/index.js
import { deepStrictEqual, equal } from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { compileScore } from '../dist/index.js'

const size = 4096, domain = [0, size - 1]
const score = (row, x) => row.base + row.slope * x
const old = process.argv[2] ? await import(pathToFileURL(process.argv[2]).href) : null

// Each input trace gets a second, independently shuffled table halfway through.
// The two-winner case has many parallel lines. In the other, subtract x² from
// (x - center)². A different row wins at every integer in the domain.
function rowsFor(dense, version) {
  const rows = Array.from({ length: size }, (_, i) => dense
    ? { base: i * i, slope: -2 * i }
    : { base: i === 0 ? 0 : 2000 + version * 200 + i, slope: i === 0 ? 1 : 0 })
  let seed = 501 + version
  for (let i = size - 1; i > 0; i--) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    const j = Math.floor((seed / 2 ** 32) * (i + 1))
    const t = rows[i]
    rows[i] = rows[j]
    rows[j] = t
  }
  return rows
}

function scan(rows, x) {
  let best = 0, cost = score(rows[0], x)
  for (let i = 1; i < rows.length; i++) {
    const c = score(rows[i], x)
    if (c < cost) { best = i; cost = c }
  }
  return best
}

// Give a programmer who knows each generator a chance to exploit it directly.
function specialized(rows, dense) {
  if (dense) {
    const index = new Int32Array(size)
    for (let i = 0; i < rows.length; i++) index[-rows[i].slope / 2] = i
    return x => index[x]
  }
  let rising = 0, flat = -1
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].slope === 1) rising = i
    else if (flat < 0 || rows[i].base < rows[flat].base) flat = i
  }
  const crossing = rows[flat].base
  return x => x === crossing ? Math.min(rising, flat) : x < crossing ? rising : flat
}

function sdk(compile) {
  return (tables, out) => {
    const q = compile(score, [tables[0]], 0, { domain, strategy: 'pages' })
    for (let v = 0; v < tables.length; v++) {
      if (v) q.replace(0, tables[v])
      for (let x = 0; x < size; x++) {
        q.setRate(x)
        out[v * size + x] = q.winner(0)
      }
    }
    equal(q.stats().built, tables.length)
  }
}

function measure(dense) {
  const tables = [rowsFor(dense, 0), rowsFor(dense, 1)]
  const methods = {
    scan(tables, out) {
      for (let v = 0; v < tables.length; v++) {
        for (let x = 0; x < size; x++) out[v * size + x] = scan(tables[v], x)
      }
    },
    specialized(tables, out) {
      for (let v = 0; v < tables.length; v++) {
        const winner = specialized(tables[v], dense)
        for (let x = 0; x < size; x++) out[v * size + x] = winner(x)
      }
    },
    current: sdk(compileScore),
    ...(old ? { previous: sdk(old.compileScore) } : {})
  }
  const expected = new Int32Array(size * 2)
  methods.scan(tables, expected)
  const winners = dense ? size : 2
  equal(new Set(expected.subarray(0, size)).size, winners)
  const order = Object.keys(methods)
  const ms = Object.fromEntries(order.map(key => [key, []]))
  for (let trial = -2; trial < 9; trial++) {
    order.push(order.shift())
    for (const key of order) {
      const out = new Int32Array(size * 2).fill(-1)
      const start = performance.now()
      methods[key](tables, out)
      const elapsed = performance.now() - start
      deepStrictEqual(out, expected)
      if (trial >= 0) ms[key].push(elapsed)
    }
  }
  const medianMs = Object.fromEntries(order.map(key => [key, [...ms[key]].sort((a,b) => a-b)[4]]))
  return { winners, medianMs, ms }
}

console.log(JSON.stringify({
  node: process.version, platform: process.platform, arch: process.arch, rows: size,
  reads: size * 2, replacements: 1, cases: [measure(false), measure(true)]
}, null, 2))
