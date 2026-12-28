// 남쪽 진입: 롤러에 오른 차가 따라가기 시점과 학생 사이에 서서 몸을 가리던 것(MOON 요청 2026-12-28, 결정 D68)
import fs from 'node:fs'
import { describe, expect, test } from 'vitest'
import raw from '../src/data/layout/layout.dev-provisional.json'
import { footprintOf, layoutForEntry, loadSceneLayout, SOUTH_STAND, withVehicleAt, type Pt } from '../src/scene/layoutModel'
import { AVATAR_PAD } from '../src/scene/pathfind'
import { hidesStudent, orbitPlacement, ORBIT_PRESET, standLookFor, turnStep } from '../src/scene/viewMode'

const base = loadSceneLayout(raw)
const south = layoutForEntry(base, 'south')
const car = (pose: 'outside' | 'onRollers') => withVehicleAt(south, pose).equipment.find((e) => e.id === 'brake-vehicle-01')!
const tester = south.equipment.find((e) => e.id === 'brake-tester-01')!
const stand = tester.accessPoint!
const camAt = (mode: 'follow' | 'overview', p: Pt, f: Pt) => { const [x, y, z] = orbitPlacement(mode, p, f.x, f.z).position; return { x, y, z } }
/** 조작할 수 있는 자리들(설 자리 둘레 accessRadius 안). 벽 쪽은 몸이 들어가는 데까지 */
const spots: Pt[] = []
for (let a = 0; a < 12; a++) for (const r of [0, 0.2, SOUTH_STAND.radius]) {
  const p = { x: stand.x + r * Math.cos((a * Math.PI) / 6), z: stand.z + r * Math.sin((a * Math.PI) / 6) }
  if (p.x <= 18.15 - AVATAR_PAD) spots.push(p)
}

describe('차가 학생을 가리는지', () => {
  test('서쪽에서 보던 시점(고치기 전)은 롤러 위 차에 가려진다', () => {
    for (const mode of ['follow', 'overview'] as const) expect(hidesStudent(camAt(mode, stand, { x: 1, z: 0 }), stand, car('onRollers')), mode).toBe(true)
  })
  test('차가 남쪽에서 기다릴 때는 서쪽에서 봐도 가려지지 않는다(그때는 돌리지 않는다)', () => {
    expect(hidesStudent(camAt('follow', stand, { x: 1, z: 0 }), stand, car('outside'))).toBe(false)
  })
  test('돌린 시점에서는 조작할 수 있는 모든 자리에서 몸이 다 보인다 — 차가 롤러 위에 있든 기다리든', () => {
    for (const mode of ['follow', 'overview'] as const) for (const pose of ['onRollers', 'outside'] as const) for (const p of spots) {
      expect(hidesStudent(camAt(mode, p, SOUTH_STAND.look), p, car(pose)), `${mode} ${pose} ${p.x.toFixed(2)},${p.z.toFixed(2)}`).toBe(false)
    }
  })
  test('따라가기 카메라는 드나드는 차(거울 포함)와 동쪽 벽에 닿지 않는다', () => {
    const f = footprintOf(car('onRollers'))
    for (const d of [ORBIT_PRESET.follow.minDistance, ORBIT_PRESET.follow.distance, ORBIT_PRESET.follow.maxDistance]) {
      const l = Math.hypot(SOUTH_STAND.look.x, SOUTH_STAND.look.z), x = stand.x - (SOUTH_STAND.look.x / l) * d
      expect(x, `거리 ${d}`).toBeGreaterThan(f.xMax + 0.12 + 0.1); expect(x, `거리 ${d}`).toBeLessThan(18.05)
    }
  })
})

describe('언제 돌리는가', () => {
  test('남쪽에서 차가 들어와 있고 설 자리에 있을 때만 정해진 방향을 준다', () => {
    expect(standLookFor(south, stand, 'onRollers')).toEqual(SOUTH_STAND.look)
    expect(standLookFor(south, stand, 'lifted')).toEqual(SOUTH_STAND.look)
    expect(standLookFor(south, stand, 'outside')).toBeNull()
    expect(standLookFor(south, { x: 9.4, z: 8.05 }, 'onRollers')).toBeNull()
  })
  test('북쪽·미설정에서는 돌리지 않는다', () => {
    for (const dir of ['north', null] as const) {
      const l = layoutForEntry(base, dir)
      for (const e of l.equipment) if (e.accessPoint) expect(standLookFor(l, e.accessPoint, 'onRollers')).toBeNull()
    }
  })
})

describe('돌리는 움직임', () => {
  const T = { x: stand.x, z: stand.z }
  test('높이와 거리는 그대로 두고 가까운 쪽으로 돌아 정해진 방향에 닿는다', () => {
    let c = camAt('follow', T, { x: 1, z: 0 }); const y = c.y, d = Math.hypot(c.x - T.x, c.z - T.z)
    let steps = 0
    for (; steps < 200; steps++) {
      const n = turnStep(c, T, SOUTH_STAND.look, 1 / 60, false)
      expect(Math.hypot(n.x - T.x, n.z - T.z)).toBeCloseTo(d, 6)
      // 남서쪽을 거쳐 간다(북쪽 조작부·동쪽 벽 쪽으로 돌지 않는다)
      expect(n.z).toBeGreaterThan(T.z - 1e-6)
      c = { x: n.x, y, z: n.z }
      if (n.done) break
    }
    expect(steps).toBeLessThan(120)
    const l = Math.hypot(SOUTH_STAND.look.x, SOUTH_STAND.look.z)
    expect((T.x - c.x) / d).toBeCloseTo(SOUTH_STAND.look.x / l, 3); expect((T.z - c.z) / d).toBeCloseTo(SOUTH_STAND.look.z / l, 3)
  })
  test('움직임 줄이기를 켠 기기에서는 바로 그 방향으로 간다', () => {
    expect(turnStep(camAt('follow', T, { x: 1, z: 0 }), T, SOUTH_STAND.look, 1 / 60, true).done).toBe(true)
  })
  test('손으로 화면을 끌면 그만두고, 가까이 보기·대화 중에는 돌리지 않는다', () => {
    const src = fs.readFileSync('src/scene/LabScene.tsx', 'utf8')
    const body = src.slice(src.indexOf('function ClearStandView'), src.indexOf('/** 1인칭: 눈높이에 카메라를 두고'))
    expect(body).toMatch(/addEventListener\('start'/); expect(body).toMatch(/if \(busy/)
    expect(src).toMatch(/<ClearStandView [^>]*busy=\{camBusy\}/)
  })
})
