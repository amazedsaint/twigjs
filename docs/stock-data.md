# Stock closes used for the replay

## Build the historical panel

Download [Boris Marjanovic’s Huge Stock Market Dataset](https://www.kaggle.com/datasets/borismarjanovic/price-volume-data-for-all-us-stocks-etfs) and unpack its `Stocks` folder. The depositor marks it CC0 and describes the bars as split- and dividend-adjusted. We used the [archived files](https://github.com/ajaykrsna/algorithmic-trading-strategies/tree/e3f03c41a87a2ef04e866c7dd254de7be172dab0/Data/Stocks). The script checks the eight SHA-256 hashes after normalizing line endings to CRLF. They match [another snapshot’s Git LFS pointers](https://github.com/pdefusco/UCSD-MAS-Capstone-Project/tree/1027874e7377ca06e7a4a5974517b67e0659012f/tests/StockData/Stocks).

```sh
node scripts/rebuild-stocks.mjs /path/to/Stocks > stocks.csv
```

We take Close in dollars from January 2000 through the end of the archive. Each row has a date followed by AAPL, AMZN, MSFT, JPM, JNJ, KO, CVX and CAT. We preserve the source decimals. SHA-256 for the output, including the final newline, is `a6fe5c393d318434814a489c9f1780a5ad852f89ae031cf1aa37a341c92cbbe2`.

Of 4,495 dates with at least one quote, 4,487 have all eight, from January 3, 2000 through November 10, 2017. We omit these incomplete dates.

| Missing ticker | Dates omitted |
| --- | --- |
| JPM | 2000-10-27 |
| AAPL | 2002-02-01, 2002-02-04 |
| AMZN | 2002-08-14, 2002-08-15, 2002-09-16 |
| CVX | 2003-04-17, 2010-11-19 |

We never fill gaps. A change spans adjacent retained observations, including any missed sessions. Availability is known only after observing that day’s data. This calendar can introduce bias into a trading simulation. Historical adjusted prices are suitable for comparing algorithms. They aren't quotes at which you could have traded. Using a fixed list of surviving names also limits what this replay can tell us about a broader universe.

As a separate extraction check, pass [CitrusQuant's sample.json](https://github.com/citrusquant/citrusquant/blob/2f2f242f46775ad5abb9bf80e7bfe742fc0c30ce/site/public/data/sample.json) as the second argument. The [sample builder](https://github.com/citrusquant/citrusquant/blob/2f2f242f46775ad5abb9bf80e7bfe742fc0c30ce/site/scripts/fetch-sample-data.mjs) reads the same archive and rounds to cents. All 3,815 matching closes agree to the cent across the five shared stocks and 763 dates. This checks extraction from the same source, not the original vendor's accuracy.

## Rebuild the later panel

The later experiment uses a separate [Yahoo Finance snapshot](https://github.com/karlsenniclas-ops/Sentiment-Driven-Portfolio-Optimization/tree/ac16d38f4a1b30d6ee3db5bc6bb2451bb922967c/data/prices). See the [collection script](https://github.com/karlsenniclas-ops/Sentiment-Driven-Portfolio-Optimization/blob/ac16d38f4a1b30d6ee3db5bc6bb2451bb922967c/data_collection/fetch_prices.py). Prices remain external. If you have access to these files, supply the directory containing AAPL.csv and the other seven names.

```sh
node scripts/rebuild-recent.mjs /path/to/data/prices > recent.csv
```

We read `Adj Close` and round to four decimal places. The 5,326 common observations run from November 1, 2004 to December 31, 2025. There are 2,011 dates from 2018 onward. The two sources use different adjustment vintages. Never splice the price levels together.

The optional second argument points at [a Tiingo reference cache](https://github.com/juanticou/Wasserstein-Kelly/tree/9ee89dcc14cd1c554790a4ebd9a88e9e5a5071e7/data/audit/ref_cache). We compared 14,077 daily returns on seven names from 2018 through 2025 before rounding the adjusted prices. The largest absolute difference was 4.581 basis points. CVX isn't present in that cache.
