// 수업 주소의 사례 부호(3자 검토 2026-12-26 가-3): 사례 이름에 든 측정값·판정이 학생 주소에 보이지 않게 짧은 부호로 바꾼다.
import { describe, expect, test } from 'vitest'
import { CASE_CODES, caseIdForCode, codeForCaseId } from '../src/app/caseCode'
import { classLinkUrl, readClassLink } from '../src/app/classLink'
import { expertLinkUrls } from '../src/app/expertLinks'
import { listTasks } from '../src/app/session'
import { SESSIONS, selectableSession } from '../src/app/sessions'
import { caseKey, parsePreset, type TeacherPreset } from '../src/app/teacherPreset'
import { createResponseSheet } from '../src/domain/grading'

const PROD = 'https://chassis-3d-lab.vercel.app/'
const tasks = listTasks()
const known = tasks.map(caseKey)

describe('부호표', () => {
  test('정한 부호 — 이미 나눠 준 주소가 다른 사례로 열리지 않게 바꾸지 않는다', () => {
    expect(CASE_CODES).toEqual({
      'case-rear-ok-240-200-600': 'b1', 'case-rear-deviation-250-190-600': 'b2',
      'case-left-35-30-2.7': 't1', 'case-right-32-36-2.7': 't2',
    })
  })
  test('사례마다 부호가 있고 겹치지 않으며, 부호로 같은 사례를 찾는다', () => {
    const codes = known.map((id) => codeForCaseId(id))
    expect(codes.every((c) => typeof c === 'string' && /^[a-z]\d+$/.test(c))).toBe(true)
    expect(new Set(codes).size).toBe(known.length)
    expect(new Set(Object.values(CASE_CODES)).size).toBe(Object.keys(CASE_CODES).length)
    known.forEach((id, i) => expect(caseIdForCode(codes[i]!)).toBe(id))
  })
  test('모르는 사례·부호는 undefined(객체에 딸린 이름도)', () => {
    for (const x of ['', 'b9', 'B1', 'case-unknown', 'constructor', 'toString', '__proto__']) {
      expect(codeForCaseId(x), x).toBeUndefined()
      expect(caseIdForCode(x), x).toBeUndefined()
    }
  })
})

describe('만든 주소에 측정값·판정이 없다', () => {
  /** 사례 자료의 숫자: 측정값·제시값·계산 정답·판정 기준값 */
  const caseNumbers = [...new Set(tasks.flatMap((t) => {
    const { sinTable, ...m } = t.measurement
    const r = t.ruleset
    return [...Object.values(m), ...Object.values(sinTable ?? {}), ...createResponseSheet(t).items.map((i) => i.referenceValue), r.deviationMaxPercent, r.sumMinFrontPercent, r.sumMinRearPercent, r.radiusMaxM]
  }).filter((x): x is number => typeof x === 'number'))].map(String)
  const presets: TeacherPreset[] = []
  for (const s of SESSIONS.filter((x) => selectableSession(x.code))) for (const caseId of known)
    for (const usagePhase of ['preview', 'review'] as const) for (const difficultyMode of ['guided', 'unguided'] as const)
      presets.push(parsePreset(JSON.stringify({ sessionCode: s.code, caseId, usagePhase, difficultyMode, vehicleEntryDirection: null }), known)!)

  test('모든 사례 × 세션·차시·도움 방식', () => {
    for (const n of ['240', '200', '600', '6.6', '35', '30', '2.7']) expect(caseNumbers).toContain(n)
    expect(presets.length).toBeGreaterThan(50)
    for (const p of presets) {
      const url = classLinkUrl(PROD, p)!
      const q = new URLSearchParams(url.split('#')[1])
      const t = q.get('t')!
      for (const id of known) expect(url).not.toContain(id)
      for (const n of caseNumbers) expect(t, `${url} ← ${n}`).not.toContain(n)
      // 세션 이름의 차시 숫자(L12)는 사례 값이 아니므로 s를 뺀 나머지에서 본다
      q.delete('s')
      for (const n of caseNumbers) expect(q.toString(), `${url} ← ${n}`).not.toContain(n)
      expect(url.split('#')[1]).not.toMatch(/case|rear|left|right|ok|deviation|pass|fail|good|bad|양호|불량/i)
    }
  })
  test('만든 주소를 읽으면 같은 설정이 나온다(왕복)', () => {
    for (const p of presets) expect(readClassLink(classLinkUrl(PROD, p)!, known)).toEqual({ kind: 'ok', preset: p })
  })
  test('부호가 없는 사례면 만들지 않는다(null)', () => {
    expect(classLinkUrl(PROD, { ...presets[0]!, caseId: 'case-new-1-2-3' })).toBeNull()
    expect(classLinkUrl(PROD, { ...presets[0]!, caseId: 'constructor' })).toBeNull()
  })
  test('전문가 검토용 주소도 새 형식이다', () => {
    expect(expertLinkUrls(PROD).map((l) => l.url)).toEqual([
      'https://chassis-3d-lab.vercel.app/#v=2&s=REH-EXPERT&t=b1&p=p&m=g&d=x',
      'https://chassis-3d-lab.vercel.app/#v=2&s=REH-EXPERT&t=t1&p=r&m=u&d=x',
    ])
  })
})

describe('이미 나눠 준 v=1 주소와 인쇄한 QR은 계속 열린다(글자 그대로)', () => {
  const p = (sessionCode: string, caseId: string, usagePhase: TeacherPreset['usagePhase'], difficultyMode: TeacherPreset['difficultyMode']): TeacherPreset => ({ sessionCode, caseId, usagePhase, difficultyMode, vehicleEntryDirection: null })
  test.each<[string, TeacherPreset]>([
    ['https://chassis-3d-lab.vercel.app/#v=1&s=CLS-L5&t=case-rear-ok-240-200-600&p=r&m=u&d=x', p('CLS-L5', 'case-rear-ok-240-200-600', 'review', 'unguided')],
    ['https://chassis-3d-lab.vercel.app/#v=1&s=CLS-L12&t=case-rear-deviation-250-190-600&p=p&m=g&d=x', p('CLS-L12', 'case-rear-deviation-250-190-600', 'preview', 'guided')],
    ['https://chassis-3d-lab.vercel.app/#v=1&s=CLS-L12&t=case-left-35-30-2.7&p=p&m=g&d=x', p('CLS-L12', 'case-left-35-30-2.7', 'preview', 'guided')],
    ['https://chassis-3d-lab.vercel.app/#v=1&s=CLS-L5&t=case-right-32-36-2.7&p=r&m=u&d=x', p('CLS-L5', 'case-right-32-36-2.7', 'review', 'unguided')],
    // 전문가 검토용(2026-12-09 설계 문서의 두 주소)
    ['https://chassis-3d-lab.vercel.app/#v=1&s=REH-EXPERT&t=case-rear-ok-240-200-600&p=p&m=g&d=x', p('REH-EXPERT', 'case-rear-ok-240-200-600', 'preview', 'guided')],
    ['https://chassis-3d-lab.vercel.app/#v=1&s=REH-EXPERT&t=case-left-35-30-2.7&p=r&m=u&d=x', p('REH-EXPERT', 'case-left-35-30-2.7', 'review', 'unguided')],
  ])('%s', (url, preset) => {
    expect(readClassLink(url, known)).toEqual({ kind: 'ok', preset })
  })
})

describe('판과 t 형식이 엇갈리면 적용하지 않는다', () => {
  const at = (v: string, t: string) => readClassLink(`${PROD}#v=${v}&s=CLS-L5&t=${t}&p=r&m=u&d=x`, known)
  test('v=2에 사례 이름, v=1에 부호는 value', () => {
    for (const id of known) {
      expect(at('2', id)).toEqual({ kind: 'bad', reason: 'value' })
      expect(at('1', codeForCaseId(id)!)).toEqual({ kind: 'bad', reason: 'value' })
    }
  })
  test('v=2의 모르는 부호는 value, 모르는 판은 version', () => {
    for (const t of ['b9', 'B1', 'constructor', '']) expect(at('2', t), t).toEqual({ kind: 'bad', reason: 'value' })
    for (const v of ['3', '0', '', '02']) expect(at(v, 'b1'), v).toEqual({ kind: 'bad', reason: 'version' })
  })
  test('이 기기의 과제 목록에 없는 사례의 부호는 value', () => {
    expect(readClassLink(`${PROD}#v=2&s=CLS-L5&t=t2&p=r&m=u&d=x`, known.slice(0, 2))).toEqual({ kind: 'bad', reason: 'value' })
  })
})
