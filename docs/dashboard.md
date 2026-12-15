# Picking a wire format for a live inventory screen

A warehouse has 90 bins. Most updates touch a handful of them. After a stocktake, almost every bin can change.

We want to send each client the smaller JSON message it can apply. The first decision belongs in the protocol handler. A client still on revision 40 can't apply a patch from 41 to 42, even if the patch is only 56 bytes.

The second decision is about size. That's where we use TwigJS.

## Start with the bytes

The [runnable example](../examples/dashboard-refresh.ts) sends edits as objects. Here we'll also support a client that negotiated a more compact encoding for the same edits.

| Format | One edit on the wire |
| --- | --- |
| Object | `{"bin":"A10","qty":201}` |
| Pair | `["A10",201]` |

These snippets run in order. We're sending revision 42. Bin IDs run from A10 to A99, quantities have three digits, and each changed bin appears once. No compression. We count the UTF-8 body and leave transport headers out.

```ts
import { compileScore } from '@twigjs/decision'

type Edit = { bin: string; qty: number }
type Format = 'object' | 'pair'
const utf8 = new TextEncoder()
const bytes = (message: object) => utf8.encode(JSON.stringify(message)).length

const bins = Array.from({ length: 90 }, (_, i) => 'A' + (10 + i))
const initial = Object.fromEntries(bins.map(bin => [bin, 200]))
const snapshot = { rev: 42, stock: initial }

function patch(format: Format, edits: Edit[]) {
  const changes = format === 'object' ? edits : edits.map(e => [e.bin, e.qty])
  return { base: 41, rev: 42, changes }
}
```

The initial quantities let us measure the snapshot once. Replacing 200 with 201 leaves the byte count unchanged. The sender still needs to put the **new** quantities in the outgoing snapshot.

## Derive the score from the serializer

A nonempty list of $n$ edits has $n-1$ commas. We charge each edit for one comma, then subtract one byte from the fixed cost. That subtraction is why our domain starts at one.

```ts
type Size = { fixed: number; perEdit: number }
const full = { fixed: bytes(snapshot), perEdit: 0 }

function patchSize(format: Format): Size {
  const empty = bytes(patch(format, []))
  const single = bytes(patch(format, [{ bin: 'A10', qty: 201 }]))
  return { fixed: empty - 1, perEdit: single - empty + 1 }
}

const groups = [[full, patchSize('object')], [full, patchSize('pair')]]
const size = (row: Size, count: number) => row.fixed + row.perEdit * count
const refresh = compileScore(size, groups, 1, { domain: [1, bins.length] })

console.log(refresh.intervals(0)) // patch at 1–36, snapshot at 37–90
console.log(refresh.intervals(1)) // patch at 1–73, snapshot at 74–90
```

Each client format gets a group. Within both groups, index 0 means snapshot. We put it first because a standalone snapshot is easier to recover from on a tie.

| Changed bins | Object patch | Pair patch | Full snapshot |
| ---: | ---: | ---: | ---: |
| 36 | 896 B | 464 B | 920 B |
| 37 | 920 B | 476 B | 920 B |
| 73 | 1,784 B | 908 B | 920 B |
| 74 | 1,808 B | 920 B | 920 B |

At 37 changes, clients looking at exactly the same dashboard should get different messages. The cutoff belongs to the **encoding**, so a global `if (count >= 37)` would waste 444 bytes on the pair client.

## Put the revision check in the send path

Here the caller has already computed a nonempty diff from revision 41. The client can be behind or up to date. A current client needs no message.

```ts
function chooseUpdate(clientRev: number, format: Format, count: number) {
  if (clientRev === 42) return 'skip'
  if (clientRev !== 41) return 'snapshot'

  refresh.setRate(count)
  const group = format === 'object' ? 0 : 1
  return refresh.winner(group) === 0 ? 'snapshot' : 'patch'
}

console.log(chooseUpdate(40, 'pair', 1))     // snapshot
console.log(chooseUpdate(41, 'object', 37))  // snapshot
console.log(chooseUpdate(41, 'pair', 37))    // patch
console.log(chooseUpdate(42, 'pair', 37))    // skip
```

Call `setRate` and `winner` together. The handle owns a mutable count. If you `await` between those calls, another request sharing that handle could change it. Save the returned choice before starting any asynchronous work.

## Where this breaks

A quantity of 1,000 takes another byte. A bin named `A7` saves a byte. Once the width varies, a single edit no longer tells you the size of every edit. TwigJS sees the numbers you gave it. It can't detect a change in your JSON schema.

If the new format still has fixed widths, recalculate the rows and call `refresh.replace(group, newRows)`. If the number of bins exceeds the declared domain, create a new handle. For variable-width payloads, use the actual encoded lengths or derive a model that accounts for the extra bytes.

The [guide test](../test/dashboard-guide.mjs) serializes both formats at every count from 1 through 90. It reconstructs the client state from each patch, checks the byte predictions, and exercises the revision guard. Run `node --test test/dashboard-guide.mjs` after building.
