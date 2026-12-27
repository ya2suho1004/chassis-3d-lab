// 학생 화면 문구(2026-12-26 3자 검토 나-10~16, 결정 D60, 고친 목록 docs/review/2026-12-27_학생화면_문구안.md)
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { STUDENT_FILES, screenTexts } from './helpers/screenText'
import { codeLabel, feedbackFor, listTasks } from '../src/app/session'
import { safetyIssueText } from '../src/app/resultLabels'

const all = STUDENT_FILES.flatMap((f) => screenTexts(f).map((t) => ({ at: `${f}:${t.line}`, text: t.text })))
const having = (re: RegExp) => all.filter((t) => re.test(t.text)).map((t) => `${t.at} ${t.text}`)

describe('학생 화면 문구는 해요체이고 같은 것을 같은 말로 부른다', () => {
  it('글을 제대로 뽑는다', () => {
    expect(all.length).toBeGreaterThan(300)
    expect(having(/교관 검사 받기/).length).toBeGreaterThan(0)
  })
  it('“~습니다”로 끝나는 문장이 없다', () => { expect(having(/니다(?![가-힣])/)).toEqual([]) })
  it('NPC·수령·접근점·탭·최초·확정·초안을 쓰지 않는다', () => {
    expect(having(/NPC|수령|접근점|탭(?!리)|최초|확정|초안/)).toEqual([])
  })
  it('개발용 기호가 없다', () => {
    expect(having(/layoutConfirmed|개발용|recordId|교사 확인 \d|\(U1\)|비채점|🎥|주황색/)).toEqual([])
  })
})

describe('기호로 나오던 자리를 학생이 아는 말로 채운다', () => {
  const turning = listTasks().filter((t) => t.taskId === 'min-turning-radius')
  it('조향각을 틀리면 틀린 칸의 좌·우가 나온다', () => {
    expect(turning).toHaveLength(2)
    for (const t of turning) {
      expect(feedbackFor(t, 'wrong_reading', 'leftAngle')!.what).toBe('입력한 좌 조향각이 측정판 표시와 다릅니다.')
      expect(feedbackFor(t, 'wrong_reading', 'rightAngle')!.what).toBe('입력한 우 조향각이 측정판 표시와 다릅니다.')
    }
  })
  it('어느 과제의 설명에도 괄호 빈칸이나 확인 번호가 남지 않는다', () => {
    for (const t of listTasks()) for (const key of Object.keys(t.feedback)) for (const item of [undefined, 'leftAngle', 'rightAngle']) {
      const f = feedbackFor(t, key, item)!
      expect(`${f.what} ${f.why} ${f.how}`).not.toMatch(/\[[^\]]*\/[^\]]*\]|교사 확인|\bs-[a-z]+/)
    }
  })
  it('교관 검사의 안전 조건은 이름으로 나온다', () => {
    expect(safetyIssueText('s-exit')).toBe('차량 빼기 전 정지 확인: 아직 안 됐어요')
    expect(readFileSync('src/screens/TaskScreen.tsx', 'utf8')).toMatch(/i\.kind === 'safety' \? safetyIssueText\(i\.conditionId\)/)
  })
  it('학번으로 들어오면 학번, 전문가 검토용은 가상 코드라고 부른다', () => {
    expect(codeLabel({ sessionCode: 'CLS-L5', anonymousStudentCode: '2211' })).toBe('학번 2211')
    expect(codeLabel({ sessionCode: 'REH-L5', anonymousStudentCode: 'D-01' })).toBe('가상 코드 D-01')
  })
})

describe('사실과 맞는 안내', () => {
  it('이어 하기: 장비는 하던 상태 그대로다(결정 D59)', () => {
    const t = screenTexts('src/screens/ResumeScreen.tsx').map((x) => x.text).join(' ')
    expect(t).toContain('장비는 하던 상태 그대로예요')
    expect(t).not.toContain('정지 상태')
  })
  it('기록 없이 하기에서는 저장된다고 말하지 않는다', () => {
    expect(readFileSync('src/screens/LabScreen.tsx', 'utf8')).toMatch(/\{!noRecord && <p className="small">과제를 받으면 하는 일이 이 기기에 저장돼요\.<\/p>\}/)
  })
})
