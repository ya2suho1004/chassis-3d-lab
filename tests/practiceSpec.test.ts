// 연습 규정값: 기본값(교사 확인 0F), 저장값 검사, 판정(경계 포함)
import { describe, expect, it } from 'vitest'
import { DEFAULT_PRACTICE_SPEC, parsePracticeSpec, practiceOkText, practiceRangeOkText, verdictAtLeast, verdictFor, verdictInRange } from '../src/app/practiceSpec'

describe('연습 규정값', () => {
  it('기본값은 실습장 기준: 런아웃·백래시 0.10 mm 이하(0F), 엔드플레이 0.15~0.25, 톤휠 간극 0.30~0.90, 디스크 두께 20 이상(규정값 종이)', () => {
    expect(DEFAULT_PRACTICE_SPEC).toEqual({ runoutMaxMm: 0.1, backlashMaxMm: 0.1, endPlayMinMm: 0.15, endPlayMaxMm: 0.25, toneGapMinMm: 0.3, toneGapMaxMm: 0.9, thicknessMinMm: 20 })
  })
  it('저장값이 없거나 틀리면 기본값, 맞으면 그 값', () => {
    expect(parsePracticeSpec(null)).toEqual(DEFAULT_PRACTICE_SPEC)
    expect(parsePracticeSpec('{')).toEqual(DEFAULT_PRACTICE_SPEC)
    expect(parsePracticeSpec('{"runoutMaxMm":0,"backlashMaxMm":0.1}')).toEqual(DEFAULT_PRACTICE_SPEC)
    expect(parsePracticeSpec('{"runoutMaxMm":0.05,"backlashMaxMm":"0.1"}')).toEqual(DEFAULT_PRACTICE_SPEC)
    expect(parsePracticeSpec('{"runoutMaxMm":0.05,"backlashMaxMm":0.16}')).toEqual({ ...DEFAULT_PRACTICE_SPEC, runoutMaxMm: 0.05, backlashMaxMm: 0.16 })   // 예전에 저장한 두 값은 살리고 새 값은 기본
    const all = { runoutMaxMm: 0.05, backlashMaxMm: 0.16, endPlayMinMm: 0.1, endPlayMaxMm: 0.2, toneGapMinMm: 0.4, toneGapMaxMm: 0.8, thicknessMinMm: 22.5 }
    expect(parsePracticeSpec(JSON.stringify(all))).toEqual(all)
    expect(parsePracticeSpec(JSON.stringify({ ...all, endPlayMinMm: 0.3 }))).toEqual(DEFAULT_PRACTICE_SPEC)   // 작은 값이 큰 값보다 크면 버린다
  })
  it('디스크 두께: 예전에 저장한 값에 없으면 그 칸만 기본값, 0 초과 40 이하만 받는다(다른 값은 그대로 10 이하)', () => {
    const old = { runoutMaxMm: 0.05, backlashMaxMm: 0.16, endPlayMinMm: 0.1, endPlayMaxMm: 0.2, toneGapMinMm: 0.4, toneGapMaxMm: 0.8 }
    expect(parsePracticeSpec(JSON.stringify(old))).toEqual({ ...old, thicknessMinMm: 20 })
    expect(parsePracticeSpec(JSON.stringify({ ...old, thicknessMinMm: 40 })).thicknessMinMm).toBe(40)
    for (const bad of [0, -1, 40.01, '20', null]) expect(parsePracticeSpec(JSON.stringify({ ...old, thicknessMinMm: bad })), String(bad)).toEqual(DEFAULT_PRACTICE_SPEC)
    expect(parsePracticeSpec(JSON.stringify({ ...old, thicknessMinMm: 20, runoutMaxMm: 20 }))).toEqual(DEFAULT_PRACTICE_SPEC)
  })
  it('두께 판정: 규정값 이상이면 양호(경계 포함), 맞음 문구도 "이상과 비교해"', () => {
    expect([19.99, 20, 20.01].map((v) => verdictAtLeast(v, 20))).toEqual(['bad', 'good', 'good'])
    expect(verdictAtLeast(19.9 + 0.1, 20)).toBe('good')
    expect(practiceOkText('두께', 21.37, 21.37, 20, 'good', '이상')).toBe('맞아요. 측정값 21.37 mm는 규정값 20.00 mm 이상과 비교해 양호예요.')
    expect(practiceOkText('두께', 19.31, 19.31, 20, 'bad', '이상')).toBe('맞아요. 측정값 19.31 mm는 규정값 20.00 mm 이상과 비교해 불량이에요.')
    expect(practiceOkText('두께', 19.32, 19.31, 20, 'bad', '이상')).toContain('이 연습의 두께 값은 19.31 mm')
  })
  it('범위 판정은 양 끝을 포함하고, 불량이면 작은지 큰지 말한다', () => {
    expect([0.14, 0.15, 0.2, 0.25, 0.26].map((v) => verdictInRange(v, 0.15, 0.25))).toEqual(['bad', 'good', 'good', 'good', 'bad'])
    expect(practiceRangeOkText(0.2, 0.15, 0.25, 'good')).toBe('맞아요. 측정값 0.20 mm는 규정값 0.15~0.25 mm 안에 있어 양호예요.')
    expect(practiceRangeOkText(0.1, 0.15, 0.25, 'bad')).toBe('맞아요. 측정값 0.10 mm는 규정값 0.15~0.25 mm보다 작아 불량이에요.')
    expect(practiceRangeOkText(0.3, 0.15, 0.25, 'bad')).toBe('맞아요. 측정값 0.30 mm는 규정값 0.15~0.25 mm보다 커서 불량이에요.')
  })
  it('측정값이 한계 이하면 양호(경계 포함), 넘으면 불량', () => {
    expect(verdictFor(0.1, 0.1)).toBe('good')
    expect(verdictFor(0.08, 0.1)).toBe('good')
    expect(verdictFor(0.11, 0.1)).toBe('bad')
    expect(verdictFor(0.07 + 0.03, 0.1)).toBe('good')   // 0.09999999999999999 같은 소수 오차는 경계로
  })
  it('맞음 문구는 학생이 적은 값으로 판정을 말하고, 실제 값과 다르면 따로 덧붙인다', () => {
    expect(practiceOkText('백래시', 0.1, 0.1, 0.1, 'good')).toBe('맞아요. 측정값 0.10 mm는 규정값 0.10 mm 이하와 비교해 양호예요.')
    const t = practiceOkText('백래시', 0.11, 0.1, 0.1, 'bad')
    expect(t).toContain('측정값 0.11 mm는 규정값 0.10 mm 이하와 비교해 불량')
    expect(t).toContain('백래시 값은 0.10 mm')
  })
})
