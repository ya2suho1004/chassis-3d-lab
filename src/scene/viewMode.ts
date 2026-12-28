// 시점 3단계(게임 화면): 내려다보기 · 따라가기(3인칭, 어깨 뒤) · 내 눈으로(1인칭, 눈높이)
// 카메라 수치·1인칭 고개 돌리기·가운데 조준점이 가리키는 장비를 순수 함수로 둔다(장면과 시험이 같이 쓴다).
import type { VehiclePose } from './brakeRig'
import { footprintOf, NEAR_RADIUS, nearEquipment, type Pt, type SceneEquipment, type SceneLayout } from './layoutModel'

export type ViewMode = 'overview' | 'follow' | 'first'
export const VIEW_MODES: ViewMode[] = ['overview', 'follow', 'first']
export const VIEW_LABEL: Record<ViewMode, string> = { overview: '내려다보기', follow: '따라가기', first: '내 눈으로' }
/** 처음 켰을 때 시점: 따라가기(사용자 결정 2026-11-02, docs/20 D34) */
export const DEFAULT_VIEW: ViewMode = 'follow'

/** 1인칭 눈높이(m). 캐릭터 키(학생 1.45 m)와 따로 1.6 m를 유지한다 — 장비가 보이는 높이(설계 2026-11-13 §2-5) */
export const EYE_HEIGHT = 1.6
/** 1인칭에서 조준점으로 장비를 고를 수 있는 거리(m) */
export const AIM_RANGE = 3.5
/** 1인칭에서 이름표를 보이는 거리(m) */
export const FIRST_LABEL_RADIUS = 4
/** 1인칭 고개 돌리기 빠르기(rad/px). 어지러움을 줄이려고 느리게 둔다 */
export const LOOK_SPEED = 0.0045
export const PITCH_LIMIT = 1.2

export interface OrbitPreset { fov: number; targetY: number; distance: number; minDistance: number; maxDistance: number; minPolar: number; maxPolar: number }
export const ORBIT_PRESET: Record<Exclude<ViewMode, 'first'>, OrbitPreset> = {
  overview: { fov: 50, targetY: 1.0, distance: 9, minDistance: 3, maxDistance: 18, minPolar: 0, maxPolar: Math.PI / 2.1 },
  // 따라가기 targetY 1.05: 학생(키 1.45 m) 어깨(0.87)와 눈(1.16) 사이 — 머리·어깨쯤(예전 1.35는 키 1.72 기준)
  follow: { fov: 55, targetY: 1.05, distance: 3.4, minDistance: 1.8, maxDistance: 5, minPolar: 0.75, maxPolar: 1.5 },
}
export const FIRST_FOV = 70

/** 수평 앞 방향(fx, fz)을 보는 1인칭 yaw(카메라 기본 앞 = -z) */
export function yawFromForward(fx: number, fz: number): number {
  return Math.atan2(-fx, -fz)
}

/** 화면을 dx·dy px 끌었을 때 고개 방향. 오른쪽으로 끌면 오른쪽을 본다, 위아래는 제한 */
export function lookStep(yaw: number, pitch: number, dx: number, dy: number, speed = LOOK_SPEED): { yaw: number; pitch: number } {
  const p = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch - dy * speed))
  return { yaw: yaw - dx * speed, pitch: p }
}

/** 궤도 시점으로 바꿀 때 카메라 자리: 지금 보던 수평 방향을 유지하고 대상 뒤·위에 둔다 */
export function orbitPlacement(mode: Exclude<ViewMode, 'first'>, pos: Pt, fx: number, fz: number): { target: [number, number, number]; position: [number, number, number] } {
  const p = ORBIT_PRESET[mode]
  const l = Math.hypot(fx, fz) || 1
  const ux = fx / l, uz = fz / l
  // 내려다보기는 위에서 비스듬히(약 37°), 따라가기는 어깨 뒤에서 살짝 위(약 15°)
  const elev = mode === 'overview' ? 0.65 : 0.27
  const h = p.distance * Math.cos(elev)
  return {
    target: [pos.x, p.targetY, pos.z],
    position: [pos.x - ux * h, p.targetY + p.distance * Math.sin(elev), pos.z - uz * h],
  }
}

/** 지금 선 자리에서 차가 학생을 가릴 수 있을 때 카메라가 볼 수평 방향(남쪽 진입에서 차가 들어와 있을 때만). 없으면 null */
export function standLookFor(layout: SceneLayout, pos: Pt, pose: VehiclePose): Pt | null {
  if (pose === 'outside') return null
  return layout.equipment.find((e) => e.standLook && nearEquipment(pos, e, NEAR_RADIUS))?.standLook ?? null
}

/** 카메라에서 볼 때 상자(e의 발자국 × 높이)가 학생의 몸(발목·허리·어깨, 폭 0.4 m)을 한 곳이라도 가리는가 */
export function hidesStudent(cam: { x: number; y: number; z: number }, pos: Pt, e: SceneEquipment): boolean {
  const f = footprintOf(e), dx = pos.x - cam.x, dz = pos.z - cam.z, l = Math.hypot(dx, dz) || 1
  for (const side of [-0.2, 0, 0.2]) for (const y of [0.1, 0.6, 1.1]) {
    const to = { x: pos.x - (dz / l) * side, y, z: pos.z + (dx / l) * side }
    let t0 = 0, t1 = 1
    for (const [a, b, lo, hi] of [[cam.x, to.x, f.xMin, f.xMax], [cam.y, to.y, 0, e.h], [cam.z, to.z, f.zMin, f.zMax]] as const) {
      const d = b - a
      if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) t1 = -1; continue }
      t0 = Math.max(t0, Math.min((lo - a) / d, (hi - a) / d)); t1 = Math.min(t1, Math.max((lo - a) / d, (hi - a) / d))
    }
    if (t0 < t1) return true
  }
  return false
}

/** 카메라를 대상 둘레로 가까운 쪽으로 돌려 look 방향을 보게 하는 한 걸음(높이·거리는 그대로). 다 돌았으면 done */
export function turnStep(cam: Pt, target: Pt, look: Pt, dt: number, instant: boolean): { x: number; z: number; done: boolean } {
  const d = Math.hypot(cam.x - target.x, cam.z - target.z), now = Math.atan2(cam.x - target.x, cam.z - target.z), goal = Math.atan2(-look.x, -look.z)
  const left = Math.atan2(Math.sin(goal - now), Math.cos(goal - now)) * (instant ? 0 : Math.exp(-5 * Math.min(dt, 0.1)))
  const done = Math.abs(left) < 0.01, a = done ? goal : goal - left
  return { x: target.x + Math.sin(a) * d, z: target.z + Math.cos(a) * d, done }
}

/**
 * 계기 화면 가까이 보기: 조작부 앞면(바라보는 쪽 facing) 0.85 m에서 계기 높이를 비춘다.
 * near: 남쪽으로 들어온 차의 옆면(거울 포함)이 카메라 바로 곁이라, 이 거리 안의 것은 그리지 않는다. 화면까지는 0.5 m 넘게 떨어져 있어 잘리지 않는다
 */
export function panelView(panel: Pt, facing: number): { position: [number, number, number]; target: [number, number, number]; fov: number; near: number } {
  const fx = -Math.sin(facing), fz = -Math.cos(facing)
  return { position: [panel.x + fx * 0.85, 1.28, panel.z + fz * 0.85], target: [panel.x + fx * 0.3, 1.2, panel.z + fz * 0.3], fov: 45, near: 0.3 }
}

export const NPC_AIM = '__npc'

/**
 * 조준점 광선이 처음 닿은 점(hit)이 어느 장비인지. 바닥 높이 장비 위에 다른 장비가 겹치면(시험기 위 차량)
 * 닿은 높이를 덮는 것 중 가장 낮은 장비를 고른다. 교관 가까이면 NPC_AIM. 멀거나 아무것도 아니면 null.
 */
export function aimedTarget(equipment: SceneEquipment[], npc: Pt, hit: { x: number; y: number; z: number }, distance: number): string | null {
  if (distance > AIM_RANGE) return null
  if (Math.hypot(hit.x - npc.x, hit.z - npc.z) < 0.45 && hit.y < 2.0) return NPC_AIM
  let best: SceneEquipment | null = null
  for (const e of equipment) {
    const f = footprintOf(e)
    if (hit.x < f.xMin - 0.05 || hit.x > f.xMax + 0.05 || hit.z < f.zMin - 0.05 || hit.z > f.zMax + 0.05) continue
    if (e.h + 0.15 < hit.y) continue
    if (!best || e.h < best.h) best = e
  }
  return best?.id ?? null
}

/** 1인칭 이름표: 가까운 장비만(고른 장비·다음 단계 장비는 거리와 상관없이) */
export function firstPersonLabel(pos: Pt, e: SceneEquipment, always: boolean): boolean {
  if (always) return true
  const f = footprintOf(e)
  const dx = Math.max(f.xMin - pos.x, 0, pos.x - f.xMax)
  const dz = Math.max(f.zMin - pos.z, 0, pos.z - f.zMax)
  return Math.hypot(dx, dz) <= FIRST_LABEL_RADIUS
}
