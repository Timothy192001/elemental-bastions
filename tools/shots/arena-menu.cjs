// Arena Duel menu pictures: the mode tiles and the Arena Duel setup. env OUT, PHONE=1, PORT
const { serve } = require('./combat-common.cjs')
const { chromium } = require('playwright')
;(async () => {
  const out = process.env.OUT || '/workspace/eb-duel/shots/m1'
  const server = await serve(Number(process.env.PORT || 47405))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!process.env.PHONE
  const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  await page.addInitScript(() => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' })) } catch {} })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  await page.waitForFunction(() => !document.getElementById('boot') || getComputedStyle(document.getElementById('boot')).display === 'none' || document.getElementById('boot').classList.contains('done') || true, null, { timeout: 60000 })
  await page.waitForTimeout(20000)
  const tag = phone ? 'phone' : 'desktop'
  await page.screenshot({ path: `${out}/${tag}-menu.png`, timeout: 400000 })
  await page.evaluate(() => window.__bastions.menuMode('arena'))
  await page.waitForTimeout(3000)
  await page.screenshot({ path: `${out}/${tag}-menu-arena.png`, timeout: 400000 })
  await browser.close(); server.close()
})()
