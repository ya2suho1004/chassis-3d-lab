// 조작 뒤 안내 문구(3자 검토 2026-12-26 가-2): 안내 없음에서는 다음 단계를 말하지 않고, 안내 있음 문구는 다음 할 일을 알려 준다(말투는 2026-12-27에 해요체로 바꿈, D60).
// 형식 오류 예시는 두 방식 모두 어떤 사례의 측정값·계산 정답·판정 기준값과도 같지 않아야 한다.
import { describe, expect, test } from 'vitest'
import { engineConfirmedText, formatErrorText, gaugeWaitText, liftConfirmedText, offSubText } from '../src/app/actionNotes'
import { listTasks } from '../src/app/session'
import { createResponseSheet, TURNING_TASK_ID } from '../src/domain/grading'
import type { ApprovedTask } from '../src/domain/types'

describe('안내 있음: 정한 문구 그대로', () => {
  test('계기·확인·정지 단계 문구', () => {
    expect(gaugeWaitText('guided')).toBe('측정 대기 — 페달을 밟으세요')
    expect(liftConfirmedText('guided', true)).toBe('리프트 주변에 사람과 장애물이 없는 것을 확인했어요. 이제 올릴 수 있어요.')
    expect(liftConfirmedText('guided', false)).toBe('리프트 주변에 사람이 없는 것을 확인했어요. 이제 내릴 수 있어요.')
    expect(engineConfirmedText('guided')).toBe('시동이 꺼진 것을 확인했어요. 점검을 하세요.')
    expect(offSubText('guided', 'motorOff')).toBe('롤러 정지. 상승 전에 주변을 다시 확인하세요.')
    expect(offSubText('guided', 'liftUp')).toBe('리프트가 올라갔어요. 이제 차를 뺄 수 있어요.')
    expect(offSubText('guided', 'exitVehicle')).toBe('차를 뺐어요. 계산한 값과 판정을 적으세요.')
  })
})

describe('안내 없음: 한 일만 말하고 다음 단계는 말하지 않는다', () => {
  test('정한 문구', () => {
    expect(gaugeWaitText('unguided')).toBe('측정 대기')
    for (const afterRead of [true, false]) expect(liftConfirmedText('unguided', afterRead)).toBe('리프트 주변에 사람과 장애물이 없는 것을 확인했어요.')
    expect(engineConfirmedText('unguided')).toBe('시동이 꺼진 것을 확인했어요.')
    // 안전 부분은 남긴다
    expect(offSubText('unguided', 'motorOff')).toBe('롤러가 멈췄어요. 장비를 움직이기 전에는 늘 주변을 확인하세요.')
    expect(offSubText('unguided', 'liftUp')).toBe('리프트가 올라갔어요.')
    expect(offSubText('unguided', 'exitVehicle')).toBe('차를 뺐어요.')
  })
  test('다음 단계를 말하는 표현이 없다(같은 검사에 안내 있음 문구는 모두 걸린다)', () => {
    const CUE = /이제|할 수 있|올릴|내릴|뺄 수|점검|진행하|밟으|상승|하강|산출|계산|판정|기록하|적으/
    const all = (m: 'guided' | 'unguided') => [gaugeWaitText(m), liftConfirmedText(m, true), liftConfirmedText(m, false), engineConfirmedText(m), ...(['motorOff', 'liftUp', 'exitVehicle'] as const).map((a) => offSubText(m, a))]
    for (const t of all('unguided')) expect(t).not.toMatch(CUE)
    for (const t of all('guided')) expect(t).toMatch(CUE)
  })
})

/** 값 안의 숫자를 모두 모은다(숫자로 읽히는 열쇠 포함 — sin 표의 각도) */
function numbersIn(v: unknown): number[] {
  if (typeof v === 'number') return [v]
  if (typeof v !== 'object' || v === null) return []
  return Object.entries(v).flatMap(([k, x]) => [...(!Array.isArray(v) && /^\d+(\.\d+)?$/.test(k) ? [Number(k)] : []), ...numbersIn(x)])
}
const REASONS = ['FORMAT_INTEGER_REQUIRED', 'FORMAT_NUMBER_REQUIRED'] as const
const exampleOf = (text: string) => Number(text.match(/예: (-?[\d.]+)\)/)![1])
const examplesIn = (t: ApprovedTask) => REASONS.map((r) => exampleOf(formatErrorText(r, t.taskId === TURNING_TASK_ID)))
/** 사례의 측정값(제시값·sin 표 포함)과 계산 정답 */
const caseValues = (t: ApprovedTask) => [...numbersIn(t.measurement), ...numbersIn(createResponseSheet(t).items.map((i) => i.referenceValue))]
const criteria = (t: ApprovedTask) => [t.ruleset.deviationMaxPercent, t.ruleset.sumMinFrontPercent, t.ruleset.sumMinRearPercent, t.ruleset.radiusMaxM].filter((x): x is number => typeof x === 'number')

describe('형식 오류 예시(두 방식 모두)', () => {
  test('문구', () => {
    expect(formatErrorText('FORMAT_INTEGER_REQUIRED', false)).toBe('정수로만 적어 주세요(예: 123).')
    expect(formatErrorText('FORMAT_INTEGER_REQUIRED', true)).toBe('정수로만 적어 주세요(예: 25).')
    for (const turning of [true, false]) expect(formatErrorText('FORMAT_NUMBER_REQUIRED', turning)).toBe('숫자로만 적어 주세요(예: 12.3).')
  })
  test('값 모으기가 실제 정답을 담는다(빈 목록으로 통과하지 않게)', () => {
    const all = listTasks().flatMap(caseValues)
    for (const v of [240, 200, 600, 6.6, 73.3, 35, 30, 5.5]) expect(all).toContain(v)
    for (const t of listTasks()) expect(criteria(t).length, t.measurement.caseId!).toBeGreaterThan(0)
  })
  test('어느 사례의 측정값·계산 정답·판정 기준값과도 같지 않다', () => {
    const all = listTasks().flatMap((t) => [...caseValues(t), ...criteria(t)])
    for (const t of listTasks()) for (const ex of examplesIn(t)) expect(all, `${t.measurement.caseId} 예시 ${ex}`).not.toContain(ex)
  })
})
