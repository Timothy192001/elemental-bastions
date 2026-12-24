// Pictures of the Marketplace through its lab (npm run dev first). env: FACTIONS=stone,flame SEED=1 LOW=1 NOBODY=1
// VIEWS=square,gate,air,stalls,people,night OUT=<folder> PORT=47321
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const OUT = env.OUT || '/tmp/market'
;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.setDefaultTimeout(240000)
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  page.on('console', (m) => /error|warn/i.test(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(m.type(), m.text().slice(0, 400)))
  for (const f of (env.FACTIONS || 'stone,flame,gale,tide').split(',')) {
    await page.goto(`http://127.0.0.1:${env.PORT || 47321}/src/bases/city-expansion/marketplace/lab/?faction=${f}&seed=${env.SEED || 1}${env.LOW ? '&low' : ''}${env.NOBODY ? '&nobody' : ''}`)
    await page.waitForFunction(() => window.lab)
    await page.evaluate(() => { window.lab.hold(true); return window.lab.market.ready })
    const stalls = await page.evaluate(() => window.lab.market.layout.stalls)
    const shot = async (name, ...a) => {
      await page.evaluate((x) => window.lab.shoot(...x), a)
      await page.screenshot({ path: `${OUT}/${f}-${name}.jpg`, type: 'jpeg', quality: 88 })
    }
    for (const v of (env.VIEWS || 'square,stalls').split(',')) {
      if (v === 'square') await shot(v, [0.6, 1.75, 9.6], [0, 1.55, 0], 1, 62, [0, 9])
      if (v === 'gate') await shot(v, [2.5, 1.7, 20], [0, 2.4, 8], 1, 50, [0, 19])
      if (v === 'air') await shot(v, [10, 13, 19], [0, 0.5, -1], 1, 48, [0, 9])
      if (v === 'night') { await page.evaluate(() => window.lab.night(true)); await shot(v, [0.6, 1.75, 9.6], [0, 1.55, 0], 1, 62, [0, 9]); await page.evaluate(() => window.lab.night(false)) }
      if (v === 'people') for (const s of stalls.slice(0, Number(env.PEOPLE || 2))) {
        const at = (x, z) => [s.x + x * Math.cos(s.yaw) + z * Math.sin(s.yaw), s.z - x * Math.sin(s.yaw) + z * Math.cos(s.yaw)]
        const [cx, cz] = at(0.7, 1.9), [ex, ez] = at(1.6, 0.2), [tx, tz] = at(0, 0.2)
        await shot(`${s.merchant}-idle`, [cx, 1.5, cz], [tx, 1.3, tz], 2, 45, [0, 9])
        await shot(`${s.merchant}-greets`, [cx, 1.5, cz], [tx, 1.3, tz], 2, 45, at(0.7, 2.2))
        await shot(`${s.merchant}-side`, [ex, 1.4, ez], [tx, 1.0, tz], 1, 60, at(0.7, 2.2))
      }
      if (v === 'stalls') for (const s of stalls) {
        const at = (x, z) => [s.x + x * Math.cos(s.yaw) + z * Math.sin(s.yaw), s.z - x * Math.sin(s.yaw) + z * Math.cos(s.yaw)]
        const [cx, cz] = at(s.side * 0.9, 4.9), [tx, tz] = at(s.side * 0.35, 0)
        await shot(s.merchant, [cx, 1.7, cz], [tx, 1.35, tz], 1, 50, at(s.side * 0.9, 3.4))
      }
    }
    console.log(f, JSON.stringify(await page.evaluate(() => window.lab.info())))
  }
  await browser.close()
})()
