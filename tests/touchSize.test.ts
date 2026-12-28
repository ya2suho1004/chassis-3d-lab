// 학생 화면의 누르는 것은 손가락 크기(44px) 이상이다(2026-12-26 3자 검토 나-17, 결정 D62).
// 실제 크기는 완성본을 태블릿·폰 크기로 띄워 쟀다. 이 시험은 그 규칙이 지워지거나 새 작은 단추가 들어오지 않게 지킨다.
import fs from 'node:fs'
import { describe, expect, test } from 'vitest'

const css = fs.readFileSync('src/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const lab = fs.readFileSync('src/screens/LabScreen.tsx', 'utf8')
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: (m[1] ?? '').trim(), body: m[2] ?? '' }))
const px = (body: string, prop: string) => { const m = body.match(new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+)px`)); return m?.[1] ? Number(m[1]) : null }

/** 44px보다 작아도 되는 단추와 까닭 */
const SMALL_OK: Record<string, string> = {
  'button.link': '글 안의 단추. 학생이 쓰는 것은 .tap을 붙여 44px로 만든다',
  '.verdicts button': '교사 화면(배치 눈검토)',
  '.g-badge .g-codexbtn': '보이지 않는 덧칠(::after)로 누름 영역이 이미 넓다',
}

describe('학생 화면의 누르기 크기', () => {
  test('단추의 min-height가 44px보다 작은 규칙은 까닭이 적힌 것뿐이다', () => {
    const isButton = (sel: string) => /(^|[\s>])(button[^\s>]*|\.g-x|\.fb-x|\.av-swatch|\.g-act[^\s>]*|\.g-codexbtn)$/.test(sel)
    const small = rules.flatMap(({ sel, body }) => { const h = px(body, 'min-height'); return h === null || h >= 44 ? [] : sel.split(',').map((s) => s.trim()).filter(isButton) })
    expect([...new Set(small)].filter((s) => !(s in SMALL_OK))).toEqual([])
  })
  test.each(['.game .g-x', '.fb-x', '.av-swatch'])('둥근 단추 %s는 너비와 높이가 모두 44px', (sel) => {
    const r = rules.find((x) => x.sel === sel)!
    expect([px(r.body, 'width'), px(r.body, 'height')]).toEqual([44, 44])
  })
  test.each(['.task label.radio', '.g-check', '.field input:not([type=radio])', 'table.sheet input:not([type=radio])', '.g-practice-row input', '.av-nickrow select', 'button.link.tap', 'label.inline.tap'])('%s는 44px 이상', (sel) => {
    expect(px(rules.find((x) => x.sel === sel)?.body ?? '', 'min-height')).toBeGreaterThanOrEqual(44)
  })
  test('기본 화면의 글자 단추: 학생이 쓰는 것은 크게, 교사용 둘은 작게', () => {
    const links = [...lab.matchAll(/<button className="(link[^"]*)"[^\n]*?<\/button>/g)].map((m) => [m[1] ?? '', m[0]] as const)
    expect(links.length).toBeGreaterThanOrEqual(7)
    for (const [cls, src] of links) expect([src.slice(-24), cls.includes('tap') || cls.includes('codex-openbtn')]).toEqual([src.slice(-24), !src.includes('(교사)')])
    expect(lab).toMatch(/<label className="inline tap"/)
  })
  test('디스크 작업대의 두 연습 단추는 위아래로 쌓인 묶음 안에서 흐른다 — 서로 겹칠 수 없고 44px 이상이다(D72)', () => {
    const stack = rules.find((r) => r.sel === '.g-gaugestack')!.body, item = rules.find((r) => r.sel === '.g-gaugestack .g-gaugebtn')!.body
    expect(stack).toMatch(/display:flex; flex-direction:column; gap:8px/)
    expect(item).toMatch(/position:static/); expect(item).toMatch(/transform:none/); expect(px(item, 'min-height')).toBe(44)
    expect(lab).toMatch(/<div className="g-gaugestack">\n[^\n]*디스크 런아웃 연습<\/button>\n[^\n]*디스크 두께 연습<\/button>\n\s*<\/div>/)
  })
  test('기본 화면의 이동 단추를 장비 이름표가 덮지 않는다', () => {
    expect(css).toMatch(/\.canvaswrap > div:not\(\.quicknav\):not\(\.hud\) \{ isolation:isolate; \}/)
  })
  test('"이동 필요" 단추의 글자는 흰색이다 — button.far의 회색이 갈색 바탕 위에서 읽히지 않았다', () => {
    expect(rules.find((r) => r.sel === '.game.wa .g-act.far')?.body).toMatch(/(^|[;\s])color:#fff;/)
  })
})
