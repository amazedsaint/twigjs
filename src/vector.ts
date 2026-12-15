import { discoverVectorScore } from "./discover.js";
import type { Expr } from "./discover.js";

const EMPTY: number[] = [];
type Point = Record<string, number>;
type Domain<P> = { [K in keyof P]: readonly [number, number] };

export interface VectorExplanation<P> {
  winner: number;
  /** Infinity if the winner is constant over the declared box. Null on fallback. */
  radius: number | null;
  /** Vary one input at a time, holding every other coordinate fixed. */
  ranges: Domain<P> | null;
  /** A nearest point with a different winner, measured in integer Chebyshev distance. */
  counterexample: {inputs: P; winner: number} | null;
}

/** Check whether the current winner holds throughout the requested box. */
export type VectorStability<P> =
  | {winner: number; stable: true; counterexample: null}
  | {winner: number; stable: false; counterexample: {inputs: P; winner: number}}
  | {winner: number; stable: null; counterexample: null};

export interface VectorDecision<R, P> {
  winner(): number;
  setInputs(next: P): void;
  replace(rows: readonly R[]): void;
  explain(): VectorExplanation<P>;
  /** A positive check allows reuse anywhere in this box, until the rows change. */
  stability(box: Domain<P>): VectorStability<P>;
  stats(): {recognized: boolean; optimized: boolean; reason: string | null;
            scans: number; reuses: number; repairs: number};
}

// A coefficient array stores the constant first, then the slope of each axis.
function coefficients(expr: Expr, row: Point, keys: string[], scale: number[]): number[] | null {
  const v = new Array<number>(keys.length + 1).fill(0);
  switch (expr.op) {
    case "rate": return null;
    case "axis": {
      const j = keys.indexOf(expr.name);
      if (j < 0) return null;
      v[j + 1] = 1;
      break;
    }
    case "const": v[0] = expr.value; break;
    case "field":
      if (!Object.hasOwn(row, expr.name) || !Number.isSafeInteger(row[expr.name])) return null;
      v[0] = row[expr.name];
      break;
    default: {
      const a = coefficients(expr.left, row, keys, scale);
      const b = coefficients(expr.right, row, keys, scale);
      if (!a || !b) return null;
      if (expr.op === "*") {
        // The parser already excludes products of two varying expressions.
        const leftVaries = a.slice(1).some(Boolean);
        if (leftVaries && b.slice(1).some(Boolean)) return null;
        for (let j = 0; j < v.length; j++) v[j] = leftVaries ? a[j] * b[0] : a[0] * b[j];
      } else {
        for (let j = 0; j < v.length; j++) v[j] = expr.op === "+" ? a[j] + b[j] : a[j] - b[j];
      }
    }
  }
  // Bound each original intermediate, even if it would cancel later.
  let total = Math.abs(v[0]);
  for (let j = 0; j < keys.length; j++) total += Math.abs(v[j + 1]) * scale[j];
  return total <= 2 ** 49 ? v : null;
}

function evaluate(v: number[], point: number[]) {
  let score = v[0];
  for (let j = 0; j < point.length; j++) score += v[j + 1] * point[j];
  return score;
}

function quotient(slack: number, slope: number) {
  // Tied scores can subtract to -0. A distance is always nonnegative.
  if (slack === 0) return 0;
  const q = Math.floor(slack / slope);
  return q * slope > slack ? q - 1 : q;
}

/** Compile one set of alternatives against several named, bounded integer inputs. */
export function compileVector<R, P extends { [K in keyof P]: number }>(
  score: (row: R, inputs: P) => number,
  initialRows: readonly R[],
  initial: P,
  options: {domain: Domain<P>; kind?: "min" | "max"}
): VectorDecision<R, P> {
  const kind = options.kind ?? "min";
  if (kind !== "min" && kind !== "max") throw RangeError("invalid direction");
  const sign = kind === "min" ? 1 : -1;
  const d = discoverVectorScore(score, kind);
  const keys = Object.keys(options.domain) as (keyof P & string)[];
  if (!keys.length || keys.length > 64) throw RangeError("expected 1 to 64 axes");
  const low: number[] = [], high: number[] = [], scale: number[] = [];
  for (const k of keys) {
    const range = options.domain[k];
    if (!Array.isArray(range) || range.length !== 2) throw RangeError("invalid domain for " + k);
    const [l, h] = range;
    if (!Number.isInteger(l) || !Number.isInteger(h) || l > h || Math.max(Math.abs(l), Math.abs(h)) > 1e9)
      throw RangeError("invalid domain for " + k);
    low.push(l); high.push(h); scale.push(Math.max(1, Math.abs(l), Math.abs(h)));
  }
  function coordinates(p: P) {
    if (Object.keys(p).length !== keys.length) throw RangeError("wrong number of inputs");
    return keys.map((k, j) => {
      if (!Object.hasOwn(p, k) || !Number.isInteger(p[k]) || p[k] < low[j] || p[k] > high[j])
        throw RangeError("invalid input for " + k);
      return p[k];
    });
  }
  function object(p: number[]) {
    return Object.fromEntries(keys.map((k, j) => [k, p[j]])) as P;
  }
  function prepare(rows: readonly R[]) {
    if (!Array.isArray(rows) || !rows.length) throw RangeError("expected nonempty candidates");
    if (d.kind === "unsupported") return null;
    const vectors: number[][] = [];
    for (const row of rows) {
      const v = coefficients(d.expr, row as Point, keys, scale);
      if (!v) return null;
      vectors.push(sign === 1 ? v : v.map(x => -x));
    }
    return vectors;
  }
  let inputs = coordinates(initial);
  // A native score can enumerate keys. Reconstructing its argument in domain
  // order can change the score even when every named coordinate is correct.
  let nativePoint = d.kind === "unsupported" ? { ...initial } : null;
  let rows = initialRows;
  let vectors = prepare(rows);
  let scans = 0, reuses = 0, repairs = 0;
  let cache: {at: number[]; winner: number; radius: number} | null = null;
  let checked: {lo: number[]; hi: number[]; winner: number} | null = null;
  function choose(p: number[]) {
    let winner = 0;
    const state = vectors ? null : nativePoint ?? object(p);
    const costs = new Array<number>(rows.length);
    for (let i = 0; i < rows.length; ++i) {
      costs[i] = vectors ? evaluate(vectors[i], p) : sign * score(rows[i], state!);
      if (costs[i] < costs[winner]) winner = i;
    }
    ++scans;
    return {winner, costs};
  }

  function analyze(full: boolean): VectorExplanation<P> {
    const {winner: w, costs} = choose(inputs);
    const plain = {winner: w, radius: null, ranges: null, counterexample: null};
    if (!vectors) return plain;
    let radius = Infinity, witness: number[] | null = null;
    const lo = low.slice(), hi = high.slice();
    for (let i = 0; i < rows.length; ++i) {
      if (i === w) continue;
      const slack = costs[i] - costs[w] - (i < w ? 1 : 0);
      let norm = 0;
      // Ordinary reads only need the norm. Allocate a direction vector when
      // someone actually asks for a witness.
      const diff: number[] = full ? vectors[w].slice(1) : EMPTY;
      for (let j = 0; j < keys.length; ++j) {
        const slope = vectors[w][j+1] - vectors[i][j+1];
        if (full) diff[j] = slope;
        norm += Math.abs(slope);
        if (!full || !slope) continue;
        const reach = quotient(slack, Math.abs(slope));
        if (slope > 0) hi[j] = Math.min(hi[j], inputs[j] + reach);
        else lo[j] = Math.max(lo[j], inputs[j] - reach);
      }
      if (!norm) continue;
      // A cheap inner cube suffices for reuse. Explanation tightens it at box faces.
      const safe = quotient(slack, norm);
      if (!full) { radius = Math.min(radius, safe); continue; }
      if (safe >= radius) continue;
      const room = diff.map((s, j) => s > 0 ? high[j] - inputs[j] : inputs[j] - low[j]);
      function gain(r: number) {
        let value = 0;
        for (let j = 0; j < diff.length; ++j) value += Math.abs(diff[j]) * Math.min(r, room[j]);
        return value;
      }
      let a = safe, b = Math.min(radius, Math.max(...room));
      if (b <= a || gain(b) <= slack) continue;
      while (b > a + 1) {
        const mid = Math.floor((a + b) / 2);
        if (gain(mid) <= slack) a = mid;
        else b = mid;
      }
      radius = a;
      witness = inputs.map((x, j) => x + Math.sign(diff[j]) * Math.min(b, room[j]));
    }
    cache = {at: inputs, winner: w, radius};
    if (!full) return plain;
    const ranges = Object.fromEntries(keys.map((k,j) => [k, [lo[j], hi[j]] as const])) as Domain<P>;
    const counterexample = witness ? {inputs: object(witness), winner: choose(witness).winner} : null;
    return {winner:w, radius, ranges, counterexample};
  }

  function winner() {
    if (cache && inputs.every((x, j) => Math.abs(x - cache!.at[j]) <= cache!.radius)) {
      ++reuses;
      return cache.winner;
    }
    if (checked && inputs.every((x, j) => x >= checked!.lo[j] && x <= checked!.hi[j])) {
      ++reuses;
      return checked.winner;
    }
    return analyze(false).winner;
  }

  function stability(box: Domain<P>): VectorStability<P> {
    if (!box || typeof box !== "object" || Object.keys(box).length !== keys.length) {
      throw RangeError("expected a range for each input");
    }
    // Copy endpoints. Later edits to the caller's box must not expand a proof.
    const lo: number[] = [], hi: number[] = [];
    for (let j = 0; j < keys.length; j++) {
      const k = keys[j];
      const range = box[k];
      if (!Object.hasOwn(box, k) || !Array.isArray(range) || range.length !== 2 ||
          !Number.isInteger(range[0]) || !Number.isInteger(range[1]) ||
          range[0] < low[j] || range[0] > range[1] || range[1] > high[j]) {
        throw RangeError("invalid range for " + k);
      }
      lo.push(range[0]);
      hi.push(range[1]);
    }
    const w = winner();
    if (!vectors) return {winner: w, stable: null, counterexample: null};

    // The worst point for w depends on the rival. Maximize cost(w) - cost(i)
    // one coordinate at a time. Checking a single common corner is unsound.
    const current = vectors[w], corner = new Array<number>(keys.length);
    for (let i = 0; i < vectors.length; i++) {
      if (i === w) continue;
      const rival = vectors[i];
      let gap = current[0] - rival[0];
      for (let j = 0; j < keys.length; j++) {
        const slope = current[j + 1] - rival[j + 1];
        corner[j] = slope > 0 ? hi[j] : lo[j];
        gap += slope * corner[j];
      }
      if (gap > 0 || (gap === 0 && i < w)) {
        // A third option can beat both at this corner.
        return {winner: w, stable: false,
          counterexample: {inputs: object(corner), winner: choose(corner).winner}};
      }
    }
    checked = {lo, hi, winner: w};
    return {winner: w, stable: true, counterexample: null};
  }

  return {
    winner, stability,
    setInputs(next) {
      const at = coordinates(next);
      if (nativePoint) nativePoint = { ...next };
      inputs = at;
    },
    replace(next) {
      const prepared = prepare(next);
      rows = next; vectors = prepared; cache = null; checked = null; ++repairs;
    },
    explain() { return analyze(true); },
    stats() {
      const reason = d.kind === "unsupported" ? d.reason :
        vectors ? null : "Numeric guard failed or a score axis is absent from the domain";
      return {recognized: d.kind !== "unsupported", optimized: !!vectors, reason, scans, reuses, repairs};
    }
  };
}
