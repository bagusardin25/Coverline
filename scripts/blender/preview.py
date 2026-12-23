"""Quick Cycles look at the dressed figure: blender -b -P preview.py -- out.png part part …"""
import sys, os, json
sys.path.insert(0, os.path.dirname(__file__))
from kit import *
a = sys.argv[sys.argv.index("--") + 1:]; out, parts = a[0], a[1:]
bpy.ops.wm.open_mainfile(filepath=os.path.join(STUDIO, "body.blend")); s = bpy.context.scene; s.frame_set(45)
LOOK = {"skin": material("skin", "#C68F69", 0.5), "cloth": material("cloth", "#5A2A4B", 0.78, Sheen_Weight=0.6, Sheen_Roughness=0.4), "ivory": material("ivory", "#F1ECDF", 0.85), "scarf": material("scarf", "#B9A2B0", 0.8, Sheen_Weight=0.5), "hair": material("hair", "#1E1512", 0.45), "shoe": material("shoe", "#1b1f20", 0.3)}
b = evaluated(bpy.data.objects["body"], "b"); e = evaluated(bpy.data.objects["eyes"], "e")
for n in ("body", "eyes"): bpy.data.objects[n].hide_render = True
for o in (b, e): o.data.materials.clear(); o.data.materials.append(LOOK["skin"])
only(b); bpy.ops.object.shade_smooth()
# Skin is hidden under the clothes, as on the site.
if "bare" not in parts:
    bm = bmesh.new(); bm.from_mesh(b.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if 0.62 < v.co.z < 1.36 and abs(v.co.x) < 0.17 and v.co.y > -0.4 and (v.co.z > 1.0 or abs(v.co.x) < 0.17)], context="VERTS"); bm.to_mesh(b.data); bm.free()
for p in parts:
    if p == "bare": continue
    for o in append(os.path.join(STUDIO, p + ".blend"), [p]):
        m = LOOK["ivory" if p == "jacket" else "scarf" if p == "scarf" else "hair" if p.startswith("hair") else "shoe" if p == "shoes" else "cloth"]
        o.data.materials.clear(); o.data.materials.append(m)
        only(o); bpy.ops.object.shade_smooth()
w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.78, 0.76, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0.35
def area(loc, size, power, look=(0, 0, 1)):
    l = bpy.data.lights.new("a", "AREA"); l.size = size; l.energy = power; o = bpy.data.objects.new("a", l); s.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
area((2.2, -2.4, 2.6), 1.4, 130); area((-2.6, 1.2, 2.2), 1.2, 70)
bpy.ops.mesh.primitive_plane_add(size=12); g = bpy.context.object; g.data.materials.append(material("floor", "#DDE5DC", 0.9))
s.cycles.samples = 40; s.cycles.use_denoising = True; use_gpu(); s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"
tiles = []
for i, (loc, look, sc) in enumerate([((0, -5, 0.95), (0, 0, 0.87), 1.85), ((3.6, -3.4, 0.95), (0, 0, 0.87), 1.85), ((0.6, -5, 1.5), (0, 0, 1.42), 0.72)]):
    ortho(loc, look, sc); shot(out.replace(".png", f"_{i}.png"), (520, 800), "CYCLES")
print("OK")
