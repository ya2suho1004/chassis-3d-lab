// tests/southEntry.test.ts — 남쪽 진입(교사 화면의 차량 진입 방향)에서도 과제를 할 수 있다(2026-12-28 MOON "남쪽 진입 문제도 고쳐줘").
// 들어온 차가 시험기·조작부 앞을 덮으므로 설 자리를 조작부 남쪽·동쪽 벽 옆으로 옮기고, 길찾기가 차의 지금 자리를 막는다.
import { describe, expect, test } from 'vitest'
import raw from '../src/data/layout/layout.dev-provisional.json'
import { OUTSIDE_DISTANCE } from '../src/scene/brakeRig'
import { facingTester, footprintOf, layoutForEntry, loadSceneLayout, nearEquipment, NEAR_RADIUS, pillarRect, vehiclePlacement, withVehicleAt, type Pt, type Rect, type SceneLayout } from '../src/scene/layoutModel'
import { buildNavGrid, findPath, smoothPath } from '../src/scene/pathfind'
import { panelView } from '../src/scene/viewMode'

const base = loadSceneLayout(raw)
const POSES = ['outside', 'lifted', 'onRollers'] as const
const BODY = 0.31 // 학생 반 폭(팔까지)
const MIRROR = 0.125 // 거울이 차 옆면(발자국)에서 나온 길이: test-car.glb 반 폭 0.922 − 0.8
const eq = (l: SceneLayout, id: string) => l.equipment.find((e) => e.id === id)!
const CAR = 'brake-vehicle-01', WORK = ['brake-tester-01', 'brake-control-panel-01'] as const
const south = layoutForEntry(base, 'south')
const hit = (a: Rect, b: Rect) => a.xMin < b.xMax - 1e-6 && b.xMin < a.xMax - 1e-6 && a.zMin < b.zMax - 1e-6 && b.zMin < a.zMax - 1e-6
const dist = (p: Pt, r: Rect) => Math.hypot(Math.max(r.xMin - p.x, 0, p.x - r.xMax), Math.max(r.zMin - p.z, 0, p.z - r.zMax))
/** 선분이 사각형 안을 지나는가 */
function crosses(a: Pt, b: Pt, r: Rect): boolean {
  let t0 = 0, t1 = 1
  for (const [p, q] of [[a.x - b.x, a.x - r.xMin], [b.x - a.x, r.xMax - a.x], [a.z - b.z, a.z - r.zMin], [b.z - a.z, r.zMax - a.z]] as const) {
    if (p === 0) { if (q <= 0) return false; continue }
    if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p)
  }
  return t0 < t1 - 1e-9
}
/** 차가 들어오고 나가며 쓸고 지나가는 자리(롤러 자리와 대기 자리를 잇는 띠) */
function swept(l: SceneLayout): Rect {
  const [a, b] = (['outside', 'onRollers'] as const).map((p) => footprintOf(eq(withVehicleAt(l, p), CAR))) as [Rect, Rect]
  return { xMin: Math.min(a.xMin, b.xMin), xMax: Math.max(a.xMax, b.xMax), zMin: Math.min(a.zMin, b.zMin), zMax: Math.max(a.zMax, b.zMax) }
}

describe('배치', () => {
  test('북쪽·미설정의 접근점과 근접 반경은 배치 자료 그대로다', () => {
    for (const dir of ['north', null] as const) for (const e of layoutForEntry(base, dir).equipment) {
      expect(e.accessPoint, e.id).toEqual(eq(base, e.id).accessPoint)
      expect(e.accessRadius, e.id).toBeUndefined()
    }
    expect(eq(layoutForEntry(base, null), CAR).label).toContain('진입 방향 미설정')
  })
  test('남쪽은 시험기와 조작부의 접근점만 (17.75, 10.25) 부근으로 바뀐다. 배치 자료는 그대로다', () => {
    for (const id of WORK) {
      const p = eq(south, id).accessPoint!
      expect(Math.hypot(p.x - 17.75, p.z - 10.25), id).toBeLessThan(0.15)
    }
    for (const e of south.equipment) if (!WORK.includes(e.id as never)) expect(e.accessPoint).toEqual(eq(base, e.id).accessPoint)
    expect(eq(base, 'brake-tester-01').accessPoint).toEqual({ x: 16.15, z: 9.7 })
  })
  test('대기 거리는 북 2.5, 남 3.5이고 장면과 길찾기가 같은 자리를 쓴다', () => {
    expect(OUTSIDE_DISTANCE).toEqual({ north: 2.5, south: 3.5 })
    for (const [dir, s] of [['north', -1], ['south', 1]] as const) {
      const l = layoutForEntry(base, dir), v = vehiclePlacement(base, dir)
      expect(eq(withVehicleAt(l, 'outside'), CAR).z).toBeCloseTo(v.z + s * OUTSIDE_DISTANCE[dir], 9)
      expect(eq(withVehicleAt(l, 'onRollers'), CAR).z).toBeCloseTo(v.z, 9)
      expect(eq(withVehicleAt(l, 'lifted'), CAR).z).toBeCloseTo(v.z, 9)
    }
  })
  test('대기하는 차가 장비·기둥·벽과 겹치지 않는다(남·북), 남쪽은 0.6 m 넘게 떨어진다', () => {
    for (const dir of ['north', 'south'] as const) {
      const l = withVehicleAt(layoutForEntry(base, dir), 'outside'), car = footprintOf(eq(l, CAR))
      for (const r of [...l.equipment.filter((e) => e.id !== CAR).map(footprintOf), ...l.pillars.map(pillarRect)]) {
        expect(hit(car, r)).toBe(false)
        if (dir === 'south') expect(Math.max(car.xMin - r.xMax, r.xMin - car.xMax, car.zMin - r.zMax, r.zMin - car.zMax)).toBeGreaterThan(0.6)
      }
      expect(car.xMax).toBeLessThan(base.mainZone.xMax)
      expect(car.zMax).toBeLessThan(base.absProtrusion!.zMax)
    }
  })
})

describe.each(['north', 'south'] as const)('걸어가기(%s)', (dir) => {
  test.each(POSES)('차가 %s일 때: 시작점 ↔ 설 자리, 설 자리 → 교관·다른 장비로 길이 있고 차·장비를 뚫지 않는다', (pose) => {
    const l = withVehicleAt(layoutForEntry(base, dir), pose), g = buildNavGrid(l)
    const rects = [...l.equipment.map(footprintOf), ...l.pillars.map(pillarRect)]
    const npc = { x: l.npc.x - 1, z: l.npc.z }, turning = eq(l, 'min-turning-radius-01').accessPoint!
    const work = WORK.map((id) => eq(l, id).accessPoint!)
    const pairs: Array<[Pt, Pt]> = work.flatMap((w) => [[l.studentStart, w], [w, l.studentStart], [w, npc], [npc, w], [w, turning], [turning, w], [w, { x: 9.6, z: 13.4 }], [w, { x: 16.5, z: 1.5 }]] as Array<[Pt, Pt]>)
    pairs.push([work[0]!, work[1]!])
    for (const [a, b] of pairs) {
      const p = findPath(g, a, b), why = `${a.x},${a.z}→${b.x},${b.z}`
      expect(p, why).not.toBeNull()
      const s = smoothPath(g, p!, a), line = s[0] === a ? s : [a, ...s]
      expect(line[line.length - 1]).toEqual({ x: b.x, z: b.z })
      for (let i = 1; i < line.length; i++) for (const r of rects) expect(crosses(line[i - 1]!, line[i]!, r), why).toBe(false)
    }
  })
  test('시험기·조작부를 조작할 수 있는 모든 자리에서 학생이 들어오고 나가는 차와 겹치지 않는다', () => {
    const l = layoutForEntry(base, dir), body = swept(l), lane = { ...body, xMin: body.xMin - MIRROR, xMax: body.xMax + MIRROR }
    let spots = 0
    for (const pose of POSES) {
      const g = buildNavGrid(withVehicleAt(l, pose))
      for (let x = 13; x < 18.15; x += 0.05) for (let z = 7; z < 14; z += 0.05) {
        const p = { x, z }
        if (g.isBlocked(x, z) || !WORK.some((id) => nearEquipment(p, eq(l, id), NEAR_RADIUS))) continue
        spots++
        // 북쪽은 차가 시험기 북쪽에서 오므로 시험기 남쪽의 설 자리와 만나지 않는다. 사각형 몸(반 폭)으로 본다
        expect(dist(p, lane), `${x.toFixed(2)},${z.toFixed(2)}`).toBeGreaterThan(dir === 'south' ? BODY : 0.2)
      }
    }
    expect(spots).toBeGreaterThan(100)
  })
})

describe('계기 보기 카메라', () => {
  const panel = eq(base, 'brake-control-panel-01')
  /** 카메라와 표시창 네 귀퉁이 사이에서, near보다 먼 곳에 차(거울까지)가 끼어드는가 */
  const blocked = (dir: 'north' | 'south', pose: (typeof POSES)[number]) => {
    const l = withVehicleAt(layoutForEntry(base, dir), pose), v = panelView(panel, facingTester(l, panel)), c = footprintOf(eq(l, CAR))
    const car = { ...c, xMin: c.xMin - MIRROR, xMax: c.xMax + MIRROR }
    const f = facingTester(l, panel), fx = -Math.sin(f), fz = -Math.cos(f)
    return [-0.3, 0, 0.3].some((side) => {
      const at = { x: panel.x + fx * 0.25 - fz * side, z: panel.z + fz * 0.25 + fx * side }, cam = { x: v.position[0], z: v.position[2] }
      const d = Math.hypot(at.x - cam.x, at.z - cam.z), t = (v.near * 1.0) / d
      expect(v.near).toBeLessThan(d) // 표시창이 near 앞에 있으면 잘린다
      return crosses({ x: cam.x + (at.x - cam.x) * t, z: cam.z + (at.z - cam.z) * t }, at, car)
    })
  }
  test('남·북, 어느 상태에서도 카메라와 화면 사이를 차가 가리지 않는다', () => {
    for (const dir of ['north', 'south'] as const) for (const pose of POSES) expect(blocked(dir, pose), `${dir}·${pose}`).toBe(false)
  })
  test('보는 자리와 시야각은 전과 같다(계기가 같은 크기로 보인다)', () => {
    const f = facingTester(base, panel), v = panelView(panel, f)
    expect(v.position[0]).toBeCloseTo(panel.x - Math.sin(f) * 0.85, 9)
    expect(v.position[2]).toBeCloseTo(panel.z - Math.cos(f) * 0.85, 9)
    expect([v.position[1], v.target[1], v.fov]).toEqual([1.28, 1.2, 45])
  })
})
