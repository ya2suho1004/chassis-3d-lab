// 수동변속기 입력축 엔드플레이 연습 장면(작업대 위). 연습 전용 — 과제 판정·기록과 무관, 값은 연습용(실측 아님).
import * as THREE from 'three'
import type { EndPlayCase, EndPlayState } from './endPlay'

export const END_PLAY_BENCH_ID = 'mt-endplay-bench-01'
/** 작업대 가운데 기준 연습 장면 자리 */
export const END_PLAY_RIG_AT = { x: 0, z: 0 } as const

/** 장면이 받는 것(LabScreen의 연습 훅이 만든다). open이면 카메라가 가까이 비춘다 */
export interface EndPlayPractice { st: React.MutableRefObject<EndPlayState>; c: EndPlayCase; bezelDeg: number; open: boolean }

/** 가까이 보기: 장면 원점 기준 바라볼 곳, 카메라가 있을 방향(길이 무관), 화면에 크게 보일 것의 지름(m), 가로 자리(0~1) */
export function endPlayView(_c: EndPlayCase): { at: THREE.Vector3; back: readonly [number, number, number]; diam: number; xFrac: number } {
  return { at: new THREE.Vector3(0, 0.2, 0), back: [-0.24, 0.065, 0.105], diam: 0.057, xFrac: 0.6 }
}

export function EndPlayRig({ position }: EndPlayPractice & { position: [number, number, number] }) {
  return <group position={position}><mesh position-y={0.1}><boxGeometry args={[0.2, 0.2, 0.2]} /><meshStandardMaterial color="#8a9096" /></mesh></group>
}
