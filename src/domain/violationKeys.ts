// 안전 위반 이름을 기록 계약에 맞춘다(2026-12-26 3자 검토 가-1).
// 엔진은 위반을 안전 조건 이름('s-ppe' 등)으로 센다. 기록 계약(record.schema)과 서버는 safetyViolationTypes의 이름에 붙임표를 받지 않아,
// 위반이 한 번이라도 있는 기록이 모두 INVALID_PAYLOAD로 거절됐다. 그래서 기록으로 나갈 때만 '-'를 '_'로 바꾼다('s_ppe').
// 엔진·정리 화면·AI 정리 요청은 엔진 이름을 그대로 쓴다. 사건의 reasonCode(SAFETY_s-ppe)도 계약이 받으므로 그대로 둔다.
import type { RecordPayload } from './record'

/** 계약의 위반·오류 이름 규칙(record.schema의 propertyNames) */
const CONTRACT_KEY = /^[A-Za-z][A-Za-z0-9_]{0,63}$/

export function isContractKey(key: string): boolean {
  return CONTRACT_KEY.test(key)
}

/** '-'를 '_'로 바꾼 사본. 바꾼 뒤 이름이 겹치면 횟수를 더한다. 이미 맞는 이름은 그대로이고 입력은 고치지 않는다 */
export function contractViolationTypes(types: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(types)) {
    const key = k.replaceAll('-', '_')
    out[key] = Object.prototype.hasOwnProperty.call(out, key) ? out[key]! + v : v
  }
  return out
}

/** 위반 이름만 계약에 맞춘 기록. 바꿀 것이 없으면(칸이 없거나 모양이 다른 기록 포함) 받은 객체를 그대로 돌려준다 */
export function withContractViolationTypes(payload: RecordPayload): RecordPayload {
  const types: unknown = payload.safetyViolationTypes
  if (!types || typeof types !== 'object' || Array.isArray(types)) return payload
  if (!Object.keys(types).some((k) => k.includes('-'))) return payload
  return { ...payload, safetyViolationTypes: contractViolationTypes(types as Record<string, number>) }
}
