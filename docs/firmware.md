# Put the wrist sensor schedule in firmware

The microcontroller knows how much time is left before the next update. It needs one integer back. How many packets should it read?

For the [wrist sensor](imu.md) at 4 kHz with 16-byte packets, four readings fit in 835 µs. With 834 µs left we can only read three. With 36 µs left we can't finish even one.

## Generate the header

After [building TwigJS](../README.md#run-the-example), run this on your development machine.

```sh
node examples/firmware-header.mjs --header > wrist.h
```

The [generator](../examples/firmware-header.mjs) takes the ranges from the IMU planner. We pass the number of frames to `emitC` because the firmware needs a count. Passing the planner's row index would give us one too few.

```ts
import { compileIcm42688p, emitC } from '@twigjs/decision/hardware'

const wrist = compileIcm42688p({
  odrHz: 4000, spiHz: 8_000_000, packetBytes: 16,
  overheadUs: 20, domainUs: [0, 1000]
})
const schedule = wrist.intervals().map(({ lo, hi, frames }) => ({
  lo, hi, winner: frames
}))
const header = emitC(schedule, 'wrist_frames')
```

Here is the function in `wrist.h`. Its argument is the age budget in whole microseconds.

```c
static inline int32_t wrist_frames(int32_t rate) {
  if (rate < 0 || rate > 1000) return -1;
  if (rate < 303) {
    if (rate < 37) return -1;
    return 1;
  }
  if (rate < 569) return 2;
  if (rate < 835) return 3;
  return 4;
}
```

Include `wrist.h` in your application and call `wrist_frames(840)` to get 4. Check for `-1` before converting to an unsigned count. It means the burst doesn't fit or the input is outside the range you built. A budget of 1,001 µs is outside this particular schedule.

The header is a snapshot. Regenerate it when the SPI clock or the timing assumptions change. Firmware doesn't need JavaScript.

## Try it with your own decision

`emitC(intervals, name)` accepts contiguous, inclusive ranges in ascending order. The endpoints must fit in a signed 32-bit integer. Each `winner` must be a nonnegative signed 32-bit value or `null`. A `null` winner produces `-1`. If the entire interval list is `null`, TwigJS has no schedule and the generator throws.

You can also pass `order.intervals(0)` from [the print shop example](../README.md). The resulting function returns the shop index. Use a distinct C identifier for each schedule and avoid project macros.

## What we tested

`node --test test/firmware.mjs` compiles and runs host programs in C99 and C++11 when the compilers are present. We compared the generated function against the packet timings for all 1,001 budgets and tried both ends outside the range.

We also compiled this one-function wrapper with Arm GNU GCC 13.2.1. These commands assume `arm-none-eabi-gcc` and its binutils are on your path.

```sh
printf '%s\n' '#include "wrist.h"' \
  'int32_t frame_count(int32_t us) { return wrist_frames(us); }' > axis.c
for cpu in cortex-m0plus cortex-m4 cortex-m7; do
  arm-none-eabi-gcc -mcpu=$cpu -mthumb -Os -ffreestanding -std=c99 -c axis.c -o "$cpu.o"
  arm-none-eabi-size "$cpu.o"
done
```

The object files had 60 bytes of text for Cortex-M0+ and 54 bytes each for Cortex-M4 and Cortex-M7. All had zero bytes of data and BSS. Those sizes cover just this wrapper before linking. We haven't run the code on a microcontroller.
