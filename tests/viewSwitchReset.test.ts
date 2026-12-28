// 게임 화면과 기본 화면·도식을 오갈 때(2026-12-27): 3D 장면이 새로 만들어지고 학생은 시작점(교관 옆)으로 돌아간다.
// 앞 장면에서 카메라를 쥐던 상태가 남으면 새 장면이 뜨자마자 대화·가까이 보기 카메라가 켜져 학생이 숨고,
// 그 카메라가 '돌아갈 자리'를 자리 잡기 전에 기억해 닫은 뒤 벽을 비춘다. 그래서 바뀌는 순간 모두 푼다.
import fs from 'node:fs'
import { describe, expect, test } from 'vitest'

const read = (p: string) => fs.readFileSync(p, 'utf8')
const lab = read('src/screens/LabScreen.tsx')
const scene = read('src/scene/LabScene.tsx')
/** 화면이 바뀐 것을 알아채고 상태를 푸는 묶음 */
const reset = lab.match(/if \(sceneUi !== gameUi\) \{([\s\S]*?)\n {2}\}/)?.[1] ?? ''

describe('화면을 바꾸면 카메라를 쥐던 상태를 푼다', () => {
  test('바뀐 것을 기억하는 상태가 있고, 새 장면을 그리기 전에(효과가 아니라 그리는 중에) 푼다', () => {
    expect(lab).toContain('const [sceneUi, setSceneUi] = useState(gameUi)')
    expect(reset).toContain('setSceneUi(gameUi)')
    expect(lab.indexOf('if (sceneUi !== gameUi)')).toBeGreaterThan(lab.indexOf('const gameUi = '))
    expect(lab.indexOf('if (sceneUi !== gameUi)')).toBeLessThan(lab.indexOf('if (gameUi) {'))
  })

  test('교관 대화와 걸어간 뒤 열릴 대화 예약', () => {
    expect(reset).toContain('setNpcOpen(false)')
    expect(reset).toContain('setTalkOnArrive(false)')
  })

  test('계기·측정판 가까이 보기와 연습 다섯(엔드플레이·톤휠·두께는 rangeOpen 하나)', () => {
    expect(reset).toContain('setCloseUp(false)')
    expect(reset).toContain('setTtSide(null)')
    expect(reset).toContain('setDiscOpen(false)')
    expect(reset).toContain('setBlOpen(false)')
    expect(reset).toContain('setRangeOpen(null)')
  })

  test('장면에서 카메라를 쥐는 것은 이 여덟뿐이다 — 늘리면 위 묶음에도 더한다', () => {
    expect(scene).toContain('const camBusy = npcTalking || panelCloseUp || discOpen || blOpen || epOpen || toneOpen || thickOpen || ttOpen\n')
  })
})
