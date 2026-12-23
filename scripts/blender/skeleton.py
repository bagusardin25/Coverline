"""1b. Adds hands that can hold things: finger joints from the base mesh's own parts, and smooth weights for them.
   blender -b -P skeleton.py   →  studio/rig.json, studio/weights.npz"""
import sys, os, json
sys.path.insert(0, os.path.dirname(__file__))
from kit import *
import rig as rg
with bpy.data.libraries.load(os.path.join(STUDIO, "raw.blend")) as (a, b): b.objects = ["body"]
raw = b.objects[0]; fs = np.empty(len(raw.data.polygons), dtype=np.int32); raw.data.attributes[".sculpt_face_set"].data.foreach_get("value", fs); polys = [tuple(p.vertices) for p in raw.data.polygons]; edges = edges_of(raw)
bpy.ops.wm.open_mainfile(filepath=os.path.join(STUDIO, "body.blend")); arm, body = bpy.data.objects["rig"], bpy.data.objects["body"]; rest = coords(body); n = len(rest)
V = {}
for f in np.unique(fs): V[int(f)] = np.unique([v for p in np.where(fs == f)[0] for v in polys[p]])
seam = lambda a, b: rest[np.intersect1d(V[a], V[b])].mean(0)
bones = {b.name: dict(head=list(b.head_local), tail=list(b.tail_local), parent=b.parent.name if b.parent else None) for b in arm.data.bones}
DIGIT = {"thumb": (80, 81, 82), "index": (76, 77, 78), "middle": (72, 73, 74), "ring": (68, 69, 70), "little": (64, 65, 66)}
for f, (p1, p2, p3) in DIGIT.items():
    j = [seam(9, p1), seam(p1, p2), seam(p2, p3)]; tip = rest[V[p3]]; tip = tip[np.argmax((tip - j[2]) @ (j[2] - j[1]))]; j.append(tip * 0.9 + j[2] * 0.1)
    for s, m in (("L", 1), ("R", -1)):
        for i in range(3): bones[f"{f}{i + 1}.{s}"] = dict(head=list(j[i] * [m, 1, 1]), tail=list(j[i + 1] * [m, 1, 1]), parent=f"hand.{s}" if i == 0 else f"{f}{i}.{s}")
# The palm's own axes: along the fingers, across the knuckles (the axis a fist closes about), and out of the palm.
K = {f: np.array(bones[f"{f}1.L"]["head"]) for f in DIGIT}; wr = np.array(bones["hand.L"]["head"]); along = rg.unit((K["index"] + K["little"]) / 2 - wr); acrossL = rg.unit(K["index"] - K["little"]); acrossL = rg.unit(acrossL - along * (along @ acrossL)); out = np.cross(along, acrossL)
bend = np.array(bones["middle3.L"]["tail"]) - np.array(bones["middle1.L"]["head"]); 
# Relaxed fingers already lean towards the palm, which tells the two sides of the hand apart.
sign = np.sign(np.cross(np.array(bones["middle2.L"]["head"]) - np.array(bones["middle1.L"]["head"]), np.array(bones["middle3.L"]["tail"]) - np.array(bones["middle2.L"]["head"])) @ acrossL); print("FINGER LEAN", sign, "out", out.round(2), "along", along.round(2), "across", acrossL.round(2))
acrossL = acrossL * sign; mir = np.array([-1, 1, 1]); palm = {"L": [list(np.cross(acrossL, along)), list(acrossL), list(along)], "R": [list(np.cross(acrossL, along) * mir), list(-acrossL * mir), list(along * mir)]}
json.dump({"bones": bones, "palm": palm}, open(os.path.join(STUDIO, "rig.json"), "w"), indent=1)
W = np.zeros((n, len(rg.NAMES))); names = [g.name for g in body.vertex_groups]
for i, v in enumerate(body.data.vertices):
    for g in v.groups:
        if names[g.group] in rg.IX: W[i, rg.IX[names[g.group]]] += g.weight
W /= W.sum(1)[:, None] + 1e-12
# Hands: each finger part belongs to its bone, softened across the joints.
seg = np.full(n, -1); MIR = {64: 10}; sets = {}
right = {}
for f, ids in DIGIT.items():
    for i, q in enumerate(ids): sets[q] = f"{f}{i + 1}"
nails = {67: "little3", 71: "ring3", 75: "middle3", 79: "index3", 83: "thumb3"}; sets.update(nails); from mathutils.kdtree import KDTree
kd = KDTree(n); [kd.insert(Vector(v), i) for i, v in enumerate(rest)]; kd.balance(); H = np.zeros_like(W); isL = np.zeros(n, bool)
for q, nm in sets.items():
    for v in V[q]: H[v] = 0; H[v, rg.IX[nm + ".L"]] = 1; r = kd.find(Vector(rest[v] * [-1, 1, 1]))[1]; H[r] = 0; H[r, rg.IX[nm + ".R"]] = 1; isL[v] = isL[r] = True
W[isL] = H[isL]; hand = np.abs(rest[:, 0]) > 0.30; m = np.bincount(edges.ravel(), minlength=n).astype(float)[:, None]
for _ in range(7): t = np.zeros_like(W); np.add.at(t, edges[:, 0], W[edges[:, 1]]); np.add.at(t, edges[:, 1], W[edges[:, 0]]); W[hand] = 0.5 * W[hand] + 0.5 * (t / m)[hand]
ix = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, ix, 1); w /= w.sum(1)[:, None]; np.savez(os.path.join(STUDIO, "weights.npz"), ix=ix.astype(np.int32), w=w); print("OK rig", len(rg.NAMES), "worst kept weight", np.take_along_axis(W, ix, 1).sum(1).min().round(3))
