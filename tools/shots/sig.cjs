// usage: node sig.cjs <label> [elements]   -- MASTER_PLAN 7.1 pictures: each element's signature move
// (Swap, then the Art button) on a nearby foe. Same method as fire.cjs. Saves shots/sig-<label>-<element>-<n>.png.
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
const want = (process.argv[3] || 'fire,water,earth,air').split(',')
const PLAN = {
  // distance to the foe, camera [side, up, back, ahead], picture times after the press
  fire: { dist: 5.5, cam: [6, 0.6, -0.5, 2.8], times: [0.25, 0.7, 1.4, 2.4], hold: true },
  water: { dist: 6, cam: [4.5, 2.6, 2, 4], times: [0.2, 0.3, 0.42, 0.6] },
  earth: { dist: 9, at: [30, -8], cam: [2.2, 3.2, 6.5, 7], times: [0.32, 0.55, 0.85, 1.3] },
  air: { dist: 8, cam: [2.5, 3.8, 7.5, 7], times: [0.5, 1.3, 2.2, 3.2] },
}
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  for (const el of want) {
    const plan = PLAN[el]
    const p = await b.newPage({ viewport: { width: 960, height: 600 } })
    p.on('pageerror', (e) => errors.push(el + ' pageerror ' + e.message))
    p.on('console', (m) => { if (m.type() === 'error') errors.push(el + ' console ' + m.text()) })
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
    await p.addStyleTag({ content: '.ebc-feed, .ebm-radar, #eb-fps, #touch { visibility: hidden !important }' })
    const B = (fn, a) => p.evaluate(fn, a)
    const sim = (t) => B((t) => window.__bastions.advanceSim(t), t)
    const snap = async (name) => {
      await frames(2)
      console.log(el, name, JSON.stringify(await B(() => window.__bastions.sigInfo())))
      await p.screenshot({ path: `shots/sig-${label}-${el}-${name}.png` })
    }
    const foe = plan.at ? await B((a) => window.__bastions.warpFoe(a[0], a[1]), plan.at) : await B(() => window.__bastions.nearestFoe())
    const yaw = process.env.YAW ? +process.env.YAW : (plan.yaw ?? 0.9)
    const s = { x: foe.x - Math.sin(yaw) * plan.dist, z: foe.z - Math.cos(yaw) * plan.dist, yaw }
    await B((s) => { window.__bastions.warp(s.x, s.z); window.__bastions.hold({ yaw: s.yaw }) }, s)
    const [side, up, back, ahead] = plan.cam
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw)
    await B((a) => window.__bastions.pinCamera(a[0], a[1]), [
      [s.x + rx * side - fx * back, up + 2, s.z + rz * side - fz * back],
      [s.x + fx * ahead, 1.2, s.z + fz * ahead],
    ])
    await sim(0.2)
    await B(() => { window.__bastions.act('swap'); window.__bastions.advanceSim(1 / 30) })
    await B((a) => { window.__bastions.hold({ yaw: a.yaw, ability: a.hold }); window.__bastions.act('art'); window.__bastions.advanceSim(1 / 30) }, { yaw, hold: !!plan.hold })
    let at = 1 / 30
    for (let i = 0; i < plan.times.length; i++) {
      await sim(Math.max(0, plan.times[i] - at))
      at = plan.times[i]
      await snap(String(i + 1))
    }
    await p.close()
  }
  console.log(JSON.stringify({ label, errors }))
  await b.close()
})()
