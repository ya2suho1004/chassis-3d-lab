// 제동력 시험기 연출 상태 — 과제 진행(TaskRun)에서 3D 장면이 보여 줄 모습만 계산한다.
// 연출은 표시일 뿐이다: 단계 완료·판정·기록은 taskEngine이 정하고, 애니메이션 종료로 성공을 판정하지 않는다(설계 06 §4).
// 진입 방향 미설정(null)이면 방향에 의존하는 연출(차량 진입·이탈)을 하지 않고 차량을 롤러 위 가정 자리에 둔다(U6).
import type { TaskRun } from '../domain/taskEngine'

export type VehiclePose = 'outside' | 'lifted' | 'onRollers'

export interface BrakeRigState {
  vehicle: VehiclePose
  /** 시험기 리프트 판이 올라와 있는지(차량 진입·이탈 자세) */
  liftUp: boolean
  rollersSpinning: boolean
  /** 페달을 밟아 제동 중(페달 단계를 마친 뒤 판독 전, 모터가 돌 때): 브레이크등·뒷바퀴 멈춤·차체 눌림 */
  braking: boolean
}

/**
 * 차량이 롤러 밖에서 대기하는 거리(m, 차량 길이 방향). 연출용 가정값.
 * 북쪽 3.5이면 캠버·캐스터 차량을 뚫는다(2.5에서 거울까지 0.14 m 떨어짐). 남쪽 2.6이면 조작부 앞 길이 막힌다(남쪽 3.5 자리에는 다른 장비가 없다).
 */
export const OUTSIDE_DISTANCE = { north: 2.5, south: 3.5 } as const

export function brakeRigState(run: Pick<TaskRun, 'completedSteps' | 'offProgress' | 'motorOn'> | null, entryDirection: 'north' | 'south' | null): BrakeRigState {
  // 과제 수령 전 둘러보기: 지금까지처럼 차량이 롤러 위에 있는 모습
  if (!run) return { vehicle: 'onRollers', liftUp: false, rollersSpinning: false, braking: false }
  const done = (id: string) => run.completedSteps.includes(id)
  const exited = run.offProgress.includes('exitVehicle')
  const entered = done('enter') && !exited
  const liftUp = !done('lower') || run.offProgress.includes('liftUp')
  const directional = entryDirection !== null
  let vehicle: VehiclePose
  if (entered) vehicle = liftUp ? 'lifted' : 'onRollers'
  else if (directional) vehicle = 'outside'
  else vehicle = liftUp ? 'lifted' : 'onRollers'
  return { vehicle, liftUp, rollersSpinning: run.motorOn, braking: run.motorOn && done('press') && !done('read') }
}

/** 시험기·시험 차량 치수(m). 모델 두 개(brake-tester.glb·test-car.glb)와 같다 — tests/brakeRigMotion.test.ts가 실제 glb로 잰다 */
export const BRAKE_RIG = { wheelR: 0.3, rollerR: 0.1, rollerDz: 0.28, rearZ: 1.2, frontZ: -1.2, liftRise: 0.15, plateHalf: 0.11 } as const

/**
 * 뒷바퀴 바닥의 높이(m): 롤러 자리에서 away만큼 나간 바퀴가 바닥·롤러 두 개·리프트 판(높이 lift) 가운데 가장 높이 받치는 것 위에 얹힌다.
 * 그래서 들어올 때는 롤러를 타고 넘어 판에 오르고, 나갈 때는 판에서 바닥으로 내려온다.
 */
export function rearWheelHeight(away: number, lift: number): number {
  const { wheelR, rollerR, rollerDz, plateHalf } = BRAKE_RIG
  const over = (gap: number, r: number, y: number) => (Math.abs(gap) < r ? y + Math.sqrt(r * r - gap * gap) - wheelR : 0)
  const rollerY = wheelR - Math.sqrt((wheelR + rollerR) ** 2 - rollerDz ** 2)
  return Math.max(0, over(away - rollerDz, wheelR + rollerR, rollerY), over(away + rollerDz, wheelR + rollerR, rollerY), over(Math.max(0, Math.abs(away) - plateHalf), wheelR, lift))
}

/**
 * 차량 자세(차 지역 좌표, 앞 = −z). away = 롤러 자리에서 앞쪽으로 나간 거리, lift = 리프트 판이 올라온 높이.
 * 리프트는 뒷바퀴만 든다: 앞바퀴는 바닥에 둔 채 차가 앞으로 기울고, 뒤차축은 제자리(z)를 지킨다.
 */
export interface CarStance { y: number; z: number; pitch: number }
export function carStance(away: number, lift: number): CarStance {
  const { wheelR, rearZ, frontZ } = BRAKE_RIG
  const pitch = -Math.asin(rearWheelHeight(away, lift) / (rearZ - frontZ))
  const c = Math.cos(pitch), n = Math.sin(pitch)
  return { y: wheelR - (wheelR * c - frontZ * n), z: rearZ - (wheelR * n + rearZ * c), pitch }
}

/** 차가 앞으로 moved(m, 뒤로 가면 −)만큼 갔을 때 바퀴가 도는 각도(차 지역 rotation.x). 앞이 −z라서 앞으로 구르면 −다 */
export function wheelRoll(moved: number): number {
  return -moved / BRAKE_RIG.wheelR
}

/**
 * 롤러가 turn(rad)만큼 돌 때: 롤러의 rotation.x(시험기 = 세계 방향)와 맞물린 뒷바퀴의 rotation.x(차 지역 방향). theta = 차가 놓인 방향(rotation.y).
 * 바퀴는 늘 앞으로 가는 쪽으로 돌고 롤러는 그 반대로 돈다. 차가 남쪽을 보면 롤러도 거꾸로 돈다.
 */
export function rollerDrive(turn: number, theta: number): { roller: number; wheel: number } {
  return { roller: turn * Math.sign(Math.cos(theta)), wheel: -turn * (BRAKE_RIG.rollerR / BRAKE_RIG.wheelR) }
}

/** 제동 중 차체(바퀴 빼고)의 눌림: brake 0~1. 롤러가 바퀴 바닥을 뒤로 끌므로 달리다 설 때처럼 앞이 숙는다 */
export function brakeBody(brake: number): { y: number; pitch: number } {
  return { y: -0.012 * brake, pitch: -0.006 * brake }
}
