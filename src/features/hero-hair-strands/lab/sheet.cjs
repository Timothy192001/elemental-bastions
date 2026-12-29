// Pictures of the heads, each fighter without the feature and then with it. About half a minute, no build needed.
//   OUT=<folder> [BODIES=fire,air_samurai] [VIEWS=front,three,side,back,top,lips,far] node src/features/hero-hair-strands/lab/sheet.cjs
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { OUT = 'hair', BODIES = 'fire,air,water,earth', VIEWS = 'front,three,side,back' } = process.env
;(async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ server: { port: 47397 }, logLevel: 'error' })
  await server.listen()
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  let errors = 0
  page.on('pageerror', (e) => { errors++; console.log('ERROR', e.message) })
  page.on('console', (m) => { if (m.type() === 'error') { errors++; console.log(m.text().slice(0, 600)) } })
  await page.goto(`http://localhost:${server.config.server.port}/src/features/hero-hair-strands/lab/`)
  await page.waitForFunction(() => window.lab)
  fs.mkdirSync(OUT, { recursive: true })
  for (const id of BODIES.split(',')) for (const on of [false, true]) {
    const url = await page.evaluate(([i, o, v]) => window.lab.row(i, o, v), [id, on, VIEWS.split(',')])
    fs.writeFileSync(path.join(OUT, `${id}-${on ? '2-now' : '1-before'}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
  }
  await browser.close()
  await server.close()
  process.exit(errors ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
