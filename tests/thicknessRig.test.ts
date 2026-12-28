// 디스크 두께 연습에서 마이크로미터를 대는 법(결정 D72): 앤빌과 스핀들이 디스크 두 면에 직각으로 닿고 뚫지 않으며, 프레임이 다른 것에 닿지 않는다.
// 실제 glb를 앱과 같은 자리에 놓고 잰다(엔드플레이·백래시 연습과 같은 방식). 모델이나 자리를 바꾸다 떨어지거나 뚫으면 여기서 걸린다.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { DISC_FIXTURE, freeRectAround, GLB_POINTS, practiceFraming, RIG_ROTATION, setDiscThickness } from '../src/scene/DiscRunout'
import { MIC_GLB, MIC_REST, micPose, poseMicrometer, thicknessView, THIMBLE_DIVISION_MM, type MicPose } from '../src/scene/ThicknessRig'
import type { MicStage } from '../src/scene/micrometer'

const file = (f: string) => readFileSync(new URL(`../public/assets/models/${f}`, import.meta.url))
const load = async (f: string): Promise<THREE.Group> => {
  const b = file(f), g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '')
  g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).side = THREE.DoubleSide })
  return g.scene
}
const MM = 0.001, UP = new THREE.Vector3(0, 1, 0)
let fix: THREE.Group, mic: THREE.Group, gauge: THREE.Group
const node = (n: string, g: THREE.Object3D) => { const o = g.getObjectByName(n); if (!o) throw new Error(`노드 없음: ${n}`); return o }
const at = (n: string, g: THREE.Object3D) => node(n, g).getWorldPosition(new THREE.Vector3())
/** 재는 축(심블 쪽)의 세계 방향 */
const axis = () => new THREE.Vector3(1, 0, 0).transformDirection(mic.matrixWorld)

function put({ p, q }: MicPose, open: number, t: number | null) {
  mic.position.copy(p); mic.quaternion.copy(q)
  poseMicrometer(node('Spindle', mic), node('Ratchet', mic), open, 0)
  setDiscThickness(fix, t)
  mic.updateMatrixWorld(true); fix.updateMatrixWorld(true)
}
const hold = (stage: MicStage, open: number, t: number) => put(micPose(stage, t), open, t)

function tris(o: THREE.Object3D, clip?: THREE.Box3): THREE.Triangle[] {
  const out: THREE.Triangle[] = []
  o.traverse((x) => {
    const m = x as THREE.Mesh; if (!m.isMesh) return
    const p = m.geometry.getAttribute('position'), idx = m.geometry.index, n = idx ? idx.count : p.count
    const v = (k: number) => new THREE.Vector3().fromBufferAttribute(p, idx ? idx.getX(k) : k).applyMatrix4(m.matrixWorld)
    for (let i = 0; i < n; i += 3) { const t = new THREE.Triangle(v(i), v(i + 1), v(i + 2)); if (!clip || clip.intersectsTriangle(t)) out.push(t) }
  })
  return out
}
const points = (o: THREE.Object3D) => tris(o).flatMap((t) => [t.a, t.b, t.c])
/** 두 물체의 겉면이 서로 지나가는 곳(없으면 null) */
function crossing(a: THREE.Object3D, b: THREE.Object3D): string | null {
  const clip = new THREE.Box3().setFromObject(a, true).intersect(new THREE.Box3().setFromObject(b, true).expandByScalar(1e-6))
  if (clip.isEmpty()) return null
  const A = tris(a, clip), B = tris(b, clip), ray = new THREE.Ray(), hit = new THREE.Vector3(), box = new THREE.Box3()
  const boxes = new Map<THREE.Triangle, THREE.Box3>([...A, ...B].map((t) => [t, new THREE.Box3().setFromPoints([t.a, t.b, t.c])]))
  const pierce = (P: THREE.Triangle[], Q: THREE.Triangle[]) => {
    for (const p of P) for (const q of Q) {
      if (!boxes.get(p)!.intersectsBox(boxes.get(q)!)) continue
      for (const [s, e] of [[p.a, p.b], [p.b, p.c], [p.c, p.a]] as const) {
        if (!box.setFromPoints([s, e]).intersectsBox(boxes.get(q)!)) continue
        const len = s.distanceTo(e); if (len < 1e-9) continue
        ray.origin.copy(s); ray.direction.copy(e).sub(s).divideScalar(len)
        if (ray.intersectTriangle(q.a, q.b, q.c, false, hit) && hit.distanceTo(s) <= len) return hit.toArray().map((x) => x.toFixed(4)).join(', ')
      }
    }
    return null
  }
  return pierce(A, B) ?? pierce(B, A)
}

beforeAll(async () => {
  [fix, mic, gauge] = await Promise.all([load('disc-fixture.glb'), load('micrometer.glb'), load('dial-gauge-h.glb')])
  fix.rotation.y = RIG_ROTATION; fix.updateMatrixWorld(true)
})

describe('마이크로미터 모델 파일', () => {
  it('노드가 다 있고, 그림이 없고, 220 KB·삼각형 1.4만 개 이하다. 상표·글자 재질도 없다', () => {
    for (const n of ['Micrometer', 'Frame', 'Spindle', 'Ratchet', 'AnvilPoint', 'SpindlePoint', 'ScalePoint']) expect(mic.getObjectByName(n), n).toBeDefined()
    const b = file('micrometer.glb'), j = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))) as { images?: unknown[]; extensionsUsed?: string[] }
    expect(j.images ?? []).toHaveLength(0); expect(j.extensionsUsed ?? []).toContain('EXT_meshopt_compression'); expect(JSON.stringify(j.extensionsUsed)).not.toMatch(/draco/i)
    expect(b.length).toBeLessThanOrEqual(220_000); expect(tris(mic).length).toBeLessThanOrEqual(14_000)
  })
  it('앱 상수(MIC_GLB)가 모델과 같다: 0 눈금 자리, 슬리브와 심블 끝의 반지름', () => {
    put({ p: new THREE.Vector3(), q: new THREE.Quaternion() }, 0, null)
    expect(at('ScalePoint', mic).x / MM).toBeCloseTo(MIC_GLB.scaleX, 2); expect(at('ScalePoint', mic).z / MM).toBeCloseTo(MIC_GLB.sleeveR, 2)
    expect(at('AnvilPoint', mic).length()).toBeLessThan(1e-6); expect(at('SpindlePoint', mic).length()).toBeLessThan(1e-6)
    const down = (x: number, o: string) => 20 - new THREE.Raycaster(new THREE.Vector3(x * MM, 0, 20 * MM), new THREE.Vector3(0, 0, -1)).intersectObject(node(o, mic), true)[0]!.distance / MM
    expect(down(45.5, 'Frame')).toBeCloseTo(MIC_GLB.sleeveR, 1); expect(down(46.02, 'Spindle')).toBeCloseTo(MIC_GLB.edgeR, 1); expect(down(46 + MIC_GLB.bevel + 1, 'Spindle')).toBeCloseTo(MIC_GLB.thimbleR, 1)
    // 심블 끝은 0에서 0 눈금에 온다
    expect(Math.min(...points(node('Spindle', mic)).filter((p) => Math.hypot(p.y, p.z) > 6 * MM).map((p) => p.x)) / MM).toBeCloseTo(MIC_GLB.scaleX, 2)
  })
  it('깔쭉이(심블·래칫)는 축과 나란한 곧은 홈이고, 양 끝을 조금 더 높은 매끈한 띠가 덮는다(경계가 톱니처럼 보이지 않게)', () => {
    put({ p: new THREE.Vector3(), q: new THREE.Quaternion() }, 0, null)
    const r = (p: THREE.Vector3) => Math.hypot(p.y, p.z) / MM
    for (const name of ['Spindle', 'Ratchet']) {
      // 심블 아래에 래칫이 있으므로 그 노드가 직접 가진 그물만 본다
      const own: THREE.Mesh[] = []; const walk = (o: THREE.Object3D) => { if ((o as THREE.Mesh).isMesh) own.push(o as THREE.Mesh); for (const k of o.children) if (k.name !== 'Ratchet') walk(k) }; walk(node(name, mic))
      const of = (k: boolean) => own.filter((m) => ((m.material as THREE.Material).name === 'Knurl') === k).flatMap(points)
      const knurl = of(true), rest = of(false), x = knurl.map((p) => p.x / MM), x0 = Math.min(...x), x1 = Math.max(...x), top = Math.max(...knurl.map(r))
      expect(knurl.length, name).toBeGreaterThan(0)
      expect(x.every((v) => Math.min(v - x0, x1 - v) < 0.01), `${name}: 곧은 홈`).toBe(true)
      for (const e of [x0, x1]) {
        const band = rest.filter((p) => Math.abs(p.x / MM - e) < 2 && r(p) > top + 0.03).map((p) => p.x / MM)
        expect(Math.min(...band), `${name} ${e.toFixed(1)}: 띠가 끝을 덮는다`).toBeLessThan(e); expect(Math.max(...band)).toBeGreaterThan(e)
      }
    }
  })
  it('25 mm를 열어도 슬리브 끝이 심블 안에 있다', () => {
    put({ p: new THREE.Vector3(), q: new THREE.Quaternion() }, 23.5, null)
    const end = Math.max(...points(node('Frame', mic)).map((p) => p.x)) / MM
    expect(end).toBeGreaterThan(MIC_GLB.scaleX + 25); put({ p: new THREE.Vector3(), q: new THREE.Quaternion() }, 0, null)
    expect(end).toBeLessThan(Math.max(...points(node('Spindle', mic)).map((p) => p.x)) / MM)
  })
})

describe('디스크 모델을 나눈 뒤', () => {
  it('마찰판 둘이 Rotor 아래 따로 있고, 두께에 맞게 가운데로 모인다', () => {
    for (const n of ['PlateOut', 'PlateIn']) expect(node(n, fix).parent?.name).toBe('Rotor')
    for (const t of [null, 18.6, 20.1, 21.9]) {
      setDiscThickness(fix, t); fix.updateMatrixWorld(true)
      const z = [...points(node('PlateOut', fix)), ...points(node('PlateIn', fix))].map((p) => p.z / MM), mid = -DISC_FIXTURE.centerX / MM
      expect(Math.max(...z) - Math.min(...z)).toBeCloseTo(t ?? DISC_FIXTURE.thickMm, 1); expect((Math.max(...z) + Math.min(...z)) / 2).toBeCloseTo(mid, 1)
    }
  })
  it('두께 연습이 닫혀 있으면 런아웃 연습의 자리가 그대로다: 측정점, 바깥 면, 게이지 끝과의 사이, 돌려도 같은 면', () => {
    setDiscThickness(fix, 19); setDiscThickness(fix, null); fix.updateMatrixWorld(true)
    const m = at('MeasurePoint', fix), want = new THREE.Vector3(...GLB_POINTS.measure).applyAxisAngle(UP, RIG_ROTATION)
    expect(m.distanceTo(want) / MM).toBeLessThan(0.01)
    for (const a of [0, 1, 2.5]) {
      node('Rotor', fix).rotation.x = a; fix.updateMatrixWorld(true)
      const h = new THREE.Raycaster(m.clone().add(new THREE.Vector3(0, 0, 0.005)), new THREE.Vector3(0, 0, -1)).intersectObject(node('Rotor', fix), true)[0]!
      expect(Math.abs(h.distance / MM - 5)).toBeLessThan(0.02); expect(h.object.name).toBe('PlateOut')
    }
    node('Rotor', fix).rotation.x = 0; fix.updateMatrixWorld(true)
  })
})

describe('디스크에 물린 자리', () => {
  const T = [18.6, 20.1, 21.9]
  it.each(T)('두께 %s mm: 앤빌과 스핀들 면이 디스크 두 면에 닿아 있다(0.05 mm 안, 면 둘레까지)', (t) => {
    hold('disc', t, t)
    const x = axis(), rim = [new THREE.Vector3(0, 0, 0), ...[0, 1, 2, 3, 4, 5].map((i) => new THREE.Vector3(0, 2.9 * MM * Math.cos((i * Math.PI) / 3), 2.9 * MM * Math.sin((i * Math.PI) / 3)))]
    for (const [name, plate, dir] of [['AnvilPoint', 'PlateIn', x.clone()], ['SpindlePoint', 'PlateOut', x.clone().negate()]] as const) for (const r of rim) {
      const from = mic.localToWorld(mic.worldToLocal(at(name, mic)).add(r)).addScaledVector(dir, -2 * MM)
      const h = new THREE.Raycaster(from, dir, 0, 0.02).intersectObject(node(plate, fix), true)[0]
      expect(h, `${name} 앞에 면이 있다`).toBeDefined(); expect(Math.abs(h!.distance / MM - 2), name).toBeLessThan(0.05)
      // 면에 직각
      const nrm = h!.face!.normal.clone().transformDirection(h!.object.matrixWorld)
      expect((Math.acos(Math.min(1, Math.abs(nrm.dot(dir)))) * 180) / Math.PI).toBeLessThan(0.5)
    }
    // 앤빌 점·스핀들 점이 실제 쇠 면이다
    const far = (n: string, s: number) => Math.max(...points(node(n, mic)).filter((p) => p.distanceTo(at(n === 'Frame' ? 'AnvilPoint' : 'SpindlePoint', mic)) < 4 * MM).map((p) => s * p.clone().sub(mic.position).dot(x))) / MM
    expect(far('Frame', 1)).toBeCloseTo(0, 2); expect(-far('Spindle', -1)).toBeCloseTo(t, 2)
  })
  it.each(T)('두께 %s mm: 재는 자리가 학생 쪽 가장자리에서 10 mm 안쪽, 축 높이다', (t) => {
    hold('disc', t, t)
    const p = at('AnvilPoint', mic)
    expect(p.y).toBeCloseTo(DISC_FIXTURE.axisZ, 6); expect(p.x).toBeCloseTo(-(DISC_FIXTURE.discR - DISC_FIXTURE.measureIn), 6)
    expect(axis().z).toBeCloseTo(1, 6) // 심블은 남쪽(바깥 면)
    expect(new THREE.Vector3(0, -1, 0).transformDirection(mic.matrixWorld).x, '프레임의 등은 학생 쪽').toBeLessThan(-0.8)
  })
  it.each([[18.6, 18.6], [20.1, 20.1], [21.9, 21.9], [21.9, 23.5], [18.6, 23.5]])('두께 %s mm, %s mm 벌림: 디스크·너클·바이스를 뚫지 않는다', (t, open) => {
    hold('disc', open, t)
    // 닿은 두 면을 겹침으로 세지 않게 스핀들은 0.06 mm 물리고, 앤빌은 두 판을 옮기지 않고 전체를 0.03 mm 띄운다
    if (open === t) { mic.position.addScaledVector(axis(), -0.03 * MM); node('Spindle', mic).position.x += 0.06 * MM; mic.updateMatrixWorld(true) } else { mic.position.addScaledVector(axis(), -0.03 * MM); mic.updateMatrixWorld(true) }
    expect(crossing(mic, fix)).toBeNull()
  })
  it('프레임은 디스크에서 2 mm 넘게 떨어져 있다', () => {
    for (const t of T) {
      hold('disc', t, t)
      const x = axis(), body = points(node('Frame', mic)).filter((p) => p.distanceTo(at('AnvilPoint', mic)) > 6.5 * MM)
      const inDisc = (p: THREE.Vector3) => Math.hypot(p.x, p.y - DISC_FIXTURE.axisZ) < DISC_FIXTURE.discR + 2 * MM && Math.abs(p.z + DISC_FIXTURE.centerX) < (t / 2 + 2) * MM
      expect(body.filter(inDisc)).toHaveLength(0); expect(x.z).toBeCloseTo(1, 6)
    }
  })
  it('겹침을 찾는 법이 맞다: 0.3 mm 더 조이면 걸린다', () => { hold('disc', 19.8, 20.1); expect(crossing(mic, fix)).not.toBeNull() })
})

describe('영점 자리와 눕혀 둔 자리', () => {
  it.each([0, 1, 23.5])('영점 자리(%s mm 벌림): 디스크·바이스와 떨어져 있고, 다 닫으면 두 면이 맞닿는다', (open) => {
    hold('zero', open, 21.9); expect(crossing(mic, fix)).toBeNull()
    const near = Math.max(...points(mic).map((p) => p.x)); expect(near).toBeLessThan(-DISC_FIXTURE.discR - 5 * MM)
    if (open === 0) expect(at('AnvilPoint', mic).distanceTo(at('SpindlePoint', mic)) / MM).toBeLessThan(0.01)
  })
  it('디스크로 옮겨 가는 동안에도 디스크를 뚫지 않는다(23.50 mm 벌린 채 곧게)', () => {
    for (const k of [0.2, 0.4, 0.6, 0.8]) {
      const a = micPose('zero', 21.9), b = micPose('disc', 21.9)
      put({ p: a.p.lerp(b.p, k).addScaledVector(new THREE.Vector3(0, 0, 1), -0.03 * MM), q: b.q }, 23.5, 21.9); expect(crossing(mic, fix), String(k)).toBeNull()
    }
  })
  it.each([0, 1, 20.1, 23.5])('눕혀 둔 자리(%s mm 벌림): 작업대 위에 놓이고(떠 있거나 파묻히지 않음) 게이지·바이스·디스크와 겹치지 않는다', (open) => {
    put(MIC_REST, open, null)
    const low = (n: string) => Math.min(...points(node(n, mic)).map((p) => p.y)) / MM
    expect(low('Frame')).toBeGreaterThan(-0.05); expect(low('Frame')).toBeLessThan(0.3); expect(low('Spindle')).toBeGreaterThan(-0.05); expect(low('Spindle')).toBeLessThan(0.3)
    // 런아웃 연습의 게이지를 앱과 같은 자리에 놓는다
    const { measure: m, contact: c } = GLB_POINTS
    gauge.position.set(m[0] + 0.5 * MM - c[0], m[1] - c[1], m[2] - c[2]).applyAxisAngle(UP, RIG_ROTATION); gauge.rotation.y = RIG_ROTATION; gauge.updateMatrixWorld(true)
    expect(crossing(mic, fix)).toBeNull(); expect(crossing(mic, gauge)).toBeNull()
    const box = new THREE.Box3().setFromObject(mic, true)
    for (const o of [node('Stand', gauge), node('Vise', fix)]) expect(box.intersectsBox(new THREE.Box3().setFromObject(o, true)), o.name).toBe(false)
    // 작업대(0.9 × 1.2 m, 장면 원점은 가운데에서 0.05, −0.15) 안
    expect(box.min.x).toBeGreaterThan(-0.48); expect(box.max.x).toBeLessThan(0.38); expect(box.min.z).toBeGreaterThan(-0.43); expect(box.max.z).toBeLessThan(0.73)
  })
})

describe('눈금 보기', () => {
  /** [너비, 높이, 연습 창 왼쪽, 연습 창 위쪽] */
  const SCREENS = [[1280, 800, 360, 500], [800, 1280, 120, 960], [844, 390, 436, 60]] as const
  const camera = (w: number, h: number, left: number, top: number, view: 'full' | 'scale', stage: MicStage, t: number) => {
    const v = thicknessView(view, stage, t), free = freeRectAround(w, h, { left, top }), f = practiceFraming(w, h, free, 40, v.xFrac, v.diam)
    const cam = new THREE.PerspectiveCamera(40, w / h, 0.01, 60)
    cam.position.copy(new THREE.Vector3(...v.back).normalize().multiplyScalar(f.dist).add(v.at)); cam.lookAt(v.at)
    cam.setViewOffset(w, h, f.offX, f.offY, w, h); cam.updateMatrixWorld(true); cam.updateProjectionMatrix()
    return { cam, free, px: (p: THREE.Vector3) => { const q = p.clone().project(cam); return { x: ((q.x + 1) / 2) * w, y: ((1 - q.y) / 2) * h } } }
  }
  const local = (x: number, y: number, z: number) => mic.localToWorld(new THREE.Vector3(x, y, z).multiplyScalar(MM))
  it.each(SCREENS)('%s×%s: 심블 눈금 간격이 8px 이상이고, 기준선 앞뒤 눈금과 숫자가 빈 곳에 보인다', (w, h, left, top) => {
    for (const t of [18.6, 20.1, 21.9]) {
      hold('disc', t, t)
      const { px, free, cam } = camera(w, h, left, top, 'scale', 'disc', t), x = MIC_GLB.scaleX + t, a = (2 * Math.PI) / 50, r = MIC_GLB.edgeR
      const mark = (k: number) => local(x, r * Math.sin(k * a), r * Math.cos(k * a))
      const p0 = px(mark(0)), p1 = px(mark(1))
      expect(Math.hypot(p1.x - p0.x, p1.y - p0.y), '눈금 간격(px)').toBeGreaterThanOrEqual(8)
      expect(p1.y, '위로 도는 쪽이 화면 위').toBeLessThan(p0.y)
      expect(px(local(x + 5, 0, r)).x, '심블이 오른쪽').toBeGreaterThan(p0.x)
      expect(px(local(20, -38, 0)).y, '프레임이 아래쪽').toBeGreaterThan(p0.y)
      // 슬리브 15 눈금부터 심블 숫자 끝까지, 심블은 위아래 6눈금까지
      for (const p of [local(MIC_GLB.scaleX + 15, 4, 5), local(x + 6, 0, 8.5), mark(6), mark(-6)]) { const q = px(p); expect(q.x).toBeGreaterThan(free.x0); expect(q.x).toBeLessThan(free.x1); expect(q.y).toBeGreaterThan(free.y0); expect(q.y).toBeLessThan(free.y1) }
      // 가리는 것이 없다
      for (const p of [mark(0), mark(5), mark(-5), local(x - 1, 0, MIC_GLB.sleeveR)]) { const d = p.clone().sub(cam.position), n = d.length(); expect(new THREE.Raycaster(cam.position, d.normalize(), 0, n - 0.3 * MM).intersectObjects([mic, fix], true).map((i) => i.object.name)).toEqual([]) }
    }
  })
  it('눈금을 정면에서 본다: 심블 끝과 슬리브의 높이 차이(시차)가 눈금 0.1칸보다 작다', () => {
    for (const t of [18.6, 21.9]) {
      hold('disc', t, t)
      const { px } = camera(1280, 800, 360, 500, 'scale', 'disc', t), x = MIC_GLB.scaleX + t, s = px(local(x, 0, MIC_GLB.sleeveR)), e = px(local(x, 0, MIC_GLB.edgeR)), k = 300 / 17
      expect(Math.abs(s.y - e.y)).toBeLessThan(0.1 * THIMBLE_DIVISION_MM * k); expect(Math.abs(s.x - e.x)).toBeLessThan(0.05 * k)
    }
  })
  it.each(SCREENS)('%s×%s: 전체 보기에 마이크로미터가 다 들어온다(두 단계 모두)', (w, h, left, top) => {
    for (const [stage, open] of [['zero', 1], ['disc', 23.5], ['disc', 20.1]] as const) {
      hold(stage, open, 20.1); const { px, free } = camera(w, h, left, top, 'full', stage, 20.1)
      for (const p of points(mic)) { const q = px(p); expect(q.x).toBeGreaterThan(free.x0); expect(q.x).toBeLessThan(free.x1); expect(q.y).toBeGreaterThan(free.y0); expect(q.y).toBeLessThan(free.y1) }
    }
  })
})
