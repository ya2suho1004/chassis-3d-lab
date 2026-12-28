// 실습장 화면 — 3D 장면 + HUD(도감·장비 카드·NPC 대화) + 과제 패널(TaskScreen) 연결
import type { RecordPayload } from '../domain/record'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import rawLayout from '../data/layout/layout.dev-provisional.json'
import type { SessionContext } from '../domain/record'
import { changeDisplayMode, type TaskRun } from '../domain/taskEngine'
import type { ApprovedTask } from '../domain/types'
import type { Repository } from '../records/repository'
import type { DeliveryEnvelope } from '../records/types'
import { BACKLASH_BENCH_ID, DISC_BENCH_ID, LabScene, type AvatarCue, type BacklashPractice, type DiscPractice } from '../scene/LabScene'
import { END_PLAY_BENCH_ID } from '../scene/EndPlayRig'
import { TONE_BENCH_ID } from '../scene/ToneWheelRig'
import { useEndPlayPractice } from './practice/EndPlayPractice'
import { useTonePractice } from './practice/TonePractice'
import { useThicknessPractice } from './practice/ThicknessPractice'
import { VerdictPick } from './practice/VerdictPick'
import { backlashTravel, checkBacklash, initialBacklashState, randomBacklashCase, type BacklashState } from '../scene/backlash'
import { checkRunout, randomDiscCase, type DiscControl } from '../scene/DiscRunout'
import { needleAngle } from '../scene/dialGauge'
import { closeKeyboard } from '../app/closeKeyboard'
import { fmtMm, loadPracticeSpec, PRACTICE_SPEC_SOURCE, practiceOkText, verdictFor, type Verdict } from '../app/practiceSpec'
import { eventsForStep, prefersReducedMotion, reactionsFor, type ReactionEvent } from '../app/reactions'
import { rigEvents, type RigLook } from '../app/feelEvents'
import { isPressTarget } from '../app/feelZones'
import { NPC_TAP_RADIUS, nextPulse, tapSpotOf, type TapPulse, type TapSpot } from '../scene/feel/tapPulse'
import { buildTrack, type ArrowTrack } from '../scene/feel/edgeArrow'
import { ARROW_PART_NAME, hudBoxes } from '../app/hudLayout'
import { addEffects, dropExpired, EMPTY_FX, nextExpiry, resetFxIfIdle, shouldNodBeforeResult, shouldPopOnDone, type Fx } from '../app/cozyState'
import { createFinishGate, type FinishGate } from '../app/finishGate'
import { DONE_LINE, NOD_LINE } from '../app/requests'
import { actionForStep, actionTarget, newCue } from '../scene/avatarActions'
import { brakeRigState } from '../scene/brakeRig'
import { turningRigState } from '../scene/turningRig'
import { layoutForEntry, loadSceneLayout, type LabelMode, type Pt } from '../scene/layoutModel'
import { playerZone, sameZone } from '../app/playerZone'
import { TaskScreen, type TaskContext } from './TaskScreen'
import { FeedbackBox } from './FeedbackBox'
import { saveBadge, type SaveState, type TakenOver } from '../app/saveRecovery'
import { Joystick, type MoveInput } from '../scene/Joystick'
import { NpcDialog, panelWorkOrder } from './NpcDialog'
import { Icon } from './Icon'
import { ProgressDots } from './ProgressDots'
import type { LabSound } from '../scene/sound'
import { useProgress } from '@react-three/drei'
import { SceneGuard } from './SceneGuard'
import { antialiasRequested, initialQuality, shouldAutoLower } from '../app/quality'
import { DEFAULT_VIEW, NPC_AIM, VIEW_LABEL, VIEW_MODES, type ViewMode } from '../scene/viewMode'
import { LayoutReviewPanel } from './LayoutReviewPanel'
import { LayoutSurveyPanel } from './LayoutSurveyPanel'
import { ChatPanel } from '../chat/ChatPanel'
import { createChatConversation } from '../chat/chatConversation'
import { AvatarScreen } from './AvatarScreen'
import { IntroArt } from './IntroArt'
import { tipsFor } from '../app/intro'
import { requestCopy } from '../app/requests'
import { chatTaskId, loadBadge, nextHighlightId, roamLine } from '../app/labGuide'
import { DEFAULT_PROFILE, nicknameOf, type AvatarProfile } from '../app/avatar'
import { addToCodex, loadCodex } from '../app/codexStore'
import { CodexWindow } from './CodexWindow'
import { useWindowKeys, WINDOW_LAYER } from './useWindowKeys'
import type { DifficultyMode } from '../domain/taskEngine'
import { chatStepIdFor } from '../app/stepDisplayOrder'
import { codeLabel } from '../app/session'

const NPC_RADIUS = 2.0
const PRACTICE_BENCHES = [DISC_BENCH_ID, BACKLASH_BENCH_ID, END_PLAY_BENCH_ID, TONE_BENCH_ID]
const baseLayout = loadSceneLayout(rawLayout)
const BASIS_LABEL: Record<string, string> = { measured: '실측', 'measured-partial': '부분 실측', sketch: '스케치 비례', assumption: '가정', teacher: '교사 답' }

/** 끄덕임 화면을 보여 주는 시간(카메라 이동 + 끄덕임 + 여유). 누르면 바로 넘어간다 */
const NOD_SCREEN_MS = 2300

/** 안내 줄용 장비 이름: 괄호 설명을 빼서 한 줄에 들어가게 한다(3D 이름표에는 전체 이름이 있다) */
const shortLabel = (label: string | undefined) => (label ?? '').replace(/\(.*\)/, '').trim()

/**
 * 목적지 방향 화살표가 다닐 띠(설계 2026-11-12 §4.5): 함께 떠 있는 HUD 부품(app/hudLayout.ts의 목록)의 자리를 재서 만든다.
 * 화살표 자신은 뺀다. 화면을 덮는 창(작업 목록·질문 창·대화)이 열려 있으면 화살표를 그리지 않으므로 재지 않는다.
 */
function measureTrack(root: HTMLElement | null): ArrowTrack | null {
  if (!root) return null
  const r = root.getBoundingClientRect()
  const boxes = hudBoxes(root).filter((b) => b.name !== ARROW_PART_NAME).map((b) => ({ x0: b.left - r.left, y0: b.top - r.top, x1: b.right - r.left, y1: b.bottom - r.top }))
  return buildTrack({ w: r.width, h: r.height }, boxes)
}

export function LabScreen({ sound, soundOn, onSoundChange, repo, noRecord = false, profile = DEFAULT_PROFILE, onProfileChange, session, task, mode, run, after = null, onEnd, onReceiveTask, onRunChange, onFinish, onTakenOver }: {
  /** 소리 엔진과 켬 상태(설계 2026-11-12 §4.7): App이 갖고 있어 결과 화면까지 이어진다. 교실에서 여러 대가 함께 켜지므로 처음엔 끔 */
  sound: LabSound
  soundOn: boolean
  onSoundChange: (on: boolean) => void
  repo: Repository
  /** 비기록 모드(설계 2026-11-02): repo는 메모리 저장소, AI 교관을 숨기고 "기록 안 됨"을 표시한다 */
  noRecord?: boolean
  /** 캐릭터 외모·닉네임(설계 2026-11-03). 화면 표시만 — 기록·서버·AI에는 없음 */
  profile?: AvatarProfile
  onProfileChange?: (p: AvatarProfile) => void
  /** 시작 화면에서 고른 도움 방식(과제 수령 전 챗봇 규칙에도 쓴다) */
  mode: DifficultyMode
  session: SessionContext
  task: ApprovedTask
  run: TaskRun | null
  /** 수행을 마친 뒤 둘러보기(설계 2026-11-16-debrief-and-free-roam 1-6): 그 수행이 통과했는지 중단했는지. run은 null이고 과제를 다시 받을 수 없다 */
  after?: 'completed' | 'aborted' | null
  /** 마치기(수행 뒤 둘러보기에서만 보임) = 예전 '다음 학생' */
  onEnd?: () => void
  onReceiveTask: () => Promise<string | null>
  onRunChange: (run: TaskRun) => void
  onFinish: (run: TaskRun, status: 'completed' | 'aborted', envelope: DeliveryEnvelope | null, saveError: string | null, payload?: RecordPayload | null) => void
  /** 다른 창이 이 수행을 이어받았거나 이미 끝냄 — 과제 패널이 저장하다 알게 된다(나-4) */
  onTakenOver?: (why: TakenOver) => void
}) {
  const layout = useMemo(() => layoutForEntry(baseLayout, session.vehicleEntryDirection), [session.vehicleEntryDirection])
  /** 학생이 지금 선 자리. 장면(Walker)이 매 화면 바꾼다 — 상태가 아니라서 걷는 동안 이 화면을 다시 그리지 않는다(나-21) */
  const posRef = useRef<Pt>(layout.studentStart)
  /** 선 자리에서 화면에 쓰이는 것(가까운 장비·연습대·교관 근처). 이 값이 바뀔 때만 다시 그린다 */
  const [zone, setZone] = useState(() => playerZone(layout, layout.studentStart, PRACTICE_BENCHES, NPC_RADIUS))
  const zoneRef = useRef(zone)
  const [moving, setMoving] = useState(false)
  const movingRef = useRef(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  /** 올려 둔 리프트(보기 전용 — 과제 기록·판정과 무관) */
  const [raisedLifts, setRaisedLifts] = useState<string[]>([])
  /** 도감(설계 2026-11-16 도감 창 §3-3): 들어올 때 이 기기에 남긴 그 코드의 목록으로 채운다. 기록 없이 하기는 읽지도 쓰지도 않는다(그 수행 동안만) */
  const [codex, setCodex] = useState<string[]>(() => (noRecord ? [] : loadCodex(session.anonymousStudentCode, layout.equipment.map((e) => e.id))))
  const [codexOpen, setCodexOpen] = useState(false)
  const codexNote = noRecord ? '기록 없이 하기라서 도감을 저장하지 않아요(이번에만 모아요).' : '이 기기에만 남고 연구 기록이나 서버로 보내지 않아요.'
  const [npcOpen, setNpcOpen] = useState(false)
  const [npcError, setNpcError] = useState<string | null>(null)
  /** 품질 단계(설계 07 §7-5): 터치 기기(태블릿·폰)는 '낮음'(실시간 그림자·화면 효과 끔, 해상도 1배 — 빛과 구운 바닥 그림자는 그대로)으로 시작, 교사·학생이 바꿀 수 있다 */
  // ?q=high|low로 고정할 수 있고(시험·시연), 처음 4초가 느리면 한 번 자동으로 낮춘다(app/quality.ts)
  const [quality0] = useState(() => initialQuality(typeof window !== 'undefined' ? window.location.search : '', typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches))
  const [lowSpec, setLowSpecRaw] = useState(quality0.low)
  const [antialias] = useState(() => typeof window !== 'undefined' && antialiasRequested(window.location.search))
  const userChoseQuality = useRef(false)
  const setLowSpec = (v: boolean) => { userChoseQuality.current = true; setLowSpecRaw(v) }
  const [qualityNote, setQualityNote] = useState<string | null>(null)
  const onFps = useCallback((fps: number) => {
    if (shouldAutoLower({ low: lowSpecRef.current, locked: quality0.locked, userChose: userChoseQuality.current, fps })) {
      setLowSpecRaw(true)
      setQualityNote('화면이 느려서 품질을 낮췄어요. 메뉴에서 바꿀 수 있어요.')
      setTimeout(() => setQualityNote(null), 6000)
    }
  }, [quality0.locked])
  const lowSpecRef = useRef(lowSpec)
  lowSpecRef.current = lowSpec
  /** 처음 불러오기 화면(모델·빛 파일). 한 번 끝나면 다시 띄우지 않는다. 20초가 지나도 안 끝나면 그냥 닫는다 */
  const { active: loadingActive, progress, errors: loadErrors } = useProgress()
  const [loadedOnce, setLoadedOnce] = useState(false)
  useEffect(() => { if (!loadingActive && progress >= 100) { const t = setTimeout(() => setLoadedOnce(true), 400); return () => clearTimeout(t) } }, [loadingActive, progress])
  // 로딩 화면 팁(설계 2026-11-03): 안내 없음이면 순서 팁 없음, 비기록이면 AI 팁 없음. 3초마다 바뀐다
  // 안내 없음에서는 정답 기준 '다음 단계'를 AI 교관에 보내지 않는다(순서 단서 차단, 요구 ST-04). 안내 있음은 그대로.
  const helpGuided = (run?.difficultyMode ?? mode) === 'guided'
  const chatStepId = chatStepIdFor(run?.difficultyMode ?? mode, run?.nextStepId)
  const tips = useMemo(() => tipsFor({ guided: mode === 'guided', aiAvailable: !noRecord }), [mode, noRecord])
  const [tipIdx, setTipIdx] = useState(() => Math.floor(Math.random() * 1000))
  useEffect(() => { if (loadedOnce) return; const t = setInterval(() => setTipIdx((i) => i + 1), 3000); return () => clearInterval(t) }, [loadedOnce])
  useEffect(() => { const t = setTimeout(() => setLoadedOnce(true), 20000); return () => clearTimeout(t) }, [])
  const sceneFailNote = noRecord ? '새로고침해 주세요.' : '새로고침해 주세요. 하던 과제는 같은 학번을 넣으면 이어서 할 수 있어요.'
  const loadNote = loadBadge({ loadedOnce, active: loadingActive, progress, errorCount: loadErrors.length })
  /** 첫 조작 안내(이 기기에서 한 번만) */
  const [guideOpen, setGuideOpen] = useState(() => { try { return localStorage.getItem('lab.guide.v1') !== 'seen' } catch { return true } })
  const closeGuide = () => { setGuideOpen(false); try { localStorage.setItem('lab.guide.v1', 'seen') } catch { /* 저장 못 해도 진행 */ } }
  /** null = 자동(둘러보기는 전체, 과제 중은 필요한 것만) */
  /** 교사 도구: 배치 눈검토 또는 실측 입력(과제 수령 전에만) */
  const [teacherTool, setTeacherTool] = useState<'review' | 'survey' | null>(null)
  const reviewOpen = teacherTool !== null
  const [reviewActiveId, setReviewActiveId] = useState<string | null>(null)
  const [labelChoice, setLabelChoice] = useState<LabelMode | null>(null)
  const moveRequestRef = useRef<Pt | null>(null)
  /** 걸어갈 곳을 정한다. talk가 참이면 도착해서 교관 대화를 연다. 다른 곳으로 가면 걷던 교관행 대화 예약은 취소된다(검토 M4) */
  const goTo = (p: Pt, talk = false) => { setTalkOnArrive(talk); moveRequestRef.current = p }
  /** 화면 방식: 게임(3D 꽉 찬 화면 + 겹친 정보, 기본) · 기본(3D 옆에 패널) */
  const [uiStyle, setUiStyle] = useState<'game' | 'classic'>('game')
  const joystickRef = useRef<MoveInput>({ x: 0, y: 0 })
  const [ctx, setCtx] = useState<TaskContext | null>(null)
  /** 저장 상태(D4) — 게임 화면·기본 화면을 오가며 과제 패널이 새로 붙어도 '저장 실패'가 '저장됨'으로 되돌아가지 않게 여기 둔다 */
  const saveStatusRef = useRef<SaveState>('saved')
  const onSaveStatus = useCallback((s: SaveState) => { saveStatusRef.current = s }, [])
  const onContext = useCallback((c: TaskContext) => setCtx(c), [])
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  /** 기록 창 자리(설계 2026-11-10). 과제 패널이 이 자리에 창을 그린다 */
  const [recordHost, setRecordHost] = useState<HTMLDivElement | null>(null)
  // AI 대화(E4): 게임·기본 화면이 패널을 따로 만들므로 대화는 여기 둔다. 수행 번호가 바뀌면 새로 시작한다(다음 학생에게 넘어가지 않음)
  const chatFor = useRef({ recordId: session.recordId, chat: createChatConversation() })
  if (chatFor.current.recordId !== session.recordId) chatFor.current = { recordId: session.recordId, chat: createChatConversation() }
  const chat = chatFor.current.chat
  const [menuOpen, setMenuOpen] = useState(false)
  const [avatarEdit, setAvatarEdit] = useState(false)
  const nickname = nicknameOf(profile)
  const studentLook = useMemo(() => ({ body: profile.body, hairStyle: profile.hairStyle, skin: profile.skin, hairColor: profile.hairColor, eye: profile.eye }), [profile])
  /** 멀리서 교관을 눌렀으면 걸어가서 도착하는 순간 대화를 연다 */
  const [talkOnArrive, setTalkOnArrive] = useState(false)
  /** 시점: 내려다보기 · 따라가기(기본, 잠정) · 내 눈으로(1인칭). 안내 있음·없음 조건에 똑같이 제공 */
  const [viewMode, setViewMode] = useState<ViewMode>(DEFAULT_VIEW)
  const nextView = () => setViewMode(VIEW_MODES[(VIEW_MODES.indexOf(viewMode) + 1) % VIEW_MODES.length] ?? 'overview')
  /** 1인칭 가운데 조준점이 가리키는 장비(교관은 NPC_AIM) */
  const [aimId, setAimId] = useState<string | null>(null)
  // 배경 소음은 실습장에 있는 동안에만 깔린다(소리를 켰을 때). 떠날 때는 이어지는 소리만 멈추고, 켬 상태는 결과 화면으로 이어진다
  useEffect(() => { sound.setAmbience(true); return () => { sound.setAmbience(false); sound.setRollers(false) } }, [sound])
  const toggleSound = () => onSoundChange(!soundOn)
  const onStep = useCallback(() => sound.step(), [sound])
  /** 손맛 반응(설계 2026-11-06 §5, 2026-11-12 §4): 이미 일어난 일에 대한 연출만. 연출마다 켠 차례 번호가 바뀌면 CSS 애니메이션을 다시 건다 */
  const [fx, setFx] = useState<Fx>(EMPTY_FX)
  // 연출은 정해진 시간이 지나면 끈다. CSS 움직임이 끝났다는 신호에 기대지 않는다 — 요소가 화면에 없으면 그 신호가 오지 않아 연출이 남았다가 뒤늦게 터진다.
  // 타이머가 조금 일찍 울려도 가장 먼저 꺼질 연출은 반드시 끄도록 시각을 at 이상으로 잡는다
  useEffect(() => {
    const at = nextExpiry(fx)
    if (at === null) return
    const t = setTimeout(() => {
      const now = Math.max(performance.now(), at)
      setFx((f) => dropExpired(f, now))
    }, Math.max(0, at - performance.now()))
    return () => clearTimeout(t)
  }, [fx])
  /** 누름 고리(3D): 장비나 교관을 누른 자리. 번호가 오르면 장면의 고리가 다시 퍼진다 */
  const [tapPulse, setTapPulse] = useState<TapPulse | null>(null)
  /** 반응을 내는 한 곳: 사건 → 규칙표 → 소리와 화면 연출. 규칙표는 사건 이름·움직임 줄이기·소리 켬만 받는다(설계 2026-11-12 §5-1). at은 장면에서 누른 자리다 */
  const fire = useCallback((ev: ReactionEvent, at?: TapSpot) => {
    const r = reactionsFor(ev, { reducedMotion: prefersReducedMotion(), sound: sound.enabled })
    for (const c of r.cues) sound.play(c.name, c.delay)
    if (at && r.effects.includes('tapRing')) setTapPulse((p) => nextPulse(p, at))
    const now = performance.now() // 상태 갱신 함수 안에서 시각을 읽지 않는다(갱신 함수는 두 번 돌 수 있다)
    setFx((f) => addEffects(f, r.effects, now))
  }, [sound])
  /** 보기용 리프트(정보 카드의 '리프트 올리기·내리기'): 누른 그 자리에서 사건을 낸다 */
  const toggleLift = (id: string) => { setRaisedLifts((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])); fire('bigLiftMove') }
  /** 단계를 마치면 학생 몸짓(보호구 쓰기·쪼그려 살펴보기·버튼 누르기) — 연출 전용 */
  const [avatarCue, setAvatarCue] = useState<AvatarCue | null>(null)
  const cuePrev = useRef<{ completed: string[]; off: string[] } | null>(null)
  const prevDoneRef = useRef(0)
  useEffect(() => {
    if (!run) { cuePrev.current = null; prevDoneRef.current = 0; setFx(resetFxIfIdle); return }
    const now = { completed: run.completedSteps, off: run.offProgress as string[] }
    const doneNow = run.completedSteps.length
    const advanced = shouldPopOnDone(prevDoneRef.current, doneNow)
    prevDoneRef.current = doneNow
    const step = newCue(cuePrev.current, now)
    cuePrev.current = now
    if (!step) return
    for (const ev of eventsForStep(step, advanced)) fire(ev)
    const action = actionForStep(step)
    if (!action) return
    const eqId = actionTarget(step, task.steps.find((st) => st.stepId === step)?.equipmentId ?? null)
    const eq = eqId ? layout.equipment.find((e) => e.id === eqId) : null
    setAvatarCue((c) => ({ action, seq: (c?.seq ?? 0) + 1, target: eq ? { x: eq.x, z: eq.z } : null }))
  }, [run, task, layout, fire])
  const ppe = !!run?.completedSteps.includes('ppe')
  /** 계기 화면 가까이 보기(조작부 근처, 과제 중) */
  const [closeUp, setCloseUp] = useState(false)
  /** 회전반경 측정판 가까이 보기(최소회전반경 과제, 차량 근처) — 좌·우 앞바퀴 */
  const [ttSide, setTtSide] = useState<'left' | 'right' | null>(null)
  /** 디스크 런아웃 연습(기록 없음, 값은 연습용) — 디스크 작업대 근처에서 연다 */
  const discCtl = useRef<DiscControl>({ spin: 0, angle: 0, travel: 0.5 })
  const [discCase, setDiscCase] = useState(() => randomDiscCase())
  const [discBezel, setDiscBezel] = useState(0)
  const [discOpen, setDiscOpen] = useState(false)
  const [discAnswer, setDiscAnswer] = useState('')
  const [discMsg, setDiscMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [discVerdict, setDiscVerdict] = useState<Verdict | null>(null)
  /** 연습 규정값(교사 화면에서 바꿈, 기본 0F) — 실습장에 들어올 때 읽는다 */
  const [spec] = useState(loadPracticeSpec)
  const discZero = () => { const deg = ((needleAngle(discCtl.current.travel) * 180) / Math.PI) % 360; setDiscBezel(deg) }
  const discNew = () => { setDiscCase(randomDiscCase()); discCtl.current.angle = 0; setDiscBezel(0); setDiscAnswer(''); setDiscVerdict(null); setDiscMsg(null) }
  const discCheck = () => {
    closeKeyboard() // 결과 글과 눈금판이 자판에 가려지지 않게(D63)
    const v = Number(discAnswer.replace(',', '.'))
    if (!discAnswer.trim() || !Number.isFinite(v)) return setDiscMsg({ ok: false, text: '숫자로 적어 주세요(예: 0.04).' })
    if (!checkRunout(v, discCase)) return setDiscMsg({ ok: false, text: '다시 읽어 보세요. 한 바퀴 돌리는 동안 가장 큰 값 − 가장 작은 값이에요.' })
    if (!discVerdict) return setDiscMsg({ ok: false, text: '측정값은 맞아요. 판정(양호·불량)도 골라 주세요.' })
    if (discVerdict !== verdictFor(v, spec.runoutMaxMm)) return setDiscMsg({ ok: false, text: '판정이 기준과 달라요. 적은 측정값을 규정값과 다시 비교하세요.' })
    setDiscMsg({ ok: true, text: practiceOkText('런아웃', v, discCase.tir, spec.runoutMaxMm, discVerdict) })
  }
  /** 차동기어 백래시 연습(기록 없음, 값은 연습용) — 차동기어 작업대 근처에서 연다 */
  const [blCase, setBlCase] = useState(() => randomBacklashCase())
  const blSt = useRef<BacklashState>(initialBacklashState(blCase))
  const blPushFrom = useRef(0)
  const [blBezel, setBlBezel] = useState(0)
  const [blOpen, setBlOpen] = useState(false)
  const [blHeld, setBlHeld] = useState(false)
  const [blAnswer, setBlAnswer] = useState('')
  const [blMsg, setBlMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [blVerdict, setBlVerdict] = useState<Verdict | null>(null)
  const blZero = () => { const deg = ((needleAngle(backlashTravel(blSt.current, blCase)) * 180) / Math.PI) % 360; setBlBezel(deg) }
  const blNew = () => { const c = randomBacklashCase(); setBlCase(c); blSt.current = { ...initialBacklashState(c), held: blHeld }; setBlBezel(0); setBlAnswer(''); setBlVerdict(null); setBlMsg(null) }
  const blToggleHeld = () => { const h = !blHeld; setBlHeld(h); blSt.current.held = h; setBlMsg(null) }
  const blCheck = () => {
    closeKeyboard()
    const v = Number(blAnswer.replace(',', '.'))
    if (!blAnswer.trim() || !Number.isFinite(v)) return setBlMsg({ ok: false, text: '숫자로 적어 주세요(예: 0.12).' })
    if (!checkBacklash(v, blCase)) return setBlMsg({ ok: false, text: '다시 읽어 보세요. 한쪽 끝까지 민 자리와 반대쪽 끝까지 민 자리의 차이예요.' })
    if (!blVerdict) return setBlMsg({ ok: false, text: '측정값은 맞아요. 판정(양호·불량)도 골라 주세요.' })
    if (blVerdict !== verdictFor(v, spec.backlashMaxMm)) return setBlMsg({ ok: false, text: '판정이 기준과 달라요. 적은 측정값을 규정값과 다시 비교하세요.' })
    setBlMsg({ ok: true, text: practiceOkText('백래시', v, blCase.bl, spec.backlashMaxMm, blVerdict) })
  }
  const blStop = () => {
    const st = blSt.current
    if (!st.push) return
    st.push = 0
    // 피니언을 안 잡고 밀어 기어가 같이 돌았으면 알려 준다
    if (!st.held && Math.abs(st.p - blPushFrom.current) > 1e-6) setBlMsg({ ok: false, text: '피니언까지 같이 돌아 바늘이 멈추지 않았어요. 이대로는 백래시를 읽을 수 없어요.' })
  }
  /** 수동변속기 입력축 엔드플레이·톤휠 간극(결정 D66)·디스크 두께(D72) 연습(기록 없음) — 상태와 창은 screens/practice/ */
  const [rangeOpen, setRangeOpen] = useState<'endPlay' | 'tone' | 'thickness' | null>(null)
  const endPlay = useEndPlayPractice(spec), tone = useTonePractice(spec), thickness = useThicknessPractice(spec)
  const pushHold = (dir: number) => ({
    onPointerDown: (ev: React.PointerEvent) => { (ev.target as HTMLElement).setPointerCapture?.(ev.pointerId); blPushFrom.current = blSt.current.p; blSt.current.push = dir },
    onPointerUp: blStop, onPointerCancel: blStop, onLostPointerCapture: blStop,
  })
  const spinHold = (dir: number) => ({
    onPointerDown: (ev: React.PointerEvent) => { (ev.target as HTMLElement).setPointerCapture?.(ev.pointerId); discCtl.current.spin = dir },
    onPointerUp: () => { discCtl.current.spin = 0 }, onPointerCancel: () => { discCtl.current.spin = 0 }, onLostPointerCapture: () => { discCtl.current.spin = 0 },
  })

  /** 장면이 걷는 동안 0.25초마다, 설 때 한 번 부른다 */
  const onMove = useCallback((p: Pt, m: boolean) => {
    const next = playerZone(layout, p, PRACTICE_BENCHES, NPC_RADIUS)
    if (!sameZone(zoneRef.current, next)) { zoneRef.current = next; setZone(next) }
    // 같은 값을 다시 넣으면 React가 이 화면을 한 번 더 부를 때가 있어 바뀔 때만 넣는다
    if (movingRef.current !== m) { movingRef.current = m; setMoving(m) }
    // 화면을 다시 그리지 않는 동안에도 화살표가 다닐 띠는 전처럼 다시 잰다(내려앉는 중인 카드처럼 그린 뒤에 자리가 바뀌는 것이 있다)
    arrowTrack.current = measureTrack(goalArrow.current?.parentElement ?? null)
  }, [layout])
  // 연습 작업대가 나란해 둘 이상 가까우면 가장 가까운 쪽 버튼만 보인다(practiceNear)
  const { nearIds, practiceNear, nearNpc } = zone
  const discNear = practiceNear === DISC_BENCH_ID
  const blNear = practiceNear === BACKLASH_BENCH_ID
  const practicing = discOpen || blOpen || rangeOpen !== null
  const panelNear = nearIds.some((id) => layout.equipment.find((e) => e.id === id)?.kind === 'panel')
  const selected = layout.equipment.find((e) => e.id === selectedId) ?? null
  /** 다음 단계 장비 강조 — 안내 있음일 때만(app/labGuide) */
  const requiredNow = nextHighlightId(run)
  /** 목적지 방향 화살표(안내 있음): 요소와 띠. 띠는 화살표가 그려져 있을 때, 화면을 다시 그릴 때와 창 크기가 바뀔 때만 잰다 — 3D의 매 화면마다 재지 않는다 */
  // 다시 그릴 때마다 재는 까닭: HUD 자리를 바꾸는 값(선택, 가까운 장비, 안내 글, 알림 …)을 의존 목록으로 적다가 하나라도 빠뜨리면 띠가 낡아 화살표가 HUD와 겹친다.
  // 재는 비용은 작다 — CPU를 12배 늦춘 헤드리스 크롬에서 한 번에 0.24~0.43 ms(보이는 HUD 상자 7개, 2026-11-12 측정)
  const goalArrow = useRef<HTMLDivElement>(null)
  const arrowTrack = useRef<ArrowTrack | null>(null)
  const [, setResized] = useState(0)
  useEffect(() => { const on = () => setResized((n) => n + 1); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on) }, [])
  useLayoutEffect(() => { arrowTrack.current = measureTrack(goalArrow.current?.parentElement ?? null) })
  const displayMode = run?.displayMode ?? 'threeD'
  /** 이름표: 게임 화면 기본은 '가까운 것만'(먼 작동 장비는 ◆), 기본 화면은 둘러보기 전체·과제 중 필요한 것만 */
  const labelMode: LabelMode = labelChoice ?? (uiStyle === 'game' ? 'near' : run ? 'focus' : 'all')
  const rig = useMemo(() => brakeRigState(run, session.vehicleEntryDirection), [run, session.vehicleEntryDirection])
  /** 제동 장치의 보이는 움직임(리프트 판·차량 이동·제동) → 사건. 과제를 막 받았거나 이어 하기로 돌아온 순간에는 내지 않는다(설계 2026-11-12 §4.2) */
  const rigPrev = useRef<RigLook | null>(null)
  useEffect(() => {
    if (!run) { rigPrev.current = null; return }
    const evs = rigEvents(rigPrev.current, rig)
    rigPrev.current = rig
    for (const ev of evs) fire(ev)
  }, [run, rig, fire])
  // 롤러 회전음은 사건이 아니라 '도는 동안'이라는 상태를 따른다. 측정값이 무엇이든 같은 소리다
  useEffect(() => { sound.setRollers(rig.rollersSpinning) }, [sound, rig.rollersSpinning])
  const turning = useMemo(() => turningRigState(run), [run])
  const turningNear = run?.task.taskId === 'min-turning-radius' && nearIds.includes('min-turning-radius-01')
  /** 계기·측정판 가까이 보기 중이면 걷기·연습 버튼을 숨긴다 */
  const viewing = closeUp || ttSide !== null
  /** 기록 창이 열려 있으면 걷기·행동 버튼·알림을 멈춘다(설계 2026-11-10 §3.3) */
  const recording = !!ctx?.recordOpen
  /** 목록에서 연 창이면 닫힐 때 목록을 다시 연다 */
  const reopenDrawer = useRef(false)
  useEffect(() => {
    if (recording) {
      joystickRef.current = { x: 0, y: 0 }
      setTalkOnArrive(false) // 교관에게 걸어가던 걸음은 취소됐다(창 위로 대화가 뜨지 않게)
      setNpcOpen(false) // 멀리서 누른 교관 말풍선이 창을 덮지 않게
      if (drawerOpen) { reopenDrawer.current = true; setDrawerOpen(false) }
    } else if (reopenDrawer.current) {
      reopenDrawer.current = false
      setDrawerOpen(true)
    }
  }, [recording]) // eslint-disable-line react-hooks/exhaustive-deps -- 창이 열리고 닫힐 때만
  /** 기록 창 머리의 AI 질문: 질문 창을 열고 초점을 그 닫기 단추로(화면 키보드는 띄우지 않음) */
  const askAiFromRecord = () => { setChatOpen(true); setTimeout(() => document.querySelector<HTMLElement>('.g-chat .g-x')?.focus({ preventScroll: true }), 50) }
  /** 질문 창 닫기: 기록 창 위에서 열었으면 창 머리의 AI 질문 단추로 초점을 돌린다(Esc·Tab이 창 안에 머물게) */
  const closeChat = () => { setChatOpen(false); if (recording) setTimeout(() => document.querySelector<HTMLElement>('.g-record .rec-ai')?.focus({ preventScroll: true }), 0) }

  /** 떠 있는 창의 키보드 규칙(나-19): Esc는 닫기 단추와 같은 함수를 부른다 */
  const closeDisc = () => { discCtl.current.spin = 0; setDiscOpen(false) }
  const closeBacklash = () => { blSt.current.push = 0; setBlOpen(false) }
  const closeRange = () => { (rangeOpen === 'endPlay' ? endPlay : rangeOpen === 'tone' ? tone : thickness).stop(); setRangeOpen(null) }
  const menuKeys = useWindowKeys({ layer: WINDOW_LAYER.menu, onClose: () => setMenuOpen(false), focus: null }) // 초점은 닫기 단추이기도 한 ☰에 그대로
  const gaugeKeys = useWindowKeys({ layer: WINDOW_LAYER.gauge, onClose: () => setCloseUp(false), focus: 'self', trap: false })
  const dialKeys = useWindowKeys({ layer: WINDOW_LAYER.dial, onClose: () => setTtSide(null), focus: 'button:last-child' })
  const discKeys = useWindowKeys({ layer: WINDOW_LAYER.practice, onClose: closeDisc, focus: '.g-x' })
  const blKeys = useWindowKeys({ layer: WINDOW_LAYER.practice, onClose: closeBacklash, focus: '.g-x' })
  const rangeKeys = useWindowKeys({ layer: WINDOW_LAYER.practice, onClose: closeRange, focus: '.g-x' })
  const drawerKeys = useWindowKeys({ layer: WINDOW_LAYER.drawer, onClose: () => setDrawerOpen(false), focus: '.g-x', open: drawerOpen })
  const chatKeys = useWindowKeys({ layer: WINDOW_LAYER.chat, onClose: closeChat, focus: '.g-x', open: chatOpen })
  const guideKeys = useWindowKeys({ layer: WINDOW_LAYER.guide, onClose: closeGuide, focus: 'button' })
  const avatarKeys = useWindowKeys({ layer: WINDOW_LAYER.avatar, onClose: () => setAvatarEdit(false), focus: 'h1' })
  const nodKeys = useWindowKeys({ layer: WINDOW_LAYER.dialog, onClose: () => finishNow(), focus: '.g-bubble' }) // 단추가 '결과 보기' 하나뿐이라 Esc도 그것과 같다

  /** 가까이 보기·연습·기록 창이 열린 동안에는 장면 누름에 반응하지 않는다 — 답을 읽고 적는 곳은 조용하다(설계 2026-11-12 §5-3·§5-9). 고르기와 도감 등록은 그대로 한다 */
  const sceneQuiet = viewing || practicing || recording
  const selectEquipment = (id: string | null) => {
    setSelectedId(id)
    if (!id) return
    const e = layout.equipment.find((x) => x.id === id)
    if (!sceneQuiet) fire('sceneTap', e ? tapSpotOf(e) : undefined)
    if (!codex.includes(id)) { setCodex([...codex, id]); if (!noRecord) addToCodex(session.anonymousStudentCode, id); if (!sceneQuiet) fire('codexNew') }
  }
  /** 도감 창(설계 2026-11-16): 조용한 때(가까이 보기·연습·기록 창)에는 열지 않는다. 열고 닫기는 사건을 내지 않는다(버튼 누름 느낌만).
   *  열 때 기록 창을 열 때처럼 걷던 입력과 교관에게 걸어가던 대화 예약을 거두고, 뒤의 창(메뉴·교관 말풍선·작업 목록·AI 질문 창)을 닫는다 —
   *  화면 낭독기가 뒤 내용에 닿지 않게. 화면 상태만 바꾼다(과제 패널·질문 대화는 붙은 채 숨겨질 뿐이라 진행·기록은 그대로) */
  const openCodex = () => {
    if (sceneQuiet) return
    joystickRef.current = { x: 0, y: 0 }
    setTalkOnArrive(false)
    setMenuOpen(false); setNpcOpen(false); setDrawerOpen(false); setChatOpen(false)
    setCodexOpen(true)
  }
  const closeCodex = () => setCodexOpen(false)
  /** 교관을 눌렀다(3D에서 누르거나 1인칭 조준 버튼으로): 장면 누름 사건 */
  const tapNpc = () => { if (!sceneQuiet) fire('sceneTap', { x: layout.npc.x, z: layout.npc.z, r: NPC_TAP_RADIUS }) }
  /** '도감에 등록' 꼬리표: 둘러보기에서, 방금 등록한 그 장비의 카드에만 */
  const chipOn = !!fx.on.codexChip && !run && !!selected && codex[codex.length - 1] === selected.id
  const toggleDisplay = () => {
    if (!run) return
    const r = changeDisplayMode(run, displayMode === 'threeD' ? 'diagram' : 'threeD', 'userChoice')
    if (r.outcome === 'confirmed') onRunChange(r.run)
  }
  const npcSpot = { x: layout.npc.x - 1.0, z: layout.npc.z }
  useEffect(() => { if (talkOnArrive && nearNpc && !moving) { setTalkOnArrive(false); setNpcOpen(true) } }, [talkOnArrive, nearNpc, moving])

  /** 검사 통과 끄덕임(설계 §4): 기록 저장이 끝난 뒤 결과 화면으로 가기 전 잠깐 교관이 고개를 끄덕인다. 화면 전환만 늦추고 기록과 무관하다 */
  type Finished = Parameters<typeof onFinish>
  // 결과 화면으로는 딱 한 번만 넘긴다(독립 검토 1번): 끄덕임 중 교관을 다시 눌러 검사·중단을 또 해도,
  // 말풍선과 타이머가 겹쳐도 첫 요청만 간다. onFinish는 최신 것을 쓴다.
  const onFinishRef = useRef(onFinish)
  onFinishRef.current = onFinish
  const gateRef = useRef<FinishGate<Finished> | null>(null)
  if (!gateRef.current) gateRef.current = createFinishGate<Finished>((...a) => onFinishRef.current(...a))
  const gate = gateRef.current
  const [nodding, setNodding] = useState(false)
  const finishNow = () => { if (gate.complete()) setNodding(false) }
  const onGameFinish = (...a: Finished) => {
    const nod = shouldNodBeforeResult({ status: a[1], saveError: a[3], nearNpc, reducedMotion: prefersReducedMotion() })
    if (gate.request(a, nod) !== 'nod') return
    setNpcOpen(false); setDrawerOpen(false); setChatOpen(false)
    setNodding(true)
  }
  useEffect(() => {
    if (!nodding) return
    const t = setTimeout(finishNow, NOD_SCREEN_MS)
    return () => clearTimeout(t)
  }, [nodding]) // eslint-disable-line react-hooks/exhaustive-deps
  // 끄덕임 대사가 뜨면 키보드·화면 낭독기 초점을 말풍선으로 옮긴다(독립 검토 6번)
  const nodBtnRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => { if (nodding) nodBtnRef.current?.focus({ preventScroll: true }) }, [nodding])

  const gameUi = uiStyle === 'game' && displayMode === 'threeD' && !reviewOpen
  // 게임 화면과 기본 화면·도식을 오가면 3D 장면이 새로 만들어지고 학생은 시작점(교관 옆)으로 돌아간다. 앞 장면에서 카메라를 쥐던 상태(교관 대화·가까이 보기·연습)를
  // 바뀌는 순간 모두 푼다. 남으면 새 장면이 뜨자마자 그 카메라가 켜져 학생이 숨고, 닫은 뒤 벽을 비춘다. 효과로 풀면 새 장면이 옛 상태로 한 번 만들어지므로 그리는 중에 푼다
  const [sceneUi, setSceneUi] = useState(gameUi)
  if (sceneUi !== gameUi) {
    setSceneUi(gameUi)
    setNpcOpen(false)
    setTalkOnArrive(false)
    setCloseUp(false)
    setTtSide(null)
    setDiscOpen(false)
    setBlOpen(false)
    setRangeOpen(null)
  }
  // 소리는 소리 버튼이 있는 게임 화면(3D)에서만 난다. 기본 화면·도식 모드로 가면 끄고, 돌아와도 꺼진 채로 둔다(설계 2026-11-12 §4.7)
  useEffect(() => { if (!gameUi && soundOn) onSoundChange(false) }, [gameUi, soundOn, onSoundChange])
  if (gameUi) {
    const navTargets = layout.equipment.filter((e) => e.interactive && e.accessPoint)
    const talking = (npcOpen || !!nodding) && nearNpc
    const discPractice: DiscPractice = { ctl: discCtl, disc: discCase, bezelDeg: discBezel, open: discOpen && !talking }
    const backlashPractice: BacklashPractice = { st: blSt, bl: blCase, bezelDeg: blBezel, held: blHeld, open: blOpen && !talking }
    return (
      <main className={`game wa ${talking ? 'talking' : ''}`} onClickCapture={(e) => { if (isPressTarget(e.target instanceof Element ? e.target : null)) fire('uiPress') }}>
        <div className="g-canvas">
          <SceneGuard note={sceneFailNote}>
          <LabScene layout={layout} start={layout.studentStart} selectedId={selectedId} highlightIds={requiredNow ? [requiredNow] : []} lowSpec={lowSpec} antialias={antialias} raisedLiftIds={raisedLifts}
            joystickRef={joystickRef} npcTalking={talking} npcNod={!!nodding} viewMode={viewMode} posRef={posRef} onAim={setAimId}
            glowIds={aimId && aimId !== NPC_AIM ? [...nearIds, aimId] : nearIds} onStep={onStep} tapPulse={tapPulse} goalArrow={goalArrow} arrowTrack={arrowTrack}
            panelReadout={run ? ctx?.panel ?? null : null} panelCloseUp={closeUp && !talking} onFps={onFps}
            avatarCue={avatarCue} ppe={ppe} studentLook={studentLook} discPractice={discPractice} backlashPractice={backlashPractice} endPlayPractice={{ ...endPlay.scene, open: rangeOpen === 'endPlay' && !talking }} tonePractice={{ ...tone.scene, open: rangeOpen === 'tone' && !talking }} thicknessPractice={{ ...thickness.scene, open: rangeOpen === 'thickness' && !talking }} turning={turning} turntableCloseUp={talking ? null : ttSide}
            onSelectEquipment={selectEquipment} onNpcTap={() => { tapNpc(); if (!gate.closed) setNpcOpen(true) }} onMove={onMove} moveRequestRef={moveRequestRef} rig={rig} labelMode={labelMode} holdStill={recording || codexOpen} studentName={nickname} />
          </SceneGuard>
        </div>
        {/* 목적지 방향 화살표(안내 있음): 걷기 조작이 되는 상태에서만 그린다. 자리와 방향은 3D 쪽(GoalBeacon)이 매 화면 정한다.
            key: GoalBeacon이 style을 직접 바꾸므로, 기본 화면으로 바뀔 때 React가 이 요소를 과제 칸(.labgrid)으로 돌려 쓰면 과제 칸이 안 보이게 된다 */}
        {requiredNow && !talking && !viewing && !practicing && !recording && !drawerOpen && !chatOpen && <div key="goal-arrow" ref={goalArrow} className="g-goalarrow" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 4l15 8-15 8 4-8z" fill="currentColor" /></svg></div>}

        {!talking && (
          <>
            <div className="g-status" data-feel="press">
              {/* 화면 낭독용 알림 칸: 늘 있고 글자만 들어왔다 나간다(카드와 함께 새로 생기는 알림 칸은 읽히지 않는 일이 많다) */}
              <span className="sr-only" role="status">{chipOn ? '도감에 등록' : ''}</span>
              <div className="g-badgecol">
              <div className="g-badge"><b className="g-nick">{nickname}</b>{noRecord ? <b className="g-norec">기록 안 됨</b> : <span>{session.anonymousStudentCode}</span>}{run && ctx && (() => {
                const sb = saveBadge(ctx.saveStatus, noRecord)
                return sb && sb.tone !== 'bad' ? <span className={`g-save ${sb.tone}`}>{sb.text}</span> : null
              })()}<button className="g-codexbtn" aria-haspopup="dialog" disabled={sceneQuiet} onClick={openCodex}><span key={fx.on.codexPop?.seq ?? 'codex'} className={`g-codex ${fx.on.codexPop ? 'pop' : ''}`}>도감 {codex.length}/{layout.equipment.length}</span></button>{run && <span>안전 위반 {run.safetyViolationCount}</span>}{ppe && <span key={fx.on.sparkle?.seq ?? 'ppe'} className={`g-ppe ${fx.on.sparkle ? 'spark' : ''}`}>보호구 착용</span>}</div>
              {/* 저장 실패(D4)는 배지 아래 줄에 따로 — 배지가 길어져 오른쪽 의뢰 카드와 겹치지 않게 */}
              {run && ctx && saveBadge(ctx.saveStatus, noRecord)?.tone === 'bad' && <button className="g-save bad" role="alert" onClick={ctx.retrySave}>저장 실패 · 다시 저장</button>}
              </div>
              <button className="g-view" onClick={nextView} aria-label={`시점 바꾸기(지금 ${VIEW_LABEL[viewMode]})`}><Icon name="camera" /> {VIEW_LABEL[viewMode]}</button>
              <button className="g-icon" data-feel="none" aria-label={soundOn ? '소리 끄기' : '소리 켜기'} aria-pressed={soundOn} onClick={toggleSound}><Icon name={soundOn ? 'soundOn' : 'soundOff'} size={22} /></button>
              <button className="g-icon" aria-label="메뉴" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>☰</button>
              {menuOpen && (
                <div className="g-menu" role="menu" ref={menuKeys}>
                  {after && <button onClick={() => { setMenuOpen(false); onEnd?.() }}>마치기</button>}
                  <button onClick={() => { setAvatarEdit(true); setMenuOpen(false) }}>캐릭터 다시 꾸미기</button>
                  <button onClick={() => { setGuideOpen(true); setMenuOpen(false) }}>조작 안내 다시 보기</button>
                  <button onClick={() => setLabelChoice(labelMode === 'all' ? 'near' : 'all')}>{labelMode === 'all' ? '이름표 가까운 것만' : '이름표 모두 보기'}</button>
                  <label className="g-check"><input type="checkbox" checked={lowSpec} onChange={(e) => setLowSpec(e.target.checked)} /> 품질 낮음(태블릿)</label>
                  {run && <button onClick={toggleDisplay}>도식 모드로</button>}
                  <button onClick={() => { setUiStyle('classic'); setMenuOpen(false) }}>기본 화면(패널)으로</button>
                  {!run && !after && <button onClick={() => { setUiStyle('classic'); setTeacherTool('review'); setMenuOpen(false) }}>배치 눈검토(교사)</button>}
                  {!run && !after && <button onClick={() => { setUiStyle('classic'); setTeacherTool('survey'); setMenuOpen(false) }}>실측 입력(교사)</button>}
                  <p className="small">실제 실습장과 배치가 다를 수 있어요.</p>
                </div>
              )}
            </div>

            {!practicing && !ttSide && <div className="g-quest">
              <div className="g-quest-title">{run ? '오늘의 의뢰' : '실습장 둘러보기'}</div>
              {run && <p className="g-req">“{requestCopy(run.task.taskId).complaint}” <span className="g-req-task">{task.title}</span></p>}
              {!run && <p>{roamLine(after)}</p>}
              {run?.task.taskId === 'min-turning-radius' && <p className="g-order">작업지시서: <b>{run.task.measurement.turnDirection === 'left' ? '좌회전' : '우회전'}</b> · 축거 L {run.task.measurement.wheelbaseM} m · r {run.task.measurement.kingpinOffsetM} m</p>}
              {run && ctx?.next && <p className="g-next">▶ {ctx.next.num}. {ctx.next.text}</p>}
              {run && ctx && !ctx.guided && <p>작업 순서는 목록에서 직접 고르세요(안내 없음).</p>}
              {run && ctx && <ProgressDots done={ctx.doneCount} total={ctx.total} pop={!!fx.on.checkPop} />}
              <div className="g-quest-btns" data-feel="press">
                {after && <button className="primary" onClick={() => onEnd?.()}>마치기</button>}
                {run && <button onClick={() => setDrawerOpen(true)}>작업 목록</button>}
                <button onClick={() => goTo(npcSpot, true)}>교관에게</button>
                {navTargets.map((e) => <button key={e.id} onClick={() => goTo(e.accessPoint!)}>{e.label.replace(/\(.*\)/, '').trim()}</button>)}
              </div>
            </div>}

            {/* 작업 목록이 열려 있으면 알림은 목록 안 안내로 보인다(이 알림은 목록 뒤에 가려진다) */}
            {ctx?.shown && !drawerOpen && !recording && (
              <FeedbackBox className={`g-toast feedback ${ctx.shown.kind}`} shown={ctx.shown} onClose={ctx.clearShown}
                onFocusItem={(id) => ctx?.openRecordFor(id)} onFix={(id) => ctx?.openRecordFor(id)} />
            )}

            {/* 디스크 작업대는 연습이 둘이라 단추를 쌓는다. 장비 설명 카드보다 앞에 두어야 카드가 그 위로 비켜선다(styles.css) */}
            {!practicing && !viewing && !recording && discNear && (
              <div className="g-gaugestack">
                <button className="g-gaugebtn" data-feel="press" onClick={() => { setDiscOpen(true); setDiscMsg(null) }}><Icon name="look" /> 디스크 런아웃 연습</button>
                <button className="g-gaugebtn" data-feel="press" onClick={() => setRangeOpen('thickness')}><Icon name="look" /> 디스크 두께 연습</button>
              </div>
            )}

            {selected && (
              <div className="g-info" data-feel="press">
                <button className="g-x" aria-label="닫기" onClick={() => setSelectedId(null)}>✕</button>
                <b>{selected.label}</b>
                {chipOn && <span key={fx.on.codexChip?.seq} className="g-chip" aria-hidden="true">도감에 등록</span>}
                <p>{selected.info}</p>
                {selected.kind === 'lift' && <p><button onClick={() => toggleLift(selected.id)}>{raisedLifts.includes(selected.id) ? '리프트 내리기' : '리프트 올리기'}</button> <span className="small">보기 전용(기록 없음). 실제로는 올리기 전 주변 확인, 올린 뒤 안전 고리.</span></p>}
              </div>
            )}

            <div className="g-hud" hidden={practicing || viewing || recording}>{moving ? '이동 중…' : nearIds.length ? `근처: ${nearIds.map((id) => shortLabel(layout.equipment.find((e) => e.id === id)?.label)).join(', ')}` : viewMode === 'first' ? '왼쪽 조이스틱으로 걷기 · 화면을 끌어 둘러보기 · 가운데 점을 장비에 맞추기' : '왼쪽 조이스틱이나 바닥을 눌러 이동 · 끌어서 화면 돌리기'}</div>

            {viewMode === 'first' && <div className={`g-reticle ${aimId ? 'on' : ''}`} aria-hidden />}
            {viewMode === 'first' && aimId && (
              <button className="g-aim" onClick={() => { if (aimId === NPC_AIM) { tapNpc(); setNpcOpen(true) } else selectEquipment(aimId) }}>
                {aimId === NPC_AIM ? <><Icon name="talk" /> 교관과 대화</> : <><Icon name="look" /> {layout.equipment.find((e) => e.id === aimId)?.label.replace(/\(.*\)/, '').trim() ?? ''} 살펴보기</>}
              </button>
            )}

            {!viewing && !practicing && !recording && !codexOpen && <Joystick input={joystickRef} />}
            {run && !viewing && !recording && panelNear && <button className="g-gaugebtn" data-feel="press" onClick={() => setCloseUp(true)}><Icon name="gauge" /> 계기 보기</button>}
            {run && !viewing && !practicing && !recording && turningNear && <button className="g-gaugebtn" data-feel="press" onClick={() => setTtSide('left')}><Icon name="gauge" /> 측정판 보기</button>}
            {discOpen && (
              <div className="g-practice" role="dialog" aria-label="디스크 런아웃 연습" ref={discKeys}>
                <div className="g-practice-head"><b>디스크 런아웃 연습</b><span className="small">기록 없음 · 연습용 값(실측 아님)</span><button className="g-x" aria-label="연습 닫기" onClick={closeDisc}>✕</button></div>
                <p className="small">디스크를 천천히 돌려 바늘이 가장 작게 가는 곳에서 영점을 맞추고, 다시 한 바퀴 돌리며 가장 크게 가는 값(런아웃)을 읽어 적어요. 1눈금 = 0.01 mm.</p>
                <p className="g-spec">규정값(정비 한계): 런아웃 {fmtMm(spec.runoutMaxMm)} mm 이하 · {PRACTICE_SPEC_SOURCE}</p>
                <div className="g-practice-row">
                  <button {...spinHold(1)}>⟳ 누르는 동안 돌리기</button>
                  <button {...spinHold(-1)}>⟲ 반대로</button>
                  <button onClick={discZero}>영점 맞추기</button>
                </div>
                <div className="g-practice-row">
                  <label>런아웃 <input inputMode="decimal" value={discAnswer} onChange={(e) => setDiscAnswer(e.target.value)} placeholder="0.00" aria-label="런아웃(mm)" /> mm</label>
                  <VerdictPick value={discVerdict} onPick={(v) => { setDiscVerdict(v); setDiscMsg(null) }} />
                  <button className="primary" onClick={discCheck}>확인</button>
                  <button onClick={discNew}>새 디스크</button>
                </div>
                {discMsg && <p className={discMsg.ok ? 'ok' : 'bad'}>{discMsg.text}</p>}
              </div>
            )}
            {!practicing && !viewing && !recording && blNear && <button className="g-gaugebtn" data-feel="press" onClick={() => { setBlOpen(true); setBlMsg(null) }}><Icon name="look" /> 차동기어 백래시 연습</button>}
            {blOpen && (
              <div className="g-practice" role="dialog" aria-label="차동기어 백래시 연습" ref={blKeys}>
                <div className="g-practice-head"><b>차동기어 백래시 연습</b><span className="small">기록 없음 · 연습용 값(실측 아님)</span><button className="g-x" aria-label="연습 닫기" onClick={closeBacklash}>✕</button></div>
                <p className="small">게이지는 링기어 이빨의 바깥쪽 끝에, 이빨 면과 직각으로 대 두었어요. 링기어를 한쪽 끝까지 밀었다가 반대쪽 끝까지 밀어, 바늘이 오간 폭(백래시)을 적어요. 1눈금 = 0.01 mm.</p>
                <p className="g-spec">규정값(정비 한계): 백래시 {fmtMm(spec.backlashMaxMm)} mm 이하 · {PRACTICE_SPEC_SOURCE}</p>
                <div className="g-practice-row">
                  <button {...pushHold(-1)}>◀ 누르는 동안 밀기</button>
                  <button {...pushHold(1)}>밀기 ▶</button>
                  <button aria-pressed={blHeld} className={blHeld ? 'on' : ''} onClick={blToggleHeld}><Icon name="wrench" /> {blHeld ? '피니언 잡음' : '피니언 잡기'}</button>
                  <button onClick={blZero}>영점 맞추기</button>
                </div>
                <div className="g-practice-row">
                  <label>백래시 <input inputMode="decimal" value={blAnswer} onChange={(e) => setBlAnswer(e.target.value)} placeholder="0.00" aria-label="백래시(mm)" /> mm</label>
                  <VerdictPick value={blVerdict} onPick={(v) => { setBlVerdict(v); setBlMsg(null) }} />
                  <button className="primary" onClick={blCheck}>확인</button>
                  <button onClick={blNew}>새 기어</button>
                </div>
                {blMsg && <p className={blMsg.ok ? 'ok' : 'bad'}>{blMsg.text}</p>}
              </div>
            )}
            {!practicing && !viewing && !recording && practiceNear === END_PLAY_BENCH_ID && <button className="g-gaugebtn" data-feel="press" onClick={() => setRangeOpen('endPlay')}><Icon name="look" /> 엔드플레이 연습</button>}
            {!practicing && !viewing && !recording && practiceNear === TONE_BENCH_ID && <button className="g-gaugebtn" data-feel="press" onClick={() => setRangeOpen('tone')}><Icon name="look" /> 톤휠 간극 연습</button>}
            {rangeOpen === 'endPlay' && endPlay.panel(closeRange, rangeKeys)}
            {rangeOpen === 'tone' && tone.panel(closeRange, rangeKeys)}
            {rangeOpen === 'thickness' && thickness.panel(closeRange, rangeKeys)}
            {closeUp && !recording && <button className="g-gaugebtn on" ref={gaugeKeys} onClick={() => setCloseUp(false)}>✕ 계기 닫기</button>}
            {ttSide && (
              <div className="g-ttbar" role="group" aria-label="측정판 보기" ref={dialKeys}>
                <button className={ttSide === 'left' ? 'on' : ''} aria-pressed={ttSide === 'left'} onClick={() => setTtSide('left')}>◀ 좌측 바퀴</button>
                <button className={ttSide === 'right' ? 'on' : ''} aria-pressed={ttSide === 'right'} onClick={() => setTtSide('right')}>우측 바퀴 ▶</button>
                <button onClick={() => setTtSide(null)}>✕ 닫기</button>
              </div>
            )}
            {!practicing && !ttSide && !noRecord && !recording && <button className="g-chatbtn" data-feel="press" onClick={() => setChatOpen(true)}><Icon name="talk" /> AI 교관에게 질문</button>}

            {!ttSide && !recording && <div className="g-actions" data-feel="press">
              {run && ctx?.nextActions.map((a) => <button key={a.key} className={`g-act ${a.cls ?? ''}`} onClick={a.onClick}>{a.label}</button>)}
              {run && <button className="g-act small" onClick={() => ctx?.hint()}>힌트</button>}
            </div>}
          </>
        )}

        {!loadedOnce && (
          <div className="g-loading" role="status" aria-live="polite">
            <IntroArt phase="open" dim />
            <b>실습장 준비 중…</b>
            <div className="g-bar"><span style={{ width: `${Math.round(progress)}%` }} /></div>
            <small>{Math.round(progress)}% · 처음 한 번만 조금 걸려요</small>
            <p className="g-tip"><b>TIP</b>{tips[tipIdx % tips.length]}</p>
          </div>
        )}
        {loadedOnce && guideOpen && !talking && !recording && !codexOpen && (
          <div className="g-guide" role="dialog" aria-label="조작 안내" ref={guideKeys}>
            <b>조작 안내</b>
            <ul>
              <li><Icon name="joystick" /> 왼쪽 조이스틱(키보드 W·A·S·D) 또는 바닥을 눌러 걷기</li>
              <li><Icon name="drag" /> 화면을 끌어 둘러보기</li>
              <li><Icon name="camera" /> 왼쪽 위 버튼으로 시점 바꾸기(내 눈으로 보면 가운데 점으로 장비를 살펴봄)</li>
              <li><Icon name="wrench" /> 장비를 누르면 설명, 교관에게 가면 과제</li>
            </ul>
            <button className="primary" onClick={closeGuide}>알겠어요</button>
          </div>
        )}
        {qualityNote && <div className="g-note" role="status">{qualityNote}</div>}
        {loadNote && <div className="g-loadnote" role="status" aria-live="polite">{loadNote}</div>}

        {/* 과제 패널은 늘 붙여 두고(상태·자동 저장 유지) 서랍으로만 열고 닫는다 */}
        {run && (
          <aside className={`g-drawer ${drawerOpen ? 'open' : ''}`} aria-hidden={!drawerOpen} ref={drawerKeys}>
            <button className="g-x" data-feel="press" aria-label="작업 목록 닫기" onClick={() => setDrawerOpen(false)}>✕</button>
            <TaskScreen repo={repo} noRecord={noRecord} session={session} initialRun={run} embedded initialSaveStatus={saveStatusRef.current} onSaveStatus={onSaveStatus} onRunChange={onRunChange} onContext={onContext}
              proximity={{ nearIds, labelOf: (id) => layout.equipment.find((e) => e.id === id)?.label ?? id }}
              recordHost={recordHost} onAskAi={noRecord ? undefined : askAiFromRecord}
              onFinish={onGameFinish} onTakenOver={onTakenOver} />
          </aside>
        )}
        {/* 기록 창 자리(설계 2026-11-10): 작업 목록 밖에 두어 목록을 닫아도 창이 보인다. 층은 z 7(질문 창 아래) */}
        <div className="g-recordhost" ref={setRecordHost} />
        {!noRecord && (
          <aside className={`g-chat ${chatOpen ? 'open' : ''}`} aria-hidden={!chatOpen} ref={chatKeys}>
            <button className="g-x" aria-label="질문 창 닫기" onClick={closeChat}>✕</button>
            <ChatPanel conversation={chat} sessionCode={session.sessionCode} anonymousStudentCode={session.anonymousStudentCode} recordId={run ? session.recordId : null}
              stepId={chatStepId} taskId={chatTaskId(task, run)} difficultyMode={run?.difficultyMode ?? mode} initialOpen />
          </aside>
        )}

        {nodding && (
          <div className="g-dialog" role="dialog" aria-label="교관 검사 결과" ref={nodKeys}>
            <button ref={nodBtnRef} className="g-bubble g-nod" onClick={finishNow} aria-label="교관 대사 — 눌러서 결과 보기">
              <span className="g-name">교관</span>
              <span className="g-say">{NOD_LINE}</span>
            </button>
          </div>
        )}
        {npcOpen && !gate.closed && (
          <NpcDialog near={nearNpc} done={!!after} taskTitle={task.title} taskId={task.taskId} running={!!run} error={npcError} nickname={nickname} aiAvailable={!noRecord} guided={helpGuided}
            onReceive={async () => { const err = await onReceiveTask(); setNpcError(err); return err }}
            onGoToNpc={() => { setNpcOpen(false); goTo(npcSpot, true) }}
            onOpenTasks={() => { setNpcOpen(false); setDrawerOpen(true) }}
            onInspect={() => { setNpcOpen(false); ctx?.inspect(); setDrawerOpen(true) }}
            onClose={() => setNpcOpen(false)} />
        )}

        {codexOpen && <CodexWindow equipment={layout.equipment} collected={codex} note={codexNote} onClose={closeCodex} />}
        {avatarEdit && (
          <div className="av-overlay warm" role="dialog" aria-modal="true" aria-label="캐릭터 다시 꾸미기" ref={avatarKeys}>
            <AvatarScreen initial={profile} editing saveNote={noRecord ? '기록 없이 하기라서 캐릭터도 저장하지 않아요.' : '이 기기에만 저장되고 연구 기록이나 서버로 보내지 않아요.'}
              onDone={(p) => { onProfileChange?.(p); setAvatarEdit(false) }} onCancel={() => setAvatarEdit(false)} />
          </div>
        )}
      </main>
    )
  }

  return (
    <main className="screen lab">
      <header className="topbar">
        <div><b>섀시정비 실습실</b> · {noRecord ? '기록 안 됨' : codeLabel(session)} · 도감 {codex.length}/{layout.equipment.length} <button className="link codex-openbtn" aria-haspopup="dialog" disabled={sceneQuiet} onClick={openCodex}>도감 보기</button></div>
        <div className="small">
          <span className="warnchip">실제 실습장과 배치가 다를 수 있어요</span>
          {after && <button className="link tap" onClick={() => onEnd?.()}>마치기</button>}
          {run && <button className="link tap" onClick={toggleDisplay}>{displayMode === 'threeD' ? '도식 모드로' : '3D 모드로'}</button>}
          {displayMode === 'threeD' && !reviewOpen && <button className="link tap" onClick={() => setUiStyle('game')}>게임 화면으로</button>}
          {!run && !after && !reviewOpen && <button className="link" onClick={() => setTeacherTool('review')}>배치 눈검토(교사)</button>}
          {!run && !after && !reviewOpen && <button className="link" onClick={() => setTeacherTool('survey')}>실측 입력(교사)</button>}
          {displayMode === 'threeD' && <button className="link tap" onClick={() => setLabelChoice(labelMode === 'all' ? 'focus' : 'all')}>{labelMode === 'all' ? '이름표 줄이기' : '이름표 모두 보기'}</button>}
          <label className="inline tap" title="낮음: 실시간 그림자·화면 효과를 끄고 해상도를 낮춰 태블릿에서 부드럽게(모델·빛은 같음)"><input type="checkbox" checked={lowSpec} onChange={(e) => setLowSpec(e.target.checked)} /> 품질 낮음(태블릿)</label>
        </div>
      </header>

      <div className={`labgrid ${run || reviewOpen ? 'withtask' : ''} ${reviewOpen ? 'reviewing' : ''} ${displayMode === 'diagram' ? 'diagram' : ''}`}>
        {displayMode === 'threeD' && (
          <section className="canvaswrap">
            <SceneGuard note={sceneFailNote}>
            <LabScene layout={layout} start={layout.studentStart} selectedId={selectedId} highlightIds={requiredNow ? [requiredNow] : []} lowSpec={lowSpec} antialias={antialias} raisedLiftIds={raisedLifts}
              onSelectEquipment={selectEquipment} onNpcTap={() => { tapNpc(); setNpcOpen(true) }} onMove={onMove} moveRequestRef={moveRequestRef} rig={rig} turning={turning} labelMode={labelMode} tapPulse={tapPulse} studentName={nickname} />
            </SceneGuard>
            <div className="quicknav">
              <button onClick={() => goTo({ x: layout.npc.x - 1.0, z: layout.npc.z })}>교관에게 가기</button>
              {layout.equipment.filter((e) => e.interactive && e.accessPoint).map((e) => (
                <button key={e.id} onClick={() => goTo(e.accessPoint!)}>{e.label.replace(/\(.*\)/, '').trim()}로 가기</button>
              ))}
              <button onClick={() => goTo(layout.studentStart)}>시작점으로</button>
            </div>
            <div className="hud">
              <span>바닥을 누르면 걸어가고, 끌면 회전, 두 손가락으로 확대</span>
              {moving ? <span>이동 중…</span> : nearIds.length ? <span>근처: {nearIds.map((id) => layout.equipment.find((e) => e.id === id)?.label).join(', ')}</span> : <span>장비를 누르면 설명이 나와요</span>}
              {requiredNow && !nearIds.includes(requiredNow) && <span className="need">다음 단계 장비로 이동: {layout.equipment.find((e) => e.id === requiredNow)?.label}</span>}
            </div>
          </section>
        )}

        <section className="sidepanel">
          {selected && (
            <div className="card infocard">
              <b>{selected.label}</b> <span className="small">[{BASIS_LABEL[selected.basis] ?? selected.basis}]</span>
              <p>{selected.info}</p>
              <p className="small">참고 사진 {selected.photos.join('·') || '없음'} · 도감 {codex.includes(selected.id) ? '등록됨' : ''}</p>
              {selected.interactive && <p className="small">과제에 쓰는 장비예요. 가까이 가면 과제 칸에서 이 장비의 단계를 할 수 있어요.</p>}
              {selected.kind === 'lift' && (
                <p>
                  <button onClick={() => toggleLift(selected.id)}>{raisedLifts.includes(selected.id) ? '리프트 내리기' : '리프트 올리기'}</button>{' '}
                  <span className="small">보기 전용이에요(과제 기록에 남지 않아요). 실제로는 올리기 전 주변을 확인하고, 올린 뒤 안전 고리를 걸어요.</span>
                </p>
              )}
              <button className="link tap" onClick={() => setSelectedId(null)}>닫기</button>
            </div>
          )}

          {!run && teacherTool === 'review' && (
            <LayoutReviewPanel layout={layout} activeId={reviewActiveId}
              onFocus={(item) => { setReviewActiveId(item.itemId); setSelectedId(item.equipmentId); goTo(item.viewPoint) }}
              onClose={() => { setTeacherTool(null); setReviewActiveId(null) }} />
          )}
          {!run && teacherTool === 'survey' && (
            <LayoutSurveyPanel layout={layout} activeId={reviewActiveId}
              onFocus={(item) => { if (!item.review) return; setReviewActiveId(item.itemId); setSelectedId(item.review.equipmentId); goTo(item.review.viewPoint) }}
              onClose={() => { setTeacherTool(null); setReviewActiveId(null) }} />
          )}

          {!run && !reviewOpen && (
            <div className="card npc">
              <b>교관</b>
              {after ? (
                <p>{DONE_LINE}</p>
              ) : npcOpen ? (
                nearNpc ? (
                  <>
                    <p>오늘 작업지시서: {panelWorkOrder(task.taskId)} 과제: <b>{task.title}</b></p>
                    {!noRecord && <p className="small">과제를 받으면 하는 일이 이 기기에 저장돼요.</p>}
                    {npcError && <p className="error">{npcError}</p>}
                    <button className="primary" onClick={async () => { const err = await onReceiveTask(); setNpcError(err) }}>과제 받기</button>
                  </>
                ) : (
                  <p>교관에게 더 가까이 가세요. 바닥을 누르면 걸어가요. 형광 연두색 조끼를 입은 사람이에요.</p>
                )
              ) : (
                <>
                  <p>먼저 실습장을 둘러보고 장비를 눌러 도감을 채우세요. 준비되면 교관에게 가서 과제를 받아요.</p>
                  <button onClick={() => setNpcOpen(true)}>교관과 대화하기</button>
                </>
              )}
            </div>
          )}

          {run && (
            <TaskScreen repo={repo} noRecord={noRecord} session={session} initialRun={run} embedded initialSaveStatus={saveStatusRef.current} onSaveStatus={onSaveStatus} onRunChange={onRunChange}
              proximity={displayMode === 'threeD' ? { nearIds, labelOf: (id) => layout.equipment.find((e) => e.id === id)?.label ?? id } : null}
              onFinish={onFinish} onTakenOver={onTakenOver} />
          )}

          {!reviewOpen && !noRecord && (
            <ChatPanel conversation={chat} sessionCode={session.sessionCode} anonymousStudentCode={session.anonymousStudentCode} recordId={run ? session.recordId : null}
              stepId={chatStepId} taskId={chatTaskId(task, run)} difficultyMode={run?.difficultyMode ?? mode} />
          )}
        </section>
      </div>
      {codexOpen && <CodexWindow equipment={layout.equipment} collected={codex} note={codexNote} onClose={closeCodex} />}
    </main>
  )
}
