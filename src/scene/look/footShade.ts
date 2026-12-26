// 사람 발밑 둥근 그늘(바닥 그림자 굽기에서 빠지므로 따로 둔다). 바닥에 비친 형광등까지 눌러야 사람이 떠 보이지 않으므로, 두 발이 놓이는 가운데를 짙게 하고 둘레로 부드럽게 푼다.
import * as THREE from 'three'

/** 그늘 판 높이(m): 바닥 칠·구운 그림자 판(0.006)보다 위 */
export const FOOT_SHADE_Y = 0.009
/** 짙기(0~1, uv): 가운데 0.80, 반지름의 0.38까지 그대로, 가장자리 0 */
export function footShadeAt(u: number, v: number): number {
  const r = Math.hypot(u - 0.5, v - 0.5) * 2
  if (r >= 1) return 0
  const t = Math.min(1, Math.max(0, (r - 0.38) / 0.62))
  return 0.8 * ((1 - t) ** 2 * (1 + 2 * t)) ** 1.8
}

const SIZE = 64
let shared: THREE.DataTexture | null = null
export function footShadeTexture(): THREE.DataTexture {
  if (shared) return shared
  const data = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) data[(y * SIZE + x) * 4 + 3] = Math.round(255 * footShadeAt((x + 0.5) / SIZE, (y + 0.5) / SIZE))
  shared = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat)
  shared.magFilter = shared.minFilter = THREE.LinearFilter; shared.needsUpdate = true
  return shared
}
