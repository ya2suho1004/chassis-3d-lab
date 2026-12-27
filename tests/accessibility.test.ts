// 도움 기능을 쓰는 학생을 위한 규칙(2026-12-26 3자 검토 나-18·나-20, 결정 D64)
import fs from 'node:fs'
import { describe, expect, test } from 'vitest'

const read = (f: string) => fs.readFileSync(f, 'utf8')
const css = read('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '')

describe('화면 낭독기와 키보드', () => {
  test('AI 질문 칸에 이름이 있다 — 안내 글(placeholder)은 글을 쓰면 사라진다', () => {
    expect(read('src/chat/ChatPanel.tsx')).toMatch(/<textarea aria-label="AI 교관에게 할 질문"/)
  })
  test('시작 영상 화면을 키보드로 고르면 테두리가 보인다(손가락으로 누를 때는 보이지 않는다)', () => {
    expect(css).toMatch(/\.intro:focus-visible::after \{ content:''; position:absolute; inset:6px; border:4px solid #ffd54f;/)
    expect(css.indexOf('.intro:focus-visible')).toBeGreaterThan(css.indexOf('.intro:focus {'))
  })
})

describe('움직임 줄이기', () => {
  test('카메라가 다가가는 곳은 모두 움직임 줄이기를 따른다', () => {
    for (const f of ['src/scene/LabScene.tsx', 'src/scene/DiscRunout.tsx', 'src/scene/BacklashRig.tsx']) {
      const src = read(f)
      const lines = src.split('\n')
      lines.forEach((l, i) => {
        if (!/camera\.position\.lerp\(/.test(l)) return
        const k = lines.slice(Math.max(0, i - 4), i).reverse().find((x) => /const k = /.test(x))
        expect([f, i + 1, k?.trim() ?? '']).toEqual([f, i + 1, expect.stringMatching(/const k = (prefersReducedMotion|still) \? 1 : /)])
      })
    }
    expect(read('src/scene/DiscRunout.tsx')).toMatch(/camera\.position\.lerp\(/)
  })
})
