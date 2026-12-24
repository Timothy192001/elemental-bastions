// Pictures and costs of the ultimates: node src/bases/city-expansion/elemental-ultimate-surge/lab/shots.cjs <out dir>
// (dev server running). Env: PORT, ONLY (stone,tide,...), WHAT (ground,wall,body,cost), VIEW, TIER, W / H.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const BLOW = { flame: 0.8, tide: 0.9, stone: 0.85, gale: 0.7 }
const AFTER = { flame: [0.08, 0.22, 0.45, 0.8, 1.2], tide: [0.2, 0.45, 0.8, 1.2, 2.3], stone: [0.1, 0.3, 0.6, 1.4, 2.2], gale: [0.25, 0.6, 0.92, 1.05, 1.4] }
;(async () => {
  const out = process.argv[2] || 'shots'
  const { PORT = 47321, ONLY = 'flame,tide,stone,gale', WHAT = 'ground,wall,body,cost', VIEW, TIER = 'high', W = 420, H = 300 } = process.env
  fs.mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 400, height: 300 } })
  p.setDefaultTimeout(120000)
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !m.text().includes('ReadPixels') && errors.push(m.text().slice(0, 900)))
  await p.goto(`http://127.0.0.1:${PORT}/src/bases/city-expansion/elemental-ultimate-surge/lab/`)
  await p.waitForFunction(() => window.ready)
  await p.evaluate(() => window.lab.sheet('stone', [0.1]))
  await p.waitForTimeout(1200) // (the rock's pictures come in)
  const what = WHAT.split(',')
  for (const f of ONLY.split(',')) {
    const row = async (name, times, o) => {
      const r = await p.evaluate(([f, t, o]) => window.lab.sheet(f, t, o), [f, times, { w: +W, h: +H, tier: TIER, ...o, ...(VIEW ? { view: VIEW } : {}) }])
      fs.writeFileSync(path.join(out, `${name}-${f}.jpg`), Buffer.from(r.url.split(',')[1], 'base64'))
      console.log(name, f, r.blow.toFixed(2), r.log.join(' | '))
    }
    const e = BLOW[f]
    if (what.includes('ground')) await row('ground', [e - 0.15, ...AFTER[f].map((t) => e + t)], {})
    if (what.includes('wall')) await row('wall', [0.15, 0.45, 0.8, 0.95, 1.12, 1.5], { high: true })
    if (what.includes('body')) await row('body', [0.2, 0.45, e - 0.1, e, e + 0.2, e + 0.5], { view: 'body', foes: false })
  }
  if (what.includes('cost')) for (const t of ['low', 'medium', 'high']) console.log(JSON.stringify(await p.evaluate((t) => window.lab.cost(t), t)))
  console.log(JSON.stringify({ errors }, null, 1))
  await b.close()
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
