// The engines by themselves, no build needed; about 15 s. One picture a side, a row for as they were (BEFORE=1) and are.
//   OUT=<folder> [VIEWS=ram,head,roof,under,treb,back,cup,winch] [FACTIONS=stone] [LOOK='{"arm":1,"swing":-0.6,"down":2}'] [BEFORE=1] node src/features/siege-engine-timber/lab/sheet.cjs
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { OUT = 'shots/engine-timber', VIEWS = 'ram,head,roof,under,treb,back,cup,winch', FACTIONS = 'stone', LOOK = '{}', NAME = '', BEFORE, PORT = '47413' } = process.env
;(async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ server: { port: Number(PORT) }, logLevel: 'error', optimizeDeps: { entries: ['src/features/siege-engine-timber/lab/index.html'] } })
  await server.listen()
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  let errors = 0
  page.on('pageerror', (e) => { console.log('ERROR', e.message); process.exit(1) })
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GL Driver Message|Failed to load/.test(m.text())) { errors++; console.log(m.text().slice(0, 600)) } })
  await page.goto(`http://localhost:${server.config.server.port}/src/features/siege-engine-timber/lab/`)
  await page.waitForFunction(() => window.lab, null, { timeout: 20000 })
  fs.mkdirSync(OUT, { recursive: true })
  for (const f of FACTIONS.split(',')) {
    const [url, log] = await page.evaluate(async ([f, views, look, rows]) => {
      const px = 560
      const cols = Math.min(4, views.length)
      const deep = Math.ceil(views.length / cols)
      const sheet = document.createElement('canvas')
      sheet.width = px * cols
      sheet.height = px * deep * rows.length
      const g = sheet.getContext('2d')
      const log = []
      for (let r = 0; r < rows.length; r++) for (let i = 0; i < views.length; i++) {
        log.push(window.lab.show(f, views[i], { ...look, before: rows[r], px }))
        const img = new Image()
        img.src = window.lab.picture()
        await img.decode()
        g.drawImage(img, (i % cols) * px, (Math.floor(i / cols) + r * deep) * px)
      }
      return [sheet.toDataURL('image/jpeg', 0.9), log]
    }, [f, VIEWS.split(','), JSON.parse(LOOK), BEFORE ? [true, false] : [false]])
    console.log(log.map((l) => JSON.stringify(l)).join('\n'))
    fs.writeFileSync(path.join(OUT, `${f}${NAME}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
  }
  console.log(errors ? 'errors' : 'done')
  await browser.close()
  await server.close()
  process.exit(errors ? 1 : 0)
})()
