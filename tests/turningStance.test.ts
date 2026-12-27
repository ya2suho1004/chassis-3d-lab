// 최소회전반경 차: 앞바퀴가 측정판에 파묻히지 않고 얹혀 있는지, 꺾었을 때 바퀴·바늘이 맞는지, 눈금판이 공중에 떠 있지 않은지 실제 glb로 잰다
// (2026-12-28 MOON "작동 그림이 이상한 부분을 찾아 고쳐 달라").
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import lv1Raw from '../src/data/tasks/task.min-turning-radius.case-lv1.json'
import lv2Raw from '../src/data/tasks/task.min-turning-radius.case-lv2.json'
import type { ApprovedTask } from '../src/domain/types'
import { K3_FRONT_WHEEL, standK3, steeredRig } from '../src/scene/turningRig'
import { DIAL_Y, dialBaseGeometry } from '../src/scene/models/TurntableDial'
import { loadModel, lowest, topAt, worldPoints } from './helpers/scene'

const MM = 0.001
let k3: THREE.Group
beforeAll(async () => { k3 = await loadModel('k3.glb'); standK3(k3); k3.updateMatrixWorld(true) })
const node = (n: string) => k3.getObjectByName(n)!

describe('K3와 회전반경 측정판', () => {
  it.each([['Wheel_FL', 'left'], ['Wheel_FR', 'right']] as const)('앞바퀴(%s)가 측정판 위에 얹힌다(2 mm 안)', (w, side) => {
    const p = K3_FRONT_WHEEL[side], top = topAt(node('Turntables'), p.x, p.z)!
    expect(Math.abs(lowest(node(w)) - top) / MM).toBeLessThan(2)
  })
  it('뒷바퀴는 바닥에 그대로 있다(1 mm 안), 모델을 두 번 세워도 자세가 쌓이지 않는다', () => {
    standK3(k3); k3.updateMatrixWorld(true)
    for (const w of ['Wheel_RL', 'Wheel_RR']) expect(Math.abs(lowest(node(w))) / MM).toBeLessThan(1)
    expect(node('Wheel_FL').position.y).toBeCloseTo(0.358, 3)
  })
  it('차체도 앞바퀴만큼 들린다: 앞바퀴와 바퀴집 위쪽 사이가 처음 모델과 같다(3 mm 안)', async () => {
    const raw = await loadModel('k3.glb'), gap = (g: THREE.Object3D) => {
      const x = K3_FRONT_WHEEL.left.x - 0.09, z = K3_FRONT_WHEEL.left.z, tyre = worldPoints(g.getObjectByName('Wheel_FL')!).reduce((a, p) => Math.max(a, p.y), 0)
      return new THREE.Raycaster(new THREE.Vector3(x, tyre + 0.001, z), new THREE.Vector3(0, 1, 0)).intersectObject(g.getObjectByName('Body')!, true)[0]!.distance
    }
    expect(Math.abs(gap(k3) - gap(raw)) / MM).toBeLessThan(3)
  })
  it.each([['사례 1(좌회전)', lv1Raw, 1], ['사례 2(우회전)', lv2Raw, -1]] as const)('%s: 두 앞바퀴가 같은 쪽으로 꺾이고 안쪽 바퀴가 더 꺾이며, 바퀴 앞이 도는 쪽을 본다', (_, raw, sign) => {
    const r = steeredRig(raw as unknown as ApprovedTask)
    expect(Math.sign(r.leftDeg)).toBe(sign); expect(Math.sign(r.rightDeg)).toBe(sign)
    expect(Math.abs(sign > 0 ? r.leftDeg : r.rightDeg)).toBeGreaterThan(Math.abs(sign > 0 ? r.rightDeg : r.leftDeg))
    const front = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), (r.leftDeg * Math.PI) / 180)
    expect(Math.sign(-front.x)).toBe(sign) // 왼쪽 = 모델 −x
  })
  it('눈금판은 공중에 떠 있지 않다: 받침이 측정판 윗면에서 눈금판 바로 밑까지 이어진다', () => {
    const g = dialBaseGeometry(); g.computeBoundingBox()
    const b = g.boundingBox!, top = topAt(node('Turntables'), K3_FRONT_WHEEL.left.x, K3_FRONT_WHEEL.left.z)!
    expect((DIAL_Y + b.min.y - top) / MM).toBeLessThan(0.5)
    expect(b.max.y).toBeLessThan(0); expect(b.max.y / MM).toBeGreaterThan(-2)
  })
})
