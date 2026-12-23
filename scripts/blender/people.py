"""One dressed person whose body, face, clothes and hair all follow the same skeleton."""
import math
from mathutils.kdtree import KDTree
from kit import *
from rig import *
from perform import settled
import face as fc

R0 = json.load(open(os.path.join(STUDIO, "pose.json")))["rest"]; WAIST = R0["waist"][2] + 0.005
CAST = {
    "maya": dict(hair="hair_curls", tint="#1b1210", girth=1.05, tall=1.0, skin="#7A4A32"), "aisyah": dict(hair="scarf", tint="#B9A2B0", girth=1.0, tall=0.985, skin="#C6936F"),
    "priya": dict(hair="hair_long", tint="#17100e", girth=0.97, tall=0.97, skin="#A86F4B"), "hannah": dict(hair="hair_bob", tint="#6f3f24", girth=1.09, tall=1.01, skin="#D6A482"),
}
def rgb(h): h = h.lstrip("#"); return [(lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)]
def tree_of(c): k = KDTree(len(c)); [k.insert(Vector(v), i) for i, v in enumerate(c)]; k.balance(); return k
def neck_edge(r, n, vee):
    """The same neckline the website cuts, in the body's own upright space."""
    yn = 1.305 + 0.195 * n; ax = np.abs(r[:, 0]); rise = ax / 0.088 * (1.475 - yn) if vee else (ax / 0.094) ** 2.6 * 0.16; hi = np.clip((n - 0.6) / 0.12, 0, 1)
    front = np.minimum(yn + rise, 1.475) * (1 - hi) + yn * hi; back = 1.455 * (1 - hi) + max(1.462, yn) * hi; k = np.clip((r[:, 1] + 0.012) / 0.057, 0, 1); return front * (1 - k) + back * k

SH, EL, WR = (np.array(R0[k]) for k in ("armhole", "elbow", "wrist"))
def along(c):
    """How far down the arm a rest point is: 0 at the shoulder, 1 at the wrist."""
    p = np.column_stack([np.abs(c[:, 0]), c[:, 1], c[:, 2]]); A = SH + [0.018, -0.004, 0.035]; u, l = np.linalg.norm(EL - A), np.linalg.norm(WR - EL); k = u / (u + l); h1 = ((p - A) @ (EL - A)) / u ** 2; h2 = ((p - EL) @ (WR - EL)) / l ** 2
    d1 = np.linalg.norm(p - (A + np.clip(h1, 0, 1)[:, None] * (EL - A)), axis=1); d2 = np.linalg.norm(p - (EL + np.clip(h2, 0, 1)[:, None] * (WR - EL)), axis=1); return np.where(d1 < d2, np.clip(h1, -1, 1) * k, k + np.clip(h2, 0, 1.9) * (1 - k))
def strands(path, r, count, seed, frizz=0.0010, clump=0.55):
    """Turns each guide into a lock of single hairs that spread at the root and gather towards the tip."""
    g = np.random.default_rng(seed); n, m, _ = path.shape; out = np.repeat(path, count, 0); R = np.repeat(r, count)[:, None]; t = np.linspace(0, 1, m)[None]; a, q = g.uniform(0, 2 * np.pi, (n * count, 1)), np.sqrt(g.random((n * count, 1))); tan = np.gradient(out, axis=1); tan /= np.linalg.norm(tan, axis=2)[..., None] + 1e-9
    ref = np.array([0.31, 0.22, 0.92]); u = np.cross(tan, ref); u /= np.linalg.norm(u, axis=2)[..., None] + 1e-9; v = np.cross(tan, u); w = R * q * 1.25 * (1 - clump * t ** 1.5); turn = a + 0.8 * t; out = out + (u * np.cos(turn)[..., None] + v * np.sin(turn)[..., None]) * w[..., None]
    f = g.normal(0, frizz, (n * count, 5, 3)); k = t[0] * 4; i = np.clip(k.astype(int), 0, 3); h = (k - i)[None, :, None]; out += (f[:, i] * (1 - h) + f[:, i + 1] * h) * np.clip(t * 3, 0, 1)[..., None]; cut = g.uniform(0.90, 1.0, (n * count, 1)); s2 = t * cut; j = np.clip((s2 * (m - 1)).astype(int), 0, m - 2); z = (s2 * (m - 1) - j)[..., None]; row = np.arange(n * count)[:, None]; return out[row, j] * (1 - z) + out[row, j + 1] * z

class Stock:
    """Everything loaded once and shared."""
    def __init__(s):
        with bpy.data.libraries.load(os.path.join(STUDIO, "raw.blend")) as (a, b): b.objects = ["body", "eyes"]
        s.raw, s.eyo = b.objects; s.base = coords(s.raw).copy(); s.eyes = coords(s.eyo).copy(); s.tree = BVHTree.FromPolygons([Vector(v) for v in s.base], [tuple(p.vertices) for p in s.raw.data.polygons]); s.rig = Rig(); R, mv = settled(); s.G0 = s.rig.solve(R, mv); s.G0i = np.linalg.inv(s.G0)
        s.rest = lengthen(s.base); s.settled = s.rig.skin(s.G0, s.rest); s.kd, s.kr = tree_of(s.settled), tree_of(s.rest); s.W = np.zeros((len(s.rest), len(NAMES))); np.put_along_axis(s.W, s.rig.ix, s.rig.w, 1); s.armw = s.W[:, [i for i, n in enumerate(NAMES) if n[:-2] not in ("pelvi", "spi", "che", "ne", "he", "clav", "thigh", "shin", "foot") and "." in n]].sum(1)
        s.t = along(s.rest); s.piece = {}
        for n in ("bodice", "jacket", "aline", "column", "wrap", "scarf", "hair_curls", "hair_long", "hair_bob", "shoes"): s.piece[n] = append(os.path.join(STUDIO, n + ".blend"), [n])[0]; bpy.context.scene.collection.objects.unlink(s.piece[n])
        s.calm(s.piece["bodice"])
    def calm(s, o):
        """Irons the chest and back of the bodice. Creases belong at the sleeves, where they answer to the arms."""
        c = coords(o).copy(); a = read(o, "arm"); e = edges_of(o); k = (1 - np.clip((a - 0.15) / 0.5, 0, 1)) * ~rim_mask(o); m = np.bincount(e.ravel(), minlength=len(c)).astype(float)[:, None]; skin = BVHTree.FromPolygons([Vector(v) for v in s.settled], [tuple(p.vertices) for p in s.raw.data.polygons])
        def drape():
            """Cloth spans the hollows: across the front from side to side, and straight down from the fullest point to the waist."""
            body = k > 0.5; q = c[body]; mid = np.array([np.median(q[:, 0]), (q[:, 1].min() + q[:, 1].max()) / 2]); zs = np.linspace(1.15, 1.375, 34); th = np.linspace(-np.pi, np.pi, 145); u = np.column_stack([np.sin(th), -np.cos(th)]); hull = np.zeros((34, 145))
            for j, z in enumerate(zs):
                p = q[np.abs(q[:, 2] - z) < 0.009][:, :2] - mid; sup = (p @ u.T).max(0); cd = np.cos(th[:, None] - th[None, :]); hull[j] = np.where(cd > 0.05, sup[None, :] / np.maximum(cd, 0.05), 9).min(1)
            for i in range(145):
                r = hull[:, i]; env = r.copy()
                for x in range(34):
                    for y in range(x + 2, 34): n = np.arange(x + 1, y); env[n] = np.maximum(env[n], r[x] + (r[y] - r[x]) * (n - x) / (y - x))
                hull[:, i] = r * 0.25 + env * 0.75
            d = c[:, :2] - mid; rad = np.hypot(d[:, 0], d[:, 1]) + 1e-9; at = (np.arctan2(d[:, 0], -d[:, 1]) + np.pi) / (2 * np.pi) * 144; zz = np.clip((c[:, 2] - zs[0]) / (zs[-1] - zs[0]), 0, 1) * 33; i, j = np.clip(at.astype(int), 0, 143), np.clip(zz.astype(int), 0, 32); f, g = at - i, zz - j
            want = (hull[j, i] * (1 - f) + hull[j, i + 1] * f) * (1 - g) + (hull[j + 1, i] * (1 - f) + hull[j + 1, i + 1] * f) * g; w = k * np.clip((zs[-1] - c[:, 2]) / 0.03, 0, 1); grow = 1 + (np.maximum(want / rad, 1) - 1) * w; c[:, :2] = mid + d * grow[:, None]
        for turn in range(3):
            for _ in range(22): t = np.zeros_like(c); np.add.at(t, e[:, 0], c[e[:, 1]]); np.add.at(t, e[:, 1], c[e[:, 0]]); c += (t / m - c) * (0.6 * k)[:, None]
            for i, v in enumerate(c):
                if k[i] <= 0: continue
                q, n, _, d = skin.find_nearest(Vector(v)); side = (Vector(v) - q).dot(n)
                if side < 0.005 and d < 0.05: c[i] = np.array(q + n * 0.005)
            drape()
        for _ in range(8): t = np.zeros_like(c); np.add.at(t, e[:, 0], c[e[:, 1]]); np.add.at(t, e[:, 1], c[e[:, 0]]); c += (t / m - c) * (0.5 * k)[:, None]
        set_coords(o, c)
    def weights(s, c, edges=None, rounds=6, still=False):
        """Skin weights for a garment, read from the nearest skin and evened out over the cloth."""
        W = s.W[[(s.kr if still else s.kd).find(Vector(v))[1] for v in c]].copy()
        if edges is not None:
            m = np.bincount(edges.ravel(), minlength=len(c)).astype(float)[:, None]; m[m == 0] = 1
            for _ in range(rounds): t = np.zeros_like(W); np.add.at(t, edges[:, 0], W[edges[:, 1]]); np.add.at(t, edges[:, 1], W[edges[:, 0]]); W = 0.5 * W + 0.5 * t / m
        ix = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, ix, 1); return ix, w / w.sum(1)[:, None]

def hang(P, A, legs, hands, phase, force=1.0, seed=0.0, toward=(0.92, -0.40), whirl=0.0):
    """A skirt in motion. It is carried by the waist, hangs straight below it, moves with the air, and slides around legs and hands."""
    c0 = np.array([0, P[:256, 1].mean(), WAIST]); c1 = A[:3, :3] @ c0 + A[:3, 3]; yaw = math.atan2(A[1, 0], A[0, 0]); d = np.maximum(0, WAIST - P[:, 2]); q = P - c0; tied = (P @ A[:3, :3].T) + A[:3, 3]; free = np.column_stack([q[:, 0] * math.cos(yaw) - q[:, 1] * math.sin(yaw), q[:, 0] * math.sin(yaw) + q[:, 1] * math.cos(yaw), q[:, 2]]) + c1; w = np.exp(-(d / 0.20) ** 2)[:, None]; P = tied * w + free * (1 - w)
    f = 2 * np.pi * phase; g = (d / 1.07) ** 1.55; x0, y0 = P[:, 0] - c1[0], P[:, 1] - c1[1]; r = np.hypot(x0, y0) + 1e-6; dx, dy = x0 / r, y0 / r; a = np.arctan2(dy, dx); t = np.array(toward) / np.hypot(*toward); lee = dx * t[0] + dy * t[1]
    gust = 0.56 + 0.30 * np.sin(2 * f - 2.4 * d + seed) + 0.16 * np.sin(3 * f - 3.4 * d + seed * 2.3 + 1.1); roll = 0.030 * np.sin(5 * a - 5 * f + 3.6 * d + seed) + 0.017 * np.sin(9 * a - 8 * f + 6.0 * d + seed * 1.7) + 0.030 * np.maximum(0, lee) * gust
    sx = (t[0] * 0.185 * gust + dx * roll * (1 + 0.5 * lee)) * g * force; sy = (t[1] * 0.185 * gust + dy * roll * (1 + 0.5 * lee)) * g * force
    away = np.minimum(np.hypot(sx, sy), 0.36 * d + 1e-9); x, y = P[:, 0] + sx, P[:, 1] + sy; z = P[:, 2] + d - np.sqrt(np.maximum(0, d * d - away * away))
    for hip, knee, ankle in legs:
        hs = [ankle[2], knee[2], hip[2]]; lx, ly, lr = np.interp(z, hs, [ankle[0], knee[0], hip[0]]), np.interp(z, hs, [ankle[1], knee[1], hip[1]]), np.interp(z, hs, [0.062, 0.080, 0.098]); lr = lr * np.clip((hip[2] + 0.02 - z) / 0.2, 0, 1); ox, oy = x - lx, y - ly; h = np.hypot(ox, oy) + 1e-9
        push = np.where(h < lr * 1.25, lr * (0.8 + 0.25 * (h / (lr * 1.25 + 1e-9)) ** 2), h); push = np.maximum(push, h); x, y = lx + ox / h * push, ly + oy / h * push
    bx, by = x.copy(), y.copy()
    for p0, p1, rad in hands:
        # A hand or a bag at her side presses the cloth in towards her, never through it.
        v = p1 - p0; s = np.clip(((x - p0[0]) * v[0] + (y - p0[1]) * v[1] + (z - p0[2]) * v[2]) / (v @ v + 1e-9), 0, 1); hx, hy, hz = p0[0] + v[0] * s, p0[1] + v[1] * s, p0[2] + v[2] * s; ix, iy = c1[0] - hx, c1[1] - hy; n = np.hypot(ix, iy) + 1e-9; ix, iy = ix / n, iy / n
        u = (x - hx) * ix + (y - hy) * iy; lat = np.hypot((x - hx) * -iy + (y - hy) * ix, z - hz) / (rad * 1.7); need = rad * np.sqrt(np.clip(1 - lat ** 2, 0, 1)) ; near = (lat < 1) & (u < need) & (u > -0.16); x = np.where(near, x + ix * (need - u), x); y = np.where(near, y + iy * (need - u), y)
    if hands:
        # The shove spreads through the cloth around it, so it bends instead of creasing.
        n = 256; mx, my = (x - bx).reshape(-1, n), (y - by).reshape(-1, n); wide = lambda a: (np.roll(a, 1, 1) + np.roll(a, -1, 1) + a) / 3; tall = lambda a: np.vstack([a[:1], (a[:-2] + a[1:-1] + a[2:]) / 3, a[-1:]]); far = np.hypot(mx, my)
        for _ in range(26): mx, my = tall(wide(mx)), tall(wide(my))
        x, y = bx + mx.ravel() * 1.25, by + my.ravel() * 1.25
    return np.column_stack([x, y, z]).astype(np.float32)

class Person:
    def __init__(s, stock, who, mats, at=(0, 0, 0), yaw=0, cover=(0.34, 0.68, 0.42), flip=False, silhouette="aline", jacket=False, vee=False, strap=False, line=0.6):
        s.k, s.who, s.cfg, s.sil, s.flip, s.line = stock, who, CAST[who], silhouette, flip, line; sc = bpy.context.scene; s.root = bpy.data.objects.new(who, None); sc.collection.objects.link(s.root); s.root.location = at; s.root.rotation_euler = (0, 0, math.radians(yaw)); g, tall = s.cfg["girth"], s.cfg["tall"]; s.root.scale = (g * (-1 if flip else 1) * tall, g * tall, tall); s.objs = {}
        arm, leg, neck = cover; K = stock; head, eye, euv, lash, lf = fc.build(who, K.base, K.tree, K.eyes); s.head_base, s.eye_base, s.lash_base = head, eye, lash; s.shut = fc.lids(head, 1.0) - head
        # Skin
        rest = lengthen(head); hem = 0.92 - leg * 0.83; s.hem = hem; edge = neck_edge(K.rest, neck, vee) if not strap else np.full(len(rest), 1.345); hide = (K.armw < 0.25) & (K.rest[:, 2] < 1.27) & (K.settled[:, 2] > min(0.62, hem + 0.16)) | (K.settled[:, 2] < 0.026)
        # Skin that stays under a sleeve is left out, so a raised arm never shows it at the seam.
        if not strap: hide |= ((K.armw > 0.25) & (K.t < (0.985 if jacket else arm) - 0.07) & (K.rest[:, 2] < edge - 0.03)) | ((np.abs(K.rest[:, 0]) > 0.105) & (K.t < min(arm, 0.3) - 0.05) & (K.rest[:, 2] < edge - 0.03))
        under = (K.armw < 0.4) & (K.rest[:, 2] < edge - 0.012)
        me = K.raw.data.copy(); nn = np.empty(len(rest) * 3); K.raw.data.vertices.foreach_get("normal", nn); s.tuck = -0.006 * nn.reshape(-1, 3) * under[:, None]; fc.set_uv(me, fc.front_uv(K.base)); bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); lay = bm.verts.layers.int.new("i")
        for i, v in enumerate(bm.verts): v[lay] = i
        bmesh.ops.delete(bm, geom=[v for v, h in zip(bm.verts, hide) if h], context="VERTS"); s.keep = np.array([v[lay] for v in bm.verts]); bm.to_mesh(me); bm.free(); s.add("skin", me, mats["skin"]); q = s.objs["skin"].modifiers.new("s", "SUBSURF"); q.levels = 0; q.render_levels = 1
        em = K.eyo.data.copy(); fc.set_uv(em, euv); s.add("eyes", em, mats["eye"]); lm = bpy.data.meshes.new("lash"); lm.from_pydata(lash.tolist(), [], lf); s.add("lash", lm, mats["lash"])
        # Bodice
        o = bpy.data.objects.new("bodice", K.piece["bodice"].data.copy()); r, t, a = read(o, "rest"), read(o, "t"), read(o, "arm"); top = neck_edge(r, neck, vee) - r[:, 2] if not strap else np.maximum(1.345 + 0.03 * np.clip((np.abs(r[:, 0]) - 0.03) / 0.06, 0, 1) - r[:, 2], np.minimum(0.0058 - np.abs(np.abs(r[:, 0]) - 0.083), 1.5 - r[:, 2]))
        field = np.where(a > 0.5, (min(arm, 0.985) - t) * 0.5 if not strap else -1.0, np.minimum(top, r[:, 2] - (WAIST - 0.006))); isocut(o, lambda _c, f=field: f); set_coords(o, smooth_rim(coords(o), edges_of(o), rim_mask(o), 16)); s.wear("bodice", o.data, mats["cloth"], 0.0014, rounds=70)
        if jacket: s.wear("jacket", K.piece["jacket"].data.copy(), mats["layer"], 0.003)
        # Skirt
        N, M = K.piece[silhouette]["cols"], K.piece[silhouette]["rows"]; g0 = coords(K.piece[silhouette]).reshape(M, N, 3); rows = min(M, max(8, int(np.searchsorted(-g0[:, :, 2].mean(1), -hem)) + 1)); shut = silhouette != "wrap"; s.drop = g0[:rows].reshape(-1, 3)
        me = bpy.data.meshes.new("skirt"); me.from_pydata(s.drop.tolist(), [], [(j * N + i, (j + 1) * N + i, (j + 1) * N + (i + 1) % N, j * N + (i + 1) % N) for j in range(rows - 1) for i in range(N if shut else N - 1)]); s.add("skirt", me, mats["cloth"]); m = s.objs["skirt"].modifiers; m.new("t", "SOLIDIFY").thickness = 0.0012; q = m.new("s", "SUBSURF"); q.levels = 0; q.render_levels = 1
        s.wear("shoes", K.piece["shoes"].data.copy(), mats["shoe"], bone="foot")
        if s.cfg["hair"] != "scarf": s.grow(mats)
        else: crown = K.piece["scarf"]; s.wear("crown", crown.data.copy(), mats["hair"], 0.0014 if s.cfg["hair"] == "scarf" else 0, bone={"scarf": "scarf", "hair_long": "long"}.get(s.cfg["hair"], "head"), rounds=30)
    def grow(s, mats):
        """Real strands over a dark cap: what a camera sees close up."""
        kind = s.cfg["hair"][5:]; d = np.load(os.path.join(STUDIO, f"strands_{kind}.npz")); p = strands(d["path"], d["r"], {"curls": 16, "long": 64, "bob": 64}[kind], 3, {"curls": 0.0007, "long": 0.0011, "bob": 0.0009}[kind], {"curls": 0.25, "long": 0.5, "bob": 0.35}[kind]); n, m, _ = p.shape; cu = bpy.data.hair_curves.new("hair"); cu.add_curves([m] * n); s.hair = p.reshape(-1, 3); cu.attributes["position"].data.foreach_set("vector", s.hair.astype(np.float32).ravel()); r = cu.attributes.get("radius") or cu.attributes.new("radius", "FLOAT", "POINT"); t = np.tile(np.linspace(0, 1, m), n); r.data.foreach_set("value", ({"curls": 0.00013, "long": 0.000085, "bob": 0.000085}[kind] * (1 - 0.75 * t ** 2)).astype(np.float32)); cu.materials.append(mats["strand"]); o = bpy.data.objects.new("hair", cu); bpy.context.scene.collection.objects.link(o); o.parent = s.root; s.objs["hair"] = o
        z = s.hair[:, 2]; h = np.clip((z - 1.40) / 0.15, 0, 1); s.hairw = 1 - (0 if kind != "long" else 1) * (0.75 - 0.75 * h * h * (3 - 2 * h)); me = bpy.data.meshes.new("cap"); me.from_pydata(d["cap"].tolist(), [], [tuple(f) if f[2] != f[3] else tuple(f[:3]) for f in d["capf"]]); s.wear("cap", me, mats["cap"], bone="head")
    def add(s, name, me, mat):
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); o.parent = s.root; me.materials.clear(); me.materials.append(mat); me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); s.objs[name] = o; return o
    def wear(s, name, me, mat, thick=0, bone=None, rounds=6):
        o = s.add(name, me, mat); c = coords(o).copy(); K = s.k
        if bone == "head": ix, w = np.full((len(c), 1), IX["head"]), np.ones((len(c), 1))
        elif bone == "foot": ix, w = np.where(c[:, 0] > -0.02, IX["foot.L"], IX["foot.R"])[:, None], np.ones((len(c), 1))
        elif bone == "long": h = np.clip((c[:, 2] - 1.40) / 0.15, 0, 1); h = h * h * (3 - 2 * h); ix = np.tile([IX["head"], IX["chest"]], (len(c), 1)); w = np.column_stack([0.25 + 0.75 * h, 0.75 - 0.75 * h])
        elif bone == "scarf":
            # A scarf turns with the head at the top and rests on the chest below; the arms never pull it.
            up = lambda a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((c[:, 2] - a) / (b - a), 0, 1)); h, n = up(1.475, 1.575), up(1.40, 1.50); ix = np.tile([IX["head"], IX["neck"], IX["chest"]], (len(c), 1)); w = np.column_stack([h, n * (1 - h), (1 - n) * (1 - h)])
        # Sleeves and sides are told apart in the open stance, where the arms are well away from the ribs.
        elif "rest" in me.attributes: ix, w = K.weights(read(o, "rest"), edges_of(o), rounds, True)
        else: ix, w = K.weights(c, edges_of(o), rounds)
        s.__dict__.setdefault("worn", {})[name] = (c, ix, w)
        if thick: o.modifiers.new("t", "SOLIDIFY").thickness = thick
    def pose(s, G, phase=0.0, close=0.0, gaze=(0, 0), smile=0.0, force=0.8, seed=0.0, hands=(), extra=None):
        """Puts her in a pose. `gaze` turns the eyes in degrees: to her left, and up."""
        K = s.k; r = K.rig; put = lambda n, c: (s.objs[n].data.vertices.foreach_set("co", np.asarray(c, dtype=np.float32).ravel()), s.objs[n].data.update())
        b = s.head_base if close <= 0.001 else fc.lids(s.head_base, close); b = fc.smile(b, smile) if smile else b; put("skin", r.skin(G, lengthen(b) + s.tuck)[s.keep])
        H = G[IX["head"]]; hm = lambda c: lengthen(c) @ H[:3, :3].T + H[:3, 3]; e = s.eye_base.copy(); side = np.sign(e[:, 0]); turn = rot(Z, gaze[0]) @ rot(X, -gaze[1])
        for q in (-1, 1): k = side == q; at = fc.EYE_AT * [q, 1, 1]; e[k] = (e[k] - at) @ turn.T + at
        put("eyes", hm(e)); l = s.lash_base; put("lash", hm(fc.lids(l, close, rigid=True) if close > 0.001 else l))
        J = G @ K.G0i
        for n, (c, ix, w) in s.worn.items(): put(n, r.skin(J, c, ix, w))
        if "hair" in s.objs:
            a, b2 = J[IX["head"]], J[IX["chest"]]; w = s.hairw[:, None]; q = (s.hair @ a[:3, :3].T + a[:3, 3]) * w + (s.hair @ b2[:3, :3].T + b2[:3, 3]) * (1 - w); cu = s.objs["hair"].data; cu.attributes["position"].data.foreach_set("vector", q.astype(np.float32).ravel()); cu.update_tag()
        A = 0.35 * J[IX["pelvis"]] + 0.65 * J[IX["spine"]]; legs = [(r.at(G, f"thigh.{q}"), r.at(G, f"shin.{q}"), r.at(G, f"foot.{q}")) for q in "LR"]; reach = [(r.at(G, f"hand.{q}"), r.at(G, f"middle2.{q}"), 0.040) for q in "LR"] + [(r.at(G, f"fore.{q}"), r.at(G, f"hand.{q}"), 0.044) for q in "LR"]
        put("skirt", hang(s.drop, A, legs, reach + list(hands), phase, force, seed, (-0.92 if s.flip else 0.92, -0.40)))
