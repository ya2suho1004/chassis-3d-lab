// 수동변속기 입력축 엔드플레이 연습: 연습 값, 축 움직임(끝에서 멈춤·빠르기), 영점과 상관없는 오간 폭, 답 확인(결정 D66)
import { describe, expect, it } from 'vitest'
import { DIAL, dialDivision } from '../src/scene/dialGauge'
import { LIFT_SPEED, checkEndPlay, endPlayTravel, initialEndPlayState, randomEndPlayCase, stepEndPlay, type EndPlayCase, type EndPlayState } from '../src/scene/endPlay'

const c: EndPlayCase = { play: 0.22, preload: 1 }
/** 누르고 있기(1/60초씩) */
const push = (st: EndPlayState, k: EndPlayCase, dir: number, sec: number) => {
  st.push = dir
  for (let i = 0; i < Math.round(sec * 60); i++) stepEndPlay(st, k, 1 / 60)
  st.push = 0
}

describe('엔드플레이 연습 값', () => {
  it('0.10~0.32 mm, 0.01 단위이고 미리 눌림은 1 mm다', () => {
    const got = new Set<number>()
    for (let i = 0; i < 1000; i++) {
      const k = randomEndPlayCase(() => i / 1000)
      expect(k.play).toBeGreaterThanOrEqual(0.1)
      expect(k.play).toBeLessThanOrEqual(0.32)
      expect(k.play * 100).toBeCloseTo(Math.round(k.play * 100), 9)
      expect(k.preload).toBe(1)
      got.add(Math.round(k.play * 100))
    }
    expect(got.size).toBe(23) // 10~32가 모두 나온다(작아서 불량, 양호, 커서 불량)
  })
})

describe('입력축 움직임', () => {
  it('처음엔 제 무게로 내려가 있고 게이지는 미리 눌림만큼 들어가 있다', () => {
    const st = initialEndPlayState()
    expect(st).toEqual({ s: 0, push: 0 })
    expect(endPlayTravel(st, c)).toBeCloseTo(1, 9)
  })
  it('누르는 동안 0.25 mm/s로 올라가고, 손을 떼면 그 자리에 있다', () => {
    const st = initialEndPlayState()
    push(st, c, 1, 0.4)
    expect(LIFT_SPEED).toBe(0.25)
    expect(st.s).toBeCloseTo(0.1, 9)
    stepEndPlay(st, c, 5)
    expect(st.s).toBeCloseTo(0.1, 9)
  })
  it('위·아래 끝에서 멈춘다', () => {
    const st = initialEndPlayState()
    push(st, c, 1, 10); expect(st.s).toBe(c.play)
    push(st, c, -1, 10); expect(st.s).toBe(0)
    st.push = 1; stepEndPlay(st, c, 100); expect(st.s).toBe(c.play) // 화면이 오래 멈췄다 와도 넘지 않는다
  })
  it('축이 올라가면 측정축이 들어가고, 게이지 측정 범위 안에 머문다', () => {
    const st = initialEndPlayState(), lo = endPlayTravel(st, c)
    push(st, c, 1, 3)
    expect(endPlayTravel(st, c) - lo).toBeCloseTo(c.play, 9)
    expect(endPlayTravel(st, { play: 0.32, preload: 1 })).toBeLessThan(DIAL.range)
  })
})

describe('읽기와 답', () => {
  it.each([0, 0.07, 0.22])('영점을 축이 %s mm 올라온 자리에서 맞춰도 바늘이 오간 폭은 엔드플레이다', (at) => {
    const zero = endPlayTravel({ s: at, push: 0 }, c) / DIAL.division
    const lo = dialDivision(endPlayTravel({ s: 0, push: 0 }, c), zero), hi = dialDivision(endPlayTravel({ s: c.play, push: 0 }, c), zero)
    expect((((hi - lo) % 100) + 100) % 100).toBeCloseTo(22, 6)
  })
  it('답은 눈금 한 칸(±0.01 mm)까지 맞다', () => {
    for (const v of [0.21, 0.22, 0.23, 0.215]) expect(checkEndPlay(v, c), String(v)).toBe(true)
    for (const v of [0.2, 0.24, 0.209, 0.231, 0, -0.22, 1.22, Number.NaN, Infinity]) expect(checkEndPlay(v, c), String(v)).toBe(false)
  })
})
