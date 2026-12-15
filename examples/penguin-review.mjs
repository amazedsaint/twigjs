// Would a small change to the recorded bill measurements change which profile
// appears first in a field notebook? Run the same audit as the interactive map.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { audit } from './playground/penguin-model.js'

const csv = readFileSync(new URL('./data/penguins.csv', import.meta.url))
assert.equal(createHash('sha256').update(csv).digest('hex'),
  'f204db2c753b0937caac3cb35258562c14f073e4bbc76be24b4c51ce22767a93')
const { records, centers } = audit(csv.toString())
assert.deepEqual(centers.map(c => [c.species, c.count, c.length, c.depth]), [
  ['Adelie', 99, 387, 185], ['Chinstrap', 44, 487, 185], ['Gentoo', 80, 470, 148]
])

const summary = [true, false].map(stable => {
  const group = records.filter(r => r.stable === stable)
  const agree = group.filter(r => r.species === r.match).length
  return { stable, agree, disagree: group.length - agree }
})
assert.equal(records.length, 119)
assert.deepEqual(summary, [
  { stable: true, agree: 90, disagree: 11 },
  { stable: false, agree: 4, disagree: 14 }
])
const one = records.find(r => r.id === 110)
const two = records.find(r => r.id === 112)
assert.deepEqual([one.length, one.depth, one.match, one.species, one.changes, one.grid[0][10]],
  [432, 190, 'Adelie', 'Adelie', 1, 'Gentoo'])
assert.deepEqual([two.length, two.depth, two.match, two.species, two.changes],
  [456, 203, 'Chinstrap', 'Adelie', 0])

console.log('Bill measurements from 2009. Checked', records.length * 121, 'points.')
console.table(summary)
console.log('Row 110 changes at only one point. Row 112 stays the same and disagrees with the label.')
