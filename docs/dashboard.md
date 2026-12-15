# Sending inventory updates over a socket

The warehouse screen has 90 bins. At 37 changed bins a JSON patch takes exactly as many bytes as the entire inventory. We could put `if (changes.length >= 37)` in the sender and be done with it.

Then a client asks for the edits as pairs. Same inventory, same 37 changes, only 476 bytes on the wire. Sending a snapshot would cost 920.

Here's how to get both cutoffs from the serializer. The [standalone example](../examples/dashboard-refresh.ts) covers the object format. We'll add pairs here.

| Format | One edit on the wire |
| --- | --- |
| Object | `{"bin":"A10","qty":201}` |
| Pair | `["A10",201]` |

We're sending revision 42. Bin IDs run from A10 to A99 and each quantity has three digits. Each changed bin appears once. We count the uncompressed UTF-8 body, leaving out transport headers.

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

With pairs we can send 73 edits before the snapshot catches up.

## The client missed an update

A client still on revision 40 can’t use a patch from 41 to 42, even if only one bin changed. We can skip the size comparison for that client. We can also skip it for a client already on 42.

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

The first time a bin goes from 999 units to 1,000, `bytes(snapshot)` changes. If the new quantity appears in the patch too, that grows by one byte as well. The cutoff can move when a *different* bin changes later and the extra digit appears only in the snapshot.

If the new format still has fixed widths, recalculate the rows and call `refresh.replace(group, newRows)`. If the number of bins exceeds the declared domain, create a new handle. For variable-width payloads, use the actual encoded lengths or derive a model that accounts for the extra bytes.

The [guide test](../test/dashboard-guide.mjs) serializes both formats at every count from 1 through 90. It reconstructs the client state from each patch, checks the byte predictions, and exercises the revision guard. Run `node --test test/dashboard-guide.mjs` after building.
