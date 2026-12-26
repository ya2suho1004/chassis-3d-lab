# 바닥·벽 무늬 그림(이어 붙는 무늬 값 그림 두 장, 외부 그림 없음) — 색은 앱의 셰이더가 입힌다(look/shopMaterials.ts).
#   Blender -b --factory-startup --python scripts/blender/build_shop_textures.py -- <public/assets/textures 폴더>
# floor-detail.webp: R 밝은 긁힘, G 어두운 얼룩·끌린 자국, B 광택(0.5 = 가운데)   — 한 장 = 3 m
# checker-detail.webp: 줄무늬 철판 — R·G 노멀 x·y(0.5 = 0), B 돌기(윗면 1) — 한 장 = 0.16 m
# wall-detail.webp : R 얼룩(0.5 = 가운데, 밝고 어두움), G 때·긁힘, B 잔 요철(높이) — 한 장 = 2.6 m
import bpy, math, os, sys
import numpy as np
OUT = sys.argv[sys.argv.index('--') + 1]; os.makedirs(OUT, exist_ok=True); N = 1024
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def noise(cells, seed, n=N, ay=None):
    """칸 수가 정수라 이어 붙는 값 잡음(-1~1)"""
    cy = ay or cells; g = np.random.default_rng(seed).random((cy, cells)) * 2 - 1
    x, y = np.arange(n) * cells / n, np.arange(n) * cy / n; i, j = x.astype(int), y.astype(int); f, h = x - i, y - j
    f, h = f * f * f * (f * (f * 6 - 15) + 10), h * h * h * (h * (h * 6 - 15) + 10); a = lambda p, q: g[(j + q) % cy][:, (i + p) % cells]
    return (a(0, 0) * (1 - f) + a(1, 0) * f) * (1 - h)[:, None] + (a(0, 1) * (1 - f) + a(1, 1) * f) * h[:, None]
def fbm(cells, seed, oct=5, gain=0.55):
    s, a, w = 0, 1.0, 0
    for k in range(oct): s = s + a * noise(cells * 2 ** k, seed + k * 13); w += a; a *= gain
    return s / w * 1.6
def strokes(count, seed, tile_m, length, width, bend=0.25, along=None):
    r = np.random.default_rng(seed); img = np.zeros((N, N))
    for _ in range(count):
        L = r.uniform(*length) / tile_m * N; a = r.uniform(0, math.pi) if along is None else along + r.normal(0, 0.12); x, y = r.uniform(0, N, 2); k = max(6, int(L * 1.5)); t = np.linspace(0, 1, k); an = a + r.normal(0, bend) * t
        xs, ys = x + np.cumsum(np.cos(an)) * L / k, y + np.cumsum(np.sin(an)) * L / k; w = r.uniform(*width); v = r.uniform(0.2, 1) * np.sin(np.pi * np.clip(t, 0.03, 0.97)) ** 0.5 * (r.random(k) > 0.1); R = int(math.ceil(w)) + 1
        for ox in range(-R, R + 1):
            for oy in range(-R, R + 1):
                px, py = np.floor(xs) + ox, np.floor(ys) + oy; d = np.hypot(px + 0.5 - xs, py + 0.5 - ys); np.maximum.at(img, (py.astype(int) % N, px.astype(int) % N), v * np.clip(w + 0.6 - d, 0, 1))
    return img
def spots(count, seed, r_px):
    r = np.random.default_rng(seed); img = np.zeros((N, N)); yy, xx = np.mgrid[0:N, 0:N]
    for _ in range(count):
        x, y, q, v = r.uniform(0, N), r.uniform(0, N), r.uniform(*r_px), r.uniform(0.3, 1); dx = (xx - x + N / 2) % N - N / 2; dy = (yy - y + N / 2) % N - N / 2; s = r.uniform(0.6, 1.5)
        img = np.maximum(img, v * sstep(1.15, 0.7, np.hypot(dx * s, dy / s) / q))
    return img
def save(name, ch, quality):
    n = ch[0].shape[0]; im = bpy.data.images.new(name, n, n, alpha=False); im.colorspace_settings.name = 'Non-Color'; b = np.ones((n, n, 4), np.float32)
    for k in range(3): b[..., k] = np.clip(ch[k], 0, 1)
    im.pixels.foreach_set(b.ravel()); im.file_format = 'WEBP'; p = os.path.join(OUT, name + '.webp'); im.filepath_raw = p; im.save(filepath=p, quality=quality); print('SAVED', p, os.path.getsize(p))
# 바닥
light = np.maximum.reduce([strokes(70, 1, 3, (0.05, 0.45), (0.35, 0.8)), 0.6 * strokes(420, 2, 3, (0.01, 0.10), (0.3, 0.6)), 0.8 * spots(26, 3, (1.0, 3.0))])
dark = np.maximum.reduce([0.75 * spots(10, 4, (3, 11)) * (0.6 + 0.4 * fbm(24, 40, 3)), 0.45 * strokes(26, 5, 3, (0.05, 0.35), (0.8, 2.4)), 0.35 * sstep(0.35, 1.0, fbm(6, 6, 5)), 0.25 * sstep(0.55, 1.1, fbm(40, 7, 3))])
gloss = 0.5 + 0.16 * fbm(5, 8, 5) + 0.06 * fbm(48, 9, 3) + 0.22 * light + 0.18 * dark
save('floor-detail', (light, dark, gloss), 88)
# 벽·기둥·천장·가구 공용
stain = 0.5 + 0.15 * fbm(4, 20, 6, 0.62) + 0.05 * fbm(36, 21, 3)
drip = sstep(0.55, 1.0, noise(40, 22, ay=3) * 0.8 + 0.4 * noise(90, 23, ay=5)) * 0.35
mark = np.maximum.reduce([0.5 * strokes(34, 24, 2.6, (0.03, 0.35), (0.3, 0.6)), 0.22 * strokes(9, 25, 2.6, (0.06, 0.25), (1.2, 2.6)), 0.7 * spots(16, 26, (0.8, 2.4)), 0.6 * drip, 0.22 * sstep(0.35, 1.0, fbm(9, 27, 6))])
bump = 0.5 + 0.22 * fbm(60, 28, 3) + 0.10 * fbm(8, 29, 3) - 0.2 * spots(18, 26, (1.0, 3.4))
half = lambda a: a.reshape(N // 2, 2, N // 2, 2).mean((1, 3))
save('wall-detail', tuple(half(a) for a in (stain, mark, bump)), 86)  # 얼룩은 흐린 무늬라 512²로 충분하다
# 줄무늬 철판: 엇갈린 렌즈 모양 돌기 네 개가 한 장
n = 256; v, u = np.mgrid[0:n, 0:n] / n; h = np.zeros((n, n))
for cx, cy, a in ((0.25, 0.25, 45), (0.75, 0.75, 45), (0.75, 0.25, -45), (0.25, 0.75, -45)):
    dx = (u - cx + 0.5) % 1 - 0.5; dy = (v - cy + 0.5) % 1 - 0.5; c, q = math.cos(math.radians(a)), math.sin(math.radians(a)); p, r = dx * c + dy * q, -dx * q + dy * c
    w = 0.045 * np.sqrt(np.clip(1 - (p / 0.19) ** 2, 0, 1)); h = np.maximum(h, sstep(1.0, 0.35, np.abs(r) / np.maximum(w, 1e-4)) * (np.abs(p) < 0.19))
gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 1.6, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 1.6
save('checker-detail', (0.5 - np.clip(gx, -1, 1) * 0.45, 0.5 - np.clip(gy, -1, 1) * 0.45, h), 92)
