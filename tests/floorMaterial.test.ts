// 표면 보정(설계 2026-12-26-realistic-equipment-look): three.js 셰이더에 끼우는 줄이 설치된 판에 있는지, 끼운 결과가 맞는지, 없으면 경고하고 원래 재질로 도는지
import { afterEach, describe, expect, test, vi } from 'vitest'
import * as THREE from 'three'
import { FLOOR_ANCHORS, makeFloorMaterial } from '../src/scene/look/floorMaterial'
import { CEILING_ANCHORS, makeCeilingMaterial } from '../src/scene/look/ShopShell'
import { LOOK_DEFAULTS } from '../src/scene/look/lookConfig'
import { WEATHER_ANCHORS, weather } from '../src/scene/look/shopMaterials'
import { AO_ON_DIRECT, SURFACE_ANCHORS, WORLD_POS, boxProjectGlsl, installSurfacePatch, resetSurfacePatch } from '../src/scene/look/surfacePatch'

type Shader = THREE.WebGLProgramParametersWithUniforms
const count = (s: string, part: string) => s.split(part).length - 1
/** #include 줄을 모두 푼 셰이더 글 */
const resolve = (s: string): string => s.replace(/^[ \t]*#include +<([\w./]+)>/gm, (_, k: string) => resolve((THREE.ShaderChunk as Record<string, string>)[k]!))
const compile = (mat: THREE.Material, lib: { vertexShader: string; fragmentShader: string } = THREE.ShaderLib.physical) => {
  const s = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }
  mat.onBeforeCompile(s as unknown as Shader, null as unknown as THREE.WebGLRenderer)
  return s
}
const box = { min: new THREE.Vector3(-10, 0, 0), max: new THREE.Vector3(18, 4.2, 30) }, probe = new THREE.Vector3(9, 1.4, 7)
const stock = { env: THREE.ShaderChunk.envmap_physical_pars_fragment, ao: THREE.ShaderChunk.aomap_fragment, frag: THREE.ShaderLib.physical.fragmentShader, basic: THREE.ShaderLib.basic.fragmentShader }
afterEach(() => {
  THREE.ShaderChunk.envmap_physical_pars_fragment = stock.env; THREE.ShaderChunk.aomap_fragment = stock.ao
  THREE.ShaderLib.physical.fragmentShader = stock.frag; THREE.ShaderLib.basic.fragmentShader = stock.basic
  resetSurfacePatch(); vi.restoreAllMocks()
})

describe('설치된 three.js에 끼울 줄이 있다(없으면 three.js가 바뀐 것 — look/ 의 해당 파일을 고친다)', () => {
  test('모든 재질에 거는 보정: 반사 방향 줄과 틈새 그늘 줄이 한 번씩', () => {
    expect(count(stock.env, SURFACE_ANCHORS.reflect)).toBe(1); expect(count(stock.ao, SURFACE_ANCHORS.ao)).toBe(1)
  })
  test('바닥·칠한 면·천장 재질: 끼울 줄이 한 번씩', () => {
    for (const a of [...FLOOR_ANCHORS, ...WEATHER_ANCHORS]) expect(count(stock.frag, a), a).toBe(1)
    for (const a of CEILING_ANCHORS.fragment) expect(count(stock.basic, a), a).toBe(1)
    for (const a of CEILING_ANCHORS.vertex) expect(count(THREE.ShaderLib.basic.vertexShader, a), a).toBe(1)
  })
  test('끼운 식이 쓰는 이름이 표준 재질 셰이더에 있다', () => {
    const full = resolve(stock.frag)
    for (const n of ['varying vec3 vViewPosition;', 'varying vec3 vNormal;', 'vec3 inverseTransformDirection(', 'float roughnessFactor', 'float metalnessFactor', 'vec4 diffuseColor', 'reflectedLight.indirectSpecular', 'reflectedLight.directSpecular', 'reflectedLight.directDiffuse', 'reflectedLight.indirectDiffuse']) expect(full, n).toContain(n)
  })
})

describe('모든 재질에 거는 보정(installSurfacePatch)', () => {
  test('두 줄 뒤에만 덧붙는다: 반사는 상자에 맞추고, 틈새 그늘은 주된 빛에도 일부 건다. 두 번 불러도 한 번만 끼워진다', () => {
    expect(installSurfacePatch(box, probe)).toBe(true); expect(installSurfacePatch(box, probe)).toBe(true)
    expect(THREE.ShaderChunk.envmap_physical_pars_fragment).toBe(stock.env.replace(SURFACE_ANCHORS.reflect, SURFACE_ANCHORS.reflect + boxProjectGlsl(box, probe)))
    expect(count(THREE.ShaderChunk.aomap_fragment, `reflectedLight.directDiffuse *= mix( 1.0, ambientOcclusion, ${AO_ON_DIRECT.toFixed(4)} );`)).toBe(1)
    expect(AO_ON_DIRECT).toBeLessThan(1)
  })
  test('상자 맞춤 식: 축마다 두 면 가운데 먼 쪽, 세 축 가운데 가까운 쪽에서 상자와 만나고, 반사광을 그린 자리에서 그 점을 본다', () => {
    const g = boxProjectGlsl(box, probe)
    expect(g).toContain(`vec3 lwp = ${WORLD_POS};`)
    expect(g).toContain('vec3 t1 = ( vec3( 18.0000, 4.2000, 30.0000 ) - lwp ) / rd;')
    expect(g).toContain('vec3 t2 = ( vec3( -10.0000, 0.0000, 0.0000 ) - lwp ) / rd;')
    expect(g).toContain('vec3 tm = max( t1, t2 );'); expect(g).toContain('float tt = min( min( tm.x, tm.y ), tm.z );')
    expect(g).toContain('reflectVec = normalize( lwp + rd * tt - vec3( 9.0000, 1.4000, 7.0000 ) );')
  })
  test.each([['envmap_physical_pars_fragment', SURFACE_ANCHORS.reflect], ['aomap_fragment', SURFACE_ANCHORS.ao]] as const)('%s에 끼울 줄이 없으면 경고하고 아무것도 고치지 않는다', (chunk, anchor) => {
    const broken = THREE.ShaderChunk[chunk].replace(anchor, ''); THREE.ShaderChunk[chunk] = broken
    const other = chunk === 'aomap_fragment' ? 'envmap_physical_pars_fragment' : 'aomap_fragment', was = THREE.ShaderChunk[other]
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(installSurfacePatch(box, probe)).toBe(false)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(THREE.ShaderChunk[chunk]).toBe(broken); expect(THREE.ShaderChunk[other]).toBe(was)
  })
})

describe('바닥 재질', () => {
  test('거칠기는 값 표의 바닥 거칠기이고, 무늬가 광택과 비침에 걸린다', () => {
    const mat = makeFloorMaterial(), s = compile(mat)
    expect(mat.roughness).toBe(LOOK_DEFAULTS.floorRoughness); expect(mat.metalness).toBe(0)
    expect(mat.customProgramCacheKey()).toBe('look-floor-2')
    expect(s.uniforms.lkReflect!.value).toBe(LOOK_DEFAULTS.floorReflect)
    expect(s.uniforms.lkFloor!.value).toBeInstanceOf(THREE.Texture); expect(s.uniforms.lkWall!.value).toBeInstanceOf(THREE.Texture)
    expect(s.fragmentShader).toContain('roughnessFactor = clamp( roughnessFactor + lkGloss, 0.12, 0.9 );')
    expect(s.fragmentShader).toContain('reflectedLight.indirectSpecular *= lkReflect;')
    // 끼울 줄은 남아 있어야 three.js가 나머지를 채운다
    for (const a of FLOOR_ANCHORS) expect(count(s.fragmentShader, a), a).toBe(1)
  })
  test.each([...FLOOR_ANCHORS])('%s 줄이 없으면 한 번 경고하고, 셰이더를 고치지 않은 같은 색 재질을 돌려준다', (anchor) => {
    THREE.ShaderLib.physical.fragmentShader = stock.frag.replace(anchor, '')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const plain = makeFloorMaterial()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(Object.hasOwn(plain, 'onBeforeCompile')).toBe(false)
    expect(plain.customProgramCacheKey()).not.toBe('look-floor-2')
    expect(plain.roughness).toBe(LOOK_DEFAULTS.floorRoughness); expect(plain.color.getHex()).toBe(makeFloorMaterial().color.getHex())
  })
})

describe('칠한 면·쇠에 세월의 흔적을 입히는 재질(weather)', () => {
  test('고른 효과만 켜지고, 효과 묶음마다 셰이더를 따로 둔다', () => {
    const plain = weather(new THREE.MeshStandardMaterial()), worn = weather(new THREE.MeshStandardMaterial(), { worn: { under: '#123456', amount: 0.2 } })
    expect(compile(plain).fragmentShader).not.toContain('#define LK_WORN'); expect(compile(worn).fragmentShader).toContain('#define LK_WORN')
    expect(plain.customProgramCacheKey()).not.toBe(worn.customProgramCacheKey())
    for (const a of WEATHER_ANCHORS) expect(count(compile(worn).fragmentShader, a), a).toBe(1)
  })
  test('끼울 줄이 없으면 경고하고 받은 재질을 그대로 돌려준다(단색)', () => {
    THREE.ShaderLib.physical.fragmentShader = stock.frag.replace(WEATHER_ANCHORS[1]!, '')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}), given = new THREE.MeshStandardMaterial({ color: '#a92623' })
    const mat = weather(given, { stain: 0.5, edge: { size: 0.5, bare: '#ffffff' } })
    expect(mat).toBe(given); expect(warn).toHaveBeenCalledTimes(1)
    expect(Object.hasOwn(mat, 'onBeforeCompile')).toBe(false)
  })
})

describe('천장 재질', () => {
  test('등 둘레 빛 번짐과 판 이음매를 한 장에 그린다', () => {
    const s = compile(makeCeilingMaterial({ xMin: -10, xMax: 18, zMin: 0, zMax: 30 }, 3), THREE.ShaderLib.basic)
    expect(s.uniforms.lkStep!.value).toBe(3); expect(s.fragmentShader).toContain('diffuseColor.rgb *= v;'); expect(s.vertexShader).toContain('vLk = ')
  })
  test('끼울 줄이 없으면 경고하고 단색 천장', () => {
    THREE.ShaderLib.basic.fragmentShader = stock.basic.replace(CEILING_ANCHORS.fragment[1]!, '')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(Object.hasOwn(makeCeilingMaterial({ xMin: 0, xMax: 1, zMin: 0, zMax: 1 }, 3), 'onBeforeCompile')).toBe(false)
    expect(warn).toHaveBeenCalledTimes(1)
  })
})
