// usage: node stand-polish.cjs -- MASTER_PLAN 9.7: the Waves row, the announcer's calls through a few waves,
// Endless past wave 10, a lost match's end screen with the hero's records. Env TOUCH=1 W / H for a phone.
const { chromium } = require('playwright')
const W = Number(process.env.W || 1280), H = Number(process.env.H || 720), tag = process.env.TAG || 'desk'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: !!process.env.TOUCH, isMobile: !!process.env.TOUCH })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false }))
    localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain', mode: 'stand', endless: true }))
  })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions && window.__bastions.warmed(), null, { timeout: 600000, polling: 1000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="earth"]', { timeout: 180000 })
  console.log('waves row', await p.evaluate(() => { const r = document.querySelector('[data-row="teams"]'); return r.previousElementSibling.textContent + ': ' + [...r.querySelectorAll('.ebq-opt')].map((o) => (o.classList.contains('on') ? '*' : '') + o.textContent).join(' | ') }))
  await p.screenshot({ path: `shots/polish-setup-${tag}.png` })
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  const info = () => p.evaluate(() => { const s = window.__bastions.standInfo(); return { wave: s.wave, phase: s.phase, line: s.line, endless: s.endless, heart: s.heart, calls: s.calls, mood: s.mood } })
  // the first wave: its call and the Heartstone being hit
  for (let t = 0; t < 4; t++) { await p.evaluate(() => { window.__bastions.setHealth(1); window.__bastions.advanceSim(10) }); console.log(JSON.stringify(await info())) }
  await p.screenshot({ path: `shots/polish-wave-${tag}.png` })
  // wave 5 (a warlord), then wave 10, then past it in Endless
  for (const w of [5, 10]) {
    await p.evaluate((w) => { window.__bastions.standWave(w); window.__bastions.advanceSim(0.5) }, w)
    console.log(JSON.stringify(await info()))
  }
  await p.evaluate(() => { const h = window.__bastions; for (let i = 0; i < 120 && h.standInfo().wave < 11; i++) { h.clearFoes(); h.setHealth(1); h.advanceSim(1) } h.advanceSim(1) })
  console.log('after 10', JSON.stringify(await info()))
  await p.screenshot({ path: `shots/polish-endless-${tag}.png` })
  // lose: break the Heartstone
  await p.evaluate(() => { for (let i = 0; i < 400 && window.__bastions.snapshot().state === 'play'; i++) { window.__bastions.strikeCore('earth', 12); window.__bastions.advanceSim(0.05) } })
  await p.evaluate(() => new Promise((res) => { const t0 = performance.now(); const f = () => (!document.getElementById('end').hidden || performance.now() - t0 > 60000 ? res() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
  console.log('calls', JSON.stringify((await info()).calls))
  console.log('end', JSON.stringify(await p.evaluate(() => ({ kicker: document.getElementById('endkicker').textContent, title: document.getElementById('endtitle').textContent, body: document.getElementById('endbody').textContent, rows: [...document.querySelectorAll('#endstats .stat')].map((d) => d.textContent), xp: document.getElementById('eba-end')?.textContent, account: JSON.parse(localStorage.getItem('eb_account') || '{}').stand, progress: JSON.parse(localStorage.getItem('eb_progress') || '{}').stats?.total }))))
  await p.screenshot({ path: `shots/polish-end-${tag}.png` })
  console.log('errors', errors.length, errors.slice(0, 5))
  await b.close()
})()
