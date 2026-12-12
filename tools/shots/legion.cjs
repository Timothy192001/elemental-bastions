// usage: node legion.cjs [seconds] [wave] -- MASTER_PLAN 9.4: Last Stand on the Ruined Plain from wave N (default 5),
// printing the Hollow Legion on the field (kinds, the warlord, brutes' and slingers' goals and distance to the
// nearest hero) every 5 s of game time. The player's health is kept up. SHOT=1 saves a picture each step.
const { chromium } = require('playwright')
const secs = Number(process.argv[2] || 40)
const wave = Number(process.argv[3] || 5)
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript(() => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false }))
      localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain', mode: 'stand' }))
    } catch {}
  })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="fire"]', { timeout: 180000 })
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  await p.evaluate((w) => window.__bastions.standWave(w), wave)
  for (let t = 5; t <= secs; t += 5) {
    await p.evaluate(() => window.__bastions.setHealth(1))
    await p.evaluate(() => window.__bastions.advanceSim(5))
    const i = await p.evaluate(() => {
      const s = window.__bastions.standInfo()
      const heroes = s.team.filter((h) => h.alive)
      const near = (f) => Math.round(Math.min(...heroes.map((h) => Math.hypot(h.x - f.x, h.z - f.z))))
      return {
        wave: s.wave ?? null, line: document.getElementById('objective').textContent, legion: s.legion, warlordWave: s.warlordWave,
        hint: document.getElementById('hint')?.textContent,
        kinds: s.horde.filter((f) => f.legion !== 'raider').map((f) => `${f.legion}@${f.x},${f.z} hp${f.hp} hero${near(f)} ${f.focus ? JSON.stringify(f.focus) : ''}`),
        team: s.team.map((h) => `${h.hero}:${Math.round(h.hp)}`).join(' '),
      }
    })
    console.log(`t=${t}`, JSON.stringify(i))
    if (process.env.SHOT) await p.screenshot({ path: `shots/legion-${t}.png` })
  }
  console.log('errors', errors.length, errors.slice(0, 6))
  await b.close()
})()
