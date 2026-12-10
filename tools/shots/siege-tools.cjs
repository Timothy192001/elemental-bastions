// usage: node siege-tools.cjs [outDir] -- Fortress Siege 10.9 looks: the siege tools (ladders, the ram, an Earth
// ramp, an ice bridge, an updraft) before the curtain wall in tools/fortress-lab/ (`lab.siege(t)`), at t 0.2 / 0.6 / 1,
// from two cameras (`<out>/10.9-siege-<cam>-<t>.jpg`). PORT (47321).
const { chromium } = require('playwright')
const out = process.argv[2] || '/tmp'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 960, height: 540 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  const port = process.env.PORT || 47321
  await p.goto(`http://127.0.0.1:${port}/tools/fortress-lab/`, { timeout: 180000 })
  await p.waitForFunction(() => window.lab, null, { timeout: 180000 })
  console.log('gate at', await p.evaluate(() => window.lab.where('gate')))
  const before = await p.evaluate(() => window.lab.frame())
  const cams = { wide: [[-30, 22, -20], [-55, 8, 34]], side: [[-8, 9, 12], [-45, 4, 30]], ram: [[12, 6, 14], [0, 3, 30]] }
  for (const t of [0.2, 0.6, 1]) {
    const info = await p.evaluate((t) => window.lab.siege(t), t)
    for (const [k, c] of Object.entries(cams)) {
      await p.evaluate((c) => window.lab.view(c[0], c[1]), c)
      const f = await p.evaluate(() => window.lab.frame())
      console.log(t, k, JSON.stringify(info), f)
      await p.screenshot({ path: `${out}/10.9-siege-${k}-${t}.jpg`, type: 'jpeg', quality: 84 })
    }
  }
  console.log('before tools', before)
  console.log('errors', errors.length, errors.slice(0, 6))
  await b.close()
})()
