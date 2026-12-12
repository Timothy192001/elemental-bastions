// usage: node tech.cjs <label> [moves]   -- MASTER_PLAN 8.5 pictures: each element technique (Swap two or
// three times, then the Art button) on a nearby foe. Same method as sig.cjs. Saves
// shots/tech-<label>-<move>-<n>.png and prints the hit counts and the foe's health before and after.
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
const all = 'wheel,volley,daggers,geyser,boulder,quake,blade,cannon'
const want = (process.argv[3] || all).split(',')
const PLAN = {
  // element, swaps from the Art, distance to the foe, camera [side, up, back, ahead], picture times after the press
  wheel: { el: 'fire', swaps: 2, dist: 9, cam: [2.6, 0.2, 3.2, 5], times: [0.25, 0.42, 0.6, 0.85] },
  volley: { el: 'fire', swaps: 3, dist: 9, cam: [2.6, 0.2, 3.2, 5], times: [0.14, 0.3, 0.5, 0.75] },
  daggers: { el: 'water', swaps: 2, dist: 9, cam: [2.6, 0.2, 3.2, 5], times: [0.15, 0.27, 0.36, 0.55] },
  geyser: { el: 'water', swaps: 3, dist: 9, cam: [2.6, 0.6, 3.2, 5], times: [0.4, 0.8, 1.0, 1.5] },
  boulder: { el: 'earth', swaps: 2, dist: 10, cam: [2.6, 0.6, 3.2, 5], times: [0.3, 0.6, 0.85, 1.25] },
  quake: { el: 'earth', swaps: 3, dist: 9, cam: [2.6, 0.6, 3.2, 5], times: [0.32, 0.55, 0.8, 1.2] },
  blade: { el: 'air', swaps: 2, dist: 10, cam: [2.6, 0.2, 3.2, 5], times: [0.14, 0.24, 0.4, 0.6] },
  cannon: { el: 'air', swaps: 3, dist: 9, cam: [2.6, 0.2, 3.2, 5], times: [0.25, 0.45, 0.65, 0.9] },
}
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  for (const mv of want) {
    const plan = PLAN[mv]
    const el = plan.el
    const p = await b.newPage({ viewport: { width: 960, height: 600 } })
    p.on('pageerror', (e) => errors.push(mv + ' pageerror ' + e.message))
    p.on('console', (m) => { if (m.type() === 'error') errors.push(mv + ' console ' + m.text()) })
    await p.addInitScript(() => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', damageNumbers: false })) } catch {} })
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 180000 })
    await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
    await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
    await p.click(`#choices .choice[data-faction="${el}"]`, { timeout: 180000 })
    await p.click('.ebq-start', { timeout: 180000 })
    await p.evaluate(() => window.__bastions.skipIntro())
    const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
    await frames(10)
    await p.evaluate(() => window.__bastions.freezeSim(true))
    await p.addStyleTag({ content: '.ebc-feed, .ebm-radar, #eb-fps, #touch { visibility: hidden !important }' })
    const B = (fn, a) => p.evaluate(fn, a)
    const sim = (t) => B((t) => window.__bastions.advanceSim(t), t)
    const snap = async (name) => {
      await frames(2)
      await p.screenshot({ path: `shots/tech-${label}-${mv}-${name}.png` })
    }
    const at = process.env.AT ? process.env.AT.split(',').map(Number) : [24, 12]
    const foe = await B((a) => window.__bastions.warpFoe(a[0], a[1]), at)
    const yaw = process.env.YAW ? +process.env.YAW : 0.9
    const s = { x: foe.x - Math.sin(yaw) * plan.dist, z: foe.z - Math.cos(yaw) * plan.dist, yaw }
    await B((s) => { window.__bastions.warp(s.x, s.z); window.__bastions.hold({ yaw: s.yaw }) }, s)
    // FACE=1: a close camera in front of the caster, to check the karate clip
    const [side, up, back, ahead] = process.env.FACE ? [2.2, -0.6, -3.2, 0] : plan.cam
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw)
    await B((a) => window.__bastions.pinCamera(a[0], a[1]), [
      [s.x + rx * side - fx * back, up + 2, s.z + rz * side - fz * back],
      [s.x + fx * ahead, process.env.FACE ? 1 : 1.2, s.z + fz * ahead],
    ])
    await sim(0.2)
    await B(() => window.__bastions.stillFoes(10))
    for (let i = 0; i < plan.swaps; i++) await B(() => { window.__bastions.act('swap'); window.__bastions.advanceSim(1 / 30) })
    const before = await B(() => window.__bastions.nearestFoe())
    await B((a) => { window.__bastions.hold({ yaw: a.yaw }); window.__bastions.act('art'); window.__bastions.advanceSim(1 / 30) }, { yaw })
    let t = 1 / 30
    // LIVE=1: let the game run its own frames (the sim and the animation share one clock; in headless
    // Chrome a frame is the sim's longest step, 0.05 s); otherwise step the sim exactly to each time
    if (process.env.LIVE) await B(() => window.__bastions.freezeSim(false))
    for (let i = 0; i < plan.times.length; i++) {
      if (process.env.LIVE) await frames(1) // headless frames are slow: the clip moves on about 0.2 s each
      else await sim(Math.max(0, plan.times[i] - t))
      t = plan.times[i]
      await snap(String(i + 1))
    }
    if (process.env.LIVE) await B(() => window.__bastions.freezeSim(true))
    await sim(1.5)
    const info = await B(() => window.__bastions.sigInfo())
    const after = await B(() => window.__bastions.nearestFoe())
    console.log(mv, 'button', info.button, 'made', JSON.stringify(info.tech.made), 'hits', info.tech.hits, 'foe hp', before.hp.toFixed(0), '->', after.hp.toFixed(0), 'energy', info.energy.toFixed(0))
    await p.close()
  }
  console.log(JSON.stringify({ label, errors }))
  await b.close()
})()
