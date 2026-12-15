# Try a decision you can check by hand

Start with [cloud-hours.ts](cloud-hours.ts). A server costs 18 cents an hour on demand. A reserved server costs $64 a month plus 2 cents an hour. At 400 hours either one costs $72. Which one does the code pick? The first row wins. Swapping the rows moves the switch by one hour and trips the example’s check.

From the repo root, use Node 22.18 or newer. Build once, then run any file directly.

```sh
npm ci
npm run build
node examples/cloud-hours.ts
```

The scripts use made-up data and run locally. Most include a check against the expected answer. When experimenting, update the check to match your prediction. You can also serve the repo root with `python3 -m http.server 8000 --bind 127.0.0.1` after the build. Open [the playground](http://127.0.0.1:8000/examples/playground/index.html) to try changes in the browser.

## Where does the answer change?

| Example | Try this |
| --- | --- |
| [Cloud hours](cloud-hours.ts) | Lower the monthly fee from 6,400 cents and predict the new break-even hour before updating the check. The local scoring helper is part of the ordinary loop. |
| [Rail pass](rail-pass.ts) | Use `reduce` to compare monthly fares in cents. Follow `above.rate` to print the whole guide in just a few lookups. |
| [Video quality](video-quality.ts) | Raise the penalty in quality points per MB. The compact preview wins from 4 through 10. This example maximizes a score. |
| [Gallery layout](gallery.ts) | Change a layout's ideal width in pixels. The script checks the result against the original distance at every width from 320 through 1,800. |
| [Dispatch](dispatch.ts) | Move two inputs at once. A limit computed with one input held fixed may stop being valid when both move. |

The gallery example uses a small bit of algebra. The squared distance from a layout's ideal width includes a common term, the square of the available width. We remove that term ourselves because it adds the same amount to every score. TwigJS can then discover the intervals from the simpler expression.

## What happens when the data changes?

| Example | Try this |
| --- | --- |
| [Freight quotes](demo.ts) | Read the expression that TwigJS recovered. Change the first supplier's fixed fee in cents and watch the next switch move. |
| [Print shops](print-shops.ts) | Compare setup fees and per-copy prices in cents. Replace one paper size's quotes, then check both sizes. |
| [Shipping tiers](shipping-tiers.ts) | Compare a 5 kg box with a 6 kg box. A handling fee changes at the boundary, so each tier gets its own domain. |
| [Table activity](activity.ts) | Change how many products are visible as the order quantity rises. The script logs changes in the planner's behavior and checks each visible quote independently. |
| [Render queue](bulk.ts) | Reuse a buffer for 120 clips and take a separate snapshot before changing the frame count. |

A group is one list of alternatives. The winner is an index into that list. Use a fresh array with `replace` whenever the terms change. If the user also needs the total price, compute it at the current input even when the winning index stays the same.

## Two ways to stay on the original code

[Storage](storage.ts) rounds usage up to whole blocks and sorts the offers by cost in cents. The same vendor wins at 50 GB and 101 GB but loses at 51 GB. The selector runs as written, with no interval to report.

[Exact money](exact-money.ts) uses a formula that TwigJS recognizes. The input in dollars still fails its integer check. Watch how the winner changes when the example models the same prices in whole cents. JavaScript gives `0.1 + 0.2` and `0.3` different values. Choosing the rounding convention belongs to the application.
