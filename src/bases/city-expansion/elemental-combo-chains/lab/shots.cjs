// Pictures and numbers of the combo chains: node src/bases/city-expansion/elemental-combo-chains/lab/shots.cjs <out dir>
// (dev server running). Env: PORT, ONLY (stone,tide,...), WHAT (chain,flip,finisher,numbers), VIEW, TIER, W / H.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const END = { flame: 1.09, tide: 1.04, stone: 1.22, gale: 1.04 } // about when each finisher lands
;(async () => {
  const out = process.argv[2] || 'shots'
  const { PORT = 47321, ONLY = 'stone,tide,flame,gale', WHAT = 'chain,flip,finisher,numbers', VIEW, TIER = 'high', W = 300, H = 300 } = process.env
  fs.mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 400, height: 300 } })
  p.setDefaultTimeout(120000)
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !m.text().includes('ReadPixels') && errors.push(m.text().slice(0, 500)))
  await p.goto(`http://127.0.0.1:${PORT}/src/bases/city-expansion/elemental-combo-chains/lab/`)
  await p.waitForFunction(() => window.ready, null, { timeout: 120000 })
  await p.evaluate(() => window.lab.sheet('stone', [0.1])) // (the rock's pictures begin to load)
  await p.waitForTimeout(1500)
  const what = WHAT.split(',')
  for (const f of ONLY.split(',')) {
    const row = async (name, times, o) => {
      const r = await p.evaluate(([f, t, o]) => window.lab.sheet(f, t, o), [f, times, { w: +W, h: +H, tier: TIER, ...(VIEW ? { view: VIEW } : {}), ...o }])
      fs.writeFileSync(path.join(out, `${name}-${f}.jpg`), Buffer.from(r.url.split(',')[1], 'base64'))
      console.log(name, f, r.log.join(' | '))
    }
    const e = END[f]
    if (what.includes('chain')) await row('chain', [0.08, 0.17, 0.26, 0.36, 0.48, 0.6, 0.75, e].sort((x, y) => x - y), { view: VIEW || 'side', far: 0.72 })
    if (what.includes('flip')) await row('flip', [0.12, 0.3, 0.42, 0.55, 0.64, 0.74, 0.86, 1.0], { flip: f === 'stone' || f === 'flame' ? 'back' : 'left', view: VIEW || 'side', far: 0.8 })
    if (what.includes('finisher')) await row('finisher', [0.03, 0.1, 0.2, 0.32, 0.5, 0.8].map((t) => e + t), {})
    if (what.includes('numbers')) {
      console.log((await p.evaluate((f) => window.lab.clips(f), f)).join('\n'))
      for (const flip of [undefined, 'back', 'left']) console.log(flip || 'chain', JSON.stringify(await p.evaluate(([f, d]) => window.lab.gauge(f, d), [f, flip])))
    }
  }
  if (what.includes('numbers')) for (const t of ['low', 'medium', 'high']) console.log(JSON.stringify(await p.evaluate((t) => window.lab.cost(t), t)))
  console.log(JSON.stringify({ errors }))
  await b.close()
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
