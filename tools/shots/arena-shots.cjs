// usage: node arena-shots.cjs [element] -- the Ruined Plain's arena (Last Stand): from the air, from the
// Heartstone, an entrance, the five heroes, and a wave coming in. Env W / H, Q (quality), TAG, BENDER.
const { chromium } = require('playwright')
const element = process.argv[2] || 'fire'
const W = Number(process.env.W || 1280), H = Number(process.env.H || 720), tag = process.env.TAG || 'desk', Q = process.env.Q || 'medium'
const frames = (p, n) => p.evaluate((n) => new Promise((res) => { let k = 0; const f = () => (++k > n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f) }), n)
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: !!process.env.TOUCH, isMobile: !!process.env.TOUCH })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript(([q, bender]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false }))
    localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain', mode: 'stand', bender }))
  }, [Q, process.env.BENDER || 'element'])
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions && window.__bastions.warmed(), null, { timeout: 600000, polling: 1000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click(`#choices .choice[data-faction="${element}"]`, { timeout: 180000 })
  if (tag === 'desk') await p.screenshot({ path: `shots/arena-setup-${tag}.png` })
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  await p.evaluate(() => window.__bastions.advanceSim(1))
  await p.waitForFunction(() => window.__bastions.standInfo().team.every((h) => h.full), null, { timeout: 300000, polling: 1000 }).catch(() => console.log('not all full'))
  const info = await p.evaluate(() => { const s = window.__bastions.standInfo(); return { team: s.team.map((h) => `${h.hero}/${h.city}/${h.el} ${Math.round(h.x)},${Math.round(h.z)}`), map: window.__bastions.mapInfo() } })
  console.log(JSON.stringify(info))
  const shot = async (name, from, to) => {
    await p.evaluate(([f, t]) => window.__bastions.pinCamera(f, t), [from, to])
    await frames(p, 30)
    await p.screenshot({ path: `shots/arena-${name}-${tag}.png` })
  }
  await shot('air', [0, 95, -150], [0, 0, 5])
  await shot('corner', [-60, 26, -60], [40, 0, 40])
  await shot('heroes', [3, 2.6, -16], [0, 1.2, 0])
  await shot('gate', [0, 3.5, 60], [0, 3, 100])
  // the first wave coming in through the north entrance
  await p.evaluate(() => window.__bastions.standWave(2))
  for (let i = 0; i < 5; i++) await p.evaluate(() => { window.__bastions.setHealth(1); window.__bastions.advanceSim(2) })
  await shot('wave', [8, 6, 55], [0, 1, 95])
  await p.evaluate(() => window.__bastions.pinCamera(null))
  await frames(p, 20)
  await p.screenshot({ path: `shots/arena-play-${tag}.png` })
  console.log('errors', errors.length, errors.slice(0, 5))
  await b.close()
})()
