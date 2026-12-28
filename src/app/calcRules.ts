// 계산 단계에 보이는 산출식·판정 기준 글. 기록 창(RecordSheet)과 작업 목록·기본 화면(TaskScreen)이 함께 쓴다.
// 안내 없음에서는 처음 답을 모두 저장하기 전에 보이지 않는다(AGENTS.md 연구 규칙, 3자 검토 가-4, MOON 결정 2026-12-28, 결정 D69).
// 답을 적는 데 필요한 자릿수 안내·sin 표·작업지시서 값은 가리지 않는다.
import { answerFeedbackAllowed } from '../domain/feedbackPolicy'
import type { TaskRun } from '../domain/taskEngine'

const ROUND = '소수 첫째 자리까지 적고 둘째 자리는 버려요.'
export const RULES_LATER = '산출식과 기준은 처음 답을 모두 적은 뒤에 볼 수 있어요.'

export interface CalcRules {
  /** 산출식·기준을 보여도 되는가 */
  shown: boolean
  /** 산출식과 자릿수 안내(가릴 때는 자릿수 안내와 언제 볼 수 있는지만) */
  formula: string
  /** 기준 한 줄(기록 창). 가릴 때는 null */
  criteria: string | null
  /** 기록표의 기준 칸. 가릴 때는 모두 — */
  cell: { deviation: string; sum: string; radius: string; verdict: string }
  /** 산출 근거 칸의 예시 */
  noteExample: string
}

export function calcRules(run: TaskRun): CalcRules {
  const { ruleset, taskId } = run.task, turning = taskId === 'min-turning-radius'
  if (!answerFeedbackAllowed(run)) {
    return { shown: false, formula: `${ROUND} ${RULES_LATER}`, criteria: null, cell: { deviation: '—', sum: '—', radius: '—', verdict: '—' }, noteExample: '어떻게 계산했는지 적어요' }
  }
  return {
    shown: true,
    formula: turning
      ? `산출식: R = L ÷ sin α + r (α = 회전할 때 바깥쪽 앞바퀴의 최대 조향각). ${ROUND}`
      : `산출식: 편차 = (큰 값 − 작은 값) ÷ 축중 × 100, 합 = (좌 + 우) ÷ 축중 × 100. ${ROUND}`,
    criteria: turning ? `기준: ${ruleset.radiusMaxM} m 이하이면 양호` : `기준: 편차 ${ruleset.deviationMaxPercent}% 이내 · 합 뒤축 ${ruleset.sumMinRearPercent}% 이상 · 둘 다 기준 안이면 양호`,
    cell: { deviation: `${ruleset.deviationMaxPercent}% 이내`, sum: `뒤축 ${ruleset.sumMinRearPercent}% 이상`, radius: `${ruleset.radiusMaxM} m 이하`, verdict: turning ? '기준 이하이면 양호' : '편차·합 모두 기준 안이면 양호' },
    noteExample: '예: L ÷ sin α + r',
  }
}
