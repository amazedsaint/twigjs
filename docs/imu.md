# How often should the wrist IMU interrupt the host?

Every **four packets** at 16 bytes, or **three** at 20 bytes. On this robot wrist, the controller has 840 µs from the moment the first reading enters the ICM-42688-P's queue (FIFO) to the end of the read.

After [setup](../README.md#quick-start), run `node examples/imu-fifo.ts`. The [example](../examples/imu-fifo.ts) checks all 1,001 budgets from 0 to 1,000 µs without a sensor.

## Why four high-resolution packets miss the deadline

At 4 kHz, packets arrive 250 µs apart. The first waits **three** periods for the fourth, or 750 µs. At 8 MHz the SPI bus moves one byte per microsecond. Each burst starts with one address byte. We've allowed 20 µs for the driver.

| Burst | Age of the oldest packet when the read finishes | Fits 840 µs? |
| --- | --- | --- |
| 4 × 16 bytes | 750 + 20 + 1 + 64 = 835 µs | Yes |
| 4 × 20 bytes | 750 + 20 + 1 + 80 = 851 µs | No |
| 3 × 20 bytes | 500 + 20 + 1 + 60 = 581 µs | Yes |

```ts
import { compileIcm42688p } from '@twigjs/decision/hardware'

const bus = { odrHz: 4000, spiHz: 8_000_000, overheadUs: 20, domainUs: [0, 1000] } as const
const regular = compileIcm42688p({ ...bus, packetBytes: 16 })
const highRes = compileIcm42688p({ ...bus, packetBytes: 20 })

console.log(regular.plan(840)) // { frames: 4, bytesOnWire: 65, serviceUs: 85, oldestUs: 835 }
console.log(highRes.plan(840)?.frames) // 3
console.log(regular.plan(36)) // null
```

`plan` takes a whole number of microseconds inside `domainUs`. It returns the largest burst that fits, or `null`. For a [firmware schedule](firmware.md), take `frames` from each inclusive range in `intervals()`. The `winner` index starts at zero. Both fields are `null` where no burst fits.

## Before setting the interrupt threshold

Measure your interrupt latency and driver overhead, including any gaps between bytes. Allow separately for sensor filtering and work after the read. The [clock simulation](../test/imu.mjs) checks the model. We haven't tested a physical IMU.

Use a continuous stream of synchronized accelerometer and gyro packets at the same whole-Hz rate. Keep the packet size fixed. TDK lists the [rates and 24 MHz SPI limit](https://www.invensense.tdk.com/en-us/download-resource/ds-000347-icm-42688-p-datasheet) in ``5.6 and 9.6. We use [packet formats 3 and 4](https://invensense.tdk.com/wp-content/uploads/2022/12/DS-000347-ICM-42688-P-v1.7.pdf#page=37).

The planner reserves one packet in the [2,048-byte FIFO](https://invensense.tdk.com/wp-content/uploads/2022/12/DS-000347-ICM-42688-P-v1.7.pdf#page=40) and ignores the read cache. That leaves 127 regular or 101 high-resolution slots. It counts new arrivals through the end of the read before freeing the old slots. Each read must finish by the time the next batch arrives. Set `maxFrames` for a smaller host buffer.

[All guides](README.md) · [Generate the firmware](firmware.md)
