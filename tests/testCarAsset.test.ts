// 시험 차량 블렌더 모델 파일 점검: 앱이 기대하는 노드 이름, 외부 다운로드가 필요 없는 압축, 용량, 치수 판정
import { describe, expect, it } from 'vitest'
import { expectSelfContained, readGlb } from './helpers/glb'
import { TEST_CAR_SPEC, TEST_CAR_WHEELS, fitsTestCar } from '../src/scene/models/TestCarModel'

const glb = readGlb('test-car.glb')
const { j } = glb

describe('시험 차량 모델(test-car.glb)', () => {
  const names = j.nodes.map((n) => n.name)

  it('뿌리·차체·바퀴 4개 노드가 있다', () => {
    for (const n of ['TestCar', 'Body', ...TEST_CAR_WHEELS.front, ...TEST_CAR_WHEELS.rear]) expect(names).toContain(n)
  })

  it('바퀴 중심이 장면 코드와 같다(반지름 0.3, 축 ±1.2, 중심 x ±0.7, 앞 = -z)', () => {
    const at = (n: string) => j.nodes.find((x) => x.name === n)!.translation!
    for (const [n, x, z] of [['Wheel_FL', -0.7, -1.2], ['Wheel_FR', 0.7, -1.2], ['Wheel_RL', -0.7, 1.2], ['Wheel_RR', 0.7, 1.2]] as const) {
      const t = at(n)
      expect(t[0]).toBeCloseTo(x, 3); expect(t[1]).toBeCloseTo(0.3, 3); expect(t[2]).toBeCloseTo(z, 3)
    }
  })

  it('앱이 이름으로 찾는 재질이 있다: 강조 표시에 쓰는 차체색 Paint, 제동등 TailLight', () => {
    expect(j.materials!.map((m) => m.name).sort()).toEqual(['Paint', 'Surface', 'TailLight'])
  })

  it('파일 하나로 끝난다: meshopt만 쓰고 Draco가 없으며, 그림은 안에 든 webp뿐이고(바깥 주소 없음) 크기 상한을 넘지 않는다(태블릿·학교망)', () => {
    expectSelfContained(glb, { bytes: 775_000, images: 3, side: 1536 })
  })

  it('배치 차량 크기가 모델과 같을 때만 모델을 쓴다', () => {
    expect(fitsTestCar(TEST_CAR_SPEC)).toBe(true)
    expect(fitsTestCar({ w: 1.6, d: 3.6, h: 1.5 })).toBe(true)
    expect(fitsTestCar({ w: 1.7, d: 4.0, h: 1.5 })).toBe(false)
  })
})
