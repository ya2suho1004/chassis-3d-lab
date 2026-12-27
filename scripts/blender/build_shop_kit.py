# 실습장 가구 묶음(작업대·올려 둔 부품·분해 스탠드·기록 책상과 의자) — 지금까지 앱 코드가 상자·원기둥으로 그리던 것을 같은 치수로 다시 만든다(설계 2026-12-26-realistic-equipment-look).
#   Blender -b --factory-startup --python scripts/blender/build_shop_kit.py -- <출력.glb>
# 치수(가로 w · 깊이 d · 높이 h)는 배치 자료(layout.dev-provisional.json)와 같다. 앱은 노드 이름으로 찾아 쓰고, 치수가 다르면 코드 모델로 그린다.
# 노드: Bench_<w>x<d>x<h>(cm) · Load_transmission · Load_parts_<w>x<d> · Stand_lining · Stand_prop · Desk. 원점은 바닥 가운데(Load는 작업대 윗면 가운데).
# Blender 좌표: X 동쪽, Y 북쪽(앱 -z), Z 위. 상표·글자는 넣지 않는다.
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'shop-kit.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
def lin(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
def material(name, color, metal=0.0, rough=0.5):
    m = bpy.data.materials.new(name)
    if m.node_tree is None: m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (*lin(color), 1); p.inputs['Metallic'].default_value = metal; p.inputs['Roughness'].default_value = rough
    return m
M = {n: material(n, *v) for n, v in {
    'Wood': ('#80603f', 0, 0.55), 'WoodDesk': ('#c79c66', 0, 0.45), 'WoodEdge': ('#6b4a30', 0, 0.6), 'Pit': ('#1a1a1a', 0, 0.9),
    'Frame': ('#5e7f5a', 0, 0.5), 'FrameShelf': ('#64805f', 0, 0.55), 'White': ('#c9c9c2', 0, 0.45), 'Rubber': ('#161616', 0, 0.9),
    'CastAlu': ('#a9adad', 0.7, 0.5), 'Cast': ('#4a4c4e', 0.6, 0.55), 'Steel': ('#a5aaae', 0.85, 0.35), 'Bolt': ('#b9bdc1', 1, 0.3), 'Disc': ('#8a8c8e', 0.9, 0.45),
    'Post': ('#4b5a68', 0, 0.5), 'Lining': ('#5a4a3c', 0, 0.9), 'Paper': ('#e6e4dc', 0, 0.7), 'Seat': ('#3f9a86', 0, 0.45), 'Block': ('#a8875a', 0, 0.7), 'Red': ('#9c2a26', 0, 0.5)}.items()}
parts = []
def put(ob, mat, smooth=40):
    ob.data.materials.append(M[mat]); ob.data.shade_smooth(); ob.data.set_sharp_from_angle(angle=math.radians(smooth)); parts.append(ob); return ob
def box(mat, size, loc, rot=(0, 0, 0), bevel=0.003, seg=2):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot); ob = bpy.context.active_object; ob.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        bv = ob.modifiers.new('b', 'BEVEL'); bv.width = min(bevel, min(size) * 0.45); bv.segments = seg; bpy.ops.object.modifier_apply(modifier='b')
    return put(ob, mat)
def cyl(mat, r, h, loc, axis='z', verts=24, r2=None):
    rot = {'z': (0, 0, 0), 'x': (0, math.pi / 2, 0), 'y': (math.pi / 2, 0, 0)}[axis]
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r if r2 is None else r2, depth=h, location=loc, rotation=rot); return put(bpy.context.active_object, mat)
def lathe(mat, prof, loc, axis='z', segs=40):
    """prof: [(높이, 반지름)] 닫힌 단면을 축 둘레로 돌린다"""
    bm = bmesh.new(); rings = [[bm.verts.new((r * math.cos(2 * math.pi * s / segs), r * math.sin(2 * math.pi * s / segs), a)) for a, r in prof] for s in range(segs)]; n = len(prof)
    for s in range(segs):
        A, B = rings[s], rings[(s + 1) % segs]
        for k in range(n):
            try: bm.faces.new((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]))
            except ValueError: pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('l'); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new('l', me); scene.collection.objects.link(ob)
    ob.rotation_euler = {'z': (0, 0, 0), 'x': (0, math.pi / 2, 0), 'y': (-math.pi / 2, 0, 0)}[axis]; ob.location = loc; return put(ob, mat, 35)
root = bpy.data.objects.new('ShopKit', None); scene.collection.objects.link(root)
spread = [0.0]
def group(name, width):
    """모은 조각을 한 물체로 합쳐 노드로 만든다. 그늘이 서로 섞이지 않게 옆으로 떨어뜨려 두고(노드 위치), 앱은 위치를 0으로 돌려 쓴다"""
    global parts
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); bpy.ops.object.join(); ob = bpy.context.active_object
    ob.name = name; ob.data.name = name; bpy.context.scene.cursor.location = (0, 0, 0); bpy.ops.object.origin_set(type='ORIGIN_CURSOR'); ob.parent = root
    spread[0] += width / 2 + 1.5; ob.location = (spread[0], 0, 0); spread[0] += width / 2; parts = []; return ob

# ---------------- 작업대 ----------------
def bench(w, d, h):
    t = 0.045; leg = 0.05; zt = h - t
    box('Wood', (w, d, t - 0.006), (0, 0, h - (t - 0.006) / 2), bevel=0.005)
    box('Pit', (w - 0.012, d - 0.012, 0.006), (0, 0, zt + 0.003), bevel=0)               # 상판 밑면(안 보이는 곳)
    n = 3 if d > 3 else 2; ys = [(-d / 2 + 0.05) + (d - 0.1) * i / (n - 1) for i in range(n)]
    for x in (-w / 2 + 0.05, w / 2 - 0.05):
        for y in ys:
            box('Frame', (leg, leg, zt - 0.02), (x, y, (zt - 0.02) / 2 + 0.018), bevel=0.004)
            box('Rubber', (leg + 0.012, leg + 0.012, 0.02), (x, y, 0.01), bevel=0.004)
        box('Frame', (0.03, d - 0.1, 0.055), (x, 0, zt - 0.0285), bevel=0.003)            # 상판 아래 테
        box('Frame', (0.028, d - 0.1 - leg, 0.03), (x, 0, 0.165), bevel=0.003)
    for y in ys:
        box('Frame', (w - 0.1, 0.03, 0.055), (0, y, zt - 0.0285), bevel=0.003); box('Frame', (w - 0.1 - leg, 0.028, 0.03), (0, y, 0.165), bevel=0.003)
    box('FrameShelf', (w - 0.10, d - 0.10, 0.004), (0, 0, 0.182), bevel=0)
    for x in (-w / 2 + 0.05, w / 2 - 0.05):                                              # 다리 위 볼트
        for y in ys: cyl('Bolt', 0.008, 0.006, (x + (0.027 if x > 0 else -0.027), y, zt - 0.03), 'x', 6)
    group('Bench_%dx%dx%d' % (round(w * 100), round(d * 100), round(h * 100)), w)
for w, d, h in ((1.3, 1.5, 0.8), (1.4, 1.5, 0.8), (0.75, 4.5, 0.8), (0.9, 0.9, 0.9), (0.9, 1.2, 0.9), (0.9, 1.1, 0.9), (0.9, 1.1, 1.2)): bench(w, d, h)

# ---------------- 올려 둔 수동 변속기(축은 Y) ----------------
for y in (-0.12, 0.14): box('Block', (0.34, 0.07, 0.05), (0, y, 0.025), bevel=0.004)
zc = 0.205
lathe('CastAlu', [(0, 0.10), (0.0, 0.175), (0.02, 0.178), (0.022, 0.168), (0.10, 0.145), (0.15, 0.12), (0.15, 0.05), (0.03, 0.09)], (0, -0.31, zc), 'y', 40)   # 클러치 하우징
for i in range(8):
    a = 2 * math.pi * (i + 0.5) / 8; cyl('Bolt', 0.009, 0.03, (0.166 * math.cos(a), -0.302, zc + 0.166 * math.sin(a)), 'y', 6)
    box('CastAlu', (0.010, 0.10, 0.030), (0.143 * math.cos(a), -0.235, zc + 0.143 * math.sin(a)), (0, -a + math.pi / 2, 0), 0.003)
box('CastAlu', (0.23, 0.30, 0.25), (0, -0.02, zc), bevel=0.028, seg=3)
for y in (-0.10, -0.04, 0.02, 0.08):
    box('CastAlu', (0.246, 0.008, 0.20), (0, y, zc), bevel=0.003); box('CastAlu', (0.17, 0.008, 0.264), (0, y, zc), bevel=0.003)
box('Cast', (0.19, 0.24, 0.018), (0, -0.02, zc + 0.132), bevel=0.005)                       # 윗 덮개
for x in (-0.08, 0.08):
    for y in (-0.12, -0.02, 0.08): cyl('Bolt', 0.008, 0.012, (x, y, zc + 0.145), 'z', 6)
cyl('Cast', 0.022, 0.09, (0.0, 0.03, zc + 0.18), 'z', 16, 0.016); cyl('Steel', 0.007, 0.13, (0.0, 0.045, zc + 0.27), 'z', 10); cyl('Rubber', 0.017, 0.03, (0, 0.045, zc + 0.335), 'z', 14)   # 변속 레버
lathe('CastAlu', [(0, 0.03), (0, 0.112), (0.015, 0.112), (0.03, 0.085), (0.17, 0.055), (0.20, 0.055), (0.20, 0.03)], (0, 0.13, zc), 'y', 32)   # 뒤 하우징
cyl('Steel', 0.021, 0.07, (0, 0.355, zc), 'y', 20); lathe('Steel', [(0, 0.015), (0, 0.052), (0.012, 0.052), (0.012, 0.015)], (0, 0.375, zc), 'y', 24)
cyl('Steel', 0.013, 0.20, (0, -0.33, zc), 'y', 18)                                            # 입력축
cyl('CastAlu', 0.035, 0.05, (0.13, 0.05, zc - 0.02), 'x', 20); cyl('Bolt', 0.013, 0.012, (0.12, -0.10, zc - 0.07), 'x', 6)
group('Load_transmission', 0.5)

# ---------------- 올려 둔 부품 셋(디스크·드럼·허브) ----------------
def load_parts(w, d):
    x0, y0 = w * 0.25, 0.3 * d * 0.5
    lathe('Disc', [(0, 0.045), (0, 0.125), (0.022, 0.125), (0.022, 0.075), (0.052, 0.072), (0.055, 0.066), (0.055, 0.032), (0.047, 0.032), (0.047, 0.045)], (-x0, y0, 0.001), 'z', 48)
    for i in range(5): a = 2 * math.pi * i / 5; cyl('Pit', 0.006, 0.003, (-x0 + 0.05 * math.cos(a), y0 + 0.05 * math.sin(a), 0.0555), 'z', 10)
    lathe('Cast', [(0, 0.11), (0, 0.128), (0.012, 0.128), (0.014, 0.120), (0.062, 0.118), (0.070, 0.108), (0.070, 0.03), (0.062, 0.03), (0.062, 0.10), (0.05, 0.11)], (0, 0, 0.001), 'z', 48)
    for i in range(20): a = 2 * math.pi * i / 20; box('Cast', (0.006, 0.006, 0.045), (0.120 * math.cos(a), 0.120 * math.sin(a), 0.038), (0, 0, a), 0.0015)
    lathe('Steel', [(0, 0.02), (0, 0.068), (0.012, 0.068), (0.016, 0.036), (0.085, 0.030), (0.085, 0.016), (0.02, 0.016)], (x0, -y0, 0.001), 'z', 36)
    for i in range(5): a = 2 * math.pi * i / 5; cyl('Bolt', 0.006, 0.04, (x0 + 0.053 * math.cos(a), -y0 + 0.053 * math.sin(a), 0.03), 'z', 10)
    group('Load_parts_%dx%d' % (round(w * 100), round(d * 100)), w)
for w, d in ((0.9, 0.9), (0.9, 1.2), (0.9, 1.1)): load_parts(w, d)

# ---------------- 라이닝 슈 분해 스탠드(1.1 × 1.0, 높이 1.0) ----------------
def base_frame(w, d):
    for x in (-w * 0.35 + 0.03, w * 0.35 - 0.03): box('Post', (0.06, d * 0.6, 0.05), (x, 0, 0.045), bevel=0.004)
    box('Post', (w * 0.7 - 0.12, 0.06, 0.05), (0, 0, 0.045), bevel=0.004)
    for x in (-w * 0.35 + 0.03, w * 0.35 - 0.03):
        for y in (-d * 0.27, d * 0.27): cyl('Rubber', 0.026, 0.02, (x, y, 0.01), 'z', 16)
base_frame(1.1, 1.0); cyl('Post', 0.038, 0.74, (0, 0, 0.44), 'z', 24); lathe('Post', [(0, 0.03), (0, 0.075), (0.012, 0.075), (0.012, 0.03)], (0, 0, 0.07), 'z', 24)
zc = 0.84
lathe('Cast', [(0, 0.02), (0, 0.150), (-0.006, 0.155), (-0.012, 0.150), (-0.012, 0.02)], (0, -0.05, zc), 'y', 48)      # 백 플레이트
for s in (1, -1):                                                                             # 슈와 라이닝(반원 띠)
    for mat, r0, r1, dy in (('Lining', 0.128, 0.137, 0.042), ('Steel', 0.122, 0.128, 0.042), ('Steel', 0.095, 0.122, 0.006)):
        bm = bmesh.new(); prev = None; n = 18
        for i in range(n + 1):
            a = math.radians(-58 + 116 * i / n); c, q = math.cos(a) * s, math.sin(a)
            cur = [bm.verts.new((r * c, y, r * q)) for r, y in ((r0, -dy / 2), (r1, -dy / 2), (r1, dy / 2), (r0, dy / 2))]
            if prev:
                for k in range(4): bm.faces.new((prev[k], prev[(k + 1) % 4], cur[(k + 1) % 4], cur[k]))
            else: bm.faces.new(cur)
            prev = cur
        bm.faces.new(prev[::-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = bpy.data.meshes.new('s'); bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new('s', me); scene.collection.objects.link(ob); ob.location = (0, -0.085, zc); put(ob, mat, 35)
cyl('Cast', 0.022, 0.075, (0, -0.085, zc + 0.108), 'x', 20); cyl('Steel', 0.008, 0.16, (0, -0.085, zc + 0.05), 'x', 12); cyl('Steel', 0.006, 0.17, (0, -0.09, zc - 0.075), 'x', 10)
lathe('Steel', [(0, 0.012), (0, 0.045), (-0.035, 0.040), (-0.035, 0.012)], (0, -0.055, zc), 'y', 28); box('Post', (0.09, 0.06, 0.14), (0, -0.025, zc - 0.03), bevel=0.006)
group('Stand_lining', 1.1)

# ---------------- 추진축·액슬 스탠드(1.6 × 1.5, 높이 0.9) ----------------
base_frame(1.6, 1.5)
for x in (-0.42, 0.42):
    box('Post', (0.05, 0.05, 0.62), (x, 0, 0.38), bevel=0.004); box('Post', (0.07, 0.14, 0.02), (x, 0, 0.695), bevel=0.004)
    for y in (-0.05, 0.05): box('Post', (0.05, 0.018, 0.09), (x, y * 1.25, 0.745), bevel=0.003)
zc = 0.7425                                        # 축(반지름 0.038)이 받침 바닥(0.705)에 얹힌다. 받침 양옆의 굵은 고리(0.040)는 받침 바깥에 온다
cyl('Post', 0.038, 0.92, (0, 0, zc), 'x', 32)
for x, s in ((-0.46, -1), (0.46, 1)):
    lathe('Cast', [(0, 0.0), (0, 0.040), (0.02 * s, 0.040), (0.05 * s, 0.028), (0.05 * s, 0.0)], (x, 0, zc), 'x', 28)
    for y in (-0.026, 0.026): box('Cast', (0.07, 0.014, 0.05), (x + s * 0.075, y, zc), bevel=0.005)
    cyl('Steel', 0.011, 0.075, (x + s * 0.092, 0, zc), 'y', 16); cyl('Steel', 0.011, 0.075, (x + s * 0.092, 0, zc), 'z', 16)
    for z in (-0.026, 0.026): box('Cast', (0.06, 0.05, 0.014), (x + s * 0.112, 0, zc + z), bevel=0.005)
    lathe('Cast', [(0, 0.0), (0, 0.055), (0.012 * s, 0.055), (0.012 * s, 0.0)], (x + s * 0.142, 0, zc), 'x', 28)
    for i in range(4): a = math.pi / 4 + i * math.pi / 2; cyl('Bolt', 0.006, 0.02, (x + s * 0.155, 0.042 * math.cos(a), zc + 0.042 * math.sin(a)), 'x', 8)
group('Stand_prop', 1.6)

# ---------------- 기록 책상(0.5 × 0.4 × 0.75)과 책상 아래로 밀어 넣은 초록 의자(배치 자리 밖으로 나가지 않는다) ----------------
w, d, h = 0.5, 0.4, 0.75
box('WoodDesk', (w, d, 0.022), (0, 0, h - 0.011), bevel=0.006); box('Pit', (w - 0.05, d - 0.05, 0.03), (0, 0, h - 0.038), bevel=0.002)
for s in (-1, 1):
    cyl('White', 0.013, h - 0.07, (s * (w / 2 - 0.05), 0, (h - 0.07) / 2 + 0.03), 'z', 16); cyl('White', 0.014, d * 0.9, (s * (w / 2 - 0.05), 0, 0.022), 'y', 16)
    for y in (-1, 1): cyl('Rubber', 0.017, 0.03, (s * (w / 2 - 0.05), y * d * 0.45, 0.02), 'y', 14)
    box('White', (0.02, d * 0.7, 0.02), (s * (w / 2 - 0.05), 0, h - 0.045), bevel=0.003)
cyl('White', 0.010, w - 0.1, (0, 0, 0.10), 'x', 14)
box('Paper', (0.20, 0.20, 0.0016), (0.02, -0.02, h + 0.001), (0, 0, 0.09), 0); cyl('Seat', 0.004, 0.13, (-0.14, -0.05, h + 0.005), 'y', 10)
yo = 0.0
box('Seat', (0.32, 0.32, 0.035), (0, yo, 0.42), bevel=0.016, seg=4)
for a in (-1, 1):
    for b in (-1, 1): box('Seat', (0.038, 0.038, 0.41), (a * 0.135, yo + b * 0.135, 0.205), (b * -0.05, a * 0.05, 0), 0.008)
for a in (-1, 1): box('Seat', (0.02, 0.26, 0.03), (a * 0.142, yo, 0.22), bevel=0.005); box('Seat', (0.26, 0.02, 0.03), (0, yo + a * 0.142, 0.26), bevel=0.005)
group('Desk', 0.5)

tris = 0
for o in scene.objects:
    if o.type == 'MESH': o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
print('TRIS', tris)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_cameras=False, export_lights=False,
                          export_draco_mesh_compression_enable=False, export_meshopt_compression_enable=True, export_meshopt_extension='EXT_meshopt_compression')
print('EXPORTED', OUT, os.path.getsize(OUT))
