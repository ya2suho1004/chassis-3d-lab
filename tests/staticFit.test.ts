// 가만히 있는 장비의 맞물림: 부품이 공중에 떠 있거나 다른 장비를 뚫지 않는지 잰다(2026-12-28 MOON "이상한 부분을 찾아 고쳐 달라").
import type { ReactElement } from 'react'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import rawLayout from '../src/data/layout/layout.dev-provisional.json'
import { loadSceneLayout } from '../src/scene/layoutModel'
import { DESK_YAW } from '../src/scene/models/ShopKitModel'
import { ToeGauge, type Mats } from '../src/scene/models/models'
import { loadModel, worldPoints } from './helpers/scene'

const MM = 0.001
const layout = loadSceneLayout(rawLayout)
const eq = (id: string) => layout.equipment.find((e) => e.id === id)!

/** 갈고리(hook) 없는 코드 모델의 요소 나무를 three 물체로 바꾼다(재질 이름을 물체 이름으로) */
type P = Record<string, unknown> & { children?: unknown }
const GEO: Record<string, new (...a: never[]) => THREE.BufferGeometry> = { boxGeometry: THREE.BoxGeometry, cylinderGeometry: THREE.CylinderGeometry, coneGeometry: THREE.ConeGeometry }
function build(el: unknown, to: THREE.Object3D): void {
  if (Array.isArray(el)) { el.forEach((x) => build(x, to)); return }
  if (!el || typeof el !== 'object') return
  const { type, props } = el as ReactElement<P>
  if (typeof type !== 'string') return
  if (GEO[type]) { (to as THREE.Mesh).geometry = new GEO[type]!(...((props.args ?? []) as never[])); return }
  const o = type === 'mesh' ? new THREE.Mesh() : new THREE.Group()
  if (props.position) o.position.fromArray(props.position as number[])
  for (const a of ['x', 'y', 'z'] as const) if (props[`rotation-${a}`]) o.rotation[a] = props[`rotation-${a}`] as number
  o.name = String(props.material ?? ''); to.add(o); build(props.children, o)
}

describe('토 게이지', () => {
  const root = new THREE.Group(), e = eq('toe-gauge-zone-01')
  build(ToeGauge({ w: e.w, d: e.d, h: e.h, m: new Proxy({}, { get: (_, k) => String(k) }) as Mats }), root)
  root.updateMatrixWorld(true)
  const box = (o: THREE.Object3D) => new THREE.Box3().setFromPoints(worldPoints(o))
  const named = (n: string) => { const out: THREE.Mesh[] = []; root.traverse((o) => { if (o.name === n) out.push(o as THREE.Mesh) }); return out }
  const posts = named('redPaint')
  it('눈금판이 기둥에 붙어 있다', () => {
    expect(posts).toHaveLength(2)
    for (const plate of named('wallWhite')) { const b = box(plate).expandByScalar(0.1 * MM); expect(posts.some((p) => b.intersectsBox(box(p)))).toBe(true) }
  })
  it('두 바늘은 굵은 쪽이 기둥에 붙고 뾰족한 끝이 안쪽을 본다(좌우 대칭)', () => {
    const cones = named('chromeLeg').filter((m) => m.geometry.type === 'ConeGeometry')
    expect(cones).toHaveLength(2)
    for (const c of cones) {
      const tip = c.localToWorld(new THREE.Vector3(0, 0.04, 0)), root = c.localToWorld(new THREE.Vector3(0, -0.04, 0)), s = Math.sign(tip.x)
      expect(Math.abs(tip.x)).toBeLessThan(Math.abs(root.x))
      const post = posts.map(box).find((b) => Math.sign(b.min.x) === s)!
      expect(post.expandByScalar(0.1 * MM).containsPoint(root)).toBe(true)
    }
  })
})

describe('기록 책상', () => {
  it('책상과 걸상이 제동력 시험기와 겹치지 않는다', async () => {
    const [kit, tester] = await Promise.all([loadModel('shop-kit.glb'), loadModel('brake-tester.glb')])
    const d = eq('brake-record-desk-01'), t = eq('brake-tester-01'), desk = kit.getObjectByName('Desk')!
    const at = new THREE.Group(); at.position.set(d.x, 0, d.z); at.rotation.y = DESK_YAW; desk.position.set(0, 0, 0); at.add(desk)
    tester.position.set(t.x, 0, t.z)
    const cover = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(t.x, 0.09, t.z), new THREE.Vector3(t.w, 0.18, t.d))
    expect(new THREE.Box3().setFromPoints(worldPoints(tester)).containsBox(new THREE.Box3(cover.min.clone().setY(0), cover.max))).toBe(true)
    expect(worldPoints(at).filter((p) => cover.containsPoint(p))).toHaveLength(0)
  })
})
