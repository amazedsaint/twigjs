import { compileScore } from '../../dist/index.js'
import { readShuttle, aggregate, score } from './shuttle-model.js'

const id = name => document.getElementById(name)
const rate = id('rate')
const hz = id('hz')
const offset = id('offset')
const range = (lo, hi) => lo === hi ? lo : lo + '–' + hi
const sets = (n, load) => n + ' ' + load + (n === 1 ? ' set' : ' sets')
const seconds = (ticks, frequency) => (ticks / frequency).toFixed(3) + ' s'
const firstByTime = (rows, heavy) => rows.reduce((best, row) =>
  score(row, heavy) < score(best, heavy) ? row : best)

function display(records, mujoco) {
  let rows, decision, otherRate, alternateRows, mujocoRows

  function select(heavy) {
    rate.value = heavy
    decision.setRate(heavy)
    render()
  }

  // Give every integer its own cell, including 0 and 100. A setting that
  // wins at exactly one mix still gets a visible bar and a full-width button.
  function band({ lo, hi, winner }) {
    const button = document.createElement('button')
    button.className = 'band'
    button.dataset.index = winner
    button.setAttribute('aria-label', 'Gain ' + rows[winner].kd + ' for ' + sets(range(lo, hi), 'heavy'))
    button.innerHTML = '<span></span><span class="track"><span class="bar"></span></span><span></span>'
    button.firstChild.textContent = rows[winner].kd
    button.lastChild.textContent = range(lo, hi)
    const bar = button.querySelector('.bar')
    bar.style.left = lo / 101 * 100 + '%'
    bar.style.width = (hi - lo + 1) / 101 * 100 + '%'
    button.onclick = () => select(Math.max(lo, Math.min(hi, rate.valueAsNumber)))
    return button
  }

  function render() {
    const heavy = rate.valueAsNumber
    const frequency = Number(hz.value)
    const { winner, lo, hi, below, above } = decision.explain(0)
    const selected = rows[winner]
    const ticks = score(selected, heavy)
    // Use plain scans for the runner-up and the comparison runs.
    const other = firstByTime(rows.filter(row => row !== selected), heavy)
    const gap = score(other, heavy) - ticks

    id('heavyCount').textContent = heavy
    rate.setAttribute('aria-valuetext', sets(heavy, 'heavy') + ' out of 100')
    id('winner').textContent = selected.kd
    id('total').textContent = seconds(ticks, frequency)
    id('gap').textContent = gap
      ? seconds(gap, frequency) + ' faster than ' + other.kd + ' N·s/m.'
      : 'Tied with ' + other.kd + ' N·s/m. The lower gain comes first.'
    id('interval').textContent = sets(range(lo, hi), 'heavy')
    const jump = above ?? below
    id('jump').hidden = !jump
    if (jump) {
      id('jump').textContent = 'Jump to ' + sets(jump.rate, 'heavy')
      id('jump').onclick = () => select(jump.rate)
    }
    for (const button of id('bands').children) {
      button.setAttribute('aria-current', Number(button.dataset.index) === winner)
    }
    id('bands').style.setProperty('--marker', (heavy + 0.5) / 101 * 100 + '%')
    id('math').textContent = sets(100 - heavy, 'light') + ' × ' + selected.light + ' ticks + ' +
      sets(heavy, 'heavy') + ' × ' + selected.heavy + ' ticks = ' + ticks + ' ticks at ' + frequency + ' Hz.'
    const alternate = firstByTime(alternateRows, heavy)
    id('sensitivity').textContent = 'At ' + otherRate + ' Hz the same mix ' +
      (alternate.kd === selected.kd ? 'still favors ' : 'switches to ') + alternate.kd +
      ' N·s/m. The step rate controls both the physics simulation and the controller updates.'
    // A shift with no heavy sets must not inherit the heavy carriage's peak.
    const moves = records.filter(r => r.hz === frequency && r.kd === selected.kd &&
      [200, 400, 600].includes(r.mm - Number(offset.value)) && (r.kg === 6 ? heavy > 0 : heavy < 100))
    const peak = Math.max(...moves.map(r => r.overshootUm))
    id('overshoot').textContent = 'The largest recorded overshoot for these moves is ' +
      (peak / 1000).toFixed(3) + ' mm. This score puts no limit on overshoot.'

    compareEngines(selected, ticks, heavy, frequency)
  }

  function compareEngines(selected, ticks, heavy, frequency) {
    const rival = firstByTime(mujocoRows, heavy)
    const agree = selected.kd === rival.kd
    const rivalTime = score(rival, heavy)
    const timeAt = (table, kd) => score(table.find(r => r.kd === kd), heavy)
    id('comparison').dataset.agree = String(agree)
    id('comparison').textContent = (agree ? 'MuJoCo also picks ' : 'MuJoCo picks ') + rival.kd +
      ' N·s/m in ' + seconds(rivalTime, frequency) + '.'
    id('margin').textContent = agree
      ? 'At this gain PhysX took ' + ticks + ' ticks and MuJoCo took ' + rivalTime + '.'
      : 'PhysX favors ' + selected.kd + ' by ' +
        (timeAt(rows, rival.kd) - ticks) + ' ticks. MuJoCo favors ' +
        rival.kd + ' by ' + (timeAt(mujocoRows, selected.kd) - rivalTime) + ' ticks.'
    id('disagreement').textContent = agree ? 'Show the disagreement' : 'Try one more heavy set'
    id('disagreement').onclick = () => {
      if (!agree) return select(heavy + 1)
      hz.value = '480'
      offset.value = '0'
      rate.value = '46'
      build()
    }
  }

  function build() {
    rows = aggregate(records, Number(hz.value), Number(offset.value))
    otherRate = hz.value === '240' ? 480 : 240
    alternateRows = aggregate(records, otherRate, Number(offset.value))
    mujocoRows = aggregate(mujoco, Number(hz.value), Number(offset.value))
    if (decision) decision.replace(0, rows)
    else decision = compileScore(score, [rows], rate.valueAsNumber, { domain: [0, 100] })
    const intervals = decision.intervals(0)
    if (!intervals) throw Error('Expected integer settling times')
    id('bands').replaceChildren(...intervals.map(band))
    const { built, repairs } = decision.stats()
    id('counts').textContent = rows.length + ' gains tested · ' + built + ' interval builds · ' +
      repairs + ' replacements'
    select(rate.valueAsNumber)
  }

  rate.oninput = () => select(rate.valueAsNumber)
  hz.onchange = offset.onchange = build
  id('reset').onclick = () => {
    rate.value = rate.defaultValue
    hz.selectedIndex = offset.selectedIndex = 0
    decision = null
    build()
  }
  id('source').textContent = score.toString()
  build()
  id('loading').hidden = true
  id('panel').hidden = false
  id('reset').disabled = false
}

async function load(file) {
  const response = await fetch(new URL('../data/' + file, import.meta.url))
  if (!response.ok) throw Error('Missing shuttle data')
  return readShuttle(await response.text())
}

Promise.all([load('shuttle.csv'), load('mujoco.csv')]).then(([records, mujoco]) => {
  display(records, mujoco)
}).catch(error => {
  id('loading').textContent = 'Could not load the shuttle results. Build the SDK and run npm run play.'
  console.error(error)
})
