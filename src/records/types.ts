// 저장·전송 상태 — docs/design/contracts/delivery.schema.json 과 대응. 연구 payload와 분리한다.
export type LocalSaveStatus = 'unpersisted' | 'saved' | 'failed'
export type UploadStatus = 'pending' | 'uploading' | 'confirmationPending' | 'acknowledged' | 'rejected' | 'conflict'

export interface DeliveryEnvelope {
  recordId: string
  localSaveStatus: LocalSaveStatus
  uploadStatus: UploadStatus
  uploadedAt: string | null
  receiptId: string | null
  payloadHash: string | null
  uploadAttemptCount: number
  lastErrorCode: string | null
  nextRetryAt: string | null
}

/** 이미 접수된 기록의 전송 상태를 되돌리려 할 때의 오류 코드(updateEnvelope) */
export const ALREADY_ACKNOWLEDGED = 'ALREADY_ACKNOWLEDGED'
/** 접수된 기록을 다른 전송 상태로 되돌리는 변경인가(3자 검토 나-8). 서버가 접수했다는 사실은 뒤집히지 않는다 */
export function undoesAck(cur: DeliveryEnvelope, patch: Partial<DeliveryEnvelope>): boolean {
  return cur.uploadStatus === 'acknowledged' && patch.uploadStatus !== undefined && patch.uploadStatus !== 'acknowledged'
}
