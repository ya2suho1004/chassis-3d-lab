// 학생을 가리는 차만 비쳐 보이게 하는 계산(결정 D73). 장면에 붙이는 부품은 SeeThroughCar.tsx
// 동쪽 작업대 앞은 차 두 대와 벽 사이라 카메라를 돌려도 벽 안쪽에서 다 보이는 방향이 없다 — 그래서 카메라는 두고 차를 비치게 한다.
import * as THREE from 'three'
import type { VehiclePose } from './brakeRig'
import type { Pt, SceneEquipment, SceneLayout } from './layoutModel'
import { hidesStudent, standLookFor, type ViewMode } from './viewMode'

/** 비치게 할 세워 둔 차(시험 차는 시험기 연출이 따로 그린다) */
export const SEE_THROUGH_IDS: readonly string[] = ['camber-caster-vehicle-01', 'min-turning-radius-01']
/** 다 비쳤을 때 차의 진하기 */
export const GHOST_OPACITY = 0.18
/** 비치기 시작해서 다 비칠 때까지(초) */
const FADE = 0.3

/** 이 차가 지금 카메라와 학생 사이에서 몸을 가리는가. 1인칭과, 카메라가 스스로 돌아가는 자리(남쪽 진입, D68)는 아니다 */
export function carBlocksView(layout: SceneLayout, car: SceneEquipment, cam: { x: number; y: number; z: number }, pos: Pt, pose: VehiclePose, view: ViewMode): boolean {
  return view !== 'first' && standLookFor(layout, pos, pose) === null && hidesStudent(cam, pos, car)
}

/** 비친 정도 0(그대로)~1(다 비침)의 한 걸음 */
export function ghostStep(now: number, hidden: boolean, dt: number, instant: boolean): number {
  if (instant) return hidden ? 1 : 0
  const step = Math.min(dt, 0.1) / FADE
  return hidden ? Math.min(1, now + step) : Math.max(0, now - step)
}

/** 차의 재질을 비치는 사본으로 바꿨다가 되돌린다. 재질은 다른 장비와 함께 쓰기도 해서 원래 것은 고치지 않는다 */
export class Ghosts {
  private readonly ghostOf = new Map<THREE.Material, THREE.Material>()
  private readonly solidOf = new Map<THREE.Material, THREE.Material>()

  of(m: THREE.Material): THREE.Material {
    if (this.solidOf.has(m)) return m
    let g = this.ghostOf.get(m)
    if (!g) {
      g = m.clone()
      // clone()은 덧댄 셰이더(닳은 바닥 따위)를 옮기지 않는다
      g.onBeforeCompile = m.onBeforeCompile; g.customProgramCacheKey = m.customProgramCacheKey
      g.transparent = true; g.depthWrite = false
      this.ghostOf.set(m, g); this.solidOf.set(g, m)
    }
    return g
  }

  apply(root: THREE.Object3D, amount: number): void {
    const swap = (m: THREE.Material) => (amount > 0 ? this.of(m) : this.solidOf.get(m) ?? m)
    root.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material)
    })
    for (const [g, m] of this.solidOf) g.opacity = m.opacity * (1 - amount * (1 - GHOST_OPACITY))
  }

  dispose(): void {
    for (const g of this.solidOf.keys()) g.dispose()
    this.ghostOf.clear(); this.solidOf.clear()
  }
}
