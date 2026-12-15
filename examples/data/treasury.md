# Treasury rates used in the hedge examples

[treasury-2025.csv](treasury-2025.csv) contains all 249 dates in the [U.S. Treasury’s 2025 par yield table](https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?field_tdr_date_value=2025&type=daily_treasury_yield_curve), January 2 through December 31. The [hedge examples](../../docs/quant.md#nine-hedges-and-a-year-of-rates) subtract consecutive observations to get 248 moves. We leave gaps between published dates alone.

Values are basis points. For example, `y2` starts at 425 (4.25%) and rises to 428. The move is +3 basis points. A yield change alone doesn’t tell you a bond’s return. [Treasury methodology](https://home.treasury.gov/policy-issues/financing-the-government/interest-rate-statistics)

## Rebuild the CSV

Download the annual table as CSV or use the [XML feed](https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value=2025).

1. Keep Date, 3 Mo, 6 Mo, 1 Yr, 2 Yr, 5 Yr, 10 Yr and 30 Yr. Use the header below.
2. Sort oldest first. Format dates as YYYY-MM-DD. Multiply each quoted percentage by 100 and round to whole basis points.
3. Save as comma-separated UTF-8 with LF line endings and a final newline.

## Check the snapshot

From the repository root, run this to verify the header, observation count and exact file contents.

```sh
node --input-type=module <<'JS'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const bytes = readFileSync('examples/data/treasury-2025.csv')
const digest = createHash('sha256').update(bytes).digest('hex')
assert.equal(digest, '6782168d9eecd7baf438924c2adb9cd8083811d39aa1eff831c9bb714c8d5db0')
const [header, ...rows] = bytes.toString().trimEnd().split('\n')
assert.equal(header, 'date,m3,m6,y1,y2,y5,y10,y30')
assert.equal(rows.length, 249)
console.log(rows[0], rows.at(-1))
JS
```
