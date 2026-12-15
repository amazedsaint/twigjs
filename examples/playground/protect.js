import { compileExpectedLoss, verifyExpectedLoss } from '../../dist/expected.js'

const rows = [
  { name: 'Shares', losses: [1000, 0, -1000], slope: 0 },
  { name: 'Shares + put', losses: [0, 0, -1000], slope: 1 }
]
const weights = [1000, 6000, 3000]
const plan = compileExpectedLoss(rows, weights, [0, 200])
const $ = id => document.getElementById(id)
const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 3
})
const money = cents => dollars.format((cents || 0) / 100)
const percent = weight => (weight / 100).toFixed(2) + '%'
const cents = tenths => tenths / 10 + '¢'

function fill(id, chances, losses, fee) {
  const profits = losses.map((row, i) => row.map(loss => -loss - fee * rows[i].slope))
  const totals = [0, 0]
  function line(label, chance, values) {
    const tr = document.createElement('tr')
    for (const text of [label, chance, ...values.map(money)]) {
      const cell = document.createElement(tr.children.length ? 'td' : 'th')
      cell.textContent = text
      tr.append(cell)
    }
    return tr
  }
  const lines = chances.map((weight, s) => {
    const values = profits.map((row, i) => {
      totals[i] += row[s] * weight
      return row[s]
    })
    return line('$' + (90 + s * 10), percent(weight), values)
  })
  $(id).replaceChildren(...lines, line('Expected', '', totals.map(x => x / 10000)))
  return totals
}

// Keep the buttons in place when changing the premium so keyboard focus survives.
let bands = []
function showBands(budget) {
  bands = plan.intervals(budget)
  const buttons = [], segments = []
  for (const { lo, hi, winner } of bands) {
    const button = document.createElement('button')
    const segment = document.createElement('span')
    segment.className = button.className = winner === null ? 'open' : winner ? 'put' : 'shares'
    segment.style.flexGrow = hi - lo + 1
    const price = lo === hi ? money(lo) : money(lo) + ' – ' + money(hi)
    const title = document.createElement('strong')
    title.textContent = winner === null ? 'No guarantee' : rows[winner].name
    button.append(title, price)
    button.onclick = () => {
      $('fee').value = Math.floor((lo + hi) / 2)
      render()
    }
    buttons.push(button)
    segments.push(segment)
  }
  $('bands').replaceChildren(...buttons)
  $('track').replaceChildren(...segments)
}

function render(rebuild = false) {
  const fee = $('fee').valueAsNumber
  const moves = $('moves').valueAsNumber
  const error = $('error').valueAsNumber
  const span = [fee, fee], budget = { moves, error }
  const winner = plan.winner(fee)
  const check = plan.certify(span, budget)
  if (check.stable && !verifyExpectedLoss(rows, weights, span, budget, check.proof)) {
    throw Error('Expected loss certificate failed verification')
  }
  if (rebuild) showBands(budget)
  bands.forEach(({ lo, hi }, i) => {
    $('bands').children[i].setAttribute('aria-current', String(lo <= fee && fee <= hi))
  })
  $('track').style.setProperty('--spot', (fee + 0.5) / 201 * 100 + '%')
  $('premium').textContent = money(fee)
  $('shift').textContent = (moves / 100).toFixed(2) + ' pp'
  $('tolerance').textContent = '±' + error + '¢'
  $('fee').setAttribute('aria-valuetext', money(fee))
  $('moves').setAttribute('aria-valuetext', (moves / 100).toFixed(2) + ' percentage points')
  $('error').setAttribute('aria-valuetext', 'plus or minus ' + error + ' cents')
  $('shift-help').textContent = 'Move up to ' + moves + ' of 10,000 chances between outcomes. ' +
    'The chance of $90 can range from ' + percent(1000 - moves) + ' to ' + percent(1000 + moves) + '.'

  const totals = fill('base', weights, rows.map(r => r.losses), fee)
  const lead = Math.abs(totals[0] - totals[1]) / 1000 // tenths of a cent
  $('winner').textContent = rows[winner].name
  $('margin').textContent = lead ? 'Ahead by ' + cents(lead) + ' per share.' : 'Equal expected profits. Shares win ties.'
  $('guarantee').textContent = check.stable ? 'Choice holds' : 'Choice can flip'
  $('shift-only').textContent = plan.certify(span, { moves }).stable ? 'Holds' : 'Can flip'
  $('error-only').textContent = plan.certify(span, { error }).stable ? 'Holds' : 'Can flip'
  $('exception').hidden = check.stable
  if (check.stable) {
    const remaining = lead - moves - 20 * error
    $('reason').textContent = 'With both changes, the lead can shrink by ' + cents(moves + 20 * error) +
      (remaining ? ', leaving ' + cents(remaining) + '.' : '. Shares still win a tie.')
  } else {
    const c = check.counterexample
    const changed = fill('alternative', c.weights, c.losses, c.fee)
    const gap = Math.abs(changed[0] - changed[1]) / 1000
    $('reason').textContent = gap ? rows[c.winner].name + ' can lead by ' + cents(gap) + '. See the example below.'
      : 'The two profits can tie. Shares win that tie.'
    $('example').textContent = 'Set the chance of $90 to ' + percent(c.weights[0]) + '. ' +
      (error ? 'Add ' + error + '¢ to every profit for ' + rows[c.winner].name +
        ' and subtract the same amount from the other position.' : 'Leave profits unchanged.')
  }
  const compare = fee === 118 && moves === 150 && error === 2
  $('jump').textContent = compare ? 'Compare at $1.20' : 'Try $1.18 with 1.50 pp and ±2¢'
  $('jump').onclick = () => preset(compare ? 120 : 118)
}

function preset(fee) {
  $('fee').value = fee
  $('moves').value = $('moves').defaultValue
  $('error').value = $('error').defaultValue
  render(true)
}
$('fee').oninput = () => render()
$('moves').oninput = $('error').oninput = () => render(true)
$('reset').onclick = () => preset($('fee').defaultValue)
render(true)
$('panel').hidden = false
$('reset').disabled = false
