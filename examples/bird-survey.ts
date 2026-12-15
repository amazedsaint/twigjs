import { compileScore } from '../dist/index.js'

// A field team can revisit two sites. These fictional checklists record
// species IDs. Count an ID once even if both sites saw it. Four species
// are on this year's watch list. Does giving them more weight change the trip?
const sites = [
  { site: 'Grove', hours: 3, ids: 'ABCDEF' },
  { site: 'Lake', hours: 3, ids: 'GHIJKP' },
  { site: 'Reeds', hours: 4, ids: 'AGHIQR' },
  { site: 'Fen', hours: 2, ids: 'ABGHPS' },
  { site: 'Hill', hours: 2, ids: 'ABCDPQ' }
]
const watch = 'PQRS'
const pairs = sites.flatMap((a, i) => sites.slice(i + 1).map(b => {
  const union = new Set(a.ids + b.ids)
  const priority = [...union].filter(id => watch.includes(id)).length
  return { a, b, priority, ordinary: union.size - priority }
}))
const budgets = [6, 5]
const choices = budgets.map(hours => pairs.filter(p => p.a.hours + p.b.hours <= hours))
const value = (p: typeof pairs[number], weight: number) => p.ordinary + p.priority * weight
const survey = compileScore(value, choices, 3, { kind: 'max', domain: [1, 12] })

// Independent check. Visit each species in the catalog, then ask whether
// either checklist contains it. Try every pair, retaining the first on a tie.
const catalog = 'ABCDEFGHIJKPQRS'
const report: string[] = []
for (const [group, hours] of budgets.entries()) {
  const schedule = survey.intervals(group)
  if (!schedule) throw Error('Expected exact priority ranges')
  for (let weight = 1; weight <= 12; weight++) {
    let best = -1, route = ''
    for (let i = 0; i < sites.length; i++) {
      for (let j = i + 1; j < sites.length; j++) {
        const a = sites[i], b = sites[j]
        if (a.hours + b.hours > hours) continue
        let score = 0
        for (const id of catalog) {
          if (a.ids.includes(id) || b.ids.includes(id)) score += watch.includes(id) ? weight : 1
        }
        if (score > best) { best = score; route = a.site + ' + ' + b.site }
      }
    }
    survey.setRate(weight)
    const winner = survey.winner(group)
    const p = choices[group][winner]
    const ranges = schedule.filter(r => r.lo <= weight && weight <= r.hi)
    if (p.a.site + ' + ' + p.b.site !== route || value(p, weight) !== best ||
        ranges.length !== 1 || ranges[0].winner !== winner) throw Error('Incorrect site coverage')
    if (weight === ranges[0].lo) report.push(`${hours} hours, weight ${weight}–${ranges[0].hi}: ${route}`)
  }
}
console.log(report.join('\n'))
