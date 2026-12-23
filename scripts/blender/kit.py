"""Shared helpers for the Coverline studio scripts (Blender 5.3, run with -b)."""
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
STUDIO = os.path.join(ROOT, "studio")
BUNDLE = r"D:\Game\tools\blender-assets\human-base-meshes-1.4.1\human-base-meshes-bundle-v1.4.1\human_base_meshes_bundle.blend"

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def append(path, names):
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        dst.objects = [n for n in names if n in src.objects]
    out = []
    for o in dst.objects:
        bpy.context.scene.collection.objects.link(o)
        if o.asset_data: o.asset_clear()
        out.append(o)
    return out

def only(*objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

def coords(o):
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get("co", a); return a.reshape(-1, 3)

def set_coords(o, a):
    o.data.vertices.foreach_set("co", np.asarray(a, dtype=np.float64).ravel()); o.data.update()

def evaluated(o, name):
    """A plain mesh object with every modifier applied."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
    me.transform(o.matrix_world); n = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(n); return n

def material(name, colour, rough=0.6, **k):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    h = colour.lstrip("#"); rgb = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    b.inputs["Base Color"].default_value = (*lin, 1); b.inputs["Roughness"].default_value = rough
    for key, v in k.items(): b.inputs[key.replace("_", " ")].default_value = v
    return m

def use_gpu():
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "OPTIX"; p.get_devices()
    for d in p.devices: d.use = d.type == "OPTIX"
    bpy.context.scene.cycles.device = "GPU"

def shot(path, size=(700, 900), engine="BLENDER_WORKBENCH"):
    s = bpy.context.scene; s.render.engine = engine
    s.render.resolution_x, s.render.resolution_y = size; s.render.resolution_percentage = 100
    s.render.image_settings.file_format = "JPEG" if path.endswith("jpg") else "PNG"
    s.render.filepath = path; bpy.ops.render.render(write_still=True)

def ortho(loc, look, scale):
    c = bpy.data.cameras.new("cam"); o = bpy.data.objects.new("cam", c); bpy.context.scene.collection.objects.link(o)
    c.type = "ORTHO"; c.ortho_scale = scale; o.location = loc
    o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); bpy.context.scene.camera = o; return o

def isocut(o, field):
    """Cuts a mesh cleanly where field(coords) crosses zero and keeps the positive side."""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    f = field(np.array([v.co[:] for v in bm.verts])); f = np.where(np.abs(f) < 1e-7, 1e-7, f); val = {v: x for v, x in zip(bm.verts, f)}; new = []
    for e in list(bm.edges):
        a, b = e.verts; x, y = val[a], val[b]
        if x * y < 0: _, v = bmesh.utils.edge_split(e, a, x / (x - y)); val[v] = 0.0; new.append(v)
    bmesh.ops.connect_verts(bm, verts=new)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if val.get(v, 0) < 0], context="VERTS"); bm.to_mesh(o.data); bm.free()

def edges_of(o): return np.array([e.vertices[:] for e in o.data.edges])
def rim_mask(o):
    bm = bmesh.new(); bm.from_mesh(o.data); r = np.array([v.is_boundary for v in bm.verts]); bm.free(); return r

def smooth_rim(x, edges, rim, rounds=12):
    """Evens out cut edges by relaxing them along themselves."""
    e = edges[rim[edges].all(1)]; n = len(x); m = np.bincount(e.ravel(), minlength=n).astype(float); ok = m >= 2; x = x.copy()
    for _ in range(rounds): t = np.zeros_like(x); np.add.at(t, e[:, 0], x[e[:, 1]]); np.add.at(t, e[:, 1], x[e[:, 0]]); x[ok] = 0.5 * x[ok] + 0.5 * t[ok] / m[ok][:, None]
    return x

def store(o, name, v, kind="FLOAT"):
    a = o.data.attributes.new(name, kind, "POINT"); a.data.foreach_set("vector" if kind == "FLOAT_VECTOR" else "value", np.asarray(v, dtype=np.float32).ravel())
def read(o, name):
    a = o.data.attributes[name]; three = a.data_type == "FLOAT_VECTOR"; v = np.empty(len(a.data) * (3 if three else 1), dtype=np.float32); a.data.foreach_get("vector" if three else "value", v); return v.reshape(-1, 3) if three else v

def settle(x, edges, length, pin, near, gap, rounds=260, stiff=0.05, fall=0.00012, rim=None):
    """Lets cloth find its shape: every edge wants its cut length, nothing enters the body, gravity pulls. Always stable."""
    x = x.copy(); home = x.copy(); n = len(x); deg = np.bincount(edges.ravel(), minlength=n).astype(float)[:, None]; a, b = edges[:, 0], edges[:, 1]
    for r in range(rounds):
        x[:, 2] -= fall * (1 - pin)
        for _ in range(3):
            d = x[b] - x[a]; l = np.linalg.norm(d, axis=1) + 1e-9; k = ((l - length) / l)[:, None] * d * 0.5; m = np.zeros_like(x); np.add.at(m, a, k); np.add.at(m, b, -k); x += m / deg * 1.7
        t = np.zeros_like(x); np.add.at(t, a, x[b]); np.add.at(t, b, x[a]); w = stiff if rim is None else np.where(rim, stiff * 0.3, stiff)[:, None]; x += (t / deg - x) * w
        x += (home - x) * pin[:, None]
        if r % 4 == 3 or r == rounds - 1:
            for i in range(n):
                q, nn, _, d = near.find_nearest(x[i]); side = (Vector(x[i]) - q).dot(nn)
                if side < gap[i] and d < 0.06: x[i] = np.array(q + nn * gap[i])
    return x

HIP = 0.86
def lengthen(c):
    """Fashion proportions: longer legs, a slightly longer neck, a slightly smaller head."""
    c = np.array(c, dtype=float); z = c[:, 2].copy()
    c[:, 2] = np.where(z < HIP, z * 1.1, z + HIP * 0.1)
    n = np.clip((z - 1.375) / 0.05, 0, 1); c[:, 2] += n * 0.014
    h = np.clip((z - 1.41) / 0.05, 0, 1)[:, None]; mid = np.array([0, -0.035, 1.43 + HIP * 0.1 + 0.014])
    return c * (1 - h) + (mid + (c - mid) * 0.95) * h
