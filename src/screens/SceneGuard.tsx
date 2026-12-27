// 3D 화면 전체가 열리지 않을 때(그래픽 기능이 없는 기기, 예상하지 못한 3D 오류)의 마지막 그물. 앱의 나머지(메뉴·과제)는 그대로 쓸 수 있다.
import { Component, type ReactNode } from 'react'

export class SceneGuard extends Component<{ note: string; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="scene-fail" role="alert">
        <b>3D 화면을 열지 못했어요</b>
        <p>{this.props.note}</p>
        <button onClick={() => window.location.reload()}>새로고침</button>
      </div>
    )
  }
}
