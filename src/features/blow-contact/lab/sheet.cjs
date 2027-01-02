// Pictures of the lab, a few seconds: node src/features/blow-contact/lab/sheet.cjs <folder> [query ...]; `npm run dev` runs beside it.
const { chromium } = require('playwright')
const path = require('path')
const [out, ...asked] = process.argv.slice(2)
const queries = asked.length ? asked : ['', 'old=1', 'struck=1', 'light=night']
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await Promise.all(queries.map(async (q) => {
    const page = await browser.newPage({ viewport: { width: 1500, height: 960 } })
    page.on('console', (m) => m.type() === 'error' && console.log(q, m.text().slice(0, 600)))
    page.on('pageerror', (e) => console.log(q, e.message))
    await page.goto(`${process.env.URL || 'http://127.0.0.1:47321'}/src/features/blow-contact/lab/?${q}`)
    await page.waitForFunction(() => document.title === 'ready')
    await page.screenshot({ path: path.join(out, `lab-${q.replace(/\W+/g, '-') || 'new'}.png`) })
  }))
  await browser.close()
})()
