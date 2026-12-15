"""Repeat the shuttle sweep with a single MuJoCo slide joint. Write CSV to stdout."""
import csv
import math
import sys

import mujoco


def carriage(hz, kg):
    return mujoco.MjModel.from_xml_string(f"""
    <mujoco>
      <option timestep="{1 / hz}" integrator="Euler"/>
      <worldbody>
        <body>
          <joint type="slide" axis="1 0 0" damping="0"/>
          <geom type="box" size=".05 .05 .05" mass="{kg}"/>
        </body>
      </worldbody>
    </mujoco>""")


def move(model, hz, kd, kg, mm):
    data = mujoco.MjData(model)
    target = mm / 1000
    peak = 0.0
    settle = 1
    for tick in range(1, 3 * hz + 1):
        force = 800 * (target - data.qpos[0]) - kd * data.qvel[0]
        data.qfrc_applied[0] = max(-80, min(80, force))
        mujoco.mj_step(model, data)
        x, v = data.qpos[0], data.qvel[0]
        if not (math.isfinite(x) and math.isfinite(v)):
            raise ValueError("Non-finite joint state")
        if tick == 1 and not math.isclose(v, 80 / (hz * kg)):
            raise ValueError("Initial velocity does not match the initial 80 N force")
        if (hz, kd, kg, mm) == (480, 80, 2, 600) and 252 <= tick <= 255:
            print(f"sample {tick}: x={x:.9f} m, v={v:.9f} m/s", file=sys.stderr)
        peak = max(peak, x - target)
        if abs(x - target) > 0.001 or abs(v) > 0.010:
            settle = tick + 1
    if 3 * hz - settle < hz // 10:
        raise ValueError(f"Insufficient dwell time for {hz=} {kd=} {kg=} {mm=}")
    return settle, round(peak * 1_000_000)


if __name__ == "__main__":
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(["hz", "kd", "kg", "mm", "settle", "overshootUm"])
    for hz in (240, 480):
        models = {kg: carriage(hz, kg) for kg in (2, 6)}
        for kd in range(40, 141, 10):
            for kg, model in models.items():
                for mm in (200, 250, 400, 450, 600, 650):
                    writer.writerow([hz, kd, kg, mm, *move(model, hz, kd, kg, mm)])
