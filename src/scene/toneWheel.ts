// 톤휠 간극 연습 계산(그리기와 무관한 순수 함수). 연습 전용 — 값은 연습용(실측 아님), 기록 없음.
// 틈새 게이지 날을 톤휠 이 끝과 휠 속도 센서 사이에 넣어, 살짝 끌리며 들어가는 날의 두께를 간극으로 읽는다.
// 날은 톤휠 축과 나란하게, 센서 끝 면에 붙여 넣는다. 날 끝이 골보다 좁아서 골이 마주 보면 두꺼운 날도 골로 들어가 버린다.

export interface ToneCase { /** 이 끝과 센서 사이 간극(mm) */ gap: number; /** 처음 톤휠 각도(rad) */ start: number }
/** 연습 상태: angle = 톤휠 각도(rad, 0이면 이 끝이 센서와 마주 봄), spin = 돌리는 방향, blade = 고른 날 두께(mm), insert = 날이 들어간 정도(0~1), push = 날을 끼우는 중 */
export interface ToneState { angle: number; spin: number; blade: number; insert: number; push: boolean }

/** build_tone_wheel.py와 같은 치수(mm, 테스트가 glb와 대조): 잇수, 이 끝 반지름, 이 끝 폭, 이 깊이, 이 길이(축 방향) + 날 끝 폭 */
export const TONE = { teeth: 32, tipR: 48, land: 3.2, depth: 5, length: 10, bladeTip: 3.2 } as const
/** 이 한 칸의 각도(rad) */
export const TOOTH_PITCH = (2 * Math.PI) / TONE.teeth

/** 틈새 게이지 날(mm) */
export const BLADE_MIN = 0.1
export const BLADE_MAX = 1.2
export const BLADE_STEP = 0.05
/** 간극이 답인 날보다 이만큼 넓다(mm): 그 날은 끌리고 다음 날은 안 들어간다 */
const FIT_SLACK = 0.02
/** 남는 틈이 이보다 작으면 살짝 끌린다(mm) */
const DRAG_SLACK = 0.05

/** 날이 가는 거리(mm): 이 앞 6 mm에서 시작해 이를 지나 2 mm 더 나온다 */
export const BLADE_TRAVEL = { before: 6, after: 2 } as const
const TRAVEL = BLADE_TRAVEL.before + TONE.length + BLADE_TRAVEL.after
/** 날 끝이 이의 앞면에 닿는 정도(0~1) — 두꺼운 날은 여기서 막힌다(0.05 mm 앞) */
export const INSERT_ENTRY = (BLADE_TRAVEL.before - 0.05) / TRAVEL
/** 날 끝 자리(mm): 이 길이 가운데가 0, 넣는 쪽이 + */
export const bladeTipAt = (insert: number): number => TONE.length / 2 + BLADE_TRAVEL.before - insert * TRAVEL

/** 톤휠을 손으로 돌리는 빠르기(rad/s) — 이 하나가 1.4초쯤 */
export const TONE_SPIN_SPEED = 0.14
/** 날 빠르기(1/s): 헐거우면 빨리, 끌리면 천천히, 뺄 때는 빨리 */
const SPEED = { loose: 1.6, drag: 0.7, blocked: 1.2, out: 4 } as const

/** 센서와 가장 가까운 이 끝 가운데가 센서 가운데에서 벗어난 거리(mm) */
function toothOffset(angle: number): number {
  return Math.abs(angle - Math.round(angle / TOOTH_PITCH) * TOOTH_PITCH) * TONE.tipR
}
/** 날이 지나갈 자리에 이 끝이 걸쳐 있는지(아니면 골). 0.1 mm는 이가 기울어 모서리가 더 나오는 몫 */
export function facingTooth(angle: number): boolean {
  return toothOffset(angle) < (TONE.land + TONE.bladeTip) / 2 + 0.1
}
/** 그 각도에서 날이 지나갈 수 있는 틈(mm). 이 끝은 둥글어 가운데에서 벗어나면 아주 조금 넓어진다(0.03 mm 안) */
export function clearanceAt(angle: number, gap: number): number {
  if (!facingTooth(angle)) return gap + TONE.depth
  const y = Math.min(Math.max(0, toothOffset(angle) - TONE.land / 2), TONE.bladeTip / 2)
  return gap + TONE.tipR * (1 - Math.cos(y / TONE.tipR))
}

export type BladeFeel = 'loose' | 'drag' | 'blocked'
export function bladeFeel(blade: number, clearance: number): BladeFeel {
  const slack = clearance - blade
  return slack < 1e-6 ? 'blocked' : slack <= DRAG_SLACK ? 'drag' : 'loose'
}
/** 날이 멈추는 자리(0~1) */
export function insertStop(blade: number, clearance: number): number { return bladeFeel(blade, clearance) === 'blocked' ? INSERT_ENTRY : 1 }
/** 처음 자리에서 멈출 때까지 걸리는 시간(초) */
export function insertSeconds(blade: number, clearance: number): number { return insertStop(blade, clearance) / SPEED[bladeFeel(blade, clearance)] }
/** 날의 센서 쪽 면이 센서 끝 면에서 떨어진 거리(mm). 헐거운 날은 들어가며 조금 흔들린다. 막힌 날은 센서에 붙인 채 이 앞면에 부딪힌다 */
export function bladeShift(blade: number, clearance: number, insert: number): number {
  const rest = Math.min(Math.max((clearance - blade) / 2, 0.01), 0.15)
  return bladeFeel(blade, clearance) === 'loose' ? rest * (1 + 0.8 * Math.sin(insert * 6 * Math.PI)) : rest
}

const r2 = (v: number) => Math.round(v * 100) / 100
/** 한 단계 두꺼운(+1)·얇은(−1) 날 */
export function nextBlade(blade: number, dir: number): number { return r2(Math.min(BLADE_MAX, Math.max(BLADE_MIN, blade + dir * BLADE_STEP))) }

/** 연습용 톤휠 하나: 답인 날 0.15~1.15 mm(0.05 단위, 양옆에 얇은 날과 두꺼운 날이 늘 있다), 처음에는 골이 센서와 마주 본다. 실측값 아님 */
export function randomToneCase(rand: () => number = Math.random): ToneCase {
  const blade = 0.15 + Math.floor(rand() * 21) * BLADE_STEP
  const tooth = Math.floor(rand() * TONE.teeth)
  return { gap: r2(blade + FIT_SLACK), start: (tooth + 0.5 + (rand() - 0.5) * 0.2) * TOOTH_PITCH }
}
/** 이 연습의 답(mm): 살짝 끌리며 들어가는 날의 두께 */
export function toneAnswer(c: ToneCase): number { return r2(c.gap - FIT_SLACK) }
export function checkTone(answer: number, c: ToneCase): boolean { return Number.isFinite(answer) && Math.abs(answer - toneAnswer(c)) < 0.005 }

/** 처음 상태. 날은 가운데쯤인 0.50 mm를 들고 있다 */
export function initialToneState(c: ToneCase): ToneState { return { angle: c.start, spin: 0, blade: 0.5, insert: 0, push: false } }

/** dt초 동안: 날을 끼우거나 빼고, 날이 다 빠졌을 때만 톤휠을 돌린다. still(움직임 줄이기)이면 날은 바로 그 자리에 놓인다 */
export function stepTone(st: ToneState, c: ToneCase, dt: number, still = false): void {
  if (st.spin) st.push = false
  const g = clearanceAt(st.angle, c.gap)
  if (st.push) {
    const stop = insertStop(st.blade, g)
    st.insert = still ? stop : Math.min(stop, st.insert + SPEED[bladeFeel(st.blade, g)] * dt)
  } else if (st.insert > 0) st.insert = still ? 0 : Math.max(0, st.insert - SPEED.out * dt)
  else st.angle += st.spin * TONE_SPIN_SPEED * dt
}
