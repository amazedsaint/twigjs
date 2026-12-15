// Only accept complete sweeps. Losing a slow move would favor its controller.
export function readShuttle(csv) {
  const [header, ...lines] = csv.trim().split(/\r?\n/)
  if (header !== 'hz,kd,kg,mm,settle,overshootUm') throw Error('Unexpected shuttle CSV')
  const seen = new Set()
  const records = lines.map((line, i) => {
    const fields = line.split(',')
    const [hz, kd, kg, mm, settle, overshootUm] = fields.map(Number)
    const key = [hz, kd, kg, mm].join('/')
    if (fields.length !== 6 || fields.some(x => !/^\d+$/.test(x) || !Number.isSafeInteger(Number(x))) ||
        ![240, 480].includes(hz) || kd < 40 || kd > 140 || kd % 10 ||
        ![2, 6].includes(kg) || ![200, 250, 400, 450, 600, 650].includes(mm) ||
        settle < 1 || settle > 3 * hz - hz / 10 || seen.has(key)) {
      throw Error('Invalid or duplicate shuttle move at line ' + (i + 2))
    }
    seen.add(key)
    return { hz, kd, kg, mm, settle, overshootUm }
  })
  if (seen.size !== 2 * 11 * 2 * 6) throw Error('Incomplete shuttle sweep')
  return records
}

export function aggregate(records, hz, offset) {
  const distances = [200 + offset, 400 + offset, 600 + offset]
  const rows = []
  for (let kd = 40; kd <= 140; kd += 10) {
    const moves = records.filter(r => r.hz === hz && r.kd === kd && distances.includes(r.mm))
    if (moves.length !== 6) throw Error('Expected six moves per gain')
    const ticks = kg => moves.filter(r => r.kg === kg).reduce((t, r) => t + r.settle, 0)
    rows.push({ kd, light: ticks(2), heavy: ticks(6) })
  }
  return rows
}

// A set is one independent move at each distance, all with the same moving mass.
export const score = (row, heavy) => (100 - heavy) * row.light + heavy * row.heavy
