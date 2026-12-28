// 디스크 두께 연습 장면(결정 D72): 런아웃 연습과 같은 디스크(disc-fixture.glb)를 외측 마이크로미터(micrometer.glb)로 잰다.
// 재는 자리는 학생 쪽(서쪽) 가장자리, 축 높이, 가장자리에서 10 mm 안쪽. 앤빌은 안쪽 면에, 스핀들은 바깥 면(허브 볼트 쪽)에 직각으로 닿는다.
// 닿음·뚫음은 tests/thicknessRig.test.ts가 실제 glb 두 개를 앱과 같은 자리에 놓고 잰다. 눈금과 숫자는 여기서 캔버스로 그려 붙인다.
// 디스크 두께는 두 마찰판을 옮겨 바꾼다(plates → DiscRunout의 FixtureModel). 연습 전용 — 과제 판정·기록과 무관, 값은 연습용(실측 아님).
import { Html, useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { assetUrl } from '../app/assetUrl'
import { prefersReducedMotion } from '../app/reactions'
import { DISC_FIXTURE } from './DiscRunout'
import { MIC, SLEEVE_MARKS, stepMicrometer, THIMBLE_MARKS, thimbleAngle, thimbleMarkAngle, touching, type MicStage, type MicState, type ThicknessCase } from './micrometer'
import { ModelSlot } from './ModelSlot'

export const MICROMETER_URL = assetUrl('models/micrometer.glb')

// 그리는 도중 불러오기 상태가 바뀌지 않게 미리 받는다
useGLTF.preload(MICROMETER_URL, false, true)

/** 전체 보기 · 눈금 보기 */
export type MicView = 'full' | 'scale'
/**
 * 장면이 받는 것(LabScreen의 연습 훅이 만든다). open이면 카메라가 비추고 마이크로미터가 디스크 앞에 온다.
 * plates: 지금 보여 줄 디스크 두께(mm). 이 연습이 닫혀 있으면 null = 모델 그대로(22 mm). onTouch: 두 면이 막 닿았을 때 한 번
 */
export interface ThicknessPractice { st: React.MutableRefObject<MicState>; c: ThicknessCase; plates: React.MutableRefObject<number | null>; stage: MicStage; view: MicView; onTouch: () => void; open: boolean }

const MM = 0.001
/** build_micrometer.py의 치수와 같아야 한다(mm): 슬리브 0 눈금 자리, 슬리브·심블 끝·심블 반지름, 심블의 비스듬한 면 길이. tests/thicknessRig.test.ts가 glb와 대조한다 */
export const MIC_GLB = { scaleX: 46, sleeveR: 6.5, edgeR: 6.75, thimbleR: 9, bevel: 7 } as const

// ---------------- 놓는 자리(작업대 위 연습 장면 원점 기준, 축은 세계와 같다: −x 서쪽 = 학생 쪽, +z 남쪽) ----------------
/** 눈금 기준선이 학생 쪽으로 기운 각도: 카메라가 눈금을 정면에서 보게(시차 없이 읽게) 프레임의 등을 조금 내린다 */
const TILT = (30 * Math.PI) / 180
/** 영점 확인 때 디스크 가장자리에서 학생 쪽으로 떨어진 거리(m) */
const ZERO_AWAY = 0.05
export interface MicPose { p: THREE.Vector3; q: THREE.Quaternion }
const facing = (x: THREE.Vector3, z: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z))
const HOLD_Q = facing(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-Math.sin(TILT), Math.cos(TILT), 0))
/** 재는 자세. 심블(+X)은 남쪽(바깥 면), 프레임의 등(−Y)은 학생 쪽, 기준선(+Z)은 학생 쪽 위를 본다. t = 디스크 두께(mm): 앤빌 면이 안쪽 면에 오게 한다 */
export function micPose(stage: MicStage, t: number): MicPose {
  return { p: new THREE.Vector3(-(DISC_FIXTURE.discR - DISC_FIXTURE.measureIn) - (stage === 'zero' ? ZERO_AWAY : 0), DISC_FIXTURE.axisZ, -DISC_FIXTURE.centerX - (t / 2) * MM), q: HOLD_Q }
}
/** 쓰지 않을 때: 작업대 위에 눕혀 둔다. 심블과 프레임의 등이 함께 바닥에 닿게 조금 굴린 자세(tests가 떠 있지 않은지 잰다) */
export const MIC_REST: MicPose = {
  p: new THREE.Vector3(-0.2, 9.1 * MM, 0.24),
  q: facing(new THREE.Vector3(-0.5, 0, Math.sqrt(0.75)), new THREE.Vector3(0, 1, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (6.95 * Math.PI) / 180)),
}

/** 가까이 보기. diam은 화면에 크게 보일 폭(m). 눈금 보기는 기준선을 정면에서 본다 — 비스듬히 보면 심블 눈금이 어긋나 읽힌다(시차) */
export function thicknessView(view: MicView, stage: MicStage, t: number): { at: THREE.Vector3; back: readonly [number, number, number]; diam: number; xFrac: number } {
  const { p, q } = micPose(stage, t), at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).multiplyScalar(MM).applyQuaternion(q).add(p)
  if (view === 'full') return { at: at(26, 4, 0), back: [-0.62, 0.5, 0.2], diam: 0.13, xFrac: 0.5 }
  // 디스크 단계의 눈금 자리는 연습 값의 가운데쯤으로 고정한다(열린 만큼 따라다니지 않는다)
  const z = new THREE.Vector3(0, 0, 1).applyQuaternion(q)
  return { at: at(MIC_GLB.scaleX + (stage === 'zero' ? 1 : 20), 0, MIC_GLB.edgeR), back: [z.x, z.y, z.z], diam: 0.017, xFrac: 0.5 }
}

// ---------------- 눈금(캔버스 그림을 슬리브와 심블의 비스듬한 면에 감는다) ----------------
const INK = '#14171a'
const SLEEVE_ART = { x0: -2, x1: 27.5, half: (62 * Math.PI) / 180, px: 48 } as const
/** 심블 그림의 이음매가 눈금 47과 48 사이에 오게 시작 각도를 뺀다(숫자를 자르지 않게) */
const THIMBLE_ART = { from: thimbleMarkAngle(-2.5), px: 42 } as const

/** 축 둘레에 감은 면. 그림의 오른쪽 = +X, 위 = 위로 도는 쪽 */
function wrap(x0: number, x1: number, r0: number, r1: number, a0: number, a1: number, n: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  for (let i = 0; i <= n; i++) {
    const v = i / n, a = a0 + (a1 - a0) * v
    for (const [x, r, u] of [[x0, r0, 0], [x1, r1, 1]] as const) { pos.push(x * MM, r * Math.sin(a) * MM, r * Math.cos(a) * MM); uv.push(u, v) }
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals()
  return g
}
function art(wMm: number, hMm: number, px: number, draw: (g: CanvasRenderingContext2D, h: number) => void): THREE.MeshBasicMaterial {
  const c = document.createElement('canvas'); c.width = Math.round(wMm * px); c.height = Math.round(hMm * px)
  const g = c.getContext('2d')!; g.scale(c.width / wMm, c.height / hMm); g.fillStyle = INK; g.textBaseline = 'middle' // 그리는 단위는 mm
  draw(g, hMm)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
}
/** 숫자 가운데를 (x, y)에. 글자 높이는 mm(캔버스 글자 크기가 1보다 작으면 흐려져 크게 그려 줄인다) */
function number(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, align: CanvasTextAlign) {
  g.save(); g.translate(x, y); g.scale(size / 100, size / 100); g.font = 'bold 100px Arial, sans-serif'; g.textAlign = align; g.fillText(text, 0, 6); g.restore()
}
let scaleArt: { sleeve: THREE.Mesh; thimble: THREE.Mesh } | null = null
/** 눈금 두 장(한 번만 만들어 나눠 쓴다) */
function scaleMeshes() {
  if (scaleArt) return scaleArt
  const { sleeveR, edgeR, thimbleR, bevel, scaleX } = MIC_GLB
  // 슬리브: 기준선, 위 1 mm 눈금과 5 mm마다 숫자, 아래 0.5 mm 눈금
  const s = SLEEVE_ART, line = 0.1 // 가늘게: 나머지가 0.10 mm인 값에서도 마지막 눈금과 심블 끝 사이가 떨어져 보인다
  const sleeveMat = art(s.x1 - s.x0, 2 * s.half * sleeveR, s.px, (g, h) => {
    const y = h / 2, X = (v: number) => v - s.x0
    g.fillRect(X(-1.2), y - 0.07, 26.6, 0.14)
    for (const m of SLEEVE_MARKS) {
      const len = m.side === 'low' ? 1.9 : m.label !== null ? 2.6 : 1.8
      g.fillRect(X(m.at) - line / 2, m.side === 'up' ? y - len : y, line, len)
      if (m.label !== null) number(g, m.label, X(m.at), y - 3.9, 2.3, 'center')
    }
  })
  // 심블: 끝에서 시작하는 눈금 50개와 5눈금마다 숫자. 비스듬한 면은 심블 끝(edgeR)에서 굵은 곳(thimbleR)으로 벌어진다
  const slant = Math.hypot(bevel, thimbleR - edgeR), rMid = (edgeR + thimbleR) / 2, th = THIMBLE_ART
  const thimbleMat = art(slant, 2 * Math.PI * rMid, th.px, (g, h) => {
    // 심블 끝은 옅게만: 진하면 끝에 걸린 슬리브 눈금과 섞여 0.5 mm 눈금이 보이는지 가리기 어렵다
    g.globalAlpha = 0.3; g.fillRect(0, 0, 0.07, h); g.globalAlpha = 1
    for (const m of THIMBLE_MARKS) {
      const y = h - ((thimbleMarkAngle(m.k) - th.from) / (2 * Math.PI)) * h
      g.fillRect(0, y - 0.075, m.label !== null ? 3.1 : 2, 0.15)
      if (m.label !== null) number(g, m.label, 5, y, 2.4, 'center')
    }
  })
  const up = 0.03 // 쇠 면 바로 위
  scaleArt = {
    sleeve: new THREE.Mesh(wrap(scaleX + s.x0, scaleX + s.x1, sleeveR + up, sleeveR + up, -s.half, s.half, 40), sleeveMat),
    thimble: new THREE.Mesh(wrap(scaleX, scaleX + bevel, edgeR + up, thimbleR + up, th.from, th.from + 2 * Math.PI, 150), thimbleMat),
  }
  scaleArt.sleeve.name = 'SleeveScale'; scaleArt.thimble.name = 'ThimbleScale'
  return scaleArt
}

/** 열린 만큼(mm) 스핀들·심블을 물리고 돌린다. slip = 래칫이 혼자 헛돈 각도 */
export function poseMicrometer(spindle: THREE.Object3D, ratchet: THREE.Object3D | null, open: number, slip: number): void {
  spindle.position.x = open * MM
  spindle.rotation.x = thimbleAngle(open)
  if (ratchet) ratchet.rotation.x = -slip
}

/** 조작이 아니라 연출로 벌어지는 빠르기(mm/s), 디스크로 옮겨 가는 시간(초) */
const SPREAD_SPEED = 45, MOVE_SEC = 0.8

function Rig({ st, c, plates, stage, onTouch, open }: ThicknessPractice) {
  const gltf = useGLTF(MICROMETER_URL, false, true)
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene])
  const parts = useMemo(() => ({ frame: scene.getObjectByName('Frame') ?? null, spindle: scene.getObjectByName('Spindle') ?? null, ratchet: scene.getObjectByName('Ratchet') ?? null }), [scene])
  const still = useMemo(prefersReducedMotion, []) // 움직임 줄이기: 벌어지고 옮겨 가는 모습 없이 바로 그 자리에(D64)
  const group = useRef<THREE.Group>(null)
  /** 지금 화면에 보이는 것: 벌어진 만큼, 디스크 쪽으로 옮겨 간 정도(0 앞에 떠 있음 ~ 1 물리는 자리), 디스크 두께 */
  const shown = useRef({ open: st.current.open, move: stage === 'disc' ? 1 : 0, t: c.t })
  /** 이번에 닿은 것을 알렸는지 */
  const told = useRef(false)
  useLayoutEffect(() => {
    scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true } })
    const { sleeve, thimble } = scaleMeshes()
    if (parts.frame && !parts.frame.getObjectByName(sleeve.name)) parts.frame.add(sleeve.clone())
    if (parts.spindle && !parts.spindle.getObjectByName(thimble.name)) parts.spindle.add(thimble.clone())
  }, [scene, parts])
  // 닫혀 있는 동안에는 디스크를 모델 그대로 둔다(런아웃 연습과 같은 디스크)
  useLayoutEffect(() => { if (!open) return; shown.current = { open: st.current.open, move: st.current.stage === 'disc' ? 1 : 0, t: c.t }; return () => { plates.current = null } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps -- 열고 닫을 때만
  useFrame((_, delta) => {
    const g = group.current, s = st.current, v = shown.current, dt = Math.min(delta, 0.1)
    if (!g) return
    if (!open) { g.position.copy(MIC_REST.p); g.quaternion.copy(MIC_REST.q); if (parts.spindle) poseMicrometer(parts.spindle, parts.ratchet, v.open, s.slip); return }
    // 단계가 바뀌거나 새 디스크를 받으면 먼저 벌어지고, 그다음 디스크로 옮겨 간다. 그동안은 돌리지 않는다
    const goal = s.stage === 'disc' ? 1 : 0, spread = Math.abs(s.open - v.open) > 0.2
    if (still) { v.open = s.open; v.move = goal }
    else if (spread) v.open += Math.sign(s.open - v.open) * Math.min(Math.abs(s.open - v.open), SPREAD_SPEED * dt)
    else if (v.move !== goal) v.move = goal > v.move ? Math.min(goal, v.move + dt / MOVE_SEC) : goal
    if (still || (!spread && v.move === goal)) {
      stepMicrometer(s, c, dt); v.open = s.open
      if (!touching(s, c) || s.turn < 0) told.current = false
      else if (s.turn > 0 && !told.current) { told.current = true; onTouch() }
    }
    // 새 디스크가 더 두꺼우면 스핀들이 그만큼 물러난 뒤에 바꿔 끼운다(잠깐이라도 뚫지 않게)
    if (v.t !== c.t && (s.stage === 'zero' || v.open > c.t + 0.2)) v.t = c.t
    plates.current = v.t
    const from = micPose('zero', v.t), to = micPose('disc', v.t)
    g.position.lerpVectors(from.p, to.p, THREE.MathUtils.smoothstep(v.move, 0, 1)); g.quaternion.copy(to.q)
    if (parts.spindle) poseMicrometer(parts.spindle, parts.ratchet, v.open, s.slip)
  })
  return <group ref={group} position={MIC_REST.p} quaternion={MIC_REST.q}><primitive object={scene} /></group>
}

export function ThicknessRig({ position, ...p }: ThicknessPractice & { position: [number, number, number] }) {
  return (
    <group position={position}>
      <ModelSlot fallback={null} failed={p.open ? <Html position={[0, 0.3, 0]} center style={{ pointerEvents: 'none' }}><div className="label3d">연습 장비를 아직 받지 못했어요</div></Html> : null}><Rig {...p} /></ModelSlot>
    </group>
  )
}
/** 심블 눈금 한 칸의 간격(mm, 심블 끝에서) — 눈금 보기의 크기를 정할 때 쓴다 */
export const THIMBLE_DIVISION_MM = (2 * Math.PI * MIC_GLB.edgeR) / MIC.divisions
