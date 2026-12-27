// 직접 제출 클라이언트 — 설계 15 §3(요청) §5(ack 검증·상태 전이), 05 §7·§10
// 원칙:
//  - 로컬 선저장(localSaveStatus=saved)이 끝난 확정 기록만 보낸다. 같은 recordId·같은 원본으로만 재시도한다.
//  - HTTP 200·fetch 성공만으로 완료 처리하지 않는다. JSON 모양·protocol·recordId·독립 계산 hash·receipt·시각이 모두 맞아야 acknowledged.
//  - 저장된 receipt/acceptedAt이 있으면 재시도 응답도 같아야 한다.
//  - 읽지 못한 응답(HTML·opaque·네트워크 오류·필드 불일치)은 confirmationPending. 서버 미저장을 추정하지 않는다.
//  - 비밀·인증 헤더·쿼리스트링 없음. payload를 문자열로 이중 인코딩하지 않음.
import type { RecordPayload } from '../domain/record'
import { isContractKey, withContractViolationTypes } from '../domain/violationKeys'
import type { StoredRecord } from '../records/repository'
import type { DeliveryEnvelope } from '../records/types'
import { canonicalize, sha256Hex, stripUndefinedKeys, utf8Length } from './jcs'
import { deadline, SUBMIT_TIMEOUT_MS } from './timeout'
import { isClassSession } from '../app/sessions'

export const PROTOCOL_VERSION = '1'
/** 서버(supabase/functions/_shared/receiverCore)와 같은 값. 사건 200개·계산 60줄을 다 채운 기록(약 59 KiB)이 들어간다(결정 D58, 그 전에는 32·48 KiB) */
export const CANONICAL_MAX_BYTES = 64 * 1024
export const REQUEST_MAX_BYTES = 80 * 1024
export const DEFAULT_MAX_ATTEMPTS = 8
/** 재시도 간격: 첫 간격 30초, 두 배씩, 최대 10분(자동 전송 타이머도 이 값을 쓴다) */
export const BACKOFF_BASE_MS = 30_000
export const BACKOFF_MAX_MS = 10 * 60_000

export interface SubmitDeps {
  fetch: typeof fetch
  /** 시험/운영 배포의 고정 /exec URL. 학생 입력으로 바꾸지 않는다. */
  endpointUrl: string
  now: () => Date
  maxAttempts?: number
  /** 요청·응답 읽기 대기 제한(ms). 기본 SUBMIT_TIMEOUT_MS */
  timeoutMs?: number
  /** 인터넷이 연결돼 있는가(브라우저 navigator.onLine). 자동 전송만 본다 — false면 시도하지 않는다(설계 2026-11-15 §3-3) */
  online?: () => boolean
}

export type SubmitOutcome =
  | { kind: 'acknowledged'; receiptId: string; acceptedAt: string; payloadHash: string; duplicate: boolean }
  | { kind: 'rejected'; code: string }
  | { kind: 'conflict'; code: string }
  | { kind: 'pending'; code: string; nextRetryAt: string }
  | { kind: 'confirmationPending'; code: string; nextRetryAt: string | null }
  | { kind: 'skipped'; reason: string }

export interface SubmitResult { outcome: SubmitOutcome; patch: Partial<DeliveryEnvelope> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const HEX64 = /^[0-9a-f]{64}$/
const isDateTime = (s: unknown) => typeof s === 'string' && !Number.isNaN(Date.parse(s)) && /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(s)

/**
 * 저장된 원본에서 서버로 보낼 모양을 만든다. 원본은 고치지 않는다. 접수 해시는 이 모양의 해시이므로, 원본과 서버를 견줄 때도 이것을 쓴다.
 *  - 값이 undefined인 칸을 뺀다(JSON 본문에 실리지 않는다)
 *  - 이전 판(0.4.9-demo까지)이 붙임표로 저장한 안전 위반 이름을 계약에 맞춘다
 */
export function wirePayload(payload: RecordPayload): RecordPayload {
  return withContractViolationTypes(stripUndefinedKeys(payload))
}

export function buildRequestBody(payload: RecordPayload): string {
  return JSON.stringify({ protocolVersion: PROTOCOL_VERSION, payload })
}

type Ack =
  | { kind: 'success'; recordId: string; receiptId: string; acceptedAt: string; payloadHash: string; duplicate: boolean }
  | { kind: 'failure'; code: string; retryable: boolean; recordId: string | null }
  | { kind: 'unreadable'; code: 'UNREADABLE_ACK' | 'INVALID_ACK' }

const SUCCESS_KEYS = ['protocolVersion', 'ok', 'recordId', 'receiptId', 'acceptedAt', 'payloadHash', 'duplicate']
const FAILURE_KEYS = ['protocolVersion', 'ok', 'code', 'retryable']

/** 응답 본문을 submission.schema(success/failure)에 맞춰 읽는다. 추가 필드·형식 위반은 INVALID_ACK. */
export function parseAck(text: string): Ack {
  let v: unknown
  try { v = JSON.parse(text) } catch { return { kind: 'unreadable', code: 'UNREADABLE_ACK' } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { kind: 'unreadable', code: 'UNREADABLE_ACK' }
  const o = v as Record<string, unknown>
  if (o.protocolVersion !== PROTOCOL_VERSION) return { kind: 'unreadable', code: 'INVALID_ACK' }
  const keys = Object.keys(o)
  if (o.ok === true) {
    if (keys.length !== SUCCESS_KEYS.length || !SUCCESS_KEYS.every((k) => k in o)) return { kind: 'unreadable', code: 'INVALID_ACK' }
    const { recordId, receiptId, acceptedAt, payloadHash, duplicate } = o
    if (typeof recordId !== 'string' || !UUID.test(recordId)) return { kind: 'unreadable', code: 'INVALID_ACK' }
    if (typeof receiptId !== 'string' || receiptId.length < 1 || receiptId.length > 128) return { kind: 'unreadable', code: 'INVALID_ACK' }
    if (!isDateTime(acceptedAt)) return { kind: 'unreadable', code: 'INVALID_ACK' }
    if (typeof payloadHash !== 'string' || !HEX64.test(payloadHash)) return { kind: 'unreadable', code: 'INVALID_ACK' }
    if (typeof duplicate !== 'boolean') return { kind: 'unreadable', code: 'INVALID_ACK' }
    return { kind: 'success', recordId, receiptId, acceptedAt: acceptedAt as string, payloadHash, duplicate }
  }
  if (o.ok === false) {
    const allowed = [...FAILURE_KEYS, 'recordId']
    if (!FAILURE_KEYS.every((k) => k in o) || !keys.every((k) => allowed.includes(k))) return { kind: 'unreadable', code: 'INVALID_ACK' }
    if (typeof o.code !== 'string' || o.code.length < 1 || o.code.length > 64 || typeof o.retryable !== 'boolean') return { kind: 'unreadable', code: 'INVALID_ACK' }
    const rid = typeof o.recordId === 'string' && UUID.test(o.recordId) ? o.recordId : null
    return { kind: 'failure', code: o.code, retryable: o.retryable, recordId: rid }
  }
  return { kind: 'unreadable', code: 'INVALID_ACK' }
}

export function backoffAt(now: Date, attemptCountAfter: number): string {
  const ms = Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, attemptCountAfter - 1), BACKOFF_MAX_MS)
  return new Date(now.getTime() + ms).toISOString()
}

/** 다시 보내도 소용없어 재시도 시각을 두지 않는 확인 필요 사유(아래 pendingConfirm(code, false)) — 자동 전송은 이 사유의 기록을 다시 보내지 않는다 */
export const NO_AUTO_RETRY_CODES: ReadonlySet<string> = new Set(['CANONICAL_STORE_INVALID', 'RECEIPT_MISMATCH', 'ACCEPTED_AT_MISMATCH'])

// 오류 코드 → 상태 (설계 15 §5 표)
const REJECT_CODES = new Set(['INVALID_PAYLOAD', 'UNSUPPORTED_SCHEMA', 'PAYLOAD_TOO_LARGE', 'SESSION_NOT_ALLOWED'])
const PENDING_CODES = new Set(['LOCK_BUSY', 'RATE_LIMITED'])

/**
 * 이전 판의 전송 거절 버그(2026-11-09 수정)로 거절된 기록인가.
 * 원본 그대로는 canonicalize가 실패하고 undefined 칸을 빼면 통과하는 기록은, 이전 판에서 fetch 전에 멈췄으므로 서버에 간 적이 없다.
 * 그래서 다시 보내도 서버의 거절을 무시하는 것이 아니다. 서버가 거절한 기록과 진짜 잘못이 있는 기록은 여기에 걸리지 않는다.
 * 되살린 뒤 서버가 INVALID_PAYLOAD로 거절하면 교사가 전송을 누를 때마다 같은 번호로 다시 물어본다(자동 재전송 아님, 서버 저장 없음).
 */
export function rejectedOnlyByUndefinedKeys(rec: StoredRecord): boolean {
  if (rec.envelope.uploadStatus !== 'rejected' || rec.envelope.lastErrorCode !== 'INVALID_PAYLOAD') return false
  try { canonicalize(rec.payload); return false } catch { /* 아래에서 원인을 가린다 */ }
  try { canonicalize(stripUndefinedKeys(rec.payload)); return true } catch { return false }
}

/**
 * 서버가 기록 판을 아직 몰라 거절한 기록인가(계산기 설계 §7 반영 순서 안전망, 최종 검토 I-1).
 * 서버는 판을 저장 전에 거절(UNSUPPORTED_SCHEMA)하므로, 서버를 새로 배포한 뒤 다시 보내도 서버의 거절을 무시하는 것이 아니다.
 * 교사가 '대기 기록 지금 전송'을 누를 때만 다시 보낸다(자동 재전송 아님). 서버가 아직 모르면 같은 사유로 다시 거절되고 저장되지 않는다.
 */
export function rejectedOnlyByUnsupportedSchema(rec: StoredRecord): boolean {
  return rec.envelope.uploadStatus === 'rejected' && rec.envelope.lastErrorCode === 'UNSUPPORTED_SCHEMA'
}

/**
 * 수업용 세션 기록이 '세션 허용 안 됨'으로 거절됐는가(수업 자료 모으기 설계 2026-11-15 §3-3 안전장치 2).
 * 서버 허용 목록이 수업용 세션을 아직 모를 때(서버 배포보다 앱이 먼저 나감) 서버는 저장 전에 거절하므로, 서버를 배포한 뒤 다시 보내도 서버의 거절을 무시하는 것이 아니다.
 * 교사가 전송을 누를 때만 다시 보낸다(자동 전송은 거절 기록을 보내지 않음). 서버가 여전히 모르면 같은 사유로 다시 거절되고 저장되지 않는다.
 */
export function rejectedClassSessionNotAllowed(rec: StoredRecord): boolean {
  return rec.envelope.uploadStatus === 'rejected' && rec.envelope.lastErrorCode === 'SESSION_NOT_ALLOWED' && isClassSession(rec.payload.sessionCode)
}

/**
 * 이전 판(0.4.9-demo까지)이 안전 위반 이름을 붙임표로 저장해 거절된 기록인가(2026-12-26 3자 검토 가-1).
 * 서버는 이름 규칙에 어긋난 기록을 저장 전에 거절하므로 서버에 남은 것이 없고, 보낼 때 이름을 맞추므로 같은 거절이 되풀이되지 않는다.
 * 저장된 이름이 실제로 계약에 어긋나고, 보낼 모양에서는 모두 맞는 기록만 해당한다. 다른 까닭으로 거절된 기록은 걸리지 않는다.
 * 교사가 전송을 누를 때만 다시 보낸다(자동 재전송 아님). 이름 말고 다른 잘못도 있으면 같은 사유로 다시 거절되고 저장되지 않는다.
 */
export function rejectedOnlyByViolationKeys(rec: StoredRecord): boolean {
  if (rec.envelope.uploadStatus !== 'rejected' || rec.envelope.lastErrorCode !== 'INVALID_PAYLOAD') return false
  const keysOk = (p: RecordPayload) => Object.keys(p.safetyViolationTypes ?? {}).every(isContractKey)
  if (keysOk(rec.payload)) return false
  const wire = wirePayload(rec.payload)
  if (!keysOk(wire)) return false
  try { canonicalize(wire); return true } catch { return false }
}

const tooLarge = (canonical: string, body: string) => utf8Length(canonical) > CANONICAL_MAX_BYTES || utf8Length(body) > REQUEST_MAX_BYTES

/**
 * 이전 판(0.4.15-demo까지)의 작은 크기 한도에 걸려 거절됐지만 지금 한도에는 들어가는 기록인가(2026-12-26 3자 검토 나-1).
 * 앱은 보내기 전에, 서버는 저장 전에 거절하므로 서버에 남은 것이 없다. 원본을 줄이거나 고치지 않고 그대로 다시 보낸다.
 * 교사가 전송을 누를 때만 다시 보낸다(자동 재전송 아님). 서버가 아직 예전 한도이면 같은 사유로 다시 거절되고 저장되지 않는다.
 */
export function rejectedByOldSizeLimit(rec: StoredRecord): boolean {
  if (rec.envelope.uploadStatus !== 'rejected' || rec.envelope.lastErrorCode !== 'PAYLOAD_TOO_LARGE') return false
  const wire = wirePayload(rec.payload)
  try { return !tooLarge(canonicalize(wire), buildRequestBody(wire)) } catch { return false }
}

/** 교사의 '대기 기록 지금 전송'으로 다시 보낼 수 있는 거절 기록 */
export function resendableRejected(rec: StoredRecord): boolean {
  return rejectedByOldSizeLimit(rec) || rejectedOnlyByUndefinedKeys(rec) || rejectedOnlyByViolationKeys(rec) || rejectedOnlyByUnsupportedSchema(rec) || rejectedClassSessionNotAllowed(rec)
}

export async function submitRecord(rec: StoredRecord, deps: SubmitDeps): Promise<SubmitResult> {
  const env = rec.envelope
  if (env.localSaveStatus !== 'saved') return { outcome: { kind: 'skipped', reason: 'NOT_SAVED_LOCALLY' }, patch: {} }
  if (env.uploadStatus === 'acknowledged') return { outcome: { kind: 'skipped', reason: 'ALREADY_ACKNOWLEDGED' }, patch: {} }
  const now = deps.now()
  const attempts = env.uploadAttemptCount + 1
  const base: Partial<DeliveryEnvelope> = { uploadAttemptCount: attempts }
  const keep = { receiptId: env.receiptId, uploadedAt: env.uploadedAt, payloadHash: env.payloadHash }
  const pendingConfirm = (code: string, retry: boolean): SubmitResult => {
    const nextRetryAt = retry && attempts < (deps.maxAttempts ?? DEFAULT_MAX_ATTEMPTS) ? backoffAt(now, attempts) : null
    return { outcome: { kind: 'confirmationPending', code, nextRetryAt }, patch: { ...base, ...keep, uploadStatus: 'confirmationPending', lastErrorCode: code, nextRetryAt } }
  }

  // 1. 로컬 독립 계산: canonical·hash·크기
  //    서버는 JSON 본문을 받아 해시하므로 본문과 같은 모양(wirePayload: undefined 칸을 빼고 위반 이름을 맞춤)으로 계산한다. 저장된 원본은 고치지 않는다.
  const wire = wirePayload(rec.payload)
  let canonical: string
  try { canonical = canonicalize(wire) } catch {
    const code = 'INVALID_PAYLOAD'
    return { outcome: { kind: 'rejected', code }, patch: { ...base, ...keep, uploadStatus: 'rejected', lastErrorCode: code, nextRetryAt: null } }
  }
  const body = buildRequestBody(wire)
  if (tooLarge(canonical, body)) {
    return { outcome: { kind: 'rejected', code: 'PAYLOAD_TOO_LARGE' }, patch: { ...base, ...keep, uploadStatus: 'rejected', lastErrorCode: 'PAYLOAD_TOO_LARGE', nextRetryAt: null } }
  }
  const localHash = await sha256Hex(canonical)

  // 2. 전송
  //    응답이 마감 안에 안 오면 TIMEOUT — 서버가 받았을 수 있으므로 confirmationPending(같은 recordId로 재확인)
  let res: Response
  let text = ''
  const d = deadline(deps.timeoutMs ?? SUBMIT_TIMEOUT_MS)
  try {
    try {
      res = await d.run(deps.fetch(deps.endpointUrl, { method: 'POST', mode: 'cors', credentials: 'omit', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body, signal: d.signal }))
    } catch {
      return pendingConfirm(d.expired() ? 'TIMEOUT' : 'NETWORK_ERROR', true)
    }
    if (res.type === 'opaque' || res.type === 'opaqueredirect' || res.status === 0) return pendingConfirm('OPAQUE_RESPONSE', true)
    try { text = await d.run(res.text()) } catch { return pendingConfirm(d.expired() ? 'TIMEOUT' : 'UNREADABLE_ACK', true) }
  } finally {
    d.clear()
  }

  // 3. ack 검증
  const ack = parseAck(text)
  if (ack.kind === 'unreadable') return pendingConfirm(ack.code, true)
  if (ack.kind === 'failure') {
    const code = ack.code
    if (ack.recordId && ack.recordId !== rec.recordId) return pendingConfirm('RECORD_ID_MISMATCH', true)
    if (code === 'RECORD_ID_CONFLICT') return { outcome: { kind: 'conflict', code }, patch: { ...base, ...keep, uploadStatus: 'conflict', lastErrorCode: code, nextRetryAt: null } }
    if (REJECT_CODES.has(code)) return { outcome: { kind: 'rejected', code }, patch: { ...base, ...keep, uploadStatus: 'rejected', lastErrorCode: code, nextRetryAt: null } }
    if (PENDING_CODES.has(code) && ack.retryable) {
      const nextRetryAt = attempts < (deps.maxAttempts ?? DEFAULT_MAX_ATTEMPTS) ? backoffAt(now, attempts) : null
      return { outcome: { kind: 'pending', code, nextRetryAt: nextRetryAt ?? '' }, patch: { ...base, ...keep, uploadStatus: 'pending', lastErrorCode: code, nextRetryAt } }
    }
    if (code === 'CANONICAL_STORE_INVALID') return pendingConfirm(code, false)
    // UPSTREAM_UNAVAILABLE 등 접수 불명: 같은 원본으로 확인 재시도
    return pendingConfirm(code, ack.retryable)
  }
  if (ack.recordId !== rec.recordId) return pendingConfirm('RECORD_ID_MISMATCH', true)
  if (ack.payloadHash !== localHash) return pendingConfirm('HASH_MISMATCH', true)
  if (env.receiptId && env.receiptId !== ack.receiptId) return pendingConfirm('RECEIPT_MISMATCH', false)
  if (env.uploadedAt && Date.parse(env.uploadedAt) !== Date.parse(ack.acceptedAt)) return pendingConfirm('ACCEPTED_AT_MISMATCH', false)
  return {
    outcome: { kind: 'acknowledged', receiptId: ack.receiptId, acceptedAt: ack.acceptedAt, payloadHash: ack.payloadHash, duplicate: ack.duplicate },
    patch: { ...base, uploadStatus: 'acknowledged', receiptId: ack.receiptId, uploadedAt: ack.acceptedAt, payloadHash: ack.payloadHash, lastErrorCode: null, nextRetryAt: null },
  }
}
