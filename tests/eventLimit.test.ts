// 사건 기록 한도 200개(3자 검토 2026-12-26 가-5): 한도에 닿은 뒤의 조작은 상태를 하나도 바꾸지 않고, 화면은 맞음·저장을 말하지 않는다.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
vi.mock('react', async (orig) => (await import('./helpers/hookDriver')).withDriver(await orig<typeof import('react')>()))
import { attempt, EVENT_LIMIT, requestHint, submitResponse, type Attempt, type DifficultyMode, type Outcome, type TaskRun } from '../src/domain/taskEngine'
import { eventLimitNote } from '../src/app/actionNotes'
import type { SessionContext } from '../src/domain/record'
import type { Repository } from '../src/records/repository'
import { TaskScreen, type Shown } from '../src/screens/TaskScreen'
import { FeedbackBox } from '../src/screens/FeedbackBox'
import { NumberField } from '../src/screens/RecordFields'
import { answer, brakeToEnter, brakeToOff, brakeToPress, id, safe, step, turnToSteer } from './helpers/recordRuns'
import { button, findAll, mount, settle } from './helpers/hookDriver'

const MODES: DifficultyMode[] = ['guided', 'unguided']
/** 힌트 요청으로 사건을 n개까지 채운다 */
const fillTo = (run: TaskRun, n: number): TaskRun => {
  let r = run
  while (r.events.length < n) r = requestHint(r, id()).run
  expect(r.events).toHaveLength(n)
  expect(r.eventLimitReached).toBe(false)
  return r
}
/** 한도를 이미 넘겨 표시까지 켜진 수행 */
const past = (run: TaskRun) => requestHint(fillTo(run, EVENT_LIMIT), id()).run
const sub = (r: TaskRun, action: 'motorOff' | 'liftUp' | 'exitVehicle') => attempt(r, { type: 'subStep', stepId: 'off', action }, id())
/** 정지 단계에서 차 빼기만 남은 수행 */
const beforeExit = (mode: DifficultyMode) => {
  let r = step(answer(answer(brakeToPress(mode), 'left', '240'), 'right', '200'), 'read')
  r = safe(sub(r, 'motorOff').run, 's-lift')
  r = sub(r, 'liftUp').run
  expect(r.offProgress).toEqual(['motorOff', 'liftUp'])
  return r
}
const unchanged = (before: TaskRun, after: TaskRun) => expect(after).toEqual({ ...before, eventLimitReached: true })

describe.each(MODES)('엔진(%s)', (mode) => {
  const submits: Array<[string, string, Outcome]> = [['오답', '1', 'graded'], ['정답', '600', 'graded'], ['형식 오류', '육백', 'invalid'], ['빈 칸', '', 'ignored']]
  test.each(submits)('답 제출 — %s: 199개면 그대로 처리, 200개·한도 뒤면 답을 저장하지 않는다', (_n, raw, at199) => {
    const base = brakeToEnter(mode)
    const last = submitResponse(fillTo(base, EVENT_LIMIT - 1), 'axleWeight', raw, id())
    expect(last.outcome).toBe(at199)
    expect(last.run.events).toHaveLength(raw ? EVENT_LIMIT : EVENT_LIMIT - 1)
    for (const full of [fillTo(base, EVENT_LIMIT), past(base)]) {
      const r = submitResponse(full, 'axleWeight', raw, id())
      expect(r).toMatchObject({ outcome: 'eventLimit', reasonCode: 'EVENT_LIMIT', feedbackKey: null, grading: null })
      unchanged(full, r.run)
    }
  })

  const acts: Array<[string, (m: DifficultyMode) => TaskRun, Attempt, Outcome]> = [
    ['단계 수행', (m) => answer(brakeToEnter(m), 'axleWeight', '600'), { type: 'step', stepId: 'axle' }, 'completed'],
    ['순서 틀린 단계', brakeToEnter, { type: 'step', stepId: 'read' }, 'blocked'],
    ['위험 버튼', brakeToPress, { type: 'hazard', hazardId: 'accelerate' }, 'blocked'],
    ['위험하지 않은 때의 위험 버튼', brakeToEnter, { type: 'hazard', hazardId: 'accelerate' }, 'ignored'],
    ['안전 확인', brakeToEnter, { type: 'confirmSafety', conditionId: 's-lift' }, 'confirmed'],
  ]
  test.each(acts)('%s: 199개면 그대로 처리, 200개·한도 뒤면 상태를 바꾸지 않는다', (_n, make, a, at199) => {
    const base = make(mode)
    expect(attempt(fillTo(base, EVENT_LIMIT - 1), a, id()).outcome).toBe(at199)
    for (const full of [fillTo(base, EVENT_LIMIT), past(base)]) {
      const r = attempt(full, a, id())
      expect(r).toMatchObject({ outcome: 'eventLimit', reasonCode: 'EVENT_LIMIT', feedbackKey: null })
      unchanged(full, r.run)
    }
  })

  test('차 빼기는 사건을 두 개 쓴다: 두 자리가 남으면 끝나고, 한 자리만 남으면 반만 반영되지 않는다', () => {
    const base = beforeExit(mode)
    const ok = sub(fillTo(base, EVENT_LIMIT - 2), 'exitVehicle')
    expect(ok.outcome).toBe('completed')
    expect(ok.run.completedSteps).toContain('off')
    expect(ok.run.events).toHaveLength(EVENT_LIMIT)
    for (const full of [fillTo(base, EVENT_LIMIT - 1), fillTo(base, EVENT_LIMIT), past(base)]) {
      const r = sub(full, 'exitVehicle')
      expect(r.outcome).toBe('eventLimit')
      unchanged(full, r.run)
    }
  })
})

/** 화면을 붙이고, 누른 뒤의 안내와 수행 상태를 읽는다 */
function open(run: TaskRun) {
  let latest = run
  const ui = mount(TaskScreen, {
    repo: { saveDraft: async () => ({ status: 'saved' }) } as unknown as Repository,
    session: { recordId: 'r1', anonymousStudentCode: '2211' } as unknown as SessionContext,
    initialRun: run, onFinish: () => {}, embedded: true, onRunChange: (r: TaskRun) => { latest = r },
  })
  const io = () => findAll(ui.tree(), (e) => e.type === NumberField)[0]!.props.io
  return {
    press: (label: string, nth = 0) => { button(ui.tree(), label, nth).props.onClick() },
    put: (item: string, v: string) => { io().change(item, v); io().submit(item) },
    shown: (): Shown | null => (findAll(ui.tree(), (e) => e.type === FeedbackBox)[0]?.props.shown as Shown | undefined) ?? null,
    run: () => { ui.tree(); return latest },
  }
}
const note = eventLimitNote()

describe('화면: 한도에 닿으면 늘 같은 안내', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {}, querySelector: () => null, getElementById: () => null, visibilityState: 'visible' })
    vi.stubGlobal('requestAnimationFrame', () => 0)
    vi.stubGlobal('cancelAnimationFrame', () => {})
  })
  afterEach(() => { vi.unstubAllGlobals() })

  test('문구', () => {
    expect(note).toEqual({ kind: 'guidance', title: '기록 한도', text: null, plain: '기록이 200개로 가득 차서 이 조작은 남지 않았어요. ‘중단하고 끝내기’를 누르고 선생님께 알려 주세요.' })
  })

  const cases: Array<[string, (m: DifficultyMode) => TaskRun, (s: ReturnType<typeof open>) => void]> = [
    ['단계 수행', (m) => { let r = step(answer(brakeToEnter(m), 'axleWeight', '600'), 'axle'); r = safe(step(r, 'mode'), 's-lift'); return r }, (s) => s.press('수행')],
    ['정지 하위 행동', (m) => step(answer(answer(brakeToPress(m), 'left', '240'), 'right', '200'), 'read'), (s) => s.press('MOTOR OFF')],
    ['위험 버튼', brakeToPress, (s) => s.press('가속 페달 밟기')],
    ['위험하지 않은 때의 위험 버튼', brakeToEnter, (s) => s.press('가속 페달 밟기')],
    ['틀린 답', brakeToEnter, (s) => s.put('axleWeight', '1')],
    ['맞는 답', brakeToEnter, (s) => s.put('axleWeight', '600')],
    ['형식이 틀린 답', brakeToEnter, (s) => s.put('axleWeight', '육백')],
    ['주변 확인', brakeToEnter, (s) => s.press('주변 확인')],
    ['시동 확인', (m) => ({ ...brakeToEnter(m), completedSteps: ['ppe'], satisfiedSafety: ['s-ppe'] }), (s) => s.press('시동 OFF 확인')],
    ['힌트', brakeToEnter, (s) => s.press('힌트 요청')],
    ['교관 검사', brakeToEnter, (s) => s.press('교관 검사 받기')],
  ]
  for (const mode of MODES) {
    test.each(cases)(`${mode} — %s`, (_n, make, act) => {
      for (const full of [fillTo(make(mode), EVENT_LIMIT), past(make(mode))]) {
        const s = open(full)
        act(s)
        expect(s.shown()).toEqual(note)
        expect(s.run().responses).toEqual(full.responses)
        expect(s.run().completedSteps).toEqual(full.completedSteps)
        expect(s.run().satisfiedSafety).toEqual(full.satisfiedSafety)
        expect(s.run().errorCount).toBe(full.errorCount)
      }
    })
  }

  test('모든 답을 낸 뒤(안내 없음, 정오를 알려 주는 때)에도 틀린 답에 맞아요가 나오지 않는다', () => {
    let r = brakeToOff('unguided')
    for (const [k, v] of [['deviation', '6.6'], ['sum', '73.3'], ['vehicleCondition', 'pass']] as const) r = answer(r, k, v)
    const s = open(fillTo(r, EVENT_LIMIT))
    s.put('axleWeight', '1')
    expect(s.shown()).toEqual(note)
  })

  test('199개에서는 평소대로 알린다', async () => {
    const right = open(fillTo(brakeToEnter('guided'), EVENT_LIMIT - 1))
    right.put('axleWeight', '600')
    await settle() // 답은 저장된 뒤에 받는다(결정 D61)
    expect(right.shown()!.plain).toBe('맞아요. 다음으로 가세요.')
    expect(right.run().events).toHaveLength(EVENT_LIMIT)
    const wrong = open(fillTo(brakeToEnter('guided'), EVENT_LIMIT - 1))
    wrong.put('axleWeight', '1')
    await settle()
    expect(wrong.shown()!.title).toMatch(/다시 확인하세요/)
    const un = open(fillTo(brakeToEnter('unguided'), EVENT_LIMIT - 1))
    un.put('axleWeight', '1')
    await settle()
    expect(un.shown()!.plain).toMatch(/^저장했어요\./)
    const hz = open(brakeToEnter('guided'))
    hz.press('가속 페달 밟기')
    expect(hz.shown()!.plain).toMatch(/위험하지 않은 행동이에요/)
  })

  test('멈춤 중(뜻밖의 결과)에는 맞음·저장·확인·위험하지 않음을 말하지 않는다', () => {
    for (const mode of MODES) {
      const paused = (r: TaskRun): TaskRun => ({ ...r, paused: true, pausedAtMs: 1000 })
      const a = open(paused(brakeToEnter(mode))); a.put('axleWeight', '1')
      const b = open(paused(brakeToPress(mode))); b.press('가속 페달 밟기')
      const c = open(paused(brakeToEnter(mode))); c.press('주변 확인')
      for (const s of [a, b, c]) expect(s.shown()).toBeNull()
    }
  })

  test('최소회전반경도 같다', () => {
    const s = open(fillTo(turnToSteer('guided'), EVENT_LIMIT))
    s.put('leftAngle', '1')
    expect(s.shown()).toEqual(note)
  })
})
