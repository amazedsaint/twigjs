// Independent implementations for timings. All assume validated, sorted
// settings and a supplied output buffer, with one row per lookback.
export function makeBaseline(deltas, penalties, lookbacks, kind) {
  const width = penalties.length
  if (kind === 'scalar') {
    return (end, out) => {
      let k = 0
      for (let w = 0; w < lookbacks.length; w++) {
        const start = Math.max(0, end - lookbacks[w])
        for (let j = 0; j < width; j++) {
          const p = penalties[j]
          let x = 0
          for (let i = start; i < end; i++) x = Math.max(-p, Math.min(p, x + deltas[i]))
          out[k++] = x
        }
      }
      return out
    }
  }
  if (kind === 'stride') return stride(deltas, penalties, lookbacks)
  if (kind !== 'sparse') throw Error('Unknown history baseline')

  // The score table prices every prefix. The sparse table gives both
  // extremes of any interval of prefix sums from two overlapping blocks.
  const n = deltas.length + 1
  const scores = new Float64Array(n * width)
  const levels = 32 - Math.clz32(n)
  const low = new Float64Array(n * levels), high = new Float64Array(n * levels)
  for (let i = 1; i < n; i++) {
    const d = deltas[i-1], offset = i * width
    low[i] = high[i] = low[i-1] + d
    for (let j = 0; j < width; j++) {
      const p = penalties[j]
      scores[offset+j] = Math.max(-p, Math.min(p, scores[offset-width+j] + d))
    }
  }
  for (let level = 1; level < levels; level++) {
    const half = 1 << (level-1), offset = (level-1) * n
    const limit = offset + n - 2*half
    for (let i = offset; i <= limit; i++) {
      low[n+i] = Math.min(low[i], low[i+half])
      high[n+i] = Math.max(high[i], high[i+half])
    }
  }

  return (end, out) => {
    let k = 0
    const offset = end * width
    for (let w = 0; w < lookbacks.length; w++) {
      const start = Math.max(0, end - lookbacks[w])
      const level = 31 - Math.clz32(end - start + 1)
      const left = level*n + start, right = level*n + end + 1 - (1 << level)
      const z = low[end] - low[start]
      const down = low[start] - Math.min(low[left], low[right])
      const up = Math.max(high[left], high[right]) - low[start]
      // At spread >= 2p the final value forgets the initial state.
      // Otherwise clipping can only remove excess on one side.
      const half = (up + down) / 2
      // Once all penalties have forgotten, longer windows give the
      // same row. On wide grids copy it in bulk.
      if (width >= 64 && penalties[width-1] <= half) {
        out.set(scores.subarray(offset, offset+width), k)
        for (let row = w+1; row < lookbacks.length; row++) {
          out.copyWithin(row*width, k, k+width)
        }
        return out
      }
      let j = 0
      while (j < width && penalties[j] <= half) out[k++] = scores[offset + j++]
      if (up > down) {
        while (j < width && penalties[j] < up) out[k++] = z - up + penalties[j++]
      } else {
        while (j < width && penalties[j] < down) out[k++] = z + down - penalties[j++]
      }
      for (; j < width; j++) out[k++] = z
    }
    return out
  }
}

function stride(deltas, penalties, lookbacks) {
  const n = deltas.length + 1, width = penalties.length
  const sum = new Float64Array(n)
  const down = new Int32Array(n), up = new Int32Array(n)
  const down8 = new Int32Array(n), up8 = new Int32Array(n)
  const lows = new Int32Array(n), highs = new Int32Array(n)
  // The surviving stack entries are the whole chain of previous strict
  // records. Read both links directly while those ancestors are in hand.
  let a = 0, b = 0
  for (let i = 0; i < n; i++) {
    if (i) sum[i] = sum[i-1] + deltas[i-1]
    const x = sum[i]
    while (a && sum[lows[a-1]] >= x) a--
    while (b && sum[highs[b-1]] <= x) b--
    down[i] = a ? lows[a-1] : -1
    up[i] = b ? highs[b-1] : -1
    down8[i] = a >= 8 ? lows[a-8] : -1
    up8[i] = b >= 8 ? highs[b-8] : -1
    lows[a++] = highs[b++] = i
  }
  const maxSpan = 2*penalties[width-1]
  return (end, out) => {
    const at = sum[end]
    let lo = down[end], hi = up[end], min = at, max = at, fixed = 0
    for (let w = 0; w < lookbacks.length; w++) {
      const start = Math.max(0, end - lookbacks[w]), offset = w*width
      if (w && fixed >= 64) out.copyWithin(offset, offset-width, offset-width+fixed)
      else if (w) for (let j = 0; j < fixed; j++) out[offset+j] = out[offset-width+j]

      // Across a run of lower records the upper record is constant, so
      // every newly resolved penalty uses the same upper anchor. Mirror
      // this argument for upper records. Stop before a change of side.
      while (fixed < width && (lo >= start || hi >= start)) {
        if (lo > hi) {
          const stop = Math.max(start, hi+1), target = max - maxSpan
          while (down8[lo] >= stop && sum[lo] > target) lo = down8[lo]
          while (down[lo] >= stop && sum[lo] > target) lo = down[lo]
          min = sum[lo]
          lo = down[lo]
          while (fixed < width && 2*penalties[fixed] <= max-min) {
            out[offset+fixed] = at - max + penalties[fixed]
            fixed++
          }
        } else {
          const stop = Math.max(start, lo+1), target = min + maxSpan
          while (up8[hi] >= stop && sum[hi] < target) hi = up8[hi]
          while (up[hi] >= stop && sum[hi] < target) hi = up[hi]
          max = sum[hi]
          hi = up[hi]
          while (fixed < width && 2*penalties[fixed] <= max-min) {
            out[offset+fixed] = at - min - penalties[fixed]
            fixed++
          }
        }
      }
      const z = at - sum[start], rise = max - sum[start], fall = sum[start] - min
      let j = fixed
      if (rise > fall) {
        while (j < width && penalties[j] < rise) out[offset+j] = at - max + penalties[j++]
      } else {
        while (j < width && penalties[j] < fall) out[offset+j] = at - min - penalties[j++]
      }
      for (; j < width; j++) out[offset+j] = z
    }
    return out
  }
}
