// The gate by itself, as it was and as it is, no build needed; about 15 s. One picture a side.
//   OUT=<folder> [VIEWS=front,door,winch,gantry,yard,side] [DOWN=0] [WEAR=0] [OPEN=0] [FACTIONS=stone] [BEFORE=1] node src/features/siege-gate-timber/lab/sheet.cjs
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { OUT = 'shots/gate-timber', VIEWS = 'front,door,winch,gantry,yard,side', DOWN = '0', WEAR = '0', OPEN = '0', FACTIONS = 'stone', BEFORE, PORT = '47412' } = process.env
;(async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ server: { port: Number(PORT) }, logLevel: 'error', optimizeDeps: { entries: ['src/features/siege-gate-timber/lab/index.html'] } })
  await server.listen()
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  let errors = 0
  page.on('pageerror', (e) => { console.log('ERROR', e.message); process.exit(1) })
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GL Driver Message|Failed to load/.test(m.text())) { errors++; console.log(m.text().slice(0, 600)) } })
  await page.goto(`http://localhost:${server.config.server.port}/src/features/siege-gate-timber/lab/`)
  await page.waitForFunction(() => window.lab, null, { timeout: 20000 })
  fs.mkdirSync(OUT, { recursive: true })
  const views = VIEWS.split(',')
  for (const f of FACTIONS.split(',')) {
    const [url, log] = await page.evaluate(async ([f, views, down, wear, before, open]) => {
      const sheet = document.createElement('canvas')
      const cols = Math.min(3, views.length)
      sheet.width = 640 * cols
      sheet.height = 640 * Math.ceil(views.length / cols)
      const g = sheet.getContext('2d')
      const log = []
      for (let i = 0; i < views.length; i++) {
        log.push(window.lab.show(f, views[i], down, wear, before, open))
        const img = new Image()
        img.src = window.lab.picture()
        await img.decode()
        g.drawImage(img, (i % cols) * 640, Math.floor(i / cols) * 640)
      }
      return [sheet.toDataURL('image/jpeg', 0.9), log]
    }, [f, views, Number(DOWN), Number(WEAR), !!BEFORE, Number(OPEN)])
    console.log(log.map((l) => JSON.stringify(l)).join('\n'))
    fs.writeFileSync(path.join(OUT, `${f}${BEFORE ? '-before' : ''}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
  }
  console.log(errors ? 'errors' : 'done')
  await browser.close()
  await server.close()
  process.exit(errors ? 1 : 0)
})()
