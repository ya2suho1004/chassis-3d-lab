// 격자 길찾기 — 바닥을 정사각 격자로 나눠 A*로 길을 찾는다. 물리 엔진 없음.
// 장비·기둥 발자국, 바깥 벽, 구역 밖은 막힌 칸. 아바타 반지름만큼 여유(padding)를 둔다.
// 길이 넓으면 장비에서 떨어져 가고 좁을 때만 바짝 붙는다: 장비 가까운 칸은 값을 더 매긴다(closeness).
import { footprintOf, pillarRect, type Pt, type Rect, type SceneLayout } from './layoutModel'

export interface NavGrid {
  cell: number
  cols: number
  rows: number
  originX: number
  originZ: number
  blocked: Uint8Array
  /** 칸마다 장비·벽에 가까운 정도: 0(COMFORT 넘게 떨어짐) ~ 1(사람 여유만큼 바짝). 없으면 모두 0으로 본다 */
  closeness?: Float32Array
  isBlocked(x: number, z: number): boolean
  toCell(p: Pt): { c: number; r: number }
  toWorld(c: number, r: number): Pt
}

/** 칸 크기와 사람 여유(m). 간격이 2 × 여유 + 칸 = 0.64 m보다 넓으면 칸이 어떻게 어긋나도 지나가는 칸이 생긴다(2026-12-28, 전에는 0.5·0.3이라 0.8 m도 막혔다) */
export const NAV_CELL = 0.1
export const AVATAR_PAD = 0.27
/** 자리가 넓으면 장비에서 이만큼(m) 떨어져 걷는다 */
export const COMFORT = 0.65
/** 바짝 붙어 걷는 1 m를 넉넉히 떨어진 몇 m만큼으로 치는가: 1 + 이 값. 크면 좁은 길목을 피해 멀리 돌아간다 */
const CLOSE_COST = 0.8

/** 바깥 벽(배치의 walls)을 두께 있는 네모로. 건물 외벽이라 실습장 끝(ABS 구역까지)까지 이어진 것으로 본다 */
function wallRects(layout: SceneLayout, b: Rect): Rect[] {
  const T = 1
  return layout.walls.map(({ from: [x1, z1], to: [x2, z2] }) => {
    if (Math.abs(x2 - x1) < Math.abs(z2 - z1)) return x1 > (b.xMin + b.xMax) / 2 ? { xMin: x1, xMax: x1 + T, zMin: b.zMin, zMax: b.zMax } : { xMin: x1 - T, xMax: x1, zMin: b.zMin, zMax: b.zMax }
    return z1 > (b.zMin + b.zMax) / 2 ? { xMin: b.xMin, xMax: b.xMax, zMin: z1, zMax: z1 + T } : { xMin: b.xMin, xMax: b.xMax, zMin: z1 - T, zMax: z1 }
  })
}

export function buildNavGrid(layout: SceneLayout, cell = NAV_CELL): NavGrid {
  const zones: Rect[] = [layout.mainZone, ...(layout.absProtrusion ? [layout.absProtrusion] : [])]
  const xMin = Math.min(...zones.map((z) => z.xMin))
  const xMax = Math.max(...zones.map((z) => z.xMax))
  const zMin = Math.min(...zones.map((z) => z.zMin))
  const zMax = Math.max(...zones.map((z) => z.zMax))
  // 딱 나누어떨어지는 크기에서 소수 오차로 한 칸이 더 생기지 않게 조금 뺀다
  const cols = Math.ceil((xMax - xMin) / cell - 1e-6)
  const rows = Math.ceil((zMax - zMin) / cell - 1e-6)
  const blocked = new Uint8Array(cols * rows).fill(1)
  const closeness = new Float32Array(cols * rows)
  const toCell = (p: Pt) => ({ c: Math.floor((p.x - xMin) / cell), r: Math.floor((p.z - zMin) / cell) })
  const toWorld = (c: number, r: number): Pt => ({ x: xMin + (c + 0.5) * cell, z: zMin + (r + 0.5) * cell })
  /** 네모에 가운데가 드는 칸만 돈다 */
  const each = (a: Rect, fn: (k: number, x: number, z: number) => void) => {
    const c0 = Math.max(0, Math.floor((a.xMin - xMin) / cell)), c1 = Math.min(cols - 1, Math.floor((a.xMax - xMin) / cell))
    const r0 = Math.max(0, Math.floor((a.zMin - zMin) / cell)), r1 = Math.min(rows - 1, Math.floor((a.zMax - zMin) / cell))
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const x = xMin + (c + 0.5) * cell, z = zMin + (r + 0.5) * cell
      if (x >= a.xMin && x <= a.xMax && z >= a.zMin && z <= a.zMax) fn(r * cols + c, x, z)
    }
  }
  for (const z of zones) each(z, (k) => { blocked[k] = 0 })
  for (const o of [...layout.equipment.map(footprintOf), ...layout.pillars.map(pillarRect), ...wallRects(layout, { xMin, xMax, zMin, zMax })]) {
    each({ xMin: o.xMin - COMFORT, xMax: o.xMax + COMFORT, zMin: o.zMin - COMFORT, zMax: o.zMax + COMFORT }, (k, x, z) => {
      const dx = Math.max(o.xMin - x, 0, x - o.xMax), dz = Math.max(o.zMin - z, 0, z - o.zMax)
      if (dx <= AVATAR_PAD && dz <= AVATAR_PAD) { blocked[k] = 1; return }
      closeness[k] = Math.max(closeness[k]!, Math.min(1, (COMFORT - Math.hypot(dx, dz)) / (COMFORT - AVATAR_PAD)))
    })
  }
  const isBlocked = (x: number, z: number) => {
    const { c, r } = toCell({ x, z })
    if (!(c >= 0 && r >= 0 && c < cols && r < rows)) return true
    return blocked[r * cols + c] === 1
  }
  return { cell, cols, rows, originX: xMin, originZ: zMin, blocked, closeness, isBlocked, toCell, toWorld }
}

/** p에서 가장 가까운 빈 칸의 가운데. p가 빈 칸에 있으면 그 칸. 빈 칸이 하나도 없으면 null */
export function nearestFree(grid: NavGrid, p: Pt): Pt | null {
  const { c: pc, r: pr } = grid.toCell(p)
  if (!Number.isFinite(pc) || !Number.isFinite(pr)) return null
  if (!grid.isBlocked(p.x, p.z)) return grid.toWorld(pc, pr)
  let best: Pt | null = null, bestD = Infinity
  const c0 = Math.max(0, Math.min(grid.cols - 1, pc)), r0 = Math.max(0, Math.min(grid.rows - 1, pr))
  // 둘레를 한 칸씩 넓혀 가며 본다. 가장 가까운 것보다 먼 둘레가 되면 그친다
  for (let k = 0; k <= Math.max(grid.cols, grid.rows) && (k - 1) * grid.cell <= bestD; k++) {
    for (let r = Math.max(0, r0 - k); r <= Math.min(grid.rows - 1, r0 + k); r++) {
      const edge = Math.abs(r - r0) === k
      for (let c = c0 - k; c <= c0 + k; c += edge ? 1 : Math.max(1, 2 * k)) {
        if (c < 0 || c >= grid.cols || grid.blocked[r * grid.cols + c] === 1) continue
        const w = grid.toWorld(c, r), d = Math.hypot(w.x - p.x, w.z - p.z)
        if (d < bestD) { bestD = d; best = w }
      }
    }
  }
  return best
}

/** 조이스틱 한 걸음: 빈 칸으로는 갈 수 있다. 막힌 칸 안에 서 있게 되었으면(차가 그 자리로 옴) 가장 가까운 빈 칸 쪽으로는 움직여 빠져나온다 */
export function canStep(grid: NavGrid, from: Pt, to: Pt): boolean {
  if (!grid.isBlocked(to.x, to.z)) return true
  if (!grid.isBlocked(from.x, from.z)) return false
  const out = nearestFree(grid, from)
  return out !== null && Math.hypot(out.x - to.x, out.z - to.z) < Math.hypot(out.x - from.x, out.z - from.z)
}

/** 조이스틱으로 길목 어귀에 조금 비켜 섰을 때 옆으로 맞춰 주는 한도와, 그때 앞이 트였는지 보는 거리(m) */
const NUDGE = 0.25
const NUDGE_LOOK = 0.2

/**
 * 조이스틱 한 걸음의 다음 자리. (dx, dz)는 미는 방향(단위 벡터), step은 걸음 길이(m). 갈 곳이 없으면 null.
 * 앞이 막혔으면 장비 면을 따라 미끄러지고, 거의 곧장 미는 중에 바로 옆(NUDGE 안)으로 길목이 트여 있으면 그쪽으로 몸을 맞춘다
 * — 0.65 m 길목은 몸 가운데가 지나갈 폭이 0.1 m뿐이라, 이것이 없으면 손으로는 어귀에서 자꾸 걸린다.
 */
export function stickStep(grid: NavGrid, from: Pt, dx: number, dz: number, step: number): Pt | null {
  const at = (x: number, z: number) => { const p = { x: from.x + x, z: from.z + z }; return canStep(grid, from, p) ? p : null }
  const alongX = Math.abs(dx) >= Math.abs(dz)
  const slide = (x: boolean) => (x ? dx : dz) !== 0 ? (x ? at(dx * step, 0) : at(0, dz * step)) : null
  const ahead = at(dx * step, dz * step) ?? slide(alongX)
  if (ahead) return ahead
  if (Math.max(Math.abs(dx), Math.abs(dz)) > 0.8) {
    const ux = alongX ? Math.sign(dx) : 0, uz = alongX ? 0 : Math.sign(dz)
    // side만큼 옆, front만큼 앞이 비었는가(5 cm마다 짚는다)
    const free = (side: number, front: number) => !grid.isBlocked(from.x + ux * front + (alongX ? 0 : side), from.z + uz * front + (alongX ? side : 0))
    const open = { 1: true, [-1]: true }
    for (let off = 0.05; off <= NUDGE + 1e-9; off += 0.05) for (const s of [1, -1] as const) {
      open[s] = open[s] && free(s * off, 0)
      if (!open[s]) continue
      let clear = true
      for (let f = 0.05; f <= NUDGE_LOOK + 1e-9 && clear; f += 0.05) clear = free(s * off, f)
      if (!clear) continue
      const m = s * Math.min(step, off)
      return { x: from.x + (alongX ? 0 : m), z: from.z + (alongX ? m : 0) }
    }
  }
  return slide(!alongX)
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const

/** A* (8방향, 대각선은 모서리 끼임 방지). 경로는 월드 좌표 점 목록, 없으면 null. 서 있는 칸이 막혀 있으면 가장 가까운 빈 칸에서 시작한다 */
export function findPath(grid: NavGrid, from: Pt, to: Pt): Pt[] | null {
  const { cols, rows, blocked, closeness } = grid
  const inb = (c: number, r: number) => c >= 0 && r >= 0 && c < cols && r < rows
  let s = grid.toCell(from)
  const g = grid.toCell(to)
  if (!inb(s.c, s.r) || !inb(g.c, g.r)) return null
  const gk = g.r * cols + g.c
  if (blocked[gk] === 1) return null
  if (blocked[s.r * cols + s.c] === 1) {
    const free = nearestFree(grid, from)
    if (!free) return null
    s = grid.toCell(free)
  }
  const sk = s.r * cols + s.c
  // 남은 거리 어림: 8방향으로 걸을 때의 가장 짧은 거리(값을 더 매기는 것은 늘리기만 하므로 넘치지 않는다)
  const h = (c: number, r: number) => { const dx = Math.abs(c - g.c), dz = Math.abs(r - g.r); return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz) }
  const gScore = new Float64Array(cols * rows).fill(Infinity)
  const came = new Int32Array(cols * rows).fill(-1)
  const done = new Uint8Array(cols * rows)
  const heap = new MinHeap()
  gScore[sk] = 0
  heap.push(h(s.c, s.r), sk)
  for (let cur = heap.pop(); cur >= 0; cur = heap.pop()) {
    if (done[cur]) continue
    done[cur] = 1
    if (cur === gk) {
      const out: Pt[] = []
      for (let k = cur; k >= 0; k = came[k]!) out.push(grid.toWorld(k % cols, Math.floor(k / cols)))
      out.reverse()
      out[out.length - 1] = { x: to.x, z: to.z }
      return out
    }
    const cc = cur % cols, cr = (cur - cc) / cols
    for (const [dc, dr] of DIRS) {
      const nc = cc + dc, nr = cr + dr, nk = nr * cols + nc
      if (!inb(nc, nr) || blocked[nk] === 1 || done[nk]) continue
      if (dc !== 0 && dr !== 0 && (blocked[cr * cols + nc] === 1 || blocked[nr * cols + cc] === 1)) continue
      const close = closeness ? (closeness[cur]! + closeness[nk]!) / 2 : 0
      const t = gScore[cur]! + (dc !== 0 && dr !== 0 ? Math.SQRT2 : 1) * (1 + CLOSE_COST * close)
      if (t < gScore[nk]!) { came[nk] = cur; gScore[nk] = t; heap.push(t + h(nc, nr), nk) }
    }
  }
  return null
}

/** 우선순위 큐(가장 작은 값부터). 같은 칸이 여러 번 들어갈 수 있고, 꺼낸 쪽이 이미 본 칸을 거른다 */
class MinHeap {
  private f: number[] = []
  private k: number[] = []
  push(f: number, k: number): void {
    let i = this.f.length
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.f[p]! <= f) break
      this.f[i] = this.f[p]!; this.k[i] = this.k[p]!; i = p
    }
    this.f[i] = f; this.k[i] = k
  }
  /** 비었으면 -1 */
  pop(): number {
    if (!this.f.length) return -1
    const top = this.k[0]!, f = this.f.pop()!, k = this.k.pop()!, n = this.f.length
    if (n > 0) {
      let i = 0
      for (;;) {
        let c = 2 * i + 1
        if (c >= n) break
        if (c + 1 < n && this.f[c + 1]! < this.f[c]!) c++
        if (this.f[c]! >= f) break
        this.f[i] = this.f[c]!; this.k[i] = this.k[c]!; i = c
      }
      this.f[i] = f; this.k[i] = k
    }
    return top
  }
}

/** a에서 b까지 곧게 가도 막힌 칸(격자 밖 포함)을 지나지 않는가. 판정 기준은 길찾기와 같은 격자(사람 여유 AVATAR_PAD를 더해 막은 칸)다.
 *  half(m)가 0이면 가는 선분: 선분이 지나는 칸을 빠짐없이 본다(격자 걷기) — 격자 꼭짓점을 정확히 지나면 꼭짓점 양옆 칸도,
 *  격자선 위를 따라가면 선 양쪽 칸도 본다(모서리를 대각선으로 스쳐 장비를 뚫지 않게).
 *  half가 0보다 크면 두꺼운 선분: 선분을 따라 미는 반 폭 half의 정사각형이 걸치는 칸(경계에 닿기만 하는 칸은 빼고)이 모두 비어야 한다 */
export function segmentClear(grid: NavGrid, a: Pt, b: Pt, half = 0): boolean {
  // 좌표가 유한한 수가 아니면(NaN·무한대) 막힌 것으로 본다
  if (!Number.isFinite(a.x) || !Number.isFinite(a.z) || !Number.isFinite(b.x) || !Number.isFinite(b.z)) return false
  const { cell, cols, rows, originX, originZ, blocked } = grid
  const x0 = (a.x - originX) / cell, z0 = (a.z - originZ) / cell
  const x1 = (b.x - originX) / cell, z1 = (b.z - originZ) / cell
  const free = (c: number, r: number) => c >= 0 && r >= 0 && c < cols && r < rows && blocked[r * cols + c] === 0
  if (half > 0) return thickClear(free, x0, z0, x1, z1, half / cell)
  const dx = x1 - x0, dz = z1 - z0
  // 세로·가로 격자선 위를 따라가는 선분(선 양쪽 칸에 걸친다)
  const onX = dx === 0 && Number.isInteger(x0)
  const onZ = dz === 0 && Number.isInteger(z0)
  const ok = (c: number, r: number) => free(c, r) && (!onX || free(c - 1, r)) && (!onZ || free(c, r - 1))
  let c = Math.floor(x0), r = Math.floor(z0)
  const ec = Math.floor(x1), er = Math.floor(z1)
  const sc = Math.sign(dx), sr = Math.sign(dz)
  const tdC = sc !== 0 ? Math.abs(1 / dx) : Infinity
  const tdR = sr !== 0 ? Math.abs(1 / dz) : Infinity
  // 선분 매개변수 t(0~1)에서 다음 세로·가로 격자선을 만나는 값
  let tmC = sc > 0 ? (c + 1 - x0) / dx : sc < 0 ? (x0 - c) / -dx : Infinity
  let tmR = sr > 0 ? (r + 1 - z0) / dz : sr < 0 ? (z0 - r) / -dz : Infinity
  if (!ok(c, r)) return false
  for (let guard = Math.abs(ec - c) + Math.abs(er - r) + 2; guard > 0 && (c !== ec || r !== er); guard--) {
    if (Math.min(tmC, tmR) > 1 + 1e-9) break
    if (Math.abs(tmC - tmR) < 1e-9) {
      // 격자 꼭짓점을 지난다: 꼭짓점을 함께 쓰는 옆 두 칸도 비어 있어야 한다
      if (!free(c + sc, r) || !free(c, r + sr)) return false
      c += sc; r += sr; tmC += tdC; tmR += tdR
    } else if (tmC < tmR) { c += sc; tmC += tdC } else { r += sr; tmR += tdR }
    if (!ok(c, r)) return false
  }
  return true
}

/** 두꺼운 선분(격자 단위, 반 폭 h): 줄(r)마다 정사각형 띠가 그 줄에 걸치는 t 구간을 구하고, 그 구간의 x 범위 ± h에 걸치는 칸을 모두 본다 */
function thickClear(free: (c: number, r: number) => boolean, x0: number, z0: number, x1: number, z1: number, h: number): boolean {
  const eps = 1e-9
  const dx = x1 - x0, dz = z1 - z0
  const rFirst = Math.floor(Math.min(z0, z1) - h + eps), rLast = Math.ceil(Math.max(z0, z1) + h - eps) - 1
  for (let r = rFirst; r <= rLast; r++) {
    let tA = 0, tB = 1
    if (dz !== 0) {
      const ta = (r - h - z0) / dz, tb = (r + 1 + h - z0) / dz
      tA = Math.max(0, Math.min(ta, tb)); tB = Math.min(1, Math.max(ta, tb))
      if (tA > tB) continue
    }
    const xa = x0 + dx * tA, xb = x0 + dx * tB
    const cFirst = Math.floor(Math.min(xa, xb) - h + eps), cLast = Math.ceil(Math.max(xa, xb) + h - eps) - 1
    for (let c = cFirst; c <= cLast; c++) if (!free(c, r)) return false
  }
  return true
}

/** a에서 b까지 곧게 걷는 값: 거리 × (1 + 장비에 붙은 만큼). findPath가 칸마다 매기는 값과 같은 잣대(단위는 m) */
function walkCost(grid: NavGrid, a: Pt, b: Pt): number {
  const len = Math.hypot(b.x - a.x, b.z - a.z)
  if (!grid.closeness || len === 0) return len
  const n = Math.ceil(len / (grid.cell / 2))
  let sum = 0
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, { c, r } = grid.toCell({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
    sum += grid.closeness[r * grid.cols + c] ?? 0
  }
  return len * (1 + (CLOSE_COST * sum) / n)
}

/** 꺾임을 하나 줄이는 대신 봐주는 값의 늘어남: 배 + m. 좁은 길목 앞에서 몸을 이리저리 트는 잔 꺾임을 없앤다 */
const SHORTCUT = 1.05
const TURN_COST = 0.15

/** 경로 다듬기: A* 점 가운데 앞 점에서 뒤 점까지 곧게 갈 수 있으면 그 사이 점을 뺀다.
 *  먼저 넓은 폭(장비에서 COMFORT만큼 떨어짐)으로 가장 먼 점을 찾고, 없으면 좁은 폭(반 칸 — 다듬은 선도 장비 발자국에서 AVATAR_PAD만큼은 떨어진다)으로 찾는다.
 *  좁은 폭으로는 원래 경로보다 장비에 더 붙어 가는 지름길을 쓰지 않는다(walkCost). 이웃한 A* 점끼리는 원래 경로 그대로 둔다.
 *  from(지금 서 있는 자리)을 주면: 거기서 첫 점(서 있는 칸의 가운데) 다음 점들 가운데 하나로 곧게 갈 수 있으면 칸 가운데를 거치지 않고 from에서 바로 출발한다.
 *  못 가면 칸 가운데부터. 목적지(누른 자리)는 그대로, 새 점은 만들지 않는다(from과 원래 점들의 부분 목록) */
export function smoothPath(grid: NavGrid, path: readonly Pt[], from?: Pt): Pt[] {
  const thin = grid.cell / 2, wide = thin + COMFORT - AVATAR_PAD
  if (path.length === 1) return from ? [from, path[0]!] : path.slice()
  // 원래 경로를 따라 걷는 값의 누적(지름길과 견준다)
  const cost = [0]
  for (let k = 1; k < path.length; k++) cost.push(cost[k - 1]! + walkCost(grid, path[k - 1]!, path[k]!))
  /** a(경로의 i번째 점 또는 서 있는 자리)에서 곧게 갈 수 있는 가장 먼 점. 없으면 last */
  const farthest = (a: Pt, i: number, last: number): number => {
    for (let j = path.length - 1; j > last; j--) if (segmentClear(grid, a, path[j]!, wide)) return j
    for (let j = path.length - 1; j > last; j--) {
      if (segmentClear(grid, a, path[j]!, thin) && walkCost(grid, a, path[j]!) <= (cost[j]! - cost[i]! + (a === path[i] ? 0 : walkCost(grid, a, path[i]!))) * SHORTCUT + TURN_COST) return j
    }
    return last
  }
  const out: Pt[] = []
  let i = 0
  if (from) {
    const j = farthest(from, 0, 0)
    if (j >= 1) { out.push(from); i = j }
  }
  out.push(path[i]!)
  while (i < path.length - 1) {
    i = farthest(path[i]!, i, i + 1)
    out.push(path[i]!)
  }
  return out
}

/** 경로를 따라 speed(m/s)·dt(s)만큼 전진. index는 다음 목표점 인덱스. 지금 자리와 같은 점은 속도가 0이어도 지나간다 */
export function advanceAlongPath(pos: Pt, path: Pt[], index: number, speed: number, dt: number): { pos: Pt; index: number; done: boolean } {
  let remaining = speed * dt
  let p = { ...pos }
  let i = index
  while (i < path.length) {
    const t = path[i]!
    const dx = t.x - p.x
    const dz = t.z - p.z
    const dist = Math.hypot(dx, dz)
    if (dist === 0) { i++; continue }
    if (!(remaining > 0)) break
    if (dist <= remaining) { p = { x: t.x, z: t.z }; remaining -= dist; i++ }
    else { p = { x: p.x + (dx / dist) * remaining, z: p.z + (dz / dist) * remaining }; remaining = 0 }
  }
  return { pos: p, index: i, done: i >= path.length }
}
