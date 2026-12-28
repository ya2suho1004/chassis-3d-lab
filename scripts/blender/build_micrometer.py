# 외측 마이크로미터(0~25 mm, 래칫 스톱) — 디스크 두께 연습. Blender 5.x 화면 없이 실행.
#   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python scripts/blender/build_micrometer.py -- <출력.glb>
# 사진 11(청록색 프레임의 외측 마이크로미터)의 일반적인 모양이다. 실측 아님, 상표·글자 없음. 눈금과 숫자는 앱이 그려 붙인다(ThicknessRig.tsx).
# 노드: Micrometer(뿌리 = 앤빌 면 가운데) > Frame(프레임·앤빌·슬리브), Spindle(스핀들·심블, 원점 = 스핀들 면 가운데. 여는 만큼 +X로 물러나며 X축으로 돈다)
#       > Ratchet(래칫 손잡이, X축으로 혼자 돈다), AnvilPoint·SpindlePoint(닿는 면 가운데), ScalePoint(슬리브 0 눈금 자리, 기준선 위).
# three 좌표(앱에서 보는 자세): X = 재는 축(심블이 +X), −Y = 프레임의 등, +Z = 눈금 기준선이 보는 쪽. Blender 좌표는 (x, −z, y). 길이 단위는 아래에서 mm로 적고 m로 바꾼다.
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'micrometer.glb'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
MM = 0.001

# ---------------- 치수(mm, 앱의 MIC와 같아야 한다) ----------------
SPINDLE_R = 3.2        # 앤빌·스핀들 반지름
SCALE_X = 46.0         # 슬리브 0 눈금 = 다 닫혔을 때 심블 끝
SLEEVE_R = 6.5         # 슬리브 반지름
EDGE_R = 6.75          # 심블 끝(눈금이 있는 비스듬한 면의 시작) 반지름
THIMBLE_R = 9.0        # 심블 반지름
BEVEL = 7.0            # 비스듬한 면의 축 방향 길이
SLEEVE_END = 77.0      # 슬리브 끝(25 mm 열어도 심블 안에 있다)
IN_L, IN_R = -4.0, 30.0   # 프레임 입의 왼쪽·오른쪽 안쪽 면
DEEP = 9.0             # 재는 축에서 곧게 내려가는 깊이. 그 아래는 반원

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
    'FrameTeal': material('FrameTeal', '#3d7d86', metal=0.15, rough=0.42),
    'Plate': material('Plate', '#1c1f22', rough=0.55),                  # 손의 열을 막는 판
    'Satin': material('Satin', '#cfd3d5', metal=0.35, rough=0.48),      # 눈금이 있는 무광 크롬
    'Steel': material('Steel', '#b4babf', metal=0.9, rough=0.28),
    'Knurl': material('Knurl', '#a9afb3', metal=0.6, rough=0.55),
    'Carbide': material('Carbide', '#63686d', metal=0.8, rough=0.3),
}

# ---------------- 만드는 도구 ----------------
def P(x, y, z): return Vector((x, -z, y)) * MM   # three 좌표(mm) → Blender(m)

def mesh(verts, faces, mat, sharp=35):
    me = bpy.data.meshes.new('part'); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(sharp))
    me.materials.append(M[mat])
    ob = bpy.data.objects.new('part', me); scene.collection.objects.link(ob)
    return ob

def rings(sections, mat, sharp=35):
    """같은 수의 점을 가진 고리들을 차례로 잇고 양 끝을 막는다"""
    n = len(sections[0]); vs = [p for s in sections for p in s]; fs = []
    for a in range(len(sections) - 1): fs += [(a * n + i, a * n + (i + 1) % n, (a + 1) * n + (i + 1) % n, (a + 1) * n + i) for i in range(n)]
    fs += [tuple(range(n))[::-1], tuple((len(sections) - 1) * n + i for i in range(n))]
    return mesh(vs, fs, mat, sharp)

def lathe(mat, prof, segs=48, sharp=35, at=(0, 0)):
    """X축 둘레의 돌림 모양: prof = [(반지름, x)]"""
    return rings([[P(x, at[0] + r * math.cos(2 * math.pi * i / segs), at[1] + r * math.sin(2 * math.pi * i / segs)) for i in range(segs)] for r, x in prof], mat, sharp)

def knurl(mat, r, x0, x1, n, h):
    """축과 나란한 곧은 홈 n개: 볼록한 줄은 반지름 r, 골은 r - h. 양 끝은 바로 위로 band가 덮어 경계가 매끈한 원으로 보인다(골이 깊으면 끝이 톱니처럼 보인다)"""
    ring = [(r - (0 if q in (1, 2) else h), 2 * math.pi * (i + (0.0, 0.22, 0.58, 0.80)[q]) / n) for i in range(n) for q in range(4)]
    return rings([[P(x, a * math.cos(t), a * math.sin(t)) for a, t in ring] for x in (x0, x1)], mat, sharp=12)

def band(mat, r, x0, x1, segs=100):
    """매끈한 띠(모서리를 조금 죽인 고리)"""
    return lathe(mat, [(r - 0.8, x0), (r - 0.12, x0), (r, x0 + 0.12), (r, x1 - 0.12), (r - 0.12, x1), (r - 0.8, x1)], segs)

def join(objs, name, origin=(0, 0, 0)):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.active_object; ob.name = name; ob.data.name = name
    ob.data.transform(Matrix.Translation(-P(*origin))); ob.location = P(*origin)
    return ob

# ---------------- 프레임: 말굽 모양(가운데가 얇은 I자 단면) ----------------
CX, RI = (IN_L + IN_R) / 2, (IN_R - IN_L) / 2
def section(inner, outer, web):
    """안쪽 가장자리에서 바깥 가장자리로 가는 단면 한 바퀴. web = 가운데 살의 반 두께"""
    prof = [(0.0, 3.4), (0.07, 4.5), (0.20, 4.5), (0.28, web), (0.72, web), (0.80, 4.5), (0.93, 4.5), (1.0, 3.4)]
    at = lambda u: (inner[0] + (outer[0] - inner[0]) * u, inner[1] + (outer[1] - inner[1]) * u)
    return [P(*at(u), t) for u, t in prof] + [P(*at(u), -t) for u, t in reversed(prof)]
W_L, W_R, W_B = 9.5, 11.5, 13.0     # 앤빌 쪽 팔·심블 쪽 팔·등의 폭
stations = []
for y in (5.0, 0.0, -DEEP * 0.6): stations.append(((IN_L, y), (IN_L - W_L, y), 4.5 if y > -5 else 3.6))
N = 26
for k in range(N + 1):
    a = math.pi + math.pi * k / N
    f = k / N; w = (W_L + (W_R - W_L) * f) + (W_B - (W_L + W_R) / 2) * math.sin(math.pi * f)
    stations.append(((CX + RI * math.cos(a), -DEEP + RI * math.sin(a)), (CX + (RI + w) * math.cos(a), -DEEP + (RI + w) * math.sin(a)), 2.9))
for y in (-DEEP * 0.6, 0.0, 6.0): stations.append(((IN_R, y), (IN_R + W_R, y), 4.5 if y > -5 else 3.6))
frame = [rings([section(*s) for s in stations], 'FrameTeal', sharp=40)]
frame.append(lathe('FrameTeal', [(5.2, IN_L - W_L - 0.8), (6.2, IN_L - W_L + 0.2), (6.2, IN_L - 0.8), (5.6, IN_L)], 36))          # 앤빌을 무는 턱
frame.append(lathe('FrameTeal', [(7.4, IN_R), (8.2, IN_R + 0.8), (8.2, IN_R + W_R - 0.5), (7.6, IN_R + W_R + 0.4)], 40))          # 슬리브를 무는 턱
# 손의 열을 막는 판(앞뒤, 글자 없음)
for s in (1, -1):
    secs = []
    for k in range(15):
        a = math.radians(222 + (318 - 222) * k / 14); e = 1 - abs(k - 7) / 7
        half = 3.1 * min(1.0, 0.25 + 2.2 * e); mid = RI + (W_L + W_R) / 4 + (W_B - (W_L + W_R) / 2) / 2 * math.sin(a - math.pi)
        pt = lambda r, z: P(CX + r * math.cos(a), -DEEP + r * math.sin(a), s * z)
        secs.append([pt(mid - half, 2.5), pt(mid - half, 4.0), pt(mid - half + 0.5, 4.4), pt(mid + half - 0.5, 4.4), pt(mid + half, 4.0), pt(mid + half, 2.5)])
    frame.append(rings(secs, 'Plate'))
# 앤빌, 스핀들 고정 손잡이, 슬리브
frame += [
    lathe('Steel', [(SPINDLE_R, IN_L - 1.0), (SPINDLE_R, -1.4)], 40),
    lathe('Carbide', [(SPINDLE_R, -1.4), (SPINDLE_R, -0.15), (SPINDLE_R - 0.15, 0.0)], 40),
    lathe('Steel', [(7.2, IN_R + W_R + 0.3), (7.2, IN_R + W_R + 2.0), (6.9, IN_R + W_R + 2.3)], 40),
    lathe('Satin', [(SLEEVE_R, IN_R + W_R), (SLEEVE_R, SLEEVE_END)], 72),
]
# 고정 손잡이: 둥근 축에 짧고 도톰한 손잡이(끝이 둥글다)
LX, LZ = IN_R + 5.6, 10.0
def disk(at, r, u, w, n=24): return [P(*(at[k] + r * (math.cos(2 * math.pi * i / n) * u[k] + math.sin(2 * math.pi * i / n) * w[k]) for k in range(3))) for i in range(n)]
frame.append(rings([disk((LX, 0, z), r, (1, 0, 0), (0, 1, 0), 32) for r, z in ((2.9, 7.4), (2.9, 11.2), (2.75, 11.6), (2.3, 11.9))], 'Steel'))
frame.append(rings([disk((LX, y, LZ), r, (1, 0, 0), (0, 0, 1)) for r, y in [(1.25, -1.5), (1.45, -6.5)] + [(1.45 * math.cos(math.radians(d)), -6.5 - 1.45 * math.sin(math.radians(d))) for d in (22, 45, 67, 84)]], 'Steel'))
frame = join(frame, 'Frame')

# ---------------- 스핀들 묶음(다 닫힌 자리) ----------------
X = SCALE_X
spindle = join([
    lathe('Carbide', [(SPINDLE_R - 0.15, 0.0), (SPINDLE_R, 0.15), (SPINDLE_R, 1.4)], 40),
    lathe('Steel', [(SPINDLE_R, 1.4), (SPINDLE_R, X + 6)], 40),
    lathe('Satin', [(SLEEVE_R + 0.06, X + 3.0), (SLEEVE_R + 0.06, X), (EDGE_R, X), (THIMBLE_R, X + BEVEL), (THIMBLE_R, X + 13.0), (THIMBLE_R - 0.4, X + 13.3)], 100),
    band('Satin', THIMBLE_R + 0.1, X + 12.6, X + 13.8),
    knurl('Knurl', THIMBLE_R + 0.05, X + 13.2, X + 32.8, 54, 0.22),
    band('Satin', THIMBLE_R + 0.1, X + 32.2, X + 33.4),
    lathe('Satin', [(THIMBLE_R - 0.4, X + 32.8), (THIMBLE_R, X + 33.2), (THIMBLE_R, X + 36.0), (THIMBLE_R - 1.2, X + 37.4), (5.0, X + 37.8)], 48),
], 'Spindle')
R0 = X + 37.5
ratchet = join([
    lathe('Steel', [(3.6, R0), (3.6, R0 + 2.4)], 28),
    band('Satin', 5.4, R0 + 2.2, R0 + 3.2, 64),
    knurl('Knurl', 5.35, R0 + 2.7, R0 + 12.0, 32, 0.22),
    lathe('Satin', [(4.6, R0 + 11.5), (5.28, R0 + 11.5), (5.4, R0 + 11.62), (5.4, R0 + 13.4), (4.6, R0 + 14.2)], 64),
], 'Ratchet', (R0, 0, 0))

def empty(name, p, parent):
    e = bpy.data.objects.new(name, None); scene.collection.objects.link(e); e.location = P(*p); return (e, parent)
root = bpy.data.objects.new('Micrometer', None); scene.collection.objects.link(root)
kids = [(frame, root), (spindle, root), (ratchet, spindle), empty('AnvilPoint', (0, 0, 0), root), empty('SpindlePoint', (0, 0, 0), spindle), empty('ScalePoint', (SCALE_X, 0, SLEEVE_R), root)]
bpy.context.view_layer.update()
for o, parent in kids:
    w = o.matrix_world.copy(); o.parent = parent; o.matrix_world = w

total = 0
for o in scene.objects:
    if o.type == 'MESH': o.data.calc_loop_triangles(); n = len(o.data.loop_triangles); total += n; print('TRIS', o.name, n)
print('TRIS', total)
# 내보내기는 점의 자리를 12비트로 줄인다. 닿는 면이 0.05 mm 안에 있어야 하므로 이 실행에서만 자리를 17비트로 올린다(build_tone_wheel.py와 같다)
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
