import { compileVector } from './vector.js'

const paths = ['a725', 'x925', 'mapped', 'copy'] as const
export type Gb10Path = typeof paths[number]
/** One timing of every path at a single resolution. All times in nanoseconds. */
export type Gb10Sample = { width: number; height: number } & Record<Gb10Path, number>
export type Gb10Wait = { a725: number; x925: number; gpu: number }
export type Gb10Box = { [K in keyof Gb10Wait]: readonly [number, number] }

const idle = { a725: 0, x925: 0, gpu: 0 }
const domain: Gb10Box = { a725: [0, 1e9], x925: [0, 1e9], gpu: [0, 1e9] }

/** Select a host-to-host mask implementation for one calibrated frame shape.
 * Each row uses a nearest-rank percentile. The two CUDA paths share one queue.
 * No hardware access or interpolation. The caller supplies additional waits.
 */
export function compileGb10Depth(samples: readonly Gb10Sample[], percentile = 50) {
  if (!Number.isInteger(percentile) || percentile < 1 || percentile > 100) {
    throw RangeError('percentile must be an integer in [1, 100]')
  }
  if (!samples.length) throw RangeError('expected timing samples')
  const { width, height } = samples[0]
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw RangeError('invalid frame dimensions')
  }
  function measure(batch: readonly Gb10Sample[]) {
    if (!batch.length) throw RangeError('expected timing samples')
    for (const s of batch) {
      if (s.width !== width || s.height !== height) throw RangeError('use one resolution per profile')
      for (const key of paths) {
        if (!Number.isSafeInteger(s[key]) || s[key] <= 0 || s[key] > 2 ** 48) {
          throw RangeError('expected positive integer nanosecond timings up to 2^48')
        }
      }
    }
    const rank = Math.ceil(batch.length * percentile / 100) - 1
    return paths.map(path => ({
      path,
      ns: batch.map(s => s[path]).sort((a, b) => a - b)[rank],
      small: Number(path === 'a725'),
      big: Number(path === 'x925'),
      gpu: Number(path === 'mapped' || path === 'copy')
    }))
  }
  let rows = measure(samples)
  const time = (r: typeof rows[number], q: Gb10Wait) =>
    r.ns + r.small * q.a725 + r.big * q.x925 + r.gpu * q.gpu
  const route = compileVector(time, rows, idle, { domain })
  return {
    width, height, percentile,
    plan(wait: Gb10Wait = idle) {
      route.setInputs(wait)
      const row = rows[route.winner()]
      return { path: row.path, timeNs: time(row, wait) }
    },
    /** Does the choice at 'wait' hold throughout the whole queue box? */
    stability(wait: Gb10Wait, box: Gb10Box) {
      route.setInputs(wait)
      const result = route.stability(box)
      const point = result.counterexample
      return {
        path: rows[result.winner].path,
        stable: result.stable,
        counterexample: point && { wait: point.inputs, path: rows[point.winner].path }
      }
    },
    replace(next: readonly Gb10Sample[]) {
      const measured = measure(next)
      route.replace(measured)
      rows = measured
    }
  }
}
