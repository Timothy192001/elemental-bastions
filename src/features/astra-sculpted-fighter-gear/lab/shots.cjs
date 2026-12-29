// Pictures of the sculpted gear on the exported fighters (lab/). With a dev server running (PORT, default 47517):
//   OUT=/tmp/sculpted BODIES=earth,water,fire,air OUTFITS=robes,battlegear SET=still,run node src/features/astra-sculpted-fighter-gear/lab/shots.cjs
const fs = require('fs')
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/tmp/eb-visual-critic/node_modules/playwright')) }
const PORT = process.env.PORT || 47517
const OUT = process.env.OUT || '/tmp/sculpted'
const bodies = (process.env.BODIES || 'earth,water,fire,air').split(',')
const outfits = (process.env.OUTFITS || 'robes').split(',')
const SETS = {
  still: (b) => ['three', 'front', 'rear', 'back', 'chest', 'arm', 'hind', 'legs'].map((view) => ({ body: b, view })),
  pair: (b) => ['three', 'rear', 'side'].flatMap((view) => [{ body: b, view, gear: false }, { body: b, view }]),
  run: (b) => [0, 0.1, 0.2, 0.3].map((t) => ({ body: b, view: 'side', look: 'sprint', t })).concat([0, 0.15].map((t) => ({ body: b, view: 'three', look: 'run', t })), [{ body: b, view: 'rear', look: 'sprint', t: 0.05 }, { body: b, view: 'left', look: 'sprint', t: 0.17 }]),
}
;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  page.on('console', (m) => /error|warn/i.test(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(m.type(), m.text().slice(0, 300)))
  await page.goto(`http://127.0.0.1:${PORT}/src/features/astra-sculpted-fighter-gear/lab/`)
  await page.waitForFunction(() => window.lab, null, { timeout: 120000 })
  for (const b of bodies) for (const o of outfits) {
    const ok = await page.evaluate(([id, of]) => window.lab.load(id, of), [b, o])
    if (ok !== 'ok') { console.log(b, o, ok); continue }
    const name = o === 'robes' ? b : `${b}_${o}`
    for (const set of (process.env.SET || 'still').split(',')) {
      const url = await page.evaluate(([s, c]) => window.lab.sheet(s, c), [SETS[set](name), set === 'pair' ? 6 : 8])
      fs.writeFileSync(`${OUT}/${name}-${set}.jpg`, Buffer.from(url.split(',')[1], 'base64'))
      console.log(name, set)
    }
  }
  console.log(JSON.stringify(await page.evaluate(() => window.lab.info())))
  await browser.close()
})()
