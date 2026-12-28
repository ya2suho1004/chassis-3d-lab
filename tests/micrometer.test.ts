// 외측 마이크로미터 계산(디스크 두께 연습, 결정 D72): 연습 값, 조이기·풀기의 빠르기와 멈춤, 심블이 도는 방향, 눈금 읽기, 답 확인
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { checkThickness, contactOf, halfMmOff, initialMicState, MIC, micReading, newDiscState, randomThicknessCase, SLEEVE_MARKS, stepMicrometer, THICKNESS_CASES, THIMBLE_MARKS, thimbleAngle, thimbleMarkAngle, touching, type MicState } from '../src/scene/micrometer'

const run = (st: MicState, t: number, sec: number, dt = 1 / 60) => { for (let i = 0; i < Math.round(sec / dt); i++) stepMicrometer(st, { t }, dt) }
const disc = (open: number, turn = 0): MicState => ({ open, turn, stage: 'disc', slip: 0 })

describe('연습 값', () => {
  it('18.65~21.90 mm, 0.01 단위이고 양호(20 이상)와 불량이 다 있다', () => {
    expect(Math.min(...THICKNESS_CASES)).toBeCloseTo(18.65, 9); expect(Math.max(...THICKNESS_CASES)).toBeCloseTo(21.9, 9)
    for (const v of THICKNESS_CASES) expect(Math.abs(v * 100 - Math.round(v * 100))).toBeLessThan(1e-9)
    expect(THICKNESS_CASES.some((v) => v < 20)).toBe(true); expect(THICKNESS_CASES.some((v) => v >= 20)).toBe(true)
    expect(new Set(THICKNESS_CASES).size).toBe(THICKNESS_CASES.length)
  })
  it('0.5 mm 눈금이 심블에 가려졌는지 애매한 값(나머지 0.15 미만, 0.40 초과. 예: 20.03은 19.53으로 읽기 쉽다)은 없고, 그 밖의 값은 다 있다', () => {
    const rest = (v: number) => Math.round(v * 100) % 50
    for (const v of THICKNESS_CASES) { expect(rest(v), String(v)).toBeGreaterThanOrEqual(15); expect(rest(v), String(v)).toBeLessThanOrEqual(40) }
    let n = 0; for (let k = 1860; k <= 2190; k++) if (k % 50 >= 15 && k % 50 <= 40) n++
    expect(THICKNESS_CASES).toHaveLength(n)
    for (const v of [19.65, 19.9, 20.15, 20.4]) expect(THICKNESS_CASES).toContain(v)
    for (const v of [19.97, 20, 20.03, 20.14, 20.41, 20.5]) expect(THICKNESS_CASES).not.toContain(v)
  })
  it('무작위 수의 양 끝에서도 표 안의 값이 나온다', () => {
    for (const r of [0, 0.25, 0.5, 0.999999]) expect(THICKNESS_CASES).toContain(randomThicknessCase(() => r).t)
  })
})

describe('조이기와 풀기', () => {
  it('처음은 영점 확인 단계, 1.00 mm 벌어져 있다. 조이면 1초쯤에 닫히고 0에서 멈춘 뒤 래칫만 헛돈다', () => {
    const st = initialMicState()
    expect(st).toMatchObject({ open: 1, turn: 0, stage: 'zero' }); expect(touching(st, { t: 21 })).toBe(false)
    st.turn = 1; run(st, 21, 0.5); expect(st.open).toBeCloseTo(0.5, 2); expect(st.slip).toBe(0)
    run(st, 21, 3); expect(st.open).toBe(0); expect(touching(st, { t: 21 })).toBe(true); expect(st.slip).toBeGreaterThan(0)
  })
  it('디스크에서는 두께에서 정확히 멈추고(뚫지 않는다), 손을 떼면 그대로 있다', () => {
    const st = newDiscState(); expect(st).toMatchObject({ open: 23.5, stage: 'disc', turn: 0 })
    st.turn = 1; for (let i = 0; i < 900; i++) { stepMicrometer(st, { t: 20.1 }, 1 / 60); expect(st.open).toBeGreaterThanOrEqual(20.1) }
    expect(st.open).toBe(20.1)
    const slip = st.slip; st.turn = 0; run(st, 20.1, 1); expect(st.open).toBe(20.1); expect(st.slip).toBe(slip)
  })
  it('빠르기는 1 mm/s, 닿기 0.3 mm 앞부터 0.25 mm/s. 화면이 느려도(dt가 커도) 같다', () => {
    for (const dt of [1 / 60, 0.1]) {
      const st = disc(22, 1); run(st, 20, 1, dt); expect(st.open).toBeCloseTo(21, 6)
      const near = disc(20.3, 1); run(near, 20, 0.4, dt); expect(near.open).toBeCloseTo(20.2, 6)
      const over = disc(20.4, 1); run(over, 20, 0.5, dt); expect(over.open).toBeCloseTo(20.2, 6)
    }
  })
  it('풀기는 영점 단계에서 1.00, 디스크 단계에서 23.50 mm까지', () => {
    const z: MicState = { open: 0, turn: -1, stage: 'zero', slip: 0 }; run(z, 21, 5); expect(z.open).toBe(1)
    const d = disc(20, -1); run(d, 20, 9); expect(d.open).toBe(23.5)
  })
  it('닿는 값은 영점 단계에서 0, 디스크 단계에서 두께', () => {
    expect(contactOf(initialMicState(), { t: 21.37 })).toBe(0); expect(contactOf(newDiscState(), { t: 21.37 })).toBe(21.37)
  })
})

describe('눈금과 도는 방향', () => {
  const X = new THREE.Vector3(1, 0, 0)
  /** 심블 눈금 k의 자리(X = 심블 쪽, Y = 화면 위, Z = 보는 사람 쪽). 심블이 open만큼 열려 있을 때 */
  const mark = (k: number, open: number) => { const a = thimbleMarkAngle(k); return new THREE.Vector3(0, Math.sin(a), Math.cos(a)).applyAxisAngle(X, thimbleAngle(open)) }
  it('한 바퀴는 0.50 mm = 50눈금', () => { expect(thimbleAngle(0.5) - thimbleAngle(0)).toBeCloseTo(2 * Math.PI, 9); expect(MIC.pitch).toBe(0.5) })
  it.each([0, 0.01, 0.25, 0.49, 18.6, 20.1, 21.37, 21.9])('%s mm 열리면 그 값의 심블 눈금이 기준선(앞)에 온다', (open) => {
    const p = mark(micReading(open).thimble, open)
    expect(p.z).toBeCloseTo(1, 6); expect(p.y).toBeCloseTo(0, 6)
  })
  it('심블 숫자는 위로 갈수록 커지고, 조이면 앞면이 위로 움직인다(래칫 쪽에서 볼 때 시계 방향)', () => {
    expect(mark(5, 0).y).toBeGreaterThan(mark(0, 0).y)
    const before = mark(10, 20.1), after = mark(10, 20.08)
    expect(before.z).toBeCloseTo(1, 6); expect(after.y).toBeGreaterThan(before.y)
    // 래칫 쪽(+X)에서 왼쪽은 앞(+Z)이다: 시계 방향이면 왼쪽이 올라간다
    const right = new THREE.Vector3(-1, 0, 0).cross(new THREE.Vector3(0, 1, 0)); expect(right.z).toBe(-1)
  })
  it('슬리브: 위는 1 mm 눈금(5 mm마다 숫자), 아래는 0.5 mm 눈금, 오른쪽으로 커진다', () => {
    const up = SLEEVE_MARKS.filter((m) => m.side === 'up'), low = SLEEVE_MARKS.filter((m) => m.side === 'low')
    expect(up.map((m) => m.at)).toEqual(Array.from({ length: 26 }, (_, i) => i)); expect(low.map((m) => m.at)).toEqual(Array.from({ length: 25 }, (_, i) => i + 0.5))
    expect(up.filter((m) => m.label !== null).map((m) => [m.at, m.label])).toEqual([[0, '0'], [5, '5'], [10, '10'], [15, '15'], [20, '20'], [25, '25']])
    expect(low.every((m) => m.label === null)).toBe(true)
  })
  it('심블: 50눈금, 5눈금마다 긴 눈금과 숫자 0~45', () => {
    expect(THIMBLE_MARKS).toHaveLength(50)
    expect(THIMBLE_MARKS.filter((m) => m.label !== null).map((m) => m.label)).toEqual(['0', '5', '10', '15', '20', '25', '30', '35', '40', '45'])
  })
  it('읽는 법: 슬리브 값(0.5 mm까지) + 심블 값이 열린 만큼이다', () => {
    for (const v of THICKNESS_CASES) { const r = micReading(v); expect(r.sleeve + r.thimble / 100).toBeCloseTo(v, 9); expect((r.sleeve * 2) % 1).toBe(0); expect(r.thimble).toBeLessThan(50) }
    expect(micReading(21.37)).toEqual({ sleeve: 21, thimble: 37 }); expect(micReading(21.87)).toEqual({ sleeve: 21.5, thimble: 37 }); expect(micReading(0)).toEqual({ sleeve: 0, thimble: 0 })
  })
})

describe('답 확인', () => {
  it('눈금 한 칸(±0.01 mm)까지 맞음', () => {
    for (const v of [21.36, 21.37, 21.38]) expect(checkThickness(v, { t: 21.37 })).toBe(true)
    for (const v of [21.35, 21.39, 21.87, Number.NaN]) expect(checkThickness(v, { t: 21.37 })).toBe(false)
  })
  it('0.5 mm 눈금을 잘못 본 답만 가린다', () => {
    for (const v of [20.86, 20.87, 20.88, 21.86, 21.87, 21.88]) expect(halfMmOff(v, { t: 21.37 }), String(v)).toBe(true)
    for (const v of [21.37, 21.0, 20.85, 21.89, 22.37, Number.NaN]) expect(halfMmOff(v, { t: 21.37 }), String(v)).toBe(false)
  })
})
