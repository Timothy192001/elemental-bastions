// Pictures of a row of every trade (`npm run dev` first): node src/features/hero-grade-npcs/lab/shots.cjs <out folder>
// env: PORT (47321), FACTION (stone), QUALITY (high), SEED (3), PLAIN=1 as they were before, VIEWS=row,faces,... SIZE=1500x700
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const out = process.argv[2] || 'shots'
const { PORT = 47321, FACTION = 'stone', QUALITY = 'high', SEED = 3, PLAIN, VIEWS = 'row', SIZE = '1500x700' } = process.env
const VIEW = {
  row: [[-0.7, 1.5, 9], [-0.7, 0.9, 0], 26],
  back: [[-0.7, 1.9, -9], [-0.7, 0.9, 0], 26],
  side: [[-8.6, 1.4, 5.5], [-0.7, 0.9, 0], 24],
  faces: [[-1.4, 1.62, 4.2], [-1.4, 1.5, 0], 24],
  merchant: [[3.4, 1.45, 3.4], [3.4, 0.95, 0], 36], smith: [[1.2, 1.45, 3.4], [1.6, 0.95, 0], 36], guard: [[0.1, 1.45, 3.4], [0.1, 0.95, 0], 38], recruit: [[-1.3, 1.45, 3.4], [-1.3, 0.95, 0], 36],
  villagers: [[-3.8, 1.45, 4.2], [-3.8, 0.95, 0], 40], face: [[-2.6, 1.62, 1.1], [-2.7, 1.6, 0], 26], guardface: [[0.35, 1.65, 1.1], [0.1, 1.6, 0], 26], smithface: [[1.7, 1.62, 1.2], [1.6, 1.55, 0], 28], feet: [[0.4, 0.5, 1.6], [0.1, 0.08, 0], 26], boot: [[0.35, 0.25, 0.8], [0.17, 0.05, 0.05], 24], shoulder: [[-3.4, 1.9, 2], [-4.1, 1.35, 0], 40], mneck: [[3.7, 1.75, 1.1], [3.4, 1.45, 0], 34], mside: [[2.6, 1.9, 0.6], [3.4, 1.4, 0], 34], sole: [[0.05, 0.35, 0.8], [0.1, 0.05, 0.05], 34], mhand: [[2.9, 1.2, 1.2], [3.2, 1.0, 0.1], 34], neck: [[-0.4, 1.7, 1.1], [0.1, 1.5, 0], 30], fist: [[-0.55, 1.3, 1.2], [-0.3, 1.15, 0.1], 24], palm: [[-3.1, 1.2, 1.3], [-2.7, 0.95, 0.1], 26], hands: [[-1.3, 1.25, 1.5], [-1.3, 1.15, 0], 26],
}
;(async () => {
  const [width, height] = SIZE.split('x').map(Number)
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall/.test(m.text())) console.log(m.type(), m.text().slice(0, 1500)) })
  await page.goto(`http://127.0.0.1:${PORT}/src/features/hero-grade-npcs/lab/index.html?hand=1&faction=${FACTION}&quality=${QUALITY}&seed=${SEED}${PLAIN ? '&plain=1' : ''}`)
  await page.waitForFunction(() => window.lab, null, { polling: 200 })
  if (process.env.FULL) await page.evaluate(() => window.lab.full())
  if (process.env.WITHOUT) await page.evaluate((w) => window.lab.without(w), process.env.WITHOUT)
  await page.waitForFunction(() => window.lab.work(), null, { polling: 300, timeout: 60000 })
  console.log(JSON.stringify(await page.evaluate(() => window.lab.dresser.info())))
  if (process.env.PARTS) console.log(JSON.stringify(await page.evaluate(() => window.lab.parts()), null, 0).replace(/\},/g, '},\n'))
  if (process.env.SUN) await page.evaluate((s) => window.lab.sun(...s), process.env.SUN.split(',').map(Number))
  await page.evaluate((t) => window.lab.run(t), Number(process.env.T ?? 1.5))
  if (process.env.FAR) await page.evaluate(() => { window.lab.player.z = 40; window.lab.run(0.1) })
  fs.mkdirSync(out, { recursive: true })
  for (const v of VIEWS.split(',')) {
    const [from, to, fov] = VIEW[v]
    console.log(v, JSON.stringify(await page.evaluate(([f, t, k]) => { window.lab.see(f, t, k); return window.lab.draw() }, [from, to, fov])))
    await page.screenshot({ path: path.join(out, `${FACTION}-${v}${PLAIN ? '-before' : ''}${process.env.TAG ?? ''}.png`) })
  }
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })
