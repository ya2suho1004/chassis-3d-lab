import { describe, expect, it } from 'vitest'
// @ts-expect-error — 개발 도구의 .mjs 모듈(타입 선언 없음)
import { maskPersonalInfo } from '../scripts/chat-eval/mask.mjs'

describe('챗봇 개인정보 가림', () => {
  it('휴대폰 번호 여러 형식을 가린다', () => {
    for (const s of ['010-1234-5678', '01012345678', '010 1234 5678', '011.123.4567', '+82-10-1234-5678']) {
      const r = maskPersonalInfo(`연락처 ${s} 입니다`)
      expect(r.text).toBe('연락처 [가림] 입니다')
      expect(r.masked).toEqual(['phone'])
    }
  })
  it('이메일과 주민번호 형식을 가린다', () => {
    const r = maskPersonalInfo('메일 kim.ms@school.kr, 번호 080101-3123456')
    expect(r.text).toBe('메일 [가림], 번호 [가림]')
    expect(r.masked.sort()).toEqual(['email', 'rrn'])
  })
  it('학년·반·번호 형식을 가린다', () => {
    const r = maskPersonalInfo('저 2학년 3반 김민수인데요, 1학년 10반 7번이에요')
    expect(r.text).toBe('저 [가림] 김민수인데요, [가림]이에요')
    expect(r.masked).toEqual(['classroom', 'classroom'])
  })
  it('제동력 숫자·계산식은 건드리지 않는다', () => {
    const s = '좌 240, 우 200, 축중 600이면 (240-200)/600*100 = 6.6%'
    expect(maskPersonalInfo(s)).toEqual({ text: s, masked: [] })
  })
})

// 3자 검토 2026-12-26 가-7: 서버가 아는 질문한 학생의 코드와 '학번' 뒤 숫자를 가린다
describe('질문한 학생의 코드 가림', () => {
  const own = (text: string, code: string) => maskPersonalInfo(text, code)
  it('붙여 쓴 학번과 학년-반-번호로 끊어 쓴 학번', () => {
    for (const s of ['2211', '2-2-11', '2 2 11', '2/2/11']) expect(own(`저 ${s}인데 편차가 뭐예요?`, '2211'), s).toEqual({ text: '저 [가림]인데 편차가 뭐예요?', masked: ['studentCode'] })
    for (const s of ['2205', '2-2-5', '2-2-05', '2 2 5', '2 2 05', '2/2/5']) expect(own(`${s}예요.`, '2205'), s).toEqual({ text: '[가림]예요.', masked: ['studentCode'] })
    expect(own('저는 2211. 도와주세요', '2211').text).toBe('저는 [가림]. 도와주세요')
    expect(own('2211이고 2-2-11이에요', '2211')).toEqual({ text: '[가림]이고 [가림]이에요', masked: ['studentCode', 'studentCode'] })
  })
  it('더 긴 숫자·소수의 일부, 남의 네 자리 숫자, 두 자리씩 끊은 꼴은 가리지 않는다', () => {
    for (const s of ['12211', '22110', '2211.5', '0.2211', '12-2-11', '2-2-110', '2-2-11.5', '2/2-11', '22-11', '22 11', '2212']) expect(own(`값 ${s} 맞나요`, '2211'), s).toEqual({ text: `값 ${s} 맞나요`, masked: [] })
    expect(own('조향각 차이는 35-30=5예요', '3530')).toEqual({ text: '조향각 차이는 35-30=5예요', masked: [] })
    for (const s of ['2-2-50', '2-2-5.5', '2-2-005']) expect(own(s, '2205').text, s).toBe(s)
  })
  it('측정값·계산식은 자기 학번이 있어도 그대로 간다', () => {
    const s = '좌 240, 우 200, 축중 600이면 (240-200)/600*100 = 6.6%'
    for (const code of ['2211', '2205', 'D-01']) expect(own(s, code)).toEqual({ text: s, masked: [] })
  })
  it('가상 코드는 대소문자를 가리지 않고 그 글자 그대로일 때', () => {
    for (const s of ['D-01', 'd-01']) expect(own(`나 ${s}이야`, 'D-01'), s).toEqual({ text: '나 [가림]이야', masked: ['studentCode'] })
    for (const s of ['D-012', 'AD-01', 'D-02', 'D01']) expect(own(`나 ${s}`, 'D-01').text, s).toBe(`나 ${s}`)
  })
  it('코드의 특수 글자를 식으로 읽지 않는다', () => {
    expect(own('aXb a.b', 'a.b').text).toBe('aXb [가림]')
  })
  it('전화번호 안의 숫자는 전화번호로 가린다', () => {
    expect(own('010-2211-2211', '2211')).toEqual({ text: '[가림]', masked: ['phone'] })
  })
})

describe("'학번' 뒤 숫자 가림", () => {
  it('누구 것이든 숫자만 가린다(코드를 넘기지 않아도)', () => {
    for (const [s, out] of [['학번 2212', '학번 [가림]'], ['학번은 2212', '학번은 [가림]'], ['학번: 2212', '학번: [가림]'], ['학번2212', '학번[가림]'], ['제 학번이 22120이에요', '제 학번이 [가림]이에요']] as const) {
      expect(maskPersonalInfo(s), s).toEqual({ text: out, masked: ['studentNumber'] })
      expect(maskPersonalInfo(s, '2211'), s).toEqual({ text: out, masked: ['studentNumber'] })
    }
  })
  it('자기 학번이면 한 번만 가린다', () => {
    expect(maskPersonalInfo('학번 2211', '2211')).toEqual({ text: '학번 [가림]', masked: ['studentCode'] })
  })
  it('바로 뒤가 아니거나 자릿수가 다르거나 소수면 그대로', () => {
    for (const s of ['학번 말고 2212', '학번 221', '학번 221201', '학번 2212.5']) expect(maskPersonalInfo(s), s).toEqual({ text: s, masked: [] })
  })
})
