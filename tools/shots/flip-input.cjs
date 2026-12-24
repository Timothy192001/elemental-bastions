// Which way the third jump turns over, from real key presses and from real touches on the phone stick and Jump button (run
// `npm run build` first). Each line says PASS or FAIL.
//   node tools/shots/flip-input.cjs     TOUCH=1 (844x390, two fingers)   MODE=siege | trial2 ...   SIDE=fire   ROOT (dist)   PORT (47550)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const port = Number(env.PORT || 47550)
const touch = env.TOUCH === '1'
const mode = env.MODE || 'siege'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0])
  const f = path.join(root, p === '/' ? 'index.html' : p)
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
const KEYS = { back: ['KeyS'], left: ['KeyA'], right: ['KeyD'], front: ['KeyW'], neutral: [], 'back a little': ['KeyS'] }
// (a thumb is never quite straight)
const PUSH = { back: [8, 50], left: [-50, -12], right: [50, 14], front: [-9, -50], 'back a little': [3, 20] }
;(async () => {
  await new Promise((ok) => server.listen(port, ok))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const c = await browser.newContext({ viewport: touch ? { width: 844, height: 390 } : { width: 640, height: 400 }, hasTouch: touch, isMobile: touch })
  const page = await c.newPage()
  let bad = 0
  page.on('pageerror', (e) => { bad++; console.log('FAIL page error', e.message) })
  await page.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' })) })
  const ready = () => page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 200000, polling: 200 })
  await page.goto(`http://127.0.0.1:${port}/`)
  await ready()
  await page.evaluate((m) => window.__bastions.menuMode(m), mode)
  await page.waitForSelector('.ebq-start')
  await page.evaluate((s) => document.querySelector(`[data-key="side:${s}"]`)?.click(), env.SIDE || 'fire')
  await page.evaluate(() => document.querySelector('.ebq-start').click())
  await ready()
  await page.waitForFunction(() => { const H = window.__bastions; H.skipIntro(); return H.flow().phase === 'play' }, null, { timeout: 60000, polling: 200 })
  await page.evaluate((duel) => { const H = window.__bastions; if (duel) H.trial2Hold(true); H.filmLook(true); window.__clock = performance.now() / 1000; H.advanceSim(6) }, mode === 'trial2')
  const cdp = await c.newCDPSession(page)
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const at = (sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, sel)
  const [jx, jy] = touch ? await at('#btn-jump') : [0, 0]
  const [sx, sy] = touch ? await at('#stick') : [0, 0]
  const go = (t) => page.evaluate((t) => { const H = window.__bastions; H.advanceSim(t, 1 / 60); H.frameCost(1, false, (window.__clock += t)) }, t)
  let thumb = []
  const push = async (d) => {
    if (!touch) for (const k of KEYS[d]) await page.keyboard.down(k)
    else if (PUSH[d]) {
      await send('touchStart', [{ x: sx, y: sy, id: 1 }])
      thumb = [{ x: sx + PUSH[d][0], y: sy + PUSH[d][1], id: 1 }]
      await send('touchMove', thumb)
    }
  }
  const letGo = async (d) => {
    if (!touch) for (const k of KEYS[d]) await page.keyboard.up(k)
    else if (thumb.length) { await send('touchEnd', thumb); thumb = [] }
  }
  const jump = async () => {
    if (touch) await send('touchStart', [...thumb, { x: jx, y: jy, id: 2 }])
    else await page.keyboard.down('Space')
    for (let i = 0; i < 2; i++) await go(1 / 60) // (drawn each step: the body must see the press)
    if (touch) await send('touchEnd', [{ x: jx, y: jy, id: 2 }]) // (the finger that lifts, not those that stay)
    else await page.keyboard.up('Space')
  }
  const cases = [['back'], ['left'], ['right'], ['front'], ['neutral'], ['back', 'let go'], ['left', 'let go']]
  if (touch) cases.push(['back a little'])
  else cases.push(['back', 'sprint'], ['left', 'sprint'], ['right', 'sprint'])
  for (const [d, how] of cases) {
    await go(1.6)
    await page.evaluate(() => { const H = window.__bastions; H.warp(0, 0); H.setHealth(1); H.stillFoes(60) })
    await go(0.1)
    if (how === 'sprint') await page.keyboard.down('ShiftLeft')
    await push(d)
    await go(0.6)
    const before = await page.evaluate(() => window.__bastions.flipInfo().flips)
    await jump()
    await go(0.26)
    await jump()
    await go(0.2)
    if (how === 'let go') { await letGo(d); await go(0.05) }
    await jump()
    const seen = []
    for (let i = 0; i < 9; i++) {
      await go(0.08)
      seen.push(await page.evaluate(() => window.__bastions.flipInfo()))
    }
    await letGo(d)
    if (how === 'sprint') await page.keyboard.up('ShiftLeft')
    const want = d === 'neutral' ? 'front' : d === 'back a little' ? 'back' : d
    // (lying level the first time says which way the body really went over)
    const lean = seen.map((a) => (want === 'front' ? a.pitch : want === 'back' ? -a.pitch : want === 'left' ? -a.roll : a.roll))
    const axis = lean.find((k) => Math.abs(k) > 0.6) ?? 0
    const ok = seen[0].flips === before + 1 && seen[0].dir === want && seen.some((a) => a.over) && axis > 0
    if (!ok) bad++
    console.log(`${ok ? 'PASS' : 'FAIL'} ${touch ? 'touch' : 'keys'} ${mode} ${d}${how ? ` (${how})` : ''} -> ${seen[0].dir}, ${seen[0].flips - before} flip ${JSON.stringify(seen.map((a) => [a.pitch, a.roll]))}`)
  }
  console.log(bad ? `${bad} failed` : 'all passed')
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()
