// 수동변속기 입력축 엔드플레이 연습 장면: 받침대에 세운 변속기(mt-endplay.glb) + 케이스 윗면에 붙인 다이얼 게이지(dial-gauge.glb).
// 측정축은 수직으로 내려와 입력축 끝 면에 닿고, 미리 눌림(preload)만큼 들어가 있다(tests/endPlayRig.test.ts가 실제 glb로 잰다).
// 축을 올리고 내리면(push) 엔드플레이만큼 움직여 바늘이 오간다(endPlay.ts). 실제 움직임은 눈에 안 보일 만큼 작아
// 누르는 동안 지렛대로 끼운 드라이버가 눈에 보이게 기운다. 연습 전용 — 과제 판정·기록과 무관, 값은 연습용(실측 아님).
import { Html, useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { assetUrl } from '../app/assetUrl'
import { prefersReducedMotion } from '../app/reactions'
import { endPlayTravel, stepEndPlay, type EndPlayCase, type EndPlayState } from './endPlay'
import { ModelSlot } from './ModelSlot'
import { DialGaugeModel, DIAL_GAUGE_URL } from './models/DialGaugeModel'

export const MT_ENDPLAY_URL = assetUrl('models/mt-endplay.glb')

// 그리는 도중 불러오기 상태가 바뀌지 않게 미리 받는다
useGLTF.preload(MT_ENDPLAY_URL, false, true)
useGLTF.preload(DIAL_GAUGE_URL, false, true)

export const END_PLAY_BENCH_ID = 'mt-endplay-bench-01'
/** 작업대 가운데 기준 연습 장면 자리(받침대가 작업대 가운데에 오게) */
export const END_PLAY_RIG_AT = { x: 0, z: -0.04 } as const

/** 장면이 받는 것(LabScreen의 연습 훅이 만든다). open이면 카메라가 가까이 비춘다 */
export interface EndPlayPractice { st: React.MutableRefObject<EndPlayState>; c: EndPlayCase; bezelDeg: number; open: boolean }

/**
 * glb 노드 자리(뿌리 기준, three 좌표). 테스트가 glb와 대조한다.
 * measure: 입력축 끝 면, base: 자석 받침이 붙는 케이스 윗면, lever: 드라이버를 받치는 점(mt-endplay),
 * contact·indicator: 게이지 볼 끝·눈금판 가운데(dial-gauge, 돌리기 전)
 */
export const EP_GLB_POINTS = {
  measure: [0, 0.4745, -0.012], base: [-0.011, 0.4, 0.148], lever: [-0.012, 0.1436, -0.107],
  contact: [0.16, 0.0735, 0.011], indicator: [0.16, 0.135, 0],
} as const
const UP = new THREE.Vector3(0, 1, 0)
/** 게이지를 세로축으로 돌려 눈금판이 서(−x, 학생 쪽)를, 자석 받침이 남(+z, 케이스가 넓은 쪽)에 오게 한다 */
export const EP_GAUGE_YAW = Math.PI / 2

/** 게이지 뿌리 자리: 접촉점(측정축이 다 나온 자리)이 입력축 끝 면보다 미리 눌림만큼 아래에 오게 */
export function endPlayGaugeRoot(preload: number): THREE.Vector3 {
  const { measure: m, contact: c } = EP_GLB_POINTS
  return new THREE.Vector3(...m).addScaledVector(UP, -preload / 1000).sub(new THREE.Vector3(...c).applyAxisAngle(UP, EP_GAUGE_YAW))
}
/** 장면 원점 기준 눈금판 가운데 */
export function endPlayFaceInRig(preload: number): THREE.Vector3 {
  return endPlayGaugeRoot(preload).add(new THREE.Vector3(...EP_GLB_POINTS.indicator).applyAxisAngle(UP, EP_GAUGE_YAW))
}

/** 드라이버가 젖혀지는 축(three 좌표): 이 축으로 +로 돌리면 손잡이가 바깥·아래로, 안쪽 끝이 위로 간다. build_mt_endplay.py LEVER_DIR와 맞춘다 */
export const EP_LEVER = { axis: new THREE.Vector3(0, 1, 0).cross(new THREE.Vector3(-0.0995, 0, -0.995)).normalize() } as const
/** 누르는 방향에 따라 드라이버가 기운 각도(rad): 들어 올릴 때 젖혀지고, 내릴 때 조금 되돌아온다 */
export function leverTilt(push: number): number { return ((push > 0 ? 5 : push < 0 ? -1.5 : 0) * Math.PI) / 180 }

/** 가까이 보기: 눈금판과 그 아래 입력축 끝이 함께 보이게 둘 사이를 비춘다. diam은 화면에 크게 보일 폭(m) — 눈금판 지름보다 넓게 */
export function endPlayView(c: EndPlayCase): { at: THREE.Vector3; back: readonly [number, number, number]; diam: number; xFrac: number } {
  return { at: endPlayFaceInRig(c.preload).add(new THREE.Vector3(0, -0.018, 0)), back: [-0.27, 0.06, 0.05], diam: 0.08, xFrac: 0.58 }
}

function Rig({ st, c, bezelDeg }: Omit<EndPlayPractice, 'open'>) {
  const gltf = useGLTF(MT_ENDPLAY_URL, false, true)
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene])
  const parts = useMemo(() => {
    const shaft = scene.getObjectByName('InputShaft') ?? null
    return { shaft, rest: shaft?.position.y ?? 0, lever: scene.getObjectByName('Lever') ?? null }
  }, [scene])
  useLayoutEffect(() => { scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true } }) }, [scene])
  const travelRef = useRef(c.preload)
  const tilt = useRef(0)
  const still = useMemo(prefersReducedMotion, []) // 움직임 줄이기: 드라이버가 스르르 기울지 않고 바로 그 자리로(D64)
  const root = useMemo(() => endPlayGaugeRoot(c.preload), [c.preload])
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1), s = st.current
    stepEndPlay(s, c, dt)
    travelRef.current = endPlayTravel(s, c)
    if (parts.shaft) parts.shaft.position.y = parts.rest + s.s / 1000
    const goal = leverTilt(s.push)
    tilt.current = still ? goal : tilt.current + (goal - tilt.current) * (1 - Math.exp(-9 * dt))
    parts.lever?.quaternion.setFromAxisAngle(EP_LEVER.axis, tilt.current)
  })
  return (
    <group>
      <primitive object={scene} />
      <group position={root} rotation-y={EP_GAUGE_YAW}><DialGaugeModel travelRef={travelRef} bezelDeg={bezelDeg} /></group>
    </group>
  )
}

export function EndPlayRig({ position, st, c, bezelDeg, open }: EndPlayPractice & { position: [number, number, number] }) {
  return (
    <group position={position}>
      <ModelSlot fallback={null} failed={open ? <Html position={[0, 0.3, 0]} center style={{ pointerEvents: 'none' }}><div className="label3d">연습 장비를 아직 받지 못했어요</div></Html> : null}><Rig st={st} c={c} bezelDeg={bezelDeg} /></ModelSlot>
    </group>
  )
}
