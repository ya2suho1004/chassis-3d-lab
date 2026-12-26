// 겉모습 보기 묶음을 열거나 찍는다(개발 서버 없이). 의존 패키지 없음: 127.0.0.1에만 여는 정적 서버 + 시스템 크롬(Node 22 이상). 사용법은 ../README.md.
//   node scripts/lookdev/still/still.mjs serve <묶음폴더> [포트]
//   node scripts/lookdev/still/still.mjs shoot <묶음폴더> <출력폴더> <이름> <low|high> [구도,구도|all] [주소 인자]
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { CAMS as FIXED } from '../cams.mjs'

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.json': 'application/json' }
/** 표면을 가까이 보는 구도(고정 구도에 더해) */
const CLOSE = {
  roller: { pos: [14.7, 1.1, 9.4], target: [15.5, 0.1, 8.2], fov: 45 }, panel: { pos: [16.2, 1.45, 9.3], target: [17.6, 1.05, 9.25], fov: 45 },
  wheel: { pos: [2.3, 0.75, 6.3], target: [3.1, 0.3, 5.3], fov: 45 }, dial: { pos: [2.75, 0.75, 6.35], target: [3.1, 0.07, 5.55], fov: 40 },
  benchmid: { pos: [2.0, 1.7, 8.9], target: [5.2, 0.7, 6.9], fov: 45 }, liftclose: { pos: [0.6, 1.1, 13.4], target: [2.9, 0.3, 11], fov: 50 },
  feet: { pos: [-1.6, 1.5, 9.6], target: [1.1, 0.35, 7.3], fov: 40 }, first: { pos: [8.9, 1.6, 8.6], target: [15.5, 0.9, 6.5], fov: 70 },
}
/** 사람이 앞을 가리는 구도에서는 사람(레이어 2)을 숨긴다 */
const NO_PEOPLE = new Set(['turncar', 'wheel', 'dial', 'benchmid'])
const CAMS = { ...FIXED, ...CLOSE }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function serve(dir, port = 0) {
  const root = resolve(dir)
  const s = createServer((q, r) => {
    let f = join(root, normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)))
    if (f !== root && !f.startsWith(root + sep)) { r.writeHead(403).end(); return }
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html')
    if (!existsSync(f)) { r.writeHead(404).end(); return }
    r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'content-length': statSync(f).size, 'cache-control': 'no-store' })
    createReadStream(f).pipe(r)
  })
  return new Promise((ok) => s.listen(port, '127.0.0.1', () => ok({ port: s.address().port, close: () => s.close() })))
}

// 그리기 호출과 삼각형을 화면마다 센다(문서가 뜨기 전에 넣는다)
const COUNT = `(() => { const st = { hist: [], tris: 0 }; window.__gl = st; let c = 0, t = 0; const p = WebGL2RenderingContext.prototype;
 for (const n of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']) { const o = p[n]; p[n] = function (m, a, b, d, e) { c++; if (m === 4) { const k = n === 'drawElements' ? a : n === 'drawArrays' ? b : n === 'drawElementsInstanced' ? a * e : b * d; t += k / 3 } return o.apply(this, arguments) } }
 const tick = () => { st.hist.push(c); if (st.hist.length > 40) st.hist.shift(); st.tris = Math.round(t); c = 0; t = 0; requestAnimationFrame(tick) }; requestAnimationFrame(tick) })()`
// 장면에 쓰인 그림의 크기로 그래픽 메모리를 셈한다(재질 속 그림과 셰이더에 끼운 무늬까지). RT는 그려서 만든 그림(반사광·구운 그림자)
const MEMORY = `(() => { const L = window.__still.state(), g = L.gl, seen = new Set(), by = {}; let px = 0, rt = 0;
 const add = (t, n) => { if (!t || !t.isTexture) return; const id = t.isRenderTargetTexture ? t.uuid : t.source?.uuid; if (seen.has(id)) return; seen.add(id); const i = t.image; if (!i?.width) return;
  const b = i.width * i.height * (t.type === 1016 ? 8 : t.type === 1015 ? 16 : 4) * (t.generateMipmaps ? 4 / 3 : 1); if (t.isRenderTargetTexture) rt += b; else px += b; by[(t.isRenderTargetTexture ? 'RT ' : '') + (t.name || n) + ' ' + i.width + 'x' + i.height + '#' + seen.size] = Math.round(b / 1024) };
 L.scene.traverse((o) => { for (const m of [].concat(o.material ?? [])) { for (const k of Object.keys(m)) add(m[k], m.name || k); const u = g.properties.get(m).uniforms ?? {}; for (const k of Object.keys(u)) add(u[k]?.value, k) } }); add(L.scene.environment, 'env');
 return { textures: g.info.memory.textures, sceneTexMB: +(px / 1048576).toFixed(1), renderTargetMB: +(rt / 1048576).toFixed(1), by } })()`

async function shoot(dir, outDir, name, q = 'low', which = 'hero,tester,lifts,carclose,turncar', extra = '') {
  mkdirSync(outDir, { recursive: true })
  const srv = await serve(dir), prof = join(resolve(outDir), `.prof-${process.pid}`)
  // 이 컴퓨터 밖의 주소는 이름풀이부터 막는다
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' })
  const out = { name, q, cams: {}, console: [], failed: [], external: [], bytes: {} }
  try {
    let port; for (let i = 0; i < 150 && !port; i++) { await sleep(100); if (existsSync(join(prof, 'DevToolsActivePort'))) port = readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] }
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r))
    let id = 0; const pend = new Map()
    const send = (method, params = {}) => new Promise((r, j) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => j(new Error('시간 초과 ' + method)), 60000).unref() })
    ws.addEventListener('message', (m) => {
      const d = JSON.parse(m.data); if (d.id) { pend.get(d.id)?.(d); return }
      const p = d.params
      if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(p.type)) out.console.push(p.type + ': ' + p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300))
      if (d.method === 'Runtime.exceptionThrown') out.console.push('exception: ' + (p.exceptionDetails.exception?.description ?? '').slice(0, 300))
      if (d.method === 'Network.requestWillBeSent' && !/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(p.request.url)) out.external.push(p.request.url.slice(0, 120))
      if (d.method === 'Network.responseReceived') { if (p.response.status >= 400) out.failed.push(p.response.url); const l = Number(p.response.headers['content-length'] ?? 0); if (l) out.bytes[p.response.url.split('?')[0].split('/').pop()] = l }
    })
    for (const m of ['Page.enable', 'Runtime.enable', 'Network.enable']) await send(m)
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: COUNT })
    const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value }
    const t0 = Date.now()
    await send('Page.navigate', { url: `http://127.0.0.1:${srv.port}/?bare=1&q=${q}${extra ? '&' + extra : ''}` })
    while (!(await ev('!!window.__still?.ready').catch(() => false))) { if (Date.now() - t0 > 60000) throw new Error('준비되지 않음'); await sleep(200) }
    await sleep(4500) // 바닥 그림자를 굽고 화면이 자리 잡을 때까지
    for (const c of which === 'all' ? Object.keys(CAMS) : which.split(',')) {
      await ev(`(() => { window.__still.setCam(${JSON.stringify(CAMS[c])}); const l = window.__still.state().camera.layers; ${NO_PEOPLE.has(c)} ? l.disable(2) : l.enable(2) })()`); await sleep(900)
      out.cams[c] = await ev('({ calls: __gl.hist.slice(-15).sort((a, b) => a - b)[7], tris: __gl.tris })')
      writeFileSync(join(outDir, `${name}-${q}-${c}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'))
    }
    out.memory = await ev(MEMORY)
    ws.close()
  } catch (e) { out.error = String(e.stack ?? e); process.exitCode = 1 }
  chrome.kill('SIGTERM'); await sleep(400); rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); srv.close()
  writeFileSync(join(outDir, `${name}-${q}.json`), JSON.stringify(out, null, 1))
  const { bytes, memory, ...brief } = out
  console.log(JSON.stringify({ ...brief, sceneTexMB: memory?.sceneTexMB, renderTargetMB: memory?.renderTargetMB, assetKB: Math.round(Object.entries(bytes).filter(([k]) => /\.(glb|webp)$/.test(k)).reduce((a, [, v]) => a + v, 0) / 1024) }))
}

const [, , cmd, ...a] = process.argv
if (cmd === 'serve' && a[0]) serve(a[0], Number(a[1] ?? 4180)).then((s) => console.log(`http://127.0.0.1:${s.port}/`))
else if (cmd === 'shoot' && a[2]) await shoot(...a)
else { console.log('사용: still.mjs serve <묶음폴더> [포트] | shoot <묶음폴더> <출력폴더> <이름> <low|high> [구도] [주소 인자]'); process.exit(1) }
