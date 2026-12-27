// 멀쩡한 수행의 기록이 서버에서 거절되던 세 경우의 회귀 시험(2026-12-26 3자 검토 나-1·나-3, 2026-12-27 측정).
//  ① 크기: 실수·힌트를 70번 넘게 되풀이하면 사건 한도(200개) 안인데도 크기 한도 32 KiB를 넘었다
//  ② 시계: 수행 중 기기 시계가 앞 사건보다 뒤로 가면 경과 시간이 줄어 거절됐다
//  ③ 긴 숫자: 25자 이상 숫자를 앱은 채점하고 서버는 거절했다
// '엔진 → 기록 → IndexedDB → 대기열 → 실제 수신 본체(handleSubmit)'를 끝까지 잇는다. 네트워크 없음, 합성 코드만.
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, test } from 'vitest'
import { createDemoSession, listTasks } from '../src/app/session'
import { canonicalize, utf8Length } from '../src/delivery/jcs'
import { processOutbox } from '../src/delivery/outbox'
import { buildRequestBody, CANONICAL_MAX_BYTES, REQUEST_MAX_BYTES, resendableRejected } from '../src/delivery/submit'
import { NUMBER_INPUT_MAX } from '../src/domain/grading'
import { inspectPerformance } from '../src/domain/npcInspection'
import { buildRecordPayload, RECORD_BYTES_BUDGET, type RecordPayload } from '../src/domain/record'
import { attempt, CALCULATOR_LOG_LIMIT, createTaskRun, EVENT_LIMIT, logCalculation, markFeedbackShown, pauseRun, rehydrateRun, requestHint, resumeRun, serializeRun, submitResponse, type TaskRun } from '../src/domain/taskEngine'
import { deviceAction } from '../src/records/reconcile'
import { openRepository, type Repository } from '../src/records/repository'
import * as receiver from '../supabase/functions/_shared/receiverCore.generated.js'
import { handleSubmit, parseConfig, type NewRow, type SubmitStore } from '../supabase/functions/_shared/submitCore'

const START = Date.parse('2026-12-27T05:00:00.000Z')
const BRAKE = listTasks().find((t) => t.taskId !== 'min-turning-radius')!
const TURN = listTasks().find((t) => t.taskId === 'min-turning-radius')!
let n = 0
const aid = () => `70000000-0000-4000-8000-${String(++n).padStart(12, '0')}`

/** 손으로 움직이는 기기 시계 */
function device(start = START) {
  let t = start
  return { deps: { now: () => t, newId: aid }, now: () => t, tick: (ms: number) => { t += ms }, back: (ms: number) => { t -= ms } }
}
type Device = ReturnType<typeof device>
const begin = (d: Device, task = BRAKE) => createTaskRun(task, { difficultyMode: 'guided', displayMode: 'threeD' }, d.deps)
const step = (run: TaskRun, stepId: string) => attempt(run, { type: 'step', stepId }, aid()).run

function payloadOf(run: TaskRun, d: Device, code: { sessionCode: string; studentCode: string } = { sessionCode: 'DEMO-ONLY', studentCode: 'D-02' }): RecordPayload {
  const session = createDemoSession({ ...code, attemptRole: 'practice', usagePhase: 'preview', vehicleEntryDirection: null, task: run.task, difficultyMode: run.difficultyMode })
  return buildRecordPayload(run, { ...session, startedAtIso: new Date(START).toISOString() }, { completedAtIso: new Date(d.now()).toISOString(), completionStatus: 'aborted' })
}

function realServer() {
  const rows: NewRow[] = []
  const store: SubmitStore = {
    async findByRecordId(rid) { return rows.filter((r) => r.recordId === rid) },
    async insertIfAbsent(row) { if (rows.some((r) => r.recordId === row.recordId)) return 'exists'; rows.push(row); return 'inserted' },
    async countRows() { return rows.length },
  }
  let u = 0
  const now = () => START + 3_600_000
  const post = (body: string) => handleSubmit('text/plain;charset=UTF-8', body, { store, config: () => parseConfig('2027-12-31T00:00:00Z', '50'), now, uuid: () => `receipt-${++u}` })
  const fetch = (async (_url: string, init: RequestInit) => new Response(JSON.stringify(await post(init.body as string)), { status: 200 })) as unknown as typeof globalThis.fetch
  return { rows, post, deps: { fetch, endpointUrl: 'https://fake.invalid/submit', now: () => new Date(now()) } }
}
const accepted = async (p: RecordPayload) => expect(await realServer().post(buildRequestBody(p))).toMatchObject({ ok: true, recordId: p.recordId })

let repo: Repository
beforeEach(async () => { globalThis.indexedDB = new IDBFactory(); repo = await openRepository() })

describe('① 크기: 사건 한도까지 채운 기록도 접수된다', () => {
  const order = (r: TaskRun) => { const x = attempt(r, { type: 'step', stepId: 'calc' }, aid()); return markFeedbackShown(x.run, 'explanatory', x.feedbackKey!).run }
  const hint = (r: TaskRun) => markFeedbackShown(requestHint(r, aid()).run, 'hint', 'hint_next_step').run
  const wrong = (r: TaskRun) => { const x = submitResponse(r, 'axleWeight', '777', aid()); return markFeedbackShown(x.run, 'explanatory', x.feedbackKey!, 'axleWeight').run }
  const safety = (r: TaskRun) => { const x = attempt(r, { type: 'step', stepId: 'tire' }, aid()); return markFeedbackShown(x.run, 'safety', x.feedbackKey!).run }
  const fill = (run: TaskRun, d: Device, act: (r: TaskRun) => TaskRun) => { while (run.events.length < EVENT_LIMIT) { d.tick(3000); run = act(run) } return run }

  test.each([['순서 오류', true, order], ['힌트', true, hint], ['틀린 답', true, wrong], ['안전 위반', false, safety]] as const)('%s만 되풀이해 사건 200개를 채운 기록', async (_name, ppe, act) => {
    const d = device()
    const run = fill(ppe ? step(begin(d), 'ppe') : begin(d), d, act)
    const p = payloadOf(run, d)
    expect(p.stepEvents).toHaveLength(EVENT_LIMIT)
    await accepted(p)
  })

  test('가장 큰 기록(가장 긴 사건 200개와 가장 긴 계산 60줄)도 덜어 내지 않고 접수된다', async () => {
    const d = device()
    let run = step(begin(d, TURN), 'ppe')
    for (let i = 0; i < CALCULATOR_LOG_LIMIT; i++) { d.tick(1000); run = logCalculation(run, { expression: '9'.repeat(80), result: '1'.repeat(24), error: null }) }
    d.tick(9_000_000) // 경과 시간 자릿수도 길게
    while (run.events.length < EVENT_LIMIT) { d.tick(1000); run = attempt(run, { type: 'step', stepId: 'direction' }, aid()).run }
    const p = payloadOf(run, d)
    expect(p.calculatorLog).toHaveLength(CALCULATOR_LOG_LIMIT)
    expect(p.calculatorLogTruncated).toBe(false)
    await accepted(p)
  })

  test('앱과 서버의 한도가 같고, 기록 예산 < 정규형 한도 < 요청 한도다', () => {
    expect([CANONICAL_MAX_BYTES, REQUEST_MAX_BYTES]).toEqual([receiver.CANONICAL_MAX_BYTES, receiver.REQUEST_MAX_BYTES])
    expect(RECORD_BYTES_BUDGET).toBeLessThan(CANONICAL_MAX_BYTES)
    expect(CANONICAL_MAX_BYTES).toBeLessThan(REQUEST_MAX_BYTES)
  })

  test('예전 한도에 걸려 거절된 기록은 교사가 전송을 누르면 원본 그대로 접수된다', async () => {
    const d = device()
    const p = payloadOf(fill(step(begin(d), 'ppe'), d, order), d, { sessionCode: 'CLS-L12', studentCode: '3105' })
    expect(utf8Length(canonicalize(p))).toBeGreaterThan(32 * 1024)
    await repo.freezeRecord(p)
    await repo.updateEnvelope(p.recordId, { uploadStatus: 'rejected', lastErrorCode: 'PAYLOAD_TOO_LARGE', nextRetryAt: null })
    const rec = (await repo.loadRecord(p.recordId))!
    expect(resendableRejected(rec)).toBe(true)
    expect(deviceAction(rec)).toBe('‘대기 기록 지금 전송’을 누르세요.')
    const { rows, deps } = realServer()
    // 자동 전송은 거절 기록을 건드리지 않는다. 교사의 '대기 기록 지금 전송'으로만 간다
    expect(await processOutbox(repo, deps, { auto: true, onlineSignal: true })).toEqual([{ recordId: p.recordId, outcome: 'skipped', code: 'PAYLOAD_TOO_LARGE' }])
    expect(rows).toHaveLength(0)
    expect((await processOutbox(repo, deps))[0]).toMatchObject({ recordId: p.recordId, outcome: 'acknowledged' })
    expect(rows).toHaveLength(1)
    expect((await repo.loadRecord(p.recordId))!.payload).toEqual(p)
  })

  test('지금 한도도 넘는 기록은 다시 보내지 않는다', async () => {
    const d = device()
    const p = { ...payloadOf(begin(d), d), clientAppVersion: 'x'.repeat(CANONICAL_MAX_BYTES) } as RecordPayload
    await repo.freezeRecord(p)
    await repo.updateEnvelope(p.recordId, { uploadStatus: 'rejected', lastErrorCode: 'PAYLOAD_TOO_LARGE', nextRetryAt: null })
    expect(resendableRejected((await repo.loadRecord(p.recordId))!)).toBe(false)
  })
})

describe('② 시계: 수행 중 기기 시계가 뒤로 가도 접수된다', () => {
  const times = (run: TaskRun) => run.events.map((e) => e.elapsedMs)

  test.each([4_000, 3_600_000, 86_400_000 * 400])('%d ms 뒤로 가도 경과 시간은 줄지 않고, 그 뒤 시간도 이어서 잰다', async (ms) => {
    const d = device()
    let run = begin(d)
    d.tick(10_000); run = step(run, 'ppe')
    d.back(ms); run = requestHint(run, aid()).run
    d.tick(5_000); run = requestHint(run, aid()).run
    expect(times(run).slice(-3)).toEqual([10_000, 10_000, 15_000])
    expect(run.timeQuality).toBe('uncertain')
    const p = payloadOf(run, d)
    expect(p.timing.timeQuality).toBe('uncertain')
    expect(p.durationSeconds).toBe(15)
    await accepted(p)
  })

  test('시계가 멀쩡하면 시각 품질은 그대로 continuous다', () => {
    const d = device()
    let run = begin(d)
    for (let i = 0; i < 5; i++) { d.tick(2_000); run = requestHint(run, aid()).run }
    expect(run.timeQuality).toBe('continuous')
    expect(payloadOf(run, d).timing.timeQuality).toBe('continuous')
  })

  test('같은 시각에 두 번 눌러도 시계가 뒤로 간 것으로 보지 않는다', () => {
    const d = device()
    let run = begin(d); d.tick(1_000)
    run = requestHint(run, aid()).run; run = requestHint(run, aid()).run
    expect(run.timeQuality).toBe('continuous')
  })

  test('마지막 조작 뒤, 끝내기 직전에 시계가 뒤로 가도 접수된다', async () => {
    const d = device()
    let run = begin(d)
    d.tick(60_000); run = requestHint(run, aid()).run
    d.back(4_000)
    const p = payloadOf(run, d)
    expect(p.durationSeconds).toBe(60)
    expect(p.timing.timeQuality).toBe('uncertain')
    await accepted(p)
  })

  test('화면을 가린 동안 시계가 뒤로 가도 접수된다', async () => {
    const d = device()
    let run = begin(d)
    d.tick(20_000); run = pauseRun(run, 'hidden').run
    d.back(8_000); run = resumeRun(run, 'visible').run
    d.tick(3_000); run = requestHint(run, aid()).run
    expect(times(run).slice(-3)).toEqual([20_000, 20_000, 23_000])
    await accepted(payloadOf(run, d))
  })

  test('계산을 남긴 뒤 시계가 뒤로 가도 사건과 계산 모두 줄지 않는다', async () => {
    const d = device()
    let run = begin(d)
    d.tick(10_000); run = logCalculation(run, { expression: '1+1', result: '2', error: null })
    d.back(6_000); run = logCalculation(run, { expression: '2+2', result: '4', error: null })
    d.tick(1_000); run = requestHint(run, aid()).run
    expect(run.calculatorLog.map((e) => e.elapsedMs)).toEqual([10_000, 10_000])
    expect(times(run).at(-1)).toBe(11_000)
    await accepted(payloadOf(run, d))
  })

  test('불확실 표시는 새로고침해 이어 해도 남는다', async () => {
    const d = device()
    let run = begin(d)
    d.tick(10_000); run = requestHint(run, aid()).run
    d.back(5_000); run = requestHint(run, aid()).run
    d.tick(30_000); run = rehydrateRun(serializeRun(run), d.deps)
    d.tick(2_000); run = requestHint(run, aid()).run
    expect(run.timeQuality).toBe('uncertain')
    await accepted(payloadOf(run, d))
  })

  test('끝까지 마친 수행 한가운데에서 시계가 뒤로 가도 완료 기록이 접수된다', async () => {
    const d = device()
    let run = begin(d, TURN)
    const go = (f: () => TaskRun) => { d.tick(2_000); run = f() }
    const ok = (...ids: string[]) => { for (const id of ids) go(() => step(run, id)) }
    const ans = (o: Record<string, string>) => { for (const [k, v] of Object.entries(o)) go(() => submitResponse(run, k, v, aid()).run) }
    ok('ppe', 'engineOff', 'turntable'); d.back(5_000); ok('direction', 'steer')
    const left = TURN.measurement.caseId === 'case-left-35-30-2.7'
    ans(left ? { leftAngle: '35', rightAngle: '30' } : { leftAngle: '32', rightAngle: '36' }); ok('read', 'return')
    ans({ radius: left ? '5.5' : '5.1', vehicleCondition: 'pass' }); ok('record')
    d.tick(2_000)
    const npc = inspectPerformance(run)
    expect(npc.result).toBe('passed')
    const session = createDemoSession({ studentCode: 'D-02', sessionCode: 'DEMO-ONLY', attemptRole: 'practice', usagePhase: 'preview', vehicleEntryDirection: null, task: TURN, difficultyMode: 'guided' })
    const p = buildRecordPayload(npc.run, { ...session, startedAtIso: new Date(START).toISOString() }, { completedAtIso: new Date(d.now()).toISOString(), completionStatus: 'completed' })
    expect([p.completionStatus, p.durationSeconds, p.timing.timeQuality]).toEqual(['completed', 24, 'uncertain'])
    await accepted(p)
  })
})

describe('③ 긴 숫자: 서버가 받는 길이까지만 받는다', () => {
  const zeros = (len: number) => '600'.padStart(len, '0')

  test('24자는 채점하고 접수되며, 25자는 형식 오류라 답으로 남지 않는다', async () => {
    const d = device()
    const run = step(begin(d), 'ppe')
    const long = submitResponse(run, 'axleWeight', zeros(25), aid())
    expect([long.outcome, long.grading?.correct]).toEqual(['invalid', null])
    expect(long.run.responses.items.find((i) => i.itemId === 'axleWeight')!.firstInput).toBeNull()
    await accepted(payloadOf(long.run, d))
    const ok = submitResponse(run, 'axleWeight', zeros(24), aid())
    expect([ok.outcome, ok.grading?.correct]).toEqual(['graded', true])
    await accepted(payloadOf(ok.run, d))
  })

  test('소수를 받는 칸도 같다', () => {
    const d = device()
    const r = submitResponse(step(begin(d), 'ppe'), 'deviation', '6.6'.padStart(25, '0'), aid())
    expect([r.outcome, r.grading?.correct]).toEqual(['invalid', null])
  })

  test('기록 계약의 길이와 같고, 답을 적는 숫자 칸마다 그 길이까지만 들어간다', () => {
    const schema = JSON.parse(readFileSync('docs/design/contracts/record.schema.v1.3.0.json', 'utf8'))
    const lengths = new Set<number>()
    const walk = (v: unknown): void => {
      if (!v || typeof v !== 'object') return
      for (const [k, x] of Object.entries(v)) {
        if (k === 'firstInput' || k === 'finalInput') for (const m of JSON.stringify(x).matchAll(/"maxLength":(\d+)/g)) lengths.add(Number(m[1]))
        walk(x)
      }
    }
    walk(schema)
    expect([...lengths]).toEqual([NUMBER_INPUT_MAX])
    for (const [file, count] of [['src/screens/RecordFields.tsx', 1], ['src/screens/TaskScreen.tsx', 3]] as const) {
      const inputs = readFileSync(file, 'utf8').match(/<input[^\n]*inputMode[^\n]*/g) ?? []
      expect([file, inputs.length]).toEqual([file, count])
      for (const i of inputs) expect(i).toContain('maxLength={NUMBER_INPUT_MAX}')
    }
  })
})
