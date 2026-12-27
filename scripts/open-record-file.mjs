// 학생이 내려받은 기록 파일(record-<코드>-<번호>.json)을 원래 기록으로 되돌린다. 앱은 src/app/recordFile.ts의 packRecord로 묶는다(결정 D61).
// 쓰는 법: node scripts/open-record-file.mjs <받은 파일>            → 원본 기록을 화면에 보인다
//         node scripts/open-record-file.mjs <받은 파일> <새 파일>   → 원본 기록을 새 파일로 쓴다(있는 파일은 덮어쓰지 않는다)
// 나온 원본에는 학번과 정답이 들어 있다. 학생에게 보이거나 인터넷에 올리지 않는다.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function openRecordFile(text) {
  let file
  try { file = JSON.parse(text) } catch { throw new Error('기록 파일이 아닙니다(JSON이 아님)') }
  if (file?.recordId && Array.isArray(file.stepEvents)) return file // 0.4.18-demo까지는 묶지 않고 내려받았다
  if (file?.kind !== 'chassis-3d-lab-record' || typeof file.data !== 'string') throw new Error('이 앱의 기록 파일이 아닙니다')
  try { return JSON.parse(Buffer.from(file.data, 'base64').toString('utf8')) } catch { throw new Error('기록 파일이 손상되었습니다(잘렸거나 고쳐짐)') }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [src, out] = process.argv.slice(2)
  if (!src) { console.error('쓰는 법: node scripts/open-record-file.mjs <받은 파일> [새 파일]'); process.exit(1) }
  const json = JSON.stringify(openRecordFile(readFileSync(src, 'utf8')), null, 2)
  if (out) { writeFileSync(out, `${json}\n`, { flag: 'wx' }); console.log(`원본 기록을 썼습니다: ${out}`) } else console.log(json)
}
