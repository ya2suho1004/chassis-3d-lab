// 회전 방향과 바깥쪽 바퀴의 짝이 뒤바뀐 곳을 찾는다(D71). 바깥쪽은 좌회전이면 오른쪽, 우회전이면 왼쪽 바퀴다.
// 살펴볼 곳을 알려 줄 뿐 판정이 아니다. 방향 낱말부터 다음 방향 낱말이나 문장 끝까지를 한 도막으로 본다.
const RIGHT = /우측|오른쪽(?!으로)/
const LEFT = /좌측|왼쪽(?!으로)/

/** @param {string} text @returns {string[]} 뒤바뀐 도막 */
export function reversedOuter(text) {
  const out = []
  for (const sentence of String(text ?? '').replace(/\*/g, '').split(/(?<=[.?!])\s+|\n+/)) {
    for (const part of sentence.split(/(?=우회전|좌회전)/)) {
      const turn = part.slice(0, 3)
      if (turn !== '우회전' && turn !== '좌회전') continue
      const [wrong, right] = turn === '우회전' ? [RIGHT, LEFT] : [LEFT, RIGHT]
      if (wrong.test(part) && !right.test(part) && !part.includes('안쪽')) out.push(part.trim())
    }
  }
  return out
}
