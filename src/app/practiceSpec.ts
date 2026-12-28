// 연습 규정값(기기별) — 디스크 런아웃·두께·차동기어 백래시·입력축 엔드플레이·톤휠 간극 연습의 판정 기준. 교사 화면에서 바꿀 수 있다.
// 기본값은 교사 확인지 0F(MOON, 2026-10-31)의 답: 둘 다 0.10 mm 이하가 양호(근거: 실습장 차종이 고정되어 실습장에서 쓰는 규정값).
// 엔드플레이 0.15~0.25 mm와 톤휠 간극(앞) 0.30~0.90 mm는 실습장 규정값 종이(사진 17·41)의 값이다(결정 D66).
// 디스크 두께 20 mm 이상도 실습장 규정값 종이(사진 11)의 값이다(결정 D72).
// 이 기기 localStorage에만 두며 전송하지 않는다. 연습은 기록이 없으므로 이 값도 기록에 남지 않는다.

export interface PracticeSpec {
  /** 디스크 런아웃 정비 한계(mm 이하 양호) */
  runoutMaxMm: number
  /** 차동기어 백래시 정비 한계(mm 이하 양호) */
  backlashMaxMm: number
  /** 수동변속기 입력축 엔드플레이 규정 범위(mm, 양 끝 포함 양호) */
  endPlayMinMm: number
  endPlayMaxMm: number
  /** 톤휠 간극(앞) 규정 범위(mm, 양 끝 포함 양호) */
  toneGapMinMm: number
  toneGapMaxMm: number
  /** 디스크 두께 사용 한계(mm 이상 양호) */
  thicknessMinMm: number
}

export const DEFAULT_PRACTICE_SPEC: PracticeSpec = { runoutMaxMm: 0.1, backlashMaxMm: 0.1, endPlayMinMm: 0.15, endPlayMaxMm: 0.25, toneGapMinMm: 0.3, toneGapMaxMm: 0.9, thicknessMinMm: 20 }
export const PRACTICE_SPEC_KEY = 'chassis.practiceSpec.v1'
export const PRACTICE_SPEC_SOURCE = '실습장 기준(교사 확인)'
/** 엔드플레이·톤휠 간극·디스크 두께 규정값의 출처(사진 17·41·11의 종이) */
export const PRACTICE_PAPER_SOURCE = '실습장 규정값 종이'

/** 쓸 수 있는 한계값인지(0 초과 ~ 게이지 범위 10 mm 이하) */
const okMm = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 10
/** 디스크 두께로 쓸 수 있는 값인지(0 초과 ~ 40 mm 이하) */
export const okThicknessMm = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 40

/** 저장된 값을 검사해 쓸 수 있으면 돌려준다. 틀린 값이 섞이면 기본값 */
export function parsePracticeSpec(raw: string | null): PracticeSpec {
  if (!raw) return DEFAULT_PRACTICE_SPEC
  try {
    const o = JSON.parse(raw) as Record<string, unknown>
    // 엔드플레이·톤휠·디스크 두께는 뒤에 더한 값이라 예전에 저장한 것에는 없다 — 그때는 없는 것만 기본값
    const range = (min: unknown, max: unknown): [number, number] | null => (okMm(min) && okMm(max) && min < max ? [min, max] : null)
    const ep = o.endPlayMinMm === undefined ? [DEFAULT_PRACTICE_SPEC.endPlayMinMm, DEFAULT_PRACTICE_SPEC.endPlayMaxMm] : range(o.endPlayMinMm, o.endPlayMaxMm)
    const tg = o.toneGapMinMm === undefined ? [DEFAULT_PRACTICE_SPEC.toneGapMinMm, DEFAULT_PRACTICE_SPEC.toneGapMaxMm] : range(o.toneGapMinMm, o.toneGapMaxMm)
    const th = o.thicknessMinMm === undefined ? DEFAULT_PRACTICE_SPEC.thicknessMinMm : o.thicknessMinMm
    if (okMm(o.runoutMaxMm) && okMm(o.backlashMaxMm) && ep && tg && okThicknessMm(th)) return { runoutMaxMm: o.runoutMaxMm, backlashMaxMm: o.backlashMaxMm, endPlayMinMm: ep[0]!, endPlayMaxMm: ep[1]!, toneGapMinMm: tg[0]!, toneGapMaxMm: tg[1]!, thicknessMinMm: th }
  } catch { /* 기본값 */ }
  return DEFAULT_PRACTICE_SPEC
}

export function loadPracticeSpec(): PracticeSpec {
  try { return parsePracticeSpec(localStorage.getItem(PRACTICE_SPEC_KEY)) } catch { return DEFAULT_PRACTICE_SPEC }
}

/** 저장 성공 여부를 돌려준다. null이면 기본값으로 되돌림 */
export function savePracticeSpec(s: PracticeSpec | null): boolean {
  try {
    if (s) localStorage.setItem(PRACTICE_SPEC_KEY, JSON.stringify(s))
    else localStorage.removeItem(PRACTICE_SPEC_KEY)
    return true
  } catch { return false }
}

export type Verdict = 'good' | 'bad'

/** 학생이 적은 측정값을 한계와 비교한 판정(경계값 포함 양호) — 답안지처럼 측정값 → 규정값 비교 */
export function verdictFor(measuredMm: number, maxMm: number): Verdict {
  return measuredMm <= maxMm + 1e-9 ? 'good' : 'bad'
}

/** 규정 범위(양 끝 포함)와 비교한 판정 */
export function verdictInRange(measuredMm: number, minMm: number, maxMm: number): Verdict {
  return measuredMm >= minMm - 1e-9 && measuredMm <= maxMm + 1e-9 ? 'good' : 'bad'
}

/** 가장 작은 값(경계 포함)과 비교한 판정 — 이 값 이상이면 양호(디스크 두께) */
export function verdictAtLeast(measuredMm: number, minMm: number): Verdict {
  return measuredMm >= minMm - 1e-9 ? 'good' : 'bad'
}

export const fmtMm = (v: number) => v.toFixed(2)

/**
 * 측정값·판정이 모두 맞았을 때 문구. 판정은 학생이 적은 값으로 했으므로 문장도 그 값으로 쓴다
 * (눈금 한 칸 안에서 실제 값과 다르면 실제 값을 따로 덧붙인다 — 경계에서 ‘0.10 mm … 불량’ 같은 모순 방지)
 */
export function practiceOkText(item: string, answerMm: number, trueMm: number, limitMm: number, verdict: Verdict, side: '이하' | '이상' = '이하'): string {
  const same = Math.abs(answerMm - trueMm) < 0.005
  return `맞아요. 측정값 ${fmtMm(answerMm)} mm는 규정값 ${fmtMm(limitMm)} mm ${side === '이하' ? '이하와' : '이상과'} 비교해 ${verdict === 'good' ? '양호예요' : '불량이에요'}.` +
    (same ? '' : ` (이 연습의 ${item} 값은 ${fmtMm(trueMm)} mm — 눈금 한 칸 안이라 맞음)`)
}

/** 규정 범위와 비교하는 연습(엔드플레이·톤휠 간극)의 맞음 문구. 불량이면 작은지 큰지도 말한다 */
export function practiceRangeOkText(answerMm: number, minMm: number, maxMm: number, verdict: Verdict): string {
  const why = verdict === 'good' ? '안에 있어 양호예요' : answerMm < minMm ? '보다 작아 불량이에요' : '보다 커서 불량이에요'
  return `맞아요. 측정값 ${fmtMm(answerMm)} mm는 규정값 ${fmtMm(minMm)}~${fmtMm(maxMm)} mm ${why}.`.replace(' mm 보다', ' mm보다')
}
