# Debugging a missing fare range

The ticket picker recommends a discount card for 12 rides, but `intervals(0)` returns `null`. You can still show the recommendation. Leave out the line that says how long the card stays cheapest.

To find out what happened, start with the tie at 12 rides. In the [rail pass example](../examples/rail-pass.ts), single tickets cost 180 cents a ride. The card costs 1,200 cents up front plus 80 cents a ride. Both come to 2,160 cents. Which one should the picker recommend?

## Check the tie rule

Here's a version that gives the discount card the tie. The key line is the `<=` in the reducer.

```ts
import { compile, discover } from '@twigjs/decision'

type Pass = { fee: number; perRide: number }
const passes = [
  { fee: 0, perRide: 180 },    // single tickets
  { fee: 1200, perRide: 80 },  // discount card
  { fee: 3800, perRide: 0 }    // unlimited
]

const preferLast = (rows: readonly Pass[], rides: number) =>
  rows.reduce((best, pass, i) =>
    pass.fee + pass.perRide * rides <= rows[best].fee + rows[best].perRide * rides
      ? i : best, 0)

const fares = compile(preferLast, [passes], 12, { domain: [0, 120] })
console.log(fares.winner(0))     // 1
console.log(fares.intervals(0))  // null
console.log(discover(preferLast))
// { kind: 'unsupported', reason: 'require strict < or >, with first-index ties' }
```

We only build intervals when the first row keeps a tie. Here the reducer picks the last matching row, so TwigJS runs the reducer on each read. If that's the fare policy, keep the code.

If the card should win only when it saves money, use `<` in that same reducer. Here's the equivalent loop for that policy.

```ts
function preferFirst(rows: readonly Pass[], rides: number) {
  const cost = (p: Pass) => p.fee + p.perRide * rides
  let best = 0
  let price = cost(rows[0])
  for (let i = 1; i < rows.length; i++) {
    const next = cost(rows[i])
    if (next < price) {
      best = i
      price = next
    }
  }
  return best
}

const tickets = compile(preferFirst, [passes], 12, { domain: [0, 120] })
console.log(discover(preferFirst).kind)  // 'min'
console.log(tickets.explain(0).above)    // { rate: 13, winner: 1 }
```

At 13 rides the card saves 100 cents. The new rule changed the recommendation at 12, so include that exact case in your tests.

## Check the rows that arrived from the API

`discover` inspects the function without running it. It hasn't seen the fares yet. For instance, the same loop still matches if a service starts sending decimal dollars.

```ts
const dollars = passes.map(p => ({ fee: p.fee / 100, perRide: p.perRide / 100 }))
const quotes = compile(preferFirst, [dollars], 18, { domain: [0, 120] })

console.log(quotes.stats().recognized)  // true
console.log(quotes.intervals(0))        // null
console.log(quotes.stats().declined)    // 1
console.log(quotes.winner(0))           // 1, from the original loop
```

The service now sends `perRide: 0.8` for the card. That fractional field rules out exact integer intervals. If the service has an integer cents field, use it directly. Converting a floating-point total to cents can change a tie. The [rounding example](../examples/exact-money.ts) demonstrates this with a 30-cent bill.

## Reading the diagnostics

| Symptom | Next check |
| --- | --- |
| `recognized` is false | Inspect `stats().reason`. Use `discover(fn)` for a selector, or `discoverScore(score, 'min')` for a single-row price. Use `'max'` when higher scores win. |
| `recognized` is true and `built` is zero | In `auto` the group may still be on its first few reads. `intervals(i)` requests the table immediately without invoking the selector. The `direct` strategy skips table construction. |
| `declined` increased | Check the fields the function reads, including intermediate arithmetic over the whole domain. The scalar builder also declines groups above 65,536 rows. See [numeric limits](api.md#data-contract). |
| Only the bundled app falls back | Log `Function.prototype.toString.call(preferFirst)` in that build. This is the JavaScript Acorn parses. A build step can change the shape of a loop. |

The counters cover all groups on one handle. To isolate one bad fare table, pass just that table to `compile` and request `intervals(0)`.

## What the parser accepts

A selector starts with index zero. The loop visits rows 1 through the end in order and compares the same formula on both rows. You can also compare `cost(rows[i]) < cost(rows[best])` directly. In a `reduce`, use the winning index as the accumulator, seeded with zero. A strict `>` selects the maximum.

Use plain fields like `pass.fee` and safe integer literals. Local `const` bindings can name intermediate expressions. Build scores with `+`, `-` and `*`. Only one factor in a product may depend on a changing input. Multiplying two changing coordinates falls outside the [multi-input model](geometry.md) too.

Keep the scoring arrow inside the selector as above. External helpers, dynamic property names and calls such as `Math.ceil` cause fallback. The parser caps source length at 65,536 UTF-16 code units and the expanded score at 1,024 nodes.

Keep logging and other side effects outside the selector. A cache hit skips the call entirely. Use trusted, pure functions and immutable rows throughout.
