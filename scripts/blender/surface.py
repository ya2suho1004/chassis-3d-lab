# 공통 굽기 단계: 만드는 스크립트(build_*.py)가 단색 재질로 만든 모델에 표면(색·틈새 그늘·거칠기·금속성·노멀)을 입힌다.
#   굽기: Blender -b --factory-startup --python scripts/blender/surface.py -- bake    <이름|파일.py> <작업폴더>
#   칠하기: Blender -b --factory-startup --python scripts/blender/surface.py -- compose <이름|파일.py> <작업폴더> <출력.glb>
# 나눈 까닭: 굽기(형상 재기 — 위치·방향·재질 번호·그늘·모서리)는 느리고 한 번이면 되고, 칠하기(무늬·색)는 몇 초라 여러 번 고쳐 본다.
# - 무늬는 재질 이름 → 종류(KIND) → 칠하는 함수(paint_*)로 정한다. 모델마다 다른 값은 MODELS에 둔다. 그림을 내려받지 않고 모두 계산한다.
# - 장면 조명은 굽지 않는다. 틈새 그늘(AO)만 굽는다. 움직이는 노드는 저 혼자 놓고 구운 그늘에, 제자리에 있을 때의 평균 어두움만 곱한다(돌아도 어색하지 않게).
# - 노드 이름·원점·부모·형상은 그대로다. 바꾸는 것은 UV와 재질뿐이고, 같은 노드 안의 재질은 KEEP에 적은 것만 남기고 하나(Surface)로 합친다.
# - 같은 모양(바퀴 넷, 좌우 대칭)은 그림 자리를 함께 쓴다.
# - 계측부는 건드리지 않는다: 눈금판·계기 화면 글자는 앱이 그리고, 여기서는 KEEP_AS_IS에 적은 재질을 원래 값 그대로 둔다.
import bpy, bmesh, math, mathutils, os, runpy, sys, time
import numpy as np
import mathutils.kdtree

HERE = os.path.dirname(os.path.abspath(__file__))
ARGV = sys.argv[sys.argv.index('--') + 1:]
MODE, NAME, WORK = ARGV[0], ARGV[1], ARGV[2]
OUT = ARGV[3] if len(ARGV) > 3 else None
T0 = time.time()
def log(*a): print('[surface %5.1fs]' % (time.time() - T0), *a, flush=True)

# ---------------- 모델별 값 ----------------
CAR = dict(size=1536, small=384, normal=384, split=True, pack='CONCAVE', margin=3.0, keep=['Paint'], car=True)
SHOP = dict(size=1024, keep=[])
MODELS = {
    'test-car': dict(CAR, script='build_test_car.py', keep=['Paint', 'TailLight'], colors={'Paint': '#e2dfd6', 'Accent': '#a8242a', 'Trim': '#1f2021'}, seats=(-0.18, -1.02, 1.22), lampfill=[((0.70, 1.87, 0.95), (0.20, 0.23, 0.19))]),
    'k3': dict(CAR, script='build_k3.py', colors={'Paint': '#c9ccc9', 'Turntable': '#b3201f'}, metal={'Paint': 0.62}, seats=(-0.25, -1.15, 1.13)),
    'avante': dict(CAR, size=1024, small=256, normal=0, script='build_avante.py', colors={'Paint': '#b9bdbd'}, metal={'Paint': 0.62}, seats=(-0.2, -1.05, 1.1)),
    'pride': dict(CAR, size=1024, small=256, normal=0, script='build_pride.py', colors={'Paint': '#dcdcd6'}, seats=(-0.2, -1.05, 1.18)),
    'brake-tester': dict(SHOP, script='build_brake_tester.py', size=1536, small=384, normal=384, pack='CONCAVE', margin=3.5, density={'Black': 0.6}, colors={'RedPaint': '#9c1f1d', 'RedWorn': '#7a2622', 'Yellow': '#d3a51d', 'Label': '#cfccc0'}, wear={'RedPaint': 1.45, 'RedWorn': 2.0}),
    'scissor-lift': dict(SHOP, script='build_scissor_lift.py', size=2048, color=1024, small=256, normal=256, colors={'Blue': '#34507f', 'BlueDark': '#2b4066', 'Tread': '#3d5680', 'Yellow': '#bf9a2c'}, wear={'Tread': 1.7, 'Blue': 1.3}),
    'abs-panel': dict(SHOP, small=256, normal=256, script='build_abs_panel.py', keep_as_is=['Screen'], colors={'Olive': '#6a6c56', 'OliveDark': '#55573f', 'Yellow': '#e3c21c'}, wear={'Yellow': 0.35, 'Olive': 0.7}),
    'transmission-simulator': dict(SHOP, color=512, small=256, script='build_transmission_simulator.py', colors={'Mint': '#86b8a4', 'MintDark': '#6b9583'}, wear={'Mint': 0.7}),
    'wheel-balancer': dict(SHOP, color=512, small=256, script='build_wheel_balancer.py', colors={'Blue': '#33548f', 'BlueDark': '#2a4270', 'Beige': '#cbc6b2'}),
    'tire-changer': dict(SHOP, color=512, small=256, script='build_tire_changer.py', colors={'Blue': '#33548f', 'BlueDark': '#2a4270', 'Beige': '#cbc6b2'}),
    'shock-stand': dict(SHOP, color=512, small=256, script='build_shock_stand.py', colors={'Red': '#a92426', 'Orange': '#c9661f'}),
    'shop-kit': dict(SHOP, script='build_shop_kit.py', size=2048, color=1024, small=256, normal=256),
}
CFG = MODELS[NAME]
# size = 굽는 크기, color = 내보내는 색 그림, small = 그늘·거칠기·금속성 그림, normal = 노멀 그림(0이면 넣지 않는다). 뒤의 셋은 size의 1/2, 1/4 …만 된다
SIZE = CFG['size']; COLOR = CFG.get('color', SIZE); SMALL = CFG.get('small', COLOR // 2); NORMAL = CFG.get('normal', SMALL)

# 재질 이름 → 종류. 없는 이름은 'paint'(칠한 철판)
KIND = {
    'Paint': 'carpaint', 'Glass': 'glass', 'Screen': 'asis', 'Digit': 'asis', 'Dial': 'label', 'Needle': 'plastic',
    'Trim': 'plastic', 'LowerGrey': 'plastic', 'Honeycomb': 'plastic', 'Panel': 'plastic', 'EngineBlack': 'plastic', 'Bezel': 'plastic', 'Black': 'plastic', 'Vent': 'void',
    'WellBlack': 'void', 'Pit': 'void', 'PitWall': 'pitwall',
    'HeadLight': 'lamp', 'TailLight': 'lamp', 'TailDark': 'lamp', 'Signal': 'lamp', 'Amber': 'lamp', 'DRL': 'lamp',
    'Plate': 'label', 'Label': 'label', 'Face': 'label', 'FaceLight': 'label', 'Paper': 'label',
    'Tire': 'tire', 'Rubber': 'rubber', 'Hose': 'rubber', 'Cable': 'rubber', 'Wire1': 'plastic', 'Wire2': 'plastic', 'Wire3': 'plastic', 'Plug': 'plastic',
    'Rim': 'rim', 'RimDark': 'rim', 'Machined': 'rim', 'Alloy': 'rim', 'Disc': 'brake', 'Caliper': 'brake',
    'Chrome': 'chrome', 'Bolt': 'steel', 'Steel': 'steel', 'Thread': 'steel', 'Hex': 'steel', 'Brass': 'steel', 'Lead': 'steel', 'Spring': 'steel', 'RollerRib': 'roller', 'Roller': 'roller',
    'Cast': 'cast', 'CastAlu': 'cast', 'Knuckle': 'cast', 'Grey': 'steel', 'TurnDial': 'plastic',
    'ButtonRed': 'plastic', 'ButtonGreen': 'plastic', 'Button': 'plastic', 'BtnOrange': 'plastic', 'BtnGrey': 'plastic',
    'Wood': 'wood', 'WoodEdge': 'wood', 'Wall': 'plaster', 'WallLow': 'plaster', 'Seat': 'plastic',
    'Tread': 'paint', 'RedWorn': 'paint', 'Beige': 'paint', 'BeigeDark': 'paint', 'Accent': 'plastic',
}
# 그림 자리 넓이 배율(종류별): 거의 안 보이는 곳은 줄이고 잔 부품은 키운다
DENSITY = {'void': 0.15, 'pitwall': 0.4, 'carpaint': 0.9, 'glass': 0.45, 'lamp': 1.3, 'label': 1.2, 'plaster': 0.6}

# ---------------- 작은 도구 ----------------
def lin(h):
    if not isinstance(h, str): return np.array(h[:3], np.float32)
    h = h.lstrip('#'); c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)
def to_srgb(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): t = np.asarray(t, np.float32); return a + (b - a) * (t[:, None] if np.ndim(a) == 2 or np.ndim(b) == 2 or (np.ndim(b) == 1 and len(b) == 3) else t)

_rng = np.random.default_rng(7)
_PERM = np.tile(_rng.permutation(256), 3).astype(np.int32)
_VAL = (_rng.random(256) * 2 - 1).astype(np.float32)
def vnoise(p):
    """3차원 값 잡음(-1~1). p: (n, 3)"""
    i = np.floor(p); f = (p - i).astype(np.float32); i = i.astype(np.int64) & 255
    u = f * f * f * (f * (f * 6 - 15) + 10)
    def h(dx, dy, dz): return _VAL[_PERM[_PERM[_PERM[(i[:, 0] + dx) & 255] + ((i[:, 1] + dy) & 255)] + ((i[:, 2] + dz) & 255)]]
    x0 = h(0, 0, 0) * (1 - u[:, 0]) + h(1, 0, 0) * u[:, 0]; x1 = h(0, 1, 0) * (1 - u[:, 0]) + h(1, 1, 0) * u[:, 0]
    x2 = h(0, 0, 1) * (1 - u[:, 0]) + h(1, 0, 1) * u[:, 0]; x3 = h(0, 1, 1) * (1 - u[:, 0]) + h(1, 1, 1) * u[:, 0]
    y0 = x0 * (1 - u[:, 1]) + x1 * u[:, 1]; y1 = x2 * (1 - u[:, 1]) + x3 * u[:, 1]
    return y0 * (1 - u[:, 2]) + y1 * u[:, 2]
_ROT = np.array([[0.36, 0.48, -0.8], [-0.8, 0.6, 0.0], [0.48, 0.64, 0.6]], np.float32)
def fbm(p, scale, octaves=4, gain=0.55):
    """size가 scale(m)인 얼룩에서 시작해 점점 잔 얼룩을 더한 잡음(-1~1쯤)"""
    q = p / scale; out = 0; a = 1.0; norm = 0
    for _ in range(octaves): out = out + a * vnoise(q); norm += a; a *= gain; q = q @ _ROT.T * 2.03 + 17.3
    return out / norm * 1.6

def stroke_tile(n, count, seed, len_cm, tile_m=1.0, width=(0.5, 1.1)):
    """이어 붙는 긁힘 그림(0~1): 가는 선을 아무 방향으로. n 픽셀 = tile_m 미터"""
    r = np.random.default_rng(seed); img = np.zeros((n, n), np.float32)
    for _ in range(count):
        L = r.uniform(*len_cm) / 100 / tile_m * n; a = r.uniform(0, math.pi); x, y = r.uniform(0, n, 2); bend = r.normal(0, 0.25)
        k = max(8, int(L * 1.6)); t = np.linspace(0, 1, k); ang = a + bend * t
        xs = x + np.cumsum(np.cos(ang)) * L / k; ys = y + np.cumsum(np.sin(ang)) * L / k
        w = r.uniform(*width); v = r.uniform(0.25, 1) * np.sin(np.pi * np.clip(t, 0.02, 0.98)) ** 0.4 * (r.random(k) > 0.12)
        for ox in (-1, 0, 1):
            for oy in (-1, 0, 1):
                px, py = np.floor(xs + ox), np.floor(ys + oy)
                d = np.hypot(px + 0.5 - xs, py + 0.5 - ys)
                np.maximum.at(img, (py.astype(int) % n, px.astype(int) % n), (v * np.clip(1.2 - d / w, 0, 1)).astype(np.float32))
    return img
def tri_sample(tile, P, N, tile_m, off=0.0):
    """점의 방향에 가장 가까운 축에서 비춰 그림을 읽는다"""
    n = tile.shape[0]; ax = np.argmax(np.abs(N), axis=1); q = P / tile_m * n + off * n
    u = np.where(ax == 0, q[:, 1], q[:, 0]); v = np.where(ax == 2, q[:, 1], q[:, 2])
    iu, iv = np.floor(u).astype(np.int64), np.floor(v).astype(np.int64); fu, fv = (u - iu).astype(np.float32), (v - iv).astype(np.float32)
    g = lambda a, b: tile[b % n, a % n]
    return (g(iu, iv) * (1 - fu) + g(iu + 1, iv) * fu) * (1 - fv) + (g(iu, iv + 1) * (1 - fu) + g(iu + 1, iv + 1) * fu) * fv

def pushpull(img, mask):
    """빈 곳을 가까운 값으로 메운다(밉맵에서 바탕색이 번지지 않게)"""
    if img.ndim == 2: return pushpull(img[..., None], mask)[..., 0]
    levels = [(img * mask[..., None], mask.astype(np.float32))]
    while levels[-1][1].shape[0] % 2 == 0:
        c, m = levels[-1]; h = c.shape[0] // 2
        c2 = c.reshape(h, 2, h, 2, -1).sum((1, 3)); m2 = m.reshape(h, 2, h, 2).sum((1, 3))
        levels.append((c2 / np.maximum(m2, 1e-6)[..., None] * (m2 > 0)[..., None], (m2 > 0).astype(np.float32)))
    c, m = levels[-1]; up = np.where(m[..., None] > 0, c, (c * m[..., None]).sum((0, 1)) / max(m.sum(), 1))
    for c, m in reversed(levels[:-1]):
        up = up.repeat(2, 0).repeat(2, 1); up = np.where(m[..., None] > 0, c, up)
    return up
def half(img):
    h = img.shape[0] // 2; return img.reshape(h, 2, h, 2, -1).mean((1, 3)).reshape(h, h, *img.shape[2:])

# ---------------- 형상 준비 ----------------
def mesh_objects(): return [o for o in bpy.context.scene.objects if o.type == 'MESH']
def coords(me): a = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', a); return a.reshape(-1, 3)
def slots(o): return [s.material.name for s in o.material_slots]

def find_twins(objs):
    """같은 모양끼리 묶는다: {물체: (본, 거울 축 또는 None)}"""
    twins, firsts = {}, []
    for o in objs:
        c = coords(o.data); hit = None
        for f in firsts:
            d = coords(f.data)
            if d.shape != c.shape or len(f.data.polygons) != len(o.data.polygons) or slots(f) != slots(o): continue
            if np.allclose(c, d, atol=1e-4): hit = (f, None); break
            for ax in range(3):
                s = np.ones(3); s[ax] = -1
                if np.allclose(c, d * s, atol=1e-4): hit = (f, ax); break
            if hit: break
        if hit: twins[o.name] = hit
        else: firsts.append(o)
    return firsts, twins

def select_only(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

def islands(me, uv):
    """그림 조각 번호(면마다). 같은 점에서 그림 자리도 같으면 이어진 것으로 본다"""
    nl = len(me.loops); lv = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', lv)
    key = np.round(uv * 1e5).astype(np.int64); k = np.stack([lv.astype(np.int64), key[:, 0], key[:, 1]], 1)
    _, node = np.unique(k, axis=0, return_inverse=True); node = node.ravel()
    ls = np.empty(len(me.polygons), np.int32); lt = ls.copy(); me.polygons.foreach_get('loop_start', ls); me.polygons.foreach_get('loop_total', lt)
    lab = np.arange(node.max() + 1); poly_of = np.repeat(np.arange(len(ls)), lt)
    while True:  # 면마다 가장 작은 번호를 퍼뜨린다
        m = np.full(len(ls), lab.size); np.minimum.at(m, poly_of, lab[node]); new = lab.copy(); np.minimum.at(new, node, m[poly_of]); new = new[new]
        if np.array_equal(new, lab): break
        lab = new
    return m, poly_of

def widen(firsts):
    """그림 점 하나보다 좁고 긴 조각(모서리를 깎은 면 등)은 좁은 쪽을 늘린다 — 그대로 두면 이웃 조각의 색이 줄로 샌다"""
    data = []; total = 0.0
    for o in firsts:
        me = o.data; uv = np.empty(len(me.loops) * 2, np.float32); lay = me.uv_layers[0].data; lay.foreach_get('uv', uv); uv = uv.reshape(-1, 2).astype(np.float64)
        isl, poly_of = islands(me, uv.astype(np.float32)); inv = np.unique(isl, return_inverse=True)[1][poly_of]
        st = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_start', st); nl = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', nl)
        nxt = np.arange(len(uv)) + 1; nxt[st + nl - 1] = st; total += np.abs(np.add.reduceat(uv[:, 0] * uv[nxt, 1] - uv[nxt, 0] * uv[:, 1], st)).sum() / 2
        data.append((o, lay, uv, inv))
    texel = math.sqrt(total / 0.6) / SIZE; count = 0
    for o, lay, uv, inv in data:
        n = np.bincount(inv); c = np.stack([np.bincount(inv, uv[:, k]) / n for k in (0, 1)], 1); d = uv - c[inv]
        xx, yy, xy = np.bincount(inv, d[:, 0] ** 2), np.bincount(inv, d[:, 1] ** 2), np.bincount(inv, d[:, 0] * d[:, 1])
        a = 0.5 * np.arctan2(2 * xy, xx - yy); u, v = np.stack([np.cos(a), np.sin(a)], 1), np.stack([-np.sin(a), np.cos(a)], 1)
        pu, pv = (d * u[inv]).sum(1), (d * v[inv]).sum(1); lo = np.full((len(n), 2), np.inf); hi = -lo
        for k, q in enumerate((pu, pv)): np.minimum.at(lo[:, k], inv, q); np.maximum.at(hi[:, k], inv, q)
        ext = hi - lo; need = (ext[:, 1] < 3.0 * texel) & (ext[:, 0] > 7 * texel); f = np.where(need, 3.0 * texel / np.maximum(ext[:, 1], texel * 0.02), 1.0); count += int(need.sum())
        out = c[inv] + u[inv] * pu[:, None] + v[inv] * (pv * f[inv])[:, None]; lay.foreach_set('uv', out.astype(np.float32).ravel())
    log('widened', count)

def unwrap(firsts):
    for o in firsts:
        while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.uv_layers.new(name='UVMap')
    select_only(firsts)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    if CFG.get('split'):  # 유리·차체·몰딩의 조각을 떼어 놓는다: 경계가 그림의 점이 아니라 모양을 따라 갈라져 톱니와 번짐이 없다
        for o in firsts:
            me = o.data; mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi); lt = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', lt)
            uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); uv[:, 0] += np.repeat(mi, lt) * 2.0; me.uv_layers[0].data.foreach_set('uv', uv.ravel())
    for o in firsts:
        me = o.data; uv = np.empty(len(me.loops) * 2, np.float32); lay = me.uv_layers[0].data; lay.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        isl, poly_of = islands(me, uv)
        mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi); area = np.empty(len(me.polygons), np.float32); me.polygons.foreach_get('area', area)
        dens = np.array([DENSITY.get(KIND.get(n.split('.')[0], 'paint'), 1.0) * CFG.get('density', {}).get(n.split('.')[0], 1.0) for n in slots(o)], np.float32)[mi]
        # 아래를 보는 낮은 면(차 바닥 등)은 거의 안 보이므로 자리를 줄인다
        nz = np.empty(len(me.polygons) * 3, np.float32); me.polygons.foreach_get('normal', nz); cz = np.empty(len(me.polygons) * 3, np.float32); me.polygons.foreach_get('center', cz)
        dens = np.where((nz[2::3] < -0.8) & (cz[2::3] < 0.42) & (area > 0.0004), dens * 0.35, dens)
        ids, inv = np.unique(isl, return_inverse=True); w = np.bincount(inv, area) + 1e-12; k = np.bincount(inv, area * dens) / w
        cx = np.bincount(inv[poly_of], uv[:, 0]) / np.bincount(inv[poly_of]); cy = np.bincount(inv[poly_of], uv[:, 1]) / np.bincount(inv[poly_of])
        s = k[inv][poly_of]; c = np.stack([cx[inv][poly_of], cy[inv][poly_of]], 1)
        lay.foreach_set('uv', ((uv - c) * s[:, None] + c).astype(np.float32).ravel()); log(o.name, 'islands', len(ids))
    widen(firsts)
    select_only(firsts)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM', rotate=True, scale=True, margin_method='FRACTION', margin=CFG.get('margin', 5.0) / SIZE, shape_method=CFG.get('pack', 'AABB'))
    bpy.ops.object.mode_set(mode='OBJECT')

# ---------------- 굽기 ----------------
def bake_nodes(mat, kind, idx, img):
    """재질을 '재는 재질'로 바꾼다. kind: geo_p(위치) geo_n(방향) id ao bevel"""
    if mat.node_tree is None: mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear(); N, L = nt.nodes, nt.links
    out = N.new('ShaderNodeOutputMaterial'); tex = N.new('ShaderNodeTexImage'); tex.image = img; N.active = tex; tex.select = True
    if kind == 'bevel':
        b = N.new('ShaderNodeBsdfPrincipled'); bv = N.new('ShaderNodeBevel'); bv.samples = 8; bv.inputs['Radius'].default_value = CFG.get('bevel', 0.005)
        L.new(bv.outputs[0], b.inputs['Normal']); L.new(b.outputs[0], out.inputs[0]); return
    e = N.new('ShaderNodeEmission'); L.new(e.outputs[0], out.inputs[0]); g = N.new('ShaderNodeNewGeometry')
    if kind == 'geo_p': L.new(g.outputs['Position'], e.inputs[0])
    elif kind == 'geo_n': L.new(g.outputs['Normal'], e.inputs[0])
    elif kind == 'id': e.inputs[0].default_value = ((idx[0] + 1) / 64, (idx[1] + 1) / 64, 1, 1)
    elif kind == 'ao':
        c = N.new('ShaderNodeCombineColor'); L.new(c.outputs[0], e.inputs[0])
        for k, d in enumerate((0.9, 0.05)):
            a = N.new('ShaderNodeAmbientOcclusion'); a.samples = 16; a.inputs['Distance'].default_value = d; L.new(a.outputs['AO'], c.inputs[k])
        bv = N.new('ShaderNodeBevel'); bv.samples = 8; bv.inputs['Radius'].default_value = CFG.get('bevel', 0.005)
        dot = N.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'; L.new(bv.outputs[0], dot.inputs[0]); L.new(g.outputs['Normal'], dot.inputs[1])
        m = N.new('ShaderNodeMath'); m.operation = 'SUBTRACT'; m.inputs[0].default_value = 1; L.new(dot.outputs['Value'], m.inputs[1]); L.new(m.outputs[0], c.inputs[2])

def material_edges(firsts, step=0.004):
    """재질이 바뀌는 모서리를 따라 촘촘히 찍은 점(세계 좌표) — 유리 둘레 고무와 틈새 때의 자리"""
    out = []
    for o in firsts:
        me = o.data; seen = {}
        for q in me.polygons:
            for e in q.edge_keys: seen.setdefault(e, set()).add(q.material_index)
        for (a, b), m in seen.items():
            if len(m) < 2: continue
            p, q = o.matrix_world @ me.vertices[a].co, o.matrix_world @ me.vertices[b].co; n = max(1, math.ceil((q - p).length / step)); out += [tuple(p.lerp(q, i / n)) for i in range(n + 1)]
    return np.array(out, np.float32).reshape(-1, 3)
def near_points(P, pts, radius):
    """P마다 가장 가까운 점까지의 거리(radius 밖은 radius). 같은 칸과 이웃 칸에 점이 있는 것만 잰다"""
    d = np.full(len(P), radius, np.float32)
    if not len(pts): return d
    key = lambda c: (c[:, 0] + 512) * 1048576 + (c[:, 1] + 512) * 1024 + (c[:, 2] + 512)
    c = np.floor(pts / radius).astype(np.int64); g = np.array([(i, j, k) for i in (-1, 0, 1) for j in (-1, 0, 1) for k in (-1, 0, 1)]); cells = np.unique(key((c[:, None] + g[None]).reshape(-1, 3)))
    cand = np.flatnonzero(np.isin(key(np.floor(P / radius).astype(np.int64)), cells)); tree = mathutils.kdtree.KDTree(len(pts))
    for i, q in enumerate(pts): tree.insert(q, i)
    tree.balance()
    for i in cand: d[i] = min(radius, tree.find(P[i])[2])
    return d

def bake():
    os.makedirs(WORK, exist_ok=True)
    sys.argv = [sys.argv[0], '--', os.path.join(WORK, NAME + '-plain.glb')] + CFG.get('args', [])
    runpy.run_path(os.path.join(HERE, CFG['script']), run_name='__main__')
    scene = bpy.context.scene; bpy.context.view_layer.update()
    objs = mesh_objects()
    for o in objs:
        for s in o.material_slots:
            m = s.material; p = m.node_tree.nodes.get('Principled BSDF')
            m['base'] = list(p.inputs['Base Color'].default_value)[:3]; m['metal'] = p.inputs['Metallic'].default_value; m['rough'] = p.inputs['Roughness'].default_value
            m['coat'] = p.inputs['Coat Weight'].default_value; m['emit'] = [x * p.inputs['Emission Strength'].default_value for x in p.inputs['Emission Color'].default_value][:3]
        # 차체: 뚫은 바퀴집 둘레의 음영이 톱니처럼 번지던 것을 꺾인 모서리로 나눠 바로잡는다(형상은 그대로)
        if CFG.get('car') and o.name == 'Body': o.data.set_sharp_from_angle(angle=math.radians(38))
        if CFG.get('car') and o.name == 'Body':  # 표면에 붙인 등 조각은 접힌 금이 드러나지 않게 매끈하게 둔다
            soft = {i for i, sl in enumerate(o.material_slots) if KIND.get(sl.material.name.split('.')[0]) == 'lamp'}; me = o.data
            at = me.attributes.get('sharp_edge')
            if at:
                for q in me.polygons:
                    if q.material_index in soft:
                        for li in q.loop_indices: at.data[me.loops[li].edge_index].value = False
    firsts, twins = find_twins(objs); log('unique', [o.name for o in firsts], 'twins', {k: (v[0].name, v[1]) for k, v in twins.items()})
    unwrap(firsts); log('unwrapped')
    bpts = material_edges(firsts) if CFG.get('split') else np.zeros((0, 3), np.float32); log('material edge points', len(bpts))
    # 짝은 본의 메시를 함께 쓰거나(같은 모양) 거울로 뒤집은 복사본을 쓴다 — 그림 자리는 같다
    mirrored = {}
    for o in objs:
        if o.name not in twins: continue
        f, ax = twins[o.name]
        if ax is None: o.data = f.data; continue
        if (f.name, ax) not in mirrored:
            me = f.data.copy(); bm = bmesh.new(); bm.from_mesh(me)
            for v in bm.verts: v.co[ax] = -v.co[ax]
            bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); mirrored[(f.name, ax)] = me
        o.data = mirrored[(f.name, ax)]
    # 바닥판: 땅에 닿는 물건의 아래가 어두워지게
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, CFG.get('ground', 0.0) - 0.001)); ground = bpy.context.active_object; ground.name = '__ground'
    gm = bpy.data.materials.new('__g'); ground.data.materials.append(gm)
    scene.render.engine = 'CYCLES'; cy = scene.cycles
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices()
    for d in pr.devices: d.use = d.type == 'METAL'
    cy.device = 'GPU'; cy.use_adaptive_sampling = False; cy.use_denoising = False
    scene.render.bake.margin = 0; scene.render.bake.use_clear = False
    names = sorted({n for o in firsts for n in slots(o)}); mats = {n: bpy.data.materials[n] for n in names}
    moving = {o.name for o in firsts if o.name in CFG.get('moving', []) or (o.parent and o.parent.type == 'EMPTY' and o.parent.parent is not None) or (o.name in ('Wheel', 'Turntable'))}
    log('moving', moving)
    res = {}
    def run(kind, samples, alone=False):
        img = bpy.data.images.new('b_' + kind, SIZE, SIZE, float_buffer=True, alpha=True, is_data=True)
        img.generated_color = (0, 0, 0, 0) if kind != 'bevel' else (0.5, 0.5, 1, 0); cy.samples = samples
        for oi, o in enumerate(firsts):
            for n in slots(o): bake_nodes(mats[n], kind, (names.index(n), oi), img)
            for q in objs: q.hide_render = alone and o.name in moving and q is not o
            ground.hide_render = alone and o.name in moving
            select_only([o])
            if kind == 'bevel': bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', margin=0, use_clear=False)
            else: bpy.ops.object.bake(type='EMIT', margin=0, use_clear=False)
        a = np.empty(SIZE * SIZE * 4, np.float32); img.pixels.foreach_get(a); bpy.data.images.remove(img); log('baked', kind); return a.reshape(SIZE, SIZE, 4)[..., :3]
    res['pos'] = run('geo_p', 1); res['nrm'] = run('geo_n', 1); ids = run('id', 1)
    res['mat'] = np.round(ids[..., 0] * 64).astype(np.int16) - 1; res['obj'] = np.round(ids[..., 1] * 64).astype(np.int16) - 1
    ao = run('ao', 12, alone=True)
    if moving:
        ctx = run('ao', 2)
        for oi, o in enumerate(firsts):
            if o.name not in moving: continue
            m = res['obj'] == oi; k = max(0.65, float(ctx[..., 0][m].mean() / max(ao[..., 0][m].mean(), 1e-3))); ao[..., 0][m] *= k; log('in-place shade', o.name, round(k, 2))
    res['ao'] = ao; res['bevel'] = run('bevel', 4)
    bpy.data.objects.remove(ground, do_unlink=True); bpy.data.materials.remove(gm)
    for q in objs: q.hide_render = False
    meta = dict(bpts=bpts, names=np.array(names), objs=np.array([o.name for o in firsts]), inv=np.array([np.array(o.matrix_world.inverted()) for o in firsts], np.float32),
                base=np.array([list(mats[n]['base']) for n in names], np.float32), metal=np.array([mats[n]['metal'] for n in names], np.float32), rough=np.array([mats[n]['rough'] for n in names], np.float32))
    np.savez(os.path.join(WORK, NAME + '.npz'), **{k: v.astype(np.float16) if v.dtype == np.float32 and k != 'pos' else v for k, v in res.items()}, **meta)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, NAME + '.blend')); log('filled %.2f' % (res['mat'] >= 0).mean())

# ---------------- 칠하기 ----------------
GRIME, DUST, RUST, STEEL_BARE, PRIMER = lin('#2b2620'), lin('#a29a8a'), lin('#5d3520'), lin('#8b8d8e'), lin('#77716a')
class Px:
    """한 종류로 칠할 점들의 값 묶음. 칠하는 함수가 col·rough·metal·h(높이 m)를 채운다"""
    pass

def grime(x, amount=1.0):
    """틈새 때: 가까운 틈(tight)과 넓은 그늘(ao)이 어두운 곳에 낀다"""
    t = np.clip((1 - x.tight) * 1.5, 0, 1) * (0.55 + 0.45 * x.nm) + 0.25 * np.clip(1 - x.ao, 0, 1) * np.clip(0.4 + x.nl, 0, 1)
    k = np.clip(t * amount, 0, 0.8); x.col = mix(x.col, GRIME, k * 0.75); x.rough = mix(x.rough, np.full_like(x.rough, 0.85), k * 0.6)
def dust(x, amount=1.0):
    """먼지: 위를 보는 면에 옅게, 바닥 가까이에 조금 더"""
    up = np.clip(x.N[:, 2], 0, 1) ** 2; low = sstep(0.45, 0.02, x.P[:, 2] - CFG.get('ground', 0))
    k = np.clip((0.06 * up + 0.14 * low) * (0.7 + 0.8 * x.nl + 0.3 * x.nm), 0, 0.5) * amount * np.clip(x.ao * 1.5, 0.2, 1)
    x.col = mix(x.col, DUST * 0.75, k); x.rough = np.clip(x.rough + k * 0.7, 0, 1)
def chips(x, amount, bare=STEEL_BARE):
    """칠 벗겨짐: 튀어나온 모서리에서 군데군데. 가장자리에 옅은 녹"""
    e = np.clip(x.edge * 9, 0, 1) * sstep(0.45, 0.85, x.tight)
    n = x.nm * 0.55 + x.nh * 0.45
    m = sstep(0.62, 0.78, e * (0.55 + 0.35 * amount) + n * 0.42 * min(1.2, 0.5 + amount * 0.5))* (e > 0.12)
    spot = sstep(0.80, 0.92, x.nh * 0.6 + x.nm * 0.5 + 0.16 * (amount - 1)) * 0.8  # 가운데에도 드문드문
    m = np.maximum(m, spot); halo = np.clip(sstep(0.45, 0.75, e * 0.7 + n * 0.45) - m, 0, 1) * (e > 0.1) * 0.35
    x.col = mix(x.col, RUST, halo * amount * 0.6); x.col = mix(x.col, mix(np.broadcast_to(bare, x.col.shape), RUST, np.clip(0.25 + x.nf * 0.6, 0, 0.8)) * 0.8, m)
    x.metal = mix(x.metal, np.full_like(x.metal, 0.55), m); x.rough = mix(x.rough, np.full_like(x.rough, 0.5), m); x.h = x.h - m * 0.00025
def scratches(x, amount, light=True):
    s = np.maximum(x.scr, 0.7 * x.scr2 * (x.nl > -0.1)) * amount
    x.col = mix(x.col, np.clip(x.col * 1.6 + 0.05, 0, 1) if light else x.col * 0.55, np.clip(s, 0, 1) * 0.5); x.rough = np.clip(x.rough + s * 0.18, 0, 1); x.h = x.h - s * 0.00008

def paint_paint(x):
    w = CFG.get('wear', {}).get(x.name, 1.0)
    x.col = x.base * (1 + 0.07 * x.nl + 0.05 * x.nm)[:, None]
    fade = np.clip(0.04 + 0.10 * x.nl, 0, 0.16) * np.clip(x.N[:, 2] * 0.6 + 0.4, 0, 1); x.col = mix(x.col, x.col.mean(1, keepdims=True) * 1.15 + 0.02, fade)  # 바랜 색
    x.rough = np.clip(x.rough0 + 0.02 + 0.10 * x.nm + 0.06 * x.nh, 0.2, 0.95); x.metal[:] = 0.0
    x.h = x.nf * 0.00004 + x.nh * 0.00012
    if x.name == 'Tread':  # 밟는 돌기: 윗면 칠이 닳아 밝은 쇠가 드러남
        top = np.clip(x.edge * 7, 0, 1) * np.clip(x.N[:, 2], 0, 1) * sstep(-0.35, 0.5, x.nl + 0.4 * x.nm); x.col = mix(x.col, STEEL_BARE * 0.75, top * 0.7); x.metal = np.maximum(x.metal, top * 0.5)
        x.col = mix(x.col, GRIME * 1.6, np.clip(x.N[:, 2], 0, 1) * np.clip(0.28 + 0.35 * x.nl, 0, 0.55))
    scratches(x, 0.55 * w); grime(x, 0.9 + 0.3 * w); chips(x, w); dust(x)
def paint_carpaint(x):
    x.col = x.base * (1 + 0.015 * x.nl)[:, None]; x.metal[:] = x.metal0; x.rough = np.clip(x.rough0 + 0.03 * x.nl, 0.1, 0.9); x.h = x.nl * 0.0002  # 넓은 물결은 아주 약하게
    lamp = x.fill
    near = x.seam * np.clip(0.7 + 0.3 * x.nm, 0, 1); x.col = mix(x.col, GRIME * 0.8, near * 0.7)  # 유리·몰딩과 만나는 틈
    x.col = mix(x.col, GRIME * 1.2, np.clip((1 - x.tight) * 1.3, 0, 0.7))
    low = sstep(0.62, 0.16, x.P[:, 2] - CFG.get('ground', 0)) * np.clip(0.28 + 0.40 * x.nm + 0.15 * x.nh, 0, 0.75)
    x.col = mix(x.col, DUST * 0.55, low * 0.6); x.rough = np.clip(x.rough + low * 0.35, 0, 1)
    x.col = mix(x.col, lin('#7d0f16'), lamp)  # 등 조각의 작은 틈으로 비치는 차체는 등 색으로
    scratches(x, 0.10); x.col = mix(x.col, DUST, np.clip(x.N[:, 2], 0, 1) ** 2 * np.clip(0.03 + 0.05 * x.nl, 0, 0.1))
def paint_glass(x):
    x.metal[:] = 0; P = x.L; fy, ry, top = CFG.get('seats', (0, -9, 1.2))
    v = 0.0022 + 0.0015 * np.clip(x.nl, 0, 1)
    side = np.abs(x.N[:, 0]) > 0.55
    def seat(yc, z=top): # 옆 창으로 비치는 의자 등받이와 머리 받침
        d = np.maximum(np.abs(P[:, 1] - yc + (P[:, 2] - z) * 0.25) / 0.075, (P[:, 2] - z + 0.2) / 0.09); h = np.hypot((P[:, 1] - yc + 0.02) / 0.07, (P[:, 2] - z + 0.03) / 0.075)
        return np.maximum(sstep(1.15, 0.85, d), sstep(1.15, 0.85, h))
    def heads(z=top): # 앞뒤 유리로 비치는 머리 받침 둘
        a = np.abs(np.abs(P[:, 0]) - 0.34); return np.maximum(sstep(1.15, 0.85, np.hypot(a / 0.12, (P[:, 2] - z + 0.05) / 0.08)), sstep(1.1, 0.9, np.maximum(a / 0.22, (P[:, 2] - z + 0.18) / 0.10)))
    s = np.where(side, np.maximum(seat(fy), seat(ry)), heads()) * 0.0045; x.col = (v + s)[:, None] * np.array([1, 1.04, 1.02], np.float32)
    far = np.where(side, sstep(top - 0.12, top + 0.12, P[:, 2]) * 0.004, 0); x.col = x.col + far[:, None]  # 건너편 창으로 드는 빛
    rim = x.border; x.col = mix(x.col, np.full(3, 0.004, np.float32), rim); x.rough = np.clip(0.035 + 0.05 * np.clip(x.nm + x.nl - 0.3, 0, 1) + (0.03 if CFG.get('split') else 0.5) * rim, 0.03, 0.8)  # 조각을 뗀 차는 둘레까지 매끈한 유리(거칠기가 변하는 띠가 밝은 테로 보인다)
    film = np.clip(0.012 + 0.02 * x.nl + 0.015 * x.nm, 0, 0.04) * (1 - rim); x.col = x.col + film[:, None] * DUST * 0.12; x.h = 0 * x.nl
def paint_plastic(x):
    x.col = np.maximum(x.base, 0.012) * (1 + 0.10 * x.nm + 0.05 * x.nl)[:, None]; x.metal[:] = 0; x.rough = np.clip(x.rough0 + 0.08 * x.nm + 0.04 * x.nh, 0.25, 0.95); x.h = x.nf * 0.00004
    e = np.clip(x.edge * 6, 0, 1); x.col = x.col * (1 + 0.5 * e * np.clip(0.5 + x.nm, 0, 1))[:, None]; scratches(x, 0.3); grime(x, 0.6); dust(x, 1.1)
def paint_void(x): x.col = np.maximum(x.base, 0.006) * (1 + 0.3 * x.nm)[:, None]; x.metal[:] = 0; x.rough[:] = 0.95; dust(x, 0.6)
def paint_pitwall(x): x.col = lin('#3a3734') * (1 + 0.25 * x.nm + 0.2 * x.nl)[:, None]; x.metal[:] = 0; x.rough[:] = 0.9; grime(x, 1.2); dust(x, 0.5)
def paint_lamp(x):
    x.col = x.base * (1 + 0.05 * x.nm)[:, None]; x.metal[:] = np.where(x.base.max() > 0.5, 0.35, 0.0) if x.base.min() > 0.2 else 0.0; x.rough = np.clip((0.09 if x.base.min() > 0.2 else 0.24) + 0.05 * x.nm, 0.05, 0.4)
    if x.base.min() > 0.2:  # 전조등: 반사판 결(세로 골)
        x.col = x.col * (0.55 + 0.35 * np.abs(np.sin(x.L[:, 0] * 260)) * (x.nl > -0.6))[:, None]
    else: x.col = x.col * (0.75 + 0.25 * np.abs(np.sin(x.L[:, 2] * 300)))[:, None]  # 후미등: 가로 골
    x.h = 0 * x.nl
def paint_label(x): x.col = mix(np.broadcast_to(x.base, (len(x.nl), 3)).copy(), lin('#b9ad8c'), np.clip(0.16 + 0.22 * x.nl + 0.12 * x.nm, 0, 0.45)); x.metal[:] = 0; x.rough = np.clip(x.rough0 + 0.08 * x.nm, 0.3, 0.9); scratches(x, 0.3, False); grime(x, 0.8)
def paint_tire(x):
    L = x.L; r = np.hypot(L[:, 1], L[:, 2]); a = np.arctan2(L[:, 2], L[:, 1]); R = r.max(); q = r / R
    x.col = lin('#1d1c1b') * (1 + 0.12 * x.nm + 0.08 * x.nh)[:, None]; x.metal[:] = 0; x.rough = np.clip(0.86 + 0.06 * x.nm, 0.6, 1)
    side = np.abs(x.N[:, 0]) > 0.45
    ring = lambda c, w: np.exp(-((q - c) / w) ** 2)
    rib = np.where(side, 0.0009 * (ring(0.965, 0.006) + ring(0.76, 0.006) + ring(0.72, 0.005)) + 0.00025 * np.sin(a * 220) * sstep(0.90, 0.915, q) * sstep(0.955, 0.945, q), 0)
    # 옆면 글자 띠: 읽을 수 없는 도드라진 덩어리(상표 아님)
    cell = np.floor(a * 26); rnd = np.modf(np.abs(np.sin(cell * 12.9898) * 43758.5453))[0]; fa = np.modf(a * 26 + 100)[0]
    seg = ((np.floor(a / (2 * np.pi) * 6) % 2) == 0) & (rnd > 0.22); bar = np.abs(np.modf(fa * 2.0)[0] - 0.5) > 0.2
    let = np.where(side & seg, sstep(0.815, 0.825, q) * sstep(0.875, 0.865, q) * (fa > 0.12) * (fa < 0.86) * np.where(rnd > 0.6, 1.0, bar), 0)
    x.h = rib + let * 0.0007 + x.nf * 0.00006
    x.col = mix(x.col, lin('#3a3835'), np.clip(let * 0.55 + np.where(side, 0.0, 0.28 + 0.25 * x.nm), 0, 0.7))
    k = np.clip(0.18 + 0.30 * x.nl + 0.2 * x.nm, 0, 0.5) * np.where(side, 0.55 + 0.6 * (ring(0.93, 0.03) + ring(0.74, 0.03)), 0.6); x.col = mix(x.col, DUST * 0.42, k)
    x.col = x.col * (0.55 + 0.45 * np.clip(x.tight * 1.2, 0, 1))[:, None]
def paint_rubber(x): x.col = np.maximum(x.base, 0.010) * (1.2 + 0.2 * x.nm)[:, None]; x.metal[:] = 0; x.rough = np.clip(0.82 + 0.08 * x.nm, 0, 1); x.h = x.nf * 0.00005; dust(x, 1.3)
def paint_rim(x):
    x.col = x.base * (0.92 + 0.05 * x.nm)[:, None]; x.metal[:] = 0.6 if x.base.mean() > 0.15 else 0.25; x.rough = np.clip(0.34 + 0.08 * x.nm + 0.03 * x.nh, 0.2, 0.8); x.h = x.nf * 0.00002
    k = np.clip((1 - x.tight) * 1.6 + 0.45 * np.clip(1 - x.ao, 0, 1) + 0.12 + 0.2 * x.nm, 0, 0.85); x.col = mix(x.col, lin('#3b2f27'), k * 0.72); x.metal = x.metal * (1 - k * 0.6); x.rough = np.clip(x.rough + k * 0.35, 0, 1); scratches(x, 0.35)
def paint_brake(x):
    r = np.hypot(x.L[:, 1], x.L[:, 2]); x.col = np.maximum(x.base * 0.75, 0.01) * (1 + 0.1 * np.sin(r * 2600))[:, None]; x.metal[:] = 0.6 if x.name == 'Disc' else 0.0; x.rough = np.clip(0.42 + 0.1 * x.nm, 0, 1)
    k = np.clip(0.35 + 0.5 * x.nm + 0.4 * (1 - x.tight), 0, 0.9); x.col = mix(x.col, RUST * 0.8, k * 0.8); x.metal = x.metal * (1 - k * 0.7); x.rough = np.clip(x.rough + 0.35 * k, 0, 1)
def paint_chrome(x): x.col = x.base * (0.95 + 0.05 * x.nm)[:, None]; x.metal[:] = 0.95; x.rough = np.clip(0.13 + 0.05 * x.nm + 0.08 * np.clip(x.nl, 0, 1), 0.06, 0.6); grime(x, 0.7); x.h = 0 * x.nl
def paint_steel(x):
    x.col = x.base * (0.82 + 0.10 * x.nm)[:, None]; x.metal[:] = 0.8; x.rough = np.clip(x.rough0 + 0.05 + 0.12 * x.nm + 0.05 * x.nh, 0.15, 0.9); x.h = x.nh * 0.00005
    k = sstep(0.15, 0.75, x.nm * 0.6 + x.nl * 0.35 + (1 - x.tight) * 0.9) * 0.55; x.col = mix(x.col, RUST, k); x.metal = x.metal * (1 - 0.7 * k); x.rough = np.clip(x.rough + 0.3 * k, 0, 1); scratches(x, 0.5); grime(x, 1.0)
def paint_cast(x):
    x.col = x.base * (0.85 + 0.12 * x.nm + 0.06 * x.nh)[:, None]; x.metal[:] = 0.45; x.rough = np.clip(0.58 + 0.08 * x.nm + 0.05 * x.nf, 0.3, 0.95); x.h = x.nf * 0.00012 + x.nh * 0.00010
    k = np.clip(0.15 + 0.45 * x.nl + 0.3 * x.nm + (1 - x.tight) * 0.7, 0, 0.7); x.col = mix(x.col, GRIME * 1.3, k * 0.7); x.metal = x.metal * (1 - 0.6 * k); grime(x, 1.0); dust(x, 0.7)
def paint_roller(x):
    ax = x.L[:, 0]; x.col = x.base * (0.95 + 0.15 * x.nm)[:, None] * 1.15; x.metal[:] = 0.55; x.rough = np.clip(0.50 + 0.10 * x.nm + 0.05 * x.nh, 0, 1); x.h = x.nh * 0.00012
    wear = np.exp(-(ax / 0.13) ** 2) * np.clip(0.75 + 0.3 * x.nm, 0, 1) * np.clip(x.tight * 1.4 - 0.4, 0, 1)  # 타이어가 닿는 가운데는 닦이고 고무가 묻는다
    k = sstep(-0.05, 0.6, x.nm * 0.55 + x.nl * 0.4 + 0.18) * (1 - 0.75 * wear) * 0.7; x.col = mix(x.col, RUST * 0.9, k); x.metal = x.metal * (1 - 0.75 * k); x.rough = np.clip(x.rough + 0.3 * k, 0, 1)
    x.col = mix(x.col, lin('#232221'), wear * 0.35); x.rough = mix(x.rough, np.full_like(x.rough, 0.38), wear * 0.6); grime(x, 1.1)
def paint_wood(x):
    P = x.P; long = 1 if CFG.get('grain') == 'y' else 0; g = np.stack([P[:, 0] * (0.12 if long == 0 else 1), P[:, 1] * (0.12 if long else 1), P[:, 2]], 1)
    n1, n2 = fbm(g + 3.1, 0.05, 4), fbm(g + 9.7, 0.012, 3); x.col = x.base * (1 + 0.16 * n1 + 0.12 * n2)[:, None]
    up = np.clip(x.N[:, 2], 0, 1); x.metal[:] = 0; x.rough = np.clip(0.48 + 0.10 * x.nm + 0.08 * x.nl, 0.25, 0.9); x.h = n2 * 0.00006
    stain = sstep(0.25, 0.75, x.nl * 0.7 + x.nm * 0.5) * up; x.col = mix(x.col, GRIME * 1.2, stain * 0.55); x.rough = mix(x.rough, np.full_like(x.rough, 0.38), stain * 0.6)  # 기름 얼룩
    e = np.clip(x.edge * 6, 0, 1) * np.clip(0.6 + x.nm, 0, 1); x.col = mix(x.col, np.clip(x.base * 1.7, 0, 1), e * 0.5); scratches(x, 0.9); grime(x, 0.8)
def paint_plaster(x): x.col = x.base * (1 + 0.03 * x.nl + 0.03 * x.nm)[:, None]; x.metal[:] = 0; x.rough[:] = 0.8; x.h = x.nm * 0.0004 + x.nh * 0.0001; low = sstep(0.5, 0, x.P[:, 2]) * np.clip(0.3 + 0.5 * x.nm, 0, 0.8); x.col = mix(x.col, GRIME, low * 0.5); chips(x, 0.6, lin('#a9a59c')); scratches(x, 0.6, False); grime(x, 0.6)
def paint_asis(x): x.col = np.broadcast_to(x.base, (len(x.nl), 3)).copy(); x.metal[:] = x.metal0; x.rough[:] = x.rough0

def compose():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, NAME + '.blend'))
    z = np.load(os.path.join(WORK, NAME + '.npz')); names = [str(n) for n in z['names']]
    mat, obj = z['mat'], z['obj']; mask = mat >= 0; H = mask.shape[0]
    pos = z['pos'].astype(np.float32); nrm = z['nrm'].astype(np.float32); ao = np.clip(z['ao'].astype(np.float32), 0, 1); bev = z['bevel'].astype(np.float32) * 2 - 1
    # 그늘의 잔 알갱이를 이웃 평균으로 누른다(조각 안에서만)
    def soften(a, n=2):
        for _ in range(n):
            s = a * mask; w = mask.astype(np.float32)
            for ax in (0, 1): s = s + np.roll(s, 1, ax) + np.roll(s, -1, ax); w = w + np.roll(w, 1, ax) + np.roll(w, -1, ax)
            a = np.where(mask, s / np.maximum(w, 1), a)
        return a
    wide, tight, edge = soften(ao[..., 0]), soften(ao[..., 1], 1), soften(ao[..., 2], 1)
    # 등 조각은 겹친 판끼리 가려 생긴 거짓 그늘을 버린다(조각 틈으로 비치는 차체도)
    lampy = mask & np.array([KIND.get(n.split('.')[0]) == 'lamp' for n in names])[np.maximum(mat, 0)]
    fillm = np.zeros_like(mask)
    for c, r in CFG.get('lampfill', []): fillm |= mask & (np.max(np.abs(np.abs(pos) - np.abs(np.array(c))) / np.array(r), axis=-1) < 1) & (tight < 0.6)
    for a in (wide, tight): a[lampy | fillm] = np.maximum(a[lampy | fillm], 0.92)
    # 겹친 판(표지 등)에서 뒤집혀 나온 둥글림은 버린다
    bev[bev[..., 2] < 0.6] = (0, 0, 1)
    flat = np.array([KIND.get(n.split('.')[0], 'paint') in ('lamp', 'label', 'glass', 'asis') for n in names])  # 표면에 얇게 붙인 조각은 둥글림을 쓰지 않는다
    bev[mask & flat[np.maximum(mat, 0)]] = (0, 0, 1)
    # 텍셀 하나가 실제 몇 m인지(노멀 세기 맞춤)
    def dist(ax):
        d = np.linalg.norm(np.roll(pos, -1, ax) - pos, axis=-1); ok = mask & np.roll(mask, -1, ax) & (np.roll(obj, -1, ax) == obj); return np.median(d[ok])
    texel = float(min(dist(0), dist(1))); log('texel mm %.2f' % (texel * 1000), 'fill %.2f' % mask.mean())
    # 재질이 바뀌는 가장자리(유리 둘레 고무, 문 틈 때)
    border = np.zeros_like(mask, np.float32); mk = np.zeros_like(mask)
    for ax in (0, 1):
        for s in (1, -1): q = np.roll(mat, s, ax); mk |= mask & (q >= 0) & (q != mat) & (np.linalg.norm(np.roll(pos, s, ax) - pos, axis=-1) < texel * 3)
    grow = mk.copy(); bw = max(1, round(0.014 / texel))
    for i in range(bw):
        border = np.where(grow & (border == 0), 1 - i / (bw + 1) * 0.35, border); g = grow.copy()
        for ax in (0, 1):
            for s in (1, -1): g |= np.roll(grow, s, ax) & mask & (np.roll(mat, s, ax) == mat)
        grow = g
    idx = np.flatnonzero(mask.ravel()); P = pos.reshape(-1, 3)[idx]
    if CFG.get('split'): e = near_points(P, z['bpts'], 0.016); b = np.zeros(H * H, np.float32); b[idx] = sstep(0.013, 0.009, e); border = b.reshape(H, H); b2 = np.zeros(H * H, np.float32); b2[idx] = sstep(0.007, 0.001, e); seam = b2.reshape(H, H); log('edges')
    else: seam = border
    N = nrm.reshape(-1, 3)[idx]; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
    M, O = mat.ravel()[idx], obj.ravel()[idx]
    inv = z['inv']; L = np.empty_like(P)
    for oi in range(len(inv)):
        m = O == oi; L[m] = P[m] @ inv[oi][:3, :3].T + inv[oi][:3, 3]
    Q = L + O[:, None] * 3.7  # 무늬 자리는 부품마다 다르게
    fields = dict(nl=fbm(Q, 0.55, 4), nm=fbm(Q + 5, 0.09, 4), nh=fbm(Q + 11, 0.018, 3), nf=fbm(Q + 23, 0.004, 2)); log('noise')
    st1, st2 = stroke_tile(1024, 90, 3, (3, 22)), stroke_tile(1024, 420, 5, (0.6, 4))
    fields.update(scr=tri_sample(st1, Q, N, 1.0), scr2=tri_sample(st2, Q, N, 0.6, 0.37), ao=wide.ravel()[idx], tight=tight.ravel()[idx], edge=edge.ravel()[idx], border=border.ravel()[idx], seam=seam.ravel()[idx], fill=(fillm & (seam <= 0)).ravel()[idx].astype(np.float32), P=P, L=L, N=N)
    col = np.zeros((len(idx), 3), np.float32); rough = np.zeros(len(idx), np.float32); metal = rough.copy(); hgt = rough.copy()
    for mi, n in enumerate(names):
        sel = np.flatnonzero(M == mi)
        if not len(sel): continue
        x = Px(); key = n.split('.')[0]; x.name = key
        for k, v in fields.items(): setattr(x, k, v[sel])
        x.base = lin(CFG['colors'][key]) if key in CFG.get('colors', {}) else z['base'][mi].copy(); x.rough0 = float(z['rough'][mi]); x.metal0 = float(CFG.get('metal', {}).get(key, z['metal'][mi]))
        x.col = np.broadcast_to(x.base, (len(sel), 3)).copy(); x.rough = np.full(len(sel), x.rough0, np.float32); x.metal = np.full(len(sel), x.metal0, np.float32); x.h = np.zeros(len(sel), np.float32)
        globals()['paint_' + KIND.get(key, 'paint')](x)
        col[sel], rough[sel], metal[sel], hgt[sel] = x.col, x.rough, x.metal, x.h
    log('painted')
    def grid(v, fill=0.0): g = np.full((H * H,) + v.shape[1:], fill, np.float32); g[idx] = v; return g.reshape((H, H) + v.shape[1:])
    C = pushpull(grid(col), mask); R, Mt = pushpull(grid(rough), mask), pushpull(grid(metal), mask); A = pushpull(np.where(mask, wide, 0), mask)
    # 높이 → 노멀: 조각 안에서만 기울기를 잰다. 모서리 둥글림(bevel)과 합친다
    hg = pushpull(grid(hgt), mask); gx, gy = [(np.roll(hg, -1, ax) - np.roll(hg, 1, ax)) / (2 * texel) for ax in (1, 0)]
    gx, gy = [np.clip(g, -0.6, 0.6) * mask for g in (gx, gy)]
    nx, ny, nz = bev[..., 0] - gx, bev[..., 1] - gy, np.maximum(bev[..., 2], 0.2); ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    NM = np.stack([nx / ln, ny / ln, nz / ln], -1); NM = pushpull(np.where(mask[..., None], NM, 0), mask)
    ORM = np.stack([A, np.clip(R, 0.03, 1), np.clip(Mt, 0, 1)], -1)
    def fit(a, to):
        while a.shape[0] > to: a = half(a)
        assert a.shape[0] == to, (a.shape, to); return a
    C, ORM = fit(C, COLOR), fit(ORM, SMALL); NM = fit(NM, NORMAL) if NORMAL else NM[:2, :2]
    NM /= np.maximum(np.linalg.norm(NM, axis=-1, keepdims=True), 1e-6)
    def image(name, a, srgb):
        n = a.shape[0]; im = bpy.data.images.new(name, n, n, alpha=False, float_buffer=False); im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
        buf = np.ones((n, n, 4), np.float32); buf[..., :3] = a; im.pixels.foreach_set(buf.ravel()); im.update(); im.filepath_raw = os.path.join(WORK, name + '.png'); im.file_format = 'PNG'; im.save(); return im
    ims = [image(NAME + '-color', to_srgb(C), True), image(NAME + '-orm', ORM, False)] + ([image(NAME + '-normal', NM * 0.5 + 0.5, False)] if NORMAL else [])
    export(names, ims)

def gltf_occlusion_group():
    g = bpy.data.node_groups.get('glTF Material Output')
    if not g: g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree'); g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    return g
def surface_material(name, ims, coat=0.0, emit=None):
    m = bpy.data.materials.new(name + '__'); 
    if m.node_tree is None: m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links; p = N['Principled BSDF']
    t = [N.new('ShaderNodeTexImage') for _ in ims]
    for q, im in zip(t, ims): q.image = im
    L.new(t[0].outputs[0], p.inputs['Base Color']); s = N.new('ShaderNodeSeparateColor'); L.new(t[1].outputs[0], s.inputs[0]); L.new(s.outputs[1], p.inputs['Roughness']); L.new(s.outputs[2], p.inputs['Metallic'])
    if len(ims) > 2: n = N.new('ShaderNodeNormalMap'); L.new(t[2].outputs[0], n.inputs['Color']); L.new(n.outputs[0], p.inputs['Normal'])
    o = N.new('ShaderNodeGroup'); o.node_tree = gltf_occlusion_group(); L.new(s.outputs[0], o.inputs['Occlusion'])
    if coat: p.inputs['Coat Weight'].default_value = coat; p.inputs['Coat Roughness'].default_value = 0.03
    if emit and max(emit) > 0: p.inputs['Emission Color'].default_value = (*emit, 1); p.inputs['Emission Strength'].default_value = 1
    return m

def export(names, ims):
    old = {n: bpy.data.materials[n] for n in names}; made = {'Surface': surface_material('Surface', ims)}
    for n in CFG.get('keep', []): made[n] = surface_material(n, ims, coat=float(old[n]['coat']), emit=list(old[n]['emit']))
    for n in CFG.get('keep_as_is', []):
        m = bpy.data.materials.new(n + '__'); 
        if m.node_tree is None: m.use_nodes = True
        p = m.node_tree.nodes['Principled BSDF']; o = old[n]; p.inputs['Base Color'].default_value = (*o['base'], 1); p.inputs['Metallic'].default_value = o['metal']; p.inputs['Roughness'].default_value = o['rough']
        p.inputs['Emission Color'].default_value = (*o['emit'], 1); p.inputs['Emission Strength'].default_value = 1; made[n] = m
    done = set()
    for o in mesh_objects():
        me = o.data
        if me.name in done: continue
        done.add(me.name); mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi)
        to = [n if n in made else 'Surface' for n in [s.name for s in me.materials]]; use = [n for n in made if n in {to[i] for i in np.unique(mi)}]
        new = np.array([use.index(n) if n in use else 0 for n in to], np.int32)[mi]
        me.materials.clear()
        for n in use: me.materials.append(made[n])
        me.polygons.foreach_set('material_index', new); me.update()
    for n in old: old[n].name = n + '_old'
    for n, m in made.items(): m.name = n
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_cameras=False, export_lights=False,
                              export_draco_mesh_compression_enable=False, export_meshopt_compression_enable=True, export_meshopt_extension='EXT_meshopt_compression',
                              export_image_format='WEBP', export_image_quality=CFG.get('quality', 82))
    log('EXPORTED', OUT, os.path.getsize(OUT))

bake() if MODE == 'bake' else compose()
