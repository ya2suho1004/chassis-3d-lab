// 바깥 바닥의 밝기 그림(설계 2026-11-11 §4.5·§4.6). 그림 파일 없이, 점마다 계산해서 만든다. 바닥·벽·천장의 얼룩과 긁힘은 shopMaterials.ts가 무늬 그림으로 입힌다.
// 캔버스의 번짐(gradient)·흐림(filter)은 쓰지 않는다: 크롬은 번짐에 미세한 점을 섞어 바닥에 잔 그물 무늬가 보였고, 흐림은 일부 사파리에서 안 된다.
// 만든 그림은 한 번만 만들어 여러 곳이 함께 쓴다. 받은 쪽에서 설정(반복 수 등)을 바꾸지 않는다.
import * as THREE from 'three'
import type { Bounds } from './lookConfig'

/** 바깥 바닥 밝기(sRGB 회색 0~255): 실습장 구역 안과 둘레 1.3 m는 255, 6.8 m 밖은 140 */
export function hallFalloffAt(x: number, z: number, zones: Bounds[]): number {
  let dist = Infinity
  for (const r of zones) dist = Math.min(dist, Math.hypot(Math.max(r.xMin - x, 0, x - r.xMax), Math.max(r.zMin - z, 0, z - r.zMax)))
  const t = Math.min(1, Math.max(0, (dist - 1.3) / 5.5))
  return 255 - (255 - 140) * (t * t * (3 - 2 * t))
}

const cache = new Map<string, THREE.DataTexture>()
const SIZE = 128
/** 바깥 바닥 판(x: 서→동 = u, z: 북→남 = v 1→0)에 맞춘 밝기 그림 */
export function hallFalloffTexture(hall: Bounds, zones: Bounds[]): THREE.DataTexture {
  const key = [hall, ...zones].map((r) => [r.xMin, r.xMax, r.zMin, r.zMax].join(',')).join('|')
  const hit = cache.get(key)
  if (hit) return hit
  const data = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const u = (x + 0.5) / SIZE, v = (y + 0.5) / SIZE
    const g = Math.round(hallFalloffAt(hall.xMin + u * (hall.xMax - hall.xMin), hall.zMax - v * (hall.zMax - hall.zMin), zones))
    data.set([g, g, g, 255], (y * SIZE + x) * 4)
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat)
  t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true
  t.needsUpdate = true
  cache.set(key, t)
  return t
}
