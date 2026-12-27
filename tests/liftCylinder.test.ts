// 가위형 리프트의 유압 실린더: 오르내리는 내내 두 핀에 붙어 있고, 막대는 통 안에서만 드나들며, 다른 부품을 뚫지 않는지 실제 glb로 잰다.
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { SCISSOR, cylinderPose, poseScissor, scissorParts, type ScissorParts } from '../src/scene/models/ScissorLiftModel'
import { loadModel, worldPoints } from './helpers/scene'

const MM = 0.001, SIDES = [0, 1] as const
const TOPS = Array.from({ length: 25 }, (_, i) => SCISSOR.restTop + ((SCISSOR.raisedTop - SCISSOR.restTop) * i) / 24)
let lift: THREE.Group, p: ScissorParts
beforeAll(async () => { lift = await loadModel('scissor-lift.glb'); p = scissorParts(lift) })
const pose = (top: number) => { poseScissor(p, top); lift.updateMatrixWorld(true) }

/** 핀 자리를 지나는 동서 방향 막대(핀)가 물체 o에 있는가: 핀 중심에서 위·아래·남·북으로 본 겉면이 모두 20 mm 안 */
function pinAt(o: THREE.Object3D, at: THREE.Vector3): boolean {
  return [[0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].every((d) => { const h = new THREE.Raycaster(at, new THREE.Vector3(...d as [number, number, number])).intersectObject(o, true)[0]; return !!h && h.distance < 20 * MM })
}
/** 중심선 가까이(|x − cx| < 60 mm) 지나는 삼각형만 */
function trianglesNear(o: THREE.Object3D, cx: number): THREE.Triangle[] {
  const out: THREE.Triangle[] = []
  o.traverse((q) => { const m = q as THREE.Mesh; if (!m.isMesh) return
    const pos = m.geometry.attributes.position!, ix = m.geometry.index!
    const v = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, ix.getX(i)).applyMatrix4(m.matrixWorld)
    for (let i = 0; i < ix.count; i += 3) { const t = new THREE.Triangle(v(i), v(i + 1), v(i + 2)), x = [t.a.x - cx, t.b.x - cx, t.c.x - cx]; if (Math.min(...x) < 0.06 && Math.max(...x) > -0.06) out.push(t) } })
  return out
}

describe('리프트 유압 실린더', () => {
  it('통과 막대가 좌우로 있다', () => { expect(p.cylinders).toHaveLength(2); expect(p.rods).toHaveLength(2) })

  it('오르내리는 내내 통 밑은 바닥틀의 핀에, 막대 끝은 위 다리의 핀에 붙어 있다', () => {
    const base = lift.getObjectByName('Base')!
    for (const top of TOPS) { pose(top)
      for (const k of SIDES) {
        const lo = p.cylinders[k]!.getWorldPosition(new THREE.Vector3()), hi = p.rods[k]!.getWorldPosition(new THREE.Vector3())
        expect(pinAt(base, lo), `아래 핀 ${top}`).toBe(true)
        expect(pinAt(p.armTop[k]!, hi), `위 핀 ${top}`).toBe(true)
        const inArm = p.armTop[k]!.worldToLocal(hi.clone())
        expect(inArm.distanceTo(new THREE.Vector3(0, -SCISSOR.cyl.below, -SCISSOR.cyl.along))).toBeLessThan(0.1 * MM)
        expect(lo.distanceTo(hi)).toBeCloseTo(cylinderPose(top).length, 5)
      } }
  })

  it('통과 막대가 한 줄이고, 막대 안쪽 끝이 늘 통 안에 있다(다 뻗어도 100 mm 넘게 물려 있다)', () => {
    for (const top of TOPS) { pose(top)
      for (const k of SIDES) {
        const toBarrel = p.cylinders[k]!.matrixWorld.clone().invert(), local = worldPoints(p.rods[k]!).map((q) => q.applyMatrix4(toBarrel))
        const end = Math.min(...local.map((q) => -q.z)), barrel = Math.max(...worldPoints(p.cylinders[k]!).map((q) => -q.applyMatrix4(toBarrel).z))
        expect(end).toBeGreaterThan(35 * MM); expect(barrel - end).toBeGreaterThan(100 * MM)
        for (const q of local) expect(Math.hypot(q.x, q.y)).toBeLessThan(40 * MM)
      } }
  })

  it('통과 막대가 다리·발판·바닥틀·바닥을 뚫지 않는다(핀 둘레 밖에서 틈 3 mm 이상)', () => {
    for (const top of TOPS) { pose(top)
      for (const k of SIDES) {
        const lo = p.cylinders[k]!.getWorldPosition(new THREE.Vector3()), hi = p.rods[k]!.getWorldPosition(new THREE.Vector3()), len = lo.distanceTo(hi)
        const near = [lift.getObjectByName('Base')!, p.runways[k]!, p.armBase[k]!, p.armTop[k]!].flatMap((o) => trianglesNear(o, lo.x)), c = new THREE.Vector3()
        for (let s = 0.06; s <= len - 0.04; s += 0.01) {
          const at = lo.clone().lerp(hi, s / len), r = (s > SCISSOR.cyl.barrel ? 20 : s > SCISSOR.cyl.barrel - 0.05 ? 41 : 38) * MM // 막대 · 마개 · 통
          expect(at.y - r).toBeGreaterThan(3 * MM)
          for (const t of near) { const d = t.closestPointToPoint(at, c).distanceTo(at); if (d < r + 3 * MM) expect.fail(`발판 ${top.toFixed(2)} 실린더 ${s.toFixed(2)} m 자리: 틈 ${((d - r) / MM).toFixed(1)} mm`) }
        }
      } }
  })
})
