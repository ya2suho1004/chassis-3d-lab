// 백래시 연습에서 다이얼 게이지를 대는 법(정비 지침서: 이빨 바깥쪽 끝에, 이빨 면과 직각으로, 옆 이빨에 닿지 않게).
// 실제 glb 두 개를 앱과 같은 자리에 놓고 잰다. 모델이나 자리를 바꾸다 막대가 기어를 뚫으면 여기서 걸린다(2026-12-28 MOON 지적, 결정 D65).
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { FREE_LIMIT, backlashTravel, initialBacklashState, type BacklashCase, type BacklashState } from '../src/scene/backlash'
import { GAUGE_YAW, gaugeRootInRig, pinionAngle, ringAngle } from '../src/scene/BacklashRig'

const load = async (f: string): Promise<THREE.Group> => {
  const b = readFileSync(new URL(`../public/assets/models/${f}`, import.meta.url))
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '')
  g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).side = THREE.DoubleSide })
  return g.scene
}
const c: BacklashCase = { bl: 0.2, preload: 1 }
const MM = 0.001
let car: THREE.Group, gauge: THREE.Group, rest = 0

/** 앱과 같은 자리에 놓고, 막대 끝·막대 방향(기어 쪽)을 장면 좌표로 돌려준다 */
function pose(st: BacklashState) {
  gauge.position.copy(gaugeRootInRig(c.preload)); gauge.rotation.y = GAUGE_YAW
  gauge.getObjectByName('Spindle')!.position.y = rest + backlashTravel(st, c) * MM
  car.getObjectByName('RingGear')!.rotation.x = ringAngle(st, c)
  car.getObjectByName('Pinion')!.rotation.z = pinionAngle(st)
  car.updateMatrixWorld(true); gauge.updateMatrixWorld(true)
  const tip = gauge.getObjectByName('Spindle')!.getWorldPosition(new THREE.Vector3())
  const dir = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), GAUGE_YAW)
  return { tip, dir }
}
/** 막대 둘레(반지름 r mm)를 따라 from~to mm(막대 끝에서 게이지 쪽) 사이에 걸리는 부품 이름 */
function blockers(st: BacklashState, r: number, from: number, to: number): string[] {
  const { tip, dir } = pose(st), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3().crossVectors(dir, up), hit = new Set<string>()
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 2 * Math.PI
    const o = tip.clone().addScaledVector(dir, -to * MM).addScaledVector(up, r * Math.sin(a) * MM).addScaledVector(side, r * Math.cos(a) * MM)
    for (const h of new THREE.Raycaster(o, dir, 0, (to - from) * MM).intersectObject(car, true)) { let n: THREE.Object3D | null = h.object; while (n && !/RingGear|Pinion|Housing|Stand/.test(n.name)) n = n.parent; hit.add(n?.name ?? h.object.name) }
  }
  return [...hit]
}
const state = (s: number, p = 0): BacklashState => ({ s, p, push: 0, held: p === 0 })
/** 틈 가운데, 양쪽 끝, 피니언을 안 잡고 끝까지 민 두 자리 */
const STATES: Array<[string, BacklashState]> = [
  ['틈 가운데', initialBacklashState(c)], ['한쪽 끝', state(0)], ['반대쪽 끝', state(c.bl)],
  ['같이 돌려 끝까지', state(FREE_LIMIT + c.bl, FREE_LIMIT)], ['같이 돌려 반대로 끝까지', state(-FREE_LIMIT, -FREE_LIMIT)],
]

beforeAll(async () => {
  [car, gauge] = await Promise.all([load('diff-carrier.glb'), load('dial-gauge-b.glb')])
  rest = gauge.getObjectByName('Spindle')!.position.y
})

describe('백래시 연습: 게이지를 대는 자리', () => {
  it.each(STATES)('막대가 어떤 부품도 뚫지 않는다 — %s', (_, st) => {
    expect(blockers(st, 1.6, 3, 45), '연장 막대').toEqual([])
    expect(blockers(st, 2.6, 41, 58), '측정축').toEqual([])
    expect(blockers(st, 4, 58, 72), '스템').toEqual([])
  })
  it('막대와 옆 이빨 사이가 1 mm 넘게 떨어져 보인다', () => {
    expect(blockers(initialBacklashState(c), 2.6, 3, 45)).toEqual([])
  })
  it.each(STATES)('기어가 움직이면 막대 끝이 이빨 면을 따라간다(0.1 mm 안) — %s', (_, st) => {
    const { tip, dir } = pose(st)
    const h = new THREE.Raycaster(tip.clone().addScaledVector(dir, -4 * MM), dir, 0, 0.02).intersectObject(car.getObjectByName('RingGear')!, true)[0]
    expect(h, '막대 앞에 이빨이 있다').toBeDefined()
    expect(Math.abs(h!.distance / MM - 4)).toBeLessThan(0.1)
  })
  it('이빨 면과 직각이고(3도 안), 이빨 바깥쪽 끝 5 mm 안에 닿는다', () => {
    const { tip, dir } = pose(initialBacklashState(c)), ring = car.getObjectByName('RingGear')!
    const h = new THREE.Raycaster(tip.clone().addScaledVector(dir, -4 * MM), dir, 0, 0.02).intersectObject(ring, true)[0]!
    const n = h.face!.normal.clone().transformDirection(h.object.matrixWorld)
    expect((Math.acos(Math.min(1, Math.abs(n.dot(dir)))) * 180) / Math.PI).toBeLessThan(3)
    const axis = ring.getWorldPosition(new THREE.Vector3()), r = Math.hypot(tip.y - axis.y, tip.z - axis.z) / MM
    expect(r).toBeGreaterThan(100); expect(r).toBeLessThan(105)
  })
})
