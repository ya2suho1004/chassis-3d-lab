// 실습장 둘레 꾸밈: 트인 쪽(서쪽 엔진 실습 구역·남쪽 전기 실습 구역) 너머 바닥과 건물 벽, 천장과 조명판, 먼 곳 안개.
// 1인칭에서 트인 쪽을 보면 빈 회색이 보이던 것을 메운다. 실제 이웃 구역 재현이 아니며(장비 없음) 걸어 들어갈 수 없다(이동 격자 밖).
// 천장 높이는 미측정 가정값. 천장·조명판은 아래쪽만 보이는 면이라 위에서 내려다보면 가리지 않는다.
import * as THREE from 'three'
import { useEffect, useMemo } from 'react'
import type { SceneLayout } from './layoutModel'
import { PALETTE, labZones } from './look/lookConfig'
import { hallFalloffTexture } from './look/lookTextures'
import { weather } from './look/shopMaterials'
import { ShopCeiling, ShopLamps, ShopPillars, ShopWalls } from './look/ShopShell'
import { hallPaintTexture } from './fill/hallPaint'
import { ZONE_PAINT } from './fill/neighborZones'
import { SpaceFillMeshes, useSpaceFill } from './fill/SpaceFill'

/** 천장 높이(m, 가정 — 미측정). 실습장 벽(3.4 m) 위는 흰 벽으로 이어 붙인다 */
export const CEILING_H = 4.2
export const LAB_WALL_H = 3.4
/** 트인 쪽 너머로 보이는 바닥 폭(m, 꾸밈) */
export const HALL_MARGIN = 10

export interface HallBounds { xMin: number; xMax: number; zMin: number; zMax: number }

/** 건물 안쪽 범위: 북·동은 실습장 외벽 그대로, 서·남은 트인 쪽 너머로 HALL_MARGIN만큼 */
export function hallBounds(layout: SceneLayout): HallBounds {
  const zones = [layout.mainZone, ...(layout.absProtrusion ? [layout.absProtrusion] : [])]
  return {
    xMin: Math.min(...zones.map((z) => z.xMin)) - HALL_MARGIN,
    xMax: Math.max(...zones.map((z) => z.xMax)),
    zMin: Math.min(...zones.map((z) => z.zMin)),
    zMax: Math.max(...zones.map((z) => z.zMax)) + HALL_MARGIN * 0.6,
  }
}

export interface DecorSpot { kind: 'pegboard' | 'cabinet' | 'rest'; x: number; z: number; rotY: number }

/** 생활 흔적 소품 자리(설계 2026-11-06 §3): 서쪽 너머 건물 벽 쪽 — 이동 격자 밖이라 걸어 들어갈 수 없고 누를 수도 없다 */
export function decorSpots(b: HallBounds, layout: SceneLayout): DecorSpot[] {
  const midZ = (layout.mainZone.zMin + layout.mainZone.zMax) / 2
  return [
    { kind: 'pegboard', x: b.xMin + 0.06, z: midZ - 2, rotY: Math.PI / 2 },
    { kind: 'cabinet', x: b.xMin + 0.45, z: midZ + 1.5, rotY: Math.PI / 2 },
    { kind: 'rest', x: b.xMin + 1.6, z: b.zMax - 1.6, rotY: Math.PI / 4 },
  ]
}

function Decor({ d }: { d: DecorSpot }) {
  if (d.kind === 'pegboard') return (
    <group position={[d.x, 1.5, d.z]} rotation-y={d.rotY}>
      <mesh><boxGeometry args={[2.4, 1.2, 0.04]} /><meshStandardMaterial color="#c9a27a" roughness={0.9} /></mesh>
      {[-0.8, -0.3, 0.2, 0.7].map((x, i) => <mesh key={i} position={[x, (i % 2) * 0.2 - 0.1, 0.05]}><boxGeometry args={[0.08, 0.45, 0.03]} /><meshStandardMaterial color={i % 2 ? '#f28c28' : '#26364a'} /></mesh>)}
    </group>
  )
  if (d.kind === 'cabinet') return (
    <group position={[d.x, 0.55, d.z]} rotation-y={d.rotY}>
      <mesh><boxGeometry args={[1.6, 1.1, 0.5]} /><meshStandardMaterial color="#26364a" roughness={0.7} /></mesh>
      {[0.3, 0, -0.3].map((y) => <mesh key={y} position={[0, y, 0.26]}><boxGeometry args={[1.4, 0.04, 0.02]} /><meshStandardMaterial color="#c98b4f" /></mesh>)}
    </group>
  )
  return (
    <group position={[d.x, 0, d.z]} rotation-y={d.rotY}>
      <mesh position={[0, 0.25, 0]}><boxGeometry args={[1.2, 0.08, 0.45]} /><meshStandardMaterial color="#b07a4a" roughness={0.9} /></mesh>
      {[-0.5, 0.5].map((x) => <mesh key={x} position={[x, 0.12, 0]}><boxGeometry args={[0.06, 0.24, 0.4]} /><meshStandardMaterial color="#8b5e34" /></mesh>)}
      <mesh position={[0.9, 0.3, 0]}><cylinderGeometry args={[0.16, 0.12, 0.3, 12]} /><meshStandardMaterial color="#c98b4f" /></mesh>
      <mesh position={[0.9, 0.62, 0]}><sphereGeometry args={[0.24, 12, 10]} /><meshStandardMaterial color="#6f9a5b" roughness={1} /></mesh>
    </group>
  )
}

/** 천장 조명판 자리(3 m 간격 격자) */
export function lightPanels(b: HallBounds, step = 3): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (let x = b.xMin + step / 2; x < b.xMax; x += step) for (let z = b.zMin + step / 2; z < b.zMax; z += step) out.push([x, z])
  return out
}

export function Surroundings({ layout }: { layout: SceneLayout }) {
  const b = useMemo(() => hallBounds(layout), [layout])
  // 공간 채우기(설계 2026-11-14): 이웃 구역 물건·벽 꾸밈(fill/). 배치가 바뀔 때만 만들고 내려놓는다(개발 서버 ?fill=0이면 null)
  const fill = useSpaceFill(b, layout)
  // 바깥 바닥은 실습장에서 멀수록 어둡게(시선이 실습장에 모이게). 공간 채우기가 켜져 있으면 구역 칠·구획선·물건 밑 그늘을 함께 구운 그림(색 포함)을 쓴다. 긁힘·얼룩은 재질이 입힌다
  const floor = useMemo(() => weather(fill
    ? new THREE.MeshStandardMaterial({ color: '#ffffff', map: hallPaintTexture(b, labZones(layout), fill.paint, fill.feet, { color: ZONE_PAINT.line, width: ZONE_PAINT.lineWidth }), roughness: 0.42 })
    : new THREE.MeshStandardMaterial({ color: PALETTE.hallFloor, map: hallFalloffTexture(b, labZones(layout)), roughness: 0.42 }), { stain: 0.5, grime: 0.8, tile: 3.1 }), [b, layout, fill])
  useEffect(() => () => { floor.dispose() }, [floor])
  const panels = useMemo(() => lightPanels(b), [b])
  const decor = useMemo(() => decorSpots(b, layout), [b, layout])
  const w = b.xMax - b.xMin, d = b.zMax - b.zMin
  const cx = (b.xMin + b.xMax) / 2, cz = (b.zMin + b.zMax) / 2
  return (
    <group>
      {/* 바깥 바닥: 실습장 바닥보다 아주 조금 아래(겹쳐 깜박이지 않게) */}
      <mesh rotation-x={-Math.PI / 2} position={[cx, -0.004, cz]} material={floor} receiveShadow><planeGeometry args={[w, d]} /></mesh>
      {/* 건물 벽·기둥·천장·형광등(껍데기 — look/ShopShell.tsx) */}
      <ShopWalls b={b} layout={layout} h={CEILING_H} />
      <ShopPillars layout={layout} h={CEILING_H} />
      <ShopCeiling b={b} h={CEILING_H} step={3} />
      <ShopLamps spots={panels} y={CEILING_H} />
      {decor.map((d) => <Decor key={d.kind} d={d} />)}
      {fill && <SpaceFillMeshes plan={fill} />}
    </group>
  )
}
