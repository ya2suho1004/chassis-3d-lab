// 엔드플레이 연습(기록 없음, 값은 연습용) — 상태와 연습 창. 장면은 src/scene/EndPlayRig.tsx, 계산은 src/scene/endPlay.ts.
import { useRef, useState, type PointerEvent, type ReactNode, type Ref } from 'react'
import { closeKeyboard } from '../../app/closeKeyboard'
import { fmtMm, PRACTICE_PAPER_SOURCE, practiceRangeOkText, verdictInRange, type PracticeSpec, type Verdict } from '../../app/practiceSpec'
import { needleAngle } from '../../scene/dialGauge'
import { checkEndPlay, endPlayTravel, initialEndPlayState, randomEndPlayCase, type EndPlayState } from '../../scene/endPlay'
import type { EndPlayPractice } from '../../scene/EndPlayRig'
import { VerdictPick } from './VerdictPick'

export function useEndPlayPractice(spec: PracticeSpec): { scene: Omit<EndPlayPractice, 'open'>; panel: (onClose: () => void, keys?: Ref<HTMLDivElement>) => ReactNode; stop: () => void } {
  const [c, setC] = useState(() => randomEndPlayCase())
  const st = useRef<EndPlayState>(initialEndPlayState())
  const [bezelDeg, setBezelDeg] = useState(0)
  const [answer, setAnswer] = useState('')
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const release = () => { st.current.push = 0 }
  /** 창을 닫을 때: 누르던 것을 멈추고 지난 결과 글을 지운다(다른 연습도 다시 열면 글이 없다) */
  const stop = () => { release(); setMsg(null) }
  const hold = (dir: number) => ({
    onPointerDown: (ev: PointerEvent) => { (ev.target as HTMLElement).setPointerCapture?.(ev.pointerId); st.current.push = dir },
    onPointerUp: release, onPointerCancel: release, onLostPointerCapture: release,
  })
  const zero = () => setBezelDeg(((needleAngle(endPlayTravel(st.current, c)) * 180) / Math.PI) % 360)
  const renew = () => { setC(randomEndPlayCase()); st.current = initialEndPlayState(); setBezelDeg(0); setAnswer(''); setVerdict(null); setMsg(null) }
  const check = () => {
    closeKeyboard() // 결과 글과 눈금판이 자판에 가려지지 않게(D63)
    const v = Number(answer.replace(',', '.'))
    if (!answer.trim() || !Number.isFinite(v)) return setMsg({ ok: false, text: '숫자로 적어 주세요(예: 0.05).' })
    if (!checkEndPlay(v, c)) return setMsg({ ok: false, text: '다시 읽어 보세요. 축을 끝까지 내린 자리와 끝까지 들어 올린 자리의 차이예요.' })
    if (!verdict) return setMsg({ ok: false, text: '측정값은 맞아요. 판정(양호·불량)도 골라 주세요.' })
    if (verdict !== verdictInRange(v, spec.endPlayMinMm, spec.endPlayMaxMm)) return setMsg({ ok: false, text: '판정이 기준과 달라요. 적은 측정값이 규정값 범위 안인지 다시 비교하세요.' })
    setMsg({ ok: true, text: practiceRangeOkText(v, spec.endPlayMinMm, spec.endPlayMaxMm, verdict) })
  }

  return {
    scene: { st, c, bezelDeg },
    stop,
    panel: (onClose, keys) => (
      <div className="g-practice" role="dialog" aria-label="엔드플레이 연습" ref={keys}>
        <div className="g-practice-head"><b>엔드플레이 연습</b><span className="small">기록 없음 · 연습용 값(실측 아님)</span><button className="g-x" aria-label="연습 닫기" onClick={onClose}>✕</button></div>
        <p className="small">게이지는 입력축 끝 면에 수직으로 대 두었어요. 축을 끝까지 내린 자리에서 영점을 맞추고, 끝까지 들어 올려 바늘이 움직인 폭(엔드플레이)을 적어요. 1눈금 = 0.01 mm.</p>
        <p className="g-spec">규정값: 엔드플레이 {fmtMm(spec.endPlayMinMm)}~{fmtMm(spec.endPlayMaxMm)} mm · {PRACTICE_PAPER_SOURCE}</p>
        <div className="g-practice-row">
          <button {...hold(1)}>▲ 누르는 동안 들어 올리기</button>
          <button {...hold(-1)}>▼ 내리기</button>
          <button onClick={zero}>영점 맞추기</button>
        </div>
        <div className="g-practice-row">
          <label>엔드플레이 <input inputMode="decimal" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="0.00" aria-label="엔드플레이(mm)" /> mm</label>
          <VerdictPick value={verdict} onPick={(v) => { setVerdict(v); setMsg(null) }} />
          <button className="primary" onClick={check}>확인</button>
          <button onClick={renew}>새 변속기</button>
        </div>
        {msg && <p className={msg.ok ? 'ok' : 'bad'}>{msg.text}</p>}
      </div>
    ),
  }
}
