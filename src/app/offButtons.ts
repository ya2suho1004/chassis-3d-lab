// 정지(off) 단계의 버튼 목록(3자 검토 2026-12-26, MOON 결정). 순수 함수 — 화면(screens/TaskScreen.tsx)은 그리기만 한다.
// 안내 있음: '주변 확인'은 필요한 때(MOTOR OFF 뒤, 확인 전)에만 리프트 상승 앞에 나온다.
// 안내 없음: 나타나고 사라지는 것이 다음 할 일을 알려 주지 않게, 처음부터 끝까지 맨 뒤에 둔다. 엔진 규칙은 두 방식이 같다.
import { OFF_SUBSTEPS, type OffSubStep, type TaskRun } from '../domain/taskEngine'

export const OFF_LABEL: Record<OffSubStep, string> = { motorOff: 'MOTOR OFF', liftUp: '리프트 상승', exitVehicle: '차량 빼기' }

export interface OffButton { key: string; label: string; action: OffSubStep | 'confirmLift'; done: boolean }

const CONFIRM_LIFT: OffButton = { key: 'lift-liftUp', label: '주변 확인', action: 'confirmLift', done: false }

export function offButtons(run: Pick<TaskRun, 'difficultyMode' | 'offProgress' | 'satisfiedSafety'>): OffButton[] {
  const subs = OFF_SUBSTEPS.map((a): OffButton => {
    const done = run.offProgress.includes(a)
    return { key: a, label: OFF_LABEL[a] + (done ? ' ✓' : ''), action: a, done }
  })
  if (run.difficultyMode !== 'guided') return [...subs, CONFIRM_LIFT]
  const needsCheck = run.offProgress.includes('motorOff') && !run.satisfiedSafety.includes('s-lift')
  return subs.flatMap((b) => (b.action === 'liftUp' && needsCheck ? [CONFIRM_LIFT, b] : [b]))
}
