// tests/aisles.test.ts — 지나다니지 못하는 길목이 없다(2026-12-28 MOON "길목을 지나다니지 못하는 곳을 파악하고 간격을 넓혀 달라").
// 장비·기둥·벽 사이의 모든 간격을 재서, 까닭이 있는 틈(EXCEPTIONS) 말고는 사람이 지나가고, 그 간격을 실제로 걸어서 통과하는지 본다.
import { describe, expect, test } from 'vitest'
import raw from '../src/data/layout/layout.dev-provisional.json'
import { footprintOf, layoutForEntry, loadSceneLayout, nearEquipment, NEAR_RADIUS, pillarRect, withVehicleAt, type Pt, type Rect, type SceneLayout } from '../src/scene/layoutModel'
import { AVATAR_PAD, NAV_CELL, buildNavGrid, canStep, findPath, nearestFree, smoothPath, stickStep, type NavGrid } from '../src/scene/pathfind'

const base = loadSceneLayout(raw)
const EPS = 1e-6

/** 길목이 아닌 틈과 까닭. 이 목록에 없는 0.64 m보다 좁은 틈은 고쳐야 한다 */
const EXCEPTIONS: Record<string, string> = {
  'brake-tester-01|wall-east': '실측(시험기 동쪽 끝과 벽 0.5)',
  'brake-control-panel-01|wall-east': '조작부 뒤(0.2)',
  'brake-control-panel-01|brake-tester-01': '조작부는 시험기 바로 옆(0.1)',
  'brake-record-desk-01|brake-tester-01': '기록 책상은 시험기에 붙음(상판 중앙 실측)',
  'brake-record-desk-01|brake-vehicle-01': '시험기 위 차 옆면과 기록 책상(실측)',
  'parts-bench-01/톤휠|wall-east': '벽에 붙인 작업대 뒤', 'parts-bench-01/디스크|wall-east': '벽에 붙인 작업대 뒤',
  'parts-bench-01/차동|wall-east': '벽에 붙인 작업대 뒤', 'parts-bench-01/현가|wall-east': '벽에 붙인 작업대 뒤',
  'parts-bench-01/톤휠|wall-north': '벽에 붙인 작업대 옆',
  'parts-bench-01/디스크|parts-bench-01/톤휠': '이어 붙인 한 줄 작업대', 'parts-bench-01/디스크|parts-bench-01/차동': '이어 붙인 한 줄 작업대', 'parts-bench-01/차동|parts-bench-01/현가': '이어 붙인 한 줄 작업대',
  'transmission-simulator-01|wall-north': '벽에 붙인 시뮬레이터 뒤',
  'lift-zone-01/a|lining-shoe-stand-01': '리프트 1에 붙인 라이닝슈 스탠드',
}

interface Thing extends Rect { id: string }
const thingsOf = (l: SceneLayout): Thing[] => [
  ...l.equipment.map((e) => ({ id: e.id, ...footprintOf(e) })),
  ...l.pillars.map((p) => ({ id: p.id, ...pillarRect(p) })),
  { id: 'wall-north', xMin: l.mainZone.xMin, xMax: l.mainZone.xMax, zMin: -1, zMax: 0 },
  { id: 'wall-east', xMin: l.mainZone.xMax, xMax: l.mainZone.xMax + 1, zMin: l.mainZone.zMin, zMax: l.mainZone.zMax },
]
interface Gap { key: string; gap: number; /** 두 면 사이의 네모(길목 자리) */ strip: Rect; alongX: boolean }
/** 마주 보는(한 축으로 겹치는) 모든 쌍의 간격. 겹쳐 놓인 것(시험기 위 차)은 뺀다 */
function gapsOf(things: Thing[]): Gap[] {
  const out: Gap[] = []
  for (let i = 0; i < things.length; i++) for (let j = i + 1; j < things.length; j++) {
    const a = things[i]!, b = things[j]!, key = [a.id, b.id].sort().join('|')
    if (a.id.startsWith('wall') && b.id.startsWith('wall')) continue
    const x0 = Math.max(a.xMin, b.xMin), x1 = Math.min(a.xMax, b.xMax), z0 = Math.max(a.zMin, b.zMin), z1 = Math.min(a.zMax, b.zMax)
    const dx = x0 - x1, dz = z0 - z1
    if (dx < -EPS && dz < -EPS) continue // 겹쳐 놓임
    if (dx > EPS && dz > EPS) continue // 대각(아래 시험이 따로 본다)
    out.push(dx > dz ? { key, gap: dx, strip: { xMin: x1, xMax: x0, zMin: z0, zMax: z1 }, alongX: false } : { key, gap: dz, strip: { xMin: x0, xMax: x1, zMin: z1, zMax: z0 }, alongX: true })
  }
  return out
}
const things = thingsOf(base), gaps = gapsOf(things), grid = buildNavGrid(base)
const hit = (a: Rect, b: Rect) => a.xMin < b.xMax - EPS && b.xMin < a.xMax - EPS && a.zMin < b.zMax - EPS && b.zMin < a.zMax - EPS
const len = (p: Pt[]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - p[i]!.x, q.z - p[i]!.z), 0)

/** 빈 칸 덩어리(상하좌우) 수와 가장 작은 덩어리 */
function islands(g: NavGrid): Pt[] {
  const seen = new Uint8Array(g.cols * g.rows), out: Pt[] = []
  for (let s = 0; s < seen.length; s++) {
    if (g.blocked[s] || seen[s]) continue
    out.push(g.toWorld(s % g.cols, Math.floor(s / g.cols)))
    const q = [s]; seen[s] = 1
    while (q.length) {
      const k = q.pop()!, c = k % g.cols, r = (k - c) / g.cols
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nc = c + dc, nr = r + dr, n = nr * g.cols + nc
        if (nc >= 0 && nr >= 0 && nc < g.cols && nr < g.rows && !g.blocked[n] && !seen[n]) { seen[n] = 1; q.push(n) }
      }
    }
  }
  return out
}

describe('걷기 규칙', () => {
  test('칸 0.1 m, 사람 여유 0.27 m — 0.65 m 간격에는 칸이 어긋나도 늘 빈 칸이 있다', () => {
    expect([NAV_CELL, AVATAR_PAD]).toEqual([0.1, 0.27])
    expect(0.65 - 2 * AVATAR_PAD).toBeGreaterThan(NAV_CELL)
  })
  test('바깥 벽에도 사람 여유를 둔다(몸이 벽에 박히지 않는다), 트인 변은 끝까지 걷는다', () => {
    expect(grid.isBlocked(12, 0.15)).toBe(true)
    expect(grid.isBlocked(18.05, 6)).toBe(true)
    expect(grid.isBlocked(0.05, 7)).toBe(false)
  })
})

describe('간격', () => {
  test('까닭이 있는 틈 말고는 0.64 m보다 좁은 틈이 없다', () => {
    const narrow = gaps.filter((g) => g.gap < 0.64 && !(g.key in EXCEPTIONS))
    expect(narrow.map((g) => `${g.key} ${g.gap.toFixed(2)}`)).toEqual([])
  })
  test('예외 목록은 지금도 실제로 좁은 틈만 담고, 그 가운데 사람이 끼일 만한 0.25~0.64 m는 실측인 시험기·동쪽 벽뿐이다', () => {
    for (const key of Object.keys(EXCEPTIONS)) expect(gaps.find((g) => g.key === key)?.gap, key).toBeLessThan(0.64)
    expect(gaps.filter((g) => g.gap >= 0.25 && g.gap < 0.64).map((g) => g.key)).toEqual(['brake-tester-01|wall-east'])
  })
  test('모서리끼리 비스듬히 마주 본 곳도 사람이 지나간다(시험기 위 차와 조작부 사이는 시험기 위라 뺀다)', () => {
    for (let i = 0; i < things.length; i++) for (let j = i + 1; j < things.length; j++) {
      const a = things[i]!, b = things[j]!, key = [a.id, b.id].sort().join('|')
      const dx = Math.max(a.xMin, b.xMin) - Math.min(a.xMax, b.xMax), dz = Math.max(a.zMin, b.zMin) - Math.min(a.zMax, b.zMax)
      if (dx <= EPS || dz <= EPS || key === 'brake-control-panel-01|brake-vehicle-01') continue
      expect(Math.hypot(dx, dz), key).toBeGreaterThan(0.64)
    }
  })
  test('0.65 m 이상인 간격은 실제로 걸어서 통과한다(길목 한쪽 끝에서 다른 쪽 끝까지 그 틈을 지나는 길)', () => {
    let walked = 0
    for (const g of gaps) {
      if (g.gap < 0.65 - EPS || g.gap > 1.4) continue
      // 모서리만 살짝 겹쳐 마주 본 곳(20 cm 미만)은 길목이 아니라 모퉁이다
      if ((g.alongX ? g.strip.xMax - g.strip.xMin : g.strip.zMax - g.strip.zMin) < 0.2) continue
      // 사이에 다른 것이 끼어 있으면 그 간격은 길목이 아니다(그것과의 간격을 따로 본다)
      if (things.some((t) => !g.key.split('|').includes(t.id) && hit(t, g.strip))) continue
      const { strip: s, alongX } = g
      const mid = { x: (s.xMin + s.xMax) / 2, z: (s.zMin + s.zMax) / 2 }
      const ends: [Pt, Pt] = alongX ? [{ x: s.xMin, z: mid.z }, { x: s.xMax, z: mid.z }] : [{ x: mid.x, z: s.zMin }, { x: mid.x, z: s.zMax }]
      const p = findPath(grid, ends[0], ends[1])
      if (g.key === 'brake-record-desk-01|wall-east') { expect(grid.isBlocked(ends[0].x, ends[0].z), g.key).toBe(false); continue } // 책상 남쪽은 시험기 — 막다른 자리라 들어갈 수만 있으면 된다
      expect(p, g.key).not.toBeNull()
      const line = smoothPath(grid, p!, ends[0])
      expect(len(line), g.key).toBeLessThan(Math.hypot(ends[1].x - ends[0].x, ends[1].z - ends[0].z) + 0.25)
      for (const q of p!) expect(q.x > s.xMin - 0.3 && q.x < s.xMax + 0.3 && q.z > s.zMin - 0.3 && q.z < s.zMax + 0.3, g.key).toBe(true)
      walked++
    }
    expect(walked).toBeGreaterThan(25)
  })
})

describe('조이스틱으로 지나가기', () => {
  /** 한 방향으로 계속 밀었을 때 걸어간 자리(1.6 m/s, 60프레임) */
  const pushFrom = (p: Pt, dx: number, dz: number, meters: number) => {
    for (let i = 0; i < (meters / 1.6) * 60; i++) { const q = stickStep(grid, p, dx, dz, 1.6 / 60); if (!q) return p; p = q }
    return p
  }
  test('길목 어귀에서 가운데로부터 20 cm까지 비켜서 곧장 밀어도 걸리지 않고 통과한다', () => {
    let tried = 0
    for (const g of gaps) {
      const { strip: s, alongX } = g, long = alongX ? s.xMax - s.xMin : s.zMax - s.zMin
      if (g.gap < 0.65 - EPS || g.gap > 1.1 || long < 0.2 || g.key === 'brake-record-desk-01|wall-east' || things.some((t) => !g.key.split('|').includes(t.id) && hit(t, s))) continue
      for (const way of [1, -1]) for (const off of [-0.2, -0.1, -0.03, 0, 0.07, 0.15, 0.2]) {
        const from = alongX ? { x: way > 0 ? s.xMin - 0.4 : s.xMax + 0.4, z: (s.zMin + s.zMax) / 2 + off } : { x: (s.xMin + s.xMax) / 2 + off, z: way > 0 ? s.zMin - 0.4 : s.zMax + 0.4 }
        if (grid.isBlocked(from.x, from.z)) continue
        const p = pushFrom(from, alongX ? way : 0, alongX ? 0 : way, long + 0.9)
        const gone = way * (alongX ? p.x - (way > 0 ? s.xMin : s.xMax) : p.z - (way > 0 ? s.zMin : s.zMax))
        expect(gone, `${g.key} ${way} ${off}`).toBeGreaterThan(long - 0.05)
        tried++
      }
    }
    expect(tried).toBeGreaterThan(100)
  })
  test('장비 면을 정면으로 밀면 그 자리에 선다(옆으로 저절로 미끄러지지 않는다)', () => {
    const bench = things.find((t) => t.id === 'transmission-bench-01')!, from = { x: bench.xMin - 0.3, z: 5.5 }
    const p = pushFrom(from, 1, 0, 2)
    expect(Math.abs(p.z - from.z)).toBeLessThan(1e-9)
    expect(p.x).toBeLessThan(bench.xMin - AVATAR_PAD + 0.051)
  })
  test('비스듬히 밀면 장비를 따라 미끄러진다', () => {
    const bench = things.find((t) => t.id === 'transmission-bench-01')!
    const p = pushFrom({ x: bench.xMin - 0.3, z: 4 }, Math.SQRT1_2, Math.SQRT1_2, 2)
    expect(p.z).toBeGreaterThan(5)
    expect(p.x).toBeLessThan(bench.xMin)
  })
})

/** 앱에서 생기는 모든 상태: 진입 방향 × 시험 차가 있는 자리 */
const STATES = (['north', 'south', null] as const).flatMap((dir) => (['outside', 'lifted', 'onRollers'] as const).map((pose) => ({ name: `${dir ?? '미설정'}·${pose}`, layout: withVehicleAt(layoutForEntry(base, dir), pose) })))

describe.each(STATES)('바닥 전체 — $name', ({ layout }) => {
  const g = buildNavGrid(layout)
  test('빈 바닥이 하나로 이어져 있다', () => { expect(islands(g)).toHaveLength(1) })
  test('모든 장비 가까이에 설 자리가 있다', () => {
    for (const e of layout.equipment) {
      let ok = false
      for (let k = 0; k < g.blocked.length && !ok; k++) if (!g.blocked[k]) ok = nearEquipment(g.toWorld(k % g.cols, Math.floor(k / g.cols)), e, NEAR_RADIUS)
      expect(ok, e.id).toBe(true)
    }
  })
  test('네 연습 작업대마다, 가장 가까운 연습이 그것이 되는(단추가 뜨는) 설 자리가 있다', () => {
    const ids = ['parts-bench-01/디스크', 'parts-bench-01/차동', 'mt-endplay-bench-01', 'parts-bench-01/톤휠'], eq = ids.map((id) => layout.equipment.find((e) => e.id === id)!)
    const shown = new Set<string>()
    for (let k = 0; k < g.blocked.length; k++) {
      if (g.blocked[k]) continue
      const p = g.toWorld(k % g.cols, Math.floor(k / g.cols))
      const near = eq.filter((e) => nearEquipment(p, e, NEAR_RADIUS)).sort((a, b) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(p.x - b.x, p.z - b.z))[0]
      if (near) shown.add(near.id)
    }
    expect([...shown].sort()).toEqual([...ids].sort())
  })
})

describe('길찾기의 됨됨이', () => {
  const things0 = things.filter((t) => t.id !== 'wall-north' && t.id !== 'wall-east')
  const away = (p: Pt) => Math.min(...things0.map((r) => Math.hypot(Math.max(r.xMin - p.x, 0, p.x - r.xMax), Math.max(r.zMin - p.z, 0, p.z - r.zMax))))
  const walk = (a: Pt, b: Pt) => smoothPath(grid, findPath(grid, a, b)!, a)
  const sample = (line: Pt[]) => line.slice(1).flatMap((q, i) => { const p = line[i]!, n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.02); return Array.from({ length: n + 1 }, (_, k) => ({ x: p.x + ((q.x - p.x) * k) / n, z: p.z + ((q.z - p.z) * k) / n })) })
  test('넓은 곳에서는 장비에서 넉넉히(몸 반 폭 0.31 m보다 9 cm 더, 0.4 m 넘게) 떨어져 간다', () => {
    // 리프트 남쪽 끝(z 12.5)과 트인 남쪽 변(14.1) 사이의 넓은 길
    const line = walk({ x: 1.0, z: 13.2 }, { x: 13.6, z: 9.0 })
    expect(Math.min(...sample(line).map(away))).toBeGreaterThan(0.4)
  })
  test('한 줄로 뻗은 길목은 꺾이지 않고 곧게 지난다', () => {
    for (const [a, b] of [[{ x: 4.6, z: 5.2 }, { x: 4.6, z: 8.2 }], [{ x: 4.67, z: 0.6 }, { x: 4.67, z: 3.0 }], [{ x: 1.0, z: 8.0 }, { x: 9.5, z: 8.05 }]] as const) {
      const line = walk(a, b)
      expect(len(line)).toBeLessThan(Math.hypot(b.x - a.x, b.z - a.z) * 1.03)
    }
  })
  test('다듬은 길은 지그재그가 아니다: 꺾이는 점이 적고, 좌우로 번갈아 크게 꺾지 않는다', () => {
    const spots = [base.studentStart, ...base.equipment.flatMap((e) => (e.accessPoint ? [e.accessPoint] : [])), { x: 17.6, z: 5.0 }, { x: 9.3, z: 0.6 }, { x: 5.5, z: 13.5 }, { x: 16, z: 22 }, { x: 16.5, z: 1.5 }]
    for (const a of spots) for (const b of spots) {
      if (a === b) continue
      const line = walk(a, b)
      expect(line.length, JSON.stringify([a, b])).toBeLessThan(14)
      const turn = line.slice(2).map((q, i) => { const o = line[i]!, m = line[i + 1]!; return Math.atan2((m.x - o.x) * (q.z - m.z) - (m.z - o.z) * (q.x - m.x), (m.x - o.x) * (q.x - m.x) + (m.z - o.z) * (q.z - m.z)) })
      const seg = line.slice(1).map((q, i) => Math.hypot(q.x - line[i]!.x, q.z - line[i]!.z))
      for (let i = 1; i < turn.length; i++) if (turn[i]! * turn[i - 1]! < 0 && seg[i]! < 0.4) expect(Math.min(Math.abs(turn[i]!), Math.abs(turn[i - 1]!)), JSON.stringify(line)).toBeLessThan(0.6)
    }
  })
  test('가장 먼 길도 금방 찾는다(이 시험은 느린 기기를 생각해 60 ms로 넉넉히 본다)', () => {
    const a = { x: 0.5, z: 0.5 }, b = { x: 17.5, z: 23.8 }
    findPath(grid, a, b)
    const t = performance.now(); for (let i = 0; i < 5; i++) smoothPath(grid, findPath(grid, a, b)!, a)
    expect((performance.now() - t) / 5).toBeLessThan(60)
  })
})

describe('막힌 칸 안에 서게 되어도 갇히지 않는다', () => {
  const lift = things.find((t) => t.id === 'lift-zone-01/b')!
  const inside = { x: lift.xMin + 0.5, z: 10.5 }
  test('길찾기는 가장 가까운 빈 칸에서 시작한다', () => {
    const free = nearestFree(grid, inside)!
    expect(grid.isBlocked(free.x, free.z)).toBe(false)
    expect(free.x).toBeLessThan(lift.xMin)
    const p = findPath(grid, inside, base.studentStart)!
    expect(p[0]).toEqual(free)
  })
  test('조이스틱은 빈 쪽으로만 나아갈 수 있고, 더 깊이 들어가지는 않는다', () => {
    expect(canStep(grid, inside, { x: inside.x - 0.03, z: inside.z })).toBe(true)
    expect(canStep(grid, inside, { x: inside.x + 0.03, z: inside.z })).toBe(false)
    let p = inside; for (let i = 0; i < 60 && grid.isBlocked(p.x, p.z); i++) { const q = { x: p.x - 0.03, z: p.z }; expect(canStep(grid, p, q)).toBe(true); p = q }
    expect(grid.isBlocked(p.x, p.z)).toBe(false)
    expect(canStep(grid, p, inside)).toBe(false) // 빈 칸에서 막힌 칸으로는 못 들어간다
  })
})
