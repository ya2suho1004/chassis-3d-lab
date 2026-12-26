// 수업 주소에 쓰는 사례 부호(3자 검토 2026-12-26 가-3). 사례 이름에는 측정값과 판정이 들어 있어 학생이 보는 주소에 그대로 쓰지 않는다.
// - 기록·기기 설정·스냅샷은 사례 이름을 그대로 쓴다. 부호는 주소(app/classLink.ts)에서만 쓴다.
// - 이미 나눠 준 주소와 QR이 다른 사례로 열리지 않게, 한 번 정한 부호는 바꾸거나 다시 쓰지 않는다. 사례를 더하면 새 부호를 더한다.
// - 부호에는 측정값·판정이 드러나는 글자를 넣지 않는다(b 제동력, t 최소회전반경 + 차례).
export const CASE_CODES: Readonly<Record<string, string>> = {
  'case-rear-ok-240-200-600': 'b1',
  'case-rear-deviation-250-190-600': 'b2',
  'case-left-35-30-2.7': 't1',
  'case-right-32-36-2.7': 't2',
}
const ENTRIES = Object.entries(CASE_CODES)

/** 사례 이름 → 부호. 부호표에 없으면 undefined */
export const codeForCaseId = (caseId: string): string | undefined => ENTRIES.find(([id]) => id === caseId)?.[1]
/** 부호 → 사례 이름. 부호표에 없으면 undefined */
export const caseIdForCode = (code: string): string | undefined => ENTRIES.find(([, c]) => c === code)?.[0]
