// 톤휠 간극 연습 장면: 연두 틀에 달린 앞 너클 둘(tone-wheel.glb) + 코드로 그린 틈새 게이지 날(두께가 바뀌므로).
// 톤휠을 돌리면(spin) 이 끝과 골이 번갈아 센서 앞에 오고, 날(push)은 톤휠 축과 나란하게 틈으로 들어간다. 계산은 toneWheel.ts.
// 간극과 날 두께는 크기를 부풀리지 않고 그대로 그린다. 카메라가 틈의 면을 따라 옆에서 5 cm쯤까지 다가간다.
// 실제 glb와 뚫거나 뜨는 곳이 없는지는 tests/toneWheelRig.test.ts가 잰다. 연습 전용 — 과제 판정·기록과 무관, 값은 연습용(실측 아님).
import { Html, useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { assetUrl } from '../app/assetUrl'
import { prefersReducedMotion } from '../app/reactions'
import { ModelSlot } from './ModelSlot'
import { TONE, bladeShift, bladeTipAt, clearanceAt, stepTone, type ToneCase, type ToneState } from './toneWheel'

export const TONE_WHEEL_URL = assetUrl('models/tone-wheel.glb')
// 그리는 도중 불러오기 상태가 바뀌지 않게 미리 받는다
useGLTF.preload(TONE_WHEEL_URL, false, true)

export const TONE_BENCH_ID = 'parts-bench-01/톤휠'
/** 작업대 가운데 기준 연습 장면 자리 */
export const TONE_RIG_AT = { x: 0, z: 0 } as const

/** 장면이 받는 것(LabScreen의 연습 훅이 만든다). open이면 카메라가 가까이 비추고 날을 꺼내 든다 */
export interface TonePractice { st: React.MutableRefObject<ToneState>; c: ToneCase; open: boolean }

/** glb 자리(뿌리 기준, three 좌표 m): 잴 쪽 톤휠의 축과 두께 가운데. 센서는 −x 쪽에서 이 끝을 본다 */
export const TONE_POINTS = { axis: [-0.1, 0.2, -0.235] } as const
const MM = 0.001

/** 센서 끝 면 가운데(장면 원점 기준): 이 끝 원에서 간극만큼 뒤로 물린다 */
export function sensorInRig(gap: number): THREE.Vector3 {
  const [x, y, z] = TONE_POINTS.axis
  return new THREE.Vector3(x - (TONE.tipR + gap) * MM, y, z)
}

/** 날 모양(두께 1 m로 만들어 x로 줄여 쓴다): 원점 = 끝의 센서 쪽 면 가운데, +x 두께, +z 손잡이 쪽. 톤휠에 넣는 끝 26 mm는 좁다 */
const BLADE = { narrow: 26, wide: 38, length: 72, half: 5.5 } as const
export function bladeGeometry(): THREE.BufferGeometry {
  const t = TONE.bladeTip / 2, { narrow, wide, length, half } = BLADE, s = new THREE.Shape()
  const pts: [number, number][] = [[0, -t + 0.4], [0.4, -t], [narrow, -t], [wide, -half], [length, -half], [length, half], [wide, half], [narrow, t], [0.4, t], [0, t - 0.4]]
  pts.forEach(([z, y], i) => (i ? s.lineTo(-z * MM, y * MM) : s.moveTo(-z * MM, y * MM)))
  return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).rotateY(Math.PI / 2)
}
/** 날 묶음(손잡이) 크기(m)와, 날 원점 기준 상자 */
const CASE = { w: 5 * MM, h: 13 * MM, l: 82 * MM, z: 66 * MM } as const
export function caseBox(): THREE.Box3 { return new THREE.Box3(new THREE.Vector3(-CASE.w / 2, -CASE.h / 2, CASE.z), new THREE.Vector3(CASE.w / 2, CASE.h / 2, CASE.z + CASE.l)) }

/** 날 원점(장면 원점 기준) */
export function bladeInRig(st: ToneState, c: ToneCase): THREE.Vector3 {
  const s = sensorInRig(c.gap)
  return s.add(new THREE.Vector3(bladeShift(st.blade, clearanceAt(st.angle, c.gap), st.insert) * MM, 0, bladeTipAt(st.insert) * MM))
}

/** 가까이 보기: 틈 가운데를, 틈의 면을 따라(x 없이) 안쪽 위에서 내려다본다 — 틈과 날 두께가 제 폭대로 보이고 이와 골도 구별된다 */
export function toneView(c: ToneCase): { at: THREE.Vector3; back: readonly [number, number, number]; diam: number; xFrac: number } {
  const at = sensorInRig(c.gap)
  return { at: at.add(new THREE.Vector3((c.gap / 2) * MM, 0, 0.002)), back: [0, 0.36, 0.93], diam: 0.016, xFrac: 0.5 }
}

/** 아주 가까이 비추므로 무엇이 무엇인지 이름을 붙인다. 누르기는 막지 않는다 */
const Name = ({ at, children }: { at: [number, number, number]; children: string }) => <Html position={at} center zIndexRange={[4, 0]} style={{ pointerEvents: 'none' }}><div className="label3d">{children}</div></Html>

function Blade({ st, c }: { st: React.MutableRefObject<ToneState>; c: ToneCase }) {
  const g = useRef<THREE.Group>(null), strip = useRef<THREE.Mesh>(null)
  const geo = useMemo(bladeGeometry, [])
  const brass = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d9ab45', metalness: 0.45, roughness: 0.4 }), [])
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: '#8d9399', metalness: 0.7, roughness: 0.4 }), [])
  useLayoutEffect(() => () => { geo.dispose(); brass.dispose(); steel.dispose() }, [geo, brass, steel])
  useFrame(() => {
    g.current?.position.copy(bladeInRig(st.current, c))
    if (strip.current) strip.current.scale.x = st.current.blade * MM
  })
  return (
    <group ref={g} position={bladeInRig(st.current, c)}>
      <mesh ref={strip} geometry={geo} material={brass} scale-x={st.current.blade * MM} castShadow receiveShadow />
      <mesh material={steel} position-z={CASE.z + CASE.l / 2} castShadow><boxGeometry args={[CASE.w, CASE.h, CASE.l]} /></mesh>
    </group>
  )
}

function Rig({ st, c, open }: TonePractice) {
  const gltf = useGLTF(TONE_WHEEL_URL, false, true)
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene])
  const still = useMemo(prefersReducedMotion, []) // 움직임 줄이기: 날이 바로 그 자리에 놓인다(D64)
  const parts = useMemo(() => ({ turn: ['ToneWheel', 'Rotor'].map((n) => scene.getObjectByName(n)), sensor: scene.getObjectByName('Sensor') }), [scene])
  useLayoutEffect(() => { scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true } }) }, [scene])
  useLayoutEffect(() => { parts.sensor?.position.copy(sensorInRig(c.gap)) }, [parts, c.gap])
  useFrame((_, dt) => {
    stepTone(st.current, c, Math.min(dt, 0.1), still)
    for (const o of parts.turn) if (o) o.rotation.z = st.current.angle
  })
  const s = sensorInRig(c.gap)
  return (
    <group>
      <primitive object={scene} />
      {open && <><Blade st={st} c={c} /><Name at={[s.x - 9 * MM, s.y, s.z]}>휠 속도 센서</Name><Name at={[s.x + 9 * MM, s.y + 1.5 * MM, s.z]}>톤휠</Name></>}
    </group>
  )
}

export function ToneWheelRig({ position, ...p }: TonePractice & { position: [number, number, number] }) {
  return (
    <group position={position}>
      <ModelSlot fallback={null} failed={p.open ? <Html position={[0, 0.3, 0]} center style={{ pointerEvents: 'none' }}><div className="label3d">연습 장비를 아직 받지 못했어요</div></Html> : null}><Rig {...p} /></ModelSlot>
    </group>
  )
}
