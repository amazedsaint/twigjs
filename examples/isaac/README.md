# Reproduce the shuttle timings

To use the recorded runs, [build TwigJS](../../README.md#quick-start) and run `npm run cases -- robotics`. To collect new timings, start at the repo root and run both blocks below in the same shell. They write to a temporary directory.

## Run PhysX

Set `LAB` to your headless Isaac Lab launcher. On a DGX Spark we used a wrapper that preloads the system OpenMP runtime before calling `isaaclab.sh`. PhysX couldn't allocate a CUDA context on the GB10, so we hid the GPU for each launch. Both simulators ran on CPU.

| Component | Version used |
| --- | --- |
| Isaac Lab | 3.0.0 checkout at `e722b5b2456896d32ced692e76f295d3f11c220a` |
| Isaac Sim | 6.0.0-rc.59 |
| MuJoCo | 3.1.6, Python package |
| Decision benchmark | Node 22.23.4 on Linux arm64 |

```bash
set -eu
LAB="${LAB:-$HOME/IsaacLab/isaaclab.sh}"
root="$PWD"
work="$(mktemp -d)"
echo "$work"

for substeps in 1 2 4; do
  for hz in 240 480; do
    CUDA_VISIBLE_DEVICES="" "$LAB" -p "$root/examples/isaac/shuttle.py" \
      --device cpu --hz "$hz" --substeps "$substeps" \
      --out "$work/$substeps-$hz.csv"
  done
  file=shuttle
  if [ "$substeps" != 1 ]; then file="shuttle-$substeps"; fi
  {
    cat "$work/$substeps-240.csv"
    tail -n +2 "$work/$substeps-480.csv"
  } > "$work/$file.csv"
done
```

[shuttle.py](shuttle.py) builds the USD joints in memory and uses the [Isaac Lab articulation API](https://isaac-sim.github.io/IsaacLab/v3.0.0/source/api/lab/isaaclab.assets.html) to apply effort and read motion. It downloads no assets or policies. Each call simulates 132 slides together for three seconds. Distinct Y coordinates identify the slides even if the engine reorders them.

## Run MuJoCo and compare

Use Python with `mujoco==3.1.6`. [check_mujoco.py](check_mujoco.py) builds one slide joint in XML and applies force at each Euler step.

```bash
python3 examples/isaac/check_mujoco.py > "$work/mujoco.csv"
for file in shuttle shuttle-2 shuttle-4 mujoco; do
  diff -u "examples/data/$file.csv" "$work/$file.csv" || echo "Review $file"
done
node --test test/shuttle-physics.mjs
```

`diff` compares fresh files with the originals. **The Node tests read the checked-in files.** To replay new data, copy the four CSVs into `examples/data/` in a separate checkout, rebuild and run `npm run cases -- robotics`. The tests flag differences from published results.

## Read a row

```text
hz,kd,kg,mm,settle,overshootUm
480,80,2,600,254,0
```

At gain 80 N·s/m the 2 kg carriage settled at tick 254 on a 600 mm move. Divide by `hz` to get seconds. The last column gives peak sampled overshoot rounded to whole micrometers. A small positive value can round to zero.

`hz` is the command and sample rate. At 480 Hz in `shuttle-4.csv`, PhysX takes 1,920 steps per second. We measure overshoot only 480 times per second.

## If the files differ

Each move starts at the 80 N force limit. Both scripts check the first velocity against $80/(m f)$ for mass $m$ in kg and controller rate $f$ in Hz. That catches an incorrect mass. Non-finite states and moves that fail to settle also stop a run.

Our one-step PhysX CSVs matched byte for byte at both rates across fresh processes and again with an explicit `--substeps 1`. Check the velocity samples printed for ticks 252–255 at 480 Hz. MuJoCo sends them to stderr. [One tick can change the winning gain](../../docs/robotics.md).
