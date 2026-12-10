-- 전문가 타당화 체험 세션(MOON 결정 2026-12-09, 설계 docs/superpowers/specs/2026-12-09-expert-review-session-design.md).
-- 전문가가 가상 코드(D-01~D-10)로 학생용과 같은 화면을 체험한다. 연구 기록이 아니다(runPurpose=demo, researchEligible=false).
-- 체험 순서가 1~2차시 연습(안내 있음) → 5차시 정리(안내 없음)라 흐름은 첫 순서인 lesson1-2로 둔다(REH-USAB와 같은 방식).
-- 학생과 같은 AI 교관 설정으로 체험하므로 챗봇은 켜진 채로 만들고, 질문 한도는 학생과 같게 1인 하루 20·세션 하루 300.
-- 적용은 MOON 허락 뒤. 이미 있으면 건드리지 않는다.
insert into public.sessions (session_code, class_condition_code, lesson_flow, chatbot_enabled, chat_cap_per_student, chat_daily_cap, active)
values
  ('REH-EXPERT', 'REH-EXPERT', 'lesson1-2', true, 20, 300, true)
on conflict (session_code) do nothing;
