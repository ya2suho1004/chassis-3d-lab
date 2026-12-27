# 톤휠 간극 연습 장비: 연두 틀 + 빨간 앞 너클·디스크 둘(좌·우) + 톤휠·등속 조인트 + 휠 속도 센서 — Blender 5.x 화면 없이 실행.
#   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python scripts/blender/build_tone_wheel.py -- <출력.glb>
# 사진 41·29·11(틀에 달린 너클, 고무 부츠, 부츠 뿌리의 톱니바퀴, 너클에 꽂힌 센서와 선)의 일반적인 모양이다. 실측 아님, 상표·글자 없음.
# 노드: ToneStand(뿌리 = 작업대 윗면 가운데) > Frame, KnuckleNear(잴 쪽), KnuckleFar(반대쪽 전부 한 덩어리, 움직이지 않음),
#       ToneWheel(톤휠+조인트, 원점 = 축, 지역 Z축(three)으로 돈다. 각도 0이면 이 끝이 센서와 마주 본다), Rotor(디스크+허브, 톤휠과 같이 돈다),
#       Sensor(원점 = 끝 면 가운데, 이 끝에 딱 닿은 자리 — 앱이 간극만큼 −X로 물린다), GapPoint(이 끝 원 위, 센서와 마주 보는 점).
# 이 파일의 좌표는 모두 three 좌표(x, y 위, z)로 적고 P()가 Blender 좌표(x, −z, y)로 바꾼다. 학생은 −X 쪽에 선다. 잴 쪽은 −Z(북).
import bpy, bmesh, math, os, sys
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'tone-wheel.glb'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------- 치수(m). 톤휠은 앱 toneWheel.ts TONE과 같아야 한다 ----------------
TEETH, TIP_R, LAND, DEPTH, LENGTH = 32, 0.048, 0.0032, 0.005, 0.010
AX, AY, WZ = -0.10, 0.20, 0.235   # 축의 x·높이, 톤휠 가운데의 |z|(잴 쪽은 −, 반대쪽은 +)

def P(x, y, z): return Vector((x, -z, y))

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
    m.diffuse_color = (*lin(color), 1)
    return m

M = {
    'FrameGreen': material('FrameGreen', '#8cc08f', rough=0.55),
    'KnuckleRed': material('KnuckleRed', '#9b1f1c', rough=0.5),
    'RotorRed': material('RotorRed', '#6e1d1b', rough=0.6),
    'Iron': material('Iron', '#5a4a42', metal=0.4, rough=0.65),
    'ToneSteel': material('ToneSteel', '#8d8980', metal=0.4, rough=0.5),
    'ToneFace': material('ToneFace', '#dcd8cc', metal=0.15, rough=0.5),   # 앞뒤 면은 밝게: 가까이 볼 때 이와 골의 모양이 또렷하다
    'Boot': material('Boot', '#232020', rough=0.6),
    'Steel': material('Steel', '#a9aeb3', metal=1.0, rough=0.35),
    'SensorTip': material('SensorTip', '#17191c', rough=0.5),
    'Cable': material('Cable', '#1b1b1b', rough=0.7),
}

def mesh(name, verts, faces, mat):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)   # 닫힌 덩어리마다 면이 바깥을 보게
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    me.materials.append(M[mat])
    return ob

def frame_of(d):
    # 방향 d에 직각인 두 축
    d = Vector(d).normalized(); a = Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))
    u = d.cross(a).normalized(); return d, u, d.cross(u)

SEG = 1.0   # 둥근 것의 면 수 배율(반대쪽은 멀리서만 보여 줄인다). 육각 볼트는 그대로
def lathe(mat, c, d, prof, segs=32):
    # 축(점 c, 방향 d) 둘레로 돌린 모양. prof = [(축 방향 거리, 반지름)...], 양 끝은 반지름 0이면 닫힌다. 처음과 끝이 같으면 고리
    segs = segs if segs <= 6 else max(8, round(segs * SEG))
    d, u, v = frame_of(d); c = Vector(c); vs, fs, rows = [], [], []
    ring = prof[0] == prof[-1]
    for t, r in (prof[:-1] if ring else prof):
        if r < 1e-7: rows.append([len(vs)]); vs.append(c + d * t); continue
        rows.append(list(range(len(vs), len(vs) + segs)))
        vs += [c + d * t + (u * math.cos(2 * math.pi * i / segs) + v * math.sin(2 * math.pi * i / segs)) * r for i in range(segs)]
    for a, b in list(zip(rows, rows[1:])) + ([(rows[-1], rows[0])] if ring else []):
        for i in range(segs):
            j = (i + 1) % segs
            if len(a) == 1: fs.append((a[0], b[i], b[j]))
            elif len(b) == 1: fs.append((a[i], a[j], b[0]))
            else: fs.append((a[i], a[j], b[j], b[i]))
    return mesh('lathe', [P(*q) for q in vs], fs, mat)

def rod(mat, a, b, r, segs=16, bevel=0.0, r2=None):
    # a에서 b까지 둥근 막대
    a, b = Vector(a), Vector(b); L = (b - a).length; r2 = r if r2 is None else r2
    if bevel: prof = [(0, 0), (0, r - bevel), (bevel, r), (L - bevel, r2), (L, r2 - bevel), (L, 0)]
    else: prof = [(0, 0), (0, r), (L, r2), (L, 0)]
    return lathe(mat, a, b - a, prof, segs)

def tube(mat, c, d, r_out, r_in, L, segs=32):
    return lathe(mat, c, d, [(0, r_in), (0, r_out), (L, r_out), (L, r_in), (0, r_in)], segs)

def box(mat, lo, hi, bevel=0.0):
    x0, y0, z0 = (min(a, b) for a, b in zip(lo, hi)); x1, y1, z1 = (max(a, b) for a, b in zip(lo, hi))
    vs = [P(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    ob = mesh('box', vs, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat)
    if bevel:
        bpy.context.view_layer.objects.active = ob
        bv = ob.modifiers.new('bv', 'BEVEL'); bv.width = bevel; bv.segments = 1
        bpy.ops.object.modifier_apply(modifier='bv')
    return ob

def arm(mat, a, b, wa, wb):
    # a에서 b로 가는 네모 팔(끝마다 (폭 반, 두께 반)), 폭은 수평 쪽
    a, b = Vector(a), Vector(b); d = (b - a).normalized()
    up = Vector((0, 1, 0)) if abs(d.y) < 0.8 else Vector((0, 0, 1))
    s = d.cross(up).normalized(); t = s.cross(d).normalized(); vs = []
    for c, (w, h) in ((a, wa), (b, wb)):
        vs += [P(*(c + s * w * i + t * h * j)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    ob = mesh('arm', vs, [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], mat)
    bpy.context.view_layer.objects.active = ob
    bv = ob.modifiers.new('bv', 'BEVEL'); bv.width = min(*wa, *wb) * 0.35; bv.segments = 1
    bpy.ops.object.modifier_apply(modifier='bv')
    return ob

def cable(mat, pts, r, segs=6, steps=4):
    # 점들을 부드럽게 잇는 선(캣멀롬)
    q = [Vector(p) for p in pts]; q = [2 * q[0] - q[1]] + q + [2 * q[-1] - q[-2]]; line = []
    for i in range(1, len(q) - 2):
        for k in range(steps):
            t = k / steps; a, b, c, d = q[i - 1:i + 3]
            line.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    line.append(q[-2]); vs, fs = [], []
    for i, p in enumerate(line):
        d = line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]; d.normalize()
        u = d.cross(Vector((0.3, 0.1, 0.95))).normalized(); v = d.cross(u)
        vs += [P(*(p + (u * math.cos(2 * math.pi * k / segs) + v * math.sin(2 * math.pi * k / segs)) * r)) for k in range(segs)]
    for i in range(len(line) - 1):
        for k in range(segs):
            j = (k + 1) % segs; fs.append((i * segs + k, i * segs + j, (i + 1) * segs + j, (i + 1) * segs + k))
    fs += [tuple(range(segs)), tuple(range(len(vs) - segs, len(vs)))]
    return mesh('cable', vs, fs, mat)

def join(objs, name, origin=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.active_object; ob.name = name; ob.data.name = name
    if origin is not None:
        ob.data.transform(Matrix.Translation(-P(*origin))); ob.location = P(*origin)
    for p in ob.data.polygons: p.use_smooth = True
    ob.data.set_sharp_from_angle(angle=math.radians(35))   # 둥근 곳만 부드럽게, 모서리는 또렷하게
    return ob

# ---------------- 톤휠 + 등속 조인트(같이 돈다) ----------------
def tone_ring(s, fine):
    # 이 끝 폭 LAND, 위 1.5 mm는 옆면이 나란하고 아래로 갈수록 넓어진다. 각도 0의 이가 −X(센서)를 본다
    prof = []
    half = LAND / 2 / TIP_R; n = 2 if fine else 1
    r1, r0 = TIP_R - 0.0015, TIP_R - DEPTH
    for k in range(TEETH):
        a0 = math.pi + 2 * math.pi * k / TEETH
        prof += [(r0, a0 - 0.0024 / r0)] + ([(r1, a0 - LAND / 2 / r1)] if fine else [])
        prof += [(TIP_R, a0 - half + 2 * half * i / n) for i in range(n + 1)]
        prof += ([(r1, a0 + LAND / 2 / r1)] if fine else []) + [(r0, a0 + 0.0024 / r0)]
    m = len(prof); vs, fs = [], []; r_in = 0.034
    for z in (s * WZ - LENGTH / 2, s * WZ + LENGTH / 2):
        vs += [P(AX + r * math.cos(a), AY + r * math.sin(a), z) for r, a in prof]
        vs += [P(AX + r_in * math.cos(a), AY + r_in * math.sin(a), z) for _, a in prof]
    for i in range(m):
        j = (i + 1) % m
        fs += [(i, j, 2 * m + j, 2 * m + i), (m + i, m + j, 3 * m + j, 3 * m + i), (i, j, m + j, m + i), (2 * m + i, 2 * m + j, 3 * m + j, 3 * m + i)]
    ob = mesh('tone', vs, fs, 'ToneSteel')
    if fine:
        ob.data.materials.append(M['ToneFace'])
        for p in ob.data.polygons: p.material_index = 1 if abs(p.normal.y) > 0.9 else 0
    return ob

def joint(s, fine):
    # 톤휠 앞(안쪽)으로 조인트 바깥 통, 주름 부츠, 띠, 축 끝. 안쪽 방향 = −s
    c, d, seg = (AX, AY, s * WZ), (0, 0, -s), 32
    boot = [(0.010, 0.0355), (0.017, 0.0370)]
    for i, (top, low) in enumerate(((0.0385, 0.0300), (0.0360, 0.0265), (0.0325, 0.0230), (0.0290, 0.0200))):   # 주름 넷, 갈수록 가늘다
        z = 0.022 + i * 0.019
        boot += [(z, low + 0.003), (z + 0.006, top - 0.0008), (z + 0.011, top - 0.0008), (z + 0.017, low)] if fine else [(z + 0.0085, top), (z + 0.017, low)]
    boot += [(0.100, 0.0165), (0.110, 0.0165), (0.110, 0.0)]
    parts = [
        tone_ring(s, fine),
        lathe('Iron', c, d, [(-0.004, 0), (-0.004, 0.0342), (0.0105, 0.0342), (0.0105, 0)], seg),   # 조인트 통(톤휠이 끼워진 곳)
        lathe('Boot', c, d, [(0.0095, 0)] + boot, seg),
        tube('Steel', (AX, AY, s * (WZ - 0.012)), d, 0.0381, 0.0350, 0.0035, seg),                       # 큰 띠
        tube('Steel', (AX, AY, s * (WZ - 0.102)), d, 0.0180, 0.0160, 0.0035, 20),                        # 작은 띠
        rod('KnuckleRed', (AX, AY, s * (WZ - 0.108)), (AX, AY, s * (WZ - 0.138)), 0.0135, 20, 0.002),    # 축 끝(빨강)
        rod('Iron', (AX, AY, s * (WZ + 0.0035)), (AX, AY, s * (WZ + 0.050)), 0.0170, 20),                 # 허브로 들어가는 축
    ]
    return parts

# ---------------- 디스크 + 허브(톤휠과 같이 돈다) ----------------
def rotor(s, fine):
    c, d, seg = (AX, AY, s * WZ), (0, 0, s), 40
    parts = [
        tube('RotorRed', (AX, AY, s * (WZ + 0.062)), d, 0.125, 0.078, 0.007, seg), tube('RotorRed', (AX, AY, s * (WZ + 0.076)), d, 0.125, 0.078, 0.007, seg),
        lathe('RotorRed', c, d, [(0.066, 0), (0.066, 0.079), (0.100, 0.076), (0.103, 0.073), (0.103, 0)], 32),   # 모자
        rod('Iron', (AX, AY, s * (WZ + 0.048)), (AX, AY, s * (WZ + 0.067)), 0.036, 28),
        rod('Iron', (AX, AY, s * (WZ + 0.102)), (AX, AY, s * (WZ + 0.114)), 0.026, 24, 0.002),
        rod('Steel', (AX, AY, s * (WZ + 0.113)), (AX, AY, s * (WZ + 0.127)), 0.015, 6),
    ]
    for i in range(24 if fine else 14):   # 두 판 사이 냉각 날개
        a = 2 * math.pi * i / (24 if fine else 14); e, t = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0)) * 0.0025
        o = Vector((AX, AY, 0)); vs = [P(*(o + e * r + t * k + Vector((0, 0, s * (WZ + z))))) for r in (0.080, 0.1235) for k in (-1, 1) for z in (0.0685, 0.0765)]
        parts.append(mesh('vane', vs, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6)], 'RotorRed'))
    for i in range(4):
        a = math.pi / 4 + math.pi / 2 * i; x, y = AX + 0.052 * math.cos(a), AY + 0.052 * math.sin(a)
        parts.append(rod('Steel', (x, y, s * (WZ + 0.101)), (x, y, s * (WZ + 0.130)), 0.006, 12, 0.001))
    return parts

# ---------------- 너클 + 흙받이(고정) ----------------
CUP = (-0.215, 0.135)   # 볼 조인트 자리(x, 바닥 y)
def knuckle(s, fine):
    seg = 32
    z = lambda v: s * (WZ + v)   # 바깥쪽이 +
    parts = [
        lathe('KnuckleRed', (AX, AY, s * WZ), (0, 0, s), [(0.010, 0.022), (0.010, 0.046), (0.013, 0.051), (0.046, 0.046), (0.046, 0.022), (0.010, 0.022)], seg),   # 베어링 통
        # 흙받이: 가운데 구멍이 통에 붙고, 둘레가 디스크를 감싸며 바깥쪽으로 휜 접시
        lathe('KnuckleRed', (AX, AY, s * WZ), (0, 0, s), [(0.041, 0.043), (0.041, 0.070), (0.050, 0.082), (0.052, 0.126), (0.060, 0.134), (0.074, 0.136), (0.074, 0.1345), (0.0535, 0.1245), (0.0515, 0.083), (0.0425, 0.071), (0.0425, 0.043), (0.041, 0.043)], seg + 12),
        # 센서가 꽂히는 자리와 통을 잇는 팔
        tube('KnuckleRed', (AX - 0.067, AY, s * WZ), (-1, 0, 0), 0.0125, 0.0065, 0.018, 20),
        box('KnuckleRed', (AX - 0.086, AY - 0.013, z(0.0115)), (AX - 0.040, AY + 0.013, z(0.030)), 0.003),
        # 아래 팔과 볼 조인트 컵(앞 기둥에 얹힌다)
        # (팔은 모두 톤휠 바깥까지 나간 뒤에 안쪽으로 꺾인다 — 도는 톤휠에 걸리지 않게)
        arm('KnuckleRed', (AX - 0.030, AY - 0.034, z(0.024)), (AX - 0.090, AY - 0.052, z(0.023)), (0.011, 0.013), (0.010, 0.010)),
        arm('KnuckleRed', (AX - 0.087, AY - 0.051, z(0.031)), (CUP[0] + 0.004, CUP[1] + 0.013, z(-0.034)), (0.013, 0.010), (0.012, 0.008)),
        rod('KnuckleRed', (CUP[0], CUP[1], z(-0.045)), (CUP[0], CUP[1] + 0.026, z(-0.045)), 0.018, 18, 0.003),
        rod('Steel', (CUP[0], CUP[1] + 0.025, z(-0.045)), (CUP[0], CUP[1] + 0.033, z(-0.045)), 0.0105, 6),
        rod('Steel', (CUP[0], CUP[1] + 0.033, z(-0.045)), (CUP[0], CUP[1] + 0.044, z(-0.045)), 0.005, 12),
        # 타이로드 쪽 팔(뒤 기둥)
        arm('KnuckleRed', (AX + 0.034, AY - 0.020, z(0.024)), (AX + 0.098, AY - 0.033, z(0.023)), (0.011, 0.012), (0.010, 0.009)),
        arm('KnuckleRed', (AX + 0.094, AY - 0.032, z(0.031)), (0.010, 0.167, z(-0.012)), (0.012, 0.009), (0.012, 0.008)),
        rod('KnuckleRed', (0.012, 0.155, z(-0.020)), (0.012, 0.177, z(-0.020)), 0.016, 16, 0.002),
        rod('Steel', (0.012, 0.176, z(-0.020)), (0.012, 0.185, z(-0.020)), 0.009, 6),
        # 위 팔과 구멍 난 귀(쇽업소버가 달리는 곳)
        arm('KnuckleRed', (AX + 0.004, AY + 0.036, z(0.024)), (AX + 0.012, AY + 0.118, z(-0.006)), (0.019, 0.012), (0.014, 0.009)),
        tube('KnuckleRed', (AX - 0.004, AY + 0.134, z(-0.010)), (1, 0, 0), 0.023, 0.011, 0.030, 24),
        tube('Iron', (AX - 0.0045, AY + 0.134, z(-0.010)), (1, 0, 0), 0.0112, 0.0080, 0.031, 16),
    ]
    return parts

# ---------------- 휠 속도 센서(원점 = 끝 면 가운데, −X로 뻗는다) ----------------
def sensor(s, gap=0.0):
    x, y, z = AX - TIP_R - gap, AY, s * WZ
    return [
        lathe('SensorTip', (x, y, z), (-1, 0, 0), [(0, 0), (0, 0.0055), (0.0005, 0.0060), (0.030, 0.0060), (0.030, 0)], 32),
        box('KnuckleRed', (x - 0.037, y - 0.0125, z - 0.0125), (x - 0.0412, y + 0.029, z + 0.0125), 0.002),   # 귀(너클에 볼트로 조인다)
        rod('Steel', (x - 0.041, y + 0.0205, z), (x - 0.047, y + 0.0205, z), 0.0065, 6),
        rod('KnuckleRed', (x - 0.040, y, z), (x - 0.066, y, z), 0.0115, 18, 0.004),
        rod('KnuckleRed', (x - 0.0545, y - 0.004, z), (x - 0.0545, y - 0.036, z), 0.0085, 14, 0.001, 0.0055),   # 선이 나오는 목
        cable('Cable', [(x - 0.0545, y - 0.034, z), (x - 0.056, y - 0.070, z), (x - 0.050, y - 0.115, z - s * 0.012), (x - 0.050, y - 0.1555, z - s * 0.050), (x - 0.058, y - 0.1555, z - s * 0.120)], 0.0032),
    ]

wheel = join(joint(-1, True), 'ToneWheel', (AX, AY, -WZ))
disc = join(rotor(-1, True), 'Rotor', (AX, AY, -WZ))
near = join(knuckle(-1, True), 'KnuckleNear')
sens = join(sensor(-1), 'Sensor', (AX - TIP_R, AY, -WZ))
SEG = 0.5
far = join(joint(1, False) + rotor(1, False) + knuckle(1, False) + sensor(1, 0.0006), 'KnuckleFar')

# ---------------- 연두 틀(각관을 눕혀 짠 틀, 판, 기둥) ----------------
FX0, FX1, FZ, T, H = CUP[0] - 0.02, 0.36, 0.30, 0.02, 0.04
parts = [
    box('FrameGreen', (FX0, 0, -FZ - T), (FX0 + 2 * T, H, FZ + T), 0.003), box('FrameGreen', (FX1 - 2 * T, 0, -FZ - T), (FX1, H, FZ + T), 0.003),
    box('FrameGreen', (FX0 + 2 * T, 0, -FZ - T), (FX1 - 2 * T, H, -FZ + T), 0.003), box('FrameGreen', (FX0 + 2 * T, 0, FZ - T), (FX1 - 2 * T, H, FZ + T), 0.003),
    box('FrameGreen', (-0.035, 0.0395, -FZ - T), (FX1, 0.045, FZ + T), 0.001),   # 위 판
]
for s in (-1, 1):
    zc, zt = s * (WZ - 0.045), s * (WZ - 0.020)
    parts += [
        box('FrameGreen', (CUP[0] - 0.016, 0.0395, zc - 0.016), (CUP[0] + 0.016, CUP[1] - 0.006, zc + 0.016), 0.002),   # 앞 기둥
        rod('FrameGreen', (CUP[0], CUP[1] - 0.007, zc), (CUP[0], CUP[1] + 0.0005, zc), 0.023, 28),
        box('FrameGreen', (-0.004, 0.0445, zt - 0.017), (0.028, 0.149, zt + 0.017), 0.002),                              # 뒤 기둥
        rod('FrameGreen', (0.012, 0.148, zt), (0.012, 0.1555, zt), 0.021, 24),
    ]
frame = join(parts, 'Frame')

gap = bpy.data.objects.new('GapPoint', None); scene.collection.objects.link(gap)
gap.location = P(AX - TIP_R, AY, -WZ)
root = bpy.data.objects.new('ToneStand', None); scene.collection.objects.link(root)
bpy.context.view_layer.update()
for o in (frame, near, far, wheel, disc, sens, gap):
    w = o.matrix_world.copy(); o.parent = root; o.matrix_world = w

total = 0
for o in scene.objects:
    if o.type == 'MESH':
        o.data.calc_loop_triangles(); n = len(o.data.loop_triangles); total += n; print('TRI', o.name, n)
print('TRIS', total)
# 내보내기는 점의 자리를 12비트로 줄여 이 끝이 0.15 mm까지 어긋난다(간극이 0.17 mm부터라 그대로 두면 틀린 값이 된다).
# 이 실행에서만 자리는 17비트로 올리고, 면 방향은 10비트로 낮춰 파일 크기를 지킨다
from io_scene_gltf2.io.exp import meshopt as gltf_meshopt
encode_default = gltf_meshopt.MeshoptEncoder.encode_attribute
def encode_precise(name, *rest):
    assert hasattr(gltf_meshopt, 'EXP_FILTER_BITS'), '이 Blender에서는 정밀도를 정하는 이름이 다르다'
    gltf_meshopt.EXP_FILTER_BITS = 17 if name == 'POSITION' else 10
    return encode_default(name, *rest)
gltf_meshopt.MeshoptEncoder.encode_attribute = staticmethod(encode_precise)
bpy.ops.object.select_all(action='DESELECT')
for o in scene.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_cameras=False, export_lights=False, export_animations=False,
                          export_draco_mesh_compression_enable=False,
                          export_meshopt_compression_enable=True, export_meshopt_extension='EXT_meshopt_compression')
print('EXPORTED', OUT, os.path.getsize(OUT))
