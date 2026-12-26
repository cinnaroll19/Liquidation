"""共用成人素體與工具。座標：Blender Z 朝上，角色面向 -Y，腳底 Z=0。單獨執行會輸出素體四視圖。"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector as V, Matrix, Quaternion
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__))
# —— 人體錨點（公尺）：1.78 m、7 頭身、腿長 49% ——
HEIGHT = 1.78; ANKLE_Z, KNEE_Z, HIP_Z, WAIST_Z, CHEST_Z, SHOULDER_Z, NECK_Z, CHIN_Z, HEAD_TOP_Z = .085, .485, .875, 1.075, 1.30, 1.445, 1.495, 1.527, 1.78
SHOULDER_W, HIP_W = .37, .17   # 兩肩關節、兩髖關節的間距
ARM_A = math.radians(24); UPPER, FORE, HAND = .295, .265, .17
AD = {s: V((math.sin(ARM_A) * s, 0, -math.cos(ARM_A))) for s in (1, -1)}      # 手臂方向；+1 = 左手（+X）
SHO = {s: V((SHOULDER_W / 2 * s, .012, SHOULDER_Z - .012)) for s in (1, -1)}
ELB = {s: SHO[s] + AD[s] * UPPER for s in SHO}; WRI = {s: ELB[s] + AD[s] * FORE for s in SHO}; PALM = {s: WRI[s] + AD[s] * .075 for s in SHO}
HIP = {s: V((HIP_W / 2 * s, 0, HIP_Z)) for s in (1, -1)}; KNE = {s: V((.09 * s, -.012, KNEE_Z)) for s in HIP}; ANK = {s: V((.098 * s, .02, ANKLE_Z)) for s in HIP}
SD = {1: 'L', -1: 'R'}
PAL = {}      # 名稱 -> (sRGB, 粗糙度, 金屬度, 自發光倍率)
def mat(n, rgb, rough=.93, metal=0., glow=0.): PAL[n] = (rgb, rough, metal, glow); return n
mat('skin', 0xa88a76, .78); mat('skin2', 0x86685a, .8); mat('socket', 0x17121a, .95); mat('suit', 0x5a5a60); mat('suit2', 0x46464e); mat('boot', 0x2a2422, .66); mat('hair', 0x2a2420, .85)
def smooth(a, b, x): t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t)
class Kit:
    def __init__(s): bpy.ops.wm.read_factory_settings(use_empty=True); s.parts = {}; s.arm = None
    def obj(s, verts, faces, m, w, part='Body', solid=0, bevel=0, inner=None, off=0., close=False):
        """m：單一材質或每面材質；w：骨頭名、dict，或 頂點索引 -> dict。solid = 布料厚度，inner = 內裡材質"""
        ms = m if isinstance(m, list) else [m] * len(faces); names = list(dict.fromkeys(ms + ([inner] if inner else [])))
        me = bpy.data.meshes.new('p'); me.from_pydata([tuple(v) for v in verts], [], faces)
        for n in names: me.materials.append(bpy.data.materials.get(n) or bpy.data.materials.new(n))
        for p, n in zip(me.polygons, ms): p.material_index = names.index(n)
        o = bpy.data.objects.new('p', me); bpy.context.scene.collection.objects.link(o)
        f = w if callable(w) else (lambda i: w if isinstance(w, dict) else {w: 1})
        for i in range(len(verts)):
            for b, k in f(i).items():
                if k > .001: (o.vertex_groups.get(b) or o.vertex_groups.new(name=b)).add([i], k, 'REPLACE')
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        if close or not solid: bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
        if solid:
            q = o.modifiers.new('s', 'SOLIDIFY'); q.thickness = solid; q.offset = off; q.use_even_offset = True; q.use_quality_normals = True
            if inner: q.material_offset = names.index(inner) - 0 if len(set(ms)) == 1 else 0
        if bevel: q = o.modifiers.new('b', 'BEVEL'); q.width = bevel; q.segments = 1; q.limit_method = 'ANGLE'; q.angle_limit = math.radians(40)
        s.parts.setdefault(part, []).append(o); return o
    def loft(s, rings, m, w, caps=(1, 1), **k):
        """rings：等長的點列；m 可為 (列, 行)->材質；w 可為 列 -> dict"""
        n = len(rings[0]); vs = [p for r in rings for p in r]; fs = []; ms = []
        for a in range(len(rings) - 1):
            for b in range(n): fs.append((a * n + b, a * n + (b + 1) % n, (a + 1) * n + (b + 1) % n, (a + 1) * n + b)); ms.append(m(a, b) if callable(m) else m)
        for c, a in ((caps[0], 0), (caps[1], len(rings) - 1)):
            if c: fs.append(tuple(a * n + b for b in range(n))); ms.append(m(min(a, len(rings) - 2), 0) if callable(m) else m)
        return s.obj(vs, fs, ms, (lambda i: w(i // n)) if callable(w) else w, **k)
    def tube(s, path, rad, m, w, n=8, ref=(1, 0, 0), sq=2.4, turn=.5, **k): return s.loft([ring(path, i, rad[i], n, V(ref), sq, turn) for i in range(len(path))], m, w, **k)
    def sheet(s, f, nu, nv, m, w, solid=.008, **k):
        """f(u,v) 0..1 的布片，w 可為 (u,v)->dict，m 可為 (u,v)->材質"""
        vs = [V(f(i / nu, j / nv)) for j in range(nv + 1) for i in range(nu + 1)]; fs = []; ms = []
        for j in range(nv):
            for i in range(nu): a = j * (nu + 1) + i; fs.append((a, a + 1, a + nu + 2, a + nu + 1)); ms.append(m((i + .5) / nu, (j + .5) / nv) if callable(m) else m)
        return s.obj(vs, fs, ms, (lambda i: w((i % (nu + 1)) / nu, (i // (nu + 1)) / nv)) if callable(w) else w, solid=solid, **k)
    def box(s, c, size, m, w, rot=None, bevel=.004, taper=1, **k):
        R = rot or Matrix.Identity(3); vs = [V(c) + R @ V((x * size[0] / 2 * (taper if z > 0 else 1), y * size[1] / 2 * (taper if z > 0 else 1), z * size[2] / 2)) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
        return s.obj(vs, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, w, bevel=bevel, **k)
    def armature(s, extra=()):
        a = bpy.data.armatures.new('Rig'); o = bpy.data.objects.new('Rig', a); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT')
        B = [('Body', (0, .01, HIP_Z), (0, .01, WAIST_Z), None), ('Chest', (0, .01, WAIST_Z), (0, .012, SHOULDER_Z), 'Body'), ('Head', (0, .012, NECK_Z), (0, 0, HEAD_TOP_Z), 'Chest'), ('BackProp', (0, .11, SHOULDER_Z), (0, .16, WAIST_Z), 'Chest')]
        for q in (1, -1):
            d = SD[q]; B += [('Arm_' + d, SHO[q], ELB[q], 'Chest'), ('ForeArm_' + d, ELB[q], WRI[q], 'Arm_' + d), ('Hand_' + d, WRI[q], WRI[q] + AD[q] * HAND, 'ForeArm_' + d), ('Leg_' + d, HIP[q], KNE[q], 'Body'), ('Shin_' + d, KNE[q], ANK[q], 'Leg_' + d), ('Foot_' + d, ANK[q], ANK[q] + V((0, -.14, -.05)), 'Shin_' + d)]
        B += [('Weapon', PALM[-1], PALM[-1] + V((0, -.2, 0)), 'Hand_R')] + list(extra)
        for n, h, t, p in B:
            b = a.edit_bones.new(n); b.head = h; b.tail = t; b.roll = 0
            if p: b.parent = a.edit_bones[p]
        bpy.ops.object.mode_set(mode='OBJECT'); s.arm = o; return o
    def finish(s, name, rays=40, seed=3):
        """套用修改器、合併成各部件、銳邊、把配色×AO×高度漸層×刷痕烤進頂點色；粗糙度／金屬／自發光走一張小色票貼圖"""
        dg = bpy.context.evaluated_depsgraph_get(); out = {}; names = list(PAL); random.seed(seed); shared = palette(names)
        for part, L in s.parts.items():
            bm = bmesh.new(); mats = []; groups = []; dl = bm.verts.layers.deform.verify()
            for o in L:
                e = o.evaluated_get(dg); me = bpy.data.meshes.new_from_object(e, depsgraph=dg); gm = [g.name for g in o.vertex_groups]
                for g in gm:
                    if g not in groups: groups.append(g)
                t = bmesh.new(); t.from_mesh(me); tl = t.verts.layers.deform.verify(); mp = {}
                for v in t.verts:
                    q = bm.verts.new(v.co); mp[v] = q; tot = sum(v[tl].values()) or 1
                    for g, k in v[tl].items(): q[dl][groups.index(gm[g])] = k / tot
                for f in t.faces:
                    n = me.materials[f.material_index].name
                    if n not in mats: mats.append(n)
                    try: q = bm.faces.new([mp[v] for v in f.verts]); q.material_index = mats.index(n)
                    except ValueError: pass
                t.free(); bpy.data.objects.remove(o)
            bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
            me = bpy.data.meshes.new(part); bm.to_mesh(me); bm.free(); me['pal'] = mats; ob = bpy.data.objects.new(part, me); bpy.context.scene.collection.objects.link(ob)
            for g in groups: ob.vertex_groups.new(name=g)
            me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(35)); out[part] = ob
        # AO：整個角色一起算
        tv = []; tf = []
        for ob in out.values(): b = len(tv); tv += [v.co.copy() for v in ob.data.vertices]; tf += [tuple(b + i for i in p.vertices) for p in ob.data.polygons]
        tree = BVHTree.FromPolygons(tv, tf); dirs = []
        for i in range(rays): z = 1 - (i + .5) / rays; a = i * 2.39996; r = math.sqrt(1 - z * z); dirs.append(V((math.cos(a) * r, math.sin(a) * r, z)))
        top = max(v.z for v in tv)
        for part, ob in out.items():
            me = ob.data; col = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER'); uv = me.uv_layers.new(name='UV'); pal = list(me['pal']); cache = {}
            for p in me.polygons:
                n = pal[p.material_index]; rgb, _, _, glow = PAL[n]; base = [((rgb >> k & 255) / 255) for k in (16, 8, 0)]; j = 1 + random.uniform(-.055, .055); u = (names.index(n) + .5) / len(names)
                for li in p.loop_indices:
                    l = me.loops[li]; v = me.vertices[l.vertex_index].co; nn = me.corner_normals[li].vector; key = (l.vertex_index, round(nn.x, 1), round(nn.y, 1), round(nn.z, 1))
                    if key not in cache:
                        q = nn.to_track_quat('Z', 'Y'); c = (v * .85 + p.center * .15) + nn * .004; h = 0
                        for d in dirs:
                            t = tree.ray_cast(c, q @ d, .22)
                            if t[0] is not None: h += 1 - .5 * t[3] / .22
                        cache[key] = 1 - h / rays
                    ao = .34 + .66 * cache[key] ** 1.1; g = .8 + .26 * smooth(.05, 1.5, v.z); up = 1 + .1 * nn.z; k = 1 if glow else ao * g * up * j
                    cool = 1 - ao; c3 = [min(1, base[0] * k), min(1, base[1] * k), min(1, base[2] * k * (1 + .12 * cool))]; col.data[li].color_srgb = (*c3, 1); uv.data[li].uv = (u, .5)
                p.material_index = 0
            me.materials.clear(); me.materials.append(shared); me.color_attributes.active_color = col; me.color_attributes.render_color_index = 0; del me['pal']
            ob.parent = s.arm; q = ob.modifiers.new('Armature', 'ARMATURE'); q.object = s.arm
        s.out = out; s.tris = {k: sum(len(p.vertices) - 2 for p in o.data.polygons) for k, o in out.items()}; return out
    def pose(s, bone, axis, deg, more=True):
        b = s.arm.pose.bones[bone]; b.rotation_mode = 'QUATERNION'; R = b.bone.matrix_local.to_3x3().to_quaternion(); q = R.inverted() @ Quaternion(V(axis), math.radians(deg)) @ R; b.rotation_quaternion = (q @ b.rotation_quaternion) if more else q
def ring(path, i, r, n, ref, sq, turn):
    p = V(path[i]); a = V(path[max(0, i - 1)]); b = V(path[min(len(path) - 1, i + 1)]); t = (b - a).normalized(); u = (ref - t * ref.dot(t)).normalized(); w = t.cross(u); ru, rv = r if isinstance(r, tuple) else (r, r); out = []
    for k in range(n):
        g = (k + turn) / n * math.tau; c, s = math.cos(g), math.sin(g); e = 2 / sq; out.append(p + u * (math.copysign(abs(c) ** e, c) * ru) + w * (math.copysign(abs(s) ** e, s) * rv))
    return out
def oval(z, rx, ry, n=16, cy=0., cx=0., sq=2.3, f=None):
    """水平截面；k=0 在正前方（-Y），往 +X 繞"""
    out = []
    for k in range(n):
        g = k / n * math.tau; s, c = math.sin(g), math.cos(g); e = 2 / sq; m = f(g) if f else 1; out.append(V((cx + math.copysign(abs(s) ** e, s) * rx * m, cy - math.copysign(abs(c) ** e, c) * ry * m, z)))
    return out
def palette(names):
    n = len(names); old = bpy.data.materials.get('Hero'); m = bpy.data.materials.new('Hero'); m.use_nodes = True; m.use_backface_culling = True; t = m.node_tree; N = t.nodes; bs = next(x for x in N if x.type == 'BSDF_PRINCIPLED')
    def img(k, f):
        i = bpy.data.images.new(k, n, 1, alpha=False); i.colorspace_settings.name = 'Non-Color' if k == 'orm' else 'sRGB'; px = []
        for q in names: px += [*f(PAL[q]), 1]
        i.pixels = px; i.pack(); x = N.new('ShaderNodeTexImage'); x.image = i; x.interpolation = 'Closest'; return x
    o = img('orm', lambda q: (1, q[1], q[2])); s = N.new('ShaderNodeSeparateColor'); t.links.new(o.outputs[0], s.inputs[0]); t.links.new(s.outputs[1], bs.inputs['Roughness']); t.links.new(s.outputs[2], bs.inputs['Metallic'])
    e = img('emi', lambda q: [((q[0] >> k & 255) / 255) * min(1, q[3]) for k in (16, 8, 0)]); t.links.new(e.outputs[0], bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value = 1.0
    c = N.new('ShaderNodeVertexColor'); c.layer_name = 'Col'; t.links.new(c.outputs[0], bs.inputs['Base Color']); return m
# —— 人體部件 ——
HEAD = [(0, [(0, -7.4), (1.3, -7.2), (2.3, -6.2), (3.1, -4.4), (3.7, -1), (3.4, 2.4), (0, 3.6)]), (1.6, [(0, -9.3), (1.7, -9), (2.9, -7.7), (4.6, -4.6), (5.6, -.8), (4.9, 3.6), (0, 5.4)]),
 (4.1, [(0, -9.5), (1.6, -9.2), (3.3, -7.8), (5.5, -4.7), (6.5, -.4), (5.8, 4.6), (0, 7)]), (6.3, [(0, -10.1), (1.6, -9.6), (3.4, -8.1), (5.9, -5.2), (6.9, 0), (6.4, 5.4), (0, 8.4)]),
 (7.7, [(0, -12), (1.6, -9.9), (3.3, -8.5), (6.3, -5.9), (7.1, 0), (6.9, 5.8), (0, 9.2)]), (10.1, [(0, -11.1), (1.2, -9.6), (3.5, -9), (6.8, -6.5), (7.4, .2), (7.4, 6.2), (0, 9.9)]),
 (12.1, [(0, -9.7), (1.3, -7.9), (3.3, -7.2), (6.2, -6.1), (7.4, .2), (7.7, 6.4), (0, 10.2)]), (14.1, [(0, -10.2), (1.6, -10), (3.7, -9.5), (6.4, -7), (7.4, .2), (7.8, 6.4), (0, 10.3)]),
 (18.2, [(0, -9.5), (2, -9.3), (4.1, -8.3), (6.3, -5.8), (7.3, .2), (7.5, 6), (0, 9.9)]), (22.2, [(0, -7.2), (1.9, -7), (3.5, -6.2), (5.1, -4), (5.9, .3), (5.6, 4.6), (0, 7.5)]), (25.3, [(0, -2.6), (.8, -2.5), (1.5, -2), (2.1, -1), (2.3, .7), (1.9, 2.5), (0, 3.2)])]
def head_ring(z, L, off=0., K=1.):
    P = [(x + (off if x else 0), y - off if y < 0 else y + off) for x, y in L]; P = P + [(-x, y) for x, y in P[-2:0:-1]]; return [V((x * .01 * K, y * .01 * K - .004, CHIN_Z + z * .01 * K)) for x, y in P]
def add_head(k, skin='skin', dark='skin2', hair=None):
    R = [head_ring(*r) for r in HEAD]; n = 12
    def m(a, b):
        c = min(b, 11 - b)
        if a in (5, 6) and c in (1, 2): return 'socket'
        if hair and (a >= 8 or (a >= 5 and c >= 4)): return hair
        return dark if a <= 2 and c >= 2 or a == 0 else skin
    k.loft(R, m, 'Head'); k.tube([(0, .022, 1.44), (0, .014, 1.50), (0, .004, 1.565)], [(.064, .062), (.053, .056), (.05, .055)], dark, lambda r: {'Chest': 1} if r == 0 else {'Head': 1}, n=8)
    for s in (1, -1): k.box((.0735 * s, .014, CHIN_Z + .104), (.010, .030, .052), dark, 'Head', rot=Matrix.Rotation(math.radians(-14 * s), 3, 'Z'), bevel=0)
TORSO = [(.835, .118, .098, 0), (.90, .160, .112, .004), (.98, .150, .102, .004), (1.075, .126, .088, .004), (1.17, .144, .098, .004), (1.29, .172, .112, .004), (1.37, .182, .108, .012), (1.43, .176, .088, .016), (1.468, .118, .070, .020), (1.502, .064, .062, .018)]
def tw(z): c = smooth(WAIST_Z - .06, WAIST_Z + .1, z); return {'Body': 1 - c, 'Chest': c}
def add_torso(k, m='suit', grow=0., n=16): k.loft([oval(z, rx + grow, ry + grow, n, cy) for z, rx, ry, cy in TORSO], m, lambda r: tw(TORSO[r][0]))
def add_legs(k, m='suit2', g=0., knee=1.):
    for s in (1, -1):
        d = SD[s]; P = [HIP[s] + V((0, .005, .02)), HIP[s] + V((0, 0, -.09)), HIP[s].lerp(KNE[s], .6), KNE[s] + V((0, 0, .05)), KNE[s] + V((0, -.004, -.045)), KNE[s].lerp(ANK[s], .36) + V((0, .014, 0)), KNE[s].lerp(ANK[s], .75), ANK[s] + V((0, 0, .015))]
        W = [{'Body': .7, 'Leg_' + d: .3}, {'Body': .2, 'Leg_' + d: .8}, {'Leg_' + d: 1}, {'Leg_' + d: .7, 'Shin_' + d: .3}, {'Leg_' + d: .25, 'Shin_' + d: .75}] + [{'Shin_' + d: 1}] * 3
        k.tube(P, [(.084 + g, .100 + g), (.086 + g, .100 + g), (.071 + g, .080 + g), ((.056 + g) * knee, (.062 + g) * knee), ((.053 + g) * knee, (.058 + g) * knee), (.055 + g, .064 + g), (.044 + g, .050 + g), (.043 + g, .048 + g)], m, lambda r, W=W: W[r], n=8)
def add_boots(k, m='boot', shaft=.2, sole='boot', toe=1.):
    for s in (1, -1):
        d = SD[s]; x = ANK[s].x; Y = [(.092, .030, .062, .0), (.075, .038, .085, 0), (.02, .042, .115, 0), (-.045, .043, .082, 0), (-.11, .046, .056, 0), (-.165 * toe, .036, .040, 0), (-.20 * toe, .014, .026, .006)]
        k.loft([[V((x + a * s, y, z)) for a, z in ((-w, b), (-w, h * .55), (-w * .55, h), (w * .55, h), (w, h * .55), (w * 1.02, b))] for y, w, h, b in Y], m, {'Foot_' + d: 1})
        k.tube([ANK[s] + V((0, -.004, -.045)), ANK[s] + V((0, .002, shaft * .4)), ANK[s] + V((0, 0, shaft))], [(.044, .058), (.052, .062), (.063, .073)], m, lambda r, d=d: {'Foot_' + d: 1} if r == 0 else {'Shin_' + d: 1}, n=8)
def add_arms(k, m='suit', g=0., cuff=0., pad=0.):
    for s in (1, -1):
        d = SD[s]; A = AD[s]; P = [SHO[s] + V((-.075 * s, 0, .004)), SHO[s] + V((-.012 * s, 0, .002 + pad * .5)), SHO[s] + V((.020 * s, 0, -.030)), SHO[s] + A * .13, SHO[s] + A * .22, ELB[s] - A * .025, ELB[s] + A * .03, ELB[s] + A * .11, WRI[s] - A * .02]
        W = [{'Chest': 1}, {'Chest': .6, 'Arm_' + d: .4}, {'Chest': .15, 'Arm_' + d: .85}, {'Arm_' + d: 1}, {'Arm_' + d: 1}, {'Arm_' + d: .7, 'ForeArm_' + d: .3}, {'Arm_' + d: .25, 'ForeArm_' + d: .75}, {'ForeArm_' + d: 1}, {'ForeArm_' + d: 1}]
        k.tube(P, [(.060 + g, .050 + g), (.070 + g, .050 + g + pad), (.067 + g, .054 + g + pad * .6), (.056 + g, .050 + g), (.050 + g, .044 + g), (.046 + g, .042 + g), (.045 + g, .041 + g), (.046 + g, .042 + g), (.035 + g + cuff, .031 + g + cuff)], m, lambda r, W=W: W[r], n=8, ref=(0, 1, 0))
def add_hands(k, m='skin', grip=(1, 1)):
    """手掌朝身體；grip 越大手指彎越多。握持軸 = Y"""
    for i, s in enumerate((1, -1)):
        A = AD[s]; N = V((-s * math.cos(ARM_A), 0, -math.sin(ARM_A))); w = {'Hand_' + SD[s]: 1}; Y = V((0, 1, 0)); g = grip[i]; W = WRI[s]
        k.tube([W - A * .012, W + A * .03, W + A * .082], [(.021, .028), (.019, .038), (.017, .042)], m, w, n=6, ref=N, turn=0)
        a = W + A * .078
        for y, sc in ((-.028, .94), (-.0095, 1), (.0095, .97), (.028, .86)):
            p = a + Y * y; L = [p]; ang = 0
            for q in (.036, .028, .022): ang += math.radians(58) * g; L.append(L[-1] + (A * math.cos(ang) + N * math.sin(ang)) * q * sc)
            k.tube(L, [.0105, .0100, .0090, .0070], m, w, n=4, ref=Y, turn=.5, sq=2)
        t = W + A * .028 + V((0, -.030, 0)); k.tube([t, t + A * .026 + V((0, -.020, 0)) + N * .010, t + A * .050 + V((0, -.020, 0)) + N * (.016 + .018 * g)], [.0135, .0115, .0085], m, w, n=5)
# —— 輸出 ——
VIEWS = {'front': (0, 0), 'side': (90, 0), 'back': (180, 0), 'iso45': (35, 45)}
def studio(res=(620, 980), samples=32):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = True; s.render.resolution_x, s.render.resolution_y = res; s.view_settings.view_transform = 'Standard'; s.render.film_transparent = False
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.10, .115, .14, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.15
    rig = bpy.data.objects.new('Studio', None); s.collection.objects.link(rig)
    for n, loc, e, size, c in (('key', (-2.4, -3, 4.2), 330, 1.6, (1, .90, .78)), ('fill', (3.4, -1.6, 2), 60, 3, (.62, .76, 1)), ('rim', (1.8, 3.2, 3.4), 300, 1.2, (.66, .78, 1))):
        l = bpy.data.lights.new(n, 'AREA'); l.energy = e; l.size = size; l.color = c; o = bpy.data.objects.new(n, l); s.collection.objects.link(o); o.location = loc; o.rotation_euler = (V((0, 0, 1)) - V(loc)).to_track_quat('-Z', 'Y').to_euler(); o.parent = rig
    me = bpy.data.meshes.new('g'); me.from_pydata([(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], [], [(0, 1, 2, 3)]); g = bpy.data.objects.new('Ground', me); s.collection.objects.link(g); m = bpy.data.materials.new('gm'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.075, .08, .09, 1); me.materials.append(m)
    c = bpy.data.objects.new('Cam', bpy.data.cameras.new('c')); s.collection.objects.link(c); s.camera = c; c.data.type = 'ORTHO'; return rig, c
def shots(folder, scale=2.12, mid=.97, views=VIEWS):
    rig, c = studio(); os.makedirs(folder, exist_ok=True)
    for n, (az, el) in views.items():
        a, e = math.radians(az), math.radians(el); d = V((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))); t = V((0, 0, mid)); c.location = t + d * 6; c.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); c.data.ortho_scale = scale; rig.rotation_euler = (0, 0, a)
        bpy.context.scene.render.filepath = os.path.join(folder, n + '.png'); fd = os.dup(1); nul = os.open(os.devnull, os.O_WRONLY); os.dup2(nul, 1); bpy.ops.render.render(write_still=True); os.dup2(fd, 1); os.close(nul); os.close(fd)
def strip(folder, out, views=VIEWS):
    from PIL import Image; I = [Image.open(os.path.join(folder, n + '.png')).convert('RGB') for n in views]; w, h = I[0].size; R = Image.new('RGB', (w * len(I), h))
    for i, m in enumerate(I): R.paste(m, (i * w, 0))
    R.save(out)
def stance(k):
    """自然站姿：重心微偏、肩膀下沉、頭略低"""
    k.pose('Chest', (1, 0, 0), 3); k.pose('Chest', (0, 0, 1), -4); k.pose('Head', (1, 0, 0), 5); k.pose('Leg_L', (0, 1, 0), -3); k.pose('Leg_L', (1, 0, 0), -7); k.pose('Shin_L', (1, 0, 0), 8); k.pose('Leg_R', (0, 1, 0), 3); k.pose('Leg_R', (1, 0, 0), 3)
    for q in (1, -1): d = SD[q]; k.pose('Arm_' + d, (0, 1, 0), 13 * q); k.pose('Arm_' + d, (1, 0, 0), 4); k.pose('ForeArm_' + d, (1, 0, 0), -16)
if __name__ == '__main__':
    k = Kit(); add_torso(k); add_legs(k); add_boots(k); add_arms(k); add_hands(k, grip=(.35, .35)); add_head(k, hair='hair'); k.armature(); k.finish('base'); print('素體面數', k.tris, '合計', sum(k.tris.values()), '頭身比 %.2f' % (HEIGHT / (HEAD_TOP_Z - CHIN_Z)), '腿長 %.0f%%' % (HIP_Z / HEIGHT * 100)); stance(k); shots(HERE + '/base'); strip(HERE + '/base', HERE + '/base.png'); bpy.ops.wm.save_as_mainfile(filepath=HERE + '/base_rig.blend')
