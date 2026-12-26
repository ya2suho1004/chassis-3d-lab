// 휠 밸런서·타이어 탈착기 블렌더 모델 점검: 노드, 압축, 용량, 앱 치수 상수 = 블렌더 스크립트 상수
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { expectSelfContained, readGlb } from './helpers/glb'
import raw from '../src/data/layout/layout.dev-provisional.json'
import { loadSceneLayout } from '../src/scene/layoutModel'
import { TIRE_CHANGER, WHEEL_BALANCER, fitsTireChanger, fitsWheelBalancer } from '../src/scene/models/ShopMachinesModel'

function load(glb: string, py: string) {
  const script = readFileSync(new URL(`../scripts/blender/${py}`, import.meta.url), 'utf8')
  const m = script.match(/^W,\s*D,\s*H\s*=\s*([^#\n]+)/m)
  if (!m) throw new Error(`${py}에 W, D, H 없음`)
  return { file: readGlb(glb), whd: m[1]!.split(',').map((x) => Number(x.trim())) }
}

const layout = loadSceneLayout(raw)
const cases = [
  { name: '휠 밸런서', glb: 'wheel-balancer.glb', py: 'build_wheel_balancer.py', root: 'WheelBalancer', spec: WHEEL_BALANCER, id: 'wheel-balancer-01' },
  { name: '타이어 탈착기', glb: 'tire-changer.glb', py: 'build_tire_changer.py', root: 'TireChanger', spec: TIRE_CHANGER, id: 'tire-changer-01' },
] as const

describe.each(cases)('$name 모델($glb)', ({ glb, py, root, spec }) => {
  const { file, whd } = load(glb, py)
  it('뿌리·몸체·도는 부분 노드가 있다', () => {
    const names = file.j.nodes.map((n) => n.name)
    expect(names).toContain(root); expect(names).toContain('Body'); expect(names).toContain(spec.spinNode)
  })
  it('파일 하나로 끝난다: meshopt만 쓰고 Draco가 없으며, 그림은 안에 든 webp뿐이고(바깥 주소 없음) 크기 상한을 넘지 않는다', () => {
    expectSelfContained(file, { bytes: 225_000, images: 3, side: 512 })
  })
  it('앱 치수 상수가 블렌더 스크립트와 같다', () => {
    expect(whd).toEqual([spec.w, spec.d, spec.h])
  })
})

describe('배치와 맞을 때만 모델을 쓴다', () => {
  it('지금 배치(밸런서 1.4×1.4×1.2, 탈착기 1.4×1.7)에 맞는다', () => {
    const b = layout.equipment.find((e) => e.id === 'wheel-balancer-01')!
    const c = layout.equipment.find((e) => e.id === 'tire-changer-01')!
    expect(fitsWheelBalancer(b)).toBe(true)
    expect(fitsTireChanger(c)).toBe(true)
  })
  it('크기가 다르면 코드 모델', () => {
    expect(fitsWheelBalancer({ w: 1.0, d: 1.4, h: 1.2 })).toBe(false)
    expect(fitsTireChanger({ w: 1.4, d: 1.2 })).toBe(false)
  })
})
