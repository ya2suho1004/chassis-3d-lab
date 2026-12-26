// GLB 파일을 읽는 시험 도우미(설계 2026-12-26-realistic-equipment-look): 노드·재질, 안에 든 그림의 종류와 크기, 바깥 주소를 부르는지
import { readFileSync } from 'node:fs'
import { expect } from 'vitest'

export interface GltfJson {
  nodes: Array<{ name?: string; translation?: number[]; rotation?: number[]; children?: number[]; mesh?: number }>
  materials?: Array<{ name?: string; normalTexture?: unknown }>
  meshes?: Array<{ primitives: Array<{ material?: number; attributes: Record<string, number> }> }>
  buffers?: Array<{ uri?: string; byteLength: number }>
  bufferViews?: Array<{ byteOffset?: number; byteLength: number }>
  images?: Array<{ name?: string; uri?: string; mimeType?: string; bufferView?: number }>
  extensionsUsed?: string[]
}
export interface ImageInfo { name: string; w: number; h: number; bytes: number }
export interface Glb { buf: Buffer; j: GltfJson; images: ImageInfo[] }

/** webp 그림의 가로·세로(점). VP8(손실)·VP8L(무손실)·VP8X(확장) 머리글을 읽는다 */
export function webpSize(b: Buffer): { w: number; h: number } {
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') throw new Error('webp가 아닙니다')
  const kind = b.toString('ascii', 12, 16)
  if (kind === 'VP8X') return { w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1 }
  if (kind === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff }
  if (kind === 'VP8L') { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >>> 14) & 0x3fff) + 1 } }
  throw new Error(`모르는 webp 종류 ${kind}`)
}

const MODELS = new URL('../../public/assets/models/', import.meta.url)
export function readGlb(name: string): Glb {
  const buf = readFileSync(new URL(name, MODELS))
  expect(buf.toString('ascii', 0, 4)).toBe('glTF'); expect(buf.readUInt32LE(4)).toBe(2)
  const len = buf.readUInt32LE(12)
  expect(buf.toString('ascii', 16, 20)).toBe('JSON')
  const j = JSON.parse(buf.toString('utf8', 20, 20 + len)) as GltfJson
  const bin = 20 + len + 8
  const images = (j.images ?? []).filter((i) => i.bufferView !== undefined).map((i) => {
    const v = j.bufferViews![i.bufferView!]!, at = bin + (v.byteOffset ?? 0)
    return { name: i.name ?? '', bytes: v.byteLength, ...webpSize(buf.subarray(at, at + v.byteLength)) }
  })
  return { buf, j, images }
}

/** 그래픽 장치에 올라간 그림의 크기(MB): 한 점에 4바이트, 줄인 그림(밉맵)까지 4/3배. webp로 줄여도 올라가면 이만큼 차지한다 */
export const textureMB = (w: number, h: number) => (w * h * 4 * (4 / 3)) / 1048576

/** 학교망·태블릿에서 지켜야 하는 것: 파일 하나로 끝나고(바깥 주소를 부르지 않음), 앱 안의 해제기로 풀리고(meshopt만), 그림은 webp이고 상한보다 크지 않다 */
export function expectSelfContained({ buf, j, images }: Glb, limit: { bytes: number; images: number; side: number }): void {
  expect(j.extensionsUsed ?? []).toContain('EXT_meshopt_compression')
  expect(JSON.stringify(j.extensionsUsed ?? [])).not.toMatch(/draco|basisu/i)
  for (const b of j.buffers ?? []) expect(b.uri).toBeUndefined()
  for (const i of j.images ?? []) { expect(i.uri).toBeUndefined(); expect(i.mimeType).toBe('image/webp') }
  expect(images).toHaveLength(limit.images)
  for (const i of images) expect(Math.max(i.w, i.h), `${i.name} 그림 한 변`).toBeLessThanOrEqual(limit.side)
  expect(buf.length, '파일 크기').toBeLessThanOrEqual(limit.bytes)
}
