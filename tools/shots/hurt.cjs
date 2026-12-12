// usage: node hurt.cjs <label> [element]   -- MASTER_PLAN 8.4 pictures of getting hit, on a phone-sized
// screen with the HUD: a light hit (edge flash, arc toward the attacker, health chunk), a heavy hit (the
// stagger stumble, side camera), a hit from the right, and the low-health heartbeat. Saves
// shots/hurt-<label>-<name>.png and prints the hurt state at each picture.
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
const el = process.argv[3] || 'fire'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 844, height: 390 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript(() => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', damageNumbers: false })) } catch {} })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click(`#choices .choice[data-faction="${el}"]`)
  await p.click('.ebq-start')
  await p.evaluate(() => window.__bastions.skipIntro())
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  await frames(10)
  await p.evaluate(() => window.__bastions.freezeSim(true))
  await p.addStyleTag({ content: '.ebc-feed, #eb-fps { visibility: hidden !important }' })
  const B = (fn, a) => p.evaluate(fn, a)
  const sim = (t) => B((t) => window.__bastions.advanceSim(t), t)
  const info = () => B(() => window.__bastions.hurtInfo())
  const log = []
  const snap = async (name) => {
    const h = await info()
    log.push({ name, hp: h.hp, stunT: h.stunT, staggers: h.staggers, w: h.lastWeight, overlay: h.overlay })
    await p.screenshot({ path: `shots/hurt-${label}-${name}.png` })
  }
  const yaw = 0.9
  const at = el === 'earth' ? [30, -8] : el === 'water' ? [-8, 26] : el === 'air' ? [8, -26] : [-26, 8]
  const foe = await B((a) => window.__bastions.warpFoe(a[0], a[1]), at)
  const s = { x: foe.x - Math.sin(yaw) * 2.4, z: foe.z - Math.cos(yaw) * 2.4 }
  await B((s) => { window.__bastions.warp(s.x, s.z); window.__bastions.hold({ yaw: 0.9 }); window.__bastions.stillFoes(120) }, s)
  await sim(0.5)
  await frames(30)
  // 1. a light hit from the foe in front
  await B(() => window.__bastions.hurtPlayer(14, 2))
  await frames(1)
  await snap('1-light')
  await sim(2.5)
  await frames(90)
  // 2. a heavy hit: the stagger, from the side so the stumble shows, then the HUD view
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw)
  await B((a) => window.__bastions.pinCamera(a[0], a[1]), [[s.x + rx * 3.6 + fx * 0.6, 1.9, s.z + rz * 3.6 + fz * 0.6], [s.x + fx * 0.6, 1.1, s.z + fz * 0.6]])
  await B(() => window.__bastions.hurtPlayer(40, 6))
  for (const [t, n] of [[0.12, 'a'], [0.4, 'b'], [0.75, 'c']]) {
    await sim(t - (n === 'a' ? 0 : n === 'b' ? 0.12 : 0.4))
    await frames(2)
    await snap(`2-heavy-side-${n}`)
  }
  await B(() => window.__bastions.pinCamera(null))
  await sim(2.5)
  await frames(90)
  await B(() => window.__bastions.hurtPlayer(40, 6))
  await frames(1)
  await snap('3-heavy-hud')
  await sim(2.5)
  await frames(90)
  // 4. a hit from the right (the foe moved to the player's right)
  const r = await B(() => window.__bastions.punchInfo())
  await B((a) => window.__bastions.warpFoe(a[0], a[1]), [r.x + rx * 2.2, r.z + rz * 2.2])
  await B(() => window.__bastions.hurtPlayer(12, 2))
  await frames(1)
  await snap('4-from-right')
  await sim(2)
  await frames(90)
  // 5. low health: the heartbeat edge and the drained colour (two moments of the beat)
  await B(() => window.__bastions.setHealth(0.14))
  await frames(80)
  await snap('5-low-a')
  await frames(14)
  await snap('5-low-b')
  console.log(JSON.stringify(log, null, 1))
  console.log(JSON.stringify({ label, errors }))
  await b.close()
})()
