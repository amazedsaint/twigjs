// A fresh exposure arrives every day. One hedge lot reduces the two-year
// loss sensitivity by $40 per bp or the ten-year sensitivity by $60 per bp.
import { readFileSync } from 'node:fs'

export const hedges = []
for (let front = 0; front <= 2; front++) for (let back = 0; back <= 2; back++) {
  hedges.push({
    name: front + ' short-end + ' + back + ' long-end lots',
    turnover: front + back,
    exposure: [80 - 40 * front, 120 - 60 * back]
  })
}
export const fees = [0, 1500]
const csv = readFileSync(new URL('./treasury-2025.csv', import.meta.url), 'utf8')
const levels = csv.trim().split(/\r?\n/).slice(1).map(line => {
  const [date, , , , two, , ten] = line.split(',')
  return { date, two: Number(two), ten: Number(ten) }
})
export const dates = levels.slice(1).map(r => r.date)
export const moves = levels.slice(1).map((r, i) => [r.two - levels[i].two, r.ten - levels[i].ten])

export function realized([two, ten], fee) {
  return hedges.map(h => two * h.exposure[0] + ten * h.exposure[1] + fee * h.turnover)
}
