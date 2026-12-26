// 겉모습 시안 묶음(LabScene만): 정적 파일로만 빌드한다. 개발 서버로 띄우지 않는다.
//   npx vite build --config proto/look/vite.look.config.ts --mode look --outDir <출력폴더>
// 환경값 폴더(envDir)를 이 폴더로 돌려 저장소의 .env*를 읽지 않는다. 서버 주소·기록·전송·채팅 코드는 들어가지 않는다.
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const here = fileURLToPath(new URL('.', import.meta.url))

/** 앱의 자료 주소 함수(src/app/assetUrl.ts)를 시안용으로 바꿔 끼운다 — 주소 인자로 모델 파일을 갈아 끼울 수 있게 */
const swapAssets: Plugin = {
  name: 'look-swap-assets',
  enforce: 'pre',
  resolveId(source) { return /(^|\/)app\/assetUrl$/.test(source) ? here + 'assetUrl.look.ts' : null },
}

export default defineConfig({
  root: here,
  envDir: here,
  base: './',
  publicDir: fileURLToPath(new URL('../../public', import.meta.url)),
  plugins: [swapAssets, react()],
  // 값 맞추기용(LOOK_DEV=1): 주소 인자 ?look=이름:값 을 켠다. 내보내는 묶음에는 쓰지 않는다
  define: process.env.LOOK_DEV ? { 'import.meta.env.DEV': 'true' } : {},
  build: { emptyOutDir: true, chunkSizeWarningLimit: 4000 },
  server: { host: '127.0.0.1' },
})
