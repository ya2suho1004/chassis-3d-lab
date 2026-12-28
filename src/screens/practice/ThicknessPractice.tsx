// 디스크 두께 연습(기록 없음, 값은 연습용, 결정 D72) — 상태와 연습 창. 장면은 src/scene/ThicknessRig.tsx, 계산은 src/scene/micrometer.ts.
// 순서: 영점 확인(다 닫아 0에 맞는지) → 디스크에 물리기 → 눈금 읽기 → 값과 판정. 영점은 늘 맞다(보정 계산은 없다).
import { useRef, useState, type PointerEvent, type ReactNode, type Ref } from 'react'
import { closeKeyboard } from '../../app/closeKeyboard'
import { fmtMm, PRACTICE_PAPER_SOURCE, practiceOkText, verdictAtLeast, type PracticeSpec, type Verdict } from '../../app/practiceSpec'
import { checkThickness, halfMmOff, initialMicState, newDiscState, randomThicknessCase, touching, type MicState } from '../../scene/micrometer'
import type { MicView, ThicknessPractice } from '../../scene/ThicknessRig'
import { VerdictPick } from './VerdictPick'

export function useThicknessPractice(spec: PracticeSpec): { scene: Omit<ThicknessPractice, 'open'>; panel: (onClose: () => void, keys?: Ref<HTMLDivElement>) => ReactNode; stop: () => void } {
  const [c, setC] = useState(() => randomThicknessCase())
  const st = useRef<MicState>(initialMicState())
  const plates = useRef<number | null>(null)
  const [stage, setStage] = useState(st.current.stage)
  const [view, setView] = useState<MicView>('full')
  /** 래칫이 헛도는 중(닿은 뒤 풀기 전까지) */
  const [ratchet, setRatchet] = useState(false)
  const [answer, setAnswer] = useState('')
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const release = () => { st.current.turn = 0 }
  /** 창을 닫을 때: 돌리던 것을 놓고 지난 결과 글을 지운다. 하던 자리는 남는다 */
  const stop = () => { release(); setMsg(null) }
  const hold = (dir: number) => ({
    onPointerDown: (ev: PointerEvent) => { (ev.target as HTMLElement).setPointerCapture?.(ev.pointerId); st.current.turn = dir; if (dir < 0) setRatchet(false) },
    onPointerUp: release, onPointerCancel: release, onLostPointerCapture: release,
  })
  /** 두 면이 막 닿았을 때 장면이 부른다: 눈금을 가까이 비추고, 덜 조였다는 글은 지운다 */
  const onTouch = () => { setRatchet(true); setView('scale'); setMsg(null) }
  /** 디스크에 물리는 자리로(영점 확인 뒤, 새 디스크) */
  const toDisc = () => { st.current = newDiscState(); setStage('disc'); setView('full'); setRatchet(false) }
  const zero = () => {
    if (!touching(st.current, c)) return setMsg({ ok: false, text: '아직 덜 닫혔어요. 래칫이 딸깍거릴 때까지 조이세요.' })
    toDisc(); setMsg({ ok: true, text: '0에 맞아요. 이제 디스크에 물려요.' })
  }
  const renew = () => { setC(randomThicknessCase()); toDisc(); setAnswer(''); setVerdict(null); setMsg(null) }
  const check = () => {
    closeKeyboard() // 결과 글과 눈금이 자판에 가려지지 않게(D63)
    const v = Number(answer.replace(',', '.')), no = (text: string) => setMsg({ ok: false, text })
    if (!answer.trim() || !Number.isFinite(v)) return no('숫자로 적어 주세요(예: 12.34).')
    if (!touching(st.current, c)) return no('아직 디스크에 물리지 않았어요. 래칫이 딸깍거릴 때까지 조이세요.')
    if (halfMmOff(v, c)) return no('0.5 mm 눈금을 다시 보세요. 마지막으로 보이는 눈금이 위쪽인지 아래쪽인지 살펴보세요.')
    if (!checkThickness(v, c)) return no('다시 읽어 보세요. 슬리브에 보이는 눈금 값에 심블의 눈금(0.01 mm)을 더해요.')
    if (!verdict) return no('측정값은 맞아요. 판정(양호·불량)도 골라 주세요.')
    if (verdict !== verdictAtLeast(v, spec.thicknessMinMm)) return no('판정이 기준과 달라요. 적은 측정값을 규정값과 다시 비교하세요.')
    setMsg({ ok: true, text: practiceOkText('두께', v, c.t, spec.thicknessMinMm, verdict, '이상') })
  }
  const look = (v: MicView, label: string) => <button aria-pressed={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{label}</button>

  return {
    scene: { st, c, plates, stage, view, onTouch },
    stop,
    panel: (onClose, keys) => (
      <div className="g-practice" role="dialog" aria-label="디스크 두께 연습" ref={keys}>
        <div className="g-practice-head"><b>디스크 두께 연습</b><span className="small">기록 없음 · 연습용 값(실측 아님)</span><button className="g-x" aria-label="연습 닫기" onClick={onClose}>✕</button></div>
        <p className="small">먼저 마이크로미터를 끝까지 닫아 0에 맞는지 봐요. 그다음 디스크 가장자리에서 10 mm 안쪽에 물리고, 래칫이 딸깍거릴 때까지 조여 두께를 읽어요. 심블 1눈금 = 0.01 mm.</p>
        <p className="g-spec">규정값: 디스크 두께 {fmtMm(spec.thicknessMinMm)} mm 이상 · {PRACTICE_PAPER_SOURCE}</p>
        <div className="g-practice-row">
          <button {...hold(1)}>⟳ 누르는 동안 조이기</button>
          <button {...hold(-1)}>⟲ 풀기</button>
          {stage === 'zero' && <button className="primary" onClick={zero}>영점 확인</button>}
        </div>
        <div className="g-practice-row">
          <span className="g-verdict" role="group" aria-label="보는 자리">{look('full', '전체 보기')}{look('scale', '눈금 보기')}</span>
          <b className="g-feel" role="status">{ratchet ? '딸깍딸깍, 래칫이 헛돌아요' : ''}</b>
        </div>
        {stage === 'disc' && (
          <div className="g-practice-row">
            <label>두께 <input inputMode="decimal" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="0.00" aria-label="디스크 두께(mm)" /> mm</label>
            <VerdictPick value={verdict} onPick={(v) => { setVerdict(v); setMsg(null) }} />
            <button className="primary" onClick={check}>확인</button>
            <button onClick={renew}>새 디스크</button>
          </div>
        )}
        {msg && <p className={msg.ok ? 'ok' : 'bad'}>{msg.text}</p>}
      </div>
    ),
  }
}
