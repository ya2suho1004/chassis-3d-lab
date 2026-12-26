// 코드로 그리는 면(벽·기둥·바닥·가구·이웃 구역)의 표면(겉모습 시안 2026-12).
// 무늬 값 그림 두 장(public/assets/textures — scripts/blender/build_shop_textures.py)을 세계 좌표로 읽어 얼룩·긁힘·때를 입힌다.
// 그림을 여러 곳이 함께 쓰므로 물건이 늘어도 내려받는 양과 그래픽 메모리가 늘지 않는다. 되풀이가 보이지 않게 크기가 다른 두 겹을 섞는다.
import * as THREE from 'three'
import { assetUrl } from '../../app/assetUrl'
import { WORLD_POS } from './surfacePatch'

const cache = new Map<string, THREE.Texture>()
/** 이어 붙는 값 그림. 다 불러오기 전에는 가운데 값(회색)처럼 보인다 — THREE의 기본 불러오기 관리자를 거쳐 로딩 화면이 함께 기다린다 */
function detail(name: string, anisotropy: number): THREE.Texture {
  const hit = cache.get(name)
  if (hit) return hit
  const t = new THREE.TextureLoader().load(assetUrl(`textures/${name}.webp`))
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy; t.name = name
  cache.set(name, t)
  return t
}
export const floorDetail = () => detail('floor-detail', 8)
export const wallDetail = () => detail('wall-detail', 4)
export const checkerDetail = () => detail('checker-detail', 8)

export interface RoomBox { xMin: number; xMax: number; zMin: number; zMax: number; h: number }
export interface WeatherOpts {
  /** 얼룩 세기(밝고 어두움), 때·긁힘 세기 */
  stain?: number; grime?: number
  /** 바닥에 가까울수록 어두워지는 세기(0~1)와 높이(m) */
  floorShade?: number; floorShadeH?: number
  /** 방 모서리·천장 밑 그늘(벽 전용) */
  room?: RoomBox
  /** 벽 두 색: 이 높이(m) 아래는 아래 색 */
  split?: { y: number; low: string }
  /** 기둥처럼 모서리가 닳는 네모(uv 0~1 = 면 하나, size = 면 폭 m) */
  edge?: { size: number; bare: string }
  /** 닳아서 밑의 색이 드러나는 칠(차선·구획선) */
  worn?: { under: string; amount: number }
  /** 줄무늬 철판 */
  checker?: { bare: string }
  /** 무늬 한 장의 크기(m) */
  tile?: number
}
const GRIME = '#3a342b'

/** 표준 재질에 세월의 흔적을 입힌다(재질을 그대로 돌려준다). 묶어 그리는 메시에도 쓸 수 있다 */
export function weather<T extends THREE.MeshStandardMaterial>(mat: T, o: WeatherOpts = {}): T {
  const u: Record<string, { value: unknown }> = {
    lkWall: { value: wallDetail() }, lkGrime: { value: new THREE.Color(GRIME) }, lkAmt: { value: new THREE.Vector4(o.stain ?? 0.35, o.grime ?? 0.5, o.floorShade ?? 0, o.floorShadeH ?? 0.35) }, lkTile: { value: 1 / (o.tile ?? 2.6) },
  }
  const defs: string[] = []
  if (o.room) { defs.push('LK_ROOM'); u.lkRoom = { value: new THREE.Vector4(o.room.xMin, o.room.xMax, o.room.zMin, o.room.zMax) }; u.lkRoomH = { value: o.room.h } }
  if (o.split) { defs.push('LK_SPLIT'); u.lkLow = { value: new THREE.Color(o.split.low) }; u.lkSplit = { value: o.split.y } }
  if (o.edge) { defs.push('LK_EDGE'); u.lkEdge = { value: o.edge.size }; u.lkBare = { value: new THREE.Color(o.edge.bare) } }
  if (o.worn) { defs.push('LK_WORN'); u.lkUnder = { value: new THREE.Color(o.worn.under) }; u.lkWorn = { value: o.worn.amount }; u.lkFloor = { value: floorDetail() } }
  if (o.checker) { defs.push('LK_CHECKER'); u.lkChecker = { value: checkerDetail() }; u.lkBare = { value: new THREE.Color(o.checker.bare) } }
  if (o.edge) mat.defines = { ...mat.defines, USE_UV: '' }
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
${defs.map((d) => `#define ${d}`).join('\n')}
uniform sampler2D lkWall; uniform vec3 lkGrime; uniform vec4 lkAmt; uniform float lkTile;
#ifdef LK_ROOM
uniform vec4 lkRoom; uniform float lkRoomH;
#endif
#ifdef LK_SPLIT
uniform vec3 lkLow; uniform float lkSplit;
#endif
#ifdef LK_EDGE
uniform float lkEdge;
#endif
#ifdef LK_WORN
uniform vec3 lkUnder; uniform float lkWorn; uniform sampler2D lkFloor;
#endif
#ifdef LK_CHECKER
uniform sampler2D lkChecker;
#endif
#if defined( LK_EDGE ) || defined( LK_CHECKER )
uniform vec3 lkBare;
#endif
float lkShade; vec3 lkD; vec3 lkP; float lkMetal;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    lkP = ${WORLD_POS}; vec3 wn = abs( inverseTransformDirection( normalize( vNormal ), viewMatrix ) );
    vec2 q = wn.y > max( wn.x, wn.z ) ? lkP.xz : ( wn.x > wn.z ? lkP.zy : lkP.xy );
    lkD = texture2D( lkWall, q * lkTile ).rgb; vec3 d2 = texture2D( lkWall, q.yx * lkTile * 0.31 + 0.37 ).rgb; lkMetal = 0.0;
    #ifdef LK_SPLIT
      float sp = lkP.y - lkSplit + ( lkD.b - 0.5 ) * 0.012;
      diffuseColor.rgb = mix( lkLow, diffuseColor.rgb, step( 0.0, sp ) ); diffuseColor.rgb *= 1.0 - 0.28 * smoothstep( 0.014, 0.004, abs( sp ) );
    #endif
    diffuseColor.rgb *= 1.0 + ( ( lkD.r - 0.5 ) * 0.9 + ( d2.r - 0.5 ) * 1.4 ) * lkAmt.x;
    diffuseColor.rgb = mix( diffuseColor.rgb, lkGrime, clamp( lkD.g * lkAmt.y + ( d2.g - 0.1 ) * lkAmt.y * 0.4, 0.0, 0.7 ) );
    #ifdef LK_EDGE
      float ed = min( vUv.x, 1.0 - vUv.x ) * lkEdge; float ch = smoothstep( 0.022, 0.0, ed + ( lkD.r - 0.5 ) * 0.05 + 0.006 - lkD.g * 0.02 ) * step( lkP.y, 1.9 );
      diffuseColor.rgb = mix( diffuseColor.rgb, lkBare, ch * 0.8 );
    #endif
    #ifdef LK_WORN
      vec3 fd = texture2D( lkFloor, q / 3.0 ).rgb; float wr = smoothstep( 0.35, 0.9, fd.g * 0.9 + fd.r * 0.5 + ( d2.r - 0.5 ) * 1.3 + lkWorn );
      diffuseColor.rgb = mix( diffuseColor.rgb, lkUnder, wr );
    #endif
    #ifdef LK_CHECKER
      vec3 ck = texture2D( lkChecker, q / 0.16 ).rgb; float tp = ck.b * smoothstep( 0.35, 0.62, lkD.r + ( d2.r - 0.5 ) );
      diffuseColor.rgb = mix( diffuseColor.rgb * ( 0.80 + 0.35 * ck.b ), lkBare, tp * 0.6 ); lkMetal = tp * 0.4;
    #endif
    lkShade = 1.0 - lkAmt.z * pow( clamp( 1.0 - lkP.y / lkAmt.w, 0.0, 1.0 ), 1.6 );
    #ifdef LK_ROOM
      float dx = wn.x > 0.5 ? 9.0 : min( lkP.x - lkRoom.x, lkRoom.y - lkP.x ), dz = wn.z > 0.5 ? 9.0 : min( lkP.z - lkRoom.z, lkRoom.w - lkP.z );
      lkShade *= 1.0 - 0.38 * exp( - min( dx, dz ) * 2.6 ); lkShade *= 1.0 - 0.30 * exp( - ( lkRoomH - lkP.y ) * 3.2 );
    #endif
  }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp( roughnessFactor + ( lkD.r - 0.5 ) * 0.25 + lkD.g * 0.12, 0.04, 1.0 );`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = max( metalnessFactor, lkMetal );')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  #ifdef LK_CHECKER
    { vec2 cn = texture2D( lkChecker, lkP.xz / 0.16 ).rg - 0.5; normal = normalize( normal + mat3( viewMatrix ) * vec3( cn.x, 0.0, cn.y ) * 1.6 ); }
  #endif`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  reflectedLight.indirectDiffuse *= lkShade; reflectedLight.directDiffuse *= mix( 1.0, lkShade, 0.8 ); reflectedLight.indirectSpecular *= lkShade;`)
  }
  mat.customProgramCacheKey = () => 'look-weather-' + defs.join('-')
  return mat
}
