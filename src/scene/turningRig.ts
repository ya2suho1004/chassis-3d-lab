// 최소회전반경 측정 차량 연출 상태(과제 진행 → 앞바퀴 조향각). 연출 전용 — 판정·기록과 무관.
// ‘핸들 끝까지 돌림’(steer)을 마친 뒤 ‘직진으로 되돌림’(return) 전까지 앞바퀴가 사례 각도만큼 꺾여 있다.
// 각도는 부호 있음: + = 차의 왼쪽으로 꺾임(위에서 볼 때 시계 반대, three.js rotation.y +).
import type { Object3D } from 'three'
import type { TaskRun } from '../domain/taskEngine'
import type { ApprovedTask } from '../domain/types'

export interface TurningRig { leftDeg: number; rightDeg: number }
export const STRAIGHT: TurningRig = { leftDeg: 0, rightDeg: 0 }

/** 핸들을 끝까지 돌린 상태의 앞바퀴 각도(측정 당시). 회전 방향이 없으면 직진. 기록 창의 '측정 당시 눈금 다시 보기'도 이 값을 쓴다 */
export function steeredRig(task: ApprovedTask): TurningRig {
  const m = task.measurement
  if (m.turnDirection !== 'left' && m.turnDirection !== 'right') return STRAIGHT
  const s = m.turnDirection === 'left' ? 1 : -1
  return { leftDeg: s * (m.leftAngleDeg ?? 0), rightDeg: s * (m.rightAngleDeg ?? 0) }
}

export function turningRigState(run: TaskRun | null): TurningRig {
  if (!run || run.task.taskId !== 'min-turning-radius') return STRAIGHT
  const steered = run.completedSteps.includes('steer') && !run.completedSteps.includes('return')
  return steered ? steeredRig(run.task) : STRAIGHT
}

/** K3 모델(build_k3.py) 앞바퀴 중심의 모델 좌표(x, z). 모델 앞은 −z, 왼쪽은 −x */
export const K3_FRONT_WHEEL = { left: { x: -0.775, z: -1.38 }, right: { x: 0.775, z: -1.38 } } as const

/** 장비 자리(배치 중심)와 길이 방향으로 앞바퀴 중심·바깥 방향의 세계 좌표. 길이가 x 방향이면 모델을 +90° 돌려 놓는다(K3Model alongX) */
export function frontWheelWorld(e: { x: number; z: number; w: number; d: number }, side: 'left' | 'right'): { x: number; z: number; outX: number; outZ: number } {
  const p = K3_FRONT_WHEEL[side]
  const out = side === 'left' ? -1 : 1
  if (e.w > e.d) return { x: e.x + p.z, z: e.z - p.x, outX: 0, outZ: -out } // rotation-y +π/2: (x, z) → (z, −x)
  return { x: e.x + p.x, z: e.z + p.z, outX: out, outZ: 0 }
}

/** 측정판(회전 원판) 윗면 높이와 K3 바퀴 치수(m, build_k3.py). 차는 앞바퀴를 측정판 위에, 뒷바퀴를 바닥에 두고 서 있다 */
export const TURN_PLATE_TOP = 0.04
const K3_REAR_Z = 1.32, K3_WHEEL_R = 0.318

/** 모델은 네 바퀴가 모두 바닥에 닿게 만들어져 있어 그대로 두면 앞바퀴가 측정판에 파묻힌다. 앞바퀴와 차체 앞쪽을 판 높이만큼 든다(측정판은 그대로) */
export function standK3(scene: Object3D): void {
  for (const n of ['Wheel_FL', 'Wheel_FR']) { const w = scene.getObjectByName(n); if (w) w.position.y = K3_WHEEL_R + TURN_PLATE_TOP }
  const body = scene.getObjectByName('Body')
  if (!body) return
  // 차체는 뒤차축을 중심으로 기운다(앞이 −z라서 +x 회전이 앞을 든다)
  const a = Math.asin(TURN_PLATE_TOP / (K3_REAR_Z - K3_FRONT_WHEEL.left.z)), c = Math.cos(a), n = Math.sin(a)
  body.rotation.x = a
  body.position.set(0, K3_WHEEL_R - (K3_WHEEL_R * c - K3_REAR_Z * n), K3_REAR_Z - (K3_WHEEL_R * n + K3_REAR_Z * c))
}
