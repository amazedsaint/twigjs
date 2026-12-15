import assert from 'node:assert/strict'
import test from 'node:test'
import { compileExpectedLoss, verifyExpectedLoss } from '@twigjs/decision/quant'

// Include probability vectors with zeros, including mass on a single state.
function simplex(total, columns) {
  if (columns === 1) return [[total]]
  const all = []
  for (let i = 0; i <= total; i++) {
    for (const rest of simplex(total - i, columns - 1)) all.push([i, ...rest])
  }
  return all
}

const distance = (p, q) => p.reduce((d, v, s) => d + Math.abs(v - q[s]), 0) / 2

// Small signed integer inputs. No sorting or normalization, and ties stay
// with the first action in the caller's menu.
function choose(rows, losses, weights, fee) {
  let best = Infinity, winner = 0
  for (let i = 0; i < rows.length; i++) {
    let cost = 0
    for (let s = 0; s < weights.length; s++) {
      cost += weights[s] * (losses[i][s] + rows[i].slope * fee)
    }
    if (cost < best) { best = cost; winner = i }
  }
  return winner
}

function checkWeights(p, q) {
  assert.equal(q.length, p.length)
  assert.ok(q.every(v => Number.isInteger(v) && v >= 0))
  const total = xs => xs.reduce((a, b) => a + b, 0)
  assert.equal(total(q), total(p))
}

function checkMenu(losses, slopes) {
  const rows = losses.map((row, i) => ({ name: String(i), slope: slopes[i], losses: row }))
  const total = 4, fees = [-2, -1, 0, 1, 2]
  const weights = simplex(total, losses[0].length)
  const cases = weights.map(p => ({ p, plan: compileExpectedLoss(rows, p, [-2, 2]) }))

  for (const error of [0, 1]) {
    // Enumerate *every* integer entry in each error box, including the
    // interior. Cache only the set of possible winners at each point.
    const outcomes = weights.map(q => {
      const sets = fees.map(() => new Set())
      const changed = losses.map(r => r.slice())
      const m = q.length, base = 2 * error + 1
      for (let code = 0; code < base ** (rows.length * m); code++) {
        let digits = code
        for (let i = 0; i < rows.length; i++) for (let s = 0; s < m; s++) {
          changed[i][s] = losses[i][s] + digits % base - error
          digits = Math.floor(digits / base)
        }
        fees.forEach((x, f) => sets[f].add(choose(rows, changed, q, x)))
      }
      return sets
    })

    for (const { p, plan } of cases) {
      const nominal = fees.map(x => choose(rows, losses, p, x))
      const firstFailure = nominal.map((winner, f) => {
        let first = total + 1
        weights.forEach((q, j) => {
          const set = outcomes[j][f]
          if (set.size !== 1 || !set.has(winner)) first = Math.min(first, distance(p, q))
        })
        return first
      })
      if (!error) fees.forEach((x, f) => {
        const { winner, radius, counterexample: alt, numerator, total: units } = plan.explain(x)
        assert.equal(plan.winner(x), nominal[f])
        assert.equal(winner, nominal[f])
        assert.equal(units, total)
        assert.equal(numerator, losses[winner].reduce((cost, v, s) =>
          cost + p[s] * (v + slopes[winner] * x), 0))
        assert.equal(radius, firstFailure[f] - 1)
        if (radius === total) return assert.equal(alt, null)
        checkWeights(p, alt.weights)
        assert.equal(alt.moves, radius + 1)
        assert.equal(distance(p, alt.weights), alt.moves)
        assert.equal(alt.winner, choose(rows, losses, alt.weights, x))
        assert.notEqual(alt.winner, winner)
      })

      for (let moves = 0; moves <= total; moves++) {
        const budget = { moves, error }
        const expected = nominal.map((w, f) => moves < firstFailure[f] ? w : null)
        const bands = []
        for (const [f, winner] of expected.entries()) {
          if (bands.at(-1)?.winner === winner) bands.at(-1).hi = fees[f]
          else bands.push({ lo: fees[f], hi: fees[f], winner })
        }
        assert.deepEqual(plan.intervals(budget), bands)

        for (let a = 0; a < fees.length; a++) for (let b = a; b < fees.length; b++) {
          const span = [fees[a], fees[b]]
          const result = plan.certify(span, budget)
          const stable = expected.slice(a, b + 1).every(w => w === nominal[a])
          assert.equal(result.stable, stable)
          if (stable) {
            assert.equal(result.proof.winner, nominal[a])
            assert.ok(verifyExpectedLoss(rows, p, span, budget, result.proof))
          } else {
            // No certificate can establish stability over a region with a reversal.
            const fake = { winner: nominal[a], thresholds: rows.map(() => 0) }
            assert.equal(verifyExpectedLoss(rows, p, span, budget, fake), false)
            const alt = result.counterexample
            assert.ok(Number.isInteger(alt.fee) && alt.fee >= span[0] && alt.fee <= span[1])
            checkWeights(p, alt.weights)
            assert.ok(distance(p, alt.weights) <= moves)
            losses.forEach((row, i) => row.forEach((v, s) => {
              const y = alt.losses[i][s]
              assert.ok(Number.isInteger(y) && Math.abs(y - v) <= error)
            }))
            assert.equal(alt.winner, choose(rows, alt.losses, alt.weights, alt.fee))
            assert.notEqual(alt.winner, nominal[a])
          }
        }
      }
    }
  }
}

test('expected loss agrees with every distribution, cell perturbation and fee subrange', () => {
  // At a tie, reversing the rows changes which budget first breaks the decision.
  checkMenu([[4, 4], [0, 6]], [0, 1])
  checkMenu([[0, 6], [4, 4]], [1, 0])
  checkMenu([[1, -3, 2], [1, 2, -2]], [-1, 1])
  checkMenu([[0, 0], [0, 0], [0, 0]], [0, 1, -1])
  checkMenu([[4, -2], [-3, 6], [0, 1]], [2, 0, 0])
  checkMenu([[-6, -6], [4, 5]], [0, 1])
  checkMenu([[5]], [-1])
})
