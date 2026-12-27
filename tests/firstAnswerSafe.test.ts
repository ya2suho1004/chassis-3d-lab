// 처음 답 지키기(2026-12-26 3자 검토 나-4·나-5·나-6, 결정 D61)
//  나-4: 두 창에서 같은 수행을 열어도 저장된 처음 답이 바뀌지 않고, 끝난 수행의 초안이 되살아나지 않는다.
//  나-5: 답은 이 기기에 저장된 뒤에만 받아들이고, 그 전에는 맞았는지 보이지 않는다.
//  나-6: 저장 실패 때 내려받는 기록 파일을 열어도 정답이 보이지 않고, 원본으로 똑같이 되돌아온다.
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
vi.mock('react', async (orig) => (await import('./helpers/hookDriver')).withDriver(await orig<typeof import('react')>()))
import { answerNotSavedNote } from '../src/app/actionNotes'
import { packRecord } from '../src/app/recordFile'
import { buildRecordPayload, type RecordPayload, type SessionContext } from '../src/domain/record'
import { serializeRun, type DifficultyMode, type TaskRun } from '../src/domain/taskEngine'
import { openMemoryRepository } from '../src/records/memoryRepository'
import { DB_NAME, openRepository, type Draft, type Repository, type SaveResult } from '../src/records/repository'
import { FeedbackBox } from '../src/screens/FeedbackBox'
import { NumberField } from '../src/screens/RecordFields'
import { SAVE_WAIT_MS } from '../src/app/saveRecovery'
import { TaskScreen, type Shown } from '../src/screens/TaskScreen'
import { openRecordFile } from '../scripts/open-record-file.mjs'
import { createDemoSession } from '../src/app/session'
import { answer, brake, brakeToEnter, brakeToOff, turnToSteer } from './helpers/recordRuns'
import { button, findAll, mount } from './helpers/hookDriver'

const session: SessionContext = createDemoSession({ studentCode: '2211', sessionCode: 'CLS-L12', attemptRole: 'practice', usagePhase: 'preview', task: brake, difficultyMode: 'unguided' })
const draftOf = (run: TaskRun, savedAt = 't'): Draft => ({ recordId: session.recordId, session, snapshot: serializeRun(run), savedAt })
const firstOf = (d: Draft | null | undefined, item: string) => d?.snapshot.responses.items.find((i) => i.itemId === item)?.firstInput
const payloadOf = (run: TaskRun, status: 'completed' | 'aborted' = 'aborted') => buildRecordPayload(run, session, { completedAtIso: '2026-12-27T01:00:00.000Z', completionStatus: status })
const tick = () => new Promise((r) => setTimeout(r, 15))

describe('나-4: 두 창에서 같은 수행', () => {
  let a: Repository
  let b: Repository
  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    a = await openRepository()
    b = await openRepository()
  })
  afterEach(() => { vi.unstubAllGlobals() })

  test('나중에 연 창이 이어받으면 먼저 창의 저장을 거절하고, 저장된 처음 답은 그대로다', async () => {
    const start = brakeToEnter('unguided')
    await a.saveDraft(draftOf(start))
    await a.saveDraft(draftOf(answer(start, 'axleWeight', '601')))
    const got = await b.claimDraft(session.recordId)
    expect(got.status).toBe('claimed')
    expect(firstOf(got.status === 'claimed' ? got.draft : null, 'axleWeight')).toBe('601')
    expect(await a.saveDraft(draftOf(answer(start, 'axleWeight', '600')))).toMatchObject({ status: 'failed', errorCode: 'OPENED_ELSEWHERE' })
    expect(firstOf(await b.loadDraft(session.recordId), 'axleWeight')).toBe('601')
    expect((await b.saveDraft(draftOf(answer(start, 'axleWeight', '601')))).status).toBe('saved')
  })

  test('이어받지 않은 창은 저장하지 못한다', async () => {
    await a.saveDraft(draftOf(answer(brakeToEnter('unguided'), 'axleWeight', '601')))
    expect(await b.saveDraft(draftOf(answer(brakeToEnter('unguided'), 'axleWeight', '600')))).toMatchObject({ status: 'failed', errorCode: 'OPENED_ELSEWHERE' })
    expect(firstOf(await a.loadDraft(session.recordId), 'axleWeight')).toBe('601')
  })

  test('이어받을 때는 화면에 있던 초안이 아니라 저장된 가장 새 초안을 받는다', async () => {
    const start = brakeToEnter('unguided')
    await a.saveDraft(draftOf(start, 't1'))
    const seen = (await b.listDrafts())[0]
    await a.saveDraft(draftOf(answer(start, 'axleWeight', '601'), 't2'))
    const got = await b.claimDraft(session.recordId)
    expect(firstOf(seen, 'axleWeight')).toBeNull()
    expect(got).toMatchObject({ status: 'claimed', draft: { savedAt: 't2' } })
    expect(firstOf(got.status === 'claimed' ? got.draft : null, 'axleWeight')).toBe('601')
  })

  test('끝난 수행은 이어받지 못하고, 늦은 저장이 초안을 되살리지 못한다', async () => {
    const run = brakeToEnter('unguided')
    await a.saveDraft(draftOf(run))
    expect((await a.freezeRecord(payloadOf(run))).status).toBe('saved')
    expect(await b.claimDraft(session.recordId)).toEqual({ status: 'gone' })
    expect(await b.saveDraft(draftOf(run))).toMatchObject({ status: 'failed', errorCode: 'ALREADY_FROZEN' })
    expect(await a.saveDraft(draftOf(run))).toMatchObject({ status: 'failed', errorCode: 'ALREADY_FROZEN' })
    expect(await a.listDrafts()).toHaveLength(0)
    expect(await a.listRecords()).toHaveLength(1)
  })

  test('이어받은 창이 있으면 먼저 창은 끝내지 못한다. 이어받은 창은 끝낼 수 있다', async () => {
    const run = brakeToEnter('unguided')
    await a.saveDraft(draftOf(run))
    await b.claimDraft(session.recordId)
    expect(await a.freezeRecord(payloadOf(run))).toMatchObject({ status: 'failed', errorCode: 'OPENED_ELSEWHERE' })
    expect(await a.listRecords()).toHaveLength(0)
    expect(await a.listDrafts()).toHaveLength(1)
    expect((await b.freezeRecord(payloadOf(run))).status).toBe('saved')
  })

  test('어느 창의 것인지는 저장소 안에만 있고 읽은 초안에는 나오지 않는다', async () => {
    const d = draftOf(brakeToEnter('guided'))
    await a.saveDraft(d)
    expect(await a.loadDraft(session.recordId)).toEqual(d)
    expect(await b.listDrafts()).toEqual([d])
    expect(await b.claimDraft(session.recordId)).toEqual({ status: 'claimed', draft: d })
  })

  test('전 판에서 저장한 초안(창 표시 없음)도 이어받고 저장한다', async () => {
    const d = draftOf(brakeToEnter('guided'))
    const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open(DB_NAME); r.onsuccess = () => ok(r.result) })
    await new Promise<void>((ok) => { const tx = db.transaction('drafts', 'readwrite'); tx.objectStore('drafts').put(d); tx.oncomplete = () => ok() })
    expect(await a.claimDraft(session.recordId)).toEqual({ status: 'claimed', draft: d })
    expect((await a.saveDraft(d)).status).toBe('saved')
  })

  test('이어받기를 저장하지 못하면 오류 코드를 준다', async () => {
    await a.saveDraft(draftOf(brakeToEnter('guided')))
    const broken = await openRepository({ failWrites: true })
    expect(await broken.claimDraft(session.recordId)).toMatchObject({ status: 'failed', errorCode: 'SIMULATED_WRITE_FAILURE' })
  })

  test('기록 없이 하기의 메모리 저장소도 같은 규칙', async () => {
    const m = openMemoryRepository()
    const run = brakeToEnter('guided')
    expect(await m.claimDraft(session.recordId)).toEqual({ status: 'gone' })
    await m.saveDraft(draftOf(run))
    expect(await m.claimDraft(session.recordId)).toEqual({ status: 'claimed', draft: draftOf(run) })
    await m.freezeRecord(payloadOf(run))
    expect(await m.saveDraft(draftOf(run))).toMatchObject({ status: 'failed', errorCode: 'ALREADY_FROZEN' })
    expect(await m.listDrafts()).toHaveLength(0)
  })
})

/** 과제 화면을 붙인다. save: 저장할 때마다 부르는 함수(초안을 받아 결과를 준다) */
function open(run: TaskRun, save: (d: Draft) => Promise<SaveResult>, extra: Partial<Parameters<typeof TaskScreen>[0]> = {}) {
  let latest = run
  const taken: string[] = []
  const finished: unknown[] = []
  const ui = mount(TaskScreen, {
    repo: { saveDraft: save } as unknown as Repository, session, initialRun: run, embedded: true,
    onRunChange: (r: TaskRun) => { latest = r }, onTakenOver: (why: string) => { taken.push(why) }, onFinish: (...a: unknown[]) => { finished.push(a) }, ...extra,
  })
  const io = () => findAll(ui.tree(), (e) => e.type === NumberField)[0]!.props.io
  return {
    taken, finished,
    put: (item: string, v: string) => { io().change(item, v); io().submit(item) },
    press: (label: string) => { button(ui.tree(), label).props.onClick() },
    mark: (item: string) => io().mark(item) as { text: string; cls: string } | string,
    shown: (): Shown | null => (findAll(ui.tree(), (e) => e.type === FeedbackBox)[0]?.props.shown as Shown | undefined) ?? null,
    run: () => { ui.tree(); return latest },
  }
}
const itemOf = (r: TaskRun, id: string) => r.responses.items.find((i) => i.itemId === id)!
/** 안내 없음에서 좌 조향각 하나만 남기고 처음 답을 모두 적은 수행 */
const oneLeft = (): TaskRun => {
  const r = turnToSteer('unguided')
  return { ...r, responses: { ...r.responses, items: r.responses.items.map((i) => (i.itemId === 'leftAngle' ? i : i.kind === 'judgment' ? { ...i, firstAnswer: 'pass', finalAnswer: 'pass', firstCorrect: true, finalCorrect: true } : { ...i, firstInput: '1', finalInput: '1', firstCorrect: false, finalCorrect: false })) } } as TaskRun
}
const CASES: Array<[DifficultyMode, () => TaskRun, string, string]> = [['guided', () => brakeToEnter('guided'), 'axleWeight', '1'], ['unguided', oneLeft, 'leftAngle', '1']]
const FAILED: SaveResult = { status: 'failed', errorCode: 'QuotaExceededError' }

describe('나-5: 답은 저장된 뒤에만 받는다', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {}, querySelector: () => null, getElementById: () => null, visibilityState: 'visible' })
    vi.stubGlobal('requestAnimationFrame', () => 0)
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

  test.each(CASES)('%s: 저장하지 못하면 답을 받지 않고 맞았는지도 보이지 않는다. 다시 누르면 받는다', async (_m, make, item, wrong) => {
    let ok = false
    const s = open(make(), async () => (ok ? { status: 'saved' } : FAILED))
    s.put(item, wrong)
    await tick()
    expect(s.shown()).toEqual(answerNotSavedNote(item === 'axleWeight' ? '축중' : '좌측 바퀴 조향각', item))
    expect(JSON.stringify(s.mark(item))).not.toMatch(/✓|✗/)
    expect(itemOf(s.run(), item)).toMatchObject({ firstInput: null, finalInput: null, firstCorrect: null })
    expect(s.run().errorCount).toBe(make().errorCount)
    ok = true
    s.put(item, wrong)
    await tick()
    expect(s.shown()?.title).toMatch(/다시 확인하세요$/)
    expect(itemOf(s.run(), item)).toMatchObject({ firstInput: wrong, firstCorrect: false })
  })

  test.each(CASES)('%s: 정오가 보이는 때에는 그 처음 답이 이미 저장돼 있다', async (_m, make, item, wrong) => {
    const saved: Draft[] = []
    let release = () => {}
    const s = open(make(), (d) => new Promise((r) => { release = () => { saved.push(d); r({ status: 'saved' }) } }))
    s.put(item, wrong)
    await tick()
    expect(s.shown()).toBeNull() // 저장이 끝나기 전
    expect(JSON.stringify(s.mark(item))).not.toMatch(/✓|✗/)
    release()
    await tick()
    expect(firstOf(saved[0], item)).toBe(wrong)
    expect(s.shown()?.title).toMatch(/다시 확인하세요$/)
  })

  test('저장하는 동안 입력을 또 눌러도 한 번만 받는다', async () => {
    const s = open(brakeToEnter('guided'), async () => { await tick(); return { status: 'saved' } })
    s.put('axleWeight', '1')
    s.put('axleWeight', '1')
    await tick(); await tick(); await tick()
    expect(s.run().events.filter((e) => e.type === 'answerSubmitted')).toHaveLength(1)
  })

  test('저장하는 동안 다른 조작이 있었으면 둘 다 남고, 둘이 함께 저장된 뒤에 정오를 보인다', async () => {
    const saved: Draft[] = []
    const gates: Array<() => void> = []
    const s = open(brakeToEnter('guided'), (d) => new Promise((r) => { gates.push(() => { saved.push(d); r({ status: 'saved' }) }) }))
    s.put('axleWeight', '1')
    s.press('힌트 요청')
    s.run()
    while (gates.length > 0) { gates.shift()!(); await tick(); if (s.shown()?.title.includes('다시 확인')) break }
    expect(s.shown()?.title).toMatch(/다시 확인하세요$/)
    expect(saved.some((d) => firstOf(d, 'axleWeight') === '1' && d.snapshot.hintCount === 1)).toBe(true)
    expect(s.run().hintCount).toBe(1)
    expect(itemOf(s.run(), 'axleWeight').firstInput).toBe('1')
  })

  test('저장이 끝나지 않으면 기다리다 못 했다고 알리고, 다시 누를 수 있다', async () => {
    vi.useFakeTimers()
    let hang = true
    const s = open(brakeToEnter('guided'), () => (hang ? new Promise<SaveResult>(() => {}) : Promise.resolve({ status: 'saved' })))
    s.put('axleWeight', '1')
    await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS - 100)
    expect(s.shown()).toBeNull()
    await vi.advanceTimersByTimeAsync(200)
    expect(s.shown()).toEqual(answerNotSavedNote('축중', 'axleWeight'))
    hang = false
    s.put('axleWeight', '1')
    await vi.advanceTimersByTimeAsync(10)
    expect(s.shown()?.title).toMatch(/다시 확인하세요$/)
  })

  test.each([['OPENED_ELSEWHERE', 'opened'], ['ALREADY_FROZEN', 'finished']])('%s로 거절되면 정오 대신 멈춤을 알린다', async (errorCode, why) => {
    const s = open(brakeToEnter('guided'), async () => ({ status: 'failed', errorCode }))
    s.put('axleWeight', '1')
    await tick()
    expect(s.taken[0]).toBe(why)
    expect(s.shown()).toBeNull()
    expect(itemOf(s.run(), 'axleWeight').firstInput).toBeNull()
  })

  test('답이 아닌 조작을 저장할 때 거절돼도 멈춤을 알린다', async () => {
    const s = open(brakeToEnter('guided'), async () => ({ status: 'failed', errorCode: 'OPENED_ELSEWHERE' }))
    s.press('힌트 요청'); s.run()
    await tick()
    expect(s.taken[0]).toBe('opened')
  })

  test('다른 창이 이어받은 뒤에는 끝내기가 결과 화면 대신 멈춤으로 간다', async () => {
    const freezeRecord = async () => ({ status: 'failed', errorCode: 'OPENED_ELSEWHERE' })
    const s = open(brakeToEnter('guided'), async () => ({ status: 'saved' }), { repo: { saveDraft: async () => ({ status: 'saved' }), freezeRecord } as unknown as Repository })
    vi.stubGlobal('window', { confirm: () => true })
    s.press('중단하고 끝내기')
    await tick()
    expect(s.taken).toEqual(['opened'])
    expect(s.finished).toHaveLength(0)
  })

  test('못 받은 답의 안내는 맞고 틀림을 말하지 않는다', () => {
    const n = answerNotSavedNote('축중', 'axleWeight')
    expect(`${n.title} ${n.plain}`).toMatch(/저장하지 못했어요/)
    expect(`${n.title} ${n.plain}`).toMatch(/‘입력’을 다시/)
    expect(`${n.title} ${n.plain}`).not.toMatch(/맞|틀|정답/)
    expect(n.focusItem).toBe('axleWeight')
  })
})

describe('나-6: 내려받는 기록 파일', () => {
  const full = (): RecordPayload => payloadOf(answer(brakeToOff('unguided'), 'deviation', '6.6'))
  test('열어도 정답·학생 답·맞고 틀림이 보이지 않는다', () => {
    const p = full()
    expect(JSON.stringify(p)).toMatch(/presentedValue.*240/) // 원본에는 들어 있다
    const text = packRecord(p)
    expect(text).not.toMatch(/presentedValue|computedReferenceValue|vehicleVerdict|firstInput|Correct|INCORRECT|"pass"|"fail"/)
    expect(text).not.toContain('240')
    expect(text).toMatch(/그대로 선생님께/)
  })
  test('되돌리면 원본과 똑같다(한글이 있어도)', () => {
    const p = { ...full(), sessionCode: '수업-가나' } as RecordPayload
    expect(JSON.stringify(openRecordFile(packRecord(p)))).toBe(JSON.stringify(p))
  })
  test('이 앱의 기록 파일이 아니거나 잘린 파일은 알린다', () => {
    expect(() => openRecordFile('{"a":1}')).toThrow(/기록 파일이 아닙니다/)
    const cut = JSON.parse(packRecord(full())) as { data: string }
    expect(() => openRecordFile(JSON.stringify({ ...cut, data: cut.data.slice(0, 200) }))).toThrow(/손상/)
  })
  test('전 판에서 내려받은 파일(묶지 않은 것)도 읽는다', () => {
    const p = full()
    expect(openRecordFile(JSON.stringify(p, null, 2))).toEqual(p)
  })
})

describe('화면 연결', () => {
  const src = (f: string) => fs.readFileSync(f, 'utf8')
  test('이어 하기는 이어받은 초안으로 시작하고, 과제 화면의 멈춤 알림이 App까지 간다', () => {
    const app = src('src/App.tsx')
    expect(app).toMatch(/claimDraft\(screen\.draft\.recordId\)/)
    expect(app).not.toMatch(/rehydrateRun\(screen\.draft\.snapshot\)/)
    expect(app).toMatch(/<TakenScreen/)
    expect(src('src/screens/LabScreen.tsx').match(/onTakenOver=\{onTakenOver\}/g)).toHaveLength(2)
  })
  test('결과 화면은 묶은 파일을 내려받는다', () => {
    const r = src('src/screens/ResultScreen.tsx')
    expect(r).toMatch(/packRecord\(frozenPayload\)/)
    expect(r).not.toMatch(/JSON\.stringify\(frozenPayload/)
  })
})
