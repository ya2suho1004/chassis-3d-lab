import { describe, expect, test, vi } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { RETRY_DELAYS_MS, createModelRetry, isModelUrl } from '../src/scene/modelRetry'
import { ModelBoundary } from '../src/scene/ModelSlot'
import { SceneGuard } from '../src/screens/SceneGuard'

// 모델 파일을 하나라도 받지 못하면 실습장에 들어가는 순간 앱 전체가 하얀 화면이 되던 문제(2026-12-27)
const K3 = './assets/models/k3.glb?v=1', CAR = './assets/models/test-car.glb?v=1'

function setup(failing: string[]) {
  let failed = [...failing]
  const timers: { fn: () => void; ms: number }[] = [], reloads: string[][] = []
  const retry = createModelRetry({
    failed: () => failed,
    reload: (urls) => { reloads.push(urls); failed = failed.filter((u) => !urls.includes(u)) },
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length },
    clearTimer: vi.fn(),
  })
  return { retry, timers, reloads, fail: (...u: string[]) => { failed.push(...u) } }
}

describe('받지 못한 모델 다시 받기', () => {
  test('실패가 없으면 아무것도 하지 않는다', () => {
    const s = setup([]); s.retry.check()
    expect(s.timers).toHaveLength(0)
  })
  test('실패한 모델만, 같은 주소는 한 번만 다시 받는다', () => {
    const s = setup([K3, K3, CAR]); s.retry.check(); s.retry.check()
    expect(s.timers.map((t) => t.ms)).toEqual([RETRY_DELAYS_MS[0]])
    s.timers[0]!.fn()
    expect(s.reloads).toEqual([[K3, CAR]])
  })
  test('계속 실패하면 간격을 늘리고, 정한 횟수에서 멈춘다', () => {
    const s = setup([K3])
    for (let i = 0; i < 10; i++) { s.retry.check(); const t = s.timers[i]; if (!t) break; t.fn(); s.fail(K3) }
    expect(s.timers.map((t) => t.ms)).toEqual([...RETRY_DELAYS_MS])
    expect([...RETRY_DELAYS_MS].sort((a, b) => a - b)).toEqual([...RETRY_DELAYS_MS])
    expect(s.reloads).toHaveLength(RETRY_DELAYS_MS.length)
  })
  test('인터넷이 다시 연결되면 멈춘 뒤라도 바로 다시 받는다', () => {
    const s = setup([K3])
    for (let i = 0; i < RETRY_DELAYS_MS.length; i++) { s.retry.check(); s.timers[i]!.fn(); s.fail(K3) }
    s.retry.online()
    expect(s.reloads).toHaveLength(RETRY_DELAYS_MS.length + 1)
  })
  test('치운 뒤에는 다시 받지 않는다', () => {
    const s = setup([K3]); s.retry.check(); s.retry.dispose(); s.timers[0]!.fn(); s.retry.check()
    expect(s.reloads).toHaveLength(0)
  })
  test('모델 파일만 다룬다(바닥·벽 무늬 그림은 단색으로 그린다)', () => {
    expect(isModelUrl(K3)).toBe(true)
    expect(isModelUrl('./assets/models/k3.glb')).toBe(true)
    expect(isModelUrl('./assets/textures/floor-detail.webp?v=1')).toBe(false)
  })
})

describe('모델 자리', () => {
  const make = (failed: boolean) => {
    const b = new ModelBoundary({ epoch: 1, fallback: '간단한 모양', children: '모델' })
    b.state = { failed }
    b.setState = ((s: { failed: boolean }) => { b.state = s }) as typeof b.setState
    return b
  }
  test('오류가 나면 간단한 모양으로 그린다', () => {
    expect(ModelBoundary.getDerivedStateFromError()).toEqual({ failed: true })
    expect(make(false).render()).toBe('모델')
    expect(make(true).render()).toBe('간단한 모양')
  })
  test('다시 받기 시작하면(epoch가 바뀌면) 모델을 다시 그려 본다. 그 밖에는 그대로 둔다', () => {
    const b = make(true)
    b.componentDidUpdate({ epoch: 1, fallback: null, children: null }); expect(b.state.failed).toBe(true)
    b.componentDidUpdate({ epoch: 0, fallback: null, children: null }); expect(b.state.failed).toBe(false)
  })
  test('3D 화면 전체가 열리지 않으면 하얀 화면 대신 안내를 보인다', () => {
    expect(SceneGuard.getDerivedStateFromError()).toEqual({ failed: true })
  })
})

describe('연결', () => {
  const read = (f: string) => readFileSync(f, 'utf8')
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) ? [p] : [] })
  test('3D 안에서 기다리는 자리는 모두 ModelSlot을 쓴다(맨 Suspense는 실패를 받아 주지 못한다)', () => {
    const bare = walk('src').filter((f) => /<Suspense/.test(read(f)))
    expect(bare).toEqual([join('src', 'scene', 'ModelSlot.tsx')])
  })
  test('3D 화면을 띄우는 곳은 모두 SceneGuard로 감싼다', () => {
    const lab = read('src/screens/LabScreen.tsx'), avatar = read('src/screens/AvatarScreen.tsx')
    expect(lab.match(/<LabScene /g)).toHaveLength(2)
    expect(lab.match(/<SceneGuard[^>]*>\s*<LabScene /g)).toHaveLength(2)
    expect(avatar.match(/<SceneGuard[^>]*>\s*<Canvas /g)).toHaveLength(1)
    expect(walk('src').filter((f) => /<Canvas\b/.test(read(f))).sort()).toEqual([join('src', 'scene', 'LabScene.tsx'), join('src', 'screens', 'AvatarScreen.tsx')])
  })
  test('체형을 바꾸면 캐릭터 자리도 새로 만든다(앞 체형의 실패가 남지 않게)', () => {
    expect(read('src/scene/LabScene.tsx')).toMatch(/<ModelSlot key=\{look\.body\} fallback=\{code\}><CharacterModel /)
    expect(read('src/screens/AvatarScreen.tsx')).toMatch(/<ModelSlot key=\{look\.body\}/)
  })
  test('앱을 열 때부터 다시 받기를 켠다', () => { expect(read('src/App.tsx')).toMatch(/useEffect\(\(\) => startModelRetry\(\), \[\]\)/) })
})
