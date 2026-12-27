// 제동력 시험기 움직임: 실제 glb 두 개를 앱과 같은 자리에 놓고, 바퀴가 뜨거나 파묻히지 않는지·롤러와 맞물려 도는지·가는 쪽으로 구르는지 잰다
// (2026-12-28 MOON "작동 그림이 이상한 부분을 찾아 고쳐 달라").
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import rawLayout from '../src/data/layout/layout.dev-provisional.json'
import { BRAKE_RIG, OUTSIDE_DISTANCE, brakeBody, carStance, rollerDrive, wheelRoll } from '../src/scene/brakeRig'
import { loadSceneLayout, vehiclePlacement } from '../src/scene/layoutModel'
import { loadModel, lowest, worldPoints } from './helpers/scene'

const MM = 0.001
const layout = loadSceneLayout(rawLayout)
const testerAt = layout.equipment.find((e) => e.id === 'brake-tester-01')!
const DIRS = ['north', 'south'] as const
let tester: THREE.Group, car: THREE.Group, pride: THREE.Group

/** 장면(LabScene BrakeRig)과 같은 순서로 놓는다: 자리·방향 → 자세(차 지역) → 모델 */
function pose(dir: (typeof DIRS)[number], away: number, lift: number) {
  const v = vehiclePlacement(layout, dir), theta = (v.rotation * Math.PI) / 180
  const at = new THREE.Group(), turn = new THREE.Group(), st = new THREE.Group()
  at.position.set(v.x - Math.sin(theta) * away, 0, v.z - Math.cos(theta) * away); turn.rotation.y = theta
  const s = carStance(away, lift)
  st.position.set(0, s.y, s.z); st.rotation.x = s.pitch
  at.add(turn); turn.add(st); st.add(car)
  tester.position.set(testerAt.x, 0, testerAt.z)
  for (const n of ['Lift_L', 'Lift_R']) tester.getObjectByName(n)!.position.y = lift - 0.02
  at.updateMatrixWorld(true); tester.updateMatrixWorld(true)
  return { theta, wheel: (n: string) => car.getObjectByName(n)! }
}
const centre = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())

beforeAll(async () => { [tester, car, pride] = await Promise.all([loadModel('brake-tester.glb'), loadModel('test-car.glb'), loadModel('pride.glb')]) })

describe.each(DIRS)('시험 차량 자세(%s)', (dir) => {
  it.each([['내린 자리', 0], ['오르는 중', 0.07], ['올린 자리', BRAKE_RIG.liftRise]] as const)('앞바퀴는 바닥에 닿아 있다(5 mm 안) — 리프트 %s', (_, lift) => {
    const p = pose(dir, 0, lift)
    for (const n of ['Wheel_FL', 'Wheel_FR']) expect(Math.abs(lowest(p.wheel(n))) / MM).toBeLessThan(5)
  })
  it('올린 자리: 뒷바퀴가 리프트 판 위에 얹힌다(5 mm 안), 판은 차축 바로 아래', () => {
    const p = pose(dir, 0, BRAKE_RIG.liftRise)
    for (const n of ['Wheel_RL', 'Wheel_RR']) {
      const c = centre(p.wheel(n)), plate = new THREE.Raycaster(new THREE.Vector3(c.x, 1, c.z), new THREE.Vector3(0, -1, 0)).intersectObjects(['Lift_L', 'Lift_R'].map((k) => tester.getObjectByName(k)!), true)[0]!
      expect(Math.abs(lowest(p.wheel(n)) - plate.point.y) / MM).toBeLessThan(5)
      expect(Math.abs(c.z - testerAt.z) / MM).toBeLessThan(2)
    }
  })
  it('내린 자리: 뒷바퀴가 앞뒤 롤러 두 개에 함께 얹힌다(골이 있는 롤러라 6 mm 안)', () => {
    const p = pose(dir, 0, 0)
    for (const [w, side] of [['Wheel_RL', dir === 'north' ? 'L' : 'R'], ['Wheel_RR', dir === 'north' ? 'R' : 'L']] as const) for (const k of ['N', 'S']) {
      const r = tester.getObjectByName(`Roller_${side}${k}`)!, c = centre(r), wc = centre(p.wheel(w))
      const rr = worldPoints(r).reduce((a, q) => Math.max(a, Math.hypot(q.y - c.y, q.z - c.z)), 0)
      expect(Math.abs(Math.hypot(wc.y - c.y, wc.z - c.z) - BRAKE_RIG.wheelR - rr) / MM).toBeLessThan(6)
    }
  })
  it('들어오고 나가는 동안 바퀴가 롤러·판·바닥을 뚫지 않고 한 번에 뛰어오르지 않는다', () => {
    let prev: number | null = null
    for (let away = 0; away <= OUTSIDE_DISTANCE[dir] + 1e-9; away += 0.02) {
      const p = pose(dir, away, BRAKE_RIG.liftRise), c = centre(p.wheel('Wheel_RL'))
      for (const s of ['N', 'S']) { const r = centre(tester.getObjectByName(`Roller_L${s}`)!); expect(Math.hypot(c.y - r.y, c.z - r.z), `${away.toFixed(2)} m에서 롤러`).toBeGreaterThan(BRAKE_RIG.wheelR + BRAKE_RIG.rollerR - 3 * MM) }
      const h = c.y - BRAKE_RIG.wheelR
      expect(h).toBeGreaterThan(-1 * MM)
      if (prev !== null) expect(Math.abs(h - prev), `${away.toFixed(2)} m에서 높이가 뜀`).toBeLessThan(0.04)
      prev = h
      if (away > 1) expect(h, `${away.toFixed(2)} m에서 떠 있음`).toBeLessThan(2 * MM)
    }
    const gone = pose(dir, OUTSIDE_DISTANCE[dir], BRAKE_RIG.liftRise)
    expect(Math.abs(lowest(gone.wheel('Wheel_RL'))) / MM).toBeLessThan(5)
  })
  it('밖에서 기다리는 자리가 옆의 캠버·캐스터 차량과 겹치지 않는다(10 cm 넘게 떨어짐)', () => {
    pose(dir, OUTSIDE_DISTANCE[dir], BRAKE_RIG.liftRise)
    const e = layout.equipment.find((q) => q.id === 'camber-caster-vehicle-01')!
    pride.position.set(e.x, 0, e.z); pride.rotation.y = Math.PI / 2
    const a = new THREE.Box3().setFromPoints(worldPoints(car)), b = new THREE.Box3().setFromPoints(worldPoints(pride))
    expect(a.expandByScalar(0.1).intersectsBox(b)).toBe(false)
  })
})

describe.each(DIRS)('도는 방향(%s)', (dir) => {
  /** 물체를 지역 x축으로 조금 돌렸을 때, 세계 좌표의 점 at이 움직인 방향 */
  const moved = (o: THREE.Object3D, turn: number, at: THREE.Vector3) => {
    o.updateWorldMatrix(true, false)
    const local = o.worldToLocal(at.clone())
    o.rotation.x += turn; o.updateWorldMatrix(true, false)
    const d = o.localToWorld(local).sub(at)
    o.rotation.x -= turn; o.updateWorldMatrix(true, false)
    return d
  }
  it('차가 앞으로 가면 바퀴 바닥 쪽은 뒤로 밀려 땅에 대해 미끄러지지 않는다', () => {
    const p = pose(dir, 1, 0), w = p.wheel('Wheel_FL'), c = centre(w), step = 1 * MM
    const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), p.theta)
    const d = moved(w, wheelRoll(step), c.clone().setY(c.y - BRAKE_RIG.wheelR)).add(forward.multiplyScalar(step))
    expect(d.length() / step).toBeLessThan(0.01)
  })
  it('롤러와 뒷바퀴는 맞닿은 곳에서 같은 쪽·같은 빠르기로 움직인다(앞뒤 롤러 모두), 바퀴는 앞으로 가는 쪽으로 돈다', () => {
    const p = pose(dir, 0, 0), w = p.wheel('Wheel_RL'), c = centre(w), t = rollerDrive(0.003, p.theta)
    for (const k of ['N', 'S']) {
      const r = tester.getObjectByName(`Roller_${dir === 'north' ? 'L' : 'R'}${k}`)!, rc = centre(r)
      const at = c.clone().lerp(rc, BRAKE_RIG.wheelR / (BRAKE_RIG.wheelR + BRAKE_RIG.rollerR)); at.x = c.x
      const a = moved(w, t.wheel, at), b = moved(r, t.roller, at)
      expect(a.distanceTo(b) / b.length(), `롤러 ${k}`).toBeLessThan(0.02)
    }
    expect(Math.sign(t.wheel)).toBe(Math.sign(wheelRoll(1)))
  })
})

describe('제동 중 차체', () => {
  it('앞이 뒤보다 더 내려간다(앞숙임), 제동하지 않으면 그대로', () => {
    const b = brakeBody(1), body = new THREE.Group(); body.position.y = b.y; body.rotation.x = b.pitch; body.updateMatrixWorld(true)
    const y = (z: number) => body.localToWorld(new THREE.Vector3(0, 0.5, z)).y - 0.5
    expect(y(BRAKE_RIG.frontZ)).toBeLessThan(y(BRAKE_RIG.rearZ)); expect(y(BRAKE_RIG.rearZ)).toBeLessThanOrEqual(0)
    expect(Math.abs(brakeBody(0).y) + Math.abs(brakeBody(0).pitch)).toBe(0)
  })
})
