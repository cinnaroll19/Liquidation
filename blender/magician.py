"""謝幕魔術師：壓低的高禮帽、裂紋白面具、燕尾服、半身戲院斗篷、背後一扇舊紙牌、長手杖。"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base_rig import *
mat('coat', 0x453f4c, .94); mat('coat2', 0x302b36, .95); mat('trous', 0x333138, .95); mat('vest', 0x5c2a2e, .92); mat('shirt', 0x9a9282, .92); mat('silk', 0x5a5160, .66); mat('capeO', 0x37323f, .95); mat('capeI', 0x6a2a2e, .9)
mat('ivory', 0x9c917b, .78); mat('mask', 0xc9c1ae, .62); mat('crack', 0x3a2f30, .9); mat('brass', 0x9a7a44, .38, .85); mat('steel', 0x8c8c96, .34, .85); mat('hat', 0x3b3642, .9); mat('band', 0x7c2a30, .8); mat('shoe', 0x211c22, .45); mat('glow', 0xa884ff, .5, 0, 1); mat('red', 0x8c2c2c, .85); mat('ink', 0x2a2430, .9); mat('glove', 0xb8b0a0, .88); mat('lace', 0x15121a, .9)
k = Kit(); C = {'Chest': 1}; H = {'Head': 1}
k.loft([oval(z, rx + .010, ry + .010, 14, cy) for z, rx, ry, cy in TORSO], lambda a, b: 'trous' if a < 2 else 'coat', lambda q: tw(TORSO[q][0])); add_legs(k, 'trous', .006); add_boots(k, 'shoe', shaft=.10, toe=1.06); add_arms(k, 'coat', .009, cuff=.006, pad=.016); add_hands(k, 'glove', grip=(.62, 1.35))
add_head(k, hair='hair')
def polar(z, a, g=0.):   # 軀幹表面上的點；a = 從正前方往 +X 的角度
    for (z0, rx0, ry0, c0), (z1, rx1, ry1, c1) in zip(TORSO, TORSO[1:]):
        if z0 <= z <= z1 or z1 == TORSO[-1][0]: t = max(0, min(1, (z - z0) / (z1 - z0))); break
    L = lambda a, b: a + (b - a) * t; e = 2 / 2.3; s, c = math.sin(a), math.cos(a); return V((math.copysign(abs(s) ** e, s) * (L(rx0, rx1) + g), L(c0, c1) - math.copysign(abs(c) ** e, c) * (L(ry0, ry1) + g), z))
R = math.radians
# 襯衫、領巾、背心（底邊兩個尖角）、鈕扣
k.sheet(lambda u, v: polar(1.16 + .315 * v, R(-26 + 52 * u) * (1 - .25 * v), .013), 4, 4, 'shirt', C, .004)
def vest(u, v): a = (u - .5) * 2; bot = .985 - .035 * (1 - abs(abs(a) - .3) / .7); top = 1.33 - .13 * (1 - abs(a)); return polar(bot + (top - bot) * v, R(44 - 14 * v) * a, .0135)
k.sheet(vest, 8, 5, 'vest', lambda u, v: tw(1 + .3 * v), .007)
for z in (1.035, 1.085, 1.135, 1.18): k.box(polar(z, 0, .026), (.014, .008, .014), 'brass', tw(z), bevel=0)
for s in (1, -1): k.loft([[V((s * x, y - .004, z)) for x, y, z in L] for L in ([(.006, -.083, 1.462), (.006, -.083, 1.44), (.006, -.070, 1.44), (.006, -.070, 1.462)], [(.034, -.088, 1.478), (.034, -.088, 1.428), (.034, -.070, 1.428), (.034, -.070, 1.478)], [(.058, -.074, 1.472), (.058, -.074, 1.438), (.054, -.062, 1.438), (.054, -.062, 1.472)])], 'ink', C)
k.box((0, -.090, 1.451), (.020, .018, .026), 'ink', C, bevel=.004)
# 翻領：挺、尖、往外張
for s in (1, -1):
    P = [((.052, 1.478, .024), (.080, 1.482, .030)), ((.078, 1.42, .026), (.130, 1.440, .040)), ((.086, 1.36, .024), (.172, 1.372, .046)), ((.084, 1.28, .022), (.128, 1.268, .034)), ((.066, 1.19, .020), (.098, 1.176, .028)), ((.044, 1.10, .020), (.058, 1.088, .024))]
    def lap(u, v, s=s, P=P):
        i = min(len(P) - 2, int(v * (len(P) - 1))); t = v * (len(P) - 1) - i; a, b = [P[i][j] for j in (0, 1)], [P[i + 1][j] for j in (0, 1)]; q = [[a[j][n] + (b[j][n] - a[j][n]) * t for n in range(3)] for j in (0, 1)]; x, z, g = [q[0][n] + (q[1][n] - q[0][n]) * u for n in range(3)]; p = polar(z, math.asin(min(1, x / .185)), g); return V((x * s, p.y, z))
    k.sheet(lap, 1, 5, 'silk', C, .010)
# 燕尾：前面短、後面長，中間開衩，帶直褶
for s in (1, -1):
    def tail(u, v, s=s):
        u = 1 - u if s > 0 else u
        a = R(52 + 125 * u); hem = .80 - .47 * smooth(.12, .78, u) - .03 * (u > .99); z = 1.085 + (hem - 1.085) * v; f = v ** 1.2; r = .135 + .105 * f + (.012 * f if int(round(u * 10)) % 2 else -.006 * f); return V((s * r * math.sin(a) * (1.02 + .02 * f), .006 - r * math.cos(a) * (.76 + .22 * f), z))
    d = SD[s]; k.sheet(tail, 10, 6, 'coat', lambda u, v, d=d: {'Body': 1 - .42 * v, 'Leg_' + d: .42 * v}, .010, inner='capeI', off=1)
k.tube([(math.sin(a) * .147, .004 - math.cos(a) * .109, 1.082) for a in [R(64 + 232 * i / 12) for i in range(13)]], [(.010, .020)] * 13, 'coat2', {'Body': .6, 'Chest': .4}, n=4, ref=(0, 0, 1), sq=3)
for s in (1, -1):   # 袖口、袖扣
    A = AD[s]; k.tube([WRI[s] - A * .075, WRI[s] - A * .006], [(.056, .052), (.061, .056)], 'coat2', {'ForeArm_' + SD[s]: 1}, n=8, ref=(0, 1, 0)); k.tube([WRI[s] - A * .02, WRI[s] + A * .014], [(.046, .042), (.045, .041)], 'shirt', {'ForeArm_' + SD[s]: 1}, n=8, ref=(0, 1, 0)); k.box(WRI[s] - A * .04 + V((s * .055, -.012, .02)), (.010, .014, .014), 'brass', {'ForeArm_' + SD[s]: 1}, bevel=0)
# 面具：半張裂開的白面具，露出下巴
MR = [r for r in HEAD if 5 < r[0] < 15]
rows = [[p for p in head_ring(z, L, .75)] for z, L in MR]; idx = [8, 9, 10, 11, 0, 1, 2, 3, 4][1:-1]
vs = [r[i] for r in rows for i in idx]; n = len(idx); fs = []; ms = []
for a in range(len(rows) - 1):
    for b in range(n - 1): fs.append((a * n + b, a * n + b + 1, (a + 1) * n + b + 1, (a + 1) * n + b)); eye = a in (2, 3) and b in (1, 4); ms.append('socket' if eye else 'mask')
k.obj(vs, fs, ms, H, solid=.006, off=1)
for a, b in (((.026, 1.722), (.034, 1.694)), ((.034, 1.694), (.022, 1.676)), ((.030, 1.640), (.020, 1.612)), ((.020, 1.612), (.027, 1.592))): k.tube([(a[0], -.107 + abs(a[0]) * .3, a[1]), (b[0], -.110 + abs(b[0]) * .3, b[1])], [.0022, .0018], 'crack', H, n=3, ref=(0, 1, 0))
# 高禮帽：壓到眉眼、微塌、側捲帽簷；整頂往前傾
T = Matrix.Translation(V((0, .008, 1.712))) @ Matrix.Rotation(R(6), 4, 'X') @ Matrix.Rotation(R(-4), 4, 'Y')
hat = lambda r, h, dx=0, dy=0, n=14, ov=1.12: [T @ V((dx + math.sin(i / n * math.tau) * r, dy - math.cos(i / n * math.tau) * r * ov, h)) for i in range(n)]
k.loft([hat(.088, -.004), hat(.087, .05), hat(.083, .11, .004, .006), hat(.087, .165, .010, .014), hat(.098, .215, .018, .026), hat(.093, .226, .018, .026), hat(.058, .210, .020, .030)], lambda a, b: 'band' if a == 0 else 'hat', H, caps=(0, 1))
def brim(u, v): a = u * math.tau; r = .080 + .082 * v; return T @ V((math.sin(a) * r * 1.02, -math.cos(a) * r * (1.12 + .06 * v), .004 + .040 * v * v * math.sin(a) ** 2 - .016 * v * math.cos(a) ** 2))
k.sheet(brim, 16, 2, 'hat', H, .012)
k.tube([T @ V((-.088, -.02, .055)), T @ V((-.128, .005, .15)), T @ V((-.140, .05, .21))], [(.002, .017), (.002, .021), (.001, .004)], 'ink', H, n=4, ref=(1, 0, 0), sq=2)   # 一根舊羽毛
# 半身斗篷（只蓋左肩到背後）＋立領
def cape(u, v):
    u = 1 - u
    a = R(62 + 205 * u); z0 = 1.462 - .055 * smooth(.02, .0, u); hem = .56 - .16 * math.sin(math.pi * min(1, u * 1.1)) + (.05 if int(round(u * 12)) % 3 == 1 else 0); f = v ** .75; z = z0 + (hem - z0) * v; r = .118 + .100 * min(1, v * 5) + .085 * f; r += (.016 if int(round(u * 12)) % 2 else -.012) * v; return V((r * math.sin(a) * (1.0 + .10 * (1 - v)), .022 - r * math.cos(a) * (.74 + .20 * v) + .035 * v, z))
k.sheet(cape, 12, 7, 'capeO', lambda u, v: {'Chest': 1 - smooth(.0, .35, v) * .9, 'BackProp': smooth(.0, .35, v) * .9}, .010, inner='capeI', off=1, part='BackProp')
def collar(u, v): a = R(70 + 220 * u); r = .072 + .052 * v; return V((r * math.sin(a) * 1.05, .026 - r * math.cos(a) * .95, 1.462 + (.115 + .030 * math.sin(math.pi * u)) * v))
k.sheet(collar, 10, 2, 'coat2', C, .009, inner='capeI', off=1)
k.tube([(.110, -.082, 1.415), (.02, -.122, 1.375), (-.095, -.112, 1.40)], [.0045] * 3, 'brass', C, n=4, ref=(0, 0, 1)); k.box((.118, -.086, 1.418), (.034, .014, .034), 'brass', C, rot=Matrix.Rotation(R(45), 3, 'Y'), bevel=.004)
# 背後的紙牌扇：五張破舊大牌
for i, a in enumerate((-58, -30, -3, 24, 51)):
    M = Matrix.Translation(V((.02, .165 + i * .010, 1.27))) @ Matrix.Rotation(R(-12), 4, 'X') @ Matrix.Rotation(R(a), 4, 'Y'); g = lambda x, y, z, M=M: M @ V((x, y, z)); w, h0, h1 = .080, .13, .43; B = {'BackProp': 1}; cut = .05 if i in (1, 3) else .018
    k.obj([g(*p) for y in (-.004, .004) for p in ((-w, y, h0), (w, y, h0), (w, y, h1 - cut), (w - cut, y, h1), (-w + .015, y, h1), (-w, y, h1 - .015))], [(0, 1, 2, 3, 4, 5), (11, 10, 9, 8, 7, 6)] + [(j, (j + 1) % 6, 6 + (j + 1) % 6, 6 + j) for j in range(6)], 'ivory', B, part='BackProp')
    c = 'red' if i % 2 else 'ink'
    for y in (-.0055, .0055):
        k.obj([g(0, y, .305 - .064), g(.038, y, .305), g(0, y, .305 + .064), g(-.038, y, .305)], [(0, 1, 2, 3)], c, B, part='BackProp', solid=.002)
        k.obj([g(-w + .018, y, h1 - .055), g(-w + .032, y, h1 - .037), g(-w + .018, y, h1 - .019) , g(-w + .008, y, h1 - .037)], [(0, 1, 2, 3)], c, B, part='BackProp', solid=.002)
k.box((.02, .178, 1.30), (.13, .06, .10), 'coat2', {'BackProp': 1}, part='BackProp', bevel=.010); k.box((.02, .212, 1.30), (.05, .012, .05), 'brass', {'BackProp': 1}, part='BackProp', rot=Matrix.Rotation(R(45), 3, 'Y'), bevel=.004)
# 手杖（右手）：黑漆長杖、象牙杖尾、銀製鴉首杖頭與一點紫光。沿 -Y 為上
p = PALM[-1] + V((math.cos(ARM_A), 0, -math.sin(ARM_A))) * .030; W = {'Weapon': 1}; at = lambda t, x=0, z=0: p + V((x, -t, z))
k.tube([at(-1.085), at(-.98), at(-.975), at(.36), at(.365), at(.41)], [.011, .013, .0115, .0135, .019, .017], lambda a, b: 'ivory' if a == 0 else 'steel' if a >= 3 else 'lace', W, n=7, part='Weapon', ref=(1, 0, 0), sq=2)
k.tube([at(.40), at(.445, 0, -.004), at(.485, 0, -.022), at(.497, 0, -.062), at(.478, 0, -.115)], [(.018, .018), (.026, .028), (.024, .030), (.013, .018), (.003, .004)], 'steel', W, n=6, part='Weapon', ref=(1, 0, 0), sq=2.2)
for s in (1, -1): k.box(at(.472, .021 * s, -.022), (.010, .013, .013), 'glow', W, part='Weapon', bevel=.002)
for t in (.20, .235): k.tube([at(t), at(t + .014)], [.0185, .0185], 'brass', W, n=7, part='Weapon', ref=(1, 0, 0), sq=2)
# 左手夾三張牌，中間那張帶微光
A = AD[1]; N = V((-math.cos(ARM_A), 0, -math.sin(ARM_A))); q = PALM[1] + A * .035 + N * .030
for i, a in enumerate((-26, 0, 26)):
    d = (A * math.cos(R(a)) + V((0, -1, 0)) * math.sin(R(a))); e = d.cross(N).normalized(); o = q + N * (.004 * i); L = [o + d * (.0 + y) + e * x for x, y in ((-.030, 0), (.030, 0), (.030, .105), (-.030, .105))]; k.obj(L, [(0, 1, 2, 3)], 'ivory', {'Hand_L': 1}, solid=.0025)
    m = o + d * .070; k.obj([m + d * -.026, m + e * .015, m + d * .026, m + e * -.015], [(0, 1, 2, 3)], 'glow' if i == 1 else 'red', {'Hand_L': 1}, solid=.007, off=0)
k.armature(); k.finish('magician')
def pose_idle(k):
    k.pose('Chest', (1, 0, 0), 5); k.pose('Chest', (0, 0, 1), 7); k.pose('Head', (1, 0, 0), 9); k.pose('Head', (0, 0, 1), -8); k.pose('Leg_L', (0, 1, 0), -3); k.pose('Leg_L', (1, 0, 0), -9); k.pose('Shin_L', (1, 0, 0), 9); k.pose('Leg_R', (0, 1, 0), 4); k.pose('Leg_R', (1, 0, 0), 4); k.pose('Foot_R', (1, 0, 0), -4)
    k.pose('Arm_R', (0, 1, 0), 2); k.pose('Arm_R', (1, 0, 0), -10); k.pose('ForeArm_R', (1, 0, 0), -80); k.pose('ForeArm_R', (0, 0, 1), -6); k.pose('Hand_R', (1, 0, 0), -4); k.pose('Arm_L', (0, 1, 0), 10); k.pose('Arm_L', (1, 0, 0), 8); k.pose('ForeArm_L', (1, 0, 0), -52); k.pose('ForeArm_L', (0, 0, 1), -18); k.pose('Hand_L', (1, 0, 0), -30)
def animate(k):
    """待機（呼吸）與走路兩段動作，30 fps，給遊戲端直接播"""
    P = k.arm.pose.bones; sc = bpy.context.scene; sc.render.fps = 30; k.arm.animation_data_create()
    def clip(n, frames, f):
        a = bpy.data.actions.new(n); a.use_fake_user = True; k.arm.animation_data.action = a
        for fr in frames:
            for b in P: b.rotation_mode = 'QUATERNION'; b.rotation_quaternion = (1, 0, 0, 0); b.location = (0, 0, 0)
            f(fr / frames[-1] * math.tau)
            for b in P: b.keyframe_insert('rotation_quaternion', frame=fr)
            P['Body'].keyframe_insert('location', frame=fr)
    def idle(t): pose_idle(k); s = math.sin(t); k.pose('Chest', (1, 0, 0), 1.4 * s); k.pose('Head', (1, 0, 0), -1.0 * s); k.pose('Arm_L', (1, 0, 0), 1.6 * s); k.pose('Arm_R', (1, 0, 0), -1.4 * s); k.pose('BackProp', (1, 0, 0), 1.2 * math.sin(t - .6))
    def walk(t):
        s, c = math.sin(t), math.cos(t); k.pose('Body', (1, 0, 0), 6); k.pose('Chest', (1, 0, 0), 5); k.pose('Chest', (0, 0, 1), 7 * s); k.pose('Head', (0, 0, 1), -7 * s); k.pose('Head', (1, 0, 0), -2)
        for d, q in (('L', 1), ('R', -1)): k.pose('Leg_' + d, (1, 0, 0), -30 * s * q); k.pose('Shin_' + d, (1, 0, 0), 12 + 34 * max(0, c * q)); k.pose('Foot_' + d, (1, 0, 0), -6 + 8 * s * q)
        k.pose('Arm_L', (0, 1, 0), 10); k.pose('Arm_L', (1, 0, 0), 24 * s); k.pose('ForeArm_L', (1, 0, 0), -34); k.pose('Arm_R', (1, 0, 0), -10 - 7 * s); k.pose('ForeArm_R', (1, 0, 0), -80); k.pose('BackProp', (1, 0, 0), 12 + 3 * math.cos(2 * t)); P['Body'].location = (0, .018 * math.cos(2 * t) - .012, 0)
    def bow(t):   # 謝幕：左手撫胸、彎腰、停住、起身
        p = t / math.tau; h = smooth(0, .18, p) * (1 - smooth(.80, 1, p)); b = smooth(.12, .36, p) * (1 - smooth(.64, .90, p)); pose_idle(k)
        k.pose('Chest', (1, 0, 0), 34 * b); k.pose('Head', (1, 0, 0), 10 * b); k.pose('Arm_R', (1, 0, 0), -34 * b); k.pose('Arm_L', (1, 0, 0), -16 * h); k.pose('Arm_L', (0, 0, 1), -20 * h); k.pose('ForeArm_L', (1, 0, 0), -38 * h); k.pose('ForeArm_L', (0, 0, 1), -52 * h); k.pose('Hand_L', (1, 0, 0), 20 * h); k.pose('BackProp', (1, 0, 0), -8 * b)
    clip('Bow', list(range(0, 91, 6)), bow)
    clip('Idle', [0, 15, 30, 45, 60], idle); clip('Walk', [0, 3, 6, 9, 12, 15, 18, 21, 24], walk)
if __name__ == '__main__':
    print('魔術師面數', k.tris, '合計', sum(k.tris.values())); animate(k)
    bpy.ops.object.select_all(action='DESELECT')
    for o in [k.arm, *k.out.values()]: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=HERE + '/magician.glb', export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_vertex_color='ACTIVE', export_animation_mode='ACTIONS', export_optimize_animation_size=True); os.system(f'"{sys.executable}" "{HERE}/shrink_glb.py" "{HERE}/magician.glb" "{HERE}/magician.glb"')
    k.arm.animation_data.action = None
    for b in k.arm.pose.bones: b.rotation_quaternion = (1, 0, 0, 0); b.location = (0, 0, 0)
    pose_idle(k); bpy.ops.wm.save_as_mainfile(filepath=HERE + '/magician.blend')
    shots(HERE + '/mag', scale=2.34, mid=1.03); strip(HERE + '/mag', HERE + '/mag.png')
    c = bpy.context.scene.camera; c.data.ortho_scale = .72; d = V((math.sin(R(28)) , -math.cos(R(28)), .12)).normalized(); c.location = V((0, -.05, 1.66)) + d * 4; c.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); bpy.data.objects['Studio'].rotation_euler = (0, 0, R(28)); sc = bpy.context.scene; sc.render.resolution_x = sc.render.resolution_y = 760; sc.render.filepath = HERE + '/face.png'; bpy.ops.render.render(write_still=True)
