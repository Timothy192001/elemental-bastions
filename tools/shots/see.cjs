// Step 51: the camera behind a stone tower and the player beyond it: the hole off, then on. Also a run past
// trees with the follow camera (strip). env PORT, OUT (dir), QUALITY
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { sheet } = require('./look-sheet.cjs')
const PORT = process.env.PORT || 47321
const OUT = process.env.OUT || path.join(__dirname, 'shots', 'see')
fs.mkdirSync(OUT, { recursive: true })
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error' || /shader|program/i.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await p.addInitScript((Q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: Q }))
    localStorage.setItem('eb_match', JSON.stringify({ map: 'bastions', mode: 'siege' }))
  }, process.env.QUALITY || 'medium')
  await p.goto(`http://127.0.0.1:${PORT}/`)
  await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  // the mode-first menu (merged from main): pick the side through the hook
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), 'earth', { timeout: 120000, polling: 200 })
  await p.click('.ebq-start', { timeout: 120000 })
  await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 600000, polling: 200 })
  const B = (f, a) => p.evaluate(f, a)
  await B(() => window.__bastions.skipIntro())
  await p.clock.install()
  const frames = async (n) => { for (let i = 0; i < n; i++) await p.clock.runFor(1000 / 30) }
  await p.addStyleTag({ content: '#hud, #touch, button, .ebm-radar, #ebx-brief, #fps, .eb-fps { visibility: hidden !important }' })
  const w = await B(() => window.__bastions.nearestWall(-60, -30))
  const nx0 = -60 - w.x
  const nz0 = -30 - w.z
  const d = Math.hypot(nx0, nz0)
  const nx = nx0 / d
  const nz = nz0 / d
  // the player just past the tower, facing away from the camera side; the follow camera sits behind the tower
  const P = [w.x - nx * (w.r + 1.4), w.z - nz * (w.r + 1.4)]
  const yaw = Math.atan2(-nx, -nz)
  await B(([P, yaw]) => { const b = window.__bastions; b.warp(P[0], P[1]); b.warpFoe(P[0] + 40, P[1] + 40, true); b.stillFoes(3600, true); b.hold({ yaw }) }, [P, yaw])
  await frames(40)
  const made = []
  for (const on of [false, true]) {
    await B((on) => window.__bastions.seeThrough(on), on)
    await frames(30)
    const file = path.join(OUT, `tower-${on ? 'on' : 'off'}.jpg`)
    await p.screenshot({ path: file, type: 'jpeg', quality: 85, clip: { x: 240, y: 90, width: 800, height: 540 } })
    made.push({ name: on ? 'see-through on' : 'off (before)', file })
  }
  console.log('info', JSON.stringify((await B(() => window.__bastions.lookInfo())).seeThrough))
  await sheet(browser, made, path.join(OUT, 'tower-sheet.jpg'), 'Step 51 · the player behind a stone tower')
  console.log('errors', JSON.stringify(errors))
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })
