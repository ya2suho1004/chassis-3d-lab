import { kstDateTime } from '../app/resultLabels'
import { LESSON_SHORT } from '../app/lesson'
import { ENTRY_TEXT, entryKindFor } from '../app/session'
import type { Draft } from '../records/repository'

/** 학번(가상 코드)이 맞은 뒤에만 뜬다(3자 검토 2026-12-26 가-6). 어느 버튼도 초안을 지우지 않는다.
 *  todayLine: 이 기기의 교사 설정이 초안과 다를 때만 오는 '오늘 과제(선생님이 정함) …' 줄(app/todayTask.ts). linkFailed: 앱이 열릴 때 수업 주소를 읽지 못함.
 *  notice: 이어서 하기를 눌렀지만 이어받지 못한 까닭(이미 끝난 수행·저장 실패, 나-4).
 *  어느 버튼을 누르라고 권하지 않고 사실만 보인다(설계 2026-11-14-student-number-and-class-link §7) */
export function ResumeScreen({ draft, todayLine = null, linkFailed = false, notice = null, onResume, onStartFresh, onReenter }: { draft: Draft; todayLine?: string | null; linkFailed?: boolean; notice?: string | null; onResume: () => void; onStartFresh: () => void; onReenter: () => void }) {
  const s = draft.snapshot
  const entryWord = ENTRY_TEXT[entryKindFor(draft.session.sessionCode)].word
  const reenter = `${entryWord} 다시 넣기`
  return (
    <main className="screen start wa">
      <h1>끝내지 않은 수행이 있어요</h1>
      {linkFailed && <p className="error" role="alert">수업 주소를 읽지 못했어요. 선생님께 알려 주세요.</p>}
      {notice && <p className="error" role="alert">{notice}</p>}
      <section className="card">
        <p>{entryWord} <b>{draft.session.anonymousStudentCode}</b> · {s.task.title} · {LESSON_SHORT[draft.session.usagePhase]} · {s.difficultyMode === 'guided' ? '안내 있음' : '안내 없음'}</p>
        {todayLine && <p className="resume-today">{todayLine}</p>}
        <p>완료한 단계 {s.completedSteps.length} / {s.task.steps.length} · 마지막 저장 {kstDateTime(draft.savedAt)}</p>
        <p className="small">하던 수행을 그대로 이어서 해요. 쉬는 동안의 시간은 수행 시간에 넣지 않고, 장비는 하던 상태 그대로예요. 내 수행이 아니면 ‘{reenter}’를 누르세요.</p>
      </section>
      <div className="row">
        <button className="primary" onClick={onResume}>이어서 하기</button>
        <button onClick={onStartFresh}>새 수행 시작 (하던 수행은 그대로 둬요)</button>
        <button onClick={onReenter}>{reenter}</button>
      </div>
    </main>
  )
}
