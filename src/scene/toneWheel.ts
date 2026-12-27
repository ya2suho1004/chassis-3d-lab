// 톤휠 간극 연습 계산(그리기와 무관한 순수 함수). 연습 전용 — 값은 연습용(실측 아님), 기록 없음.
// 틈새 게이지 날을 톤휠 이 끝과 휠 속도 센서 사이에 넣어, 살짝 끌리며 들어가는 날의 두께를 간극으로 읽는다.
export interface ToneCase { /** 이 끝과 센서 사이 간극(mm) */ gap: number; /** 처음 톤휠 각도(rad) */ start: number }
/** 연습 상태: angle = 톤휠 각도(rad), spin = 돌리는 방향, blade = 고른 날 두께(mm), insert = 날이 들어간 정도(0~1) */
export interface ToneState { angle: number; spin: number; blade: number; insert: number }
