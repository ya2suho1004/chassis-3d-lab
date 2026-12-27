# 차동기어 백래시 연습 고정대: 캐리어 받침대 + 차동기어 캐리어(링기어·피니언·차동 케이스) — Blender 5.x 화면 없이 실행.
#   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python scripts/blender/build_diff_carrier.py -- <출력.glb> [미리보기.png] [HDRI]
# 사진 29·30(작업대 위 차동기어 캐리어, 링기어에 다이얼 게이지)의 일반적인 모양이다. 실측 아님, 상표·글자 없음.
# 노드: DiffCarrier(뿌리 = 작업대 윗면) > Stand, Housing, RingGear(링기어 + 차동 케이스, 원점 = 링기어 축, 지역 X축으로 돈다),
#       Pinion(구동 피니언 + 컴패니언 플랜지, 원점 = 피니언 축, 지역 Y축으로 돈다),
#       MeasurePoint(잴 이빨의 −Y쪽 이면, 바깥 끝(힐) 2.5 mm 안쪽) — 다이얼 게이지 접촉점을 여기에 맞춘다,
#       FlangePoint(컴패니언 플랜지 가운데) — 앱이 '피니언 잡기' 공구를 여기에 그린다.
# 이빨은 실제 링기어처럼 비스듬히 휜다(스파이럴). 곧은 이빨이면 이면에 직각으로 댄 게이지 막대가 옆 이빨을 뚫는다(2026-12-28 고침, D65).
# 잴 이빨은 이면이 수평으로 −Y를 보는 자리에 둔다 → 막대가 수평으로 들어와 옆 이빨을 지나지 않고 링기어 바깥으로 빠진다.
# Blender 좌표: Z 위, 링기어 축 = X(이빨이 −X를 본다), 피니언 축 = Y(+Y쪽이 컴패니언 플랜지). 길이 m.
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix, Quaternion, Euler

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'diff-carrier.glb'
PREVIEW = argv[1] if len(argv) > 1 else None
HDRI = argv[2] if len(argv) > 2 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------- 치수(앱 BACKLASH_RIG와 같아야 한다) ----------------
R_O = 0.105            # 링기어 바깥 반지름(지름 210 mm 급)
R_IN = 0.060           # 링기어 안쪽 반지름(차동 케이스에 끼는 구멍)
RING_HALF = 0.011      # 링기어 몸통 두께의 절반(x)
TEETH = 41
TOOTH_H = 0.013        # 이빨 높이(−X로 나온 길이)
TOOTH_L = 0.026        # 이빨 길이(반지름 방향)
TOOTH_W = (0.0076, 0.0072)   # 이뿌리 폭(바깥 끝, 안쪽 끝), 이빨 방향에 직각으로 잰 값
SPIRAL = (math.radians(35), math.radians(20))   # 이빨이 반지름 방향에서 기운 각도(바깥 끝, 안쪽 끝)
PRESSURE = math.radians(12.5)  # 이면이 이 끝 쪽으로 기운 각도(압력각)
TOOTH_R = [0.079, 0.084, 0.089, 0.094, 0.0985, 0.101, 0.104, 0.105]   # 휜 이빨을 나누는 반지름(측정 위치 0.1025가 한 칸 가운데)
CONTACT_F = 0.7        # 측정 위치: 이뿌리에서 이 끝까지의 70 %(막대가 옆 이빨을 여유 있게 지나간다)
MEASURE_Z = 0.43       # 측정 위치 높이(dial-gauge-b.glb 측정축 높이와 같다)

def spiral_at(r):
    return SPIRAL[1] + (SPIRAL[0] - SPIRAL[1]) * (r - (R_O - TOOTH_L)) / TOOTH_L

def lean(r, n=60):
    # 이빨 가운데 줄이 안쪽 끝에서 r까지 가며 돈 각도(바깥으로 갈수록 게이지 반대쪽으로 눕는다)
    r0 = R_O - TOOTH_L; h = (r - r0) / n
    return -sum(math.tan(spiral_at(r0 + (i + 0.5) * h)) / (r0 + (i + 0.5) * h) * h for i in range(n))

def flank(a0, r, x, side):
    # 이빨 옆면의 점(링기어 축 기준 x, y, z). a0 = 안쪽 끝 가운데 각도(+Y부터), side = +1(게이지 쪽)·−1
    w = TOOTH_W[1] / 2 + (TOOTH_W[0] - TOOTH_W[1]) / 2 * (r - (R_O - TOOTH_L)) / TOOTH_L - (-RING_HALF - x) * math.tan(PRESSURE)
    a = a0 + lean(r) + side * w / math.cos(spiral_at(r)) / r
    return Vector((x, r * math.cos(a), r * math.sin(a)))

def contact_on(a0):
    # 측정 위치와 그 자리의 바깥 방향(법선): 모델의 납작한 한 칸(0.101~0.104)에서 잰다
    x0, x1 = -RING_HALF, -RING_HALF - TOOTH_H
    p = [flank(a0, r, x, 1) for r in (0.101, 0.104) for x in (x0, x1)]
    n = (p[3] - p[0]).cross(p[2] - p[1]).normalized()
    mid = ((p[0] + p[2]) * (1 - CONTACT_F) + (p[1] + p[3]) * CONTACT_F) / 2
    return mid, (n if n.dot(Vector((0, -mid.z, mid.y))) > 0 else -n)

# 잴 이빨: 법선이 수평(z 성분 0)으로 −Y를 보게 돌려 놓는다
_, n_ = contact_on(math.pi / 2)
A0 = math.pi / 2 + (math.pi - math.atan2(n_.z, n_.y))
CONTACT, NORMAL = contact_on(A0)
AXIS_Z = MEASURE_Z - CONTACT.z   # 링기어 축 높이
PIN_X, PIN_Z = -0.052, AXIS_Z - 0.018   # 피니언 축(하이포이드처럼 조금 아래)
PIN_Y0 = 0.090         # 피니언 머리(이빨) 가운데 y
PIN_LEAN = math.radians(24)   # 피니언 이빨이 축에서 기운 각도
FLANGE_Y = 0.125       # 캐리어 플랜지 면 y
COMP_Y = 0.285         # 컴패니언 플랜지 y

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
    'StandBlue': material('StandBlue', '#1f3f8a', rough=0.45),
    'Cast': material('Cast', '#4b5156', metal=0.35, rough=0.7),
    'GearSteel': material('GearSteel', '#b8bcc0', metal=1.0, rough=0.28),
    'GearFace': material('GearFace', '#8f9499', metal=0.9, rough=0.4),
    'CaseIron': material('CaseIron', '#6e7378', metal=0.6, rough=0.55),
    'Steel': material('Steel', '#a9aeb3', metal=1.0, rough=0.3),
    'Bolt': material('Bolt', '#2f3336', metal=0.8, rough=0.4),
    'Black': material('Black', '#1a1a1a', rough=0.6),
}

def finish(ob, mat, smooth=True):
    ob.data.materials.clear(); ob.data.materials.append(M[mat])
    for p in ob.data.polygons: p.use_smooth = smooth
    return ob

def cyl(mat, r, depth, loc, axis='Z', verts=32, bevel=0.0, r2=None):
    rot = {'Z': (0, 0, 0), 'Y': (-math.pi / 2, 0, 0), 'X': (0, math.pi / 2, 0)}[axis]
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot)
    ob = bpy.context.active_object
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    if bevel:
        bv = ob.modifiers.new('bv', 'BEVEL'); bv.width = bevel; bv.segments = 2
        bpy.ops.object.modifier_apply(modifier='bv')
    return finish(ob, mat)

def box(mat, size, loc, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    ob = bpy.context.active_object; ob.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        bv = ob.modifiers.new('bv', 'BEVEL'); bv.width = bevel; bv.segments = 2
        bpy.ops.object.modifier_apply(modifier='bv')
    return finish(ob, mat)

def mesh_from(name, verts, faces, mat, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    return finish(ob, mat, smooth)

def ring_x(mat, r_out, r_in, x0, x1, segs=96):
    # 축이 X인 고리(링기어 몸통): 옆면은 평평, 둘레만 부드럽게
    vs, fs = [], []
    for x in (x0, x1):
        for r in (r_out, r_in):
            vs += [(x, r * math.cos(2 * math.pi * i / segs), AXIS_Z + r * math.sin(2 * math.pi * i / segs)) for i in range(segs)]
    o0, i0, o1, i1 = (k * segs for k in range(4))
    for i in range(segs):
        j = (i + 1) % segs
        fs += [(o0 + i, o0 + j, o1 + j, o1 + i), (i0 + j, i0 + i, i1 + i, i1 + j), (o1 + i, o1 + j, i1 + j, i1 + i), (o0 + j, o0 + i, i0 + i, i0 + j)]
    ob = mesh_from('ring', vs, fs, mat)
    for p in ob.data.polygons: p.use_smooth = abs(p.normal.x) < 0.5
    return ob

def tooth(a0):
    # 링기어 이빨 하나(−X 면에 붙어 비스듬히 휜 이빨). 옆면·이 끝은 길이 방향으로 부드럽게, 모서리는 또렷하게(점을 따로 둔다)
    x0, x1 = -RING_HALF + 0.001, -RING_HALF - TOOTH_H
    vs, fs, n = [], [], len(TOOTH_R)
    def strip(p, q):   # 두 줄(p, q)을 잇는 띠
        o = len(vs); vs.extend(p + q)
        fs.extend((o + i, o + i + 1, o + n + i + 1, o + n + i) for i in range(n - 1))
    up = Vector((0, 0, AXIS_Z))
    g0, g1, b0, b1 = ([flank(a0, r, x, sd) + up for r in TOOTH_R] for sd, x in ((1, x0), (1, x1), (-1, x0), (-1, x1)))
    strip(g1, g0); strip(b0, b1); strip(b1, g1)
    for i, flip in ((0, False), (-1, True)):   # 안쪽·바깥쪽 끝
        o = len(vs); vs.extend([g0[i], g1[i], b1[i], b0[i]]); f = (o, o + 1, o + 2, o + 3); fs.append(f[::-1] if flip else f)
    ob = mesh_from('tooth', vs, fs, 'GearSteel', smooth=True)
    bm = bmesh.new(); bm.from_mesh(ob.data)
    c = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
    bm.faces.ensure_lookup_table()
    for f in bm.faces:   # 면이 이빨 바깥을 보게(휜 정도가 작아 가운데 기준으로 충분하다: 각 칸의 가운데와 견준다)
        r = Vector((0, f.calc_center_median().y, f.calc_center_median().z - AXIS_Z)).length
        a = a0 + lean(min(max(r, R_O - TOOTH_L), R_O)); m = Vector(((x0 + x1) / 2, r * math.cos(a), r * math.sin(a) + AXIS_Z))
        if abs(r - R_O) < 1e-5 or abs(r - (R_O - TOOTH_L)) < 1e-5: m = c
        if f.normal.dot(f.calc_center_median() - m) < 0: f.normal_flip()
    bm.to_mesh(ob.data); bm.free()
    return ob

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.active_object; ob.name = name
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    return ob

def set_origin(ob, point):
    off = Vector(point) - ob.matrix_world.translation
    ob.data.transform(Matrix.Translation(-off))
    ob.location = Vector(point)

# ---------------- 링기어 + 차동 케이스(도는 부분) ----------------
teeth = [tooth(A0 + 2 * math.pi * k / TEETH) for k in range(TEETH)]   # k=0이 잴 이빨
bolts = []
for k in range(10):
    a = 2 * math.pi * (k + 0.5) / 10
    bolts.append(cyl('Bolt', 0.0075, 0.008, (RING_HALF + 0.004, 0.078 * math.cos(a), AXIS_Z + 0.078 * math.sin(a)), axis='X', verts=6))
ring = join([
    ring_x('GearFace', R_O - 0.002, R_IN, -RING_HALF, RING_HALF),
    ring_x('GearSteel', R_O - TOOTH_L + 0.002, R_IN + 0.004, -RING_HALF - 0.004, -RING_HALF + 0.001),   # 이뿌리 턱
    cyl('CaseIron', 0.072, 0.012, (RING_HALF + 0.006, 0, AXIS_Z), axis='X', verts=48, bevel=0.002),     # 케이스 플랜지(링기어 뒤)
    cyl('CaseIron', 0.050, 0.10, (RING_HALF + 0.055, 0, AXIS_Z), axis='X', verts=40, bevel=0.004),      # 차동 케이스 몸(뒤)
    cyl('CaseIron', 0.040, 0.05, (-0.025, 0, AXIS_Z), axis='X', verts=48, r2=R_IN - 0.001),             # 케이스 앞쪽(링기어 구멍 안)
    cyl('Steel', 0.028, 0.05, (-0.075, 0, AXIS_Z), axis='X', verts=32),                                   # 앞 베어링 목
    cyl('Steel', 0.028, 0.03, (RING_HALF + 0.12, 0, AXIS_Z), axis='X', verts=32),                         # 뒤 베어링 목
    cyl('Black', 0.012, 0.035, (-0.087, 0, AXIS_Z), axis='X', verts=20),                                  # 차축 스플라인 구멍(어둡게)
] + teeth + bolts, 'RingGear')
set_origin(ring, (0, 0, AXIS_Z))

# ---------------- 구동 피니언 + 컴패니언 플랜지(도는 부분) ----------------
pin_teeth = []
for k in range(10):
    a = 2 * math.pi * k / 10
    t = box('GearSteel', (0.008, 0.034, 0.010), (PIN_X + 0.024 * math.cos(a), PIN_Y0, PIN_Z + 0.024 * math.sin(a)))
    t.rotation_mode = 'QUATERNION'   # 상자 x(두께)를 반지름 방향으로 돌리고, 링기어 이빨처럼 비스듬히 기울인다
    t.rotation_quaternion = Quaternion((math.cos(a), 0, math.sin(a)), PIN_LEAN) @ Euler((0, -a, 0)).to_quaternion()
    bpy.context.view_layer.objects.active = t
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    pin_teeth.append(t)
comp_bolts = []
for k in range(4):
    a = 2 * math.pi * k / 4 + math.pi / 4
    comp_bolts.append(cyl('Bolt', 0.0055, 0.016, (PIN_X + 0.034 * math.cos(a), COMP_Y + 0.006, PIN_Z + 0.034 * math.sin(a)), axis='Y', verts=6))
pinion = join([
    cyl('GearSteel', 0.020, 0.036, (PIN_X, PIN_Y0, PIN_Z), axis='Y', verts=32, r2=0.026),      # 피니언 머리
    cyl('Steel', 0.015, COMP_Y - PIN_Y0, (PIN_X, (PIN_Y0 + COMP_Y) / 2, PIN_Z), axis='Y', verts=24),   # 피니언 축
    cyl('CaseIron', 0.046, 0.012, (PIN_X, COMP_Y, PIN_Z), axis='Y', verts=40, bevel=0.002),   # 컴패니언 플랜지
    cyl('CaseIron', 0.024, 0.03, (PIN_X, COMP_Y - 0.02, PIN_Z), axis='Y', verts=28),            # 플랜지 목
    cyl('Steel', 0.013, 0.014, (PIN_X, COMP_Y + 0.012, PIN_Z), axis='Y', verts=6),              # 피니언 너트
] + pin_teeth + comp_bolts, 'Pinion')
set_origin(pinion, (PIN_X, 0, PIN_Z))

# ---------------- 캐리어 하우징(고정) ----------------
cap_x = (-0.097, RING_HALF + 0.12)
housing_parts = [
    cyl('Cast', 0.062, COMP_Y - 0.04 - FLANGE_Y, (PIN_X, (FLANGE_Y + COMP_Y - 0.04) / 2, PIN_Z), axis='Y', verts=40, r2=0.040),   # 피니언 목(원뿔)
    box('Cast', (0.30, 0.016, 0.24), (0.0, FLANGE_Y + 0.008, AXIS_Z - 0.01), bevel=0.012),     # 캐리어 플랜지(판)
    box('Cast', (0.13, 0.05, 0.10), (PIN_X + 0.01, FLANGE_Y + 0.035, PIN_Z - 0.02), bevel=0.01),   # 플랜지 뒤 보강
]
for x in cap_x:   # 차동 케이스를 받치는 다리 + 베어링 캡
    housing_parts += [
        box('Cast', (0.026, FLANGE_Y + 0.004, 0.05), (x, FLANGE_Y / 2, AXIS_Z - 0.03), bevel=0.006),
        cyl('Cast', 0.042, 0.03, (x, 0, AXIS_Z), axis='X', verts=32, bevel=0.003),
        box('Cast', (0.03, 0.03, 0.07), (x, 0.0, AXIS_Z + 0.03), bevel=0.006),
        cyl('Bolt', 0.006, 0.012, (x, -0.018, AXIS_Z + 0.068), verts=6),
        cyl('Bolt', 0.006, 0.012, (x, 0.018, AXIS_Z + 0.068), verts=6),
    ]
for k in range(10):   # 플랜지 둘레 볼트(앞면)
    a = 2 * math.pi * k / 10
    housing_parts.append(cyl('Bolt', 0.006, 0.01, (0.125 * math.cos(a), FLANGE_Y - 0.004, AXIS_Z - 0.01 + 0.10 * math.sin(a)), axis='Y', verts=6))
housing = join(housing_parts, 'Housing')

# ---------------- 받침대(작업대 고정) ----------------
stand = join([
    box('StandBlue', (0.36, 0.24, 0.014), (0.0, FLANGE_Y + 0.06, 0.007), bevel=0.003),        # 바닥판
    box('StandBlue', (0.05, 0.05, AXIS_Z - 0.13), (-0.06, FLANGE_Y + 0.06, (AXIS_Z - 0.13) / 2 + 0.014), bevel=0.004),   # 기둥
    box('StandBlue', (0.05, 0.05, AXIS_Z - 0.13), (0.06, FLANGE_Y + 0.06, (AXIS_Z - 0.13) / 2 + 0.014), bevel=0.004),
    box('StandBlue', (0.24, 0.07, 0.016), (0.0, FLANGE_Y + 0.045, AXIS_Z - 0.115), bevel=0.003),   # 위 받침(플랜지 아래)
    box('StandBlue', (0.24, 0.012, 0.09), (0.0, FLANGE_Y + 0.02, AXIS_Z - 0.16), bevel=0.003),     # 플랜지를 무는 판
], 'Stand')

measure = bpy.data.objects.new('MeasurePoint', None); scene.collection.objects.link(measure)
measure.location = CONTACT + Vector((0, 0, AXIS_Z))
flange_pt = bpy.data.objects.new('FlangePoint', None); scene.collection.objects.link(flange_pt)
flange_pt.location = (PIN_X, COMP_Y, PIN_Z)

root = bpy.data.objects.new('DiffCarrier', None); scene.collection.objects.link(root)
bpy.context.view_layer.update()
for o in (stand, housing, ring, pinion, measure, flange_pt):
    w = o.matrix_world.copy(); o.parent = root; o.matrix_world = w

tris = 0
for o in scene.objects:
    if o.type == 'MESH':
        o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
print('TRIS', tris)
bpy.context.view_layer.update()
print('MEASURE %.4f %.4f %.4f' % tuple(measure.matrix_world.translation))
print('FLANGE %.4f %.4f %.4f' % tuple(flange_pt.matrix_world.translation))
print('AXIS_Z %.4f R_C %.4f' % (AXIS_Z, math.hypot(CONTACT.y, CONTACT.z)))
print('NORMAL %.4f %.4f %.4f' % tuple(NORMAL))
print('ARM %.5f YAW_FROM_Y %.3f deg' % (CONTACT.z * -NORMAL.y, math.degrees(math.atan2(-NORMAL.x, -NORMAL.y))))
bpy.ops.object.select_all(action='DESELECT')
for o in scene.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_cameras=False, export_lights=False, export_animations=False,
                          export_draco_mesh_compression_enable=False,
                          export_meshopt_compression_enable=True, export_meshopt_extension='EXT_meshopt_compression')
print('EXPORTED', OUT, os.path.getsize(OUT))

if PREVIEW:
    world = bpy.data.worlds.new('W'); scene.world = world
    if world.node_tree is None: world.use_nodes = True
    if HDRI:
        nt = world.node_tree; env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(HDRI)
        nt.links.new(env.outputs['Color'], nt.nodes['Background'].inputs['Color'])
    bpy.ops.mesh.primitive_plane_add(size=2, location=(0, 0, 0))
    fl = bpy.context.active_object; fl.data.materials.append(material('Bench', '#5a4632', rough=0.6))
    sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN')); sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), 0, math.radians(-60)); scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.lens = 40
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = 900, 700
    base_, ext = os.path.splitext(PREVIEW)
    for tag, loc, tgt in [('front34', (-0.75, -0.55, 0.6), (0.0, 0.05, 0.3)), ('teeth', (-0.55, 0.0, 0.42), (0.0, 0.0, 0.33)), ('top', (-0.25, -0.3, 0.75), (0.0, 0.0, 0.40)), ('heel', (-0.28, -0.10, 0.47), (0.0, -0.04, 0.40))]:
        cam.location = loc
        d = Vector(tgt) - Vector(loc)
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = f'{base_}_{tag}{ext}'
        bpy.ops.render.render(write_still=True)
        print('RENDERED', scene.render.filepath)
