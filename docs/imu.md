# Reading a wrist IMU before the next control update

After [building TwigJS](../README.md#run-the-example), run `node examples/imu-fifo.ts`. You can try this with the sensor unplugged.

An inertial measurement unit (IMU) on a robot wrist puts each new reading at the back of a queue. The host reads the oldest one first. That's what FIFO means here.

[The wrist example](../examples/imu-fifo.ts) has 840 µs to get a batch of ICM-42688-P readings out of the FIFO. At 4 kHz a frame arrives every 250 µs. Can we interrupt the host once every four frames?

With 16-byte packets, yes. The first frame has already waited 750 µs when the fourth lands. An 8 MHz serial peripheral interface (SPI) clock takes 1 µs per byte. Send one address byte and read 64 data bytes. Allow another 20 µs for the driver and the oldest reading is **835 µs** old.

Switch to the 20-byte format and the same four frames take us to **851 µs**. Three fit.

```ts
import { compileIcm42688p } from '@twigjs/decision/hardware'

const bus = { odrHz: 4000, spiHz: 8_000_000, overheadUs: 20, domainUs: [0, 1000] } as const
const regular = compileIcm42688p({ ...bus, packetBytes: 16 })
const highRes = compileIcm42688p({ ...bus, packetBytes: 20 })

console.log(regular.plan(840)) // { frames: 4, bytesOnWire: 65, serviceUs: 85, oldestUs: 835 }
console.log(highRes.plan(840)?.frames) // 3
console.log(regular.plan(36)) // null
```

The 20 µs is an example. Time your own interrupt and driver overhead, including delays between bytes. The age starts at FIFO insertion and ends when the burst completes. Allow separately for sensor filtering and whatever happens after the read.

## What the planner assumes

Use synchronized accelerometer and gyro packets at the same whole-Hz output rate. The adapter assumes a fixed packet size throughout and an uninterrupted stream. Set `maxFrames` if the host buffer limits the burst.

We choose the largest feasible burst because every read costs one address byte and a fixed amount of driver time. We reject a burst if it takes longer to service than the next batch takes to arrive. For the space check, we keep the original batch in the FIFO until completion and count arrivals through that instant. A real device can free space earlier.

TDK's [ICM-42688-P datasheet DS-000347](https://www.invensense.tdk.com/en-us/download-resource/ds-000347-icm-42688-p-datasheet) gives the rates in §5.6 and the 24 MHz SPI limit and burst format in §9.6. We use [packets 3 and 4](https://invensense.tdk.com/wp-content/uploads/2022/12/DS-000347-ICM-42688-P-v1.7.pdf#page=37). We reserve one packet in the [2,048-byte FIFO](https://invensense.tdk.com/wp-content/uploads/2022/12/DS-000347-ICM-42688-P-v1.7.pdf#page=40) and ignore the read cache. That leaves 127 regular or 101 high-resolution frames before accounting for arrivals during service.

`plan` takes a whole number of microseconds inside `domainUs`. It returns `null` if no burst fits. `intervals()` gives inclusive budget ranges. The zero-based `winner` is one less than the packet count. Use `frames` for the read itself. Both are null in a gap.

Run `node --test test/imu.mjs` after building. The [test](../test/imu.mjs) replays packet arrivals against the SPI clock. This checks the timing model offline. We haven't run it against a physical IMU.
