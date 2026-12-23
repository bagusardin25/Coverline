"""Paints the four faces: skin, brows, eyes and lips, each as pictures in the face's own front view.
   Run with any Python that has Pillow and numpy → studio/faces/*.png"""
import os, math, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

# The canvas is a front view of the bare base head, in millimetres: x −80…80, height 1420…1580.
N = 2048; MM = N / 160
OUT = "studio/faces"; os.makedirs(OUT, exist_ok=True)
P = lambda x, z: ((x + 80) * MM, (1580 - z) * MM)
hexa = lambda h: np.array([int(h.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)], float) / 255
yy, xx = np.mgrid[0:N, 0:N]; X = xx / MM - 80; Z = 1580 - yy / MM; AX = np.abs(X)
smooth = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
def spot(cx, cz, rx, rz, turn=0, both=True):
    x = (AX if both else X) - cx; z = Z - cz; c, s = math.cos(turn), math.sin(turn); return np.exp(-(((x * c + z * s) / rx) ** 2 + ((z * c - x * s) / rz) ** 2))
def noise(scale, seed, octaves=3):
    r = np.random.default_rng(seed); out = np.zeros((N, N)); a = 1
    for o in range(octaves):
        n = max(2, int(160 / scale * 2 ** o)); out += a * np.asarray(Image.fromarray((r.random((n, n)) * 255).astype(np.uint8)).resize((N, N), Image.BICUBIC), float) / 255; a *= 0.5
    return (out - out.mean()) / out.std()
def curve(pts, n=160):
    """A smooth line through points (Catmull–Rom)."""
    p = np.array(pts, float); p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); out = []
    for t in np.linspace(0, len(p) - 3 - 1e-6, n):
        i = int(t); f = t - i; a, b, c, d = p[i:i + 4]; out.append(0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3))
    return np.array(out)
def mask(draw, blur=0.0, both=True):
    im = Image.new("L", (N, N), 0); d = ImageDraw.Draw(im); draw(d); a = np.asarray(im, float) / 255
    if both: a = np.maximum(a, a[:, ::-1])
    return np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur * MM)), float) / 255 if blur else a
def lay(img, colour, a): a = np.clip(a, 0, 1)[..., None]; return img * (1 - a) + (hexa(colour) if isinstance(colour, str) else colour) * a

UPPER = [(18.4, 1532.6), (21.6, 1534.4), (24.6, 1537.7), (28.4, 1540.4), (33.4, 1541.4), (38.4, 1540.6), (42.4, 1538.2), (45.0, 1535.2), (47.4, 1533.9)]
LOWER = [(18.4, 1532.6), (22.6, 1531.0), (27.4, 1529.0), (33.4, 1527.9), (39.0, 1528.2), (43.2, 1530.4), (47.4, 1533.9)]
LIP_TOP = [(-24.6, 1465.2), (-20.0, 1468.7), (-13.5, 1473.0), (-7.4, 1476.4), (-3.6, 1475.9), (0, 1474.7), (3.6, 1475.9), (7.4, 1476.4), (13.5, 1473.0), (20.0, 1468.7), (24.6, 1465.2)]
LIP_LOW = [(24.6, 1465.2), (19.8, 1461.2), (13.6, 1457.2), (6.8, 1454.9), (0, 1454.3), (-6.8, 1454.9), (-13.6, 1457.2), (-19.8, 1461.2), (-24.6, 1465.2)]
LIP_MID = [(-24.6, 1465.2), (-20, 1465.8), (-10, 1467.6), (0, 1467.6), (10, 1467.6), (20, 1465.8), (24.6, 1465.2)]

LOOKS = {
    "maya": dict(skin="#7A4A32", warm="#9a4632", light="#a87050", deep="#4a281a", lips="#74302f", gloss=0.55, brow="#1a100c", thick=1.05, shadow="#4a2018", iris=("#4a2a18", "#23120a"), liner=1.0, seed=3),
    "aisyah": dict(skin="#C6936F", warm="#cf7458", light="#e6b891", deep="#8f5a3e", lips="#a4504a", gloss=0.45, brow="#2b1a13", thick=0.95, shadow="#8a5240", iris=("#6a4024", "#2c180d"), liner=1.0, seed=5),
    "priya": dict(skin="#A86F4B", warm="#b2573f", light="#cd9468", deep="#6e4029", lips="#8c3a3a", gloss=0.55, brow="#150e0b", thick=1.15, shadow="#5a2c22", iris=("#56331a", "#21120a"), liner=1.35, seed=7),
    "hannah": dict(skin="#D6A482", warm="#dd7f6c", light="#f3cfb4", deep="#a8735a", lips="#b9645c", gloss=0.5, brow="#6a3f27", thick=0.85, shadow="#a86a54", iris=("#6f9270", "#33483c"), liner=0.8, seed=9, freckles=True),
}

def brow_mask(thick, seed):
    """Single hairs that start upright at the nose and lie down towards the temple."""
    r = np.random.default_rng(seed); low = curve([(11.6, 1548.8), (20, 1550.6), (31, 1552.4), (39.5, 1552.6), (47, 1550.4), (54.0, 1546.4)]); top = curve([(12.6, 1554.2), (20, 1556.5), (31, 1558.1), (39.5, 1556.8), (47, 1553.0), (54.3, 1547.0)])
    top = low + (top - low) * thick; im = Image.new("L", (N, N), 0); d = ImageDraw.Draw(im); tan = np.gradient((low + top) / 2, axis=0); tan /= np.linalg.norm(tan, axis=1)[:, None]
    for _ in range(620):
        t = r.random() ** 0.9; k = int(t * 159); u = r.random(); a = low[k] * (1 - u) + top[k] * u; lie = np.clip(t * 2.6, 0, 1); up = np.array([0.32, 1.0]) if u < 0.6 else np.array([0.7, 0.55]); d0 = up * (1 - lie) + (tan[k] + np.array([0, 0.34 if u < 0.5 else -0.28])) * lie; d0 = d0 / np.linalg.norm(d0)
        L = r.uniform(3.0, 5.4) * (1 - 0.45 * t); m = a + d0 * L * 0.5 + r.normal(0, 0.12, 2); e = a + d0 * L + tan[k] * 0.5 * L * 0.3; lum = int(r.uniform(120, 235) * (0.72 if t < 0.05 else 1))
        d.line([P(*a), P(*m), P(*e)], fill=lum, width=max(1, int(r.uniform(0.16, 0.30) * MM)))
    hair = np.asarray(im.filter(ImageFilter.GaussianBlur(0.05 * MM)), float) / 255
    fill = mask(lambda d: d.polygon([P(*q) for q in np.vstack([low, top[::-1]])], fill=255), 0.9, both=False) * np.interp(AX, [10, 20, 50], [0.18, 0.5, 0.62])
    a = np.clip(hair * 0.95 + fill * 0.6, 0, 1); return np.maximum(a, a[:, ::-1])

def face(name, k):
    img = np.ones((N, N, 3)) * hexa(k["skin"]); n1, n2 = noise(26, k["seed"]), noise(3.2, k["seed"] + 1); pores = noise(0.9, k["seed"] + 2, 2)
    img = img * (1 + 0.010 * n1 + 0.007 * n2 + 0.010 * pores)[..., None]
    # Where light and blood sit: cheeks, nose, chin and forehead.
    img = lay(img, k["light"], 0.34 * spot(0, 1521, 4.5, 20, both=False) + 0.30 * spot(38, 1513, 15, 6.5, 0.42) + 0.22 * spot(0, 1562, 24, 11, both=False) + 0.22 * spot(0, 1440, 9, 7, both=False) + 0.25 * spot(0, 1480, 3.4, 2.6, both=False))
    img = lay(img, k["warm"], 0.42 * spot(44, 1501, 18, 11, 0.5) + 0.17 * spot(0, 1503, 13, 8, both=False) + 0.10 * spot(0, 1441, 12, 8, both=False))
    img = lay(img, k["deep"], 0.26 * spot(57, 1484, 13, 20, 0.35) + 0.15 * spot(14.0, 1512, 4.2, 15) + 0.10 * spot(0, 1450, 12, 3.2, both=False))
    # Eyes: a soft shadow in the crease, a brighter lid, a fine line that lifts at the outer corner.
    img = lay(img, k["shadow"], 0.56 * spot(35.5, 1544.4, 14.5, 4.6, 0.10) + 0.36 * spot(47, 1541, 6.5, 5.5, 0.4)); img = lay(img, k["light"], 0.34 * spot(30, 1551.5, 11, 2.2, 0.18) + 0.30 * spot(20.2, 1535.4, 2.6, 2.8))
    crease = curve([(20.5, 1539.2), (26, 1543.6), (33.5, 1545.6), (41, 1544.0), (47.6, 1538.6)]); img = lay(img, k["deep"], 0.62 * mask(lambda d: d.line([P(*q) for q in crease], fill=255, width=int(0.8 * MM)), 0.42))
    up = curve(UPPER); w = np.interp(np.linspace(0, 1, 160), [0, 0.15, 0.6, 0.92, 1], [0.35, 0.9, 1.5, 1.9, 1.4]) * k["liner"]; rim = up + np.column_stack([np.zeros(160), np.full(160, -1.7)]); wing = [(46.6, 1533.6), (48.6, 1535.2), (51.2 + k["liner"], 1538.3 + k["liner"] * 0.7), (47.6, 1537.6), (43.6, 1539.6), (43.6, 1537.2)]
    line = mask(lambda d: (d.polygon([P(*q) for q in np.vstack([up + np.column_stack([np.zeros(160), w]), rim[::-1]])], fill=255), d.polygon([P(*q) for q in wing], fill=255)), 0.16); img = lay(img, "#150d0b", 0.94 * line)
    lo = curve(LOWER); img = lay(img, k["shadow"], 0.55 * mask(lambda d: d.line([P(*q) for q in lo[30:]], fill=255, width=int(1.7 * MM)), 0.7)); img = lay(img, "#1a100d", 0.5 * mask(lambda d: d.line([P(*q) for q in lo[70:]], fill=255, width=int(0.7 * MM)), 0.25))
    img = lay(img, "#d98f86", 0.55 * mask(lambda d: d.ellipse([*P(17.6, 1534.0), *P(20.8, 1531.4)], fill=255), 0.35))
    img = lay(img, k["brow"], 0.93 * brow_mask(k["thick"], k["seed"]))
    img = lay(img, k["deep"], 0.75 * spot(8.4, 1496.4, 4.0, 2.0, 0.25))
    # Lips: full in the middle, darker at the edge and along the parting.
    top, low, mid = curve(LIP_TOP, 240), curve(LIP_LOW, 240), curve(LIP_MID, 240); lips = mask(lambda d: d.polygon([P(*q) for q in np.vstack([top, low])], fill=255), 0.42, both=False); inner = mask(lambda d: d.polygon([P(*q) for q in np.vstack([top, low])], fill=255), 2.2, both=False)
    c = hexa(k["lips"]); lines = noise(1.1, k["seed"] + 5, 2); tone = c[None, None] * (0.80 + 0.30 * smooth((inner - 0.45) / 0.5) + 0.03 * lines)[..., None]; tone = tone * (1 - 0.42 * mask(lambda d: d.line([P(*q) for q in mid], fill=255, width=int(1.1 * MM)), 0.55, both=False))[..., None]
    tone = tone + (1 - tone) * (0.20 * spot(0, 1460.4, 9, 2.3, both=False) + 0.10 * spot(5.5, 1472.6, 3.4, 1.4))[..., None]; img = lay(img, tone, 0.93 * lips)
    if k.get("freckles"):
        r = np.random.default_rng(2); im = Image.new("L", (N, N), 0); d = ImageDraw.Draw(im)
        for _ in range(230):
            x, z = r.normal(0, 25), r.normal(1512, 9); q = r.uniform(0.18, 0.55)
            if abs(x) < 58 and not (18 < abs(x) < 48 and z > 1525): d.ellipse([*P(x - q, z + q), *P(x + q, z - q)], fill=int(r.uniform(50, 150)))
        img = lay(img, "#a8613f", 0.62 * np.asarray(im.filter(ImageFilter.GaussianBlur(0.14 * MM)), float) / 255)
    if name == "priya": img = lay(img, "#2a1610", 0.85 * mask(lambda d: d.ellipse([*P(20.4, 1481.9), *P(21.9, 1480.4)], fill=255), 0.12, both=False))
    # Past the face the picture fades to plain skin, so the edge never shows.
    edge = smooth((74 - AX) / 14) * smooth((1579 - Z) / 9) * smooth((Z - 1421) / 9); img = hexa(k["skin"]) * (1 - edge[..., None]) + img * edge[..., None]
    shine = np.clip(0.10 * spot(0, 1520, 5, 18, both=False) + 0.10 * spot(38, 1513, 14, 7, 0.4) + 0.10 * spot(0, 1562, 22, 10, both=False) + k["gloss"] * lips + 0.18 * spot(33, 1543.2, 9, 2.2), 0, 1)
    Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(f"{OUT}/{name}.png"); Image.fromarray((shine * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(f"{OUT}/{name}_shine.png")

def eye(name, k):
    n = 768; y, x = np.mgrid[0:n, 0:n]; x = (x + 0.5) / n * 2 - 1; y = 1 - (y + 0.5) / n * 2; r = np.hypot(x, y); a = np.arctan2(y, x); g = np.random.default_rng(k["seed"]); R = 0.545
    white = np.ones((n, n, 3)) * hexa("#efe6df"); white = white * (1 - 0.20 * smooth((r - 0.55) / 0.45))[..., None] + hexa("#d79a8e") * (0.16 * smooth((r - 0.62) / 0.4))[..., None]
    fibre = sum(np.cos(a * f + p) * w for f, p, w in ((23, .4, .5), (41, 1.7, .5), (67, 2.9, .4), (97, .2, .35))); t = np.clip(r / R, 0, 1); bright, dark = hexa(k["iris"][0]), hexa(k["iris"][1])
    iris = dark + (bright - dark) * (smooth((t - 0.30) / 0.25) * (1 - 0.75 * smooth((t - 0.72) / 0.25)))[..., None]; iris = iris * (1 + 0.16 * fibre * smooth((t - 0.32) / 0.2))[..., None]
    # Light pools at the bottom of an iris, opposite the window it comes from.
    iris = iris + bright * (0.75 * smooth((-y / R - 0.05) / 0.8) * smooth((0.94 - t) / 0.3) * smooth((t - 0.38) / 0.2))[..., None]; iris = iris * (1 - 0.72 * smooth((t - 0.86) / 0.14))[..., None]
    aa = lambda e, w=0.012: smooth((e - r) / w * 0.5 + 0.5)[..., None]; img = white * (1 - aa(R, 0.03)) + iris * aa(R, 0.03); img = img * (1 - aa(0.215, 0.02)) + hexa("#050303") * aa(0.215, 0.02)
    img = img * (1 - 0.40 * smooth((y - 0.18) / 0.5))[..., None]
    Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(f"{OUT}/{name}_eye.png")

if __name__ == "__main__":
    from concurrent.futures import ProcessPoolExecutor
    who = sys.argv[1:] or list(LOOKS)
    with ProcessPoolExecutor(4) as x: list(x.map(face, who, [LOOKS[w] for w in who])); list(x.map(eye, who, [LOOKS[w] for w in who]))
    print("OK", who)
