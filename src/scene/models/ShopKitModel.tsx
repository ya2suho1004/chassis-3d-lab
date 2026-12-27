// 실습장 가구 묶음(public/assets/models/shop-kit.glb — scripts/blender/build_shop_kit.py로 모양을, surface.py로 표면을 만든다).
// 작업대·올려 둔 부품·분해 스탠드·기록 책상. 치수가 묶음에 없는 가구는 예전 코드 모델(fallback)로 그린다. 그림 세 장을 모두 함께 쓴다.
import { useGLTF } from '@react-three/drei'
import { useMemo, type ReactNode } from 'react'
import * as THREE from 'three'
import { assetUrl } from '../../app/assetUrl'
import { weather } from '../look/shopMaterials'

export const SHOP_KIT_URL = assetUrl('models/shop-kit.glb')
const cm = (v: number) => Math.round(v * 100)
export const benchNode = (w: number, d: number, h: number) => `Bench_${cm(w)}x${cm(d)}x${cm(h)}`

/** 가까이서 뿌옇지 않게 잔 긁힘·얼룩을 한 겹 더 입힌다(움직이지 않는 가구라 세계 좌표 무늬를 쓸 수 있다). 묶음의 재질은 함께 쓰므로 한 번만 */
const detailed = new WeakSet<THREE.Material>()
function addDetail(mat: THREE.Material) {
  if (detailed.has(mat) || !(mat instanceof THREE.MeshStandardMaterial)) return
  detailed.add(mat); weather(mat, { stain: 0.34, grime: 0.55, tile: 0.95 }); mat.needsUpdate = true
}

/** 묶음에서 노드 하나를 꺼내 원점에 놓는다(묶음 안에서는 서로 떨어져 있다) */
function useKitNode(name: string | null): THREE.Object3D | null {
  const { scene } = useGLTF(SHOP_KIT_URL, false, true)
  return useMemo(() => {
    const n = name ? scene.getObjectByName(name) : null
    if (!n) return null
    const c = n.clone(true); c.position.set(0, 0, 0)
    c.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; for (const q of [m.material].flat()) addDetail(q) } })
    return c
  }, [scene, name])
}

interface Size { w: number; d: number; h: number; fallback: ReactNode }
export function ShopWorkbench({ w, d, h, load, fallback }: Size & { load: 'transmission' | 'parts' | null }) {
  const table = useKitNode(benchNode(w, d, h))
  const top = useKitNode(load === 'transmission' ? 'Load_transmission' : load === 'parts' ? `Load_parts_${cm(w)}x${cm(d)}` : null)
  if (!table || (load && !top)) return <>{fallback}</>
  return <group><primitive object={table} />{top && <group position={[0, h, 0]}><primitive object={top} /></group>}</group>
}
const near = (a: number, b: number) => Math.abs(a - b) <= 0.05
const STANDS = { lining: { node: 'Stand_lining', w: 1.1, d: 1.0, h: 1.0 }, prop: { node: 'Stand_prop', w: 1.6, d: 1.5, h: 0.9 } } as const
export function ShopStand({ kind, w, d, h, fallback }: Size & { kind: keyof typeof STANDS }) {
  const s = STANDS[kind]
  const o = useKitNode(near(w, s.w) && near(d, s.d) && near(h, s.h) ? s.node : null)
  return o ? <primitive object={o} /> : <>{fallback}</>
}
/** 걸상은 모델 앞(+z)에 있다. 배치 자리에서 그대로 두면 걸상 다리가 제동력 시험기 덮개를 뚫어 반 바퀴 돌려 놓는다(걸상 = 북쪽, 앉으면 시험기를 본다) */
export const DESK_YAW = Math.PI
export function ShopDesk({ w, d, h, fallback }: Size) {
  const o = useKitNode(near(w, 0.5) && near(d, 0.4) && near(h, 0.75) ? 'Desk' : null)
  return o ? <primitive object={o} /> : <>{fallback}</>
}
