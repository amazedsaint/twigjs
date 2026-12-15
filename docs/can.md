# Ten joint readings in two CAN FD frames

After [building TwigJS](../README.md#run-the-example), run `node examples/can-telemetry.ts`. It uses example timings. You can leave the CAN controller unplugged.

An arm has ten joint readings ready to send. Each reading occupies eight bytes in memory, two of them unused. The logger has 480 µs to get the batch out. It can send the records as they are or spend 5 µs per reading to strip those two bytes.

Each CAN FD message is called a frame. The controller only allows certain frame sizes. If the data falls between sizes, the sender has to add padding.

You can fit nine packed readings in the first frame. Sending just seven makes the difference between meeting the deadline and missing it.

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

Every frame repeats a four-byte timestamp, a sequence byte and a count byte. Seven packed readings take `6 + 7 × 6 = 48` bytes including that header. Three take 24 bytes. Both are legal CAN FD lengths.

| Split | Bytes before padding | Bytes sent in the data fields | Cost including 50 µs to pack |
| --- | --- | --- | --- |
| 9 + 1 | 60 + 12 | 64 + 12 | 324 + 113 + 50 = 487 µs |
| 7 + 3 | 48 + 24 | 48 + 24 | 260 + 164 + 50 = 474 µs |

Try `bus.plan(5)`. Packing reduces 46 bytes to 36, but both lengths round up to 48. Sending the raw records saves the entire 25 µs packing cost.

## Using bus measurements

Set `payloadBytes` to the configured data capacity of one frame in the transmit queue (TX FIFO) on the MCP2518FD. The [datasheet, p. 54](https://ww1.microchip.com/downloads/en/DeviceDoc/External-CAN-FD-Controller-with-SPI-Interface-DS20006027B.pdf#page=54) lists the eight settings. The [family manual, Table 1-1](https://ww1.microchip.com/downloads/en/DeviceDoc/MCP25XXFD-CAN-FD-Controller-Module-Family-Reference-Manual-DS20005678E.pdf#page=7) maps data length codes (DLCs) to bytes. For example, DLC 14 means 48 bytes. Fill array slot 14 with the cost of sending that frame.

For each frame the adapter chooses the cheapest legal data field large enough for the records and small enough for the FIFO. Ties use the shortest field. If your timings favor a larger field, the plan includes extra padding. Both ends must know where the readings stop. Here the receiver uses the count byte, and the sender must initialize the padding.

We made up the times here. On your board use positive integer microseconds per frame, including any SPI and bus wait you want to charge. Keep packing separate. The calculation assumes a ready batch, one layout per batch and serial service with a fixed cost per DLC. It allows the host to refill the FIFO. Arbitration and retries on a busy bus can change the times. A plan meeting the modeled deadline isn't a delivery guarantee. The adapter never talks to the chip.

## How it chooses a split

For each layout, try each possible first frame and add the cheapest split already found for the remaining readings. This works because the remaining cost depends only on how many readings are left. On equal costs take the larger first batch. `compileDiscrete` compares the completed layouts, preferring the earlier one on a tie.

Give each layout a unique name. `bus.intervals()` reports the winning layout index across counts from 1 to `maxReadings`. A `null` winner means no split fits the budget. `bus.evaluations` counts these layout score calls, excluding the work of finding splits. The adapter accepts up to 30,000 count/layout pairs and considers at most 64 first-frame sizes per pair.

The [example](../examples/can-telemetry.ts) tries every possible set of cuts between adjacent readings for counts 1 through 12.
