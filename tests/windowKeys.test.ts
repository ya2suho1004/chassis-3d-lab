// 떠 있는 창의 키보드 규칙(3자 검토 2026-12-26 나-19): Esc는 맨 위 창 하나만, Tab은 창 안에서, 닫으면 연 단추로.
// 브라우저 없이 훅을 돌려 본다. 실제 키 입력과 창마다의 초점은 화면 없는 크롬으로 따로 확인했다.
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('react', async (orig) => (await import('./helpers/hookDriver')).withDriver(await orig<typeof import('react')>()))
import { mount } from './helpers/hookDriver'
import { topOf, useWindowKeys, WINDOW_LAYER, type WindowKeysOptions } from '../src/screens/useWindowKeys'

/** 화면 대신 쓰는 요소: 초점과 붙어 있는지만 흉내 낸다 */
class El {
  kids: El[] = []; isConnected = true; disabled = false; className = ''
  constructor(public tagName: string, public textContent = '', kids: El[] = []) { this.kids = kids }
  getAttribute() { return null }
  getClientRects() { return this.isConnected ? [1] : [] }
  contains(x: unknown): boolean { return x === this || this.kids.some((k) => k.contains(x)) }
  querySelectorAll() { return this.kids }
  querySelector(sel: string) { return this.kids.find((k) => k.className === sel.slice(1)) ?? null }
  focus() { doc.activeElement = this }
}
const body = new El('BODY')
const doc = { activeElement: body as El, body, page: [] as El[], querySelectorAll() { return this.page } }
let listener: ((e: unknown) => void) | null = null
const key = (k: string, more: Record<string, unknown> = {}) => {
  const e = { key: k, isComposing: false, keyCode: 0, repeat: false, shiftKey: false, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...more }
  listener?.(e)
  return e
}
const tick = () => new Promise((r) => setTimeout(r, 0))
const cls = (el: El, c: string) => { el.className = c; return el }
/** 창 하나: 닫기 단추와 입력 칸이 있다 */
const win = () => { const x = cls(new El('BUTTON', '✕'), 'g-x'), input = new El('INPUT'), last = new El('BUTTON', '확인'); return { el: new El('DIV', '', [x, input, last]), x, input, last } }
/** 훅을 쓰는 화면. draw()가 그리기 한 번 */
function hook(o: Partial<WindowKeysOptions> = {}) {
  const onClose = vi.fn(), props = { layer: 6, onClose, focus: '.g-x', ...o } as WindowKeysOptions
  const ui = mount(() => useWindowKeys(props) as unknown, {})
  return { onClose, props, ref: ui.tree() as unknown as (el: unknown) => void }
}
let clock = 0 // '기록 창이 막 닫혔다'가 다음 시험으로 넘어가지 않게
const all: Array<ReturnType<typeof hook>> = []
const use = (o?: Partial<WindowKeysOptions>) => { const h = hook(o); all.push(h); return h }

beforeEach(() => {
  doc.activeElement = body; doc.page = []; listener = null
  clock += 10_000
  vi.stubGlobal('performance', { now: () => clock })
  vi.stubGlobal('document', doc)
  vi.stubGlobal('window', { addEventListener: (_: string, f: typeof listener) => { listener = f }, removeEventListener: () => { listener = null } })
  vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }))
})
afterEach(async () => { for (const h of all.splice(0)) h.ref(null); await tick(); vi.unstubAllGlobals() })

describe('맨 위 창', () => {
  test('층이 높은 것, 같으면 나중에 연 것', () => {
    expect(topOf([])).toBeNull()
    expect(topOf([{ layer: 12, n: 1 }, { layer: 8, n: 2 }])).toMatchObject({ n: 1 })
    expect(topOf([{ layer: 8, n: 1 }, { layer: 8, n: 2 }])).toMatchObject({ n: 2 })
  })
  test('층 번호는 styles.css의 z-index와 같다', () => {
    const css = fs.readFileSync('src/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const z = (sel: string) => Number(css.split('\n').find((l) => l.trim().startsWith(`${sel} {`) && /z-index:/.test(l))?.match(/z-index:(\d+)/)?.[1])
    expect({ gauge: z('.g-gaugebtn'), menu: z('.g-status'), dial: z('.g-ttbar'), practice: z('.g-practice'), record: z('.g-recordwrap'), drawer: z('.g-drawer, .g-chat'), chat: z('.g-drawer, .g-chat'), dialog: z('.g-dialog'), codex: z('.codex-wrap'), guide: z('.g-guide'), avatar: z('.av-overlay') }).toEqual(WINDOW_LAYER)
  })
})

describe('Esc', () => {
  test('맨 위 창 하나만 닫는다', () => {
    const low = use({ layer: 6 }), high = use({ layer: 8 })
    high.ref(win().el); low.ref(win().el)
    const e = key('Escape')
    expect(high.onClose).toHaveBeenCalledTimes(1); expect(low.onClose).not.toHaveBeenCalled()
    expect(e.stopPropagation).toHaveBeenCalled()
    high.ref(null); key('Escape')
    expect(low.onClose).toHaveBeenCalledTimes(1)
  })
  test('한글 조합 중이거나 누르고 있는 Esc는 닫지 않는다', () => {
    const w = use(); w.ref(win().el)
    key('Escape', { isComposing: true }); key('Escape', { keyCode: 229 }); key('Escape', { repeat: true })
    expect(w.onClose).not.toHaveBeenCalled()
  })
  test('기록 창·도감이 맨 위면 손대지 않는다(그 창이 스스로 닫는다)', () => {
    const under = use({ layer: 6 }), own = use({ layer: 7, own: true })
    under.ref(win().el); own.ref(win().el)
    const e = key('Escape')
    expect(under.onClose).not.toHaveBeenCalled(); expect(own.onClose).not.toHaveBeenCalled(); expect(e.stopPropagation).not.toHaveBeenCalled()
    const chat = use({ layer: 8 }); chat.ref(win().el); key('Escape')
    expect(chat.onClose).toHaveBeenCalledTimes(1)
  })
  test('열린 창이 없으면 키를 듣지 않는다', () => {
    const w = use(); w.ref(win().el); expect(listener).not.toBeNull()
    w.ref(null); expect(listener).toBeNull()
  })
})

describe('초점', () => {
  test('열면 닫기 단추로(입력 칸이 아니다), 닫으면 연 단추로', async () => {
    const opener = new El('BUTTON', '열기'); doc.activeElement = opener
    const w = use(), a = win(); w.ref(a.el)
    expect(doc.activeElement).toBe(a.x)
    a.x.isConnected = false; doc.activeElement = body
    w.ref(null); await tick()
    expect(doc.activeElement).toBe(opener)
  })
  test('창이 뜨는 동안 사라졌다가 새로 그려진 단추는 이름과 모양으로 찾는다. 아예 없어졌으면 옮기지 않는다', async () => {
    const opener = cls(new El('BUTTON', '계기 보기'), 'g-gaugebtn'); doc.activeElement = opener
    const w = use(); w.ref(win().el)
    opener.isConnected = false; doc.activeElement = body
    const again = cls(new El('BUTTON', '계기 보기'), 'g-gaugebtn'); doc.page = [cls(new El('BUTTON', '계기 보기'), '다른 모양'), again]
    w.ref(null); await tick()
    expect(doc.activeElement).toBe(again)
    doc.activeElement = opener
    const v = use(); v.ref(win().el); doc.activeElement = body; doc.page = []
    v.ref(null); await tick()
    expect(doc.activeElement).toBe(body)
  })
  test('그사이 다른 곳이 초점을 가졌으면 빼앗지 않는다', async () => {
    doc.activeElement = new El('BUTTON', '열기')
    const w = use(); w.ref(win().el)
    const other = new El('H2', '기록'); doc.activeElement = other
    w.ref(null); await tick()
    expect(doc.activeElement).toBe(other)
  })
  test('글을 쓰는 중에 창이 저절로 떠도 초점을 빼앗지 않는다', () => {
    const typing = new El('TEXTAREA'); doc.activeElement = typing
    const w = use(); w.ref(win().el)
    expect(doc.activeElement).toBe(typing)
  })
  test('기록 창이 막 닫히며 다시 나온 창은 초점을 가져가지 않는다(기록 창이 돌려준다)', () => {
    const rec = use({ layer: 7, own: true }); rec.ref(win().el); rec.ref(null)
    const w = use({ layer: 8 }); w.ref(win().el)
    expect(doc.activeElement).toBe(body)
  })
})

describe('Tab', () => {
  test('창의 처음과 끝에서 돈다. 가운데는 브라우저에 맡긴다', () => {
    const w = use(), a = win(); w.ref(a.el)
    doc.activeElement = a.last; key('Tab'); expect(doc.activeElement).toBe(a.x)
    key('Tab', { shiftKey: true }); expect(doc.activeElement).toBe(a.last)
    doc.activeElement = a.input; expect(key('Tab').preventDefault).not.toHaveBeenCalled()
  })
  test('초점이 아무 데도 없으면 창 안으로 데려오고, 창 밖 단추를 짚었으면 그대로 둔다', () => {
    const w = use(), a = win(); w.ref(a.el)
    doc.activeElement = body; key('Tab'); expect(doc.activeElement).toBe(a.x)
    const outside = new El('BUTTON', '시점'); doc.activeElement = outside; key('Tab'); expect(doc.activeElement).toBe(outside)
  })
})

describe('창마다 연결(원본 글)', () => {
  const lab = fs.readFileSync('src/screens/LabScreen.tsx', 'utf8'), npc = fs.readFileSync('src/screens/NpcDialog.tsx', 'utf8')
  /** 창: [붙인 자리, Esc가 부르는 것, 같은 함수를 부르는 닫기 단추] */
  test.each([
    ['menuKeys', '() => setMenuOpen(false)', 'onClick={() => setMenuOpen(!menuOpen)}>☰'],
    ['gaugeKeys', '() => setCloseUp(false)', 'onClick={() => setCloseUp(false)}>✕ 계기 닫기'],
    ['dialKeys', '() => setTtSide(null)', 'onClick={() => setTtSide(null)}>✕ 닫기'],
    ['discKeys', 'closeDisc', 'aria-label="연습 닫기" onClick={closeDisc}'],
    ['blKeys', 'closeBacklash', 'aria-label="연습 닫기" onClick={closeBacklash}'],
    ['rangeKeys', 'closeRange', 'endPlay.panel(closeRange, rangeKeys)'],
    ['rangeKeys', 'closeRange', 'thickness.panel(closeRange, rangeKeys)'],
    ['drawerKeys', '() => setDrawerOpen(false)', 'aria-label="작업 목록 닫기" onClick={() => setDrawerOpen(false)}'],
    ['chatKeys', 'closeChat', 'aria-label="질문 창 닫기" onClick={closeChat}'],
    ['guideKeys', 'closeGuide', 'onClick={closeGuide}>알겠어요'],
    ['avatarKeys', '() => setAvatarEdit(false)', 'onCancel={() => setAvatarEdit(false)}'],
    ['nodKeys', '() => finishNow()', 'onClick={finishNow} aria-label="교관 대사 — 눌러서 결과 보기"'],
  ])('%s', (name, onClose, button) => {
    expect(lab).toMatch(new RegExp(`const ${name} = useWindowKeys\\(\\{ [^\\n]*onClose: ${onClose.replace(/[().]/g, '\\$&')}, `))
    expect(lab.split(`ref={${name}}`).length + lab.split(`, ${name})`).length).toBeGreaterThan(2)
    expect(lab).toContain(button)
  })
  test('교관 대화', () => { expect(npc).toMatch(/useWindowKeys\(\{ layer: WINDOW_LAYER\.dialog, onClose, focus: '\.g-bubble' \}\)/) })
  test('열 때 초점을 입력 칸에 두는 창이 없다', () => { expect(lab + npc).not.toMatch(/useWindowKeys\([^\n]*focus: '[^']*(input|textarea|select)/) })
  test('뒤와 함께 쓰는 창에는 aria-modal을 달지 않는다(뒤를 다 덮는 캐릭터 꾸미기만)', () => {
    expect(lab.match(/aria-modal/g)).toHaveLength(1); expect(npc).not.toContain('aria-modal')
  })
})
