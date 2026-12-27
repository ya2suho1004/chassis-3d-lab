// 게임 화면에서 과제를 하다 기본 화면으로 바꾸면 과제 칸이 통째로 안 보이던 문제(2026-12-27, 나-2를 화면으로 확인하다 찾음).
// 길 안내 화살표는 GoalBeacon이 요소의 style을 직접 바꾼다(숨길 때 visibility·opacity). 게임 화면과 기본 화면은 같은 <main>의 둘째 칸이 모두 <div>라
// React가 화살표 요소를 기본 화면의 .labgrid로 돌려 썼고, 직접 넣은 '안 보임'은 React가 모르므로 그대로 남았다.
// 브라우저 없이 도는 시험이라 원본 글로 지킨다. 화면에서의 앞뒤는 배포 안내 70절에 적었다.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []))
const lab = readFileSync('src/screens/LabScreen.tsx', 'utf8')

describe('모양을 직접 바꾸는 요소는 다른 화면의 칸으로 돌려 쓰지 않는다', () => {
  test('길 안내 화살표에는 고유 key가 있고, 그 key는 이 화살표에만 쓴다', () => {
    const tags = lab.match(/<div [^>]*className="g-goalarrow"[^>]*>/g) ?? []
    expect(tags).toHaveLength(1)
    expect(tags[0]).toContain('ref={goalArrow}')
    expect(tags[0]).toContain('key="goal-arrow"')
    expect(lab.match(/key="goal-arrow"/g)).toHaveLength(1)
  })

  test('요소의 style을 직접 바꾸는 곳은 GoalBeacon뿐이다 — 새로 생기면 그 요소에도 key가 필요한지 본다', () => {
    const direct = files('src').filter((f) => /\.style\.\w+ = |\.style\.setProperty\(|\.style\.cssText/.test(readFileSync(f, 'utf8')))
    expect(direct).toEqual(['src/scene/feel/GoalBeacon.tsx'])
  })
})
