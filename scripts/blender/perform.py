"""What each of them does with her body: poses, gestures and where she looks, as loops."""
import numpy as np
from rig import *

def settled():
    """The stance the clothes were draped in."""
    R = {}
    def t(n, a, d): R[n] = rot(a, d) @ R.get(n, np.eye(3))
    for n, a, d in (("pelvis", Y, 4.0), ("spine", Y, -4.6), ("chest", Y, -2.6), ("chest", X, -1.5), ("neck", Y, 2.2), ("head", Y, 3.0), ("head", Z, 9), ("neck", Z, 5), ("chest", Z, -3), ("head", X, 2.5), ("thigh.R", Y, -7.6), ("shin.R", Y, 1.6), ("foot.R", Y, 2.0), ("foot.R", Z, 3), ("thigh.L", Y, -0.4), ("thigh.L", X, -11.5), ("shin.L", X, 15), ("foot.L", X, -3.5), ("thigh.L", Z, 7), ("foot.L", Y, -3.6)): t(n, a, d)
    for s, m in (("L", 1), ("R", -1)):
        for n, a, d in (("clav", Y, 3.5 * m), ("upper", Y, (6.5 if m > 0 else 5.5) * m), ("upper", X, 4 if m > 0 else 7), ("fore", X, -15 if m > 0 else -10), ("fore", Y, 8 * m), ("hand", Y, 9 * m), ("hand", X, 6)): t(f"{n}.{s}", a, d)
    return R, np.array([-0.012, 0, 0])

def ease(t): t = np.clip(t, 0, 1); return t * t * t * (t * (6 * t - 15) + 10)
def loop(p, *keys):
    """A value that travels through keys (time 0–1, value) and comes back round without a seam."""
    p = p % 1.0; k = sorted(keys, key=lambda q: q[0]); k = [(k[-1][0] - 1, k[-1][1])] + k + [(k[0][0] + 1, k[0][1])]
    for (a, u), (b, v) in zip(k, k[1:]):
        if a <= p <= b: return np.asarray(u, float) + (np.asarray(v, float) - np.asarray(u, float)) * ease((p - a) / (b - a + 1e-9))
def wave(p, n, at=0.0): return np.sin(2 * np.pi * (n * p + at))
def late(f, p, lag=0.035, n=6): return sum(f(p - lag * i / n) for i in range(n + 1)) / (n + 1)
def pulse(p, *at, wide=0.012): return max(np.clip(1 - abs((p - a + 0.5) % 1.0 - 0.5) / wide, 0, 1) for a in at) ** 0.6 if at else 0.0

class Body:
    """Builds one pose from the ground up: planted feet, hips over a leg, a spine that answers, then head and arms."""
    def __init__(s, rig):
        s.rig = rig; R, mv = settled(); s.G0 = rig.solve(R, mv); s.foot = {q: (rig.at(s.G0, f"foot.{q}"), s.G0[IX[f"foot.{q}"]][:3, :3]) for q in "LR"}; h = rig.head; s.leg = np.linalg.norm(h[IX["shin.L"]] - h[IX["thigh.L"]]) + np.linalg.norm(h[IX["foot.L"]] - h[IX["shin.L"]]); s.mid = (s.foot["L"][0] + s.foot["R"][0]) / 2
    def stand(s, lean=1.0, fwd=0.0, sink=0.006, turn=0.0, pitch=0.0, chest=(0, 0, 0), breath=0.0, feet=None, knees=(0.22, 0.10)):
        """`lean` puts the weight on her right leg (1) or her left (−1). `chest` is turn, tilt and bow in degrees."""
        R = {}; s.R = R; r = s.rig; R["pelvis"] = rot(Z, turn) @ rot(Y, 4.2 * lean) @ rot(X, pitch); feet = feet or {}; F = {q: (s.foot[q][0] + np.asarray(feet.get(q, (0, 0, 0)), float), s.foot[q][1]) for q in "LR"}; mid = (F["L"][0] + F["R"][0]) / 2; mv = np.array([mid[0] - 0.034 * lean, fwd, 0.0]); G = r.solve(R, mv)
        drop = min(F[q][0][2] + np.sqrt(max(1e-6, (0.9965 * s.leg) ** 2 - np.sum((r.at(G, f"thigh.{q}") - F[q][0])[:2] ** 2))) - r.at(G, f"thigh.{q}")[2] for q in "LR"); mv[2] = drop - sink; s.mv = mv
        R["spine"] = rot(Y, -4.8 * lean) @ rot(Z, chest[0] * 0.35) @ rot(X, -pitch * 0.6 + chest[2] * 0.4); R["chest"] = rot(Y, -2.8 * lean + chest[1]) @ rot(Z, chest[0] * 0.65) @ rot(X, -1.5 + chest[2] * 0.6 - 0.9 * breath)
        for q, m in (("L", 1), ("R", -1)): R[f"clav.{q}"] = rot(Y, (3.5 - 1.1 * breath) * m)
        G = r.solve(R, mv)
        for q, m in (("L", 1), ("R", -1)): r.reach(G, R, f"thigh.{q}", f"shin.{q}", f"foot.{q}", F[q][0], (knees[0 if q == "L" else 1] * m, -1, 0)); G = r.solve(R, mv); R[f"foot.{q}"] = G[IX[f"shin.{q}"]][:3, :3].T @ F[q][1]
        s.G = r.solve(R, mv); return s
    def look(s, yaw, up, tilt=0.0):
        """Turns neck and head to a direction in her own space, counting what the chest already does."""
        C = s.G[IX["chest"]][:3, :3]; have = np.degrees(np.arctan2(C[1, 0], C[0, 0])); y = np.clip(yaw - have, -58, 58); s.R["neck"] = rot(Z, y * 0.40) @ rot(X, -up * 0.35) @ rot(Y, tilt * 0.4); s.R["head"] = rot(Z, y * 0.60) @ rot(X, -up * 0.65 + 1.5) @ rot(Y, tilt * 0.6); s.G = s.rig.solve(s.R, s.mv); return s
    def on(s, bone, p): G = s.G[IX[bone]]; return G[:3, :3] @ np.asarray(p, float) + G[:3, 3]
    def arm(s, q, goal, pole, fingers=None, palm=None, curl=14, thumb=14, spread=0, twist=0.0):
        """Reaches a wrist to a point, then sets the hand: which way the fingers point and the palm faces."""
        s.rig.reach(s.G, s.R, f"upper.{q}", f"fore.{q}", f"hand.{q}", goal, pole, twist); s.G = s.rig.solve(s.R, s.mv); P = s.rig.palm[q]; Wf = s.G[IX[f"fore.{q}"]][:3, :3]
        if fingers is not None:
            a = unit(fingers); n = unit(np.asarray(palm, float) - a * (a @ palm)); T = np.column_stack([a, n, np.cross(a, n)]); r0 = np.column_stack([P[2], P[0], np.cross(P[2], P[0])]); s.R[f"hand.{q}"] = Wf.T @ T @ r0.T
        else: s.R[f"hand.{q}"] = rot(X, 4)
        grip(s.R, q, curl, thumb, spread, s.rig); s.G = s.rig.solve(s.R, s.mv); return s
    def ease_arm(s, q, swing=0.0, out=0.0, bend=12.0, curl=(16, 20, 24, 28), roll=0.0):
        """An arm at rest beside her, clear of the skirt."""
        m = 1 if q == "L" else -1; s.R[f"upper.{q}"] = rot(Y, (4.0 - out) * m) @ rot(X, 5 + swing); s.R[f"fore.{q}"] = rot(Y, 6 * m) @ rot(X, -bend - max(0, -swing) * 0.5); s.R[f"hand.{q}"] = rot(Y, 7 * m) @ rot(X, 5 - swing * 0.3); 
        if roll:
            # Turning the palm down happens along the whole forearm, half at the elbow and half at the wrist.
            a = unit(s.rig.head[IX[f"hand.{q}"]] - s.rig.head[IX[f"fore.{q}"]]); t = rot(a, roll * 0.5 * m); s.R[f"fore.{q}"] = s.R[f"fore.{q}"] @ t; s.R[f"hand.{q}"] = t @ s.R[f"hand.{q}"]
        grip(s.R, q, curl, 16, 0, s.rig); s.G = s.rig.solve(s.R, s.mv); return s

    def lift(s, q, t, goal, pole, fingers, palm, **k):
        """Moves an arm part of the way (0 to 1) from where it is now into a reach."""
        if t < 1e-3: return s
        own = [n for n in NAMES if n.endswith("." + q) and n[:-2] not in ("clav", "thigh", "shin", "foot")]; was = {n: s.R.get(n, np.eye(3)).copy() for n in own}; s.arm(q, goal, pole, fingers, palm, **k)
        for n in own: s.R[n] = np.array(Matrix(was[n]).to_quaternion().slerp(Matrix(s.R[n]).to_quaternion(), float(t)).to_matrix())
        s.G = s.rig.solve(s.R, s.mv); return s

def blend_goal(p, *keys): return loop(p, *keys)

def maya(b, p, see):
    """Swings a small bag at her side, hand on her hip, turning to her friends and back."""
    lean = loop(p, (0.02, 0.95), (0.34, -0.55), (0.62, -0.35), (0.86, 1.0)) + 0.06 * wave(p, 3); eye = lambda t: loop(t, (0.0, see["aisyah"]), (0.30, see["aisyah"]), (0.40, see["camera"]), (0.66, see["camera"]), (0.76, (see["camera"][0] - 30, -26)), (0.88, see["aisyah"])); e, h = eye(p), late(eye, p, 0.05)
    b.stand(lean, fwd=0.012 * wave(p, 2, 0.2), turn=5 * wave(p, 1, 0.1) + 3 * lean, chest=(h[0] * 0.22 + 4 * wave(p, 2), 1.6 * wave(p, 2, 0.3), 0.8 * wave(p, 3)), breath=wave(p, 4)).look(h[0], h[1], 5 * wave(p, 1, 0.15) - 3)
    sw = 9 * wave(p, 4, 0.02) + 3 * wave(p, 2, 0.4); b.ease_arm("R", sw, out=5, bend=9, curl=(70, 78, 82, 84))
    # Her free hand leaves the hip to say something, and comes back.
    hip, talk = b.on("pelvis", (0.213, -0.030, 1.070)), b.on("chest", (0.235 + 0.02 * wave(p, 5), -0.300, 1.235 + 0.022 * wave(p, 4, 0.3))); t = loop(p, (0.06, 0.0), (0.15, 1.0), (0.30, 1.0), (0.40, 0.0)); g = hip * (1 - t) + talk * t; fing = unit(np.array([-0.40, -0.62, -0.62]) * (1 - t) + np.array([0.22, -0.78, 0.55]) * t); palm = np.array([-0.80, 0.35, 0.1]) * (1 - t) + np.array([-0.55, 0.35, 0.75]) * t
    b.arm("L", g, np.array([1.0, 0.75, -0.15]) * (1 - t) + np.array([0.55, 0.75, -0.8]) * t, fing, palm, curl=np.array([22, 26, 30, 34]) * (1 - t) + np.array([8, 13, 19, 25]) * t, thumb=10, spread=5 * t); return e, h, loop(p, (0.05, 0.9), (0.30, 0.9), (0.45, 0.35), (0.62, 0.7), (0.80, 0.3)), pulse(p, 0.08, 0.36, 0.71, 0.86)

def aisyah(b, p, see):
    """Holds a bag in front with both hands, then lets go with one to smooth her scarf."""
    lean = loop(p, (0.10, -0.8), (0.45, 0.65), (0.78, 0.45), (0.95, -0.7)) + 0.05 * wave(p, 3, 0.2); eye = lambda t: loop(t, (0.02, see["camera"]), (0.20, see["camera"]), (0.30, see["hannah"]), (0.50, see["hannah"]), (0.62, see["camera"]), (0.74, see["maya"]), (0.92, see["maya"])); e, h = eye(p), late(eye, p, 0.05)
    b.stand(lean, fwd=0.010 * wave(p, 2), turn=4 * wave(p, 1, 0.3), chest=(h[0] * 0.25, 1.4 * wave(p, 2, 0.1), 1.0 * wave(p, 2, 0.6)), breath=wave(p, 4, 0.3)).look(h[0], h[1], 6 * wave(p, 1, 0.4))
    sway = 0.016 * wave(p, 3, 0.1); bag = b.on("pelvis", (0.0 + sway, -0.215, 0.955)) + np.array([0, 0, 0.012 * wave(p, 2, 0.5)]); t = loop(p, (0.30, 0.0), (0.42, 1.0), (0.56, 1.0), (0.70, 0.0)); scarf = b.on("neck", (-0.060 + 0.035 * wave(p, 5), -0.150, 1.440 - 0.05 * loop(p, (0.42, 0), (0.54, 1), (0.70, 0))))
    b.arm("L", bag + [0.052, 0.020, 0.080], (1.0, 0.55, -0.35), (-0.30, -0.28, -0.90), (-0.55, 0.80, 0), curl=(58, 64, 68, 70), thumb=30); gr = bag + [-0.052, 0.020, 0.080]; g = gr * (1 - t) + scarf * t + np.array([-0.05, -0.05, 0]) * np.sin(np.pi * t)
    b.arm("R", g, np.array([-1.0, 0.55, -0.35]) * (1 - t) + np.array([-1.0, -0.05, -0.75]) * t, unit(np.array([0.30, -0.28, -0.90]) * (1 - t) + np.array([0.70, 0.18, 0.62]) * t), np.array([0.55, 0.80, 0]) * (1 - t) + np.array([0.30, 0.90, -0.35]) * t, curl=np.array([58, 64, 68, 70]) * (1 - t) + np.array([16, 20, 26, 32]) * t, thumb=30 * (1 - t) + 12 * t); b.bag = bag
    return e, h, loop(p, (0.10, 0.5), (0.34, 1.0), (0.50, 0.9), (0.66, 0.4), (0.84, 1.0)), pulse(p, 0.05, 0.27, 0.58, 0.72)

def priya(b, p, see):
    """One hand on her hip; the other sweeps her hair back over her shoulder."""
    lean = loop(p, (0.05, 1.0), (0.40, 0.8), (0.58, -0.7), (0.88, -0.5)) + 0.05 * wave(p, 3, 0.5); eye = lambda t: loop(t, (0.02, see["camera"]), (0.16, see["camera"]), (0.28, see["hannah"]), (0.46, see["hannah"]), (0.60, see["aisyah"]), (0.78, see["aisyah"]), (0.90, see["camera"])); e, h = eye(p), late(eye, p, 0.05)
    b.stand(lean, fwd=0.012 * wave(p, 2, 0.6), turn=7 * wave(p, 1, 0.6), chest=(h[0] * 0.28 + 4 * wave(p, 1, 0.2), 2.0 * wave(p, 2, 0.4), 0.6 * wave(p, 3, 0.2)), breath=wave(p, 4, 0.55)).look(h[0], h[1], 7 * wave(p, 1, 0.9))
    hip = b.on("pelvis", (-0.213, -0.030, 1.070)); b.arm("R", hip, (-1.0, 0.75, -0.15), (0.40, -0.62, -0.62), (0.80, 0.35, 0.1), curl=(22, 26, 30, 34), thumb=10)
    t = loop(p, (0.02, 0.0), (0.14, 1.0), (0.22, 1.0), (0.38, 0.0)); low = b.on("chest", (0.300, -0.030, 0.930)) + np.array([0, 0.020 * wave(p, 3), 0]); hair = b.on("head", (0.115, -0.045 + 0.10 * loop(p, (0.12, 0), (0.24, 1), (0.40, 0)), 1.555 - 0.10 * loop(p, (0.14, 0), (0.26, 1), (0.40, 0)))); g = low * (1 - t) + hair * t + np.array([0.12, -0.10, 0]) * np.sin(np.pi * t)
    b.arm("L", g, np.array([0.6, 1.0, 0.0]) * (1 - t) + np.array([1.0, 0.1, -0.6]) * t, unit(np.array([-0.05, -0.18, -1.0]) * (1 - t) + np.array([-0.35, 0.62, 0.66]) * t), np.array([-1.0, 0.1, 0]) * (1 - t) + np.array([-0.85, -0.2, -0.3]) * t, curl=np.array([18, 22, 26, 30]) * (1 - t) + np.array([20, 24, 30, 36]) * t, thumb=14); return e, h, loop(p, (0.10, 0.4), (0.34, 1.0), (0.52, 0.4), (0.70, 0.9)), pulse(p, 0.13, 0.25, 0.55, 0.88)

def hannah(b, p, see):
    """Carries her bag in the crook of her arm and laughs with the others, shifting her feet."""
    lean = loop(p, (0.08, -0.6), (0.30, 0.9), (0.60, 0.8), (0.80, -0.7)) + 0.05 * wave(p, 3, 0.7); eye = lambda t: loop(t, (0.04, see["aisyah"]), (0.24, see["aisyah"]), (0.36, see["camera"]), (0.56, see["camera"]), (0.66, see["priya"]), (0.86, see["priya"])); e, h = eye(p), late(eye, p, 0.05); step = loop(p, (0.60, 0.0), (0.70, 1.0), (0.96, 1.0), (1.0, 1.0), (0.10, 1.0), (0.22, 0.0)); lift = np.sin(np.pi * loop(p, (0.60, 0.0), (0.70, 1.0), (0.96, 1.0))) if 0.60 < p < 0.70 else np.sin(np.pi * (p - 0.10) / 0.12) if 0.10 < p < 0.22 else 0.0
    b.stand(lean, fwd=0.012 * wave(p, 2, 0.1), turn=6 * wave(p, 1, 0.35), chest=(h[0] * 0.25, 2.0 * wave(p, 2, 0.8), 1.4 * wave(p, 2, 0.05)), breath=wave(p, 4, 0.8), feet={"L": (0.030 * step, -0.035 * step, 0.030 * max(0, lift))}).look(h[0], h[1], 8 * wave(p, 1, 0.7))
    el = b.on("chest", (0.245, -0.215, 1.155)) + np.array([0.010 * wave(p, 3), 0.008 * wave(p, 2), 0.010 * wave(p, 3, 0.4)]); b.arm("L", el, (0.85, 1.0, -0.5), (-0.62, -0.62, 0.10), (-0.10, 0.15, -1.0), curl=(16, 22, 29, 36), thumb=12); b.ease_arm("R", 7 * wave(p, 3, 0.3), out=1.5, bend=16, curl=(18, 22, 27, 32))
    return e, h, loop(p, (0.12, 1.0), (0.30, 0.5), (0.46, 0.9), (0.58, 0.5), (0.74, 1.2)), pulse(p, 0.02, 0.32, 0.61, 0.79)

ACTS = {"maya": maya, "aisyah": aisyah, "priya": priya, "hannah": hannah}

# On the site they are in a fitting room: they shift their weight, check a sleeve, look down at the hem.
# Heads are left to the page, which knows where the visitor is pointing. Each clip says where she would look by herself.
# How close the arms hang was measured: any nearer than this and a hand would meet the skirt (tests/movement.test.ts).
def fit_maya(b, p):
    lean = loop(p, (0.05, 0.9), (0.42, -0.7), (0.80, 0.5)); turn = loop(p, (0.10, 0.0), (0.28, 11.0), (0.46, -10.0), (0.66, 0.0)); b.stand(lean, fwd=0.010 * wave(p, 2), turn=turn, chest=(turn * 0.5 + 2.5 * wave(p, 2, 0.2), 1.4 * wave(p, 2, 0.4), 0.8 * wave(p, 3)), breath=wave(p, 3))
    s = 3.5 * wave(p, 2, 0.1) - turn * 0.35; b.ease_arm("L", s, out=1.5, bend=15); b.ease_arm("R", -s, out=1.5, bend=13); return loop(p, (0.06, (0, 0, 2)), (0.18, (0, 0, 0)), (0.30, (26, -30, 0)), (0.48, (-26, -30, 0)), (0.66, (0, 2, -4)), (0.86, (10, 0, 3)))
def fit_aisyah(b, p):
    lean = loop(p, (0.10, -0.7), (0.50, 0.8), (0.84, 0.3)); b.stand(lean, fwd=0.010 * wave(p, 2, 0.4), turn=3 * wave(p, 1, 0.2), chest=(4 * wave(p, 1, 0.1), 1.3 * wave(p, 2), 0.8 * wave(p, 2, 0.3)), breath=wave(p, 3, 0.3)); b.ease_arm("L", 3 * wave(p, 2, 0.6), out=0.5, bend=14)
    # She lifts her right arm to see where the sleeve ends.
    t = loop(p, (0.26, 0.0), (0.38, 1.0), (0.56, 1.0), (0.68, 0.0)); b.ease_arm("R", -3 * wave(p, 2, 0.6), out=0.5, bend=13); b.lift("R", t, b.on("chest", (-0.185, -0.345, 1.235)), (-1.0, 0.5, -0.7), (0.30, -0.86, 0.30), (0.10, 0.25, -1.0), curl=(8, 10, 13, 16), thumb=12); return loop(p, (0.05, (0, 0, -3)), (0.24, (0, 0, 0)), (0.36, (-12, -24, -4)), (0.56, (-12, -24, -4)), (0.70, (0, 0, 2)), (0.88, (12, 1, 4)))
def fit_priya(b, p):
    lean = loop(p, (0.12, 1.0), (0.46, 0.7), (0.64, -0.8), (0.92, -0.2)); b.stand(lean, fwd=0.010 * wave(p, 2, 0.7), turn=6 * wave(p, 1, 0.55), chest=(4 * wave(p, 1, 0.45), 1.6 * wave(p, 2, 0.1), 0.7 * wave(p, 3, 0.6)), breath=wave(p, 3, 0.6)); b.ease_arm("R", 3 * wave(p, 2, 0.35), out=1.5, bend=15)
    t = loop(p, (0.52, 0.0), (0.64, 1.0), (0.80, 1.0), (0.92, 0.0)); b.ease_arm("L", -3 * wave(p, 2, 0.35), out=1.5, bend=14); b.lift("L", t, b.on("chest", (0.185, -0.345, 1.235)), (1.0, 0.5, -0.7), (-0.30, -0.86, 0.30), (-0.10, 0.25, -1.0), curl=(8, 10, 13, 16), thumb=12); return loop(p, (0.08, (0, 1, 3)), (0.30, (-14, 0, -3)), (0.50, (0, 0, 0)), (0.62, (12, -24, 4)), (0.80, (12, -24, 4)), (0.94, (0, 0, 0)))
def fit_hannah(b, p):
    lean = loop(p, (0.18, -0.8), (0.52, 0.9), (0.80, 0.4)); turn = 5 * wave(p, 1, 0.8) + 4 * wave(p, 2, 0.2); b.stand(lean, fwd=0.010 * wave(p, 2, 0.9), turn=turn, chest=(turn * 0.5, 1.8 * wave(p, 2, 0.75), 1.0 * wave(p, 3, 0.1)), breath=wave(p, 3, 0.8)); s = 5 * wave(p, 2, 0.15); b.ease_arm("L", s, out=1, bend=15); b.ease_arm("R", -s, out=1, bend=15); return loop(p, (0.05, (0, 0, 4)), (0.26, (-22, -4, -2)), (0.44, (0, -28, 0)), (0.62, (0, 2, -4)), (0.84, (18, 0, 3)))
FITS = {"maya": fit_maya, "aisyah": fit_aisyah, "priya": fit_priya, "hannah": fit_hannah}
