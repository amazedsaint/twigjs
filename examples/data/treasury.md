# 2025 U.S. Treasury par yields

[treasury-2025.csv](treasury-2025.csv) has 249 dates, January 2 through December 31. We used the U.S. Department of the Treasury's [Daily Treasury Par Yield Curve Rates for 2025](https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?field_tdr_date_value=2025&type=daily_treasury_yield_curve). We kept every published date, without filling gaps. No weekend rows were added.

The first row shows a two-year par yield (`y2`) of 425 basis points, or 4.25%. On the next date it was 428, a change of +3 basis points. The `m` columns give maturities in months and `y` in years. A change in par yield isn't a bond return. The [Treasury methodology](https://home.treasury.gov/policy-issues/financing-the-government/interest-rate-statistics) describes how indicative quotes enter the curve.

## Check the data

Select **Download CSV** on the annual table. Keep Date and the columns 3 Mo, 6 Mo, 1 Yr, 2 Yr, 5 Yr, 10 Yr and 30 Yr in that order. Change each date to YYYY-MM-DD, multiply each percent by 100 to get whole basis points, then sort oldest first. The [annual XML feed](https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value=2025) gives the same maturities.

The checked-in file uses UTF-8, commas and LF line endings, with a final newline. To check the snapshot from the repository root, run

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
