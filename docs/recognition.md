# Why did `intervals(0)` return `null`?

Check `stats().recognized` first. If it's false, `stats().reason` tells you where the parser stopped. If it's true, check for `strategy: 'direct'` before inspecting the rows.

## A tie changes the answer

At 12 rides, single tickets cost `12 × 180 = 2,160` cents. A discount card costs `1,200 + 12 × 80 = 2,160`. Which one do you recommend?

The `<=` below gives the tie to the **last** matching fare. TwigJS builds intervals only when the first row keeps the tie. It still calls your reducer for the winner.

```ts
import { compile, discover } from '@twigjs/decision'

type Pass = { fee: number; perRide: number }
const passes = [
  { fee: 0, perRide: 180 },    // single tickets
  { fee: 1200, perRide: 80 },  // discount card
  { fee: 3800, perRide: 0 }    // unlimited
]

function preferLast(rows: readonly Pass[], rides: number) {
  const cost = (p: Pass) => p.fee + p.perRide * rides
  return rows.reduce((best, pass, i) =>
    cost(pass) <= cost(rows[best]) ? i : best, 0)
}

const fares = compile(preferLast, [passes], 12, { domain: [0, 120] })
console.log(fares.winner(0))     // 1
console.log(fares.intervals(0))  // null
console.log(discover(preferLast))
// { kind: 'unsupported', reason: 'require strict < or >, with first-index ties' }
```

If that's your policy, keep `<=`. If the card must save money, use `<` in the reducer or write the equivalent loop.

```ts
function preferFirst(rows: readonly Pass[], rides: number) {
  const cost = (p: Pass) => p.fee + p.perRide * rides
  let best = 0
  for (let i = 1; i < rows.length; i++) {
    if (cost(rows[i]) < cost(rows[best])) best = i
  }
  return best
}

const tickets = compile(preferFirst, [passes], 12, { domain: [0, 120] })
console.log(discover(preferFirst).kind)  // 'min'
console.log(tickets.explain(0).above)    // { rate: 13, winner: 1 }
```

At 13 rides the card saves a dollar under either policy. A test at 13 alone would miss the difference at 12.

## Same loop, different units

`discover` reads JavaScript without running it. It can't tell whether the prices are in cents or dollars.

```ts
const dollars = passes.map(p => ({ fee: p.fee / 100, perRide: p.perRide / 100 }))
const quotes = compile(preferFirst, [dollars], 18, { domain: [0, 120] })

console.log(quotes.stats().recognized)  // true
console.log(quotes.intervals(0))        // null
console.log(quotes.stats().declined)    // 1
console.log(quotes.winner(0))           // 1, from the original loop
```

Here the card costs `0.8` per ride. A fractional field rules out integer intervals. Use the original cents if you have them. [Rounding a floating-point total](../examples/exact-money.ts) can change a tie.

## Can I store the current best price?

Yes. In a strict comparison loop, `best = i` followed by `price = cost(rows[best])` reads the new winner. Reverse the statements and that read still sees the old one. A saved alias of the earlier row also stays old. TwigJS [checks the order](../test/discovery-audit.mjs) and falls back when the cached score would be stale.

## Reading the diagnostics

| Symptom | What to check |
| --- | --- |
| `recognized: false` | Try `discover(fn)` on a selector or `discoverScore(score, 'min')` on a price function. Use `'max'` for higher scores. |
| `recognized: true` and `built: 0` | `auto` waits for repeated use. Ask for `intervals(0)` to force an attempt. `direct` never builds tables. |
| `declined` increased | Inspect one group at a time. The builder checks intermediate arithmetic across the domain and declines groups over 65,536 rows. See the [data contract](api.md#data-contract). |
| Only production fails | Inspect `Function.prototype.toString.call(fn)` in the bundle. A build step can rewrite the loop that Acorn sees. |

## What the parser accepts

Compare the same formula on both rows with `<` or `>`. Start with index zero. A loop visits each remaining row in order. A reducer carries the winning index. Keep the scoring arrow inside the selector.

Use plain fields and safe integer literals. You can name intermediate results with `const`. Use `+` and `-` for sums and differences. In a product, only one factor may depend on changing inputs. The parser accepts up to 65,536 UTF-16 code units of source and 1,024 nodes per expanded score.

External helpers and computed field names cause fallback. For rounding such as `Math.ceil` on a small domain, try [`compileDiscrete`](discrete.md). Keep selectors pure and rows immutable. A cache hit skips your code.

After [setup](../README.md#quick-start), run `node examples/rail-pass.ts` to see [all the fare ranges](../examples/rail-pass.ts).

[All guides](README.md) · [Use a table for rounded values](discrete.md)
