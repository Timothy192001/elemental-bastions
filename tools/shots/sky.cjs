// usage: node sky.cjs <label> [timeOfDay] [quality]   env: SPOTS (camera spots JSON), WEATHER (clear|rain), RIPS (ripples per spot)
const { chromium } = require('playwright')
const [label, tod] = [process.argv[2], process.argv[3]]
const QUALITY = process.argv[4] || 'high'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text().slice(0, 200)) })
  await p.addInitScript((Q) => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: Q })) } catch {} }, QUALITY)
  await p.goto('http://127.0.0.1:47321/')
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click(`#choices .choice[data-faction="earth"]`)
  await p.click('.ebq-start')
  await p.evaluate(() => window.__bastions.skipIntro())
  await p.clock.install()
  const frames = async (n) => { for (let i = 0; i < n; i++) await p.clock.runFor(1000 / 30) }
  const B = (f, a) => p.evaluate(f, a)
  if (tod) await B((t) => window.__bastions.timeOfDay(t), tod)
  if (process.env.WEATHER) await B((w) => window.__bastions.weather(w), process.env.WEATHER)
  await B(() => { for (const id of ['hud', 'touch']) { const e = document.getElementById(id); if (e) e.style.visibility = 'hidden' } document.querySelectorAll('.ebm-radar, .ebs-gear, #btn-help, #btn-settings, .ebs-settings-btn').forEach((e) => (e.style.visibility = 'hidden')) })
  await B(() => { window.__bastions.warp(-96, -78); window.__bastions.hold({ yaw: 2.4 }) })
  await frames(10)
  await p.addStyleTag({ content: 'button, #btn-help { visibility: hidden !important }' })
  const spots = process.env.SPOTS ? JSON.parse(process.env.SPOTS) : {
    wide: [[-150, 45, -150], [-40, 0, -40]],
    captain: [[-93.6, 1.6, -75.4], [-96, 1.1, -78]],
    gate: [[-78, 7, -78], [-102, 3, -102]],
    forest: [[-110, 3, -95], [-80, 4, -55]],
    lava: [[122, 7, -124], [136, 0, -140]],
  }
  for (const [name, [from, to]] of Object.entries(spots)) {
    await B(([f, t]) => window.__bastions.pinCamera(f, t), [from, to])
    const pre = process.env.RIPS ? JSON.parse(process.env.RIPS)[name] : null
    if (pre) {
      for (const step of pre) {
        await B((rs) => rs.forEach(([x, z, s]) => window.__bastions.ripple(x, z, s)), step)
        await frames(9)
      }
    }
    await frames(3)
    await p.screenshot({ path: `shots/sky-${label}-${name}.png` })
  }
  console.log(label, JSON.stringify(errors))
  await b.close()
})()
