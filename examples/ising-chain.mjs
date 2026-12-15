// Which way should the last spin point in a classical Ising chain?
// Background on zero-temperature transfer matrices in a random field:
// Hamasaki and Nishimori (2004), https://doi.org/10.1143/JPSJ.73.1490
import assert from 'node:assert/strict'
import { compileSwitchHistory } from '@twigjs/decision/quant'

// Five local fields, six spins. The last spin feels only its neighbor.
// Find the lowest energy for each possible setting of that last spin.
function groundStates(fields, coupling) {
  const minimum = [Infinity, Infinity]
  for (let mask = 0; mask < 64; mask++) {
    let energy = 0
    for (let i = 0; i < 5; i++) {
      const spin = (mask >> i) & 1 ? 1 : -1
      const next = (mask >> (i + 1)) & 1 ? 1 : -1
      energy -= fields[i] * spin + coupling * spin * next
    }
    const last = mask >> 5
    minimum[last] = Math.min(minimum[last], energy)
  }
  return minimum
}

// Write a = (spin + 1) / 2. Then a field rewards a = 1, and opposite
// neighbors pay one switching penalty, since |a - b| = (1 - spin*next)/2.
// Up to a constant, the reward is -energy/2. The initial spin is free.
const fields = [2, -1, 2, -2, 1]
const [minus, plus] = groundStates(fields, 2)
const [score] = compileSwitchHistory(fields, [2], [5]).scores(5)
assert.deepEqual([minus, plus, score], [-10, -12, 1])
console.log('Last spin −1 gives', minus, 'and +1 gives', plus, 'so +1 wins by', 2 * score, 'energy units.')

// Enumerate every five-field sequence over the integers from −2 to 2.
const couplings = [1, 2, 3, 4, 5]
let checked = 0
for (let code = 0; code < 5 ** 5; code++) {
  const values = Array.from({ length: 5 }, (_, i) => Math.floor(code / 5 ** i) % 5 - 2)
  const scores = compileSwitchHistory(values, couplings, [5]).scores(5)
  for (const [j, p] of couplings.entries()) {
    const [negative, positive] = groundStates(values, p)
    assert.equal(2 * scores[j], negative - positive)
    checked++
  }
}
console.log('Checked', checked, 'energy differences across', checked * 64, 'spin configurations.')
