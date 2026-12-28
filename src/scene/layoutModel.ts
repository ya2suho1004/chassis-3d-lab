// 임시 배치 모델 — src/data/layout/layout.dev-provisional.json 을 읽어 3D 장면·길찾기가 쓰는 형태로 만든다.
// 원칙: 이 배치는 '개발용 임시'다. 실측(measured)·부분 실측·스케치 비례·가정·교사 답을 항목마다 basis로 구분하고,
// layoutConfirmed=false·metricScaleKnown=false를 그대로 전달한다. 실제 학교 재현 완료라고 표현하지 않는다.

import { OUTSIDE_DISTANCE, type VehiclePose } from './brakeRig'

export type Basis = 'measured' | 'measured-partial' | 'sketch' | 'assumption' | 'teacher'
export interface Pt { x: number; z: number }
export interface Rect { xMin: number; xMax: number; zMin: number; zMax: number }

export interface SceneEquipment {
  id: string
  label: string
  kind: string
  x: number
  z: number
  w: number
  d: number
  h: number
  rotation: number
  color: string
  basis: Basis
  photos: number[]
  interactive: boolean
  accessPoint: Pt | null
  /** 이 장비만 근접 반경을 더 좁힌다(m). 없으면 NEAR_RADIUS */
  accessRadius?: number
  /** 이 자리에 섰을 때 차가 학생을 가리면 카메라가 볼 수평 방향(남쪽 진입). 없으면 돌리지 않는다 */
  standLook?: Pt
  info: string
}
export interface ScenePillar { id: string; x: number; z: number; size: number; basis: Basis }
export interface SceneWall { id: string; from: [number, number]; to: [number, number]; basis: string; note?: string }
export interface SceneOpening { id: string; from: [number, number]; to: [number, number]; connectsTo: string; basis: string }

export interface SceneLayout {
  layoutId: string
  sourceStatus: 'devProvisional' | 'surveyed' | 'teacherApproved'
  layoutConfirmed: boolean
  metricScaleKnown: boolean
  note: string
  mainZone: Rect & { basis: string }
  absProtrusion: (Rect & { basis: string; note?: string }) | null
  walls: SceneWall[]
  openings: SceneOpening[]
  studentStart: Pt & { basis: string }
  npc: { id: string; x: number; z: number; facing: string; basis: string }
  pillars: ScenePillar[]
  equipment: SceneEquipment[]
}

export function loadSceneLayout(raw: unknown): SceneLayout {
  const r = raw as Record<string, unknown>
  const need = (k: string) => {
    if (!(k in r)) throw new Error(`layout: '${k}' 누락`)
    return r[k]
  }
  const mz = need('mainZone') as SceneLayout['mainZone']
  const eq = (need('equipment') as Array<Record<string, unknown>>).map((e) => ({
    id: String(e.id),
    label: String(e.label),
    kind: String(e.kind),
    x: Number(e.x),
    z: Number(e.z),
    w: Number(e.w),
    d: Number(e.d),
    h: Number(e.h ?? 1),
    rotation: Number(e.rotation ?? 0),
    color: String(e.color ?? '#9e9e9e'),
    basis: e.basis as Basis,
    photos: (e.photos as number[] | undefined) ?? [],
    interactive: Boolean(e.interactive),
    accessPoint: (e.accessPoint as Pt | undefined) ?? null,
    info: String(e.info ?? ''),
  }))
  for (const e of eq) {
    if (!Number.isFinite(e.x) || !Number.isFinite(e.z) || !(e.w > 0) || !(e.d > 0)) throw new Error(`layout: 장비 ${e.id} 좌표·크기 오류`)
    if (!e.basis) throw new Error(`layout: 장비 ${e.id} basis 누락`)
  }
  return {
    layoutId: String(need('layoutId')),
    sourceStatus: need('sourceStatus') as SceneLayout['sourceStatus'],
    layoutConfirmed: Boolean(need('layoutConfirmed')),
    metricScaleKnown: Boolean(r.metricScaleKnown ?? false),
    note: String(r.note ?? ''),
    mainZone: mz,
    absProtrusion: (r.absProtrusion as SceneLayout['absProtrusion']) ?? null,
    walls: (r.walls as SceneWall[]) ?? [],
    openings: (r.openings as SceneOpening[]) ?? [],
    studentStart: need('studentStart') as SceneLayout['studentStart'],
    npc: need('npc') as SceneLayout['npc'],
    pillars: (r.pillars as ScenePillar[]) ?? [],
    equipment: eq,
  }
}

/** 회전(0/90/180/270만 지원)을 반영한 축 정렬 발자국 */
export function footprintOf(e: { x: number; z: number; w: number; d: number; rotation: number }): Rect {
  const swap = ((Math.round(e.rotation / 90) % 2) + 2) % 2 === 1
  const w = swap ? e.d : e.w
  const d = swap ? e.w : e.d
  return { xMin: e.x - w / 2, xMax: e.x + w / 2, zMin: e.z - d / 2, zMax: e.z + d / 2 }
}

export function pillarRect(p: ScenePillar): Rect {
  return { xMin: p.x - p.size / 2, xMax: p.x + p.size / 2, zMin: p.z - p.size / 2, zMax: p.z + p.size / 2 }
}

/** 장비를 조작할 수 있는 거리(m) */
export const NEAR_RADIUS = 1.3
/** 접근점이 있으면 접근점, 없으면 발자국 가장자리까지의 거리로 근접을 판정. 장비에 accessRadius가 있으면 그만큼으로 좁힌다 */
export function nearEquipment(pos: Pt, e: SceneEquipment, within: number): boolean {
  const radius = Math.min(within, e.accessRadius ?? Infinity)
  if (e.accessPoint) return Math.hypot(pos.x - e.accessPoint.x, pos.z - e.accessPoint.z) <= radius
  const f = footprintOf(e)
  const dx = Math.max(f.xMin - pos.x, 0, pos.x - f.xMax)
  const dz = Math.max(f.zMin - pos.z, 0, pos.z - f.zMax)
  return Math.hypot(dx, dz) <= radius
}

/** 차량 진입 방향(세션 설정)에 따른 시험 차량 자리. 후륜 축 = 롤러 중심. 미설정(null)은 북쪽을 가정으로 두고 assumed=true(U6: 방향에 의존하는 연출을 자동 시작하지 않음). */
export function vehiclePlacement(layout: SceneLayout, dir: 'north' | 'south' | null): { x: number; z: number; rotation: number; assumed: boolean } {
  const tester = layout.equipment.find((e) => e.id === 'brake-tester-01')
  const vehicle = layout.equipment.find((e) => e.id === 'brake-vehicle-01')
  if (!tester || !vehicle) return { x: vehicle?.x ?? 0, z: vehicle?.z ?? 0, rotation: 0, assumed: true }
  const half = vehicle.d / 2
  const rearAxleOffset = half - 0.6 // 뒤축이 차체 뒤끝에서 약 0.6 m 앞(제원 추정)
  const z = dir === 'south' ? tester.z + rearAxleOffset : tester.z - rearAxleOffset
  return { x: tester.x, z, rotation: dir === 'south' ? 180 : 0, assumed: dir === null }
}

/**
 * 남쪽 진입에서 시험기·조작부를 조작하는 자리: 조작부에서 남쪽으로 1 m, 동쪽 벽 옆(지금 배치로 17.8, 10.25).
 * 남쪽에서 들어온 차가 시험기 남쪽의 원래 설 자리를 덮어서 옮긴다. 반경은 차가 지나가도 거울(차 가운데에서 0.92 m)이 학생(반 폭 0.31 m)과 닿지 않는 만큼만 둔다.

 * look: 롤러에 오른 차가 서쪽에서 보던 시점을 가리므로 학생 뒤(남쪽)에서 북쪽을 본다. 드나드는 차와 동쪽 벽 사이로 카메라가 들어가는 방향이다(D68).
 */
export const SOUTH_STAND = { dx: 0.1, dz: 1.0, radius: 0.4, look: { x: 0.1, z: -1 } } as const

/** 세션의 차량 진입 방향에 맞춘 배치(U6): 시험 차량 자리, 남쪽이면 시험기·조작부의 설 자리도. 미설정이면 북쪽 가정 + 이름표에 표시. 배치 자료는 바꾸지 않는다 */
export function layoutForEntry(base: SceneLayout, dir: 'north' | 'south' | null): SceneLayout {
  const v = vehiclePlacement(base, dir)
  const panel = base.equipment.find((e) => e.id === 'brake-control-panel-01')
  const stand = dir === 'south' && panel ? { accessPoint: { x: panel.x + SOUTH_STAND.dx, z: panel.z + SOUTH_STAND.dz }, accessRadius: SOUTH_STAND.radius, standLook: SOUTH_STAND.look } : null
  return {
    ...base,
    equipment: base.equipment.map((e) => {
      if (e.id === 'brake-vehicle-01') return { ...e, x: v.x, z: v.z, rotation: v.rotation, label: v.assumed ? `${e.label} · 진입 방향 미설정(북쪽 가정)` : e.label }
      return stand && (e.id === 'brake-tester-01' || e.id === 'brake-control-panel-01') ? { ...e, ...stand } : e
    }),
  }
}

/** 시험 차량이 롤러 밖에서 기다릴 때 롤러 자리에서 옮겨 가는 거리(차 앞쪽, m). 앞 = 돌리기 전 -z */
export function outsideShift(vehicle: { rotation: number }): Pt {
  const theta = (vehicle.rotation * Math.PI) / 180, d = Math.cos(theta) < 0 ? OUTSIDE_DISTANCE.south : OUTSIDE_DISTANCE.north
  return { x: -Math.sin(theta) * d, z: -Math.cos(theta) * d }
}

/** 시험 차량을 지금 있는 자리(대기 중이면 대기 자리, 아니면 롤러 자리)에 둔 배치 — 길찾기가 차를 뚫지 않게 한다. layout의 차는 롤러 자리에 있어야 한다 */
export function withVehicleAt(layout: SceneLayout, pose: VehiclePose): SceneLayout {
  if (pose !== 'outside') return layout
  return { ...layout, equipment: layout.equipment.map((e) => { if (e.id !== 'brake-vehicle-01') return e; const s = outsideShift(e); return { ...e, x: e.x + s.x, z: e.z + s.z } }) }
}

/** 조작부가 바라보는 방향(rotation.y, 앞 = 지역 -z): 시험기 쪽. 시험기가 없으면 0 */
export function facingTester(layout: SceneLayout, e: Pt): number {
  const tester = layout.equipment.find((q) => q.id === 'brake-tester-01')
  return tester ? Math.atan2(-(tester.x - e.x), -(tester.z - e.z)) : 0
}

export type LabelMode = 'all' | 'focus' | 'near'
/** 3D 이름표 표시 규칙. 'focus'(과제 중 기본)는 고른 장비·다음 단계 장비·작동 장비만 보여 화면 가림을 줄인다 */
export function showsLabel(mode: LabelMode, e: { selected: boolean; highlight: boolean; interactive: boolean }): boolean {
  return mode === 'all' || e.selected || e.highlight || e.interactive
}

/** 'near'(게임 화면 기본) 모드에서 이름표를 보이는 거리(m, 장비 바닥 둘레까지) */
export const NEAR_LABEL_RADIUS = 3
/**
 * 게임 화면 이름표: 가까운(3 m)·고른·강조·조준한 장비는 이름표, 멀리 있는 작동 장비는 작은 표시(◆)만, 나머지는 숨김.
 * 표시는 '작동 장비'면 늘 같아 다음 단계를 드러내지 않는다(안내 없음 조건).
 * 'all'·'focus'는 기존 규칙(showsLabel) 그대로 이름표 또는 숨김.
 */
export function labelState(mode: LabelMode, e: { selected: boolean; highlight: boolean; interactive: boolean; aimed?: boolean; distance: number }): 'label' | 'marker' | null {
  if (mode !== 'near') return showsLabel(mode, e) ? 'label' : null
  if (e.selected || e.highlight || e.aimed || e.distance <= NEAR_LABEL_RADIUS) return 'label'
  return e.interactive ? 'marker' : null
}

/** 점에서 장비 바닥 둘레까지 거리(m). 안이면 0 */
export function distanceToFootprint(p: Pt, e: { x: number; z: number; w: number; d: number; rotation: number }): number {
  const f = footprintOf(e)
  const dx = Math.max(f.xMin - p.x, 0, p.x - f.xMax)
  const dz = Math.max(f.zMin - p.z, 0, p.z - f.zMax)
  return Math.hypot(dx, dz)
}
