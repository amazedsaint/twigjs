import test from 'node:test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { runGuide } from './support/run-guide.mjs'

test('history and stock guides reproduce the stated scores and hindsight path', () => {
  assert.deepEqual(runGuide('docs/history.md'), [
    { low:0, high:3, spread:5 }, { low:3, high:3, spread:8 },
    [-1,-1,1,3], [1,3], { direction:0, inspected:2 }, { low:-1, high:-1, spread:15 }
  ])
  assert.deepEqual(runGuide('docs/stocks.md'), [[1,0,0,0], [1,-3,-2,-3], [3,[1,0,0]]])
})

test('the menu guide guards against losing an action', () => {
  assert.deepEqual(runGuide('docs/menus.md'), [[0], [[0, 1], 2], true])
})

test('the processor guide reproduces the CPU and GPU boundaries', () => {
  assert.deepEqual(runGuide('docs/processors.md'), [
    [{ winner: 0, lo: 1, hi: 16 }, { winner: 1, lo: 17, hi: 128 }],
    ['GPU', 4050], 0, { rate: 37, winner: 1 }, 0,
    true, { inputs: { network: 29, queue: 11 }, winner: 1 }
  ])
})

test('the shuttle guide timings come from the default shuttle run', () => {
  const checks = `
    const { readFileSync } = await import('node:fs')
    const { readShuttle, aggregate } = await import('./examples/playground/shuttle-model.js')
    const data = readShuttle(readFileSync('examples/data/shuttle.csv', 'utf8'))
    assert.deepEqual(rows, aggregate(data, 240, 0))
    assert.equal(shift.stats().referenceCalls, 0)
    for (let h = 0; h <= 100; h++) {
      shift.setRate(h)
      assert.equal(shift.winner(0), fastest(rows, h))
      assert.equal(rows[shift.winner(0)].kd === 90, h === 47 || h === 48)
    }
    assert.equal(rows[fastest(rows, 45)].kd, 70)
    assert.equal(rows[fastest(rows, 50)].kd, 100)
  `
  assert.deepEqual(runGuide('docs/shuttle.md', checks), [
    90, [0, 46, 70], [47, 48, 90], [49, 54, 100], [55, 100, 120], 90, [49, 100]
  ])
})

test('the robotics guide uses the recorded peaks to limit overshoot', () => {
  const checks = `
    assert.deepEqual(rows.map(r => r.kd), [110, 120, 130, 140])
    assert.deepEqual(shortlist.map(r => r.kd), [130, 140])
    assert.equal(profiles.find(r => r.kd === 90).peakUm, 34607)
    assert.equal(time(rows[1], 40) - time(rows[0], 40), 60)
    assert.equal(time(rows[1], 41) - time(rows[0], 41), -86)
  `
  assert.deepEqual(runGuide('docs/robotics.md', checks), [
    120, [{ winner: 0, lo: 0, hi: 40 }, { winner: 1, lo: 41, hi: 100 }], 130
  ])
})

test('the README matches the runnable flyer example at every quantity', () => {
  const page = readFileSync('README.md', 'utf8')
  const example = readFileSync('examples/flyers.ts', 'utf8')
  assert.equal(page.split('```ts\n')[1].split('```')[0], example)
  const checks = `
    assert.deepEqual(order.intervals(0), [
      { lo: 1, hi: 50, winner: 0 }, { lo: 51, hi: 100, winner: 1 }
    ])
    for (const setup of [600, 960]) {
      const revised = [shops[0], { ...shops[1], setup }]
      order.replace(0, revised)
      for (let n = 1; n <= 100; n++) {
        order.setRate(n)
        assert.equal(order.winner(0), Number(18*n > setup + 6*n))
      }
      order.setRate(50)
      assert.equal(order.explain(0).above.rate, setup === 600 ? 51 : 81)
    }
  `
  assert.deepEqual(runGuide('README.md', checks), ['Local', ['Switch at', 51, 'copies'], ['Press', 906]])
})

test('the coffee example checks all 10,001 whole-cent subtotals', () => {
  assert.deepEqual(runGuide('docs/README.md', `
    assert.equal(cart.evaluations, 20002)
    for (let n = 0; n <= 10000; n++) {
      assert.equal(cart.winner(n), Number(n >= 4600 && n < 5000))
    }
  `), [[
    { lo: 0, hi: 4599, winner: 0 },
    { lo: 4600, hi: 4999, winner: 1 },
    { lo: 5000, hi: 10000, winner: 0 }
  ]])
})

const pages = ['README.md', 'BENCHMARKS.md', 'examples/README.md', 'examples/data/treasury.md',
  'examples/isaac/README.md', ...readdirSync('docs').filter(name => name.endsWith('.md')).map(name => 'docs/' + name)]

// Our links target plain GitHub headings or explicit anchors. Ignore headings
// inside fenced code so a shell comment can't make a broken link pass.
function anchors(file) {
  const page = readFileSync(file, 'utf8').replace(/```[^]*?```/g, '')
  const ids = new Set()
  for (const [, title] of page.matchAll(/^#{1,6} (.+)$/gm)) {
    ids.add(title.trim().toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, '').replaceAll(' ', '-'))
  }
  for (const [, id] of page.matchAll(/<a id="([^"]+)"/g)) ids.add(id)
  return ids
}

test('documentation links point to existing files and sections', () => {
  for (const file of pages) {
    const source = readFileSync(file, 'utf8')
    for (const [, link] of source.matchAll(/\]\(([^)]+)\)/g)) {
      if (/^(?:https?:|mailto:)/.test(link)) continue
      const [path, id] = link.split('#')
      const target = path ? resolve(dirname(file), path) : file
      assert.ok(existsSync(target), file + ' links to a missing file ' + path)
      if (id) assert.ok(anchors(target).has(id), file + ' links to a missing section ' + link)
    }
  }
})

test('documented commands and local demos exist', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'))
  for (const file of pages) {
    const source = readFileSync(file, 'utf8')
    for (const [, name] of source.matchAll(/\bnpm run ([\w:-]+)/g)) {
      assert.ok(Object.hasOwn(scripts, name), file + ' names an unknown npm script ' + name)
    }
    for (const [, path] of source.matchAll(/\bnode (?:--test )?((?:bench|test|examples)\/[\w./-]+\.(?:ts|mjs))\b/g)) {
      assert.ok(existsSync(path), file + ' runs a missing file ' + path)
    }
    for (const [, path] of source.matchAll(/\]\(http:\/\/127\.0\.0\.1:8080\/([^)]*)\)/g)) {
      assert.ok(existsSync(path || 'examples/playground/index.html'), file + ' links to a missing demo ' + path)
    }
  }
})

test('every runnable example has an entry in the index', () => {
  const index = readFileSync('examples/README.md', 'utf8')
  const scripts = readdirSync('examples').filter(name => /\.(?:ts|mjs)$/.test(name))
  for (const file of scripts) assert.ok(index.includes('](' + file + ')'), file + ' is missing from the index')
  assert.ok(index.includes('runs all ' + scripts.length + '.'))
})
