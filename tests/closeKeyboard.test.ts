// 연습 창의 "확인"을 누르면 화면 자판을 닫는다(2026-12-26 3자 검토 나-22, 결정 D63).
// 자판이 떠 있으면 결과 글이 자판에 가려지고 눈금판도 반쯤 가려진다. 자판은 숫자 칸이 초점을 잃을 때 닫힌다.
import fs from 'node:fs'
import { describe, expect, test, vi } from 'vitest'
import { closeKeyboard } from '../src/app/closeKeyboard'

const docWith = (tagName: string) => { const blur = vi.fn(); return { doc: { activeElement: { tagName, blur } } as unknown as Pick<Document, 'activeElement'>, blur } }

describe('화면 자판 닫기', () => {
  test('숫자 칸에 초점이 있으면 놓는다', () => {
    const { doc, blur } = docWith('INPUT')
    closeKeyboard(doc)
    expect(blur).toHaveBeenCalledTimes(1)
  })
  test('단추에 있는 초점은 건드리지 않는다 — 키보드로 누른 학생의 자리를 잃지 않게', () => {
    const { doc, blur } = docWith('BUTTON')
    closeKeyboard(doc)
    expect(blur).not.toHaveBeenCalled()
  })
  test('초점이 없어도 멈추지 않는다', () => {
    expect(() => closeKeyboard({ activeElement: null })).not.toThrow()
  })
  test.each(['discCheck', 'blCheck'])('%s는 결과를 보이기 전에 자판부터 닫는다', (fn) => {
    const lab = fs.readFileSync('src/screens/LabScreen.tsx', 'utf8')
    expect(lab).toMatch(new RegExp(`const ${fn} = \\(\\) => \\{\\s*closeKeyboard\\(\\)`))
  })
})
