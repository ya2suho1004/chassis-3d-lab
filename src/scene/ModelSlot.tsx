// 3D 모델 하나가 들어갈 자리. 받는 동안과 받지 못했을 때 모두 간단한 모양(fallback)으로 그린다.
// 맨 Suspense는 '받는 동안'만 받아 주고, 실패하면 오류가 앱 전체로 번져 화면이 하얘진다(2026-12-27).
import { Component, Suspense, type ReactNode } from 'react'
import { useModelEpoch } from './modelRetry'

interface BoundaryProps { epoch: number; fallback: ReactNode; children: ReactNode }
export class ModelBoundary extends Component<BoundaryProps, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  override componentDidUpdate(prev: BoundaryProps) { if (prev.epoch !== this.props.epoch && this.state.failed) this.setState({ failed: false }) }
  override render() { return this.state.failed ? this.props.fallback : this.props.children }
}

/** failed: 받지 못했을 때만 다르게 보일 것(없으면 fallback과 같다) */
export function ModelSlot({ fallback, failed = fallback, children }: { fallback: ReactNode; failed?: ReactNode; children: ReactNode }) {
  const epoch = useModelEpoch()
  return <ModelBoundary epoch={epoch} fallback={failed}><Suspense fallback={fallback}>{children}</Suspense></ModelBoundary>
}
