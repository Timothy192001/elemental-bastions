// Pictures of Stone's heads, each without this layer and then with it, and a count of what changes where it must not.
// About a minute, no build needed.
//   OUT=<folder> [BODIES=stone-battlegear,earth-samurai] [VIEWS=front,three,side,back,crown,far,match] [TURNS=0,20] [LOOKS=0.5:1,2:1.5] [PORT=47398]
//   node src/features/astra-stone-cropped-hair/lab/sheet.cjs
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { OUT = 'crop', BODIES = 'stone-battlegear,earth-samurai', VIEWS = 'front,three,side,back,crown', TURNS = '0', PORT = '47398', LOOKS = '' } = process.env
;(async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ server: { port: +PORT, strictPort: true }, logLevel: 'error' })
  await server.listen()
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage()
  page.setDefaultTimeout(300000)
  let errors = 0
  page.on('pageerror', (e) => { errors++; console.log('ERROR', e.message) })
  // (a missing optional file is the game's own business, not this layer's)
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { errors++; console.log(m.text().slice(0, 1600)) } })
  await page.goto(`http://localhost:${PORT}/src/features/astra-stone-cropped-hair/lab/`)
  await page.waitForFunction(() => window.lab)
  fs.mkdirSync(OUT, { recursive: true })
  const views = VIEWS.split(',')
  for (const id of BODIES.split(',')) for (const turn of TURNS.split(',').map(Number)) for (const on of [false, true]) {
    const url = await page.evaluate(([i, o, v, t]) => window.lab.row(i, o, v, t), [id, on, views, turn])
    fs.writeFileSync(path.join(OUT, `${id}-t${turn}-${on ? '2-now' : '1-before'}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
  }
  // other strengths of the band and the grain, on the first body: LOOKS=band:tone,band:tone
  for (const pair of LOOKS.split(',').filter(Boolean)) {
    const [band, tone] = pair.split(':').map(Number)
    const url = await page.evaluate(([i, v, b, t]) => window.lab.row(i, true, v, 0, b, t), [BODIES.split(',')[0], views, band, tone])
    fs.writeFileSync(path.join(OUT, `look-${band}-${tone}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
  }
  // what must not change: brows and lashes on Stone (the crop hidden), and every longer hairstyle
  const report = {}
  for (const id of BODIES.split(',')) {
    report[id] = await page.evaluate(([i, v]) => window.lab.changed(i, v), [id, ['front', 'side', 'back']])
    report[`${id} brows+lashes`] = await page.evaluate(([i, v]) => window.lab.changed(i, v, ['Hair']), [id, ['front', 'side']])
  }
  for (const id of (process.env.OTHERS || 'fire,water-battlegear,air-samurai').split(',').filter(Boolean))
    report[id] = await page.evaluate(([i, v]) => window.lab.changed(i, v), [id, ['front', 'side', 'back']])
  console.log(JSON.stringify(report, null, 1))
  await browser.close()
  await server.close()
  process.exit(errors ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
