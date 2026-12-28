// 코드에서 화면에 나올 수 있는 한글 글자만 뽑는다(주석·개발자용 오류·콘솔 글은 뺀다). 문구 시험이 쓴다
import { readFileSync } from 'node:fs'
import ts from 'typescript'

/** 학생이 보는 화면의 글이 들어 있는 파일. 교사 화면과 작업지시서(실제 문서 말투)는 뺀다 */
export const STUDENT_FILES = [
  'src/App.tsx', 'src/app/actionNotes.ts', 'src/app/intro.ts', 'src/app/practiceSpec.ts', 'src/app/recordFile.ts', 'src/app/recordSteps.ts', 'src/app/session.ts',
  'src/app/debrief.ts', 'src/app/labGuide.ts', 'src/app/reactions.ts', 'src/app/saveRecovery.ts', 'src/app/stepDisplayOrder.ts', 'src/app/workLog.ts',
  'src/chat/ChatPanel.tsx', 'src/scene/LabScene.tsx',
  ...['AvatarScreen', 'Calculator', 'CodexWindow', 'FeedbackBox', 'IntroScreen', 'LabScreen', 'NpcDialog', 'ProgressDots', 'RecordFields', 'RecordSheet',
    'RecordWindow', 'ResultScreen', 'ResumeScreen', 'SceneGuard', 'StartScreen', 'TakenScreen', 'TaskScreen', 'TurningDialPicture', 'WorkLog'].map((n) => `src/screens/${n}.tsx`),
  'src/screens/practice/EndPlayPractice.tsx', 'src/screens/practice/TonePractice.tsx', 'src/screens/practice/ThicknessPractice.tsx',
]

export function screenTexts(path: string): { line: number; text: string }[] {
  const src = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const out: { line: number; text: string }[] = []
  const add = (n: ts.Node, text: string) => {
    const t = text.replace(/\s+/g, ' ').trim()
    if (/[가-힣]/.test(t)) out.push({ line: src.getLineAndCharacterOfPosition(n.getStart()).line + 1, text: t })
  }
  const visit = (n: ts.Node): void => {
    if (ts.isThrowStatement(n)) return
    if (ts.isCallExpression(n) && n.expression.getText().startsWith('console.')) return
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return add(n, n.text)
    if (ts.isJsxText(n)) return add(n, n.text)
    if (ts.isTemplateExpression(n)) {
      add(n, [n.head.text, ...n.templateSpans.map((s) => `{ }${s.literal.text}`)].join(''))
      n.templateSpans.forEach((s) => visit(s.expression))
      return
    }
    ts.forEachChild(n, visit)
  }
  visit(src)
  return out
}
