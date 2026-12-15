# One tick changed the shuttle's shift plan

We wanted to know when to change the damping on a shuttle that carries different loads. The example lets us set one gain before the shift. If we could switch freely on every move, we'd have a different problem.

Run `npm run cases -- robotics` from a built checkout. To compare the two engines yourself, run `npm run play`, open [the shuttle](http://127.0.0.1:8080/examples/playground/shuttle.html) and click **Show the disagreement**.

[Isaac Lab generator](../examples/isaac/shuttle.py) · [MuJoCo generator](../examples/isaac/check_mujoco.py) · [Reproduction instructions](../examples/isaac/README.md)

## What the simulator measures

We used a fixed rail and one sliding body. The carriage starts at rest at zero. On every control tick we command a force in newtons,

$$F=\operatorname{clip}\big(800(x_{\rm target}-x)-k_d v, -80,80\big).$$

Positions are in meters and velocity is in meters per second. We sweep the damping gain $k_d$ from 40 to 140 N·s/m in steps of 10. There are no contacts, friction or simulated travel stops. The rail constrains motion to one horizontal axis.

Each run lasts three simulated seconds. A move settles at the first sample after the last violation of either limit.

- Position error is at most 1 mm.
- Absolute speed is at most 10 mm/s.

We require at least another 100 ms of samples through the end of the run. A late violation invalidates an earlier crossing. The generator fails the sweep if any move lacks enough time in tolerance. This is an offline measure. You can't know at the first crossing that the shuttle will stay there.

For each gain we simulated a 2 kg and a 6 kg moving mass at six distances. One set uses 200, 400 and 600 mm. The other adds 50 mm to each move. We ran both sets at 240 and 480 control updates per second. That's $11\times2\times6\times2=264$ moves per sweep. Each CSV row stores a settling tick and the peak sampled travel past the target, rounded to micrometers.

## Where TwigJS comes in

A shift has 100 sets. For a given gain, add the three light durations to get $L$ ticks and the three heavy durations to get $H$. With $p$ heavy sets, total settling time in ticks is

$$T(p)=(100-p)L+pH=100L+(H-L)p.$$

This is the score in [shuttle-model.js](../examples/playground/shuttle-model.js). A move can hit the 80 N limit and oscillate on the way to the target. None of that dynamics has to be linear. The shift total is linear in the count because we assume independent starts and repeat each recorded move unchanged.

We give `compileScore` a row for every gain in ascending order. The lower gain keeps a tie. Call `setRate` for a different order mix. If a new run changes the timings, pass fresh rows to `replace`. The [playground](../examples/playground/shuttle.js) uses `intervals(0)` to draw the ranges.

Here are the winners from [PhysX](../examples/data/shuttle.csv) at 240 Hz with the shorter distances and no overshoot limit.

| Heavy sets | Gain in N·s/m | Light set in ticks | Heavy set in ticks |
| ---: | ---: | ---: | ---: |
| 0–46 | 70 | 262 | 782 |
| 47–48 | 90 | 417 | 604 |
| 49–54 | 100 | 473 | 545 |
| 55–100 | 120 | 593 | 445 |

At 47 heavy sets, $53\times417+47\times604=50{,}489$ ticks, or 210.371 s rounded. A slider sampled only at multiples of five would skip the entire range where gain 90 wins. The score excludes loading and the return trip. We never simulated a continuous shift.

## The one disagreement

Now change the rate to 480 Hz and use 46 heavy sets at the same distances. Compare the 600 mm light move with gain 80. At tick 253 the position error in both engines is less than a millimeter. Check the speeds.

| Tick | PhysX speed in mm/s | MuJoCo speed in mm/s |
| ---: | ---: | ---: |
| 252 | 10.381020 | 10.346130 |
| 253 | **10.033005** | **9.997760** |
| 254 | 9.696508 | 9.661064 |

The threshold is 10 mm/s. PhysX records 254 ticks for the move. [MuJoCo](../examples/data/mujoco.csv) records 253. The generators print the samples around this transition.

| Gain | PhysX shift ticks | MuJoCo shift ticks |
| ---: | ---: | ---: |
| 70 | **100,538** | 100,538 |
| 80 | 100,540 | **100,486** |

There are 54 light sets. Changing just that one duration subtracts 54 ticks from the second row. A two-tick loss becomes a 52-tick win. The [test](../test/shuttle-physics.mjs) makes this single substitution in the PhysX records and reproduces the switch.

Of the 264 matched moves, 254 had the same settling tick and ten differed by one tick. Across both distance sets, both rates and all 101 mixes, the engines chose the same gain in 403 of 404 cases. These comparisons reuse the same moves. They aren't independent trials or an estimate of field accuracy.

## Which choices survive a timing error?

Suppose any recorded duration can be off by one tick in either direction. Allow the errors for different gains to vary independently. A shift contains 300 moves. Any one gain can gain or lose at most 300 ticks.

To challenge the current winner, add one tick to each of its moves and subtract one from each competing move. This assignment is possible under our assumption, and no other assignment makes a rival look better relative to the winner. The test is therefore exact for this error model.

A lead over every rival of more than 600 ticks is enough. At exactly 600, row order decides the tie. The [example](../examples/robot-shuttle.mjs) builds the stressed scores for each possible winner. The test independently checks every margin. **367 of 404 PhysX choices survive.** A failure of this check means a reversal is possible. Only one of the other 37 actually reversed in MuJoCo.

## What happens if we refine the physics step?

The playground's 240 and 480 Hz settings change the controller rate along with the physics rate. To isolate the physics step, we ran PhysX again with the same command held for multiple steps. Control and measurement stayed at the original tick rate in each comparison.

| Sweep | Moves with a different settling tick from the original PhysX run | Workloads with a different winning gain |
| --- | ---: | ---: |
| [PhysX, one step](../examples/data/shuttle.csv) | 0 | 0 |
| [PhysX, two steps per update](../examples/data/shuttle-2.csv) | 232 | 20 |
| [PhysX, four steps per update](../examples/data/shuttle-4.csv) | 244 | 29 |
| [MuJoCo, one step](../examples/data/mujoco.csv) | 10 | 1 |

At four steps per update, 15 of those 29 changes occurred in cases that passed the one-tick check. Some durations shifted by as much as 48 ticks, outside the assumed bound. Even the two finer runs disagree on nine choices. We haven't established convergence.

The [regression tests](../test/shuttle-physics.mjs) compare TwigJS to a sum of individual move durations for every workload in every sweep. All **1,616 decisions** agree with the replay of their own inputs. That is the part we can check exactly.

## Apply the motion requirement first

With the initial 240 Hz settings, gain 90 wins on time at 47 heavy sets. Its largest sampled overshoot is 34.607 mm. If the requirement is at most 10 mm on every tested move, we have to remove that row before ranking the others.

The [overshoot example](../examples/robot-overshoot.mjs) screens each profile against both masses over the shorter distance set, including moves absent from today's mix. That keeps the profile eligible for a later change in orders. The [README](../README.md) uses those remaining rows verbatim.

A sampled peak can miss a larger excursion between ticks. This experiment doesn't establish a physical travel limit. The example is for comparing recorded profiles offline. A real installation would also have to account for load variation, drive limits and the actual motion between successive jobs.

For other robotics problems, see [routing a tote and handling a booked dock](applications.md#robotics). Both use illustrative travel times or distances.
