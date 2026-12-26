// 겉모습 보기: 실습장 장면(LabScene)만 띄운다. 기록·전송·채팅·과제 판정 코드는 넣지 않는다.
// 주소 인자: q=low|high(기본 low) · cam=구도 이름(cams.mjs) · bare=1(단추 숨김) · aa=1(품질 낮음에서도 계단 줄이기) · up=1(가운데 리프트 올림)
import { _roots } from '@react-three/fiber'
import { useProgress } from '@react-three/drei'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type * as THREE from 'three'
import rawLayout from '../../../src/data/layout/layout.dev-provisional.json'
import { brakeRigState } from '../../../src/scene/brakeRig'
import { LabScene } from '../../../src/scene/LabScene'
import { loadSceneLayout, vehiclePlacement, type Pt } from '../../../src/scene/layoutModel'
import '../../../src/styles.css'
import { CAMS as RAW } from '../cams.mjs'

type Cam = { pos: [number, number, number]; target: [number, number, number]; fov: number }
const CAMS = RAW as unknown as Record<string, Cam>
const LABELS: Record<string, string> = { hero: '전체', tester: '시험기', lifts: '리프트', carclose: '차 가까이', turncar: '회전반경 차', north: '북쪽', bench: '부품대', eastwide: '동쪽 벽', westview: '서쪽 너머' }
const args = new URLSearchParams(location.search)

type RootState = { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; minDistance: number; maxDistance: number; minPolarAngle: number; maxPolarAngle: number; enablePan: boolean; update: () => void } | null; gl: THREE.WebGLRenderer; scene: THREE.Scene }
/** 캔버스의 장면 상태(R3F 8) */
const sceneState = (): RootState | null => {
  const c = document.querySelector('canvas')
  const root = c && (_roots as Map<unknown, { store: { getState: () => unknown } }>).get(c)
  return root ? (root.store.getState() as RootState) : null
}
function setCam(c: Cam): boolean {
  const st = sceneState()
  if (!st?.controls) return false
  const k = st.controls
  k.minDistance = 0.05; k.maxDistance = 60; k.minPolarAngle = 0; k.maxPolarAngle = Math.PI * 0.53; k.enablePan = true
  st.camera.position.set(...c.pos); k.target.set(...c.target); st.camera.fov = c.fov; st.camera.updateProjectionMatrix(); k.update()
  return true
}
declare global { interface Window { __still?: { setCam: typeof setCam; state: typeof sceneState; ready: boolean } } }
window.__still = { setCam, state: sceneState, ready: false }

const base = loadSceneLayout(rawLayout)
const v = vehiclePlacement(base, null)
const layout = { ...base, equipment: base.equipment.map((e) => (e.id === 'brake-vehicle-01' ? { ...e, x: v.x, z: v.z, rotation: v.rotation } : e)) }
const LIFT = 'lift-zone-01/b'
const none: string[] = []
const nothing = () => {}

function App() {
  const [low, setLow] = useState(args.get('q') !== 'high')
  const [cam, setCamName] = useState(CAMS[args.get('cam') ?? ''] ? args.get('cam')! : 'hero')
  const [up, setUp] = useState(args.get('up') === '1')
  const raised = useMemo(() => (up ? [LIFT] : none), [up])
  const move = useRef<Pt | null>(null)
  const rig = useMemo(() => brakeRigState(null, null), [])
  const { active, progress } = useProgress()
  // 불러오기가 끝나고 장면이 자리 잡으면 고른 구도로 옮긴다
  useEffect(() => {
    if (active || progress < 100) return
    let n = 0
    const t = setInterval(() => { if (setCam(CAMS[cam]!) && ++n >= 2) { clearInterval(t); window.__still!.ready = true } }, 400)
    return () => clearInterval(t)
  }, [active, progress, low, cam])
  return (
    <div style={{ height: '100%' }}>
      <style>{'.label3d{display:none!important}'}</style>
      {args.get('bare') !== '1' && (
        <div className="bar">
          {Object.entries(LABELS).map(([k, l]) => <button key={k} className={k === cam ? 'on' : ''} onClick={() => { setCamName(k); setCam(CAMS[k]!) }}>{l}</button>)}
          <button onClick={() => setUp((x) => !x)}>리프트 {up ? '내리기' : '올리기'}</button>
          <button onClick={() => { window.__still!.ready = false; setLow((x) => !x) }}>품질 {low ? '낮음(태블릿)' : '높음(PC)'}</button>
        </div>
      )}
      <LabScene layout={layout} start={layout.studentStart} selectedId={null} highlightIds={none} lowSpec={low} antialias={args.get('aa') === '1'} raisedLiftIds={raised}
        onSelectEquipment={nothing} onNpcTap={nothing} onMove={nothing} moveRequestRef={move} rig={rig} labelMode="focus" viewMode="overview" />
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
