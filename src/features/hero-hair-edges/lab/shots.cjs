// Pictures of the fighters' hair (lab/). With a dev server running (PORT, default 47517):
//   OUT=/tmp/hair BODIES=fire,air OUTFITS=robes,samurai PAIR=1 node src/features/hero-hair-edges/lab/shots.cjs
const fs = require('fs')
const { chromium } = require('playwright')
const PORT = process.env.PORT || 47517
const OUT = process.env.OUT || '/tmp/hair'
const views = (process.env.VIEWS || 'front:day,three:day,side:day,rear:day,back:day,top:day,rear:dusk,front:dusk').split(',').map((v) => v.split(':'))
;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  page.on('console', (m) => /error|warn/i.test(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(m.type(), m.text().slice(0, 600)))
  await page.goto(`http://127.0.0.1:${PORT}/src/features/hero-hair-edges/lab/`)
  await page.waitForFunction(() => window.lab, null, { timeout: 120000 })
  for (const o of (process.env.OUTFITS || 'robes').split(',')) for (const b of (process.env.BODIES || 'fire').split(',')) {
    const ok = await page.evaluate(([id, of]) => window.lab.load(id, of), [b, o])
    if (ok !== 'ok') { console.log(b, o, ok); continue }
    const body = o === 'robes' ? b : `${b}-${o}`
    console.log(body, JSON.stringify(await page.evaluate((x) => window.lab.hair(x), body)))
    const take = async (tag) => {
      const url = await page.evaluate(([s, c]) => window.lab.sheet(s, c), [views.map(([view, light]) => ({ body, view, light })), 4])
      fs.writeFileSync(`${OUT}/${body}${tag}.jpg`, Buffer.from(url.split(',')[1], 'base64'))
    }
    if (process.env.PAIR) { await page.evaluate(() => window.lab.off()); await take('-before'); await page.evaluate(() => window.lab.on()) }
    await take('')
  }
  await browser.close()
})()
