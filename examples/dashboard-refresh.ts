import { compileScore } from '../dist/index.js'

// A warehouse dashboard has revision 41. Send a new snapshot or a list of
// changed bins. A client missing the base revision always needs a snapshot.
const bins = Array.from({ length: 90 }, (_, i) => 'A' + (10 + i))
const previous = Object.fromEntries(bins.map(bin => [bin, 200]))
const edits = bins.map((bin, i) => ({ bin, qty: 201 + i }))
const encoder = new TextEncoder()
const bytes = (data: unknown) => encoder.encode(JSON.stringify(data)).length

// IDs and quantities have fixed widths here. A nonempty array of n changes
// has n - 1 commas. Skip the refresh entirely if no bin changed.
const snapshot = { overhead: bytes({ rev: 42, stock: previous }), perEdit: 0 }
const delta = {
  overhead: bytes({ base: 41, rev: 42, changes: [] }) - 1,
  perEdit: bytes(edits[0]) + 1
}
const size = (plan: typeof snapshot, n: number) => plan.overhead + plan.perEdit * n
const refresh = compileScore(size, [[snapshot, delta]], 1, { domain: [1, bins.length] })
const ranges = refresh.intervals(0)
if (!ranges || ranges.length !== 2 || ranges[0].lo !== 1 || ranges[0].hi !== 36 ||
    ranges[1].lo !== 37 || ranges[1].hi !== bins.length) throw Error('Wrong refresh intervals')

const report: string[] = []
for (let n = 1; n <= bins.length; n++) {
  const full = { rev: 42, stock: Object.fromEntries(bins.map((id, i) => [id, i < n ? 201 + i : 200])) }
  const patch = { base: 41, rev: 42, changes: edits.slice(0, n) }
  const restored = { rev: patch.rev, stock: { ...previous } }
  for (const { bin, qty } of patch.changes) restored.stock[bin] = qty
  if (JSON.stringify(full) !== JSON.stringify(restored)) throw Error('Dashboard state differs')

  const allBytes = bytes(full), patchBytes = bytes(patch)
  if (allBytes !== size(snapshot, n) || patchBytes !== size(delta, n)) throw Error('Variable widths')
  refresh.setRate(n)
  const winner = Number(patchBytes < allBytes) // A tie keeps the standalone snapshot.
  if (refresh.winner(0) !== winner || ranges[Number(n >= 37)].winner !== winner) {
    throw Error('Wrong refresh at ' + n + ' changes')
  }
  if (n >= 36 && n <= 38) {
    report.push(`${n} changes. Patch ${patchBytes} B, snapshot ${allBytes} B. Send ${winner ? 'patch' : 'snapshot'}.`)
  }
}
console.log(report.join('\n'))
