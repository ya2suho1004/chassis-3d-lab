// 받지 못한 3D 모델을 다시 받는다(2026-12-27).
// useGLTF는 한 번 실패한 모델을 앱을 새로 열 때까지 '실패'로 기억하고, 그 모델을 그리려 하면 오류를 던진다.
// 여기서 그 기억을 지우고 실패한 모델만 다시 받는다. 받는 동안과 못 받은 동안은 ModelSlot이 간단한 모양으로 그린다.
import { useSyncExternalStore } from 'react'
import { useGLTF, useProgress } from '@react-three/drei'

/** 다시 받기 전에 쉬는 시간. 교실 와이파이가 붐빌 때 더 붐비지 않게 점점 늘리고, 다 쓰면 멈춘다(인터넷이 다시 연결되면 처음부터) */
export const RETRY_DELAYS_MS = [2_000, 6_000, 15_000, 40_000, 90_000] as const

export const isModelUrl = (url: string): boolean => /\.glb(\?|$)/.test(url)

export interface RetryPort {
  /** 받지 못한 채인 모델 주소(같은 주소가 여러 번 있을 수 있다) */
  failed: () => string[]
  /** 실패 기억을 지우고 다시 받기 시작한다 */
  reload: (urls: string[]) => void
  setTimer: (fn: () => void, ms: number) => unknown
  clearTimer: (handle: unknown) => void
}

export function createModelRetry(port: RetryPort): { check: () => void; online: () => void; dispose: () => void } {
  const tries = new Map<string, number>()
  let timer: unknown = null, disposed = false
  const due = () => [...new Set(port.failed())].filter((u) => (tries.get(u) ?? 0) < RETRY_DELAYS_MS.length)
  const run = () => {
    timer = null
    if (disposed) return
    const urls = due()
    if (urls.length === 0) return
    for (const u of urls) tries.set(u, (tries.get(u) ?? 0) + 1)
    port.reload(urls)
  }
  return {
    check: () => {
      if (disposed || timer !== null) return
      const urls = due()
      if (urls.length === 0) return
      timer = port.setTimer(run, RETRY_DELAYS_MS[Math.min(...urls.map((u) => tries.get(u) ?? 0))]!)
    },
    online: () => {
      if (timer !== null) port.clearTimer(timer)
      tries.clear(); run()
    },
    dispose: () => { disposed = true; if (timer !== null) port.clearTimer(timer); timer = null },
  }
}

let epoch = 0
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
const getEpoch = () => epoch
/** 모델을 다시 받기 시작할 때마다 바뀌는 번호. 실패한 자리(ModelSlot)가 이것을 보고 모델을 다시 그려 본다 */
export const useModelEpoch = (): number => useSyncExternalStore(subscribe, getEpoch, getEpoch)

/** 앱을 여는 동안 켜 둔다. 돌려준 함수로 끈다 */
export function startModelRetry(): () => void {
  const retry = createModelRetry({
    failed: () => useProgress.getState().errors.filter(isModelUrl),
    reload: (urls) => {
      // 화면 안내(loadBadge)의 실패 수에서도 빼 준다. 또 실패하면 다시 들어간다
      useProgress.setState((s) => ({ errors: s.errors.filter((u) => !urls.includes(u)) }))
      for (const u of urls) { useGLTF.clear(u); useGLTF.preload(u, false, true) }
      epoch += 1
      for (const fn of [...listeners]) fn()
    },
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (h) => window.clearTimeout(h as number),
  })
  const off = useProgress.subscribe(retry.check)
  window.addEventListener('online', retry.online)
  retry.check()
  return () => { off(); window.removeEventListener('online', retry.online); retry.dispose() }
}
