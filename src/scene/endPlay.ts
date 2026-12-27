// 수동변속기 입력축 엔드플레이 연습 계산(그리기와 무관한 순수 함수). 연습 전용 — 값은 연습용(실측 아님), 기록 없음.
// 입력축은 축 방향으로 엔드플레이만큼만 움직인다. 축을 들어 올렸다 내리며 게이지 바늘이 오간 폭이 엔드플레이다.

export interface EndPlayCase { /** 엔드플레이(mm) */ play: number; /** 게이지 미리 눌림(mm) */ preload: number }
/** 연습 상태: s = 축이 올라온 양(0 ~ play, mm), push = 미는 방향(+1 들어 올리기, −1 내리기, 0) */
export interface EndPlayState { s: number; push: number }

/** 축을 올리고 내리는 빠르기(mm/s) — 바늘이 오가는 것이 보이게 천천히(백래시 연습과 같다) */
export const LIFT_SPEED = 0.25

/** 연습용 변속기 하나(엔드플레이 0.10~0.32 mm 중 하나, 0.01 단위 — 작아서 불량·양호·커서 불량이 다 나온다). 실측값 아님 */
export function randomEndPlayCase(rand: () => number = Math.random): EndPlayCase {
  return { play: (10 + Math.floor(rand() * 23)) / 100, preload: 1 }
}

/** 처음 상태: 축이 제 무게로 내려가 있다 */
export function initialEndPlayState(): EndPlayState { return { s: 0, push: 0 } }

/** dt초 동안 민다. 위·아래 끝에서 멈추고, 손을 떼면 그 자리에 있다 */
export function stepEndPlay(st: EndPlayState, c: EndPlayCase, dt: number): void {
  if (!st.push) return
  st.s = Math.min(c.play, Math.max(0, st.s + st.push * LIFT_SPEED * dt))
}

/** 게이지 측정축이 들어간 양(mm): 축이 내려가 있을 때 미리 눌림만큼, 올라오면 그만큼 더 */
export function endPlayTravel(st: EndPlayState, c: EndPlayCase): number { return c.preload + st.s }

/** 학생이 적은 엔드플레이가 맞는지(±0.01 mm = 눈금 한 칸까지, 다른 게이지 연습과 같다) */
export function checkEndPlay(answer: number, c: EndPlayCase): boolean {
  return Number.isFinite(answer) && Math.abs(answer - c.play) <= 0.01 + 1e-9
}
