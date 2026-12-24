// Pictures of the barracks from fixed places. With `npm run dev` running:
//   node src/bases/city-expansion/garrison-barracks/lab/shots.cjs <out dir> [faction] [view,view] [tier] [quality]
// T=<seconds,...> to picture several moments; DO=<script> runs in the page first (`lab.barracks.assign('shield-1','wall')`).
const { chromium } = require('playwright')
const [out = '.', faction = 'stone', views = 'front,armory,squads,wall', tier = '1', quality = 'high'] = process.argv.slice(2)
const VIEWS = {
  front: [[3, 8, 25], [0, 2.2, -1], 50],
  gate: [[1.2, 1.9, 17.5], [0, 1.9, 2], 55],
  yard: [[8.6, 4.2, 10.8], [-3, 1.2, -3], 55],
  hall: [[-3.5, 2.6, 3], [0.8, 3.2, -8], 60],
  door: [[1.6, 1.8, -1.6], [0, 1.6, -7], 55],
  armory: [[-6.6, 2.1, 1.9], [-12.6, 1.3, -3.3], 60],
  bay1: [[-10.2, 1.7, -6.6], [-13.4, 1.25, -6.9], 62],
  bay2: [[-10.2, 1.7, -3.1], [-13.4, 1.25, -3.4], 62],
  bay3: [[-10.2, 1.7, 0.4], [-13.4, 1.25, 0.1], 62],
  bay4: [[-10.2, 1.7, 3.9], [-13.4, 1.25, 3.6], 62],
  squads: [[0, 2.0, 7.2], [0, 1.05, 0], 62],
  infantry: [[-1.9, 1.6, 4.6], [-2.6, 1.05, 0.4], 45],
  skirmisher: [[-6.2, 1.6, 4.6], [-6.95, 1.05, 0.4], 45],
  shield: [[3.2, 1.6, 4.6], [2.5, 1.05, 0.4], 45],
  breaker: [[7.5, 1.6, 4.6], [6.8, 1.05, 0.4], 45],
  side: [[6.2, 1.35, 1.9], [2.55, 1.1, 0.6], 42],
  close: [[-2.3, 1.55, 2.7], [-2.6, 1.3, 0.8], 40],
  hands: [[-3.35, 1.3, 1.95], [-2.8, 1.12, 1.0], 36],
  wall: [[3.6, 5.2, 4.6], [12, 2.9, -2], 55],
  walk: [[11.4, 4.4, -9.8], [12.5, 3.4, 0], 58],
  stair: [[6.2, 2.4, 8.8], [10.4, 1.4, 4], 55],
}
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } })
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall/.test(m.text()) && console.log(m.type(), m.text().slice(0, 400)))
  await page.goto(`http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/garrison-barracks/lab/?still&faction=${faction}&seed=${process.env.SEED || 1}&tier=${tier}&quality=${quality}`)
  await page.waitForFunction('window.lab', null, { timeout: 60000 })
  console.log('soldiers', await page.evaluate(() => window.lab.barracks.ready))
  if (process.env.DO) await page.evaluate(process.env.DO)
  const T = (process.env.T || '1').split(',').map(Number)
  let now = 0
  for (const t of T) {
    await page.evaluate((s) => window.lab.play(s), Math.max(0, t - now))
    now = t
    for (const v of views.split(',')) {
      await page.evaluate((a) => window.lab.view(...a), VIEWS[v])
      await page.screenshot({ path: `${out}/${faction}-${v}${T.length > 1 ? `-${t}` : ''}.jpg`, quality: 88, type: 'jpeg' })
    }
  }
  console.log(JSON.stringify(await page.evaluate(() => window.lab.info())))
  await browser.close()
})()
