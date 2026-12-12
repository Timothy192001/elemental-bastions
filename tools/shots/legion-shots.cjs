// usage: node legion-shots.cjs -- MASTER_PLAN 9.4 pictures: the Hollow Legion crossing the plain, a brute at the
// Heartstone's gate, the warlord. Env W / H (viewport), Q (quality, default medium), TAG (file name part).
const { chromium } = require('playwright')
const W = Number(process.env.W || 1280), H = Number(process.env.H || 720), tag = process.env.TAG || 'desk', Q = process.env.Q || 'medium'
const frames = (p, n) => p.evaluate((n) => new Promise((res) => { let k = 0; const f = () => (++k > n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f) }), n)
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  await p.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false }))
    localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain', mode: 'stand' }))
  }, Q)
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions && window.__bastions.warmed(), null, { timeout: 600000, polling: 1000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="fire"]', { timeout: 180000 })
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  await p.evaluate(() => window.__bastions.standWave(6))
  for (let i = 0; i < 6; i++) await p.evaluate(() => { window.__bastions.setHealth(1); window.__bastions.advanceSim(1.5) })
  // the wave crossing: from behind the front ranks, looking at the gate
  let s = await p.evaluate(() => window.__bastions.standInfo())
  const xs = s.horde.map((f) => f.x), zs = s.horde.map((f) => f.z)
  const cx = xs.reduce((a, b) => a + b, 0) / xs.length, cz = zs.reduce((a, b) => a + b, 0) / zs.length
  console.log('horde centre', cx.toFixed(1), cz.toFixed(1), JSON.stringify(s.legion))
  await p.evaluate(([cx, cz]) => window.__bastions.pinCamera([cx - 10, 7, cz - 14], [cx, 1, cz + 4]), [cx, cz])
  await frames(p, 30)
  await p.screenshot({ path: `shots/9.4-wave-${tag}.png` })
  // the warlord, close, once out on the plain
  for (let i = 0; i < 6; i++) await p.evaluate(() => { window.__bastions.setHealth(1); window.__bastions.advanceSim(2) })
  s = await p.evaluate(() => window.__bastions.standInfo())
  console.log('warlord', JSON.stringify(s.warlord))
  if (s.warlord) {
    const w = s.warlord
    const fx = Math.sin(w.yaw), fz = Math.cos(w.yaw)
    await p.evaluate(([x, z, fx, fz]) => window.__bastions.pinCamera([x + fx * 4.5 + fz * 1.5, 2.6, z + fz * 4.5 - fx * 1.5], [x, 1.4, z]), [w.x, w.z, fx, fz])
    await frames(p, 30)
    await p.screenshot({ path: `shots/9.4-warlord-${tag}.png` })
  } else console.log('no warlord')
  // a brute at the gate: let the wave reach the walls
  for (let i = 0; i < 6; i++) await p.evaluate(() => { window.__bastions.setHealth(1); window.__bastions.advanceSim(2) })
  s = await p.evaluate(() => window.__bastions.standInfo())
  const gate = await p.evaluate(() => window.__bastions.snapshot().structures?.filter?.((x) => x.kind === 'gate') ?? null)
  console.log('brutes', JSON.stringify(s.brutes.map((b) => [Math.round(b.x), Math.round(b.z)])), 'gates', JSON.stringify(gate))
  const br = s.brutes.sort((a, b) => Math.hypot(a.x - 31, a.z + 45) - Math.hypot(b.x - 31, b.z + 45))[0]
  if (br) {
    const fx = Math.sin(br.yaw), fz = Math.cos(br.yaw)
    await p.evaluate(([x, z, fx, fz]) => window.__bastions.pinCamera([x + fx * 6 + fz * 3, 3.2, z + fz * 6 - fx * 3], [x, 1.2, z]), [br.x, br.z, fx, fz])
    await frames(p, 30)
    await p.screenshot({ path: `shots/9.4-brute-${tag}.png` })
  }
  console.log('errors', errors.length, errors.slice(0, 5))
  await b.close()
})()
