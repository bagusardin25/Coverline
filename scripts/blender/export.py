"""4. Export: bakes soft contact shading into every part, adds skin weights and movement, and packs it all for the browser.
   blender -b -P export.py   →  public/figure/figure.pack + lib/three/figure-index.json"""
import json, sys, os, gzip
sys.path.insert(0, os.path.dirname(__file__))
from people import *
from perform import *
clear(); s = bpy.context.scene; K = Stock(); SCALE = 8000  # metres to int16
rest, posed, armw, t, tri_all = K.rest, K.settled, K.armw, K.t, [tuple(p.vertices) for p in K.raw.data.polygons]
def solid(name, c, faces): me = bpy.data.meshes.new(name); me.from_pydata(np.asarray(c).tolist(), [], faces); o = bpy.data.objects.new(name, me); s.collection.objects.link(o); me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); return o
body = solid("b", posed, tri_all); P = K.piece
for o in P.values(): s.collection.objects.link(o)

# Where the arms run, so the line rings can hug them.
arms = {}
for n, m in (("L", 1), ("R", -1)):
    k = lambda v: (np.abs(t - v) < 0.022) & (armw > 0.5) & (rest[:, 0] * m > 0); vs = np.linspace(0, 1, 25); rows = np.array([posed[k(v)].mean(0) for v in vs]); rows[1:-1] = (rows[:-2] + 2 * rows[1:-1] + rows[2:]) / 4; d = np.gradient(rows, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; arms[n] = []
    for v, c, q in zip(vs, rows, d): p = posed[k(v)] - c; p -= np.outer(p @ q, q); arms[n].append([*(round(float(x), 4) for x in (c[0], c[2], -c[1], q[0], q[2], -q[1])), round(float(np.linalg.norm(p, axis=1).max()), 4)])
def slab(z, wide): p = posed[(np.abs(posed[:, 2] - z) < 0.006) & (armw < 0.2) & (np.abs(posed[:, 0] + 0.018) < wide)]; return [round(float(x), 4) for x in ((p[:, 0].min() + p[:, 0].max()) / 2, z, -(p[:, 1].min() + p[:, 1].max()) / 2, (p[:, 0].max() - p[:, 0].min()) / 2, (p[:, 1].max() - p[:, 1].min()) / 2)]
neck = [slab(z, 0.2) for z in np.linspace(1.30, 1.505, 12)]

# Four heads, each cut where the jaw meets the neck. Mouth and sockets have no inside on the site.
H0 = K.G0[IX["head"]]; place = lambda c: (lambda q: q @ H0[:3, :3].T + H0[:3, 3])(lengthen(c)); B = K.base; heads = {}
inner = ((B[:, 1] > -0.118) & (np.abs(B[:, 0]) < 0.034) & (B[:, 2] > 1.455) & (B[:, 2] < 1.482) & (B[:, 1] < -0.03)) | ((np.linalg.norm((B - fc.EYE_AT * np.column_stack([np.sign(B[:, 0]), np.ones(len(B)), np.ones(len(B))])), axis=1) < 0.0112))
headk = (B[:, 2] > 1.392) & (np.abs(B[:, 0]) < 0.12) & ~((B[:, 2] < 1.41) & (B[:, 1] > 0.03))
for who in CAST:
    h, e, euv, lash, lf = fc.build(who, B, K.tree, K.eyes); h = fc.smile(fc.lids(h, 0.10), 0.85); w = np.zeros(len(B)); hw, nw = K.W[:, IX["head"]], K.W[:, IX["neck"]]
    J = K.G0; sk = K.rig.skin(J, lengthen(h)); c1 = fc.lids(h, 1.0); d0, d1 = h - fc.EYE_AT * np.column_stack([np.sign(h[:, 0]), np.ones(len(h)), np.ones(len(h))]), c1 - fc.EYE_AT * np.column_stack([np.sign(h[:, 0]), np.ones(len(h)), np.ones(len(h))]); lid = np.arctan2(d0[:, 1] * d1[:, 2] - d0[:, 2] * d1[:, 1], d0[:, 1] * d1[:, 1] + d0[:, 2] * d1[:, 2]) * (np.linalg.norm(c1 - h, axis=1) > 1e-6)
    keep = headk & ~inner; ids = np.where(keep)[0]; back = np.full(len(B), -1); back[ids] = np.arange(len(ids)); o = solid("head_" + who, sk[ids], [tuple(back[list(f)]) for f in tri_all if all(back[v] >= 0 for v in f)])
    # The face keeps its detail; the back of the skull, under hair, gives most of its points away.
    g = o.vertex_groups.new(name="keep"); face_w = np.exp(-((np.abs(B[ids, 0]) / 0.052) ** 4)) * np.exp(-(((B[ids, 2] - 1.505) / 0.052) ** 4)) * (B[ids, 1] < -0.09)
    for i, v in enumerate(face_w): g.add([i], float(1 - 0.92 * v), "REPLACE")
    heads[who] = dict(o=o, ids=ids, lid=lid, uv=fc.front_uv(B), eyes=(place(e), euv, e), lash=lash, lf=lf)

# Contact shading, one part at a time, with only what always touches it nearby.
s.render.engine = "CYCLES"; use_gpu(); s.cycles.samples = 96; s.render.bake.target = "VERTEX_COLORS"; w = bpy.data.worlds.new("w"); s.world = w; w.light_settings.distance = 0.35; bpy.ops.mesh.primitive_plane_add(size=6); floor = bpy.context.object; every = [body, floor, *P.values(), *(h["o"] for h in heads.values())]
def shade(o, near):
    for x in every: x.hide_render = x is not o and x not in near
    a = o.data.color_attributes.new("ao", "FLOAT_COLOR", "POINT"); o.data.color_attributes.active_color = a; o.data.materials.clear(); o.data.materials.append(bpy.data.materials.new("m")); only(o); bpy.ops.object.bake(type="AO"); v = np.empty(len(a.data) * 4, dtype=np.float32); a.data.foreach_get("color", v); return np.clip(v.reshape(-1, 4)[:, 0], 0, 1)
def soften(o, ao, rounds):
    e = edges_of(o); m = np.bincount(e.ravel(), minlength=len(ao)).astype(float); m[m == 0] = 1
    for _ in range(rounds): q = np.zeros_like(ao); np.add.at(q, e[:, 0], ao[e[:, 1]]); np.add.at(q, e[:, 1], ao[e[:, 0]]); ao = ao * 0.5 + 0.5 * q / m
    return ao
AO = {"body": soften(body, shade(body, [floor]), 1), "bodice": soften(P["bodice"], shade(P["bodice"], [P["aline"]]), 2), "jacket": soften(P["jacket"], shade(P["jacket"], [P["bodice"]]), 2), "scarf": soften(P["scarf"], shade(P["scarf"], [body, P["bodice"]]), 2), "shoes": shade(P["shoes"], [floor, body])}
for k in ("aline", "column", "wrap"): AO[k] = shade(P[k], [floor])
for k in ("hair_curls", "hair_long", "hair_bob"): AO[k] = shade(P[k], [body])
for n, h in heads.items(): AO["head_" + n] = soften(h["o"], shade(h["o"], [P[CAST[n]["hair"]]]), 1)
print("OK shaded")

index, chunks, at = {}, [], 0
def put(a):
    global at
    b = a.tobytes(); pad = (4 - len(b) % 4) % 4; chunks.append(b + b"\0" * pad); at += len(b) + pad
def lean(a):
    """Each column on its own, as steps from the value before: neighbours are close, so this packs far smaller."""
    a = np.asarray(a); a = a.reshape(len(a), -1); d = np.diff(a.astype(np.int64), axis=0, prepend=0).T; put(d.astype(np.uint16 if a.dtype == np.int16 else np.uint8))
def flip(v): return np.column_stack([v[:, 0], v[:, 2], -v[:, 1]])
def order_of(c):
    q = np.clip(((c - c.min(0)) / (np.ptp(c, 0) + 1e-9) * 63), 0, 63).astype(int); code = np.zeros(len(c), dtype=np.int64)
    for b in range(6):
        for a in range(3): code |= ((q[:, a] >> b) & 1) << (b * 3 + a)
    return np.argsort(code, kind="stable")
def pack(name, o, ratio, ao, skin, cut=None, uv=None, lid=None, group=None):
    """Thins a part out, then looks its shading, weights and the rest up again from the full version."""
    full = coords(o); fulln = np.empty(len(full) * 3, dtype=np.float32); o.data.vertices.foreach_get("normal", fulln); fulln = fulln.reshape(-1, 3)
    if ratio < 1:
        m = o.modifiers.new("d", "DECIMATE"); m.ratio = ratio
        if group: m.vertex_group = group
        lite = evaluated(o, name + "_l")
    else: lite = o
    c = coords(lite); w = order_of(c); back = np.empty_like(w); back[w] = np.arange(len(w)); c = c[w]; lite.data.calc_loop_triangles(); tri = np.array([[back[v] for v in q.vertices] for q in lite.data.loop_triangles]); tri = tri[np.argsort(tri.min(1), kind="stable")].ravel(); kd = tree_of(full); near = np.array([kd.find(Vector(v))[1] for v in c]); n = len(c)
    if n >= 65536: raise SystemExit(name + " has too many points")
    index[name] = {"at": at, "verts": n, "tris": len(tri) // 3, "cut": cut is not None, "uv": uv is not None, "lid": lid is not None}
    lean(np.round(flip(c) * SCALE).astype(np.int16)); lean(np.round(np.column_stack([flip(fulln[near]), ao[near] * 2 - 1]) * 127).astype(np.int8))
    ix, sw = skin; ix, sw = ix[near], sw[near]; ix4, w4 = np.zeros((n, 4), int), np.zeros((n, 4)); ix4[:, :ix.shape[1]] = ix; w4[:, :ix.shape[1]] = sw; q = np.round(w4 / w4.sum(1)[:, None] * 255).astype(int); q[:, 0] += 255 - q.sum(1)
    # The strongest bones first, in a steady order, so neighbours match and pack small.
    ix4[q == 0] = 0; lean(ix4.astype(np.int8)); lean(q.astype(np.uint8).view(np.int8))
    if cut is not None: a, k, r = (x[near] for x in cut); lean(np.round(np.column_stack([np.clip(a, -1, 1.9), np.clip(k, 0, 1), r[:, 0], r[:, 2], -r[:, 1]]) * SCALE / 2).astype(np.int16))
    if uv is not None: lean(np.round(np.clip(uv[near], -0.5, 1.5) * 16000).astype(np.int16))
    if lid is not None: lean(np.round(lid[near] * 10000).astype(np.int16))
    put(np.diff(tri, prepend=0).astype(np.int32).astype(np.uint16))
top4 = lambda W: (lambda ix: (ix, np.take_along_axis(W, ix, 1)))(np.argsort(-W, 1)[:, :4])

# Skin that no outfit ever shows, and everything above the jaw, is left out of the shared body.
gone = ((armw < 0.25) & (rest[:, 2] < R0["neck"][2] - 0.215) & (posed[:, 2] > 0.60)) | (posed[:, 2] < 0.028) | (B[:, 2] > 1.418); ids = np.where(~gone)[0]; back = np.full(len(B), -1); back[ids] = np.arange(len(ids)); lb = solid("lb", posed[ids], [tuple(back[list(f)]) for f in tri_all if all(back[v] >= 0 for v in f)])
pack("body", lb, 0.40, AO["body"][ids], (K.rig.ix[ids], K.rig.w[ids]), (t[ids], armw[ids], rest[ids]))
for n, h in heads.items():
    i = h["ids"]; pack("head_" + n, h["o"], 0.42, AO["head_" + n], (K.rig.ix[i], K.rig.w[i]), uv=h["uv"][i], lid=h["lid"][i], group="keep")
one = lambda n, k: (np.full((n, 1), IX[k]), np.ones((n, 1)))
for n, h in heads.items():
    c, uv, base = h["eyes"]; f = [tuple(p.vertices) for p in K.eyo.data.polygons]; v = np.array([p for p in f if len(p) >= 3], dtype=object); front = base[:, 1] < fc.EYE_AT[1] + 0.002; o = solid("eye_" + n, c, [p for p in f if all(front[q] for q in p)]); pack("eye_" + n, o, 0.6, np.full(len(c), 1.0), one(len(c), "head"), uv=uv)
    k = fc.LOOKS[n]; V, F, L = [], [], []
    for line, up in ((fc.UPPER, True), (fc.LOWER, False)):
        r0 = fc.rim(K.tree, line)
        for sd in (1, -1):
            r = fc.shape(r0 * [sd, 1, 1], k); vv, ff, _ = fc.lash_mesh(r * [sd, 1, 1], {**k, "lash": k["lash"] * 1.12}, up, 30 if up else 12, 2); b = len(V); V += list(vv * [sd, 1, 1]); F += [tuple(b + q for q in g) for g in ff]; L += [0.80 if up else -0.10] * len(vv)
    o = solid("lash_" + n, place(np.array(V)), F); pack("lash_" + n, o, 1, np.ones(len(V)), one(len(V), "head"), lid=np.array(L))
for k in ("bodice", "jacket"): o = P[k]; r = read(o, "rest"); pack(k, o, 1, AO[k], K.weights(r, edges_of(o), 70 if k == "bodice" else 12, True), (read(o, "t"), read(o, "arm"), r))
c = coords(P["scarf"]); up = lambda a, b: (lambda q: q * q * (3 - 2 * q))(np.clip((c[:, 2] - a) / (b - a), 0, 1)); h, n = up(1.475, 1.575), up(1.40, 1.50); pack("scarf", P["scarf"], 0.3, AO["scarf"], (np.tile([IX["head"], IX["neck"], IX["chest"]], (len(c), 1)), np.column_stack([h, n * (1 - h), (1 - n) * (1 - h)])))
for k in ("hair_curls", "hair_bob"): pack(k, P[k], 0.72, AO[k], one(len(coords(P[k])), "head"))
c = coords(P["hair_long"]); h = np.clip((c[:, 2] - 1.40) / 0.15, 0, 1); h = h * h * (3 - 2 * h); pack("hair_long", P["hair_long"], 0.72, AO["hair_long"], (np.tile([IX["head"], IX["chest"]], (len(c), 1)), np.column_stack([0.25 + 0.75 * h, 0.75 - 0.75 * h])))
c = coords(P["shoes"]); pack("shoes", P["shoes"], 0.6, AO["shoes"], (np.where(c[:, 0] > -0.02, IX["foot.L"], IX["foot.R"])[:, None], np.ones((len(c), 1))))
skirts = {}
for k in ("aline", "column", "wrap"):
    n, mm = P[k]["cols"], P[k]["rows"]; g = coords(P[k]).reshape(mm, n, 3); a = AO[k].reshape(mm, n); rows = 64; v = np.linspace(0, mm - 1, rows); j = np.clip(v.astype(int), 0, mm - 2); f = (v - j)[:, None, None]; q = g[j] * (1 - f) + g[j + 1] * f; b = a[j] * (1 - f[:, :, 0]) + a[j + 1] * f[:, :, 0]; b[0] = b[1]
    skirts[k] = {"at": at, "cols": n, "rows": rows, "open": k == "wrap"}; lean(np.round(flip(q.reshape(-1, 3)) * SCALE).astype(np.int16)); lean(np.round((b.ravel() * 2 - 1) * 127).astype(np.int8))

# Movement: a rotation per bone and frame, with the head left free for the page to steer.
def quat(m):
    q = Matrix(m).to_quaternion(); q = np.array([q.x, q.z, -q.y, q.w]); return q if q[3] >= 0 else -q
FRAMES, FPS = 120, 12; MOVE = [n for n in NAMES if n not in ("neck", "head") and not n[:-3].isalpha() or n in ("pelvis", "spine", "chest") or n[:-2] in ("clav", "upper", "fore", "hand", "thigh", "shin", "foot")]; MOVE = [n for n in NAMES if n in ("pelvis", "spine", "chest") or n[:-2] in ("clav", "upper", "fore", "hand", "thigh", "shin", "foot")]; HAND = [n for n in NAMES if n not in MOVE and n not in ("neck", "head")]; clips = {}
for who, act in FITS.items():
    b = Body(K.rig); Q, M, L = [], [], []
    for f in range(FRAMES): look = act(b, f / FRAMES); Q.append([quat(b.R[n]) for n in MOVE]); M.append([b.mv[0], b.mv[2], -b.mv[1]]); L.append(look)
    fingers = [quat(b.R.get(n, np.eye(3))) for n in HAND]; clips[who] = {"at": at}; lean(np.round(np.array(Q).reshape(FRAMES, -1) * 32000).astype(np.int16)); lean(np.round(np.array(M) * 16000).astype(np.int16)); lean(np.round(np.array(L) * 200).astype(np.int16)); lean(np.round(np.array(fingers) * 32000).astype(np.int16))
C = np.diag([1.0, 1, 1, 1]); C[1:3, 1:3] = [[0, 1], [-1, 0]]
conv = lambda m: C @ m @ np.linalg.inv(C)
r6 = lambda a: [round(float(x), 5) for x in np.asarray(a).ravel()]; eye0 = [r6(flip(place((fc.EYE_AT * [sd, 1, 1])[None]))[0]) for sd in (1, -1)]
index_all = {"scale": SCALE, "waist": round(WAIST, 4), "parts": index, "skirts": skirts, "arms": arms, "neck": neck, "bones": [{"n": n, "p": K.rig.parent[i], "h": r6(flip(K.rig.head[i][None])[0])} for i, n in enumerate(NAMES)], "settled": [r6(conv(np.linalg.inv(g))[:3].T) for g in K.G0], "clips": {"frames": FRAMES, "fps": FPS, "move": [IX[n] for n in MOVE], "hand": [IX[n] for n in HAND], "at": clips}, "tips": {q: IX["middle2." + q] for q in "LR"}, "eyes": eye0, "face": r6(flip((H0[:3, :3] @ X)[None])[0]) + r6(flip((H0[:3, :3] @ Z)[None])[0])}
raw = b"".join(chunks); small = gzip.compress(raw, 9); open(os.path.join(ROOT, "public", "figure", "figure.pack"), "wb").write(small); json.dump(index_all, open(os.path.join(ROOT, "lib", "three", "figure-index.json"), "w"), separators=(",", ":"))
print("OK", {k: (v["verts"], v["tris"]) for k, v in index.items()}, f"{at / 1024:.0f} KB, {len(small) / 1024:.0f} KB packed, index {os.path.getsize(os.path.join(ROOT, 'lib', 'three', 'figure-index.json')) // 1024} KB")
