// 교사 화면 ① 수업 전 — 학생용 수업 주소·복사 버튼·QR(설계 docs/superpowers/specs/2026-11-14-student-number-and-class-link-design.md §3-4).
// 저장한 설정(이 기기)으로 만든다. QR은 기기 안에서 그리고 외부 서비스로 보내지 않는다.
// 전문가 검토 세션(REH-EXPERT)을 고르면 고정된 주소 두 개를 따로 보인다(설계 2026-12-09-expert-review-session).
import { useState } from 'react'
import { CLASS_LINK_MAX, classLinkUrl } from '../app/classLink'
import { expertLinkUrls } from '../app/expertLinks'
import { isExpertSession } from '../app/sessions'
import type { TeacherPreset } from '../app/teacherPreset'
import { qrMatrix, qrPath } from '../teacher/qr'

/** 주소 하나의 QR·주소 글·복사 버튼 */
function LinkQr({ url, qrLabel }: { url: string; qrLabel: string }) {
  const [note, setNote] = useState<string | null>(null)
  const m = qrMatrix(url)
  const n = m.length + 8
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setNote('주소를 복사했습니다.')
    } catch {
      setNote('복사하지 못했습니다. 위 주소를 길게 눌러 직접 복사하세요.')
    }
  }
  return (
    <>
      <svg className="class-link-qr" viewBox={`0 0 ${n} ${n}`} role="img" aria-label={qrLabel} shapeRendering="crispEdges">
        <rect width={n} height={n} fill="#fff" />
        <path d={qrPath(m)} fill="#000" />
      </svg>
      <p className="class-link-url"><code>{url}</code></p>
      <div className="row"><button onClick={() => void copy()}>주소 복사</button></div>
      {note && <p className="small" role="status">{note}</p>}
    </>
  )
}

export function ClassLinkCard({ preset, base }: { preset: TeacherPreset | null; base: string }) {
  if (!preset) return <p className="small">설정을 저장하면 학생 기기에 보낼 수업 주소와 QR이 여기에 나옵니다.</p>
  const url = classLinkUrl(base, preset)
  if (!url) return <p className="error">이 화면의 주소가 길어 수업 주소가 {CLASS_LINK_MAX}자를 넘습니다. QR을 만들 수 없습니다.</p>
  return (
    <section className="class-link" aria-label="학생용 수업 주소">
      <h3>학생용 수업 주소</h3>
      <p className="small">학생 기기에서 이 QR을 찍거나 주소를 열면 저장한 설정이 그 기기에 들어갑니다. 설정을 바꾸면 주소도 바뀌니 다시 보내세요.</p>
      <LinkQr url={url} qrLabel="수업 주소 QR" />
      <p className="small">주소에는 세션·과제·차시·도움 방식·진입 방향만 있고 학번·이름은 없습니다. 주소 값은 손으로 바꿀 수 있어 보안 장치가 아닙니다.</p>
    </section>
  )
}

/** 전문가 검토용 주소 두 개(체험 순서대로). 이 기기 설정과 관계없이 늘 같은 주소다 */
export function ExpertLinksCard({ base }: { base: string }) {
  return (
    <section className="class-link" aria-label="전문가 검토용 수업 주소">
      <h3>전문가 검토용 수업 주소 (2개)</h3>
      <p className="small">체험 순서대로 ①을 마친 뒤 ②를 엽니다. 체험자마다 가상 코드 하나(D-01~D-10)를 정해 주고, 두 주소에 같은 코드로 들어가게 하세요. 학생용과 화면·AI 교관 설정이 같습니다. 이 세션에서는 ‘기록 없이 하기’가 보이지 않습니다(그 길은 AI 교관이 꺼짐).</p>
      {expertLinkUrls(base).map(({ title, url }) => (
        <div key={title}>
          <h4>{title}</h4>
          {url ? <LinkQr url={url} qrLabel={`${title} QR`} /> : <p className="error">이 화면의 주소가 길어 수업 주소가 {CLASS_LINK_MAX}자를 넘습니다. QR을 만들 수 없습니다.</p>}
        </div>
      ))}
      <p className="small">체험 기록은 체험한 기기에만 남고 자동으로 보내지 않습니다. 연구 자료에 쓰지 않습니다(researchEligible=false). AI 교관에게 한 질문은 서버 대화 기록에 REH-EXPERT 세션·가상 코드로 남고, ② 수업 중의 대화 보기에서 이 세션만 따로 볼 수 있습니다.</p>
    </section>
  )
}

/** 교사 화면 ① 수업 전의 주소 자리. 고르는 중인 오늘 세션이 전문가 검토면 전문가 주소 두 개만(저장된 설정의 주소는 숨겨 QR이 섞이지 않게), 그 밖은 저장된 설정의 주소 */
export function TeacherLinkCards({ sessionCode, preset, base }: { sessionCode: string; preset: TeacherPreset | null; base: string }) {
  return isExpertSession(sessionCode) ? <ExpertLinksCard base={base} /> : <ClassLinkCard preset={preset} base={base} />
}
