import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

test('edge playground follows the nearest reversal and prices all 5,151 slider settings', async t => {
  const html = readFileSync(new URL('../examples/playground/edge.html', import.meta.url), 'utf8')
  const nodes = {}
  for (const [tag, id] of html.matchAll(/<[^>]*\sid="([^"]+)"[^>]*>/g)) {
    nodes[id] = {
      setAttribute(name, value) { this[name] = String(value) },
      addEventListener(event, fn) { this[event] = fn }
    }
    for (const [, key, value] of tag.matchAll(/\s(value|min|max)="([^"]*)"/g)) {
      nodes[id][key] = value
    }
  }
  const prior = globalThis.document
  t.after(() => {
    if (prior) globalThis.document = prior
    else delete globalThis.document
  })
  globalThis.document = { getElementById: id => nodes[id] }
  await import('../examples/playground/edge.js')

  function check(network, queue) {
    assert.equal(Number(nodes.network.value), network)
    assert.equal(Number(nodes.queue.value), queue)
    const remote = 9 + network + queue
    const where = `network ${network} ms, queue ${queue} ms`
    assert.equal(nodes.winner.textContent, remote <= 48 ? 'Remote' : 'On device', where)
    assert.equal(nodes.total.textContent, Math.min(remote, 48) + ' ms', where)
  }

  check(24, 8)
  nodes.jump.onclick()
  check(28, 12)
  nodes.reset.click()
  check(24, 8)

  // Move the network slider alone to the tie, then add a millisecond of queueing.
  nodes.network.value = '31'
  nodes.network.input()
  check(31, 8)
  nodes.queue.value = '9'
  nodes.queue.input()
  check(31, 9)

  for (let network = 0; network <= 100; network++) {
    nodes.network.value = String(network)
    nodes.network.input()
    for (let queue = 0; queue <= 50; queue++) {
      nodes.queue.value = String(queue)
      nodes.queue.input()
      check(network, queue)
    }
  }
})
