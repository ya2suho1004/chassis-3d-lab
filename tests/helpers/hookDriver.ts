// 화면 함수를 브라우저 없이 눌러 보는 시험 도우미(3자 검토 2026-12-26 가-5·가-6). 새 패키지 없이 react의 상태·효과 훅만 흉내 낸다.
// 쓰는 법: vi.mock('react', async (orig) => (await import('./helpers/hookDriver')).withDriver(await orig())) 뒤에 mount(화면, 속성).
// mount한 화면 하나만 흉내 훅을 쓰고, 그 안의 다른 구성요소는 그리지 않는다(renderToStaticMarkup으로 그리면 진짜 훅을 쓴다).
import type { ReactElement } from 'react'

interface Cell { v?: unknown; set?: (v: unknown) => void; deps?: readonly unknown[]; cleanup?: unknown }
interface Instance { cells: Cell[]; i: number; effects: Array<() => void>; dirty: boolean }
let active: Instance | null = null

const cell = (inst: Instance): { c: Cell; first: boolean } => {
  const k = inst.i++
  const first = !inst.cells[k]
  if (first) inst.cells[k] = {}
  return { c: inst.cells[k]!, first }
}
const sameDeps = (a: readonly unknown[] | undefined, b: readonly unknown[] | undefined) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]))

/** 진짜 react 모듈에 흉내 훅을 덧씌운다. mount 중이 아니면 진짜 훅으로 넘긴다 */
export function withDriver<T extends object>(real: T): T {
  const r = real as unknown as Record<string, (...a: unknown[]) => unknown>
  const memo = (make: unknown, deps: unknown, call: boolean) => {
    const { c, first } = cell(active!)
    if (first || !sameDeps(c.deps, deps as unknown[])) { c.v = call ? (make as () => unknown)() : make; c.deps = deps as unknown[] }
    return c.v
  }
  const effect = (fn: unknown, deps: unknown) => {
    const inst = active!
    const { c, first } = cell(inst)
    if (!first && sameDeps(c.deps, deps as unknown[])) return
    c.deps = deps as unknown[]
    inst.effects.push(() => { if (typeof c.cleanup === 'function') c.cleanup(); c.cleanup = (fn as () => unknown)() })
  }
  return {
    ...real,
    useState: (init: unknown) => {
      if (!active) return r.useState!(init)
      const inst = active
      const { c, first } = cell(inst)
      if (first) {
        c.v = typeof init === 'function' ? (init as () => unknown)() : init
        c.set = (next) => {
          const v = typeof next === 'function' ? (next as (p: unknown) => unknown)(c.v) : next
          if (!Object.is(v, c.v)) { c.v = v; inst.dirty = true }
        }
      }
      return [c.v, c.set]
    },
    useRef: (init: unknown) => {
      if (!active) return r.useRef!(init)
      const { c, first } = cell(active)
      if (first) c.v = { current: init }
      return c.v
    },
    useMemo: (f: unknown, d: unknown) => (active ? memo(f, d, true) : r.useMemo!(f, d)),
    useCallback: (f: unknown, d: unknown) => (active ? memo(f, d, false) : r.useCallback!(f, d)),
    useEffect: (f: unknown, d: unknown) => (active ? effect(f, d) : r.useEffect!(f, d)),
    useLayoutEffect: (f: unknown, d: unknown) => (active ? effect(f, d) : r.useLayoutEffect!(f, d)),
  }
}

/** 화면 함수를 붙인다. tree()는 바뀐 상태로 다시 부른 결과(요소 나무)를 준다. update()는 부모가 새 속성을 준 것과 같다 */
export function mount<P>(screen: (props: P) => unknown, first: P): { tree: () => ReactElement; update: (next: P) => void } {
  let props = first
  const inst: Instance = { cells: [], i: 0, effects: [], dirty: true }
  let out: unknown = null
  return {
    update: (next) => { props = next; inst.dirty = true },
    tree: () => {
      for (let n = 0; inst.dirty; n++) {
        if (n > 50) throw new Error('시험 도우미: 화면이 끝없이 다시 그려짐')
        inst.dirty = false; inst.i = 0; inst.effects = []
        active = inst
        try { out = screen(props) } finally { active = null }
        for (const e of inst.effects) e()
      }
      return out as ReactElement
    },
  }
}

export type El = ReactElement<Record<string, any>>
const isEl = (n: unknown): n is El => typeof n === 'object' && n !== null && 'props' in n && 'type' in n
/** 요소 나무에서 조건에 맞는 것을 모두 찾는다(children만 따라간다) */
export function findAll(node: unknown, pick: (e: El) => boolean): El[] {
  if (Array.isArray(node)) return node.flatMap((n) => findAll(n, pick))
  if (!isEl(node)) return []
  return [...(pick(node) ? [node] : []), ...findAll(node.props.children, pick)]
}
export function textOf(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return isEl(node) ? textOf(node.props.children) : ''
}
/** 글자가 같은 버튼(여럿이면 nth번째) */
export function button(node: unknown, label: string, nth = 0): El {
  const b = findAll(node, (e) => e.type === 'button' && textOf(e) === label)[nth]
  if (!b) throw new Error(`시험 도우미: '${label}' 버튼이 없음`)
  return b
}
/** 기다리는 비동기 일(저장소 읽기 등)을 흘려보낸다 */
export async function settle(times = 10): Promise<void> { for (let i = 0; i < times; i++) await new Promise((r) => setTimeout(r, 0)) }
