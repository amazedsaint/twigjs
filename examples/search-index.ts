import { compileScore } from '../dist/index.js'

// A shopper taps one filter at a time. Each row number is a product ID.
// Count Set.has and Map.get/set calls. This doesn't measure time or memory.
const launch = [
  'trail blue wide', 'trail green wide', 'road blue wide',
  'road blue narrow', 'road green narrow', 'trail red narrow'
].map(labels => new Set(labels.split(' ')))
const expanded = [...launch, new Set(['trail', 'blue', 'narrow']), new Set(['road', 'red', 'wide'])]

function plans(rows: Set<string>[]) {
  // Build one posting list per tag. Look up every membership and insert each new tag once.
  const tags = rows.flatMap(row => [...row])
  return [
    { build: 0, perQuery: rows.length }, // Scan first on a tie.
    { build: tags.length + new Set(tags).size, perQuery: 1 }
  ]
}

const search = compileScore(
  (plan: { build: number; perQuery: number }, q: number) => plan.build + plan.perQuery * q,
  [plans(launch)], 5, { domain: [0, 24] }
)

function verify(rows: Set<string>[], firstIndex: number) {
  const postings = new Map<string, number[]>()
  let indexed = 0, scanned = 0
  rows.forEach((tags, id) => {
    for (const tag of tags) {
      let ids = postings.get(tag)
      indexed++
      if (!ids) {
        ids = []
        postings.set(tag, ids)
        indexed++
      }
      ids.push(id)
    }
  })

  const ranges = search.intervals(0)
  if (!ranges || ranges.length !== 2 || ranges[0].lo !== 0 || ranges[0].hi !== firstIndex - 1 ||
      ranges[1].lo !== firstIndex || ranges[1].hi !== 24) throw Error('Wrong search intervals')

  const taps = [...postings.keys(), 'purple'] // Include a filter with no matches.
  let fifth = ''
  for (let q = 0; q <= 24; q++) {
    if (q > 0) {
      const tag = taps[(q - 1) % taps.length]
      const matches: number[] = []
      rows.forEach((tags, id) => {
        scanned++
        if (tags.has(tag)) matches.push(id)
      })
      const ids = postings.get(tag) ?? []
      indexed++
      if (ids.join() !== matches.join()) throw Error('Different IDs for ' + tag)
    }
    search.setRate(q)
    const winner = Number(indexed < scanned)
    if (search.winner(0) !== winner || ranges[Number(q >= firstIndex)].winner !== winner) {
      throw Error('Wrong plan at ' + q + ' queries')
    }
    if (q === 5) fifth = `Five filters on ${rows.length} products. Scan ${scanned} calls, index ${indexed}.`
  }
  return fifth + ' The index wins from filter ' + firstIndex + '.'
}

const before = verify(launch, 6)
search.replace(0, plans(expanded))
const after = verify(expanded, 5)
console.log(before)
console.log(after)
