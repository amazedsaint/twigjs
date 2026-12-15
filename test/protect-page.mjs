import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('protective put playground shows all fee bands and a concrete joint reversal', async t => {
  const element = () => ({
    children: [],
    style: { setProperty(k, v) { this[k] = v } },
    get valueAsNumber() { return Number(this.value) },
    setAttribute(k, v) { this[k] = String(v) },
    append(...children) { this.children.push(...children) },
    replaceChildren(...children) { this.children = children }
  })
  const html = readFileSync(new URL('../examples/playground/protect.html', import.meta.url), 'utf8')
  const ui = Object.fromEntries(Array.from(html.matchAll(/\bid="([^"]+)"/g), m => [m[1], element()]))
  for (const id of ['fee', 'moves', 'error']) {
    const tag = html.match(new RegExp('<input [^>]*id="' + id + '"[^>]*>'))[0]
    ui[id].value = ui[id].defaultValue = tag.match(/value="(\d+)"/)[1]
    assert.ok(html.includes('<label for="' + id + '">'))
  }
  globalThis.document = { getElementById: id => ui[id], createElement: element }
  t.after(() => { delete globalThis.document })
  await import('../examples/playground/protect.js')
  const labels = () => ui.bands.children.map(button => button.children[1])
  const values = table => table.children.map(row => row.children.map(cell => cell.textContent))
  assert.equal(ui.panel.hidden, false)
  assert.equal(ui.winner.textContent, 'Shares')
  assert.equal(ui.premium.textContent, '$1.20')
  assert.equal(ui.guarantee.textContent, 'Choice holds')
  assert.deepEqual(labels(), ['$0.00 – $0.80', '$0.81 – $1.18', '$1.19 – $2.00'])
  assert.deepEqual(values(ui.base).at(-1), ['Expected', '', '$2.00', '$1.80'])
  ui.jump.onclick()
  assert.equal(ui.premium.textContent, '$1.18')
  assert.equal(ui['shift-only'].textContent, 'Holds')
  assert.equal(ui['error-only'].textContent, 'Holds')
  assert.equal(ui.guarantee.textContent, 'Choice can flip')
  assert.deepEqual(values(ui.alternative), [
    ['$90', '11.50%', '-$10.02', '-$1.16'],
    ['$100', '58.50%', '-$0.02', '-$1.16'],
    ['$110', '30.00%', '$9.98', '$8.84'],
    ['Expected', '', '$1.83', '$1.84']
  ])
  ui.jump.onclick()
  assert.equal(ui.exception.hidden, true)

  // One probability unit changes the expected put payoff by 0.1¢.
  // Independent errors can swing the comparison by twice the error.
  for (const [moves, error] of [[0, 0], [1, 0], [0, 4], [150, 2], [199, 1], [500, 10]]) {
    ui.moves.value = moves
    ui.moves.oninput()
    ui.error.value = error
    ui.error.oninput()
    const swing = moves + 20 * error
    assert.equal(ui.bands.children.length, swing ? 3 : 2)
    for (const button of ui.bands.children) {
      button.onclick()
      assert.equal(button['aria-current'], 'true')
    }
    for (let fee = 0; fee <= 200; fee++) {
      ui.fee.value = fee
      ui.fee.oninput()
      const edge = 10 * (fee - 100)
      const winner = edge < 0 ? 'Shares + put' : 'Shares'
      const stable = edge < -swing || edge >= swing
      assert.equal(ui.winner.textContent, winner)
      assert.equal(ui.exception.hidden, stable)
      const active = ui.bands.children.filter(b => b['aria-current'] === 'true')
      assert.equal(active.length, 1)
      assert.equal(active[0].children[0].textContent, stable ? winner : 'No guarantee')
    }
  }
  ui.reset.onclick()
  assert.deepEqual([ui.fee, ui.moves, ui.error].map(el => el.valueAsNumber), [120, 150, 2])
})
