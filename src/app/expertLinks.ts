// 전문가 검토용 수업 주소 두 개(MOON 결정 2026-12-09, 설계 docs/superpowers/specs/2026-12-09-expert-review-session-design.md).
// 체험 순서: ① 안내 있음 · 제동력(1~2차시 연습) → ② 안내 없음 · 최소회전반경(5차시 정리). 학생용 수업 주소(app/classLink.ts)와 같은 형식이다.
// 사례는 두 과제 모두 사례 1, 차량 진입 방향은 없음(교사 설정의 기본값과 같음).
import brake1 from '../data/tasks/task.braking-force.case-lv1.json'
import turn1 from '../data/tasks/task.min-turning-radius.case-lv1.json'
import { classLinkUrl } from './classLink'
import { EXPERT_SESSION_CODE } from './sessions'
import type { TeacherPreset } from './teacherPreset'

export const EXPERT_LINKS: ReadonlyArray<{ title: string; preset: TeacherPreset }> = [
  { title: '① 안내 있음 · 제동력', preset: { sessionCode: EXPERT_SESSION_CODE, caseId: brake1.measurement.caseId, usagePhase: 'preview', difficultyMode: 'guided', vehicleEntryDirection: null } },
  { title: '② 안내 없음 · 최소회전반경', preset: { sessionCode: EXPERT_SESSION_CODE, caseId: turn1.measurement.caseId, usagePhase: 'review', difficultyMode: 'unguided', vehicleEntryDirection: null } },
]

/** 바탕 주소(# 값은 뗌)에 두 설정을 담은 주소. 106바이트를 넘으면 url이 null(QR로 만들 수 없음) */
export function expertLinkUrls(base: string): Array<{ title: string; url: string | null }> {
  return EXPERT_LINKS.map(({ title, preset }) => ({ title, url: classLinkUrl(base, preset) }))
}
