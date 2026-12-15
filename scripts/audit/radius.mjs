// Exhaustive integer perturbations followed by random and boundary stress cases.
import assert from 'node:assert/strict'
import { regretRadius, checkRegretBox } from '@twigjs/decision/quant'
let seed = 21866515, levels = 2 ** 49
const pick = n => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return Math.floor(n * seed / 2 ** 32) }

function exact(losses) {
  const costs = losses.map(row => row.map(BigInt))
  const regrets = costs.map(row => row.map((v, s) => v - costs.map(r => r[s]).reduce((a, b) => a < b ? a : b)).reduce((a, b) => a > b ? a : b))
  return regrets.indexOf(regrets.reduce((a, b) => a < b ? a : b))
}
const stats = { matrices: 0, perturbations: 0, exhaustive: 0, independentBoxes: 0, boundaryBoxes: 0 }

function check(losses) {
  const { winner, radius, counterexample: alt } = regretRadius(losses)
  assert.equal(winner, exact(losses))
  assert(Number.isInteger(radius) && radius >= 0 && radius <= levels)
  assert.notEqual(winner, alt.winner)
  assert.equal(alt.winner, exact(alt.losses))
  const delta = Math.max(...alt.losses.flatMap((row, i) => row.map((v, s) => Math.abs(losses[i][s] - v))))
  assert.equal(delta, radius + 1)
  stats.matrices++
  return { winner, radius }
}
// No box check is used for these small cases.
for (const [n, m] of [[2, 2], [3, 2], [2, 3]]) {
  const per = 3 ** (n * m)
  for (let t = 0; t < per; t++) {
    let rem = t
    const mat = Array.from({ length: n }, () => Array.from({ length: m }, () => {
      const x = rem % 3 - 1
      rem = Math.floor(rem / 3)
      return x
    }))
    const { winner, radius } = check(mat)
    assert(radius === 0 || radius === 1)
    let first = 2
    const moved = mat.map(row => row.slice())
    for (let z = 0; z < per; z++) {
      let x = z
      for (let i = 0; i < n; i++) for (let s = 0; s < m; s++) {
        moved[i][s] = mat[i][s] + x % 3 - 1
        x = Math.floor(x / 3)
      }
      if (exact(moved) !== winner) first = 1
      stats.perturbations++
    }
    assert.equal(radius, first - 1)
    stats.exhaustive++
  }
}
for (let t = 0; t < 15000; t++) {
  const n = 2 + pick(10), m = 1 + pick(8)
  const mat = Array.from({ length: n }, () => Array.from({ length: m }, () => t % 5 === 0 ? (pick(2) ? 1 : -1) * (levels - pick(10)) : pick(2 ** 46) - 2 ** 45))
  if (t % 17 === 0) mat[0] = mat[1].slice()
  const { winner, radius } = check(mat)
  if (t % 5) for (const r of [radius, radius + 1]) {
    const bounds = mat.map(row => row.map(v => [v - r, v + r]))
    assert.equal(checkRegretBox(winner, bounds).stable, r === radius)
    stats.independentBoxes++
  } else {
    // Independently enumerate all low or high endpoints for 2x3 limit cases.
    if (n * m <= 10) for (const r of [radius, radius + 1]) {
      let stable = true
      for (let mask = 0; mask < (1 << (n * m)); mask++) {
        const moved = mat.map((row, i) => row.map((v, s) => v + ((mask >> (m * i + s)) & 1 ? r : -r)))
        if (exact(moved) !== winner) stable = false
      }
      assert.equal(stable, r === radius)
      stats.boundaryBoxes++
    }
  }
}
export default stats
