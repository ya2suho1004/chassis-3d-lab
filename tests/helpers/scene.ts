// 실제 glb를 앱과 같은 자리에 놓고 재는 도구. 그림(webp)은 node에서 풀 수 없고 모양을 재는 데 필요 없어 뺀다.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

type Json = Record<string, unknown>
export async function loadModel(file: string): Promise<THREE.Group> {
  const b = readFileSync(new URL(`../../public/assets/models/${file}`, import.meta.url))
  const len = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + len).toString()) as Json
  delete j.images; delete j.textures; delete j.samplers
  const strip = (o: Json) => { for (const k of Object.keys(o)) { if (k.endsWith('Texture')) delete o[k]; else if (o[k] && typeof o[k] === 'object') strip(o[k] as Json) } }
  for (const m of (j.materials ?? []) as Json[]) strip(m)
  for (const k of ['extensionsUsed', 'extensionsRequired']) if (Array.isArray(j[k])) j[k] = (j[k] as string[]).filter((x) => !x.includes('webp'))
  const text = Buffer.from(JSON.stringify(j)), json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)]), rest = b.subarray(20 + len)
  const out = Buffer.concat([b.subarray(0, 20), json, rest])
  out.writeUInt32LE(out.length, 8); out.writeUInt32LE(json.length, 12)
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(out.buffer.slice(out.byteOffset, out.byteOffset + out.length) as ArrayBuffer, '')
  g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).side = THREE.DoubleSide })
  g.scene.updateMatrixWorld(true)
  return g.scene
}

/** 물체의 모든 꼭짓점(세계 좌표) */
export function worldPoints(o: THREE.Object3D): THREE.Vector3[] {
  o.updateWorldMatrix(true, true)
  const out: THREE.Vector3[] = []
  o.traverse((x) => { const m = x as THREE.Mesh; if (!m.isMesh) return; const p = m.geometry.attributes.position!; for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)) })
  return out
}
/** 가장 낮은 점의 높이(m) */
export const lowest = (o: THREE.Object3D): number => worldPoints(o).reduce((a, p) => Math.min(a, p.y), Infinity)
/** (x, z)에서 위에서 아래로 내려다본 윗면 높이(m). 없으면 null */
export function topAt(o: THREE.Object3D, x: number, z: number, from = 3): number | null {
  return new THREE.Raycaster(new THREE.Vector3(x, from, z), new THREE.Vector3(0, -1, 0)).intersectObject(o, true)[0]?.point.y ?? null
}
