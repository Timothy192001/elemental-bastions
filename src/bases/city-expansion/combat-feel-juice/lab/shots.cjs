// Pictures and numbers: node src/bases/city-expansion/combat-feel-juice/lab/shots.cjs <out dir>   (dev server running)
// Env: PORT, ONLY (stone,tide,...), WHAT (back,left,finisher,cannon,gate,slam,numbers), TIER.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
;(async () => {
  const out = process.argv[2] || 'shots'
  const { PORT = 47321, ONLY = 'stone,flame,gale,tide', WHAT = 'back,left,finisher,gate,numbers', TIER = 'high' } = process.env
  fs.mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 400, height: 300 } })
  p.setDefaultTimeout(120000)
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !m.text().includes('ReadPixels') && errors.push(m.text().slice(0, 600)))
  await p.goto(`http://127.0.0.1:${PORT}/src/bases/city-expansion/combat-feel-juice/lab/`)
  await p.waitForFunction(() => window.ready)
  const what = WHAT.split(',')
  const TIMES = { back: [0.16, 0.3, 0.44, 0.58, 0.8], left: [0.16, 0.3, 0.44, 0.58, 0.8], finisher: [0.1, 0.18, 0.27, 0.36, 0.5], other: [0.02, 0.07, 0.15, 0.3, 0.5] }
  for (const w of what.filter((w) => w !== 'numbers')) {
    for (const f of ONLY.split(',')) {
      const url = await p.evaluate(([f, w, t, tier]) => window.lab.sheet(f, w, t, { tier, view: w === 'gate' || w === 'cannon' ? 'wall' : w === 'left' ? 'back' : 'side' }), [f, w, TIMES[w] || TIMES.other, TIER])
      fs.writeFileSync(path.join(out, `${w}-${f}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
    }
  }
  if (what.includes('numbers')) {
    for (const t of ['low', 'medium', 'high']) console.log(JSON.stringify(await p.evaluate((t) => window.lab.cost(t), t)))
    for (const k of ['cannon', 'gate', 'slam']) console.log(JSON.stringify(await p.evaluate((k) => window.lab.tremble(k, 800), k)))
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await p.reload()
    await p.waitForFunction(() => window.ready)
    console.log('Reduce Motion', JSON.stringify(await p.evaluate(() => window.lab.tremble('gate', 800))))
  }
  console.log(JSON.stringify({ errors }))
  await b.close()
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
