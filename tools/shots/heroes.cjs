// usage: node heroes.cjs [seconds] [element] [bender] -- MASTER_PLAN 9.3: Last Stand on the Ruined Plain; prints each
// hero's place, health and goal every 5 s of game time. KILL=<t> downs the player at t; SHOT=1 pictures at the end.
const { chromium } = require('playwright')
const secs = Number(process.argv[2] || 30)
const element = process.argv[3] || 'earth'
const bender = process.argv[4] || 'element'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: Number(process.env.W || 1280), height: Number(process.env.H || 720) } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript(({ bender, q }) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false }))
    localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain', mode: 'stand', bender }))
  }, { bender, q: process.env.Q || 'low' })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click(`#choices .choice[data-faction="${element}"]`, { timeout: 180000 })
  console.log('blurb', await p.evaluate(() => document.querySelector('.ebq-blurb, [class*="blurb"]')?.textContent))
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  const show = async (t) => {
    const s = await p.evaluate(() => window.__bastions.standInfo())
    console.log(`t=${t} wave ${s.wave} ${s.phase} foes ${s.foes} near ${s.nearHeart} ring ${s.ring} cards ${s.cards}`)
    for (const h of s.team) console.log('  ', String(h.hero).padEnd(9), h.city.padEnd(5), h.el.padEnd(5), h.alive ? 'up  ' : 'DOWN', `${h.hp}/${h.maxHp}`, `(${h.x}, ${h.z})`, h.full ? 'full' : 'light', h.revive || '', JSON.stringify(h.focus))
  }
  await show(0)
  for (let t = 5; t <= secs; t += 5) {
    if (process.env.KILL && t === Number(process.env.KILL)) await p.evaluate(() => window.__bastions.hurtPlayer(9999, 0))
    await p.evaluate(() => window.__bastions.advanceSim(5))
    await show(t)
  }
  if (process.env.SHOT) {
    await p.evaluate(() => new Promise((res) => { let n = 0; const f = () => (++n > 20 ? res() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
    await p.screenshot({ path: `shots/heroes-${process.env.SHOT}.png` })
  }
  console.log('errors', errors.length, errors.slice(0, 6))
  await b.close()
})()
