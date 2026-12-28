// 외측 마이크로미터 계산(그리기와 무관한 순수 함수) — 디스크 두께 연습. 연습 전용, 값은 연습용(실측 아님), 기록 없음.
// 심블 한 바퀴 = 0.50 mm = 50눈금. 슬리브에 보이는 값(1 mm 눈금 + 0.5 mm 눈금)에 심블 눈금(0.01 mm)을 더해 읽는다.
// 재는 힘은 래칫 스톱이 정한다: 두 면이 닿으면 심블은 멈추고 래칫만 헛돈다.

export const MIC = {
  /** 한 바퀴에 나아가는 거리(mm) */
  pitch: 0.5,
  /** 심블 눈금 수 */
  divisions: 50,
  /** 풀기의 끝: 영점 확인 단계, 디스크 단계(mm) */
  openZero: 1, openDisc: 23.5,
  /** 조이고 푸는 빠르기(mm/s), 닿기 직전의 빠르기와 그 거리(mm) */
  speed: 1, slowSpeed: 0.25, slowWithin: 0.3,
  /** 래칫이 헛도는 빠르기(rad/s) */
  slipSpeed: 2 * Math.PI * 1.2,
} as const

/** 연습용 디스크 하나: t = 두께(mm) */
export interface ThicknessCase { t: number }
/** zero = 영점 확인(두 면끼리 닿는다), disc = 디스크에 물리기 */
export type MicStage = 'zero' | 'disc'
/** 연습 상태: open = 두 면 사이(mm), turn = +1 조이기 · −1 풀기 · 0, slip = 래칫이 헛돈 각도(rad) */
export interface MicState { open: number; turn: number; stage: MicStage; slip: number }

/**
 * 연습에 나오는 두께: 18.65~21.90 mm(0.01 단위). 0.5 mm로 나눈 나머지가 0.15보다 작거나 0.40보다 큰 값은 뺀다
 * (마지막 눈금이 심블 가장자리에 걸려, 보이는지 가려졌는지 가리기 어려운 값. 예: 20.03은 19.53으로 읽기 쉽다). 규정값 20 mm의 양호·불량이 다 나온다
 */
export const THICKNESS_CASES: readonly number[] = Array.from({ length: 331 }, (_, i) => 1860 + i).filter((h) => h % 50 >= 15 && h % 50 <= 40).map((h) => h / 100)

export function randomThicknessCase(rand: () => number = Math.random): ThicknessCase {
  return { t: THICKNESS_CASES[Math.floor(rand() * THICKNESS_CASES.length)]! }
}

export function initialMicState(): MicState { return { open: MIC.openZero, turn: 0, stage: 'zero', slip: 0 } }
/** 영점 확인을 마쳤거나 새 디스크를 받았을 때 */
export function newDiscState(): MicState { return { open: MIC.openDisc, turn: 0, stage: 'disc', slip: 0 } }

/** 두 면이 닿는 값(mm) */
export function contactOf(st: Pick<MicState, 'stage'>, c: ThicknessCase): number { return st.stage === 'zero' ? 0 : c.t }
export function touching(st: Pick<MicState, 'stage' | 'open'>, c: ThicknessCase): boolean { return st.open <= contactOf(st, c) + 1e-9 }

/** dt초 동안 돌린다. 조이면 닿는 데서 멈추고 그 뒤로는 래칫만 헛돈다. 손을 떼면 그 자리에 있다 */
export function stepMicrometer(st: MicState, c: ThicknessCase, dt: number): void {
  if (!st.turn) return
  if (st.turn < 0) { st.open = Math.min(st.stage === 'zero' ? MIC.openZero : MIC.openDisc, st.open + MIC.speed * dt); return }
  if (touching(st, c)) { st.slip += MIC.slipSpeed * dt; return }
  const end = contactOf(st, c), slowFrom = end + MIC.slowWithin
  const fast = Math.min(dt, Math.max(0, st.open - slowFrom) / MIC.speed)
  const next = st.open - fast * MIC.speed - (dt - fast) * MIC.slowSpeed
  st.open = next <= end + 1e-6 ? end : next // 소수 오차로 한 끗 덜 닿은 채 멈추지 않게
}

/** 심블이 돈 각도(rad). 재는 축(심블 쪽이 +)으로 +면 풀리는 쪽이다: 래칫 쪽에서 볼 때 조이면 시계 방향 */
export function thimbleAngle(open: number): number { return (2 * Math.PI * open) / MIC.pitch }
/** 심블 눈금 k의 자리: 다 닫혔을 때 기준선에서 위로 잰 각도(rad) */
export function thimbleMarkAngle(k: number): number { return (2 * Math.PI * k) / MIC.divisions }

/** 눈금으로 읽은 값: 슬리브(mm, 0.5 단위)와 심블 눈금(0~49) */
export function micReading(open: number): { sleeve: number; thimble: number } {
  const h = Math.round(open * 100)
  return { sleeve: Math.floor(h / 50) / 2, thimble: h % 50 }
}

/** 슬리브 눈금: 기준선 위 1 mm(5 mm마다 숫자), 아래 0.5 mm */
export const SLEEVE_MARKS: readonly { at: number; side: 'up' | 'low'; label: string | null }[] = [
  ...Array.from({ length: 26 }, (_, i) => ({ at: i, side: 'up' as const, label: i % 5 === 0 ? String(i) : null })),
  ...Array.from({ length: 25 }, (_, i) => ({ at: i + 0.5, side: 'low' as const, label: null })),
]
/** 심블 눈금: 5눈금마다 길고 숫자가 있다 */
export const THIMBLE_MARKS: readonly { k: number; label: string | null }[] = Array.from({ length: MIC.divisions }, (_, k) => ({ k, label: k % 5 === 0 ? String(k) : null }))

const TOL = 0.01 + 1e-9
/** 학생이 적은 두께가 맞는지(±0.01 mm = 눈금 한 칸까지, 다른 게이지 연습과 같다) */
export function checkThickness(answer: number, c: ThicknessCase): boolean { return Number.isFinite(answer) && Math.abs(answer - c.t) <= TOL }
/** 0.5 mm 눈금을 잘못 본 답인지(정확히 0.5 mm 어긋남, ±0.01) */
export function halfMmOff(answer: number, c: ThicknessCase): boolean { return Number.isFinite(answer) && Math.abs(Math.abs(answer - c.t) - 0.5) <= TOL }
