"""3. Headscarf, hair and shoes, shaped on the posed body.
   blender -b -P accessories.py -- scarf|curls|long|bob|shoes"""
import json, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from kit import *
KIND = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.open_mainfile(filepath=os.path.join(STUDIO, "body.blend")); s = bpy.context.scene; s.frame_set(45); bpy.context.view_layer.update()
rig = bpy.data.objects["rig"]; body = evaluated(bpy.data.objects["body"], "posed"); c = coords(body)
if KIND == "scarf":
    # The scarf is tied around her own face, not the base one.
    import face as fc; from rig import Rig; from perform import settled
    with bpy.data.libraries.load(os.path.join(STUDIO, "raw.blend")) as (a_, b_): b_.objects = ["body"]
    R_, mv_ = settled(); r_ = Rig(); c = r_.skin(r_.solve(R_, mv_), lengthen(fc.shape(coords(b_.objects[0]).copy(), fc.LOOKS["aisyah"]))); set_coords(body, c)
hb = rig.pose.bones["head"]; HEAD = hb.matrix @ hb.bone.matrix_local.inverted(); INV = HEAD.inverted()
def local(p):
    """World → the head's own upright space."""
    a = np.asarray(p, float); m = np.array(INV); return a @ m[:3, :3].T + m[:3, 3]
def world(p):
    a = np.asarray(p, float); m = np.array(HEAD); return a @ m[:3, :3].T + m[:3, 3]
hit = BVHTree.FromPolygons([Vector(v) for v in c], [tuple(p.vertices) for p in body.data.polygons])
smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def add(name, v, f):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(x) for x in v], [], f); o = bpy.data.objects.new(name, me); s.collection.objects.link(o); return o
def part(keep, grow):
    """A closed-off copy of part of the body, pushed out by `grow` metres."""
    o = body.copy(); o.data = body.data.copy(); s.collection.objects.link(o); n = np.empty(len(c) * 3); o.data.vertices.foreach_get("normal", n)
    set_coords(o, c + n.reshape(-1, 3) * np.asarray(grow).reshape(-1, 1)); bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[v for v, k in zip(bm.verts, keep) if not k], context="VERTS"); bmesh.ops.holes_fill(bm, edges=bm.edges, sides=0); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bm.to_mesh(o.data); bm.free(); return o
def ball(centre, radius):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20); o = bpy.context.object; o.data.transform(Matrix.Diagonal((*radius, 1))); o.data.transform(Matrix.Translation(centre)); return o
def fuse(objs, voxel, rounds=0, name="fused"):
    only(*objs); 
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; m = o.modifiers.new("r", "REMESH"); m.mode = "VOXEL"; m.voxel_size = voxel
    if rounds: q = o.modifiers.new("s", "SMOOTH"); q.factor = 0.5; q.iterations = rounds
    r = evaluated(o, name); bpy.data.objects.remove(o); return r
def cut(o, keep):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[v for v, k in zip(bm.verts, keep) if not k], context="VERTS"); bm.to_mesh(o.data); bm.free()
def largest(o):
    bm = bmesh.new(); bm.from_mesh(o.data); seen, best = set(), []
    for v in bm.verts:
        if v in seen: continue
        p, todo = [], [v]; seen.add(v)
        while todo:
            a = todo.pop(); p.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b not in seen: seen.add(b); todo.append(b)
        if len(p) > len(best): best = p
    k = set(best); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in k], context="VERTS"); bm.to_mesh(o.data); bm.free()
def rim_of(o):
    bm = bmesh.new(); bm.from_mesh(o.data); r = np.array([v.is_boundary for v in bm.verts]); bm.free(); return r

if KIND == "scarf":
    chest = (c[:, 2] > 1.16) & (np.abs(c[:, 0] + 0.015) < 0.235)
    torso = part(chest, 0.015 + 0.005 * smooth(c[:, 2], 1.47, 1.40)); nb = Vector(rig.pose.bones["neck"].head)
    cap = ball(world([[0, -0.010, 1.652]])[0], (0.087, 0.108, 0.094)); nape = ball(world([[0, 0.052, 1.585]])[0], (0.060, 0.056, 0.066))
    def cone(r1, r2, h, at, sq):
        bpy.ops.mesh.primitive_cone_add(vertices=64, radius1=r1, radius2=r2, depth=h); o = bpy.context.object; o.data.transform(Matrix.Diagonal((1, sq, 1, 1))); o.data.transform(Matrix.Translation(at)); return o
    # Fabric falls from under the chin to the shoulders, a little in front of the neck.
    wrap = cone(0.152, 0.074, 0.19, (nb.x, nb.y - 0.030, 1.475), 0.86)
    o = fuse([torso, cap, nape, wrap], 0.0085, 26, "scarf"); p = coords(o); q = local(p)
    face = ((np.abs(q[:, 0]) / 0.0615) ** 2.2 + (np.abs(q[:, 2] - 1.605) / np.where(q[:, 2] > 1.605, 0.080, 0.092)) ** 2.2 < 1) & (q[:, 1] < -0.045)
    a = np.arctan2(p[:, 0] + 0.015, -(p[:, 1] - 0.02)); hem = 1.262 - 0.035 * np.cos(a) + 0.02 * np.sin(a + 0.7) + 0.085 * smooth(np.abs(np.sin(a)), 0.45, 1.0)
    cut(o, ~face & (p[:, 2] > hem)); largest(o)
    def even(o, rounds, rim_only=False):
        """Relaxes the mesh; the cut edges are smoothed along themselves."""
        e = np.array([x.vertices[:] for x in o.data.edges]); k = coords(o); r = rim_of(o); n = len(k); be = r[e].all(1)
        for _ in range(rounds):
            for sel, who in ((e[be], r), (e, ~r)):
                if rim_only and who is not r: continue
                t = np.zeros_like(k); m = np.zeros(n); np.add.at(t, sel[:, 0], k[sel[:, 1]]); np.add.at(t, sel[:, 1], k[sel[:, 0]]); np.add.at(m, sel.ravel(), 1); ok = who & (m > 0); k[ok] = k[ok] * 0.5 + 0.5 * t[ok] / m[ok][:, None]
        set_coords(o, k)
    even(o, 14)
    p, q = coords(o), local(coords(o)); rim = rim_of(o); a = np.arctan2(p[:, 0] - nb.x, -(p[:, 1] - nb.y))
    # Start the folds where a wrapped scarf has them: in swags from shoulder to shoulder, and across the jaw.
    n = np.empty(len(p) * 3); o.data.vertices.foreach_get("normal", n); n = n.reshape(-1, 3)
    swag = p[:, 2] - 0.42 * np.sqrt((p[:, 0] - nb.x) ** 2 + 0.0016) + 0.10 * (p[:, 0] - nb.x) + 0.006 * np.sin(p[:, 0] * 41)
    low = smooth(q[:, 2], 1.545, 1.49) * (1 - 0.6 * smooth(np.abs(a), 1.9, 2.8)); p = p + n * (0.0062 * np.sin(swag * 2 * np.pi / 0.031 + 0.6 * np.sin(p[:, 0] * 23)) * low)[:, None]
    side = np.arctan2(q[:, 2] - 1.60, q[:, 1] + 0.05); p = p + n * (0.0026 * np.sin(side * 13 + q[:, 0] * 30) * smooth(q[:, 1], -0.03, 0.03) * smooth(q[:, 2], 1.53, 1.60))[:, None]
    set_coords(o, p)
    pin = np.where(rim & (q[:, 2] > 1.49) & (q[:, 1] < 0.0), 1.0, 0.0); pin = np.maximum(pin, 0.5 * smooth(q[:, 2], 1.62, 1.69)); pin = np.maximum(pin, 0.004)
    g = o.vertex_groups.new(name="pin"); [g.add([i], float(w), "REPLACE") for i, w in enumerate(pin)]
    g = o.vertex_groups.new(name="grow"); [g.add([i], float(w), "REPLACE") for i, w in enumerate(1 - smooth(q[:, 2], 1.50, 1.58)) if w > 0.001]
    under = part(c[:, 2] > 1.05, np.full(len(c), 0.009)); bn = ball(world([[0, 0.046, 1.585]])[0], (0.052, 0.048, 0.056)); under = fuse([under, bn], 0.008, 3, "under")
    under.modifiers.new("hit", "COLLISION"); under.collision.thickness_outer = 0.003; under.collision.thickness_inner = 0.02; under.collision.cloth_friction = 12
    m = o.modifiers.new("cloth", "CLOTH"); k, x = m.settings, m.collision_settings
    k.vertex_group_mass = "pin"; k.quality = 6; k.mass = 0.2; k.tension_stiffness = k.compression_stiffness = 18; k.shear_stiffness = 6; k.bending_stiffness = 1.4; k.vertex_group_shrink = "grow"; k.shrink_min = 0; k.shrink_max = -0.035
    k.tension_damping = k.compression_damping = 8; k.bending_damping = 1.5; k.air_damping = 2; x.distance_min = 0.0025; x.use_self_collision = False; x.collision_quality = 2
    m.point_cache.frame_start, m.point_cache.frame_end = 1, 40
    for f in range(1, 41): s.frame_set(f)
    done = evaluated(o, "scarf_done"); bpy.data.objects.remove(o); even(done, 1)
    # The opening sits against the face, and eases off within a few centimetres.
    k2 = coords(done); q3 = local(k2); r = rim_of(done) & (q3[:, 2] > 1.49) & (q3[:, 1] < 0.0); edge = k2[r]
    for i, v in enumerate(k2):
        if q3[i, 1] > 0.0 or q3[i, 2] < 1.47: continue
        dist = np.sqrt(((edge - v) ** 2).sum(1).min())
        if dist < 0.034:
            near, nn, _, d = hit.find_nearest(Vector(v)); w = (1 - dist / 0.034) ** 1.5; k2[i] = v * (1 - w) + np.array(near + nn * 0.0035) * w
    set_coords(done, k2); dress = append(os.path.join(STUDIO, "bodice.blend"), ["bodice"])[0]; dc = coords(dress); over = BVHTree.FromPolygons([Vector(v) for v in dc], [tuple(x.vertices) for x in dress.data.polygons])
    # It rests on the dress, and spans the hollows instead of clinging.
    for turn in range(5):
        k2 = coords(done); q3 = local(k2)
        for i, v in enumerate(k2):
            if v[2] > 1.5: continue
            for t, need in ((hit, 0.017), (over, 0.0125)):
                q, nn, _, d = t.find_nearest(Vector(k2[i])); need = need * float(smooth(np.array(1.50 - v[2]), 0, 0.05)); sd = (Vector(k2[i]) - q).dot(nn)
                if sd < need and d < 0.07: k2[i] = np.array(q + nn * need)
        set_coords(done, k2)
        if turn < 4:
            keep_top = k2.copy(); even(done, 16); k3 = coords(done); w = smooth(k2[:, 2], 1.46, 1.36)[:, None]; set_coords(done, keep_top * (1 - w) + k3 * w)
    # A headscarf hangs straight from its fullest point: it never tucks back in below, and spans side to side.
    for turn in range(3):
        k2 = coords(done); mid = float(np.median(k2[:, 0])); front = (k2[:, 1] < nb.y - 0.03) & (k2[:, 2] < 1.44); f = k2[front]; ahead = f[:, 1].copy()
        for i, v in enumerate(f): n = (np.abs(f[:, 0] - v[0]) < 0.014) & (f[:, 2] >= v[2]); ahead[i] = min(v[1], (f[n, 1] + 0.10 * (f[n, 2] - v[2])).min())
        for i, v in enumerate(f):
            row = np.abs(f[:, 2] - v[2]) < 0.008; l, r = row & (f[:, 0] < v[0]), row & (f[:, 0] > v[0])
            if l.any() and r.any():
                # The straight line between any point on the left and any on the right, if it lies further out.
                L2, R2 = np.column_stack([f[l, 0], ahead[l]]), np.column_stack([f[r, 0], ahead[r]]); t = (v[0] - L2[:, None, 0]) / (R2[None, :, 0] - L2[:, None, 0]); ahead[i] = min(ahead[i], ahead[i] * 0.25 + 0.75 * (L2[:, None, 1] * (1 - t) + R2[None, :, 1] * t).min())
        k2[front, 1] = ahead; set_coords(done, k2); keep_top = k2.copy(); even(done, 7); k3 = coords(done); w = smooth(k2[:, 2], 1.46, 1.38)[:, None]; set_coords(done, keep_top * (1 - w) + k3 * w)
    k2 = coords(done); n = np.empty(len(k2) * 3); done.data.vertices.foreach_get("normal", n); n = n.reshape(-1, 3); q3 = local(k2)
    swag = k2[:, 2] - 0.55 * np.sqrt((k2[:, 0] - nb.x) ** 2 + 0.003) + 0.16 * (k2[:, 0] - nb.x) + 0.007 * np.sin(k2[:, 0] * 31); ridge = np.sin(swag * 2 * np.pi / 0.043 + 0.8 * np.sin(k2[:, 0] * 17)); ridge = np.sign(ridge) * np.abs(ridge) ** 1.4
    set_coords(done, k2 + n * (0.0029 * (ridge + 0.35) * smooth(q3[:, 2], 1.52, 1.44) * smooth(k2[:, 2], 1.235, 1.29))[:, None])
    bpy.data.objects.remove(dress)
    q2 = done.modifiers.new("s", "SUBSURF"); q2.levels = 1; r = evaluated(done, "scarf_fine"); bpy.data.objects.remove(done); done = r
elif KIND == "shoes":
    out = []
    for n in "LR":
        fb = rig.pose.bones[f"foot.{n}"]; x0 = fb.head.x; side = 1 if n == "L" else -1
        k = (c[:, 2] < 0.125) & (c[:, 0] * side > (-0.018) * side if n == "L" else (c[:, 2] < 0.125) & (c[:, 0] < -0.02))
        o = part(k, np.full(len(c), 0.0042)); o = fuse([o], 0.003, 10, "shoe"); p = coords(o)
        front, back = p[:, 1].min(), p[:, 1].max(); long = back - front; t = (back - p[:, 1]) / long
        # Draw the toe out to a soft point.
        axis_x = np.interp(t, *(lambda b: (b, [p[np.abs(t - v) < 0.04][:, 0].mean() for v in b]))(np.linspace(0.02, 0.98, 14)))
        tip = smooth(t, 0.66, 1.0); aim = axis_x + (np.interp(0.72, np.linspace(0, 1, 14), np.interp(np.linspace(0, 1, 14), np.linspace(0, 1, 14), np.sort(axis_x)[:14])) - axis_x) * 0
        p[:, 0] = axis_x + (p[:, 0] - axis_x) * (1 - 0.42 * tip); p[:, 1] -= 0.022 * tip; p[:, 2] = np.where(p[:, 2] < 0.007, 0.0, p[:, 2]); set_coords(o, p)
        t = np.clip(t, 0, 1); line = np.where(t < 0.5, 0.066 - 0.030 * smooth(t, 0.08, 0.5), 0.036) + 0.11 * smooth(t, 0.60, 0.76)
        cut(o, p[:, 2] < line); largest(o); m = o.modifiers.new("t", "SOLIDIFY"); m.thickness = 0.0018; m.offset = -1; m = o.modifiers.new("d", "DECIMATE"); m.ratio = 0.16
        out.append(evaluated(o, "shoe")); bpy.data.objects.remove(o)
    only(*out); bpy.ops.object.join(); done = bpy.context.view_layer.objects.active
else:
    rng = np.random.default_rng(11); centre = np.array([0, -0.022, 1.640]); headhit = hit
    def scalp(d):
        """Point on the skull in a direction, in head space."""
        d = d / np.linalg.norm(d); a = Vector(world(centre + d * 0.2)); b = Vector(world(centre)); h = headhit.ray_cast(a, (b - a).normalized(), 0.2); return local(np.array(h[0])) if h[0] else centre + d * 0.09
    def hairline(p):
        """How far above the hairline a point is, front to nape."""
        az = np.abs(np.arctan2(p[0], -(p[1] - centre[1])))  # 0 at the face, π at the nape
        return p[2] - np.interp(az, [0, 0.55, 0.95, 1.25, 1.6, 2.1, 3.15], np.array([1.694, 1.690, 1.668, 1.628, 1.612, 1.572, 1.552]) - (np.array([0.013, 0.012, 0.008, 0.004, 0.002, 0, 0]) if KIND == "curls" else np.array([0.010, 0.008, 0.002, 0, 0, 0, 0])))
    dirs = []; n = 5200; gold = np.pi * (3 - np.sqrt(5))
    for i in range(n): z = 1 - 2 * (i + 0.5) / n; r = np.sqrt(1 - z * z); dirs.append((np.cos(i * gold) * r, np.sin(i * gold) * r, z))
    roots = [p for p in (scalp(np.array(d)) for d in dirs if d[2] > -0.85) if hairline(p) > 0]
    tubes_v, tubes_f, guides = [], [], []
    def tube(path, r0, flat=0.55, sides=6, twist=0.0):
        guides.append((world(np.asarray(path)), r0)); path = np.asarray(path); m = len(path); base = len(tubes_v); tan = np.gradient(path, axis=0); tan /= np.linalg.norm(tan, axis=1)[:, None] + 1e-9
        for j in range(m):
            u = path[j] - centre; u -= tan[j] * (u @ tan[j]); u /= np.linalg.norm(u) + 1e-9; w = np.cross(tan[j], u); t = j / (m - 1); r = r0 * (0.55 + 0.45 * np.sin(np.pi * min(1, t * 1.6 + 0.15))) * (1 - 0.86 * max(0, (t - 0.72) / 0.28) ** 1.6)
            for k in range(sides): a = 2 * np.pi * k / sides + twist * t; tubes_v.append(path[j] + u * np.cos(a) * r * flat + w * np.sin(a) * r)
        for j in range(m - 1):
            for k in range(sides): a, b = base + j * sides + k, base + j * sides + (k + 1) % sides; tubes_f.append((a, b, b + sides, a + sides))
        tubes_f.append(tuple(base + k for k in range(sides))[::-1]); tubes_f.append(tuple(base + (m - 1) * sides + k for k in range(sides)))
    def clear_of_body(p, gap):
        w = Vector(world(p)); q, nn, _, d = hit.find_nearest(w); return local(np.array(q + nn * gap)) if (w - q).dot(nn) < gap else p
    if KIND == "curls":
        for p in roots[::2]:
            nrm = (p - centre) / np.linalg.norm(p - centre); h = hairline(p); size = 0.55 + 0.45 * smooth(h, 0.0, 0.05); long = (0.044 + rng.uniform(0, 0.012)) * size
            u = np.cross(nrm, [0.3, 0.2, 1]); u /= np.linalg.norm(u); v = np.cross(nrm, u); ph = rng.uniform(0, 6.28); hand = rng.choice([-1, 1]); R0 = rng.uniform(0.0062, 0.0088); ts = np.linspace(0, 1, 15); lean = rng.normal(0, 0.2, 3)
            axis = nrm + lean; path = [p + axis * long * t + (u * np.cos(ph + hand * t * 11) + v * np.sin(ph + hand * t * 11)) * R0 * min(1, t * 3 + 0.25) - np.array([0, 0, 0.012]) * t * t for t in ts]
            tube(path, 0.0042, 0.9, 5)
        voxel, target = 0.0022, 22000
    else:
        part_x = 0.022 if KIND == "bob" else 0.002
        end = 1.512 if KIND == "bob" else 1.30
        for p in roots[::(4 if KIND == "bob" else 5)]:
            side = np.sign(p[0] - part_x) or 1; h = hairline(p); lift = rng.uniform(0.004, 0.0125) + 0.003 * smooth(h, 0.02, 0.09); q = p + (p - centre) / np.linalg.norm(p - centre) * lift; path = [p, q]
            back = smooth(np.array(p[1]), -0.09, 0.02); stop = end + rng.uniform(-0.006, 0.006) + (0.012 * back if KIND == "bob" else rng.uniform(0, 0.03))
            for step in range(110):
                nrm = (q - centre) / np.linalg.norm(q - centre); drop = smooth(np.array(1.665 - q[2]), 0, 0.05)
                # Over the crown the lock is combed along the skull; past the widest point it simply hangs.
                comb = np.array([side * (0.85 if KIND == "bob" else 0.55), 0.95 if KIND == "long" else 0.30, -0.55]); comb = comb - nrm * (comb @ nrm); comb /= np.linalg.norm(comb) + 1e-9
                d = comb * (1 - drop) + np.array([0, 0, -1.0]) * drop
                if KIND == "bob": d = d + np.array([-q[0] * 5.5, 0, 0]) * smooth(np.array(1.60 - q[2]), 0, 0.06)
                else: d = d + np.array([-q[0] * 3.2, 0.55 * smooth(np.array(0.055 - q[1]), 0, 0.05), 0]) * drop
                d /= np.linalg.norm(d); prev = q; q = clear_of_body(q + d * 0.0085, lift + 0.002); 
                # Never let the body push a lock back up or out.
                q[2] = min(q[2], prev[2] + 0.004); path.append(q)
                if q[2] < stop: break
            if len(path) < 6: continue
            idx = np.linspace(0, len(path) - 1, 18); path = np.array([np.interp(idx, range(len(path)), np.array(path)[:, a]) for a in range(3)]).T
            for _ in range(2): path[1:-1] = (path[:-2] + 2 * path[1:-1] + path[2:]) / 4
            tube(path, rng.uniform(0.0052, 0.0078), 0.5, 6)
        voxel, target = 0.0019, 18000
    locks = add("locks", world(np.array(tubes_v)), tubes_f)
    L = local(c); above = np.array([hairline(x) if x[2] > 1.54 else -1 for x in L]); cap = part((above > (0.007 if KIND == "curls" else 0.003)) & (L[:, 2] > 1.54), 0.0035 * np.clip(above / 0.01, 0.2, 1))
    idx = np.linspace(0, 1, 18); G_ = np.array([np.array([np.interp(idx, np.linspace(0, 1, len(g)), g[:, a]) for a in range(3)]).T for g, _ in guides]); np.savez(os.path.join(STUDIO, "strands_" + KIND + ".npz"), path=G_.astype(np.float32), r=np.array([r for _, r in guides], dtype=np.float32), cap=coords(cap).astype(np.float32), capf=np.array([list(p.vertices)[:3] + [p.vertices[-1]] for p in cap.data.polygons], dtype=np.int32))
    fine = fuse([locks, cap], voxel, 1 if KIND != "curls" else 3, "fine"); m = fine.modifiers.new("d", "DECIMATE"); m.ratio = min(1, target / (len(fine.data.polygons) * 2)); done = evaluated(fine, KIND); bpy.data.objects.remove(fine)
for q in done.data.polygons: q.use_smooth = True
name = KIND if KIND in ("scarf", "shoes") else "hair_" + KIND
for old in [o for o in bpy.data.objects if o.name == name and o != done]: bpy.data.objects.remove(old)
done.name = name; k = coords(done); print("DONE", name, len(k), len(done.data.polygons), k.min(0).round(3), k.max(0).round(3)); bpy.data.libraries.write(os.path.join(STUDIO, name + ".blend"), {done}, fake_user=True)
