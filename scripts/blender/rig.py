"""The skeleton, in plain numpy: joints, skin weights, reaching limbs and planted feet.
   A pose is a rotation per bone in world-aligned rest axes; the same numbers drive Blender and the website."""
import json, os
import numpy as np
from kit import *

NAMES = ["pelvis", "spine", "chest", "neck", "head"] + [f"{b}.{s}" for s in "LR" for b in ("clav", "upper", "fore", "hand", "thigh", "shin", "foot")] + [f"{f}{j}.{s}" for s in "LR" for f in ("thumb", "index", "middle", "ring", "little") for j in (1, 2, 3)]
IX = {n: i for i, n in enumerate(NAMES)}
unit = lambda v: np.asarray(v, float) / (np.linalg.norm(v) + 1e-12)
def rot(axis, deg):
    a = unit(axis); t = np.radians(deg); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]]); return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K
X, Y, Z = np.eye(3)
def frame(d, n):
    """Axes from a direction and a rough normal."""
    d = unit(d); n = unit(np.asarray(n) - d * (d @ n)); return np.column_stack([d, n, np.cross(d, n)])

class Rig:
    def __init__(s):
        k = json.load(open(os.path.join(STUDIO, "rig.json"))); s.head = np.array([k["bones"][n]["head"] for n in NAMES]); s.tail = np.array([k["bones"][n]["tail"] for n in NAMES]); s.parent = [IX.get(k["bones"][n]["parent"], -1) for n in NAMES]
        w = np.load(os.path.join(STUDIO, "weights.npz")); s.ix, s.w = w["ix"], w["w"]; s.palm = {q: np.array(k["palm"][q]) for q in "LR"}
    def solve(s, R, move=(0, 0, 0)):
        """World matrices (rest → posed) for a dict of bone rotations and a shift of the pelvis."""
        G = np.zeros((len(NAMES), 4, 4))
        for i, n in enumerate(NAMES):
            L = np.eye(4); r = R.get(n); r = np.eye(3) if r is None else r; L[:3, :3] = r; L[:3, 3] = s.head[i] - r @ s.head[i]
            if i == 0: L[:3, 3] += move
            G[i] = L if s.parent[i] < 0 else G[s.parent[i]] @ L
        return G
    def at(s, G, n, tail=False): p = (s.tail if tail else s.head)[IX[n]]; return G[IX[n]][:3, :3] @ p + G[IX[n]][:3, 3]
    def reach(s, G, R, a, b, end, goal, pole, turn=None):
        """Bends a two-bone limb so its end lands on `goal`, with the middle joint pointing at `pole`. Adds the rotations to R and G."""
        ia, ib, ie = IX[a], IX[b], IX[end]; Rp = G[s.parent[ia]][:3, :3]; root = (G[s.parent[ia]] @ np.append(s.head[ia], 1))[:3]; u0, f0 = s.head[ib] - s.head[ia], s.head[ie] - s.head[ib]; lu, lf = np.linalg.norm(u0), np.linalg.norm(f0)
        d = np.asarray(goal, float) - root; L = np.clip(np.linalg.norm(d), abs(lu - lf) + 1e-3, (lu + lf) * 0.9985); dn = unit(d); pn = np.asarray(pole, float); pn = unit(pn - dn * (dn @ pn)); ca = (lu * lu + L * L - lf * lf) / (2 * lu * L); mid = root + dn * lu * ca + pn * lu * np.sqrt(max(0, 1 - ca * ca)); tip = root + dn * L
        n0 = np.cross(u0, f0); n0 = unit(n0) if np.linalg.norm(n0) > 1e-7 else X; hint = s.hinge(a); n0 = hint if hint is not None else n0; n1 = np.cross(mid - root, tip - mid); n1 = unit(n1)
        Wu = frame(mid - root, n1) @ frame(u0, n0).T; Wf = frame(tip - mid, n1) @ frame(f0, n0).T; R[a] = Rp.T @ Wu; R[b] = Wu.T @ Wf
        if turn is not None: R[b] = Wu.T @ rot(tip - mid, turn) @ Wf
    def hinge(s, a):
        # Knees fold about the x axis and elbows about the axis across the rest arm's own bend.
        if a.startswith("thigh"): return X * 1.0
        q = a[-1]; u, f = s.head[IX["fore." + q]] - s.head[IX["upper." + q]], s.head[IX["hand." + q]] - s.head[IX["fore." + q]]; return unit(np.cross(u, f))
    def skin(s, G, c, ix=None, w=None):
        ix = s.ix if ix is None else ix; w = s.w if w is None else w; out = np.zeros_like(c)
        for j in range(ix.shape[1]): m = G[ix[:, j]]; out += w[:, j, None] * (np.einsum("nij,nj->ni", m[:, :3, :3], c) + m[:, :3, 3])
        return out

CLOSE = (-20.0, -4.0, 5.0, 26.0)  # the base hand is modelled wide open; at rest, fingers lie together
def grip(R, side, curl, thumb=20, spread=0.0, rig=None):
    """Bends the fingers about the axis across the palm. `curl` is degrees per joint: one number, or one per finger from index to little."""
    m = 1 if side == "L" else -1; across = rig.palm[side][1]; c = np.broadcast_to(curl, 4) if np.ndim(curl) else np.full(4, curl)
    for f, a, sp, shut in zip(("index", "middle", "ring", "little"), c, (1, 0.3, -0.4, -1.1), CLOSE):
        for j, k in ((1, 0.95), (2, 1.15), (3, 0.75)): R[f"{f}{j}.{side}"] = rot(across, a * k) if j > 1 else rot(across, a * k) @ rot(rig.palm[side][0], (sp * spread + shut) * m)
    t = rig.palm[side][2]; R[f"thumb1.{side}"] = rot(t, thumb * 0.5 * m) @ rot(across, thumb * 0.35); R[f"thumb2.{side}"] = rot(across, thumb * 0.7); R[f"thumb3.{side}"] = rot(across, thumb * 0.8)
