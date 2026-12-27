// 연습 판정 고르기(양호·불량) — 답안지의 판정 칸. 연습 창들이 함께 쓴다
import type { Verdict } from '../../app/practiceSpec'

export function VerdictPick({ value, onPick }: { value: Verdict | null; onPick: (v: Verdict) => void }) {
  return (
    <span className="g-verdict" role="group" aria-label="판정">
      {(['good', 'bad'] as const).map((v) => (
        <button key={v} aria-pressed={value === v} className={value === v ? 'on' : ''} onClick={() => onPick(v)}>{v === 'good' ? '양호' : '불량'}</button>
      ))}
    </span>
  )
}
