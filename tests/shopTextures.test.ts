// 함께 쓰는 무늬 그림(public/assets/textures): 못 받아도 장면이 멈추지 않고 무늬 없는 단색으로 나온다. 주소에는 버전 꼬리표가 붙는다
import { describe, expect, test, vi } from 'vitest'
import * as THREE from 'three'
import versions from '../src/data/assetVersions.json'
import { DETAILS, detailUniform } from '../src/scene/look/shopMaterials'

type Cb = { ok?: (t: THREE.Texture) => void; bad?: (e: unknown) => void; url: string }
const loader = () => { const c: Cb = { url: '' }; return { c, load: (url: string, ok: (t: THREE.Texture) => void, bad: (e: unknown) => void) => { c.url = url; c.ok = ok; c.bad = bad } } }
const px = (t: unknown) => [...((t as THREE.DataTexture).image.data as Uint8Array)]
const names = Object.keys(DETAILS) as Array<keyof typeof DETAILS>

describe.each(names)('무늬 %s', (name) => {
  test('버전 꼬리표가 붙은 주소로 부른다(1년 캐시에 묶이지 않게)', () => {
    const l = loader(); detailUniform(name, l.load)
    const key = `textures/${name}.webp` as keyof typeof versions
    expect(versions[key]).toMatch(/^[0-9a-f]{10}$/)
    expect(l.c.url).toContain(`assets/${key}?v=${versions[key]}`)
  })
  test('받는 동안과 못 받았을 때는 가운데 값 한 점짜리 그림이라 재질의 본래 색이 나온다', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}), l = loader(), u = detailUniform(name, l.load)
    expect(px(u.value)).toEqual([...DETAILS[name].neutral, 255]); expect(u.value.version).toBeGreaterThan(0)
    expect(() => l.c.bad!(new Error('404'))).not.toThrow()
    expect(px(u.value)).toEqual([...DETAILS[name].neutral, 255]); expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })
  test('받으면 같은 자리의 그림이 바뀐다(이미 만든 재질도 함께): 이어 붙고, 비스듬히 봐도 선명하다', () => {
    const l = loader(), u = detailUniform(name, l.load), t = new THREE.Texture()
    l.c.ok!(t)
    expect(u.value).toBe(t); expect(t.wrapS).toBe(THREE.RepeatWrapping); expect(t.wrapT).toBe(THREE.RepeatWrapping); expect(t.anisotropy).toBe(DETAILS[name].anisotropy)
  })
  test('불러오기 자체가 던져도 멈추지 않는다', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const u = detailUniform(name, () => { throw new Error('불러오기 없음') })
    expect(px(u.value)).toEqual([...DETAILS[name].neutral, 255]); warn.mockRestore()
  })
})

test('가운데 값: 얼룩은 0.5, 때·긁힘은 0(무늬 식에 넣으면 색이 거의 그대로다)', () => {
  expect(DETAILS['wall-detail'].neutral).toEqual([128, 0, 128]); expect(DETAILS['floor-detail'].neutral).toEqual([0, 0, 128]); expect(DETAILS['checker-detail'].neutral.slice(0, 2)).toEqual([128, 128])
})
