// usage: node kit-phone.cjs <label>   -- MASTER_PLAN 8.9: the two element buttons on a phone (844x390,
// simple and classic layouts) and the desktop HUD. Saves shots/kit-phone-<label>-<layout>.png and prints
// each button's box so overlaps show up in numbers too.
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  for (const [name, w, h, touch, simple] of [['simple', 844, 390, true, true], ['classic', 844, 390, true, false], ['desktop', 1280, 800, false, true]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch })
    const p = await ctx.newPage()
    p.on('pageerror', (e) => errors.push(name + ' pageerror ' + e.message))
    await p.addInitScript((simple) => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ version: 2, quality: 'low', simpleControls: simple })) } catch {} }, simple)
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 180000 })
    await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
    await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
    await p.click('#choices .choice[data-faction="water"]', { timeout: 180000 })
    await p.click('.ebq-start', { timeout: 180000 })
    await p.evaluate(() => window.__bastions.skipIntro())
    await p.evaluate(() => window.__bastions.advanceSim(4))
    await p.evaluate(() => new Promise((res) => { let i = 0; const f = () => { if (++i >= 20) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }))
    const boxes = await p.evaluate(() => [...document.querySelectorAll('#pad button, #touch button')].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return `${e.id}:${e.textContent.trim()} ${r.x | 0},${r.y | 0} ${r.width | 0}x${r.height | 0}` }))
    console.log(name, boxes.join(' | '))
    await p.screenshot({ path: `shots/kit-phone-${label}-${name}.png` })
    await ctx.close()
  }
  console.log(JSON.stringify({ label, errors }))
  await b.close()
})()
