// The mode menu's buttons on phones held sideways (src/hub), in the built game: none lies over another, each is 44 px,
// on the screen, and a finger in its middle reaches it. (At 844x390 "Gale" once lay over "Your Base": the elements stood a
// fixed way up from the page's edge, and the row under them had grown to two.)
// env: ROOT (dist), PORT (47640), SHOTS=<folder>
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { serve, SCREENS } = require('./phone-common.cjs')
const env = process.env

const measure = () => {
  const all = [...document.querySelectorAll('.ebhub button')].filter((b) => b.getClientRects().length).map((b) => ({ b, name: b.textContent.trim().slice(0, 20), r: b.getBoundingClientRect() }))
  const bad = all.length < 12 ? [`only ${all.length} buttons`] : []
  all.forEach(({ b, name, r }, i) => {
    for (const o of all.slice(i + 1)) {
      const w = Math.min(r.right, o.r.right) - Math.max(r.left, o.r.left), h = Math.min(r.bottom, o.r.bottom) - Math.max(r.top, o.r.top)
      if (w > 0.5 && h > 0.5) bad.push(`"${name}" and "${o.name}" overlap ${Math.round(w)}x${Math.round(h)}`)
    }
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    if (!hit || !b.contains(hit)) bad.push(`"${name}" cannot be reached`)
    if (r.width < 43.5 || r.height < 43.5) bad.push(`"${name}" is ${Math.round(r.width)}x${Math.round(r.height)}`)
    if (r.x < 0 || r.y < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) bad.push(`"${name}" sticks out`)
  })
  return bad
}

;(async () => {
  const server = await serve(Number(env.PORT || 47640), env.ROOT)
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })).newPage()
  const cdp = await page.context().newCDPSession(page)
  let failed = 0
  try {
    await page.addInitScript(() => {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', version: 2 }))
    })
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 120000, polling: 200 })
    await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
    if (env.SHOTS) fs.mkdirSync(env.SHOTS, { recursive: true })
    const phones = [{ name: 'plain', w: 844, h: 390, inset: { top: 0, left: 0, right: 0, bottom: 0 } }, ...SCREENS.filter((s) => s.h < 500)]
    for (const s of phones) {
      await page.setViewportSize({ width: s.w, height: s.h })
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: s.inset })
      await page.waitForTimeout(250)
      const bad = await page.evaluate(measure)
      failed += bad.length
      console.log(`${bad.length ? 'FAIL' : 'PASS'} ${s.name} ${s.w}x${s.h}${bad.length ? `: ${bad.join('; ')}` : ''}`)
      if (env.SHOTS) await page.screenshot({ path: path.join(env.SHOTS, `menu-${s.name}.jpg`), type: 'jpeg', quality: 85 })
    }
  } finally {
    await browser.close()
    server.close()
  }
  process.exit(failed ? 1 : 0)
})()
