# 수동변속기 입력축 엔드플레이 연습 장치: 받침대에 물려 세운 변속기(뒤 뚜껑을 벗긴 상태) + 지렛대로 끼운 드라이버 — Blender 5.x 화면 없이 실행.
#   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python scripts/blender/build_mt_endplay.py -- <출력.glb>
# 사진 17·18·25(세운 변속기, 케이스 윗면의 자석 받침, 입력축 끝에 수직으로 댄 다이얼 게이지)의 일반적인 모양이다. 실측 아님, 상표·글자 없음.
# 노드: MtEndplay(뿌리 = 작업대 윗면) > Cradle(초록 받침대), Case(클러치 하우징 + 케이스 + 시프트 포크), OutputShaft,
#       InputShaft(위아래로 움직인다), Lever(드라이버, 원점 = 받치는 점), MeasurePoint(입력축 끝 면에서 게이지가 닿는 점, 축이 내려가 있을 때),
#       GaugeBasePoint(자석 받침 바닥이 놓이는 케이스 윗면).
# 두 점의 사이는 dial-gauge.glb(pose=v)의 받침 ~ 접촉점 사이에 맞춘다: 가로 160 mm, 세로 73.5 mm + 미리 눌림 1 mm(build_dial_gauge.py).
# Blender 좌표: Z 위, 입력축 = Z축(x=y=0), 학생이 보는 쪽 = −X, 자석 받침 = −Y쪽. three 좌표는 (x, z, −y). 길이 m.
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix, Quaternion

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'mt-endplay.glb'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------- 치수 ----------------
T = 0.400                                  # 케이스 윗면 높이
CONTACT = Vector((0.0, 0.012, T + 0.0745))  # 입력축 끝 고리 면 가운데(자석 받침에서 먼 쪽)
BASE_PT = Vector((CONTACT.x - 0.011, CONTACT.y - 0.160, T))   # 게이지 받침 가운데(측정축은 눈금판보다 11 mm 뒤)
OUT_AXIS = Vector((0.055, 0.055, 0))        # 출력축 자리
MODULE = 2 * OUT_AXIS.length / (37 + 30)    # 5단 기어 한 쌍(37잇·30잇)이 맞물리는 모듈
JOINT = 0.190                               # 클러치 하우징과 케이스가 만나는 높이
LEVER_DIR = Vector((-0.10, 1.0, 0)).normalized()   # 드라이버가 기운 쪽(학생이 볼 때 왼편 바깥)
LEVER_XY = Vector((-0.012, 0.107, 0))              # 가까이 볼 때 손잡이가 눈금판 왼쪽에 보이는 자리
LEVER_LEAN = math.radians(3)

def lin(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

def material(name, color, metal=0.0, rough=0.5):
    m = bpy.data.materials.new(name)
    if m.node_tree is None: m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*lin(color), 1)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    return m

M = {
    'StandGreen': material('StandGreen', '#7db8a0', rough=0.5),
    'CastAlu': material('CastAlu', '#a3a7a9', metal=0.55, rough=0.55),
    'CastEdge': material('CastEdge', '#adb1b3', metal=0.65, rough=0.45),      # 깎은 면(윗면·플랜지)
    'CastDark': material('CastDark', '#6f7376', metal=0.5, rough=0.65),
    'GearSteel': material('GearSteel', '#8d9296', metal=0.95, rough=0.32),
    'Steel': material('Steel', '#c3c8cc', metal=1.0, rough=0.24),
    'Brass': material('Brass', '#b08d4a', metal=0.9, rough=0.38),
    'Bolt': material('Bolt', '#5b5148', metal=0.8, rough=0.45),
    'Black': material('Black', '#17181a', rough=0.5),
    'GripGreen': material('GripGreen', '#2fae3f', rough=0.45),
}

# ---------------- 만드는 도구 ----------------
def mesh(verts, faces, mat, sharp=35):
    """점·면으로 물체를 만든다. 면은 바깥을 보게 맞추고, 꺾인 모서리(sharp도 넘게)만 또렷하게 둔다"""
    me = bpy.data.meshes.new('part'); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(sharp))
    me.materials.append(M[mat])
    ob = bpy.data.objects.new('part', me); scene.collection.objects.link(ob)
    return ob

AXES = {'Z': Matrix.Identity(3), 'X': Matrix(((0, 0, 1), (0, 1, 0), (-1, 0, 0))), 'Y': Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))}

def rings(sections, mat, loop=False, sharp=35):
    """같은 수의 점을 가진 고리들을 차례로 잇는다. loop면 끝과 처음을 잇고(고리 모양), 아니면 양 끝을 막는다"""
    n = len(sections[0]); vs = [p for s in sections for p in s]; fs = []
    k = len(sections)
    for a in range(k if loop else k - 1):
        b = (a + 1) % k
        fs += [(a * n + i, a * n + (i + 1) % n, b * n + (i + 1) % n, b * n + i) for i in range(n)]
    if not loop: fs += [tuple(range(n))[::-1], tuple((k - 1) * n + i for i in range(n))]
    return mesh(vs, fs, mat, sharp)

def lathe(mat, prof, at=(0, 0, 0), axis='Z', segs=40, loop=False, phase=0.0):
    """돌림 모양: prof = [(반지름, 축 방향 자리)]"""
    R, o = AXES[axis], Vector(at)
    return rings([[o + R @ Vector((r * math.cos(2 * math.pi * i / segs + phase), r * math.sin(2 * math.pi * i / segs + phase), z)) for i in range(segs)] for r, z in prof], mat, loop)

def cyl(mat, r, z0, z1, at=(0, 0, 0), axis='Z', segs=24, bevel=0.0):
    b = bevel
    return lathe(mat, [(r - b, z0), (r, z0 + b), (r, z1 - b), (r - b, z1)] if b else [(r, z0), (r, z1)], at, axis, segs)

def hexa(r, z0, z1, at, axis='Z'):
    return lathe('Bolt', [(r, z0), (r * 0.94, z1)], at, axis, 6)

def box(mat, size, at, bevel=0.002):
    x, y, z = (s / 2 for s in size); o = Vector(at)
    if not bevel: return rings([[o + Vector((sx * x, sy * y, zz)) for sx, sy in ((1, -1), (1, 1), (-1, 1), (-1, -1))] for zz in (-z, z)], mat)
    b = min(bevel, x * 0.9, y * 0.9, z * 0.9)
    def loop_(ix, iy, zz):   # 모서리를 깎은 네모
        return [o + Vector(p) for p in ((ix, -iy + b, zz), (ix, iy - b, zz), (ix - b, iy, zz), (-ix + b, iy, zz), (-ix, iy - b, zz), (-ix, -iy + b, zz), (-ix + b, -iy, zz), (ix - b, -iy, zz))]
    return rings([loop_(x - b, y - b, -z), loop_(x, y, -z + b), loop_(x, y, z - b), loop_(x - b, y - b, z)], mat)

def gear(mat, center, z0, z1, teeth, r_pitch, add, ded, helix=0.0, phase=0.0, layers=3):
    """옆에서 본 이빨이 사다리꼴인 기어. helix = z0에서 z1까지 비틀린 각도, phase = 가운데 높이에서 이빨 하나가 있는 각도"""
    p, c, secs = 2 * math.pi / teeth, Vector(center), []
    shape = [(-0.33, -ded), (-0.12, add), (0.12, add), (0.33, -ded)]   # 이 간격에 대한 각도, 반지름 차이
    for k in range(layers):
        f = k / (layers - 1); tw = phase + helix * (f - 0.5)
        secs.append([c + Vector(((r_pitch + dr) * math.cos(tw + (t + a) * p), (r_pitch + dr) * math.sin(tw + (t + a) * p), z0 + (z1 - z0) * f)) for t in range(teeth) for a, dr in shape])
    return rings(secs, mat, sharp=25)

def join(objs, name, origin=(0, 0, 0)):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.active_object; ob.name = name; ob.data.name = name
    ob.data.transform(Matrix.Translation(-Vector(origin))); ob.location = Vector(origin)
    return ob

# ---------------- 케이스 겉모양: 원 몇 개를 고무줄처럼 두른 외곽선을 높이별로 잇는다 ----------------
C0 = Vector((0.004, -0.040, 0))   # 외곽선을 나누는 가운데
NSEG = 48
BELL = [(C0.x, C0.y, 1.0)]        # 클러치 하우징은 둥글다(반지름은 아래에서 곱한다)
BODY = [(0, 0, 0.066), (OUT_AXIS.x, OUT_AXIS.y, 0.055), (BASE_PT.x, BASE_PT.y, 0.047)]   # 입력축·출력축·자석 받침 자리

def reach(circles, a):
    """가운데에서 각도 a로 나갈 때 외곽선까지의 거리(지지 함수로 두른 볼록한 모양)"""
    d = Vector((math.cos(a), math.sin(a)))
    best = 1e9
    for k in range(360):
        n = Vector((math.cos(k * math.pi / 180), math.sin(k * math.pi / 180))); dn = d.dot(n)
        if dn > 1e-6: best = min(best, max((x - C0.x) * n.x + (y - C0.y) * n.y + r for x, y, r in circles) / dn)
    return best

ANG = [2 * math.pi * i / NSEG for i in range(NSEG)]
R_BODY = [reach(BODY, a) for a in ANG]

def lerp_at(tab, a):
    f = (a % (2 * math.pi)) / (2 * math.pi) * NSEG; i = int(f) % NSEG
    return tab[i] + (tab[(i + 1) % NSEG] - tab[i]) * (f - int(f))

# (높이, 하우징 반지름, 케이스 모양 쪽으로 섞는 정도, 바깥으로 더하는 두께)
PROFILE = [(0.062, 0.176, 0.0, 0), (0.085, 0.174, 0.0, 0), (0.115, 0.166, 0.08, 0), (0.140, 0.155, 0.25, 0.001), (0.160, 0.146, 0.52, 0.003), (JOINT - 0.012, 0.140, 0.86, 0.005), (JOINT, 0.14, 1.0, 0.004),
           (0.215, 0.14, 1.0, 0.003), (0.300, 0.14, 1.0, 0.000), (T - 0.012, 0.14, 1.0, -0.004)]

def wall(z, a, off=0.0):
    """높이 z, 각도 a의 케이스 겉면 점(off만큼 바깥)"""
    for (z0, r0, m0, t0), (z1, r1, m1, t1) in zip(PROFILE, PROFILE[1:]):
        if z <= z1 or z1 == PROFILE[-1][0]:
            f = min(1, max(0, (z - z0) / (z1 - z0))); break
    r, m, t = r0 + (r1 - r0) * f, m0 + (m1 - m0) * f, t0 + (t1 - t0) * f
    rr = r * (1 - m) + lerp_at(R_BODY, a) * m + t + off
    return Vector((C0.x + rr * math.cos(a), C0.y + rr * math.sin(a), z))

def outline(z, off): return [wall(z, a, off) for a in ANG]
def slab(mat, z0, z1, off, b=0.0015): return rings([outline(z0, off), outline(z1 - b, off), outline(z1, off - b)], mat)
def flat(z, zref, off): return [Vector((p.x, p.y, z)) for p in outline(zref, off)]
def rib(a, z0, z1, h, w, mat='CastAlu'):
    """겉면을 따라 오르는 힘살: 폭 w, 높이 h. 겉면이 꺾이는 높이마다 마디를 둬 휜 곳에서 파묻히지 않는다"""
    secs, zs = [], [z0] + [p[0] for p in PROFILE if z0 + 0.004 < p[0] < z1 - 0.004] + [z1]
    n = len(zs)
    for k, z in enumerate(zs):
        side = Vector((-math.sin(a), math.cos(a), 0)) * (w / 2)
        hh = h * (0.35 if k in (0, n - 1) else 1.0)
        i, o = wall(z, a, -0.006), wall(z, a, hh)
        secs.append([i - side, i + side, o + side * 0.7, o - side * 0.7])
    return rings(secs, mat)
deg = math.radians

case = [
    rings([outline(z, 0) for z, *_ in PROFILE], 'CastAlu', sharp=50),
    slab('CastEdge', 0.050, 0.064, 0.008),                                    # 엔진과 맞닿는 플랜지
    slab('CastAlu', JOINT - 0.007, JOINT + 0.007, 0.007),                    # 하우징·케이스 이음 플랜지
    rings([flat(T - 0.012, T - 0.012, 0.000), flat(T - 0.010, T - 0.012, 0.004), flat(T - 0.001, T - 0.012, 0.004), flat(T, T - 0.012, 0.003)], 'CastEdge'),   # 윗면(깎은 면)
]
# 윗면: 축 둘레 베어링 누름판과 볼트, 뚜껑 볼트 구멍(자석 받침 자리는 비운다)
for x, y, r in ((0, 0, 0.056), (OUT_AXIS.x, OUT_AXIS.y, 0.043)): case.append(cyl('CastDark', r, T - 0.002, T + 0.0025, (x, y, 0), segs=40))
for k in range(NSEG):
    if k % 6 == 3:
        p = wall(T - 0.012, ANG[k], -0.0065)
        if abs(p.x - BASE_PT.x) > 0.034 or abs(p.y - BASE_PT.y) > 0.042: case.append(cyl('Black', 0.0034, T - 0.001, T + 0.0004, (p.x, p.y, 0), segs=8))
# 시프트 포크: 싱크로 슬리브의 홈을 반쯤 감싸고, 자석 받침 쪽 레일에 물려 있다
RAIL = Vector((0.004, -0.083, 0))
arc = [math.radians(-90 + d) for d in range(-104, 105, 13)]
fk = []
for a in arc:
    e = 1 - 0.25 * abs(a + math.pi / 2) / math.radians(104); ro = 0.0365 + 0.0135 * e
    c, s = math.cos(a), math.sin(a)
    fk.append([Vector((r * c, r * s, T + z)) for r, z in ((0.0362, 0.0385), (ro, 0.0385), (ro, 0.0425), (0.0362, 0.0425))])
case += [
    rings(fk, 'Steel'),
    box('Steel', (0.018, 0.040, 0.006), (0.002, -0.062, T + 0.0405), 0.0012),
    cyl('Steel', 0.0125, T + 0.028, T + 0.050, RAIL, segs=20, bevel=0.0015),
    cyl('Steel', 0.0068, T - 0.002, T + 0.058, RAIL, segs=16, bevel=0.0012),
]
# 겉면의 힘살·볼트·보스
for d in range(0, 360, 15):
    if d in (90, 105, 270): continue
    case.append(rib(deg(d), JOINT + 0.010, T - 0.016, 0.0045 if d % 30 else 0.007, 0.006))
for d in range(8, 368, 30):
    if d == 98: continue   # 드라이버 자리
    case.append(rib(deg(d), 0.066, JOINT - 0.008, 0.009, 0.007))
for d in range(-2, 358, 40):
    p = wall(JOINT, deg(d), 0.006)
    case += [cyl('CastAlu', 0.0115, JOINT - 0.012, JOINT + 0.013, (p.x, p.y, 0), segs=14), hexa(0.0085, JOINT + 0.013, JOINT + 0.021, (p.x, p.y, 0))]
for d in range(18, 378, 45):
    p = wall(0.062, deg(d), 0.010)
    case += [cyl('CastEdge', 0.015, 0.050, 0.070, (p.x, p.y, 0), segs=14), cyl('Black', 0.0065, 0.069, 0.0704, (p.x, p.y, 0), segs=10)]
# 학생 쪽 앞면: 큰 플러그 볼트와 받침 턱, 변속 레버 축
px = wall(0.275, math.pi).x
case += [
    lathe('CastAlu', [(0.028, 0.02), (0.026, -0.006), (0.022, -0.011)], (px, C0.y, 0.275), 'X', 28), lathe('Bolt', [(0.015, 0.0), (0.015, -0.014)], (px, C0.y, 0.275), 'X', 24), lathe('Bolt', [(0.012, -0.012), (0.012, -0.021), (0.0105, -0.023)], (px, C0.y, 0.275), 'X', 6),
    cyl('CastAlu', 0.017, -0.012, 0.03, (px, -0.125, 0.235), 'X', 20), cyl('Steel', 0.008, -0.062, 0.0, (px, -0.125, 0.235), 'X', 16, 0.001), cyl('Steel', 0.011, -0.050, -0.036, (px, -0.125, 0.235), 'X', 16),
]

# ---------------- 드라이버(지렛대): 하우징 어깨의 구멍에 끼워 둔다 ----------------
axis_l = (Vector((0, 0, 1)) * math.cos(LEVER_LEAN) + LEVER_DIR * math.sin(LEVER_LEAN)).normalized()
a_l = math.atan2(LEVER_XY.y - C0.y, LEVER_XY.x - C0.x); d_l = (LEVER_XY - C0).length
z_l = next(z / 10000 for z in range(620, 1900) if (wall(z / 10000, a_l) - C0).to_2d().length <= d_l)   # 그 자리 어깨의 높이
FULCRUM = Vector((LEVER_XY.x, LEVER_XY.y, z_l + 0.006))
q_l = Vector((0, 0, 1)).rotation_difference(axis_l)
def along(ob, at=FULCRUM):   # Z로 선 물체를 드라이버 방향으로 눕혀 받치는 점에 놓는다
    ob.data.transform(Matrix.Translation(at) @ q_l.to_matrix().to_4x4()); return ob
case += [along(cyl('CastAlu', 0.016, -0.030, 0.0, segs=20)), along(cyl('Black', 0.0115, -0.001, 0.0004, segs=16))]   # 구멍 턱과 어두운 구멍
L0 = 0.265   # 받치는 점에서 손잡이까지
lever = [
    along(lathe('Steel', [(0.0022, -0.075), (0.0042, -0.066), (0.0042, L0 + 0.004)], segs=10)),
    along(lathe('GripGreen', [(0.0085, L0), (0.0125, L0 + 0.003), (0.0145, L0 + 0.016), (0.0125, L0 + 0.026)], segs=18)),
    along(lathe('Black', [(0.0125, L0 + 0.025), (0.0150, L0 + 0.040), (0.0165, L0 + 0.066), (0.0155, L0 + 0.092)], segs=18)),
    along(lathe('GripGreen', [(0.0158, L0 + 0.091), (0.0158, L0 + 0.103), (0.0135, L0 + 0.110)], segs=18)),
    along(lathe('Steel', [(0.0105, L0 + 0.109), (0.0095, L0 + 0.1125), (0.0050, L0 + 0.1145)], segs=16)),
]

# ---------------- 입력축 묶음(위아래로 움직인다) ----------------
ACROSS = math.atan2(OUT_AXIS.y, OUT_AXIS.x)   # 입력축에서 출력축을 보는 각도: 여기서 이빨과 골이 만난다
HELIX = math.radians(20)
Ri, Ro = MODULE * 37 / 2, MODULE * 30 / 2
inp = [
    cyl('Steel', 0.019, T + 0.0028, T + 0.060, segs=28),
    gear('GearSteel', (0, 0, 0), T + 0.0055, T + 0.0245, 37, Ri, 0.0021, 0.0026, HELIX, ACROSS),                # 5단 기어(비스듬한 이빨)
    lathe('Brass', [(0.036, T + 0.0245), (0.036, T + 0.0285)], segs=40),                                             # 싱크로 링
    lathe('GearSteel', [(0.0385, T + 0.0285), (0.0400, T + 0.0300), (0.0400, T + 0.0355), (0.0350, T + 0.0362), (0.0350, T + 0.0448), (0.0400, T + 0.0455), (0.0400, T + 0.0505), (0.0385, T + 0.0520)], segs=40),   # 싱크로 슬리브(포크 홈)
    gear('Steel', (0, 0, 0), T + 0.0515, T + 0.0575, 27, 0.0320, 0.0016, 0.0016, layers=2),                          # 허브 이빨
    lathe('GearSteel', [(0.0290, T + 0.0570), (0.0290, T + 0.0600), (0.0275, T + 0.0610)], segs=40),
    lathe('Steel', [(0.0225, T + 0.0600), (0.0225, T + 0.0660), (0.0215, T + 0.0670)], segs=36),                    # 스냅 링 자리
    lathe('Steel', [(0.0172, T + 0.066), (0.0172, T + 0.0735), (0.0162, CONTACT.z), (0.0080, CONTACT.z), (0.0072, T + 0.0735), (0.0072, T + 0.062)], segs=40),   # 축 끝: 고리 면과 가운데 구멍
    cyl('Black', 0.0071, T + 0.058, T + 0.0635, segs=20),
]
# ---------------- 출력축 묶음(고정) ----------------
outp = [
    cyl('Steel', 0.014, T + 0.0020, T + 0.044, OUT_AXIS, segs=20),
    gear('GearSteel', OUT_AXIS, T + 0.0055, T + 0.0245, 30, Ro, 0.0021, 0.0026, -HELIX * 37 / 30, ACROSS + math.pi + math.pi / 30),   # 반대로 비튼 이빨, 골이 마주 본다
    lathe('Steel', [(0.0245, T + 0.0240), (0.0245, T + 0.0290), (0.0215, T + 0.0300), (0.0215, T + 0.0370), (0.0200, T + 0.0380)], OUT_AXIS, segs=36),
    lathe('GearSteel', [(0.0165, T + 0.0375), (0.0165, T + 0.0445), (0.0150, T + 0.0455)], OUT_AXIS, segs=6),
    lathe('Steel', [(0.0095, T + 0.044), (0.0095, T + 0.0515), (0.0085, T + 0.0525)], OUT_AXIS, segs=24),
]

# ---------------- 받침대(초록 기둥 둘, 손잡이 바퀴) ----------------
MID_Y, HALF, PIVOT_Z, PIVOT_X = -0.040, 0.315, 0.232, 0.030
cradle = [box('StandGreen', (0.055, 2 * HALF + 0.13, 0.034), (x, MID_Y, 0.017), 0.003) for x in (-0.120, 0.150)]
for sy in (-1, 1):
    y = MID_Y + sy * HALF
    side = y - sy * 0.052    # 기둥 안쪽 면
    case_y = wall(PIVOT_Z, math.pi / 2 * sy).y
    cradle += [
        box('StandGreen', (0.325, 0.060, 0.036), (0.015, y, 0.018), 0),
        box('StandGreen', (0.112, 0.104, 0.320), (PIVOT_X, y, 0.034 + 0.160), 0.004),
        box('CastEdge', (0.132, 0.124, 0.006), (PIVOT_X, y, 0.357), 0),                       # 위 쟁반
        box('CastEdge', (0.132, 0.005, 0.020), (PIVOT_X, y - 0.0595, 0.368), 0), box('CastEdge', (0.132, 0.005, 0.020), (PIVOT_X, y + 0.0595, 0.368), 0),
        box('CastEdge', (0.005, 0.124, 0.020), (PIVOT_X - 0.0635, y, 0.368), 0), box('CastEdge', (0.005, 0.124, 0.020), (PIVOT_X + 0.0635, y, 0.368), 0),
    ]
    lo, hi = sorted((side + sy * 0.004, case_y - sy * 0.006))
    cradle.append(cyl('Steel', 0.017, lo, hi, (PIVOT_X, 0, PIVOT_Z), 'Y', 16))                     # 케이스를 무는 축
    for r, a, b in ((0.050, 0.0, 0.012), (0.034, 0.010, 0.024)):                                    # 돌림판
        lo, hi = sorted((side - sy * a, side - sy * b)); cradle.append(cyl('CastEdge', r, lo, hi, (PIVOT_X, 0, PIVOT_Z), 'Y', 24))
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2; lo, hi = sorted((side - sy * 0.010, side - sy * 0.018))
        cradle.append(cyl('Bolt', 0.005, lo, hi, (PIVOT_X + 0.041 * math.cos(a), 0, PIVOT_Z + 0.041 * math.sin(a)), 'Y', 6))
    lo, hi = sorted((case_y + sy * 0.010, case_y - sy * 0.010)); case.append(cyl('CastAlu', 0.024, lo, hi, (PIVOT_X, 0, PIVOT_Z), 'Y', 24))   # 케이스 쪽 턱
    # 손잡이 바퀴(학생 쪽): 축, 테, 살 셋, 손잡이
    wx, wz = PIVOT_X - 0.056, 0.215
    hub = Vector((wx - 0.045, y, wz))
    cradle += [cyl('Bolt', 0.021, -0.012, 0.002, (wx, y, wz), 'X', 20), cyl('Steel', 0.008, -0.046, 0.0, (wx, y, wz), 'X', 16), cyl('Black', 0.014, -0.053, -0.036, (wx, y, wz), 'X', 16, 0.0015)]
    cradle.append(lathe('Black', [(0.056 + 0.0062 * math.cos(t * math.pi / 2.5), 0.0062 * math.sin(t * math.pi / 2.5)) for t in range(5)], hub, 'X', 26, loop=True))
    for k in range(3):
        a = math.pi / 2 + k * 2 * math.pi / 3 + 0.3 * sy; d = Vector((0, math.cos(a), math.sin(a))); n = Vector((0, -d.z, d.y)) * 0.005; w = Vector((0.0035, 0, 0))
        cradle.append(rings([[hub + d * r + n + w, hub + d * r - n + w, hub + d * r - n - w, hub + d * r + n - w] for r in (0.010, 0.054)], 'Black'))
    g = hub + Vector((0, sy * 0.045, -0.034))
    cradle.append(lathe('Black', [(0.005, 0.0), (0.0065, -0.012), (0.0075, -0.036), (0.0055, -0.044)], g, 'X', 16))
dish = Vector((PIVOT_X, MID_Y + HALF, 0.360))
cradle.append(lathe('Steel', [(0.026, 0.0), (0.050, 0.022), (0.053, 0.023), (0.050, 0.020), (0.026, 0.002)], dish, segs=20))
cradle += [hexa(0.007, 0.002, 0.010, dish + Vector(p)) for p in ((0.008, 0.004, 0), (-0.012, 0.008, 0), (0.002, -0.013, 0))]   # 접시에 담은 뚜껑 볼트

parts = [join(cradle, 'Cradle'), join(case, 'Case'), join(outp, 'OutputShaft', OUT_AXIS), join(inp, 'InputShaft', (0, 0, T)), join(lever, 'Lever', FULCRUM)]
for name, p in (('MeasurePoint', CONTACT), ('GaugeBasePoint', BASE_PT)):
    e = bpy.data.objects.new(name, None); scene.collection.objects.link(e); e.location = p; parts.append(e)
root = bpy.data.objects.new('MtEndplay', None); scene.collection.objects.link(root)
bpy.context.view_layer.update()
for o in parts:
    w = o.matrix_world.copy(); o.parent = root; o.matrix_world = w

# ---------------- 점검 · 내보내기 ----------------
total = 0
for o in parts:
    if o.type == 'MESH': o.data.calc_loop_triangles(); total += len(o.data.loop_triangles); print('TRIS', o.name, len(o.data.loop_triangles))
print('TRIS', total)
for n, p in (('measure', CONTACT), ('base', BASE_PT), ('lever', FULCRUM)): print('POINT %s [%.4f, %.4f, %.4f]' % (n, p.x, p.z, -p.y))
print('LEVER_DIR three [%.4f, 0, %.4f]' % (LEVER_DIR.x, -LEVER_DIR.y))
bpy.ops.object.select_all(action='DESELECT')
for o in scene.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_cameras=False, export_lights=False, export_animations=False,
                          export_draco_mesh_compression_enable=False,
                          export_meshopt_compression_enable=True, export_meshopt_extension='EXT_meshopt_compression')
print('EXPORTED', OUT, os.path.getsize(OUT))
