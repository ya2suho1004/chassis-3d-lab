// 디스크 두께 연습 창: 영점 확인 → 물리기 → 눈금 보기 → 답 확인의 순서와 글, 정답 숫자를 말하지 않음, 닫을 때 멈춤(결정 D72)
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('react', async (orig) => (await import('./helpers/hookDriver')).withDriver(await orig<typeof import('react')>()))
vi.stubGlobal('document', { activeElement: null })
import { button, findAll, mount, textOf } from './helpers/hookDriver'
import { DEFAULT_PRACTICE_SPEC, type PracticeSpec } from '../src/app/practiceSpec'
import { useThicknessPractice } from '../src/screens/practice/ThicknessPractice'
import { VerdictPick } from '../src/screens/practice/VerdictPick'
import { stepMicrometer, THICKNESS_CASES, touching } from '../src/scene/micrometer'

type Api = ReturnType<typeof useThicknessPractice>
const open = (spec: PracticeSpec = DEFAULT_PRACTICE_SPEC) => {
  const m = mount(() => useThicknessPractice(spec) as unknown, {}), api = () => m.tree() as unknown as Api
  const panel = () => api().panel(() => {}), text = () => textOf(panel()), click = (l: string) => button(panel(), l).props.onClick()
  const type = (v: string) => findAll(panel(), (e) => e.type === 'input')[0]!.props.onChange({ target: { value: v } })
  const judge = (v: 'good' | 'bad') => findAll(panel(), (e) => e.type === VerdictPick)[0]!.props.onPick(v)
  const st = () => api().scene.st.current, t = () => api().scene.c.t
  /** 장면이 하는 일을 대신한다: 누르고 있는 동안 계산을 돌리고, 닿으면 알린다 */
  const hold = (label: string, sec: number) => {
    const b = findAll(panel(), (e) => e.type === 'button' && textOf(e).includes(label))[0]!
    b.props.onPointerDown({ target: {}, pointerId: 1 })
    const was = touching(st(), api().scene.c)
    for (let i = 0; i < sec * 60; i++) stepMicrometer(st(), api().scene.c, 1 / 60)
    if (!was && touching(st(), api().scene.c)) api().scene.onTouch()
    b.props.onPointerUp()
  }
  const msg = () => textOf(findAll(panel(), (e) => e.props.className === 'bad' || e.props.className === 'ok'))
  const toDisc = () => { hold('조이기', 6); click('영점 확인') }
  const check = (v: string) => { type(v); click('확인'); return msg() }
  return { api, panel, text, click, type, judge, st, t, hold, msg, toDisc, check }
}
/** 두께를 정해 준다 */
const pick = (t: number) => vi.spyOn(Math, 'random').mockReturnValue((THICKNESS_CASES.indexOf(t) + 0.5) / THICKNESS_CASES.length)
beforeEach(() => { pick(21.37) })
afterEach(() => { vi.restoreAllMocks() })

describe('디스크 두께 연습 창', () => {
  it('처음은 영점 확인: 설명과 규정값이 보이고, 답 칸은 아직 없다', () => {
    const p = open()
    expect(p.t()).toBe(21.37); expect(p.st()).toMatchObject({ stage: 'zero', open: 1 })
    expect(p.text()).toContain('먼저 마이크로미터를 끝까지 닫아 0에 맞는지 봐요. 그다음 디스크 가장자리에서 10 mm 안쪽에 물리고, 래칫이 딸깍거릴 때까지 조여 두께를 읽어요. 심블 1눈금 = 0.01 mm.')
    expect(p.text()).toContain('규정값: 디스크 두께 20.00 mm 이상 · 실습장 규정값 종이'); expect(p.text()).toContain('기록 없음 · 연습용 값(실측 아님)')
    expect(findAll(p.panel(), (e) => e.type === 'input')).toHaveLength(0)
  })
  it('덜 닫고 확인하면 더 조이라고 하고, 다 닫으면 래칫 소리 글이 나온 뒤에만 넘어간다', () => {
    const p = open()
    p.click('영점 확인'); expect(p.msg()).toBe('아직 덜 닫혔어요. 래칫이 딸깍거릴 때까지 조이세요.'); expect(p.st().stage).toBe('zero')
    p.hold('조이기', 0.5); expect(p.text()).not.toContain('딸깍딸깍'); p.click('영점 확인'); expect(p.st().stage).toBe('zero')
    p.hold('조이기', 3); expect(p.text()).toContain('딸깍딸깍, 래칫이 헛돌아요')
    expect(p.api().scene.view, '닿으면 눈금을 가까이').toBe('scale')
    p.click('영점 확인'); expect(p.msg()).toBe('0에 맞아요. 이제 디스크에 물려요.')
    expect(p.st()).toMatchObject({ stage: 'disc', open: 23.5 }); expect(p.api().scene.view).toBe('full'); expect(p.text()).not.toContain('딸깍딸깍')
    expect(findAll(p.panel(), (e) => e.type === 'button' && textOf(e) === '영점 확인')).toHaveLength(0)
  })
  it('닿으면 눈금 보기로 바뀌고, 단추로 언제든 바꾼다. 풀면 래칫 글이 사라진다', () => {
    const p = open(); p.toDisc()
    expect(button(p.panel(), '전체 보기').props['aria-pressed']).toBe(true)
    p.click('눈금 보기'); expect(p.api().scene.view).toBe('scale'); p.click('전체 보기'); expect(p.api().scene.view).toBe('full')
    p.hold('조이기', 6); expect(p.st().open).toBe(21.37); expect(p.api().scene.view).toBe('scale'); expect(p.text()).toContain('딸깍딸깍')
    p.hold('풀기', 0.5); expect(p.st().open).toBeGreaterThan(21.4); expect(p.text()).not.toContain('딸깍딸깍')
  })
  it('확인 순서: 숫자 → 물렸는지 → 값 → 판정을 골랐는지 → 판정', () => {
    const p = open(); p.toDisc()
    p.click('확인'); expect(p.msg()).toMatch(/숫자로 적어 주세요/)
    p.judge('good'); expect(p.check('21.37')).toBe('아직 디스크에 물리지 않았어요. 래칫이 딸깍거릴 때까지 조이세요.')
    p.hold('조이기', 6); expect(p.check('20.10')).toBe('다시 읽어 보세요. 슬리브에 보이는 눈금 값에 심블의 눈금(0.01 mm)을 더해요.')
    expect(p.check('21.87')).toBe('0.5 mm 눈금을 다시 보세요. 마지막으로 보이는 눈금이 위쪽인지 아래쪽인지 살펴보세요.'); expect(p.check('20,87')).toMatch(/^0\.5 mm 눈금을/)
    p.judge('bad'); expect(p.check('21.37')).toMatch(/^판정이 기준과 달라요/)
    p.judge('good'); expect(p.check('21,37')).toBe('맞아요. 측정값 21.37 mm는 규정값 20.00 mm 이상과 비교해 양호예요.')
    expect(p.check('21.38')).toContain('이 연습의 두께 값은 21.37 mm')
  })
  it('판정을 고르지 않으면 고르라고 하고, 20 mm보다 얇으면 불량이 맞다. 교사가 바꾼 규정값을 따른다', () => {
    pick(19.31); const p = open(); p.toDisc(); p.hold('조이기', 7)
    expect(p.check('19.31')).toBe('측정값은 맞아요. 판정(양호·불량)도 골라 주세요.')
    p.judge('bad'); expect(p.check('19.31')).toBe('맞아요. 측정값 19.31 mm는 규정값 20.00 mm 이상과 비교해 불량이에요.')
    const q = open({ ...DEFAULT_PRACTICE_SPEC, thicknessMinMm: 19 }); expect(q.text()).toContain('디스크 두께 19.00 mm 이상')
    q.toDisc(); q.hold('조이기', 7); q.judge('good'); expect(q.check('19.31')).toMatch(/^맞아요.*양호예요/)
  })
  it('틀리면 정답 숫자를 말하지 않는다', () => {
    const p = open(); p.toDisc(); p.hold('조이기', 6)
    for (const v of ['', '5', '21.87', '20.50']) { p.type(v); p.click('확인'); expect(p.msg()).not.toMatch(/21\.3|21 mm/) }
  })
  it('새 디스크: 두께가 바뀌고 다시 23.50 mm로 벌어진다. 영점 확인은 다시 하지 않는다', () => {
    const p = open(); p.toDisc(); p.hold('조이기', 6); p.judge('good'); p.check('21.37')
    pick(19.31); p.click('새 디스크')
    expect(p.t()).toBe(19.31); expect(p.st()).toMatchObject({ stage: 'disc', open: 23.5, turn: 0 }); expect(p.msg()).toBe(''); expect(p.api().scene.view).toBe('full')
    expect(findAll(p.panel(), (e) => e.type === 'input')[0]!.props.value).toBe(''); expect(findAll(p.panel(), (e) => e.type === VerdictPick)[0]!.props.value).toBeNull()
  })
  it('닫으면 돌리던 것을 놓고 글을 지우며, 하던 자리는 남는다', () => {
    const p = open(); p.toDisc(); p.hold('조이기', 6); p.check('5'); p.st().turn = 1
    p.api().stop(); expect(p.st().turn).toBe(0); expect(p.msg()).toBe(''); expect(p.st()).toMatchObject({ stage: 'disc', open: 21.37 })
  })
  it('확인은 결과를 보이기 전에 자판부터 닫는다(D63). 돌리는 단추에는 화면 낭독기가 읽을 이름이 있다', () => {
    const src = readFileSync('src/screens/practice/ThicknessPractice.tsx', 'utf8')
    expect(src).toMatch(/const check = \(\) => \{\s*closeKeyboard\(\)/)
    const p = open(); expect(p.panel()).toMatchObject({ props: { role: 'dialog', 'aria-label': '디스크 두께 연습' } })
    p.toDisc(); expect(findAll(p.panel(), (e) => e.type === 'input')[0]!.props['aria-label']).toBe('디스크 두께(mm)')
  })
})
