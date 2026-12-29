// The four crews through a reload on one sheet, no build needed; about half a minute.
//   OUT=<file.jpg> [OLD=1] [QUALITY=high] [FACTIONS=stone,tide,flame,gale] [TIMES=-1,0.4,1.4,2.2,11] [FROM=3,2.2,3.6] [TO=0,1,-0.2] node src/features/siege-gun-crews/lab/sheet.cjs
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { OUT = 'shots/gun-crews.jpg', OLD, QUALITY = 'high', FACTIONS = 'stone,tide,flame,gale', TIMES = '-1,0.4,1.4,2.2,11', FROM = '3,2.2,3.6', TO = '0,1,-0.2', PORT = '47431' } = process.env
const nums = (s) => s.split(',').map(Number)
;(async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ server: { port: Number(PORT) }, logLevel: 'error', optimizeDeps: { entries: ['src/features/siege-gun-crews/lab/index.html'] } })
  await server.listen()
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  page.on('pageerror', (e) => { console.log('ERROR', e.message); process.exit(1) })
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall/.test(m.text()) && console.log(m.text().slice(0, 500)))
  await page.goto(`http://localhost:${server.config.server.port}/src/features/siege-gun-crews/lab/`)
  await page.waitForFunction(() => window.lab, null, { timeout: 40000 })
  const { url, log } = await page.evaluate(async ([list, times, from, to, old, quality]) => {
    const log = [], W = 420, H = 330
    const sheet = Object.assign(document.createElement('canvas'), { width: W * times.length, height: H * list.length }), g = sheet.getContext('2d')
    for (let y = 0; y < list.length; y++) for (let x = 0; x < times.length; x++) {
      const s = window.lab.shot(list[y], times[x], from, to, old, quality)
      if (x < 2) log.push(`${list[y]} ready ${s.ready}, dressed in ${Math.round(s.ms)} ms, ${JSON.stringify(s.info)}`)
      const img = new Image()
      img.src = s.url
      await img.decode()
      g.drawImage(img, x * W, y * H)
    }
    return { url: sheet.toDataURL('image/jpeg', 0.88), log }
  }, [FACTIONS.split(','), nums(TIMES), nums(FROM), nums(TO), !!OLD, QUALITY])
  console.log(log.join('\n'))
  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  fs.writeFileSync(OUT, Buffer.from(url.split(',')[1], 'base64'))
  await browser.close()
  await server.close()
  process.exit(0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
