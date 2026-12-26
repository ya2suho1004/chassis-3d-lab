// 과제 패널이 도움 방식에 맞는 문구를 쓰는지(3자 검토 2026-12-26 가-2). 그릴 수 있는 것은 그려서, 누른 뒤에만 나오는 것은 소스로 본다(기존 방식).
import fs from 'node:fs'
import { describe, expect, test } from 'vitest'
import type { DifficultyMode, TaskRun } from '../src/domain/taskEngine'
import { answer, brakeToEnter, renderPanel, safe, step } from './helpers/recordRuns'

/** 제동력: 모터를 켜고 페달은 밟기 전 */
function brakeToMotor(mode: DifficultyMode): TaskRun {
  let r = step(answer(brakeToEnter(mode), 'axleWeight', '600'), 'axle')
  r = safe(step(r, 'mode'), 's-lift')
  r = step(step(r, 'lower'), 'motor')
  expect(r.completedSteps).toContain('motor')
  expect(r.completedSteps).not.toContain('press')
  return r
}
const gaugeLr = (html: string) => html.match(/<span>BRAKE L \/ R<\/span><b>([^<]*)<\/b>/)![1]

describe('계기 표시(모터를 켠 뒤)', () => {
  test('안내 없음은 측정 대기만', () => {
    const html = renderPanel(brakeToMotor('unguided'))
    expect(gaugeLr(html)).toBe('측정 대기')
    expect(html).not.toMatch(/페달을 밟으세요/)
  })
  test('안내 있음은 그대로', () => {
    expect(gaugeLr(renderPanel(brakeToMotor('guided')))).toBe('측정 대기 — 페달을 밟으세요')
  })
})

describe('누른 뒤 나오는 문구는 도움 방식을 넘겨 만든다', () => {
  const task = fs.readFileSync('src/screens/TaskScreen.tsx', 'utf8')
  test('확인·정지 단계·형식 오류', () => {
    expect(task).toContain("title: '주변 확인 완료', text: null, plain: liftConfirmedText(run.difficultyMode, done('read')) })")
    expect(task).toContain("title: '시동 OFF 확인', text: null, plain: engineConfirmedText(run.difficultyMode) })")
    expect(task).toContain('title: OFF_LABEL[action], text: null, plain: offSubText(run.difficultyMode, action) })')
    expect(task).toContain("title: '입력 형식 오류', text: null, plain: formatErrorText(res.reasonCode, isTurning) }, null)")
    expect(task).toContain("done('motor') ? gaugeWaitText(run.difficultyMode) : '---'")
  })
  test('화면 파일에 문구가 따로 남아 있지 않다', () => {
    expect(task).not.toMatch(/이제 상승할|이제 하강할|점검을 진행하세요|상승 전에 주변을|이제 차량을 뺄|산출·판정을 기록하세요|측정 대기|예: 240|예: 6\.6|예: 30/)
  })
})
