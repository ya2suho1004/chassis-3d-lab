import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './App'
import { isClassLinkHref, takeClassLink } from './app/classLink'
import { listTasks } from './app/session'
import { knownCaseIds, savePreset } from './app/teacherPreset'
import './styles.css'

// 개발 서버에서만: 게임 화면 겹침 측정(window.__hudOverlaps(), src/app/hudLayout.ts). 운영 빌드에서는 이 줄이 사라진다
if (import.meta.env.DEV) void import('./app/hudLayout').then((m) => { (window as unknown as Record<string, unknown>).__hudOverlaps = () => m.measureHud(document.querySelector('.game') ?? document, window) })

// 수업 주소(설계 2026-11-14-student-number-and-class-link §3-4): 앱이 열릴 때 한 번, # 뒤 수업 설정을 기기에 저장하고 # 값을 지운다.
// 그리기 전에 하므로 시작 화면·교사 화면이 처음부터 저장된 설정을 읽는다. 읽지 못한 주소는 # 값을 두고 시작 화면이 안내한다
const classLink = takeClassLink({ href: window.location.href, save: savePreset, replaceState: (url) => { try { window.history.replaceState(window.history.state, '', url) } catch { /* 주소를 못 바꿔도 설정은 저장됨 */ } } }, knownCaseIds(listTasks()))
// 같은 탭 주소창에 다른 수업 주소를 넣으면(예: 전문가 검토 ①을 마치고 ②) # 값만 바뀌어 페이지가 다시 열리지 않는다. 수업 주소일 때만 다시 읽어 위 takeClassLink가 다시 돌게 한다.
// 위에서 # 값을 지우는 replaceState는 hashchange를 내지 않는다. 수업 주소가 아닌 # 변화에는 반응하지 않는다
window.addEventListener('hashchange', (e) => { if (isClassLinkHref(e.newURL)) window.location.reload() })

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App classLink={classLink} />
  </React.StrictMode>,
)
