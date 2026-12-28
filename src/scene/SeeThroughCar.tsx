// 차가 카메라와 학생 사이에 서서 몸을 가리면 그 차만 비쳐 보이게 한다(결정 D73). 카메라는 움직이지 않는다
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from 'react'
import * as THREE from 'three'
import type { VehiclePose } from './brakeRig'
import type { Pt, SceneEquipment, SceneLayout } from './layoutModel'
import { carBlocksView, Ghosts, ghostStep } from './seeThrough'
import type { ViewMode } from './viewMode'

/** 가리는지 볼 때 쓰는 지금 상태. busy: 가까이 보기·대화 중(그때는 원래대로 보인다) */
export interface SeeState { layout: SceneLayout; posRef: MutableRefObject<Pt>; pose: VehiclePose; view: ViewMode; busy: boolean }

const prefersReducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function SeeThroughCar({ car, see, children }: { car: SceneEquipment; see: SeeState; children: ReactNode }) {
  const { camera, gl, scene } = useThree()
  const root = useRef<THREE.Group>(null)
  const ghosts = useMemo(() => new Ghosts(), [])
  const amount = useRef(0)
  /** 비치는 재질의 셰이더를 미리 만들었는가 — 처음 가려질 때 화면이 멈칫하지 않게 다 만들어진 뒤에 비친다 */
  const ready = useRef<'no' | 'making' | 'yes'>('no')
  useEffect(() => () => ghosts.dispose(), [ghosts])
  useFrame((_, dt) => {
    const g = root.current
    if (!g) return
    const hidden = !see.busy && carBlocksView(see.layout, car, camera.position, see.posRef.current, see.pose, see.view)
    if (hidden && ready.current === 'no') {
      ready.current = 'making'
      const probe = new THREE.Group()
      g.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) for (const m of [mesh.material].flat()) probe.add(new THREE.Mesh(mesh.geometry, ghosts.of(m))) })
      const done = () => { ready.current = 'yes' }
      gl.compileAsync(probe, camera, scene).then(done, done)
    }
    const next = ghostStep(amount.current, hidden && ready.current === 'yes', dt, !!prefersReducedMotion)
    if (next === 0 && amount.current === 0) return
    amount.current = next
    ghosts.apply(g, next)
  })
  return <group ref={root}>{children}</group>
}
