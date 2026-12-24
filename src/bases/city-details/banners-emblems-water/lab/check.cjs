// Pictures of every landmark for every faction, and a watch for shader errors.
// Start `npm run dev`, then: node src/bases/city-details/banners-emblems-water/lab/check.cjs <out dir> [what] [faction]
const { chromium } = require('playwright')
const out = process.argv[2] || '.'
const VIEWS = {
  centerpiece: [[0, 3.6, 11.5], [0, 2.7, 0]],
  guardian: [[1.6, 2.6, 7.2], [0, 2.1, 0]],
  face: [[0.35, 3.75, 2.6], [0, 3.35, 0]],
  war: [[1.4, 2.4, 6.6], [0, 2.7, 0]],
  pennant: [[1.4, 2.6, 6.6], [0.4, 2.8, 0]],
  bunting: [[1.5, 2.2, 9], [0, 2.7, 0]],
  plaza: [[2.5, 4.2, -7], [0, 2.6, 10]],
  base: [[24, 24, -34], [0, 0, 6]],
}
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 640, height: 640 } })
  const bad = []
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|favicon|404/.test(m.text())) bad.push(m.text().slice(0, 1500)) })
  page.on('pageerror', (e) => bad.push(String(e)))
  await page.goto('http://127.0.0.1:47321/src/bases/city-details/banners-emblems-water/lab/')
  await page.waitForFunction(() => window.lab)
  await page.evaluate(() => { window.lab.hold = true })
  for (const what of (process.argv[3] || Object.keys(VIEWS).join()).split(',')) {
    for (const f of (process.argv[4] || 'stone,flame,gale,tide').split(',')) {
      const kind = { face: 'guardian', plaza: 'base' }[what] || what
      const info = await page.evaluate(([k, fac, [from, to], detail]) => {
        const made = window.lab.show(k, fac, 1, detail)
        window.lab.step(2.6)
        window.lab.view(from, to)
        return { ...made, ...window.lab.draw() }
      }, [kind, f, VIEWS[what], process.env.DETAIL || 'medium'])
      const url = await page.evaluate(() => { window.lab.draw(); return document.querySelector('canvas').toDataURL('image/jpeg', 0.9) })
      require('fs').writeFileSync(`${out}/${what}-${f}.jpg`, Buffer.from(url.split(',')[1], 'base64'))
      console.log(what, f, JSON.stringify(info))
    }
  }
  const left = await page.evaluate(() => { window.lab.clear(); return window.lab.draw() })
  console.log('after dispose', JSON.stringify(left))
  console.log(bad.length ? `PROBLEMS\n${[...new Set(bad)].join('\n')}` : 'no errors')
  await browser.close()
  process.exit(bad.length ? 1 : 0)
})()
