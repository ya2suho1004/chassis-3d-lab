// 안내 없음 화면 시험(3자 검토 2026-12-26 나-24): 실습장 화면(LabScreen)과 과제 화면(TaskScreen)을 단계마다 실제로 그려,
// 처음 답이 모두 저장되기 전에 정답 단서가 화면 글에 없는지 본다. 같은 길을 안내 있음으로도 걸어, 찾는 글이 거기에는 나오는지 함께 본다(시험이 헛돌지 않게).
// 3D 장면 안쪽은 그리지 않고, 장면에 넘긴 '강조할 장비'만 본다.
//
// 일부러 보지 않는 것(정해지면 여기에 더한다):
// - 자릿수(둘째 자리 버림) 안내와 sin 표. 답을 적는 데 필요해 처음부터 보인다(가-4, 결정 D69).
// - 힌트 단추. 안내 없음에도 있고, 학생이 누르면 '다음 할 일'이 나온다. 저절로 나오지 않는지만 본다.
// 계기(표시창·측정판 그림)가 보여 주는 값은 학생이 읽어야 할 값이라 뺀다.
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('react', async (orig) => (await import('./helpers/hookDriver')).withDriver(await orig<typeof import('react')>()))
vi.mock('react-dom', async (orig) => ({ ...(await orig<typeof import('react-dom')>()), createPortal: (c: unknown) => c })) // 기록 창을 제자리에 그린다
vi.mock('@react-three/drei', async (orig) => ({ ...(await orig<object>()), useProgress: () => ({ active: false, progress: 100, errors: [] }) }))
vi.mock('../src/scene/LabScene', async (orig) => ({ ...(await orig<object>()), LabScene: (p: { highlightIds: string[] }) => createElement('i', { 'data-highlight': p.highlightIds.join(',') }) }))

import { LabScene, type LabSceneProps } from '../src/scene/LabScene'
import { LabScreen } from '../src/screens/LabScreen'
import { NpcDialog } from '../src/screens/NpcDialog'
import { RecordSheet } from '../src/screens/RecordSheet'
import { RecordWindow } from '../src/screens/RecordWindow'
import { TaskScreen } from '../src/screens/TaskScreen'
import { recordItems, recordLabel } from '../src/app/recordSteps'
import { answerFeedbackAllowed } from '../src/domain/feedbackPolicy'
import { calculateVehicleVerdict } from '../src/domain/judge'
import { calculateTurningVerdict } from '../src/domain/turningJudge'
import { createTaskRun, OFF_SUBSTEPS, type DifficultyMode, type TaskRun } from '../src/domain/taskEngine'
import type { ApprovedTask } from '../src/domain/types'
import type { SessionContext } from '../src/domain/record'
import type { FieldIo } from '../src/screens/RecordFields'
import { button, findAll, mount, textOf, type El } from './helpers/hookDriver'
import { brake, id, turn } from './helpers/recordRuns'

type Props<F extends (p: never) => unknown> = Parameters<F>[0]
type LabProps = Props<typeof LabScreen>
type TaskProps = Props<typeof TaskScreen>
const OFF_BUTTON = { motorOff: 'MOTOR OFF', liftUp: '리프트 상승', exitVehicle: '차량 빼기' } as const

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  const listen = { addEventListener() {}, removeEventListener() {} }
  vi.stubGlobal('window', { ...listen, location: { search: '' }, innerHeight: 800 })
  vi.stubGlobal('document', { ...listen, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, activeElement: null, visibilityState: 'visible' })
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => { f(performance.now() + 60_000); return 0 }) // 계기 숫자가 올라가는 연출은 곧바로 끝낸다
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.spyOn(Math, 'random').mockReturnValue(0) // 불러오는 화면의 도움말과 연습 사례를 고정한다(안내 있음은 순서 도움말이 먼저 나온다)
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

/** 화면 한 장: 무엇을 한 뒤인지, 그때 수행, 화면 글자(html) */
interface Shot { at: string; run: TaskRun | null; html: string }

/** 학생처럼 단추를 눌러 과제를 처음부터 끝까지 한다. 누를 때마다 두 화면을 그린다 */
async function play(task: ApprovedTask, mode: DifficultyMode, answers: Record<string, string>): Promise<Shot[]> {
  const shots: Shot[] = []
  const session = { recordId: 'r-screen', anonymousStudentCode: '2211', sessionCode: 'CLS-L1', vehicleEntryDirection: 'north' } as unknown as SessionContext
  const sound = { enabled: false, setAmbience() {}, setRollers() {}, step() {}, play() {} }
  let labProps = {
    sound, soundOn: false, onSoundChange() {}, repo: { saveDraft: async () => ({ status: 'saved' }) }, session, task, mode, run: null,
    onReceiveTask: async () => null, onFinish() {}, onRunChange: (r: TaskRun) => { labProps = { ...labProps, run: r }; lab.update(labProps) },
  } as unknown as LabProps
  const lab = mount(LabScreen, labProps)
  let panel: { tree: () => ReactElement; update: (p: TaskProps) => void } | null = null
  const inLab = <P,>(type: unknown) => findAll(lab.tree(), (e) => e.type === type)[0] as unknown as { props: P } | undefined
  /** 과제 화면은 실습장 화면이 준 속성으로 따로 붙여, 누른 뒤의 안내와 기록 창까지 살아 있게 한다. 서로 알린 것이 가라앉을 때까지 오간다 */
  const sync = () => {
    for (let i = 0; i < 4; i++) {
      const el = inLab<TaskProps>(TaskScreen)
      if (!el) return
      if (panel) panel.update(el.props); else panel = mount(TaskScreen, el.props)
      panel.tree()
    }
  }
  const snap = async (at: string) => {
    await vi.advanceTimersByTimeAsync(1)
    sync()
    shots.push({ at, run: labProps.run, html: renderToStaticMarkup(lab.tree()) + (panel ? renderToStaticMarkup(panel.tree()) : '') })
  }
  const press = async (label: string, node: unknown) => { button(node, label).props.onClick(); await snap(label) }
  const scene = () => inLab<LabSceneProps>(LabScene)!.props

  await snap('불러오는 중')
  await vi.advanceTimersByTimeAsync(500); await snap('둘러보기')
  const npc = scene().layout.npc
  scene().onMove({ x: npc.x - 1, z: npc.z }, false); scene().onNpcTap(); await snap('교관 대화(과제 받기 전)')
  inLab<Props<typeof NpcDialog>>(NpcDialog)!.props.onClose()
  labProps = { ...labProps, run: createTaskRun(task, { difficultyMode: mode }, { now: () => 1000, newId: id }) }
  lab.update(labProps); await snap('과제 받음')
  ;(findAll(lab.tree(), (e) => e.props.className === 'g-recordhost')[0] as unknown as { ref: (el: unknown) => void }).ref({}) // 기록 창 자리
  scene().onNpcTap(); await snap('교관 대화(하는 중)'); inLab<Props<typeof NpcDialog>>(NpcDialog)!.props.onClose()

  for (const st of task.steps) {
    const li = () => findAll(panel!.tree(), (e) => e.type === 'li' && textOf(e).includes(st.instruction))[0]!
    const at = scene().layout.equipment.find((e) => e.id === st.equipmentId)?.accessPoint
    if (at) { await snap(`${st.stepId}: 멀리`); scene().onMove(at, false); await snap(`${st.stepId}: 가까이`) }
    const record = recordLabel(task, st.stepId)
    for (const c of ['시동 OFF 확인', '주변 확인']) if (st.stepId !== 'off' && findAll(li(), (e) => e.type === 'button' && textOf(e) === c).length) await press(c, li())
    if (st.stepId === 'off') for (const a of OFF_SUBSTEPS) { if (a === 'liftUp') await press('주변 확인', li()); await press(OFF_BUTTON[a], li()) }
    else await press(record ?? '수행', li())
    if (record) {
      const io = () => (findAll(panel!.tree(), (e) => e.type === RecordSheet)[0] as El).props.io as FieldIo
      for (const item of recordItems(task, st.stepId)) { io().change(item, answers[item]!); panel!.tree(); io().submit(item); await vi.advanceTimersByTimeAsync(1); await snap(`${item} 입력`) }
      ;((findAll(panel!.tree(), (e) => e.type === RecordWindow)[0] as El).props.footer as El).props.onClick(); await snap(`${st.stepId} 단계 완료`)
    }
    await press('교관 검사 받기', panel!.tree())
    expect(labProps.run!.completedSteps, `${mode} ${st.stepId}까지 감`).toContain(st.stepId)
  }
  return shots
}

/** 눈에 보이거나 읽어 주는 글 전부: 글자, 입력 예시, 이름표, 도움말, 칸에 든 값 */
const readable = (html: string) => `${html.replace(/<[^>]+>/g, ' ')} ${[...html.matchAll(/ (?:placeholder|aria-label|title|alt|value)="([^"]*)"/g)].map((m) => m[1]).join(' ')}`.replace(/\s+/g, ' ')
/** 계기(표시창·측정판 그림)와 가-4에 드는 sin 표를 뺀 화면 */
const noGauge = (html: string) => html.replace(/<div class="gauge">.*?<\/b><\/div><\/div>/g, ' ').replace(/<svg[^>]*role="img".*?<\/svg>/g, ' ').replace(/<p class="small sintable">.*?<\/p>/g, ' ')
const has = (text: string, v: string) => new RegExp(`(?<![\\d.])${v.replace('.', '\\.')}(?![\\d.]*\\d)`).test(text)

const num = (v: number) => String(Math.floor(v * 10 + 1e-9) / 10)
const bm = brake.measurement, tm = turn.measurement
const bv = calculateVehicleVerdict({ left: bm.left, right: bm.right, axleWeight: bm.axleWeight, axlePosition: bm.axlePosition } as never, brake.ruleset as never)
const outer = tm.turnDirection === 'left' ? tm.rightAngleDeg! : tm.leftAngleDeg!
const TASKS = [
  ['제동력', brake, {
    axleWeight: String(bm.axleWeight), left: String(bm.left), right: String(bm.right), deviation: num((Math.abs(bm.left! - bm.right!) / bm.axleWeight!) * 100), sum: num(((bm.left! + bm.right!) / bm.axleWeight!) * 100), vehicleCondition: 'pass',
  }, { axleWeight: '611', left: '233', right: '207', deviation: '4.2', sum: '71.1', vehicleCondition: 'fail' }],
  ['최소회전반경', turn, {
    leftAngle: String(tm.leftAngleDeg), rightAngle: String(tm.rightAngleDeg), radius: num(tm.wheelbaseM! / tm.sinTable![String(outer)]! + tm.kingpinOffsetM!), vehicleCondition: 'pass',
  }, { leftAngle: '37', rightAngle: '28', radius: '4.8', vehicleCondition: 'fail' }],
] as const satisfies ReadonlyArray<readonly [string, ApprovedTask, Record<string, string>, Record<string, string>]>

test('시험에 쓰는 정답은 채점 규칙의 정답과 같다', () => {
  expect(bv.verdict).toBe('pass')
  expect([TASKS[0][2].deviation, TASKS[0][2].sum]).toEqual(['6.6', '73.3'])
  expect(calculateTurningVerdict({ turnDirection: tm.turnDirection, leftAngleDeg: tm.leftAngleDeg, rightAngleDeg: tm.rightAngleDeg, wheelbaseM: tm.wheelbaseM, kingpinOffsetM: tm.kingpinOffsetM, sinTable: tm.sinTable } as never, turn.ruleset as never)).toMatchObject({ verdict: 'pass' })
  expect(TASKS[1][2].radius).toBe('5.5')
})

/** 맞았는지 알려 주는 글. 정지 단계의 'MOTOR OFF ✓'는 했다는 표시라 뺀다 */
const MARKS = /[✓✗]|맞아요|틀렸|다시 확인|최종 답 오답|채점 불가|오류 \d/
const marksIn = (html: string) => readable(html.replace(/(MOTOR OFF|리프트 상승|차량 빼기) ✓/g, '$1')).match(MARKS)?.[0] ?? null
/** 안내 있음에서만 나와야 하는 글과 표시 */
const NEXT: Array<[string, (html: string) => boolean]> = [
  ['다음 할 일', (h) => readable(h).includes('다음 할 일')],
  ['의뢰 카드의 ▶ 다음 단계', (h) => h.includes('class="g-next"')],
  ['목록에서 짚어 주는 단계', (h) => h.includes('<li class="next"')],
  ['단계 번호', (h) => h.includes('<span class="num">')],
  ['검사 결과의 단계 번호', (h) => /\d번 단계/.test(readable(h))],
  ['다음 단계 큰 단추', (h) => /<button class="g-act (?!small)[^"]*"/.test(h)],
  ['강조된 다음 장비', (h) => /data-highlight="[^"]+"/.test(h)],
  ['목적지 화살표', (h) => h.includes('g-goalarrow')],
]
/** 안내 있음 전용 문구. 화면이 쓰는 함수에서 가져오면 그 함수가 잘못됐을 때 견줄 글도 함께 틀어지므로, 글자 그대로 적는다 */
const GUIDED_ONLY: Record<string, string[]> = {
  'braking-force': ['페달을 밟으세요', '점검을 하세요', '이제 내릴 수 있어요', '이제 올릴 수 있어요', '상승 전에 주변을', '이제 차를 뺄 수 있어요', '계산한 값과 판정을 적으세요', '작업 순서대로', '보호구(안전화·보안경) 착용부터'],
  'min-turning-radius': ['작업 순서대로', '보호구(안전화·보안경) 착용부터'],
}

describe.each(TASKS)('%s', (_name, task, right, wrong) => {
  let guided: Shot[], unguided: Shot[], lucky: Shot[]
  /** 처음 답이 모두 저장되기 전 화면 */
  const before = (s: Shot[]) => s.filter((x) => !x.run || !answerFeedbackAllowed({ ...x.run, difficultyMode: 'unguided' }))
  beforeEach(async () => { guided ??= await play(task, 'guided', wrong); unguided ??= await play(task, 'unguided', wrong); lucky ??= await play(task, 'unguided', right) })

  test('처음부터 끝까지 갔고, 모든 단계에서 두 화면을 그렸다', () => {
    for (const s of [guided, unguided, lucky]) {
      expect(s.at(-1)!.run!.completedSteps).toHaveLength(task.steps.length)
      expect(before(s).length).toBeGreaterThan(task.steps.length)
      expect(before(s).length).toBeLessThan(s.length)
      for (const x of s) expect(x.html).toContain('class="game wa')
      expect(s.filter((x) => x.html.includes('class="g-record"')).length).toBeGreaterThan(Object.keys(right).length)
    }
    expect(guided.map((x) => x.at)).toEqual(unguided.map((x) => x.at))
  })
  test('맞음·틀림 표시가 없다. 안내 있음에는 첫 답부터 나온다', () => {
    for (const s of [unguided, lucky]) for (const x of before(s)) expect(marksIn(x.html), x.at).toBeNull()
    expect(before(guided).some((x) => /class="mark bad">✗/.test(x.html) && /다시 확인하세요/.test(readable(x.html)))).toBe(true)
    for (const s of [unguided, lucky]) expect(marksIn(s.at(-1)!.html)).not.toBeNull() // 다 저장한 뒤에는 안내 없음에도 나온다
  })
  test('맞은 답을 넣든 틀린 답을 넣든 화면이 똑같다(넣은 값만 다르다)', () => {
    const blank = (s: Shot[], a: Record<string, string>) => before(s).map((x) => [x.at, Object.values(a).reduce((t, v) => (/\d/.test(v) ? t.replace(new RegExp(`(?<![\\d.])${v.replace('.', '\\.')}(?![\\d.]*\\d)`, 'g'), '◇') : t), readable(noGauge(x.html)))])
    expect(blank(lucky, right)).toEqual(blank(unguided, wrong))
  })
  test('사례의 정답 값이 계기 밖에 없다(입력 예시·이름표 포함)', () => {
    const values = Object.entries(right).filter(([k]) => k !== 'vehicleCondition')
    for (const x of before(unguided)) for (const [k, v] of values) expect(has(readable(noGauge(x.html)), v), `${x.at}: ${k} ${v}`).toBe(false)
    // 판정: 두 보기가 늘 함께 있고, 고르기 전에는 아무것도 골라져 있지 않다
    for (const x of before(unguided)) { expect(x.html, x.at).not.toContain('checked=""'); expect((x.html.match(/\/> 양호</g) ?? []).length).toBe((x.html.match(/\/> 불량</g) ?? []).length) }
    // 찾는 법이 맞는지: 정답을 넣은 화면에서는 같은 방법으로 모두 찾는다
    for (const [k, v] of values) expect(lucky.some((x) => has(readable(noGauge(x.html)), v)), k).toBe(true)
  })
  test.each(NEXT)('%s: 안내 없음에는 없고 안내 있음에는 있다', (_n, found) => {
    for (const s of [unguided, lucky]) for (const x of before(s)) expect(found(x.html), x.at).toBe(false)
    expect(before(guided).some((x) => found(x.html))).toBe(true)
  })
  test.each(GUIDED_ONLY[task.taskId]!)('안내 있음 전용 문구: %s', (p) => {
    for (const s of [unguided, lucky]) for (const x of before(s)) expect(readable(x.html).includes(p), x.at).toBe(false)
    expect(guided.some((x) => readable(x.html).includes(p))).toBe(true)
  })
  test('산출식과 판정 기준이 없다. 안내 있음에는 처음부터, 안내 없음에는 처음 답을 다 저장한 뒤에 나온다(가-4)', () => {
    const FORMULA = /÷|sin ?α|큰 값 −|\d+ ?(%|m) ?(이내|이상|이하)|기준 (안이면|이하이면)/
    for (const s of [unguided, lucky]) { for (const x of before(s)) expect(readable(x.html).match(FORMULA)?.[0] ?? null, x.at).toBeNull(); expect(readable(s.at(-1)!.html)).toMatch(FORMULA) }
    expect(before(guided).some((x) => FORMULA.test(readable(x.html)))).toBe(true)
  })
  test('작업 목록 순서가 정답 순서와 다르다', () => {
    const order = (s: Shot[]) => { const t = readable(s.find((x) => x.at === '과제 받음')!.html.split('class="steps"')[1]!); return task.steps.map((q) => t.indexOf(q.instruction.replace(/>/g, '&gt;'))) }
    const sorted = (a: number[]) => a.every((v, i) => i === 0 || v > a[i - 1]!)
    expect(sorted(order(guided))).toBe(true); expect(sorted(order(unguided))).toBe(false)
  })
})
