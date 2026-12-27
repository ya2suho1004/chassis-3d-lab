// 새로고침해 이어 해도 롤러 모터가 새로고침 전과 같은 상태다(2026-12-26 3자 검토 나-2, 결정 D59).
// 그 전 판은 복원하면 모터만 꺼졌다. '모터' 단계는 끝난 것으로 남아 다시 켤 수 없는데 측정은 됐고, 가속 페달·차량 빼기를 안전 위반으로 세지 않았다.
// 합성 코드만, 네트워크 없음.
import { describe, expect, test } from 'vitest'
import { createDemoSession, listTasks } from '../src/app/session'
import { buildRequestBody } from '../src/delivery/submit'
import { inspectPerformance } from '../src/domain/npcInspection'
import { buildRecordPayload } from '../src/domain/record'
import { attempt, createTaskRun, markFeedbackShown, rehydrateRun, serializeRun, submitResponse, type Attempt, type RunSnapshot, type TaskRun } from '../src/domain/taskEngine'
import { brakeRigState } from '../src/scene/brakeRig'
import { handleSubmit, parseConfig, type NewRow } from '../supabase/functions/_shared/submitCore'

const BRAKE = listTasks().find((t) => t.measurement.caseId === 'case-rear-ok-240-200-600')!
const TURN = listTasks().find((t) => t.taskId === 'min-turning-radius')!
let n = 0
const aid = () => `80000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
/** 새로고침: 저장된 글자에서 되살린다 */
const reload = (run: TaskRun, edit: (s: RunSnapshot) => RunSnapshot = (s) => s) => rehydrateRun(edit(JSON.parse(JSON.stringify(serializeRun(run)))))

type Move = [name: string, go: (r: TaskRun) => TaskRun]
const step = (stepId: string): Move => [stepId, (r) => attempt(r, { type: 'step', stepId }, aid()).run]
const safe = (conditionId: string): Move => [`확인 ${conditionId}`, (r) => attempt(r, { type: 'confirmSafety', conditionId }, aid()).run]
const off = (action: 'motorOff' | 'liftUp' | 'exitVehicle'): Move => [`off:${action}`, (r) => attempt(r, { type: 'subStep', stepId: 'off', action }, aid()).run]
const ans = (itemId: string, v: string): Move => [`답 ${itemId}`, (r) => submitResponse(r, itemId, v, aid()).run]
const MOVES: Move[] = [
  step('ppe'), safe('s-engine'), step('tire'), step('equip'), step('enter'), ans('axleWeight', '600'), step('axle'), step('mode'), safe('s-lift'), step('lower'),
  step('motor'), step('press'), ans('left', '240'), ans('right', '200'), step('read'),
  off('motorOff'), safe('s-lift'), off('liftUp'), off('exitVehicle'), ans('deviation', '6.6'), ans('sum', '73.3'), ans('vehicleCondition', 'pass'), step('calc'),
]
const HAZARDS: Attempt[] = [{ type: 'hazard', hazardId: 'accelerate' }, { type: 'hazard', hazardId: 'exitVehicle' }]
const start = () => createTaskRun(BRAKE, { difficultyMode: 'unguided', displayMode: 'threeD' })
/** 다음에 무엇을 눌러도 같은 결과인가: 위험 행동 둘과 모든 단계·정지 행동 */
const reactions = (r: TaskRun) => [
  ...HAZARDS.map((a) => attempt(r, a, aid())),
  ...BRAKE.steps.map((s) => attempt(r, { type: 'step', stepId: s.stepId }, aid())),
  ...(['motorOff', 'liftUp', 'exitVehicle'] as const).map((action) => attempt(r, { type: 'subStep', stepId: 'off', action }, aid())),
].map((x) => [x.outcome, x.reasonCode, x.run.motorOn, x.run.safetyViolationCount])

describe('이어 해도 모터는 새로고침 전 그대로다', () => {
  test('어느 순간에 새로고침해도 모터·3D 장비 상태와, 다음 조작의 결과가 같다', () => {
    let run = start()
    const on: string[] = []
    for (const [name, go] of MOVES) {
      run = go(run)
      const back = reload(run)
      expect([name, back.motorOn]).toEqual([name, run.motorOn])
      expect([name, brakeRigState(back, 'north')]).toEqual([name, brakeRigState(run, 'north')])
      expect([name, reactions(back)]).toEqual([name, reactions(run)])
      if (back.motorOn) on.push(name)
    }
    expect(on).toEqual(['motor', 'press', '답 left', '답 right', 'read']) // 켜진 구간: MOTOR ON부터 MOTOR OFF 전까지
    expect(run.allStepsCompleted).toBe(true)
  })

  test('두 번 새로고침해도 같다', () => {
    let run = start()
    for (const [name, go] of MOVES) { run = go(run); if (name === 'motor') break }
    expect(reload(reload(run)).motorOn).toBe(true)
  })

  test('이전 판에서 복원돼 모터가 꺼진 채 저장된 수행도 켜진 상태로 돌아온다', () => {
    let run = start()
    for (const [name, go] of MOVES) { run = go(run); if (name === 'press') break }
    const back = reload(run, (s) => ({ ...s, motorOn: false }))
    expect(back.motorOn).toBe(true)
    expect(attempt(back, HAZARDS[0]!, aid()).outcome).toBe('blocked')
  })

  test('모터가 없는 최소회전반경 과제는 늘 꺼짐이다', () => {
    let run = createTaskRun(TURN, { difficultyMode: 'guided' })
    for (const s of ['ppe', 'engineOff', 'turntable', 'direction', 'steer']) run = attempt(run, { type: 'step', stepId: s }, aid()).run
    expect(reload(run).motorOn).toBe(false)
  })
})

describe('새로고침한 수행의 기록', () => {
  /** 모터를 켠 뒤와 판독 뒤에 위험 행동을 하며 끝까지 마친 수행 */
  function finish(reloadAt: string[]): TaskRun {
    let run = start()
    for (const [name, go] of MOVES) {
      run = go(run)
      if (reloadAt.includes(name)) run = reload(run)
      if (name === 'motor' || name === 'read') for (const h of HAZARDS) { const x = attempt(run, h, aid()); run = markFeedbackShown(x.run, 'safety', x.feedbackKey ?? 'blocked_safety_accel').run }
    }
    const npc = inspectPerformance(run)
    expect(npc.result).toBe('passed')
    return npc.run
  }

  test.each([[['motor']], [['press']], [['read']], [['motor', 'press', 'read']]])('%j 뒤에 새로고침해도 안전 위반 횟수가 새로고침하지 않은 학생과 같고, 서버가 접수한다', async (at) => {
    const plain = finish([])
    const run = finish(at)
    expect(plain.safetyViolationTypes).toEqual({ 's-accel': 2, 's-exit': 2 })
    expect([run.safetyViolationCount, run.safetyViolationTypes, run.errorCount]).toEqual([plain.safetyViolationCount, plain.safetyViolationTypes, plain.errorCount])
    expect(run.resumeCount).toBe(at.length)

    const session = createDemoSession({ studentCode: 'D-02', sessionCode: 'DEMO-ONLY', attemptRole: 'practice', usagePhase: 'preview', vehicleEntryDirection: null, task: BRAKE, difficultyMode: 'unguided' })
    const p = buildRecordPayload(run, session, { completedAtIso: new Date().toISOString(), completionStatus: 'completed' })
    const rows: NewRow[] = []
    const store = { async findByRecordId(rid: string) { return rows.filter((r) => r.recordId === rid) }, async insertIfAbsent(r: NewRow) { rows.push(r); return 'inserted' as const }, async countRows() { return rows.length } }
    const res = await handleSubmit('text/plain;charset=UTF-8', buildRequestBody(p), { store, config: () => parseConfig('2099-12-31T00:00:00Z', '50'), now: () => Date.now() + 1000, uuid: () => 'receipt-1' })
    expect(res).toMatchObject({ ok: true, recordId: p.recordId })
  })
})
