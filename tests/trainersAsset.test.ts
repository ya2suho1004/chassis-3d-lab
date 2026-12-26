// 변속기 시뮬레이터·쇽업소버 분해 장비 블렌더 모델 점검: 노드, 압축, 용량, 치수(앱 상수 = 블렌더 스크립트 상수), 배치 자리 맞춤
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { expectSelfContained, readGlb } from './helpers/glb'
import raw from '../src/data/layout/layout.dev-provisional.json'
import { loadSceneLayout } from '../src/scene/layoutModel'
import { SHOCK_STAND, TRANSMISSION_SIMULATOR, fitsShockStand, fitsTransmissionSimulator } from '../src/scene/models/TrainersModel'

const layout = loadSceneLayout(raw)

/** 스크립트의 `A, B, C = 1, 2, 3` 줄에서 값 읽기 */
function tuple(script: string, names: string): number[] {
  const m = script.match(new RegExp(`^${names.replace(/ /g, '\\s*')}\\s*=\\s*([^#\\n]+)`, 'm'))
  if (!m) throw new Error(`스크립트에 ${names} 없음`)
  return m[1]!.split(',').map((x) => Number(x.trim()))
}

const cases = [
  { file: 'transmission-simulator.glb', root: 'TransmissionSimulator', script: 'build_transmission_simulator.py' },
  { file: 'shock-stand.glb', root: 'ShockStand', script: 'build_shock_stand.py' },
]

describe.each(cases)('$file', ({ file, root }) => {
  const glb = readGlb(file)
  const { j } = glb
  it('뿌리·몸체 노드가 있다', () => {
    const names = j.nodes.map((n) => n.name)
    expect(names).toContain(root); expect(names).toContain('Body')
  })
  it('파일 하나로 끝난다: meshopt만 쓰고 Draco가 없으며, 그림은 안에 든 webp뿐이고(바깥 주소 없음) 크기 상한을 넘지 않는다', () => {
    expectSelfContained(glb, { bytes: 240_000, images: 3, side: 512 })
  })
})

describe('치수와 배치 자리', () => {
  it('앱 상수가 블렌더 스크립트 상수와 같다', () => {
    const sim = readFileSync(new URL('../scripts/blender/build_transmission_simulator.py', import.meta.url), 'utf8')
    const shock = readFileSync(new URL('../scripts/blender/build_shock_stand.py', import.meta.url), 'utf8')
    expect(tuple(sim, 'W, D, H')).toEqual([TRANSMISSION_SIMULATOR.w, TRANSMISSION_SIMULATOR.d, TRANSMISSION_SIMULATOR.h])
    expect(tuple(shock, 'BASE_R, H')).toEqual([SHOCK_STAND.baseR, SHOCK_STAND.h])
  })
  it('지금 배치 자리에 들어간다', () => {
    const sim = layout.equipment.find((e) => e.id === 'transmission-simulator-01')!
    const shock = layout.equipment.find((e) => e.id === 'shock-absorber-stand-01')!
    expect(fitsTransmissionSimulator(sim)).toBe(true)
    expect(fitsShockStand(shock)).toBe(true)
  })
  it('자리가 좁으면 코드 모델로 돌아간다', () => {
    expect(fitsTransmissionSimulator({ w: 1.5, d: 2.3 })).toBe(false)
    expect(fitsShockStand({ w: 0.5, d: 1.5 })).toBe(false)
  })
})
