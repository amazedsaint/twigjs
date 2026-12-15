// Independent, hand-specialized competitors for the benchmark's first argmin
// of fixed + units * x. No SDK code, discovery, validation or trace lookahead.
// Inputs are nonempty, equal-width arrays of immutable bids, |coefficient|
// <= 1e6. x is an integer from 0 to 4096. Replacements take a whole group.
// Packed, interval, kinetic and hull maintain the full winner vector eagerly
// with O(1) queries. Lazy and lookup defer work to individual reads.
const MAX = 4096

export function manual(plan, groups, x) {
  switch (plan) {
    case 'lazy': return new Lazy(groups, x)
    case 'deferred': return new Deferred(groups, x)
    case 'lookup': return new Lookup(groups, x)
    case 'packed': return new Packed(groups, x)
    case 'interval': return new Interval(groups, x)
    case 'kinetic': return new Envelope(groups, x, true)
    case 'hull': return new Envelope(groups, x, false)
    default: throw new Error('Unknown manual baseline ' + plan)
  }
}

// Contiguous pairs of signed integer coefficients. The actual products and
// sums use JS Number, since a cost can exceed Int32. O(nk) per changed rate.
class Packed {
  constructor(groups, x) {
    const n = groups.length
    this.stride = groups[0].length * 2
    this.data = new Int32Array(n * this.stride)
    this.out = new Int32Array(n)
    this.x = x
    for (let i = 0; i < n; ++i) this.replace(i, groups[i])
  }
  replace(i, row) {
    const data = this.data, x = this.x
    let offset = i * this.stride, best = Infinity, w = 0
    for (let j = 0; j < row.length; ++j) {
      const a = row[j].fixed, b = row[j].units
      data[offset++] = a
      data[offset++] = b
      const c = a + b * x
      if (c < best) { best = c; w = j }
    }
    this.out[i] = w
  }
  setRate(x) {
    if (this.x === x) return
    this.x = x
    const data = this.data, out = this.out, stride = this.stride
    for (let p = 0, i = 0; i < out.length; ++i, p += stride) {
      let best = data[p] + x * data[p + 1], w = 0
      for (let j = 2; j < stride; j += 2) {
        const c = data[p + j] + x * data[p + j + 1]
        if (c < best) { best = c; w = j }
      }
      out[i] = w >>> 1
    }
  }
  winner(i) { return this.out[i] }
}

// Bucket t represents the boundary between t - 1 and t. Intrusive lists
// give O(1) insertion and removal. ID 0 is reserved as the null link.
class Buckets {
  constructor(capacity) {
    this.head = new Uint32Array(MAX + 1)
    this.prev = new Uint32Array(capacity)
    this.next = new Uint32Array(capacity)
  }
  insert(t, id) {
    const first = this.head[t]
    this.prev[id] = 0
    this.next[id] = first
    if (first) this.prev[first] = id
    this.head[t] = id
  }
  remove(t, id) {
    const p = this.prev[id], q = this.next[id]
    if (p) this.next[p] = q
    else this.head[t] = q
    if (q) this.prev[q] = p
  }
}

// Index only the two limits of each current winning interval. At a jump,
// solve each invalidated group once at the destination. Work per update is
// O(|delta| + k * affected groups), O(k) for replacing one group.
class Interval {
  constructor(groups, x) {
    const n = groups.length
    this.rows = groups.slice()
    this.x = x
    this.out = new Int32Array(n)
    this.lower = new Uint16Array(n)
    this.upper = new Uint16Array(n)
    this.down = new Buckets(n + 1)
    this.up = new Buckets(n + 1)
    for (let i = 0; i < n; ++i) this.solve(i)
  }
  solve(i) {
    const id = i + 1
    if (this.lower[i]) this.down.remove(this.lower[i], id)
    if (this.upper[i]) this.up.remove(this.upper[i], id)
    const row = this.rows[i], x = this.x
    let w = 0, cost = row[0].fixed + row[0].units * x
    for (let j = 1; j < row.length; ++j) {
      const c = row[j].fixed + row[j].units * x
      if (c < cost) { cost = c; w = j }
    }
    this.out[i] = w
    const a = row[w].fixed, b = row[w].units
    let lo = 0, hi = MAX
    // A lower index wins exact ties. For w to beat j we need
    // (b - b_j) x <= a_j - a - [j < w]. Ignore parallel competitors.
    for (let j = 0; j < row.length; ++j) {
      const d = b - row[j].units, t = row[j].fixed - a - (j < w ? 1 : 0)
      if (d > 0) hi = Math.min(hi, Math.floor(t / d))
      if (d < 0) lo = Math.max(lo, Math.ceil(t / d))
    }
    this.lower[i] = lo
    this.upper[i] = hi < MAX ? hi + 1 : 0
    if (lo) this.down.insert(lo, id)
    if (hi < MAX) this.up.insert(hi + 1, id)
  }
  replace(i, row) {
    this.rows[i] = row
    this.solve(i)
  }
  setRate(x) {
    const old = this.x
    this.x = x
    // Reinstalled bounds cannot be crossed again during this update.
    if (x > old) {
      const head = this.up.head
      for (let t = old + 1; t <= x; ++t) while (head[t]) this.solve(head[t] - 1)
    } else {
      const head = this.down.head
      for (let t = old; t > x; --t) while (head[t]) this.solve(head[t] - 1)
    }
  }
  winner(i) { return this.out[i] }
}

// Gift-wrap the integer lower envelope of each group. At each step the
// next winning line has a strictly lower slope. If several lines beat the
// current one on the same first tick, choose lowest cost then lowest index.
// Building or repairing a row takes O(kh), h <= k winning segments.
// All ratios here have integer numerators of magnitude <= 2,000,001,
// so IEEE double division cannot round a noninteger across its floor.
//
// 'kinetic' indexes all crossings with an intrusive list per boundary.
// Its update costs O(|delta| + crossed events). 'hull' omits that index
// and directly looks up the winner in every group's stored envelope.
// Storage is O(nk + MAX) for kinetic and O(nk) for hull.
class Envelope {
  constructor(groups, x, kinetic) {
    const n = groups.length, k = groups[0].length
    this.stride = k + 1  // includes one sentinel after the last segment
    const slots = n * this.stride
    this.starts = new Uint16Array(slots)
    this.bids = new Int32Array(slots)
    this.out = new Int32Array(n)
    this.events = kinetic ? new Buckets(slots) : null
    this.x = x
    for (let i = 0; i < n; ++i) this.replace(i, groups[i])
  }
  replace(i, row) {
    const starts = this.starts, bids = this.bids, events = this.events
    const base = i * this.stride
    if (events) {
      for (let p = base + 1; starts[p] && starts[p] <= MAX; ++p)
        events.remove(starts[p], p)
    }
    let w = 0, end = 0
    for (let j = 1; j < row.length; ++j) {
      if (row[j].fixed < row[w].fixed) w = j
      if (row[j].fixed + MAX * row[j].units < row[end].fixed + MAX * row[end].units) end = j
    }
    let p = base
    bids[p] = w
    this.out[i] = w
    while (w !== end) {
      const a = row[w].fixed, b = row[w].units
      let first = MAX + 1, next = -1, price = Infinity
      for (let j = 0; j < row.length; ++j) {
        const d = b - row[j].units
        if (d <= 0) continue
        const t = Math.floor((row[j].fixed - a - (j < w ? 1 : 0)) / d) + 1
        if (t > first) continue
        const cost = row[j].fixed + t * row[j].units
        if (t < first || cost < price) {
          first = t
          next = j
          price = cost
        }
      }
      ++p
      starts[p] = first
      bids[p] = next
      if (first <= this.x) this.out[i] = next
      if (events) events.insert(first, p)
      w = next
    }
    starts[p + 1] = MAX + 1
  }
  setRate(x) {
    const old = this.x
    if (x === old) return
    this.x = x
    const { events, stride, out, bids } = this
    if (!events) {
      const starts = this.starts
      for (let i = 0, base = 0; i < out.length; ++i, base += stride) {
        let p = base
        while (starts[p + 1] <= x) ++p
        out[i] = bids[p]
      }
      return
    }
    const { head, next } = events
    if (x > old) {
      for (let t = old + 1; t <= x; ++t)
        for (let p = head[t]; p; p = next[p]) out[(p / stride) | 0] = bids[p]
    } else {
      for (let t = old; t > x; --t)
        for (let p = head[t]; p; p = next[p]) out[(p / stride) | 0] = bids[p - 1]
    }
  }
  winner(i) { return this.out[i] }
}

// Rate changes and group replacements take O(1). Each stale group incurs
// one O(k) scan on its next read. Repeated reads at the same rate are O(1).
class Lazy {
  constructor(groups, x) {
    this.rows = groups.slice()
    this.last = new Int32Array(groups.length).fill(-1)
    this.out = new Int32Array(groups.length)
    this.x = x
  }
  replace(i, row) {
    this.rows[i] = row
    this.last[i] = -1
  }
  setRate(x) { this.x = x }
  winner(i) {
    const x = this.x
    if (this.last[i] === x) return this.out[i]
    const row = this.rows[i]
    let best = row[0].fixed + x * row[0].units, w = 0
    for (let j = 1; j < row.length; ++j) {
      const c = row[j].fixed + x * row[j].units
      if (c < best) { best = c; w = j }
    }
    this.last[i] = x
    this.out[i] = w
    return w
  }
}

// Use the same gift-wrapped envelope as hull. Skip the global winner update
// on a rate change and find the right segment only on demand. O(h) per read.
class Lookup extends Envelope {
  constructor(groups, x) { super(groups, x, false) }
  setRate(x) { this.x = x }
  winner(i) {
    let p = i * this.stride
    while (this.starts[p + 1] <= this.x) ++p
    return this.bids[p]
  }
}

// Same envelope algorithm as lookup, only for groups actually read.
// Avoid even the O(n*k) typed array allocation for invisible rows.
class Deferred {
  constructor(groups,x){
    this.rows=groups.slice()
    this.lookup=new Array(groups.length)
    this.x=x
  }
  setRate(x){this.x=x}
  replace(i,row){this.rows[i]=row;this.lookup[i]=null}
  winner(i){
    const q=this.lookup[i]??=new Lookup([this.rows[i]],this.x)
    q.x=this.x
    return q.winner(0)
  }
}
