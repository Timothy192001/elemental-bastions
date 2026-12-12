// usage: node stand-shots.cjs -- MASTER_PLAN 9.2 pictures: the setup panel with Last Stand on the Ruined Plain, and
// (W / H / TOUCH=1 / TAG env for a phone run) wave 4 coming across the plain at the Heartstone's defenders (phone landscape, HUD on). Saves shots/stand-*.png.
const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const W = Number(process.env.W || 1280)
  const H = Number(process.env.H || 720)
  const p = await b.newPage({ viewport: { width: W, height: H }, hasTouch: !!process.env.TOUCH, isMobile: !!process.env.TOUCH })
  await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', damageNumbers: true })); localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain', mode: 'stand' })) })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="earth"]', { timeout: 180000 })
  await p.waitForTimeout(500)
  await p.screenshot({ path: `shots/stand-setup${process.env.TAG || ''}.png` })
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  // skip ahead to wave 4: clear each wave as it comes
  for (let i = 0; i < 80; i++) {
    const w = await p.evaluate(() => { window.__bastions.clearFoes(); window.__bastions.setHealth(1); window.__bastions.advanceSim(2); return window.__bastions.standInfo() })
    if (w.wave >= 4) break
  }
  await p.evaluate(() => window.__bastions.advanceSim(26))
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  await frames(8)
  console.log(JSON.stringify(await p.evaluate(() => window.__bastions.standInfo())))
  await p.screenshot({ path: `shots/stand-wave${process.env.TAG || ''}.png` })
  await b.close()
})()
