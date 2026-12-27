// 톤휠 간극 연습 계산: 이 끝·골에 따른 실제 틈, 날이 들어가는 느낌과 자리, 연습 값, 답 확인
import { describe, expect, it } from 'vitest'
import {
  BLADE_MAX, BLADE_MIN, BLADE_STEP, INSERT_ENTRY, TONE, TOOTH_PITCH, bladeFeel, bladeShift, checkTone, clearanceAt, facingTooth, initialToneState,
  insertStop, insertSeconds, nextBlade, randomToneCase, stepTone, toneAnswer, type ToneCase, type ToneState,
} from '../src/scene/toneWheel'

const c: ToneCase = { gap: 0.52, start: TOOTH_PITCH / 2 }
const VALLEY = TOOTH_PITCH / 2
const run = (st: ToneState, cs: ToneCase, sec: number, still = false) => { for (let t = 0; t < sec; t += 1 / 60) stepTone(st, cs, 1 / 60, still) }
const round = (v: number) => Math.round(v * 100) / 100

describe('이 끝과 골', () => {
  it('각도 0은 이 끝, 반 칸 돌리면 골이고, 어느 이나 똑같다', () => {
    for (const k of [0, 1, 7, -5, TONE.teeth]) {
      expect(facingTooth(k * TOOTH_PITCH)).toBe(true)
      expect(facingTooth(k * TOOTH_PITCH + VALLEY)).toBe(false)
      expect(clearanceAt(k * TOOTH_PITCH, 0.52)).toBeCloseTo(0.52, 9)
      expect(clearanceAt(k * TOOTH_PITCH + VALLEY, 0.52)).toBeGreaterThan(BLADE_MAX)
    }
  })
  it('골이 한 바퀴의 4분의 1에서 2분의 1을 차지한다(아무 데나 대면 잘못 재는 일이 생긴다)', () => {
    let v = 0
    for (let i = 0; i < 1000; i++) if (!facingTooth((i / 1000) * TOOTH_PITCH)) v++
    expect(v / 1000).toBeGreaterThan(0.25); expect(v / 1000).toBeLessThan(0.5)
  })
  it('이가 조금이라도 날을 막는 자리에서는 이 끝 한가운데와 같은 날을 읽는다', () => {
    for (let i = -500; i <= 500; i++) {
      const a = (i / 1000) * TOOTH_PITCH
      if (!facingTooth(a)) continue
      const g = clearanceAt(a, 0.52)
      expect(bladeFeel(0.5, g)).toBe('drag'); expect(bladeFeel(0.55, g)).toBe('blocked'); expect(bladeFeel(0.45, g)).toBe('loose')
    }
  })
})

describe('날이 들어가는 느낌', () => {
  it('이 끝: 맞는 날은 끌리고, 한 단계 두꺼운 날은 안 들어가고, 얇은 날은 헐겁다 — 연습 값 모두', () => {
    for (let i = 0; i < 40; i++) {
      const cs = randomToneCase(() => i / 40), t = toneAnswer(cs), g = clearanceAt(0, cs.gap)
      expect(bladeFeel(t, g)).toBe('drag')
      expect(bladeFeel(nextBlade(t, 1), g)).toBe('blocked')
      expect(bladeFeel(nextBlade(t, -1), g)).toBe('loose')
      expect(bladeFeel(BLADE_MIN, g)).toBe('loose')
    }
  })
  it('골: 가장 두꺼운 날도 헐겁게 들어간다', () => {
    expect(bladeFeel(BLADE_MAX, clearanceAt(VALLEY, 0.17))).toBe('loose')
    expect(insertStop(BLADE_MAX, clearanceAt(VALLEY, 0.17))).toBe(1)
  })
  it('안 들어가는 날은 입구에서 멈추고, 들어가는 날은 끝까지 간다', () => {
    expect(insertStop(0.55, 0.52)).toBe(INSERT_ENTRY)
    expect(insertStop(0.5, 0.52)).toBe(1)
    expect(INSERT_ENTRY).toBeGreaterThan(0.1); expect(INSERT_ENTRY).toBeLessThan(0.6)
  })
  it('날은 들어가는 내내 틈 안에 있다(센서 면에서 잰 자리)', () => {
    for (const [b, g] of [[0.5, 0.52], [0.1, 0.52], [1.2, 5.5]] as const) for (let i = 0; i <= 50; i++) {
      const s = bladeShift(b, g, i / 50)
      expect(s).toBeGreaterThan(0); expect(s + b).toBeLessThan(g)
    }
  })
})

describe('움직임', () => {
  it('끼워 보기를 누르면 멈출 자리까지 들어가고, 정한 시간 안에 닿는다', () => {
    for (const blade of [0.45, 0.5, 0.55]) {
      const st = { ...initialToneState(c), angle: 0, blade, push: true }
      const g = clearanceAt(0, c.gap)
      run(st, c, insertSeconds(blade, g) + 0.05)
      expect(st.insert).toBeCloseTo(insertStop(blade, g), 9)
    }
  })
  it('끌리는 날은 헐거운 날보다 천천히 들어간다', () => { expect(insertSeconds(0.5, 0.52)).toBeGreaterThan(insertSeconds(0.3, 0.52) * 1.5) })
  it('날이 들어가 있으면 먼저 빼고 나서 톤휠이 돈다(날이 이를 뚫지 않게)', () => {
    const st: ToneState = { ...initialToneState(c), push: false, insert: 1, spin: 1 }, a = st.angle
    stepTone(st, c, 1 / 60)
    expect(st.angle).toBe(a); expect(st.insert).toBeLessThan(1)
    run(st, c, 2)
    expect(st.insert).toBe(0); expect(st.angle).toBeGreaterThan(a)
    st.spin = 0; const b = st.angle; run(st, c, 1); expect(st.angle).toBe(b)
  })
  it('움직임 줄이기: 날이 바로 그 자리에 놓이고 바로 빠진다', () => {
    const st: ToneState = { ...initialToneState(c), angle: 0, blade: 0.5, push: true }
    stepTone(st, c, 1 / 60, true); expect(st.insert).toBe(1)
    st.push = false; stepTone(st, c, 1 / 60, true); expect(st.insert).toBe(0)
  })
})

describe('연습 값과 답', () => {
  it('간극 = 날 두께(0.15~1.15 mm, 0.05 단위) + 0.02 mm이고, 규정 안과 밖이 모두 나온다', () => {
    const seen = new Set<number>()
    for (let i = 0; i < 200; i++) {
      const cs = randomToneCase(() => i / 200), t = toneAnswer(cs)
      seen.add(t)
      expect(cs.gap - t).toBeCloseTo(0.02, 9)
      expect(t).toBeGreaterThanOrEqual(0.15); expect(t).toBeLessThanOrEqual(1.15)
      expect(round(t / BLADE_STEP) % 1).toBe(0)
    }
    expect(seen.size).toBe(21)
    expect(Math.min(...seen)).toBeLessThan(0.3); expect(Math.max(...seen)).toBeGreaterThan(0.9)
  })
  it('처음 톤휠은 이 끝이 센서와 어긋나 있다', () => {
    for (let i = 0; i < 50; i++) { let n = 0; const cs = randomToneCase(() => [i / 50, (i * 7 % 50) / 50, (i * 13 % 50) / 50][n++ % 3]!); expect(facingTooth(cs.start)).toBe(false); expect(initialToneState(cs).angle).toBe(cs.start) }
  })
  it('날 두께는 0.05씩 바뀌고 0.10~1.20 mm를 벗어나지 않는다', () => {
    expect(nextBlade(0.5, 1)).toBe(0.55); expect(nextBlade(0.5, -1)).toBe(0.45)
    expect(nextBlade(BLADE_MAX, 1)).toBe(BLADE_MAX); expect(nextBlade(BLADE_MIN, -1)).toBe(BLADE_MIN)
    expect([BLADE_MIN, BLADE_MAX]).toEqual([0.1, 1.2])
  })
  it('답은 살짝 끌린 날의 두께만 맞다', () => {
    expect(checkTone(0.5, c)).toBe(true)
    for (const v of [0.45, 0.55, 0.52, 1.2, Number.NaN]) expect(checkTone(v, c), String(v)).toBe(false)
  })
})
