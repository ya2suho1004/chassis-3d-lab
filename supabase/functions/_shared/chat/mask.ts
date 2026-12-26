// 저장·외부 전송 전 개인정보 형식 가림(서버 chat 함수·시험 도구 단일 원본) — 전화번호·이메일·주민등록번호·학년반번호 형식. 이름은 형식이 없어 가리지 못한다(교사 열람 후 수동 처리).
// 질문한 학생의 코드(studentCode)를 받으면 그 코드도 가린다(3자 검토 2026-12-26 가-7).
const PATTERNS: Array<[string, RegExp]> = [
  ['rrn', /\b\d{6}[-\s]?[1-4]\d{6}\b/g],
  ['phone', /(?:\+82[-\s.]?1[016789]|\b01[016789])[-\s.]?\d{3,4}[-\s.]?\d{4}\b/g],
  ['email', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g],
  ['classroom', /[1-3]\s?학년\s?\d{1,2}\s?반(?:\s?\d{1,2}\s?번)?/g],
]
/** '학번' 바로 뒤에 오는 네다섯 자리 숫자. 누구 것이든 숫자만 가린다 */
const STUDENT_NUMBER_AFTER_WORD = /(학번(?:은|는|이|도)?\s*[:：=]?\s*)\d{4,5}(?!\d|\.\d)/g

/** 질문한 학생의 코드. 네 자리 학번은 붙여 쓴 꼴과 학년-반-번호로 끊은 꼴(같은 구분 글자, 번호 앞 0은 없어도), 그 밖은 글자 그대로(대소문자 무시).
 *  두 자리씩 끊은 꼴(35-30)은 조향각 계산식일 수 있어 가리지 않는다. 더 긴 숫자나 소수의 일부도 가리지 않는다 */
function codePattern(code: string): RegExp {
  const d = /^(\d)(\d)(\d)(\d)$/.exec(code)
  if (d) {
    const no = d[3] === '0' ? `0?${d[4]}` : `${d[3]}${d[4]}`
    return new RegExp(`(?<!\\d|\\d\\.)(?:${code}|${d[1]}(?<sep>[-/\\s])${d[2]}\\k<sep>${no})(?!\\d|\\.\\d)`, 'g')
  }
  return new RegExp(`(?<![A-Za-z0-9])${code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'gi')
}

export function maskPersonalInfo(text: string, studentCode?: string): { text: string; masked: string[] } {
  const masked: string[] = []
  let out = text
  for (const [kind, re] of PATTERNS) {
    out = out.replace(re, () => { masked.push(kind); return '[가림]' })
  }
  if (studentCode) out = out.replace(codePattern(studentCode), () => { masked.push('studentCode'); return '[가림]' })
  out = out.replace(STUDENT_NUMBER_AFTER_WORD, (_all, head: string) => { masked.push('studentNumber'); return `${head}[가림]` })
  return { text: out, masked }
}
