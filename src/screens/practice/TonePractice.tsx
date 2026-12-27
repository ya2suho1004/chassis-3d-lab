// 톤휠 간극 연습(기록 없음, 값은 연습용) — 상태와 연습 창. 장면은 src/scene/ToneWheelRig.tsx, 계산은 src/scene/toneWheel.ts.
import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { closeKeyboard } from '../../app/closeKeyboard'
import { fmtMm, PRACTICE_SPEC_SOURCE, practiceRangeOkText, verdictInRange, type PracticeSpec, type Verdict } from '../../app/practiceSpec'
import { prefersReducedMotion } from '../../app/reactions'
import { BLADE_MAX, BLADE_MIN, bladeFeel, checkTone, clearanceAt, facingTooth, initialToneState, insertSeconds, nextBlade, randomToneCase, type BladeFeel, type ToneState } from '../../scene/toneWheel'
import type { TonePractice } from '../../scene/ToneWheelRig'

const FEEL: Record<BladeFeel, string> = { loose: '헐거워요', drag: '살짝 끌리며 들어가요', blocked: '안 들어가요' }

/** 판정 고르기 — LabScreen의 것과 같은 모양(그 파일에서 가져오면 서로 불러오게 되어 따로 둔다) */
function verdictPick(value: Verdict | null, onPick: (v: Verdict) => void): ReactNode {
  return (
    <span className="g-verdict" role="group" aria-label="판정">
      {(['good', 'bad'] as const).map((v) => <button key={v} aria-pressed={value === v} className={value === v ? 'on' : ''} onClick={() => onPick(v)}>{v === 'good' ? '양호' : '불량'}</button>)}
    </span>
  )
}

export function useTonePractice(spec: PracticeSpec): { scene: Omit<TonePractice, 'open'>; panel: (onClose: () => void) => ReactNode; stop: () => void } {
  const [c, setC] = useState(() => randomToneCase())
  const st = useRef<ToneState>(initialToneState(c))
  const [blade, setBlade] = useState(st.current.blade)
  const [feel, setFeel] = useState<BladeFeel | 'moving' | null>(null)
  const [answer, setAnswer] = useState('')
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** 마지막으로 끼워 본 자리가 골이었는지(아직 안 끼워 봤으면 null) */
  const inValley = useRef<boolean | null>(null)

  /** 날을 뺀다(느낌 글도 지운다) */
  const pullOut = () => { clearTimeout(timer.current); st.current.push = false; setFeel(null) }
  const stop = () => { st.current.spin = 0; pullOut() }
  const pick = (dir: number) => { pullOut(); const b = nextBlade(st.current.blade, dir); st.current.blade = b; st.current.insert = 0; setBlade(b) }
  const probe = () => {
    const s = st.current, g = clearanceAt(s.angle, c.gap), f = bladeFeel(s.blade, g)
    pullOut(); s.spin = 0; s.insert = 0; s.push = true; inValley.current = !facingTooth(s.angle)
    setFeel('moving'); setMsg(null)
    // 느낌은 날이 멈춘 뒤에 알려 준다
    timer.current = setTimeout(() => setFeel(f), prefersReducedMotion() ? 0 : insertSeconds(s.blade, g) * 1000 + 100)
  }
  const renew = () => {
    pullOut(); const n = randomToneCase()
    setC(n); st.current = { ...initialToneState(n), blade: st.current.blade }; inValley.current = null
    setAnswer(''); setVerdict(null); setMsg(null)
  }
  const check = () => {
    closeKeyboard() // 결과 글과 톤휠이 자판에 가려지지 않게(D63)
    const v = Number(answer.replace(',', '.')), no = (text: string) => setMsg({ ok: false, text })
    if (!answer.trim() || !Number.isFinite(v)) return no('숫자로 적어 주세요(예: 0.35).')
    if (!checkTone(v, c)) {
      return no(inValley.current ?? !facingTooth(st.current.angle)
        ? '골에 대고 잰 값 같아요. 톤휠을 돌려 이 끝이 센서와 마주 보는지 다시 보세요.'
        : '다시 재 보세요. 살짝 끌리며 들어가는 날의 두께가 간극이에요.')
    }
    if (!verdict) return no('측정값은 맞아요. 판정(양호·불량)도 골라 주세요.')
    if (verdict !== verdictInRange(v, spec.toneGapMinMm, spec.toneGapMaxMm)) return no('판정이 기준과 달라요. 적은 측정값을 규정값과 다시 비교하세요.')
    setMsg({ ok: true, text: practiceRangeOkText(v, spec.toneGapMinMm, spec.toneGapMaxMm, verdict) })
  }
  const letGo = () => { st.current.spin = 0 }
  const turn = (dir: number) => ({
    onPointerDown: (ev: PointerEvent) => { (ev.target as HTMLElement).setPointerCapture?.(ev.pointerId); pullOut(); st.current.spin = dir },
    onPointerUp: letGo, onPointerCancel: letGo, onLostPointerCapture: letGo,
  })
  const feelText = feel === null ? '' : feel === 'moving' ? '넣는 중…' : feel === 'loose' && blade === BLADE_MAX ? '헐거워요 · 이 끝이 센서와 마주 보나요?' : FEEL[feel]

  return {
    scene: { st, c },
    stop,
    panel: (onClose) => (
      <div className="g-practice" role="dialog" aria-label="톤휠 간극 연습">
        <div className="g-practice-head"><b>톤휠 간극 연습</b><span className="small">기록 없음 · 연습용 값(실측 아님)</span><button className="g-x" aria-label="연습 닫기" onClick={onClose}>✕</button></div>
        <p className="small">톤휠을 돌려 이 끝이 센서와 마주 보게 해요. 그 사이에 날을 바꿔 끼워 보고, 살짝 끌리며 들어가는 날의 두께(간극)를 적어요.</p>
        <p className="g-spec">규정값(앞): 톤휠 간극 {fmtMm(spec.toneGapMinMm)}~{fmtMm(spec.toneGapMaxMm)} mm · {PRACTICE_SPEC_SOURCE}</p>
        <div className="g-practice-row">
          <button {...turn(-1)}>⟳ 누르는 동안 돌리기</button>
          <button {...turn(1)}>⟲ 반대로</button>
        </div>
        <div className="g-practice-row">
          <span className="g-blade" role="group" aria-label="틈새 게이지 날 두께">
            <button aria-label="얇은 날" disabled={blade <= BLADE_MIN} onClick={() => pick(-1)}>－</button>
            <b aria-live="polite">{fmtMm(blade)} mm</b>
            <button aria-label="두꺼운 날" disabled={blade >= BLADE_MAX} onClick={() => pick(1)}>＋</button>
          </span>
          <button onClick={probe}>끼워 보기</button>
          <b className="g-feel" role="status">{feelText}</b>
        </div>
        <div className="g-practice-row">
          <label>간극 <input inputMode="decimal" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="0.00" aria-label="톤휠 간극(mm)" /> mm</label>
          {verdictPick(verdict, (v) => { setVerdict(v); setMsg(null) })}
          <button className="primary" onClick={check}>확인</button>
          <button onClick={renew}>새 톤휠</button>
        </div>
        {msg && <p className={msg.ok ? 'ok' : 'bad'}>{msg.text}</p>}
      </div>
    ),
  }
}
