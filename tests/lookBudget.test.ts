// 겉모습 부담 기준(설계 2026-12-26-realistic-equipment-look §4): 학교 태블릿이 받는 양과 그래픽 메모리를 파일에서 직접 계산해, 넘으면 실패한다
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readGlb, textureMB, webpSize } from './helpers/glb'

const MODELS = new URL('../public/assets/models/', import.meta.url), TEXTURES = new URL('../public/assets/textures/', import.meta.url)
const models = readdirSync(MODELS).filter((f) => f.endsWith('.glb')).map((f) => ({ f, ...readGlb(f) }))
const textures = readdirSync(TEXTURES).filter((f) => !f.startsWith('.')).map((f) => { const b = readFileSync(new URL(f, TEXTURES)); return { f, bytes: b.length, ...webpSize(b) } })
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

/** 코드로 그리는 그림(바깥 바닥 칠·표지판·계기 화면·이웃 구역 등)의 그래픽 메모리. 장면에서 잰 값(2026-12-26, 품질 낮음)이고, 이 그림들을 늘리면 다시 재서 고친다 */
const CODE_DRAWN_MB = 23.6
/** 설계 §4의 기준 */
const LIMIT = { textureMB: 110, bakedModelBytes: 5.5e6 } as const

describe('품질 낮음의 부담 기준', () => {
  it('장면 그림의 그래픽 메모리가 110 MB를 넘지 않는다(모델 그림 + 함께 쓰는 무늬 + 코드로 그리는 그림)', () => {
    const inModels = sum(models.flatMap((m) => m.images.map((i) => textureMB(i.w, i.h)))), shared = sum(textures.map((t) => textureMB(t.w, t.h)))
    expect(inModels).toBeGreaterThan(20)
    expect(inModels + shared + CODE_DRAWN_MB).toBeLessThanOrEqual(LIMIT.textureMB)
  })
  it('표면을 구운 장비·가구 모델의 내려받는 양이 5.5 MB를 넘지 않는다(사람과 계측부 모델은 그림이 없고 바뀌지 않았다)', () => {
    const baked = models.filter((m) => m.images.length > 0)
    expect(baked).toHaveLength(12)
    expect(sum(baked.map((m) => m.buf.length))).toBeLessThanOrEqual(LIMIT.bakedModelBytes)
  })
  it('사람·다이얼 게이지·연습 장치에는 그림을 넣지 않는다(계측부는 그대로 둔다)', () => {
    for (const m of models.filter((x) => /^(character|dial-gauge|disc-fixture|diff-carrier|micrometer|mt-endplay|tone-wheel)/.test(x.f))) expect(m.images, m.f).toHaveLength(0)
  })
  it('함께 쓰는 무늬는 webp 셋뿐이고 합이 0.12 MB 이하다', () => {
    expect(textures.map((t) => t.f).sort()).toEqual(['checker-detail.webp', 'floor-detail.webp', 'wall-detail.webp'])
    expect(sum(textures.map((t) => statSync(new URL(t.f, TEXTURES)).size))).toBeLessThanOrEqual(120_000)
  })
})
