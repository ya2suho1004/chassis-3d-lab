// 톤휠 간극 연습 장면: 실제 tone-wheel.glb를 앱과 같은 자리에 놓고 잰다. 간극이 연습 값과 같은지, 톤휠·날이 다른 것을 뚫지 않는지, 뜨거나 파묻히지 않는지(결정 D66).
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { TONE_POINTS, bladeGeometry, bladeInRig, caseBox, sensorInRig, toneView } from '../src/scene/ToneWheelRig'
import { BLADE_MAX, TONE, TOOTH_PITCH, clearanceAt, facingTooth, initialToneState, insertStop, nextBlade, toneAnswer, type ToneCase, type ToneState } from '../src/scene/toneWheel'
import { readGlb } from './helpers/glb'

const FILE = new URL('../public/assets/models/tone-wheel.glb', import.meta.url), MM = 0.001
const [AX, AY, WZ] = TONE_POINTS.axis
let root: THREE.Object3D
const node = (n: string) => { const o = root.getObjectByName(n); if (!o) throw new Error(`노드 없음: ${n}`); return o }
type Tri = [THREE.Vector3, THREE.Vector3, THREE.Vector3]
const tris = (o: THREE.Object3D): Tri[] => {
  root.updateMatrixWorld(true); const out: Tri[] = []
  o.traverse((q) => {
    const m = q as THREE.Mesh; if (!m.isMesh) return
    const p = m.geometry.getAttribute('position'), ix = m.geometry.index
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld)
    for (let i = 0; i < (ix ? ix.count : p.count); i += 3) out.push([at(i), at(i + 1), at(i + 2)])
  })
  return out
}
/** 삼각형을 z 범위로 자른 다각형을 축 방향에서 본 모양(축 기준 x·y) */
const slab = (t: Tri, lo: number, hi: number): [number, number][] => {
  let q = t.map((v) => v.clone())
  for (const [k, s] of [[lo, 1], [hi, -1]] as const) q = q.flatMap((a, i) => {
    const b = q[(i + 1) % q.length]!, da = (a.z - k) * s, db = (b.z - k) * s, cut = () => a.clone().lerp(b, da / (da - db))
    return da >= 0 ? (db >= 0 ? [a] : [a, cut()]) : db >= 0 ? [cut()] : []
  })
  return q.map((v) => [v.x - AX, v.y - AY])
}
/** 다각형에서 축까지 가장 가까운 거리(축을 품으면 0) */
const nearest = (q: [number, number][]): number => {
  let d = Infinity, pos = 0, neg = 0
  q.forEach(([ax, ay], i) => {
    const [bx, by] = q[(i + 1) % q.length]!, ex = bx - ax, ey = by - ay, l = ex * ex + ey * ey
    const u = l ? Math.min(1, Math.max(0, -(ax * ex + ay * ey) / l)) : 0
    d = Math.min(d, Math.hypot(ax + u * ex, ay + u * ey)); const c = ex * -ay - ey * -ax; if (c > 1e-12) pos++; if (c < -1e-12) neg++
  })
  return pos && neg ? d : pos || neg ? 0 : d
}
/** 톤휠을 한 바퀴 돌릴 때 쓸고 가는 자리(회전체)와 가만히 있는 것 사이의 틈(mm): z를 0.5 mm씩 나눠 톤휠의 가장 먼 점과 고정물의 가장 가까운 점을 견준다. 바깥을 도는 것과 속이 빈 통 모두 본다 */
function sweptGap(moving: THREE.Object3D, fixed: THREE.Object3D): number {
  const mv = tris(moving), fx = tris(fixed); let min = Infinity
  const zs = mv.flat().map((v) => v.z), a = Math.min(...zs), b = Math.max(...zs)
  for (let z = a; z < b; z += 0.5 * MM) {
    const R = (l: Tri[]) => l.filter((t) => Math.max(t[0].z, t[1].z, t[2].z) >= z && Math.min(t[0].z, t[1].z, t[2].z) <= z + 0.5 * MM).map((t) => slab(t, z, z + 0.5 * MM)).filter((q) => q.length)
    const out = R(mv).flat().reduce((m, [x, y]) => Math.max(m, Math.hypot(x, y)), 0), inn = R(fx).reduce((m, q) => Math.min(m, nearest(q)), Infinity)
    if (out > 0) min = Math.min(min, inn - out)
  }
  return min / MM
}
const place = (c: ToneCase, angle: number) => { node('ToneWheel').rotation.z = angle; node('Rotor').rotation.z = angle; node('Sensor').position.copy(sensorInRig(c.gap)); root.updateMatrixWorld(true) }
/** 센서 끝 면 앞에서 양쪽으로 쏘아 잰 톤휠~센서 거리(mm) */
function measured(c: ToneCase, y = 0, z = 0): number {
  const o = new THREE.Vector3(AX - TONE.tipR * MM - (c.gap / 2) * MM, AY + y * MM, WZ + z * MM)
  const hit = (d: number, n: string) => new THREE.Raycaster(o, new THREE.Vector3(d, 0, 0), 0, 0.02).intersectObject(node(n), true)[0]!.distance
  return (hit(1, 'ToneWheel') + hit(-1, 'Sensor')) / MM
}
const caseOf = (gap: number): ToneCase => ({ gap, start: TOOTH_PITCH / 2 })
/** 날(앱과 같은 모양·자리)이 뚫는 것의 이름: 날 속을 길이·폭·두께 방향으로 촘촘히 지나는 선이 톤휠·센서·너클에 닿는지 본다 */
function pierced(st: ToneState, c: ToneCase): string[] {
  place(c, st.angle); const g = bladeGeometry(); g.computeBoundingBox()
  const at = bladeInRig(st, c), pos = g.getAttribute('position'), hit = new Set<string>()
  const cut = (a: THREE.Vector3, b: THREE.Vector3) => {
    const d = b.clone().sub(a), l = d.length(), rc = new THREE.Raycaster(a, d.normalize(), 0, l)
    for (const n of ['ToneWheel', 'Sensor', 'KnuckleNear', 'KnuckleFar', 'Frame', 'Rotor']) if (rc.intersectObject(node(n), true).length) hit.add(n)
  }
  // 좁은 끝(28 mm)은 네모, 그 뒤 넓은 곳은 가장 넓은 폭으로 본다
  const half = (z: number) => { let w = 0; for (let i = 0; i < pos.count; i++) if (pos.getZ(i) <= z * MM + 1e-9) w = Math.max(w, Math.abs(pos.getY(i))); return w }
  const T = st.blade * MM, len = g.boundingBox!.max.z
  for (const [z0, z1] of [[0, 24], [24, len / MM]] as const) {
    const w = half(z1)
    for (const x of [0, T / 2, T]) for (let k = -4; k <= 4; k++) cut(new THREE.Vector3(at.x + x, at.y + (w * k) / 4, at.z + z0 * MM), new THREE.Vector3(at.x + x, at.y + (w * k) / 4, at.z + z1 * MM))
    for (let z = z0; z <= z1; z += 0.5) for (const x of [0, T]) cut(new THREE.Vector3(at.x + x, at.y - w, at.z + z * MM), new THREE.Vector3(at.x + x, at.y + w, at.z + z * MM))
  }
  return [...hit]
}
const state = (over: Partial<ToneState>, c: ToneCase): ToneState => ({ ...initialToneState(c), ...over })

beforeAll(async () => {
  const b = readFileSync(FILE)
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '')
  root = g.scene; root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).side = THREE.DoubleSide })
  root.updateMatrixWorld(true)
})

describe('톤휠 장비 모델', () => {
  it('노드가 모두 있고, 그림이 없고, 220 KB·삼각형 1.4만 개 이하', () => {
    for (const n of ['ToneStand', 'Frame', 'KnuckleNear', 'KnuckleFar', 'ToneWheel', 'Rotor', 'Sensor', 'GapPoint']) node(n)
    const g = readGlb('tone-wheel.glb')
    expect(g.images).toHaveLength(0)
    expect(g.buf.length).toBeLessThanOrEqual(220_000)
    expect(tris(root).length).toBeLessThanOrEqual(14_000)
  })
  it('앱 상수가 glb 노드 자리와 같다', () => {
    const at = (n: string) => node(n).getWorldPosition(new THREE.Vector3())
    place(caseOf(0), 0)
    expect(at('ToneWheel').distanceTo(new THREE.Vector3(...TONE_POINTS.axis))).toBeLessThan(1e-5)
    expect(at('GapPoint').distanceTo(sensorInRig(0))).toBeLessThan(1e-5)
    expect(at('Sensor').distanceTo(sensorInRig(0))).toBeLessThan(1e-5)
  })
  it('톤휠 이는 서른두 개이고 이 끝·골의 자리와 깊이가 계산과 같다', () => {
    const c = caseOf(0.5)
    for (let k = 0; k < TONE.teeth; k++) {
      place(c, k * TOOTH_PITCH); expect(Math.abs(measured(c) - 0.5), `이 ${k}`).toBeLessThan(0.01)
      place(c, (k + 0.5) * TOOTH_PITCH); expect(Math.abs(measured(c) - 0.5 - TONE.depth), `골 ${k}`).toBeLessThan(0.15)
    }
  })
  it('모두 작업대 폭 안에 있고, 틀 바닥은 작업대 윗면에, 너클은 틀에 닿아 있고 파묻히지 않는다', () => {
    place(caseOf(0.5), 0)
    const box = (n: string) => new THREE.Box3().setFromObject(node(n), true), all = box('ToneStand')
    for (const v of [all.min.x, all.min.z]) expect(v).toBeGreaterThan(-0.45)
    for (const v of [all.max.x, all.max.z]) expect(v).toBeLessThan(0.45)
    expect(Math.abs(all.min.y) / MM).toBeLessThan(0.05); expect(Math.abs(box('Frame').min.y) / MM).toBeLessThan(0.05)
    for (const n of ['KnuckleNear', 'KnuckleFar', 'Rotor']) expect(box(n).min.y, n).toBeGreaterThan(0.03)
    // 볼 조인트 컵 바닥이 앞 기둥 윗면에 놓인다(0.6 mm 안에서 맞닿거나 물려 있다)
    for (const [n, s] of [['KnuckleNear', -1], ['KnuckleFar', 1]] as const) {
      const [x, z] = [-0.215 + 0.008, s * 0.190 + 0.004]
      const up = new THREE.Raycaster(new THREE.Vector3(x, 0.09, z), new THREE.Vector3(0, 1, 0)).intersectObject(node(n), true)[0]!.point.y
      const top = new THREE.Raycaster(new THREE.Vector3(x, 0.5, z), new THREE.Vector3(0, -1, 0)).intersectObject(node('Frame'), true)[0]!.point.y
      expect(Math.abs(up - top) / MM, n).toBeLessThan(0.6)
    }
  })
})

describe('간극과 돌리기', () => {
  it.each([0.17, 0.32, 0.52, 0.92, 1.17])('이 끝이 마주 볼 때 센서까지 거리가 연습 간극과 같다 — %s mm', (gap) => {
    const c = caseOf(gap); place(c, 0)
    for (const z of [-4.5, 0, 4.5]) expect(Math.abs(measured(c, 0, z) - gap)).toBeLessThan(0.01)
    place(c, TOOTH_PITCH / 2); expect(measured(c)).toBeGreaterThan(gap + BLADE_MAX)
  })
  it('날 폭 안에서 실제로 가장 좁은 틈이 계산(clearanceAt)과 같다 — 각도마다', () => {
    const c = caseOf(0.52)
    for (let i = -20; i <= 20; i++) {
      const a = (i / 40) * TOOTH_PITCH; place(c, a)
      let min = Infinity; for (let y = -1.6; y <= 1.601; y += 0.1) min = Math.min(min, measured(c, y))
      if (facingTooth(a)) { expect(min, String(i)).toBeGreaterThan(clearanceAt(a, c.gap) - 0.01) } else expect(min, String(i)).toBeGreaterThan(c.gap + BLADE_MAX)
    }
  })
  it('톤휠은 제 축으로 돌아 흔들리지 않는다(이 끝이 모두 같은 원 위)', () => {
    place(caseOf(0.5), 0)
    const r = tris(node('ToneWheel')).flat().filter((v) => Math.abs(v.z - WZ) < 5.1 * MM).map((v) => Math.hypot(v.x - AX, v.y - AY) / MM).filter((v) => v > 47)
    expect(r.length).toBeGreaterThan(100)
    expect(Math.max(...r) - Math.min(...r)).toBeLessThan(0.02)
    expect(Math.abs(Math.max(...r) - TONE.tipR)).toBeLessThan(0.01)
  })
  it('한 바퀴 돌려도 센서·너클·틀을 뚫지 않는다(센서까지는 간극만큼)', () => {
    const c = caseOf(0.17); place(c, 0)
    expect(sweptGap(node('ToneWheel'), node('Sensor'))).toBeGreaterThan(0.16)
    for (const n of ['KnuckleNear', 'Frame', 'KnuckleFar']) expect(sweptGap(node('ToneWheel'), node(n)), n).toBeGreaterThan(1)
    for (const n of ['KnuckleNear', 'Frame', 'Sensor']) expect(sweptGap(node('Rotor'), node(n)), `디스크-${n}`).toBeGreaterThan(1)
  })
})

describe('틈새 게이지 날', () => {
  it.each([0.17, 0.52, 0.92, 1.17])('이 끝에서 끝까지 들어간 날은 아무것도 뚫지 않는다(들어가는 동안에도) — 간극 %s mm', (gap) => {
    const c = caseOf(gap)
    for (const blade of new Set([toneAnswer(c), nextBlade(toneAnswer(c), -1), 0.1])) for (const insert of [0, 0.2, 0.35, 0.5, 0.75, 1]) for (const a of [0, 0.3 * TOOTH_PITCH, -0.3 * TOOTH_PITCH]) {
      expect(pierced(state({ angle: a, blade, insert }, c), c), `날 ${blade} 정도 ${insert} 각도 ${a}`).toEqual([])
    }
  })
  it('골에서는 가장 두꺼운 날도 아무것도 뚫지 않고 끝까지 들어간다', () => {
    for (const gap of [0.17, 1.17]) for (const off of [0.4, 0.5, 0.6]) { const c = caseOf(gap); expect(pierced(state({ angle: off * TOOTH_PITCH, blade: BLADE_MAX, insert: 1 }, c), c)).toEqual([]) }
  })
  it('안 들어가는 날은 이 앞면 바로 앞(0.2 mm 안)에서 멈추고, 더 밀면 이를 뚫는다', () => {
    for (const gap of [0.17, 0.52, 0.92]) {
      const c = caseOf(gap), blade = nextBlade(toneAnswer(c), 1), stop = insertStop(blade, clearanceAt(0, gap))
      const st = state({ angle: 0, blade, insert: stop }, c)
      expect(pierced(st, c)).toEqual([])
      expect(pierced({ ...st, insert: stop + 0.05 }, c)).toContain('ToneWheel')
      const face = Math.max(...tris(node('ToneWheel')).flat().filter((v) => v.x < AX - 47 * MM).map((v) => v.z))
      const d = (bladeInRig(st, c).z - face) / MM
      expect(d).toBeGreaterThan(0); expect(d).toBeLessThan(0.2)
    }
  })
  it('손잡이(게이지 묶음)는 부츠와 너클에 닿지 않는다', () => {
    const c = caseOf(0.17); place(c, 0)
    for (const insert of [0, 1]) for (const blade of [0.1, BLADE_MAX]) {
      const b = caseBox().translate(bladeInRig(state({ blade, insert }, c), c))
      for (const n of ['ToneWheel', 'Sensor', 'KnuckleNear', 'KnuckleFar', 'Frame', 'Rotor']) expect(tris(node(n)).some((t) => b.intersectsTriangle(new THREE.Triangle(...t))), n).toBe(false)
    }
  })
})

describe('가까이 보기', () => {
  it('카메라는 틈의 면을 따라 옆에서 본다(틈이 제 폭대로 보인다), 톤휠·부츠·너클 밖에 있다', () => {
    const v = toneView(caseOf(0.5)); expect(v.back[0]).toBe(0)
    expect(Math.abs(v.at.x - (sensorInRig(0.5).x + 0.25 * MM))).toBeLessThan(1e-9)
    place(caseOf(0.5), 0)
    const back = new THREE.Vector3(...v.back).normalize()
    for (const dist of [0.03, 0.05, 0.08, 0.12]) {
      const cam = v.at.clone().addScaledVector(back, dist), rc = new THREE.Raycaster(v.at.clone().addScaledVector(back, 0.006), back, 0, dist)
      expect(rc.intersectObject(root, true).map((h) => h.object.parent?.name), `거리 ${dist} 카메라 ${cam.toArray().map((n) => n.toFixed(3))}`).toEqual([])
    }
  })
})
