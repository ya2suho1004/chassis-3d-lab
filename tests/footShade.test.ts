// 사람 발밑 그늘(설계 2026-12-26-realistic-equipment-look §5): 바닥에 비친 형광등이 발밑을 덮으면 사람이 떠 보인다. 그늘이 비침까지 눌러야 한다
import fs from 'node:fs'
import { describe, expect, test } from 'vitest'
import { FOOT_SHADE_Y, footShadeAt, footShadeTexture } from '../src/scene/look/footShade'

describe('발밑 그늘', () => {
  test('두 발이 놓이는 가운데(그늘 반지름의 0.35까지)는 비친 형광등(화면 밝기 1)을 바닥색보다 어둡게 누를 만큼 짙다', () => {
    // 판은 바닥 위에 섞여 그려진다: 남는 밝기 = 1 - 짙기. 초록 바닥의 화면 밝기는 약 0.35
    for (const r of [0, 0.1, 0.2, 0.35]) expect(1 - footShadeAt(0.5 + r / 2, 0.5)).toBeLessThan(0.35)
  })
  test('바깥으로 갈수록 옅어져 가장자리에서 0(둥근 판의 경계가 보이지 않는다)', () => {
    let prev = 1
    for (let i = 0; i <= 20; i++) { const a = footShadeAt(0.5 + i / 40, 0.5); expect(a).toBeLessThanOrEqual(prev); prev = a }
    expect(footShadeAt(1, 0.5)).toBe(0); expect(footShadeAt(0, 0)).toBe(0); expect(footShadeAt(0.5 + 0.47, 0.5)).toBeLessThan(0.03)
  })
  test('그림은 한 장을 함께 쓰고 그래픽 장치로 올라간다', () => {
    const t = footShadeTexture()
    expect(footShadeTexture()).toBe(t); expect(t.version).toBeGreaterThan(0)
    const d = t.image.data as Uint8Array, n = t.image.width
    expect(d[3]).toBe(0); expect(d[((n / 2) * n + n / 2) * 4 + 3]).toBeGreaterThan(180)
  })
  test('바닥에 깔리는 것들보다 위에 놓인다(구운 그림자 0.006, 바닥 칠 0.004)', () => {
    expect(FOOT_SHADE_Y).toBeGreaterThan(0.006)
    expect(fs.readFileSync('src/scene/look/FloorShadowBake.tsx', 'utf8')).toMatch(/, 0\.006, /)
    const scene = fs.readFileSync('src/scene/LabScene.tsx', 'utf8')
    expect(scene).toMatch(/position-y=\{FOOT_SHADE_Y\} material=\{mat\} renderOrder=\{2\}/)
    expect(scene).not.toMatch(/createRadialGradient/)
  })
})
