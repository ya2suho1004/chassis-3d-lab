// 전문가 타당화 체험용 세션 REH-EXPERT(MOON 결정 2026-12-09, 설계 docs/superpowers/specs/2026-12-09-expert-review-session-design.md).
// 설문 문장 "학생용과 화면·AI 교관 설정이 같으며, 체험 기록은 연구 자료에 쓰지 않습니다."가 사실인지 확인한다.
import { readFileSync, readdirSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, test, vi } from 'vitest'
import lv1 from '../src/data/tasks/task.braking-force.case-lv1.json'
import turn1 from '../src/data/tasks/task.min-turning-radius.case-lv1.json'
import snapshots from '../src/data/session/demo-snapshots.json'
import ledger from '../src/data/session/snapshot-ledger.json'
import { createDemoSession, entryKindFor, listTasks, validateStudentCode } from '../src/app/session'
import { EXPERT_SESSION_CODE, SESSIONS, allowsNoRecord, applySessionRules, isClassSession, isExpertSession, selectableSession, sessionDef } from '../src/app/sessions'
import { EXPERT_LINKS, expertLinkUrls } from '../src/app/expertLinks'
import { classLinkUrl, isClassLinkHref, readClassLink } from '../src/app/classLink'
import { caseKey, parsePreset, PRESET_KEY, type TeacherPreset } from '../src/app/teacherPreset'
import { lessonAttemptRole, lessonMode } from '../src/app/lesson'
import { nextWakeDelay } from '../src/delivery/autoSend'
import { buildRecordPayload } from '../src/domain/record'
import { attempt, createTaskRun } from '../src/domain/taskEngine'
import type { ApprovedTask } from '../src/domain/types'
import type { StoredRecord, Repository } from '../src/records/repository'
import { StartScreen } from '../src/screens/StartScreen'
import { ExpertLinksCard, TeacherLinkCards } from '../src/screens/ClassLinkCard'
import { AchievementTable } from '../src/screens/AchievementTable'
import type { ServerAdminState } from '../src/screens/ServerAdmin'
import { qrMatrix, qrPath } from '../src/teacher/qr'
import { handleSubmit, parseConfig, type NewRow, type SubmitStore } from '../supabase/functions/_shared/submitCore'
import { loadGs, fakeUtilities } from './helpers/gs'
import { answer, brakeToOff, step } from './helpers/recordRuns'
import { inspectPerformance } from '../src/domain/npcInspection'
import { decodeWithCv, hasCv } from './helpers/qrDecode'

const PROD = 'https://chassis-3d-lab.vercel.app/'
const known = listTasks().map(caseKey)
const URL_1 = `${PROD}#v=2&s=REH-EXPERT&t=b1&p=p&m=g&d=x`
const URL_2 = `${PROD}#v=2&s=REH-EXPERT&t=t1&p=r&m=u&d=x`
/** 2026-12-26 전에 나눠 준 주소(사례 이름이 든 v=1) — 계속 열려야 한다 */
const OLD_1 = `${PROD}#v=1&s=REH-EXPERT&t=case-rear-ok-240-200-600&p=p&m=g&d=x`
const OLD_2 = `${PROD}#v=1&s=REH-EXPERT&t=case-left-35-30-2.7&p=r&m=u&d=x`

describe('세션 정의와 입장 코드', () => {
  test('REH-EXPERT: 종류 리허설, 이름표 전문가 검토, 차시·도움 방식은 주소가 정함(null), 잠금 없음', () => {
    expect(EXPERT_SESSION_CODE).toBe('REH-EXPERT')
    expect(sessionDef('REH-EXPERT')).toEqual({ code: 'REH-EXPERT', condition: 'REH-EXPERT', kind: 'rehearsal', label: '전문가 검토', usagePhase: null, difficultyMode: null, pending: false })
    expect(selectableSession('REH-EXPERT')).toBe(true)
    expect(isExpertSession('REH-EXPERT')).toBe(true)
    expect(isExpertSession('REH-L12')).toBe(false)
    expect(applySessionRules('REH-EXPERT', { usagePhase: 'review', difficultyMode: 'unguided' })).toEqual({ usagePhase: 'review', difficultyMode: 'unguided' })
    expect(applySessionRules('REH-EXPERT', { usagePhase: 'preview', difficultyMode: 'guided' })).toEqual({ usagePhase: 'preview', difficultyMode: 'guided' })
  })
  test('체험 코드는 리허설 가상 코드 형식(D-01~D-10 모두 받음), 학번·다른 꼴은 받지 않는다', () => {
    expect(entryKindFor('REH-EXPERT')).toBe('virtualCode')
    for (let i = 1; i <= 10; i++) {
      const c = `D-${String(i).padStart(2, '0')}`
      expect(validateStudentCode(c, 'REH-EXPERT')).toEqual({ ok: true, code: c })
    }
    expect(validateStudentCode(' d-03 ', 'REH-EXPERT')).toEqual({ ok: true, code: 'D-03' })
    for (const bad of ['2211', 'E01', 'D-1', 'A-01']) expect(validateStudentCode(bad, 'REH-EXPERT').ok, bad).toBe(false)
  })
  test('연구 세션 EXP-*·USAB 잠금은 그대로다', () => {
    for (const code of ['EXP-L12', 'EXP-L5', 'USAB']) {
      expect(sessionDef(code)).toMatchObject({ kind: 'research', pending: true })
      expect(selectableSession(code)).toBe(false)
    }
    expect(SESSIONS.filter((s) => s.kind === 'research').every((s) => s.pending)).toBe(true)
    const base = { caseId: known[0], usagePhase: 'review', difficultyMode: 'unguided', vehicleEntryDirection: null }
    expect(parsePreset(JSON.stringify({ ...base, sessionCode: 'EXP-L5' }), known)).toBeNull()
    expect(readClassLink(`${PROD}#v=1&s=EXP-L5&t=${known[0]}&p=r&m=u&d=x`, known)).toEqual({ kind: 'bad', reason: 'value' })
    expect(() => createDemoSession({ studentCode: 'D-01', sessionCode: 'EXP-L5', attemptRole: 'primary', usagePhase: 'review', task: lv1 as ApprovedTask, difficultyMode: 'unguided' })).toThrow(/SNAPSHOT_NOT_FOUND/)
  })
})

describe('전문가 검토용 주소 2개', () => {
  test('① 안내 있음 · 제동력(사례 1, 1~2차시 연습) ② 안내 없음 · 최소회전반경(사례 1, 5차시 정리), 진입 방향 없음', () => {
    expect(EXPERT_LINKS.map((l) => l.preset)).toEqual([
      { sessionCode: 'REH-EXPERT', caseId: lv1.measurement.caseId, usagePhase: 'preview', difficultyMode: 'guided', vehicleEntryDirection: null },
      { sessionCode: 'REH-EXPERT', caseId: turn1.measurement.caseId, usagePhase: 'review', difficultyMode: 'unguided', vehicleEntryDirection: null },
    ])
    expect(EXPERT_LINKS.map((l) => l.title)).toEqual(['① 안내 있음 · 제동력', '② 안내 없음 · 최소회전반경'])
    expect(expertLinkUrls(PROD)).toEqual([{ title: '① 안내 있음 · 제동력', url: URL_1 }, { title: '② 안내 없음 · 최소회전반경', url: URL_2 }])
  })
  test('학생 기기에서 읽으면 같은 설정이 돌아오고(왕복), 학생용과 같은 차시·도움 방식 규칙을 지난다', () => {
    for (const { preset } of EXPERT_LINKS) {
      const url = classLinkUrl(PROD, preset)!
      expect(readClassLink(url, known)).toEqual({ kind: 'ok', preset })
      expect(lessonMode(preset.usagePhase, preset.difficultyMode)).toBe(preset.difficultyMode)
    }
  })
  test('이미 나눠 준 옛 주소(v=1)도 같은 설정으로 열린다', () => {
    expect([OLD_1, OLD_2].map((url) => readClassLink(url, known))).toEqual(EXPERT_LINKS.map(({ preset }) => ({ kind: 'ok', preset })))
  })
  test('두 주소로 시작한 수행이 스냅샷을 찾는다(사례·모드·차시가 맞음)', () => {
    const [a, b] = EXPERT_LINKS.map(({ preset }) => {
      const task = listTasks().find((t) => caseKey(t) === preset.caseId)!
      return createDemoSession({ studentCode: 'D-01', sessionCode: preset.sessionCode, attemptRole: lessonAttemptRole(preset.usagePhase), usagePhase: preset.usagePhase, vehicleEntryDirection: preset.vehicleEntryDirection, task, difficultyMode: preset.difficultyMode })
    })
    const snapA = snapshots.find((s) => s.sessionSnapshotId === a!.sessionSnapshotId)!
    const snapB = snapshots.find((s) => s.sessionSnapshotId === b!.sessionSnapshotId)!
    expect(snapA).toMatchObject({ sessionCode: 'REH-EXPERT', taskId: 'braking-force', difficultyMode: 'guided', usagePhase: 'preview' })
    expect(snapB).toMatchObject({ sessionCode: 'REH-EXPERT', taskId: 'min-turning-radius', difficultyMode: 'unguided', usagePhase: 'review' })
  })
  test.skipIf(!hasCv)('QR을 판독기로 읽으면 주소가 그대로 나온다', () => {
    for (const url of [URL_1, URL_2]) expect(decodeWithCv(qrMatrix(url))).toBe(url)
  })
  test('교사 화면 카드: 두 주소·QR·복사 단추를 보이고, 기기에만 남고 연구 자료가 아니라고 알린다', () => {
    const html = renderToStaticMarkup(createElement(ExpertLinksCard, { base: PROD }))
    for (const url of [URL_1, URL_2]) {
      expect(html).toContain(url.replace(/&/g, '&amp;'))
      expect(html).toContain(`d="${qrPath(qrMatrix(url))}"`)
    }
    expect(html.match(/<svg/g)).toHaveLength(2)
    expect(html.match(/<button[^>]*>주소 복사<\/button>/g)).toHaveLength(2)
    expect(html).toMatch(/aria-label="① 안내 있음 · 제동력 QR"/)
    expect(html).toMatch(/aria-label="② 안내 없음 · 최소회전반경 QR"/)
    expect(html).toMatch(/D-01~D-10/)
    expect(html).toMatch(/연구 자료에 쓰지 않습니다/)
  })
  test('교사 화면 주소 자리: 오늘 세션이 REH-EXPERT면 저장된 설정의 주소 카드는 숨기고 전문가 주소 2개만(QR 2개)', () => {
    const saved: TeacherPreset = { sessionCode: 'CLS-L12', caseId: known[1]!, usagePhase: 'preview', difficultyMode: 'guided', vehicleEntryDirection: 'north' }
    const savedUrl = classLinkUrl(PROD, saved)!.replace(/&/g, '&amp;')
    for (const preset of [saved, { ...EXPERT_LINKS[0]!.preset, caseId: known[3]! }, null]) {
      const html = renderToStaticMarkup(createElement(TeacherLinkCards, { sessionCode: 'REH-EXPERT', preset, base: PROD }))
      expect(html.match(/<svg/g)).toHaveLength(2)
      expect(html).not.toMatch(/aria-label="학생용 수업 주소"/)
      expect(html).not.toMatch(/설정을 저장하면/)
      expect(html).not.toContain(savedUrl)
      expect(html).toContain(URL_1.replace(/&/g, '&amp;'))
      expect(html).toContain(URL_2.replace(/&/g, '&amp;'))
    }
  })
  test('교사 화면 주소 자리: 다른 세션이면 지금처럼 저장된 설정의 주소 카드 하나(전문가 카드 없음)', () => {
    const saved: TeacherPreset = { sessionCode: 'CLS-L12', caseId: known[1]!, usagePhase: 'preview', difficultyMode: 'guided', vehicleEntryDirection: 'north' }
    for (const code of ['DEMO-ONLY', 'CLS-L12', 'REH-L12', 'REH-USAB']) {
      const html = renderToStaticMarkup(createElement(TeacherLinkCards, { sessionCode: code, preset: saved, base: PROD }))
      expect(html.match(/<svg/g), code).toHaveLength(1)
      expect(html).toMatch(/aria-label="학생용 수업 주소"/)
      expect(html).toContain(classLinkUrl(PROD, saved)!.replace(/&/g, '&amp;'))
      expect(html).not.toMatch(/전문가 검토용/)
    }
  })
  test('교사 화면은 고르는 중인 오늘 세션(form)으로 주소 자리를 그리고, REH-EXPERT 안내는 과제 칸이 이 기기용이라고 알린다', () => {
    const src = readFileSync('src/screens/TeacherPanel.tsx', 'utf8')
    expect(src).toMatch(/<TeacherLinkCards sessionCode=\{form\.sessionCode\} preset=\{preset\} base=\{`\$\{window\.location\.origin\}\$\{window\.location\.pathname\}`\} \/>/)
    expect(src).not.toMatch(/<ClassLinkCard /)
    expect(src).not.toMatch(/<ExpertLinksCard /)
    expect(src).toMatch(/아래 과제 사례·차시·도움 방식은 이 기기에서 해 볼 때만 쓰입니다/)
  })
})

describe('체험 기록은 연구 자료가 아니고 자동으로 보내지 않는다', () => {
  let n = 0
  const aid = () => `60000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
  const sessionFor = (preset: TeacherPreset, code: string) => {
    const task = listTasks().find((t) => caseKey(t) === preset.caseId)!
    return { task, session: createDemoSession({ studentCode: code, sessionCode: preset.sessionCode, attemptRole: lessonAttemptRole(preset.usagePhase), usagePhase: preset.usagePhase, vehicleEntryDirection: null, task, difficultyMode: preset.difficultyMode }) }
  }
  /** 중단한 수행(두 과제 모두) */
  function recordFor(preset: TeacherPreset, code: string) {
    const { task, session } = sessionFor(preset, code)
    let run = createTaskRun(task, { difficultyMode: preset.difficultyMode, displayMode: 'threeD' })
    run = attempt(run, { type: 'step', stepId: 'ppe' }, aid()).run
    return buildRecordPayload(run, session, { completedAtIso: new Date(run.startedAtMs + 5000).toISOString(), completionStatus: 'aborted' })
  }
  /** ① 주소(안내 있음 · 제동력 사례 1)로 끝까지 마치고 NPC 검사를 통과한 수행 */
  function completedBrake(code: string) {
    const { session } = sessionFor(EXPERT_LINKS[0]!.preset, code)
    let run = answer(answer(answer(brakeToOff('guided'), 'deviation', '6.6'), 'sum', '73.3'), 'vehicleCondition', 'pass')
    run = inspectPerformance(step(run, 'calc')).run
    return buildRecordPayload(run, session, { completedAtIso: new Date(Date.parse(session.startedAtIso) + 60_000).toISOString(), completionStatus: 'completed' })
  }
  test('두 주소의 기록 모두 runPurpose=demo(research 아님), researchEligible=false, 연구 사용 승인 없음 — 끝까지 마치고 검사를 통과해도', () => {
    const done = completedBrake('D-05')
    expect(done.npcInspectionResult).toBe('passed')
    expect(done.completionStatus).toBe('completed')
    for (const p of [done, ...EXPERT_LINKS.map(({ preset }) => recordFor(preset, 'D-05'))]) {
      expect(p.sessionCode).toBe('REH-EXPERT')
      expect(p.classConditionCode).toBe('REH-EXPERT')
      expect(p.runPurpose).toBe('demo')
      expect(p.researchEligible).toBe(false)
      expect(p.configurationApproval.researchUseApproved).toBe(false)
    }
  })
  test('수업용 세션이 아니라 자동 전송 대상이 아니다(타이머도 걸지 않음)', () => {
    expect(isClassSession('REH-EXPERT')).toBe(false)
    const p = recordFor(EXPERT_LINKS[0]!.preset, 'D-05')
    const rec = { payload: p, envelope: { uploadStatus: 'pending', uploadAttemptCount: 1, nextRetryAt: '2026-12-09T00:00:00Z' } } as unknown as StoredRecord
    expect(nextWakeDelay([rec], Date.parse('2026-12-09T00:00:00Z'))).toBeNull()
  })
  test('수신점은 이 세션의 가상 코드(D-xx) 기록만 받는다(교사가 직접 보낼 때)', async () => {
    const post = async (payload: unknown) => {
      const rows: NewRow[] = []
      const store: SubmitStore = {
        async findByRecordId(rid) { return rows.filter((r) => r.recordId === rid) },
        async insertIfAbsent(row) { if (rows.some((r) => r.recordId === row.recordId)) return 'exists'; rows.push(row); return 'inserted' },
        async countRows() { return rows.length },
      }
      const ack = await handleSubmit('text/plain', JSON.stringify({ protocolVersion: '1', payload }), { store, config: () => parseConfig('2027-12-31T00:00:00Z', '50'), now: () => Date.parse('2026-12-09T05:00:00Z'), uuid: () => 'receipt-' + Math.random().toString(36).slice(2, 10) })
      return { ack, rows }
    }
    for (const { preset } of EXPERT_LINKS) {
      const ok = await post(recordFor(preset, 'D-10'))
      expect(ok.ack).toMatchObject({ ok: true })
      expect(ok.rows[0]).toMatchObject({ sessionCode: 'REH-EXPERT', anonymousStudentCode: 'D-10' })
      const bad = await post(recordFor(preset, '2211'))
      expect(bad.ack).toMatchObject({ ok: false, code: 'SESSION_NOT_ALLOWED' })
    }
  })
})

describe('시작 화면: 이 세션에서만 기록 없이 하기를 숨긴다(그 길은 AI 교관이 꺼짐)', () => {
  const repo = {} as Repository
  const withPreset = (p: Partial<TeacherPreset> | null) => {
    const store = new Map<string, string>()
    if (p) store.set(PRESET_KEY, JSON.stringify({ sessionCode: 'DEMO-ONLY', caseId: known[0], usagePhase: 'preview', difficultyMode: 'guided', vehicleEntryDirection: null, ...p }))
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) })
  }
  const render = () => renderToStaticMarkup(createElement(StartScreen, { repo, onStart: async () => null }))
  afterEach(() => { vi.unstubAllGlobals() })

  test('allowsNoRecord는 REH-EXPERT만 false', () => {
    expect(allowsNoRecord('REH-EXPERT')).toBe(false)
    for (const s of SESSIONS.filter((x) => x.code !== 'REH-EXPERT')) expect(allowsNoRecord(s.code), s.code).toBe(true)
    expect(allowsNoRecord(null)).toBe(true)
  })
  test('두 전문가 주소 설정 모두 기록 없이 하기 단추가 없고, 가상 코드 입력이 있다', () => {
    for (const { preset } of EXPERT_LINKS) {
      withPreset(preset)
      const html = render()
      expect(html).not.toMatch(/기록 없이 하기/)
      expect(html).not.toMatch(/class="card norecord"/)
      expect(html).toMatch(/<input[^>]*aria-label="가상 코드"/)
      expect(html).toMatch(/과제 수령하러 가기/)
    }
  })
  test('다른 세션(시연·리허설·수업용)에서는 그대로 보인다', () => {
    for (const code of ['DEMO-ONLY', 'REH-L12', 'REH-L5', 'REH-USAB', 'CLS-L12', 'CLS-L5']) {
      withPreset({ sessionCode: code })
      expect(render(), code).toMatch(/<button[^>]*>기록 없이 하기<\/button>/)
    }
    withPreset(null)
    expect(render()).toMatch(/<button[^>]*>기록 없이 하기<\/button>/)
  })
})

describe('교사 성취 표에 섞이지 않는다', () => {
  test('성취 표 세션 고르기에는 수업용 세션만 있고 REH-EXPERT는 없다', () => {
    const s = { cfg: { url: 'https://x.invalid', anonKey: 'k' }, auth: { accessToken: 't', expiresAt: 1, email: 'e' }, sessions: [], msg: null, busy: false } as unknown as ServerAdminState
    const html = renderToStaticMarkup(createElement(AchievementTable, { s }))
    const options = [...html.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1])
    expect(options).toEqual(SESSIONS.filter((x) => x.kind === 'class').map((x) => x.code))
    expect(options).not.toContain('REH-EXPERT')
    expect(html).not.toMatch(/전문가 검토/)
  })
})

describe('스냅샷·서버 허용 목록·AI 세션 표', () => {
  test('REH-EXPERT 스냅샷 72개(과제 사례 4 × 모드 2 × 차시 3 × 진입 3), 조건 REH-EXPERT, runPurpose demo', () => {
    const mine = snapshots.filter((s) => s.sessionCode === 'REH-EXPERT')
    expect(mine).toHaveLength(72)
    expect(mine.every((s) => s.classConditionCode === 'REH-EXPERT' && s.runPurpose === 'demo' && s.configurationApproval.researchUseApproved === false)).toBe(true)
  })
  test('원장은 덧붙이기만: 앞 156개는 그대로 활성이고 REH-EXPERT 72개가 뒤에 붙는다', () => {
    expect(ledger.entries).toHaveLength(228)
    expect(ledger.entries.slice(0, 156).every((e) => e.snapshot.sessionCode !== 'REH-EXPERT' && e.status === 'active')).toBe(true)
    expect(ledger.entries.slice(156).every((e) => e.snapshot.sessionCode === 'REH-EXPERT' && e.status === 'active' && e.firstGeneratedOn === '2026-12-09')).toBe(true)
  })
  test('수신점 허용 목록의 코드 형식은 리허설과 같은 D-두 자리', () => {
    const gs = loadGs(['DemoSnapshots.gs'], { Utilities: fakeUtilities })
    for (const s of snapshots.filter((x) => x.sessionCode === 'REH-EXPERT')) expect(gs.ALLOWED_SNAPSHOTS[s.sessionSnapshotId].anonymousCodePattern).toBe('^D-[0-9]{2}$')
  })
  test('새 이관 파일: REH-EXPERT를 챗봇 켜짐·학생 1인 하루 20·세션 하루 300으로 넣고, 이미 있으면 건드리지 않는다', () => {
    const dir = 'supabase/migrations'
    const file = readdirSync(dir).find((f) => f.endsWith('_expert_session.sql'))
    expect(file).toBe('20261209120000_expert_session.sql')
    expect(readdirSync(dir).sort().at(-1)).toBe(file)
    const sql = readFileSync(`${dir}/${file}`, 'utf8')
    expect(sql).toMatch(/\('REH-EXPERT', 'REH-EXPERT', 'lesson1-2', true, 20, 300, true\)/)
    expect(sql).toMatch(/on conflict \(session_code\) do nothing;/)
    expect(sql).not.toMatch(/\b(update|delete|drop|alter|grant|policy)\b/i)
  })
})

describe('같은 탭에서 수업 주소를 바꿔 열면 다시 읽는다(# 값만 바뀌면 페이지가 다시 열리지 않음)', () => {
  test('isClassLinkHref: # 뒤가 수업 주소 형식(v=)일 때만 참', () => {
    expect(isClassLinkHref(URL_1)).toBe(true)
    expect(isClassLinkHref(URL_2)).toBe(true)
    expect(isClassLinkHref(OLD_1)).toBe(true)
    expect(isClassLinkHref(OLD_2)).toBe(true)
    expect(isClassLinkHref(`${PROD}#v=9&s=X`)).toBe(true) // 판이 다른 주소도 다시 읽어 시작 화면이 '읽지 못했어요'를 보이게
    expect(isClassLinkHref(`${PROD}?q=high#v=1&s=REH-EXPERT`)).toBe(true)
    for (const href of [PROD, `${PROD}#`, `${PROD}#top`, `${PROD}#version`, `${PROD}#s=REH-EXPERT&v=1`, `${PROD}?v=1`]) expect(isClassLinkHref(href), href).toBe(false)
  })
  test('main.tsx: hashchange에서 새 주소가 수업 주소면 페이지를 다시 읽는다(그래야 takeClassLink가 다시 돈다)', () => {
    const main = readFileSync('src/main.tsx', 'utf8')
    expect(main).toMatch(/window\.addEventListener\('hashchange', \(e\) => \{ if \(isClassLinkHref\(e\.newURL\)\) window\.location\.reload\(\) \}\)/)
    expect(main.indexOf("addEventListener('hashchange'")).toBeGreaterThan(main.indexOf('const classLink = takeClassLink('))
  })
})
