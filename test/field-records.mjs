import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

test('the bird viewer renders the direct distance result for all 14,399 cells', async t => {
  const html = readFileSync(new URL('../examples/playground/birds.html', import.meta.url), 'utf8')
  const csvFile = new URL('../examples/data/penguins.csv', import.meta.url)
  const csv = readFileSync(csvFile, 'utf8')
  const data = csv.trim().split(/\r?\n/).slice(1).map(line => line.split(','))
  function element() {
    return {
      dataset: {}, style: {}, children: [], add(child) { this.children.push(child) },
      setAttribute(k, v) { this[k] = v }, replaceChildren(...children) { this.children = children },
      focus() { this.focused = true }
    }
  }
  const ui = Object.fromEntries(Array.from(html.matchAll(/\bid="([^"]+)"/g), m => [m[1], element()]))
  t.after(() => { delete globalThis.document; delete globalThis.Option })
  globalThis.document = { getElementById: id => ui[id], createElement: element }
  globalThis.Option = class { constructor(label, value) { this.value = value } }
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url.href, csvFile.href)
    return new Response(csv)
  })
  await import('../examples/playground/birds.js')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(ui.panel.hidden, false)
  assert.equal(ui.bird.children.length, 119)
  assert.equal(ui.bird.value, '110')
  assert.equal(ui.winner.textContent, 'Adelie')
  assert.equal(ui.changes.textContent, '1 of 121')
  ui.jump.onclick()
  assert.equal(ui.selection.textContent, '43.7 mm × 18.5 mm')
  assert.equal(ui.winner.textContent, 'Gentoo')
  ui.other.onclick()
  assert.equal(ui.bird.value, '112')
  assert.equal(ui.winner.textContent, 'Chinstrap')
  assert.equal(ui.recorded.textContent, 'Adelie')
  assert.equal(ui.changes.textContent, '0 of 121')

  // Hand-checked 2007–08 profiles in tenths of a mm. Compute the winner
  // from the original CSV row and the visual position, independent of the SDK.
  const centers = [[387, 185], [487, 185], [470, 148]]
  for (const option of ui.bird.children) {
    ui.bird.value = option.value
    ui.bird.onchange()
    const row = data[Number(option.value) - 1]
    assert.equal(row[7], '2009')
    assert.equal(ui.recorded.textContent, row[0])
    assert.equal(ui.map.children.length, 121)
    ui.map.children.forEach((cell, i) => {
      const x = Number(row[2]) * 10 + i % 11 - 5
      const y = Number(row[3]) * 10 + 5 - Math.floor(i / 11)
      const d = centers.map(([a, b]) => (x-a) ** 2 + (y-b) ** 2)
      cell.onclick()
      assert.equal(ui.winner.textContent, ['Adelie', 'Chinstrap', 'Gentoo'][d.indexOf(Math.min(...d))])
      assert.equal(ui.selection.textContent, (x/10).toFixed(1) + ' mm × ' + (y/10).toFixed(1) + ' mm')
    })
  }
  ui.reset.onclick()
  const middle = ui.map.children[60]
  middle.onkeydown({ key: 'ArrowRight', preventDefault() {} })
  assert.equal(ui.map.children[61].focused, true)
  assert.equal(ui.selection.textContent, '43.3 mm × 19.0 mm')
})
