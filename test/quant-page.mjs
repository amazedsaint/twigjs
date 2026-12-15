import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { dates, hedges, moves, realized } from '../examples/data/rates-book.mjs'

const paths = moves.map(m => realized(m, 0))
const labels = ['No hedge', '1 ten-year lot', '2 ten-year lots', '1 two-year lot',
  '1 two-year lot + 1 ten-year lot', '1 two-year lot + 2 ten-year lots',
  '2 two-year lots', '2 two-year lots + 1 ten-year lot', '2 two-year lots + 2 ten-year lots']
const dollars = n => '$' + n.toLocaleString('en-US')

// Reprice all nine choices for every day. No hull or compiled schedule.
function direct(fee) {
  const worst = Array(hedges.length).fill(0)
  for (const row of paths) {
    const loss = row.map((n, i) => n + fee * hedges[i].turnover)
    const low = Math.min(...loss)
    for (let i = 0; i < worst.length; i++) worst[i] = Math.max(worst[i], loss[i] - low)
  }
  const regret = Math.min(...worst)
  return { winner: worst.indexOf(regret), regret }
}

test('Treasury playground checks every fee and highlights an actual worst day', async t => {
  const element = () => ({
    children: [],
    get valueAsNumber() { return Number(this.value) },
    setAttribute(k, v) { this[k] = String(v) },
    append(...children) { this.children.push(...children) }
  })
  const html = readFileSync(new URL('../examples/playground/quant.html', import.meta.url), 'utf8')
  const ui = Object.fromEntries(Array.from(html.matchAll(/\bid="([^"]+)"/g), m => [m[1], element()]))
  ui.rate.value = ui.rate.defaultValue = html.match(/id="rate"[^>]+value="(\d+)"/)[1]
  globalThis.document = { getElementById: id => ui[id], createElement: element, createElementNS: element }
  t.after(() => { delete globalThis.document })
  t.mock.method(globalThis, 'fetch', async file => {
    assert.equal(file, '../data/treasury-2025.csv')
    return new Response(readFileSync(new URL('../examples/data/treasury-2025.csv', import.meta.url)))
  })
  await import('../examples/playground/quant.js')
  assert.equal(ui.panel.hidden, false)
  assert.equal(ui.winner.textContent, '2 ten-year lots')
  assert.equal(ui.regret.textContent, '$1,730')
  assert.equal(ui.interval.textContent, '$0–$40')
  assert.equal(ui.day.textContent, 'Aug 1, 2025')
  assert.equal(ui.ours.textContent, '$1,950 gain')
  assert.equal(ui.theirs.textContent, '$3,680 gain')
  assert.equal(ui.points.children.length, 248)
  assert.equal(ui.corners.children.length, 9)
  assert.equal(ui.hull.points.split(' ').length, 9)
  const days = dates.map(d => new Date(d).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
  }))
  for (let fee = 0; fee <= 1500; fee++) {
    ui.rate.value = fee
    ui.rate.oninput()
    const { winner, regret } = direct(fee)
    assert.equal(ui.winner.textContent, labels[winner])
    assert.equal(ui.regret.textContent, dollars(regret))
    const day = days.indexOf(ui.day.textContent)
    const losses = realized(moves[day], fee)
    const best = Math.min(...losses)
    assert.equal(losses[winner] - best, regret)
    assert.equal(ui.oracle.textContent, labels[losses.indexOf(best)])
    const point = ui.points.children[day]
    assert.equal(ui.focus.transform, 'translate(' + point.cx + ' ' + point.cy + ')')
    assert.ok(ui.hull.points.split(' ').includes(point.cx + ',' + point.cy))
  }
  for (const button of ui.bands.children) {
    button.onclick()
    assert.equal(button['aria-current'], 'true')
    ui.jump.onclick()
    assert.equal(button['aria-current'], 'false')
  }
  ui.reset.onclick()
  assert.equal(ui.rate.valueAsNumber, 25)
})
