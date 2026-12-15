import { compileVector } from '../../dist/index.js'

// This fixture is the unquoted palmerpenguins CSV pinned in NOTICE.md.
// Retain the source row numbers even when a measurement is missing.
const names = ['Adelie', 'Chinstrap', 'Gentoo']
function observations(csv) {
  const rows = []
  for (const [i, line] of csv.trim().split(/\r?\n/).slice(1).entries()) {
    const [species, , length, depth, , , , year] = line.split(',')
    if (length === 'NA' || depth === 'NA') continue
    if (!names.includes(species) || !Number.isInteger(10 * length) ||
        !Number.isInteger(10 * depth)) throw Error('Unexpected observation at ' + (i + 1))
    rows.push({ id: i + 1, species, year: Number(year), length: 10 * length, depth: 10 * depth })
  }
  return rows
}

// Round each coordinate mean to one tenth of a millimeter. The 2009 birds
// play no part in building the profiles. Ties follow the order in names.
function profile(species, rows) {
  const group = rows.filter(r => r.species === species && r.year < 2009)
  const mean = key => Math.round(group.reduce((sum, r) => sum + r[key], 0) / group.length)
  const length = mean('length'), depth = mean('depth')
  return { species, count: group.length, length, depth, norm: length ** 2 + depth ** 2 }
}

export function audit(csv) {
  const birds = observations(csv)
  const centers = names.map(name => profile(name, birds))

  // In squared distance the query's own squared length and depth are the
  // same for each species. Subtract them before handing the score to TwigJS.
  const closest = compileVector(
    (c, p) => c.norm - 2 * (c.length * p.length + c.depth * p.depth),
    centers, { length: 400, depth: 180 },
    { domain: { length: [0, 1000], depth: [0, 500] } }
  )

  const records = []
  for (const bird of birds.filter(r => r.year === 2009)) {
    const { length, depth } = bird
    closest.setInputs({ length, depth })
    const result = closest.stability({
      length: [length - 5, length + 5],
      depth: [depth - 5, depth + 5]
    })

    // Independently compare ordinary squared distances at every grid point.
    // The ±0.5 mm window is a sensitivity question, not an instrument rating.
    const grid = []
    for (let d = depth - 5; d <= depth + 5; d++) {
      const row = []
      for (let l = length - 5; l <= length + 5; l++) {
        const distances = centers.map(c => (c.length - l) ** 2 + (c.depth - d) ** 2)
        const direct = distances.indexOf(Math.min(...distances))
        closest.setInputs({ length: l, depth: d })
        if (closest.winner() !== direct) throw Error('Distance mismatch on row ' + bird.id)
        row.push(names[direct])
      }
      grid.push(row)
    }
    const match = grid[5][5]
    const changes = grid.flat().filter(name => name !== match).length
    if (names[result.winner] !== match || result.stable !== (changes === 0)) {
      throw Error('Stability mismatch on row ' + bird.id)
    }
    if (!result.stable) {
      const { inputs, winner } = result.counterexample
      const observed = grid[inputs.depth - depth + 5]?.[inputs.length - length + 5]
      if (observed !== names[winner] || observed === match) throw Error('Invalid reversal')
    }
    records.push({ ...bird, match, changes, stable: result.stable, grid })
  }
  return { centers, records }
}
