// Phone control direction check with real touch events.
// usage: NODE_PATH=$(npm root -g) node touch-check.cjs [url]
// Needs: a running game, window[HOOK] with snapshot() (player x, z) and debug().camera, and a way to start a match (ADAPT below).
// Prints: stick up -> forward (dot > 0.9 good), stick right -> screen-right (> 0.9 good), drag right -> turns right (negative yaw change here
// means toward screen-right with yaw = atan2(x, z) and screen-right = (-cos, sin); the script prints the sign check directly).
const { chromium, devices } = require('playwright')
const url = process.argv[2] || 'http://127.0.0.1:47321/'
const HOOK = process.env.HOOK || '__game'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await b.newContext({ ...devices['iPhone 13 landscape'] })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => console.log('ERR', e.message))
  await p.goto(url)
  await p.waitForFunction((h) => window[h], HOOK)
  // --- ADAPT: tap through the menu to start a match, e.g. await p.tap('.choice'); await p.tap('.start') ---
  await p.evaluate((h) => window[h].skipIntro && window[h].skipIntro(), HOOK)
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  await frames(20)
  const cdp = await ctx.newCDPSession(p)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const view = () => p.evaluate((h) => {
    const s = window[h].snapshot(); const e = window[h].debug().camera.matrixWorld.elements
    return { x: s.player.x, z: s.player.z, rx: e[0], rz: e[2], fx: -e[8], fz: -e[10] }
  }, HOOK)
  const { width, height } = p.viewportSize()
  const drag = async (id, x0, y0, dx, dy, n = 10) => {
    await touch('touchStart', [{ x: x0, y: y0, id }])
    for (let i = 1; i <= n; i++) { await touch('touchMove', [{ x: x0 + (dx * i) / n, y: y0 + (dy * i) / n, id }]); await frames(1) }
  }
  const unit = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l] }
  // stick up
  let a = await view(); await drag(1, width * 0.15, height * 0.75, 0, -60); await frames(30); await touch('touchEnd', []); let c = await view()
  let [mx, mz] = unit(c.x - a.x, c.z - a.z)
  console.log('stick up    -> forward      ', (mx * a.fx + mz * a.fz).toFixed(2), '(want > 0.9)')
  // stick right
  a = await view(); await drag(2, width * 0.15, height * 0.75, 60, 0); await frames(30); await touch('touchEnd', []); c = await view()
  ;[mx, mz] = unit(c.x - a.x, c.z - a.z)
  console.log('stick right -> screen-right ', (mx * a.rx + mz * a.rz).toFixed(2), '(want > 0.9)')
  // drag right on the look side
  a = await view(); await drag(3, width * 0.7, height * 0.4, 150, 0, 15); await touch('touchEnd', []); await frames(20); c = await view()
  console.log('drag right  -> turned right ', (c.fx * a.rx + c.fz * a.rz).toFixed(2), '(want > 0: new forward leans toward old screen-right)')
  const rects = await p.evaluate(() => [...document.querySelectorAll('button, [id^=btn]')].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return `${e.id || e.textContent.trim()} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}` }))
  console.log('visible buttons:', rects.join(' | '))
  await b.close()
})()
