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
/** 광선을 따라가며 속이 찬 구간 사이의 빈틈(m)을 잰다. 광선 시작점에서 from~to 사이에 걸친 빈틈만. 앞뒤로 아무것도 없는 바깥은 세지 않는다 */
export function gapsAlong(o: THREE.Object3D, at: [number, number, number], dir: [number, number, number], from = 0, to = Infinity): number[] {
  const d = new THREE.Vector3(...dir), out: number[] = []
  let depth = 0, left: number | null = null
  for (const h of new THREE.Raycaster(new THREE.Vector3(...at), d).intersectObject(o, true)) {
    const entering = h.face!.normal.clone().transformDirection(h.object.matrixWorld).dot(d) < 0
    if (entering) { if (depth === 0 && left !== null && h.distance > from && left < to) out.push(h.distance - left); depth++ } else { depth = Math.max(0, depth - 1); if (depth === 0) left = h.distance }
  }
  return out
}
/** 이어지지 않은 덩어리마다의 상자(물체 좌표가 아니라 세계 좌표) */
export function islandBoxes(o: THREE.Object3D): THREE.Box3[] {
  o.updateWorldMatrix(true, true)
  const out: THREE.Box3[] = []
  o.traverse((x) => { const m = x as THREE.Mesh; if (!m.isMesh) return
    const pos = m.geometry.attributes.position!, ix = m.geometry.index!, ids = new Map<string, number>(), P: THREE.Vector3[] = [], up: number[] = []
    const find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i }
    const id = Array.from({ length: pos.count }, (_, i) => { const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld), k = p.toArray().map((v) => Math.round(v * 5000)).join(); let n = ids.get(k); if (n === undefined) { n = P.length; ids.set(k, n); P.push(p); up.push(n) } return n })
    for (let i = 0; i < ix.count; i += 3) { const a = id[ix.getX(i)]!; up[find(a)] = find(id[ix.getX(i + 1)]!); up[find(a)] = find(id[ix.getX(i + 2)]!) }
    const boxes = new Map<number, THREE.Box3>()
    P.forEach((p, i) => { const r = find(i); if (!boxes.has(r)) boxes.set(r, new THREE.Box3()); boxes.get(r)!.expandByPoint(p) }); out.push(...boxes.values()) })
  return out
}
