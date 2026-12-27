// 가만히 있는 장비의 맞물림: 부품이 공중에 떠 있거나 다른 장비를 뚫지 않는지 잰다(2026-12-28 MOON "이상한 부분을 찾아 고쳐 달라").
import type { ReactElement } from 'react'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import rawLayout from '../src/data/layout/layout.dev-provisional.json'
import { loadSceneLayout } from '../src/scene/layoutModel'
import { Desk, ToeGauge, type Mats } from '../src/scene/models/models'
import { gapsAlong, islandBoxes, loadModel, worldPoints } from './helpers/scene'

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
  const d = eq('brake-record-desk-01'), t = eq('brake-tester-01')
  const room = new THREE.Box3(new THREE.Vector3(-d.w / 2, 0, -d.d / 2), new THREE.Vector3(d.w / 2, 2, d.d / 2)).expandByScalar(1 * MM)
  const alone = async () => { const o = (await loadModel('shop-kit.glb')).getObjectByName('Desk')!; o.position.set(0, 0, 0); return o }
  it('걸상까지 배치 자리 안에 있다(길찾기가 아는 자리와 같다) — 모델과 코드 대체 모델 모두', async () => {
    const code = new THREE.Group(); build(Desk({ w: d.w, d: d.d, h: d.h, m: new Proxy({}, { get: (_, k) => String(k) }) as Mats }), code); code.updateMatrixWorld(true)
    for (const o of [await alone(), code]) expect(worldPoints(o).filter((p) => !room.containsPoint(p))).toHaveLength(0)
  })
  it('걸상이 책상 다리·가로대·상판을 뚫지 않는다', async () => {
    const all = islandBoxes(await alone()), stool = all.filter((b) => b.max.y < 0.45 && b.min.x > -0.17 && b.max.x < 0.17), desk = all.filter((b) => !stool.includes(b))
    expect(stool).toHaveLength(9) // 앉는 판 1, 다리 4, 가로대 4
    for (const a of stool) for (const b of desk) expect(a.intersectsBox(b)).toBe(false)
  })
  it('책상과 걸상이 제동력 시험기와 겹치지 않는다', async () => {
    const [desk, tester] = await Promise.all([alone(), loadModel('brake-tester.glb')])
    desk.position.set(d.x, 0, d.z); tester.position.set(t.x, 0, t.z)
    const cover = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(t.x, 0.09, t.z), new THREE.Vector3(t.w, 0.18, t.d))
    expect(new THREE.Box3().setFromPoints(worldPoints(tester)).containsBox(new THREE.Box3(cover.min.clone().setY(0), cover.max))).toBe(true)
    expect(worldPoints(desk).filter((p) => cover.containsPoint(p))).toHaveLength(0)
  })
})

describe('구운 모델의 이음(뜬 부품 없음)', () => {
  const tight = (gaps: number[]) => { for (const g of gaps) expect(g / MM).toBeLessThan(0.5) }
  const stand = async (n: string) => { const o = (await loadModel('shop-kit.glb')).getObjectByName(n)!; o.position.set(0, 0, 0); o.updateMatrixWorld(true); return o }
  it('추진축이 두 받침 바닥에 얹혀 있다', async () => { const o = await stand('Stand_prop'); for (const x of [-0.42, 0.42]) tight(gapsAlong(o, [x, 1, 0], [0, -1, 0], 0, 0.32)) })
  it('라이닝 슈의 뒤판이 기둥에 붙어 있다', async () => { tight(gapsAlong(await stand('Stand_lining'), [0, 0.81, -0.3], [0, 0, 1], 0.3, 0.37)) })
  it('쇽업소버 스탠드의 보조 봉이 받침에 서 있다', async () => { tight(gapsAlong(await loadModel('shock-stand.glb'), [0, 1, -0.11], [0, -1, 0])) })
  it('타이어 탈착기: 비드 브레이커 축은 몸체에, 실린더 막대는 팔에 닿는다', async () => {
    const o = await loadModel('tire-changer.glb')
    tight(gapsAlong(o, [-1, 0.62, -0.32], [1, 0, 0], 1.1, 1.3)); tight(gapsAlong(o, [-1, 0.58, -0.09], [1, 0, 0], 1.1, 1.38))
  })
  it('타이어 탈착기: 회전판이 윗판에, 발판 줄이 발판에 붙어 있다', async () => {
    const o = await loadModel('tire-changer.glb')
    tight(gapsAlong(o, [-0.14, 2, 0.06], [0, -1, 0], 1.12, 1.3)); for (const z of [0.5, 0.55, 0.6]) tight(gapsAlong(o, [-0.3, 0.3, z], [0, -1, 0], 0, 0.22))
  })
})
