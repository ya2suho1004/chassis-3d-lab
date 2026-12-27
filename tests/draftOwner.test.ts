// 끝내지 않은 수행은 학번(가상 코드)을 다시 넣은 사람만 이어 한다(3자 검토 2026-12-26 가-6, MOON 결정).
// 앱을 열면 늘 시작 화면이고, 끝내지 않은 초안은 지우지 않는다. 화면 함수는 브라우저 없이 눌러 본다(helpers/hookDriver).
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import fs from 'node:fs'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
vi.mock('react', async (orig) => (await import('./helpers/hookDriver')).withDriver(await orig<typeof import('react')>()))
import { App } from '../src/App'
import { findDraftForCode, pointerDraftSession, unfinishedLine } from '../src/app/saveRecovery'
import { createDemoSession, listTasks } from '../src/app/session'
import { caseKey, PRESET_KEY } from '../src/app/teacherPreset'
import { buildRecordPayload } from '../src/domain/record'
import { createTaskRun, rehydrateRun, requestHint, serializeRun } from '../src/domain/taskEngine'
import { openRepository, type Draft, type Repository } from '../src/records/repository'
import { AvatarScreen } from '../src/screens/AvatarScreen'
import { IntroScreen } from '../src/screens/IntroScreen'
import { LabScreen } from '../src/screens/LabScreen'
import { ResumeScreen } from '../src/screens/ResumeScreen'
import { StartScreen } from '../src/screens/StartScreen'
import { TakenScreen } from '../src/screens/TakenScreen'
import { button, findAll, mount, settle, textOf, type El } from './helpers/hookDriver'

const tasks = listTasks()
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const LINE = '끝내지 않은 수행이 있어요. 하던 사람은 학번을 넣으면 이어서 할 수 있어요.'
const LINE_VIRTUAL = '끝내지 않은 수행이 있어요. 하던 사람은 가상 코드를 넣으면 이어서 할 수 있어요.'

let store: Map<string, string>
beforeEach(() => {
  indexedDB = new IDBFactory()
  store = new Map()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) })
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {}, location: { search: '', href: 'http://localhost/' } })
  vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {}, hidden: false, visibilityState: 'visible' })
  // 인터넷으로 나가지 않는다(모델 미리 받기·전송)
  vi.stubGlobal('fetch', () => Promise.reject(new Error('시험에서는 네트워크를 쓰지 않음')))
})
afterEach(() => { vi.unstubAllGlobals() })
const setToday = (sessionCode: string) => store.set(PRESET_KEY, JSON.stringify({ sessionCode, caseId: caseKey(tasks[0]!), usagePhase: 'preview', difficultyMode: 'guided', vehicleEntryDirection: null }))

const draftOf = (code: string, sessionCode = 'DEMO-ONLY', savedAt = '2026-12-26T01:00:00.000Z', task = tasks[2]!): Draft => {
  const session = createDemoSession({ studentCode: code, sessionCode, attemptRole: 'practice', usagePhase: 'preview', task, difficultyMode: 'guided' })
  return { recordId: session.recordId, session, snapshot: serializeRun(createTaskRun(task, { difficultyMode: 'guided' })), savedAt }
}
/** 초안을 저장하고 현재 포인터로 삼는다(앞 학생이 하다 만 기기) */
async function leave(repo: Repository, d: Draft, pointer = true): Promise<Draft> {
  expect((await repo.saveDraft(d)).status).toBe('saved')
  if (pointer) repo.setCurrentRecordId(d.recordId)
  return d
}

/** 앱을 연다. 인트로가 나오면 넘긴다 */
async function openApp() {
  const app = mount(App, {})
  app.tree()
  await settle()
  const now = () => app.tree() as El
  if (now().type === IntroScreen) now().props.onDone()
  await settle()
  return now
}
/** 앱이 보이는 시작 화면을 붙이고 코드를 넣어 시작한다 */
async function enter(start: El, code: string, label = '과제 받으러 가기') {
  expect(start.type).toBe(StartScreen)
  const ui = mount(StartScreen, start.props as Parameters<typeof StartScreen>[0])
  ui.tree()
  await settle()
  findAll(ui.tree(), (e) => e.type === 'input')[0]!.props.onChange({ target: { value: code } })
  button(ui.tree(), label).props.onClick()
  await settle()
}
const startText = async (start: El) => {
  const ui = mount(StartScreen, start.props as Parameters<typeof StartScreen>[0])
  ui.tree()
  await settle()
  return text(renderToStaticMarkup(ui.tree() as ReactElement))
}
const resumeButton = (el: El, label: string) => button(ResumeScreen(el.props as Parameters<typeof ResumeScreen>[0]), label).props.onClick

describe('앱을 열 때', () => {
  test('초안이 있어도 시작 화면이고, 앞 학생의 학번·과제·진행 상황이 보이지 않는다', async () => {
    const repo = await openRepository()
    await leave(repo, draftOf('2734'))
    const now = await openApp()
    expect(now().type).toBe(StartScreen)
    const t = await startText(now())
    expect(t).toContain(LINE)
    expect(t).not.toContain('2734')
    expect(t).not.toContain(tasks[2]!.title)
    expect(t).not.toMatch(/완료한 단계|마지막 저장/)
    expect(await repo.listDrafts()).toHaveLength(1)
  })
  test('초안이 없으면 줄이 없다', async () => {
    const now = await openApp()
    expect(await startText(now())).not.toMatch(/끝내지 않은/)
  })
  test('가상 코드로 하던 수행은 가상 코드로 들어가는 날에만 알린다', async () => {
    const repo = await openRepository()
    await leave(repo, draftOf('D-07', 'REH-L12'))
    expect(await startText((await openApp())())).not.toMatch(/끝내지 않은/)
    setToday('REH-L12')
    const t = await startText((await openApp())())
    expect(t).toContain(LINE_VIRTUAL)
    expect(t).not.toMatch(/D-07|학번/)
  })
})

describe('학번을 넣고 시작할 때', () => {
  test('다른 학번이면 새로 시작하고 앞 초안과 포인터는 그대로 남는다', async () => {
    const repo = await openRepository()
    const d = await leave(repo, draftOf('2734'))
    const now = await openApp()
    await enter(now(), '2211')
    expect(now().type).toBe(AvatarScreen)
    expect(await repo.loadDraft(d.recordId)).toEqual(d)
    expect(repo.getCurrentRecordId()).toBe(d.recordId)
  })
  test('같은 학번이면 이어서 하기 → 같은 수행 번호로 이어 간다', async () => {
    const repo = await openRepository()
    const d = await leave(repo, draftOf('2734'))
    const now = await openApp()
    await enter(now(), '2734')
    expect(now().type).toBe(ResumeScreen)
    expect(now().props.draft.recordId).toBe(d.recordId)
    resumeButton(now(), '이어서 하기')()
    await settle()
    expect(now().type).toBe(LabScreen)
    expect(now().props.session.recordId).toBe(d.recordId)
  })
  test('두 창(3자 검토 나-4): 나중 창이 이어 하면 먼저 창은 저장할 때 멈추고, 멈춤 화면에서 시작 화면으로 간다', async () => {
    const repo = await openRepository()
    const d = await leave(repo, draftOf('2734'))
    const [first, second] = [await openApp(), await openApp()]
    for (const now of [first, second]) {
      await enter(now(), '2734')
      resumeButton(now(), '이어서 하기')()
      await settle()
      expect(now().type).toBe(LabScreen)
    }
    // 먼저 창의 과제 화면이 저장하면 거절되고, LabScreen이 받은 알림이 App을 멈춤 화면으로 바꾼다
    expect(await first().props.repo.saveDraft(d)).toMatchObject({ status: 'failed', errorCode: 'OPENED_ELSEWHERE' })
    expect((await second().props.repo.saveDraft(d)).status).toBe('saved')
    first().props.onTakenOver('opened')
    expect(first().type).toBe(TakenScreen)
    expect(text(renderToStaticMarkup(first()))).toMatch(/나중에 연 창으로 가서 계속하세요/)
    expect(text(renderToStaticMarkup(first()))).not.toContain('2734')
    first().props.onStart()
    expect(first().type).toBe(StartScreen)
    expect(repo.getCurrentRecordId()).toBe(d.recordId)
  })
  test('이어 하기 화면을 띄워 둔 사이 다른 창에서 더 했으면 그만큼 나아간 수행으로 이어 간다', async () => {
    const repo = await openRepository()
    const d = await leave(repo, draftOf('2734'))
    const now = await openApp()
    await enter(now(), '2734')
    const more = requestHint(rehydrateRun(d.snapshot), 'a1').run
    expect((await repo.saveDraft({ ...d, snapshot: serializeRun(more) })).status).toBe('saved')
    resumeButton(now(), '이어서 하기')()
    await settle()
    expect(now().type).toBe(LabScreen)
    expect(now().props.run.hintCount).toBe(1)
  })
  test('이어 하기 화면을 띄워 둔 사이 다른 창에서 끝냈으면 이어 하지 않고 까닭을 알린다', async () => {
    const repo = await openRepository()
    const d = await leave(repo, draftOf('2734'))
    const now = await openApp()
    await enter(now(), '2734')
    const run = rehydrateRun(d.snapshot)
    expect((await repo.freezeRecord(buildRecordPayload(run, d.session, { completedAtIso: '2026-12-26T02:00:00.000Z', completionStatus: 'aborted' }))).status).toBe('saved')
    resumeButton(now(), '이어서 하기')()
    await settle()
    expect(now().type).toBe(ResumeScreen)
    expect(now().props.notice).toMatch(/이미 끝냈어요/)
    expect(text(renderToStaticMarkup(now()))).toContain('이미 끝냈어요')
    expect(await repo.listDrafts()).toHaveLength(0)
  })
  test('새 수행 시작 뒤에도 하던 초안이 남고, 같은 학번으로 다시 찾는다', async () => {
    const repo = await openRepository()
    const d = await leave(repo, draftOf('2734'))
    const now = await openApp()
    await enter(now(), '2734')
    await resumeButton(now(), '새 수행 시작 (하던 수행은 그대로 둬요)')()
    expect(now().type).toBe(AvatarScreen)
    expect(await repo.loadDraft(d.recordId)).toEqual(d)
    const again = await openApp()
    await enter(again(), '2734')
    expect(again().props.draft.recordId).toBe(d.recordId)
  })
  test('학번 다시 넣기는 시작 화면으로 돌아가고 초안·포인터를 건드리지 않는다', async () => {
    const repo = await openRepository()
    const d = await leave(repo, draftOf('2734'))
    const now = await openApp()
    await enter(now(), '2734')
    resumeButton(now(), '학번 다시 넣기')()
    expect(now().type).toBe(StartScreen)
    expect(await repo.loadDraft(d.recordId)).toEqual(d)
    expect(repo.getCurrentRecordId()).toBe(d.recordId)
  })
  test('새 학생이 과제를 받아 포인터가 바뀌어도, 앞 학생이 같은 학번을 넣으면 다시 찾는다', async () => {
    const repo = await openRepository()
    const d = await leave(repo, draftOf('2734'))
    const now = await openApp()
    await enter(now(), '2211')
    now().props.onDone({ ...now().props.initial })
    expect(await now().props.onReceiveTask()).toBeNull()
    expect(repo.getCurrentRecordId()).not.toBe(d.recordId)
    expect(await repo.listDrafts()).toHaveLength(2)
    const later = await openApp()
    await enter(later(), '2734')
    expect(later().type).toBe(ResumeScreen)
    expect(later().props.draft.recordId).toBe(d.recordId)
  })
  test('기록 없이 하기는 초안을 찾지 않고 초안·포인터를 건드리지 않는다', async () => {
    const repo = await openRepository()
    const d = await leave(repo, draftOf('2734'))
    const now = await openApp()
    await enter(now(), '2734', '기록 없이 하기')
    expect(now().type).toBe(AvatarScreen)
    now().props.onDone({ ...now().props.initial })
    expect(await now().props.onReceiveTask()).toBeNull()
    expect(await repo.listDrafts()).toEqual([d])
    expect(repo.getCurrentRecordId()).toBe(d.recordId)
  })
})

describe('초안 찾기 규칙', () => {
  test('포인터 초안은 세션이 달라도 같은 학번이면 찾고, 포인터가 아닌 다른 세션 초안은 찾지 않는다', async () => {
    const repo = await openRepository()
    const d = await leave(repo, draftOf('2734', 'CLS-L12'))
    let now = await openApp()
    await enter(now(), '2734')
    expect(now().type).toBe(ResumeScreen)
    expect(now().props.draft.recordId).toBe(d.recordId)
    repo.clearCurrent()
    now = await openApp()
    expect(await startText(now())).not.toMatch(/끝내지 않은/)
    await enter(now(), '2734')
    expect(now().type).toBe(AvatarScreen)
  })
  test('후보 가운데 가장 최근 것, 코드가 다르면 포인터 초안이어도 고르지 않는다', () => {
    const old = draftOf('2734', 'CLS-L12', '2026-12-26T01:00:00.000Z')
    const recent = draftOf('2734', 'DEMO-ONLY', '2026-12-26T02:00:00.000Z')
    expect(findDraftForCode([old, recent], '2734', 'DEMO-ONLY', old.recordId)).toBe(recent)
    const newer = { ...old, savedAt: '2026-12-26T03:00:00.000Z' }
    expect(findDraftForCode([newer, recent], '2734', 'DEMO-ONLY', old.recordId)).toBe(newer)
    expect(findDraftForCode([newer, recent], '2734', 'DEMO-ONLY', null)).toBe(recent)
    expect(findDraftForCode([newer, recent], '2211', 'DEMO-ONLY', old.recordId)).toBeNull()
  })
  test('시작 화면은 앞 수행의 세션만 읽는다(누구 것인지 화면이 갖지 않는다). 읽지 못하면 줄을 보이지 않는다', async () => {
    const repo = await openRepository()
    expect(await pointerDraftSession(repo)).toBeNull()
    await leave(repo, draftOf('2734'))
    expect(await pointerDraftSession(repo)).toBe('DEMO-ONLY')
    expect(await pointerDraftSession({ ...repo, loadDraft: async () => { throw new Error('x') } })).toBeNull()
  })
  test('한 줄 안내', () => {
    expect(unfinishedLine('DEMO-ONLY', 'CLS-L12')).toBe(LINE)
    expect(unfinishedLine('REH-L12', 'REH-L5')).toBe(LINE_VIRTUAL)
    expect(unfinishedLine('REH-L12', 'DEMO-ONLY')).toBeNull()
    expect(unfinishedLine(null, 'DEMO-ONLY')).toBeNull()
  })
})

describe('이어서 하기 화면과 원본', () => {
  const render = (d: Draft) => createElement(ResumeScreen, { draft: d, onResume: () => {}, onStartFresh: () => {}, onReenter: () => {} })
  test('버튼 셋과 안내(학번 · 가상 코드)', () => {
    const labels = (d: Draft) => findAll(ResumeScreen(render(d).props as Parameters<typeof ResumeScreen>[0]), (e) => e.type === 'button').map(textOf)
    expect(labels(draftOf('2734'))).toEqual(['이어서 하기', '새 수행 시작 (하던 수행은 그대로 둬요)', '학번 다시 넣기'])
    expect(labels(draftOf('D-07', 'REH-L12'))).toEqual(['이어서 하기', '새 수행 시작 (하던 수행은 그대로 둬요)', '가상 코드 다시 넣기'])
    expect(text(renderToStaticMarkup(render(draftOf('2734'))))).toContain('내 수행이 아니면 ‘학번 다시 넣기’를 누르세요.')
    expect(text(renderToStaticMarkup(render(draftOf('D-07', 'REH-L12'))))).toContain('내 수행이 아니면 ‘가상 코드 다시 넣기’를 누르세요.')
    expect(text(renderToStaticMarkup(render(draftOf('2734'))))).not.toMatch(/본인 수행|버리기/)
  })
  test('App.tsx에 초안을 지우는 호출이 없다', () => {
    expect(fs.readFileSync('src/App.tsx', 'utf8')).not.toMatch(/deleteDraft/)
  })
})
