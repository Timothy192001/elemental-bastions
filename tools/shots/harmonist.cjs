// usage: node harmonist.cjs <label>   -- MASTER_PLAN 9.5: a Harmonist match. Swaps through all eight
// moves, uses each on a nearby foe, prints the button, element, energy spent and foe health, and saves
// shots/harm-<label>-<n>-<element>.png (a camera in front of the captain) for the look.
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 960, height: 600 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript(() => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', damageNumbers: false })) } catch {} })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click(`#choices .choice[data-faction="${process.env.EL || 'fire'}"]`, { timeout: 180000 })
  await p.click('[data-key="bender:harmonist"]', { timeout: 60000 })
  await p.click('.ebq-start', { timeout: 180000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  await frames(10)
  await p.evaluate(() => window.__bastions.freezeSim(true))
  await p.addStyleTag({ content: '.ebc-feed, .ebm-radar, #eb-fps, #touch { visibility: hidden !important }' })
  const B = (fn, a) => p.evaluate(fn, a)
  const sim = (t) => B((t) => window.__bastions.advanceSim(t), t)
  const yaw = 0.9
  for (let n = 0; n < 8; n++) {
    if (n > 0) await B(() => { window.__bastions.act('swap'); window.__bastions.advanceSim(1 / 30) })
    const foe = await B(() => window.__bastions.warpFoe(24, 12))
    const s = { x: foe.x - Math.sin(yaw) * 9, z: foe.z - Math.cos(yaw) * 9 }
    await B((s) => { window.__bastions.warp(s.x, s.z); window.__bastions.hold({ yaw: 0.9 }) }, s)
    await B(() => window.__bastions.stillFoes(10))
    await sim(7) // Energy back to full
    const fx = Math.sin(yaw), fz = Math.cos(yaw)
    await B((a) => window.__bastions.pinCamera(a[0], a[1]), [[s.x + fx * 3.4 - fz * 0.8, 1.9, s.z + fz * 3.4 + fx * 0.8], [s.x, 1.05, s.z]])
    const i0 = await B(() => window.__bastions.sigInfo())
    const before = await B(() => window.__bastions.nearestFoe())
    await B(() => { window.__bastions.hold({ yaw: 0.9, ability: true }); window.__bastions.act('art'); window.__bastions.advanceSim(1 / 30) })
    await sim(0.4)
    await frames(2)
    await p.screenshot({ path: `shots/harm-${label}-${n}-${i0.harmony.el}.png` })
    await sim(0.6)
    await B(() => window.__bastions.hold({ yaw: 0.9 }))
    await sim(1.2)
    const i1 = await B(() => window.__bastions.sigInfo())
    const after = await B(() => window.__bastions.nearestFoe())
    console.log(n, i0.button, i0.harmony.el, i0.slot, 'energy', i0.energy.toFixed(0), '->', i1.energy.toFixed(0), 'foe', before.hp.toFixed(0), '->', after.hp.toFixed(0), 'made', JSON.stringify(i1.tech.made), 'tw', i1.tornadoes ?? '', 'fis', i1.fissures)
  }
  console.log(JSON.stringify({ label, errors }))
  await b.close()
})()
