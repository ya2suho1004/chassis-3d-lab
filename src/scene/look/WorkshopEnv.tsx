// 실습장 반사광(설계 2026-11-11 §4.3): 정비소 사진 대신, 실습장 가운데에서 건물 껍데기(천장·조명판·벽·바닥)만 한 번 그려 쓴다.
// 두 품질이 같은 반사광을 쓰고 내려받는 파일이 없다. 장비와 사람은 넣지 않는다.
import { Environment } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { memo, useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import type { SceneLayout } from '../layoutModel'
import { CEILING_H, hallBounds, lightPanels } from '../Surroundings'
import { LOOK } from './lookConfig'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { LAMP } from './ShopShell'

/** 반사광을 그리는 자리: 주 구역 가운데, 높이 1.4 m */
export function probePoint(layout: Pick<SceneLayout, 'mainZone'>): THREE.Vector3 {
  const mz = layout.mainZone
  return new THREE.Vector3((mz.xMin + mz.xMax) / 2, 1.4, (mz.zMin + mz.zMax) / 2)
}

/** 반사광 속 면의 밝기(선형 RGB). 실습장 바닥은 채도를 낮춘다 — 그대로 두면 크롬 부품이 초록으로 물든다 */
export const ENV_SHELL = {
  ceiling: [0.20, 0.20, 0.195], wall: [0.27, 0.27, 0.265], wallLow: [0.085, 0.09, 0.10], wallFar: [0.15, 0.15, 0.145], hallFloor: [0.10, 0.097, 0.09], labFloor: [0.022, 0.055, 0.036],
  window: [0.85, 0.92, 1.0],
} as const
type Rgb3 = readonly [number, number, number]
/** 벽을 따라 놓인 물건의 어렴풋한 덩어리(차 유리·도장에 비치는 주변) — [벽 위 자리 비율, 폭 비율, 높이 m, 색] */
const CLUTTER: Array<[number, number, number, Rgb3]> = [
  [0.06, 0.05, 1.5, [0.05, 0.05, 0.055]], [0.14, 0.04, 1.1, [0.22, 0.12, 0.02]], [0.22, 0.09, 1.3, [0.05, 0.07, 0.10]], [0.34, 0.05, 1.8, [0.10, 0.16, 0.14]], [0.43, 0.07, 1.0, [0.16, 0.16, 0.15]],
  [0.52, 0.03, 1.7, [0.04, 0.07, 0.16]], [0.60, 0.10, 1.4, [0.20, 0.20, 0.19]], [0.73, 0.05, 1.2, [0.14, 0.03, 0.025]], [0.81, 0.06, 1.6, [0.06, 0.065, 0.05]], [0.92, 0.07, 1.3, [0.10, 0.10, 0.10]],
]

/**
 * drei의 Environment는 넘겨받은 내용(children)이 새 것으로 바뀔 때마다 여섯 면을 다시 그리고 반사용 그림도 다시 만든다.
 * 부모(LabScene)는 학생이 걷는 동안 초당 네 번쯤 다시 그려지므로, 내용이 그대로면 같은 것을 넘기도록 묶어 둔다(memo + useMemo).
 * 다시 그리는 때는 배치나 해상도(품질)가 바뀔 때, 그리고 그래픽 장치 연결이 끊겼다 돌아온 때뿐이다 — 촬영 도구의 walk·ctx 검사가 본다.
 */
export const WorkshopEnv = memo(function WorkshopEnv({ layout, resolution }: { layout: SceneLayout; resolution: number }) {
  const b = useMemo(() => hallBounds(layout), [layout])
  const p = useMemo(() => probePoint(layout), [layout])
  // 껍데기·창·물건 덩어리·형광등을 정점 색으로 한 덩어리로 만든다(한 번만 그린다). 형광등은 실제 관 자리에 가는 줄로 — 도장·유리·젖은 듯한 바닥에 줄이 또렷이 비친다
  const geo = useMemo(() => {
    const mz = layout.mainZone, w = b.xMax - b.xMin, d = b.zMax - b.zMin, cx = (b.xMin + b.xMax) / 2, cz = (b.zMin + b.zMax) / 2
    const parts: THREE.BufferGeometry[] = []
    const add = (pw: number, ph: number, at: Rgb3, rot: 'up' | 'down' | 'x' | 'z', c: Rgb3) => {
      const g = new THREE.PlaneGeometry(pw, ph)
      if (rot === 'up') g.rotateX(-Math.PI / 2); else if (rot === 'down') g.rotateX(Math.PI / 2); else if (rot === 'x') g.rotateY(Math.PI / 2)
      g.translate(at[0], at[1], at[2])
      const n = g.attributes.position!.count, a = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) a.set(c, i * 3)
      g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g)
    }
    add(w, d, [cx, CEILING_H, cz], 'down', ENV_SHELL.ceiling)
    add(w, d, [cx, -0.01, cz], 'up', ENV_SHELL.hallFloor)
    add(mz.xMax - mz.xMin, mz.zMax - mz.zMin, [(mz.xMin + mz.xMax) / 2, 0, (mz.zMin + mz.zMax) / 2], 'up', ENV_SHELL.labFloor)
    const split = 1.1, up = CEILING_H - split
    for (const [rot, at, len, c] of [['z', b.zMin, w, ENV_SHELL.wall], ['x', b.xMax, d, ENV_SHELL.wall], ['x', b.xMin, d, ENV_SHELL.wallFar], ['z', b.zMax, w, ENV_SHELL.wallFar]] as const) {
      const into = at === b.zMin || at === b.xMin ? 1 : -1
      const P = (s: number, y: number, off: number): Rgb3 => (rot === 'z' ? [s, y, at + into * off] : [at + into * off, y, s])
      const mid = rot === 'z' ? cx : cz, lo = mid - len / 2
      add(len, up, P(mid, split + up / 2, 0), rot, c); add(len, split, P(mid, split / 2, 0), rot, ENV_SHELL.wallLow)
      for (const [t, f, hh, k] of CLUTTER) add(len * f, hh, P(lo + len * t, hh / 2, 0.05), rot, k)
    }
    for (const [at, ww] of [[2.0, 3.0], [5.5, 3.0], [8.75, 2.5], [12.5, 3.0], [16.0, 3.0], [b.xMin + 2, 3], [b.xMin + 5.5, 3]] as const) add(ww, 0.8, [at, 2.8, b.zMin + 0.04], 'z', ENV_SHELL.window)
    const t = LOOK.envPanel
    for (const [x, z] of lightPanels(b)) { add(LAMP.w, LAMP.d, [x, CEILING_H - 0.035, z], 'down', [1.5, 1.5, 1.45]); for (const s of [-1, 1]) add(LAMP.tube, LAMP.tubeR * 2.4, [x, CEILING_H - 0.06, z + s * LAMP.gap], 'down', [t, t, t * 0.98]) }
    // 실제 좌표로 놓고 통째로 옮겨, 그리는 자리(p)가 원점에 오게 한다
    return mergeGeometries(parts)!.translate(-p.x, -p.y, -p.z)
  }, [layout, b, p])
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }), [])
  useEffect(() => () => { geo.dispose() }, [geo])
  const shell = useMemo(() => <mesh geometry={geo} material={mat} />, [geo, mat])
  // 그래픽 장치 연결이 끊겼다 돌아오면(기기 메모리가 모자랄 때 등) 그려 둔 반사광이 비어 있다. 새로 붙여 다시 그리게 한다
  const gl = useThree((s) => s.gl)
  const [restored, setRestored] = useState(0)
  useEffect(() => {
    const el = gl.domElement, again = () => setRestored((n) => n + 1)
    el.addEventListener('webglcontextrestored', again)
    return () => el.removeEventListener('webglcontextrestored', again)
  }, [gl])
  return <Environment key={restored} resolution={resolution} frames={1} near={0.1} far={200} environmentIntensity={LOOK.env}>{shell}</Environment>
})
