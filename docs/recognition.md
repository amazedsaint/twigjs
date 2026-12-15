# Why didn't TwigJS find a range?

A gym offers day passes at $8 a visit or a monthly membership for $56. At seven visits the bill is the same. A signup page might say “Stick with day passes until your eighth visit.”

That word *eighth* depends on one character in the code.

```ts
import { compile, discover } from '@twigjs/decision'

type Plan = { monthly: number, perVisit: number }
const plans = [
  { monthly: 0, perVisit: 800 },
  { monthly: 5600, perVisit: 0 }
]

function cheapest(plans: readonly Plan[], visits: number) {
  const cost = (p: Plan) => p.monthly + p.perVisit * visits
  let best = 0
  let price = cost(plans[0])
  for (let i = 1; i < plans.length; i++) {
    const next = cost(plans[i])
    if (next < price) {
      best = i
      price = next
    }
  }
  return best
}

console.log(discover(cheapest).kind)          // 'min'
const gym = compile(cheapest, [plans], 7, { domain: [0, 31] })
console.log(gym.explain(0).above)             // { rate: 8, winner: 1 }
```

Change `<` to `<=`. Now the membership wins at seven visits because it comes last. TwigJS only builds intervals for comparisons that keep the first row on a tie. It runs the revised function as written, so `gym.winner(0)` returns 1 and the bounds in `gym.explain(0)` are null. If that's the tie rule you want, keep it.

## Check the code, then the numbers

Run `discover(cheapest)` to inspect the function without calling it. For a score alone, use `discoverScore(score, 'min')` or `discoverScore(score, 'max')`.

| What you see | What to check |
| --- | --- |
| `kind: 'unsupported'` | Read `reason`. A call to a helper defined outside the function is enough to prevent recognition. |
| `stats().recognized` is true but `stats().built` is zero | In auto mode, the group may still be using the original loop. Call `explain(0)` or `intervals(0)` to try building the first group now. The `direct` strategy always skips that work. |
| `explain(0).lo` is null and `stats().declined` went up | Check for fractional fields and large intermediate values. A group with more than 65,536 rows also takes the original path. See [the numeric limits](api.md#data-contract). |
| It works in development and fails to match in production | Run `discover` on the bundled function. To see what the parser sees, print `Function.prototype.toString.call(cheapest)` in that build. |

The [money example](../examples/exact-money.ts) shows why checking the data matters. JavaScript treats `0.10 + 0.20` as slightly larger than `0.30`. Switching to whole cents changes which row wins that comparison. Choose units and rounding rules in the application.

## Which functions match?

The loop above starts with row zero and checks each remaining row once. You can skip the `price` variable and compare `cost(plans[i]) < cost(plans[best])` directly. The parser checks that the two sides use the same arithmetic on their respective rows. Use `>` for a maximum.

If your code uses `reduce`, keep the index as the accumulator. This version makes the same choice as the original gym loop.

```ts
const cheapestByIndex = (plans: readonly Plan[], visits: number) =>
  plans.reduce((best, plan, i) =>
    plan.monthly + plan.perVisit * visits <
    plans[best].monthly + plans[best].perVisit * visits ? i : best, 0)
```

See [the rail pass example](../examples/rail-pass.ts) for a complete program that walks the winning ranges one by one.

For a score, TwigJS reads fields such as `plan.monthly` and supports local constants, safe integer literals and arithmetic with `+`, `-` and `*`. Each product can have only one factor that depends on a changing input. For example, `plan.perVisit * visits` works. Multiplying by `visits` again doesn't. With [several inputs](geometry.md), multiplying two changing coordinates also falls outside the supported syntax.

TwigJS uses Acorn to parse the JavaScript that remains after TypeScript removes the types. It can't inspect closed-over values. It rejects dynamic property names and arbitrary calls. The parser caps source length at 65,536 UTF-16 code units and expanded score expressions at 1,024 nodes.

Use trusted, pure functions and immutable plain data. TwigJS can call your function on a fallback, and it can skip the call on a cache hit. Keep effects such as logging a purchase outside the selector.
