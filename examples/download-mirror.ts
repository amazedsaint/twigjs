import { compileScore } from '../dist/index.js'

// An updater knows the package size before it picks a mirror. These are
// illustrative startup delays and steady transfer times per decimal MB.
type Mirror = { name: string; startMs: number; msPerMB: number }
const nearby = { name: 'nearby', startMs: 8, msPerMB: 20 } // 50 MB/s
const distant = { name: 'distant', startMs: 68, msPerMB: 5 } // 200 MB/s
const elapsed = (m: Mirror, mb: number) => m.startMs + m.msPerMB * mb
const download = compileScore(elapsed, [[nearby, distant]], 1, { domain: [1, 64] })

function check(remote: Mirror, firstWin: number) {
  download.setRate(1)
  const switchAt = download.explain(0).above
  if (switchAt?.rate !== firstWin || switchAt.winner !== 1) throw Error('Unexpected crossover')
  console.log(`At ${1000 / remote.msPerMB} MB/s, the distant mirror wins from ${switchAt.rate} MB.`)

  // Compare the entire range, including the tie just before the switch.
  for (let mb = 1; mb <= 64; mb++) {
    download.setRate(mb)
    const nearMs = elapsed(nearby, mb)
    const farMs = elapsed(remote, mb)
    const selected = download.winner(0)
    if (selected !== (nearMs <= farMs ? 0 : 1)) throw Error('Wrong mirror at ' + mb + ' MB')
    if (mb === 5) {
      const chosen = selected === 0 ? nearby : remote
      console.log(`5 MB update: nearby ${nearMs} ms, distant ${farMs} ms. Use the ${chosen.name} mirror.`)
    }
  }
}

check(distant, 5)

// The distant link slows to 100 MB/s. Keep the old measurements intact.
const slower = { ...distant, msPerMB: 10 }
download.replace(0, [nearby, slower])
check(slower, 7)
