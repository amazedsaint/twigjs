# How many IMU packets should firmware read?

At an age limit of **834 µs**, read three. At **835 µs**, read four. Generate the [wrist IMU schedule](imu.md) once on your development machine and include `wrist.h` in the controller build. The header has no JavaScript dependency.

## Generate the header

After [setup](../README.md#quick-start), generate the file from the repo root.

```sh
node examples/firmware-header.mjs --header > wrist.h
```

Call `wrist_frames(840)` to get 4. The argument is the maximum age of the oldest packet at the end of the read, in whole microseconds. Here's the generated function.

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

**Check for `-1` before converting to an unsigned count.** At 36 µs even one packet won't fit. At 1,001 µs you're outside this schedule.

## What goes into the header?

At 4 kHz the first packet waits 750 µs for the fourth. Reading four 16-byte packets at 8 MHz takes 65 µs including the address byte. With 20 µs of driver overhead, the minimum budget is `750 + 65 + 20 = 835 µs`.

The [generator](../examples/firmware-header.mjs) puts the actual packet count in `winner`. The planner's default is a zero-based index, which would leave one packet behind.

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

Regenerate the header whenever the timing or packet format changes.

For other decisions, pass `emitC` a nonempty list of contiguous, ascending ranges with inclusive signed 32-bit endpoints. Choose a unique C identifier that won't collide with macros. A winner can be a nonnegative signed 32-bit integer or `null` (returns `-1`). Passing `null` instead of a schedule throws.

## Check the generated code

The [host tests](../test/firmware.mjs) compare C99 and C++11 builds against all 1,001 budgets and both out-of-range neighbors when compilers are available.

With Arm GNU GCC 13.2.1 the wrapper below took **60 bytes** of text on Cortex-M0+ and **54 bytes** on Cortex-M4 and Cortex-M7. All had zero data and BSS. These are unlinked object sizes. We haven't run the code on a board.

```sh
printf '%s\n' '#include "wrist.h"' \
  'int32_t frame_count(int32_t us) { return wrist_frames(us); }' > axis.c
for cpu in cortex-m0plus cortex-m4 cortex-m7; do
  arm-none-eabi-gcc -mcpu=$cpu -mthumb -Os -ffreestanding -std=c99 -c axis.c -o "$cpu.o"
  arm-none-eabi-size "$cpu.o"
done
```

[All guides](README.md) · [Calculate the packet limit](imu.md)
