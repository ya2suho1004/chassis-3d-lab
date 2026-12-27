import type { TakenOver } from '../app/saveRecovery'

/** 같은 수행을 다른 창이 이어받았거나 이미 끝냈을 때 이 창을 멈추고 보이는 화면(02 §8 '여러 탭이 같은 수행을 갱신하면 잠금·복구 안내', 결정 D61).
 *  누구의 수행인지는 말하지 않는다. 이어 하려면 시작 화면에서 학번(코드)을 다시 넣는다(결정 D56) */
export function TakenScreen({ why, onStart }: { why: TakenOver; onStart: () => void }) {
  return (
    <main className="screen start wa">
      <h1>{why === 'opened' ? '다른 창에서 이어서 하고 있어요' : '다른 창에서 이미 끝냈어요'}</h1>
      <section className="card" role="alert">
        {why === 'opened'
          ? <p>같은 수행을 나중에 연 창에서 하고 있어서 이 창은 멈췄어요. 저장된 답은 그대로 있어요. 나중에 연 창으로 가서 계속하세요.</p>
          : <p>이 수행의 기록은 이미 저장돼 있어요. 이 창에서는 더 할 일이 없어요.</p>}
        {why === 'opened' && <p className="small">그 창을 닫았으면 아래 단추를 누르고, 처음처럼 들어와 ‘이어서 하기’를 누르세요.</p>}
      </section>
      <div className="row">
        <button className="primary" onClick={onStart}>시작 화면으로</button>
      </div>
    </main>
  )
}
