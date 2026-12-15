import { compileHedge, hedgeRows, verifyRegret } from '../../dist/quant.js'

const id = key => document.getElementById(key)
const rate = id('rate')
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const money = n => usd.format(n)
const result = loss => loss === 0 ? 'Break even' : money(Math.abs(loss)) + (loss < 0 ? ' gain' : ' loss')
const range = (lo, hi) => money(lo) + '–' + money(hi)
const bp = n => (n > 0 ? '+' : '') + n + ' bp'
const date = stamp => new Date(stamp).toLocaleDateString('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
})

// Same nine choices and tie order as examples/data/rates-book.mjs.
const hedges = []
for (let front = 0; front <= 2; front++) for (let back = 0; back <= 2; back++) {
  const names = []
  if (front) names.push(front + ' two-year lot' + (front === 1 ? '' : 's'))
  if (back) names.push(back + ' ten-year lot' + (back === 1 ? '' : 's'))
  hedges.push({
    name: names.join(' + ') || 'No hedge',
    turnover: front + back,
    exposure: [80 - 40 * front, 120 - 60 * back]
  })
}

function chart(moves, dates, vertices) {
  const x = n => 298 + 8 * n
  const y = n => 146 - 8 * n
  function draw(parent, name, attrs, text) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name)
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
    if (text !== undefined) el.textContent = text
    parent.append(el)
    return el
  }
  const grid = id('grid')
  for (let i = -30; i <= 25; i += 5) {
    draw(grid, 'line', { x1: x(i), x2: x(i), y1: y(-15), y2: y(15), class: i ? '' : 'zero' })
    if (i % 10 === 0) draw(grid, 'text', { x: x(i), y: 289, 'text-anchor': 'middle' }, i)
  }
  for (let i = -15; i <= 15; i += 5) {
    draw(grid, 'line', { x1: x(-30), x2: x(25), y1: y(i), y2: y(i), class: i ? '' : 'zero' })
    draw(grid, 'text', { x: 47, y: y(i) + 6, 'text-anchor': 'end' }, i)
  }
  draw(grid, 'text', { x: 58, y: 12, class: 'axis' }, '10-year change (bp)')
  draw(grid, 'text', { x: 278, y: 322, class: 'axis', 'text-anchor': 'middle' }, '2-year change (bp)')
  id('hull').setAttribute('points', vertices.map(i => x(moves[i][0]) + ',' + y(moves[i][1])).join(' '))
  moves.forEach(([a, b], i) => {
    const dot = draw(id('points'), 'circle', { cx: x(a), cy: y(b), r: 4 })
    draw(dot, 'title', {}, dates[i] + ' · ' + bp(a) + ' / ' + bp(b))
  })
  for (const i of vertices) {
    const [a, b] = moves[i]
    draw(id('corners'), 'rect', { x: x(a) - 5, y: y(b) - 5, width: 10, height: 10 })
  }
  id('counts').textContent = moves.length + ' moves in 2025. Some dots overlap. Only the ' +
    vertices.length + ' corners are needed to find the worst gap for each hedge.'
  return function highlight(i, tied) {
    const [a, b] = moves[i]
    id('focus').setAttribute('transform', 'translate(' + x(a) + ' ' + y(b) + ')')
    id('tag').setAttribute('x', a > 10 ? -17 : 17)
    id('tag').setAttribute('text-anchor', a > 10 ? 'end' : 'start')
    id('tag').setAttribute('y', b >= 10 ? 8 : -12)
    id('tag').textContent = dates[i].split(',')[0]
    id('markLabel').textContent = tied ? 'Example day' : 'Worst gap'
    id('desc').textContent = id('counts').textContent + ' Highlighted on ' + dates[i] +
      ', the two-year yield moved ' + bp(a) + ' and the ten-year yield moved ' + bp(b) + '.'
  }
}

function display(csv) {
  const levels = csv.trim().split(/\r?\n/).slice(1).map(line => {
    const [stamp, , , , two, , ten] = line.split(',')
    return { stamp, two: Number(two), ten: Number(ten) }
  })
  const dates = levels.slice(1).map(r => date(r.stamp))
  const moves = levels.slice(1).map((r, i) => [r.two - levels[i].two, r.ten - levels[i].ten])
  const fees = [0, 1500]
  const plan = compileHedge(hedges, moves, fees)
  const rows = hedgeRows(hedges, moves)
  if (!verifyRegret(rows, fees, plan.certificate())) throw Error('The full book disagrees with the hull')
  const highlight = chart(moves, dates, plan.vertices())
  const bands = plan.intervals()
  const buttons = bands.map(({ lo, hi, winner }) => {
    const button = document.createElement('button')
    button.type = 'button'
    const label = document.createElement('span')
    const name = document.createElement('strong')
    label.textContent = range(lo, hi)
    name.textContent = hedges[winner].name
    button.append(label, name)
    button.onclick = () => select(lo)
    id('bands').append(button)
    return button
  })

  function select(fee) {
    rate.value = fee
    rate.setAttribute('aria-valuetext', money(fee) + ' per lot')
    const { winner, lo, hi, regret, scenario, oracle } = plan.explain(fee)
    const choice = hedges[winner]
    const [a, b] = moves[scenario]
    const loss = i => rows[i].losses[scenario] + fee * rows[i].slope
    const lots = choice.turnover
    id('price').textContent = money(fee)
    id('winner').textContent = id('selected').textContent = choice.name
    id('feeTotal').textContent = lots ? money(fee * lots) + ' in total fees.' : 'No trading fee.'
    id('regret').textContent = money(regret)
    id('reading').textContent = regret
      ? 'On ' + dates[scenario] + ', this hedge fell ' + money(regret) + ' behind the best choice for that day.'
      : 'At this fee, leaving the book alone matches or beats every hedge on all ' + moves.length + ' days.'
    id('interval').textContent = range(lo, hi)
    const jump = hi < fees[1] ? hi + 1 : lo - 1
    id('jump').textContent = 'Try ' + money(jump) + ' per lot'
    id('jump').onclick = () => select(jump)
    buttons.forEach((el, i) => el.setAttribute('aria-current', bands[i].lo === lo))
    highlight(scenario, regret === 0)

    id('whichDay').textContent = regret ? 'The gap on' : 'One example from'
    id('day').textContent = dates[scenario]
    id('shock').textContent = 'The two-year yield moved ' + bp(a) + ' and the ten-year yield moved ' + bp(b) + '.'
    id('meaning').textContent = regret
      ? 'The gap is ' + money(regret) + '.' + (loss(winner) < 0
        ? ' Both choices made money. The better one earned more.' : ' It compares two outcomes on the same day.')
      : 'Every day ties for the largest gap, which is zero. The book can still lose money.'
    id('oracle').textContent = hedges[oracle].name
    id('ours').textContent = result(loss(winner))
    id('theirs').textContent = result(loss(oracle))
    const [short, long] = choice.exposure
    id('equation').textContent = 'Selected loss on ' + dates[scenario] + ' = ' + money(short) +
      ' × (' + a + ') + ' + money(long) + ' × (' + b + ') + ' + money(fee) + ' × ' + lots +
      ' = ' + money(loss(winner)) + '. A negative loss is a gain.'
  }
  rate.oninput = () => select(rate.valueAsNumber)
  id('reset').onclick = () => select(Number(rate.defaultValue))
  id('reset').disabled = false
  select(rate.valueAsNumber)
  id('loading').hidden = true
  id('panel').hidden = false
}

try {
  const response = await fetch('../data/treasury-2025.csv')
  if (!response.ok) throw Error('Missing Treasury data')
  display(await response.text())
} catch (error) {
  id('loading').textContent = 'Could not check the Treasury data. Build the SDK and start npm run play.'
  console.error(error)
}
