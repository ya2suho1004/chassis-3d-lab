// 교사 화면 — 수업 설정(이 기기 설정과 학생용 수업 주소·QR)과 기록 관리(요약 CSV, 대기 기록 전송)를 한곳에 모은다.
// PIN은 화면 안 입력칸으로 받는다(시연용 0000, 보안 통제 아님). 설정은 이 기기에만 저장되고 전송하지 않는다.
// 학생 기록 내려받기와 기록별 목록은 PIN이 아니라 교사 서버 로그인 뒤에 연다(독립 검토 1번, 설계 03 §7·05 §12).
import { useState } from 'react'
import { loadIntroPrefs, saveIntroPrefs } from '../app/intro'
import { caseKey, ENTRY_LABEL, MODE_LABEL, PHASE_LABEL, savePreset, type TeacherPreset } from '../app/teacherPreset'
import { processOutbox, type OutboxItemResult } from '../delivery/outbox'
import { sendResultLabel } from '../delivery/sendLabel'
import { getSubmitEndpoint, SUBMIT_IS_FAKE } from '../delivery/config'
import type { UsagePhase } from '../domain/record'
import type { ApprovedTask } from '../domain/types'
import { toSummaryCsv } from '../records/csv'
import { deviceRows } from '../records/researchBundle'
import { downloadResearchBundle } from '../teacher/downloadBundle'
import type { Repository } from '../records/repository'
import { DeviceExports, DeviceRecordCheck } from './RecordCheck'
import { TeacherLinkCards } from './ClassLinkCard'
import { ServerAfter, ServerLive, useServerAdmin } from './ServerAdmin'
import { loginValid } from '../teacher/serverAdmin'
import { LESSON_LABEL } from '../app/lesson'
import { DEFAULT_SESSION_CODE, SESSIONS, applySessionRules, isExpertSession, sessionDef } from '../app/sessions'
import { todaySummary } from '../app/todaySummary'
import { DEFAULT_PRACTICE_SPEC, fmtMm, loadPracticeSpec, okThicknessMm, savePracticeSpec, type PracticeSpec } from '../app/practiceSpec'

const TEACHER_PIN = '0000' // 시연용. 화면 숨김·공통 PIN은 보안 통제가 아니다(설계 03 §7).

/** 연습 규정값을 입력 칸 글자로 */
const specText = (s: PracticeSpec) => ({ runout: fmtMm(s.runoutMaxMm), backlash: fmtMm(s.backlashMaxMm), thickness: fmtMm(s.thicknessMinMm), epMin: fmtMm(s.endPlayMinMm), epMax: fmtMm(s.endPlayMaxMm), tgMin: fmtMm(s.toneGapMinMm), tgMax: fmtMm(s.toneGapMaxMm) })

export function TeacherPanel({ repo, tasks, preset, counts, onPresetChange, onCountsChange, onClose, onSent }: {
  repo: Repository
  tasks: ApprovedTask[]
  preset: TeacherPreset | null
  counts: { records: number; outbox: number } | null
  onPresetChange: (p: TeacherPreset | null) => void
  onCountsChange: () => Promise<void>
  onClose: () => void
  /** 교사 전송이 끝난 뒤 — 자동 전송기가 타이머를 다시 건다(교사 전송이 재시도 시각을 바꿨을 수 있음) */
  onSent?: () => void
}) {
  const [pin, setPin] = useState('')
  // 수업 순서 탭(설계 2026-11-03): 수업 전 설정 · 수업 중 AI 점검 · 수업 후 기록. 서버 로그인은 탭을 옮겨도 유지
  const [tab, setTab] = useState<'before' | 'during' | 'after'>('before')
  const server = useServerAdmin()
  const [unlocked, setUnlocked] = useState(false)
  const [form, setForm] = useState<TeacherPreset>(preset ?? { sessionCode: DEFAULT_SESSION_CODE, caseId: caseKey(tasks[0]!), usagePhase: 'preview', difficultyMode: 'guided', vehicleEntryDirection: null })
  const [saveMsg, setSaveMsg] = useState<string | null>(null)
  const [bundleNote, setBundleNote] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [sendLog, setSendLog] = useState<OutboxItemResult[] | null>(null)
  const endpoint = getSubmitEndpoint()
  const [specForm, setSpecForm] = useState(() => specText(loadPracticeSpec()))
  const [specMsg, setSpecMsg] = useState<string | null>(null)
  // 시작 영상(인트로, 설계 2026-11-03) 끄기 — 이 기기 화면 설정
  const [introOff, setIntroOff] = useState(() => loadIntroPrefs().off)
  const toggleIntro = (off: boolean) => { setIntroOff(off); saveIntroPrefs({ ...loadIntroPrefs(), off }) }

  if (!unlocked) {
    return (
      <section className="card teacherpanel">
        <h2>교사 화면</h2>
        <label>PIN (시연용 0000)<input value={pin} onChange={(e) => setPin(e.target.value)} inputMode="numeric" type="password" aria-label="교사 PIN" /></label>
        {pin !== '' && pin.length >= TEACHER_PIN.length && pin !== TEACHER_PIN && <p className="error">PIN이 다릅니다.</p>}
        <div className="row">
          <button className="primary" onClick={() => setUnlocked(pin === TEACHER_PIN)} disabled={pin !== TEACHER_PIN}>열기</button>
          <button className="link" onClick={onClose}>닫기</button>
        </div>
      </section>
    )
  }

  const save = (p: TeacherPreset | null) => {
    const ok = savePreset(p)
    onPresetChange(p)
    setSaveMsg(ok ? (p ? '저장했습니다. 이 기기 시작 화면에 바로 적용됩니다. 학생 기기에는 아래 수업 주소나 QR로 보내세요.' : '설정을 지웠습니다. 이 기기는 기본값으로 들어갑니다.') : '이 기기에 저장하지 못했습니다(브라우저 저장 제한). 이번 화면에서만 적용됩니다.')
  }

  const saveSpec = (reset: boolean) => {
    if (reset) {
      setSpecForm(specText(DEFAULT_PRACTICE_SPEC))
      return setSpecMsg(savePracticeSpec(null) ? '기본값으로 되돌렸습니다.' : '이 기기에 저장하지 못했습니다(브라우저 저장 제한).')
    }
    const [r, b, epMin, epMax, tgMin, tgMax, th] = [specForm.runout, specForm.backlash, specForm.epMin, specForm.epMax, specForm.tgMin, specForm.tgMax, specForm.thickness].map((t) => Number(t.replace(',', '.'))) as [number, number, number, number, number, number, number]
    if (![r, b, epMin, epMax, tgMin, tgMax].every((v) => Number.isFinite(v) && v > 0 && v <= 10)) return setSpecMsg('0보다 크고 10 이하인 mm 값으로 적어 주세요.')
    if (!okThicknessMm(th)) return setSpecMsg('디스크 두께는 0보다 크고 40 이하인 mm 값으로 적어 주세요.')
    if (epMin >= epMax || tgMin >= tgMax) return setSpecMsg('범위는 앞 칸이 뒤 칸보다 작아야 합니다.')
    setSpecMsg(savePracticeSpec({ runoutMaxMm: r, backlashMaxMm: b, endPlayMinMm: epMin, endPlayMaxMm: epMax, toneGapMinMm: tgMin, toneGapMaxMm: tgMax, thicknessMinMm: th }) ? '저장했습니다. 다음에 실습장에 들어갈 때부터 적용됩니다.' : '이 기기에 저장하지 못했습니다(브라우저 저장 제한).')
  }

  const downloadCsv = async () => {
    const rows = await repo.listRecords()
    const csv = toSummaryCsv(rows.map((r) => ({ payload: r.payload, envelope: r.envelope })))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `chassis-records-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  const downloadBundle = async () => {
    try {
      setBundleNote(await downloadResearchBundle('device', '이 기기', deviceRows(await repo.listRecords())))
    } catch {
      setBundleNote('묶음을 만들지 못했습니다. 기록은 그대로 있습니다. 다시 시도해 주세요.')
    }
  }

  const deviceOpen = loginValid(server.auth, Date.now())
  // 화면을 띄워 둔 사이 로그인이 만료될 수 있어 누르는 순간 다시 본다(이 기기 읽기는 서버가 막아 주지 않는다)
  const whileLoggedIn = (f: () => Promise<void>) => () => {
    if (!loginValid(server.auth, Date.now())) return server.expire()
    void f()
  }

  // 교사 조작 전송(설계 05 §6). 대기열의 같은 ID·같은 원본을 보내고, 서버 ack를 검증한 뒤에만 '접수 확인됨'으로 저장한다.
  // 수업용 세션 기록은 앱이 자동으로도 보낸다(설계 2026-11-15-class-records §3-3, delivery/autoSend.ts). 이 버튼은 수동으로 다시 보내기다.
  const send = async (force: boolean) => {
    if (!endpoint) return
    setSending(true)
    try {
      const results = await processOutbox(repo, { fetch: (u, i) => fetch(u, i), endpointUrl: endpoint, now: () => new Date() }, { force })
      setSendLog(results)
    } finally {
      setSending(false)
      onSent?.()
      await onCountsChange()
    }
  }

  return (
    <section className="card teacherpanel">
      <h2>교사 화면</h2>
      <TodaySummary summary={todaySummary({
        preset, form, tasks, counts,
        server: { configured: !!server.cfg, loggedIn: !!server.auth, session: server.sessions ? (server.sessions.find((x) => x.session_code === (preset?.sessionCode ?? DEFAULT_SESSION_CODE)) ?? null) : undefined },
      })} />

      <div className="tp-tabs" role="tablist">
        {([['before', '① 수업 전'], ['during', '② 수업 중'], ['after', '③ 수업 후']] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      {tab === 'before' && (
        <div role="tabpanel" aria-label="수업 전">
      <h3>수업 설정 (이 기기)</h3>
      <p className="small">정해서 ‘설정 저장’을 누르면 이 기기 시작 화면에 바로 적용되고, 학생 기기에 보낼 수업 주소와 QR이 아래에 나옵니다. 학생은 과제를 고르지 않고 학번(리허설 세션은 가상 코드)만 넣습니다.</p>
      <div className="field-group">
        <span className="small">오늘 세션 — 학생 기록과 AI 교관 질문이 이 세션으로 갑니다</span>
        {SESSIONS.map((s) => (
          <label key={s.code} className="radio"><input type="radio" name="t-session" disabled={s.pending} checked={form.sessionCode === s.code}
            onChange={() => setForm(applySessionRules(s.code, { ...form, sessionCode: s.code }))} /> <b>{s.code}</b> {s.label}{s.pending ? ' — IRB 승인 후 열림' : ''}</label>
        ))}
        {isExpertSession(form.sessionCode)
          ? <span className="small">전문가 검토 세션은 전문가 타당화 체험용입니다. 체험자는 가상 코드(D-01~D-10)로 들어오고, 기록은 체험한 기기에만 남으며 자동으로 보내지 않습니다. 연구 기록이 아닙니다. 체험자 기기에는 맨 아래 ‘전문가 검토용 수업 주소’ 두 개를 보내세요(차시·도움 방식은 주소가 정합니다). 아래 과제 사례·차시·도움 방식은 이 기기에서 해 볼 때만 쓰입니다.</span>
          : sessionDef(form.sessionCode)?.kind === 'rehearsal'
          ? <span className="small">리허설 세션은 학생이 가상 코드(D-01~D-99)로 들어오고, 서버가 그 기록을 받습니다. 연구 기록이 아닙니다.</span>
          : sessionDef(form.sessionCode)?.kind === 'class'
            ? <span className="small">수업용 세션은 학생이 학번 네 자리로 들어오고, 수행을 마치거나 중단하면 기록이 서버로 바로 갑니다(인터넷이 끊기면 이 기기에 남았다가 다시 보냅니다). 학번은 학생을 알아볼 수 있는 값입니다. 서버 기록은 교사 계정만 읽고, ③ 수업 후의 학생별 성취 표에서 봅니다. 서버 기록은 고치거나 지울 수 없으니 시험은 리허설 세션으로 하세요. 연구 기록이 아닙니다. AI 교관에게 질문하면 서버 대화 기록에 학번이 남습니다.</span>
            : <span className="small">이 세션은 학생이 학번 네 자리로 들어옵니다. 학번은 학생을 알아볼 수 있는 값입니다. 서버는 이 세션의 학번 기록을 받지 않아 보내지 않습니다. 학번으로 한 수행 기록은 ③ 수업 후에서 이 기기 기록으로 내려받으세요. 수업 기록을 서버에 모으려면 수업용 세션을 고르세요. AI 교관에게 질문하면 서버 대화 기록에 학번이 남습니다.</span>}
      </div>
      <div className="field-group">
        <span className="small">과제 사례</span>
        {tasks.map((t) => (
          <label key={t.measurement.caseId} className="radio"><input type="radio" name="t-case" checked={form.caseId === caseKey(t)} onChange={() => setForm({ ...form, caseId: caseKey(t) })} /> {t.title}</label>
        ))}
      </div>
      <div className="field-group">
        <span className="small">차시</span>
        {(['preview', 'review', 'other'] as UsagePhase[]).map((p) => (
          <label key={p} className="radio"><input type="radio" name="t-phase" checked={form.usagePhase === p} disabled={!!sessionDef(form.sessionCode)?.usagePhase} onChange={() => setForm({ ...form, usagePhase: p, difficultyMode: p === 'review' ? 'unguided' : form.difficultyMode })} /> {LESSON_LABEL[p]}</label>
        ))}
      </div>
      <div className="field-group">
        <span className="small">도움 방식</span>
        {(['guided', 'unguided'] as const).map((m) => (
          <label key={m} className="radio"><input type="radio" name="t-mode" disabled={form.usagePhase === 'review' || !!sessionDef(form.sessionCode)?.difficultyMode} checked={form.difficultyMode === m} onChange={() => setForm({ ...form, difficultyMode: m })} /> {MODE_LABEL[m]}</label>
        ))}
        {form.usagePhase === 'review' && <span className="small">5차시 정리는 안내 없음으로 고정됩니다.</span>}
      </div>
      <div className="field-group">
        <span className="small">차량 진입 방향</span>
        {([null, 'north', 'south'] as const).map((d) => (
          <label key={String(d)} className="radio"><input type="radio" name="t-entry" checked={form.vehicleEntryDirection === d} onChange={() => setForm({ ...form, vehicleEntryDirection: d })} /> {ENTRY_LABEL(d)}{d === null ? ' — 3D 진입 연출 없음' : ''}</label>
        ))}
      </div>
      <div className="row">
        <button className="primary" onClick={() => save(form)}>설정 저장</button>
        {preset && <button onClick={() => save(null)}>설정 지우기</button>}
      </div>
      {saveMsg && <p className="small" role="status">{saveMsg}</p>}
      <TeacherLinkCards sessionCode={form.sessionCode} preset={preset} base={`${window.location.origin}${window.location.pathname}`} />

      <h3>연습 규정값 (이 기기)</h3>
      <p className="small">디스크 런아웃·차동기어 백래시는 이 값 이하면 양호, 디스크 두께는 이 값 이상이면 양호, 입력축 엔드플레이·톤휠 간극은 이 범위 안이면 양호입니다. 기본값은 교사 확인지 0F의 0.10 mm와 실습장 규정값 종이(디스크 두께 20 mm, 엔드플레이 0.15~0.25 mm, 톤휠 간극 앞 0.30~0.90 mm)입니다. 연습은 기록이 없습니다.</p>
      <div className="row">
        <label>디스크 런아웃 <input inputMode="decimal" value={specForm.runout} onChange={(e) => setSpecForm({ ...specForm, runout: e.target.value })} aria-label="디스크 런아웃 한계(mm)" style={{ width: 80 }} /> mm 이하</label>
        <label>디스크 두께 <input inputMode="decimal" value={specForm.thickness} onChange={(e) => setSpecForm({ ...specForm, thickness: e.target.value })} aria-label="디스크 두께 한계(mm)" style={{ width: 80 }} /> mm 이상</label>
        <label>백래시 <input inputMode="decimal" value={specForm.backlash} onChange={(e) => setSpecForm({ ...specForm, backlash: e.target.value })} aria-label="백래시 한계(mm)" style={{ width: 80 }} /> mm 이하</label>
      </div>
      <div className="row">
        {([['입력축 엔드플레이', 'epMin', 'epMax'], ['톤휠 간극(앞)', 'tgMin', 'tgMax']] as const).map(([name, lo, hi]) => (
          <span key={lo}>{name} <input inputMode="decimal" value={specForm[lo]} onChange={(e) => setSpecForm({ ...specForm, [lo]: e.target.value })} aria-label={`${name} 가장 작은 값(mm)`} style={{ width: 80 }} /> ~ <input inputMode="decimal" value={specForm[hi]} onChange={(e) => setSpecForm({ ...specForm, [hi]: e.target.value })} aria-label={`${name} 가장 큰 값(mm)`} style={{ width: 80 }} /> mm</span>
        ))}
      </div>
      <div className="row">
        <button className="primary" onClick={() => saveSpec(false)}>규정값 저장</button>
        <button onClick={() => saveSpec(true)}>기본값으로</button>
      </div>
      {specMsg && <p className="small" role="status">{specMsg}</p>}

      <h3>시작 영상 (이 기기)</h3>
      <label className="radio"><input type="checkbox" checked={introOff} onChange={(e) => toggleIntro(e.target.checked)} /> 앱을 켤 때 로고·셔터 장면을 보이지 않음</label>
      <p className="small">끄면 바로 시작 화면이 나옵니다. 다음에 앱을 열 때부터 적용됩니다.</p>

        </div>
      )}
      {tab === 'during' && (
        <div role="tabpanel" aria-label="수업 중">
          <p className="small">학생이 AI 교관에게 묻는 질문과 답을 보고, 문제가 있으면 바로 AI를 끕니다. 서버 교사 계정으로 로그인해야 합니다.</p>
          <ServerLive s={server} />
        </div>
      )}
      {tab === 'after' && (
        <div role="tabpanel" aria-label="수업 후">
      <h3>기록 관리</h3>
      <p className="small">이 기기에 저장된 확정 기록 {counts?.records ?? '…'}건 · 전송 대기 {counts?.outbox ?? '…'}건</p>
      <p className="small">기록은 이 기기에 먼저 저장됩니다{SUBMIT_IS_FAKE ? '(지금은 개발용 가짜 수신점)' : ''}. 수업용 세션 기록은 학생이 마치면 바로 서버로 갑니다. 못 보낸 기록은 이 기기에 남아 앱이 켜져 있는 동안 정해진 간격(최대 10분)으로, 그리고 앱을 열 때·인터넷이 다시 연결될 때·다음 수행을 마칠 때 다시 보냅니다. 인터넷이 끊겨 있으면 연결될 때까지 기다립니다. 거절된 기록과 서버 이상으로 멈춘 기록은 자동으로 다시 보내지 않으니 아래 버튼으로 보내세요. 리허설 세션 기록(가상 코드 D-01~D-99)은 아래 버튼으로 보냅니다. 시연 세션에 학번으로 남은 기록은 서버가 받지 않아 보내지 않습니다. 요약 CSV·연구용 묶음으로 이 기기에서 내려받으세요. 학번·코드 형식 검사는 본인 확인이 아닙니다.</p>
      <DeviceExports open={deviceOpen} hasRecords={!!counts?.records} onCsv={whileLoggedIn(downloadCsv)} onBundle={whileLoggedIn(downloadBundle)} />
      <div className="row">
        {endpoint ? (
          <>
            <button onClick={() => void send(false)} disabled={sending || !counts?.outbox}>{sending ? '전송 중…' : '대기 기록 지금 전송'}</button>
            <button onClick={() => void send(true)} disabled={sending || !counts?.outbox} title="재시도 대기 시각을 무시하고 보냄(거절·충돌은 제외, 서버가 아직 몰라 거절한 수업용 기록은 다시 보냄)">강제 재전송</button>
          </>
        ) : (
          <span className="small">전송 주소 미설정(VITE_SUBMIT_ENDPOINT)</span>
        )}
      </div>
      {bundleNote && <p className="small" role="status">{bundleNote}</p>}
      {sendLog && (
        <ul className="sendlog" aria-label="전송 결과">
          {sendLog.length === 0 && <li>보낼 기록이 없습니다.</li>}
          {sendLog.map((r) => (<li key={r.recordId}>{r.recordId.slice(0, 8)}… — {sendResultLabel(r)}</li>))}
        </ul>
      )}
      <DeviceRecordCheck repo={repo} refreshKey={sendLog} showList={deviceOpen} />
      <p className="small">전송 경로는 로그인 없는 공개 수신점입니다. 세션 코드·학번·가상 코드·접수번호는 학생 신원을 인증하지 않으며, 접수번호는 특정 내용의 접수 확인일 뿐 수행·정답·연구 적격의 증명이 아닙니다.</p>
          <ServerAfter s={server} repo={repo} />
        </div>
      )}
      <button className="link" onClick={onClose}>교사 화면 닫기</button>
    </section>
  )
}

/** C1: 오늘 수업 설정 한 장 요약(표시만 — 설정 바꾸기는 아래 탭에서) */
export function TodaySummary({ summary }: { summary: ReturnType<typeof todaySummary> }) {
  return (
    <section className="today-summary" aria-label="오늘 수업 설정 요약">
      <h3>오늘 수업 설정</h3>
      <dl>
        {summary.rows.map((r) => (
          <div key={r.label} className={r.tone === 'warn' ? 'warn' : undefined}><dt>{r.label}</dt><dd>{r.value}</dd></div>
        ))}
      </dl>
      {summary.warnings.map((w) => <p key={w} className="today-warn" role="status">{w}</p>)}
    </section>
  )
}
