// Pictures of the quarters from fixed places. With `npm run dev` running:
//   node src/bases/city-expansion/hero-quarters/lab/shots.cjs <out dir> [faction] [view,view] [level] [detail]
// DO=<script> runs in the page first (`lab.quarters.interact('hero-quarters:armor-samurai')`); T=<seconds> to wait after.
const { chromium } = require('playwright')
const [out = '.', faction = 'stone', views = 'front,yard,stands', level = '1', detail = 'high'] = process.argv.slice(2)
// (hero: where they stand; from, to, field of view)
const VIEWS = {
  front: { hero: [0.9, 9.4, 3.1], cam: [[4.5, 7.5, 22], [0, 2, 0], 50] },
  gate: { hero: [0, 8.6, 3.14], cam: [[1, 2.1, 15.5], [0, 2.4, 0], 55] },
  yard: { hero: [2.6, 6.6, 3.8], cam: [[7.6, 3.6, 10.2], [-2, 1.7, 0], 58] },
  monument: { hero: [1.2, 9, 3.4], cam: [[3.4, 2.2, 14.6], [0, 3.6, 4], 58] },
  crest: { hero: [6, 9, 0], cam: [[1, 2.4, 9.6], [0, 1.6 + 0.75 * level, 4], 45] },
  plinth: { hero: [-3.7, 4, -1.57], cam: [[-3.2, 1.7, 5.4], [-5.6, 1.25, 4], 45] },
  banners: { hero: [0, 8, 3], cam: [[-3.5, 2.2, 6.6], [-8.8, 2.1, 1.5], 55] },
  hall: { hero: [0, -5.3, 3.14], cam: [[0, 5.6, 1.6], [0, 0.9, -7.6], 58] },
  stands: { hero: [-1.3, -7, 3.14], cam: [[-1.3, 2.1, -3.6], [-1.3, 1.05, -9.2], 72] },
  robe: { hero: [3, -5, 0], cam: [[-1.6, 1.75, -6.6], [-2.6, 1.15, -9.2], 46] },
  armor: { hero: [0, -5, 0], cam: [[4.2, 1.7, -6.2], [5.1, 1.1, -9.2], 52] },
  weapons: { hero: [0, -5, 0], cam: [[-5.6, 1.7, -5.3], [-8.9, 1.35, -5.4], 58] },
  arms: { hero: [0, -5, 0], cam: [[7, 1.7, -5.6], [8.7, 1, -6.5], 48] },
  hero: { hero: [2.6, 1, 0.5], cam: [[3.6, 1.6, 3.4], [2.6, 1.05, 1], 40] },
  back: { hero: [2.6, 1, 3.6], cam: [[3.6, 1.7, 3.4], [2.6, 1.05, 1], 40] },
  bed: { hero: [0, -5, 0], cam: [[5.2, 2.3, -4], [8.6, 0.4, -5], 55] },
}
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } })
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall/.test(m.text()) && console.log(m.type(), m.text().slice(0, 400)))
  await page.goto(`http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/hero-quarters/lab/?still&faction=${faction}&level=${level}&detail=${detail}${process.env.Q ? `&${process.env.Q}` : ''}`)
  await page.waitForFunction('window.lab', null, { timeout: 60000 })
  console.log('clothes, hero', await page.evaluate(() => window.lab.ready), 'scans', await page.evaluate(() => window.lab.quarters.surfaces.surfaces.scans))
  await page.evaluate(() => window.lab.play(3))
  if (process.env.DO) await page.evaluate(process.env.DO)
  for (const v of views.split(',')) {
    const { hero, cam } = VIEWS[v]
    await page.evaluate(([h, t]) => (window.lab.stand(...h), window.lab.play(t)), [hero, Number(process.env.T || 0.6)])
    await page.evaluate((a) => window.lab.view(...a), cam)
    await page.screenshot({ path: `${out}/${faction}-${level}-${v}.jpg`, quality: 88, type: 'jpeg' })
  }
  console.log(JSON.stringify(await page.evaluate(() => window.lab.info())))
  if (process.env.TRIS) console.log(await page.evaluate(() => window.lab.tris()))
  await browser.close()
})()
