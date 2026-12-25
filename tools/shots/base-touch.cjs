// Thumbs in the walkable city, with real touches in the built game (npm run build first). PASS / FAIL: the left thumb
// walks and the right one turns the view, both at once; and it still walks when the browser wants the drag for a
// gesture of its own (GRAB=1: `touch-action` is taken away, as when a phone does not find it) or a finger's release
// never came (LOST=1). ORDER=touch tells the page of each touch before its pointer (Chromium does it the other way
// round). Also: a ring under the walking thumb and none without one, and what lies over the left side. env: ROOT (dist), W / H (844x390), FACTION (tide)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
const W = Number(env.W || 844)
const H = Number(env.H || 390)

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: 'block', isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(60000)
  page.on('pageerror', (e) => say('no errors', false, e.message))
  await page.addInitScript((f) => {
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, env.FACTION || 'tide')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.openCity())
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 200 })
  if (env.ORDER === 'touch') {
    await page.evaluate(() => {
      const kept = []
      window.addEventListener('pointerdown', (e) => {
        if (!e.isTrusted || e.pointerType !== 'touch') return
        e.stopImmediatePropagation()
        kept.push(e)
      }, true)
      window.addEventListener('touchstart', () => {
        for (const e of kept.splice(0)) {
          const { pointerId, pointerType, isPrimary, clientX, clientY } = e
          e.target.dispatchEvent(new PointerEvent('pointerdown', { pointerId, pointerType, isPrimary, clientX, clientY, bubbles: true, cancelable: true }))
        }
      })
    })
  }
  const over = await page.evaluate(() => {
    const names = new Set()
    let field = 0
    let all = 0
    for (let y = 4; y < innerHeight; y += 12) for (let x = 4; x < innerWidth * 0.45; x += 12) {
      all++
      const e = document.elementFromPoint(x, y)
      if (e.matches('.ebct-root, .ebct-root > canvas')) field++
      else names.add(e.className || e.tagName)
    }
    return { free: field / all, names: [...names] }
  })
  say('the left side is free for a thumb', over.free > 0.8, `${Math.round(over.free * 100)}%, else: ${over.names.join(', ')}`)
  const ring = () => page.evaluate(() => document.querySelector('.ebwk-ring')?.style.opacity === '1')
  say('no ring without a thumb', !(await ring()))
  await page.evaluate((grab) => {
    const city = document.querySelector('.ebct-root')
    if (grab) for (const e of [document.documentElement, document.body, city]) e.style.touchAction = 'auto'
    window.cancelled = 0
    window.addEventListener('pointercancel', () => window.cancelled++, true)
  }, !!env.GRAB)
  if (env.LOST) {
    // a finger that came down and of which nothing more was heard
    await page.evaluate(([x, y]) => document.querySelector('.ebct-root canvas').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 77, pointerType: 'touch', isPrimary: true, bubbles: true, clientX: x, clientY: y })), [W * 0.2, H * 0.6])
  }
  const cdp = await ctx.newCDPSession(page)
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const at = () => page.evaluate(() => window.__bastions.cityInfo().at)
  const left = (up) => ({ x: W * 0.15, y: H * 0.75 - up, id: 0 })
  const right = (across) => ({ x: W * 0.85 - across, y: H * 0.6, id: 1 })

  const from = await at()
  await touch('touchStart', [left(0)])
  for (let i = 1; i <= 5; i++) await touch('touchMove', [left(i * 13)])
  say('a ring under the walking thumb', await ring())
  await page.waitForTimeout(1800)
  if (env.SHOT) await page.screenshot({ path: env.SHOT })
  const walked = await at()
  say('the left thumb walks ahead', Math.hypot(walked.x - from.x, walked.z - from.z) > 0.8, `${Math.hypot(walked.x - from.x, walked.z - from.z).toFixed(2)} m`)
  await touch('touchStart', [left(65), right(0)])
  for (let i = 1; i <= 5; i++) await touch('touchMove', [left(65), right(i * 18)])
  await page.waitForTimeout(1800)
  const turned = await at()
  // (the run follows the view, so its new way says that both thumbs were read)
  const turn = Math.abs(Math.atan2(Math.sin(turned.yaw - walked.yaw), Math.cos(turned.yaw - walked.yaw)))
  say('the right thumb turns the view while the left one walks', turn > 0.05 && Math.hypot(turned.x - walked.x, turned.z - walked.z) > 0.8, `${turn.toFixed(2)} rad`)
  await touch('touchEnd', [])
  say('and none once it lifts', !(await ring()))
  await page.waitForTimeout(900)
  const stop = await at()
  await page.waitForTimeout(700)
  const rest = await at()
  say('it stands once the thumbs are up', Math.hypot(rest.x - stop.x, rest.z - stop.z) < 0.05)
  console.log('gestures the browser took:', await page.evaluate(() => window.cancelled))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
