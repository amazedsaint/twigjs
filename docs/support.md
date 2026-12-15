# Which days do we need to explain a hedge decision?

A risk reviewer wants to reproduce a year's worst missed opportunities for nine hedge choices. How many dates have to go in the report?

For the [2025 Treasury replay](quant.md#nine-hedges-and-a-year-of-rates), **three dates suffice, and every one is necessary**. That's for all nine choices at every whole-dollar fee from $0 to $1,500. The positions are hypothetical.

## Run the check

After [setup](../README.md#quick-start), run `node examples/treasury-support.mjs`. The [example](../examples/treasury-support.mjs) compares all 13,509 hedge and fee combinations with a direct scan of all 248 moves.

## Read the result

Regret is the gap to the cheapest choice on the same day. At zero fees, removing any of these days lowers the largest gap for at least one hedge.

| Omit this day | Two-year lots | Ten-year lots | Worst gap with all days | Worst gap without it |
| --- | ---: | ---: | ---: | ---: |
| April 7 | 1 | 0 | $1,880 | $1,800 |
| April 9 | 0 | 1 | $2,080 | $1,620 |
| August 1 | 2 | 1 | $2,840 | $2,440 |

Each day is the only one attaining that maximum. Removing more days can only make the maximum smaller. This proves the lower bound. An independent certificate check establishes that the three dates together are sufficient.

## Try your own loss table

1. Build one row per action. Put the scenarios in the same order in every row. Use integer losses before fees. A slope can be one number or an array of sensitivities in scenario order.
2. Run the audit. Keep the original data so someone else can check the report.

```ts
import { auditRegretSupport, verifyRegretSupport } from '@twigjs/decision/quant'

const rows = [
  { name: 'Trade', losses: [3, 1, 3], slope: [-1, 1, 0] },
  { name: 'Cash',  losses: [0, 0, 0], slope: 0 }
]
const fees = [0, 2] as const
const audit = auditRegretSupport(rows, fees)

console.log(audit.scenarios) // [2]
console.log(audit.minimum)   // true
console.log(verifyRegretSupport(rows, fees, audit)) // true
```

Here the first two scenarios give the right worst gap at fees 0 and 2. At fee 1 both show a gap of 2. Only the last scenario gives the true gap of 3. Cash wins either way. Checking only the winner would miss the error.

`scenarios` contains zero-based original indices. `necessary` lists strict maxima with a row, fee and the best remaining gap (`nextBest`, or `null` if there is no other scenario). When `minimum` is false, the subset preserves all regrets but we haven't certified its smallest possible size. Ties can leave that question open.

## Why the check works

On each span of a [regret certificate](quant-math.md#what-the-certificate-proves), a row’s maximum regret is affine. Every gap to a fixed rival in a fixed scenario is also affine and lies at or below that maximum. If it meets the maximum at an interior fee, it must coincide throughout the span. Otherwise it would exceed the maximum on one side. For spans of one or two integers, the audit checks each fee.

The audit selects unique maxima first, then fills uncovered ties in row order. It compiles a fresh proof on the subset and maps its witnesses back to the original columns. The verifier checks the proof against the entire book. A retained witness attains each full maximum, so no omitted day could have made it larger.

This costs two compilations plus the checks. Use it to explain a result after discovery. Alongside the [normal limits](api.md#one-fee-several-scenarios), each audit stage caps rows × scenarios × work items at 2,000,000. Items are probe fees, proof spans or necessity checks, depending on the stage.

If the desk can remove positions, [keep six dates instead](menus.md). The original three give the wrong winner for 99 of the 511 possible menus.

The guarantee covers this loss table and fee range. Changes to a portfolio or a loss cap require a fresh analysis. Never use the retained days alone to estimate event frequencies or average tail losses.

[All guides](README.md) · [Treasury data](../examples/data/treasury.md)
