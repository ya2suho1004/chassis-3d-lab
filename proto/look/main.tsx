// 겉모습 시안 보기: LabScene만 띄운다. 기록·전송·채팅·과제 판정 코드는 넣지 않는다.
// 주소 인자: q=low|high(기본 low) · cam=hero|tester|carclose|turncar|lifts|… · bare=1(단추 숨김) · people=0(사람 숨김) · swap=…(assetUrl.look.ts)
import { _roots } from '@react-three/fiber'
import { useProgress } from '@react-three/drei'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type * as THREE from 'three'
import rawLayout from '../../src/data/layout/layout.dev-provisional.json'
import { brakeRigState } from '../../src/scene/brakeRig'
import { LabScene } from '../../src/scene/LabScene'
import { loadSceneLayout, vehiclePlacement, type Pt } from '../../src/scene/layoutModel'
import '../../src/styles.css'

type Cam = { label: string; pos: [number, number, number]; target: [number, number, number]; fov: number }
/** 구도 좌표는 scripts/lookdev/lookdev.mjs의 CAMS와 같다 */
const CAMS: Record<string, Cam> = {
  hero: { label: '전체', pos: [-1.2, 2.3, 9.0], target: [8.5, 0.8, 5.5], fov: 50 },
  tester: { label: '시험기', pos: [14.3, 1.8, 12.3], target: [16.4, 0.8, 8.4], fov: 50 },
  lifts: { label: '리프트', pos: [0.5, 2.0, 14.5], target: [8, 0.6, 10.2], fov: 50 },
  carclose: { label: '차 가까이', pos: [14.6, 1.5, 9.9], target: [16.0, 0.9, 7.4], fov: 50 },
  turncar: { label: '회전반경 차', pos: [1.2, 1.5, 7.6], target: [4.4, 0.6, 4.4], fov: 50 },
  north: { label: '북쪽 벽', pos: [7.5, 1.7, 6.0], target: [6.5, 1.0, 1.2], fov: 55 },
  bench: { label: '부품대', pos: [15.6, 1.5, 2.6], target: [17.65, 0.95, 1.9], fov: 45 },
}
const args = new URLSearchParams(location.search)

type RootState = { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; minDistance: number; maxDistance: number; minPolarAngle: number; maxPolarAngle: number; enablePan: boolean; update: () => void } | null; gl: THREE.WebGLRenderer; scene: THREE.Scene }
/** 캔버스의 장면 상태(R3F 8) */
const sceneState = (): RootState | null => {
  const c = document.querySelector('canvas')
  const root = c && (_roots as Map<unknown, { store: { getState: () => unknown } }>).get(c)
  return root ? (root.store.getState() as RootState) : null
}
function setCam(c: Pick<Cam, 'pos' | 'target' | 'fov'>): boolean {
  const st = sceneState()
  if (!st?.controls) return false
  const k = st.controls
  k.minDistance = 0.05; k.maxDistance = 60; k.minPolarAngle = 0; k.maxPolarAngle = Math.PI * 0.53; k.enablePan = true
  if (args.get('people') === '0') st.camera.layers.disable(2); else st.camera.layers.enable(2) // 사람은 레이어 2(CharacterModel)
  st.camera.position.set(...c.pos); k.target.set(...c.target); st.camera.fov = c.fov; st.camera.updateProjectionMatrix(); k.update()
  return true
}
declare global { interface Window { __look?: { setCam: typeof setCam; state: typeof sceneState; cams: typeof CAMS; ready: boolean } } }
window.__look = { setCam, state: sceneState, cams: CAMS, ready: false }

const base = loadSceneLayout(rawLayout)
const v = vehiclePlacement(base, null)
const layout = { ...base, equipment: base.equipment.map((e) => (e.id === 'brake-vehicle-01' ? { ...e, x: v.x, z: v.z, rotation: v.rotation } : e)) }
const none: string[] = []
const nothing = () => {}

function App() {
  const [low, setLow] = useState(args.get('q') !== 'high')
  const [cam, setCamName] = useState(args.get('cam') && CAMS[args.get('cam')!] ? args.get('cam')! : 'hero')
  const [up, setUp] = useState<string[]>(args.get('up') ? ['lift-zone-01/b'] : none)
  const move = useRef<Pt | null>(null)
  const rig = useMemo(() => brakeRigState(null, null), [])
  const { active, progress } = useProgress()
  const go = useCallback((name: string) => { setCamName(name); setCam(CAMS[name]!) }, [])
  // 불러오기가 끝나고 장면이 자리 잡으면 고른 구도로 옮긴다
  useEffect(() => {
    if (active || progress < 100) return
    let n = 0
    const t = setInterval(() => { if (setCam(CAMS[cam]!) && ++n >= 2) { clearInterval(t); window.__look!.ready = true } }, 400)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, progress, low])
  return (
    <div className={args.get('bare') ? 'bare' : ''} style={{ height: '100%' }}>
      <style>{'.label3d{display:none!important}'}</style>
      <div className="bar">
        {Object.entries(CAMS).map(([k, c]) => <button key={k} className={k === cam ? 'on' : ''} onClick={() => go(k)}>{c.label}</button>)}
        <button onClick={() => setUp((u) => (u.length ? none : ['lift-zone-01/b']))}>리프트 {up.length ? '내리기' : '올리기'}</button>
        <button onClick={() => { window.__look!.ready = false; setLow((x) => !x) }}>품질 {low ? '낮음(태블릿)' : '높음(PC)'}</button>
      </div>
      <LabScene layout={layout} start={layout.studentStart} selectedId={null} highlightIds={none} lowSpec={low} antialias={args.get('aa') === '1'} raisedLiftIds={up}
        onSelectEquipment={nothing} onNpcTap={nothing} onMove={nothing} moveRequestRef={move} rig={rig} labelMode="focus" viewMode="overview" />
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
