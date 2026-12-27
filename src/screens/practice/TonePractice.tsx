// 톤휠 간극 연습(기록 없음, 값은 연습용) — 상태와 연습 창. 장면은 src/scene/ToneWheelRig.tsx, 계산은 src/scene/toneWheel.ts.
import { useRef, useState, type ReactNode } from 'react'
import type { PracticeSpec } from '../../app/practiceSpec'
import type { ToneCase, ToneState } from '../../scene/toneWheel'
import type { TonePractice } from '../../scene/ToneWheelRig'

export function useTonePractice(_spec: PracticeSpec): { scene: Omit<TonePractice, 'open'>; panel: (onClose: () => void) => ReactNode; stop: () => void } {
  const [c] = useState<ToneCase>(() => ({ gap: 0.5, start: 0 }))
  const st = useRef<ToneState>({ angle: 0, spin: 0, blade: 0.5, insert: 0 })
  return {
    scene: { st, c, bezelDeg: 0 },
    stop: () => {},
    panel: (onClose) => (
      <div className="g-practice" role="dialog" aria-label="톤휠 간극 연습">
        <div className="g-practice-head"><b>톤휠 간극 연습</b><span className="small">기록 없음 · 연습용 값(실측 아님)</span><button className="g-x" aria-label="연습 닫기" onClick={onClose}>✕</button></div>
      </div>
    ),
  }
}
