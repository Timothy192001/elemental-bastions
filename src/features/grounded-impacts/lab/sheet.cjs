// The four impacts, as they were (left) and as they are, on one sheet; no build needed, about 15 s.
//   OUT=<file.jpg> [AT=0.05,0.18,0.45,0.8] [LIGHTS=noon,stone,flame] [CALM=1] [NEAR=1] node src/features/grounded-impacts/lab/sheet.cjs
const { chromium } = require('playwright')
const fs = require('fs')
const { OUT = 'shots/grounded-impacts.jpg', AT = '0.05,0.18,0.45,0.8', LIGHTS = 'noon,stone,flame', CALM, NEAR, PORT = '47423' } = process.env
;(async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ server: { port: Number(PORT) }, logLevel: 'error', optimizeDeps: { entries: ['src/features/grounded-impacts/lab/index.html'] } })
  await server.listen()
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  let errors = 0
  page.on('pageerror', (e) => { errors++; console.log('ERROR', e.message) })
  page.on('console', (m) => { if (m.type() === 'error') { errors++; console.log(m.text().slice(0, 900)) } })
  await page.goto(`http://localhost:${server.config.server.port}/src/features/grounded-impacts/lab/`)
  await page.waitForFunction(() => window.lab, null, { timeout: 30000 })
  const url = await page.evaluate(async ([at, lights, calm, from]) => {
    const rows = lights.flatMap((light) => at.map((t) => ({ t, light, calm, from })))
    const sheet = document.createElement('canvas')
    sheet.width = 2400
    sheet.height = 260 * rows.length
    const g = sheet.getContext('2d')
    for (const [i, row] of rows.entries()) {
      for (const on of [false, true]) {
        const img = new Image()
        img.src = window.lab.show({ ...row, on })
        await img.decode()
        g.drawImage(img, on ? 1200 : 0, i * 260)
      }
    }
    return sheet.toDataURL('image/jpeg', 0.88)
  }, [AT.split(',').map(Number), LIGHTS.split(','), !!CALM, NEAR ? [0, 6, 7] : [0, 7.5, 13]])
  fs.mkdirSync(require('path').dirname(OUT), { recursive: true })
  fs.writeFileSync(OUT, Buffer.from(url.split(',')[1], 'base64'))
  console.log(errors ? 'errors' : 'done')
  await browser.close()
  await server.close()
  process.exit(errors ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
