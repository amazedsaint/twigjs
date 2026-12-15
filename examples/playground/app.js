import { compile } from '../../dist/index.js'

// Amounts are in cents. The returned index is the only observable we cache.
function cheapest(bids, rate) {
  let best = 0
  for (let i = 1; i < bids.length; i++) {
    const cost = bids[i].fee + bids[i].kg * rate
    const incumbent = bids[best].fee + bids[best].kg * rate
    if (cost < incumbent) best = i
  }
  return best
}

const byId = id => document.getElementById(id)
const names = ['Box', 'Compact']
const money = cents => '$' + (cents / 100).toFixed(2)
const slider = byId('rate')
const discount = byId('discount')
const max = Number(slider.max)
const bids = () => [{ fee: discount.checked ? 700 : 1000, kg: 4 }, { fee: 1600, kg: 2 }]
let rows, quotes

// Keep the cost chart independent of the optimizer. Only the shaded range
// comes from TwigJS. Positions map cents directly to SVG coordinates.
function chart(rate, {lo, hi, winner}) {
  const x = r => 44 + r / max * 452
  const y = cost => 230 - cost / 3500 * 210
  const cost = (bid, r) => bid.fee + bid.kg * r
  const fills = ['var(--green)', 'var(--violet)']
  const line = (x1, y1, x2, y2, stroke, extra = '') =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" ${extra}/>`
  const tick = (px, py, value, anchor = 'middle') =>
    `<text x="${px}" y="${py}" text-anchor="${anchor}">${value}</text>`
  const svg = [
    `<rect x="${x(lo)}" y="20" width="${x(hi)-x(lo)}" height="210" fill="${fills[winner]}" opacity=".09"/>`
  ]
  for (let amount = 0; amount <= 3000; amount += 1000) {
    svg.push(line(x(0), y(amount), x(max), y(amount), '#d4dcd6'))
    svg.push(tick(36, y(amount) + 5, '$' + amount / 100, 'end'))
  }
  for (let r = 0; r <= max; r += 100) {
    svg.push(tick(x(r), 255, '$' + r / 100))
  }
  svg.push(line(x(rate), 14, x(rate), 230, '#253b34', 'stroke-dasharray="3 4" stroke-width="1.5"'))
  // Draw the current winner last so ties have a consistent visible marker.
  for (const i of [1 - winner, winner]) {
    const bid = rows[i]
    const amount = cost(bid, rate)
    svg.push(line(x(0), y(cost(bid, 0)), x(max), y(cost(bid, max)), fills[i], 'stroke-width="3"'))
    svg.push(`<circle cx="${x(rate)}" cy="${y(amount)}" r="5.5" fill="${fills[i]}" stroke="white" stroke-width="2"/>`)
  }
  byId('chart').innerHTML = svg.join('')
}

function render() {
  const rate = Number(slider.value)
  quotes.setRate(rate)
  const decision = quotes.explain(0)
  const { winner, lo, hi, below, above } = decision
  if (lo === null) throw Error('Expected an exact score interval for this example')
  const other = 1 - winner
  const totals = rows.map(row => row.fee + row.kg * rate)
  const gap = totals[other] - totals[winner]
  const reversal = below ?? above  // There are only two bids and one crossing.
  const tie = (rows[1].fee - rows[0].fee) / (rows[0].kg - rows[1].kg)

  slider.setAttribute('aria-valuetext', money(rate) + ' per kilogram')
  byId('price').textContent = money(rate)
  byId('winner').textContent = names[winner]
  byId('total').textContent = money(totals[winner])
  byId('gap').textContent = gap ? `${money(gap)} less than ${names[other]}.` : 'A tie. Box wins because it appears first.'
  byId('interval').textContent = money(lo) + ' to ' + money(hi)
  byId('next').textContent = `${names[reversal.winner]} takes over at ${money(reversal.rate)} per kg.`
  byId('jump').textContent = 'Jump to ' + money(reversal.rate)
  byId('jump').onclick = () => { slider.value = reversal.rate; render() }
  byId('tie').textContent = `At ${money(tie)} per kg, the totals match. The loop keeps the first bid on ties, so Box still wins at that rate.`
  rows.forEach(({fee, kg}, i) => {
    byId('fee' + i).textContent = money(fee)
    byId('weight' + i).textContent = kg + ' × ' + money(rate)
    byId('sum' + i).textContent = money(totals[i])
  })
  const {built, repairs} = quotes.stats()
  byId('counts').textContent = `Interval builds: ${built} · Group replacements: ${repairs}`
  chart(rate, decision)
}

function reset() {
  discount.checked = false
  slider.value = '250'
  rows = bids()
  quotes = compile(cheapest, [rows], 250, {domain: [0, max]})
  render()
}

slider.addEventListener('input', render)
discount.addEventListener('change', () => {
  rows = bids()
  quotes.replace(0, rows)
  render()
})
byId('source').textContent = cheapest.toString()
byId('reset').addEventListener('click', reset)
reset()
byId('loading').hidden = true
document.querySelector('.workspace').hidden = false
byId('quotes').hidden = false
