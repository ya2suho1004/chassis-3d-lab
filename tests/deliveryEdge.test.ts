// 전송의 드문 경우와 서버의 앞뒤 맞춤(2026-12-26 3자 검토 나-7·나-8·나-9, 결정 D69)
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, test } from 'vitest'
import demo from '../docs/design/examples/submission.demo-request.json'
import { buildRequestBody } from '../src/delivery/submit'
import { createAutoSender, nextWakeDelay } from '../src/delivery/autoSend'
import { BACKOFF_MAX_MS } from '../src/delivery/submit'
import { payloadHash } from '../src/delivery/jcs'
import { processOutbox } from '../src/delivery/outbox'
import { openMemoryRepository } from '../src/records/memoryRepository'
import { openRepository, type Repository } from '../src/records/repository'
import type { DeliveryEnvelope } from '../src/records/types'
import { buildRecordPayload, type RecordPayload } from '../src/domain/record'
import { inspectPerformance } from '../src/domain/npcInspection'
import { createDemoSession } from '../src/app/session'
import type { TaskRun } from '../src/domain/taskEngine'
import { handleSubmit, parseConfig, type NewRow, type SubmitStore } from '../supabase/functions/_shared/submitCore'
import { answer, brakeToOff, brakeToPress, step, turnToReturn } from './helpers/recordRuns'

const base = demo.payload as unknown as RecordPayload
const NOW = new Date('2026-10-26T09:00:00Z')
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const classRec = (n: number): RecordPayload => ({ ...base, recordId: id(n), sessionCode: 'CLS-L12', classConditionCode: 'CLS', anonymousStudentCode: '2211' })
const ack = async (p: RecordPayload, receiptId = 'R-1') => new Response(JSON.stringify({ protocolVersion: '1', ok: true, recordId: p.recordId, receiptId, acceptedAt: '2026-10-26T09:00:01.000Z', payloadHash: await payloadHash(p), duplicate: false }), { status: 200 })
const timers = () => { const live = new Map<number, number>(); let n = 0; return { live, t: { set: (_f: () => void, ms: number) => { live.set(++n, ms); return n }, clear: (h: unknown) => { live.delete(h as number) }, now: () => NOW.getTime() } } }
const deps = (fetch: unknown) => ({ fetch: fetch as typeof globalThis.fetch, endpointUrl: 'https://x/submit', now: () => NOW })

let repo: Repository
beforeEach(async () => { indexedDB = new IDBFactory(); repo = await openRepository() })

describe('나-7: 첫 전송 결과를 저장하지 못해도 다시 보낼 차례를 잡는다', () => {
  test('처음 보낸 기록의 결과 저장이 실패하면 10분 뒤로 타이머를 건다', async () => {
    const p = classRec(1); await repo.freezeRecord(p)
    const flaky: Repository = { ...repo, updateEnvelope: async (rid, patch) => (patch.uploadStatus === 'uploading' ? repo.updateEnvelope(rid, patch) : { status: 'failed', errorCode: 'QUOTA' }) }
    const tm = timers(), sender = createAutoSender(flaky, () => deps(() => ack(p)), tm.t)
    expect((await sender.run())?.[0]?.outcome).toBe('saveFailed')
    expect([...tm.live.values()]).toEqual([BACKOFF_MAX_MS])
  })
  test('보내는 중 표시조차 저장하지 못한 때도 건다', async () => {
    const p = classRec(2); await repo.freezeRecord(p)
    const flaky: Repository = { ...repo, updateEnvelope: async () => ({ status: 'failed', errorCode: 'QUOTA' }) }
    const tm = timers(), sender = createAutoSender(flaky, () => deps(() => ack(p)), tm.t)
    expect((await sender.run())?.[0]?.outcome).toBe('saveFailed')
    expect([...tm.live.values()]).toEqual([BACKOFF_MAX_MS])
  })
  test('저장소를 읽지 못한 차례 뒤에도 건다', async () => {
    const broken: Repository = { ...repo, listOutbox: async () => { throw new Error('closed') } }
    const tm = timers(), sender = createAutoSender(broken, () => deps(() => ack(classRec(3))), tm.t)
    expect(await sender.run()).toBeNull()
    expect([...tm.live.values()]).toEqual([BACKOFF_MAX_MS])
  })
  test('보내는 중으로 남은 기록도 다음 차례에 센다(교사 전송 뒤 타이머를 다시 걸 때)', async () => {
    const p = classRec(4); await repo.freezeRecord(p); await repo.updateEnvelope(id(4), { uploadStatus: 'uploading' })
    expect(nextWakeDelay(await repo.listOutbox(), NOW.getTime())).toBe(BACKOFF_MAX_MS)
  })
})

describe('나-8: 두 창이 함께 보내도 접수됨이 되돌아가지 않는다', () => {
  const ACKED: Partial<DeliveryEnvelope> = { uploadStatus: 'acknowledged', receiptId: 'R-1', uploadedAt: '2026-10-26T09:00:01.000Z', payloadHash: 'a'.repeat(64), lastErrorCode: null, nextRetryAt: null }
  test.each([['기기 저장소', () => repo], ['기록 없이 하기의 메모리 저장소', () => openMemoryRepository()]] as const)('%s: 접수된 뒤에는 다른 상태로 바꾸지 못하고 접수번호가 남는다', async (_n, make) => {
    const r = make(); const p = classRec(5); await r.freezeRecord(p)
    expect((await r.updateEnvelope(id(5), ACKED)).status).toBe('saved')
    for (const late of [{ uploadStatus: 'uploading' }, { uploadStatus: 'confirmationPending', receiptId: null, uploadedAt: null, payloadHash: null, lastErrorCode: 'TIMEOUT' }, { uploadStatus: 'rejected', lastErrorCode: 'INVALID_PAYLOAD' }] as const) {
      expect(await r.updateEnvelope(id(5), late)).toEqual({ status: 'failed', errorCode: 'ALREADY_ACKNOWLEDGED' })
      expect((await r.loadRecord(id(5)))!.envelope).toMatchObject(ACKED)
    }
  })
  test('늦게 끝난 창이 시간 초과여도, 먼저 접수된 창의 결과가 남고 늦은 창도 접수됨으로 본다', async () => {
    const p = classRec(6); await repo.freezeRecord(p)
    // 다른 창 = 같은 DB를 연 다른 저장소. 이 창이 보내는 사이에 다른 창이 접수까지 마친다
    const other = await openRepository()
    const slow = async () => { await other.updateEnvelope(id(6), ACKED); throw new TypeError('Failed to fetch') }
    const res = await processOutbox(repo, deps(slow), { auto: true })
    expect(res).toEqual([{ recordId: id(6), outcome: 'acknowledged', code: null }])
    expect((await repo.loadRecord(id(6)))!.envelope).toMatchObject({ uploadStatus: 'acknowledged', receiptId: 'R-1' })
  })
  test('목록을 읽은 뒤 다른 창이 접수를 마쳤으면 보내지 않는다', async () => {
    const p = classRec(7); await repo.freezeRecord(p)
    const other = await openRepository(); let calls = 0
    const stale: Repository = { ...repo, listOutbox: async () => { const l = await repo.listOutbox(); await other.updateEnvelope(id(7), ACKED); return l } }
    const res = await processOutbox(stale, deps(async () => { calls++; return ack(p) }), { auto: true })
    expect(calls).toBe(0); expect(res).toEqual([{ recordId: id(7), outcome: 'acknowledged', code: null }])
  })
  test('먼저 끝난 창이 실패로 남겼어도 늦은 창의 접수는 저장된다', async () => {
    const p = classRec(8); await repo.freezeRecord(p); const other = await openRepository()
    const res = await processOutbox(repo, deps(async () => { await other.updateEnvelope(id(8), { uploadStatus: 'confirmationPending', lastErrorCode: 'TIMEOUT' }); return ack(p, 'R-8') }), { auto: true })
    expect(res[0]!.outcome).toBe('acknowledged'); expect((await repo.loadRecord(id(8)))!.envelope).toMatchObject({ uploadStatus: 'acknowledged', receiptId: 'R-8' })
  })
})

describe('나-9: 서버는 앞뒤가 안 맞는 완료 기록을 받지 않는다', () => {
  const server = () => {
    const rows: NewRow[] = []
    const store: SubmitStore = { async findByRecordId(r) { return rows.filter((x) => x.recordId === r) }, async insertIfAbsent(row) { rows.push(row); return 'inserted' }, async countRows() { return rows.length } }
    return { rows, post: (p: RecordPayload) => handleSubmit('text/plain;charset=UTF-8', buildRequestBody(p), { store, config: () => parseConfig('2027-12-31T00:00:00Z', '50'), now: () => Date.now() + 3_600_000, uuid: () => 'receipt-1' }) }
  }
  const brakeDone = (): TaskRun => {
    let r = brakeToOff(); for (const [k, v] of Object.entries({ deviation: '6.6', sum: '73.3', vehicleCondition: 'pass' })) r = answer(r, k, v)
    return step(r, 'calc')
  }
  const turnDone = (): TaskRun => step(answer(answer(turnToReturn('guided', '35', '30'), 'radius', '5.5'), 'vehicleCondition', 'pass'), 'record')
  const finish = (run: TaskRun): RecordPayload => {
    const r = inspectPerformance(run); expect(r.result, JSON.stringify(r.issues)).toBe('passed')
    const s = createDemoSession({ sessionCode: 'DEMO-ONLY', studentCode: 'D-02', attemptRole: 'practice', usagePhase: 'preview', vehicleEntryDirection: null, task: run.task, difficultyMode: run.difficultyMode })
    return buildRecordPayload(r.run, { ...s, startedAtIso: new Date(Date.now() - 600_000).toISOString() }, { completedAtIso: new Date().toISOString(), completionStatus: 'completed' })
  }
  const RUNS: Array<[string, () => RecordPayload]> = [['제동력', () => finish(brakeDone())], ['최소회전반경', () => finish(turnDone())]]
  test.each(RUNS)('%s: 앱이 만든 완료 기록은 그대로 접수된다', async (_n, make) => { expect(await server().post(make())).toMatchObject({ ok: true }) })
  test.each(RUNS)('%s: 마지막 검사가 불합격인데 완료라고 하면 거절한다', async (_n, make) => {
    const p = make(), s = server()
    const bad = { ...p, stepEvents: p.stepEvents.map((e) => (e.type === 'npcInspected' ? { ...e, reasonCode: 'NEEDS_CORRECTION' } : e)) } as RecordPayload
    expect(await s.post(bad)).toMatchObject({ ok: false, code: 'INVALID_PAYLOAD' }); expect(s.rows).toHaveLength(0)
  })
  test.each(RUNS)('%s: 끝내지 않은 단계가 있는데 완료라고 하면 거절한다', async (_n, make) => {
    const p = make(), last = [...p.stepEvents].reverse().find((e) => e.type === 'stepCompleted')!
    const bad = { ...p, stepEvents: p.stepEvents.filter((e) => e !== last).map((e, i) => ({ ...e, sequence: i + 1 })) } as RecordPayload
    expect(await server().post(bad)).toMatchObject({ ok: false, code: 'INVALID_PAYLOAD' })
  })
  test.each(RUNS)('%s: 마지막 답이 틀렸는데 완료라고 하면 거절한다', async (_n, make) => {
    const p = make()
    const bad = { ...p, calculationAnswers: p.calculationAnswers.map((a, i) => (i === 0 ? { ...a, finalInput: '1', finalCorrect: false } : a)) } as RecordPayload
    expect(await server().post(bad)).toMatchObject({ ok: false, code: 'INVALID_PAYLOAD' })
  })
  test('중단 기록은 단계가 남고 검사가 없어도 전처럼 접수된다', async () => {
    const run = brakeToPress()
    const s = createDemoSession({ sessionCode: 'DEMO-ONLY', studentCode: 'D-02', attemptRole: 'practice', usagePhase: 'preview', vehicleEntryDirection: null, task: run.task, difficultyMode: run.difficultyMode })
    expect(await server().post(buildRecordPayload(run, { ...s, startedAtIso: new Date(Date.now() - 600_000).toISOString() }, { completedAtIso: new Date().toISOString(), completionStatus: 'aborted' }))).toMatchObject({ ok: true })
  })
})
