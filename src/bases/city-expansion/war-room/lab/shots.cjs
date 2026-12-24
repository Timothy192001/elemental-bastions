// Pictures of the War Room through its lab (npm run dev first). env: FACTIONS=stone,flame SEED=1 LOW=1 NIGHT=1
// VIEWS=enter,air,table,hall,show OUT=<folder> PORT=47321
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const OUT = env.OUT || '/tmp/war-room'
const VIEWS = {
  enter: [[0.7, 1.75, 12.6], [0, 1.6, 0], 58], air: [[11, 12, 16], [0, 0.4, -1.4], 48], table: [[1.7, 2.35, 3.3], [0, 0.85, -0.1], 48],
  hall: [[1.3, 1.7, -2.3], [-0.6, 2.05, -8], 72], show: [[2.4, 1.7, 1], [8.1, 1.75, 0.95], 82], other: [[-2.4, 1.7, 1], [-8.1, 1.75, 0.95], 82],
  legs: [[2.6, 0.9, 5], [0, 0.6, 0], 45], cups: [[3.6, 1.65, -5], [4.2, 1.2, -7.1], 58],
}
;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const open = async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    page.setDefaultTimeout(240000)
    page.on('pageerror', (e) => console.log('ERROR', e.message))
    page.on('console', (m) => /error|warn/i.test(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(m.type(), m.text().slice(0, 600)))
    return page
  }
  await Promise.all((env.FACTIONS || 'stone,flame,gale,tide').split(',').map(async (f) => {
    const page = await open()
    await page.goto(`http://127.0.0.1:${env.PORT || 47321}/src/bases/city-expansion/war-room/lab/?faction=${f}&seed=${env.SEED || 1}${env.LOW ? '&low' : ''}${env.NIGHT ? '&night' : ''}`)
    await page.waitForFunction(() => window.lab)
    await page.evaluate(() => { window.lab.hold(true); window.lab.step(20) })
    for (const v of (env.VIEWS || 'enter,table,hall').split(',')) {
      await page.evaluate((x) => window.lab.shoot(...x), VIEWS[v])
      await page.screenshot({ path: `${OUT}/${f}-${v}.jpg`, type: 'jpeg', quality: 88 })
    }
    console.log(f, JSON.stringify(await page.evaluate(() => window.lab.info())))
  }))
  await browser.close()
})()
