// H1(2026-11-08 Codex 회의): 기록의 clientAppVersion에 빌드한 커밋을 넣어, 사용성 평가판·현장 적용판을 기록만으로 구분한다.
// 기록 형식(필드)은 그대로, 값만 정확히. 계약 상한 64자.
import fs from 'node:fs'
import { describe, expect, test } from 'vitest'
import { appVersionString, APP_BASE_VERSION } from '../src/app/buildInfo'
import { APP_VERSION } from '../src/app/session'

describe('앱 판 번호 — 커밋 포함(H1)', () => {
  test('기본 판 + 커밋', () => {
    expect(appVersionString('0.3.0-demo', 'abc1234def56')).toBe('0.3.0-demo+abc1234def56')
  })
  test('커밋을 모르면 조용히 숨기지 않고 unknown으로 드러낸다', () => {
    expect(appVersionString('0.3.0-demo', '')).toBe('0.3.0-demo+unknown')
    expect(appVersionString('0.3.0-demo', undefined)).toBe('0.3.0-demo+unknown')
  })
  test('기록 계약 상한 64자를 넘지 않는다', () => {
    expect(appVersionString('0.3.0-demo', 'x'.repeat(100)).length).toBeLessThanOrEqual(64)
  })
  test('끝 번호가 두 자리여도 커밋과 -dirty가 잘리지 않는다', () => {
    expect(appVersionString('0.4.10-demo', 'abc1234def56-dirty')).toBe('0.4.10-demo+abc1234def56-dirty')
  })
  test('기록에 쓰는 APP_VERSION이 이 형식이다', () => {
    expect(APP_VERSION.startsWith(`${APP_BASE_VERSION}+`)).toBe(true)
    expect(APP_VERSION.length).toBeLessThanOrEqual(64)
  })
  test('빌드 설정이 커밋을 넣는다(Vercel 커밋 변수 먼저, 없으면 git)', () => {
    const cfg = fs.readFileSync('vite.config.ts', 'utf8')
    expect(cfg).toMatch(/__APP_COMMIT__/)
    expect(cfg).toMatch(/VERCEL_GIT_COMMIT_SHA/)
  })
  test('학생을 가리는 차 비침(2026-12-29)부터 기본 판 0.4.29-demo — 0.4.28-demo는 디스크 두께 연습, 0.4.27-demo는 안내 없음 AI 질문 창 문구, 0.4.26-demo는 3자 검토 남은 항목, 0.4.25-demo는 남쪽 진입 카메라, 0.4.24-demo는 남쪽 진입과 길목 고침, 0.4.23-demo는 엔드플레이·톤휠 간극 연습과 움직임 고침, 0.4.22-demo는 게이지 대는 법 고침, 0.4.21-demo는 연습 창 자판 닫기, 0.4.20-demo는 작은 단추 키우기, 0.4.19-demo는 처음 답 지키기, 0.4.18-demo는 학생 화면 문구 고침, 0.4.17-demo는 새로고침 뒤 모터 상태 고침, 0.4.16-demo는 기록 거절 세 경우 고침, 0.4.15-demo는 모델을 받지 못해도 간단한 모양으로 이어 하기, 0.4.14-demo는 화면을 바꿀 때 카메라 상태 풀기, 0.4.13-demo는 장비·공간의 실사풍 표면, 0.4.12-demo는 기록 한도 안내·학번을 다시 넣어야 이어 하기·안내 없음의 주변 확인 버튼·AI 질문의 학번 가림, 0.4.11-demo는 안내 없음의 다음 단계 문구·정답과 같던 입력 예시 빼기와 수업 주소 v=2, 0.4.10-demo는 안전 위반 이름 맞추기, 0.4.9-demo는 전문가 검토 세션, 0.4.8-demo는 교사 성취 표 정렬, 0.4.7-demo는 안내 없음 작업 목록 섞기·번호 숨김, 순서를 가린 화면의 판을 기록에서 가른다(0.4.6-demo는 안내 없음 중단의 내 답 표 가림, 0.4.5-demo는 정리 화면의 AI 정리, 0.4.4-demo는 정리 화면과 수행 뒤 둘러보기, 0.4.3-demo는 장비 설명 글 정리, 0.4.2-demo는 시작 화면 체험 안내, 0.4.1-demo는 도감 창, 0.4.0-demo는 수업 자료 모으기, 0.3.7-demo는 학번 입장과 수업 주소, 0.3.6-demo는 공간 채우기, 0.3.5-demo는 캐릭터와 움직임, 0.3.4-demo는 손맛, 0.3.3-demo는 빛과 재질, 0.3.2-demo는 계산기, 0.3.1-demo는 채점 규칙 가)', () => { expect(APP_BASE_VERSION).toBe('0.4.29-demo') })
})
