// 서 있는 자리에서 실습 화면에 쓰이는 것(3자 검토 2026-12-26 나-21). 걷는 동안 자리는 계속 바뀌지만 여기 값은 가끔만 바뀐다 —
// 실습 화면은 자리 대신 이 값을 상태로 두어, 보이는 것이 바뀔 때만 다시 그린다.
import { nearEquipment, NEAR_RADIUS, type Pt, type SceneLayout } from '../scene/layoutModel'

export interface PlayerZone {
  /** 가까운 장비(배치 자료 순서) */
  nearIds: string[]
  /** 가까운 연습 작업대. 작업대가 나란해 둘 이상 가까우면 가장 가까운 쪽 하나 */
  practiceNear: string | null
  /** 교관과 이야기할 수 있는 거리인지 */
  nearNpc: boolean
}

export function playerZone(layout: SceneLayout, p: Pt, practiceIds: readonly string[], npcRadius: number): PlayerZone {
  const near = layout.equipment.filter((e) => nearEquipment(p, e, NEAR_RADIUS))
  const dist = (e: Pt) => Math.hypot(p.x - e.x, p.z - e.z)
  const benches = practiceIds.flatMap((id) => near.filter((e) => e.id === id)).sort((a, b) => dist(a) - dist(b))
  return { nearIds: near.map((e) => e.id), practiceNear: benches[0]?.id ?? null, nearNpc: dist(layout.npc) <= npcRadius }
}

export function sameZone(a: PlayerZone, b: PlayerZone): boolean {
  return a.practiceNear === b.practiceNear && a.nearNpc === b.nearNpc && a.nearIds.length === b.nearIds.length && a.nearIds.every((id, i) => id === b.nearIds[i])
}
