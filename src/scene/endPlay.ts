// 수동변속기 입력축 엔드플레이 연습 계산(그리기와 무관한 순수 함수). 연습 전용 — 값은 연습용(실측 아님), 기록 없음.
// 입력축은 축 방향으로 엔드플레이만큼만 움직인다. 축을 들어 올렸다 내리며 게이지 바늘이 오간 폭이 엔드플레이다.
export interface EndPlayCase { /** 엔드플레이(mm) */ play: number; /** 게이지 미리 눌림(mm) */ preload: number }
/** 연습 상태: s = 축이 올라온 양(0 ~ play, mm), push = 미는 방향(+1 들어 올리기, −1 내리기, 0) */
export interface EndPlayState { s: number; push: number }
