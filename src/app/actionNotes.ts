// 과제 패널에서 조작한 뒤 보이는 안내 문구(3자 검토 2026-12-26 가-2). 순수 함수 — 화면(screens/TaskScreen.tsx)은 부르기만 한다.
// 안내 없음에서는 한 일(과 안전 수칙)만 말하고 다음 단계는 말하지 않는다. 안내 있음 문구는 예전 그대로다.
import { EVENT_LIMIT, type DifficultyMode, type OffSubStep } from '../domain/taskEngine'

const guided = (mode: DifficultyMode) => mode === 'guided'

/** 제동력 계기: 모터를 켠 뒤 페달을 밟기 전 */
export function gaugeWaitText(mode: DifficultyMode): string {
  return guided(mode) ? '측정 대기 — 페달을 밟으세요' : '측정 대기'
}

/** 리프트 주변 확인을 마친 뒤. afterRead: 판독을 끝낸 뒤(다시 올릴 때)인가 */
export function liftConfirmedText(mode: DifficultyMode, afterRead: boolean): string {
  if (!guided(mode)) return '리프트 주변에 사람과 장애물이 없는 것을 확인했어요.'
  return afterRead ? '리프트 주변에 사람과 장애물이 없는 것을 확인했어요. 이제 올릴 수 있어요.' : '리프트 주변에 사람이 없는 것을 확인했어요. 이제 내릴 수 있어요.'
}

/** 시동 OFF 확인을 마친 뒤 */
export function engineConfirmedText(mode: DifficultyMode): string {
  return guided(mode) ? '시동이 꺼진 것을 확인했어요. 점검을 하세요.' : '시동이 꺼진 것을 확인했어요.'
}

const OFF_GUIDED: Record<OffSubStep, string> = {
  motorOff: '롤러 정지. 상승 전에 주변을 다시 확인하세요.',
  liftUp: '리프트가 올라갔어요. 이제 차를 뺄 수 있어요.',
  exitVehicle: '차를 뺐어요. 계산한 값과 판정을 적으세요.',
}
/** motorOff의 뒷말은 다음 단계가 아니라 늘 지키는 안전 수칙이라 남긴다 */
const OFF_UNGUIDED: Record<OffSubStep, string> = {
  motorOff: '롤러가 멈췄어요. 장비를 움직이기 전에는 늘 주변을 확인하세요.',
  liftUp: '리프트가 올라갔어요.',
  exitVehicle: '차를 뺐어요.',
}
/** 정지(off) 단계의 하위 행동을 마친 뒤 */
export function offSubText(mode: DifficultyMode, action: OffSubStep): string {
  return (guided(mode) ? OFF_GUIDED : OFF_UNGUIDED)[action]
}

/** 입력 형식 오류(두 방식 같음). 예시는 어떤 사례의 측정값·계산 정답·판정 기준값도 아니어야 한다(tests/actionNotes.test.ts가 사례 자료와 견준다) */
export function formatErrorText(reasonCode: string | null, isTurning: boolean): string {
  if (reasonCode !== 'FORMAT_INTEGER_REQUIRED') return '숫자로만 적어 주세요(예: 12.3).'
  return isTurning ? '정수로만 적어 주세요(예: 25).' : '정수로만 적어 주세요(예: 123).'
}

/** 기록 한도(사건 200개)에 닿아 조작이 남지 않았을 때(3자 검토 2026-12-26 가-5). 단계·정지 행동·위험 버튼·답·확인·힌트·교관 검사가 모두 이 안내를 쓴다 */
export function eventLimitNote(): { kind: 'guidance'; title: string; text: null; plain: string } {
  return { kind: 'guidance', title: '기록 한도', text: null, plain: `기록이 ${EVENT_LIMIT}개로 가득 차서 이 조작은 남지 않았어요. ‘중단하고 끝내기’를 누르고 선생님께 알려 주세요.` }
}

/** 답을 이 기기에 저장하지 못해 받지 않았을 때(3자 검토 2026-12-26 나-5, 결정 D61). 맞았는지는 말하지 않는다 */
export function answerNotSavedNote(label: string, itemId: string): { kind: 'guidance'; title: string; text: null; plain: string; focusItem: string } {
  return { kind: 'guidance', title: '저장하지 못했어요', text: null, plain: `${label} 답을 아직 받지 않았어요. ‘입력’을 다시 눌러 주세요. 계속 안 되면 새로고침하고, 처음처럼 들어와 ‘이어서 하기’를 누르세요.`, focusItem: itemId }
}
