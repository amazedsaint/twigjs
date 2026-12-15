# Reproduce the shuttle measurements

To use the recorded data, build TwigJS and run `npm run cases -- robotics`. The normal test suite reads the CSVs. Use this page if you want to run the physics again.

We generated these records on a DGX Spark with NVIDIA GB10, using CPU physics for both engines. The initial GPU launch failed to allocate a CUDA context. The published runs used `CUDA_VISIBLE_DEVICES=""` and `--device cpu` for Isaac Lab.

| Component | Version used |
| --- | --- |
| Isaac Lab | 3.0.0 checkout at `e722b5b2456896d32ced692e76f295d3f11c220a` |
| Isaac Sim | 6.0.0-rc.59 |
| MuJoCo | 3.1.6, Python package |
| Decision benchmark | Node 22.23.4 on Linux arm64 |

[shuttle.py](shuttle.py) creates the USD joints in memory. It uses the [Isaac Lab articulation API](https://isaac-sim.github.io/IsaacLab/v3.0.0/source/api/lab/isaaclab.assets.html) to command joint effort and sample position and velocity. No robot assets or trained policies are downloaded. [check_mujoco.py](check_mujoco.py) defines a separate slide joint in XML and applies a generalized force at each Euler step.

## Run PhysX

Start in the TwigJS repository root. Point `LAB` at a working Isaac Lab 3 launcher. We used the local launcher on the Spark, which loads the system OpenMP runtime before calling `isaaclab.sh`. Use the wrapper provided by your installation if it needs that setup. The script needs a headless installation with the PhysX backend.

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

Each call creates 132 independent articulations and steps them together for three seconds of simulated time. Each axis has a different starting Y coordinate so we can recover the case order from the engine. We check the first velocity sample against $80/(m f)$, where $m$ is the moving mass and $f$ is the controller rate. This catches a mass assigned to the wrong run. A non-finite state or an unsettled move fails the run.

The output column `hz` is always the controller and measurement rate. In `shuttle-4.csv` at 480 Hz, for example, the solver takes 1,920 steps per simulated second. The controller issues 480 commands. We check overshoot only at control ticks.

## Run MuJoCo and compare

Use a Python environment with `mujoco==3.1.6`. Keep the same shell so `work` points at the directory created above.

```bash
python3 examples/isaac/check_mujoco.py > "$work/mujoco.csv"
for file in shuttle shuttle-2 shuttle-4 mujoco; do
  diff -u "examples/data/$file.csv" "$work/$file.csv" || echo "Review $file"
done
node --test test/shuttle-physics.mjs
```

The diff compares fresh measurements to the files in the checkout. The Node tests always read the checked-in copies. To investigate new results, use a separate checkout and replace its four files with the fresh ones. Rebuild and run `npm run cases -- robotics`. The pinned tests will flag changes in the published results.

Both generators print samples 252–255 for the 480 Hz case discussed in the [experiment notes](../../docs/robotics.md). MuJoCo writes them to standard error so its CSV stays clean.

We repeated the original one-step PhysX sweep in fresh processes at both rates. Each pair of CSVs matched byte for byte. A further run with the substep option set to one reproduced those files. Changing a solver build can shift a sample across a tolerance. Keep the original records for comparison.

## Read a row

```text
hz,kd,kg,mm,settle,overshootUm
480,80,2,600,254,0
```

This PhysX run used a damping gain of 80 N·s/m. The 2 kg carriage settled at sample 254 on its 600 mm move. Divide by 480 to get seconds. The last column is the greatest positive position error sampled during the run in micrometers, rounded to the nearest integer. A zero here includes positive errors that round to zero.
