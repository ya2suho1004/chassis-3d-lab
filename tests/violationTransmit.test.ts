// 안전 위반 기록 거절 버그 회귀 시험(2026-12-26 3자 검토 가-1·나-23).
// 엔진은 위반 이름을 's-ppe'처럼 붙임표로 세는데 기록 계약·서버는 safetyViolationTypes의 이름에 붙임표를 받지 않아,
// 위반이 한 번이라도 있는 기록이 모두 INVALID_PAYLOAD로 거절됐다. 접수 시험에 위반이 든 기록이 하나도 없어 놓쳤다.
// 그래서 네 사례 × 안내 있음·없음에서 '엔진 → 기록 → IndexedDB → 대기열 → 실제 수신 본체(handleSubmit)'를 끝까지 잇는다. 네트워크 없음, 합성 코드만.
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, test } from 'vitest'
import { COUNT_LABEL } from '../src/app/resultLabels'
import { createDemoSession, listTasks } from '../src/app/session'
import { payloadHash } from '../src/delivery/jcs'
import { processOutbox } from '../src/delivery/outbox'
import { buildRequestBody, resendableRejected } from '../src/delivery/submit'
import { inspectPerformance } from '../src/domain/npcInspection'
import { buildRecordPayload, type RecordPayload } from '../src/domain/record'
import { attempt, createTaskRun, markFeedbackShown, submitResponse, type Attempt, type TaskRun } from '../src/domain/taskEngine'
import type { ApprovedTask } from '../src/domain/types'
import { serverRecordsToSummaryCsv, toSummaryCsv } from '../src/records/csv'
import { deviceAction, reconcileSession, type ServerReceipt } from '../src/records/reconcile'
import { openRepository, type Repository } from '../src/records/repository'
import { buildResearchBundle, deviceRows } from '../src/records/researchBundle'
import { handleSubmit, parseConfig, type NewRow, type SubmitStore } from '../supabase/functions/_shared/submitCore'

const NOW = new Date('2026-12-26T05:00:00.000Z')
const ALL_KINDS = ['s-accel', 's-engine', 's-exit', 's-lift', 's-motor', 's-ppe']
type Mode = 'guided' | 'unguided'
let n = 0
const aid = () => `60000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
const underscored = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k.replaceAll('-', '_'), v]))

/** 사례별 정답(교사 승인 사례) */
const ANSWERS: Record<string, Record<string, string>> = {
  'case-rear-ok-240-200-600': { axleWeight: '600', left: '240', right: '200', deviation: '6.6', sum: '73.3', vehicleCondition: 'pass' },
  'case-rear-deviation-250-190-600': { axleWeight: '600', left: '250', right: '190', deviation: '10', sum: '73.3', vehicleCondition: 'fail' },
  'case-left-35-30-2.7': { leftAngle: '35', rightAngle: '30', radius: '5.5', vehicleCondition: 'pass' },
  'case-right-32-36-2.7': { leftAngle: '32', rightAngle: '36', radius: '5.1', vehicleCondition: 'pass' },
}

/** 낼 수 있는 안전 위반을 모두 내고 끝까지 마친 수행. 위반 사건·안전 피드백 표시가 함께 남는다 */
function violatingRun(task: ApprovedTask, difficultyMode: Mode): TaskRun {
  let run = createTaskRun(task, { difficultyMode, displayMode: 'threeD' })
  const act = (a: Attempt, outcome: string) => {
    const r = attempt(run, a, aid())
    expect([a, r.outcome]).toEqual([a, outcome])
    run = r.run
  }
  const ok = (...ids: string[]) => { for (const stepId of ids) act({ type: 'step', stepId }, 'completed') }
  const bad = (a: Attempt) => {
    act(a, 'blocked')
    const last = run.events[run.events.length - 1]!
    expect(last.reasonCode).toMatch(/^SAFETY_/)
    run = markFeedbackShown(run, 'safety', last.feedbackKey!).run
  }
  const ans = (...ids: string[]) => { for (const id of ids) run = submitResponse(run, id, ANSWERS[task.measurement.caseId!]![id]!, aid()).run }
  if (task.taskId === 'min-turning-radius') {
    bad({ type: 'step', stepId: 'engineOff' }) // s-ppe
    ok('ppe')
    bad({ type: 'step', stepId: 'steer' }) // s-engine
    bad({ type: 'hazard', hazardId: 'engineOnInspection' }) // s-engine
    ok('engineOff', 'turntable', 'direction', 'steer'); ans('leftAngle', 'rightAngle'); ok('read', 'return')
    ans('radius', 'vehicleCondition'); ok('record')
  } else {
    bad({ type: 'step', stepId: 'tire' }) // s-ppe
    ok('ppe')
    bad({ type: 'step', stepId: 'tire' }) // s-engine
    bad({ type: 'step', stepId: 'motor' }) // s-motor
    act({ type: 'confirmSafety', conditionId: 's-engine' }, 'confirmed')
    ok('tire', 'equip', 'enter'); ans('axleWeight'); ok('axle', 'mode')
    bad({ type: 'step', stepId: 'lower' }) // s-lift
    act({ type: 'confirmSafety', conditionId: 's-lift' }, 'confirmed')
    ok('lower', 'motor')
    bad({ type: 'hazard', hazardId: 'accelerate' }) // s-accel
    bad({ type: 'hazard', hazardId: 'exitVehicle' }) // s-exit
    ok('press'); ans('left', 'right'); ok('read')
    act({ type: 'subStep', stepId: 'off', action: 'motorOff' }, 'completed')
    bad({ type: 'subStep', stepId: 'off', action: 'liftUp' }) // s-lift
    act({ type: 'confirmSafety', conditionId: 's-lift' }, 'confirmed')
    act({ type: 'subStep', stepId: 'off', action: 'liftUp' }, 'completed')
    act({ type: 'subStep', stepId: 'off', action: 'exitVehicle' }, 'completed')
    ans('deviation', 'sum', 'vehicleCondition'); ok('calc')
  }
  const npc = inspectPerformance(run)
  expect(npc.result).toBe('passed')
  return npc.run
}

function payloadOf(run: TaskRun, o: { sessionCode?: string; studentCode?: string } = {}): RecordPayload {
  const session = createDemoSession({ studentCode: o.studentCode ?? 'D-02', sessionCode: o.sessionCode ?? 'DEMO-ONLY', attemptRole: 'practice', usagePhase: 'preview', vehicleEntryDirection: null, task: run.task, difficultyMode: run.difficultyMode })
  return buildRecordPayload(run, session, { completedAtIso: new Date(run.startedAtMs + 60000).toISOString(), completionStatus: 'completed' })
}

/** 0.4.9-demo까지의 앱이 저장한 모양: 위반 이름이 엔진 이름(붙임표) 그대로다 */
function legacyPayload(o: { sessionCode?: string; studentCode?: string } = {}): RecordPayload {
  const run = violatingRun(listTasks()[0]!, 'unguided')
  return { ...payloadOf(run, o), safetyViolationTypes: { ...run.safetyViolationTypes } }
}

function realServer() {
  const rows: NewRow[] = []
  const store: SubmitStore = {
    async findByRecordId(rid) { return rows.filter((r) => r.recordId === rid) },
    async insertIfAbsent(row) { if (rows.some((r) => r.recordId === row.recordId)) return 'exists'; rows.push(row); return 'inserted' },
    async countRows() { return rows.length },
  }
  let u = 0
  const post = (body: string) => handleSubmit('text/plain;charset=UTF-8', body, { store, config: () => parseConfig('2027-12-31T00:00:00Z', '50'), now: () => NOW.getTime(), uuid: () => `receipt-${++u}` })
  const fetch = (async (_url: string, init: RequestInit) => new Response(JSON.stringify(await post(init.body as string)), { status: 200 })) as unknown as typeof globalThis.fetch
  return { rows, post, deps: { fetch, endpointUrl: 'https://fake.invalid/submit', now: () => NOW } }
}
const receiptOf = (r: NewRow): ServerReceipt => ({ record_id: r.recordId, receipt_id: r.receiptId, accepted_at: r.acceptedAt, payload_hash: r.payloadHash, anonymous_student_code: r.anonymousStudentCode })

let repo: Repository
beforeEach(async () => { indexedDB = new IDBFactory(); repo = await openRepository() })

const rejectWith = async (p: RecordPayload, lastErrorCode = 'INVALID_PAYLOAD') => {
  await repo.freezeRecord(p)
  await repo.updateEnvelope(p.recordId, { uploadStatus: 'rejected', lastErrorCode, uploadAttemptCount: 1, nextRetryAt: null })
  return (await repo.loadRecord(p.recordId))!
}

describe('안전 위반이 든 수행 → 기록 → 실제 수신 본체', () => {
  const cases = listTasks().flatMap((t) => (['guided', 'unguided'] as const).map((m) => [t.measurement.caseId, m, t] as const))

  test('네 사례 × 두 도움 방식이고, 엔진이 내는 위반 종류 6가지가 모두 한 번 이상 들어간다', () => {
    expect(new Set(cases.map(([id, m]) => `${id}/${m}`)).size).toBe(8)
    const seen = new Set(cases.flatMap(([, m, t]) => Object.keys(violatingRun(t, m).safetyViolationTypes)))
    expect([...seen].sort()).toEqual(ALL_KINDS)
    expect(Object.keys(COUNT_LABEL).filter((k) => k.startsWith('s-')).sort()).toEqual(ALL_KINDS)
  })

  test.each(cases)('%s · %s: 접수되고 위반 횟수가 그대로 서버에 남는다', async (_id, mode, task) => {
    const { rows, deps } = realServer()
    const run = violatingRun(task, mode)
    const p = payloadOf(run)
    expect(p.safetyViolationCount).toBeGreaterThan(0)
    await repo.freezeRecord(p)
    expect(await processOutbox(repo, deps)).toEqual([{ recordId: p.recordId, outcome: 'acknowledged', code: null }])
    const stored = JSON.parse(rows[0]!.payloadJson) as RecordPayload
    expect(stored.safetyViolationTypes).toEqual(underscored(run.safetyViolationTypes))
    expect(stored.safetyViolationCount).toBe(run.safetyViolationCount)
    expect(rows[0]!.payloadHash).toBe(await payloadHash(JSON.parse(JSON.stringify(p))))
  })

  test('새 기록은 처음부터 계약에 맞는 이름으로 저장되고, 엔진 안의 이름은 그대로다', () => {
    const run = violatingRun(listTasks()[0]!, 'guided')
    expect(Object.keys(payloadOf(run).safetyViolationTypes).sort()).toEqual(ALL_KINDS.map((k) => k.replace('-', '_')))
    expect(Object.keys(run.safetyViolationTypes).sort()).toEqual(ALL_KINDS)
  })
})

describe('붙임표 이름으로 저장된 옛 기록 되살리기', () => {
  test('서버는 저장된 모양 그대로면 거절한다(버그의 원인)', async () => {
    const { rows, post } = realServer()
    expect(await post(buildRequestBody(legacyPayload()))).toMatchObject({ ok: false, code: 'INVALID_PAYLOAD' })
    expect(rows).toHaveLength(0)
  })

  test('거절된 옛 기록이 교사의 보통 전송 한 번으로 접수되고, 저장된 원본은 그대로다', async () => {
    const { rows, deps } = realServer()
    const before = await rejectWith(legacyPayload())
    expect(deviceAction(before)).toMatch(/대기 기록 지금 전송/)
    expect(await processOutbox(repo, deps)).toEqual([{ recordId: before.recordId, outcome: 'acknowledged', code: null }])
    const after = (await repo.loadRecord(before.recordId))!
    expect(after.payload).toStrictEqual(before.payload)
    expect(after.payload.safetyViolationTypes).toHaveProperty('s-ppe')
    expect(after.envelope).toMatchObject({ uploadStatus: 'acknowledged', lastErrorCode: null, uploadAttemptCount: 2, payloadHash: rows[0]!.payloadHash })
    expect((JSON.parse(rows[0]!.payloadJson) as RecordPayload).safetyViolationTypes).toEqual(underscored(before.payload.safetyViolationTypes))
  })

  test('아직 보내지 않은 옛 기록(대기)도 접수된다', async () => {
    const { deps } = realServer()
    await repo.freezeRecord(legacyPayload())
    expect((await processOutbox(repo, deps))[0]).toMatchObject({ outcome: 'acknowledged' })
  })

  test('사건에 빈 칸(undefined)까지 있는 더 옛 기록도 접수된다', async () => {
    const { deps } = realServer()
    const p = legacyPayload()
    await rejectWith({ ...p, stepEvents: p.stepEvents.map((e) => ('reasonCode' in e ? e : { ...e, reasonCode: undefined })) })
    expect((await processOutbox(repo, deps))[0]).toMatchObject({ outcome: 'acknowledged' })
  })

  test('자동 전송으로는 가지 않는다(수업용 세션이어도). 교사 전송으로는 간다', async () => {
    const { rows, deps } = realServer()
    const p = legacyPayload({ sessionCode: 'CLS-L12', studentCode: '3105' })
    await rejectWith(p)
    expect(await processOutbox(repo, deps, { auto: true, onlineSignal: true })).toEqual([{ recordId: p.recordId, outcome: 'skipped', code: 'INVALID_PAYLOAD' }])
    expect(rows).toHaveLength(0)
    expect((await repo.loadRecord(p.recordId))!.envelope.uploadStatus).toBe('rejected')
    expect((await processOutbox(repo, deps))[0]).toMatchObject({ outcome: 'acknowledged' })
    expect(rows).toHaveLength(1)
  })
})

describe('다른 까닭의 거절은 되살리지 않는다', () => {
  const legacy = legacyPayload()
  const good = payloadOf(violatingRun(listTasks()[0]!, 'unguided'))
  const noViolation = { ...good, safetyViolationTypes: {}, safetyViolationCount: 0 }
  test.each<[string, RecordPayload, string]>([
    ['위반 이름이 모두 맞는 기록의 INVALID_PAYLOAD', good, 'INVALID_PAYLOAD'],
    ['위반이 없는 기록의 INVALID_PAYLOAD', noViolation, 'INVALID_PAYLOAD'],
    ['붙임표를 바꿔도 여전히 계약에 어긋나는 이름', { ...good, safetyViolationTypes: { 's-ppe': 1, '9 bad': 1 } }, 'INVALID_PAYLOAD'],
    ['붙임표 이름이지만 해시할 수 없는 값(NaN)도 있는 기록', { ...legacy, durationSeconds: Number.NaN }, 'INVALID_PAYLOAD'],
    ['붙임표 이름이지만 세션 불허로 거절된 기록', legacy, 'SESSION_NOT_ALLOWED'],
    ['붙임표 이름이지만 지금 크기 한도도 넘는 기록', { ...legacy, clientAppVersion: 'x'.repeat(66_000) }, 'PAYLOAD_TOO_LARGE'],
  ])('%s', async (_name, p, code) => {
    const { rows, deps } = realServer()
    const rec = await rejectWith(p, code)
    expect(resendableRejected(rec)).toBe(false)
    expect((await processOutbox(repo, deps, { force: true }))[0]).toEqual({ recordId: p.recordId, outcome: 'skipped', code })
    expect(rows).toHaveLength(0)
  })

  test('충돌 기록은 붙임표 이름이 있어도 되살리지 않는다', async () => {
    await repo.freezeRecord(legacy)
    await repo.updateEnvelope(legacy.recordId, { uploadStatus: 'conflict', lastErrorCode: 'INVALID_PAYLOAD' })
    expect(resendableRejected((await repo.loadRecord(legacy.recordId))!)).toBe(false)
  })
})

describe('이름이 바뀌어 접수된 옛 기록의 대조와 내보내기', () => {
  const sent = async () => {
    const { rows, deps } = realServer()
    const p = legacyPayload()
    await rejectWith(p)
    await processOutbox(repo, deps)
    return { row: rows[0]!, rec: (await repo.loadRecord(p.recordId))! }
  }
  const summaryCell = (csv: string, column: string) => {
    const [h, r] = csv.replace('\ufeff', '').split('\r\n')
    return r!.split(',')[h!.split(',').indexOf(column)]
  }
  const bundleOf = (rec: { payload: RecordPayload; envelope: Parameters<typeof deviceRows>[0][number]['envelope'] }) => buildResearchBundle({ source: 'device', scope: 'DEMO-ONLY', generatedAtIso: NOW.toISOString(), rows: deviceRows([rec]) })
  const text = (b: Awaited<ReturnType<typeof bundleOf>>, name: string) => b.files.find((f) => f.name === name)!.text

  test('접수 대조표가 "서버 내용과 다름"으로 잘못 알리지 않는다', async () => {
    const { row, rec } = await sent()
    const input = { sessionCode: 'DEMO-ONLY', drafts: [], receipts: [receiptOf(row)] }
    expect((await reconcileSession({ ...input, records: [rec] })).rows[0]!.verdict).toBe('matched')
    const unsure = { ...rec, envelope: { ...rec.envelope, uploadStatus: 'confirmationPending' as const, receiptId: null } }
    expect((await reconcileSession({ ...input, records: [unsure] })).rows[0]!.verdict).toBe('serverHasSame')
    const changed = { ...rec, payload: { ...rec.payload, hintCount: rec.payload.hintCount + 1 } }
    expect((await reconcileSession({ ...input, records: [changed] })).rows[0]!.verdict).toBe('mismatch')
  })

  test('요약 CSV: 옛 기록·새 기록·서버 기록의 위반 이름이 같다', async () => {
    const { row, rec } = await sent()
    const fresh = payloadOf(violatingRun(listTasks()[0]!, 'unguided'))
    const old = summaryCell(toSummaryCsv([rec]), 'safetyViolationTypes')
    expect(old).toContain('s_ppe:1')
    expect(old).not.toContain('s-')
    const sorted = (c: string | undefined) => c!.split('|').sort()
    expect(sorted(summaryCell(toSummaryCsv([{ payload: fresh, envelope: rec.envelope }]), 'safetyViolationTypes'))).toEqual(sorted(old))
    expect(sorted(summaryCell(serverRecordsToSummaryCsv([{ ...receiptOf(row), payload_json: row.payloadJson }]), 'safetyViolationTypes'))).toEqual(sorted(old))
  })

  test('연구용 묶음: 옛 기록이 해시 불일치로 빠지지 않고, 원본 줄은 저장된 그대로, 표의 이름만 맞춘다', async () => {
    const { row, rec } = await sent()
    const b = await bundleOf(rec)
    expect(b.counts).toMatchObject({ received: 1, usable: 1, problem: 0, hashChecked: 1 })
    expect(summaryCell(text(b, 'summary.csv'), 'safetyViolationTypes')).toContain('s_ppe:1')
    const raw = JSON.parse(text(b, 'records.jsonl').trim())
    expect(raw.payloadJson).toBe(JSON.stringify(rec.payload))
    expect(raw.payloadHash).toBe(row.payloadHash)
  })

  test('연구용 묶음: 내용이 정말 다르면 옛 기록도 해시 불일치로 분리한다', async () => {
    const { rec } = await sent()
    const b = await bundleOf({ ...rec, payload: { ...rec.payload, hintCount: rec.payload.hintCount + 1 } })
    expect(b.counts).toMatchObject({ usable: 0, problem: 1 })
    expect(text(b, 'problems.csv')).toContain('HASH_MISMATCH')
  })

  test('연구용 묶음 설명서가 이름이 바뀐 것과 원본·해시의 관계를 알린다', async () => {
    const readme = text(await bundleOf((await sent()).rec), 'README.txt')
    expect(readme).toContain('safetyViolationTypes: 안전 위반 종류:횟수. s_ppe')
    expect(readme).toContain('0.4.10-demo')
    expect(readme).toContain('SAFETY_s-ppe')
  })
})
