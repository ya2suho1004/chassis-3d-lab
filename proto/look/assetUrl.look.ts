// 시안 전용 자료 주소. 주소 인자로 파일을 바꿔 끼운다(캐릭터 시안과 합칠 때 씀):
//   ?swap=character.glb:새이름.glb,character-npc.glb:https주소나 상대 경로.glb
// 새 파일은 빌드 결과의 assets/models/ 아래에 두거나 '/'가 든 경로로 적는다.
const swaps = new Map<string, string>(
  (new URLSearchParams(location.search).get('swap') ?? '').split(',').filter(Boolean).map((s) => { const i = s.indexOf(':'); return [s.slice(0, i), s.slice(i + 1)] as [string, string] }),
)

/** rel 예: 'models/k3.glb' */
export function assetUrl(rel: string): string {
  const to = swaps.get(rel.split('/').pop()!)
  if (to) return to.includes('/') ? to : `${import.meta.env.BASE_URL}assets/models/${to}`
  return `${import.meta.env.BASE_URL}assets/${rel}`
}
