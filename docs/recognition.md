# What TwigJS discovers

The recognizer reads the JavaScript representation of a TypeScript function after the host erases its types. It obtains this with `Function.prototype.toString.call(fn)` and parses an expression with Acorn. Discovery does not call the function, sample its output, evaluate generated source or read lexical scope. Bundling that rewrites the shape of the function can disable discovery. Prefer a modern compilation target.

## Whole-function discovery

The recognizer infers the optimization direction, row fields and arithmetic from ordinary code such as the following.

```ts
type Bid = { base: number; weight: number; discount: number };

function cheapest(rows: readonly Bid[], rate: number) {
  const cost = (p: Bid) => p.base - p.discount + p.weight * rate;
  let best = 0;
  let price = cost(rows[0]);
  for (let i = 1; i < rows.length; i++) {
    const next = cost(rows[i]);
    if (next < price) {
      best = i;
      price = next;
    }
  }
  return best;
}
```

The cache is optional. The comparison can instead read `cost(rows[best])` directly. Both sides may inline their arithmetic. An index-returning arrow reducer is also recognized.

```ts
const cheapest = (rows: readonly Bid[], x: number) =>
  rows.reduce((w, r, i) =>
    r.base + r.weight * x < rows[w].base + rows[w].weight * x ? i : w, 0);
```

The loop starts at one, visits each remaining index once, and replaces the incumbent only on strict improvement. The reducer additionally compares the first row with itself. In both cases induction gives the first winning index on ties. Swapping the comparison operands or using `>` changes the inferred direction. The parser checks row provenance and requires structurally identical arithmetic after substituting each side's row and expanding local constants.

## Score-only discovery

When given a two-argument score function and a direction, `discoverScore` derives the score expression only. The caller supplies the reduction semantics. This is a weaker claim than discovering the whole loop. Both modes require a score that depends on a row field. Supported expressions combine dot-accessed fields with safe integer literals and one scalar parameter. A product can have at most one factor depending on the scalar. This permits `r.qty * (r.base + x)`. A product like `x * x` fails recognition. The recognizer preserves the original grouping of arithmetic for subsequent checks.

## Scope of the guarantee

The parser establishes a syntactic property. The runtime still has to validate the actual data, including safe integer intermediates throughout its rate domain. The contract requires nonempty dense arrays of plain numeric data records, ordinary array methods, unmodified intrinsics and no getters or proxies. Functions and inputs must be trusted. A fallback that executes the original code will execute its effects.

Closures, dynamic keys, non-strict tie replacement and arbitrary calls are outside the supported grammar. Transformations that introduce alternative control flow can also cause rejection. The reader refuses source strings over 65,536 UTF-16 code units and limits binary-expression expansion. Unsupported cases return a reason. Lack of recognition does not imply that no optimization exists.
