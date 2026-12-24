// Pictures of the caravans through their lab (npm run dev first). env: VISITORS=stone,flame SEED=1 LOW=1 NOBODY=1
// VIEWS=court,wagon,ox,people,deal,road,night OUT=<folder> PORT=47321
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const OUT = env.OUT || '/tmp/caravan'
;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await Promise.all((env.VISITORS || 'stone,flame,gale,tide').split(',').map(async (f) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    page.setDefaultTimeout(240000)
    page.on('pageerror', (e) => console.log('ERROR', e.message))
    page.on('console', (m) => /error|warn/i.test(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(m.type(), m.text().slice(0, 600)))
    await page.goto(`http://127.0.0.1:${env.PORT || 47321}/src/bases/city-expansion/market-economy-live/lab/?visitor=${f}&seed=${env.SEED || 1}${env.LOW ? '&low' : ''}${env.NOBODY ? '&nobody' : ''}`)
    await page.waitForFunction(() => window.lab)
    await page.evaluate(() => { window.lab.hold(true); return window.lab.caravans.ready() })
    await page.evaluate(() => { const l = window.lab; l.run(1); l.stand(l.caravans.interactions[0]); l.run(6) })
    const snap = (name) => page.screenshot({ path: `${OUT}/${f}-${name}.jpg`, type: 'jpeg', quality: 88 })
    const beside = async (name, i, from, to, fov) => { await page.evaluate((a) => window.lab.beside(...a), [i, from, to, fov]); await snap(name) }
    const court = () => page.evaluate(() => window.lab.shoot([-1.5, 3.4, 12.5], [0, 1, 27], 52))
    for (const v of (env.VIEWS || 'court,wagon,ox,people').split(',')) {
      if (v === 'court') { await court(); await snap(v) }
      if (v === 'wagon') { await beside('wagon', 0, [5, 1.9, -1.6], [0, 1.1, 1.2], 45); await beside('tail', 0, [1.2, 1.75, -3.4], [0, 1.1, 0], 48) }
      if (v === 'ox') { await beside('ox', 0, [3.4, 1.5, 7.6], [0, 0.95, 4.4], 42); await beside('head', 0, [1.6, 1.55, 7.1], [0.45, 1.2, 5.3], 34) }
      if (v === 'people') { await beside('merchant', 0, [1.9, 1.55, -3.1], [1.05, 1.15, -1.2], 40); await beside('drover', 1, [3.2, 1.5, 6.9], [1.2, 1.0, 5.2], 40) }
      if (v === 'deal') { await page.evaluate(() => { const l = window.lab; l.caravans.celebrate(); l.run(0.35) }); await beside('deal', 0, [1.7, 1.6, -3.3], [0.3, 1.0, -1.0], 46); await page.evaluate(() => window.lab.run(0.8)); await beside('deal2', 0, [1.7, 1.6, -3.3], [0.3, 0.8, -1.0], 46) }
      if (v === 'night') { await page.evaluate(() => window.lab.night(true)); await page.evaluate(() => window.lab.run(0.1)); await court(); await snap(v); await page.evaluate(() => window.lab.night(false)) }
      if (v === 'road') {
        await page.evaluate(() => { const l = window.lab; l.stand(); l.since(24); l.run(4) })
        await beside('road', 0, [5.5, 1.7, 6.5], [0, 0.9, 2.6], 48)
        await page.evaluate(() => window.lab.run(0.5))
        await beside('road2', 0, [5.5, 1.7, 6.5], [0, 0.9, 2.6], 48)
        await page.evaluate(() => { const l = window.lab; l.since(34); l.run(1) })
        await page.evaluate(() => window.lab.shoot([-6, 6, 14], [0, 1, 34], 50)); await snap('gate')
      }
    }
    console.log(f, JSON.stringify(await page.evaluate(() => window.lab.info())))
    await page.close()
  }))
  await browser.close()
})()
