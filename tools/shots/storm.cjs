// usage: node storm.cjs [outDir] -- MASTER_PLAN 9.6 Harmony Storm: the Harmonist in a Siege match on the
// first map, foes placed round him, the meter filled, then the storm called: pictures of the rise, the
// bubble and orbit, a stream of shots, the air blast and the landing slam, plus stormInfo() at each step
// and the frame cost while the storm is up. PORT (default 47321), W / H (default 844 x 390).
const { chromium } = require('playwright')
const out = process.argv[2] || '/tmp'
const W = Number(process.env.W || 844)
const H = Number(process.env.H || 390)
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  // PHONE=1: a touch phone (the pad and the Storm button show)
  const phone = process.env.PHONE === '1'
  const p = await (await b.newContext({ viewport: { width: W, height: H }, hasTouch: phone, isMobile: phone })).newPage()
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript((q) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false }))
      localStorage.setItem('eb_match', JSON.stringify({ map: 'bastions', mode: 'siege', bender: 'harmonist', army: 25, teams: 'ffa' }))
    } catch {}
  }, process.env.Q || 'medium')
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="fire"]', { timeout: 180000 })
  await p.click('[data-key="bender:harmonist"]', { timeout: 60000 })
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  const B = (fn, a) => p.evaluate(fn, a)
  // only the script moves the game on (headless frames would add time between steps)
  await B(() => window.__bastions.freezeSim(true))
  await B(() => window.__bastions.advanceSim(3))
  // out on the open field by the centre shrine
  await B(([x, z]) => window.__bastions.warp(x, z), [Number(process.env.X || 14), Number(process.env.Z || 10)])
  await B(() => window.__bastions.advanceSim(0.5))
  const me = await B(() => window.__bastions.snapshot().player)
  // foes in a loose crowd in front of him (the camera looks along his facing)
  const yaw = await B(() => window.__bastions.punchInfo().yaw)
  const spots = []
  for (let i = 0; i < 14; i++) {
    const d = 5 + (i % 5) * 2.6
    const a = yaw + (i - 7) * 0.16
    spots.push([me.x + Math.sin(a) * d, me.z + Math.cos(a) * d, yaw + Math.PI])
  }
  for (const el of ['earth', 'water', 'air']) await B(([el, s]) => window.__bastions.placeBots(el, s), [el, spots.splice(0, 5)])
  await B(() => window.__bastions.stillFoes(60))
  const info = async (label) => console.log(label, JSON.stringify(await B(() => window.__bastions.stormInfo())))
  // CLOSE=1: a fixed camera in front of him and to the side, without the HUD
  const CLOSE = process.env.CLOSE === '1'
  if (CLOSE) await p.addStyleTag({ content: '#hud, #touch, #topbar, #vitals, #hint { visibility: hidden !important; }' })
  const shot = async (name) => {
    await B(() => window.__bastions.advanceSim(0.02))
    if (CLOSE) {
      const s = await B(() => window.__bastions.stormInfo())
      const a = s.yaw + Number(process.env.ANG || 0.7)
      const d = Number(process.env.DIST || 7.5)
      const y = s.g + s.y + 1.2
      await B(([from, to]) => window.__bastions.pinCamera(from, to), [[s.x + Math.sin(a) * d, y + 1.2, s.z + Math.cos(a) * d], [s.x, y, s.z]])
    }
    await p.screenshot({ path: `${out}/${name}${CLOSE ? '-close' : ''}${phone ? '-phone' : ''}.png` })
  }
  await info('before')
  await B(() => window.__bastions.stormPress())
  await B(() => window.__bastions.advanceSim(0.05))
  await info('pressed (meter empty)')
  await B(() => window.__bastions.stormFill(1))
  await shot('9.6-ready')
  await B(() => window.__bastions.stormPress())
  await B(() => window.__bastions.advanceSim(0.6))
  await info('rise')
  await shot('9.6-rise')
  await B(() => window.__bastions.advanceSim(1.2))
  await info('storm')
  await shot('9.6-storm')
  await B(() => window.__bastions.hold({ attack: true }))
  await B(() => window.__bastions.advanceSim(0.32))
  await shot('9.6-shots')
  await B(() => window.__bastions.advanceSim(1.6))
  await B(() => window.__bastions.hold({}))
  await info('after stream')
  await B(() => window.__bastions.stormBlast())
  await B(() => window.__bastions.advanceSim(0.12))
  await shot('9.6-blast')
  await info('blast')
  const cost = await B(() => window.__bastions.frameCost ? window.__bastions.frameCost(20, true) : null)
  console.log('frameCost', JSON.stringify(cost))
  // on to the landing slam
  for (let k = 0; k < 400; k++) {
    const ph = await B(() => window.__bastions.stormInfo().phase)
    if (ph !== 'storm') break
    await B(() => window.__bastions.advanceSim(0.05))
  }
  await B(() => window.__bastions.advanceSim(0.2))
  await info('slam')
  await shot('9.6-slam')
  await B(() => window.__bastions.advanceSim(0.25))
  await shot('9.6-slam-land')
  await B(() => window.__bastions.advanceSim(1.5))
  await info('after')
  await shot('9.6-after')
  console.log('errors', JSON.stringify(errors.slice(0, 8)))
  await b.close()
})()
