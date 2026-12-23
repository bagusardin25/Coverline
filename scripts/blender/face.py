"""The four faces: shape, eyes, lashes and expression. Works on the base head's own measurements (metres, face towards −y)."""
import json, os
from kit import *

EYE_AT, EYE_R = np.array([0.0329, -0.1216, 1.5344]), 0.0120
FACES = os.path.join(STUDIO, "faces")
sm = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))

# What makes each of them herself, as millimetres or shares of the base face.
LOOKS = {
    "maya": dict(eye=1.13, tilt=0.03, nose=1.12, bridge=-0.8, lips=1.22, jaw=0.965, cheek=1.6, chin=0.4, smile=1.0, lash=1.05),
    "aisyah": dict(eye=1.15, tilt=0.09, nose=0.98, bridge=-1.1, lips=1.04, jaw=0.96, cheek=1.3, chin=-0.4, smile=1.15, lash=1.0),
    "priya": dict(eye=1.18, tilt=0.05, nose=0.86, bridge=1.1, lips=1.06, jaw=0.925, cheek=0.5, chin=1.2, smile=0.9, lash=1.15),
    "hannah": dict(eye=1.14, tilt=0.01, nose=0.84, bridge=-0.3, lips=0.97, jaw=1.0, cheek=2.0, chin=-0.6, smile=1.25, lash=0.95),
}

def front_uv(c):
    """Where each point falls on the painted picture, seen from straight ahead."""
    return np.column_stack([(c[:, 0] + 0.08) / 0.16, (c[:, 2] - 1.42) / 0.16])

def shape(c, k):
    """Gives the base head one person's features. The eyes are moved by the same field, so they always fit."""
    c = c.copy(); mm = 0.001; ax = np.abs(c[:, 0]); side = np.sign(c[:, 0]); front = sm((-c[:, 1] - 0.03) / 0.05)
    g = lambda x, z, rx, rz, b=ax: np.exp(-(((b - x * mm) / (rx * mm)) ** 2 + ((c[:, 2] - z * mm) / (rz * mm)) ** 2)) * front
    move = np.zeros_like(c)
    # Larger eyes, lifted a little at the outer corner.
    for s in (-1, 1):
        e = EYE_AT * [s, 1, 1]; d = c - e; r = np.linalg.norm(d * [1, 0.7, 1], axis=1); w = sm((0.036 - r) / 0.021); grow = (k["eye"] - 1) * w; move += d * grow[:, None] * [1, 0.55, 1.0]; a = k["tilt"] * w; move[:, 2] += d[:, 0] * s * a; move[:, 0] -= d[:, 2] * s * a
    # A finer nose: narrower wings and tip, bridge raised or lowered.
    n = g(0, 1503, 21, 13) + 0.6 * g(0, 1520, 14, 16); move[:, 0] += c[:, 0] * (k["nose"] - 1) * np.minimum(n, 1); move[:, 1] -= k["bridge"] * mm * g(0, 1526, 6, 14)
    # The jaw tapers to the chin; cheeks stay full.
    j = sm((1.500 - c[:, 2]) / 0.05) * sm((c[:, 2] - 1.405) / 0.03) * sm((-c[:, 1] + 0.02) / 0.08); move[:, 0] += c[:, 0] * (k["jaw"] - 1) * j; move[:, 1] -= k["chin"] * mm * g(0, 1437, 16, 11); move[:, 1] -= k["cheek"] * mm * g(38, 1506, 16, 13); move[:, 0] += side * 0.4 * k["cheek"] * mm * g(42, 1506, 14, 12)
    # Lips: more volume, and the corners turned up into the start of a smile.
    l = g(0, 1465.5, 22, 9); move[:, 2] += (c[:, 2] - 1.4662) * (k["lips"] - 1) * l; move[:, 1] -= 1.1 * (k["lips"] - 0.9) * mm * 4 * g(0, 1466, 14, 7) * 0.6
    q = k["smile"]; corner = g(24, 1465, 9, 9); move[:, 2] += q * 2.5 * mm * corner; move[:, 0] += side * q * 1.7 * mm * corner; move[:, 1] += q * 0.9 * mm * corner; move[:, 2] += q * 1.1 * mm * g(36, 1492, 15, 12); move[:, 1] -= q * 0.8 * mm * g(35, 1496, 13, 10); move[:, 2] += q * 0.5 * mm * g(33, 1527.5, 12, 3)
    return c + move

def lids(c, close, rigid=False):
    """Closes the eyes: each lid turns over the eyeball like the real thing. `close` runs 0 to 1. Lashes turn with the lid they grow from."""
    c = c.copy()
    for s in (-1, 1):
        e = EYE_AT * [s, 1, 1]; d = c - e; up = d[:, 2]; mine = c[:, 0] * s > 0
        if rigid: a = close * np.where(up > -0.002, 0.80, -0.10) * mine
        else:
            w = np.exp(-((d[:, 0] / 0.0165) ** 4)) * sm((-d[:, 1] + 0.004) / 0.008)
            top = w * np.where(up > 0, sm((0.0150 - up) / 0.0066) * sm(up / 0.0012), 0.0); low = w * np.where(up < 0, sm((up + 0.0125) / 0.006) * sm(-up / 0.0015), 0.0); a = close * (0.80 * top - 0.12 * low)
        cs, sn = np.cos(a), np.sin(a); y, z = d[:, 1].copy(), d[:, 2].copy(); d[:, 1] = y * cs - z * sn; d[:, 2] = y * sn + z * cs; c = e + d
    return c

def smile(c, much):
    """A little more of the smile she already has."""
    mm = 0.001; ax, side = np.abs(c[:, 0]), np.sign(c[:, 0]); front = sm((-c[:, 1] - 0.03) / 0.05); g = lambda x, z, rx, rz: np.exp(-(((ax - x * mm) / (rx * mm)) ** 2 + ((c[:, 2] - z * mm) / (rz * mm)) ** 2)) * front * much; c = c.copy()
    k, ch = g(25, 1467, 9, 9), g(36, 1493, 15, 12); c[:, 2] += 2.6 * mm * k + 1.6 * mm * ch + 0.7 * mm * g(33, 1528, 12, 3); c[:, 0] += side * (2.2 * mm * k + 0.5 * mm * ch); c[:, 1] += 1.0 * mm * k - 1.3 * mm * ch; return c

UPPER = np.array([(19.6, 1533.6), (22.0, 1535.2), (25.0, 1538.0), (28.8, 1540.2), (33.4, 1541.0), (38.2, 1540.2), (42.2, 1537.9), (44.8, 1535.6), (46.6, 1534.2)]) * 0.001
LOWER = np.array([(21.0, 1531.4), (24.0, 1530.2), (28.0, 1528.9), (33.4, 1528.2), (38.8, 1528.6), (42.8, 1530.4), (45.6, 1532.8)]) * 0.001
def rim(tree, line):
    """The edge of a lid, found by looking straight at the face."""
    out = []
    for i in np.linspace(0, len(line) - 1, 40):
        x, z = np.interp(i, range(len(line)), line[:, 0]), np.interp(i, range(len(line)), line[:, 1]); h = tree.ray_cast(Vector((x, -0.4, z)), Vector((0, 1, 0)))
        out.append((x, h[0].y - 0.0002, z))
    return np.array(out)

def lash_mesh(rim, k, upper=True, count=58, strips=3):
    """Lashes as fine tapering blades. Returns points in the same space as the rim, faces, and each point's root on the rim."""
    rng = np.random.default_rng(4 if upper else 8); s = np.linspace(0, 1, len(rim)); V, F, root = [], [], []
    for i in range(count):
        t = np.clip((i + 0.5) / count + rng.normal(0, 0.006), 0, 1); u = 0.06 + 0.94 * t; p = np.array([np.interp(u, s, rim[:, a]) for a in range(3)]); out = (u - 0.42)
        if upper: L = np.interp(u, [0, 0.25, 0.6, 0.88, 1], [3.6, 6.4, 8.8, 10.0, 7.6]) * 0.001 * k["lash"]; d0 = np.array([out * 0.85, -0.92, -0.10]); d1 = np.array([out * 1.15, -0.42, 1.0])
        else: L = np.interp(u, [0, 0.3, 0.8, 1], [1.2, 2.4, 3.6, 2.8]) * 0.001 * k["lash"]; d0 = np.array([out * 0.8, -0.8, -0.35]); d1 = np.array([out * 1.0, -0.5, -0.8])
        d0 /= np.linalg.norm(d0); d1 /= np.linalg.norm(d1); L *= rng.uniform(0.82, 1.08); w0 = (0.30 if upper else 0.17) * 0.001; b = len(V); d1 = d1 + rng.normal(0, 0.09, 3)
        for j in range(strips + 1):
            v = j / strips; q = p + (d0 * v + (d1 - d0) * v * v * 0.62) * L; wd = w0 * (1 - v) ** 0.8 + 0.00001; V += [q + [-wd, 0, 0], q + [wd, 0, 0]]; root += [p, p]
        for j in range(strips): F.append((b + j * 2, b + j * 2 + 1, b + j * 2 + 3, b + j * 2 + 2))
    return np.array(V), F, np.array(root)

def picture(m, path, uv="front", colour="sRGB"):
    t = m.node_tree; n = t.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(path, check_existing=True); n.image.colorspace_settings.name = colour; n.extension = "EXTEND"; u = t.nodes.new("ShaderNodeUVMap"); u.uv_map = uv; t.links.new(u.outputs["UV"], n.inputs["Vector"]); return n
def skin_material(who, rough=0.55):
    m = bpy.data.materials.new("skin-" + who); m.use_nodes = True; t = m.node_tree; b = t.nodes["Principled BSDF"]; t.links.new(picture(m, os.path.join(FACES, who + ".png")).outputs["Color"], b.inputs["Base Color"])
    sh = picture(m, os.path.join(FACES, who + "_shine.png"), colour="Non-Color"); r = t.nodes.new("ShaderNodeMath"); r.operation = "MULTIPLY_ADD"; r.inputs[1].default_value = -0.30; r.inputs[2].default_value = rough; t.links.new(sh.outputs["Color"], r.inputs[0]); t.links.new(r.outputs[0], b.inputs["Roughness"])
    b.inputs["Subsurface Weight"].default_value = 0.18; b.inputs["Subsurface Scale"].default_value = 0.008; b.inputs["Subsurface Radius"].default_value = (1.0, 0.35, 0.2)
    n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 900; u = t.nodes.new("ShaderNodeBump"); u.inputs["Strength"].default_value = 0.05; u.inputs["Distance"].default_value = 0.0005; t.links.new(n.outputs["Fac"], u.inputs["Height"]); t.links.new(u.outputs["Normal"], b.inputs["Normal"]); return m
def eye_material(who):
    m = bpy.data.materials.new("eye-" + who); m.use_nodes = True; t = m.node_tree; b = t.nodes["Principled BSDF"]; t.links.new(picture(m, os.path.join(FACES, who + "_eye.png")).outputs["Color"], b.inputs["Base Color"]); b.inputs["Roughness"].default_value = 0.25; b.inputs["Coat Weight"].default_value = 1.0; b.inputs["Coat Roughness"].default_value = 0.02; b.inputs["Coat IOR"].default_value = 1.45; return m
def set_uv(me, uv, name="front"):
    """Gives a mesh texture coordinates per point."""
    l = me.uv_layers.get(name) or me.uv_layers.new(name=name); ix = np.empty(len(me.loops), dtype=np.int32); me.loops.foreach_get("vertex_index", ix); l.data.foreach_set("uv", np.asarray(uv, dtype=np.float32)[ix].ravel()); me.uv_layers.active = l

def build(who, base, tree, eyes):
    """Everything above the collar for one person, still in base space: her head, her eyes and her lashes."""
    k = LOOKS[who]; head = shape(base, k); e = eyes.copy(); side = np.sign(e[:, 0]); at = EYE_AT * np.column_stack([side, np.ones(len(e)), np.ones(len(e))]); uv = np.column_stack([(e[:, 0] - at[:, 0]) / EYE_R * 0.5 + 0.5, (e[:, 2] - at[:, 2]) / EYE_R * 0.5 + 0.5]); uv[e[:, 1] > at[:, 1]] = (0.99, 0.5)
    e = at + (e - at) * k["eye"] * 0.985; V, F = [], []
    for line, up in ((UPPER, True), (LOWER, False)):
        r0 = rim(tree, line)
        for s in (1, -1):
            r = r0 * [s, 1, 1]; r = shape(r, k); v, f, _ = lash_mesh(r * [s, 1, 1], k, up); b = len(V); V += list(v * [s, 1, 1]); F += [tuple(b + i for i in q) for q in f]
    return head, e, uv, np.array(V), F
