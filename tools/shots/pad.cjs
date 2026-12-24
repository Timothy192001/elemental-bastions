// usage: node pad.cjs <label>   -- MASTER_PLAN 7.2 pictures: controller focus in the main menu, the match setup and
// the pause menu, driven through the fake controller hook (window.__bastions.pad / padSample).
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}') })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions)
  const frames = (n) => p.evaluate((n) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }), n)
  // press buttons (indices) and step: padSample in menus, advanceSim in a match
  const tap = (btns, match = false) => p.evaluate((a) => {
    const B = window.__bastions
    const s = { axes: [0, 0, 0, 0], buttons: Array(17).fill(false) }
    for (const i of a.btns) s.buttons[i] = true
    B.pad(s); a.match ? B.advanceSim(1 / 30) : B.padSample()
    B.pad({ axes: [0, 0, 0, 0], buttons: Array(17).fill(false) }); a.match ? B.advanceSim(1 / 30) : B.padSample()
  }, { btns, match })
  await frames(3)
  await tap([15]); await tap([15])
  await frames(2)
  await p.screenshot({ path: `shots/pad-${label}-menu.png` })
  await tap([0])
  for (let i = 0; i < 3; i++) await tap([13])
  await frames(2)
  await p.screenshot({ path: `shots/pad-${label}-setup.png` })
  for (let i = 0; i < 12; i++) { const f = await p.evaluate(() => window.__bastions.padInfo().focus || ''); if (/start/i.test(f)) break; await tap([13]) }
  await tap([0])
  await frames(2)
  await p.evaluate(() => window.__bastions.skipIntro())
  await frames(8)
  await p.evaluate(() => window.__bastions.freezeSim(true))
  await tap([9], true)
  await tap([13]); await tap([13])
  await frames(2)
  await p.screenshot({ path: `shots/pad-${label}-pause.png` })
  console.log(JSON.stringify({ label, info: await p.evaluate(() => window.__bastions.padInfo()), errors }))
  await b.close()
})()
