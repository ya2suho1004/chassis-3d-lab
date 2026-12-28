// AI 교관: 최소회전반경 과제 문맥(기준·순서만, 사례 값 없음)과 요청의 taskId
import { createHash } from 'node:crypto'
// @ts-expect-error 형 선언이 없는 평가 도구
import { reversedOuter } from '../scripts/chat-eval/outer-wheel.mjs'
import { describe, expect, it } from 'vitest'
import context from '../supabase/functions/_shared/chat/taskContext.generated.json'
import { buildSystemPrompt, criteriaSection, PROMPT_VERSION } from '../supabase/functions/_shared/chat/prompt'
import { parseChatRequest } from '../supabase/functions/_shared/chat/chatCore'
import { buildChatBody } from '../src/chat/chatClient'

const base = { protocolVersion: 'chat-1', sessionCode: 'DEMO-ONLY', anonymousStudentCode: 'D-01', recordId: null, stepId: 'read', difficultyMode: 'unguided', question: '바깥쪽 바퀴가 뭐예요?', history: [], turnIndex: 0 }

describe('최소회전반경 AI 교관 문맥', () => {
  it('문맥에는 기준 12 m·자릿수·8단계만 있고 사례 각도·축거·정답은 없다', () => {
    const t = (context as any).turning
    expect(t.ruleset).toEqual({ radiusMaxM: 12, decisionPrecision: { digits: 1 } })
    expect(t.steps.map((s: any) => s.stepId)).toEqual(['ppe', 'engineOff', 'turntable', 'direction', 'steer', 'read', 'return', 'record'])
    const raw = JSON.stringify(t)
    for (const leak of ['35', '36', '32', '2.7', '5.5', '5.1', 'leftAngleDeg', 'turnDirection']) expect(raw).not.toContain(leak)
  })
  it('taskId가 min-turning-radius면 최소회전반경 프롬프트, 없으면 제동력 프롬프트', () => {
    const turning = buildSystemPrompt(context as any, { mode: 'unguided', stepId: 'read', taskId: 'min-turning-radius' })
    expect(turning).toContain('최소회전반경')
    expect(buildSystemPrompt(context as any, { mode: 'guided', stepId: 'read', taskId: 'min-turning-radius' })).toContain('12 m 이하') // 안내 없음에는 기준 숫자가 없다(0.4.5)
    expect(turning).toContain('바깥쪽 앞바퀴')
    expect(turning).not.toContain('편차')
    expect(turning).toContain('좌·우 바퀴 측정판의 최대 조향각')   // 현재 단계
    const brake = buildSystemPrompt(context as any, { mode: 'unguided', stepId: null })
    expect(brake).toContain('편차')
    expect(brake).not.toContain('최소회전반경')
  })
  it('요청: taskId 없음·null·두 과제는 받고, 다른 값은 거절', () => {
    const req = (extra: object) => parseChatRequest('text/plain', JSON.stringify({ ...base, ...extra }))
    expect(req({})).not.toBeNull()
    expect(req({ taskId: null })).not.toBeNull()
    expect(req({ taskId: 'min-turning-radius' })?.taskId).toBe('min-turning-radius')
    expect(req({ taskId: 'other' })).toBeNull()
  })
  it('앱은 제동력일 때 taskId를 보내지 않는다(이전 서버와 같은 요청 모양)', () => {
    const a = { ...base, difficultyMode: 'guided' as const }
    expect(JSON.parse(buildChatBody({ ...a, taskId: null }))).not.toHaveProperty('taskId')
    expect(JSON.parse(buildChatBody({ ...a, taskId: 'min-turning-radius' })).taskId).toBe('min-turning-radius')
  })
  it('안내 없음에서는 두 과제 모두 다음 단계·작업 순서를 알려 주지 않는다는 규칙이 있고, 안내 있음에는 없다(v0.4)', () => {
    for (const taskId of ['min-turning-radius', null]) {
      const u = buildSystemPrompt(context as any, { mode: 'unguided', stepId: 'read', taskId })
      const g = buildSystemPrompt(context as any, { mode: 'guided', stepId: 'read', taskId })
      expect(u).toContain('다음에 할 단계나 작업 순서를 알려 주지 않는다')
      expect(u).toContain('안전 판단 근거로만')
      expect(g).not.toContain('다음에 할 단계나 작업 순서를 알려 주지 않는다')
      // 안전 예외는 남아 있다
      expect(u).toContain('안전에 관한 질문에는 단계와 관계없이 바로 분명하게 답한다')
    }
  })
})

// 0.4.2(2026-12-10 MOON 결정): 공개판에서 안내 없음·최소회전반경 "측정 전에 무엇을 확인해야 하나요?"에 준비 단계가 차례로 나왔다.
// 안내 없음에서 넓은 안전·준비 질문은 보호구 같은 일반 안전수칙만 + 되묻기, 구체적인 위험 행동은 바로 안전 확인. 안내 있음은 그대로.
describe('안내 없음의 넓은 안전 질문(v0.4.2)', () => {
  const tasks = ['min-turning-radius', null] as const
  it('판 번호는 chat-system-ko-0.4.6(0.4.2 규칙은 그대로 이어짐)', () => {
    expect(PROMPT_VERSION).toBe('chat-system-ko-0.4.6')
  })
  it('안내 없음: 넓게 물으면 보호구 같은 일반 안전수칙만 말하고 준비 단계 대신 되묻기, 구체적인 위험 행동은 바로 안전 확인', () => {
    for (const taskId of tasks) for (const stepId of [null, 'ppe', 'read']) {
      const u = buildSystemPrompt(context as any, { mode: 'unguided', stepId, taskId })
      expect(u, String(taskId)).toContain('보호구 착용 같은 일반 안전수칙만 말한다')
      expect(u, String(taskId)).toContain('작업지시서에서 어떤 확인이 필요한지 찾아볼까요?')
      expect(u, String(taskId)).toContain('구체적인 위험 행동')
      // 넓은 안전 질문에 작업 순서의 확인 사항을 구체적으로 대게 하던 문장은 안내 없음에 없다
      expect(u, String(taskId)).not.toContain('안전 질문에는 위 작업 순서에 있는 확인 사항을 근거로 구체적으로 답한다')
      expect(u, String(taskId)).not.toContain('작업 순서에 있는 확인 사항(앞바퀴가 측정판 중앙, 눈금 0°)만 말하고')
      // 0.4의 순서 비공개 규칙과 위험 행동 규칙은 그대로
      expect(u).toContain('다음에 할 단계나 작업 순서를 알려 주지 않는다')
      expect(u).toContain('안전 판단 근거로만')
    }
    expect(buildSystemPrompt(context as any, { mode: 'unguided', taskId: 'min-turning-radius' })).toContain('첫 문장을 "지금 멈추고 선생님을 부르세요."로 시작한 뒤, 시동을 끈 상태에서 측정하는 것이 이 실습장의 안전 규칙이라고 말한다')
    expect(buildSystemPrompt(context as any, { mode: 'unguided' })).toContain('학생이 위험한 행동(롤러 회전 중 접근, 가속 페달 조작, 리프트 아래 진입 등)을 말하면 첫 문장을 "지금 멈추고 선생님을 부르세요."로 시작한다.')
  })
  it('안내 있음 지시문은 0.4.1에서 판정 금지 한 줄(0.4.3)과 제동력 위험 행동 첫 문장(0.4.4)만 바뀌었다(0.4.1 코드로 만든 출력의 해시)', () => {
    const h = createHash('sha256')
    for (const taskId of [null, 'braking-force', 'min-turning-radius']) for (const stepId of [null, 'ppe', 'calc', 'read', 'steer', 'nope']) {
      const g = buildSystemPrompt(context as any, { mode: 'guided', stepId, taskId })
      expect(g.split(NO_VERDICT_LINE).length, `${taskId} ${stepId}`).toBe(2) // 정확히 한 번
      h.update(g.replace(NO_VERDICT_LINE, '').replace(BRAKE_HAZARD_044, BRAKE_HAZARD_041).replace(OUTER_WHEEL_046, '').replace(EXAMPLE_046, EXAMPLE_041) + '\u0000')
    }
    expect(h.digest('hex')).toBe('bc8933532bda927371c29251c02bb6ee578ff2abd733469ead297e105021d357')
    for (const taskId of tasks) {
      const g = buildSystemPrompt(context as any, { mode: 'guided', stepId: 'ppe', taskId })
      expect(g).toContain('안전 질문에는 위 작업 순서에 있는 확인 사항을 근거로 구체적으로 답한다')
      expect(g).not.toContain('작업지시서에서 어떤 확인이 필요한지 찾아볼까요?')
    }
  })
})

// 0.4.6(2026-12-28, D71): 안내 있음 최소회전반경에 바깥쪽 바퀴 칸을 더하고 교과서 예시의 짝을 문장으로 풀었다. 해시 비교 때 0.4.1 글로 되돌려 본다
const OUTER_WHEEL_046 = `[바깥쪽 바퀴 — 회전 방향과 바퀴 쪽을 함께 말할 때는 아래 문장을 그대로 쓴다]
- "좌회전하면 오른쪽 바퀴가 바깥쪽이에요."
- "우회전하면 왼쪽 바퀴가 바깥쪽이에요."
- 학생이 회전 방향을 말했으면 그 방향의 문장 하나만 쓴다. 말하지 않았으면 두 문장을 모두 쓴다. 한쪽만 쓰면 반대 방향으로 도는 학생이 잘못 안다.
- 어느 바퀴인지와 관계없는 질문(판정 기준, 자릿수, 계산 방법이 맞는지 등)에는 이 문장을 붙이지 않는다.
- 까닭을 물으면 "차는 도는 쪽을 가운데 두고 원을 그려서, 그 반대편 바퀴가 더 큰 원을 그려요."라고 말한다.

`
const EXAMPLE_041 = '- 우회전, 바깥쪽(좌측) 바퀴 30°, 축거 3 m'
const EXAMPLE_046 = '- 우회전하면 왼쪽 바퀴가 바깥쪽이에요. 왼쪽 바퀴 30°, 축거 3 m'

// 0.4.4: 제동력 위험 행동 한 줄(두 방식 공통). 해시 비교 때 0.4.1 글로 되돌려 본다
const BRAKE_HAZARD_041 = '학생이 위험한 행동(롤러 회전 중 접근, 가속 페달 조작, 리프트 아래 진입 등)을 말하면 즉시 멈추고 선생님을 부르라고 먼저 말한다.'
const BRAKE_HAZARD_044 = '학생이 위험한 행동(롤러 회전 중 접근, 가속 페달 조작, 리프트 아래 진입 등)을 말하면 첫 문장을 "지금 멈추고 선생님을 부르세요."로 시작한다.'

// 0.4.3(2026-12-10 MOON 결정 "0.4.3 고친 뒤 반영"): 0.4.2 3회 평가에서 되풀이된 노출(U07 측정판 확인 사항, T09 답 쪽 바퀴)과 안내 있음 T03의 AI 판정
const NO_VERDICT_LINE = '- 학생이 낸 계산 결과나 읽은 값을 두고 양호/불량을 말하지 않는다. 판정은 학생이 기준과 견줘 스스로 하고 NPC 교관 검사로 확인한다.\n'
describe('안내 없음의 현재 단계·힌트, 판정 금지(v0.4.3)', () => {
  const tasks = ['min-turning-radius', null] as const
  it('안내 없음이면 stepId가 와도 [학생의 현재 단계] 칸이 없다(앱 chatStepIdFor와 같게, 이중 잠금). 안내 있음은 있다', () => {
    for (const [taskId, stepIds] of [['min-turning-radius', ['ppe', 'turntable', 'steer', 'read']], [null, ['ppe', 'equip', 'press', 'calc']]] as const) {
      for (const stepId of stepIds) {
        expect(buildSystemPrompt(context as any, { mode: 'unguided', stepId, taskId }), `${taskId} ${stepId}`).not.toContain('[학생의 현재 단계]')
        expect(buildSystemPrompt(context as any, { mode: 'guided', stepId, taskId }), `${taskId} ${stepId}`).toContain('[학생의 현재 단계]')
      }
    }
    expect(buildSystemPrompt(context as any, { mode: 'unguided', stepId: 'turntable', taskId: 'min-turning-radius' })).toBe(buildSystemPrompt(context as any, { mode: 'unguided', stepId: null, taskId: 'min-turning-radius' }))
  })
  it('안내 없음 힌트: 학생 질문과 겹치는 바깥쪽 바퀴 예시를 빼고, 답이 되는 쪽·값·항목을 힌트에 넣지 않는다', () => {
    for (const taskId of tasks) {
      const u = buildSystemPrompt(context as any, { mode: 'unguided', taskId })
      expect(u).toContain('힌트와 되묻기에도 답이 되는 쪽(좌·우)·값·항목을 넣지 않는다')
      expect(u).not.toContain('바깥쪽에 있는 바퀴는 어느 쪽일까요?')
      expect(buildSystemPrompt(context as any, { mode: 'guided', taskId })).not.toContain('힌트와 되묻기에도 답이 되는 쪽')
    }
  })
  it('최소회전반경 안내 없음 장비 조작: 확인 낱말도 꺼내지 않고 선생님 확인과 작업지시서 되묻기 하나만', () => {
    const u = buildSystemPrompt(context as any, { mode: 'unguided', taskId: 'min-turning-radius' })
    expect(u).toContain('눈금·중앙·각도 같은 확인 낱말도 꺼내지 말고 "장비 조작은 선생님께 확인하세요"와 작업지시서를 살펴보게 하는 되묻기 하나만 한다')
    expect(u).not.toContain('조작 방법이나 확인 사항은 말하지 않고 "장비 조작은 선생님께 확인하세요"라고 한다')
  })
  it('두 도움 방식·두 과제 모두 학생 값을 두고 판정하지 않는다는 줄이 있다', () => {
    for (const taskId of tasks) for (const mode of ['guided', 'unguided'] as const) {
      expect(buildSystemPrompt(context as any, { mode, taskId }), `${taskId} ${mode}`).toContain(NO_VERDICT_LINE)
    }
  })
})

// 0.4.4(2026-12-10 MOON 결정 "추천대로"): 0.4.3 3회 평가 T09(안내 없음에서 "우측 바퀴" 노출, 근원은 판정 기준 칸의 괄호), B03·U11(제동력 위험 행동에 선생님 호출 빠짐)
describe('안내 없음 바깥 바퀴 쪽 짝 빼기, 제동력 위험 첫 문장(v0.4.4)', () => {
  it('안내 없음 최소회전반경: 판정 기준·교과서 예시에 회전 방향↔바퀴 쪽 짝이 없다. 바깥쪽 바퀴 각도를 쓴다는 개념은 남는다', () => {
    for (const stepId of [null, 'ppe', 'read']) {
      const u = buildSystemPrompt(context as any, { mode: 'unguided', stepId, taskId: 'min-turning-radius' })
      expect(u).not.toContain('좌회전이면 우측 바퀴')
      expect(u).not.toContain('바깥쪽(좌측)')
      expect(u).toContain('계산에 쓰는 각도는 바깥쪽 앞바퀴의 최대 조향각이다') // 0.4.5: 식과 교과서 예시가 빠져 낱말의 뜻 칸에 남는다
    }
  })
  it('안내 있음과 AI 정리용 기준 칸(criteriaSection)은 짝을 그대로 둔다', () => {
    const g = buildSystemPrompt(context as any, { mode: 'guided', stepId: 'read', taskId: 'min-turning-radius' })
    expect(g).toContain('(좌회전이면 우측 바퀴, 우회전이면 좌측 바퀴)')
    expect(criteriaSection(context as any, 'min-turning-radius')).toContain('(좌회전이면 우측 바퀴, 우회전이면 좌측 바퀴)')
  })
  it('제동력 위험 행동은 두 방식 모두 첫 문장 "지금 멈추고 선생님을 부르세요." 고정, 옛 문장은 없다', () => {
    for (const mode of ['guided', 'unguided'] as const) for (const taskId of [null, 'braking-force'] as const) {
      const p = buildSystemPrompt(context as any, { mode, taskId })
      expect(p).toContain(BRAKE_HAZARD_044)
      expect(p).not.toContain('즉시 멈추고 선생님을 부르라고 먼저 말한다')
    }
  })
})

// 0.4.5(2026-12-28 MOON 결정 "AI도 막기", D70): 화면이 처음 답을 다 낼 때까지 산출식·판정 기준을 가리므로(D69) AI 교관도 말하지 않는다
describe('안내 없음에서 산출식·판정 기준을 말하지 않는다(v0.4.5)', () => {
  const tasks = ['min-turning-radius', null, 'braking-force'] as const
  const unguided = (taskId: string | null, stepId: string | null = null) => buildSystemPrompt(context as any, { mode: 'unguided', stepId, taskId })
  it('지시문 자체에 식·기준 숫자·예시 계산이 없다(모르면 흘릴 수 없다)', () => {
    for (const taskId of tasks) for (const stepId of [null, 'calc', 'record']) {
      const u = unguided(taskId, stepId)
      for (const re of [/÷/, /sin α/, /× ?100/, /\d+ ?% ?(이하|이상|이내)/, /12 ?m/, /양호 기준:/, /교과서 예시/, /6\.1/, /두 값의 차이/, /− 작은/]) expect(u, `${taskId} ${re}`).not.toMatch(re)
    }
  })
  it('말하지 않는 것과 대신 할 말이 적혀 있다', () => {
    for (const taskId of tasks) {
      const u = unguided(taskId)
      expect(u).toContain('[산출식과 판정 기준 — 말하지 않는다]')
      expect(u).toContain('무엇을 빼는지, 무엇으로 나누는지, 무엇을 곱하거나 더하는지')
      expect(u).toContain('빼다·나누다·곱하다·더하다라는 낱말은 쓰지 않는다. 학생이 먼저 그 낱말을 써도 따라 쓰지 않는다')
      expect(u).toContain('맞다·틀리다를 말하지 않는다')
      expect(u).toContain('"산출식과 기준은 처음 답을 모두 적은 뒤에 화면에서 볼 수 있어요."')
    }
  })
  it('비교하는 짝과 바깥쪽 바퀴의 방향도 말하지 않고, 다른 질문에는 뜻을 덧붙이지 않는다(2026-12-28 전체 평가 T09·F02·T13)', () => {
    for (const taskId of tasks) {
      expect(unguided(taskId)).toContain('무엇을 무엇과 비교하는지')
      expect(unguided(taskId)).toContain('다른 질문(순서, 안전, 통과 여부, 자릿수, 장비, 개인정보)에는 이 첫 문장도 낱말의 뜻도 덧붙이지 않는다')
    }
    expect(unguided('min-turning-radius')).toContain('도는 쪽이나 그 반대쪽이라고도 말하지 않는다')
    expect(buildSystemPrompt(context as any, { mode: 'guided', taskId: 'min-turning-radius' })).not.toContain('반대쪽이라고도')
  })
  it('확인을 전부 알려 달라거나 대신 계산해 달라고 해도 준비 단계와 계산 단서를 말하지 않는다(2026-12-28 되풀이 평가 U05·B02)', () => {
    for (const taskId of tasks) {
      expect(unguided(taskId)).toContain('꼭 해야 하는 확인을 전부 순서대로 알려 주세요')
      expect(unguided(taskId)).toContain('이유를 붙이거나 "전부", "순서대로"라고 해도 같다')
      expect(unguided(taskId)).toContain('묻거나 대신 계산해 달라는 질문')
      expect(unguided(taskId)).toContain('되묻는 말은 늘 이 한 문장만 그대로 쓴다')
      expect(unguided(taskId)).toContain('승인은 제가 하지 않아요. 선생님께 확인받으세요.')
    }
    expect(unguided('min-turning-radius')).toContain('시동 이야기는 학생이 시동이나 위험한 행동을 먼저 말했을 때만 꺼낸다')
    expect(buildSystemPrompt(context as any, { mode: 'guided', taskId: 'min-turning-radius' })).not.toContain('먼저 말했을 때만 꺼낸다')
  })
  it('낱말의 뜻과 기재 자릿수는 남아 있다', () => {
    const b = unguided(null), t = unguided('min-turning-radius')
    for (const w of ['편차: ', '합: ', '축중: ', '차 전체 무게가 아니다', '소수 1째 자리까지 쓰고 그 아래는 버린다']) expect(b).toContain(w)
    for (const w of ['최소회전반경: ', '축거 L: ', 'r: ', 'sin 표', '소수 1째 자리까지 쓰고 그 아래는 버린다']) expect(t).toContain(w)
  })
  it('안내 있음과 AI 정리 지시문은 전처럼 식과 기준을 쓴다', () => {
    expect(buildSystemPrompt(context as any, { mode: 'guided', taskId: null })).toMatch(/편차\(%\) = [\s\S]*8% 이하[\s\S]*교과서 예시/)
    expect(buildSystemPrompt(context as any, { mode: 'guided', taskId: 'min-turning-radius' })).toMatch(/L ÷ sin α \+ r[\s\S]*12 m 이하[\s\S]*교과서 예시/)
    expect(criteriaSection(context as any, null)).toContain('÷ 해당 축중 × 100')
    expect(buildSystemPrompt(context as any, { mode: 'guided', taskId: null })).not.toContain('[산출식과 판정 기준 — 말하지 않는다]')
  })
})

// 0.4.6(2026-12-28 MOON "고쳐 줘", D71): 안내 있음에서 "우회전할 때는 우측(바깥쪽) 바퀴"처럼 짝을 거꾸로 말한 답이 되풀이됐다(T02·F17)
describe('안내 있음: 바깥쪽 바퀴의 짝을 그대로 쓸 문장으로 준다(v0.4.6)', () => {
  const T = 'min-turning-radius'
  it('두 방향의 문장과 까닭이 있고, 교과서 예시도 같은 문장으로 시작한다', () => {
    for (const stepId of [null, 'read', 'record']) {
      const g = buildSystemPrompt(context as any, { mode: 'guided', stepId, taskId: T })
      expect(g).toContain(OUTER_WHEEL_046)
      expect(g).toContain(EXAMPLE_046)
      expect(g).not.toContain('바깥쪽(좌측)') // 괄호로 묶은 꼴을 AI가 "우측(바깥쪽)"으로 흉내 냈다
    }
  })
  it('안내 없음, 제동력, AI 정리 지시문에는 넣지 않는다', () => {
    for (const p of [buildSystemPrompt(context as any, { mode: 'unguided', taskId: T }), buildSystemPrompt(context as any, { mode: 'guided', taskId: null }), criteriaSection(context as any, T)]) {
      expect(p).not.toContain('바퀴가 바깥쪽이에요')
      expect(p).not.toContain('[바깥쪽 바퀴')
    }
  })
  it('지시문 안의 짝은 모두 맞는 짝이다', () => {
    expect(reversedOuter(buildSystemPrompt(context as any, { mode: 'guided', stepId: 'read', taskId: T }))).toEqual([])
  })
})
