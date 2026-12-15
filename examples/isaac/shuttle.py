"""Measure independent shuttle moves with Isaac Lab 3 and PhysX, without external assets."""
import argparse
import csv
import itertools
from pathlib import Path

from isaaclab.app import AppLauncher

parser = argparse.ArgumentParser()
parser.add_argument("--hz", type=int, choices=[240, 480], required=True)
parser.add_argument("--substeps", type=int, choices=[1, 2, 4], default=1,
                    help="Physics steps per control update. Measure settling at control ticks.")
parser.add_argument("--out", type=Path, required=True)
AppLauncher.add_app_launcher_args(parser)
args = parser.parse_args()
launcher = AppLauncher(args)
app = launcher.app

import omni.usd
import torch
from pxr import Gf, PhysxSchema, UsdGeom, UsdPhysics

from isaaclab.actuators import ImplicitActuatorCfg
from isaaclab.assets import Articulation, ArticulationCfg
from isaaclab.sim import SimulationCfg, SimulationContext


def build_axis(stage, index, mass):
    """A fixed rail and one sliding body. No contacts or joint drives."""
    path = f"/World/Axis_{index:03d}"
    root = UsdGeom.Xform.Define(stage, path)
    root.AddTranslateOp().Set(Gf.Vec3d(0, index, 0))
    UsdPhysics.ArticulationRootAPI.Apply(root.GetPrim())
    ap = PhysxSchema.PhysxArticulationAPI.Apply(root.GetPrim())
    ap.CreateSleepThresholdAttr(0.0)
    ap.CreateStabilizationThresholdAttr(0.0)
    for name, kg in (("Rail", 1), ("Slide", mass)):
        shape = UsdGeom.Cube.Define(stage, path + "/" + name)
        shape.CreateSizeAttr(0.1)
        prim = shape.GetPrim()
        UsdPhysics.RigidBodyAPI.Apply(prim)
        body = UsdPhysics.MassAPI.Apply(prim)
        body.CreateMassAttr(float(kg))
        body.CreateDiagonalInertiaAttr(Gf.Vec3f(kg / 600.0))
        body.CreateCenterOfMassAttr(Gf.Vec3f(0))
        PhysxSchema.PhysxRigidBodyAPI.Apply(prim).CreateLinearDampingAttr(0.0)
    anchor = UsdPhysics.FixedJoint.Define(stage, path + "/Anchor")
    anchor.CreateBody1Rel().SetTargets([path + "/Rail"])
    anchor.CreateLocalPos0Attr(Gf.Vec3f(0, index, 0))
    joint = UsdPhysics.PrismaticJoint.Define(stage, path + "/Travel")
    joint.CreateAxisAttr("X")
    joint.CreateBody0Rel().SetTargets([path + "/Rail"])
    joint.CreateBody1Rel().SetTargets([path + "/Slide"])


def run():
    sim = SimulationContext(SimulationCfg(device=args.device, dt=1 / (args.hz * args.substeps)))
    dt = sim.get_physics_dt()
    stage = omni.usd.get_context().get_stage()
    cases = list(itertools.product(range(40, 141, 10), (2, 6), (200, 400, 600, 250, 450, 650)))
    for i, (_, kg, _) in enumerate(cases):
        build_axis(stage, i, kg)
    robot = Articulation(ArticulationCfg(
        prim_path="/World/Axis_.*",
        spawn=None,
        actuators={"slide": ImplicitActuatorCfg(
            joint_names_expr=["Travel"], stiffness=0.0, damping=0.0, effort_limit_sim=80.0,
        )},
    ))
    sim.reset()
    print("PHYSICS", type(robot).__module__, sim.device, dt, robot.num_instances,
          robot.joint_names, flush=True)
    assert robot.num_instances == len(cases) and robot.num_joints == 1
    indices = robot.data.root_pos_w.torch[:, 1].round().long().tolist()
    assert sorted(indices) == list(range(len(cases)))
    active = [cases[i] for i in indices]
    kd, mass, mm = torch.tensor(active, device=sim.device, dtype=torch.float32).T
    target = mm / 1000
    assert robot.data.joint_pos.torch.abs().max() < 1e-6
    assert robot.data.joint_vel.torch.abs().max() < 1e-6
    samples = []
    for _ in range(3 * args.hz):
        x = robot.data.joint_pos.torch[:, 0]
        v = robot.data.joint_vel.torch[:, 0]
        effort = (800 * (target - x) - kd * v).clamp(-80, 80)
        robot.set_joint_effort_target_index(target=effort[:, None].contiguous())
        # Hold the command over the full control interval as we refine the physics step.
        for _ in range(args.substeps):
            robot.write_data_to_sim()
            sim.step(render=False)
            robot.update(dt)
        samples.append(torch.stack((robot.data.joint_pos.torch[:, 0],
                                    robot.data.joint_vel.torch[:, 0]), dim=1))
    trace = torch.stack(samples)
    assert torch.isfinite(trace).all()
    x, v = trace.unbind(dim=2)
    # All moves start at the force limit. This also checks which mass actually moved.
    torch.testing.assert_close(v[0], 80 / (args.hz * mass), atol=1e-5, rtol=1e-4)
    outside = ((x - target).abs() > 0.001) | (v.abs() > 0.010)
    ticks = torch.arange(1, len(trace) + 1, device=sim.device)
    settle = (outside * ticks[:, None]).amax(dim=0) + 1
    assert (len(trace) - settle >= args.hz // 10).all(), "Insufficient dwell time"
    overshoot = ((x - target).amax(dim=0).clamp_min(0) * 1_000_000).round().long()
    # The cross-engine disagreement comes from a single move. Print its boundary
    # samples so a replay can distinguish the position and speed tests.
    if args.hz == 480 and args.substeps == 1:
        k = active.index((80, 2, 600))
        for tick in range(252, 256):
            print(f"sample {tick}: x={x[tick - 1, k].item():.9f} m, v={v[tick - 1, k].item():.9f} m/s",
                  flush=True)
    ordered = sorted(zip(active, settle.tolist(), overshoot.tolist()))
    with args.out.open("w", newline="") as output:
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(["hz", "kd", "kg", "mm", "settle", "overshootUm"])
        for (gain, kg, distance), tick, peak in ordered:
            writer.writerow([args.hz, gain, kg, distance, tick, peak])
    print("SAVED", args.out, len(cases), "moves,", len(trace), "ticks each", flush=True)


try:
    run()
finally:
    app.close()
