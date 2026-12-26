// 초록 에폭시 바닥(설계 2026-12-26-realistic-equipment-look): 긁힘·끌린 자국·얼룩과 그에 따라 달라지는 광택. 형광등 줄이 닦인 데는 또렷하게, 닳은 데는 흐리게 비친다.
// 무늬는 세계 좌표로 읽고(배치가 바뀌어도 그대로), 크기와 방향이 다른 두 겹 + 넓은 얼룩 한 겹을 섞어 되풀이가 보이지 않게 한다.
// 반사를 건물 상자에 맞추는 일은 모든 재질에 함께 거는 surfacePatch.ts가 한다.
import * as THREE from 'three'
import { LOOK, PALETTE } from './lookConfig'
import { detailUniform } from './shopMaterials'
import { WORLD_POS, canPatch } from './surfacePatch'

/** 표준 재질 셰이더에서 무늬를 끼우는 줄(tests/floorMaterial.test.ts가 설치된 three.js에 있는지 본다) */
export const FLOOR_ANCHORS = ['#include <common>', '#include <color_fragment>', '#include <roughnessmap_fragment>', '#include <normal_fragment_maps>', '#include <aomap_fragment>'] as const

export function makeFloorMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: PALETTE.floor, roughness: LOOK.floorRoughness, metalness: 0 })
  if (!canPatch(THREE.ShaderLib.physical.fragmentShader, FLOOR_ANCHORS)) return mat
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { lkFloor: detailUniform('floor-detail'), lkWall: detailUniform('wall-detail'), lkReflect: { value: LOOK.floorReflect } })
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D lkFloor; uniform sampler2D lkWall; uniform float lkReflect; vec3 lkP; float lkGloss; vec2 lkWob;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    lkP = ${WORLD_POS}; vec2 p = lkP.xz;
    vec3 a = texture2D( lkFloor, p / 3.0 ).rgb, b = texture2D( lkFloor, mat2( 0.80, 0.60, -0.60, 0.80 ) * p / 4.7 + 0.37 ).rgb;
    vec3 m = texture2D( lkWall, p / 17.0 + 0.11 ).rgb, n = texture2D( lkWall, p.yx / 6.1 ).rgb;
    float lit = max( a.r, b.r * 0.7 ), drk = max( a.g, b.g * 0.8 );
    diffuseColor.rgb *= 1.0 + ( m.r - 0.5 ) * 0.8 + ( n.r - 0.5 ) * 0.45;
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.30, 0.42, 0.34 ), clamp( lit * 0.42, 0.0, 1.0 ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.022, 0.045, 0.032 ), clamp( drk * 0.62, 0.0, 0.8 ) );
    lkGloss = ( a.b - 0.5 ) * 0.08 + ( b.b - 0.5 ) * 0.05 + ( m.r - 0.5 ) * 0.08 + drk * 0.10; lkWob = ( vec2( n.b, m.b ) - 0.5 ) * 0.004;
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp( roughnessFactor + lkGloss, 0.12, 0.9 );')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize( normal + mat3( viewMatrix ) * vec3( lkWob.x, 0.0, lkWob.y ) );')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n  reflectedLight.indirectSpecular *= lkReflect;')
  }
  mat.customProgramCacheKey = () => 'look-floor-2'
  return mat
}
