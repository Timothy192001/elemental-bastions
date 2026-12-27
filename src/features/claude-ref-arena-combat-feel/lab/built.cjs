// The BUILT game at a phone's size (`npm run build`, then `PORT=47333 node server.mjs`), PASS / FAIL: a team fight begun with
// two fingers, as a player begins it, and hammered at. env: PORT (47333), SIZE (844x390), N (3), SPAN (seconds, 40), OUT=<folder>
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = 47333, SIZE = '844x390', N = '3', SPAN = '40', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
let bad = 0
const say = (line, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', SIZE, line, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/switched off|WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'stone', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(() => {
    document.querySelectorAll('.ebmn-root').forEach((e) => (e.hidden = true))
    window.__bastions.menuMode('duel')
  })
  await page.locator('.ebq-start').tap()
  await page.locator(`.ebtm-card[data-size="${N}"]`).tap()
  await page.waitForFunction(() => { const h = window.__bastions; h.skipIntro(); return h.state === 'play' && !h.loadInfo().up }, null, { polling: 100 })
  await page.waitForTimeout(1500)
  const words = await page.evaluate(async (seconds) => {
    const b = window.__bastions
    const seen = {}
    const look = () => document.querySelectorAll('.ebb-word').forEach((e) => { if (e.textContent) seen[e.textContent] = true })
    let t = 0
    for (let i = 0; t < seconds && !seen.STEADY && b.state === 'play'; i++) {
      const me = b.snapshot().player
      const foe = b.nearestFoe()
      const d = foe ? Math.hypot(foe.x - me.x, foe.z - me.z) : 9
      if (me.hp < 120) b.setHealth(1)
      b.hold({ yaw: foe ? Math.atan2(foe.x - me.x, foe.z - me.z) : 0, forward: d > 2.2 ? 1 : 0, attack: i % 2 === 0 })
      b.advanceSim(0.1)
      t += 0.1
      if (i % 3 === 0) await new Promise((r) => requestAnimationFrame(r))
      look()
    }
    b.hold({})
    return Object.keys(seen)
  }, Number(SPAN))
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `built-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('whoever is hammered at comes free (STEADY)', words.includes('STEADY'), words.join(' '))
  say('no error, nothing switched off', !errors.length, errors.join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
