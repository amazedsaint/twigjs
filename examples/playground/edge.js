import { compileVector } from '../../dist/index.js'

const workers = [
  { name: 'Remote', computeMs: 9, trips: 1, queues: 1 },
  { name: 'On device', computeMs: 48, trips: 0, queues: 0 }
]
const finish = (w, d) => w.computeMs + w.trips * d.networkMs + w.queues * d.queueMs
const start = { networkMs: 24, queueMs: 8 }
const job = compileVector(finish, workers, start, {
  domain: { networkMs: [0, 100], queueMs: [0, 50] }
})

const byId = id => document.getElementById(id)
const network = byId('network')
const queue = byId('queue')
const x = n => 52 + 4 * n
const y = q => 231 - 4 * q

// One 4 x 4 cell per integer point. Color the background directly from the
// time model, independent of the rectangle and witness returned by TwigJS.
function background() {
  const parts = ['<rect x="50" y="29" width="404" height="204" fill="#eee6f5"/>']
  for (let q = 0; q <= 50; q++) {
    const count = Math.max(0, 40 - q) // 9 + network + queue <= 48
    parts.push(`<rect x="50" y="${y(q)-2}" width="${4*count}" height="4" fill="#b9e8d7"/>`)
  }
  for (let n = 0; n <= 100; n += 20) {
    parts.push(`<path d="M${x(n)} 29v204" stroke="white" opacity=".85"/>
      <text x="${x(n)}" y="253" text-anchor="middle">${n}</text>`)
  }
  for (let q = 0; q <= 50; q += 10) {
    parts.push(`<path d="M50 ${y(q)}h404" stroke="white" opacity=".85"/>
      <text x="42" y="${y(q)+5}" text-anchor="end">${q}</text>`)
  }
  parts.push('<text x="50" y="17">GPU queue (ms)</text><text x="252" y="281" text-anchor="middle">Network trip (ms)</text>')
  return parts.join('')
}
const grid = background()

function draw(n, q, radius, next) {
  const left = x(Math.max(0, n-radius)) - 2
  const top = y(Math.min(50, q+radius)) - 2
  const width = x(Math.min(100, n+radius)) + 2 - left
  const height = y(Math.max(0, q-radius)) + 2 - top
  const dx = x(next.networkMs), dy = y(next.queueMs)
  const size = radius === 0 ? 2 : 4
  byId('map').innerHTML = grid + `
    <rect x="${left}" y="${top}" width="${width}" height="${height}" fill="#18342c" fill-opacity=".08" stroke="#18342c" stroke-width="1.5"/>
    <path d="M${x(n)} ${y(q)} L${dx} ${dy}" stroke="#18342c" stroke-dasharray="3 3"/>
    <circle cx="${x(n)}" cy="${y(q)}" r="${size}" fill="#18342c" stroke="white"/>
    <rect x="${dx-size}" y="${dy-size}" width="${2*size}" height="${2*size}" transform="rotate(45 ${dx} ${dy})" fill="#b03d13" stroke="white"/>`
}

function move({ networkMs, queueMs }) {
  network.value = String(networkMs)
  queue.value = String(queueMs)
  render()
}

function render() {
  const n = Number(network.value), q = Number(queue.value)
  const now = { networkMs: n, queueMs: q }
  job.setInputs(now)
  const { winner, radius, ranges, counterexample } = job.explain()
  const next = counterexample.inputs
  const remote = finish(workers[0], now), local = finish(workers[1], now)
  const gap = Math.abs(remote - local)
  byId('netTime').textContent = n + ' ms'
  byId('waitTime').textContent = q + ' ms'
  byId('winner').textContent = workers[winner].name
  byId('total').textContent = finish(workers[winner], now) + ' ms'
  byId('gap').textContent = gap ? `The other option takes ${gap} ms longer.` : 'Both take 48 ms. Remote wins the tie.'
  byId('interval').textContent = radius ? `Up to ±${radius} ms each` : 'A 1 ms change can flip it'
  byId('next').textContent = `At ${next.networkMs} ms on the network and ${next.queueMs} ms in the queue, ${counterexample.winner ? 'the device' : 'the remote GPU'} wins.`
  byId('limits').textContent = `Network ${ranges.networkMs.join('–')} ms with the queue fixed. Queue ${ranges.queueMs.join('–')} ms with the network fixed.`
  byId('math').textContent = `Remote takes ${n} ms on the network + ${q} ms in the queue + 9 ms of compute = ${remote} ms. The scanner takes ${local} ms.`
  byId('jump').onclick = () => move(next)
  draw(n, q, radius, next)
}

network.addEventListener('input', render)
queue.addEventListener('input', render)
byId('reset').addEventListener('click', () => move(start))
move(start)
byId('loading').hidden = true
byId('panel').hidden = false
