# API notes

TwigJS caches a decision about which row wins. Compute the current value separately. A winning phone plan can stay the same for a year of usage changes while its bill moves every month.

## One moving integer

`compile(selector, groups, rate, options?)` takes an ordinary selector returning a zero-based index. Its inputs are a single group and the current integer rate. With `compileScore(score, groups, rate, options?)`, supply a score for one candidate instead. The latter accepts `kind: 'min'` or `kind: 'max'`, defaulting to the minimum. Both give the first candidate an advantage on exact ties in recognized code.

| Method | Behavior |
| --- | --- |
| `setRate(x)` | Change the input shared by every group. A value outside the declared domain throws. |
| `winner(i)` | Return the current index within group i. |
| `winners(out?)` | Read all group indices. Omit the buffer for a new Int32Array. |
| `explain(i)` | Give the current winner, inclusive bounds and the adjacent winning indices. The first call may build the whole interval table. |
| `replace(i, rows)` | Replace one group with a fresh, nonempty list. The width can change. |
| `stats()` | Inspect the recognition result, current mode and cumulative counters. |

The default domain is `[0,4096]`. Set `domain: [lower,upper]` to change it. The span can be at most one million. Endpoints must have magnitude at most one billion. Options also include `strategy` and `promoteAfter`. Read [the planner notes](planner.md) for tradeoffs.

| Strategy | When to try it |
| --- | --- |
| auto | Start here when the hot groups are unknown. |
| pages | Prepare all groups, then look up only the intervals you read. |
| events | Index crossings in both directions. Useful when most groups are read and updates tend to be small. |
| direct | Run the original selector on every read. Useful as a control. |

`discover(fn)` inspects a whole selector without calling it. `discoverScore(fn, kind)` reads a scalar score. A successful syntax match can still fail a numeric check. See [the supported grammar](recognition.md).

## Several moving integers

`compileVector(score, rows, inputs, {domain, kind?})` accepts one candidate list and an object of named inputs. For instance, a domain of `{hours:[0,744], storage:[0,2000]}` accepts two integer coordinates. Supply one through 64 coordinates with endpoints of magnitude at most one billion. Use the same names throughout.

Call `setInputs(point)` with the full new point, `winner()` for the winning index and `replace(newRows)` to replace all candidates. The result of `explain()` includes exact one-coordinate ranges, the joint radius and a nearest counterexample when one exists. See [the geometry](geometry.md). Calling `stats()` reports whether the data passed the numeric guard and how often the runtime reused the result. Calling `explain()` can add scans of its own. In this API each replacement prepares a fresh set of coefficients.

## Data contract

- Supply pure, synchronous, deterministic functions over trusted plain data. No proxies, accessors, external mutable state, overridden array methods or modified intrinsics. TwigJS runs your code when it falls back.
- Candidate lists must be dense and nonempty. Treat records and their arrays as immutable. A shallow copy of an array after mutating one of its records can leave another group stale. Build new records and call `replace` for every changed group.
- The supported scores use integer arithmetic. Each intermediate affine expression must satisfy the bound below throughout the box. The guard runs before trusting the resulting intervals. It leaves enough headroom for exact differences and tie corrections.

$$|a| + \sum_j |b_j|\max(1, |L_j|, |U_j|) \le 2^{49}$$

A fractional field or unsupported score causes native evaluation and null bounds. Single-input groups over 4,096 rows also take this path. Missing or malformed inputs are outside the contract. Exceptions from your own code propagate to the caller.
