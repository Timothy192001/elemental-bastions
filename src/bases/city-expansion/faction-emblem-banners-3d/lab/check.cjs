// Pictures of the crowns from the ground, close up, from the yard and at night, and a watch for shader errors.
// Start `npm run dev`, then: node src/bases/city-expansion/faction-emblem-banners-3d/lab/check.cjs <out dir> [views] [factions]
const { chromium } = require('playwright')
const out = process.argv[2] || '.'
const VIEWS = {
  front: [[2.5, 1.8, 19], [0, 7.2, 2]],
  walk: [[-3.2, 1.75, 10.5], [1.2, 6.6, 2]],
  crest: [[5, 7, 13], [0.6, 10.4, 2]],
  relief: [[4.7, 1.8, 6.4], [5.75, 1.9, 3.3]],
  yard: [[-3, 1.8, -19], [0, 6.8, 0]],
  open: [[-6, 2.4, -14], [0, 5, 0]],
  night: [[2.5, 1.8, 19], [0, 7.2, 2]],
}
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 760, height: 760 } })
  const bad = []
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|favicon|404/.test(m.text())) bad.push(m.text().slice(0, 1500)) })
  page.on('pageerror', (e) => bad.push(String(e)))
  await page.goto('http://127.0.0.1:47321/src/bases/city-expansion/faction-emblem-banners-3d/lab/')
  await page.waitForFunction(() => window.lab)
  for (const f of (process.argv[4] || 'tide,stone,flame,gale').split(',')) {
    const made = await page.evaluate(([fac, detail]) => { window.lab.hold = true; return window.lab.show(fac, detail) }, [f, process.env.DETAIL || 'full'])
    console.log(f, JSON.stringify(made))
    for (const v of (process.argv[3] || Object.keys(VIEWS).join()).split(',')) {
      const [info, url] = await page.evaluate(([name, [from, to]]) => {
        const { lab } = window
        lab.night(name === 'night')
        lab.open(name === 'open' ? 1 : 0)
        lab.sun(20, 27, from[2] < 0 ? -30 : 30)
        lab.view(from, to)
        const drawn = lab.draw()
        return [drawn, document.querySelector('canvas').toDataURL('image/jpeg', 0.9)]
      }, [v, VIEWS[v]])
      require('fs').writeFileSync(`${out}/${v}-${f}.jpg`, Buffer.from(url.split(',')[1], 'base64'))
      console.log(' ', v, JSON.stringify(info))
    }
  }
  console.log('after dispose', JSON.stringify(await page.evaluate(() => { window.lab.clear(); return window.lab.draw() })))
  console.log(bad.length ? `PROBLEMS\n${[...new Set(bad)].join('\n')}` : 'no errors')
  await browser.close()
  process.exit(bad.length ? 1 : 0)
})()
