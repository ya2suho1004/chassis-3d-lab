// 학생을 가리는 차는 비쳐 보인다(MOON 요청 2026-12-29 "차에 가리는 것도 고쳐줘", 결정 D73)
import fs from 'node:fs'
import * as THREE from 'three'
import { describe, expect, test } from 'vitest'
import raw from '../src/data/layout/layout.dev-provisional.json'
import { layoutForEntry, loadSceneLayout, withVehicleAt, type Pt, type SceneLayout } from '../src/scene/layoutModel'
import { carBlocksView, Ghosts, GHOST_OPACITY, ghostStep } from '../src/scene/seeThrough'
import { orbitPlacement } from '../src/scene/viewMode'

const base = loadSceneLayout(raw)
const north = withVehicleAt(layoutForEntry(base, 'north'), 'outside')
const south = withVehicleAt(layoutForEntry(base, 'south'), 'onRollers')
const car = (l: SceneLayout, id: string) => l.equipment.find((e) => e.id === id)!
/** 처음 방향(서쪽에서 동쪽을 봄)의 카메라 */
const cam = (p: Pt, mode: 'follow' | 'overview' = 'follow', fx = 1, fz = 0) => { const [x, y, z] = orbitPlacement(mode, p, fx, fz).position; return { x, y, z } }
const CAMBER = 'camber-caster-vehicle-01', TURN = 'min-turning-radius-01', TEST = 'brake-vehicle-01'
const benches: [string, Pt][] = [['톤휠', { x: 16.75, z: 0.9 }], ['디스크', { x: 16.75, z: 1.6 }], ['차동', { x: 16.75, z: 2.3 }]]

describe('어느 차를 비치게 할지', () => {
  test('동쪽 작업대 앞에 서면 캠버·캐스터 측정 차량이 학생을 가린다 — 두 시점 모두', () => {
    for (const mode of ['follow', 'overview'] as const) for (const [n, p] of benches) expect(carBlocksView(north, car(north, CAMBER), cam(p, mode), p, 'outside', mode), `${mode} ${n}`).toBe(true)
  })
  test('최소회전반경 차량 동쪽 통로와, 시험 차가 기다리는 현가장치 앞 통로에서도 가리는 차만 비친다', () => {
    const a = { x: 7.8, z: 4.2 }, b = { x: 17.4, z: 5.4 }
    expect(carBlocksView(north, car(north, TURN), cam(a), a, 'outside', 'follow')).toBe(true)
    expect(carBlocksView(north, car(north, CAMBER), cam(a), a, 'outside', 'follow')).toBe(false)
    expect(carBlocksView(north, car(north, TEST), cam(b), b, 'outside', 'follow')).toBe(true)
  })
  test('가리지 않으면 그대로다: 과제를 하는 자리(조작부·최소회전반경 설 자리), 출발점', () => {
    const spots: Pt[] = [car(north, 'brake-control-panel-01').accessPoint!, car(north, TURN).accessPoint!, base.studentStart]
    for (const p of spots) for (const id of [CAMBER, TURN, TEST]) for (const l of [north, withVehicleAt(layoutForEntry(base, 'north'), 'onRollers')]) expect(carBlocksView(l, car(l, id), cam(p), p, 'onRollers', 'follow'), `${id} ${p.x},${p.z}`).toBe(false)
  })
  test('1인칭에서는 비치지 않는다', () => {
    const p = benches[1]![1]
    expect(carBlocksView(north, car(north, CAMBER), { x: p.x, y: 1.6, z: p.z }, p, 'outside', 'first')).toBe(false)
  })
  test('남쪽 진입의 설 자리에서는 카메라가 돌아가므로(D68) 시험 차를 비치게 하지 않는다', () => {
    const p = car(south, 'brake-control-panel-01').accessPoint!
    expect(carBlocksView(south, car(south, TEST), cam(p), p, 'onRollers', 'follow')).toBe(false)
  })
})

describe('비치는 정도', () => {
  test('0.4초 안에 다 비치고, 벗어나면 같은 빠르기로 돌아온다. 움직임 줄이기면 바로 바뀐다', () => {
    let g = 0; for (let t = 0; t < 0.4; t += 1 / 60) g = ghostStep(g, true, 1 / 60, false)
    expect(g).toBe(1)
    for (let t = 0; t < 0.4; t += 1 / 60) g = ghostStep(g, false, 1 / 60, false)
    expect(g).toBe(0)
    expect(ghostStep(0, true, 1 / 60, true)).toBe(1); expect(ghostStep(1, false, 1 / 60, true)).toBe(0)
  })
  test('학생이 뚜렷이 보일 만큼 옅고, 차가 있다는 것은 보인다', () => {
    expect(GHOST_OPACITY).toBeGreaterThanOrEqual(0.12); expect(GHOST_OPACITY).toBeLessThanOrEqual(0.3)
  })
})

describe('재질 바꾸기', () => {
  const setup = () => {
    const shared = new THREE.MeshStandardMaterial({ color: '#888' }), paint = new THREE.MeshPhysicalMaterial({ clearcoat: 1 })
    shared.onBeforeCompile = () => {}; shared.customProgramCacheKey = () => 'worn'
    const root = new THREE.Group(), geo = new THREE.BoxGeometry(), a = new THREE.Mesh(geo, shared), b = new THREE.Mesh(geo, [paint, shared]), other = new THREE.Mesh(geo, shared)
    root.add(a, b)
    return { shared, paint, root, a, b, other, ghosts: new Ghosts() }
  }
  test('비치는 동안 원래 재질은 건드리지 않는다(다른 장비와 함께 쓰는 재질)', () => {
    const { shared, root, a, b, other, ghosts } = setup()
    ghosts.apply(root, 1)
    const g = a.material as THREE.Material
    expect(g).not.toBe(shared); expect(g.transparent).toBe(true); expect(g.opacity).toBeCloseTo(GHOST_OPACITY)
    expect((b.material as THREE.Material[])[1]).toBe(g)
    expect(g.onBeforeCompile).toBe(shared.onBeforeCompile); expect(g.customProgramCacheKey()).toBe('worn')
    expect(other.material).toBe(shared); expect(shared.transparent).toBe(false); expect(shared.opacity).toBe(1)
  })
  test('다 돌아오면 원래 재질 그대로다', () => {
    const { shared, paint, root, a, b, ghosts } = setup()
    ghosts.apply(root, 0.5); expect((a.material as THREE.Material).opacity).toBeCloseTo(1 - 0.5 * (1 - GHOST_OPACITY))
    ghosts.apply(root, 1); ghosts.apply(root, 0)
    expect(a.material).toBe(shared); expect(b.material).toEqual([paint, shared]); expect((b.material as THREE.Material[])[0]).toBe(paint)
  })
  test('비치는 중에 재질이 바뀌면(고른 차 강조) 바뀐 재질로 돌아온다', () => {
    const { root, a, ghosts } = setup(), picked = new THREE.MeshStandardMaterial({ color: 'orange' })
    ghosts.apply(root, 1); a.material = picked; ghosts.apply(root, 1)
    expect(a.material).not.toBe(picked); ghosts.apply(root, 0); expect(a.material).toBe(picked)
  })
})

describe('장면에 붙은 자리', () => {
  const src = fs.readFileSync('src/scene/LabScene.tsx', 'utf8')
  test('차 세 대를 모두 감싸고, 가까이 보기·대화 중에는 원래대로 보인다', () => {
    expect(src.match(/<SeeThroughCar /g)?.length).toBe(2)
    expect(src).toMatch(/SEE_THROUGH_IDS\.includes\(e\.id\)/)
    expect(src).toMatch(/const see = useMemo\([^\n]*busy: camBusy/)
  })
})
