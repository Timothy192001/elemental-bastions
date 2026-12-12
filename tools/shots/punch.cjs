// usage: node punch.cjs <label> [elements]   -- MASTER_PLAN 8.1 pictures: each element's 4 bending
// punches (a picture just after each hit lands) and the dash forward and backward (side-on camera).
// Saves shots/punch-<label>-<element>-<n>.png and shots/dash-<label>-<element>-<fwd|back>-<n>.png.
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
const want = (process.argv[3] || 'fire,water,earth,air').split(',')
// combo timing (combo.ts COMBOS): each hit's duration and when it lands
const HITS = {
  earth: [[0.62, 0.3], [0.64, 0.32], [0.6, 0.28], [0.95, 0.5]],
  fire: [[0.42, 0.17], [0.4, 0.16], [0.46, 0.2], [0.7, 0.3]],
  air: [[0.34, 0.13], [0.34, 0.13], [0.4, 0.16], [0.62, 0.22]],
  water: [[0.5, 0.2], [0.5, 0.2], [0.54, 0.24], [0.78, 0.34]],
}
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const log = {}
  for (const el of want) {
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
    await p.addStyleTag({ content: '.ebc-feed, .ebm-radar, #eb-fps, #touch, #hud { visibility: hidden !important }' })
    const B = (fn, a) => p.evaluate(fn, a)
    const sim = (t) => B((t) => window.__bastions.advanceSim(t), t)
    const info = () => B(() => window.__bastions.punchInfo())
    log[el] = { punches: [], dash: {} }
    // open ground away from the base, the nearest foe 2.6 m ahead
    const yaw = 0.9
    const at = el === 'earth' ? [30, -8] : el === 'water' ? [-8, 26] : el === 'air' ? [8, -26] : [-26, 8]
    const foe = await B((a) => window.__bastions.warpFoe(a[0], a[1]), at)
    const s = { x: foe.x - Math.sin(yaw) * 2.6, z: foe.z - Math.cos(yaw) * 2.6 }
    await B((s) => { window.__bastions.warp(s.x, s.z); window.__bastions.hold({ yaw: 0.9 }) }, s)
    await B(() => window.__bastions.stillFoes(60))
    await sim(0.3)
    // side-on camera at chest height, a little in front
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw)
    const pin = (side, up, back, ahead, px, pz) => B((a) => window.__bastions.pinCamera(a[0], a[1]), [
      [px + rx * side - fx * back, up, pz + rz * side - fz * back],
      [px + fx * ahead, 1.2, pz + fz * ahead],
    ])
    const me = await info()
    await pin(4.2, 3.4, -0.6, 1.3, me.x, me.z)
    // four taps, a picture just after each hit lands
    for (let i = 0; i < 4; i++) {
      const [dur, hitAt] = HITS[el][i]
      await B(() => { window.__bastions.hold({ yaw: 0.9, attack: true }); window.__bastions.advanceSim(1 / 30); window.__bastions.hold({ yaw: 0.9 }) })
      await sim(hitAt + 0.04)
      await frames(2)
      const n = await info()
      log[el].punches.push({ step: n.step, fist: n.fist, particles: n.particles, sword: n.sword })
      await p.screenshot({ path: `shots/punch-${label}-${el}-${i + 1}.png` })
      await sim(Math.max(0, dur - hitAt - 0.1))
    }
    await sim(1.6)
    // the dashes: forward, then backward (stick pulled back); the body should face forward both times
    for (const back of [false, true]) {
      const tag = back ? 'back' : 'fwd'
      const a = await info()
      await pin(5, 3.4, back ? 1 : -1.5, back ? -1.5 : 2.5, a.x, a.z)
      await B((back) => { window.__bastions.hold({ yaw: 0.9, forward: back ? -1 : 0 }); window.__bastions.act('dash'); window.__bastions.advanceSim(1 / 30) }, back)
      const shots = []
      for (const t of [0.06, 0.16]) {
        await sim(t - (shots.length ? 0.06 : 1 / 30))
        await frames(2)
        const n = await info()
        shots.push({ dashT: n.dashT, yaw: n.yaw, particles: n.particles })
        await p.screenshot({ path: `shots/dash-${label}-${el}-${tag}-${shots.length}.png` })
      }
      await B(() => window.__bastions.hold({ yaw: 0.9 }))
      await sim(0.8)
      const e = await info()
      const moved = (e.x - a.x) * fx + (e.z - a.z) * fz
      log[el].dash[tag] = { moved: +moved.toFixed(2), yawKept: Math.abs(e.yaw - 0.9) < 0.05, shots }
    }
    await p.close()
  }
  console.log(JSON.stringify(log, null, 1))
  console.log(JSON.stringify({ label, errors }))
  await b.close()
})()
