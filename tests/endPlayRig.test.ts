// 엔드플레이 연습에서 다이얼 게이지를 대는 법: 자석 받침은 케이스 윗면에, 측정축은 수직으로 입력축 끝 면에(결정 D66).
// 실제 glb 두 개를 앱과 같은 자리에 놓고 잰다. 모델이나 자리를 바꾸다 떨어지거나 뚫으면 여기서 걸린다(백래시 연습의 D65와 같은 방식).
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { endPlayTravel, type EndPlayCase, type EndPlayState } from '../src/scene/endPlay'
import { EP_GLB_POINTS, EP_GAUGE_YAW, EP_LEVER, endPlayFaceInRig, endPlayGaugeRoot, endPlayView, leverTilt } from '../src/scene/EndPlayRig'
import { needleAngle } from '../src/scene/dialGauge'
import { freeRectAround, practiceFraming } from '../src/scene/DiscRunout'

const file = (f: string) => readFileSync(new URL(`../public/assets/models/${f}`, import.meta.url))
const load = async (f: string): Promise<THREE.Group> => {
  const b = file(f)
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '')
  g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).side = THREE.DoubleSide })
  return g.scene
}
const MM = 0.001, UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0)
const c: EndPlayCase = { play: 0.32, preload: 1 }
const NODES = ['MtEndplay', 'Cradle', 'Case', 'OutputShaft', 'InputShaft', 'Lever', 'MeasurePoint', 'GaugeBasePoint']
let mt: THREE.Group, gauge: THREE.Group, spindleRest = 0, shaftRest = 0
const node = (n: string, g = mt) => { const o = g.getObjectByName(n); if (!o) throw new Error(`노드 없음: ${n}`); return o }
const at = (n: string, g = mt) => node(n, g).getWorldPosition(new THREE.Vector3())

/** 앱과 같은 자리에 놓는다. push는 드라이버를 젖힌 방향 */
function pose(s: number, push = 0): EndPlayState {
  const st = { s, push }
  gauge.position.copy(endPlayGaugeRoot(c.preload)); gauge.rotation.y = EP_GAUGE_YAW
  node('Spindle', gauge).position.y = spindleRest + endPlayTravel(st, c) * MM
  node('InputShaft').position.y = shaftRest + s * MM
  node('Lever').quaternion.setFromAxisAngle(EP_LEVER.axis, leverTilt(push))
  mt.updateMatrixWorld(true); gauge.updateMatrixWorld(true)
  return st
}

/** 세계 좌표 삼각형 목록 */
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
/** 두 물체의 겉면이 서로 지나가는 곳(없으면 null): 한쪽 삼각형의 변이 다른 쪽 삼각형을 뚫는지 양쪽으로 본다 */
function crossing(a: THREE.Object3D, b: THREE.Object3D, keepA: (t: THREE.Triangle) => boolean = () => true): string | null {
  const clip = new THREE.Box3().setFromObject(a).intersect(new THREE.Box3().setFromObject(b).expandByScalar(1e-6))
  if (clip.isEmpty()) return null
  const A = tris(a, clip).filter(keepA), B = tris(b, clip), ray = new THREE.Ray(), hit = new THREE.Vector3(), box = new THREE.Box3()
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
/** 위에서 아래로 내려다본 첫 면 */
const below = (from: THREE.Vector3, o: THREE.Object3D, far = 1) => new THREE.Raycaster(from, DOWN, 0, far).intersectObject(o, true)[0]

beforeAll(async () => {
  [mt, gauge] = await Promise.all([load('mt-endplay.glb'), load('dial-gauge.glb')])
  spindleRest = node('Spindle', gauge).position.y; shaftRest = node('InputShaft').position.y
})

describe('엔드플레이 모델 파일', () => {
  it('노드가 다 있고, 그림이 없고, 220 KB·삼각형 1.4만 개 이하다', () => {
    for (const n of NODES) expect(mt.getObjectByName(n), n).toBeDefined()
    const b = file('mt-endplay.glb'), j = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))) as { images?: unknown[]; extensionsUsed?: string[] }
    expect(j.images ?? []).toHaveLength(0)
    expect(j.extensionsUsed ?? []).toContain('EXT_meshopt_compression')
    expect(b.length).toBeLessThanOrEqual(220_000)
    expect(tris(mt).length).toBeLessThanOrEqual(14_000)
  })
  it('앱 상수(EP_GLB_POINTS)가 glb 노드 자리와 같다', () => {
    gauge.position.set(0, 0, 0); gauge.rotation.y = 0; node('Spindle', gauge).position.y = spindleRest; gauge.updateMatrixWorld(true); mt.updateMatrixWorld(true)
    for (const [k, g, n] of [['measure', mt, 'MeasurePoint'], ['base', mt, 'GaugeBasePoint'], ['lever', mt, 'Lever'], ['contact', gauge, 'ContactPoint'], ['indicator', gauge, 'Indicator']] as const)
      at(n, g).toArray().forEach((v, i) => expect(v, `${k}[${i}]`).toBeCloseTo(EP_GLB_POINTS[k][i]!, 4))
  })
})

describe('엔드플레이 연습: 게이지를 대는 자리', () => {
  it.each([0, 0.08, 0.16, 0.24, 0.32])('축이 %s mm 올라와도 게이지 끝이 입력축 끝 면에 닿아 있다(0.05 mm 안)', (s) => {
    pose(s)
    const tip = at('Spindle', gauge), h = below(tip.clone().addScaledVector(UP, 5 * MM), node('InputShaft'))
    expect(h, '막대 아래에 축 끝 면이 있다').toBeDefined()
    expect(Math.abs(h!.distance / MM - 5)).toBeLessThan(0.05)
    // 볼이 면의 턱에 걸치지 않는다: 둘레 2 mm도 같은 면
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 2 * Math.PI, q = below(tip.clone().add(new THREE.Vector3(2 * MM * Math.cos(a), 5 * MM, 2 * MM * Math.sin(a))), node('InputShaft'))
      expect(Math.abs(q!.distance / MM - 5), `둘레 ${i}`).toBeLessThan(0.05)
    }
  })
  it('막대가 축과 나란하고 끝 면에 직각이다(0.5도 안)', () => {
    pose(0)
    const deg = (v: THREE.Vector3) => (Math.acos(Math.min(1, Math.abs(v.dot(UP)))) * 180) / Math.PI
    // 게이지 자세: 측정축이 움직이는 방향
    const a = at('Spindle', gauge); node('Spindle', gauge).position.y += 5 * MM; gauge.updateMatrixWorld(true)
    expect(deg(at('Spindle', gauge).sub(a).normalize())).toBeLessThan(0.5)
    pose(0)
    const h = below(at('Spindle', gauge).addScaledVector(UP, 5 * MM), node('InputShaft'))!
    expect(deg(h.face!.normal.clone().transformDirection(h.object.matrixWorld))).toBeLessThan(0.5)
  })
  it('자석 받침 바닥이 케이스 윗면에 네 귀퉁이까지 붙어 있다(0.1 mm 안)', () => {
    pose(0)
    expect(gauge.position.distanceTo(at('GaugeBasePoint')) / MM).toBeLessThan(0.1)
    for (const [x, z] of [[0, 0], [-0.029, -0.024], [0.029, -0.024], [-0.029, 0.024], [0.029, 0.024]] as const) {
      const p = gauge.localToWorld(new THREE.Vector3(x, 0.02, z)), h = below(p, node('Case'))
      expect(h, `귀퉁이 ${x},${z}`).toBeDefined()
      expect(Math.abs(h!.distance / MM - 20)).toBeLessThan(0.1)
    }
  })
  it.each([[0, 0], [0.32, 1], [0.16, -1]])('게이지의 어느 부분도 변속기·받침대·드라이버를 뚫지 않는다(축 %s mm, 드라이버 %s)', (s, push) => {
    pose(s, push)
    gauge.position.y += 0.06 * MM; gauge.updateMatrixWorld(true) // 닿은 두 면(받침 바닥, 볼 끝)을 겹침으로 세지 않게 살짝 띄운다
    expect(crossing(gauge, mt)).toBeNull()
  })
  it('겹침을 찾는 법이 맞다: 게이지를 2 mm 내리면 걸린다', () => {
    pose(0); gauge.position.y -= 2 * MM; gauge.updateMatrixWorld(true)
    expect(crossing(gauge, mt)).not.toBeNull()
  })
  it('축을 올리면 측정축이 들어가고 바늘이 커지는 쪽(시계 방향)으로 돈다', () => {
    const a = pose(0), y0 = at('Spindle', gauge).y, t0 = at('InputShaft').y
    const b = pose(0.32), y1 = at('Spindle', gauge).y, t1 = at('InputShaft').y
    expect((y1 - y0) / MM).toBeCloseTo(0.32, 3)
    expect((t1 - t0) / MM).toBeCloseTo(0.32, 3)
    expect(needleAngle(endPlayTravel(b, c))).toBeGreaterThan(needleAngle(endPlayTravel(a, c)))
    // 바늘 노드는 앞(−z)에서 볼 때 +z축 회전이 시계 방향이다: 12시에서 조금 돌리면 바늘 끝이 보는 사람의 오른쪽(−x)으로 간다
    const tip = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), needleAngle(0.05))
    expect(tip.x).toBeLessThan(0)
  })
})

describe('엔드플레이 연습: 변속기와 받침대', () => {
  it('받침대가 작업대 위에 놓이고, 변속기는 떠 있지 않고 받침대에 물려 있다', () => {
    pose(0)
    const cradle = new THREE.Box3().setFromObject(node('Cradle')), all = new THREE.Box3().setFromObject(mt), box = new THREE.Box3().setFromObject(node('Case'))
    expect(Math.abs(cradle.min.y) / MM).toBeLessThan(0.1)
    expect(all.min.y / MM).toBeGreaterThan(-0.1)
    expect(box.min.y / MM).toBeGreaterThan(10)
    expect(crossing(node('Cradle'), node('Case')), '받침대 축이 케이스에 끼워져 있다').not.toBeNull()
    // 작업대(폭 1.4, 깊이 1.5) 안에 든다
    expect(Math.max(-all.min.x, all.max.x)).toBeLessThan(0.65)
    expect(Math.max(-all.min.z, all.max.z)).toBeLessThan(0.65)
  })
  it('움직이는 축은 케이스·출력축을 뚫지 않는다', () => {
    for (const s of [0, 0.32]) { pose(s); for (const n of ['Case', 'OutputShaft', 'Lever']) expect(crossing(node('InputShaft'), node(n)), `${n} ${s}`).toBeNull() }
  })
  it('드라이버는 끼운 구멍 말고는 케이스·받침대에 닿지 않는다(젖혀도)', () => {
    for (const push of [-1, 0, 1]) {
      pose(0, push)
      const y = at('Lever').y + 5 * MM
      for (const n of ['Case', 'Cradle']) expect(crossing(node('Lever'), node(n), (t) => Math.max(t.a.y, t.b.y, t.c.y) > y && new THREE.Box3().setFromPoints([t.a, t.b, t.c]).getSize(new THREE.Vector3()).y < 0.1), `${n} ${push}`).toBeNull()
      // 긴 날은 위 조건에서 빠지므로 날의 가운데 줄 둘레를 따로 본다
      const dir = UP.clone().applyAxisAngle(EP_LEVER.axis, leverTilt(push) + (3 * Math.PI) / 180) // 모델이 처음부터 3도 기울어 있다(LEVER_LEAN)
      for (let i = 0; i < 8; i++) {
        const o = at('Lever').add(new THREE.Vector3(6 * MM * Math.cos((i * Math.PI) / 4), y - at('Lever').y, 6 * MM * Math.sin((i * Math.PI) / 4)))
        expect(new THREE.Raycaster(o, dir, 0, 0.28).intersectObjects([node('Case'), node('Cradle')], true).length, `날 ${push} ${i}`).toBe(0)
      }
    }
  })
  it('드라이버: 들어 올릴 때 손잡이가 바깥·아래로, 안쪽 끝은 위로 간다. 움직임이 눈에 보인다', () => {
    const ends = (push: number) => {
      pose(0, push)
      const o = at('Lever'), pts = tris(node('Lever')).flatMap((t) => [t.a, t.b, t.c])
      const top = pts.reduce((a, b) => (b.y > a.y ? b : a)), low = pts.reduce((a, b) => (b.y < a.y ? b : a))
      return { o, top: top.clone(), low: low.clone() }
    }
    const rest = ends(0), up = ends(1)
    expect(up.o.distanceTo(rest.o)).toBeLessThan(1e-6)
    expect(up.top.distanceTo(rest.top)).toBeGreaterThan(0.015)
    expect(up.top.y).toBeLessThan(rest.top.y)
    expect(up.low.y).toBeGreaterThan(rest.low.y)
    const far = (p: THREE.Vector3) => Math.hypot(p.x, p.z)
    expect(far(up.top)).toBeGreaterThan(far(rest.top))
  })
})

describe('엔드플레이 연습: 가까이 보기', () => {
  /** [너비, 높이, 연습 창 왼쪽, 연습 창 위쪽] */
  it.each([[1280, 800, 360, 532], [1024, 768, 232, 500], [844, 390, 436, 111]])('%s×%s: 눈금판과 축 끝이 빈 곳에 함께 보이고 가리는 것이 없다', (w, h, left, top) => {
    pose(0)
    const v = endPlayView(c), free = freeRectAround(w, h, { left, top }), f = practiceFraming(w, h, free, 40, v.xFrac, v.diam)
    const cam = new THREE.PerspectiveCamera(40, w / h, 0.01, 60)
    cam.position.copy(new THREE.Vector3(...v.back).normalize().multiplyScalar(f.dist).add(v.at)); cam.lookAt(v.at)
    cam.setViewOffset(w, h, f.offX, f.offY, w, h); cam.updateMatrixWorld(true); cam.updateProjectionMatrix()
    const px = (p: THREE.Vector3) => { const q = p.clone().project(cam); return { x: ((q.x + 1) / 2) * w, y: ((1 - q.y) / 2) * h } }
    const face = endPlayFaceInRig(c.preload), R = 0.0285
    const pts = [at('Spindle', gauge), ...[0, 1, 2, 3].map((i) => face.clone().add(new THREE.Vector3(0, R * Math.cos((i * Math.PI) / 2), R * Math.sin((i * Math.PI) / 2))))]
    for (const p of pts) {
      const q = px(p)
      expect(q.x).toBeGreaterThan(free.x0); expect(q.x).toBeLessThan(free.x1)
      expect(q.y).toBeGreaterThan(free.y0 - 1); expect(q.y).toBeLessThan(free.y1)
    }
    expect(px(pts[1]!).y).toBeLessThan(px(pts[0]!).y)
    expect(Math.hypot(px(pts[2]!).x - px(pts[4]!).x), '눈금판 크기(px)').toBeGreaterThan(140)
    // 카메라에서 눈금판 둘레·축 끝까지 변속기나 드라이버가 막지 않는다
    for (const p of pts) { const d = p.clone().sub(cam.position), n = d.length(); expect(new THREE.Raycaster(cam.position, d.normalize(), 0, n - 1 * MM).intersectObject(mt, true).map((x) => x.object.name)).toEqual([]) }
  })
})
