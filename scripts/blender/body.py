"""1. Body: Blender's CC0 base mesh, given longer legs, a skeleton and a relaxed standing pose."""
import json, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from kit import *

RAW = os.path.join(STUDIO, "raw.blend"); os.makedirs(STUDIO, exist_ok=True)
if not os.path.exists(RAW):
    clear(); o, *eyes = append(BUNDLE, ["GEO-body_female_realistic", "GEO-body_female_realistic.eye.L", "GEO-body_female_realistic.eye.R"])
    for m in o.modifiers: m.levels = m.render_levels = m.sculpt_levels = 1
    bpy.context.view_layer.update()
    fs = np.empty(len(o.data.polygons), dtype=np.int32); o.data.attributes[".sculpt_face_set"].data.foreach_get("value", fs)
    def seam(a, b):
        va = {v for p in np.where(np.isin(fs, a))[0] for v in o.data.polygons[p].vertices}; vb = {v for p in np.where(np.isin(fs, b))[0] for v in o.data.polygons[p].vertices}
        return [float(x) for x in coords(o)[list(va & vb)].mean(0)]
    joints = {"armhole": seam([1], [21]), "elbow": seam([21], [12]), "wrist": seam([12], [9]), "groin": seam([18], [24]), "knee": seam([24], [15]), "ankle": seam([15], [14]), "waist": seam([1], [19]), "neck": seam([1], [17])}
    body = evaluated(o, "body"); body.data.transform(Matrix.Translation((1.3400524854660034, 0, 0)))
    parts = [evaluated(e, "eye") for e in eyes]
    for e in parts: e.data.transform(Matrix.Translation((1.3400524854660034, 0, 0)))
    for x in [o, *eyes]: bpy.data.objects.remove(x)
    only(*parts); bpy.ops.object.join(); parts[0].name = "eyes"
    json.dump(joints, open(os.path.join(STUDIO, "joints.json"), "w"), indent=1)
    bpy.ops.wm.save_as_mainfile(filepath=RAW, compress=False)

bpy.ops.wm.open_mainfile(filepath=RAW)
J = {k: Vector(v) for k, v in json.load(open(os.path.join(STUDIO, "joints.json"))).items()}
print("JOINTS", {k: tuple(round(x, 3) for x in v) for k, v in J.items()})
body, eyes = bpy.data.objects["body"], bpy.data.objects["eyes"]

# Fashion proportions: longer legs, a slightly longer neck, a slightly smaller head.
HIP = 0.86
def lengthen(c):
    c = c.copy(); z = c[:, 2].copy()
    c[:, 2] = np.where(z < HIP, z * 1.1, z + HIP * 0.1)
    n = np.clip((z - 1.375) / 0.05, 0, 1); c[:, 2] += n * 0.014
    h = np.clip((z - 1.41) / 0.05, 0, 1)[:, None]; mid = np.array([0, -0.035, 1.43 + HIP * 0.1 + 0.014])
    return c * (1 - h) + (mid + (c - mid) * 0.95) * h
for o in (body, eyes): set_coords(o, lengthen(coords(o)))
J = {k: Vector(lengthen(np.array([v]))[0]) for k, v in J.items()}

arm = bpy.data.objects.new("rig", bpy.data.armatures.new("rig")); bpy.context.scene.collection.objects.link(arm)
only(arm); bpy.ops.object.mode_set(mode="EDIT")
E = arm.data.edit_bones
def bone(name, a, b, parent=None, deform=True):
    e = E.new(name); e.head, e.tail = a, b; e.use_deform = deform
    if parent: e.parent = E[parent]
hip, top = J["groin"].z, J["neck"].z
sh = Vector((0.152, J["armhole"].y + 0.004, J["armhole"].z + 0.035))
bone("pelvis", (0, 0.0, hip + 0.06), (0, 0.0, hip + 0.16)); bone("spine", (0, 0.0, hip + 0.16), (0, 0.0, hip + 0.32), "pelvis")
bone("chest", (0, 0.0, hip + 0.32), (0, 0.02, top - 0.035), "spine"); bone("neck", (0, 0.02, top - 0.035), (0, -0.015, top + 0.075), "chest"); bone("head", (0, -0.015, top + 0.075), (0, -0.03, top + 0.27), "neck")
for s, m in (("L", 1), ("R", -1)):
    f = lambda v: Vector((v.x * m, v.y, v.z))
    bone(f"clav.{s}", (0.02 * m, 0.0, sh.z + 0.005), f(sh), "chest"); bone(f"upper.{s}", f(sh), f(J["elbow"]), f"clav.{s}"); bone(f"fore.{s}", f(J["elbow"]), f(J["wrist"]), f"upper.{s}")
    d = (J["wrist"] - J["elbow"]).normalized(); bone(f"hand.{s}", f(J["wrist"]), f(J["wrist"] + d * 0.16), f"fore.{s}")
    h = Vector((0.088, 0.0, hip + 0.03)); bone(f"thigh.{s}", f(h), f(J["knee"]), "pelvis"); bone(f"shin.{s}", f(J["knee"]), f(J["ankle"]), f"thigh.{s}")
    a = J["ankle"]; bone(f"foot.{s}", f(a), f(Vector((a.x + 0.012, a.y - 0.11, 0.02))), f"shin.{s}")
bpy.ops.object.mode_set(mode="OBJECT")
# Heat weighting needs a closed mesh, so it runs on a remeshed copy and the weights are copied over.
proxy = body.copy(); proxy.data = body.data.copy(); bpy.context.scene.collection.objects.link(proxy)
m = proxy.modifiers.new("r", "REMESH"); m.mode = "VOXEL"; m.voxel_size = 0.006
closed = evaluated(proxy, "closed"); bpy.data.objects.remove(proxy)
for o in (closed, arm): o.scale = (10, 10, 10)
bpy.context.view_layer.update()
only(closed, arm); bpy.context.view_layer.objects.active = arm; bpy.ops.object.parent_set(type="ARMATURE_AUTO")
print("WEIGHTS", len(closed.vertex_groups), sum(1 for v in closed.data.vertices if not v.groups))
only(closed); bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
for o in (closed, arm): o.scale = (1, 1, 1)
closed.modifiers.clear(); bpy.context.view_layer.update()
for g in closed.vertex_groups: body.vertex_groups.new(name=g.name)
t = body.modifiers.new("w", "DATA_TRANSFER"); t.object = closed; t.use_vert_data = True; t.data_types_verts = {"VGROUP_WEIGHTS"}; t.vert_mapping = "POLYINTERP_NEAREST"; t.layers_vgroup_select_src = "ALL"; t.layers_vgroup_select_dst = "NAME"
only(body); bpy.ops.object.modifier_apply(modifier="w")
body.parent = arm; body.modifiers.new("rig", "ARMATURE").object = arm; bpy.data.objects.remove(closed)
eyes.parent = arm; g = eyes.vertex_groups.new(name="head"); g.add(range(len(eyes.data.vertices)), 1, "REPLACE"); eyes.modifiers.new("rig", "ARMATURE").object = arm

# The pose, keyed from the base stance on frame 1 to the final stance on frame 45, so garments crease as the arms come down.
P = arm.pose.bones
for b in P: b.rotation_mode = "QUATERNION"
def turn(name, axis, deg):
    """Rotates a bone about a world axis, on top of what it inherits."""
    b = P[name]; r = b.bone.matrix_local.to_3x3(); q = (r.inverted() @ Matrix.Rotation(math.radians(deg), 3, axis) @ r).to_quaternion(); b.rotation_quaternion = q @ b.rotation_quaternion
for b in P: b.keyframe_insert("rotation_quaternion", frame=1); b.keyframe_insert("location", frame=1)
Z, X, Y = Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 1, 0))
# Weight on her right leg (−x), left knee soft and forward.
turn("pelvis", Y, 4.0); turn("spine", Y, -4.6); turn("chest", Y, -2.6); turn("chest", X, -1.5); turn("neck", Y, 2.2); turn("head", Y, 3.0); turn("head", Z, 9); turn("neck", Z, 5); turn("chest", Z, -3); turn("head", X, 2.5)
turn("thigh.R", Y, -7.6); turn("shin.R", Y, 1.6); turn("foot.R", Y, 2.0); turn("foot.R", Z, 3)
turn("thigh.L", Y, -0.4); turn("thigh.L", X, -11.5); turn("shin.L", X, 15); turn("foot.L", X, -3.5); turn("thigh.L", Z, 7); turn("foot.L", Y, -3.6)
for s, m in (("L", 1), ("R", -1)):
    turn(f"clav.{s}", Y, 3.5 * m); turn(f"upper.{s}", Y, (6.5 if m > 0 else 5.5) * m); turn(f"upper.{s}", X, 4 if m > 0 else 7)
    turn(f"fore.{s}", X, -15 if m > 0 else -10); turn(f"fore.{s}", Y, 8 * m); turn(f"hand.{s}", Y, 9 * m); turn(f"hand.{s}", X, 6)
bpy.context.view_layer.update()
# Stand on the floor with the weight-bearing foot.
low = lambda: min((arm.matrix_world @ P[f"foot.{s}"].matrix).translation.z for s in "LR")
P["pelvis"].location = P["pelvis"].bone.matrix_local.to_3x3().inverted() @ Vector((-0.012, 0, 0))
for b in P: b.keyframe_insert("rotation_quaternion", frame=45); b.keyframe_insert("location", frame=45)
s = bpy.context.scene; s.frame_start, s.frame_end, s.render.fps = 1, 110, 24
s.frame_set(45); bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get(); c = np.array([v.co for v in body.evaluated_get(dg).data.vertices])
for n, m in (("L", 1), ("R", -1)):
    f = c[(c[:, 2] < 0.2) & (c[:, 0] * m > (c[:, 0][c[:, 2] < 0.2].mean()) * m)]; print("FOOT", n, "min z", f[:, 2].min().round(4), "x", f[:, 0].mean().round(3), "y", f[:, 1].min().round(3), f[:, 1].max().round(3))
joint = {}
for n in ("upper", "fore", "hand"):
    for t in "LR": joint[f"{n}.{t}"] = [round(x, 4) for x in (arm.matrix_world @ P[f"{n}.{t}"].matrix).translation]
for n in ("neck", "head", "pelvis"): joint[n] = [round(x, 4) for x in (arm.matrix_world @ P[n].matrix).translation]
for n in ("thigh", "shin", "foot"):
    for t in "LR": joint[f"{n}.{t}"] = [round(x, 4) for x in (arm.matrix_world @ P[f"{n}.{t}"].matrix).translation]
json.dump({"posed": joint, "rest": {k: list(v) for k, v in J.items()}}, open(os.path.join(STUDIO, "pose.json"), "w"), indent=1)
print("POSE", joint)
print("SIZE", c.min(0).round(3), c.max(0).round(3))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(STUDIO, "body.blend"), compress=False)
