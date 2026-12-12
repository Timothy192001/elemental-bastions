// usage: node react.cjs <label>   -- MASTER_PLAN 6.6 pictures: flinches by side, a knockdown and get-up
// (Air's Gale on a foe), and the match-winning blow in slow motion (Siege, the last core broken).
// Same method as fire.cjs. Saves shots/react-<label>-<moment>.png.
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 960, height: 600 } })
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript(() => { try {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', damageNumbers: false, reduceMotion: false }))
    localStorage.setItem('eb_match', JSON.stringify({ mode: 'siege' }))
  } catch {} })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="air"]')
  await p.click('.ebq-start')
  await p.evaluate(() => window.__bastions.skipIntro())
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  await frames(10)
  await p.evaluate(() => window.__bastions.freezeSim(true))
  await p.addStyleTag({ content: '#hud, #touch, .ebc-feed, .ebm-radar, #eb-fps { visibility: hidden !important }' })
  const B = (fn, a) => p.evaluate(fn, a)
  const sim = (t) => B((t) => window.__bastions.advanceSim(t), t)
  const info = () => B(() => window.__bastions.reactInfo())
  const snap = async (name, n = 2) => {
    await frames(n)
    console.log(name, JSON.stringify(await info()))
    await p.screenshot({ path: `shots/react-${label}-${name}.png` })
  }
  const nearFoe = async (dist, yaw) => {
    const foe = await B(() => window.__bastions.nearestFoe())
    if (!foe) return null
    const s = { x: foe.x - Math.sin(yaw) * dist, z: foe.z - Math.cos(yaw) * dist, yaw }
    await B((s) => { window.__bastions.warp(s.x, s.z); window.__bastions.hold({ yaw: s.yaw }) }, s)
    return s
  }
  const pin = async (s, side, up, back, ahead) => {
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), rx = -Math.cos(s.yaw), rz = Math.sin(s.yaw)
    await B((a) => window.__bastions.pinCamera(a[0], a[1]), [
      [s.x + rx * side - fx * back, up, s.z + rz * side - fz * back],
      [s.x + fx * ahead, 1.0, s.z + fz * ahead],
    ])
  }
  // 1) Air's Gale (knockback 26): a knockdown, lying, getting up
  let s = await nearFoe(2.6, 1.9)
  if (s) {
    await pin(s, 3.6, 1.6, -0.5, 2.6)
    await B(() => { window.__bastions.act('art'); window.__bastions.advanceSim(1 / 30) })
    await sim(0.34)
    await snap('down-a')
    await sim(0.3)
    await snap('down-b')
    await sim(0.4)
    await snap('down-c')
    await sim(0.35)
    await snap('down-d')
    await sim(0.6)
    await snap('down-e')
    await B(() => window.__bastions.pinCamera(null, null))
  }
  // 2) sword cuts: the foe flinches away from the side it is hit on
  s = await nearFoe(1.6, 0.7)
  if (s) {
    await pin(s, 3.2, 1.9, -1.2, 1.6)
    for (let k = 0; k < 3; k++) {
      await B((yaw) => { window.__bastions.hold({ attack: true, yaw }); window.__bastions.advanceSim(1 / 30); window.__bastions.hold({ yaw }) }, s.yaw)
      await sim(0.2)
      await snap(`cut${k + 1}`)
    }
    await B(() => window.__bastions.release())
    await sim(2)
  }
  // 3) the winning blow: break two rival cores, then stand by the last one and break it
  const cores = ['earth', 'fire', 'water']
  for (const id of cores.slice(0, 2)) await B((id) => window.__bastions.strikeCore(id), id)
  await sim(0.2)
  const last = await B(() => window.__bastions.snapshot())
  const c = last.cores ? last.cores.water || null : null
  console.log('cores', JSON.stringify(last.cores || null))
  await B(() => window.__bastions.freezeSim(false))
  await B(() => window.__bastions.strikeCore('water'))
  await snap('finish-a', 1)
  await snap('finish-b', 1)
  await snap('finish-c', 2)
  await frames(12)
  await snap('finish-d', 2)
  console.log(JSON.stringify({ label, errors }))
  await b.close()
})()
