// 걷는 동안의 다시 그리기(3자 검토 2026-12-26 나-21): 화면에 보이는 것이 바뀔 때만 다시 그린다
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import raw from '../src/data/layout/layout.dev-provisional.json'
import { playerZone, sameZone } from '../src/app/playerZone'
import { layoutForEntry, loadSceneLayout, NEAR_RADIUS, nearEquipment, type Pt } from '../src/scene/layoutModel'

const layout = layoutForEntry(loadSceneLayout(raw), 'north')
const BENCHES = ['parts-bench-01/디스크', 'parts-bench-01/차동']
const zone = (p: Pt) => playerZone(layout, p, BENCHES, 2)
/** 실습장 전체를 0.2 m 간격으로 훑은 자리 */
const spots: Pt[] = []
for (let x = layout.mainZone.xMin; x <= layout.mainZone.xMax; x += 0.2) for (let z = layout.mainZone.zMin; z <= layout.mainZone.zMax; z += 0.2) spots.push({ x, z })

describe('서 있는 자리에서 화면에 쓰이는 것', () => {
  test('가까운 장비는 배치 자료 순서 그대로, 거리는 NEAR_RADIUS', () => {
    for (const p of spots) expect(zone(p).nearIds).toEqual(layout.equipment.filter((e) => nearEquipment(p, e, NEAR_RADIUS)).map((e) => e.id))
  })
  test('연습 작업대가 둘 이상 가까우면 가운데가 가장 가까운 쪽 하나', () => {
    const at = (id: string) => layout.equipment.find((e) => e.id === id)!
    let both = 0
    for (const p of spots) {
      const near = BENCHES.filter((id) => nearEquipment(p, at(id), NEAR_RADIUS))
      if (near.length > 1) both++
      const best = near.sort((a, b) => Math.hypot(p.x - at(a).x, p.z - at(a).z) - Math.hypot(p.x - at(b).x, p.z - at(b).z))[0] ?? null
      expect(zone(p).practiceNear).toBe(best)
    }
    expect(both).toBeGreaterThan(0)
  })
  test('교관 근처는 2 m까지(경계 포함)', () => {
    const n = layout.npc
    expect(zone({ x: n.x - 2, z: n.z }).nearNpc).toBe(true)
    expect(zone({ x: n.x - 2.01, z: n.z }).nearNpc).toBe(false)
  })
})

describe('바뀌었는지', () => {
  test('조금 움직여도 보이는 것이 같으면 같다', () => {
    expect(sameZone(zone(layout.studentStart), zone({ x: layout.studentStart.x + 0.01, z: layout.studentStart.z }))).toBe(true)
  })
  test('가까운 장비·연습대·교관 근처 가운데 하나라도 다르면 다르다', () => {
    const a = { nearIds: ['x', 'y'], practiceNear: 'x', nearNpc: false }
    expect(sameZone(a, { ...a, nearIds: ['x', 'y'] })).toBe(true)
    expect(sameZone(a, { ...a, nearIds: ['x'] })).toBe(false)
    expect(sameZone(a, { ...a, nearIds: ['x', 'z'] })).toBe(false)
    expect(sameZone(a, { ...a, practiceNear: null })).toBe(false)
    expect(sameZone(a, { ...a, nearNpc: true })).toBe(false)
  })
})

describe('연결(원본 글)', () => {
  const scene = readFileSync('src/scene/LabScene.tsx', 'utf8'), lab = readFileSync('src/screens/LabScreen.tsx', 'utf8')
  const walker = scene.slice(scene.indexOf('function Walker('), scene.indexOf('export function LabScene('))
  test('캐릭터 자리는 ref로 옮긴다 — 매 화면 React 상태를 바꾸지 않는다', () => {
    expect(walker).not.toMatch(/setPos\(|useState<Pt>/)
    expect(walker).toContain('if (body.current) body.current.position.set(nextPos.x, 0, nextPos.z)')
    expect(lab).not.toMatch(/setPos\(/)
  })
  test('실습 화면은 보이는 것이 바뀔 때만 상태를 바꾼다', () => {
    expect(lab).toContain('if (!sameZone(zoneRef.current, next)) { zoneRef.current = next; setZone(next) }')
  })
  test('장면은 이름표가 바뀔 때만 다시 그린다', () => {
    expect(scene).toContain('if (labelKey(p) !== before) redraw()')
  })
  test('지금 자리는 장면 속성에서 읽을 수 있다(확인 스크립트: moveRequestRef를 가진 속성에서 posRef)', () => {
    const game = lab.slice(lab.indexOf('<LabScene '), lab.indexOf('</SceneGuard>'))
    for (const p of ['joystickRef={joystickRef}', 'posRef={posRef}', 'moveRequestRef={moveRequestRef}']) expect(game).toContain(p)
  })
})
