# Sending inventory updates over a socket

37 of 90 bins changed. Should the warehouse screen get a fresh snapshot or just the edits?

Send a snapshot if the client expects an object per edit. Either message costs 920 bytes. If the client accepts pairs, the same 37 edits fit in **476 bytes**.

| One edit | Bytes for $n$ edits | Send a patch for |
| --- | ---: | ---: |
| `{"bin":"A10","qty":201}` | $32 + 24n$ | 1–36 changes |
| `["A10",201]` | $32 + 12n$ | 1–73 changes |

We count uncompressed UTF-8 JSON without headers. The snapshot wins ties because the client can load it from any earlier revision.

After [setup](../README.md#quick-start), run `node examples/dashboard-refresh.ts` for [objects](../examples/dashboard-refresh.ts) or `node --test test/dashboard-guide.mjs` to check both formats below.

## Derive the score from the serializer

Use a sample inventory with the same field widths as the live one. Here the bins run from A10 to A99 and each quantity has three digits. Send each changed bin once.

```ts
import { compileScore } from '@twigjs/decision'

type Edit = { bin: string, qty: number }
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

An empty patch takes 33 bytes. An object adds 23 bytes and a pair adds 11. A nonempty list needs one fewer comma than it has edits. Charge one byte per edit for commas and subtract one from the fixed cost.

```ts
type Size = { fixed: number, perEdit: number }
const full = { fixed: bytes(snapshot), perEdit: 0 }

function patchSize(format: Format): Size {
  const empty = bytes(patch(format, []))
  const single = bytes(patch(format, [{ bin: 'A10', qty: 201 }]))
  return { fixed: empty - 1, perEdit: single - empty + 1 }
}

const groups = [[full, patchSize('object')], [full, patchSize('pair')]]
const size = (row: Size, count: number) => row.fixed + row.perEdit * count
const refresh = compileScore(size, groups, 1, { domain: [1, bins.length] })

console.log(refresh.intervals(0)) // objects, snapshot from 37 changes
console.log(refresh.intervals(1)) // pairs, snapshot from 74 changes
```

## The client missed an update

This patch takes a client from revision 41 to 42. Check the revision before comparing sizes. In each group, row 0 is the snapshot.

```ts
function chooseUpdate(clientRev: number, format: Format, count: number) {
  if (clientRev === 42) return 'skip'
  if (clientRev !== 41) return 'snapshot'

  const group = format === 'object' ? 0 : 1
  refresh.setRate(count)
  return refresh.winner(group) === 0 ? 'snapshot' : 'patch'
}

console.log(chooseUpdate(40, 'pair', 1))     // snapshot
console.log(chooseUpdate(41, 'object', 37))  // snapshot
console.log(chooseUpdate(41, 'pair', 37))    // patch
console.log(chooseUpdate(42, 'pair', 37))    // skip
```

Keep `setRate` and `winner` together. An `await` between them lets another request change the count. When you send a snapshot, fill it with the **updated** quantities.

## Where this breaks

Suppose A10 reaches 1,000. The next time only A11 changes, the snapshot still carries that extra digit. The patch doesn't. For variable widths or compressed payloads, compare the actual encoded sizes.

If the format changes but widths stay fixed, measure again and call `refresh.replace(group, newRows)` for each affected group. Rebuild the handle if the count can exceed 90.

The [test](../test/dashboard-guide.mjs) checks every count from 1 to 90 against the serialized bytes and reconstructs the inventory from each patch.

[All guides](README.md) · [Measure the cost of gzip](systems.md)
