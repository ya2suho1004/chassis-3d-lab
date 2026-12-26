// 모든 표준 재질에 함께 거는 표면 보정(설계 2026-12-26-realistic-equipment-look): three.js 셰이더 조각을 한 번만 고쳐 끼운다. 매 화면 비용은 덧셈·곱셈 몇 번이다.
//  ① 반사를 건물 상자에 맞춘다 — 차 도장·유리·쇠에 천장 형광등 줄이 제자리에 비친다(예전에는 바닥만 맞췄다)
//  ② 구운 틈새 그늘(AO)이 주된 빛에도 걸린다 — 품질 낮음에는 실시간 그림자가 없어 틈이 떠 보이던 것을 누른다
// 끼울 줄이 없으면(three.js가 바뀜) 고치지 않은 채로 돌고 경고한다.
import * as THREE from 'three'

export const SURFACE_ANCHORS = {
  reflect: 'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );',
  ao: 'reflectedLight.indirectDiffuse *= ambientOcclusion;',
} as const
/** 셰이더 글에 끼울 줄이 모두 있는지. 하나라도 없으면(three.js가 바뀜) 경고하고 false — 부르는 쪽은 고치지 않은 재질을 쓴다 */
export function canPatch(source: string, anchors: readonly string[]): boolean {
  const missing = anchors.filter((a) => !source.includes(a))
  if (missing.length > 0) console.warn('[look] 표면 보정을 끼울 자리를 찾지 못해 기본 재질로 돌립니다', missing)
  return missing.length === 0
}

/** 틈새 그늘이 주된 빛에 걸리는 몫(0~1) */
export const AO_ON_DIRECT = 0.75

/** 재질 셰이더 안에서 점의 세계 좌표를 구하는 식(vViewPosition은 표준 재질에 늘 있다) */
export const WORLD_POS = 'cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz'

const f = (n: number) => n.toFixed(4)
const v3 = (v: THREE.Vector3) => `vec3( ${f(v.x)}, ${f(v.y)}, ${f(v.z)} )`

export function boxProjectGlsl(box: { min: THREE.Vector3; max: THREE.Vector3 }, probe: THREE.Vector3): string {
  return /* glsl */`
			{ vec3 lwp = ${WORLD_POS}; vec3 rd = reflectVec + vec3( 1e-5 ); vec3 t1 = ( ${v3(box.max)} - lwp ) / rd; vec3 t2 = ( ${v3(box.min)} - lwp ) / rd; vec3 tm = max( t1, t2 ); float tt = min( min( tm.x, tm.y ), tm.z ); reflectVec = normalize( lwp + rd * tt - ${v3(probe)} ); }`
}

let original: { env: string; ao: string } | null = null
/** 시험용: 기억해 둔 원래 조각을 잊는다 */
export function resetSurfacePatch(): void { original = null }
/** 장면을 그리기 전에 한 번 부른다. 같은 상자면 다시 불러도 같은 글이 된다 */
export function installSurfacePatch(box: { min: THREE.Vector3; max: THREE.Vector3 }, probe: THREE.Vector3): boolean {
  original ??= { env: THREE.ShaderChunk.envmap_physical_pars_fragment, ao: THREE.ShaderChunk.aomap_fragment }
  if (!canPatch(original.env + original.ao, [SURFACE_ANCHORS.reflect, SURFACE_ANCHORS.ao])) return false
  THREE.ShaderChunk.envmap_physical_pars_fragment = original.env.replace(SURFACE_ANCHORS.reflect, SURFACE_ANCHORS.reflect + boxProjectGlsl(box, probe))
  THREE.ShaderChunk.aomap_fragment = original.ao.replace(SURFACE_ANCHORS.ao, `${SURFACE_ANCHORS.ao}
	reflectedLight.directDiffuse *= mix( 1.0, ambientOcclusion, ${f(AO_ON_DIRECT)} );
	reflectedLight.directSpecular *= mix( 1.0, ambientOcclusion, ${f(AO_ON_DIRECT)} );`)
  return true
}
