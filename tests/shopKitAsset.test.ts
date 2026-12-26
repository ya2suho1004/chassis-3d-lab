// 실습장 가구 묶음(shop-kit.glb) 점검: 지금 배치의 작업대마다 맞는 노드가 있는지, 압축·그림·용량
import { describe, expect, it } from 'vitest'
import { expectSelfContained, readGlb } from './helpers/glb'
import raw from '../src/data/layout/layout.dev-provisional.json'
import { loadSceneLayout } from '../src/scene/layoutModel'
import { benchNode } from '../src/scene/models/ShopKitModel'

const glb = readGlb('shop-kit.glb')
const names = glb.j.nodes.map((n) => n.name)
const layout = loadSceneLayout(raw)

describe('가구 묶음(shop-kit.glb)', () => {
  it('지금 배치의 작업대 치수마다 노드가 있다(없으면 그 작업대만 코드 모델로 그려져 섞여 보인다)', () => {
    const benches = layout.equipment.filter((e) => e.kind === 'bench' && !/simulator|balancer|changer/.test(e.id))
    expect(benches).toHaveLength(7)
    for (const e of benches) expect(names, e.id).toContain(benchNode(e.w, e.d, e.h))
    // 부품을 올려 둔 작업대는 상판 치수에 맞춘 부품 묶음도 있어야 한다
    for (const e of benches.filter((b) => b.id.includes('parts'))) expect(names, e.id).toContain(`Load_parts_${Math.round(e.w * 100)}x${Math.round(e.d * 100)}`)
  })
  it('변속기 짐·분해 스탠드·기록 책상 노드가 있다', () => {
    for (const n of ['Load_transmission', 'Stand_lining', 'Stand_prop', 'Desk']) expect(names).toContain(n)
  })
  it('파일 하나로 끝난다: meshopt만 쓰고 Draco가 없으며, 그림은 안에 든 webp뿐이고(바깥 주소 없음) 크기 상한을 넘지 않는다', () => {
    expectSelfContained(glb, { bytes: 880_000, images: 3, side: 1024 })
  })
})
