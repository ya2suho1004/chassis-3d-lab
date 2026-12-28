// 안내 없음에서는 처음 답을 모두 저장하기 전에 공식과 판정 기준을 보이지 않는다(2026-12-26 3자 검토 가-4, MOON 결정 2026-12-28, 결정 D69)
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import layout from '../src/data/layout/layout.dev-provisional.json'
import type { DifficultyMode, TaskRun } from '../src/domain/taskEngine'
import { RecordSheet } from '../src/screens/RecordSheet'
import { answer, brakeToOff, renderPanel, step, turnToReturn } from './helpers/recordRuns'

const text = (html: string) => html.replace(/<input[^>]*?(?:placeholder|aria-label)="([^"]*)"[^>]*>/g, ' $1 ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
/** 화면 글과 입력 칸의 예시까지 */
const all = (html: string) => text(html) + ' ' + [...html.matchAll(/(?:placeholder|aria-label|title)="([^"]*)"/g)].map((m) => m[1]).join(' ')
const io = { value: () => '', change: () => undefined, submit: () => undefined, mark: () => ({ text: '', cls: '' }), open: () => true, idOf: (id: string) => `rec-${id}` } as never
const sheet = (run: TaskRun, stepId: string) => all(renderToStaticMarkup(createElement(RecordSheet, { run, stepId, io, gauge: { axle: '---', lr: '---', hold: false, measuring: false }, needles: { leftDeg: 0, rightDeg: 0 }, reviewing: false, canReview: false, onToggleReview: () => undefined, note: '', onNote: () => undefined, onCalc: () => undefined } as never)))
const brakeAt = (mode: DifficultyMode) => brakeToOff(mode)
const turnAt = (mode: DifficultyMode) => turnToReturn(mode, '35', '30')
const fill = (r: TaskRun, o: Record<string, string>) => Object.entries(o).reduce((x, [k, v]) => answer(x, k, v), r)

const CASES = [
  { name: '제동력', at: brakeAt, stepId: 'calc', rest: { deviation: '1.0', sum: '2.0', vehicleCondition: 'fail' }, secret: [/÷/, /큰 값/, /좌 \+ 우/, /\b8 ?%/, /\b20 ?%/, /이내/, /이상/, /기준 안이면/], open: [/편차 = \(큰 값/, /8% 이내/, /20% 이상/] },
  { name: '최소회전반경', at: turnAt, stepId: 'record', rest: { radius: '1.0', vehicleCondition: 'fail' }, secret: [/÷/, /sin ?α/, /최대 조향각\)/, /\b12 ?m/, /이하/], open: [/R = L ÷ sin α \+ r/, /12 m 이하/] },
] as const

describe.each(CASES)('$name', ({ at, stepId, rest, secret, open }) => {
  const views = (r: TaskRun) => ({ '기록 창': sheet(r, stepId), '작업 목록·기본 화면': all(renderPanel(r)) })
  test('안내 없음: 처음 답을 다 내기 전에는 공식도 기준도 없다(하나만 남아도)', () => {
    let r = at('unguided'); const keys = Object.entries(rest)
    for (let i = 0; i < keys.length; i++) {
      for (const [where, t] of Object.entries(views(r))) for (const re of secret) expect(t, `${where} · 답 ${i}개 더 냄 · ${re}`).not.toMatch(re)
      if (i < keys.length - 1) r = answer(r, keys[i]![0], keys[i]![1])
    }
  })
  test('안내 없음: 답을 적는 데 필요한 것과, 언제 볼 수 있는지는 보인다', () => {
    for (const [where, t] of Object.entries(views(at('unguided')))) {
      expect(t, where).toContain('소수 첫째 자리까지 적고 둘째 자리는 버려요'); expect(t, where).toContain('산출식과 기준은 처음 답을 모두 적은 뒤에 볼 수 있어요')
      if (stepId === 'record') expect(t, where).toMatch(/sin 30° = 0\.5/)
    }
  })
  test('안내 없음: 처음 답을 모두 내면(틀려도) 공식과 기준이 나온다', () => {
    for (const [where, t] of Object.entries(views(fill(at('unguided'), rest)))) { for (const re of open) expect(t, where).toMatch(re); expect(t, where).not.toContain('처음 답을 모두 적은 뒤에') }
  })
  test('안내 있음은 처음부터 보인다(전과 같다)', () => {
    for (const [where, t] of Object.entries(views(at('guided')))) { for (const re of open) expect(t, where).toMatch(re); expect(t, where).not.toContain('처음 답을 모두 적은 뒤에') }
  })
})

test('장비 설명과 도감 카드에는 과제의 공식이 없다(과제를 받기 전에도 열 수 있다)', () => {
  for (const e of layout.equipment) expect(e.info, e.id).not.toMatch(/÷|sin ?α/)
})
