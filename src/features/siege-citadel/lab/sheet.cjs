// The four keeps on one sheet per view, no build needed; about 20 s.
//   OUT=<folder> [VIEWS=front,three,gate,back,under] [LEVEL=0] [TAKEN=0] [FACTIONS=stone,tide,flame,gale] node src/features/siege-citadel/lab/sheet.cjs
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { OUT = 'shots/citadel', VIEWS = 'front,three,gate', LEVEL = '0', TAKEN = '0', FACTIONS = 'stone,tide,flame,gale', PORT = '47411' } = process.env
;(async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ server: { port: Number(PORT) }, logLevel: 'error', optimizeDeps: { entries: ['src/features/siege-citadel/lab/index.html'] } })
  await server.listen()
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  let errors = 0
  page.on('pageerror', (e) => { errors++; console.log('ERROR', e.message); process.exit(1) })
  page.on('console', (m) => { if (m.text().startsWith('{')) console.log(m.text())
    if (m.type() === 'error') { errors++; console.log(m.text().slice(0, 600)) } })
  await page.goto(`http://localhost:${server.config.server.port}/src/features/siege-citadel/lab/`)
  await page.waitForFunction(() => window.lab, null, { timeout: 20000 })
  fs.mkdirSync(OUT, { recursive: true })
  for (const view of VIEWS.split(',')) {
    const url = await page.evaluate(async ([v, level, taken, list]) => {
      const sheet = document.createElement('canvas')
      sheet.width = 640 * Math.min(2, list.length)
      sheet.height = 640 * Math.ceil(list.length / 2)
      const g = sheet.getContext('2d')
      for (let i = 0; i < list.length; i++) {
        console.log(JSON.stringify(window.lab.show(list[i], v, level, taken)))
        const img = new Image()
        img.src = window.lab.picture()
        await img.decode()
        g.drawImage(img, (i % 2) * 640, Math.floor(i / 2) * 640)
      }
      return sheet.toDataURL('image/jpeg', 0.88)
    }, [view, Number(LEVEL), Number(TAKEN), FACTIONS.split(',')])
    fs.writeFileSync(path.join(OUT, `${view}-${LEVEL}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
  }
  console.log(errors ? 'errors' : 'done')
  await browser.close()
  await server.close()
  process.exit(errors ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
