// 엔드플레이 연습(기록 없음, 값은 연습용) — 상태와 연습 창. 장면은 src/scene/EndPlayRig.tsx, 계산은 src/scene/endPlay.ts.
import { useRef, useState, type ReactNode } from 'react'
import type { PracticeSpec } from '../../app/practiceSpec'
import type { EndPlayCase, EndPlayState } from '../../scene/endPlay'
import type { EndPlayPractice } from '../../scene/EndPlayRig'

export function useEndPlayPractice(_spec: PracticeSpec): { scene: Omit<EndPlayPractice, 'open'>; panel: (onClose: () => void) => ReactNode; stop: () => void } {
  const [c] = useState<EndPlayCase>(() => ({ play: 0.2, preload: 1 }))
  const st = useRef<EndPlayState>({ s: 0, push: 0 })
  return {
    scene: { st, c, bezelDeg: 0 },
    stop: () => {},
    panel: (onClose) => (
      <div className="g-practice" role="dialog" aria-label="엔드플레이 연습">
        <div className="g-practice-head"><b>엔드플레이 연습</b><span className="small">기록 없음 · 연습용 값(실측 아님)</span><button className="g-x" aria-label="연습 닫기" onClick={onClose}>✕</button></div>
      </div>
    ),
  }
}
