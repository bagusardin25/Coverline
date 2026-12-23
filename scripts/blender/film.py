"""5. Film and stills, rendered with Cycles.
   blender -b -P film.py -- wide|tall|cast|faces|curtain <first> <last> [samples] [scale%]"""
import json, sys, os, time
sys.path.insert(0, os.path.dirname(__file__))
from people import *
from perform import *
A = sys.argv[sys.argv.index("--") + 1:]; SHOT, F0, F1 = A[0], int(A[1]), int(A[2]); SPP = int(A[3]) if len(A) > 3 else 48; PCT = int(A[4]) if len(A) > 4 else 100
OUT = os.path.join(STUDIO, "frames", SHOT); os.makedirs(OUT, exist_ok=True); clear(); s = bpy.context.scene; STOCK = Stock(); LOOP = 288

def cloth(name, colour, rough, sheen, weave=1500, bump=0.06):
    m = material(name, colour, rough, Sheen_Weight=sheen, Sheen_Roughness=0.35); t = m.node_tree; b = t.nodes["Principled BSDF"]; b.inputs["Sheen Tint"].default_value = (*[min(1, c * 3 + 0.12) for c in rgb(colour)], 1)
    n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = weave; n.inputs["Detail"].default_value = 1; u = t.nodes.new("ShaderNodeBump"); u.inputs["Strength"].default_value = bump; u.inputs["Distance"].default_value = 0.0006
    c = t.nodes.new("ShaderNodeTexCoord"); t.links.new(c.outputs["Object"], n.inputs["Vector"]); t.links.new(n.outputs["Fac"], u.inputs["Height"]); t.links.new(u.outputs["Normal"], b.inputs["Normal"]); return m
AUB, PET, SAF, IVO = cloth("aubergine", "#5A2A4B", 0.62, 0.55), cloth("petrol", "#1F4F5C", 0.47, 0.2, 2600, 0.03), cloth("saffron", "#C98A1E", 0.6, 0.4), cloth("ivory", "#EFE8D8", 0.85, 0.25, 700, 0.18)
SHOE = material("shoe", "#1c1f20", 0.28)
HAIRS = {k: cloth("scarf", v["tint"], 0.75, 0.5) if v["hair"] == "scarf" else material("hair-" + k, v["tint"], 0.40, Anisotropic=0.6, Specular_IOR_Level=0.55) for k, v in CAST.items()}
LASH = material("lash", "#0d0807", 0.6); LEATHER = {"cream": cloth("cream", "#e4d8c2", 0.42, 0.0, 420, 0.10), "forest": cloth("forest", "#1d3a32", 0.38, 0.0, 420, 0.10), "tan": cloth("tan", "#96592f", 0.40, 0.0, 420, 0.10)}; GOLD = material("gold", "#c9a25e", 0.22, Metallic=1.0)
def strand_material(name, colour, melanin=None):
    m = bpy.data.materials.new("strand-" + name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o = t.nodes.new("ShaderNodeOutputMaterial"); h = t.nodes.new("ShaderNodeBsdfHairPrincipled"); h.parametrization = "COLOR"; h.inputs["Color"].default_value = (*rgb(colour), 1); h.inputs["Roughness"].default_value = 0.26; h.inputs["Radial Roughness"].default_value = 0.32; h.inputs["Random Roughness"].default_value = 0.2; t.links.new(h.outputs[0], o.inputs["Surface"]); return m
STRAND = {"maya": strand_material("maya", "#0f0907"), "aisyah": None, "priya": strand_material("priya", "#17100d"), "hannah": strand_material("hannah", "#7a4224")}; CAP = {k: material("cap-" + k, c, 0.9) for k, c in (("maya", "#1a0f0a"), ("aisyah", "#000000"), ("priya", "#20130c"), ("hannah", "#8a5638"))}
def dressed(who, fabric=None, **k): return Person(STOCK, who, dict(skin=fc.skin_material(who), eye=fc.eye_material(who), lash=LASH, cloth=fabric or AUB, layer=IVO, shoe=SHOE, hair=HAIRS[who], strand=STRAND[who], cap=CAP[who]), **k)

def light(kind, loc, look, power, size=1, colour=(1, 1, 1), sy=None):
    l = bpy.data.lights.new(kind, kind); l.energy = power; l.color = colour; o = bpy.data.objects.new(kind, l); s.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    if kind == "AREA":
        l.size = size
        if sy: l.shape = "RECTANGLE"; l.size_y = sy
    if kind == "SUN": l.angle = size
    return o
def lens(loc, look, mm, focus=None, stop=3.2):
    c = bpy.data.cameras.new("c"); o = bpy.data.objects.new("c", c); s.collection.objects.link(o); c.lens = mm; o.location = loc; o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); s.camera = o
    if focus: c.dof.use_dof = True; c.dof.focus_distance = focus; c.dof.aperture_fstop = stop
    return o
def world(c, k): w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; n = w.node_tree.nodes["Background"]; n.inputs[0].default_value = (*c, 1); n.inputs[1].default_value = k
def plaster(name, colour, rough=0.92, scale=2.2, deep=0.12):
    m = material(name, colour, rough); t = m.node_tree; b = t.nodes["Principled BSDF"]; c = t.nodes.new("ShaderNodeTexCoord"); a = t.nodes.new("ShaderNodeTexNoise"); a.inputs["Scale"].default_value = scale; a.inputs["Detail"].default_value = 9; a.inputs["Roughness"].default_value = 0.62; t.links.new(c.outputs["Object"], a.inputs["Vector"])
    x = t.nodes.new("ShaderNodeValToRGB"); q = rgb(colour); x.color_ramp.elements[0].position = 0.3; x.color_ramp.elements[1].position = 0.72; x.color_ramp.elements[0].color = (*[v * 0.80 for v in q], 1); x.color_ramp.elements[1].color = (*[min(1, v * 1.12) for v in q], 1); t.links.new(a.outputs["Fac"], x.inputs["Fac"]); t.links.new(x.outputs["Color"], b.inputs["Base Color"])
    u = t.nodes.new("ShaderNodeBump"); u.inputs["Strength"].default_value = deep; u.inputs["Distance"].default_value = 0.02; t.links.new(a.outputs["Fac"], u.inputs["Height"]); t.links.new(u.outputs["Normal"], b.inputs["Normal"]); return m
def box(at, size, mat, soft=0.006):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at); o = bpy.context.object; o.scale = size; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.data.materials.append(mat); m = o.modifiers.new("b", "BEVEL"); m.width = soft; m.segments = 3; return o
def cord(points, mat, r=0.0065):
    cu = bpy.data.curves.new("cord", "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = r; cu.bevel_resolution = 5; sp = cu.splines.new("NURBS"); sp.points.add(len(points) - 1); sp.order_u = 4; sp.use_endpoint_u = True
    for q, v in zip(sp.points, points): q.co = (*v, 1)
    o = bpy.data.objects.new("cord", cu); s.collection.objects.link(o); cu.materials.append(mat); cu.resolution_u = 6; return o
LINE = material("line", "#2140C9", 0.42, Emission_Color=(*rgb("#2747e0"), 1), Emission_Strength=0.55)

def bag(person, leather, w=0.205, h=0.140, d=0.078, arch=0.072):
    """A small structured handbag. Its origin is the top of the handle, where it is held."""
    parts = []; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); 
    for v in bm.verts: k = 0.88 if v.co.z > 0 else 1.0; v.co = Vector((v.co.x * w * k, v.co.y * d * (0.72 if v.co.z > 0 else 1), v.co.z * h - arch - h / 2))
    bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=5, use_grid_fill=True); me = bpy.data.meshes.new("bag"); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new("bag", me); s.collection.objects.link(o); me.materials.append(leather); q = o.modifiers.new("b", "SMOOTH"); q.factor = 0.5; q.iterations = 6; q = o.modifiers.new("s", "SUBSURF"); q.levels = 0; q.render_levels = 2; parts.append(o)
    def tube(pts, r, mat): c = cord(pts, mat, r); parts.append(c)
    for y in (-0.016, 0.016): tube([(-0.062, y, -arch - 0.010), (-0.058, y, -arch * 0.45), (-0.034, y * 0.8, -0.006), (0, y * 0.7, 0.0), (0.034, y * 0.8, -0.006), (0.058, y, -arch * 0.45), (0.062, y, -arch - 0.010)], 0.0046, leather)
    f = box((0, -d * 0.44, -arch - h * 0.30), (w * 0.80, 0.007, h * 0.52), leather, 0.003); parts.append(f); f.rotation_euler = (math.radians(-5), 0, 0); k = box((0, -d * 0.53, -arch - h * 0.55), (0.026, 0.008, 0.018), GOLD, 0.002); parts.append(k)
    for x in (-0.062, 0.062): r = box((x, 0, -arch - 0.006), (0.012, 0.040, 0.008), GOLD, 0.002); parts.append(r)
    hold = bpy.data.objects.new("hold", None); s.collection.objects.link(hold); hold.parent = person.root
    for x in parts: x.parent = hold
    return hold
def swing(track, length=0.17, fps=24, damp=1.6):
    """A bag on a moving hand: a pendulum run round the loop until it repeats itself."""
    n = len(track); x = track[0][:2].copy(); v = np.zeros(2); out = np.zeros((n, 2)); h = 1 / fps / 6
    for lap in range(4):
        for i in range(n):
            a, b = track[i][:2], track[(i + 1) % n][:2]
            for j in range(6): q = a + (b - a) * j / 6; acc = -(9.8 / length) * (x - q) - damp * (v - (b - a) * fps); v = v + acc * h; x = x + v * h
            out[i] = x - b
    return np.roll(out, 1, 0) / length

s.cycles.samples = SPP; s.cycles.use_denoising = True; s.cycles.denoiser = "OPTIX"; s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = 0.03; s.cycles.max_bounces = 6; s.cycles.transparent_max_bounces = 4; use_gpu(); s.render.use_persistent_data = True
s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"; s.render.resolution_percentage = PCT; s.render.engine = "CYCLES"; s.render.image_settings.file_format = "PNG"

def direct(stage, frames):
    """Runs everyone's performance over the whole loop, so that bags can swing and glances can find each other."""
    heads = {n: np.array(p.root.location) + [0, 0, 1.56 * p.cfg["tall"]] for n, p in stage.items()}; heads["camera"] = np.array(s.camera.location); takes = {}
    for n, p in stage.items():
        bpy.context.view_layer.update(); inv = np.linalg.inv(np.array(p.root.matrix_world)); see = {}
        for k, h in heads.items():
            if k != n: d = (inv @ np.append(h, 1))[:3] - [0, -0.03, 1.60]; see[k] = np.array([np.degrees(np.arctan2(d[0], -d[1])), np.degrees(np.arctan2(d[2], np.hypot(d[0], d[1])))])
        b = Body(STOCK.rig); takes[n] = []
        for f in range(LOOP): e, h, sm, bl = ACTS[n](b, f / LOOP, see); takes[n].append(dict(G=b.G.copy(), gaze=(np.clip(e[0] - h[0], -24, 24), np.clip(e[1] - h[1], -14, 14)), smile=float(sm), close=0.10 + 0.90 * float(bl), bag=getattr(b, "bag", None)))
    return takes
def hold_point(take, n):
    r = STOCK.rig; G = take["G"]
    if n == "maya": P = r.palm["R"]; H = G[IX["hand.R"]][:3, :3]; return r.at(G, "middle1.R") + H @ (np.array(P[0]) * 0.026 + np.array(P[2]) * 0.004) + [0, 0, 0.004]
    if n == "aisyah": return take["bag"] + [0, 0, 0.002]
    return r.at(G, "fore.L") * 0.62 + r.at(G, "hand.L") * 0.38 + [0, 0, 0.036]

def held(n, b, q, w):
    """Hangs a bag from its hand, leaning with its swing. Returns the space it takes up beside the skirt."""
    side = {"maya": 90, "aisyah": 0, "hannah": 8}[n]; tip = rot(Y, -np.degrees(np.arctan(w[0]))) @ rot(X, np.degrees(np.arctan(w[1]))); b.location = q; b.rotation_euler = Matrix(tip @ rot(Z, side)).to_euler(); down = tip @ np.array([0, 0, -1.0]); wide = tip @ rot(Z, side) @ np.array([0.075, 0, 0]); mid = q + down * 0.145
    return [(mid - wide, mid + wide, 0.062), (mid - wide + down * 0.05, mid + wide + down * 0.05, 0.062)] if n != "hannah" else []
SEED = {"maya": 0.0, "aisyah": 1.1, "priya": 2.3, "hannah": 3.4}
def still(who, p, phase, bagcolour=None, look=None, smile=0.7, force=0.5, act=None):
    """One frame of somebody's performance, looking into the lens."""
    see = {k: np.array(look or (0, 0)) for k in ("maya", "aisyah", "priya", "hannah", "camera")}; b = Body(STOCK.rig); e, h, _, _ = ACTS[who](b, phase, see) if act is None else ((lambda l: (np.array(l[:2]), np.array(l[:2]), 0, 0))(act(b, phase))); near = []
    if act is not None: L = look or (0, 0); b.look(L[0], L[1], 2)
    if bagcolour: t = dict(G=b.G, bag=getattr(b, "bag", None)); near = held(who, bag(p, LEATHER[bagcolour]), hold_point(t, who), (0.0, 0.0))
    p.pose(b.G, phase, 0.10, (0, 0), smile, force, SEED[who], near)

if SHOT in ("wide", "tall", "act"):
    WALL, STONE = plaster("wall", "#8d968a"), plaster("stone", "#b9b6aa", 0.55, 3.4, 0.05); BROAD = SHOT != "tall"
    box((0, 2.35, 2.5), (16, 0.3, 6), WALL); box((0, 0, -0.2), (16, 9, 0.4), STONE); box((2.3 if BROAD else 0.9, 1.25, 0.09), (6.4, 2.0, 0.18), STONE); box((3.0 if BROAD else 2.1, 1.65, 0.27), (4.2, 1.2, 0.18), STONE)
    PLACE = {"maya": ((0.12, 0.05, 0.0), 12), "aisyah": ((0.84, -0.30, 0.0), -2), "priya": ((1.50, 0.86, 0.18), -8), "hannah": ((2.14, 0.10, 0.0), -16)} if BROAD else {"maya": ((-0.57, 0.10, 0.0), 12), "aisyah": ((0.06, -0.42, 0.0), 0), "priya": ((-0.22, 1.35, 0.18), 6), "hannah": ((0.66, 0.16, 0.0), -14)}
    COVER = {"maya": (0.34, 0.68, 0.42), "aisyah": (0.985, 1.0, 0.72), "priya": (0.985, 0.68, 0.42), "hannah": (0.34, 0.68, 0.42)}; LINES = {"maya": 0.51, "aisyah": 0.985, "priya": 0.60, "hannah": 0.60}
    # Her line is at the ankle, so the wind never lifts or blows her hem past it.
    CALM = {"aisyah": 0.36}; stage = {n: dressed(n, at=a, yaw=y, cover=COVER[n]) for n, (a, y) in PLACE.items()}; bags = {"maya": bag(stage["maya"], LEATHER["cream"]), "aisyah": bag(stage["aisyah"], LEATHER["forest"], 0.215, 0.135, 0.070), "hannah": bag(stage["hannah"], LEATHER["tan"], 0.23, 0.16, 0.09, 0.085)}
    pts = [(-6, -1.0, 0.012), (-4.0, -1.45, 0.012), (-2.6, -1.0, 0.012), (-1.7, -1.35, 0.012), (-0.95, -1.15, 0.012), (-0.56, -0.62, 0.10)] if BROAD else [(-6, -1.4, 0.012), (-3.0, -1.9, 0.012), (-1.6, -1.5, 0.012), (-1.15, -0.7, 0.12)]
    for n in ("maya", "aisyah", "priya", "hannah") if BROAD else ("maya", "aisyah", "hannah"):
        at = PLACE[n][0]; h = at[2] + (0.92 - LINES[n] * 0.83) * CAST[n]["tall"]; r = 0.345
        for a in np.linspace(-0.62, 1.62, 19): pts.append((at[0] - math.cos(a * math.pi) * r, at[1] - math.sin(a * math.pi) * r * 0.92, h + 0.012 * math.sin(a * 5)))
        q = pts[-1]; pts.append((q[0] + 0.16, q[1] - 0.22, h - 0.015))
    pts += [(3.3, -0.3, 0.52), (4.6, 0.1, 0.66), (7, 0.4, 0.8)]; rope = cord(pts, LINE).data.splines[0]
    world((0.62, 0.70, 0.74), 0.34); light("SUN", (-3.5, -3.2, 4.4), (1.0, 0.6, 0.4), 3.3, math.radians(2.4), (1.0, 0.88, 0.74)); light("AREA", (3.6, -3.4, 3.2), (0.8, 0.2, 1.0), 60, 2.4, (0.80, 0.88, 1.0)); light("AREA", (-2.8, 1.7, 2.8), (0.8, 0.2, 1.2), 60, 0.8, (1, 0.93, 0.85), 2.2)
    # A soft panel beside the camera, so faces and eyes always catch light.
    light("AREA", (0.6, -5.2, 2.2), (1.0, 0, 1.4), 46, 1.6, (1, 0.95, 0.9))
    dark = material("dark", "#000000", 1); d = (Vector((1.0, 0.6, 0.4)) - Vector((-3.5, -3.2, 4.4))).normalized(); c0 = Vector((0.6, 1.0, 1.3)) - d * 5.2; sx = d.cross(Vector((0, 0, 1))).normalized(); sy = sx.cross(d).normalized()
    def slab(u, v, w, h):
        bpy.ops.mesh.primitive_plane_add(size=1); o = bpy.context.object; o.matrix_world = Matrix.Translation(c0 + sx * u + sy * v) @ Matrix((sx, sy, -d)).transposed().to_4x4() @ Matrix.Diagonal((w, h, 1, 1)); o.data.materials.append(dark); o.visible_camera = False
    slab(-4.6, 0, 4.6, 9); slab(5.3, 0, 3.6, 9); slab(0, 4.35, 12, 4.4); slab(0, -4.7, 12, 4.4); slab(-1.55, 0, 0.10, 9); slab(0, 1.30, 12, 0.10)
    if BROAD: s.render.resolution_x, s.render.resolution_y = 1600, 900; lens((0.30, -6.6, 1.10), (0.38, 0.2, 0.90), 50, 6.4, 2.8)
    else: s.render.resolution_x, s.render.resolution_y = 720, 1280; lens((0.05, -6.6, 1.15), (0.04, 0.1, 0.52), 72, 6.4, 2.8)
    s.view_settings.exposure = 0.06; bpy.context.view_layer.update(); takes = direct(stage, LOOP); holds = {n: [hold_point(t, n) for t in takes[n]] for n in bags}; sways = {n: swing(h) for n, h in holds.items()}
    view = s.camera; home = view.location.copy(); t0 = time.time()
    for f in range(F0, F1 + 1):
        # Frames that are already there are kept, so several of these can share the work.
        if os.path.exists(os.path.join(OUT, f"{f:04d}.png")): continue
        i = f % LOOP
        for n, p in stage.items():
            t = takes[n][i]; near = held(n, bags[n], holds[n][i], sways[n][i]) if n in bags else []
            p.pose(t["G"], i / LOOP, t["close"], t["gaze"], t["smile"], CALM.get(n, 0.8), SEED[n], near)
        turn = 2 * math.pi * f / LOOP; view.location = home + Vector((0.07 * math.sin(turn), 0, 0.02 * math.sin(turn * 2)))
        for j, (q, v) in enumerate(zip(rope.points, pts)): q.co = (v[0], v[1], v[2] + min(1, v[2] * 4) * 0.011 * math.sin(turn * 3 + j * 0.35), 1)
        s.render.filepath = os.path.join(OUT, f"{f:04d}.png"); bpy.ops.render.render(write_still=True)
    print("OK", SHOT, F0, F1, round(time.time() - t0, 1))

elif SHOT == "cast":
    LOOKS = [("sena-midi", "maya", "aline", AUB, (0.34, 0.68, 0.42), 6, 0.52, "cream", "#8d968a"), ("sena-sleeve", "priya", "aline", AUB, (0.985, 0.68, 0.42), -10, 0.68, None, "#8d968a"), ("sena-long", "aisyah", "aline", AUB, (0.985, 1.0, 0.72), 6, 0.06, "forest", "#8d968a"),
             ("livia-slip", "hannah", "column", PET, (0, 0.8, 0.3), -8, 0.46, "tan", "#a9aba2"), ("livia-column", "priya", "column", PET, (0.74, 0.98, 0.58), 10, 0.97, None, "#a9aba2"), ("marga-wrap", "maya", "wrap", SAF, (0.52, 0.52, 0.22), -8, 0.60, "cream", "#a59c8c"), ("marga-long", "aisyah", "wrap", SAF, (0.985, 0.97, 0.36), 10, 0.64, "forest", "#a59c8c"), ("nila-jacket", "hannah", "column", PET, (0, 0.8, 0.3), 8, 0.52, None, "#a9aba2")]
    world((0.62, 0.70, 0.74), 0.36); light("SUN", (-3.2, -3.0, 4.0), (0.2, 0.4, 0.5), 3.0, math.radians(2.6), (1.0, 0.89, 0.76)); light("AREA", (2.8, -2.6, 2.6), (0, 0, 1.0), 40, 2.0, (0.82, 0.89, 1.0)); light("AREA", (1.9, 1.0, 2.6), (0, 0, 1.3), 26, 0.5, (1, 0.95, 0.88), 1.8); light("AREA", (0.4, -4.6, 1.9), (0, 0, 1.4), 20, 1.2, (1, 0.96, 0.92))
    base = set(bpy.data.objects); s.render.resolution_x, s.render.resolution_y = 960, 1280; base.add(lens((0.0, -6.2, 1.12), (0.0, 0, 0.93), 90, 6.2, 5.0))
    for name, who, cutk, fab, cover, yaw, phase, colour, tone in LOOKS[F0:F1 + 1]:
        for o in [o for o in bpy.data.objects if o not in base and o.name not in {p.name for p in STOCK.piece.values()} and o not in (STOCK.raw, STOCK.eyo)]: bpy.data.objects.remove(o)
        W, G = plaster("w" + name, tone, scale=1.6), plaster("g" + name, "#b9b6aa", 0.55, 3.4, 0.05); box((0, 1.5, 2.5), (9, 0.3, 6), W); box((0, 0, -0.2), (9, 6, 0.4), G); box((0.0, 0.05, 0.05), (1.5, 1.1, 0.10), G); box((1.62, 0.95, 1.6), (0.5, 0.9, 3.4), W)
        p = dressed(who, fab, at=(0, 0, 0.10), yaw=yaw, cover=cover, silhouette=cutk, jacket=name == "nila-jacket", vee=cutk == "wrap", strap=cover[0] == 0); still(who, p, phase, colour, (-yaw, 0), 0.8, 0.30 if cover[1] > 0.9 else 0.35 if cutk == "column" else 0.6, FITS["hannah"] if name == "nila-jacket" else None); s.render.filepath = os.path.join(OUT, name + ".png"); bpy.ops.render.render(write_still=True); print("OK", name)
elif SHOT == "faces":
    SAGE = cloth("sage", "#8d998f", 0.8, 0.4); world((0.62, 0.70, 0.74), 0.38); light("SUN", (-3.0, -3.0, 4.0), (0.2, 0.4, 0.9), 2.4, math.radians(3), (1.0, 0.90, 0.78)); light("AREA", (2.4, -2.2, 2.3), (0, 0, 1.5), 30, 1.6, (0.82, 0.89, 1.0)); light("AREA", (0.3, -4.0, 2.0), (0, 0, 1.55), 18, 1.0, (1, 0.96, 0.92)); box((0, 1.5, 2.0), (9, 0.3, 6), plaster("w", "#a3aba0", scale=1.6)); lens((0.0, -5.0, 1.58), (0.0, 0, 1.52), 225, 5.0, 5.6); s.render.resolution_x, s.render.resolution_y = 640, 800; base = set(bpy.data.objects)
    for name, yaw in (("maya", 10), ("aisyah", -8), ("priya", 8), ("hannah", -10)):
        for o in [o for o in bpy.data.objects if o not in base]: bpy.data.objects.remove(o)
        p = dressed(name, SAGE, yaw=yaw, cover=(0.985, 1, 0.62) if name == "aisyah" else (0.34, 0.86, 0.5), silhouette="column"); still(name, p, 0.0, None, (-yaw, 0), 1.0, 0.2, FITS[name]); s.render.filepath = os.path.join(OUT, name + ".png"); bpy.ops.render.render(write_still=True); print("OK", name)
elif SHOT == "curtain":
    N = 48; W, G = plaster("wall", "#7f877c"), plaster("stone", "#b0ada1", 0.55, 3.4, 0.05); LINEN = cloth("linen", "#a9b3a4", 0.9, 0.5, 420, 0.16); BRASS = material("brass", "#8a7a5c", 0.3, Metallic=1.0)
    box((0, 1.7, 2.5), (14, 0.3, 6), W); box((0, 0, -0.2), (14, 8, 0.4), G); box((-1.42, 0.7, 1.6), (0.16, 2.0, 3.6), W); box((1.42, 0.7, 1.6), (0.16, 2.0, 3.6), W)
    p = dressed("hannah", at=(0.10, 0.55, 0), yaw=-6, cover=(0.34, 0.68, 0.42))
    bpy.ops.mesh.primitive_cylinder_add(radius=0.011, depth=2.72, location=(0, -0.22, 2.02), rotation=(0, math.radians(90), 0)); bpy.context.object.data.materials.append(BRASS)
    nx, ny = 420, 46; me = bpy.data.meshes.new("curtain"); F = [(j * (nx + 1) + i, (j + 1) * (nx + 1) + i, (j + 1) * (nx + 1) + i + 1, j * (nx + 1) + i + 1) for j in range(ny) for i in range(nx)]; me.from_pydata([(0, 0, 0)] * ((nx + 1) * (ny + 1)), [], F); c = bpy.data.objects.new("curtain", me); s.collection.objects.link(c); me.materials.append(LINEN); me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); c.modifiers.new("t", "SOLIDIFY").thickness = 0.002
    u = np.tile(np.linspace(0, 1, nx + 1), ny + 1); d = np.repeat(np.linspace(0, 1, ny + 1), nx + 1)
    world((0.62, 0.70, 0.74), 0.30); light("SUN", (-2.6, -3.6, 4.0), (0.2, 0.4, 0.5), 3.0, math.radians(2.0), (1.0, 0.86, 0.70)); light("AREA", (2.8, -2.8, 2.8), (0, 0, 1.0), 46, 2.0, (0.82, 0.89, 1.0)); light("AREA", (0, 1.3, 2.5), (0, 0.5, 1.0), 26, 1.2, (1, 0.93, 0.84))
    s.render.resolution_x, s.render.resolution_y = 1440, 900; lens((0, -6.4, 1.15), (0, 0, 1.01), 60, 6.2, 3.5)
    light("AREA", (0.4, -4.6, 1.9), (0, 0.5, 1.4), 16, 1.2, (1, 0.96, 0.92)); see = {k: np.array([6.0, 0.0]) for k in ("maya", "aisyah", "priya", "hannah", "camera")}; b = Body(STOCK.rig)
    for f in range(F0, min(F1, N - 1) + 1):
        # While the curtain closes she shifts her weight, looks up and smiles.
        FITS["hannah"](b, 0.52 + 0.16 * f / (N - 1)); b.look(6, -8 + 10 * ease(f / 22), 3); p.pose(b.G, f / N * 0.3, 0.10 + 0.9 * pulse(f / N, 0.10, wide=0.045), (0, 0), 0.4 + 0.7 * float(ease(f / 24)), 0.3, 3.4)
        k = f / (N - 1); e = k * k * (3 - 2 * k); lag = np.clip(d, 0, 1) ** 1.5 * 0.10 * math.sin(math.pi * min(1, k * 1.02)); span = 0.34 + 2.34 * np.clip(e - lag * 0.5, 0, 1); x = -1.32 + u * span
        tight = 1 - (span - 0.34) / 2.34; folds = 24; ph = u * folds * 2 * np.pi + np.sin(u * 17) * 1.5 + np.sin(u * 41) * 0.5 + np.sin(d * 2.3 + u * 9) * 0.5; amp = (0.030 + 0.034 * tight) * (0.75 + 0.45 * d)
        y = -0.22 + np.sin(ph) * amp + 0.012 * np.sin(u * 5 + d * 3 + k * 5) * d - 0.05 * math.sin(math.pi * k) * d ** 2; x = x + np.cos(ph * 1.0) * 0.010 * tight + 0.012 * np.sin(d * 3 + k * 4) * d
        me.vertices.foreach_set("co", np.column_stack([x, y, 2.0 - d * 1.90 + 0.004 * np.sin(ph) * d]).astype(np.float32).ravel()); me.update()
        s.render.filepath = os.path.join(OUT, f"{f:04d}.png"); bpy.ops.render.render(write_still=True)
    print("OK curtain", F0, F1)
