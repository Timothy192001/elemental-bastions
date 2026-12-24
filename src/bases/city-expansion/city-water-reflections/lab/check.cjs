// Pictures of the liquids per faction, a watch for shader errors, and what is left after freeing them.
// Start `npm run dev`, then: node src/bases/city-expansion/city-water-reflections/lab/check.cjs <out dir> [views] [factions]
// QUALITY=low|medium|high, NIGHT=1.
const { chromium } = require('playwright')
const fs = require('fs')
const out = process.argv[2] || '.'
const VIEWS = {
  court: ['court', [1.5, 5.2, 14], [-0.5, -0.6, 0]],
  low: ['court', [-1.6, 1.9, 11], [-2.4, -0.4, 0]],
  pool: ['court', [6.5, 3, 7], [3.2, 0, 1]],
  city: ['city', [-6, 5, 8], [-13, 0, -4]],
  before: ['plain-city', [-6, 5, 8], [-13, 0, -4]],
}
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } })
  const bad = []
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|favicon|404/.test(m.text())) bad.push(m.text().slice(0, 1800)) })
  page.on('pageerror', (e) => bad.push(String(e)))
  await page.goto(`http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/city-water-reflections/lab/`)
  await page.waitForFunction(() => window.lab)
  await page.evaluate((night) => { window.lab.hold = true; window.lab.night(night) }, !!process.env.NIGHT)
  for (const v of (process.argv[3] || Object.keys(VIEWS).join()).split(',')) {
    for (const f of (process.argv[4] || 'tide,flame,stone,gale').split(',')) {
      const [what, from, to] = VIEWS[v]
      const r = await page.evaluate(([w, fac, a, b, quality]) => {
        const stats = window.lab.show(fac, w, quality)
        window.lab.step(7)
        window.lab.view(a, b)
        const info = window.lab.draw()
        return { stats, info, url: document.querySelector('canvas').toDataURL('image/jpeg', 0.9) }
      }, [what, f, from, to, process.env.QUALITY || 'medium'])
      fs.writeFileSync(`${out}/${v}-${f}.jpg`, Buffer.from(r.url.split(',')[1], 'base64'))
      console.log(v, f, JSON.stringify(r.stats), JSON.stringify(r.info))
    }
  }
  console.log('after freeing', JSON.stringify(await page.evaluate(() => { window.lab.clear(); return window.lab.draw() })))
  console.log(bad.length ? `PROBLEMS\n${[...new Set(bad)].join('\n')}` : 'no errors')
  await browser.close()
  process.exit(bad.length ? 1 : 0)
})()
