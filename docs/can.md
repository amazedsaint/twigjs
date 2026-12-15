# Can ten joint readings reach the logger in 480 µs?

Yes, if you send **seven readings, then three**. In this CAN FD example, filling the first frame with nine readings costs 13 µs extra and misses the deadline.

After [setup](../README.md#quick-start), run `node examples/can-telemetry.ts`. The [example](../examples/can-telemetry.ts) tries every split for batches of 1 to 12 readings. All times are illustrative.

## Why leave room in the first frame?

Each joint uses six bytes of an eight-byte record. Stripping the spare bytes costs 5 µs per reading. Each frame carries a four-byte timestamp plus one byte each for the sequence number and reading count.

CAN FD only allows certain payload lengths. Nine packed readings need `6 + 9 × 6 = 60` bytes, which rounds up to 64. Seven need exactly 48.

| Packed readings | Bytes used | Bytes sent | Total including packing |
| --- | --- | --- | --- |
| 9 + 1 | 60 + 12 | 64 + 12 | 324 + 113 + 50 = 487 µs |
| 7 + 3 | 48 + 24 | 48 + 24 | 260 + 164 + 50 = 474 µs |

```ts
import { compileMcp2518Fd } from '@twigjs/decision/hardware'

const bus = compileMcp2518Fd({
  payloadBytes: 64, // bytes available for data in one outgoing frame
  maxReadings: 12,
  deadlineUs: 480,
  // Time per frame in µs for each data length code (DLC).
  frameUsByDlc: [65, 69, 73, 77, 81, 85, 89, 93, 97, 113, 129, 148, 164, 196, 260, 324],
  layouts: [
    { name: 'raw', headerBytes: 6, readingBytes: 8 },
    { name: 'packed', headerBytes: 6, readingBytes: 6, packUsPerReading: 5 }
  ]
})

const batch = bus.plan(10)
console.log(batch?.layout, batch?.elapsedUs)           // packed 474
console.log(batch?.frames.map(f => f.readings))       // [7, 3]
console.log(bus.plan(11))                            // null
```

Try `bus.plan(5)`. Raw takes 46 bytes and packed takes 36. Both round to 48, so raw saves 25 µs. At 11 readings, `null` means no plan meets the deadline.

## Use your MCP2518FD timings

Set `payloadBytes` to the [transmit FIFO's per-frame capacity](https://ww1.microchip.com/downloads/en/DeviceDoc/External-CAN-FD-Controller-with-SPI-Interface-DS20006027B.pdf#page=54). Index `frameUsByDlc` by [data length code](https://ww1.microchip.com/downloads/en/DeviceDoc/MCP25XXFD-CAN-FD-Controller-Module-Family-Reference-Manual-DS20005678E.pdf#page=7). Slot 14 holds the time for 48 bytes. Supply positive whole microseconds including SPI and bus waits. Charge packing separately.

The adapter plans a batch of readings already in memory. It uses one layout throughout and assumes the host can refill the FIFO between transmissions. It never sends a frame. Arbitration and retries can push actual delivery past the estimate.

## How it chooses a split

For each possible first frame, TwigJS adds the cheapest known cost for the remaining readings. For a given count it picks the fastest legal payload, preferring the shortest on a tie. Initialize any padding and use the count byte at the receiver.

If two splits tie, the one with more readings in the first frame wins. If two layouts tie, the first listed wins.

Give layouts distinct names. `bus.intervals()` reports the winning layout index for counts from 1 to `maxReadings`. `bus.evaluations` counts layout score calls and excludes the split search. The limit is 30,000 count/layout pairs with up to 64 first-frame sizes each.

[All guides](README.md) · [Generate a C header](firmware.md)
