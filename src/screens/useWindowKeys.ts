// 떠 있는 창의 키보드 규칙(3자 검토 2026-12-26 나-19): 맨 위 창 하나만 Esc로 닫고, Tab은 그 창 안에서 돌고, 열 때 초점을 창 안에 두고, 닫으면 연 단추로 돌려준다.
// 쓰는 법: 창 요소에 ref={useWindowKeys({ layer, onClose, focus })}. 창이 화면에 붙고 떨어지는 것이 곧 열고 닫는 것이다. 늘 붙어 있는 창(작업 목록·AI 질문)은 open을 준다.
// onClose에는 그 창의 닫기 단추와 같은 함수를 준다. 열 때 초점은 입력 칸에 두지 않는다(태블릿 화면 자판이 저절로 뜬다).
// 기록 창·도감은 제 키 처리가 따로 있다. own으로 자리만 알려, 그 위에 뜬 창이 먼저 닫히게 한다.
import { useCallback, useEffect, useRef } from 'react'

/** 창의 층. styles.css의 z-index와 같다(tests/windowKeys.test.ts) */
export const WINDOW_LAYER = { gauge: 5, menu: 5, dial: 6, practice: 6, record: 7, drawer: 8, chat: 8, dialog: 9, codex: 10, guide: 12, avatar: 60 } as const

export const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]'

/** Tab이 창 밖으로 나가지 않게: 처음·끝에서 반대쪽으로 돌린다. 돌릴 필요가 없으면 null(브라우저에 맡김) */
export function wrapTab(items: readonly HTMLElement[], current: Element | null, back: boolean): HTMLElement | null {
  if (items.length === 0) return null
  const at = current ? items.indexOf(current as HTMLElement) : -1
  if (back) return at <= 0 ? items[items.length - 1]! : null
  return at === -1 || at === items.length - 1 ? items[0]! : null
}

export interface WindowKeysOptions {
  layer: number
  /** 닫기 단추와 같은 함수 */
  onClose: () => void
  /** 열 때 초점을 둘 곳(창 안 선택자). 창 요소가 곧 단추면 'self', 옮기지 않으려면 null */
  focus: string | null
  /** 늘 붙어 있는 창의 열림 상태 */
  open?: boolean
  /** false면 Tab을 돌리지 않는다(단추 하나뿐인 창) */
  trap?: boolean
  /** 키 처리·초점을 스스로 하는 창(기록 창·도감): 층만 알린다 */
  own?: boolean
}
interface Entry { el: HTMLElement; layer: number; opts: () => WindowKeysOptions }
/** 창을 연 단추. 창이 뜨는 동안 사라졌다가 닫으면 새로 그려지는 단추(연습·계기 보기)는 이름과 모양으로 다시 찾는다 */
interface Opener { el: HTMLElement; label: string; cls: string }

/** 연 차례대로 */
const stack: Entry[] = []
/** 스스로 초점을 돌려주는 창(own)이 막 닫힌 때. 그 창 때문에 숨었다 다시 나온 창은 초점을 가져가지 않는다 */
let ownClosedAt = -Infinity
const OWN_RETURN_MS = 600

/** 맨 위 창: 층이 높은 것, 같으면 나중에 연 것 */
export function topOf<T extends { layer: number }>(list: readonly T[]): T | null {
  return list.reduce<T | null>((a, b) => (a && a.layer > b.layer ? a : b), null)
}

const shown = (el: HTMLElement) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
const nameOf = (el: Element) => el.getAttribute('aria-label') ?? el.textContent ?? ''
const isField = (el: Element | null) => !!el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)

function openerOf(a: Element | null | undefined): Opener | null {
  return a?.tagName === 'BUTTON' ? { el: a as HTMLElement, label: nameOf(a), cls: a.className } : null
}

/** 닫은 뒤 초점: 연 단추로. 다른 곳이 이미 초점을 가졌거나 단추가 없어졌으면 옮기지 않는다 */
export function giveBack(opener: Opener | null, closed: Pick<HTMLElement, 'contains'>, doc: Pick<Document, 'activeElement' | 'body' | 'querySelectorAll'> = document): HTMLElement | null {
  const a = doc.activeElement
  if (!opener || (a && a !== doc.body && !closed.contains(a))) return null
  const same = opener.el.isConnected ? [opener.el] : Array.from(doc.querySelectorAll<HTMLElement>('button')).filter((b) => nameOf(b) === opener.label && b.className === opener.cls)
  const target = same.find((b) => shown(b) && !(b as HTMLButtonElement).disabled) ?? null
  target?.focus({ preventScroll: true })
  return target
}

function onKey(e: KeyboardEvent): void {
  const top = topOf(stack)
  if (!top) return
  const o = top.opts()
  if (o.own) return
  if (e.key === 'Escape') {
    if (e.isComposing || e.keyCode === 229 || e.repeat) return // 한글 조합을 끝내는 Esc, 누르고 있는 Esc는 창을 닫지 않는다
    e.preventDefault(); e.stopPropagation()
    o.onClose()
    return
  }
  if (e.key !== 'Tab' || o.trap === false) return
  // 뒤와 함께 쓰는 창이 있어, 학생이 창 밖 단추를 짚었으면 그대로 둔다. 초점이 창 안이거나 아무 데도 없을 때만 돌린다
  const a = document.activeElement
  if (a && a !== document.body && !top.el.contains(a)) return
  const to = wrapTab(Array.from(top.el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(shown), a, e.shiftKey)
  if (to) { e.preventDefault(); to.focus({ preventScroll: true }) }
}

export function useWindowKeys(options: WindowKeysOptions): (el: HTMLElement | null) => void {
  const opts = useRef(options)
  opts.current = options
  const entry = useRef<Entry | null>(null)
  const elRef = useRef<HTMLElement | null>(null)
  const opener = useRef<Opener | null>(null)
  // 창이 뜨면서 연 단추가 화면에서 사라지기도 해, 붙기 전(그리는 중)에 초점 자리를 봐 둔다
  const before = useRef<Opener | null>(null)
  if (!entry.current) before.current = typeof document === 'undefined' ? null : openerOf(document.activeElement)

  const opened = useCallback((el: HTMLElement) => {
    const o = opts.current
    if (stack.length === 0) window.addEventListener('keydown', onKey, true)
    stack.push(entry.current = { el, layer: o.layer, opts: () => opts.current })
    if (o.own || performance.now() - ownClosedAt < OWN_RETURN_MS) return
    opener.current = before.current
    if (o.focus === null || isField(document.activeElement)) return
    const target = o.focus === 'self' ? el : el.querySelector<HTMLElement>(o.focus)
    target?.focus({ preventScroll: true })
  }, [])
  const closed = useCallback(() => {
    const e = entry.current
    if (!e) return
    entry.current = null
    stack.splice(stack.indexOf(e), 1)
    if (stack.length === 0) window.removeEventListener('keydown', onKey, true)
    if (opts.current.own) { ownClosedAt = performance.now(); return }
    setTimeout(() => giveBack(opener.current, e.el), 0)
  }, [])

  const open = options.open !== false
  useEffect(() => {
    if (!elRef.current) return
    if (open && !entry.current) opened(elRef.current)
    if (!open) closed()
  }, [open, opened, closed])
  return useCallback((el: HTMLElement | null) => {
    elRef.current = el
    if (el && opts.current.open !== false) opened(el)
    if (!el) closed()
  }, [opened, closed])
}
