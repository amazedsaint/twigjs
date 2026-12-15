import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const load = name => readFileSync(new URL('../examples/' + name, import.meta.url), 'utf8')

// Price each recorded move once for every set with that mass. Do not use
// the playground's aggregation or its compiled score to check the display.
function replay(moves, hz, offset, heavy) {
  const totals = Array(11).fill(0)
  for (const [rate, kd, kg, mm, ticks] of moves) {
    if (rate !== hz || ![200, 400, 600].includes(mm - offset)) continue
    totals[(kd - 40) / 10] += ticks * (kg === 2 ? 100 - heavy : heavy)
  }
  const ticks = Math.min(...totals)
  return { kd: 40 + totals.indexOf(ticks) * 10, time: (ticks / hz).toFixed(3) + ' s' }
}

test('shuttle controls replay all 404 shifts in both simulators', async t => {
  function element() {
    return {
      dataset: {}, style: { setProperty() {} }, firstChild: {}, lastChild: {},
      get valueAsNumber() { return Number(this.value) },
      setAttribute(k, v) { this[k] = String(v) },
      querySelector() { return { style: {} } },
      replaceChildren(...children) { this.children = children }
    }
  }
  const html = load('playground/shuttle.html')
  const ui = Object.fromEntries(Array.from(html.matchAll(/\bid="([^"]+)"/g), m => [m[1], element()]))
  ui.rate.value = ui.rate.defaultValue = html.match(/id="rate"[^>]+value="(\d+)"/)[1]
  ui.hz.value = '240'
  ui.offset.value = '0'
  globalThis.document = { getElementById: id => ui[id], createElement: element }
  t.after(() => { delete globalThis.document })
  const records = {}
  t.mock.method(globalThis, 'fetch', async url => {
    const file = url.pathname.split('/').at(-1)
    assert.ok(['shuttle.csv', 'mujoco.csv'].includes(file))
    const csv = load('data/' + file)
    records[file] = csv.trim().split(/\r?\n/).slice(1).map(line => line.split(',').map(Number))
    return new Response(csv)
  })
  await import('../examples/playground/shuttle.js')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(ui.panel.hidden, false)
  assert.equal(ui.interval.textContent, '47–48 heavy sets')
  ui.disagreement.onclick()
  assert.equal(ui.margin.textContent, 'PhysX favors 70 by 2 ticks. MuJoCo favors 80 by 52 ticks.')
  ui.disagreement.onclick()
  assert.equal(ui.rate.valueAsNumber, 47)
  assert.equal(ui.comparison.dataset.agree, 'true')

  const differences = []
  for (const hz of [240, 480]) for (const offset of [0, 50]) {
    ui.hz.value = String(hz)
    ui.hz.onchange()
    ui.offset.value = String(offset)
    ui.offset.onchange()
    for (let heavy = 0; heavy <= 100; heavy++) {
      ui.rate.value = heavy
      ui.rate.oninput()
      const a = replay(records['shuttle.csv'], hz, offset, heavy)
      const b = replay(records['mujoco.csv'], hz, offset, heavy)
      assert.equal(Number(ui.winner.textContent), a.kd)
      assert.equal(ui.total.textContent, a.time)
      assert.ok(ui.comparison.textContent.endsWith('picks ' + b.kd + ' N·s/m in ' + b.time + '.'))
      assert.equal(ui.comparison.dataset.agree, String(a.kd === b.kd))
      if (a.kd !== b.kd) differences.push([hz, offset, heavy])
    }
    for (const band of ui.bands.children) {
      band.onclick()
      assert.equal(band['aria-current'], 'true')
      ui.jump.onclick()
      assert.equal(band['aria-current'], 'false')
    }
  }
  assert.deepEqual(differences, [[480, 0, 46]])
})
