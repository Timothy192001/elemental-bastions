// Pictures of the character designer's gear on the exported fighters (tools/gear-lab/). BODIES=earth,water,fire,air
// SET=outfits|arms|extras|run, OUT=<folder>, PORT.
const { chromium } = require('playwright')
const fs = require('fs')
const PORT = process.env.PORT || 47321
const OUT = process.env.OUT || '/tmp/gear'
const bodies = (process.env.BODIES || 'earth,water,fire,air').split(',')
const D = {
  outfits: (b) => ['robes', 'battlegear', 'samurai'].flatMap((outfit) => ['three', 'rear'].map((view) => ({ body: b, design: { outfit }, view }))),
  arms: (b) => ['own', 'none', 'wraps', 'bracers', 'kote'].map((gauntlets) => ({ body: b, design: { gauntlets }, view: 'arm' })).concat({ body: b, design: { gauntlets: 'kote' }, view: 'front', look: 'tpose' }),
  extras: (b) => [['mask', 'head'], ['mask', 'face'], ['headband', 'head'], ['headband', 'hind'], ['pauldrons', 'chest'], ['pauldrons', 'back'], ['cloak', 'three'], ['cloak', 'back'], ['sash', 'front'], ['sash', 'rear']].map(([x, view]) => ({ body: b, design: { extras: [x] }, view })).concat([{ body: b, design: { outfit: 'samurai', extras: ['mask', 'headband', 'pauldrons', 'cloak', 'sash'] }, view: 'three' }, { body: b, design: { outfit: 'battlegear', extras: ['mask', 'pauldrons', 'cloak', 'sash'] }, view: 'front' }]),
  run: (b) => [0, 0.12, 0.24, 0.36].map((t) => ({ body: b, design: { outfit: 'samurai', extras: ['cloak', 'sash'] }, view: t > 0.2 ? 'side' : 'three', look: 'run', t })).concat([0, 0.18].map((t) => ({ body: b, design: { outfit: 'battlegear', extras: ['pauldrons'] }, view: 'three', look: 'run', t }))),
}
;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  page.on('console', (m) => /error|warn/i.test(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(m.type(), m.text().slice(0, 300)))
  await page.goto(`http://127.0.0.1:${PORT}/tools/gear-lab/`)
  await page.waitForFunction(() => window.lab)
  for (const b of bodies) {
    const ok = await page.evaluate((id) => window.lab.load(id), b)
    if (ok !== 'ok') console.log(b, ok)
    for (const set of (process.env.SET || 'outfits').split(',')) {
      const url = await page.evaluate(([s, c]) => window.lab.sheet(s, c), [D[set](b), set === 'extras' ? 6 : 6])
      fs.writeFileSync(`${OUT}/${b}-${set}.jpg`, Buffer.from(url.split(',')[1], 'base64'))
      console.log(b, set, JSON.stringify(await page.evaluate((id) => window.lab.info(id), b)))
    }
  }
  await browser.close()
})()
