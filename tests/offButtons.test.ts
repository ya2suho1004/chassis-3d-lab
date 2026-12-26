// 정지(off) 단계 버튼(3자 검토 2026-12-26, MOON 결정): 안내 없음에서는 '주변 확인'이 처음부터 맨 뒤에 있어 나타남·사라짐이 다음 할 일을 알려 주지 않는다.
import { describe, expect, test } from 'vitest'
import { offButtons } from '../src/app/offButtons'
import { attempt, type DifficultyMode, type TaskRun } from '../src/domain/taskEngine'
import { answer, brakeToEnter, brakeToPress, id, renderPanel, safe, step } from './helpers/recordRuns'

const sub = (r: TaskRun, action: 'motorOff' | 'liftUp') => attempt(r, { type: 'subStep', stepId: 'off', action }, id()).run
/** 정지 단계 전부터 차 빼기 직전까지의 진행 상황 */
function stages(mode: DifficultyMode): Record<string, TaskRun> {
  const enter = brakeToEnter(mode)
  const read = step(answer(answer(brakeToPress(mode), 'left', '240'), 'right', '200'), 'read')
  const off = sub(read, 'motorOff')
  const checked = safe(off, 's-lift')
  const up = sub(checked, 'liftUp')
  expect(up.offProgress).toEqual(['motorOff', 'liftUp'])
  return { enter, read, off, checked, up }
}
const labels = (r: TaskRun) => offButtons(r).map((b) => b.label)

describe('안내 있음: 예전 그대로', () => {
  test('MOTOR OFF 뒤 확인 전에만, 리프트 상승 앞에 주변 확인이 있다', () => {
    const s = stages('guided')
    expect(labels(s.enter!)).toEqual(['MOTOR OFF', '리프트 상승', '차량 빼기'])
    expect(labels(s.read!)).toEqual(['MOTOR OFF', '리프트 상승', '차량 빼기'])
    expect(labels(s.off!)).toEqual(['MOTOR OFF ✓', '주변 확인', '리프트 상승', '차량 빼기'])
    expect(labels(s.checked!)).toEqual(['MOTOR OFF ✓', '리프트 상승', '차량 빼기'])
    expect(labels(s.up!)).toEqual(['MOTOR OFF ✓', '리프트 상승 ✓', '차량 빼기'])
  })
})

describe('안내 없음: 늘 맨 뒤에 있다', () => {
  test('진행 상황이 달라도 버튼 수·자리가 같다', () => {
    const s = stages('unguided')
    for (const [name, r] of Object.entries(s)) {
      expect(labels(r).map((l) => l.replace(' ✓', '')), name).toEqual(['MOTOR OFF', '리프트 상승', '차량 빼기', '주변 확인'])
      expect(offButtons(r).at(-1), name).toMatchObject({ action: 'confirmLift', done: false })
    }
  })
  test('엔진 규칙은 그대로: MOTOR OFF 전에 한 확인은 풀려, 다시 확인해야 올릴 수 있다', () => {
    const early = sub(safe(stages('unguided').read!, 's-lift'), 'motorOff')
    expect(early.satisfiedSafety).not.toContain('s-lift')
    expect(attempt(early, { type: 'subStep', stepId: 'off', action: 'liftUp' }, id()).reasonCode).toBe('SAFETY_s-lift')
    expect(sub(safe(early, 's-lift'), 'liftUp').offProgress).toContain('liftUp')
  })
})

describe('작업 목록에 그린 버튼', () => {
  const offRow = (html: string) => [...html.matchAll(/<li[^>]*>(?:(?!<\/li>).)*<\/li>/g)].map((m) => m[0]).find((li) => li.includes('MOTOR OFF<') || li.includes('MOTOR OFF ✓<'))!
  const drawn = (r: TaskRun) => [...offRow(renderPanel(r)).matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1])
  test('두 방식 모두 순수 함수의 목록과 같다', () => {
    for (const mode of ['guided', 'unguided'] as const) for (const r of Object.values(stages(mode))) expect(drawn(r)).toEqual(labels(r))
  })
})
