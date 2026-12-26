// 건물 껍데기(설계 2026-12-26-realistic-equipment-look): 벽·기둥·천장·형광등 기구. 예전에는 벽마다 판이 둘씩이던 것을 한 덩어리로 합쳐 그리기 호출을 줄이고,
// 두 색 칠·얼룩·모서리 그늘은 재질(shopMaterials.ts)이 세계 좌표로 입힌다.
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { SceneLayout } from '../layoutModel'
import type { HallBounds } from '../Surroundings'
import { PALETTE } from './lookConfig'
import { detailUniform, weather } from './shopMaterials'
import { canPatch } from './surfacePatch'

type Wall4 = [x1: number, z1: number, x2: number, z2: number, nx: number, nz: number]
function wallPanel([x1, z1, x2, z2, nx, nz]: Wall4, h: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(Math.hypot(x2 - x1, z2 - z1), h)
  g.rotateY(Math.atan2(nx, nz)); g.translate((x1 + x2) / 2, h / 2, (z1 + z2) / 2)
  return g
}

/** 벽: 안쪽 면만 보인다(밖에서 내려다볼 때 가리지 않게) */
export function ShopWalls({ b, layout, h }: { b: HallBounds; layout: SceneLayout; h: number }) {
  const geo = useMemo(() => {
    const m = layout.mainZone
    const list: Wall4[] = [
      [b.xMin, b.zMin, m.xMin, b.zMin, 0, 1], [b.xMin, b.zMin, b.xMin, b.zMax, 1, 0], [b.xMin, b.zMax, b.xMax, b.zMax, 0, -1], [b.xMax, m.zMax, b.xMax, b.zMax, -1, 0],
      ...layout.walls.map((w): Wall4 => [w.from[0], w.from[1], w.to[0], w.to[1], ...((Math.abs(w.to[1] - w.from[1]) < 1e-6 ? [0, 1] : [-1, 0]) as [number, number])]),
    ]
    return mergeGeometries(list.map((w) => wallPanel(w, h)))!
  }, [b, layout, h])
  const mat = useMemo(() => weather(new THREE.MeshStandardMaterial({ color: PALETTE.wallUp, roughness: 0.78 }), { stain: 0.24, grime: 0.5, floorShade: 0.5, floorShadeH: 0.45, room: { ...b, h }, split: { y: 1.1, low: PALETTE.wallLow } }), [b, h])
  useEffect(() => () => { geo.dispose() }, [geo])
  useEffect(() => () => { mat.dispose() }, [mat])
  return <mesh name="shopWalls" geometry={geo} material={mat} receiveShadow />
}

/** 기둥: 모서리가 닳은 네모 기둥(아래 1 m 회색) */
export function ShopPillars({ layout, h }: { layout: SceneLayout; h: number }) {
  const geo = useMemo(() => layout.pillars.length === 0 ? null : mergeGeometries(layout.pillars.map((p) => { const g = new THREE.BoxGeometry(p.size, h, p.size); g.translate(p.x, h / 2, p.z); return g }))!, [layout, h])
  const mat = useMemo(() => weather(new THREE.MeshStandardMaterial({ color: PALETTE.wallUp, roughness: 0.72 }), { stain: 0.24, grime: 0.6, floorShade: 0.6, floorShadeH: 0.4, split: { y: 1.0, low: PALETTE.wallLow }, edge: { size: layout.pillars[0]?.size ?? 0.5, bare: '#8f8b82' } }), [layout])
  useEffect(() => () => { geo?.dispose() }, [geo])
  useEffect(() => () => { mat.dispose() }, [mat])
  return geo && <mesh name="shopPillars" geometry={geo} material={mat} castShadow receiveShadow />
}

/** 형광등 기구 치수(m): 갓 길이·폭·높이, 관 길이·굵기·간격, 천장에서 내려온 높이. 반사광(WorkshopEnv)도 같은 관 자리를 쓴다 */
export const LAMP = { w: 1.27, d: 0.24, h: 0.07, tube: 1.18, tubeR: 0.016, gap: 0.055 } as const
/** 관 밝기(1을 넘는 선형 값) */
const TUBE_RGB = [3.0, 3.05, 3.0] as const

function lampGeometry(): THREE.BufferGeometry {
  const paint = (g: THREE.BufferGeometry, c: readonly [number, number, number]) => { const n = g.attributes.position!.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g }
  const top = new THREE.BoxGeometry(LAMP.w, 0.03, 0.10); top.translate(0, -0.015, 0)
  const shade = new THREE.PlaneGeometry(LAMP.w, LAMP.d); shade.rotateX(Math.PI / 2); shade.translate(0, -0.032, 0)
  const lip = [-1, 1].map((s) => { const g = new THREE.BoxGeometry(LAMP.w, 0.028, 0.006); g.translate(0, -0.044, (s * LAMP.d) / 2); return paint(g, [0.52, 0.52, 0.5]) })
  const tubes = [-1, 1].map((s) => { const g = new THREE.CylinderGeometry(LAMP.tubeR, LAMP.tubeR, LAMP.tube, 6, 1, true); g.rotateZ(Math.PI / 2); g.translate(0, -0.055, s * LAMP.gap); return paint(g, TUBE_RGB) })
  return mergeGeometries([paint(top, [0.6, 0.6, 0.58]), paint(shade, [0.92, 0.93, 0.9]), ...lip, ...tubes])!
}
/** 형광등 기구: 묶어 그리기 한 번. 천장은 아래에서만 보이는 면이라, 카메라가 천장보다 높으면(내려다보기) 기구도 그리지 않는다 */
export function ShopLamps({ spots, y }: { spots: Array<[number, number]>; y: number }) {
  const mesh = useMemo(() => {
    const im = new THREE.InstancedMesh(lampGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), spots.length), m = new THREE.Matrix4()
    spots.forEach(([x, z], i) => im.setMatrixAt(i, m.makeTranslation(x, y, z)))
    im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; im.name = 'shopLamps'
    return im
  }, [spots, y])
  useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); mesh.dispose() }, [mesh])
  useFrame(({ camera }) => { mesh.visible = camera.position.y < y })
  return <primitive object={mesh} />
}

/** 천장 재질이 기본 셰이더에 끼우는 줄 */
export const CEILING_ANCHORS = { vertex: ['#include <common>', '#include <project_vertex>'], fragment: ['#include <common>', '#include <color_fragment>'] } as const
/** 천장: 판 이음매와 얼룩, 등기구 둘레의 밝은 빛 번짐(가장 가까운 격자 칸의 등으로 계산 — 겹쳐 그리는 빛 판이 없다) */
export function makeCeilingMaterial(b: HallBounds, step: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: PALETTE.ceiling })
  if (!canPatch(THREE.ShaderLib.basic.fragmentShader, CEILING_ANCHORS.fragment) || !canPatch(THREE.ShaderLib.basic.vertexShader, CEILING_ANCHORS.vertex)) return m
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { lkWall: detailUniform('wall-detail'), lkRoom: { value: new THREE.Vector4(b.xMin, b.xMax, b.zMin, b.zMax) }, lkStep: { value: step } })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLk;').replace('#include <project_vertex>', '#include <project_vertex>\nvLk = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLk; uniform sampler2D lkWall; uniform vec4 lkRoom; uniform float lkStep;').replace('#include <color_fragment>', `#include <color_fragment>
  { vec2 p = vLk.xz; vec3 t = texture2D( lkWall, p / 3.4 ).rgb, t2 = texture2D( lkWall, p.yx / 11.0 ).rgb;
    float v = 0.60 + ( t.r - 0.5 ) * 0.10 + ( t2.r - 0.5 ) * 0.30 - t2.g * 0.10;
    vec2 q = abs( mod( p - lkRoom.xz, lkStep ) - lkStep * 0.5 ); vec2 e = max( q - vec2( 0.6, 0.1 ), 0.0 ); v += 0.42 * exp( - dot( e, e ) * 9.0 ) + 0.13 * exp( - dot( e, e ) * 1.1 );
    vec2 g = abs( fract( p / vec2( 1.2, 0.6 ) ) - 0.5 ) * vec2( 1.2, 0.6 ); float fw = fwidth( p.x ) + fwidth( p.y ); float seam = 1.0 - smoothstep( 0.004, 0.004 + max( fw, 0.004 ), min( 0.6 - g.x, 0.3 - g.y ) ); v *= 1.0 - 0.22 * seam * clamp( 0.03 / max( fw, 0.004 ), 0.0, 1.0 );
    float c = min( min( p.x - lkRoom.x, lkRoom.y - p.x ), min( p.y - lkRoom.z, lkRoom.w - p.y ) ); v *= 1.0 - 0.35 * exp( - c * 1.6 );
    diffuseColor.rgb *= v; }`)
  }
  m.customProgramCacheKey = () => 'look-ceiling'
  return m
}
export function ShopCeiling({ b, h, step }: { b: HallBounds; h: number; step: number }) {
  const w = b.xMax - b.xMin, d = b.zMax - b.zMin
  const mat = useMemo(() => makeCeilingMaterial(b, step), [b, step])
  useEffect(() => () => { mat.dispose() }, [mat])
  return <mesh name="shopCeiling" rotation-x={Math.PI / 2} position={[(b.xMin + b.xMax) / 2, h, (b.zMin + b.zMax) / 2]} material={mat}><planeGeometry args={[w, d]} /></mesh>
}
