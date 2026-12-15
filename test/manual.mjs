import test from 'node:test'
import assert from 'node:assert/strict'
import { manual } from '../bench/manual.mjs'

const names = ['packed', 'interval', 'hull', 'kinetic', 'lookup', 'lazy']
const bid = (fixed, units) => Object.freeze({fixed, units})
function compare(rows, x) {
  const current = rows.slice()
  const engines = names.map(name => manual(name, rows, x))
  function check() {
    for (let i = 0; i < current.length; ++i) {
      const costs = current[i].map(({fixed, units}) => fixed + x * units)
      const answer = costs.indexOf(Math.min(...costs))
      for (let p = 0; p < names.length; ++p) {
        const actual = engines[p].winner(i)
        if (actual !== answer) assert.fail(JSON.stringify({plan:names[p], x, row:current[i], costs, actual, answer}))
      }
    }
  }
  check()
  return {
    rate(y) {
      x = y
      for (const e of engines) e.setRate(y)
      check()
    },
    replace(i, row) {
      current[i] = row
      for (const e of engines) e.replace(i, row)
      check()
    }
  }
}

test('manual plans agree at every rate, including ties and boundary transitions', () => {
  const c = compare([
    [bid(0,0), bid(-1,1), bid(4096,-1), bid(-1,1)],
    [bid(0,0), bid(-4096,1), bid(200,1), bid(1,0)],
    [bid(0,0), bid(0,-1), bid(0,-2), bid(-100,998)],
    [bid(0,0), bid(0,0), bid(0,0), bid(0,0)],
    [bid(1000000,-1000000), bid(-999999,1000000), bid(-999998,999998), bid(1000000,-1000000)],
    [bid(1000000,1000000), bid(-1000000,999999), bid(-999999,999998), bid(1000000,999000)],
    [bid(0,0), bid(0,1), bid(100,-10), bid(101,-11)]
  ], 0)
  for(let x = 0; x <= 4096; ++x) c.rate(x)
  for(let x = 4096; x >= 0; --x) c.rate(x)
})

test('manual plans agree on random replacements, jumps and reversals', () => {
  let seed = 0xc011ec7
  const random = n => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5
    return (seed >>> 0) % n
  }
  for (const k of [1, 2, 8, 21, 64]) {
    function row(wide) {
      if (wide) return Array.from({length:k}, () => bid(random(2000001)-1000000, random(2000001)-1000000))
      return Array.from({length:k}, () => bid(random(65536)-32768, random(40)-20))
    }
    const n = 12
    const groups = Object.freeze(Array.from({length:n}, () => row(false)))
    const c = compare(groups, 1301)
    for (let i = 0; i < 450; ++i) {
      c.rate(random(4097))
      c.replace(random(n), row(random(2)))
      if (!(i % 8)) {
        c.rate(0)
        c.rate(4096)
      }
    }
  }
})

test('manual plans agree when every line owns a segment and all rows cross together', () => {
  const k = 32
  const row = Array.from({length:k}, (_,j) => bid(j * j, -2 * j))
  const flat = Array.from({length:k}, () => bid(0, 0))
  const c = compare(Array(12).fill(row), 17)
  for (const i of [0, 5, 11]) c.replace(i, flat)
  c.rate(4096)
  c.rate(0)
  for (const i of [5, 11, 0]) c.replace(i, row)
  for (let x = 0; x <= k + 1; ++x) c.rate(x)
  c.rate(0)
})

test('manual on-demand plans handle skipped reads, returns to cached rates and replacements', () => {
  for (const plan of ['lazy', 'lookup']) {
    const row = [bid(0, 1),bid(100, 0)]
    const model = manual(plan, [row, row], 0)
    assert.equal(model.winner(1), 0)
    model.setRate(1000)
    assert.equal(model.winner(0), 1)
    model.setRate(0)
    assert.equal(model.winner(1), 0)
    model.replace(1, [row[1], row[0]])
    assert.equal(model.winner(1), 1)
    assert.equal(model.winner(1), 1)
    model.setRate(100)
    assert.equal(model.winner(1), 0)
    assert.equal(model.winner(0), 0)
  }
})
