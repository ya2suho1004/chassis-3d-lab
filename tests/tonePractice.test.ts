// 톤휠 간극 연습 창: 날 고르기, 끼워 보기의 느낌 글, 골에 대고 잰 값 안내, 판정, 정답 숫자를 말하지 않음, 닫을 때 멈춤(결정 D66)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('react', async (orig) => (await import('./helpers/hookDriver')).withDriver(await orig<typeof import('react')>()))
vi.stubGlobal('document', { activeElement: null })
import { button, findAll, mount, textOf } from './helpers/hookDriver'
import { DEFAULT_PRACTICE_SPEC } from '../src/app/practiceSpec'
import { useTonePractice } from '../src/screens/practice/TonePractice'
import { VerdictPick } from '../src/screens/practice/VerdictPick'
import { TOOTH_PITCH, facingTooth, insertStop, clearanceAt, toneAnswer } from '../src/scene/toneWheel'

type Api = ReturnType<typeof useTonePractice>
const open = () => {
  const m = mount(() => useTonePractice(DEFAULT_PRACTICE_SPEC) as unknown, {}), api = () => m.tree() as unknown as Api
  const panel = () => api().panel(() => {}), click = (l: string) => button(panel(), l).props.onClick()
  const text = () => textOf(panel()), type = (v: string) => findAll(panel(), (e) => e.type === 'input')[0]!.props.onChange({ target: { value: v } })
  /** 판정 고르기는 따로 있는 부품이라 시험 도우미가 안까지 펼치지 않는다 — 부품에 바로 고른 값을 준다 */
  const judge = (v: 'good' | 'bad') => findAll(panel(), (e) => e.type === VerdictPick)[0]!.props.onPick(v)
  const st = () => api().scene.st.current
  const blade = (t: number) => { for (let i = 0; i < 40 && Math.abs(st().blade - t) > 1e-6; i++) click(st().blade < t ? '＋' : '－'); expect(st().blade).toBeCloseTo(t, 9) }
  const probe = () => { click('끼워 보기'); vi.advanceTimersByTime(3000) }
  const face = () => { st().angle = 5 * TOOTH_PITCH }
  return { api, panel, click, judge, text, type, st, blade, probe, face }
}
/** 답 0.50 mm(간극 0.52)인 톤휠, 처음에는 골 */
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(Math, 'random').mockReturnValue(7.5 / 21) })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })
const verdictText = /양호예요|불량이에요/

describe('톤휠 간극 연습 창', () => {
  it('규정값·연습용 값·재는 법이 보이고, 날은 0.05씩 바뀐다', () => {
    const p = open()
    expect(toneAnswer(p.api().scene.c)).toBe(0.5); expect(facingTooth(p.st().angle)).toBe(false)
    for (const s of ['기록 없음 · 연습용 값(실측 아님)', '0.30~0.90 mm', '이 끝', '0.50 mm']) expect(p.text()).toContain(s)
    p.click('＋'); expect(p.text()).toContain('0.55 mm'); p.click('－'); p.click('－'); expect(p.text()).toContain('0.45 mm')
    for (let i = 0; i < 30; i++) if (!button(p.panel(), '＋').props.disabled) p.click('＋')
    expect(p.st().blade).toBe(1.2); expect(button(p.panel(), '＋').props.disabled).toBe(true)
  })
  it('이 끝에서 끼워 보면 두께마다 느낌이 다르고, 날이 멈춘 뒤에 나온다', () => {
    const p = open(); p.face()
    p.click('끼워 보기'); expect(p.st().push).toBe(true); expect(p.text()).not.toContain('끌리며 들어가요')
    vi.advanceTimersByTime(3000); expect(p.text()).toContain('살짝 끌리며 들어가요')
    p.blade(0.55); expect(p.text()).not.toContain('살짝 끌리며 들어가요'); expect(p.st().push).toBe(false); p.probe(); expect(p.text()).toContain('안 들어가요')
    p.blade(0.45); p.probe(); expect(p.text()).toContain('헐거워요')
  })
  it('골에서는 가장 두꺼운 날도 헐겁고, 이 끝을 다시 보라고 알려 준다', () => {
    const p = open(); p.blade(1.2); p.probe()
    expect(p.text()).toMatch(/헐거워요.*이 끝/)
    p.type('1.20'); p.click('확인')
    expect(p.text()).toMatch(/이 끝이 센서와 마주 보는지/); expect(p.text()).not.toMatch(verdictText)
  })
  it('맞는 값과 판정이면 맞음, 순서대로 하나씩 알려 준다', () => {
    const p = open(); p.face(); p.probe()
    p.click('확인'); expect(p.text()).toContain('숫자로 적어 주세요')
    p.type('0,50'); p.click('확인'); expect(p.text()).toContain('판정(양호·불량)도 골라 주세요')
    p.judge('bad'); p.click('확인'); expect(p.text()).toContain('판정이 기준과 달라요')
    p.judge('good'); p.click('확인'); expect(p.text()).toContain('맞아요. 측정값 0.50 mm는 규정값 0.30~0.90 mm 안에 있어 양호예요.')
  })
  it('틀리면 정답 숫자를 말하지 않는다', () => {
    const p = open(); p.face(); p.blade(0.45); p.probe(); p.type('0.45'); p.click('확인')
    const msg = textOf(findAll(p.panel(), (e) => e.props.className === 'bad'))
    expect(msg).toContain('살짝 끌리며 들어가는 날'); expect(msg).not.toMatch(/\d/)
  })
  it('톤휠을 돌리면 느낌 글이 지워지고, 손을 떼거나 닫으면 멈춘다', () => {
    const p = open(); p.face(); p.probe()
    const turn = () => findAll(p.panel(), (e) => e.type === 'button' && /돌리기/.test(textOf(e)))[0]!
    turn().props.onPointerDown({ target: {}, pointerId: 1 })
    expect(p.st().spin).not.toBe(0); expect(p.st().push).toBe(false); expect(p.text()).not.toContain('살짝 끌리며 들어가요')
    turn().props.onPointerUp({}); expect(p.st().spin).toBe(0)
    turn().props.onPointerDown({ target: {}, pointerId: 1 }); p.api().stop(); expect(p.st().spin).toBe(0)
    p.click('끼워 보기'); p.api().stop(); vi.advanceTimersByTime(3000); expect(p.st().push).toBe(false); expect(p.text()).not.toContain('살짝 끌리며 들어가요')
  })
  it('새 톤휠은 답·판정·글을 비우고 다시 골에서 시작한다', () => {
    const p = open(); p.face(); p.probe(); p.type('0.50'); p.judge('good'); p.click('확인'); p.click('새 톤휠')
    expect(p.text()).not.toMatch(verdictText); expect(facingTooth(p.st().angle)).toBe(false); expect(p.st().insert).toBe(0)
    expect(findAll(p.panel(), (e) => e.type === 'input')[0]!.props.value).toBe('')
    expect(insertStop(p.st().blade, clearanceAt(p.st().angle, p.api().scene.c.gap))).toBe(1)
  })
})
