/** 화면 자판을 닫는다: 숫자 칸이 초점을 놓으면 태블릿이 자판을 내린다.
 *  칸이 아닌 곳(단추 등)의 초점은 그대로 둔다 — 키보드로 누른 학생이 자리를 잃지 않게 */
export function closeKeyboard(doc: Pick<Document, 'activeElement'> = document): void {
  const a = doc.activeElement as HTMLElement | null
  if (a?.tagName === 'INPUT') a.blur()
}
