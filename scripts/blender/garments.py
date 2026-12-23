"""2. Garments: cut around the body, then dropped onto it with Blender's cloth solver while she moves into her pose.
   blender -b -P garments.py -- bodice|jacket|aline|column|wrap"""
import json, sys, os, time
sys.path.insert(0, os.path.dirname(__file__))
from kit import *
KIND = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.open_mainfile(filepath=os.path.join(STUDIO, "body.blend"))
s = bpy.context.scene; s.frame_set(1); bpy.context.view_layer.update()
body, rig = bpy.data.objects["body"], bpy.data.objects["rig"]
R = json.load(open(os.path.join(STUDIO, "pose.json")))["rest"]
WAIST = R["waist"][2] + 0.005; END = 62 if KIND in ("bodice", "jacket") else 96
rest = coords(body).copy()

def drape(o, pin, **k):
    """Follows the skeleton where pinned, falls as cloth everywhere else."""
    if not any(m.type == "ARMATURE" for m in o.modifiers): o.modifiers.new("rig", "ARMATURE").object = rig
    m = o.modifiers.new("cloth", "CLOTH"); c, x = m.settings, m.collision_settings
    c.vertex_group_mass = pin; c.quality = k.get("quality", 7); c.mass = k.get("mass", 0.22); c.air_damping = 1.2
    c.tension_stiffness = c.compression_stiffness = k.get("stretch", 22); c.shear_stiffness = k.get("shear", 9); c.bending_stiffness = k.get("bend", 0.18)
    c.tension_damping = c.compression_damping = 8; c.shear_damping = 6; c.bending_damping = 0.6
    if "grow" in k: c.vertex_group_shrink = "grow"; c.shrink_min = 0; c.shrink_max = -k["grow"]
    x.use_collision = True; x.distance_min = k.get("gap", 0.004); x.collision_quality = k.get("hits", 3)
    x.use_self_collision = k.get("self", False); x.self_distance_min = 0.0025; x.self_friction = 2
    m.point_cache.frame_start, m.point_cache.frame_end = 1, END
    return m

def solid(o, thick=0.004):
    m = o.modifiers.new("hit", "COLLISION"); o.collision.thickness_outer = thick; o.collision.thickness_inner = 0.015; o.collision.cloth_friction = 6; o.collision.damping = 0.4

_limb = {g.index for g in body.vertex_groups if g.name.split(".")[0] in ("upper", "fore", "hand")}
ARMW = np.array([sum(g.weight for g in v.groups if g.group in _limb) for v in body.data.vertices])
from mathutils.kdtree import KDTree
_kd = KDTree(len(rest)); [_kd.insert(Vector(v), i) for i, v in enumerate(rest)]; _kd.balance()
def on_arm(c):
    """How much of a point belongs to the arm, 0 to 1, read from the skeleton weights."""
    return np.array([ARMW[_kd.find(Vector(v))[1]] for v in c])

def tailored(z0, z1):
    """The torso as a dress maker sees it: hollows bridged across the front and from bust to waist."""
    zs = np.linspace(z0, z1, 40); th = np.linspace(-np.pi, np.pi, 145); body_v = rest[(ARMW < 0.3)]; out = np.zeros((40, 145))
    for j, z in enumerate(zs):
        p = body_v[np.abs(body_v[:, 2] - z) < 0.008][:, :2] - [0, CY]; u = np.column_stack([np.sin(th), -np.cos(th)]); sup = (p @ u.T).max(0)
        # Distance along each direction to the hull that the support lines enclose.
        cosd = np.cos(th[:, None] - th[None, :]); out[j] = np.where(cosd > 0.05, sup[None, :] / np.maximum(cosd, 0.05), 9).min(1)
    for i in range(145):
        r = out[:, i]; env = r.copy()
        for a in range(40):
            for b in range(a + 2, 40): k = np.arange(a + 1, b); env[k] = np.maximum(env[k], r[a] + (r[b] - r[a]) * (k - a) / (b - a))
        out[:, i] = r * 0.45 + env * 0.55
    def at(c):
        t = np.arctan2(c[:, 0], -(c[:, 1] - CY)); a = (t + np.pi) / (2 * np.pi) * 144; b = np.clip((c[:, 2] - z0) / (z1 - z0), 0, 1) * 39; i, j = np.clip(a.astype(int), 0, 143), np.clip(b.astype(int), 0, 38); f, g = a - i, b - j
        return (out[j, i] * (1 - f) + out[j, i + 1] * f) * (1 - g) + (out[j + 1, i] * (1 - f) + out[j + 1, i + 1] * f) * g
    return at
_w = rest[(np.abs(rest[:, 2] - WAIST) < 0.01) & (ARMW < 0.3)]; CY = (_w[:, 1].min() + _w[:, 1].max()) / 2

def tree(co, o): return BVHTree.FromPolygons([Vector(v) for v in co], [tuple(p.vertices) for p in o.data.polygons])

def shell(keep, gap, name, rounds=26):
    """A layer of cloth from the body surface: pulled taut like fabric, but never closer than `gap`."""
    o = body.copy(); o.data = body.data.copy(); o.name = name; s.collection.objects.link(o)
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    k = keep(rest); bmesh.ops.delete(bm, geom=[v for v, t in zip(bm.verts, k) if not t], context="VERTS")
    # Drop loose scraps.
    seen, best = set(), []
    for v in bm.verts:
        if v in seen: continue
        part, todo = [], [v]; seen.add(v)
        while todo:
            a = todo.pop(); part.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b not in seen: seen.add(b); todo.append(b)
        if len(part) > len(best): best = part
    keepers = set(best); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keepers], context="VERTS")
    bm.to_mesh(o.data); bm.free()
    hit = tree(rest, body); c = coords(o); edges = np.array([e.vertices[:] for e in o.data.edges]); n = len(c)
    normals = np.array([hit.find_nearest(Vector(v))[1][:] for v in c])
    g = gap(c); c = c + normals * g[:, None]
    count = np.bincount(edges.ravel(), minlength=n).astype(float); edge_v = np.zeros(n, bool)
    faces = np.zeros(len(o.data.edges), int)
    lookup = {tuple(sorted(e.vertices)): i for i, e in enumerate(o.data.edges)}
    for p in o.data.polygons:
        for k2 in p.edge_keys: faces[lookup[tuple(sorted(k2))]] += 1
    edge_v[edges[faces == 1].ravel()] = True
    for r in range(rounds):
        t = np.zeros_like(c); np.add.at(t, edges[:, 0], c[edges[:, 1]]); np.add.at(t, edges[:, 1], c[edges[:, 0]]); t /= count[:, None]
        w = np.where(edge_v, 0.0, 0.62)[:, None]; c = c * (1 - w) + t * w
        if r % 2 == 1 or r == rounds - 1:
            for i, v in enumerate(c):
                p, nn, _, d = hit.find_nearest(Vector(v)); side = (Vector(v) - p).dot(nn)
                if side < g[i]: c[i] = np.array(p + nn * g[i])
    set_coords(o, c); return o, c, edge_v

def group(o, name, w):
    g = o.vertex_groups.new(name=name)
    for i, x in enumerate(w):
        if x > 0.001: g.add([i], float(min(1, x)), "REPLACE")
    return name

SH, EL, WR = np.array(R["armhole"]), np.array(R["elbow"]), np.array(R["wrist"])
def along(c):
    """0 at the shoulder, 1 at the wrist, on the near arm; and how far off the arm's axis."""
    p = c * [1, 1, 1]; p = np.column_stack([np.abs(c[:, 0]), c[:, 1], c[:, 2]]); A = SH + [0.018, -0.004, 0.035]
    u, l = np.linalg.norm(EL - A), np.linalg.norm(WR - EL)
    h1 = ((p - A) @ (EL - A)) / u ** 2; h2 = ((p - EL) @ (WR - EL)) / l ** 2; k = u / (u + l)
    d1 = np.linalg.norm(p - (A + np.clip(h1, 0, 1)[:, None] * (EL - A)), axis=1); d2 = np.linalg.norm(p - (EL + np.clip(h2, 0, 1)[:, None] * (WR - EL)), axis=1)
    return np.where(d1 < d2, np.clip(h1, -1, 1) * k, k + np.clip(h2, 0, 1.6) * (1 - k)), np.minimum(d1, d2)
smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

t0 = time.time()
if KIND in ("bodice", "jacket"):
    is_j = KIND == "jacket"; NECK = R["neck"][2]
    def keep(c):
        t, _ = along(c); arm = ARMW > 0.35
        return np.where(arm, t < 1.09, (c[:, 2] > WAIST - (0.17 if is_j else 0.03)) & (c[:, 2] < NECK + 0.034))
    def gap(c):
        t, _ = along(c); on = smooth(t, 0.1, 0.35) * smooth(on_arm(c), 0.3, 0.7)
        return (0.0165 + 0.003 * on + 0.010 * smooth(c[:, 2], WAIST + 0.05, WAIST - 0.1)) if is_j else 0.0055 + on * (0.0025 + 0.004 * smooth(t, 0.5, 1.0))
    o, c, rim = shell(keep, gap, KIND, 30); aw = on_arm(c)
    fit = tailored(WAIST - 0.16, R["armhole"][2] + 0.005); want = fit(c) + (0.0055 + 0.004 * smooth(c[:, 2], WAIST + 0.06, WAIST) if not is_j else 0.018); r = np.hypot(c[:, 0], c[:, 1] - CY)
    k = (1 - smooth(aw, 0.05, 0.35)) * (1 - smooth(c[:, 2], R["armhole"][2] - 0.01, R["armhole"][2] + 0.05)); g = np.maximum(want / r, 1) * k + 1 - k
    c[:, 0] *= g; c[:, 1] = CY + (c[:, 1] - CY) * g; set_coords(o, c)
    if is_j:
        # Collarless, open down the front, cropped at the waist, straight cuffs.
        def shape(c):
            t, d = along(c); front = np.abs(c[:, 0]) - (0.030 + 0.06 * np.clip(NECK - c[:, 2], 0, 0.6)) + np.where(c[:, 1] < 0.0, 0, 1) - 0.012 * smooth(c[:, 2], WAIST - 0.02, WAIST - 0.1)
            onarm = on_arm(c) > 0.5; top = NECK - 0.052 + 0.045 * smooth(c[:, 1], -0.03, 0.05) + 0.3 * (np.abs(c[:, 0]) > 0.1) - c[:, 2]; hem = c[:, 2] - (WAIST - 0.085)
            k = 0.05; h = np.maximum(k - np.abs(front - top), 0) / k; body_side = np.minimum(front, top) - h * h * k * 0.25
            return np.where(onarm, 0.985 - t, np.minimum(body_side, hem))
        isocut(o, shape); rim = rim_mask(o); c = smooth_rim(coords(o), edges_of(o), rim, 8); set_coords(o, c)
    e = edges_of(o); t, d = along(c); on = smooth(t, 0.14, 0.34) * smooth(on_arm(c), 0.3, 0.7)
    longer = 1 + (0.045 if not is_j else 0.03) * on + 0.004; length = np.linalg.norm(c[e[:, 0]] - c[e[:, 1]], axis=1) * (longer[e[:, 0]] + longer[e[:, 1]]) / 2
    held = np.maximum(smooth(c[:, 2], NECK - 0.03, NECK - 0.005), np.where(is_j, 0.0, smooth(c[:, 2], WAIST + 0.02, WAIST - 0.005))) * (1 - on); pin = 0.004 + 0.9 * held; pin = np.maximum(pin, 0.05 * smooth(t, 0.9, 1.0) * on)
    space = gap(c) - (0.001 if not is_j else 0.0015)
    s.frame_set(45); posed = evaluated(body, "posed"); near = tree(coords(posed), posed); done = evaluated(o, KIND + "_done")
    x = coords(done); rng = np.random.default_rng(3); x += rng.normal(0, 0.0004, x.shape)
    print("READY", KIND, len(x), round(time.time() - t0, 1)); sys.stdout.flush()
    x = settle(x, e, length, pin, near, space, rounds=120, stiff=0.045 if not is_j else 0.10, rim=rim); x = smooth_rim(x, e, rim, 14); set_coords(done, x)
    store(done, "rest", c, "FLOAT_VECTOR"); store(done, "t", t); store(done, "arm", on_arm(c))
else:
    N, M = 256, 96
    # Measure the waist and hips on the torso alone: the arms hang close by.
    limb = {g.index for g in body.vertex_groups if g.name.split(".")[0] in ("upper", "fore", "hand")}
    onarm = np.array([sum(g.weight for g in v.groups if g.group in limb) > 0.4 for v in body.data.vertices])
    hit = BVHTree.FromPolygons([Vector(v) for v in rest], [tuple(p.vertices) for p in body.data.polygons if not onarm[p.vertices[0]]]); FLOOR = 0.075; L = WAIST - FLOOR; W0 = 0.0
    turns = 1.24 if KIND == "wrap" else 1.0; th = (np.arange(N) / (N if turns == 1 else N - 1)) * 2 * np.pi * turns
    if KIND == "wrap": th = th - 2 * np.pi * (turns - 1) / 2 - 0.5
    mid = rest[np.abs(rest[:, 2] - WAIST) < 0.01]; mid = mid[np.abs(mid[:, 0]) < 0.2]; cy = (mid[:, 1].min() + mid[:, 1].max()) / 2
    def body_r(z, a):
        """Distance from the axis to the body at a height, seen from outside, arms ignored."""
        d = Vector((np.sin(a), -np.cos(a), 0)); o0 = Vector((0, cy, z)) + d * 0.235; q = hit.ray_cast(o0, -d, 0.235)
        return (q[0] - Vector((0, cy, z))).length if q[0] else 0.06
    waist = np.array([body_r(WAIST, a) for a in th]); hips = np.array([[body_r(z, a) for a in th] for z in np.linspace(WAIST, WAIST - 0.32, 12)])
    hips = np.maximum.accumulate(hips, axis=0)
    rng = np.random.default_rng(7); wob = sum(np.cos(k * th + rng.uniform(0, 6.28)) * w for k, w in ((7, .5), (9, 1), (11, .8), (13, .45), (16, .3)))
    flare = {"aline": 0.235, "column": 0.062, "wrap": 0.2}[KIND]
    P = np.zeros((M, N, 3))
    for j in range(M):
        dn = L * j / (M - 1); z = WAIST - dn; k = min(11, dn / 0.32 * 11); a = int(k); f = k - a
        base = (hips[a] * (1 - f) + hips[min(11, a + 1)] * f) if dn < 0.32 else hips[11]
        ring = (base if KIND != "column" else base * 0.55 + 0.45 * base.mean()) + 0.006 + flare * max(0, dn - 0.05) * (1 if KIND != "column" else 1 - 0.35 * dn / L)
        ring = ring + wob * (0.0045 if KIND == "column" else 0.0065) * smooth(np.array(dn), 0.03, 0.6)
        if KIND == "wrap": ring = ring + 0.012 * (th - th[0]) / (2 * np.pi) + 0.004
        P[j] = np.column_stack([np.sin(th) * ring, cy - np.cos(th) * ring, np.full(N, z)])
    if KIND == "wrap":
        # The outer edge is cut on a curve, so the front opens a little towards the hem.
        for i in range(N):
            e = (N - 1 - i) / (N * 0.17)
            if e < 1: P[:, i, 2] = WAIST - (WAIST - P[:, i, 2]) * (1 - 0.13 * (1 - e) ** 2)
    v = P.reshape(-1, 3); wrap = KIND != "wrap"; F = []
    for j in range(M - 1):
        for i in range(N if wrap else N - 1): b = (i + 1) % N; F.append((j * N + i, (j + 1) * N + i, (j + 1) * N + b, j * N + b))
    me = bpy.data.meshes.new(KIND); me.from_pydata(v.tolist(), [], F); o = bpy.data.objects.new(KIND, me); s.collection.objects.link(o); o["cols"], o["rows"] = N, M
    pin = np.zeros((M, N)); pin[0] = 1; pin[1] = 0.7; pin[2] = 0.3
    if KIND == "wrap": pin[:4, :] = 1
    # The pinned waist follows the hips.
    for b, w in (("pelvis", 0.35), ("spine", 0.65)): o.vertex_groups.new(name=b).add(range(N * 5), w, "REPLACE")
    group(o, "pin", pin.ravel()); solid(body, 0.004)
    # Hands would drag the skirt along, so only the torso, legs and feet are solid here.
    bm = bmesh.new(); bm.from_mesh(body.data); bm.verts.ensure_lookup_table(); tt, dd = along(rest)
    bmesh.ops.delete(bm, geom=[bv for bv, x in zip(bm.verts, onarm | (rest[:, 2] > WAIST + 0.12)) if x], context="VERTS"); bm.to_mesh(body.data); bm.free()
    drape(o, "pin", stretch=30 if KIND != "column" else 20, shear=8, bend={"aline": 0.35, "column": 1.2, "wrap": 0.12}[KIND], gap=0.003, self=True, quality=5, mass={"aline": 0.3, "column": 0.32, "wrap": 0.22}[KIND])
if KIND in ("aline", "column", "wrap"):
    print("READY", KIND, len(o.data.vertices), round(time.time() - t0, 1)); sys.stdout.flush()
    for f in range(1, END + 1):
        s.frame_set(f)
        if f % 20 == 0: print("FRAME", KIND, f, round(time.time() - t0, 1)); sys.stdout.flush()
    done = evaluated(o, KIND + "_done"); done["cols"], done["rows"] = N, M
    # Iron out solver jitter along the drop of each fold, not across it.
    g = coords(done).reshape(M, N, 3)
    for _ in range(5): g[1:-1] = 0.5 * g[1:-1] + 0.25 * (g[:-2] + g[2:])
    set_coords(done, g.reshape(-1, 3))
for p in done.data.polygons: p.use_smooth = True
c = coords(done); print("DONE", KIND, len(c), c.min(0).round(3), c.max(0).round(3), "finite", np.isfinite(c).all(), round(time.time() - t0, 1))
bpy.data.objects.remove(o); done.modifiers.clear(); done.name = KIND
bpy.data.libraries.write(os.path.join(STUDIO, KIND + ".blend"), {done}, fake_user=True)
