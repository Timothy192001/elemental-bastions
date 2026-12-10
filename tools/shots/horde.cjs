// Fortress Siege horde pictures (tools/horde-lab). Needs `npm run dev` on 47321 (or PORT).
//   node tools/shots/horde.cjs [outDir]
// Prints the horde's numbers per shot: alive, kills, routs, arrows, draw calls, triangles.
const { chromium } = require('playwright')
const path = require('path')
const out = process.argv[2] || 'docs/master-plan'
const port = process.env.PORT || 47321
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('page:', m.text()) })
  page.on('pageerror', (e) => console.log('pageerror:', e.message))
  await page.goto(`http://127.0.0.1:${port}/tools/horde-lab/`)
  await page.waitForFunction(() => window.lab, null, { timeout: 60000 })
  const t0 = Date.now()
  const ok = await page.evaluate(() => window.lab.load())
  console.log('baked', ok, ((Date.now() - t0) / 1000).toFixed(1) + ' s')
  const shot = async (name, from, to) => {
    await page.evaluate(([f, t]) => window.lab.view(f, t), [from, to])
    const info = await page.evaluate(() => window.lab.frame())
    await page.screenshot({ path: path.join(out, name) })
    console.log(name, JSON.stringify({ drawn: info.drawn, swords: info.swords, bows: info.bows, arrows: info.arrows, calls: info.calls, tris: info.tris }))
  }
  const n = Number(process.env.N || 360)
  console.log('mix', JSON.stringify(await page.evaluate((n) => window.lab.setup(n), n)))
  await page.evaluate(() => window.lab.run(1.5, false))
  await shot('10.h-ranks.jpg', [14, 6, 6], [0, 1.2, 30])
  await shot('10.h-ranks-close.jpg', [3.5, 1.9, 21.5], [0, 1.4, 27])
  await shot('10.h-archers.jpg', [-4, 2.2, 42], [0, 1.4, 34])
  await page.evaluate(() => window.lab.charge())
  console.log('run', JSON.stringify(await page.evaluate(() => window.lab.run(4.5))))
  await shot('10.h-charge.jpg', [9, 7, -12], [0, 1, 10])
  console.log('run', JSON.stringify(await page.evaluate(() => window.lab.run(6))))
  await shot('10.h-melee.jpg', [5, 3.2, -6], [0, 1, 2])
  await shot('10.h-above.jpg', [0, 34, -22], [0, 0, 6])
  console.log('run', JSON.stringify(await page.evaluate(() => window.lab.run(20))))
  await shot('10.h-mowed.jpg', [7, 5, -9], [0, 0.8, 4])
  await browser.close()
})()
