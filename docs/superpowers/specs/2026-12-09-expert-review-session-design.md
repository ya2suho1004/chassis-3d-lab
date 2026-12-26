# 전문가 타당화 체험용 세션 `REH-EXPERT` (2026-12-09)

- 근거: 전문가 타당화 설문 문장 "전문가 검토용 수업 주소입니다. 학생용과 화면·AI 교관 설정이 같으며, 체험 기록은 연구 자료에 쓰지 않습니다."가 사실이 되게 한다.
- 결정: MOON 2026-12-09. 변경 기록 `docs/design/docs/20_…` D54. 브랜치 `expert-session`, 앱 판 0.4.9-demo.

## 1. 결정(MOON, 바꾸지 않음)

1. 세션 코드 `REH-EXPERT`, 종류 `rehearsal`, 교사 화면 이름표 `전문가 검토`.
   - 수업 주소·QR은 두 개다. ① 안내 있음 + 제동력, ② 안내 없음 + 최소회전반경.
2. 수행 기록은 체험 기기에만 남는다. 리허설처럼 자동 전송이 없다.
   - 연구 자료가 아니다. `runPurpose=demo`, `researchEligible=false`.
3. 체험 코드는 체험자마다 가상 코드 하나(`D-01`~`D-10`)다. 리허설 가상 코드 형식과 같다.
4. AI 교관은 켜진 채로 둔다. 하루 질문 한도는 학생과 같다(1인 20회, 세션 300회).
5. 모델은 서버 기본값을 그대로 쓴다. 코드는 바꾸지 않았다.
6. 이 세션의 시작 화면에서만 '기록 없이 하기' 단추를 숨긴다. 그 길로 들어가면 AI 교관이 꺼지기 때문이다. 다른 세션은 그대로다.

## 2. 고른 값(지휘 세션 판단)

- 세션의 `usagePhase`·`difficultyMode`는 `null`이다. 두 주소의 차시·도움 방식이 다르므로 세션이 정하지 않고 주소가 정한다. `DEMO-ONLY`와 같은 방식이다.
- 조건 코드는 `REH-EXPERT`다. 리허설(`REH`)과 섞이지 않게 `REH-USAB`처럼 따로 둔다.
- 두 주소 모두 학생용 수업과 같은 짝을 쓰고, 진입 방향은 없음(교사 설정 기본값)으로 둔다.

| 주소 | 과제 사례 | 차시 | 도움 방식 | 주소(운영 주소 기준) |
|---|---|---|---|---|
| ① 안내 있음 · 제동력 | 제동력 사례 1 `case-rear-ok-240-200-600` | 1~2차시 연습(`p`) | 안내 있음(`g`) | `https://chassis-3d-lab.vercel.app/#v=1&s=REH-EXPERT&t=case-rear-ok-240-200-600&p=p&m=g&d=x` |
| ② 안내 없음 · 최소회전반경 | 최소회전반경 사례 1 `case-left-35-30-2.7` | 5차시 정리(`r`) | 안내 없음(`u`) | `https://chassis-3d-lab.vercel.app/#v=1&s=REH-EXPERT&t=case-left-35-30-2.7&p=r&m=u&d=x` |

**보완(2026-12-26)**: 교사 화면이 만드는 두 주소는 이제 `v=2`와 사례 부호를 쓴다(측정값·판정이 주소에 보이지 않게, 0.4.11-demo). ① `#v=2&s=REH-EXPERT&t=b1&p=p&m=g&d=x`, ② `#v=2&s=REH-EXPERT&t=t1&p=r&m=u&d=x`. 위 표의 `v=1` 주소와 이미 인쇄한 QR도 그대로 열린다.

- 5차시 정리는 안내 없음으로 고정된다(`lessonMode`). 그래서 ②는 학생의 5차시 정리와 같은 조건이다.
- 수행 역할은 학생과 같은 규칙을 따른다. ①은 연습(practice), ②는 주수행(primary)이다.

## 3. 바꾼 곳

| 곳 | 내용 |
|---|---|
| `src/data/session/sessions.json` | `REH-EXPERT` 줄을 더했다(REH-USAB 다음). |
| `src/app/sessions.ts` | `EXPERT_SESSION_CODE`, `isExpertSession`, `allowsNoRecord`(REH-EXPERT만 false)를 더했다. |
| `src/app/expertLinks.ts`(새 파일) | 두 주소의 설정 `EXPERT_LINKS`와 `expertLinkUrls(base)`. 기존 `classLinkUrl`을 쓴다. |
| `src/screens/ClassLinkCard.tsx` | QR·주소·복사 단추를 `LinkQr`로 묶었다(기존 카드의 출력은 같음). `ExpertLinksCard`를 더했다. |
| `src/screens/TeacherPanel.tsx` | ① 수업 전에서 오늘 세션으로 REH-EXPERT를 고르면 안내 한 줄과 `ExpertLinksCard`(주소·QR 2개)를 보인다. |
| `src/screens/StartScreen.tsx` | `allowsNoRecord(sessionCode)`가 false이면 '기록 없이 하기' 칸을 그리지 않는다. |
| 스냅샷(`demo-snapshots.json`·`snapshot-ledger.json`·`archive/apps-script/DemoSnapshots.gs`·`supabase/functions/_shared/receiverCore.generated.js`) | 생성기를 `SNAPSHOT_DATE=2026-12-09`로 다시 돌렸다. 원장은 덧붙이기만 했다. 기존 156개는 그대로이고 새 72개가 붙었다(사례 4 × 모드 2 × 차시 3 × 진입 3). 원장 228개, 서버 229개(fixture 포함)다. 허용 코드 형식은 리허설과 같은 `^D-[0-9]{2}$`다. |
| `supabase/migrations/20261209120000_expert_session.sql`(새 파일) | `sessions` 표에 넣는 값: `('REH-EXPERT', 'REH-EXPERT', 'lesson1-2', true, 20, 300, true)`. 이미 있으면 건드리지 않는다. 아직 적용하지 않았다. |
| `src/app/buildInfo.ts` | 0.4.9-demo |
| `src/screens/ClassLinkCard.tsx`의 `TeacherLinkCards`(2026-12-10 검토 반영) | 고르는 중인 오늘 세션이 REH-EXPERT인 동안은 저장된 설정의 주소 카드를 숨기고 전문가 주소 두 개만 보인다(QR이 3개 섞이지 않게). 과제 칸은 이 기기에서 해 볼 때만 쓴다고 안내한다. |
| `src/main.tsx`, `src/app/classLink.ts`의 `isClassLinkHref`(2026-12-10 검토 반영) | 같은 탭 주소창에 다른 수업 주소를 넣어 # 값만 바뀌면, 그 값이 수업 주소 형식(`v=`로 시작)일 때만 페이지를 다시 읽어 수업 설정을 다시 적용한다. 모든 세션의 수업 주소에 해당한다. |

바꾸지 않은 것은 아래와 같다.
- 채점, 기록 형식, `researchEligible` 규칙, 피드백 규칙.
- 연구 세션(EXP-*·USAB)의 잠금.
- 서버 함수 코드(chat·submit 본문). 생성된 허용 목록 파일만 다시 만들었다.

## 4. 확인한 동작

- **AI 교관**
  - 앱은 세션 종류로 AI 교관을 가리지 않는다. '기록 없이 하기'가 아니면 질문 단추와 교관 대화를 보인다(`LabScreen`의 `aiAvailable={!noRecord}`).
  - 서버 chat 함수는 `sessions` 표의 행만 본다. 행이 있고, 활성이고, 챗봇이 켜져 있으면 답한다. 한도는 학생·세션 하루 질문 수로 센다.
  - 그래서 이관을 적용하면 REH-EXPERT의 AI 교관이 켜진다. 정리 화면의 AI 정리도 같은 행을 쓴다.
  - 안내 있음·없음 지시문은 요청의 `difficultyMode`를 따른다. 학생과 같다.
- **자동 전송**
  - 자동 전송은 수업용(class) 세션 기록만 보낸다(`isClassSession`). REH-EXPERT 기록은 기기에 남는다.
  - 교사 화면 '대기 기록 전송'을 누르면 수신점이 D-xx 기록을 받는다. 단, submit 함수를 배포한 뒤에만 그렇다.
- **교사 화면**
  - 성취 표는 수업용 세션만 고를 수 있다. REH-EXPERT는 나오지 않는다.
  - 대화 점검(② 수업 중 '대화 보기')과 대화 기록 CSV는 세션별로 읽는다. 그래서 REH-EXPERT 대화만 따로 볼 수 있다.
- **입장 코드**
  - 리허설과 같은 `D-두 자리`를 쓴다. `D-01`~`D-10`은 모두 들어가고, 학번(예: 2211)은 들어가지 않는다.
  - 10명 범위로 줄이지는 않았다(`D-11`~`D-99`도 형식상 들어감). 체험자에게 나눠 주는 코드로 범위를 지킨다.

## 5. 서버 반영 순서(MOON 허락 뒤, 이 작업에서는 실행하지 않음)

1. **이관 적용**(`supabase db push` 또는 SQL 편집기)
   - 대상: `20261209120000_expert_session.sql`.
   - 적용해야 REH-EXPERT의 AI 교관이 응답한다. 적용 전에는 `CHAT_DISABLED`다.
   - 확인: 교사 화면 ② 수업 중에 REH-EXPERT가 'AI 켜짐 · 1인 하루 20'으로 보인다.
2. **(선택) submit 함수 배포**(`supabase functions deploy submit`)
   - 바뀐 것은 허용 목록뿐이다.
   - 체험 기록을 서버로 보내지 않기로 했으므로 설문 문장에는 필요 없다.
   - 다만 배포하지 않은 채 교사 전송을 누르면 `SESSION_NOT_ALLOWED`로 거절된다.
3. chat 함수는 배포할 필요가 없다. 코드가 바뀌지 않았다.
4. **앱 재배포**(Vercel)
   - 0.4.9-demo가 올라가야 교사 화면에 두 주소가 나오고, 학생 기기가 REH-EXPERT 주소를 읽는다.
   - 옛 판은 이 세션을 모르므로 주소를 읽지 못한다고 안내한다.
5. 재배포 뒤 확인(실제 서버, MOON 허락 뒤)
   - 두 주소로 들어가 `D-01`로 입장한다.
   - '기록 없이 하기'가 없는지, AI 교관이 답하는지, 안내 없음에서 다음 단계를 말하지 않는지 본다.
   - 확인 질문은 REH-EXPERT 대화 기록에 남는다.
