// 겉모습 보기 묶음(실습장 장면만): 정적 파일로 빌드해 still.mjs로 찍거나 연다. 앱 빌드(dist)와 무관하다.
//   npx vite build --config scripts/lookdev/still/vite.config.ts --outDir <출력폴더>
// 환경값 폴더(envDir)를 이 폴더로 돌려 저장소의 .env*를 읽지 않는다. 서버 주소·기록·전송·채팅 코드는 들어가지 않는다.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const here = fileURLToPath(new URL('.', import.meta.url))
export default defineConfig({
  root: here,
  envDir: here,
  base: './',
  publicDir: fileURLToPath(new URL('../../../public', import.meta.url)),
  plugins: [react()],
  build: { emptyOutDir: true, chunkSizeWarningLimit: 4000 },
})
