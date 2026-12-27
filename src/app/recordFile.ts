// 확정 저장이 실패했을 때 학생이 내려받아 선생님께 드리는 기록 파일(3자 검토 2026-12-26 나-6, 결정 D61).
// 원본에는 사례의 측정값·계산 기준값·판정이 들어 있어, 파일을 열어도 읽히지 않게 묶는다(base64). 암호가 아니라서 방법을 아는 사람은 풀 수 있다.
// 원본은 한 글자도 바꾸지 않고 그대로 넣는다. 되돌리기: node scripts/open-record-file.mjs <받은 파일>
import type { RecordPayload } from '../domain/record'

export function packRecord(p: RecordPayload): string {
  let bin = ''
  for (const b of new TextEncoder().encode(JSON.stringify(p))) bin += String.fromCharCode(b)
  return JSON.stringify({ kind: 'chassis-3d-lab-record', version: 1, note: '수행 기록 파일이에요. 열어도 내용은 보이지 않아요. 고치지 말고 그대로 선생님께 드리세요.', data: btoa(bin) }, null, 2)
}
