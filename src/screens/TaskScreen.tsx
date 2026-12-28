import { ITEM_LABEL, safetyIssueText } from '../app/resultLabels'
import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import { codeLabel, feedbackFor, guidanceFor } from '../app/session'
import { answerFeedbackAllowed } from '../domain/feedbackPolicy'
import type { RecordPayload, SessionContext } from '../domain/record'
import { attempt, calculatorKindOf, logCalculation, markFeedbackShown, pauseRun, requestHint, resumeRun, serializeRun, submitResponse, type OffSubStep, type SubmitOutcome, type TaskRun } from '../domain/taskEngine'
import { buildRecordPayload } from '../domain/record'
import type { Repository, SaveResult } from '../records/repository'
import { createSaveTracker, takenOverBy, withinSaveWait, type SaveState, type TakenOver } from '../app/saveRecovery'
import type { DeliveryEnvelope } from '../records/types'
import { inspectPerformance, visibleInspection, type InspectionIssue } from '../domain/npcInspection'
import type { FeedbackText } from '../domain/types'
import { newUuid } from '../domain/uuid'
import type { PanelReadout } from '../scene/panelReadout'
import { NUMBER_INPUT_MAX, TURNING_TASK_ID } from '../domain/grading'
import { focusResponse, recordInputId, responseInputId } from '../app/focusResponse'
import { FeedbackBox } from './FeedbackBox'
import { canReviewDial, fieldMark, itemOpen, missingText, recordItems, recordLabel, recordStepOf, restoreInputs, unsavedEdits } from '../app/recordSteps'
import { RecordSheet } from './RecordSheet'
import { focusRecordField, RecordWindow, revealInBody } from './RecordWindow'
import { steeredRig, turningRigState } from '../scene/turningRig'
import { dialCaption, ReviewToggle, TurningDialPicture } from './TurningDialPicture'
import { NumberField, type FieldIo } from './RecordFields'
import { CalculatorPanel } from './Calculator'
import { inspectionIssueOrder, stepIssueLabel, stepsForDisplay } from '../app/stepDisplayOrder'
import type { CalcEvaluation } from '../app/calculator'
import { answerNotSavedNote, engineConfirmedText, eventLimitNote, formatErrorText, gaugeWaitText, liftConfirmedText, offSubText } from '../app/actionNotes'
import { OFF_LABEL, offButtons } from '../app/offButtons'

const newId = () => newUuid()

/** focusItem: 이 안내가 가리키는 기록 칸(값이 필요한 단계). 있으면 그 칸으로 가는 버튼을 보인다.
 *  fixItems: 다시 확인할 칸들(설계 2026-11-10 §6). 칸마다 고치기 버튼을 보인다 */
export type Shown = { kind: 'safety' | 'explanatory' | 'hint' | 'guidance'; title: string; text: FeedbackText | null; plain?: string; focusItem?: string; fixItems?: string[] }

/** 단계 하나에서 누를 수 있는 버튼(목록과 게임 화면 행동 버튼이 같은 것을 쓴다) */
export interface TaskAction { key: string; label: string; onClick: () => void; disabled?: boolean; cls?: string }
/** 게임 화면(퀘스트 표시·행동 버튼·알림)에 넘기는 현재 상태. 안내 없음 모드에서는 다음 단계를 넘기지 않는다 */
export interface TaskContext {
  guided: boolean
  next: { num: number; text: string } | null
  nextActions: TaskAction[]
  shown: Shown | null
  clearShown: () => void
  doneCount: number
  total: number
  hint: () => void
  inspect: () => void
  /** 3D 조작부 계기 화면에 보일 값(숫자식 계기와 같음) */
  panel: PanelReadout
  /** 이 기기 초안 저장 상태(D4) — 게임 화면 배지에 늘 보인다 */
  saveStatus: SaveState
  /** 지금 상태로 초안을 다시 저장(D4) */
  retrySave: () => void
  /** 기록 창이 열려 있는지(설계 2026-11-10 §3.3) — 게임 화면이 걷기·버튼·알림을 멈춘다 */
  recordOpen: boolean
  /** 그 칸의 기록 창을 연다(게임 알림의 입력칸으로·고치기, §6) */
  openRecordFor: (itemId: string) => void
}

// 항목 표시 이름은 app/resultLabels(결과 화면과 같은 이름)
const DIR_LABEL = { left: '좌회전', right: '우회전' } as const
const ISSUE_LABEL: Record<string, string> = { STEP_NOT_COMPLETED: '단계 미완료', UNANSWERED: '미응답', FINAL_INCORRECT: '최종 답 오답', NOT_EVALUABLE: '채점 불가' }

const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** 페달을 밟는 동안 계기 숫자가 0에서 올라가 최대값에 멈추는 표시(연출 전용, 판독 정답·기록과 무관) */
function useCountUp(active: boolean, ms = 1500): number {
  const [t, setT] = useState(active ? (reduceMotion ? 1 : 0) : 0)
  useEffect(() => {
    if (!active) { setT(0); return }
    if (reduceMotion) { setT(1); return }
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / ms)
      setT(1 - (1 - k) ** 3)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [active, ms])
  return t
}

export interface Proximity { nearIds: string[]; labelOf: (id: string) => string }

export function TaskScreen({ repo, noRecord = false, session, initialRun, onFinish, onTakenOver, embedded = false, proximity = null, onRunChange, onContext, initialSaveStatus = 'saved', onSaveStatus, recordHost = null, onAskAi }: {
  /** 비기록 모드: 저장 상태 대신 "기록 안 됨"을 보인다 */
  noRecord?: boolean
  repo: Repository; session: SessionContext; initialRun: TaskRun
  onFinish: (run: TaskRun, status: 'completed' | 'aborted', envelope: DeliveryEnvelope | null, saveError: string | null, payload?: RecordPayload | null) => void
  /** 실습장 화면 안에 끼워 넣을 때 true(머리글 생략) */
  /** 다른 창이 이 수행을 이어받았거나 이미 끝내서 이 창이 저장할 수 없을 때(나-4). 부모가 이 화면을 내리고 멈춤 화면을 보인다 */
  onTakenOver?: (why: TakenOver) => void
  embedded?: boolean
  /** 3D 모드에서 장비 근접 여부. null이면 게이팅 없음(도식 모드) */
  proximity?: Proximity | null
  onRunChange?: (run: TaskRun) => void
  /** 게임 화면용 상태 알림 */
  onContext?: (c: TaskContext) => void
  /** 화면 전환으로 패널이 새로 붙을 때 이어받을 저장 상태(D4) */
  initialSaveStatus?: SaveState
  onSaveStatus?: (s: SaveState) => void
  /** 게임 화면이 주는 기록 창 자리(설계 2026-11-10). 없으면(기본 화면·도식) 창 없이 칸으로 안내한다 */
  recordHost?: HTMLElement | null
  /** 기록 창 머리의 AI 질문(비기록 모드는 넘기지 않는다) */
  onAskAi?: () => void
}) {
  const [run, setRun] = useState(initialRun)
  // 부모와 마지막으로 주고받은 run. 부모→패널 갱신과 패널→부모 알림이 서로 되돌리지 않게 한다.
  const externalRef = useRef(initialRun)
  useEffect(() => {
    if (initialRun !== externalRef.current) { externalRef.current = initialRun; setRun(initialRun) }
  }, [initialRun])
  useEffect(() => {
    if (run !== externalRef.current) { externalRef.current = run; onRunChange?.(run) }
  }, [run, onRunChange])
  const [saveStatus, setSaveStatus] = useState<SaveState>(initialSaveStatus)
  useEffect(() => { onSaveStatus?.(saveStatus) }, [saveStatus, onSaveStatus])
  const runRef = useRef(run)
  runRef.current = run
  /** 결과 확정(finish)을 시작했는지. 그 뒤로는 초안을 다시 저장하지 않고 finish도 한 번만 한다(독립 검토 2번 —
   *  확정 저장이 지운 초안이 다시 생겨 새로고침 때 '끝내지 않은 수행' 화면이 잘못 뜨던 것) */
  const finishingRef = useRef(false)
  const needsMove = (stepId: string) => {
    if (!proximity) return null
    const st = task.steps.find((x) => x.stepId === stepId)
    if (!st?.equipmentId) return null
    return proximity.nearIds.includes(st.equipmentId) ? null : proximity.labelOf(st.equipmentId)
  }

  // 의미 있는 상태 변화마다 초안을 자동 저장한다(네트워크 없음). 실패는 화면에 표시한다.
  const [trackSave] = useState(() => createSaveTracker(setSaveStatus, () => finishingRef.current))
  const saveDraftOf = async (r: TaskRun): Promise<SaveResult> => {
    const res = await trackSave(() => repo.saveDraft({ recordId: session.recordId, session, snapshot: serializeRun(r), savedAt: new Date().toISOString() }))
    const why = finishingRef.current ? null : takenOverBy(res.errorCode)
    if (why) onTakenOver?.(why)
    return res
  }
  useEffect(() => {
    if (run === initialRun || finishingRef.current) return
    void saveDraftOf(run)
  }, [run, repo, session, initialRun]) // eslint-disable-line react-hooks/exhaustive-deps
  /** 저장 실패 뒤 지금 상태로 다시 저장(D4). 확정을 시작한 뒤에는 하지 않는다(지운 초안이 다시 생기지 않게) */
  const retrySave = () => {
    if (finishingRef.current) return
    void saveDraftOf(runRef.current)
  }
  // 저장 중에 화면이 바뀌면 앞 패널의 결과를 받을 길이 없어 '저장 중'에 멈춘다. 지금 상태를 다시 저장해 결과를 받는다(같은 수행 초안 덮어쓰기, 독립 검토 4번)
  useEffect(() => {
    if (initialSaveStatus === 'saving') retrySave()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- 패널이 붙을 때 한 번만

  // 화면 숨김 → 일시중지, 복귀 → 재개 (학습시간에서 숨김 구간 제외)
  useEffect(() => {
    const onVis = () => {
      const cur = runRef.current
      if (finishingRef.current) return
      if (document.visibilityState === 'hidden') { const r = pauseRun(cur, 'hidden'); if (r.outcome === 'confirmed') setRun(r.run) }
      else { const r = resumeRun(cur, 'visible'); if (r.outcome === 'confirmed') setRun(r.run) }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const finish = async (finalRun: TaskRun, status: 'completed' | 'aborted') => {
    // 결과 확정: payload + envelope를 같은 트랜잭션으로 저장(초안 삭제). 저장이 끝난 뒤에만 결과 화면으로.
    if (finishingRef.current) return
    finishingRef.current = true
    // G2: 여기서 만든 원본 하나를 저장·결과 화면·내려받기에 함께 쓴다(결과 화면이 다시 만들지 않게)
    let payload: RecordPayload | null = null
    try {
      payload = buildRecordPayload(finalRun, session, { completedAtIso: new Date().toISOString(), completionStatus: status })
      const r = await repo.freezeRecord(payload)
      if (r.status === 'failed') {
        const why = takenOverBy(r.errorCode)
        if (why && onTakenOver) return onTakenOver(why)
        return onFinish(finalRun, status, null, r.errorCode ?? 'FREEZE_FAILED', payload)
      }
      const stored = await repo.loadRecord(session.recordId)
      onFinish(finalRun, status, stored?.envelope ?? null, null, stored?.payload ?? payload)
    } catch (e) {
      onFinish(finalRun, status, null, (e as Error).message, payload)
    }
  }
  const [shown, setShown] = useState<Shown | null>(null)
  // 제출한 값은 수행 기록에서 다시 채운다(화면 전환·이어서 하기, 설계 2026-11-10 §7). 사건은 만들지 않는다
  // 칸 값은 패널이 붙을 때 한 번만 채운다. 부모가 run을 바꿔도(3D↔도식 전환) 응답이 같아 다시 채우지 않고, 게임↔기본 화면 전환은 패널이 새로 붙어 다시 채운다
  const [inputs, setInputs] = useState<Record<string, string>>(() => restoreInputs(initialRun))
  const [inspection, setInspection] = useState<{ result: string; issues: InspectionIssue[]; answersLocked: boolean } | null>(null)
  const [action, setAction] = useState('')
  /** 측정 당시 눈금 다시 보기를 켰는지(설계 §5). 조건이 사라지면(각도를 고쳐 맞힘) 저절로 꺼진다 */
  const [review, setReview] = useState(false)
  /** 열린 기록 창의 단계(설계 §3). 창을 열고 닫는 것은 기록하지 않는다 */
  const [record, setRecord] = useState<string | null>(null)
  /** 고친 값 경고를 이번에 이미 했는지(마무리 §3). 창을 열고 닫을 때·입력을 누를 때 처음으로 */
  const [unsavedWarned, setUnsavedWarned] = useState(false)
  /** 고친 값 경고가 잠시 덮은 '다시 확인할 항목' 안내(검토 M1·M2). 경고에도 같은 고치기 버튼을 붙이고, 창을 닫거나 고치기로 옮기면 이 안내로 되돌린다 */
  const listUnderWarning = useRef<Shown | null>(null)
  /** 창 밖 단계 버튼이 창을 열며 띄운 경고는 옮긴 직후라도 창 안에서 보이게 끌어온다(재검토 Minor 1-a) */
  const revealOnOpen = useRef(false)

  const task = run.task
  const m = task.measurement
  /** 최소회전반경 과제(설계 2026-11-02) — 오른쪽 기록표·계기·위험 버튼이 제동력과 다르다 */
  const isTurning = task.taskId === TURNING_TASK_ID
  const dirLabel = m.turnDirection ? DIR_LABEL[m.turnDirection] : '-'
  const done = (id: string) => run.completedSteps.includes(id)
  // 작업 목록 보이는 순서(2026-11-24): 안내 있음은 정답 순서와 번호, 안내 없음은 수행 번호로 섞은 순서·번호 없음(app/stepDisplayOrder)
  const guidedList = run.difficultyMode === 'guided'
  const shownSteps = stepsForDisplay(task.steps, run.difficultyMode, session.recordId)
  const guidance = guidanceFor(run)
  const showMarks = answerFeedbackAllowed(run)
  // 칸 표시는 수행 기록의 최종 답에서 읽는다(설계 §7) — 안내 없음은 최초 답이 다 모이기 전까지 '저장'만
  // 칸 표시: 고쳤지만 입력하지 않은 칸은 '입력 전'(마무리 §3), 아니면 수행 기록의 최종 답 정오(안내 없음은 '저장'만)
  const mark = (id: string) => fieldMark(run, inputs, id).text
  const markClass = (id: string) => fieldMark(run, inputs, id).cls
  // 측정판 눈금 그림(설계 §5, 결정 A): 바늘은 핸들을 돌린 동안만 기운다. 각도 오답을 안 뒤에만 측정 당시 바늘을 다시 본다
  const canReview = canReviewDial(run)
  const reviewing = review && canReview
  const needles = reviewing ? steeredRig(task) : turningRigState(run)
  // 조건이 사라지면(각도를 고쳐 맞힘) 켜 둔 다시 보기를 끈다. 그대로 두면 각도가 다시 틀렸을 때 누르지 않아도 저절로 켜진다
  useEffect(() => { if (!canReview && review) setReview(false) }, [canReview, review])

  const show = (r: TaskRun, s: Shown, feedbackKey: string | null, itemId?: string) => {
    // 실제로 화면에 표시한 직후에만 feedbackShown을 기록한다 (읽음 증거 아님)
    const next = feedbackKey ? markFeedbackShown(r, s.kind, feedbackKey, itemId).run : r
    setRun(next)
    setShown(s)
  }

  /** 기록 한도(사건 200개)에 닿아 조작이 남지 않음 — 모든 조작이 같은 안내를 쓴다(app/actionNotes) */
  const showLimit = (r: TaskRun) => { setRun(r); setShown(eventLimitNote()) }

  /** keepFixList: 고치기로 다른 창으로 옮길 때는 '다시 확인할 항목' 목록을 다음 안내가 뜰 때까지 남긴다(기본 화면과 같게) */
  const openRecord = (stepId: string, keepFixList = false) => {
    const list = listUnderWarning.current
    listUnderWarning.current = null
    if (keepFixList && list) setShown(list); else if (!keepFixList || !shown?.fixItems) setShown(null)
    setReview(false); setUnsavedWarned(false); setRecord(stepId)
  }
  /** ✕·Esc·닫기로 닫을 때 '다시 확인할 항목' 목록은 남긴다(창 밖 알림의 고치기로 이어서 고치게). 단계 완료로 닫히는 길은 doStep이 먼저 안내를 비운다 */
  const closeRecord = () => { listUnderWarning.current = null; if (!shown?.fixItems) setShown(null); setReview(false); setUnsavedWarned(false); setRecord(null) }
  /** 고친 값 경고(마무리 §3): 창 단계 칸 중 이미 입력한 답을 고쳤지만 입력하지 않은 칸이 있으면 처음 한 번은 멈추고 알린다. 다시 누르면 진행(적은 글자는 남고 제출되지 않음) */
  const warnUnsaved = (stepId: string, again = '한 번 더 누르세요'): boolean => {
    const left = unsavedEdits(run, inputs, recordItems(task, stepId))
    if (left.length === 0 || unsavedWarned) return false
    setUnsavedWarned(true)
    // 덮는 '다시 확인할 항목' 목록은 기억해 두고 경고에도 같은 고치기 버튼을 붙인다(검토 M1·M2)
    const list = shown?.fixItems ? shown : null
    listUnderWarning.current = list
    setShown({ kind: 'guidance', title: '고친 값을 아직 입력하지 않았어요', text: null, plain: `${left.map((i) => ITEM_LABEL[i] ?? i).join(', ')} 칸 옆 ‘입력’을 눌러야 저장돼요. 그대로 두려면 ${again}.`, focusItem: left[0], ...(list ? { fixItems: list.fixItems } : {}) })
    return true
  }
  /** 창 닫기(✕·Esc·닫기): 고친 값 경고를 먼저 거친다. 경고가 덮었던 '다시 확인할 항목' 목록은 되돌린다. 단계 완료로 닫히는 길은 doStep이 closeRecord를 바로 부른다(목록도 비움) */
  const requestClose = () => {
    if (record && warnUnsaved(record)) return
    const list = listUnderWarning.current
    closeRecord()
    if (list) setShown(list)
  }
  /** 그 칸의 기록 창을 연다(고치기·입력칸으로, 설계 §6). 칸이 아직 열리지 않았거나 창 자리가 없으면 열지 않는다. 엔진을 거치지 않아 기록이 없다.
   *  이미 그 칸의 창이면 그 칸으로 간다(안내는 그대로) */
  const openRecordFor = (itemId: string) => {
    const st = recordStepOf(task, itemId)
    if (!st || !recordHost || !itemOpen(run, itemId, true)) return
    if (st === record) { focusRecordField(document, itemId); return }
    // 다른 창으로 옮기기 전에도 고친 값 경고를 거친다(검토 M2). 경고에 고치기 버튼이 그대로 있어 한 번 더 누르면 옮긴다
    if (record && warnUnsaved(record)) return
    openRecord(st, true)
  }
  const doStep = (stepId: string) => {
    const far = needsMove(stepId)
    if (far) return setShown({ kind: 'guidance', title: '장비로 이동하세요', text: null, plain: record ? `창을 닫고 ${far} 가까이 간 뒤 다시 누르세요.` : `${far} 가까이 가야 이 단계를 할 수 있어요. 바닥을 눌러 이동하세요.` })
    // 창 밖(큰 버튼·작업 목록 줄)에서 기록 단계를 끝내려는데 이미 입력한 답을 고친 값이 입력 전이면 바로 끝내지 않고 한 번 알린다(검증 결함 2). 게임 화면은 그 단계 창을 열고 창 안에서 알린다
    if (record !== stepId && !unsavedWarned && unsavedEdits(run, inputs, recordItems(task, stepId)).length > 0) {
      // warnUnsaved는 이 렌더의 shown(누르기 직전 안내)을 읽으므로 openRecord와 같은 핸들러에서 불러도 덮을 목록을 잃지 않는다(재검토 Minor 1-b)
      if (recordHost) { openRecord(stepId); revealOnOpen.current = true }
      warnUnsaved(stepId, recordHost ? '창 아래 단계 완료를 누르세요' : '한 번 더 누르세요')
      return
    }
    const res = attempt(run, { type: 'step', stepId }, newId())
    if (res.outcome === 'eventLimit') return showLimit(res.run)
    if (res.outcome === 'completed') { setRun(res.run); setShown(null); if (record === stepId) closeRecord(); return }
    if (res.outcome === 'blocked') {
      const kind = res.reasonCode?.startsWith('SAFETY_') ? 'safety' : 'explanatory'
      return show(res.run, { kind, title: kind === 'safety' ? '안전 위반 — 진행이 막혔어요' : '순서가 틀렸어요', text: feedbackFor(task, res.feedbackKey) }, res.feedbackKey)
    }
    if (res.outcome === 'incomplete') {
      const item = res.reasonCode?.replace('NEEDS_RESPONSE_', '') ?? ''
      // 게임 화면: 칸이 빈 단계는 기록 창을 연다(엔진은 이 시도를 기록하지 않음, 설계 §3.1). 창 안에서 다시 누르면 빠진 칸을 알린다
      if (recordHost && record !== stepId && res.reasonCode?.startsWith('NEEDS_RESPONSE_')) return openRecord(stepId)
      return setShown({ kind: 'guidance', title: '이 단계를 끝내려면 값을 먼저 입력하세요', text: null, plain: missingText(ITEM_LABEL[item] ?? item, !!inputs[item]?.trim()), focusItem: item })
    }
    setRun(res.run)
  }

  // 조작 뒤 문구는 app/actionNotes — 안내 없음에서는 다음 단계를 말하지 않는다
  /** 안전 확인: 실제로 확인됐을 때만 note 안내를 보인다 */
  const confirmSafety = (conditionId: string, note: Shown) => {
    const res = attempt(run, { type: 'confirmSafety', conditionId }, newId())
    if (res.outcome === 'eventLimit') return showLimit(res.run)
    setRun(res.run)
    setShown(res.outcome === 'confirmed' ? note : null)
  }
  const confirmLift = () => confirmSafety('s-lift', { kind: 'guidance', title: '주변 확인 완료', text: null, plain: liftConfirmedText(run.difficultyMode, done('read')) })
  const confirmEngine = () => confirmSafety('s-engine', { kind: 'guidance', title: '시동 OFF 확인', text: null, plain: engineConfirmedText(run.difficultyMode) })
  // off 단계 하위 행동(U2): 정지 → 주변 재확인 → 상승 → 이탈. 근접 게이팅은 off 단계 장비(조작부) 기준.
  const doOffSub = (action: OffSubStep) => {
    const far = needsMove('off')
    if (far) return setShown({ kind: 'guidance', title: '장비로 이동하세요', text: null, plain: `${far} 가까이 가야 이 단계를 할 수 있어요.` })
    const res = attempt(run, { type: 'subStep', stepId: 'off', action }, newId())
    if (res.outcome === 'eventLimit') return showLimit(res.run)
    if (res.outcome === 'completed') { setRun(res.run); setShown({ kind: 'guidance', title: OFF_LABEL[action], text: null, plain: offSubText(run.difficultyMode, action) }); return }
    if (res.outcome === 'blocked') {
      // 순서 오류(ORDER_)와 안전 오류(SAFETY_)를 엔진 집계와 같게 나눈다(Codex 회의 지적 7)
      const kind = res.reasonCode?.startsWith('SAFETY_') ? 'safety' : 'explanatory'
      return show(res.run, { kind, title: `${kind === 'safety' ? '안전 위반' : '순서가 틀렸어요'} — ${OFF_LABEL[action]}`, text: feedbackFor(task, res.feedbackKey) }, res.feedbackKey)
    }
    setRun(res.run)
  }

  const hazard = (hazardId: string, label: string) => {
    const res = attempt(run, { type: 'hazard', hazardId }, newId())
    if (res.outcome === 'eventLimit') return showLimit(res.run)
    if (res.outcome === 'blocked') return show(res.run, { kind: 'safety', title: `안전 위반 — ${label}`, text: feedbackFor(task, res.feedbackKey) }, res.feedbackKey)
    if (res.outcome !== 'ignored') { setRun(res.run); return setShown(null) }
    setShown({ kind: 'guidance', title: label, text: null, plain: '지금은 위험하지 않은 행동이에요(기록하지 않아요).' })
  }

  /** 답을 저장하는 중인지. 그동안 입력을 또 눌러도 한 번만 받는다 */
  const savingAnswer = useRef(false)
  const submit = (itemId: string) => {
    setUnsavedWarned(false)
    listUnderWarning.current = null
    if (savingAnswer.current) return
    const raw = inputs[itemId] ?? ''
    const actionId = newId()
    const res = submitResponse(run, itemId, raw, actionId)
    if (res.outcome !== 'graded') return showUngraded(itemId, res)
    void saveThenShow(itemId, raw, actionId)
  }
  /** 채점한 답은 이 기기에 저장된 뒤에만 받고, 맞았는지도 그때 보인다(나-5, 결정 D61). 저장하지 못하면 수행을 그대로 두고 다시 누르게 한다.
   *  저장하는 동안 다른 조작(멈춤·힌트)이 있었으면 그 수행 위에 같은 답을 다시 넣고 저장한다 */
  const saveThenShow = async (itemId: string, raw: string, actionId: string) => {
    savingAnswer.current = true
    try {
      for (;;) {
        const base = runRef.current
        const res = submitResponse(base, itemId, raw, actionId)
        if (res.outcome !== 'graded') return showUngraded(itemId, res)
        const saved = await withinSaveWait(saveDraftOf(res.run))
        if (finishingRef.current) return
        if (saved.status !== 'saved') return takenOverBy(saved.errorCode) ? undefined : setShown(answerNotSavedNote(ITEM_LABEL[itemId] ?? itemId, itemId))
        if (runRef.current === base) return showGraded(itemId, base, res)
      }
    } finally {
      savingAnswer.current = false
    }
  }
  /** 채점하지 않은 입력(빈칸·형식 오류·기록 한도·멈춤). 맞았는지와 상관없어 저장을 기다리지 않는다 */
  const showUngraded = (itemId: string, res: SubmitOutcome) => {
    if (res.outcome === 'eventLimit') return showLimit(res.run)
    if (res.outcome === 'ignored') return setShown({ kind: 'guidance', title: '값을 입력하세요', text: null, plain: `${ITEM_LABEL[itemId]} 칸이 비어 있어요.` })
    if (res.outcome === 'invalid') return show(res.run, { kind: 'explanatory', title: '입력 형식 오류', text: null, plain: formatErrorText(res.reasonCode, isTurning) }, null)
    // 저장·맞음 안내는 실제로 채점·저장된 때만(멈춤 중 같은 뜻밖의 결과에는 아무 말도 하지 않는다)
    setRun(res.run)
    setShown(null)
  }
  /** 저장된 답의 안내. before: 이 답을 넣기 전 수행 */
  const showGraded = (itemId: string, before: TaskRun, res: SubmitOutcome) => {
    // 무안내 모드: 필수 응답 6개의 최초 답이 모두 저장되기 전에는 정오를 알려 주지 않는다(feedbackPolicy, 제안 상태)
    if (!answerFeedbackAllowed(res.run)) {
      setRun(res.run)
      const remaining = res.run.responses.items.filter((i) => i.firstInput === null && i.firstAnswer === null).length
      return setShown({ kind: 'guidance', title: `${ITEM_LABEL[itemId]} 입력 저장`, text: null, plain: remaining > 0 ? `저장했어요. 남은 ${remaining}칸을 모두 입력하면 맞았는지 알려 줄게요.` : '처음 답을 모두 저장했어요.' })
    }
    // 방금 마지막 최초 응답이 저장됐는가(안내 없음). 그러면 틀린 칸마다 고치기를 붙인다(설계 §6, 마무리 §4) — 그 답이 틀렸을 때도
    const lastFirst = before.difficultyMode === 'unguided' && !answerFeedbackAllowed(before)
    const wrongIds = res.run.responses.items.filter((i) => i.finalCorrect === false).map((i) => i.itemId)
    if (res.grading?.correct === false) return show(res.run, { kind: 'explanatory', title: `${ITEM_LABEL[itemId]} — 다시 확인하세요`, text: feedbackFor(task, res.feedbackKey, itemId), ...(lastFirst ? { fixItems: wrongIds } : {}) }, res.feedbackKey, itemId)
    setRun(res.run)
    if (lastFirst && wrongIds.length > 0) {
      // 방금 마지막 최초 응답이 저장됨 → 틀린 항목 이름과 고치기 버튼만 보인다(정답은 알려 주지 않음, 설계 §6)
      return setShown({ kind: 'explanatory', title: '처음 답을 모두 저장했어요', text: null, plain: `다시 확인할 항목: ${wrongIds.map((i) => ITEM_LABEL[i] ?? i).join(', ')}. 그 칸을 고쳐 다시 입력하면 설명을 볼 수 있어요.`, fixItems: wrongIds })
    }
    setShown({ kind: 'guidance', title: `${ITEM_LABEL[itemId]} 입력 확인`, text: null, plain: '맞아요. 다음으로 가세요.' })
  }

  // 계산기(계산기 설계 §2·§3): 과제별 종류, = 는 계산 기록으로(채점·사건과 무관)
  const calcKind = calculatorKindOf(task)
  const logCalc = (e: CalcEvaluation) => setRun((r) => logCalculation(r, e))

  const hint = () => {
    const res = requestHint(run, newId())
    if (res.outcome === 'eventLimit') return showLimit(res.run)
    const next = task.steps.find((s) => s.stepId === run.nextStepId)
    show(res.run, { kind: 'hint', title: '힌트', text: null, plain: next ? `다음 할 일: ${next.instruction}` : '남은 단계가 없어요. 교관 검사를 받으세요.' }, 'hint_next_step')
  }

  const inspect = () => {
    const r = inspectPerformance(run)
    if (!r.recorded) return showLimit(r.run)
    setRun(r.run)
    // G1: 무안내·최초 답 미완료면 적은 칸의 정오를 숨긴 목록만 보인다(게임 화면 교관 검사도 이 함수를 거친다)
    setInspection({ result: r.result, ...visibleInspection(r.run, r.issues) })
    if (r.result === 'passed') void finish(r.run, 'completed')
  }

  /** 고치기(설계 §6): 게임 화면은 그 칸의 기록 창, 그 밖은 그 칸으로 간다 */
  const fixItem = (itemId: string) => (recordHost ? openRecordFor(itemId) : void focusResponse(document, itemId))

  // U1 근사(교사 허용 2026-10-27, 장비 수리 후 확인): 페달을 끝까지 밟으면 버튼 없이 최대값이 자동 고정된다고 가정. 새 버튼·성공 사건 없음
  const rise = useCountUp(done('press'))
  const shownL = m.left === null ? null : Math.round(m.left * rise)
  const shownR = m.right === null ? null : Math.round(m.right * rise)
  // measuring: 페달 뒤 숫자가 올라가는 동안. 좌·우 칸을 닫아 둔다(설계 §2, Codex 지적 9)
  const gauge = { axle: done('enter') ? `${m.axleWeight} ${m.unit}` : '---', lr: done('press') ? `L ${shownL}   R ${shownR}  (${m.unit})` : done('motor') ? gaugeWaitText(run.difficultyMode) : '---', hold: done('press') && rise >= 1, measuring: done('press') && rise < 1 }
  /** 작업 목록(서랍·기본 화면) 칸. 기록 창과 같은 값·제출 함수를 쓴다(설계 §9) */
  const listIo: FieldIo = {
    value: (id) => inputs[id] ?? '',
    change: (id, v) => setInputs((cur) => ({ ...cur, [id]: v })),
    submit: (id) => submit(id),
    mark: (id) => fieldMark(run, inputs, id),
    open: (id) => itemOpen(run, id, gauge.hold),
    idOf: (id) => responseInputId(id),
  }
  /** 기록 창 칸: 작업 목록과 같은 값·제출 함수, id만 rec-(같은 화면에 함께 붙어 있어도 겹치지 않게) */
  const recIo: FieldIo = { ...listIo, idOf: recordInputId }
  /** 게임 화면 큰 버튼은 onContext 효과가 마지막으로 넘긴 함수를 부른다. 그 효과는 칸 글자(inputs)가 바뀌어도 다시 돌지 않으므로(키마다 3D 화면을 다시 그리지 않게) 늘 최신 doStep을 부르게 한다(재검토 Important) */
  const doStepRef = useRef(doStep)
  useEffect(() => { doStepRef.current = doStep })
  // 창 안 안내가 새로 뜨면 창 안에서 보이게 한다(키보드를 닫으면 안내는 칸 아래에 있다, 설계 §3.2).
  // 다른 단계 창으로 옮긴 직후에는 하지 않는다(창 맨 위 제목부터 보이게, 남겨 둔 목록은 아래에 있다).
  // 단, 창 밖 단계 버튼이 창을 열며 띄운 경고는 끌어온다. 창은 열릴 때 맨 위로 되돌리고 개발 모드(StrictMode)는 그 효과를 한 번 더 돌리므로, 다음 그림 때 한다(재확인 G4)
  const prevRecordRef = useRef<string | null>(null)
  useEffect(() => {
    const switched = prevRecordRef.current !== record
    prevRecordRef.current = record
    const reveal = () => revealInBody(document.querySelector('.g-record .rec-feedback'))
    if (record && shown && !switched) reveal()
    else if (record && shown && revealOnOpen.current) requestAnimationFrame(reveal)
    revealOnOpen.current = false
  }, [record, shown])

  const actionsFor = (stepId: string): TaskAction[] => {
    const out: TaskAction[] = []
    if ((stepId === 'tire' || stepId === 'equip') && !run.satisfiedSafety.includes('s-engine')) out.push({ key: 'engine', label: '시동 OFF 확인', onClick: confirmEngine })
    if (stepId === 'lower' && !run.satisfiedSafety.includes('s-lift')) out.push({ key: 'lift', label: '주변 확인', onClick: confirmLift })
    if (stepId === 'off') {
      // 버튼 목록은 app/offButtons — 안내 없음은 '주변 확인'이 처음부터 끝까지 맨 뒤에 있다
      for (const { key, label, action, done: isDone } of offButtons(run)) out.push(action === 'confirmLift' ? { key, label, onClick: confirmLift } : { key, label, onClick: () => doOffSub(action), disabled: isDone, cls: isDone ? 'done' : '' })
    } else {
      const far = needsMove(stepId)
      out.push({ key: 'do', label: far ? '이동 필요' : recordLabel(task, stepId) ?? '수행', onClick: () => doStepRef.current(stepId), cls: far ? 'far' : '' })
    }
    return out
  }

  const nextIdx = task.steps.findIndex((s) => s.stepId === run.nextStepId)
  // 이 과제가 쓰는 장비만 본다: 다른 장비 곁을 지날 때마다 실습 화면을 한 번 더 그리지 않게(나-21)
  const nearKey = proximity ? proximity.nearIds.filter((id) => task.steps.some((s) => s.equipmentId === id)).join(',') : ''
  useEffect(() => {
    if (!onContext) return
    const g = run.difficultyMode === 'guided' && nextIdx >= 0
    onContext({
      guided: run.difficultyMode === 'guided',
      next: g ? { num: nextIdx + 1, text: task.steps[nextIdx]!.instruction } : null,
      nextActions: g ? actionsFor(task.steps[nextIdx]!.stepId).filter((a) => !a.disabled) : [],
      shown, clearShown: () => setShown(null),
      doneCount: run.completedSteps.length, total: task.steps.length,
      hint, inspect,
      saveStatus, retrySave,
      recordOpen: record !== null && recordHost !== null, openRecordFor,
      panel: { axle: done('enter') ? m.axleWeight : null, left: done('press') ? shownL : run.motorOn ? 0 : null, right: done('press') ? shownR : run.motorOn ? 0 : null, hold: gauge.hold, unit: m.unit ?? '' },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, shown, nearKey, onContext, shownL, shownR, gauge.hold, saveStatus, record, recordHost])

  return (
    <main className={embedded ? 'embedded task' : 'screen task'}>
      <header className="topbar">
        <div><b>{task.title}</b> · {embedded ? '' : `${codeLabel(session)} · `}{run.difficultyMode === 'guided' ? '안내 있음' : '안내 없음'}</div>
        <div className="small">{showMarks ? `오류 ${run.errorCount} · ` : ''}안전 위반 {run.safetyViolationCount} · 힌트 {run.hintCount} · {noRecord ? <span>기록 안 됨</span> : <span className={saveStatus === 'failed' ? 'bad' : ''}>{saveStatus === 'saved' ? '이 기기 저장됨' : saveStatus === 'saving' ? '저장 중…' : '저장 실패!'}</span>}{!noRecord && saveStatus === 'failed' && <> <button className="link tap" onClick={retrySave}>다시 저장</button></>}{run.paused && ' · 일시중지'}</div>
      </header>

      {/* 안내는 교관 칸 밖에 두고 위에 붙인다: 작업 목록을 내려 칸에 값을 넣어도 정오·설명이 보이게(2026-11-10) */}
      {shown && <FeedbackBox className={`panel-feedback feedback ${shown.kind}`} shown={shown} onClose={() => setShown(null)} onFocusItem={(id) => focusResponse(document, id)} onFix={fixItem} />}

      <section className="npc card">
        {isTurning
          ? <><b>교관:</b> 오늘은 최소회전반경을 측정해 산출하고 차량 상태를 판정해요. 작업지시서: {dirLabel}, 축거 L {m.wheelbaseM} m, r {m.kingpinOffsetM} m.</>
          : <><b>교관:</b> 오늘은 뒤축 제동력을 측정해 편차와 합을 계산하고 차량 상태를 판정해요. 작업지시서: 후륜, 단위 {m.unit}.</>}
        {guidance && <div className="guidance">다음 할 일 → <b>{guidance.text}</b></div>}
      </section>

      <div className="columns">
        <section className="card" data-feel="press">
          <h2>검사 작업 순서</h2>
          <ol className="steps">
            {shownSteps.map((s, i) => {
              const isDone = done(s.stepId)
              const isNext = run.nextStepId === s.stepId
              return (
                <li key={s.stepId} className={isDone ? 'done' : isNext && guidedList ? 'next' : ''}>
                  {guidedList && <span className="num">{i + 1}</span>}
                  <span className="text">{s.instruction}{s.requiredSafetyConditions.some((c) => c !== 's-ppe') && <em className="safe"> 안전</em>}</span>
                  {!isDone && (
                    <span className="btns">
                      {actionsFor(s.stepId).map((a) => <button key={a.key} onClick={a.onClick} disabled={a.disabled} className={a.cls}>{a.label}</button>)}
                    </span>
                  )}
                  {isDone && <span className="ok">완료</span>}
                </li>
              )
            })}
          </ol>
          <div className="row">
            <button onClick={hint}>힌트 요청</button>
            {!isTurning && <button className="danger" onClick={() => hazard('accelerate', '가속 페달 밟기')}>가속 페달 밟기</button>}
            {!isTurning && <button className="danger" onClick={() => hazard('exitVehicle', '차량 빼기')}>차량 빼기</button>}
          </div>
          {!isTurning && <p className="small">빨간 버튼은 실제로 하면 안 되는 위험한 조작이에요. 위험한 때 누르면 안전 위반으로 기록돼요.</p>}
        </section>

{isTurning ? (
        <section className="card">
          <h2>회전반경 측정판</h2>
          <TurningDialPicture side="left" deg={needles.leftDeg} caption={dialCaption('left', reviewing)} />
          <TurningDialPicture side="right" deg={needles.rightDeg} caption={dialCaption('right', reviewing)} />
          {canReview && <ReviewToggle reviewing={reviewing} onToggle={() => setReview(!reviewing)} />}
          <h3>판독 입력 (정수, °)</h3>
          {(['leftAngle', 'rightAngle'] as const).map((id) => <NumberField key={id} itemId={id} io={listIo} />)}

          <h3>시험 결과 기록표 (섀시 5 — 최소회전반경)</h3>
          <table className="sheet">
            <tbody>
              <tr><td>회전 방향</td><td colSpan={3}><b>{dirLabel}</b> <span className="small">(시험위원 지정)</span></td></tr>
              <tr><td>제시값</td><td colSpan={3}>축거 L = {m.wheelbaseM} m, r = {m.kingpinOffsetM} m</td></tr>
              <tr><td>최소회전반경 (m)</td><td><input id={responseInputId('radius')} inputMode="decimal" maxLength={NUMBER_INPUT_MAX} value={inputs.radius ?? ''} onChange={(e) => setInputs({ ...inputs, radius: e.target.value })} disabled={!listIo.open('radius')} aria-label="최소회전반경" /></td><td>{task.ruleset.radiusMaxM} m 이하</td><td><button onClick={() => submit('radius')} disabled={!listIo.open('radius')}>입력</button> <span className={`mark ${markClass('radius')}`}>{mark('radius')}</span></td></tr>
              <tr><td>판정</td><td>
                <label className="radio"><input id={responseInputId('vehicleCondition')} type="radio" name="verdict" disabled={!listIo.open('vehicleCondition')} checked={inputs.vehicleCondition === 'pass'} onChange={() => setInputs({ ...inputs, vehicleCondition: 'pass' })} /> 양호</label>
                <label className="radio"><input type="radio" name="verdict" disabled={!listIo.open('vehicleCondition')} checked={inputs.vehicleCondition === 'fail'} onChange={() => setInputs({ ...inputs, vehicleCondition: 'fail' })} /> 불량</label>
              </td><td>기준 이하이면 양호</td><td><button onClick={() => submit('vehicleCondition')} disabled={!listIo.open('vehicleCondition')}>입력</button> <span className={`mark ${markClass('vehicleCondition')}`}>{mark('vehicleCondition')}</span></td></tr>
              <tr><td>산출 근거</td><td colSpan={3}><input value={action} onChange={(e) => setAction(e.target.value)} placeholder="예: L ÷ sin α + r" aria-label="산출 근거" /> <span className="small">(점수에 넣지 않고 기록에도 남지 않아요)</span></td></tr>
            </tbody>
          </table>
          <p className="small">산출식: R = L ÷ sin α + r (α = 회전할 때 바깥쪽 앞바퀴의 최대 조향각). 소수 첫째 자리까지 적고 둘째 자리는 버려요.</p>
          {m.sinTable && <p className="small sintable">{Object.entries(m.sinTable).map(([a, v]) => `sin ${a}° = ${v}`).join(' · ')}</p>}
          <CalculatorPanel kind={calcKind} onEvaluate={logCalc} />
        </section>
        ) : (
        <section className="card">
          <h2>조작부 계기 화면 (숫자식)</h2>
          <div className="gauge">
            <div><span>AXLE Load</span><b>{gauge.axle}</b></div>
            <div><span>BRAKE L / R</span><b>{gauge.lr}</b></div>
            {gauge.hold && <div><span>MAX HOLD</span><b>최대값 고정</b></div>}
            {gauge.measuring && <div><span>MAX HOLD</span><b>측정 중…</b></div>}
          </div>
          {gauge.hold && <p className="small">페달을 끝까지 밟으면 가장 큰 값이 고정돼요. 실제 장비는 고정되는 방식이 다를 수 있어요.</p>}
          <h3>판독 입력 (정수, {m.unit})</h3>
          {(['axleWeight', 'left', 'right'] as const).map((id) => <NumberField key={id} itemId={id} io={listIo} />)}
          {gauge.measuring && <p className="small">좌·우 값은 최대값이 고정되면 적을 수 있어요.</p>}

          <h3>시험 결과 기록표 (섀시 5)</h3>
          <table className="sheet">
            <thead><tr><th>항목</th><th>산출값</th><th>기준</th><th></th></tr></thead>
            <tbody>
              <tr><td>편차 (%)</td><td><input id={responseInputId('deviation')} inputMode="decimal" maxLength={NUMBER_INPUT_MAX} value={inputs.deviation ?? ''} onChange={(e) => setInputs({ ...inputs, deviation: e.target.value })} disabled={!listIo.open('deviation')} aria-label="편차" /></td><td>{task.ruleset.deviationMaxPercent}% 이내</td><td><button onClick={() => submit('deviation')} disabled={!listIo.open('deviation')}>입력</button> <span className={`mark ${markClass('deviation')}`}>{mark('deviation')}</span></td></tr>
              <tr><td>합 (%)</td><td><input id={responseInputId('sum')} inputMode="decimal" maxLength={NUMBER_INPUT_MAX} value={inputs.sum ?? ''} onChange={(e) => setInputs({ ...inputs, sum: e.target.value })} disabled={!listIo.open('sum')} aria-label="합" /></td><td>뒤축 {task.ruleset.sumMinRearPercent}% 이상</td><td><button onClick={() => submit('sum')} disabled={!listIo.open('sum')}>입력</button> <span className={`mark ${markClass('sum')}`}>{mark('sum')}</span></td></tr>
              <tr><td>판정</td><td>
                <label className="radio"><input id={responseInputId('vehicleCondition')} type="radio" name="verdict" disabled={!listIo.open('vehicleCondition')} checked={inputs.vehicleCondition === 'pass'} onChange={() => setInputs({ ...inputs, vehicleCondition: 'pass' })} /> 양호</label>
                <label className="radio"><input type="radio" name="verdict" disabled={!listIo.open('vehicleCondition')} checked={inputs.vehicleCondition === 'fail'} onChange={() => setInputs({ ...inputs, vehicleCondition: 'fail' })} /> 불량</label>
              </td><td>편차·합 모두 기준 안이면 양호</td><td><button onClick={() => submit('vehicleCondition')} disabled={!listIo.open('vehicleCondition')}>입력</button> <span className={`mark ${markClass('vehicleCondition')}`}>{mark('vehicleCondition')}</span></td></tr>
              <tr><td>정비 및 조치할 사항</td><td colSpan={3}><input value={action} onChange={(e) => setAction(e.target.value)} placeholder="양호면 '없음'" aria-label="조치" /> <span className="small">(점수에 넣지 않고 기록에도 남지 않아요)</span></td></tr>
            </tbody>
          </table>
          <p className="small">산출식: 편차 = (큰 값 − 작은 값) ÷ 축중 × 100, 합 = (좌 + 우) ÷ 축중 × 100. 소수 첫째 자리까지 적고 둘째 자리는 버려요.</p>
          <CalculatorPanel kind={calcKind} onEvaluate={logCalc} />
        </section>
        )}
      </div>

      <section className="card">
        <div className="row">
          <button className="primary" onClick={inspect}>교관 검사 받기</button>
          <button onClick={() => void finish(run, 'aborted')}>중단하고 끝내기</button>
        </div>
        {inspection && inspection.result !== 'passed' && (
          <div className="feedback explanatory"><b>교관: 더 해야 할 것이 있어요 ({inspection.issues.length}건)</b>
            <ul>{inspectionIssueOrder(inspection.issues, shownSteps).map((i, k) => (<li key={k}>{i.kind === 'safety' ? safetyIssueText(i.conditionId) : <>{i.kind === 'step' ? stepIssueLabel(task.steps, i.stepId, run.difficultyMode) : ITEM_LABEL[i.itemId] ?? i.itemId}: {ISSUE_LABEL[i.reasonCode] ?? i.reasonCode}</>}{i.kind === 'response' && itemOpen(run, i.itemId, true) && <> <button className="link" onClick={() => fixItem(i.itemId)}>고치기</button></>}</li>))}</ul>
            {inspection.answersLocked && <p className="small">입력한 답이 맞는지는 모든 칸에 처음 답을 적은 뒤 알려 줄게요.</p>}
          </div>
        )}
      </section>

      {/* 기록 창(설계 2026-11-10): 게임 화면이 준 자리에 그린다. 칸 값·제출 함수는 작업 목록과 같다 */}
      {recordHost && record && createPortal(
        <RecordWindow title={recordLabel(task, record) ?? '기록'} onClose={requestClose} onAskAi={onAskAi}
          footer={done(record) ? <button type="button" onClick={requestClose}>닫기</button> : <button type="button" className="primary" onClick={() => { if (!warnUnsaved(record)) doStep(record) }}>단계 완료</button>}>
          <p className="small rec-sub">{task.steps.find((s) => s.stepId === record)?.instruction}</p>
          <RecordSheet run={run} stepId={record} io={recIo} gauge={gauge} needles={needles} reviewing={reviewing} canReview={canReview} onToggleReview={() => setReview(!reviewing)} note={action} onNote={setAction} onCalc={logCalc} />
          {shown && <FeedbackBox className={`rec-feedback feedback ${shown.kind}`} shown={shown} onClose={() => { setShown(null); document.getElementById('rec-title')?.focus({ preventScroll: true }) }} onFocusItem={(id) => focusRecordField(document, id)} onFix={openRecordFor} />}
        </RecordWindow>,
        recordHost,
      )}
    </main>
  )
}
