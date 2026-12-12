// usage: node heroes-shots.cjs [element] -- MASTER_PLAN 9.3 pictures: the five heroes at the gate, a revive in progress
// (the ring), the hero cards. Env W / H (viewport), TOUCH=1 (phone), TAG (file name part).
const { chromium } = require('playwright')
const element = process.argv[2] || 'earth'
const W = Number(process.env.W || 1280), H = Number(process.env.H || 720), tag = process.env.TAG || 'desk'
const frames = (p, n) => p.evaluate((n) => new Promise((res) => { let k = 0; const f = () => (++k > n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f) }), n)
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !!process.env.TOUCH, isMobile: !!process.env.TOUCH })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  await p.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', damageNumbers: false }))
    localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain', mode: 'stand', bender: 'harmonist' }))
  })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions && window.__bastions.warmed(), null, { timeout: 600000, polling: 1000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click(`#choices .choice[data-faction="${element}"]`, { timeout: 180000 })
  if (tag === 'desk') await p.screenshot({ path: `shots/9.3-setup-${tag}.png` })
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  await p.evaluate(() => window.__bastions.advanceSim(1))
  // wait for every hero's captain
  await p.waitForFunction(() => window.__bastions.standInfo().team.every((h) => h.full), null, { timeout: 300000, polling: 1000 }).catch(() => console.log('not all full'))
  const team = await p.evaluate(() => window.__bastions.standInfo().team)
  const me = team.find((h) => h.hero === 'harmonist')
  const cx = team.reduce((s, h) => s + h.x, 0) / team.length, cz = team.reduce((s, h) => s + h.z, 0) / team.length
  // lined up: look back at them from the gate side
  await p.evaluate(([cx, cz]) => window.__bastions.pinCamera([cx + 5, 2.4, cz + 8], [cx, 1.1, cz]), [cx, cz])
  await frames(p, 40)
  await p.screenshot({ path: `shots/9.3-lineup-${tag}.png` })
  // a revive in progress: down the player, let a teammate come
  await p.evaluate(() => window.__bastions.hurtPlayer(9999, 0))
  await p.evaluate((s) => window.__bastions.advanceSim(s), Number(process.env.REV || 0.9))
  const t2 = await p.evaluate(() => window.__bastions.standInfo().team)
  const down = t2.find((h) => !h.alive)
  console.log('down', JSON.stringify(down))
  if (down) await p.evaluate(([x, z]) => window.__bastions.pinCamera([x + 3.2, 2.6, z + 3.6], [x, 0.3, z]), [down.x, down.z])
  await frames(p, 2)
  await p.screenshot({ path: `shots/9.3-revive-${tag}.png` })
  console.log('errors', errors.length, errors.slice(0, 5))
  await b.close()
})()
